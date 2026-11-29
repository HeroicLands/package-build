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
 * The per-repository configuration this package reads.
 *
 * **One repository, one configuration file.** A repository already declares
 * itself in `package-build.config.yaml`, and two of the values this package
 * needs — `packageKind` and `foundryPackage` — are already in it. A second file
 * would restate them, which is two places for one fact; that is precisely what
 * every consumer's `push-stage.mjs` did, hard-coding `packageKind: "systems"`
 * and `packageId: "sohl"` beside a config that already said both.
 *
 * So the packaging half reads the *same* file, through the content half's
 * loader (`engine/pack-config.mjs`), and takes its own settings from the
 * `packageBuild:` section. The two halves split by **input** — the content half
 * reads the content tree, this one reads `lang/`, `styles/`, `src/`, the assets
 * and the manifest template — and neither validates the other's keys. The
 * loader checks that the section is a mapping and hands it back frozen;
 * everything inside it is validated here.
 *
 * **That section is not a reservation.** One package owns the whole file, so
 * `packageBuild:` is an ordinary section — but the validation split is
 * kept, because it is what stops a key being checked twice against two
 * disagreeing ideas of what it means.
 *
 * ```yaml
 * # package-build.config.yaml
 * packageKind: systems       # read from the top level, not restated below
 * foundryPackage: sohl
 *
 * packageBuild:
 *     assets:
 *         - { from: lang, to: lang }
 *         - { from: assets/icons, to: assets/icons }
 *     assetTransform: ./utils/svg-theme.mjs
 *     stageDir: build/stage
 *     clean:
 *         extra: [coverage]
 *     lang:
 *         sources: lang/*.json
 *     deploy:
 *         envPrefix: SOHL
 * ```
 *
 * @module
 */

import path from "node:path";
import { normalizeSettlementPopulation } from "./engine/settlement-population.mjs";
import { shippingLicensesProblem } from "./engine/asset-types.mjs";
import { fileURLToPath } from "node:url";
import { loadPackConfig, locateConfigError, packConfigPath } from "./engine/pack-config.mjs";

/** Keys the reserved section may declare. */
const SECTION_KEYS = [
    "stageDir",
    "assets",
    "assetTransform",
    "shippingLicenses",
    "baseStyles",
    "manifest",
    "manifestFlags",
    "converterData",
    "schema",
    "clean",
    "lang",
    "deploy",
    "release",
    "bundle",
    "container",
    "e2e",
    "proseLint",
    "proseScore",
    "settlementExemptions",
    "settlementPopulation",
    "texinfo",
    "texinfoSource",
    "documentationExemptions",
];

/**
 * Manifest keys a repository may **not** declare, because the build derives
 * them and would only overwrite what was written.
 *
 * Silently overwriting is the failure this list exists to prevent: a
 * `version` typed into the configuration would look authoritative, sit there
 * unread, and disagree with the shipped package forever. Declaring one is an
 * error naming the key and where the value actually comes from.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const DERIVED_MANIFEST_KEYS = Object.freeze({
    id: "`foundryPackage`, itself derived from package.json `name`",
    version: "package.json `version`",
    authors: "the `authors` list at the top level of package-build.config.yaml",
    description: "`packageBuild.manifest.descriptionHtml`",
    url: "package.json `repository`",
    bugs: "package.json `repository`",
    manifest: "package.json `repository` and the release tag",
    download: "package.json `repository` and the release tag",
    compatibility: "the top level of package-build.config.yaml",
    relationships: "the top level of package-build.config.yaml",
    packs: "the `packs` list at the top level of package-build.config.yaml",
});
const ASSET_KEYS = ["from", "to", "bindsTo"];
const CLEAN_KEYS = ["extra"];
const LANG_KEYS = [
    "sources",
    "help",
    "primary",
    "scripts",
    "templates",
    "keyRoots",
    "references",
    "retained",
    "allow",
];
const DEPLOY_KEYS = ["envPrefix"];
const RELEASE_KEYS = ["artifact"];
const CONTAINER_KEYS = ["image", "name", "stages"];

/**
 * What docker accepts as the head of a container name.
 *
 * Checked here rather than left to `docker run`, because the stage is appended
 * to it: a rejected name surfaces as a failure to create a container whose name
 * the repository never wrote down.
 */
const CONTAINER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const CONTAINER_STAGE_KEYS = ["port", "world", "version"];
const E2E_KEYS = ["stage", "suite", "results", "build", "world", "gm", "documents"];
const E2E_SUITE_KEYS = ["run", "open"];
const E2E_WORLD_KEYS = ["id", "title", "description"];
const E2E_GM_KEYS = ["name", "password"];
const E2E_BUILD_TARGET_KEYS = ["script", "recreate"];
const BUNDLE_KEYS = ["entry"];

/**
 * The artifact name each package kind ships, so no repository states it.
 *
 * Foundry installs a system from `system.json` and a module from `module.json`;
 * the kind already says which, so `pack-release.mjs` passing
 * `{ artifact: "system" }` by hand was restating `packageKind`.
 */
const ARTIFACT_OF_KIND = Object.freeze({
    systems: "system",
    modules: "module",
});

/**
 * Reject a configured value, naming the key it was written under.
 *
 * The dotted path rides on the error as `field` as well as appearing in the
 * message, so {@link loadPackageBuildConfig} — the half that knows which file
 * was read — can resolve it to a line and column. This half stays pure.
 *
 * Exported so a sibling module composing a configuration value this module
 * does not itself validate — {@link module:engine/site-config}'s
 * `siteSettings`, checking `site.assets` — reports through the one helper
 * rather than a second copy.
 *
 * @param {string} where - Dotted path of the offending key.
 * @param {string} problem - What is wrong with it.
 * @returns {never}
 */
export function fail(where, problem) {
    throw Object.assign(new TypeError(`package-build config: \`${where}\` ${problem}.`), {
        field: where,
    });
}

/**
 * @param {unknown} value
 * @returns {boolean} Whether it is a plain mapping.
 */
function isMapping(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} object - The mapping to check.
 * @param {readonly string[]} allowed - The keys it may declare.
 * @param {string} prefix - Dotted path prefix for the error.
 */
function rejectUnknownKeys(object, allowed, prefix) {
    for (const key of Object.keys(object)) {
        if (!allowed.includes(key)) {
            fail(
                `${prefix}${key}`,
                `is not a recognised key (expected one of: ${allowed.join(", ")})`,
            );
        }
    }
}

/**
 * @param {unknown} value
 * @param {string} where
 * @returns {string}
 */
function requireNonEmptyString(value, where) {
    if (typeof value !== "string" || value.trim() === "") {
        fail(where, "must be a non-empty string");
    }
    return /** @type {string} */ (value);
}

/**
 * A declared switch, with the behaviour that applies when it is not declared.
 *
 * A truthy string is refused rather than coerced: `baseStyles: "false"` reads
 * as off and would be on, which is the one wrong answer available here.
 *
 * @param {unknown} value - What was declared, or `undefined`.
 * @param {boolean} fallback - The undeclared behaviour.
 * @param {string} where - Dotted path, for the error.
 * @returns {boolean} The setting.
 */
function requireBoolean(value, fallback, where) {
    if (value === undefined) return fallback;
    if (typeof value !== "boolean") fail(where, "must be true or false");
    return value;
}

/**
 * One staging copy: a source path in the repository, and where it lands under
 * the staged package root.
 *
 * @typedef {object} AssetSpec
 * @property {string} from  Source path, relative to the repository root.
 * @property {string} to    Destination, relative to the staged package root.
 * @property {{package: string, system: string, type: string}|undefined} [bindsTo]
 *   The foreign Address each file's basename claims, without its shortcode.
 *
 * @typedef {object} TexinfoManual
 * @property {string} page  The top Markdown page, relative to `docs/`.
 * @property {string|null} out  The output file name without extension, or
 *   `null` for the default.
 * @property {string|null} title  The manual's title, or `null` for the top
 *   page's title.
 * @property {Readonly<TexinfoIndices>} indices  The pages that fill the
 *   structural indexes.
 *
 * @typedef {object} TexinfoIndices
 * @property {readonly string[]} commands  Shortcodes of the pages whose command
 *   sections fill the command and option indexes.
 * @property {readonly string[]} configuration  Shortcodes of the pages whose key
 *   tables fill the configuration key index.
 * @property {readonly string[]} api  Shortcodes of the pages whose export tables
 *   fill the API index.
 */

/**
 * @param {unknown} value
 * @param {number} index
 * @returns {Readonly<AssetSpec>}
 */
function normalizeAsset(value, index) {
    const where = `packageBuild.assets[${index}]`;
    if (!isMapping(value)) fail(where, "must be a mapping");
    const asset = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(asset, ASSET_KEYS, `${where}.`);
    let bindsTo;
    if (asset.bindsTo !== undefined) {
        if (!isMapping(asset.bindsTo)) fail(`${where}.bindsTo`, "must be a mapping");
        const binding = /** @type {Record<string, unknown>} */ (asset.bindsTo);
        rejectUnknownKeys(binding, ["package", "system", "type"], `${where}.bindsTo.`);
        bindsTo = Object.freeze({
            package: requireNonEmptyString(binding.package, `${where}.bindsTo.package`),
            system:
                binding.system === undefined ?
                    "note"
                :   requireNonEmptyString(binding.system, `${where}.bindsTo.system`),
            type: requireNonEmptyString(binding.type, `${where}.bindsTo.type`),
        });
    }
    return Object.freeze({
        from: requireNonEmptyString(asset.from, `${where}.from`),
        to: requireNonEmptyString(asset.to, `${where}.to`),
        ...(bindsTo ? { bindsTo } : {}),
    });
}

/**
 * Validate the DataModel registries `package-build schema` reads.
 *
 * Each entry names a file and the binding in it that maps subtype to DataModel
 * class. Two keys rather than a convention because the two repositories that
 * declare this disagree on both: one keeps `ITEM_DM_DEF` and `ACTOR_DM_DEF` in
 * a single configuration module, the other keeps `itemModels` and `actorModels`
 * in a file apiece. Neither layout is more correct, and guessing between them
 * would fail by reading nothing rather than by complaining.
 *
 * The document type is the key, so a package that models only Items simply says
 * so — there is no empty `Actor` entry to write.
 *
 * @param {unknown} value - The `schema` block, or `undefined`.
 * @returns {Readonly<object[]>} Registry entries; empty when absent.
 */
function normalizeSchema(value) {
    if (value === undefined) return Object.freeze([]);
    if (!isMapping(value)) fail("packageBuild.schema", "must be a mapping");
    const input = /** @type {Record<string, unknown>} */ (value);

    const entries = Object.entries(input).map(([documentType, entry]) => {
        const where = `packageBuild.schema.${documentType}`;
        if (!isMapping(entry)) fail(where, "must be a mapping");
        const row = /** @type {Record<string, unknown>} */ (entry);
        rejectUnknownKeys(row, ["from", "registry"], `${where}.`);
        return Object.freeze({
            documentType,
            from: requireNonEmptyString(row.from, `${where}.from`),
            registry: requireNonEmptyString(row.registry, `${where}.registry`),
        });
    });
    return Object.freeze(entries);
}

/**
 * Validate the manifest specification.
 *
 * **Deliberately not key-checked.** Everything a repository declares here is
 * emitted into the manifest unchanged, so a key Foundry adds in a later version
 * can be declared without waiting for a release of this package. The only rule
 * is the one that has a wrong answer rather than an unknown one: a key the
 * build *derives* must not also be authored, because the authored value would
 * be silently overwritten.
 *
 * That is also why it is its own block rather than being spread across
 * `packageBuild:` directly — pass-through and unknown-key checking cannot
 * coexist in one mapping, and the keys around it are worth checking.
 *
 * @param {unknown} value - The `manifest` block, or `undefined`.
 * @returns {Readonly<Record<string, unknown>>} It, frozen; `{}` when absent.
 */
function normalizeManifest(value) {
    if (value === undefined) return Object.freeze({});
    if (!isMapping(value)) fail("packageBuild.manifest", "must be a mapping");
    const input = /** @type {Record<string, unknown>} */ (value);

    for (const [key, source] of Object.entries(DERIVED_MANIFEST_KEYS)) {
        if (input[key] !== undefined) {
            fail(
                `packageBuild.manifest.${key}`,
                `is derived from ${source} and must not be declared — it ` +
                    `would be overwritten, and the two would disagree with ` +
                    `nothing to say so`,
            );
        }
    }
    return Object.freeze(structuredClone(input));
}

const TEXINFO_KEYS = ["page", "out", "title", "indices"];
const TEXINFO_INDEX_ROLES = ["commands", "configuration", "api"];
const TEXINFO_OUT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * The pages whose structure fills the manual's command, option, configuration
 * key and API indexes: each role names the shortcodes of its pages.
 *
 * @param {unknown} value
 * @param {string} where
 * @returns {Readonly<TexinfoIndices>}
 */
function normalizeTexinfoIndices(value, where) {
    /** @type {Record<string, readonly string[]>} */
    const roles = {};
    for (const role of TEXINFO_INDEX_ROLES) roles[role] = Object.freeze([]);
    if (value === undefined) return Object.freeze(roles);
    if (!isMapping(value)) fail(where, "must be a mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, TEXINFO_INDEX_ROLES, `${where}.`);
    for (const role of TEXINFO_INDEX_ROLES) {
        const declared = input[role];
        if (declared === undefined) continue;
        const names = Array.isArray(declared) ? declared : [declared];
        if (!names.length) fail(`${where}.${role}`, "must name at least one page shortcode");
        const shortcodes = names.map((name, position) =>
            requireNonEmptyString(
                name,
                Array.isArray(declared) ? `${where}.${role}[${position}]` : `${where}.${role}`,
            ),
        );
        roles[role] = Object.freeze([...new Set(shortcodes)]);
    }
    return Object.freeze(roles);
}

/** Closed, reasoned exemptions from the command documentation check. */
function normalizeDocumentationExemptions(value) {
    const where = "packageBuild.documentationExemptions";
    if (value === undefined) value = {};
    if (!isMapping(value)) fail(where, "must be a mapping");
    rejectUnknownKeys(value, ["scripts", "files"], `${where}.`);
    const result = {};
    for (const kind of ["scripts", "files"]) {
        const entries = value[kind] === undefined ? {} : value[kind];
        if (!isMapping(entries)) fail(`${where}.${kind}`, "must be a mapping");
        result[kind] = Object.freeze(
            Object.fromEntries(
                Object.entries(entries).map(([key, reason]) => {
                    try {
                        return [key, requireNonEmptyString(reason, `${where}.${kind}.${key}`)];
                    } catch (error) {
                        error.keyPath = ["packageBuild", "documentationExemptions", kind, key];
                        throw error;
                    }
                }),
            ),
        );
    }
    return Object.freeze(result);
}

/** The authored documentation folder beneath the repository root. */
function normalizeTexinfoSource(value) {
    if (value === undefined) return "docs";
    if (
        typeof value !== "string" ||
        !value.trim() ||
        /^[\\/]|^[A-Za-z]:|\\|\0/.test(value) ||
        value.split("/").some((part) => !part || part === "." || part === "..")
    )
        fail(
            "packageBuild.texinfoSource",
            "must be a repository-relative folder without dot segments",
        );
    return value;
}

/**
 * The Texinfo manuals the documentation converter writes: a list of top pages,
 * each with an optional output name and title.
 *
 * @param {unknown} value
 * @returns {readonly Readonly<TexinfoManual>[]}
 */
function normalizeTexinfo(value) {
    if (value === undefined) return Object.freeze([]);
    if (!Array.isArray(value)) fail("packageBuild.texinfo", "must be a list");
    const pages = new Set();
    const outs = new Set();
    return Object.freeze(
        value.map((entry, index) => {
            const where = `packageBuild.texinfo[${index}]`;
            if (!isMapping(entry)) fail(where, "must be a mapping");
            const input = /** @type {Record<string, unknown>} */ (entry);
            rejectUnknownKeys(input, TEXINFO_KEYS, `${where}.`);
            const page = requireNonEmptyString(input.page, `${where}.page`);
            if (
                !page.endsWith(".md") ||
                page.startsWith("/") ||
                page.includes("\\") ||
                page.split("/").some((part) => part === ".." || part === "." || part === "")
            ) {
                fail(
                    `${where}.page`,
                    "must be a Markdown page path relative to the documentation tree, such as `index.md`",
                );
            }
            if (pages.has(page)) fail(`${where}.page`, `names \`${page}\` more than once`);
            pages.add(page);
            /** @type {string|null} */
            let out = null;
            if (input.out !== undefined) {
                out = requireNonEmptyString(input.out, `${where}.out`);
                if (!TEXINFO_OUT.test(out) || out.endsWith(".texi") || out.endsWith(".info")) {
                    fail(
                        `${where}.out`,
                        "must be a file name without an extension, of letters, digits, `.`, `_` and `-`",
                    );
                }
                if (outs.has(out)) fail(`${where}.out`, `names \`${out}\` more than once`);
                outs.add(out);
            }
            const title =
                input.title === undefined ?
                    null
                :   requireNonEmptyString(input.title, `${where}.title`);
            return Object.freeze({
                page,
                out,
                title,
                indices: normalizeTexinfoIndices(input.indices, `${where}.indices`),
            });
        }),
    );
}

/** The optional converter artifact is a JSON file beneath the package stage. */
function normalizeConverterData(value) {
    if (value === undefined) return null;
    const declared = requireNonEmptyString(value, "packageBuild.converterData");
    const pieces = declared.split(/[\\/]/);
    if (
        path.posix.isAbsolute(declared) ||
        path.win32.isAbsolute(declared) ||
        pieces.includes("..") ||
        pieces.includes("") ||
        !declared.endsWith(".json") ||
        declared.includes("\0") ||
        ["module.json", "system.json", "package.json"].includes(declared)
    ) {
        fail(
            "packageBuild.converterData",
            "must name a JSON artifact within the build stage, such as data/converter.json",
        );
    }
    return pieces.join("/");
}

/**
 * Normalize a setting that is one glob or several.
 *
 * A repository with a single conventional directory writes a string and a
 * repository with two writes a list; requiring the list form from both would
 * make the common case read like the exception.
 *
 * @param {unknown} value - What was declared, or `undefined`.
 * @param {string[]} fallback - The conventional layout.
 * @param {string} where - Dotted path, for the error.
 * @returns {readonly string[]} The globs, frozen.
 */
function normalizeGlobs(value, fallback, where) {
    if (value === undefined) return Object.freeze(fallback);
    const list = Array.isArray(value) ? value : [value];
    return Object.freeze(
        list.map((glob, index) =>
            requireNonEmptyString(glob, Array.isArray(value) ? `${where}[${index}]` : where),
        ),
    );
}

/**
 * A container name several packages may share.
 *
 * Foundry binds a signed licence to the container hostname, and the hostname
 * follows the name. Declaring the same one in two repositories is how they come
 * to be one instance covered by one signature — so this is a name that must
 * survive being retyped elsewhere, and the stage is still appended to it.
 *
 * @param {unknown} value - The declared name.
 * @returns {string} The name, minus the stage.
 */
function requireContainerName(value) {
    const where = "packageBuild.container.name";
    const name = requireNonEmptyString(value, where);
    if (!CONTAINER_NAME.test(name)) {
        fail(
            where,
            "must be a container name docker accepts — a letter or digit, " +
                "then letters, digits, underscores, periods or hyphens",
        );
    }
    return name;
}

/**
 * A container stage a repository runs beyond the conventional four.
 *
 * The four every HeroicLands package deploys to — dev, qa, prod, test — need no
 * entry: their data-root variable is derived and their ports are conventional.
 * This is for a stage that is genuinely one repository's, such as an older
 * Foundry serving a previous generation of the package.
 *
 * @param {unknown} value - The stage entry.
 * @param {string} name - The stage name, for the error path.
 * @returns {Readonly<{port: number|null, world: string|null, version: string|null}>}
 */
function normalizeContainerStage(value, name) {
    const where = `packageBuild.container.stages.${name}`;
    if (!isMapping(value)) fail(where, "must be a mapping");
    const stage = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(stage, CONTAINER_STAGE_KEYS, `${where}.`);
    if (stage.port !== undefined && typeof stage.port !== "number") {
        fail(`${where}.port`, "must be a number");
    }
    if (stage.world !== undefined && typeof stage.world !== "string") {
        // An empty string is meaningful — it declares "never auto-launch" —
        // which is exactly why the type has to be checked rather than coerced.
        fail(`${where}.world`, 'must be a string ("" forces no auto-launch)');
    }
    return Object.freeze({
        port: /** @type {number|null} */ (stage.port ?? null),
        world: /** @type {string|null} */ (stage.world ?? null),
        version:
            stage.version === undefined ?
                null
            :   requireNonEmptyString(stage.version, `${where}.version`),
    });
}

/**
 * One end-to-end build target: the npm script that produces it, and whether
 * producing it means the world has to relaunch.
 *
 * A bare string is the common case and reads better than a mapping with one
 * key, so both are accepted. `recreate` is for a target that writes something
 * Foundry reads **once, at world launch** — the manifest — where deploying it
 * into a running world deploys a file nothing will look at.
 *
 * @param {unknown} value - The target entry.
 * @param {string} name - The target name, for the error path.
 * @returns {Readonly<{script: string, recreate: boolean}>}
 */
function normalizeE2EBuildTarget(value, name) {
    const where = `packageBuild.e2e.build.${name}`;
    if (typeof value === "string") {
        return Object.freeze({
            script: requireNonEmptyString(value, where),
            recreate: false,
        });
    }
    if (!isMapping(value)) fail(where, "must be a script name or a mapping");
    const target = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(target, E2E_BUILD_TARGET_KEYS, `${where}.`);
    if (target.recreate !== undefined && typeof target.recreate !== "boolean") {
        fail(`${where}.recreate`, "must be a boolean");
    }
    return Object.freeze({
        script: requireNonEmptyString(target.script, `${where}.script`),
        recreate: Boolean(target.recreate),
    });
}

/**
 * The suite a repository runs against the served world.
 *
 * **This is the one thing the harness does not own.** Standing Foundry up,
 * seeding a world and waiting for it to activate are nobody's local problem;
 * what runs against it — a Cypress suite full of one system's helpers — is
 * entirely the repository's. So it is named here, the way an asset transform or
 * a manifest-flags module is named.
 *
 * @param {unknown} value - The `suite` block, or `undefined`.
 * @returns {Readonly<{run: readonly string[], open: readonly string[]|null}>|null}
 */
function normalizeE2ESuite(value) {
    if (value === undefined) return null;
    if (!isMapping(value)) fail("packageBuild.e2e.suite", "must be a mapping");
    const suite = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(suite, E2E_SUITE_KEYS, "packageBuild.e2e.suite.");

    /**
     * @param {unknown} value_ - The declared command.
     * @param {string} where - Its path, for the error.
     * @returns {readonly string[]} The program and its arguments.
     */
    const commandList = (value_, where) => {
        if (!Array.isArray(value_) || value_.length === 0) {
            fail(where, "must be a non-empty list naming a program to run");
        }
        return Object.freeze(
            value_.map((part, i) => requireNonEmptyString(part, `${where}[${i}]`)),
        );
    };

    return Object.freeze({
        run: commandList(suite.run, "packageBuild.e2e.suite.run"),
        open:
            suite.open === undefined ?
                null
            :   commandList(suite.open, "packageBuild.e2e.suite.open"),
    });
}

/**
 * A mapping whose every value is a non-empty string, frozen.
 *
 * @param {unknown} value - The mapping, or `undefined`.
 * @param {string} where - Its path, for the error.
 * @param {readonly string[]} [allowed] - Keys it may declare.
 * @returns {Readonly<Record<string, string>>}
 */
function normalizeStringMap(value, where, allowed) {
    if (value === undefined) return Object.freeze({});
    if (!isMapping(value)) fail(where, "must be a mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    if (allowed) rejectUnknownKeys(input, allowed, `${where}.`);
    return Object.freeze(
        Object.fromEntries(
            Object.entries(input).map(([key, entry]) => [
                key,
                requireNonEmptyString(entry, `${where}.${key}`),
            ]),
        ),
    );
}

/**
 * Normalize an escape-hatch list: entries of `{ <field>, reason }`.
 *
 * Both escape hatches — a key kept despite looking unreferenced, a literal kept
 * despite looking like prose — are a claim about something no scan can see, so
 * each entry states the claim in prose a reviewer can check. Requiring the
 * reason is what keeps the list from silently becoming the place unexplained
 * exceptions accumulate.
 *
 * @param {unknown} value - The declared list, or `undefined`.
 * @param {string} field - The name of the entry's own field.
 * @param {string} where - Dotted path, for the error.
 * @returns {readonly string[]} The field values, frozen; `[]` when absent.
 */
function normalizeExceptions(value, field, where) {
    if (value === undefined) return Object.freeze([]);
    if (!Array.isArray(value)) fail(where, "must be a list");
    return Object.freeze(
        value.map((entry, index) => {
            const at = `${where}[${index}]`;
            if (!isMapping(entry)) fail(at, "must be a mapping");
            const item = /** @type {Record<string, unknown>} */ (entry);
            rejectUnknownKeys(item, [field, "reason"], `${at}.`);
            requireNonEmptyString(item.reason, `${at}.reason`);
            return requireNonEmptyString(item[field], `${at}.${field}`);
        }),
    );
}

/**
 * Validate reasoned settlement address selectors.
 * @param {unknown} value - The configured list.
 * @param {{mode?: "ceiling"|"complete", urbanShare?: number}} [population] - The population policy.
 * @returns {readonly {address?: string, prefix?: string, reason: string, scope?: "all"|"urban-share"}[]} Validated selectors.
 */
export function normalizeSettlementExemptions(value, population = {}) {
    const policy = normalizeSettlementPopulation(population, fail);
    const where = "packageBuild.settlementExemptions";
    if (value === undefined) return Object.freeze([]);
    if (!Array.isArray(value)) fail(where, "must be a list");
    const seen = new Set();
    return Object.freeze(
        value.map((entry, index) => {
            const at = `${where}[${index}]`;
            if (!isMapping(entry)) fail(at, "must be a mapping");
            rejectUnknownKeys(entry, ["address", "prefix", "reason", "scope"], `${at}.`);
            if (entry.scope !== undefined && !["all", "urban-share"].includes(entry.scope))
                fail(`${at}.scope`, "must be all or urban-share");
            if (entry.scope === "urban-share" && policy.mode === "complete")
                fail(`${at}.scope`, "urban-share is not allowed in complete mode");
            requireNonEmptyString(entry.reason, `${at}.reason`);
            if ((entry.address === undefined) === (entry.prefix === undefined))
                fail(at, "must declare exactly one of address or prefix");
            const field = entry.address === undefined ? "prefix" : "address";
            const written = requireNonEmptyString(entry[field], `${at}.${field}`);
            if (
                !(
                    field === "prefix" ?
                        /^[a-z0-9]+-(?:[a-z0-9]+-)*[a-z0-9]*$/
                    :   /^[a-z0-9]+(?:-[a-z0-9]+)+$/).test(written)
            )
                fail(`${at}.${field}`, "must be a lowercase typed note address or prefix");
            const key = `${field}:${written}`;
            if (seen.has(key)) fail(`${at}.${field}`, "duplicates a settlement exemption selector");
            seen.add(key);
            return Object.freeze({
                [field]: written,
                reason: entry.reason,
                ...(entry.scope === undefined ? {} : { scope: entry.scope }),
            });
        }),
    );
}

/**
 * The resolved `packageBuild` section, every optional half filled in.
 *
 * @typedef {object} PackageBuildConfig
 * @property {{readonly mode: "ceiling"|"complete", readonly urbanShare?: number}} settlementPopulation Settlement population policy.
 * @property {readonly {address?: string, prefix?: string, reason: string, scope?: "all"|"urban-share"}[]} settlementExemptions Settlement-rule exceptions.
 * @property {string} rootDir        The repository root, from package-build.
 * @property {{age: number, threshold: number, minWords: number, rules: string}} proseLint Optional prose lint settings.
 * @property {{minWords: number, bands: Record<string, {min?: number, max?: number}>}} proseScore Optional note score settings.
 * @property {string} packageKind    `systems` or `modules`.
 * @property {string} packageId      The Foundry package id.
 * @property {string} artifact       Derived: `system` or `module`.
 * @property {string} stageDir      The staged package root, relative to
 *                                   `rootDir`. Every asset `to:` lands under it.
 * @property {readonly Readonly<AssetSpec>[]} assets
 * @property {readonly string[]} shippingLicenses  Licences this package adds to the
 *                                   default shipping list.
 * @property {boolean} baseStyles    Whether the package takes the shared base
 *                                   stylesheet, staged into `stageDir` and
 *                                   named first in the manifest's `styles`.
 * @property {Readonly<Record<string, unknown>>} manifest  The manifest
 *                                   specification, emitted as declared.
 * @property {{scripts: Record<string, string>, files: Record<string, string>}} documentationExemptions Reasoned command check exemptions.
 * @property {string} texinfoSource The repository-relative documentation source folder.
 * @property {readonly Readonly<TexinfoManual>[]} texinfo  The Texinfo manuals,
 *                                   one per top page of the documentation.
 * @property {string|null} converterData  Optional JSON path relative to the build stage.
 * @property {string|null} manifestFlags  Module to load a `flags` function
 *                                   from, for namespaced flags a repository has
 *                                   to compute. `null` when it declares none.
 * @property {string|null} assetTransform  Module to load a `transform` from,
 *                                   resolved against `rootDir`. `null` when
 *                                   the repository stages assets verbatim.
 * @property {readonly string[]} cleanExtra  Directories to remove beyond the
 *                                   conventional build artifacts.
 * @property {string} langSources    Glob for the localization files to check.
 * @property {string|null} langHelp  Extra guidance printed after a failure.
 * @property {string} langPrimary    The localization file coverage is measured
 *                                   against — the one the package authors.
 * @property {readonly string[]} langScripts    Globs for the sources scanned
 *                                   for key references.
 * @property {readonly string[]} langTemplates  Globs for the templates scanned
 *                                   for references and for hardcoded text.
 * @property {readonly string[]|null} langKeyRoots  The key roots, when the
 *                                   package references one its file does not
 *                                   yet declare. `null` derives them.
 * @property {string|null} langReferences  Module to load a `references`
 *                                   function from, contributing the keys only
 *                                   this repository's conventions can find.
 * @property {readonly string[]} langRetained  Key prefixes exempt from the
 *                                   unreferenced advisory.
 * @property {readonly string[]} langAllow  Template literals that are
 *                                   deliberately not localization keys.
 * @property {string} envPrefix      Prefix of the deploy and end-to-end environment variables.
 * @property {string} bundleEntry   The bundle file Foundry loads, as the
 *   manifest spells it. Derived from the package id.
 * @property {string|null} compatibilityMinimum  The Foundry floor the package
 *   claims, read from the shared configuration's top level.
 * @property {string} systemId       The system a world runs — the package
 *   itself for a system, its target for a module.
 * @property {string|null} systemVersion  That system's version, when the shared
 *   configuration stamps one.
 * @property {string|null} containerImage  Image override for every stage.
 * @property {string|null} containerName  Container name, minus the stage,
 *   shared with the packages that declare the same one so a single signed
 *   Foundry licence covers them all. `null` names it after the package.
 * @property {Readonly<Record<string, Readonly<{port: number|null, world: string|null, version: string|null}>>>} containerStages
 *   Container stages beyond the conventional four.
 * @property {string} e2eStage       Which stage the suite runs against.
 * @property {Readonly<{run: readonly string[], open: readonly string[]|null}>|null} e2eSuite
 *   What to run against the served world; `null` when the repository has none.
 * @property {readonly string[]} e2eResults  Where the suite writes its results,
 *   so a run that wrote none is not mistaken for one that passed.
 * @property {Readonly<Record<string, Readonly<{script: string, recreate: boolean}>>>} e2eBuild
 *   Build targets the fast loop can produce, in declaration order.
 * @property {Readonly<Record<string, string>>} e2eWorld  Declared world identity.
 * @property {Readonly<Record<string, string>>} e2eGm  Declared GM credentials.
 * @property {Readonly<Record<string, string>>} e2eDocuments  Extra world
 *   collections, as collection → source directory.
 */

/**
 * The asset transforms this package ships, by the name a consumer writes.
 *
 * `packageBuild.assetTransform` takes either one of these names or a path to a
 * module of the consumer's own. A name is the answer where every package wants
 * the same behaviour — theming an icon to the reader's colour scheme is not a
 * per-package decision, and a copy in each consumer is a copy that drifts.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const BUILT_IN_ASSET_TRANSFORMS = Object.freeze({
    "svg-theme": "./engine/svg-theme.mjs",
});

/**
 * Where a declared `assetTransform` is loaded from.
 *
 * A built-in name resolves to the module this package ships. Anything else is a
 * path, resolved against the repository root the way it always was — so a
 * consumer with a transform of its own is unaffected.
 *
 * @param {string} declared - The authored value.
 * @param {string} rootDir - The repository root.
 * @returns {string} An absolute path to import.
 */
export function resolveAssetTransform(declared, rootDir) {
    const builtIn = BUILT_IN_ASSET_TRANSFORMS[declared];
    if (builtIn) {
        return path.resolve(path.dirname(fileURLToPath(import.meta.url)), builtIn);
    }
    return path.resolve(rootDir, declared);
}

/**
 * `package.json`'s `homepage`, checked against the address it must be.
 *
 * A package's Foundry manifest already derives its own `url` from
 * `contentPackage` (`packageHomepage` in `manifest.mjs`); `homepage` states
 * the same address a second time, in `package.json`, for the site build to read a base URL from without knowing where each
 * repository keeps its own site configuration.
 *
 * Required unconditionally: every package publishes a site, so there is no
 * package this does not apply to.
 *
 * **Not called by {@link resolvePackageBuildConfig}.** Every packaging
 * command — `clean`, `deploy`, `manifest` and the rest — resolves through it,
 * and none of them reads `homepage`: the Foundry manifest's own `url` is
 * `packageHomepage(contentPackage)`, independent of it. The right caller is
 * whatever reads `homepage` to write a site's `baseURL`.
 *
 * A site that states `site.base` is served at that path instead, and its
 * `homepage` is that path on its origin: `/` makes it the origin's root.
 *
 * @param {string|null} homepage - The resolved `package.json` `homepage`, or
 *   `null` when none is declared.
 * @param {string} contentPackage - The resolved `contentPackage`.
 * @param {string} [base] - The resolved `site.base`; `""` or absent for a
 *   package site, served at `/<contentPackage>/`.
 * @returns {void}
 */
export function checkHomepage(homepage, contentPackage, base = "") {
    if (homepage === null) {
        fail(
            "homepage",
            "is not declared in `package.json`, and every package needs one " +
                "to build its site's `baseURL` from. Add " +
                `\`https://www.heroiclands.org${base || `/${contentPackage}/`}\``,
        );
    }

    let pathname;
    try {
        pathname = new URL(homepage).pathname;
    } catch {
        fail("homepage", `is \`${homepage}\`, which is not an absolute URL`);
    }
    if (base) {
        if (pathname === base) return;
        fail(
            "homepage",
            base === "/" ?
                `is \`${homepage}\`, but \`site.base\` is \`/\`, so \`package.json\`'s ` +
                    "`homepage` must be the root of its origin"
            :   `is \`${homepage}\`, but \`site.base\` is \`${base}\`, so \`package.json\`'s ` +
                    `\`homepage\` must be served at \`${base}\``,
        );
    }
    const suffix = `/${contentPackage}/`;
    if (!pathname.endsWith(suffix)) {
        fail(
            "homepage",
            `is \`${homepage}\`, but \`contentPackage\` is \`${contentPackage}\` — ` +
                `a package's site is served at \`https://www.heroiclands.org${suffix}\`, ` +
                `so \`package.json\`'s \`homepage\` must end \`${suffix}\``,
        );
    }
}

/**
 * Resolve a package-build configuration from an already-loaded shared one.
 *
 * Separate from {@link loadPackageBuildConfig} because this half is pure: it
 * reads no file and touches no environment, so the validation rules can be
 * described directly by a test instead of through a fixture repository on
 * disk. {@link loadPackageBuildConfig} is the same function with the loading
 * put back.
 *
 * @param {object} shared - The resolved content configuration.
 * @returns {Readonly<PackageBuildConfig>} The frozen configuration.
 * @throws {TypeError} When the reserved section declares something malformed.
 */
export function resolvePackageBuildConfig(shared) {
    const section = /** @type {Record<string, unknown>} */ (shared.packageBuild ?? {});
    rejectUnknownKeys(section, SECTION_KEYS, "packageBuild.");

    const proseLint = section.proseLint ?? {};
    if (!isMapping(proseLint)) fail("packageBuild.proseLint", "must be a mapping");
    rejectUnknownKeys(
        proseLint,
        ["age", "threshold", "minWords", "rules"],
        "packageBuild.proseLint.",
    );
    const proseOptions = { age: 21, threshold: 5, minWords: 8, rules: "readability" };
    for (const [key, value] of Object.entries(proseLint)) {
        if (key === "rules") {
            if (!["readability", "simplify", "all"].includes(value)) {
                fail("packageBuild.proseLint.rules", "must be readability, simplify, or all");
            }
            proseOptions.rules = value;
            continue;
        }
        const upper = key === "threshold" ? 7 : Infinity;
        if (!Number.isInteger(value) || value < 1 || value > upper) {
            fail(
                `packageBuild.proseLint.${key}`,
                upper === Infinity ?
                    "must be a positive integer"
                :   "must be an integer from 1 to 7",
            );
        }
        proseOptions[key] = value;
    }

    const proseScore = section.proseScore ?? {};
    if (!isMapping(proseScore)) fail("packageBuild.proseScore", "must be a mapping");
    rejectUnknownKeys(proseScore, ["minWords", "bands"], "packageBuild.proseScore.");
    const scoreMinWords = proseScore.minWords ?? 80;
    if (!Number.isInteger(scoreMinWords) || scoreMinWords < 1) {
        fail("packageBuild.proseScore.minWords", "must be a positive integer");
    }
    const bands = proseScore.bands ?? {};
    if (!isMapping(bands)) fail("packageBuild.proseScore.bands", "must be a mapping");
    const scoreMetrics = [
        "flesch",
        "syllablesPerWord",
        "meanSentenceWords",
        "longestSentenceWords",
        "unfamiliarWordPercent",
        "nominalizationsPer1000Words",
    ];
    rejectUnknownKeys(bands, scoreMetrics, "packageBuild.proseScore.bands.");
    const scoreBands = {};
    for (const [metric, band] of Object.entries(bands)) {
        const where = `packageBuild.proseScore.bands.${metric}`;
        if (!isMapping(band)) fail(where, "must be a mapping");
        rejectUnknownKeys(band, ["min", "max"], `${where}.`);
        if (band.min === undefined && band.max === undefined) {
            fail(where, "must specify min, max, or both");
        }
        for (const [limit, value] of Object.entries(band)) {
            if (typeof value !== "number" || !Number.isFinite(value)) {
                fail(`${where}.${limit}`, "must be a finite number");
            }
        }
        if (band.min !== undefined && band.max !== undefined && band.min > band.max) {
            fail(where, "min must not exceed max");
        }
        scoreBands[metric] = Object.freeze({ ...band });
    }

    if (section.assets !== undefined && !Array.isArray(section.assets)) {
        fail("packageBuild.assets", "must be a list");
    }
    const assets = (section.assets ?? []).map(normalizeAsset);

    const shippingProblem = shippingLicensesProblem(section.shippingLicenses);
    if (shippingProblem) fail("packageBuild.shippingLicenses", shippingProblem);

    const clean = section.clean ?? {};
    if (!isMapping(clean)) fail("packageBuild.clean", "must be a mapping");
    rejectUnknownKeys(
        /** @type {Record<string, unknown>} */ (clean),
        CLEAN_KEYS,
        "packageBuild.clean.",
    );
    const extra = /** @type {Record<string, unknown>} */ (clean).extra ?? [];
    if (!Array.isArray(extra)) {
        fail("packageBuild.clean.extra", "must be a list");
    }
    const cleanExtra = extra.map((dir, i) =>
        requireNonEmptyString(dir, `packageBuild.clean.extra[${i}]`),
    );

    const lang = section.lang ?? {};
    if (!isMapping(lang)) fail("packageBuild.lang", "must be a mapping");
    rejectUnknownKeys(
        /** @type {Record<string, unknown>} */ (lang),
        LANG_KEYS,
        "packageBuild.lang.",
    );
    const langInput = /** @type {Record<string, unknown>} */ (lang);

    const deploy = section.deploy ?? {};
    if (!isMapping(deploy)) fail("packageBuild.deploy", "must be a mapping");
    rejectUnknownKeys(
        /** @type {Record<string, unknown>} */ (deploy),
        DEPLOY_KEYS,
        "packageBuild.deploy.",
    );
    const deployInput = /** @type {Record<string, unknown>} */ (deploy);

    const release = section.release ?? {};
    if (!isMapping(release)) fail("packageBuild.release", "must be a mapping");
    rejectUnknownKeys(
        /** @type {Record<string, unknown>} */ (release),
        RELEASE_KEYS,
        "packageBuild.release.",
    );
    const releaseInput = /** @type {Record<string, unknown>} */ (release);

    const bundle = section.bundle ?? {};
    if (!isMapping(bundle)) fail("packageBuild.bundle", "must be a mapping");
    rejectUnknownKeys(
        /** @type {Record<string, unknown>} */ (bundle),
        BUNDLE_KEYS,
        "packageBuild.bundle.",
    );
    const bundleInput = /** @type {Record<string, unknown>} */ (bundle);

    const container = section.container ?? {};
    if (!isMapping(container)) {
        fail("packageBuild.container", "must be a mapping");
    }
    rejectUnknownKeys(
        /** @type {Record<string, unknown>} */ (container),
        CONTAINER_KEYS,
        "packageBuild.container.",
    );
    const containerInput = /** @type {Record<string, unknown>} */ (container);
    const containerName =
        containerInput.name === undefined ? null : requireContainerName(containerInput.name);
    const declaredStages = containerInput.stages ?? {};
    if (!isMapping(declaredStages)) {
        fail("packageBuild.container.stages", "must be a mapping");
    }
    const containerStages = Object.freeze(
        Object.fromEntries(
            Object.entries(/** @type {Record<string, unknown>} */ (declaredStages)).map(
                ([name, entry]) => [name, normalizeContainerStage(entry, name)],
            ),
        ),
    );

    const e2e = section.e2e ?? {};
    if (!isMapping(e2e)) fail("packageBuild.e2e", "must be a mapping");
    rejectUnknownKeys(/** @type {Record<string, unknown>} */ (e2e), E2E_KEYS, "packageBuild.e2e.");
    const e2eInput = /** @type {Record<string, unknown>} */ (e2e);
    const declaredBuild = e2eInput.build ?? {};
    if (!isMapping(declaredBuild)) {
        fail("packageBuild.e2e.build", "must be a mapping");
    }
    // Declaration order is build order — a mapping preserves it, and the
    // bundler has to run before the passes that copy into the stage it empties.
    const e2eBuild = Object.freeze(
        Object.fromEntries(
            Object.entries(/** @type {Record<string, unknown>} */ (declaredBuild)).map(
                ([name, entry]) => [name, normalizeE2EBuildTarget(entry, name)],
            ),
        ),
    );

    const settlementPopulation = normalizeSettlementPopulation(section.settlementPopulation, fail);

    return Object.freeze({
        rootDir: shared.rootDir,
        proseLint: Object.freeze(proseOptions),
        proseScore: Object.freeze({ minWords: scoreMinWords, bands: Object.freeze(scoreBands) }),
        // Where the package is assembled before it is zipped or deployed. Every
        // asset destination is relative to it, so a repository's table says
        // `lang`, not `build/stage/lang` — the latter is what each consumer's
        // `copy-assets.mjs` spelled out on every row.
        stageDir:
            section.stageDir === undefined ?
                "build/stage"
            :   requireNonEmptyString(section.stageDir, "packageBuild.stageDir"),
        packageKind: shared.packageKind,
        packageId: shared.foundryPackage,
        // Derived from the kind, which already decides it. Stating it was one
        // more literal every consumer's release script carried.
        artifact:
            releaseInput.artifact === undefined ?
                ARTIFACT_OF_KIND[/** @type {"systems"|"modules"} */ (shared.packageKind)]
            :   requireNonEmptyString(releaseInput.artifact, "packageBuild.release.artifact"),
        assets: Object.freeze(assets),
        shippingLicenses: Object.freeze([
            .../** @type {string[]} */ (section.shippingLicenses ?? []),
        ]),
        // On by default, because the rules it carries are what compiled content
        // needs to be legible and a package that declined them by omission
        // would ship the content unstyled without anything saying so. A package
        // that wants the surface entirely to itself says so.
        baseStyles: requireBoolean(section.baseStyles, true, "packageBuild.baseStyles"),
        schema: normalizeSchema(section.schema),
        assetTransform:
            section.assetTransform === undefined ?
                null
            :   resolveAssetTransform(
                    requireNonEmptyString(section.assetTransform, "packageBuild.assetTransform"),
                    shared.rootDir,
                ),
        manifest: normalizeManifest(section.manifest),
        documentationExemptions: normalizeDocumentationExemptions(section.documentationExemptions),
        texinfo: normalizeTexinfo(section.texinfo),
        texinfoSource: normalizeTexinfoSource(section.texinfoSource),
        converterData: normalizeConverterData(section.converterData),
        manifestFlags:
            section.manifestFlags === undefined ?
                null
            :   path.resolve(
                    shared.rootDir,
                    requireNonEmptyString(section.manifestFlags, "packageBuild.manifestFlags"),
                ),
        cleanExtra: Object.freeze(cleanExtra),
        langSources:
            langInput.sources === undefined ?
                "lang/*.json"
            :   requireNonEmptyString(langInput.sources, "packageBuild.lang.sources"),
        langHelp:
            langInput.help === undefined ?
                null
            :   requireNonEmptyString(langInput.help, "packageBuild.lang.help"),
        // The file the package authors, and the one every other translation is
        // measured against. Coverage is a question about *this* file: another
        // language missing a key is a translation in progress, not a defect.
        langPrimary:
            langInput.primary === undefined ?
                "lang/en.json"
            :   requireNonEmptyString(langInput.primary, "packageBuild.lang.primary"),
        langScripts: normalizeGlobs(
            langInput.scripts,
            ["src/**/*.{ts,mjs}"],
            "packageBuild.lang.scripts",
        ),
        langTemplates: normalizeGlobs(
            langInput.templates,
            ["templates/**/*.hbs"],
            "packageBuild.lang.templates",
        ),
        // Derived from the file's own keys unless stated — a package states
        // them only when it references a root the file does not yet declare at
        // all, which is the one case deriving them cannot cover.
        langKeyRoots:
            langInput.keyRoots === undefined ?
                null
            :   normalizeGlobs(langInput.keyRoots, [], "packageBuild.lang.keyRoots"),
        langReferences:
            langInput.references === undefined ?
                null
            :   path.resolve(
                    shared.rootDir,
                    requireNonEmptyString(langInput.references, "packageBuild.lang.references"),
                ),
        settlementExemptions: normalizeSettlementExemptions(
            section.settlementExemptions,
            settlementPopulation,
        ),
        settlementPopulation,
        langRetained: normalizeExceptions(
            langInput.retained,
            "prefix",
            "packageBuild.lang.retained",
        ),
        langAllow: normalizeExceptions(langInput.allow, "literal", "packageBuild.lang.allow"),
        envPrefix:
            deployInput.envPrefix === undefined ?
                "SOHL"
            :   requireNonEmptyString(deployInput.envPrefix, "packageBuild.deploy.envPrefix"),
        // The file Foundry loads, as the manifest spells it. Named after the
        // package by convention, and the id is already derived from
        // package.json `name` — so a repository states this only when its
        // bundler emits something else.
        //
        // Deliberately *not* read back out of the generated manifest: the
        // check's question is whether the manifest declares this file the way
        // Foundry needs it, and a value taken from the manifest could never
        // answer that — it would agree with itself by construction.
        bundleEntry:
            bundleInput.entry === undefined ?
                `${shared.foundryPackage}.mjs`
            :   requireNonEmptyString(bundleInput.entry, "packageBuild.bundle.entry"),
        // Read from the top level, where the package already claims it. The
        // end-to-end pin derives from this, so the claim and the evidence for
        // it are the same number and cannot drift apart.
        compatibilityMinimum: shared.compatibility?.minimum ?? null,
        // The system a seeded world runs. For a system package that is itself;
        // for a module it is the system it targets, which the shared
        // configuration already names.
        systemId: shared.stats?.systemId ?? shared.foundryPackage,
        systemVersion: shared.stats?.systemVersion ?? null,
        containerImage:
            containerInput.image === undefined ?
                null
            :   requireNonEmptyString(containerInput.image, "packageBuild.container.image"),
        containerName,
        containerStages,
        e2eStage:
            e2eInput.stage === undefined ?
                "test"
            :   requireNonEmptyString(e2eInput.stage, "packageBuild.e2e.stage"),
        e2eSuite: normalizeE2ESuite(e2eInput.suite),
        // Declaring nothing keeps the old contract — the suite's exit status is
        // taken at its word. Declaring where results land is what lets the
        // harness tell "the suite ran and passed" from "the suite did not run";
        // a repository that wants that distinction has to say where to
        // look for it, because the harness does not know what the suite is.
        e2eResults: normalizeGlobs(e2eInput.results, [], "packageBuild.e2e.results"),
        e2eBuild,
        e2eWorld: normalizeStringMap(e2eInput.world, "packageBuild.e2e.world", E2E_WORLD_KEYS),
        e2eGm: normalizeStringMap(e2eInput.gm, "packageBuild.e2e.gm", E2E_GM_KEYS),
        e2eDocuments: normalizeStringMap(e2eInput.documents, "packageBuild.e2e.documents"),
    });
}

/**
 * The repository's resolved package-build configuration.
 *
 * Read on call rather than at import, exactly as package-build resolves its
 * own: importing a module of this package must not require a configuration to
 * exist anywhere above it.
 *
 * @returns {Readonly<PackageBuildConfig>} The frozen configuration.
 * @throws {TypeError} When there is no configuration, or the reserved section
 *   declares something malformed.
 */
export function loadPackageBuildConfig() {
    const shared = loadPackConfig();
    try {
        return resolvePackageBuildConfig(shared);
    } catch (err) {
        // The pure half names the offending key and nothing else; this half
        // knows the file it was read from, so the position is attached here
        // — the same boundary `configFromData` is for the rest of the
        // configuration.
        throw locateConfigError(err, packConfigPath());
    }
}
