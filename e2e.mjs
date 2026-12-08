/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The end-to-end harness: a disposable Foundry world, served from a container,
 * with a browser suite driven against it.
 *
 * **The harness does not know what the suite is.** That is the whole division
 * of labour here. Standing a licensed Foundry up, seeding a world whose
 * Gamemaster password is known, waiting for that world to be *active* rather
 * than merely reachable, tearing it all down again — none of that is one
 * repository's problem, and none of it lives in one. What runs against
 * the served world is named in `packageBuild.e2e.suite`, the same way an asset
 * transform or a manifest-flags module is named: the repository's code, the
 * toolchain's plumbing.
 *
 * Three shapes of run, and they answer different questions:
 *
 * - **`run`** — from scratch. Deploy, reseed, recreate the container, wait,
 *   run, tear down. The only path that may change Foundry build, because the
 *   seeded world is stamped with the build that created it and Foundry refuses
 *   to auto-launch a world stamped by another.
 * - **`fast`** — the iteration loop. Rebuild what changed, redeploy, cycle the
 *   world, wait, re-run. Every step of it has a quiet failure mode, which is
 *   why it is one command rather than a remembered sequence.
 * - **`sweep`** — the same full run against a build the repository does *not*
 *   pin, so `compatibility.verified` can be evidence rather than hope.
 *
 * @module
 */

import crypto from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Browser, BrowserPlatform, computeExecutablePath, install } from "@puppeteer/browsers";
import process from "node:process";
import { spawnSync } from "node:child_process";

import { deployStage, isRemoteTarget, packageSubpath } from "./deploy.mjs";
import { emitDiagnostic } from "./engine/diagnostics.mjs";
import {
    containerAction,
    containerExists,
    containerTreeRemover,
    dataEnvVar,
    resolveContainer,
    resolveDataRoot,
    runDataRootScript,
    runDocker,
    runningFoundryContainers,
} from "./container.mjs";

/**
 * The Gamemaster's document id in every seeded world.
 *
 * Fixed, and deliberately not derived from the package: a spec has to know it
 * without a handoff from the seed, and the world is disposable, so there is
 * nothing for a per-package id to disambiguate. Sixteen alphanumeric
 * characters, which is the shape Foundry document ids take.
 */
export const E2E_GM_ID = "heroiclandsE2EGM";

/**
 * The seeded, pre-activated default scene's id.
 *
 * A non-empty world means Foundry's New User Experience does not auto-start the
 * welcome tour, whose callout overlays sheets; an *active* scene at load means
 * the canvas is ready, which several read paths depend on.
 */
export const E2E_SCENE_ID = "heroiclandsScene";

/** The world setting that switches a module on. */
const E2E_MODULE_SETTING_ID = "heroiclandsMods1";

/** How the suite may be run. */
export const E2E_MODES = Object.freeze(["run", "open"]);

/** An exact Foundry build: a major and a build number, nothing else. */
const EXACT_BUILD = /^\d+\.\d+$/;

/**
 * Hash a password the way Foundry's `core/auth.mjs` does: pbkdf2, 1000 rounds,
 * 64 bytes, sha512. A different shape logs nobody in.
 *
 * @param {string} password - The plaintext password.
 * @param {string} salt - The hex salt.
 * @returns {string} The hex hash.
 */
export function hashPassword(password, salt) {
    return crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
}

/**
 * The disposable world's identity and credentials.
 *
 * @typedef {object} E2EWorld
 * @property {string} worldId
 * @property {string} worldTitle
 * @property {string} worldDescription
 * @property {string} gmId
 * @property {string} gmName
 * @property {string} gmPassword
 */

/**
 * Resolve the seeded world from configuration and the environment.
 *
 * Everything derives from the package id unless the repository says otherwise,
 * and the environment overrides under the repository's own variable prefix —
 * the same prefix the deploy already uses — so a contributor can point a run at
 * a scratch world without touching committed configuration.
 *
 * @param {object} config - The resolved package-build configuration.
 * @param {NodeJS.ProcessEnv} [env] - Environment to read.
 * @returns {E2EWorld} The resolved world.
 */
export function resolveE2EWorld(config, env = process.env) {
    const prefix = `${config.envPrefix}_E2E_`;
    const world = config.e2eWorld ?? {};
    const gm = config.e2eGm ?? {};
    return {
        worldId: env[`${prefix}WORLD_ID`]?.trim() || world.id || `${config.packageId}-e2e`,
        worldTitle: env[`${prefix}WORLD_TITLE`]?.trim() || world.title || `${config.packageId} E2E`,
        worldDescription:
            world.description || `Disposable world for ${config.packageId} end-to-end tests.`,
        gmId: E2E_GM_ID,
        gmName: env[`${prefix}GM_NAME`]?.trim() || gm.name || "Gamemaster",
        gmPassword: env[`${prefix}GM_PASSWORD`]?.trim() || gm.password || `${config.packageId}-e2e`,
    };
}

/**
 * The `world.json` a seeded world carries.
 *
 * Foundry re-stamps `coreVersion`, `systemVersion` and `compatibility` from the
 * running core on launch, so a generation-level range is enough here — the
 * point is a world that launches without a migration prompt or a setup step.
 *
 * @param {object} opts
 * @param {string} opts.worldId
 * @param {string} opts.worldTitle
 * @param {string} opts.worldDescription
 * @param {string} opts.systemId - The system the world runs.
 * @param {string} opts.systemVersion - That system's version.
 * @param {string} opts.coreVersion - The Foundry generation.
 * @returns {object} The world manifest.
 */
export function worldManifest({
    worldId,
    worldTitle,
    worldDescription,
    systemId,
    systemVersion,
    coreVersion,
}) {
    return {
        id: worldId,
        title: worldTitle,
        description: worldDescription,
        system: systemId,
        coreVersion,
        systemVersion,
        compatibility: { minimum: coreVersion, verified: coreVersion },
        background: "",
        nextSession: null,
        resetKeys: false,
        safeMode: false,
    };
}

/**
 * The seeded world's single Gamemaster.
 *
 * @param {object} opts
 * @param {string} opts.id - The fixed document id.
 * @param {string} opts.name - The user name.
 * @param {string} opts.password - The plaintext password.
 * @param {string} opts.salt - The hex salt to hash it with.
 * @returns {object} The user document.
 */
export function gmDocument({ id, name, password, salt }) {
    return {
        _id: id,
        name,
        role: 4, // GAMEMASTER
        password: hashPassword(password, salt),
        passwordSalt: salt,
        permissions: {},
        flags: {},
        _key: `!users!${id}`,
    };
}

/**
 * The one pre-activated scene every seeded world carries.
 *
 * @returns {object} The scene document.
 */
export function defaultSceneDocument() {
    return {
        _id: E2E_SCENE_ID,
        name: "E2E Default Scene",
        active: true,
        width: 2000,
        height: 2000,
        padding: 0.25,
        grid: { type: 1, size: 100 }, // 1 = CONST.GRID_TYPES.SQUARE
        _key: `!scenes!${E2E_SCENE_ID}`,
    };
}

/**
 * The world setting that switches a module package on.
 *
 * A **system** is the world's own — `world.json` names it and Foundry loads it.
 * A **module** is not: it has to be activated, and the switch is
 * `core.moduleConfiguration`, a world setting holding a JSON map of package id
 * to enabled. Without it a module repository would stand its suite up against a
 * world that never loaded the very thing under test.
 *
 * @param {string} packageId - The module to enable.
 * @returns {object} The setting document.
 */
export function moduleConfigurationDocument(packageId) {
    return {
        _id: E2E_MODULE_SETTING_ID,
        key: "core.moduleConfiguration",
        value: JSON.stringify({ [packageId]: true }),
        _key: `!settings!${E2E_MODULE_SETTING_ID}`,
    };
}

/**
 * Whether a `/join` response shows a world that is actually **active**.
 *
 * Foundry answers on the port long before a world is serving; a suite started
 * at that moment fails every spec for no visible reason. The join screen
 * renders the form only once a world is active, so that is what is waited for.
 *
 * @param {string} body - The response body.
 * @returns {boolean} Whether the world is active.
 */
export function isWorldActive(body) {
    return body.includes('id="join-game"');
}

/**
 * The build a sweep was asked to run against.
 *
 * There is no default, deliberately. The product of a sweep is a citable result
 * — "the full suite passed on 14.367" — and a hard-coded "newest release" would
 * rot on Foundry's next release day, quietly turning the sweep into a second
 * pinned build. A bare major or a tag is refused for the same reason: the image
 * passes it through verbatim, so the run would name no particular Foundry.
 *
 * @param {string[]} argv - Arguments after the action.
 * @returns {string} The exact build, trimmed.
 * @throws {Error} When none was given, or it is not an exact build.
 */
export function resolveSweepVersion(argv) {
    const version = (argv[0] ?? "").trim();
    if (!version) {
        throw new Error(
            "A sweep must name the build it runs against, e.g. " +
                "`package-build e2e sweep 14.367`. There is no default: the " +
                "point of a sweep is a result you can cite, and the newest " +
                "release is not a constant a repository can hold.",
        );
    }
    if (!EXACT_BUILD.test(version)) {
        throw new Error(
            `"${version}" is not an exact Foundry build. Name a major and a ` +
                "build number (e.g. `14.367`) — a bare major or a tag resolves " +
                "to whatever the registry serves that day, so the run would " +
                "name no particular Foundry.",
        );
    }
    return version;
}

/**
 * What a fast loop was asked to do.
 *
 * @typedef {object} FastArgs
 * @property {string[]} targets    Build targets, in declared order.
 * @property {boolean} recreate    Whether the container must be recreated.
 * @property {boolean} runSuite    Whether to run the suite at all.
 * @property {string[]} suiteArgs  Arguments handed to the suite verbatim.
 */

/**
 * Parse the fast loop's arguments against the repository's build table.
 *
 * Build order is **declaration order**, not the order they were asked for: a
 * bundler that empties the stage has to run before the passes that copy into
 * it, and the repository already stated that by writing them down in order.
 *
 * @param {string[]} argv - Arguments after the action.
 * @param {Record<string, {script: string, recreate: boolean}>} build - The
 *   declared build table.
 * @returns {FastArgs} What to do.
 * @throws {Error} On an unknown build target.
 */
export function parseFastArgs(argv, build) {
    const passthroughAt = argv.indexOf("--");
    const own = passthroughAt === -1 ? argv : argv.slice(0, passthroughAt);
    const suiteArgs = passthroughAt === -1 ? [] : argv.slice(passthroughAt + 1);

    let requested = "all";
    let recreate = false;
    let runSuite = true;

    for (let i = 0; i < own.length; i += 1) {
        const arg = /** @type {string} */ (own[i]);
        if (arg.startsWith("--build=")) requested = arg.slice("--build=".length);
        else if (arg === "--recreate") recreate = true;
        else if (arg === "--no-run") runSuite = false;
        else if (arg === "--spec") {
            suiteArgs.push("--spec", own[i + 1] ?? "");
            i += 1;
        } else if (arg.startsWith("--spec=")) {
            suiteArgs.push("--spec", arg.slice("--spec=".length));
        } else suiteArgs.push(arg);
    }

    const declared = Object.keys(build);
    let wanted;
    if (requested === "all") wanted = declared;
    else if (requested === "none") wanted = [];
    else {
        wanted = requested
            .split(",")
            .map((target) => target.trim())
            .filter(Boolean);
        for (const target of wanted) {
            if (!build[target]) {
                throw new Error(
                    `Unknown build target '${target}'. ` +
                        (declared.length ?
                            `Declared under \`packageBuild.e2e.build\`: ` +
                            `${declared.join(", ")}, plus all and none.`
                        :   `This repository declares none.`),
                );
            }
        }
    }

    const targets = declared.filter((target) => wanted.includes(target));
    // A target that changes something read once at world launch — the manifest
    // — needs the world relaunched, not merely the files replaced.
    if (targets.some((target) => build[target].recreate)) recreate = true;

    return { targets, recreate, runSuite, suiteArgs };
}

/**
 * Seed the disposable world into the end-to-end stage's data root.
 *
 * Writes `world.json` and compiles each LevelDB collection from JSON, so the
 * result is a genuine world Foundry launches without migration or setup. The
 * world directory is replaced each time, which is what makes a run repeatable.
 *
 * The world is built in a staging directory beside the worlds, then moved into
 * place and handed to the Foundry container's user by a throwaway container
 * mounting the same data root. Replacing the old world happens there too. Both
 * halves matter: a database the host user wrote cannot be locked by the
 * container's user, and a directory the container's user wrote (such as the
 * `lost/` folder Foundry's repair makes) cannot be unlinked by the host user.
 *
 * @param {object} opts
 * @param {object} opts.config - The resolved package-build configuration.
 * @param {object} opts.packageJson - The repository's `package.json`.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @param {(opts: object) => string} [opts.runScript] - Runs a shell script in a
 *   throwaway container on the data root; replaceable for tests.
 * @returns {Promise<{worldDir: string, world: E2EWorld}>} Where it landed.
 */
export async function seedTestWorld({
    config,
    packageJson,
    env = process.env,
    log = () => {},
    runScript = runDataRootScript,
}) {
    const stage = config.e2eStage;
    const dataRoot = requireIsolatedDataRoot(stage, env);
    const world = resolveE2EWorld(config, env);

    const worldDir = path.join(dataRoot, "Data", "worlds", world.worldId);
    // Beside `Data/`, not inside it, so Foundry never sees a half-built world.
    const stagingName = `.seed-${world.worldId}`;
    const stagingDir = path.join(dataRoot, stagingName);
    await fs.rm(stagingDir, { recursive: true, force: true });
    await fs.mkdir(stagingDir, { recursive: true });

    const coreVersion = String(config.compatibilityMinimum ?? "").split(".")[0];
    if (!coreVersion) {
        throw new Error(
            "Cannot seed a world without knowing which Foundry generation it " +
                "is for. Declare `compatibility.minimum` at the top level of " +
                "package-build.config.yaml.",
        );
    }

    await fs.writeFile(
        path.join(stagingDir, "world.json"),
        JSON.stringify(
            worldManifest({
                ...world,
                systemId: config.systemId,
                systemVersion: config.systemVersion ?? packageJson.version,
                coreVersion,
            }),
            null,
            2,
        ) + "\n",
    );

    // Everything the world holds, as collection → documents. The built-ins are
    // what makes a world *testable* rather than what makes it this
    // repository's: one known Gamemaster, and one active scene.
    const salt = crypto.randomBytes(32).toString("hex");
    const collections = {
        users: [
            gmDocument({
                id: world.gmId,
                name: world.gmName,
                password: world.gmPassword,
                salt,
            }),
        ],
        scenes: [defaultSceneDocument()],
    };
    if (config.packageKind === "modules") {
        collections.settings = [moduleConfigurationDocument(config.packageId)];
    }

    const { compilePack } = await import("@foundryvtt/foundryvtt-cli");
    const sourceRoot = path.join(stagingDir, ".seed-src");
    for (const [collection, documents] of Object.entries(collections)) {
        const sourceDir = path.join(sourceRoot, collection);
        await fs.mkdir(sourceDir, { recursive: true });
        for (const [index, document] of documents.entries()) {
            await fs.writeFile(
                path.join(sourceDir, `${index}-${document._id}.json`),
                JSON.stringify(document, null, 2) + "\n",
            );
        }
    }

    // Whatever else the repository wants in the world — which actors, which
    // journals. Copied in beside the built-ins so a declared `scenes` directory
    // joins the default scene rather than replacing the collection.
    for (const [collection, from] of Object.entries(config.e2eDocuments)) {
        const sourceDir = path.join(sourceRoot, collection);
        await fs.mkdir(sourceDir, { recursive: true });
        await fs.cp(path.join(config.rootDir, from), sourceDir, {
            recursive: true,
        });
    }

    for (const collection of await fs.readdir(sourceRoot)) {
        await compilePack(
            path.join(sourceRoot, collection),
            path.join(stagingDir, "data", collection),
            { log: false },
        );
    }
    await fs.rm(sourceRoot, { recursive: true, force: true });

    // Hand the world to the user Foundry runs as.
    const container = resolveContainer({ stage, config, env });
    const owner = containerOwner({ container, dataRoot, runScript });
    runScript({
        image: container.image,
        dataRoot,
        user: "0:0",
        script: [
            "set -e",
            'rm -rf "/data/Data/worlds/$1"',
            "mkdir -p /data/Data/worlds",
            'mv "/data/$2" "/data/Data/worlds/$1"',
            'chown -R "$3" "/data/Data/worlds/$1"',
        ].join("\n"),
        args: [world.worldId, stagingName, owner],
    });

    log(`Seeded world '${world.worldId}' at ${worldDir}`);
    log(`  GM user:  ${world.gmName} (id ${world.gmId})`);
    log(`  password: ${world.gmPassword}`);
    return { worldDir, world };
}

/**
 * The `uid:gid` the Foundry container runs as, asked of the container's own
 * user so it is right whatever `--user` or the image says.
 *
 * @param {object} opts
 * @param {import("./container.mjs").ResolvedContainer} opts.container - The stage's container.
 * @param {string} opts.dataRoot - The stage's local data root.
 * @param {(opts: object) => string} opts.runScript - Throwaway-container runner.
 * @returns {string} For example `1000:1000`.
 * @throws {Error} When the answer is not a numeric pair.
 */
function containerOwner({ container, dataRoot, runScript }) {
    const owner = runScript({
        image: container.image,
        dataRoot,
        user: container.user,
        script: 'echo "$(id -u):$(id -g)"',
    }).trim();
    if (!/^\d+:\d+$/.test(owner)) {
        throw new Error(`Could not determine the container's user: '${owner}'.`);
    }
    return owner;
}

/**
 * Deploy the staged package to the end-to-end stage so the container's user
 * can run it.
 *
 * The package's databases (compendium packs) are written by the host user, and
 * Foundry cannot lock them unless it owns them; a pack Foundry has repaired
 * holds directories the host user cannot unlink. So the previous install is
 * removed, and the new one handed over, by a throwaway container on the same
 * data root. A remote destination is deployed as {@link deployStage} does.
 *
 * @param {object} opts
 * @param {object} opts.config - The resolved package-build configuration.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @param {(opts: object) => string} [opts.runScript] - Throwaway-container runner.
 * @returns {Promise<void>}
 */
export async function deployForContainer({
    config,
    env = process.env,
    log = () => {},
    runScript = runDataRootScript,
}) {
    const stage = config.e2eStage;
    const target = env[dataEnvVar(stage)]?.trim() ?? "";
    const local = target !== "" && !isRemoteTarget(target);
    const relative = packageSubpath(config.packageKind, config.packageId).join("/");
    const container = resolveContainer({ stage, config, env });

    if (local) {
        runScript({
            image: container.image,
            dataRoot: target,
            user: "0:0",
            script: 'rm -rf "/data/$1"',
            args: [relative],
        });
    }
    const { leftovers } = await deployStage({
        stage,
        source: path.join(config.rootDir, config.stageDir),
        packageKind: config.packageKind,
        packageId: config.packageId,
        env,
        prefix: config.envPrefix,
        log,
        removeTree: containerTreeRemover({ container, runScript }),
    });
    for (const leftover of leftovers) {
        emitDiagnostic({
            file: leftover.path,
            rule: "e2e.previous-tree-leftover",
            severity: "warning",
            message: `the new package is installed, but this previous tree could not be removed (${leftover.reason})`,
        });
    }
    if (local) {
        const owner = containerOwner({ container, dataRoot: target, runScript });
        runScript({
            image: container.image,
            dataRoot: target,
            user: "0:0",
            script: 'chown -R "$2" "/data/$1"',
            args: [relative, owner],
        });
    }
}

/**
 * The end-to-end stage's data root, refused when it is another stage's.
 *
 * Pointing it at a real stage would let the seed wipe worlds there, and would
 * make the image reuse that stage's `Config/license.json` — ignoring the key
 * dedicated to the suite. Both failures are quiet and one of them loses data.
 *
 * @param {string} stage - The end-to-end stage.
 * @param {NodeJS.ProcessEnv} env - Environment to read.
 * @returns {string} The local path.
 * @throws {Error} When it is unset, remote, or shared with another stage.
 */
function requireIsolatedDataRoot(stage, env) {
    const dataRoot = resolveDataRoot(stage, { env });
    const resolved = path.resolve(dataRoot);
    for (const other of ["dev", "qa", "prod"]) {
        if (other === stage) continue;
        const target = env[dataEnvVar(other)]?.trim();
        if (target && path.resolve(target) === resolved) {
            throw new Error(
                `${dataEnvVar(stage)} must be a separate, empty directory — it ` +
                    `currently matches ${dataEnvVar(other)} (${resolved}). Point ` +
                    `it at a fresh directory so the disposable world and the ` +
                    `licence stay isolated.`,
            );
        }
    }
    return dataRoot;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Poll until the world is active, or fail with a diagnosis.
 *
 * A licence failure never recovers, so it is detected from the container's own
 * log and reported at once rather than after a three-minute timeout that says
 * nothing about why.
 *
 * @param {object} opts
 * @param {string} opts.url - The container's base URL.
 * @param {string} opts.container - The container name, for its log.
 * @param {string} opts.stage - The stage, named in a licence failure.
 * @param {string} [opts.dataRoot] - The stage's data root, named when its licence is unsigned.
 * @param {(container: string) => string} [opts.readLog] - Reads the container's log since it started.
 * @param {number} [opts.timeoutMs] - How long to wait.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @returns {Promise<void>} Resolves once the world is active.
 * @throws {Error} On a licence failure or a timeout.
 */
export async function waitForWorld({
    url,
    container,
    stage,
    dataRoot,
    readLog = captureContainerLog,
    timeoutMs = 180_000,
    log = () => {},
}) {
    const join = `${url}/join`;
    const deadline = Date.now() + timeoutMs;
    log(`Waiting for the world at ${join} …`);
    while (Date.now() < deadline) {
        const logs = readLog(container);
        if (/software license requires signature/i.test(logs)) {
            throw new Error(
                "The Foundry licence is not signed, so Foundry serves its licence " +
                    "page and no world activates. Each installation fetches its own " +
                    "signature with the owner's Foundry account, once per data root: " +
                    `run \`package-build container ${stage} start\` with no world ` +
                    `(FOUNDRYVTT_${stage.toUpperCase()}_WORLD unset), open the stage in a ` +
                    "browser and accept the licence agreement. The signature then " +
                    `persists in Config/license.json${dataRoot ? ` under ${dataRoot}` : " in the data root"}. ` +
                    "The image applies the key but never signs it.",
            );
        }
        if (/license verification failed/i.test(logs)) {
            throw new Error(
                "Foundry licence verification failed. The end-to-end container " +
                    "needs its own signed licence, set with " +
                    `FOUNDRYVTT_${stage.toUpperCase()}_LICENSE_KEY and signed by ` +
                    "accepting the licence agreement in Foundry's own page once " +
                    "per data root. Another installation's license.json does not " +
                    "verify, and a licence shared with a running container is " +
                    "single-seat and will fail too.",
            );
        }
        try {
            const response = await fetch(join);
            if (isWorldActive(await response.text())) {
                log("The world is active.");
                return;
            }
        } catch {
            // Not answering yet — the server is still booting.
        }
        await sleep(2000);
    }
    throw new Error(
        `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for the ` +
            `world to activate. Check \`package-build container ${stage} logs\`.`,
    );
}

/**
 * @param {string} container - Container name.
 * @returns {string} Its log since it last started, or `""`.
 */
function captureContainerLog(container) {
    const started = spawnSync("docker", ["inspect", "-f", "{{.State.StartedAt}}", container], {
        encoding: "utf8",
    });
    const since = (started.stdout ?? "").trim();
    const args = since ? ["logs", "--since", since, container] : ["logs", container];
    const result = spawnSync("docker", args, { encoding: "utf8" });
    return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

/**
 * Programs a package runner is only a way of *naming*.
 *
 * `npx cypress run` does not fail when Cypress is gone. `npx` is a way of
 * saying "find `cypress`", and what it does when it cannot find one is fetch
 * some other copy from the registry — so the executable the harness checks has
 * to be the tool, not the runner, or the only thing it ever verifies is the one
 * program that is never missing.
 *
 * @type {readonly string[]}
 */
const DIRECT_RUNNERS = Object.freeze(["npx", "pnpx", "bunx"]);

/**
 * The same idea spelled as a subcommand: `pnpm dlx cypress`, `npm exec
 * cypress`. The subcommand matters — `npm run e2e` names a *script*, not a
 * program, and there is nothing there for the harness to resolve.
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const SUBCOMMAND_RUNNERS = Object.freeze({
    npm: ["exec"],
    pnpm: ["dlx", "exec"],
    yarn: ["dlx"],
    bun: ["x"],
});

/**
 * Runner flags that name the package themselves instead of taking it from the
 * first bare word. Meeting one means the harness cannot read this command, and
 * a guess would put the wrong name in the diagnostic — which is worse than
 * checking the runner alone.
 *
 * @type {readonly string[]}
 */
const OPAQUE_RUNNER_FLAGS = Object.freeze(["-p", "--package", "-c", "--call"]);

/**
 * A program's lookup name: its basename, minus a Windows executable extension,
 * lower-cased. `C:\\…\\npx.cmd` and `npx` are the same question.
 *
 * @param {string} program - The program as the command line spells it.
 * @returns {string} The name to compare against the runner tables.
 */
function executableName(program) {
    return path
        .basename(program)
        .replace(/\.(cmd|exe|bat|ps1)$/i, "")
        .toLowerCase();
}

/**
 * Every executable that must exist for a suite command to run at all.
 *
 * One name for a plain command, two when a package runner is standing in for a
 * tool. This is deliberately a *reading* of the command rather than a guess:
 * anything it cannot read reduces to the program alone, because naming the
 * wrong missing thing would send someone after a dependency they already have.
 *
 * @param {readonly string[]} command - The program and its arguments.
 * @returns {string[]} The executables to resolve, in the order to report them.
 */
export function suiteExecutables(command) {
    const [program, ...rest] = command;
    if (!program) return [];
    const name = executableName(program);

    let args = rest;
    const subcommands = SUBCOMMAND_RUNNERS[name];
    if (subcommands) {
        if (args.length === 0 || !subcommands.includes(args[0])) return [program];
        args = args.slice(1);
    } else if (!DIRECT_RUNNERS.includes(name)) return [program];

    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--") return args[i + 1] ? [program, args[i + 1]] : [program];
        if (OPAQUE_RUNNER_FLAGS.includes(arg)) return [program];
        if (arg.startsWith("--package=") || arg.startsWith("--call=")) return [program];
        if (arg.startsWith("-")) continue;
        return [program, arg];
    }
    return [program];
}

/** The Chrome for Testing build shared by local and CI Cypress runs. */
export const CHROME_BUILD_ID = "161.0.8204.0";

/**
 * The browser cache survives reseeding and container teardown.
 * @param {NodeJS.ProcessEnv} [env] - Environment overrides.
 * @returns {string} The browser cache directory.
 */
export function browserCacheDir(env = process.env) {
    if (env.HL_BROWSER_CACHE) return path.resolve(env.HL_BROWSER_CACHE);
    if (env.FOUNDRYVTT_CACHE) return path.resolve(env.FOUNDRYVTT_CACHE, "..", "browser-cache");
    if (env.HL_E2E_ROOT) return path.resolve(env.HL_E2E_ROOT, "browser-cache");
    const cache =
        env.XDG_CACHE_HOME ||
        (process.platform === "darwin" ?
            path.join(os.homedir(), "Library", "Caches")
        :   path.join(os.homedir(), ".cache"));
    return path.join(cache, "heroiclands", "chrome-for-testing");
}

/**
 * Supply pinned Chrome only to a recognizable Cypress command without a browser.
 * Explicit browser arguments remain verbatim, including Electron and paths.
 * @param {object} opts
 * @param {readonly string[]} opts.command - The configured suite command.
 * @param {string[]} [opts.args] - Extra suite arguments.
 * @param {NodeJS.ProcessEnv} [opts.env] - Cache overrides.
 * @param {string} [opts.platform] - Host operating system.
 * @param {string} [opts.arch] - Host architecture.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @returns {Promise<string[]>} Arguments to append to the suite command.
 */
export async function prepareSuiteBrowser({
    command,
    args = [],
    env = process.env,
    platform = process.platform,
    arch = process.arch,
    log = () => {},
}) {
    const tool = suiteExecutables(command).at(-1);
    if (!tool || executableName(tool) !== "cypress") return args;
    const all = [...command, ...args];
    const explicit = all.findLastIndex(
        (arg) => arg === "--browser" || arg.startsWith("--browser="),
    );
    if (explicit !== -1) {
        const selected =
            all[explicit] === "--browser" ?
                all[explicit + 1]
            :   all[explicit].slice("--browser=".length);
        log(
            `▸ Cypress browser: ${selected ?? "(missing --browser value)"} (explicit; version reported by Cypress)`,
        );
        return args;
    }
    const browserPlatform =
        platform === "darwin" && arch === "arm64" ? BrowserPlatform.MAC_ARM
        : platform === "linux" && arch === "x64" ? BrowserPlatform.LINUX
        : null;
    if (!browserPlatform)
        throw new Error(
            `Chrome for Testing has no configured build for ${platform}/${arch}. Pass --browser <name-or-path> to select an installed browser.`,
        );
    const options = {
        browser: Browser.CHROME,
        buildId: CHROME_BUILD_ID,
        platform: browserPlatform,
        cacheDir: browserCacheDir(env),
    };
    let executablePath = computeExecutablePath(options);
    if (!isExecutableFile(executablePath)) {
        try {
            executablePath = (await install(options)).executablePath;
        } catch (cause) {
            throw new Error(
                `Cannot install Chrome for Testing ${CHROME_BUILD_ID} for ${platform}/${arch} in ${options.cacheDir}. Check network access or pass --browser <name-or-path>.`,
                { cause },
            );
        }
    }
    log(`▸ Cypress browser: Chrome for Testing ${CHROME_BUILD_ID} (${executablePath})`);
    return [...args, "--browser", executablePath];
}

/**
 * @param {string} candidate - An absolute path.
 * @returns {boolean} Whether it is there and is a file.
 */
function isExecutableFile(candidate) {
    return statSync(candidate, { throwIfNoEntry: false })?.isFile() ?? false;
}

/**
 * Find an executable the way the child process will: a path is a path, and a
 * bare name is looked for in the repository's `node_modules/.bin` first, then
 * along `PATH`.
 *
 * @param {string} name - The program, as the command line spells it.
 * @param {object} [opts]
 * @param {string} [opts.cwd] - The repository root, for `node_modules/.bin`.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read `PATH` from.
 * @returns {string|null} Where it is, or `null` if it is nowhere.
 */
export function findExecutable(name, { cwd, env = process.env } = {}) {
    if (name.includes("/") || name.includes(path.sep)) {
        const candidate = path.resolve(cwd ?? process.cwd(), name);
        return isExecutableFile(candidate) ? candidate : null;
    }
    const directories = cwd ? [path.join(cwd, "node_modules", ".bin")] : [];
    directories.push(...(env.PATH ?? "").split(path.delimiter).filter(Boolean));
    const extensions =
        process.platform === "win32" ? (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";") : [""];
    for (const directory of directories) {
        for (const extension of extensions) {
            const candidate = path.join(directory, `${name}${extension}`);
            if (isExecutableFile(candidate)) return candidate;
        }
    }
    return null;
}

/**
 * Which of a suite command's executables are not there.
 *
 * Asked twice per run, and the second asking is the point: an install running
 * alongside the suite can take the runner out from under it mid-flight, which
 * is precisely the failure that reported itself as green.
 *
 * @param {object} opts
 * @param {readonly string[]} opts.command - The program and its arguments.
 * @param {string} [opts.cwd] - The repository root.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read.
 * @returns {string[]} The names that resolve to nothing.
 */
export function missingExecutables({ command, cwd, env = process.env }) {
    return suiteExecutables(command).filter((name) => findExecutable(name, { cwd, env }) === null);
}

/**
 * Names, quoted, for a diagnostic.
 *
 * @param {readonly string[]} names - What to list.
 * @returns {string} A comma-separated list, back-quoted.
 */
function quotedList(names) {
    return names.map((name) => `\`${name}\``).join(", ");
}

/**
 * Filesystem timestamps are not all millisecond-precise, and a suite can write
 * its first result in the same tick the harness spawned it. A second of slack
 * costs nothing: a *stale* result is one from a previous run, minutes or days
 * old, not one written a moment early.
 */
const RESULT_MTIME_SLACK_MS = 1000;

/**
 * Which declared result paths the suite actually wrote to during this run.
 *
 * Existence is not the test. A results directory left behind by the previous
 * run exists, and reading that as evidence would make the check agree with
 * exactly the thing it was built to catch. What counts is a file modified since
 * the spawn.
 *
 * @param {object} opts
 * @param {readonly string[]} opts.paths - Declared result paths, repo-relative.
 * @param {number} opts.since - Milliseconds since the epoch, at spawn time.
 * @param {string} [opts.cwd] - The repository root.
 * @returns {string[]} The declared paths carrying something new.
 */
export function freshResults({ paths, since, cwd }) {
    const floor = since - RESULT_MTIME_SLACK_MS;

    /**
     * @param {string} candidate - An absolute path.
     * @returns {boolean} Whether it, or anything under it, is newer than the floor.
     */
    const touched = (candidate) => {
        const stats = statSync(candidate, { throwIfNoEntry: false });
        if (!stats) return false;
        if (stats.isFile()) return stats.mtimeMs >= floor;
        if (!stats.isDirectory()) return false;
        return readdirSync(candidate, { withFileTypes: true }).some((entry) =>
            touched(path.join(candidate, entry.name)),
        );
    };

    return paths.filter((declared) => touched(path.resolve(cwd ?? process.cwd(), declared)));
}

/**
 * What the harness reports for a finished suite.
 *
 * @typedef {object} SuiteVerdict
 * @property {number} status        The exit status to hand back.
 * @property {string|null} message  What to say about it, if anything.
 */

/**
 * Decide what a finished suite is worth, given what it exited with and what it
 * left behind.
 *
 * The point of the e2e suite is to be *evidence*: `compatibility.verified`
 * moves on a green run, and a sweep exists to produce a citable result. So an
 * exit status on its own cannot call a run green, because every way of stopping
 * a runner before it starts — a corrupt install, a missing browser, a killed
 * process, the concurrent `npm ci` that surfaced this — produces a run that
 * executed nothing, and nothing is not a pass.
 *
 * This can only ever make a verdict worse. A suite that failed keeps its own
 * status; a suite that passed on no evidence loses the claim. Never the other
 * way round — a harness that could *upgrade* a result would be a second way to
 * report a green that did not happen.
 *
 * @param {object} opts
 * @param {number} opts.status - What the suite process exited with.
 * @param {readonly string[]} [opts.vanished] - Executables gone since it started.
 * @param {readonly string[]} [opts.declared] - Result paths the repository declares.
 * @param {readonly string[]} [opts.fresh] - Those of them it wrote to.
 * @returns {SuiteVerdict} The status to report, and why.
 */
export function suiteVerdict({ status, vanished = [], declared = [], fresh = [] }) {
    if (vanished.length > 0) {
        return {
            status: status || 1,
            message:
                `✗ ${quotedList(vanished)} disappeared while the suite was ` +
                `running, so it cannot have finished. Something reinstalled ` +
                `\`node_modules\` underneath it — \`npm ci\` removes the tree ` +
                `before it rebuilds it. Reporting the run as failed: whatever ` +
                `status it exited with, it ran nothing to completion.`,
        };
    }
    if (declared.length > 0 && fresh.length === 0) {
        return {
            status: status || 1,
            message:
                `✗ The suite exited ${status} but wrote nothing to ` +
                `${quotedList(declared)} while it ran, so there is no evidence ` +
                `it executed anything. Reporting the run as failed: a run that ` +
                `produced no results is not a pass.`,
        };
    }
    return { status, message: null };
}

/**
 * Run the repository's suite.
 *
 * `ELECTRON_RUN_AS_NODE` is stripped from the child environment. Editor
 * terminals and most agent shells export it, and with it set an Electron-based
 * runner launches as plain Node, rejects its own flags, and dies with a
 * `MODULE_NOT_FOUND` naming nothing relevant.
 *
 * The suite is bracketed by checks rather than trusted on its exit status,
 * because a run that never started used to report as green:
 *
 * - **Before.** Every executable the command needs is resolved, and a missing
 *   one is an error naming it — rather than a container stood up, a world
 *   seeded, and a failure three minutes later that names nothing.
 * - **After.** The same question again, because the reported failure was an
 *   install pulling the runner out from under a run already in progress; and,
 *   where the repository declares where its results land, whether anything was
 *   written there while the suite ran.
 *
 * @param {object} opts
 * @param {readonly string[]} opts.command - The program and its arguments.
 * @param {string[]} [opts.args] - Extra arguments, appended verbatim.
 * @param {string} opts.cwd - The repository root.
 * @param {readonly string[]} [opts.results] - Declared result paths to check.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment for the child.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @returns {number} The suite's exit status.
 * @throws {Error} When the command names an executable that is not installed.
 */
export function runSuite({
    command,
    args = [],
    cwd,
    results = [],
    env = process.env,
    log = () => {},
}) {
    const missing = missingExecutables({ command, cwd, env });
    if (missing.length > 0) {
        throw new Error(
            `The end-to-end suite cannot start: ${quotedList(missing)} ` +
                `${missing.length === 1 ? "is" : "are"} not installed — ` +
                `nothing of that name is in \`node_modules/.bin\` or on ` +
                `\`PATH\`. The declared command is \`${command.join(" ")}\`. ` +
                `Install the repository's dependencies and run again.`,
        );
    }

    const [program, ...rest] = command;
    const childEnv = { ...env };
    delete childEnv.ELECTRON_RUN_AS_NODE;
    log(`▸ ${[...command, ...args].join(" ")}`);
    const startedAt = Date.now();
    const result = spawnSync(/** @type {string} */ (program), [...rest, ...args], {
        stdio: "inherit",
        cwd,
        env: childEnv,
        shell: process.platform === "win32",
    });
    if (result.error) throw result.error;

    const verdict = suiteVerdict({
        status: result.status ?? 1,
        vanished: missingExecutables({ command, cwd, env }),
        declared: results,
        fresh: freshResults({ paths: results, since: startedAt, cwd }),
    });
    if (verdict.message) log(verdict.message);
    return verdict.status;
}

/**
 * The suite command for a mode, or a clear failure when none is declared.
 *
 * @param {object} config - The resolved package-build configuration.
 * @param {"run"|"open"} mode - Which command to take.
 * @returns {string[]} The program and its arguments.
 * @throws {Error} When the repository declares no such command.
 */
export function suiteCommand(config, mode) {
    const command = config.e2eSuite?.[mode];
    if (!command?.length) {
        throw new Error(
            `This repository declares no end-to-end suite to \`${mode}\`. Name ` +
                `one under \`packageBuild.e2e.suite.${mode}\` — for example ` +
                `\`${mode}: [npx, cypress, ${mode}]\`.`,
        );
    }
    return command;
}

/**
 * A full, from-scratch end-to-end run.
 *
 * Deploy the staged package, reseed the world, recreate the container onto it,
 * wait for it to activate, run the suite, and tear the container down again —
 * except in interactive mode, where it is left serving.
 *
 * This is the only path that may change Foundry build: the seeded world is
 * stamped with the build that created it, and Foundry refuses to auto-launch a
 * world stamped by another.
 *
 * @param {object} opts
 * @param {object} opts.config - The resolved package-build configuration.
 * @param {object} opts.packageJson - The repository's `package.json`.
 * @param {"run"|"open"} [opts.mode] - Headless or interactive.
 * @param {string[]} [opts.suiteArgs] - Extra arguments for the suite.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @returns {Promise<number>} The suite's exit status.
 */
export async function e2eRun({
    config,
    packageJson,
    mode = "run",
    suiteArgs = [],
    env = process.env,
    log = () => {},
}) {
    if (!E2E_MODES.includes(mode)) {
        throw new Error(`Invalid mode '${mode}'. Valid modes: run, open.`);
    }
    const command = suiteCommand(config, mode);
    const stage = config.e2eStage;
    const container = resolveContainer({ stage, config, env });

    // Foundry is single-seat, so a second licensed instance will simply refuse
    // to verify. Say so before the run rather than after the timeout.
    const others = runningFoundryContainers(container.name);
    if (others.length) {
        log(
            `⚠ Other Foundry container(s) running: ${others.join(", ")}. Fine ` +
                `if this stage uses a DIFFERENT licence ` +
                `(FOUNDRYVTT_${stage.toUpperCase()}_LICENSE_KEY); a shared one ` +
                `is single-seat and will fail to verify.`,
        );
    }

    log(`▸ deploy ${stage}`);
    await deployForContainer({ config, env, log });

    log("▸ seed");
    const { world } = await seedTestWorld({ config, packageJson, env, log });

    // The world is chosen at container-create time, so it is passed in the
    // environment the recreate bakes in.
    const runEnv = {
        ...env,
        [`FOUNDRYVTT_${stage.toUpperCase()}_WORLD`]: world.worldId,
    };
    log(`▸ container recreate (world ${world.worldId})`);
    const status = containerAction({
        action: "recreate",
        stage,
        config,
        env: runEnv,
        log,
    });
    if (status !== 0) return status;

    try {
        await waitForWorld({
            url: container.url,
            container: container.name,
            stage,
            dataRoot: resolveDataRoot(stage, { env }),
            log,
        });
        return runSuite({
            command,
            args: await prepareSuiteBrowser({ command, args: suiteArgs, env, log }),
            cwd: config.rootDir,
            // Only a headless run makes a claim worth checking. `open` hands
            // the runner to a person, who decides what to execute and when to
            // close it; "it wrote no results" is a description of that session,
            // not a fault in it.
            results: mode === "run" ? config.e2eResults : [],
            env: runEnv,
            log,
        });
    } finally {
        // Interactive mode leaves the server up; a headless run does not.
        if (mode === "run") runDocker(["stop", container.name]);
    }
}

/**
 * The iteration loop: rebuild what changed, redeploy, cycle, re-run.
 *
 * Each step has a quiet failure mode, and hand-rolling the sequence means
 * meeting them one at a time. The bundler empties the stage, so build order is
 * the declared one; the deploy is a destructive mirror, so it runs on a
 * complete stage; a running Foundry holds its packs open, so the world is
 * always cycled; the container answers on its port long before the world is
 * serving, so the loop waits for the world.
 *
 * @param {object} opts
 * @param {object} opts.config - The resolved package-build configuration.
 * @param {string[]} [opts.argv] - Arguments after the action.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @returns {Promise<number>} The suite's exit status.
 */
export async function e2eFast({ config, argv = [], env = process.env, log = () => {} }) {
    const {
        targets,
        recreate,
        runSuite: shouldRun,
        suiteArgs,
    } = parseFastArgs(argv, config.e2eBuild);
    const command = shouldRun ? suiteCommand(config, "run") : null;
    const stage = config.e2eStage;
    const container = resolveContainer({ stage, config, env });

    for (const target of targets) {
        const script = config.e2eBuild[target].script;
        log(`▸ npm run ${script}`);
        const result = spawnSync("npm", ["run", script], {
            stdio: "inherit",
            cwd: config.rootDir,
            env,
            shell: process.platform === "win32",
        });
        if (result.error) throw result.error;
        if ((result.status ?? 0) !== 0) return result.status ?? 1;
    }

    // Whether a container exists decides restart vs recreate, and it has to be
    // asked before the deploy — a first-ever run has no container to restart.
    const exists = containerExists(container.name);

    log(`▸ deploy ${stage}`);
    await deployForContainer({ config, env, log });

    const action = !exists || recreate ? "recreate" : "restart";
    log(`▸ container ${action}`);
    const status = containerAction({ action, stage, config, env, log });
    if (status !== 0) return status;

    await waitForWorld({
        url: container.url,
        container: container.name,
        stage,
        dataRoot: resolveDataRoot(stage, { env }),
        log,
    });

    if (!command) {
        log("✅ The environment is current. Skipping the suite (--no-run).");
        return 0;
    }
    return runSuite({
        command,
        args: await prepareSuiteBrowser({ command, args: suiteArgs, env, log }),
        cwd: config.rootDir,
        results: config.e2eResults,
        env,
        log,
    });
}

/**
 * The forward sweep: the full suite against a build the repository does not
 * pin.
 *
 * Routine runs go against the pinned build, which is the manifest's
 * `compatibility.minimum` — the claim the suite exists to defend. That leaves
 * the other direction untested: a new Foundry release can break the package and
 * nothing would notice until a user did.
 *
 * A green sweep is what licenses moving `compatibility.verified` to that build.
 * A red one is the early warning it exists to produce.
 *
 * @param {object} opts
 * @param {object} opts.config - The resolved package-build configuration.
 * @param {object} opts.packageJson - The repository's `package.json`.
 * @param {string[]} [opts.argv] - Arguments after the action.
 * @param {NodeJS.ProcessEnv} [opts.env] - Environment to read.
 * @param {(message: string) => void} [opts.log] - Progress reporting.
 * @returns {Promise<number>} The suite's exit status.
 */
export async function e2eSweep({
    config,
    packageJson,
    argv = [],
    env = process.env,
    log = () => {},
}) {
    const version = resolveSweepVersion(argv);
    const stage = config.e2eStage;
    log(
        `\ne2e sweep → Foundry ${version} (full suite, reseeded world)\n` +
            "This overrides the pin for this run only; nothing on disk " +
            "changes.\n",
    );
    // A full run, not a fast one: the seeded world is stamped with the build
    // that created it, so changing build requires the reseed only this path
    // does. Overriding the variable here also beats one set in a `.env` file,
    // which is loaded without overwriting what is already set.
    return e2eRun({
        config,
        packageJson,
        suiteArgs: argv.slice(1),
        env: {
            ...env,
            [`FOUNDRYVTT_${stage.toUpperCase()}_VERSION`]: version,
        },
        log,
    });
}
