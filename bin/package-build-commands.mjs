/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The `package-build` command line — clean, stage, check, package, deploy.
 *
 * Each job a consuming repository needs is a command here, configured by the
 * reserved `packageBuild:` section of `package-build.config.yaml`, so no
 * repository carries a wrapper script that states a literal the configuration
 * already declares. The configuration is resolved when a command runs and
 * never at module scope, so `--version` and `--help` answer in a directory
 * with no configuration at all. Running an actual command still resolves it,
 * and still fails loudly when it is missing.
 *
 * A capability with a single operation is a bare command (`clean`, `assets`,
 * `manifest`, `release`, `deploy <stage>`); one with several takes a positional
 * action (`lang check`, `bundle check`), so each operation is addressed under
 * its capability.
 *
 * The library modules stay import-safe: argv parsing, the environment, writes
 * to the filesystem and the process exit code live in the `bin/` command
 * modules, so a consuming repository's build or a test can call a library
 * module without any of them happening.
 *
 * `npx package-build --help` lists every command, and `docs/commands.md`
 * documents each one. A consuming repository wraps the commands it uses as
 * npm scripts, for example `"clean": "package-build clean"` or
 * `"push:qa": "package-build deploy qa"`.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { globSync } from "glob";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";

import { loadPackageBuildConfig } from "../config.mjs";
import { loadAssetTransform, stagePackageBuildAssets } from "../engine/build-assets.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { privateArtRoots } from "../engine/art-inputs.mjs";
import { assertPrivateArtRoots, shippingAssetRecords } from "../engine/art-masters.mjs";
import { artPackageNames } from "../engine/art-packages.mjs";
import { isErrorFinding } from "../engine/reference-warnings.mjs";
import { checkRecipeEnvironment } from "../engine/recipe-environment.mjs";
import { hasImageRecipes, recipesFor, renderRecipeSet } from "../engine/image-recipe-build.mjs";
import { renderArtMasters } from "../engine/art-master-render.mjs";
import {
    emitDiagnostic,
    formatDiagnostic,
    ruleLessDiagnosticCount,
} from "../engine/diagnostics.mjs";
import { writeSiteRoot } from "../engine/site-root.mjs";
import { DEPLOY_ROOT } from "../engine/site-config.mjs";
import { compilesFoundryDocuments, siteBase } from "../content-config.mjs";
import { findConfigFile, loadPackConfig, packConfigPath } from "../engine/pack-config.mjs";
import { createRepositoryExceptionStage } from "../engine/exception-run.mjs";
import { BUILD_ARTIFACT_DIRS, cleanBuildArtifacts, resetStage } from "../stage.mjs";
import {
    CDN_ENV,
    INTERNAL_CDN_HOST,
    internalStore,
    cdnCredentials,
    noteArtFindings,
    noteArtReferences,
    publicStore,
    publishToCdn,
    s3Store,
    setFileProblem,
} from "../engine/cdn-publish.mjs";
import {
    planCdnFromWebsite,
    planWebsiteImages,
    readWebsiteZip,
    verifyWebsiteChecksum,
    writeWebsiteZip,
} from "../engine/website-images.mjs";
import { buildSchemaArtifact } from "../engine/schema-extract.mjs";
import { emitCalendarArtifacts } from "../engine/calendar-artifacts.mjs";
import { dateFromCalendar, dateToCalendar } from "../engine/date-conversion.mjs";
import { walkMarkdownTree } from "../engine/helpers.mjs";
import { reckoningContext } from "../engine/reckoning-markers.mjs";
import { SCHEMA_ARTIFACT_FILE } from "../engine/foreign-catalog.mjs";
import { validateLangSource } from "../lang.mjs";
import { lintYaml } from "../engine/yaml-lint.mjs";
import { lintChangesetText, lintReleaseText } from "../engine/changelog-lint.mjs";
import { groupChangelogText } from "../engine/changelog-group.mjs";
import { readChangelogLabels } from "../engine/changelog-labels.mjs";
import { bumpDependencies } from "../engine/dependency-bump.mjs";
import {
    analyzeCoverage,
    collectScriptReferences,
    collectTemplateReferences,
    keyRootsOf,
    mergeReferences,
} from "../coverage.mjs";
import { findHardcodedText, findTemplateSyntaxErrors } from "../templates.mjs";
import { checkBundleLoading } from "../bundle.mjs";
import { packRelease } from "../release.mjs";
import { assertNotCheckBuild } from "../engine/check-build.mjs";
import { writeManifest } from "../manifest.mjs";
import { deployStage, resolveStage } from "../deploy.mjs";
import {
    CONTAINER_ACTIONS,
    containerAction,
    containerRemovalCommand,
    containerTreeRemover,
    dataEnvVar,
    resolveContainer,
} from "../container.mjs";
import { E2E_MODES, e2eFast, e2eRun, e2eSweep, seedTestWorld } from "../e2e.mjs";
import { reportFindings } from "./report.mjs";
import { formatGenerated } from "../engine/format-generated.mjs";
import {
    checkProject,
    initializeProject,
    INIT_KINDS,
    INIT_LICENSES,
} from "../engine/project-init.mjs";
import { registerEncodingCommands } from "./encoding-commands.mjs";
import { registerContentCommands } from "./content-commands.mjs";

// A diagnostic with no rule is reported as an error; the exit status says so too.
process.once("exit", () => {
    if (ruleLessDiagnosticCount() > 0 && !process.exitCode) process.exitCode = 1;
});

/**
 * How many unreferenced keys a run prints before it summarizes the rest.
 *
 * Enough to see the shape of the problem, few enough that the errors above
 * them are still on the screen.
 */
const ADVISORY_PREVIEW = 20;

/** Replay pull-request workflow commands in Docker or on the host. */
function ciCommand() {
    return {
        command: "ci",
        describe: "Replay pull-request workflow commands",
        builder: (y) =>
            y.option("native", {
                type: "boolean",
                default: false,
                describe: "Run in the current working tree without Docker",
            }),
        handler: handler(async (args) => {
            const script = fileURLToPath(
                new URL(
                    args.native ? "../ci/ci-steps.mjs" : "../ci/ci-docker.mjs",
                    import.meta.url,
                ),
            );
            const top = spawnSync("git", ["rev-parse", "--show-toplevel"], {
                encoding: "utf8",
            });
            const root = top.status === 0 ? top.stdout.trim() : process.cwd();
            const result = spawnSync(process.execPath, [script], {
                cwd: root,
                stdio: "inherit",
            });
            if (result.error) throw result.error;
            if (result.status !== 0) process.exitCode = 1;
        }),
    };
}

/** Initialize a repository from anywhere, including outside a Git checkout. */
function initCommand() {
    return {
        command: "init [directory]",
        describe: "Create or check a content package with site and book targets",
        builder: (y) =>
            y
                .positional("directory", {
                    type: "string",
                    describe: "Directory to initialize or check (default: current directory)",
                })
                .option("check", {
                    type: "boolean",
                    default: false,
                    describe: "Check an existing package without writing files",
                })
                .option("kind", {
                    type: "string",
                    choices: INIT_KINDS,
                    describe: "Package kind",
                })
                .option("name", { type: "string", describe: "npm and Foundry package name" })
                .option("title", { type: "string", describe: "Human-readable package title" })
                .option("description", { type: "string", describe: "Package and site description" })
                .option("author", { type: "string", describe: "Author credited in the package" })
                .option("license", {
                    type: "string",
                    choices: INIT_LICENSES,
                    describe: "Original or unofficial fan-material license template",
                })
                .option("core-minimum", {
                    type: "string",
                    default: "14.359",
                    describe: "Minimum Foundry core version for a Foundry package",
                })
                .option("core-verified", {
                    type: "string",
                    default: "14.364",
                    describe: "Verified Foundry core version for a Foundry package",
                }),
        handler: handler(async (args) => {
            const root = path.resolve(args.directory ?? process.cwd());
            if (args.check) {
                const findings = checkProject(root);
                for (const { file, line, column, message, rule } of findings) {
                    console.error(
                        formatDiagnostic({
                            file: path.join(root, file),
                            line,
                            column,
                            severity: "error",
                            rule,
                            message,
                        }),
                    );
                }
                if (findings.length) process.exitCode = 1;
                else console.log(`package-build: ${root} is ready to build.`);
                return;
            }
            const defaults = {
                name: path.basename(root),
                title: path
                    .basename(root)
                    .replaceAll("-", " ")
                    .split(" ")
                    .map((word) => word[0]?.toUpperCase() + word.slice(1))
                    .join(" "),
                kind: "modules",
                license: "original",
            };
            const answers = {
                name: args.name,
                title: args.title,
                description: args.description,
                author: args.author,
                kind: args.kind,
                license: args.license,
            };
            const questions = ["name", "title", "description", "author", "kind", "license"];
            if (questions.some((key) => !answers[key])) {
                if (!process.stdin.isTTY) {
                    const missing = questions.filter((key) => !answers[key]);
                    throw new Error(
                        `init: supply ${missing.map((key) => `--${key}`).join(", ")} when input is not interactive`,
                    );
                }
                const input = createInterface({ input: process.stdin, output: process.stdout });
                try {
                    for (const key of questions) {
                        if (answers[key]) continue;
                        const fallback = defaults[key];
                        const value = await input.question(
                            `${key}${fallback ? ` [${fallback}]` : ""}: `,
                        );
                        answers[key] = value.trim() || fallback;
                    }
                } finally {
                    input.close();
                }
            }
            const files = await initializeProject(root, {
                ...answers,
                version: ownVersion(),
                coreMinimum: args.coreMinimum,
                coreVerified: args.coreVerified,
            });
            console.log(`package-build: created ${files.length} files in ${root}.`);
            console.log("Run `npm install`, then `npm run lint`.");
            console.log("Use `npm run build:site`, `npm run serve:site`, or `npm run build:book`.");
        }),
    };
}

/**
 * This package's own version, for `--version`.
 *
 * Read from this package's manifest rather than left to yargs, which defaults
 * to the *nearest* `package.json` walking up from the working directory —
 * inside a consuming repository that is the consumer's, so the CLI would report
 * the consumer's version instead of the toolchain's.
 *
 * @returns {string} The `version` field of this package's manifest.
 */
function ownVersion() {
    return JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}

/**
 * Report a failure the way a build should: one line, no stack, non-zero exit.
 *
 * @param {unknown} err - What went wrong.
 * @returns {never}
 */
function die(err) {
    const message = err instanceof Error ? err.message : String(err);
    // A located diagnostic already starts with `file:line:column:`, which is
    // exactly the position a parser reads the path from — prefixing it would
    // yield a filename no editor can open.
    console.error(
        /** @type {{located?: boolean}} */ (err)?.located ? message : `package-build: ${message}`,
    );
    process.exit(1);
}

/**
 * Wrap a command handler so every failure is reported the same way.
 *
 * yargs' own `.fail()` sees a *synchronous* handler's throw but not an async
 * one's rejection, so without this a `clean` failure printed one clean line and
 * a `deploy` failure printed a stack trace. A build's diagnostics should not
 * depend on whether the command it ran happened to await something.
 *
 * @param {(args: object) => unknown} run - The handler body.
 * @returns {(args: object) => Promise<void>} The wrapped handler.
 */
function handler(run) {
    return async (args) => {
        try {
            await run(args);
        } catch (err) {
            for (const finding of err?.findings ?? []) {
                console.error(
                    formatDiagnostic({
                        ...finding,
                        file: path.relative(process.cwd(), path.resolve(finding.file)),
                    }),
                );
            }
            die(err);
        }
    };
}

/**
 * Load the repository's environment files.
 *
 * Done inside a handler rather than at module scope: `--help` and `--version`
 * must answer in a directory with no environment file — or no configuration —
 * at all.
 *
 * @param {object} config - The resolved package-build configuration.
 * @returns {Promise<void>} Once `.env.local` and `.env` have been applied.
 */
async function loadEnvironment(config) {
    const dotenv = await import("dotenv");
    dotenv.config({
        path: path.join(config.rootDir, ".env.local"),
        quiet: true,
    });
    dotenv.config({ path: path.join(config.rootDir, ".env"), quiet: true });
}

/**
 * The repository's own `package.json`.
 *
 * @param {object} config - The resolved package-build configuration.
 * @returns {object} The parsed manifest.
 */
function readPackageJson(config) {
    return JSON.parse(fs.readFileSync(path.join(config.rootDir, "package.json"), "utf8"));
}

/**
 * Everything the user typed after an `e2e` action, verbatim.
 *
 * Read from the raw arguments rather than from yargs, because most of it is not
 * this command line's to interpret: `--spec`, `--browser`, a `--` passthrough
 * and whatever else belongs to the repository's suite. Parsing it here would
 * mean this package learning the flags of a runner it deliberately knows
 * nothing about.
 *
 * @param {string} action - The action that was run.
 * @returns {string[]} The arguments after it.
 */
function e2eTail(action) {
    const raw = hideBin(process.argv);
    const at = raw.indexOf(action);
    return at === -1 ? [] : raw.slice(at + 1);
}

/**
 * `clean` — remove this repository's build artifacts.
 *
 * The conventional artifact directories are the library's; a repository that
 * generates more (a site's `content/`, `public/` and `resources/`) names them
 * in `packageBuild.clean.extra` rather than reimplementing the walk, which is
 * what every consumer's `clean.mjs` did.
 *
 * @returns {object} The yargs command module.
 */
function cleanCommand() {
    return {
        command: "clean",
        describe: "Remove build artifacts",
        builder: (y) =>
            y.option("distclean", {
                type: "boolean",
                default: false,
                describe: "Also remove node_modules",
            }),
        handler: handler((args) => {
            const config = loadPackageBuildConfig();
            const art = loadPackConfig().art;
            const roots = [...(art?.masterRoots ?? []), ...(art?.componentRoots ?? [])];
            assertPrivateArtRoots(
                roots,
                [
                    ...BUILD_ARTIFACT_DIRS,
                    ...config.cleanExtra,
                    ...(args.distclean ? ["node_modules"] : []),
                ].map((dir) => path.resolve(config.rootDir, dir)),
                { inspectChildren: false },
            );
            const removed = cleanBuildArtifacts(config.rootDir, {
                includeNodeModules: args.distclean,
                extra: config.cleanExtra,
            });
            for (const dir of removed) console.log(`Removed ${dir}`);
            if (!removed.length) console.log("Nothing to clean.");
        }),
    };
}

/**
 * `cache prune` — remove the expanded artwork archives no build has used for
 * the prune window. `cache discard <names..>` — remove the named expanded
 * archives, so the next build downloads and verifies them again.
 *
 * Both run outside a repository as well; inside one, the repository's
 * `packageBuild.cache.pruneDays` sets the prune window unless
 * `PACKAGE_BUILD_CACHE_DAYS` does.
 *
 * @returns {object} The yargs command module.
 */
function cacheCommand() {
    return {
        command: "cache <action> [names..]",
        describe: "Manage the shared download cache",
        builder: (y) =>
            y
                .positional("action", {
                    choices: ["prune", "discard"],
                    describe:
                        "prune: remove expanded artwork archives unused for the prune window; " +
                        "discard: remove the named expanded artwork archives",
                })
                .positional("names", {
                    type: "string",
                    array: true,
                    describe: "The expanded archive directories to discard, <zip name>-<sha256>",
                })
                .option("yes", {
                    type: "boolean",
                    default: false,
                    describe:
                        "Remove what the prune plan lists; without it prune only prints the plan",
                })
                .epilog(
                    "PACKAGE_BUILD_CACHE_DAYS sets the prune window in days, over the repository's " +
                        "packageBuild.cache.pruneDays; the default is 3.",
                ),
        handler: handler(async (args) => {
            const {
                cacheDiscardLines,
                cachePruneDays,
                cachePrunePlanLines,
                discardCacheDirectories,
                pruneCache,
            } = await import("../engine/cache-prune.mjs");
            const names = args.names ?? [];
            if (args.action === "discard") {
                if (args.yes) throw new Error("cache discard takes no --yes");
                const result = await discardCacheDirectories({ names });
                for (const line of cacheDiscardLines(result)) console.log(line);
                if (result.inUse.length || result.leftover.length) process.exitCode = 1;
                return;
            }
            if (names.length) throw new Error("cache prune takes no directory names");
            const configured = process.env.PACKAGE_BUILD_CONFIG || findConfigFile(process.cwd());
            const setting = configured ? loadPackageBuildConfig().cachePruneDays : null;
            const plan = await pruneCache({ days: cachePruneDays({ setting }), yes: args.yes });
            for (const line of cachePrunePlanLines(plan)) console.log(line);
        }),
    };
}

/** Stage the configured package assets. */
function assetsCommand() {
    return {
        command: "assets",
        describe: "Stage static assets into the package root",
        builder: (y) => y,
        handler: handler(() => stagePackageBuildAssets()),
    };
}

/** Clear the package stage before a complete build writes to it. */
function stageCommand() {
    return {
        command: "stage <action>",
        describe: "Manage the assembled Foundry package stage",
        builder: (y) =>
            y.positional("action", {
                choices: ["reset"],
                describe: "Remove the configured stage directory",
            }),
        handler: handler(() => {
            const config = loadPackageBuildConfig();
            assertPrivateArtRoots(
                privateArtRoots(loadPackConfig()),
                [path.resolve(config.rootDir, config.stageDir)],
                { inspectChildren: false },
            );
            const removed = resetStage(config.rootDir, config.stageDir);
            console.log(removed ? `Removed ${config.stageDir}` : "Stage is already empty.");
        }),
    };
}

/** Emit the package's calendar definitions from its content index. */
function calendarsCommand() {
    return {
        command: "calendars",
        describe: "Emit calendar definitions and Calendaria import files",
        builder: (y) =>
            y.option("calendaria-version", {
                type: "string",
                demandOption: true,
                describe: "Calendaria import format version",
            }),
        handler: handler((args) => {
            const config = loadPackConfig();
            assertPrivateArtRoots(privateArtRoots(config), [
                path.join(config.rootDir, "build", "calendars"),
            ]);
            const result = emitCalendarArtifacts({
                config,
                calendariaVersion: args.calendariaVersion,
            });
            console.log(`✅ ${result.calendars} calendars emitted (${result.files} files).`);
        }),
    };
}

/** Read the current content tree so conversion uses its authored calendars. */
function calendarConversionContext() {
    const config = loadPackConfig();
    if (!fs.existsSync(config.paths.content))
        throw new Error(`no content tree at ${config.paths.content}`);
    const notes = [
        ...walkMarkdownTree(config.paths.content, {
            skipDirectories: config.skipDirectories,
        }),
    ].map(({ frontmatter, absPath }) => ({ fm: frontmatter, file: absPath }));
    const context = reckoningContext({ notes });
    const error = context.findings.find((finding) => finding.severity === "error");
    if (error) throw Object.assign(new Error(formatDiagnostic(error)), { located: true });
    if (!Number.isSafeInteger(context.daysPerYear) || context.daysPerYear < 1)
        throw new Error("the content tree needs a world with data.year.days");
    return context;
}

/** Convert a calendar day to the world's canonical year and day. */
function datefromCommand() {
    return {
        command: "datefrom <calendar> <date>",
        describe: "Convert a calendar date to its canonical value",
        builder: (y) =>
            y
                .positional("calendar", {
                    type: "string",
                    describe: "Calendar Address or shortcode",
                })
                .positional("date", {
                    type: "string",
                    describe: "Day written in that calendar's std format (or first named format)",
                }),
        handler: handler((args) => {
            console.log(dateFromCalendar(args.calendar, args.date, calendarConversionContext()));
        }),
    };
}

/** Express a canonical day in the covering era of a calendar. */
function datetoCommand() {
    return {
        command: "dateto <calendar> <canonical-date>",
        describe: "Convert a canonical day to a calendar date",
        builder: (y) =>
            y
                .positional("calendar", {
                    type: "string",
                    describe: "Calendar Address or shortcode",
                })
                .positional("canonical-date", {
                    type: "string",
                    describe: "Canonical <year>.<day>[:HHMMSS]",
                })
                .option("format", {
                    type: "string",
                    describe: "Named calendar format; defaults to std or the first declared format",
                }),
        handler: handler((args) => {
            console.log(
                dateToCalendar(
                    args.calendar,
                    args.canonicalDate,
                    calendarConversionContext(),
                    args.format,
                ),
            );
        }),
    };
}

/** Check a project's declarations with library checks enabled. */
function typesCheckCommand() {
    return {
        command: "check",
        describe: "Check project declaration files with TypeScript library checks enabled",
        builder: (yargs) =>
            yargs
                .option("project", {
                    describe: "TypeScript project file.",
                    type: "string",
                    default: "tsconfig.json",
                })
                .option("exports", {
                    describe: "Include every declaration entry point in package.json exports.",
                    type: "boolean",
                    default: false,
                }),
        handler: handler(async (args) => {
            const { checkDeclarations } = await import("../engine/declaration-check.mjs");
            const findings = checkDeclarations(args.project, { exports: args.exports }).map(
                (finding) => ({
                    ...finding,
                    file: path.relative(process.cwd(), finding.file),
                }),
            );
            if (reportFindings(findings, {}) > 0) process.exitCode = 1;
            else console.log("Package declarations are valid.");
        }),
    };
}

/** Check project declaration files. */
function typesCommand() {
    return {
        command: "types <action>",
        describe: "Check TypeScript declarations",
        builder: (yargs) => yargs.command(typesCheckCommand()).demandCommand(1).strict(),
        handler: () => {},
    };
}

/**
 * `schema` — publish this package's DataModel field sets as `schema.json`.
 *
 * The producing half of the check `package-build lint` runs: Foundry discards
 * an unknown `system` key at construction and says nothing, so a content build
 * needs to know what a document will actually receive. It cannot ask a
 * running Foundry, and it cannot read `defineSchema()` from a sibling checkout,
 * so the system publishes the field sets as data — the same shape the link
 * manifest already uses for addresses.
 *
 * Writes under `build/`, alongside every other generated artifact: a release
 * publishes it beside the archive and the manifest (see `package-build
 * release`), and `packageBuild.assets` carries it into the staged tree from
 * there. There is nothing committed to compare it against, so there is no
 * `--check`.
 *
 * @returns {object} The yargs command module.
 */
function schemaCommand() {
    return {
        command: "schema",
        describe: "Publish this package's DataModel field sets as schema.json",
        builder: (y) => y,
        handler: handler(async () => {
            const config = loadPackageBuildConfig();
            if (!config.schema.length) {
                console.log(
                    "package-build: no `packageBuild.schema` declared; " + "nothing to publish.",
                );
                return;
            }

            const pkg = readPackageJson(config);
            const artifact = buildSchemaArtifact({
                rootDir: config.rootDir,
                registries: config.schema,
                packageId: config.packageId,
                version: pkg.version,
            });

            const out = path.join(config.rootDir, "build", SCHEMA_ARTIFACT_FILE);
            assertPrivateArtRoots(privateArtRoots(loadPackConfig()), [out]);
            const text = await formatGenerated(JSON.stringify(artifact), out);
            const counts = Object.entries(artifact.documents)
                .map(([kind, subtypes]) => `${Object.keys(subtypes).length} ${kind}`)
                .join(", ");

            fs.mkdirSync(path.dirname(out), { recursive: true });
            fs.writeFileSync(out, text, "utf8");
            console.log(
                `✅ Wrote ${SCHEMA_ARTIFACT_FILE} for ${artifact.system} ` +
                    `${artifact.systemVersion} (${counts} subtypes).`,
            );
        }),
    };
}

/**
 * `manifest` — generate `system.json` / `module.json` into the build stage.
 *
 * There is no template to read. Everything the manifest needs is either
 * declared in `packageBuild.manifest`, derived from configuration this
 * repository already carries, or computed by a module the repository names in
 * `packageBuild.manifestFlags` — for a namespaced flag it has to work out, such
 * as the compendium address of a document that only exists once the content
 * tree has been walked.
 *
 * @returns {object} The yargs command module.
 */
function manifestCommand() {
    return {
        command: "manifest",
        describe: "Generate the Foundry package manifest",
        builder: (y) => y,
        handler: handler(async () => {
            const config = loadPackageBuildConfig();
            const shared = loadPackConfig();
            assertPrivateArtRoots(privateArtRoots(shared), [
                path.resolve(config.rootDir, config.stageDir),
            ]);
            // Refused rather than written: a manifest is the file Foundry reads
            // to install a package, and a documentation package is not one. An
            // emitted `module.json` would advertise an installable package with
            // no packs, no compatibility range and no id — the plausible lie
            // this toolchain refuses everywhere else.
            if (!compilesFoundryDocuments(shared)) {
                die(
                    `\`packageKind: ${shared.packageKind}\` ships no Foundry ` +
                        `package, so there is no manifest to generate. The site ` +
                        `and the book are built by \`package-build\`.`,
                );
            }
            const packageJson = readPackageJson(config);

            let flagsModule;
            if (config.manifestFlags) {
                flagsModule = await import(`file://${config.manifestFlags}`).catch((err) =>
                    die(
                        `cannot load \`packageBuild.manifestFlags\` ` +
                            `(${config.manifestFlags}): ${err.message}`,
                    ),
                );
                if (typeof flagsModule.flags !== "function") {
                    die(
                        `\`packageBuild.manifestFlags\` ` +
                            `(${config.manifestFlags}) exports no \`flags\` ` +
                            `function. It must export ` +
                            `\`flags(config, { session }) -> Record<string, object>\`.`,
                    );
                }
            }

            // The artwork archives are read through one prepared content
            // session, which a converter's `flags` function receives and the
            // converter data is derived from.
            const session =
                shared.art?.archives?.length && (config.manifestFlags || config.converterData) ?
                    await createContentSession({ config: shared })
                :   undefined;
            try {
                if (session?.problems.length) {
                    reportFindings(session.problems, {});
                    process.exitCode = 1;
                    return;
                }
                const flags =
                    flagsModule ? await flagsModule.flags(shared, { session }) : undefined;

                const artworkRecords = config.converterData ? session?.records : undefined;
                const { path: written, manifest } = await writeManifest({
                    config: shared,
                    packageJson,
                    artifact: config.artifact,
                    outDir: path.join(config.rootDir, config.stageDir),
                    flags,
                    // So a `packFolders` finding names the line it is about.
                    configFile: packConfigPath(),
                });
                if (config.converterData) {
                    const { writeConverterData } = await import("../engine/converter-data.mjs");
                    writeConverterData({
                        config: shared,
                        packageBuild: config,
                        records: artworkRecords,
                    });
                }
                console.log(
                    `✅ Wrote ${path.relative(config.rootDir, written)} ` +
                        `(${Object.keys(manifest).length} keys, ` +
                        `${manifest.packs.length} packs).`,
                );
            } finally {
                await session?.dispose();
            }
        }),
    };
}

/**
 * `package-build site-root` — the deployment's root files, and the search
 * index.
 *
 * The site render owns everything under the `/<package>/` prefix; this owns what sits
 * beside it, which is what Cloudflare Pages reads from the uploaded directory
 * and nowhere else: `_headers`, and no `_redirects`, since the prefix root is
 * the homepage. It then indexes the rendered pages for search into
 * `<package>/pagefind/`, unless `site.search` is off.
 *
 * @returns {object} The yargs command.
 */
function siteRootCommand() {
    return {
        command: "site-root",
        describe: "Write the deployment's _headers and index the site for search",
        builder: (y) =>
            y.option("out", {
                type: "string",
                describe: `The directory that is deployed (default: ${DEPLOY_ROOT})`,
            }),
        handler: handler(async (argv) => {
            const config = loadPackageBuildConfig();
            const shared = loadPackConfig();
            const out = path.resolve(config.rootDir, argv.out ?? DEPLOY_ROOT);

            const { files, search } = await writeSiteRoot({
                pkg: shared.contentPackage,
                base: siteBase(shared),
                out,
                search: shared.site.search,
                masterRoots: privateArtRoots(shared),
            });
            for (const file of files) {
                console.log(`✅ Wrote ${path.relative(config.rootDir, file)}.`);
            }
            if (search) {
                console.log(
                    `✅ Indexed ${search.pages} pages for search into ` +
                        `${path.relative(config.rootDir, search.dir)}/.`,
                );
            } else {
                console.log("Search is off (`site.search: false`), so no index was written.");
            }
        }),
    };
}

/**
 * Every file matching a glob, as `{ path, text }` with the path relative to the
 * repository root — the form both the rules and the findings want.
 *
 * @param {string|readonly string[]} globs - Glob or globs, relative to the root.
 * @param {string} rootDir - The repository root.
 * @returns {{path: string, text: string}[]} The files, in path order.
 */
function readMatching(globs, rootDir) {
    return globSync([...(Array.isArray(globs) ? globs : [globs])], {
        cwd: rootDir,
        absolute: true,
    })
        .sort()
        .map((file) => ({
            path: path.relative(rootDir, file),
            text: fs.readFileSync(file, "utf8"),
        }));
}

/**
 * `lang check` — verify every localization file survives `expandObject`.
 *
 * A dotted-prefix collision makes `foundry.utils.expandObject` throw, and
 * Foundry then drops the whole translation file silently. The rule is the
 * library's; the glob and any repository-specific guidance are data.
 *
 * @param {Readonly<import("../config.mjs").PackageBuildConfig>} config
 * @returns {void}
 */
function langCheck(config) {
    const files = readMatching(config.langSources, config.rootDir);
    if (!files.length) {
        die(
            `no localization files matched \`${config.langSources}\` under ` + `${config.rootDir}.`,
        );
    }

    let total = 0;
    for (const file of files) {
        total += reportFindings(validateLangSource(file.text), {
            file: file.path,
        });
    }

    if (total) {
        if (config.langHelp) console.error(`\n${config.langHelp}`);
        process.exit(1);
    }
    console.log(`package-build: ${files.length} localization file(s) are ` + `expandObject-safe.`);
}

/**
 * `lang coverage` — does every key the package references exist, and is every
 * key it declares referenced?
 *
 * The two halves are not the same severity. A referenced key that is missing
 * renders to a player as its own raw key string, so it fails the run; a key
 * nothing references is reported and does not, because no scan can see every
 * way a key is reached and a guard that fails over one teaches people to switch
 * it off.
 *
 * The command is the `lang-coverage` exception stage: a
 * `coverage.key-unreferenced` exception names the key, or a pattern such as
 * `SOHL.Gear.Action.*`, that is reached in a way no scan can see. Every key the
 * file declares is registered with the stage, and the command prints the run
 * summary and audits those exceptions once the comparison ran.
 *
 * A repository that *generates* keys by a convention of its own names a module
 * in `packageBuild.lang.references`, exporting
 * `references(context) -> ReferenceSet`. That is the same shape as
 * `assetTransform` and `manifestFlags`, and for the same reason: only that
 * repository can know its rule, and only this package can compare the result
 * against the file.
 *
 * @param {Readonly<import("../config.mjs").PackageBuildConfig>} config
 * @param {object} args - The parsed argv.
 * @returns {Promise<void>}
 */
async function langCoverage(config, args) {
    const langFile = config.langPrimary;
    const langPath = path.join(config.rootDir, langFile);
    if (!fs.existsSync(langPath)) {
        die(
            `no localization file at ${langFile} — name the one this package ` +
                `authors in \`packageBuild.lang.primary\`.`,
        );
    }
    const langSource = fs.readFileSync(langPath, "utf8");
    const exceptions = createRepositoryExceptionStage({
        name: "lang-coverage",
        config: loadPackConfig(),
    });

    /**
     * Report and exit, so the two exits — nothing to compare against, and a
     * comparison that failed — read the same way.
     *
     * @param {object} analysis - What {@link analyzeCoverage} returned.
     * @param {boolean} [complete] - Whether the comparison covered every
     *   declared key, which finishes the exception stage.
     * @returns {void}
     */
    const finish = ({ findings, unreferenced: found, stats }, complete = false) => {
        const unreferenced = found.filter(
            (finding) =>
                !exceptions.stage.suppress({ rule: finding.rule, address: finding.address }),
        );
        if (complete) exceptions.stage.finish();
        const report = exceptions.report();
        const errors = reportFindings(findings, {}) + reportFindings(report.findings, {});
        // Capped by default: the advisory half of a large package is pages
        // long, and pages of warnings on every build is how a guard stops being
        // read at all. The count is always stated, so nothing is hidden.
        const shown = args.unused ? unreferenced : unreferenced.slice(0, ADVISORY_PREVIEW);
        reportFindings(shown, {});
        if (shown.length < unreferenced.length) {
            console.error(
                `package-build: ${unreferenced.length - shown.length} further ` +
                    `unreferenced key(s) not shown — run with --unused.`,
            );
        }

        console.log(
            `package-build: ${stats.declared} key(s) declared in ${langFile} · ` +
                `${stats.referenced} referenced · ` +
                `${stats.namespaces} namespace(s) · ` +
                `${stats.patterns} dynamic shape(s) · ` +
                `${stats.missing} missing · ` +
                `${unreferenced.length} unreferenced`,
        );
        for (const line of report.summary) console.log(line);
        if (errors) process.exit(1);
    };

    let declaredKeys;
    try {
        declaredKeys = Object.keys(JSON.parse(langSource));
    } catch {
        // Scanning would be pointless: with nothing to compare against, every
        // key the package references reports as missing. `analyzeCoverage`
        // says the one true thing instead.
        finish(
            analyzeCoverage({
                langSource,
                langFile,
                references: {
                    keys: [],
                    namespaces: [],
                    patterns: [],
                    findings: [],
                },
            }),
        );
        return;
    }

    const roots = config.langKeyRoots ?? keyRootsOf(declaredKeys);
    const scripts = readMatching(config.langScripts, config.rootDir);
    const templates = readMatching(config.langTemplates, config.rootDir);
    // Named rather than left to pass: with nothing scanned, every key reports
    // as unreferenced and nothing reports as missing, so a run that looked at
    // no files at all would exit zero and prove nothing.
    if (!scripts.length && !templates.length) {
        die(
            `no sources matched \`${config.langScripts.join("`, `")}\` or ` +
                `\`${config.langTemplates.join("`, `")}\` under ` +
                `${config.rootDir}.`,
        );
    }
    const sets = [
        ...scripts.map((file) => collectScriptReferences(file.text, { file: file.path, roots })),
        ...templates.map((file) =>
            collectTemplateReferences(file.text, { file: file.path, roots }),
        ),
    ];

    if (config.langReferences) {
        const module = await import(`file://${config.langReferences}`).catch((err) =>
            die(
                `cannot load \`packageBuild.lang.references\` ` +
                    `(${config.langReferences}): ${err.message}`,
            ),
        );
        if (typeof module.references !== "function") {
            die(
                `\`packageBuild.lang.references\` ` +
                    `(${config.langReferences}) exports no \`references\` ` +
                    `function. It must export ` +
                    `\`references(context) -> ReferenceSet\`.`,
            );
        }
        sets.push(
            await module.references({
                config: loadPackConfig(),
                rootDir: config.rootDir,
                roots,
                // The sources, already read, so the contributor sees exactly
                // the text the built-in scan saw.
                files: scripts,
            }),
        );
    }

    exceptions.stage.registerSubjects(
        "lang-key",
        declaredKeys.filter((key) => key.trim()),
    );
    finish(
        analyzeCoverage({
            langSource,
            langFile,
            references: mergeReferences(sets),
            roots,
        }),
        true,
    );
}

/**
 * `lang hardcoded` — does the markup's user-visible text go through
 * localization, and does each template still compile?
 *
 * The reverse of `lang coverage`, which walks key → file and is blind to a
 * template that mentions no key at all.
 *
 * The command is the `lang-hardcoded` exception stage: a `lang.hardcoded-text`
 * exception names a literal that is deliberately not a localization key. Every
 * user-visible literal the templates hold is registered with the stage, and the
 * command prints the run summary and audits those exceptions.
 *
 * @param {Readonly<import("../config.mjs").PackageBuildConfig>} config
 * @returns {void}
 */
function langHardcoded(config) {
    const templates = readMatching(config.langTemplates, config.rootDir);
    if (!templates.length) {
        die(
            `no templates matched ` +
                `\`${config.langTemplates.join("`, `")}\` under ` +
                `${config.rootDir}.`,
        );
    }

    const exceptions = createRepositoryExceptionStage({
        name: "lang-hardcoded",
        config: loadPackConfig(),
    });
    let literals = 0;
    let broken = 0;
    for (const file of templates) {
        const found = findHardcodedText(file.text);
        exceptions.stage.registerSubjects(
            "template-text",
            found.map((finding) => finding.address),
        );
        literals += reportFindings(
            found.filter(
                (finding) =>
                    !exceptions.stage.suppress({ rule: finding.rule, address: finding.address }),
            ),
            { file: file.path },
        );
        broken += reportFindings(findTemplateSyntaxErrors(file.text), {
            file: file.path,
        });
    }
    exceptions.stage.finish();
    const report = exceptions.report();
    for (const line of report.summary) console.log(line);
    reportFindings(report.findings, {});

    if (literals || broken) {
        if (literals) {
            console.error(
                `\npackage-build: ${literals} user-visible literal(s) are not ` +
                    `localized. Replace each with a {{localize}} call and add ` +
                    `the key, or add a \`lang.hardcoded-text\` exception with ` +
                    `the reason it is not prose.`,
            );
        }
        if (broken) {
            console.error(
                `\npackage-build: ${broken} template(s) do not compile. A ` +
                    `{{localize …}} nested inside another mustache is legal in ` +
                    `an HTML attribute but a parse error inside a helper's ` +
                    `hash — use a (localize …) subexpression there.`,
            );
        }
        process.exit(1);
    }

    console.log(
        `package-build: ${templates.length} template(s) fully localized and ` + `compiling.`,
    );
}

/**
 * `package-build yaml` — lint note frontmatter and every YAML file.
 *
 * Frontmatter carries a note's type, shortcode, address and system blocks, and
 * until this command existed nothing checked it *as YAML*: a duplicate key was
 * caught during the parse, logged at `warn`, and turned into a note with no
 * frontmatter, which every later pass then skipped while the build reported
 * success.
 *
 * It ships as a command rather than as a configuration to adopt, so a consumer
 * needs no ESLint and no `eslint.config.js` of its own — and a repository that
 * has one, as `Song-of-Heroic-Lands-FoundryVTT` does for `src/`, keeps it
 * untouched and unconsulted.
 *
 * @returns {object} The yargs command module.
 */
function yamlCommand() {
    return {
        command: "yaml [paths..]",
        describe: "Lint YAML — note frontmatter, and every YAML file in the repository",
        builder: (y) =>
            y.positional("paths", {
                describe:
                    "Files or globs to lint. Defaults to every YAML file and " +
                    "markdown frontmatter git would consider — tracked, plus " +
                    "untracked and not ignored.",
                type: "string",
            }),
        handler: handler(async (args) => {
            const { findings, checked } = await lintYaml(process.cwd(), { paths: args.paths });
            const errors = reportFindings(findings, {});
            const warnings = findings.length - errors;
            console.log(
                `package-build: ${checked} file(s) checked · ` +
                    `${errors} error(s) · ${warnings} warning(s)`,
            );
            if (errors) process.exitCode = 1;
        }),
    };
}

/**
 * `changelog check` / `changelog group` — the changeset shape check, and the
 * final grouping of a release.
 *
 * `check` holds a changeset to the house shape — labelled blocks of
 * bullets, labels from `.changeset/config.json` or `Miscellaneous` — and to the
 * rules that keep a pull-request description out of a release note. Default
 * reads every pending changeset; `--release` reads the first `## <version>`
 * section of `CHANGELOG.md` instead, for the **Version Packages** branch a
 * merge to `main` opens.
 *
 * `group` rewrites that same first `## <version>` section in place: it removes
 * the `### … Changes` headings, merges blocks sharing a label and orders them
 * as the labels in `.changeset/config.json` declare, `Miscellaneous` last.
 *
 * @returns {object} The yargs command module.
 */
function changelogCommand() {
    return {
        command: "changelog <action> [paths..]",
        describe: "Check changesets against the house shape, and group a release's blocks by label",
        builder: (y) =>
            y
                .positional("action", {
                    choices: ["check", "group"],
                    describe:
                        "check: lint pending changesets, or a release section. " +
                        "group: give the newest release its final shape",
                })
                .positional("paths", {
                    describe:
                        "Files to act on. Defaults to `.changeset/*.md` (config.json and " +
                        "README.md excluded) for check, or `CHANGELOG.md` for check --release " +
                        "and for group.",
                    type: "string",
                })
                .option("release", {
                    type: "boolean",
                    default: false,
                    describe:
                        "check only: check the first `## <version>` section of CHANGELOG.md " +
                        "instead of pending changesets",
                }),
        handler: handler(async (args) =>
            args.action === "group" ? changelogGroup(args) : changelogCheck(args),
        ),
    };
}

/**
 * The files `changelog check` reads by default: every pending changeset, or
 * `CHANGELOG.md` alone under `--release`.
 *
 * `config.json` is excluded by the glob itself (it is not `.md`); `README.md`
 * is excluded by name, since it is prose about changesets rather than one.
 *
 * @param {object} args - Parsed CLI arguments.
 * @returns {string[]} Paths, relative to the working directory.
 */
function changelogFiles(args) {
    if (args.paths?.length) return args.paths;
    if (args.release) return ["CHANGELOG.md"];
    return globSync(".changeset/*.md", { cwd: process.cwd() }).filter(
        (file) => path.basename(file) !== "README.md",
    );
}

/**
 * The labels in `.changeset/config.json`, or `null` when it declares none.
 * An invalid declaration stops the command.
 *
 * @returns {readonly string[]|null}
 */
function loadChangelogLabels() {
    try {
        return readChangelogLabels();
    } catch (error) {
        return die(`changelog: ${error.message}`);
    }
}

/**
 * Run `changelog check` over every resolved file and report the result.
 *
 * @param {object} args - Parsed CLI arguments.
 */
function changelogCheck(args) {
    const labels = loadChangelogLabels();
    const files = changelogFiles(args);
    let errors = 0;
    let total = 0;
    for (const file of files) {
        if (!fs.existsSync(file)) die(`changelog check: ${file} does not exist.`);
        const text = fs.readFileSync(file, "utf8");
        const { findings } =
            args.release ? lintReleaseText(text, { labels }) : lintChangesetText(text, { labels });
        errors += reportFindings(findings, { file });
        total += findings.length;
    }
    console.log(
        `package-build: ${files.length} file(s) checked · ` +
            `${errors} error(s) · ${total - errors} warning(s)`,
    );
    if (errors) process.exitCode = 1;
}

/**
 * Run `changelog group` over every resolved file, writing each back in place.
 *
 * @param {object} args - Parsed CLI arguments.
 */
function changelogGroup(args) {
    const labels = loadChangelogLabels();
    const files = args.paths?.length ? args.paths : ["CHANGELOG.md"];
    let warnings = 0;
    for (const file of files) {
        if (!fs.existsSync(file)) die(`changelog group: ${file} does not exist.`);
        const original = fs.readFileSync(file, "utf8");
        const { text, findings } = groupChangelogText(original, { labels });
        reportFindings(findings, { file });
        warnings += findings.length;
        if (text !== original) fs.writeFileSync(file, text, "utf8");
    }
    console.log(`package-build: ${files.length} file(s) grouped · ${warnings} warning(s)`);
}

/**
 * `lang <action>` — the three localization guards.
 *
 * They are three questions about one subject, and each is blind to what the
 * others see: `check` asks whether the file will load at all, `coverage`
 * whether the keys and the code agree, `hardcoded` whether the markup ever
 * asks for a key in the first place.
 *
 * @returns {object} The yargs command module.
 */
function langCommand() {
    return {
        command: "lang <action>",
        describe: "Localization checks",
        builder: (y) =>
            y
                .positional("action", {
                    choices: ["check", "coverage", "hardcoded"],
                    describe:
                        "check: the files are expandObject-safe · " +
                        "coverage: keys and code agree · " +
                        "hardcoded: templates localize their text",
                })
                .option("unused", {
                    type: "boolean",
                    default: false,
                    describe: "coverage: list every unreferenced key, not a preview",
                }),
        handler: handler(async (args) => {
            const config = loadPackageBuildConfig();
            if (args.action === "check") return langCheck(config);
            if (args.action === "hardcoded") return langHardcoded(config);
            return langCoverage(config, args);
        }),
    };
}

/**
 * `bundle check` — does the manifest agree with the bundle it points at?
 *
 * Three ways a package can be built successfully and still not load, none of
 * which the bundler can see because each is a disagreement between two files:
 * the entry listed under both `esmodules` and `scripts` (Foundry loads it
 * twice), under neither (Foundry never loads it), or under `esmodules` while
 * the emitted file only parses as a classic script. The last fails at runtime
 * with a message about whichever `import` came first and says nothing about the
 * manifest, which is the kind of error that costs an afternoon.
 *
 * Both files are read from the stage, because the stage is what ships. Checking
 * sources would answer for a package nobody installs.
 *
 * @returns {object} The yargs command module.
 */
function bundleCommand() {
    return {
        command: "bundle <action>",
        describe: "Code-bundle checks",
        builder: (y) =>
            y.positional("action", {
                choices: ["check"],
                describe: "check: verify the manifest and the staged bundle agree",
            }),
        handler: handler(() => {
            const config = loadPackageBuildConfig();
            const stageDir = path.join(config.rootDir, config.stageDir);
            const manifestPath = path.join(stageDir, `${config.artifact}.json`);
            const bundlePath = path.join(stageDir, config.bundleEntry);

            // Named explicitly rather than left to a missing-file stack trace:
            // both absences mean "the stage was not built", and a reader who
            // sees the path knows which step to run.
            for (const [what, where] of [
                ["manifest", manifestPath],
                ["bundle", bundlePath],
            ]) {
                if (!fs.existsSync(where)) {
                    die(
                        `no staged ${what} at ` +
                            `${path.relative(config.rootDir, where)} — build ` +
                            `the stage before checking it.`,
                    );
                }
            }

            const relative = path.relative(config.rootDir, bundlePath);
            const { findings, declaredAs } = checkBundleLoading({
                manifest: JSON.parse(fs.readFileSync(manifestPath, "utf8")),
                source: fs.readFileSync(bundlePath, "utf8"),
                entry: config.bundleEntry,
                manifestName: path.relative(config.rootDir, manifestPath),
            });

            if (reportFindings(findings, { file: relative })) process.exit(1);

            console.log(
                `package-build: ${config.bundleEntry} is declared under ` +
                    `"${declaredAs}" and loads as one.`,
            );
        }),
    };
}

/**
 * Build the website image set into a directory.
 *
 * Runs the same content session and art rendering the stage uses, so each
 * picture's bytes are the bytes the Foundry package holds. Findings are
 * reported and set the exit status.
 *
 * @param {object} opts
 * @param {object} opts.config - The package-build configuration.
 * @param {object} opts.packConfig - The pack configuration.
 * @param {string} opts.outDir - Where the ZIP and its checksum are written.
 * @param {string} opts.version - The version in the ZIP's name.
 * @returns {Promise<{zip: string, sha256File: string, sha256: string, bytes: number,
 *   count: number}|null>} What was written, or `null` when the package has no
 *   pictures or a finding stopped the build.
 */
async function buildWebsiteImageSet({ config, packConfig, outDir, version, reported = [] }) {
    if (!packConfig.contentPackage) return null;
    const roots = privateArtRoots(packConfig);
    assertPrivateArtRoots(roots, [packConfig.paths.assets], { role: "input" });
    assertPrivateArtRoots(roots, [
        path.join(config.rootDir, "build", "art"),
        path.join(config.rootDir, "build", ".cache", "art"),
        outDir,
    ]);
    let artSession;
    try {
        let artRecords;
        let preparedMasters;
        let recipes = [];
        const hasMasters = Boolean(
            packConfig.art?.masterRoots?.length || packConfig.art?.archives?.length,
        );
        const hasRecipes = hasImageRecipes(packConfig);
        if (hasMasters || hasRecipes) {
            const session = (artSession = await createContentSession({ config: packConfig }));
            if (session.problems.length) {
                reportFindings(session.problems, {});
                process.exitCode = 1;
                return null;
            }
            if (hasMasters)
                preparedMasters = await renderArtMasters(
                    session.masters,
                    session.records,
                    path.join(config.rootDir, "build", "art"),
                    path.join(config.rootDir, "build", ".cache", "art"),
                );
            artRecords = shippingAssetRecords(session.records);
            if (hasRecipes) {
                // The website profile's render of each recipe joins the prepared
                // set, so the ZIP holds the same pictures the recipes make.
                recipes = recipesFor(packConfig, {
                    identified: session.identified,
                    assetsBase: packConfig.paths.assets,
                }).recipes;
                const outDir = path.join(config.rootDir, "build", "recipes", "website");
                assertPrivateArtRoots(roots, [outDir]);
                fs.rmSync(outDir, { recursive: true, force: true });
                const rendered = await renderRecipeSet("website", {
                    config: packConfig,
                    recipes,
                    identified: session.identified,
                    records: session.records,
                    outDir,
                });
                if (rendered.findings.length) {
                    const duplicate = (finding) =>
                        reported.some(
                            (other) =>
                                finding.address &&
                                finding.address === other.address &&
                                finding.rule === other.rule &&
                                [
                                    "image-recipe.font-unknown",
                                    "image-recipe.font-unreadable",
                                    "image-recipe.encoding-unknown",
                                ].includes(finding.rule) &&
                                finding.message.replace(" (website):", " (profile):") ===
                                    other.message.replace(" (book):", " (profile):"),
                        );
                    reportFindings(
                        rendered.findings.filter((finding) => !duplicate(finding)),
                        {},
                    );
                    if (rendered.findings.some(isErrorFinding)) {
                        process.exitCode = 1;
                        return null;
                    }
                }
                preparedMasters = new Map([...(preparedMasters ?? []), ...rendered.files]);
            }
        }
        const plan = planWebsiteImages({
            assetsBase: packConfig.paths.assets,
            contentPackage: packConfig.contentPackage,
            transform: await loadAssetTransform(config),
            shippingLicenses: config.shippingLicenses,
            records: artRecords,
            preparedMasters,
            picturePackages: artPackageNames(packConfig),
            recipes,
        });
        if (plan.findings.length) {
            reportFindings(
                plan.findings.map((finding) => ({
                    ...finding,
                    file:
                        path.isAbsolute(finding.file) ?
                            path.relative(process.cwd(), finding.file)
                        :   finding.file,
                })),
                {},
            );
            process.exitCode = 1;
            return null;
        }
        if (!plan.members.length) return null;
        const written = await writeWebsiteZip({
            contentPackage: packConfig.contentPackage,
            version,
            members: plan.members,
            outDir,
        });
        return { ...written, count: plan.members.length };
    } finally {
        await artSession?.dispose();
    }
}

/**
 * The version `package.json` declares, which names the website ZIP.
 *
 * @param {string} rootDir - The repository root.
 * @returns {string} The version.
 */
function packageVersion(rootDir) {
    const version = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")).version;
    if (typeof version !== "string" || !version) die("package.json declares no `version`");
    return version;
}

/**
 * Report a written website ZIP.
 *
 * @param {object} config - The package-build configuration.
 * @param {{zip: string, sha256: string, bytes: number, count: number}} written - What was written.
 */
function reportWebsiteSet(config, written) {
    console.log(
        `✅ Website images: ${path.relative(config.rootDir, written.zip)} ` +
            `(${written.count} pictures, ${(written.bytes / 1024 / 1024).toFixed(1)} MB, ` +
            `sha256 ${written.sha256})`,
    );
}

/**
 * `website-images` — build the website image set into a ZIP with a checksum.
 *
 * @returns {object} The yargs command module.
 */
function websiteImagesCommand() {
    return {
        command: "website-images",
        describe: "Build the website image set into a ZIP with a .sha256 file",
        builder: (y) =>
            y
                .option("out", {
                    type: "string",
                    default: "build/dist",
                    describe: "The directory the ZIP and its checksum are written to",
                })
                .option("check-environment", {
                    type: "boolean",
                    default: false,
                    describe:
                        "Check that python3, its venv module and pip work for drawn image recipes, then exit without building",
                })
                .option("check-network", {
                    type: "boolean",
                    default: false,
                    describe: "With --check-environment, also download one small package from PyPI",
                })
                // `implies` treats the default `false` of --check-environment as
                // present, so the parsed value is tested instead.
                .check((argv) => {
                    if (argv.checkNetwork && !argv.checkEnvironment)
                        throw new Error("--check-network needs --check-environment");
                    return true;
                }),
        handler: handler(async (argv) => {
            if (argv.checkEnvironment) {
                const { problems } = await checkRecipeEnvironment({ network: argv.checkNetwork });
                if (problems.length) {
                    for (const problem of problems) console.error(`package-build: ${problem}`);
                    process.exitCode = 1;
                } else {
                    console.log(
                        `✅ Recipe environment: python3, venv and pip work${argv.checkNetwork ? ", and PyPI is reachable" : ""}.`,
                    );
                }
                return;
            }
            const config = loadPackageBuildConfig();
            const packConfig = loadPackConfig();
            await loadEnvironment(config);
            const written = await buildWebsiteImageSet({
                config,
                packConfig,
                outDir: path.resolve(config.rootDir, argv.out),
                version: packageVersion(config.rootDir),
            });
            if (written) reportWebsiteSet(config, written);
            else if (!process.exitCode)
                console.log("No pictures, so no website images were built.");
        }),
    };
}

/**
 * `release` — zip the staged package for a GitHub release.
 *
 * The artifact name is derived from `packageKind`: Foundry installs a system
 * from `system.json` and a module from `module.json`, so the kind already
 * decides it and no repository states it.
 *
 * @returns {object} The yargs command module.
 */
function releaseCommand() {
    return {
        command: "release",
        describe: "Package the staged build for release",
        builder: (y) =>
            // Declared positively so yargs derives `--no-pdf` from it; an
            // option literally named `no-pdf` is rejected as unknown when it
            // is actually passed.
            y
                .option("pdf", {
                    describe:
                        "Build the content-tree book. `--no-pdf` skips it: a package " +
                        "that publishes no content already builds none; this is for a " +
                        "release that has a tree and does not want the book.",
                    type: "boolean",
                    default: true,
                })
                .option("website-images", {
                    describe:
                        "Build the website image ZIP and its checksum beside the release archive",
                    type: "boolean",
                    default: true,
                }),
        handler: handler(async (argv) => {
            const config = loadPackageBuildConfig();
            const result = await packRelease({
                artifact: config.artifact,
                pdf: argv.pdf,
                config: loadPackConfig(),
            });
            const { zip, version, bytes } = result;
            console.log(
                `✅ Packaged ${version} for release: ` +
                    `${path.relative(config.rootDir, zip)} ` +
                    `(${(bytes / 1024 / 1024).toFixed(1)} MB)`,
            );
            // Beside the archive, so the release attaches both the website
            // image set and its checksum.
            if (argv.websiteImages) {
                const website = await buildWebsiteImageSet({
                    config,
                    packConfig: loadPackConfig(),
                    outDir: path.dirname(zip),
                    version,
                    reported: result.pdfFindings ?? [],
                });
                if (website) reportWebsiteSet(config, website);
            }
            // Reported, never fatal: the archive above is the release, and a
            // book that would not set is a problem to fix rather than a reason
            // to have published nothing.
            for (const finding of result.pdfFindings ?? []) {
                console.error(
                    formatDiagnostic({
                        ...finding,
                        ...(finding.file ?
                            { file: path.relative(process.cwd(), finding.file) }
                        :   {}),
                    }),
                );
            }
            for (const finding of result.infoFindings ?? []) {
                console.error(formatDiagnostic(finding));
            }
            for (const file of result.infoFiles ?? []) {
                console.log(`Info: ${path.relative(config.rootDir, file)}`);
            }
            for (const archive of result.pictures ?? []) {
                console.log(`🖼  Pictures: ${path.relative(config.rootDir, archive)}`);
            }
            for (const pdf of result.pdfs ?? []) {
                console.log(`📕 Book: ${path.relative(config.rootDir, pdf)}`);
            }
            if (!result.pdfs?.length && result.pdfSkipped) {
                console.log(`   No book: ${result.pdfSkipped}`);
            }
        }),
    };
}

/**
 * `deploy <stage>` — push the staged package to a Foundry data directory.
 *
 * `packageKind` and `packageId` come from the shared configuration, where they
 * were already declared. Every consumer's `push-stage.mjs` hard-coded them a
 * second time, which is two places for one fact and exactly the drift this
 * command removes.
 *
 * @returns {object} The yargs command module.
 */
function deployCommand() {
    return {
        command: "deploy <stage>",
        describe: "Deploy the staged package to a stage",
        builder: (y) =>
            y
                .positional("stage", {
                    type: "string",
                    describe: "Target stage: dev, qa, prod or test",
                })
                .epilog(
                    "Environment: FOUNDRYVTT_<STAGE>_DATA (required), and for an SFTP " +
                        "destination FOUNDRYVTT_<STAGE>_AGENT or <PREFIX>_SFTP_AGENT, " +
                        "FOUNDRYVTT_<STAGE>_PORT or <PREFIX>_SFTP_PORT, " +
                        "FOUNDRYVTT_<STAGE>_USER, FOUNDRYVTT_<STAGE>_KEY, SSH_AUTH_SOCK and USER. " +
                        "<STAGE> is the stage in upper case; <PREFIX> is packageBuild.deploy.envPrefix. " +
                        "Local cleanup resolves container settings: FOUNDRYVTT_<STAGE>_VERSION, " +
                        "FOUNDRYVTT_<STAGE>_PORT, FOUNDRYVTT_<STAGE>_WORLD, FOUNDRYVTT_<STAGE>_LICENSE_KEY, " +
                        "FOUNDRYVTT_CONTAINER_IMAGE, FOUNDRYVTT_CONTAINER_USER, FOUNDRYVTT_CONTAINER_S3 and FOUNDRYVTT_CACHE.",
                ),
        handler: handler(async (args) => {
            const config = loadPackageBuildConfig();
            assertNotCheckBuild("deploy", [
                path.join(config.rootDir, "build"),
                path.dirname(path.resolve(config.rootDir, config.stageDir)),
            ]);

            await loadEnvironment(config);

            // The container is resolved only once the host user is refused a
            // removal, so a deploy that meets no refusal needs no container.
            const containerFor = () =>
                resolveContainer({ stage: resolveStage(args.stage), config });
            const { stage, leftovers, remote } = await deployStage({
                stage: args.stage,
                source: path.join(config.rootDir, config.stageDir),
                packageKind: config.packageKind,
                packageId: config.packageId,
                prefix: config.envPrefix,
                log: (message) => console.log(message),
                removeTree: (tree, where) =>
                    containerTreeRemover({ container: containerFor() })(tree, where),
            });
            console.log(`Deployed stage '${stage}' successfully.`);
            for (const leftover of leftovers) {
                const remedy =
                    remote ?
                        "remove it on the host as the user that owns its files"
                    :   `remove it with \`${containerRemovalCommand({
                            image: containerFor().image,
                            dataRoot: process.env[dataEnvVar(stage)].trim(),
                            tree: leftover.path,
                        })}\``;
                emitDiagnostic({
                    file: leftover.path,
                    severity: "warning",
                    rule: "container.tree-leftover",
                    message:
                        `the new package is installed, but its previous tree could ` +
                        `not be removed (${leftover.reason}); ${remedy}`,
                });
            }
        }),
    };
}

/**
 * `cdn publish` — upload the members of a website image ZIP to the CDN, and the
 * art the package leaves out as a named asset set.
 *
 * Run manually, separate from builds and releases. The ZIP is the one
 * `website-images` writes and a release attaches; nothing is built here. Internal uses rsync to atlas
 * and public HTTPS reads. Cloudflare uses the existing `CDN_*` R2 credentials;
 * without those credentials its dry run compares against `site.assets`.
 *
 * @returns {object} The yargs command module.
 */
function cdnPublishCommand() {
    return {
        command: "publish",
        describe:
            "Upload the pictures in a website image ZIP to the CDN and write a named asset set",
        builder: (y) =>
            y
                .option("dest", {
                    type: "string",
                    choices: ["internal", "cloudflare"],
                    default: "internal",
                    describe: "CDN destination: atlas or Cloudflare R2",
                })
                .option("zip", {
                    type: "string",
                    demandOption: true,
                    describe:
                        "The website image ZIP to publish; its .sha256 file must sit beside it",
                })
                .option("set", {
                    type: "string",
                    demandOption: true,
                    describe: "The set file's name under the package's CDN root, e.g. alt-art.json",
                })
                .option("name", {
                    type: "string",
                    demandOption: true,
                    describe: "The set's display name",
                })
                .option("prune", {
                    type: "boolean",
                    default: false,
                    describe: "Remove stale package files after verification",
                })
                .option("dry-run", {
                    type: "boolean",
                    default: false,
                    describe: "List what would upload and what is skipped; write nothing",
                })
                .epilog(
                    "Environment: CDN_INTERNAL_RECEIVER selects the receiver SSH alias; CDN_INTERNAL_DESTINATION selects the internal SSH destination; CDN_ENDPOINT, CDN_BUCKET, CDN_ACCESS_KEY_ID and CDN_SECRET_ACCESS_KEY configure Cloudflare R2.",
                ),
        handler: handler(async (args) => {
            const config = loadPackageBuildConfig();
            const packConfig = loadPackConfig();
            await loadEnvironment(config);

            const setProblem = setFileProblem(args.set);
            if (setProblem) die(setProblem);
            const name = String(args.name ?? "").trim();
            if (!name) die("`--name` is blank; a set needs a display name");
            const host =
                args.dest === "internal" ?
                    INTERNAL_CDN_HOST
                :   String(packConfig.site?.assets ?? "").trim();
            if (!host) {
                die(
                    "`site.assets` is not declared, and it is the CDN root every picture " +
                        "is published under",
                );
            }
            if (
                args.prune &&
                args.dest === "internal" &&
                process.env.CDN_INTERNAL_RECEIVER === undefined
            )
                die("pruning requires a configured internal CDN receiver");
            const credentials = args.dest === "cloudflare" ? cdnCredentials(process.env) : null;
            if (args.dest === "cloudflare" && !credentials && !args.dryRun) {
                die(
                    `no CDN store is configured: set ${Object.values(CDN_ENV).join(", ")} ` +
                        "in the environment or `.env.local`",
                );
            }

            const zipArg = String(args.zip ?? "").trim();
            if (!zipArg) die("`--zip` names no file");
            const zipPath = path.resolve(zipArg);
            const zipName = path.basename(zipPath);
            let zipBytes;
            let checksumText;
            try {
                zipBytes = fs.readFileSync(zipPath);
            } catch (cause) {
                die(`cannot read ${zipArg}: ${cause.message}`);
            }
            try {
                checksumText = fs.readFileSync(`${zipPath}.sha256`, "utf8");
            } catch (cause) {
                die(`cannot read the checksum file ${zipArg}.sha256: ${cause.message}`);
            }
            let members;
            try {
                verifyWebsiteChecksum(zipBytes, checksumText, zipName);
                ({ members } = readWebsiteZip(zipBytes, packConfig.contentPackage));
            } catch (cause) {
                die(cause.message);
            }
            const plan = planCdnFromWebsite({
                members,
                contentPackage: packConfig.contentPackage,
                host,
                setFile: args.set,
                setName: name,
            });
            const excluded = new Set(
                plan.uploads.filter((upload) => !upload.shipped).map((upload) => upload.record),
            );
            const references = noteArtReferences({
                contentBase: packConfig.paths.content,
                skipDirectories: packConfig.skipDirectories,
                contentPackage: packConfig.contentPackage,
                records: plan.records,
            });

            const receiverAlias =
                args.dest === "internal" ? process.env.CDN_INTERNAL_RECEIVER : undefined;
            const receiver =
                receiverAlias === undefined ? null : (
                    (await import("../engine/cdn-receiver.mjs")).receiverClient(receiverAlias)
                );
            const store =
                args.dest === "internal" ?
                    args.dryRun ?
                        { ...publicStore(host), compareContent: true, unsafePrune: true }
                    :   internalStore({ destination: process.env.CDN_INTERNAL_DESTINATION })
                : credentials ? s3Store(credentials)
                : publicStore(host);
            console.log(
                `${args.dryRun ? "Dry run: comparing" : "Publishing"} ${plan.uploads.length} ` +
                    `pictures from ${zipName} against ${receiver ? `receiver ${receiverAlias}` : store.describe}.`,
            );
            let result;
            if (receiver) {
                const { publishReceiverPlan } = await import("../engine/cdn-receiver.mjs");
                const receipt = await publishReceiverPlan({
                    receiver,
                    packageName: packConfig.contentPackage,
                    plan,
                    prune: args.prune,
                    dryRun: args.dryRun,
                });
                if (args.dryRun) {
                    console.log(
                        args.prune ?
                            "  Would publish the complete inventory and prune stale package files; deletion count is unknown."
                        :   "  Would publish the complete inventory.",
                    );
                } else if (args.prune) {
                    console.log(`  Pruned ${receipt.pruned} stale package files.`);
                }
                result = {
                    uploaded: plan.uploads,
                    skipped: [],
                    failed: [],
                    set: "uploaded",
                    published: new Set(plan.uploads.map((upload) => upload.address)),
                };
            } else {
                result = await publishToCdn(plan, {
                    store,
                    dryRun: args.dryRun,
                    prune: args.prune,
                    log: (line) => console.log(`  ${line}`),
                });
            }
            const failures = result.failed.map(({ upload, message }) => ({
                file: path.relative(process.cwd(), zipPath),
                severity: "error",
                rule: "art.upload-failed",
                message: `${upload.key} did not upload: ${message}`,
            }));
            const failedCount = reportFindings(
                [
                    ...failures,
                    ...noteArtFindings(references, {
                        contentPackage: packConfig.contentPackage,
                        published: result.published,
                        excluded,
                    }),
                ],
                {},
            );
            if (failedCount > 0) process.exitCode = 1;
            const set = /** @type {NonNullable<typeof plan.set>} */ (plan.set);
            const setState =
                result.set === "skipped" ? "unchanged"
                : result.set === "withheld" ? "withheld"
                : args.dryRun ? "would change"
                : "written";
            console.log(
                `${args.dryRun ? "Would upload" : "Uploaded"} ${result.uploaded.length}, ` +
                    `skipped ${result.skipped.length}, failed ${result.failed.length}; ` +
                    `${plan.cdnRoot}${args.set} lists ` +
                    `${set.set.assets.length} left-out pictures (${setState}).`,
            );
        }),
    };
}

/** Publish the package's pictures to the CDN. */
function cdnCommand() {
    return {
        command: "cdn <action>",
        describe: "Publish the package's pictures to the CDN",
        builder: (yargs) => yargs.command(cdnPublishCommand()).demandCommand(1).strict(),
        handler: () => {},
    };
}

/**
 * `container <stage> <action>` — run a stage's Foundry in a container.
 *
 * The seam is the deploy's own: `deploy <stage>` installs the staged package
 * into `FOUNDRYVTT_<STAGE>_DATA`, and this mounts that same directory and
 * serves it. Nothing about the destination is stated twice.
 *
 * Every action shares one shape — a stage and an action — so this is a single
 * command with a closed set of choices rather than eight of them. The stage
 * leads, as it does in `deploy <stage>`, which is also what lets a consumer
 * wrap it once per stage: `npm run container:dev start`.
 *
 * @returns {object} The yargs command module.
 */
function containerCommand() {
    return {
        command: "container <stage> <action>",
        describe: "Run a stage's Foundry in a container",
        builder: (y) =>
            y
                .positional("stage", {
                    type: "string",
                    describe: "Target stage (e.g. dev, qa, prod, test)",
                })
                .positional("action", {
                    choices: [...CONTAINER_ACTIONS],
                    describe: "What to do with the stage's container",
                })
                .epilog(
                    "Environment: FOUNDRYVTT_<STAGE>_DATA, FOUNDRYVTT_<STAGE>_VERSION, " +
                        "FOUNDRYVTT_<STAGE>_PORT (the container's host port), " +
                        "FOUNDRYVTT_<STAGE>_WORLD, FOUNDRYVTT_<STAGE>_LICENSE_KEY, " +
                        "FOUNDRYVTT_CONTAINER_IMAGE, FOUNDRYVTT_CONTAINER_USER, " +
                        "FOUNDRYVTT_CONTAINER_S3, FOUNDRYVTT_CACHE, and FOUNDRY_* and " +
                        "CONTAINER_* passed through to the image, including FOUNDRY_LICENSE_KEY; CONTAINER_CACHE is excluded.",
                ),
        handler: handler(async (args) => {
            const config = loadPackageBuildConfig();
            await loadEnvironment(config);
            const status = containerAction({
                action: String(args.action),
                stage: String(args.stage).trim().toLowerCase(),
                config,
                log: (message) => console.log(message),
            });
            process.exit(status);
        }),
    };
}

/** What `package-build e2e` can be asked to do. */
const E2E_ACTIONS = ["seed", ...E2E_MODES, "fast", "sweep"];

/**
 * `e2e <action>` — stand a Foundry world up and drive a suite against it.
 *
 * **The suite itself is never this package's.** Seeding a disposable world,
 * waiting for it to become *active* rather than merely reachable, and tearing
 * it down again are nobody's local problem; what runs against it is entirely
 * the repository's, and is named in `packageBuild.e2e.suite`.
 *
 * The actions answer different questions. `seed` writes the world.
 * `run` and `open` are the from-scratch path — deploy, reseed, recreate, wait,
 * run — and are the only ones that may change Foundry build, because a seeded
 * world is stamped with the build that created it. `fast` is the iteration
 * loop. `sweep` is the same full run against a build the repository does not
 * pin, so `compatibility.verified` can be evidence rather than hope.
 *
 * Everything after the action is the suite's, and is passed through untouched.
 *
 * @returns {object} The yargs command module.
 */
function e2eCommand() {
    return {
        command: "e2e <action>",
        describe: "Run a suite against a served Foundry world",
        builder: (y) =>
            y
                .positional("action", {
                    choices: E2E_ACTIONS,
                    describe:
                        "seed: write the world · run/open: from scratch · " +
                        "fast: rebuild and re-run · sweep: another Foundry build",
                })
                .epilog(
                    "sweep <version> requires an exact Foundry build, a major and a build " +
                        "number such as 14.367.\n" +
                        "fast reads --build=<all|none|targets>, --recreate, --no-run and " +
                        "--spec <file>; every other argument and everything after -- goes " +
                        "to the suite.\n" +
                        "The stage is packageBuild.e2e.stage and must be dev, qa, prod or test " +
                        "for run, open, fast and sweep.\n" +
                        "Environment: FOUNDRYVTT_<STAGE>_DATA (required), " +
                        "FOUNDRYVTT_<STAGE>_VERSION, FOUNDRYVTT_<STAGE>_PORT, " +
                        "FOUNDRYVTT_<STAGE>_LICENSE_KEY, <PREFIX>_E2E_WORLD_ID, " +
                        "<PREFIX>_E2E_WORLD_TITLE, <PREFIX>_E2E_GM_NAME, " +
                        "<PREFIX>_E2E_GM_PASSWORD, HL_BROWSER_CACHE, HL_E2E_ROOT, " +
                        "FOUNDRYVTT_CACHE, XDG_CACHE_HOME, PATH and PATHEXT. Container variables " +
                        "FOUNDRYVTT_<STAGE>_WORLD, FOUNDRYVTT_CONTAINER_IMAGE, FOUNDRYVTT_CONTAINER_USER, " +
                        "FOUNDRYVTT_CONTAINER_S3, FOUNDRY_LICENSE_KEY, FOUNDRY_* and CONTAINER_* also apply; CONTAINER_CACHE is excluded.",
                )
                // Everything after the action belongs to the suite or to the
                // fast loop, so this command line must not judge it.
                .strict(false),
        handler: handler(async (args) => {
            const action = String(args.action);
            const config = loadPackageBuildConfig();
            await loadEnvironment(config);
            const log = (message) => console.log(message);
            const tail = e2eTail(action);

            if (action === "seed") {
                await seedTestWorld({
                    config,
                    packageJson: readPackageJson(config),
                    log,
                });
                return;
            }

            const status =
                action === "fast" ? await e2eFast({ config, argv: tail, log })
                : action === "sweep" ?
                    await e2eSweep({
                        config,
                        packageJson: readPackageJson(config),
                        argv: tail,
                        log,
                    })
                :   await e2eRun({
                        config,
                        packageJson: readPackageJson(config),
                        mode: /** @type {"run"|"open"} */ (action),
                        suiteArgs: tail,
                        log,
                    });
            process.exit(status);
        }),
    };
}

/**
 * `bump [packages..]` — take a newer version of a dependency.
 *
 * npm does the resolving, so a bump whose dependency set changed is as correct
 * as one that moves three lines; patching the lockfile by hand is right only
 * while the two dependency sets match, and nothing says when they stop
 * matching. npm writes the lockfile with `package.json`'s indentation, and
 * this holds each file to the indent it already carried, so a lockfile indented
 * unlike its manifest keeps its own.
 *
 * Named nothing, it takes the first-party packages — the ones a person bumps
 * by hand, the moment a release publishes, usually to unblock the change that
 * prompted it. Third-party bumps arrive from Dependabot on their own schedule.
 *
 * @returns {object} The yargs command module.
 */
function bumpCommand() {
    return {
        command: "bump [packages..]",
        describe: "Take a newer published version of a declared dependency",
        builder: (y) =>
            y
                .positional("packages", {
                    type: "string",
                    array: true,
                    describe: "Packages to bump (default: every @heroiclands/* dependency)",
                })
                .option("tag", {
                    type: "string",
                    default: "latest",
                    describe: "Dist-tag to take",
                })
                .option("check", {
                    type: "boolean",
                    default: false,
                    describe: "Report what would change and write nothing",
                }),
        handler: handler(async (args) => {
            const rootDir = process.cwd();
            const result = bumpDependencies({
                rootDir,
                packages: args.packages,
                tag: args.tag,
                check: args.check,
            });

            if (result.changes.length === 0) {
                const named =
                    result.unchanged.length ?
                        result.unchanged.join(", ")
                    :   "no first-party dependency";
                console.log(`Already on the newest ${args.tag}: ${named}`);
                return;
            }

            for (const { name, from, to } of result.changes) {
                console.log(`${name}  ${from ?? "—"} → ${to}`);
            }

            if (result.checked) {
                console.log(
                    `\nRun without --check to take ${result.changes.length > 1 ? "them" : "it"}.`,
                );
                return;
            }

            for (const file of result.reindented) {
                console.log(`   kept the existing indentation of ${path.basename(file)}`);
            }
            console.log(
                `\nInstall it with \`npm ci\`, which resolves from the lockfile this just moved.`,
            );
        }),
    };
}

registerContentCommands(
    registerEncodingCommands(
        yargs(hideBin(process.argv))
            .scriptName("package-build")
            .command(initCommand())
            .command(ciCommand())
            .command(cleanCommand())
            .command(cacheCommand())
            .command(assetsCommand())
            .command(stageCommand())
            .command(calendarsCommand())
            .command(datefromCommand())
            .command(datetoCommand())
            .command(manifestCommand())
            .command(siteRootCommand())
            .command(typesCommand())
            .command(schemaCommand())
            .command(langCommand())
            .command(bumpCommand())
            .command(yamlCommand())
            .command(changelogCommand())
            .command(bundleCommand())
            .command(releaseCommand())
            .command(websiteImagesCommand())
            .command(deployCommand())
            .command(cdnCommand())
            .command(containerCommand())
            .command(e2eCommand()),
    ),
)
    .demandCommand(1, "Name a command.")
    .strict()
    .version(ownVersion())
    .help()
    .alias("help", "h")
    .epilog(
        "Run package-build <command> --help for that command's actions and options. PACKAGE_BUILD_CONFIG names a configuration file instead of searching from the working directory.",
    )
    .fail((message, err, cli) => {
        if (!err) cli.showHelp("error");
        if (["encode", "decode"].includes(process.argv[2])) {
            console.error(`package-build: ${err?.message ?? message}`);
            process.exit(2);
        }
        die(err ?? message);
    }).argv;
