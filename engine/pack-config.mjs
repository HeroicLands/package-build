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
 * The resolved package-build configuration the pack pipeline reads.
 *
 * One module, one import: everything the compilers need — the
 * content package, the Foundry package and its kind, every path, the `_stats`
 * identity, the item-type membership, and the pack list — arrives from the
 * consuming repository's `package-build.config.yaml`.
 *
 * **The configuration is data, and a repository writes it as data.** Every
 * value in it is a literal; the three consumers' configs held no logic between
 * them, only the boilerplate a code file needs in order to *say* a literal — a
 * `rootDir` computed from `import.meta.url`, a version read out of
 * `package.json`, an imported registry constant. Each of those is something
 * this loader can derive from where the file sits, so the file itself is YAML
 * and the derivation happens once here rather than being copy-pasted into every
 * repository. YAML rather than JSON because these configurations carry their
 * reasoning in comments, and that reasoning is most of their value.
 *
 * **`.mjs` remains, as the escape hatch it always was.** A consumer whose
 * `itemBuilders` registry is its own code — not one of the built-in registries
 * named below — cannot express it in data, and writes
 * `package-build.config.mjs` calling `defineConfig` directly. Both forms end at
 * the same {@link defineConfig}, so they are validated and frozen identically;
 * only the derivations differ, and they differ because a code file can do its
 * own I/O while `defineConfig` deliberately does none.
 *
 * **Resolved on first read, never at import.** {@link loadPackConfig}
 * is a function rather than a module-level constant, so importing this module —
 * or the `engine` barrel, or a leaf module that happens to sit downstream of it
 * — costs nothing and requires nothing. A repository with no configuration can
 * still ask the CLI its version, and a consumer can still import a pure helper
 * (`engine/content-slug`, `engine/wikilinks`) without standing up a whole pack
 * build. The absence is still loud, just at the moment a configured value is
 * actually needed. Callers working with a particular repository can pass its
 * resolved configuration directly.
 *
 * **Located by walking up from the working directory, and from this module only
 * when that finds nothing.** The config file sits at the root of the repository
 * being built, and a build is run inside that repository — so the walk from
 * `process.cwd()` finds it from the root, from `packages/`, from anywhere
 * below. Climbing from this module instead finds the same file too, right up
 * until the installed package is not the one the caller is standing in: a git
 * worktree nested under its parent checkout with no `node_modules` of its own
 * resolves `@heroiclands/package-build` out of the *parent's*, because Node's
 * resolution walks parent directories. `import.meta.dirname` is then inside the
 * parent, the walk lands on the parent's configuration, and the build compiles
 * the parent's content tree into the parent's `build/` and exits 0 — saying so
 * only in paths that are easy to read past.
 *
 * That failure is undetectable on exactly the work most likely to provoke it.
 * The usual tell is a zero diff where a change was expected; an
 * output-preserving sweep *expects* zero differences, so the tell is gone and a
 * wrong-tree build produces confident evidence for a tree nobody touched. Order
 * of resolution is the fix, because reviewer vigilance cannot be.
 *
 * The module walk stays, as the fallback for an invocation from outside any
 * repository, and is never *preferred*: a configuration found above the
 * installed package rather than above the working directory is not the one a
 * caller meant. When both walks find one and they disagree, the ignored one is
 * named in a warning rather than passed over — that disagreement is also the
 * only cheap signal that this tree is building on another checkout's
 * `node_modules`. `PACKAGE_BUILD_CONFIG` names the file explicitly and skips
 * both walks, which is why it was the workaround.
 *
 * What was removed stays removed. The property it bought was not "resolve
 * from the module"; it was that a build reads one tree however it was launched,
 * and an upward walk from the working directory keeps that — every directory
 * inside a repository resolves that repository's single configuration.
 *
 * **Loaded synchronously.** A YAML config is parsed synchronously as a matter
 * of course; an `.mjs` one is loaded with `require` rather than `await import`,
 * so that reading configuration is an ordinary expression at any call site
 * instead of making every module downstream of it an async one. Node has
 * supported `require()` of an ES module since v22.12 and this package requires
 * v24, so the only shape it cannot load is a config whose own module graph uses
 * top-level `await` — which is reported as such rather than as an opaque loader
 * error.
 *
 * **An `.mjs` config must import `defineConfig` from
 * `@heroiclands/package-build/content-config`, never from the package root barrel.**
 * The barrel pulls in the compilers, the compilers read this module, and this
 * module loads the config file — so a config that reaches for the barrel closes
 * a cycle around its own evaluation. The leaf entry point performs no I/O and
 * imports nothing but `node:path`, so it cannot.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import YAML from "yaml";

import { defineConfig, DERIVED_SYSTEM_VERSION, DOCUMENTATION_KIND } from "../content-config.mjs";
import {
    emitDiagnostic,
    formatDiagnostic,
    positionOfYamlPath,
    yamlKeyPath,
} from "./diagnostics.mjs";

const configSources = new WeakMap();

/**
 * Return the authored file associated with this exact configuration object.
 * @param {object} config Resolved configuration.
 * @returns {string|undefined} Authored path, absent for an in-memory configuration.
 */
export function configSourcePath(config) {
    return configSources.get(config);
}

/** The stem every consuming repository declares its build under. */
export const CONFIG_BASENAME = "package-build.config";

/**
 * The file names a configuration may be written as, in resolution order.
 *
 * Order settles nothing in practice — two of these in one directory is an
 * error, not a precedence question (see {@link findConfigFile}) — but it fixes
 * the order the names are *reported* in, which is the order a reader should
 * reach for them: YAML first, `.mjs` last.
 *
 * Only the `package-build.config.*` stem is resolved.
 *
 * @type {readonly string[]}
 */
export const CONFIG_FILENAMES = Object.freeze([
    `${CONFIG_BASENAME}.yaml`,
    `${CONFIG_BASENAME}.yml`,
    `${CONFIG_BASENAME}.mjs`,
]);

/**
 * The nearest configuration file at or above a directory.
 *
 * **Two of them in one directory is an error.** Picking one by precedence would
 * mean a repository mid-conversion silently builds from the file its author is
 * not editing, and the build would look entirely healthy while doing it.
 * The walk continues past a directory holding none, so a repository may still
 * sit inside one that has its own.
 *
 * @param {string} from - The directory to start from.
 * @returns {string|undefined} Its absolute path, or `undefined` if the walk
 *   reaches the filesystem root without finding one.
 * @throws {Error} When one directory holds more than one of
 *   {@link CONFIG_FILENAMES}.
 */
export function findConfigFile(from) {
    let dir = path.resolve(from);
    for (;;) {
        const found = CONFIG_FILENAMES.map((name) => path.join(dir, name)).filter((candidate) =>
            fs.existsSync(candidate),
        );
        if (found.length > 1) {
            throw new Error(
                `package-build: ${dir} holds more than one configuration ` +
                    `(${found.map((f) => path.basename(f)).join(", ")}). A ` +
                    `repository declares its build in exactly one file — ` +
                    `delete the one you are not using.`,
            );
        }
        if (found.length === 1) return found[0];
        const parent = path.dirname(dir);
        if (parent === dir) return undefined;
        dir = parent;
    }
}

/**
 * Which configuration file a build launched here should read, and what each
 * walk found.
 *
 * Kept separate from {@link loadPackConfig} because the *choice* is worth being
 * able to ask about without loading anything: the two walks disagreeing is the
 * observable form of that, and a caller that wants to report it — or a test
 * that wants to describe it — should not have to reproduce the resolution and
 * risk disagreeing with the loader about it. It performs I/O, and is named for
 * it, like the {@link findConfigFile} it calls twice.
 *
 * `PACKAGE_BUILD_CONFIG` is deliberately not consulted here. An explicit name
 * is not a search result: {@link loadPackConfig} short-circuits on it before it
 * ever asks, so there is no walk to report and nothing to disagree with.
 *
 * @param {object} [from] - Where to walk up from; both default to the real
 *   thing, and are parameters only so a caller can describe a tree it is not
 *   standing in.
 * @param {string} [from.cwd] - The directory the build was launched in.
 * @param {string} [from.moduleDir] - The directory this module sits in.
 * @returns {{path: string|undefined, fromCwd: string|undefined, fromModule: string|undefined}}
 *   The file to read, and each walk's own answer — the same file in an ordinary
 *   build, different ones in a worktree resolving the toolchain out of its
 *   parent checkout.
 * @throws {Error} As {@link findConfigFile}, when one directory holds more than
 *   one configuration.
 */
export function resolveConfigFile({ cwd = process.cwd(), moduleDir = import.meta.dirname } = {}) {
    const fromCwd = findConfigFile(cwd);
    const fromModule = findConfigFile(moduleDir);
    // `??`, not `||`: the module walk is a fallback for finding *nothing*, never
    // a tie-break between two answers.
    return { path: fromCwd ?? fromModule, fromCwd, fromModule };
}

const require = createRequire(import.meta.url);

/**
 * The item-type registries a data configuration can name.
 *
 * `itemBuilders` is the one part of the contract that is *code* — a table of
 * functions building each type's `system` block — so a YAML configuration names
 * a registry instead of supplying one. The tables themselves are ordinary
 * exports; this is only the map from the name a config may write to the module
 * holding it.
 *
 * Required lazily, so that importing this module does not drag the `sohl` half
 * of the package in behind it — the property #2 exists to protect. It is also
 * why the registry's own module graph must not read configuration: requiring it
 * here happens *during* the resolution such a read would be asking for. Nothing
 * in that graph does.
 *
 * @type {Readonly<Record<string, () => Record<string, unknown>>>}
 */
const ITEM_BUILDER_REGISTRIES = Object.freeze({
    sohl: () =>
        /** @type {{ ITEM_BUILDERS: Record<string, unknown> }} */ (
            require("../sohl/item-builders.mjs")
        ).ITEM_BUILDERS,
    hm3: () =>
        /** @type {{ HM3_ITEM_BUILDERS: Record<string, unknown> }} */ (
            require("../hm3/item-builders.mjs")
        ).HM3_ITEM_BUILDERS,
});

/**
 * The version of the system a repository ships content for, read from the
 * `package.json` beside its configuration.
 *
 * `stats.systemVersion` is stamped into every compiled document, and a
 * transcribed copy of it froze at `0.6.0` for four releases before anyone
 * noticed. `package.json` is the file Changesets bumps, so reading it
 * is what keeps the stamp equal to the version that did the compiling.
 *
 * The read happens *here*, in the loader, rather than in `defineConfig`:
 * validating a configuration is pure by design, and this is I/O. An `.mjs`
 * config does the same read itself, which it can, because it is code.
 *
 * @param {string} rootDir - The directory the configuration sits in.
 * @returns {string} The `version` field of the adjacent `package.json`.
 * @throws {Error} When there is no adjacent `package.json`, or it declares no
 *   version. Guessing one would produce documents claiming a version nothing
 *   ever shipped.
 */
function readPackageJson(rootDir) {
    const manifestPath = path.join(rootDir, "package.json");
    try {
        return {
            manifestPath,
            pkg: JSON.parse(fs.readFileSync(manifestPath, "utf8")),
        };
    } catch (err) {
        throw new Error(
            `package-build: ${manifestPath} could not be read, and the ` +
                `configuration derives its Foundry package id, system version ` +
                `and homepage from it.`,
            { cause: err },
        );
    }
}

/**
 * The Foundry package id, from the `name` of the adjacent `package.json`.
 *
 * Every project in this organisation carries a unique name by requirement, and
 * each `package.json` `name` maps directly onto its Foundry package id — all
 * three consumers matched exactly when this was still transcribed. So the value
 * is used **verbatim**: no normalisation, no legality check.
 *
 * That is a decision rather than an omission. A scoped npm name (`@scope/pkg`)
 * is not a legal Foundry id, but these packages are private and therefore never
 * scoped, so the case does not arise; guarding it would be inventing a rule the
 * project does not have.
 *
 * @param {string} rootDir - The directory the configuration sits in.
 * @returns {string} The package id.
 * @throws {Error} When `package.json` declares no name.
 */
function foundryPackageId(rootDir) {
    const { manifestPath, pkg } = readPackageJson(rootDir);
    if (typeof pkg.name !== "string" || pkg.name.length === 0) {
        throw new Error(
            `package-build: ${manifestPath} declares no \`name\`, which is ` +
                `what the Foundry package id is derived from.`,
        );
    }
    return pkg.name;
}

/**
 * The version of the game system a repository ships content *for*.
 *
 * The two package kinds derive it from different places, and the distinction is
 * the whole point:
 *
 * - A **system** ships itself, so its own `package.json` version *is* the
 *   system version. That is the read to make, because a transcribed copy
 *   froze at `0.6.0` for four releases.
 * - A **module** ships content *for* someone else's system. Its own version is
 *   the module's — `sohl-thalorna` sits at `0.0.1` — so deriving from it would
 *   stamp a SoHL version that has never existed, which is worse than a frozen
 *   one that at least was once true. The honest source is the system
 *   relationship the module already declares, and specifically `verified`:
 *   `_stats.systemVersion` records what the packs were built against, not the
 *   floor they tolerate.
 *
 * @param {string} rootDir - The directory the configuration sits in.
 * @param {Record<string, unknown>} input - The configuration being resolved.
 * @returns {string} The system version to stamp.
 * @throws {Error} When a module declares no usable system relationship. A wrong
 *   `_stats.systemVersion` is invisible until something migrates on it, so this
 *   fails rather than guessing.
 */
function shippedSystemVersion(rootDir, input) {
    if (input.packageKind === "systems") {
        const { manifestPath, pkg } = readPackageJson(rootDir);
        if (typeof pkg.version !== "string" || pkg.version.length === 0) {
            throw new Error(
                `package-build: ${manifestPath} declares no \`version\`, ` +
                    `which is what a system's stats.systemVersion is derived ` +
                    `from.`,
            );
        }
        return pkg.version;
    }

    const systemId = /** @type {Record<string, unknown>} */ (input.stats ?? {}).systemId;
    const declaredSystems = /** @type {Record<string, unknown>} */ (input.relationships ?? {})
        .systems;

    // The `systems:` block declares without requiring, so it is consulted
    // first: a package that has adopted it needs no relationship, and one that
    // ships for two systems could not express itself through a relationship at
    // all. `requiresSystem` names the package-wide default when there is one;
    // otherwise a single declared system is unambiguous. With several and no
    // gate, there is no package-wide answer — each pack carries its own, and
    // {@link statsForPack} is what reads it.
    const systemsBlock = /** @type {Record<string, {compatibility?: {verified?: string}}>} */ (
        input.systems ?? {}
    );
    const systemIds = Object.keys(systemsBlock);
    if (systemIds.length) {
        const chosen =
            typeof input.requiresSystem === "string" ? input.requiresSystem
            : systemIds.length === 1 ? systemIds[0]
            : null;
        if (chosen) {
            const verified = systemsBlock[chosen]?.compatibility?.verified;
            if (typeof verified === "string" && verified.length) return verified;
        }
        // Several declared and none required: the package-wide value is
        // deliberately absent rather than one of them picked arbitrarily.
        return null;
    }

    // A module that names neither a system nor a relationship with one is
    // system-agnostic on purpose: its packs are core document types carrying no
    // system data, and it installs under any system. There is no version to
    // stamp, and inventing one would be the very thing the throw below guards
    // against. The two signals together are what separate this from a module
    // that simply forgot to declare its system.
    if (
        (systemId === undefined || systemId === null) &&
        !(Array.isArray(declaredSystems) && declaredSystems.length)
    ) {
        return null;
    }

    const systems =
        /** @type {{id?: string, compatibility?: {verified?: string}}[]} */ (
            /** @type {Record<string, unknown>} */ (input.relationships ?? {}).systems
        ) ?? [];
    const relationship = systems.find((entry) => entry?.id === systemId) ?? systems[0];
    const verified = relationship?.compatibility?.verified;

    if (typeof verified !== "string" || verified.length === 0) {
        throw new Error(
            `package-build: a module's stats.systemVersion is derived from ` +
                `the system it declares a relationship with, and this ` +
                `configuration declares none usable. Add ` +
                `\`relationships.systems\` naming ` +
                `${systemId ? `\`${systemId}\`` : "the system"} with a ` +
                `\`compatibility.verified\` version. It is not taken from ` +
                `this package's own \`package.json\` version — that is the ` +
                `module's version, and stamping it would claim a system ` +
                `version that never existed.`,
        );
    }
    return verified;
}

/**
 * Where in the configuration file a dotted field path was written.
 *
 * Only a YAML configuration has text to resolve a path against. An `.mjs` one
 * is deliberately not searched: JavaScript source fed to a YAML parser is not
 * an error — it parses as *something*, and a path could resolve to a line that
 * has nothing to do with the key. A position that is wrong is worse than none,
 * so the extension decides.
 *
 * A path that names a key the file never declared — a missing required one —
 * has no node of its own. The position then names the **mapping it belongs
 * in**, one level up and no further: that entry is a real node, and it is the
 * one the reader has to edit. Walking further would drift away from the key
 * with each step, so a top-level key that is simply absent gets no position at
 * all.
 *
 * @param {string} configPath - Absolute path of the configuration file.
 * @param {string} field - The dotted path the diagnostic names.
 * @param {Array<string|number>} [explicitPath] - Exact keys when a key contains dots.
 * @returns {{line?: number, column?: number}} Spreadable position fields,
 *   empty when nothing can be established honestly.
 */
function positionInConfig(configPath, field, explicitPath) {
    if (!/\.ya?ml$/i.test(configPath)) return {};

    let text;
    try {
        text = fs.readFileSync(configPath, "utf8");
    } catch {
        return {};
    }

    const keyPath = explicitPath ?? yamlKeyPath(field);
    if (keyPath.length === 0) return {};

    const declared = positionOfYamlPath(text, keyPath, { key: true });
    if (declared.line !== undefined) return declared;
    if (keyPath.length === 1) return {};
    return positionOfYamlPath(text, keyPath.slice(0, -1), { key: true });
}

/**
 * Attach the position of the key a configuration error names.
 *
 * Eighty-one checks across `content-config.mjs` and `config.mjs` report through
 * one `fail()`, which knows the offending key's dotted path and nothing
 * about where it was written. Locating one of them and not the rest would be
 * worse than locating none — a reader would learn that some configuration
 * errors carry a position and could not predict which — so the path rides on
 * the error and every one of them is located here, at the boundary that knows
 * which file was read.
 *
 * The message keeps its body and gains the `file:line:column: error: ` prefix
 * every other finding in this build already uses, so nothing a reader has today
 * is lost. `located` marks it done, so an error crossing two boundaries is
 * decorated once; the fields are also left on the error, for a caller that
 * wants to re-render it.
 *
 * @param {unknown} err - What was thrown.
 * @param {string} [configPath] - The configuration file that was read.
 * @returns {unknown} The same error, decorated when it named a field.
 */
export function locateConfigError(err, configPath) {
    const failure =
        /** @type {{field?: unknown, keyPath?: Array<string|number>, rule?: string, located?: boolean, message?: string, file?: string, line?: number, column?: number}} */ (
            err
        );
    if (!(err instanceof Error)) return err;
    if (failure.located || typeof failure.field !== "string" || !failure.field) {
        return err;
    }
    if (!configPath) return err;

    const at = {
        file: configPath,
        ...positionInConfig(configPath, failure.field, failure.keyPath),
    };
    Object.assign(failure, at, { located: true });
    failure.message = formatDiagnostic({
        ...at,
        severity: "error",
        message: /** @type {string} */ (failure.message),
        ...(failure.rule ? { rule: failure.rule } : {}),
    });
    return err;
}

/**
 * Turn a parsed YAML configuration into the frozen one the engine reads.
 *
 * Three fields exist in a code configuration only because a code file has to
 * *compute* what a data file can simply be told, and each is derived here from
 * where the file sits:
 *
 * - **`rootDir`** is the configuration's own directory, always. A data file
 *   cannot write `import.meta.dirname`, and any absolute path it wrote instead
 *   would be one machine's — so authoring it is rejected rather than honoured.
 * - **`itemBuilders`** is a *name* (`sohl`) — or a list of names, for a tree
 *   feeding more than one system — resolved against the built-in
 *   registries. A registry's name is the system it belongs to. A registry of a
 *   consumer's own is code, and code goes in an `.mjs` configuration.
 * - **`stats.systemVersion`** is derived from the adjacent `package.json` when
 *   the configuration does not state it. Stating it is still allowed: a
 *   repository shipping content *for* another package (a module declaring
 *   `systemId: sohl`) may need a version that is not its own.
 *
 * Everything else passes through untouched, to be validated by the one
 * validator both configuration forms end at.
 *
 * @param {unknown} data - The parsed configuration document.
 * @param {string} configPath - Absolute path of the file it was parsed from.
 * @returns {import("../content-config.mjs").ContentBuildConfig} The frozen configuration.
 * @throws {Error} When the document is not a mapping, declares `rootDir`, or
 *   names an item-builder registry this package does not ship.
 */
export function configFromData(data, configPath) {
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
        const rule = "config.document-mapping";
        throw Object.assign(
            new Error(
                formatDiagnostic({
                    file: configPath,
                    severity: "error",
                    rule,
                    message: "A configuration is a mapping of top-level keys.",
                }),
            ),
            { rule, file: configPath, located: true },
        );
    }
    const input = /** @type {Record<string, unknown>} */ ({ ...data });
    const rootDir = path.dirname(configPath);

    if (input.rootDir !== undefined) {
        throw new Error(
            `package-build: ${configPath} declares \`rootDir\`, which a data ` +
                `configuration may not: it is always the directory the file ` +
                `sits in. An absolute path written here would be one ` +
                `machine's; remove the key.`,
        );
    }
    input.rootDir = rootDir;

    // Transcribed from `package.json`, and therefore free to disagree with it.
    // Every consumer's copy matched exactly, which is what a transcription
    // looks like right up until it does not (a transcribed one freezes
    // four releases while nothing said so).
    // A documentation package has no Foundry package, so there is no id to
    // derive: the validator refuses the key by name, with a locator, and
    // deriving one here would hand it the very key it is about to refuse.
    if (input.packageKind !== DOCUMENTATION_KIND) {
        if (input.foundryPackage !== undefined) {
            throw new Error(
                `package-build: ${configPath} declares \`foundryPackage\`, which ` +
                    `a data configuration may not: it is the \`name\` of the ` +
                    `\`package.json\` beside it. Remove the key.`,
            );
        }
        input.foundryPackage = foundryPackageId(rootDir);
    }

    // `homepage` is `package.json`'s own, transcribed, and read regardless of
    // `packageKind`: a documentation package publishes a site too, and needs
    // it for that.
    if (input.homepage !== undefined) {
        throw new Error(
            `package-build: ${configPath} declares \`homepage\`, which a data ` +
                `configuration may not: it is \`package.json\`'s own \`homepage\`. ` +
                `Remove the key.`,
        );
    }
    const { pkg } = readPackageJson(rootDir);
    if (pkg.homepage !== undefined) input.homepage = pkg.homepage;

    if (input.itemBuilders !== undefined) {
        const declared = input.itemBuilders;
        const known = Object.keys(ITEM_BUILDER_REGISTRIES).join(", ");
        // One name or several. A repository feeding two systems needs both
        // vocabularies, and one registry can only carry one; the scalar
        // form every existing configuration uses is the one-element case and
        // means exactly what it always did.
        const names = Array.isArray(declared) ? declared : [declared];
        const resolved = names.map((named, index) => {
            const where = Array.isArray(declared) ? `itemBuilders[${index}]` : "itemBuilders";
            if (typeof named !== "string") {
                throw new Error(
                    `package-build: ${configPath} must name its \`${where}\` ` +
                        `registry as a string — the registry is code, and data ` +
                        `cannot carry it. Known registries: ${known}; a registry ` +
                        `of your own goes in ${CONFIG_BASENAME}.mjs.`,
                );
            }
            const load = ITEM_BUILDER_REGISTRIES[named];
            if (!load) {
                throw new Error(
                    `package-build: ${configPath} names the \`${where}\` ` +
                        `registry "${named}", which this package does not ship. ` +
                        `Known registries: ${known}. To supply your own, declare ` +
                        `it in ${CONFIG_BASENAME}.mjs.`,
                );
            }
            // A shipped registry's *name* is the system it belongs to, which is
            // what lets a data configuration declare a set without carrying the
            // system id a second time.
            return { system: named, builders: load() };
        });
        // The scalar form stays the flat, system-less registry it has always
        // resolved to. Wrapping it as a one-entry set would be tidier and would
        // change what every existing configuration means — `itemBuildersBySystem`
        // would gain an entry the consumer never declared.
        input.itemBuilders = Array.isArray(declared) ? resolved : resolved[0].builders;
    }

    const stats = input.stats;
    // Skipped for a documentation package, which stamps no `_stats` and
    // declares no system to take a version from: the derivation would throw a
    // bare error about a missing system relationship, burying the located
    // refusal of the `stats:` key that is the finding an author needs.
    if (
        input.packageKind !== DOCUMENTATION_KIND &&
        stats !== null &&
        typeof stats === "object" &&
        !Array.isArray(stats)
    ) {
        const declared = /** @type {Record<string, unknown>} */ (stats);
        // `stats.systemId` and `stats.systemVersion` are both refused by
        // `defineConfig`, which reports them with a locator — so nothing is
        // rejected here. This half only supplies the value the validator cannot
        // compute: resolving a system package's version means reading the
        // adjacent `package.json`, and `defineConfig` performs no I/O.
        //
        // Passed under a symbol so the channel is not a second, forgeable
        // spelling of the key that was just refused (see
        // {@link DERIVED_SYSTEM_VERSION}).
        input.stats = {
            ...declared,
            [DERIVED_SYSTEM_VERSION]: shippedSystemVersion(rootDir, input),
        };
    }

    try {
        const config = defineConfig(/** @type {never} */ (input));
        configSources.set(config, configPath);
        return config;
    } catch (err) {
        // Every `fail()` in the validator names a key and knows nothing about
        // the file; this is where the two meet.
        throw locateConfigError(err, configPath);
    }
}

/**
 * Load an `.mjs` configuration — one that called `defineConfig` itself.
 *
 * @param {string} configPath - Absolute path of the file.
 * @returns {import("../content-config.mjs").ContentBuildConfig} What it exported.
 * @throws {Error} When its module graph uses top-level `await`, which a
 *   synchronously-read configuration cannot.
 */
function loadCodeConfig(configPath) {
    let module;
    try {
        module = require(configPath);
    } catch (err) {
        // A code configuration calls `defineConfig` itself, so its rejections
        // arrive here. There is no YAML to locate into, but the file is known —
        // `locateConfigError` names it and drops the line.
        locateConfigError(err, configPath);
        if (/** @type {{ code?: string }} */ (err)?.code === "ERR_REQUIRE_ASYNC_MODULE") {
            throw new Error(
                `package-build: ${configPath} (or something it imports) uses ` +
                    `top-level await, which the configuration cannot: it is ` +
                    `read synchronously so that reading a configured value ` +
                    `stays an ordinary expression. Move the awaited work into ` +
                    `the build that consumes the configuration.`,
                { cause: err },
            );
        }
        throw err;
    }
    const config = module.default ?? module;
    if (config && typeof config === "object") configSources.set(config, configPath);
    return config;
}

/** The loaded configuration, memoised — the file is read at most once. */
let loaded;

/** The file {@link loadPackConfig} read, alongside the memoised result. */
let loadedFrom;

/**
 * The consuming repository's resolved, frozen configuration.
 *
 * Every engine module that needs a configured value calls this, rather than
 * hoisting one at import: that is what keeps the library importable without a
 * configuration. The result is memoised, so calling it in a default
 * parameter — the usual spelling here — costs one property read per call.
 *
 * @returns {import("../content-config.mjs").ContentBuildConfig} The frozen configuration.
 * @throws {Error} When no configuration file can be found, or the one named
 *   cannot be loaded. Absence is a defect, not a fallback: without it the
 *   compilers know neither what to compile nor where to put it.
 */
export function loadPackConfig() {
    if (loaded) return loaded;

    const explicit = process.env.PACKAGE_BUILD_CONFIG;
    const found = explicit ? undefined : resolveConfigFile();
    let configPath = explicit ? path.resolve(explicit) : found.path;

    if (!configPath || !fs.existsSync(configPath)) {
        throw new Error(
            explicit ?
                `package-build: PACKAGE_BUILD_CONFIG names ${configPath}, ` +
                    `which does not exist.`
                // Both origins, because either walk could have found one and
                // naming only the module's would send a reader looking inside
                // `node_modules/` for a file that belongs in their own root.
            :   `package-build: no ${CONFIG_FILENAMES.join(" or ")} found at ` +
                    `or above ${process.cwd()}, nor at or above ` +
                    `${import.meta.dirname}. A consuming repository declares ` +
                    `its build in one file at its root; set ` +
                    `PACKAGE_BUILD_CONFIG to name it elsewhere.`,
        );
    }

    // An explicit name is followed through any symlink, so the configuration's
    // root agrees with `process.cwd()`, which is always a real path, and
    // diagnostic paths relative to one read relative to the other.
    if (explicit) configPath = fs.realpathSync(configPath);

    // Two different files, one of which is about to be ignored. Said out loud
    // because the alternative is a build that reads the parent
    // checkout's configuration, compiles the parent's tree, and reports it only
    // in absolute paths nobody rereads. A warning rather than an error — the
    // shape is legitimate, and the working directory's answer is the right one
    // — but never silence.
    if (warnsOfIgnoredConfig(found)) {
        emitDiagnostic({
            severity: "warning",
            rule: "config.shadowed-configuration",
            message:
                `package-build: reading ${found.fromCwd}, the configuration ` +
                `above this working directory. The installed ` +
                `@heroiclands/package-build sits under a different ` +
                `repository, whose own ${found.fromModule} is being ignored — ` +
                `usually because this tree has no \`node_modules\` of its own ` +
                `and resolved the toolchain out of a parent checkout. Run ` +
                `\`npm ci\` here, or set PACKAGE_BUILD_CONFIG, to say which ` +
                `tree is meant.`,
        });
    }

    loaded = readPackConfig(configPath);
    loadedFrom = configPath;
    return loaded;
}

/**
 * Whether the two walks found different files and the module's is one a build
 * would have read. The configuration at the root of the package holding this
 * module is the toolchain's own documentation configuration; it belongs to no
 * consuming repository and is never ignored on anyone's behalf.
 *
 * @param {{fromCwd?: string, fromModule?: string}|undefined} found - The walks' answers.
 * @param {string} [moduleDir] - The directory this module sits in.
 * @returns {boolean}
 */
export function warnsOfIgnoredConfig(found, moduleDir = import.meta.dirname) {
    if (!found?.fromCwd || !found.fromModule || found.fromCwd === found.fromModule) return false;
    return path.dirname(found.fromModule) !== path.dirname(moduleDir);
}

/**
 * The resolved, frozen configuration one file declares.
 *
 * {@link loadPackConfig} reads the file the working directory resolves to and
 * keeps it; this reads the file named, every time, for a caller working on a
 * repository other than the one it stands in.
 *
 * @param {string} configPath - Absolute path of the configuration file.
 * @returns {import("../content-config.mjs").ContentBuildConfig} The frozen configuration.
 * @throws {Error} As {@link loadPackConfig}, when the file cannot be loaded.
 */
export function readPackConfig(configPath) {
    if (configPath.endsWith(".mjs")) return loadCodeConfig(configPath);
    let text;
    try {
        text = fs.readFileSync(configPath, "utf8");
    } catch (cause) {
        const rule = "config.file-unreadable";
        const systemError = /** @type {NodeJS.ErrnoException} */ (cause);
        const detail =
            typeof systemError?.message === "string" ? systemError.message : String(cause);
        throw Object.assign(
            new Error(
                formatDiagnostic({
                    file: configPath,
                    severity: "error",
                    rule,
                    message: `The configuration file cannot be read: ${detail}`,
                }),
                { cause },
            ),
            { rule, file: configPath, located: true, code: systemError?.code },
        );
    }
    const lineCounter = new YAML.LineCounter();
    const document = YAML.parseDocument(text, { lineCounter, prettyErrors: false });
    /** @param {number} offset */
    const position = (offset) => {
        if (!Number.isInteger(offset)) return {};
        const at = lineCounter.linePos(offset);
        return { line: at.line, column: at.col };
    };
    const warningRules = {
        TAG_RESOLVE_FAILED: "config.yaml-tag",
        BAD_INDENT: "config.yaml-flow-indentation",
        BAD_DIRECTIVE: "config.yaml-directive",
        BAD_ALIAS: "config.yaml-ambiguous-alias",
        BAD_COLLECTION_TYPE: "config.yaml-collection-tag",
    };
    for (const warning of document.warnings) {
        emitDiagnostic({
            file: configPath,
            ...position(warning.pos?.[0]),
            severity: "warning",
            rule: warningRules[warning.code],
            message: warning.message,
        });
    }
    if (document.errors.length) {
        const findings = document.errors.map((error) => ({
            file: configPath,
            ...position(error.pos?.[0]),
            severity: /** @type {const} */ ("error"),
            rule:
                error.code === "DUPLICATE_KEY" ? "config.yaml-duplicate-key" : "config.yaml-syntax",
            message: error.message,
        }));
        const first = findings[0];
        const { message: _message, ...metadata } = first;
        throw Object.assign(new Error(formatDiagnostic(first)), metadata, {
            located: true,
            findings,
        });
    }
    /** @type {Array<{file: string, line?: number, column?: number, severity: "error", rule: string, message: string}>} */
    const unresolved = [];
    const anchors = new Map();
    const aliasTargets = new WeakMap();
    YAML.visit(document, (_key, node) => {
        if (YAML.isAlias(node)) {
            const target = anchors.get(node.source);
            if (target) {
                aliasTargets.set(node, target);
                return;
            }
            unresolved.push({
                file: configPath,
                ...position(node.range?.[0]),
                severity: "error",
                rule: "config.yaml-unresolved-alias",
                message: `The alias *${node.source} has no preceding anchor.`,
            });
        } else if (YAML.isNode(node) && node.anchor) {
            anchors.set(node.anchor, node);
        }
    });
    if (unresolved.length) {
        const first = unresolved[0];
        const { message: _message, ...metadata } = first;
        throw Object.assign(new Error(formatDiagnostic(first)), metadata, {
            located: true,
            findings: unresolved,
        });
    }
    // The YAML converter stringifies object keys when producing objects.
    // Report them from the syntax tree so each warning has an authored location.
    YAML.visit(document, {
        Pair(_key, pair, path) {
            const parent = path.at(-1);
            const keepsObjectKeys =
                parent?.tag === "tag:yaml.org,2002:set" || parent?.tag === "tag:yaml.org,2002:omap";
            const key = YAML.isAlias(pair.key) ? aliasTargets.get(pair.key) : pair.key;
            if (!keepsObjectKeys && YAML.isCollection(key)) {
                emitDiagnostic({
                    file: configPath,
                    ...position(pair.key?.range?.[0]),
                    severity: "warning",
                    rule: "config.yaml-collection-key",
                    message: "A collection used as a mapping key is converted to a string.",
                });
            }
            if (
                !keepsObjectKeys &&
                YAML.isScalar(key) &&
                key.value !== null &&
                typeof key.value === "object"
            ) {
                emitDiagnostic({
                    file: configPath,
                    ...position(pair.key?.range?.[0]),
                    severity: "warning",
                    rule: "config.yaml-object-key",
                    message: "An object-valued mapping key is converted to a string.",
                });
            }
            const merges = document.schema.tags.some(
                (tag) => tag.tag === "tag:yaml.org,2002:merge" && tag.default,
            );
            if (
                !merges ||
                parent?.tag === "tag:yaml.org,2002:omap" ||
                !YAML.isScalar(pair.key) ||
                !(
                    (pair.key.value === "<<" && (!pair.key.type || pair.key.type === "PLAIN")) ||
                    (typeof pair.key.value === "symbol" && pair.key.value.description === "<<")
                )
            )
                return;
            const resolve = (node) => (YAML.isAlias(node) ? aliasTargets.get(node) : node);
            const source = resolve(pair.value);
            const values = YAML.isSeq(source) ? source.items : [source];
            const invalidIndex = values.findIndex((value) => !YAML.isMap(resolve(value)));
            if (invalidIndex !== -1) {
                const invalid = values[invalidIndex];
                const rule = "config.yaml-merge-source";
                const finding = {
                    file: configPath,
                    ...position(invalid?.range?.[0] ?? pair.key.range?.[0]),
                    severity: /** @type {const} */ ("error"),
                    rule,
                    message: "A YAML merge source must be a mapping or an alias to one.",
                };
                const { message: _message, ...metadata } = finding;
                throw Object.assign(new Error(formatDiagnostic(finding)), metadata, {
                    located: true,
                });
            }
        },
    });
    document.options.logLevel = "silent";
    let data;
    try {
        data = document.toJS();
    } catch (cause) {
        if (!(cause instanceof Error)) throw cause;
        const rule =
            cause instanceof ReferenceError ? "config.yaml-alias-limit" : "config.yaml-conversion";
        throw Object.assign(
            new Error(
                formatDiagnostic({
                    file: configPath,
                    severity: "error",
                    rule,
                    message: cause.message,
                }),
                {
                    cause,
                },
            ),
            { file: configPath, rule, located: true },
        );
    }
    return configFromData(data, configPath);
}

/**
 * The file {@link loadPackConfig} resolved the configuration from.
 *
 * A diagnostic about a *configured* value has to name the file it was declared
 * in, and re-deriving that path at the point of the finding would be a second
 * resolution free to disagree with the first — the `PACKAGE_BUILD_CONFIG`
 * override, the upward walk and the one-file-per-directory rule all have to
 * come out the same way. This reports the path actually read.
 *
 * @returns {string} Its absolute path.
 * @throws {Error} As {@link loadPackConfig}, when there is no configuration.
 */
export function packConfigPath() {
    loadPackConfig();
    return /** @type {string} */ (loadedFrom);
}
