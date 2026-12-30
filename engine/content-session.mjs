/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** One invocation's authored sources and context-specific prepared views. */
import { isErrorFinding } from "./reference-warnings.mjs";
import { assertSettlementRecords } from "./settlement-tables.mjs";
import { isNoteRecord, noteFile } from "./index-records.mjs";
import { buildCompileAudiences, rejectedCorpusNotes } from "./compile-corpus.mjs";
import path from "node:path";
import fs from "node:fs";
import { DEPLOYED_ASSET_TYPES } from "./asset-types.mjs";
import { createContentTimings } from "./content-timings.mjs";
import * as contentIndex from "./content-index.mjs";
import * as blocks from "./content-blocks.mjs";
import * as alerts from "./content-alerts.mjs";
import * as spans from "./content-spans.mjs";
import * as sql from "./sql-tables.mjs";
import { captureContentSources } from "./content-sources.mjs";
import { buildLinkIndex } from "./content-links.mjs";
import { runContext } from "./content-scripts.mjs";
import { resolveReference } from "./wikilinks.mjs";
import { loadForeignIndexes } from "./metadata-index.mjs";
import { loadPackConfig, configSourcePath, locateConfigError } from "./pack-config.mjs";
import { privateArtRoots } from "./art-inputs.mjs";
import { routerFor } from "./pack-router.mjs";
import { lintNoteStates } from "./stub-lint.mjs";
import { encodeAddresses } from "./address-values.mjs";

/**
 * @typedef {"index"|"lint"|"links"|"compile"} ContentTarget
 * @typedef {(source: string) => {blocks: ReturnType<typeof blocks.scanBlocks>, alerts: ReturnType<typeof alerts.scanAlerts>, spans: ReturnType<typeof spans.scanSpans>}} ContentSyntax
 * @typedef {{config?: import("../content-config.mjs").ContentBuildConfig, contentBase?: string, assetsBase?: string, skipDirectories?: readonly string[], router?: ReturnType<typeof routerFor>}} ContentSessionContext
 * @typedef {{frontmatter: object|null, body: string, raw: string, bodyLine?: number, bodyColumn?: number}} ContentNoteSource
 * @typedef {object} ContentSession
 * @property {import("../content-config.mjs").ContentBuildConfig} config
 * @property {string} contentBase
 * @property {string} assetsBase
 * @property {readonly string[]} skipDirectories
 * @property {ReturnType<typeof routerFor>} router
 * @property {ReturnType<typeof captureContentSources>} inventory
 * @property {Map<string, {raw: string}>} sources
 * @property {object[]} records
 * @property {Map<string, ContentNoteSource>} parsed
 * @property {object[]} warnings
 * @property {object[]} problems
 * @property {ReturnType<import("./art-masters.mjs").collectArtMasters>["masters"]} masters
 * @property {ReturnType<import("./art-masters.mjs").collectArtMasters>["identified"]} identified - The masters named by repository path and checksum, which an image recipe uses.
 * @property {ReturnType<typeof loadForeignIndexes>} foreign
 * @property {ContentSyntax} syntax
 * @property {import("./exception-run.mjs").ExceptionStage|undefined} exceptionStage
 * @property {Set<string>} eventWarnings - Event references reported during publication or compilation.
 * @property {Set<string>} settlementWarnings - Warnings already emitted in this session.
 * @property {import("./exception-run.mjs").ExceptionStage|undefined} indexExceptionStage
 * @property {import("./exception-run.mjs").ExceptionStage|undefined} sqlExceptionStage
 * @property {import("./sql-tables.mjs").SqlMode} sqlMode - `skip` in a check build, whose preparations answer only explicitly selected notes.
 * @property {readonly string[]|undefined} sqlNotes - Captured absolute note paths whose SQL is answered in a check build.
 * @property {(options?: ContentSessionContext) => void} assertContext
 * @property {(audience?: "all"|"public") => ReturnType<typeof sql.prepareTreeSqlTables>} sqlTables
 * @property {() => ReturnType<typeof sql.prepareLinkSqlTables>} linkTables
 * @property {(kind?: "lint"|"links") => Promise<ReturnType<typeof buildLinkIndex>>} audit
 * @property {() => Promise<import("./content-index.mjs").PreparedContentIndex>} publication
 * @property {() => ReturnType<import("./content-index.mjs").preparePublicationBodies>} publicationBodies - Internal captured body preparation with note-local reference and page-list findings.
 * @property {() => ReturnType<import("./compile-corpus.mjs").buildCompileCorpus>} compileCorpus
 * @property {(targets: readonly ContentTarget[]) => Promise<ContentSession>} prepare
 * @property {ReturnType<typeof createContentTimings>} timings
 * @property {() => void} assertUnchanged
 * @property {() => Promise<void>} dispose
 * @property {{directory: string, reused: boolean}[]} [artArchives] - The expanded directory of each `art.archives` entry in the shared download cache, and whether the session reused it or created it.
 */

/**
 * The explicit runner's target vocabulary and execution order.
 * @type {readonly ContentTarget[]}
 */
export const CONTENT_TARGETS = Object.freeze(["index", "lint", "links", "compile"]);

/** Register only authored note identities with an exception stage.
 * @param {import("./exception-run.mjs").ExceptionStage} stage - Index participant.
 * @param {Record<string, any>[]} records - Captured index records.
 */
export function registerExceptionNotes(stage, records) {
    stage.registerNotes(
        records.filter(isNoteRecord).flatMap((record) => {
            const canonical = record.address?.canonical;
            if (!canonical) return [];
            const value = typeof canonical === "string" ? canonical : encodeAddresses(canonical);
            return typeof value === "string" ? [value] : [];
        }),
    );
}

/**
 * Capture one source tree for index, lint, links and compilation.
 * No source or parser state is persisted or reused by another invocation.
 * Session-owned SQL resources close after both audiences settle, or on dispose.
 * @param {object} [options]
 * @param {import("../content-config.mjs").ContentBuildConfig} [options.config] - Exact resolved configuration.
 * @param {string} [options.contentBase] - Content root, defaulting to configuration.
 * @param {string} [options.assetsBase] - Assets root, defaulting to configuration.
 * @param {readonly string[]} [options.skipDirectories] - Resolved content scope.
 * @param {ReturnType<typeof routerFor>} [options.router] - One router shared by this session's compile.
 * @param {boolean} [options.trackChanges] - Snapshot physical input metadata for build phase guards.
 * @param {ReturnType<typeof createContentTimings>} [options.timings] - Invocation stage accounting.
 * @param {import("./exception-run.mjs").ExceptionStage} [options.exceptionStage] - Shared compilation exception participant.
 * @param {import("./exception-run.mjs").ExceptionStage} [options.indexExceptionStage] - Shared index exception participant.
 * @param {import("./exception-run.mjs").ExceptionStage} [options.sqlExceptionStage] - Shared `sql` table exception participant; the index participant, then the compilation participant, when absent.
 * @param {ReturnType<typeof import("./sql-timings.mjs").createSqlTimings>} [options.sqlTimings] - Per-query SQL accounting; absent, queries are not timed.
 * @param {import("./sql-tables.mjs").SqlMode} [options.sqlMode="answer"] - `skip` makes every preparation a check build's. Without `sqlNotes`, no database is loaded and no query runs.
 * @param {readonly string[]} [options.sqlNotes] - Note files whose SQL is answered in `skip` mode, resolved against the working directory. Other notes keep skipped SQL; every note still participates in index, checks and compile.
 * @param {{root: string, scratch: string}[]} [archives] The read-only roots of the expanded archives, each with a private directory for derived inputs.
 * @returns {Promise<ContentSession>} Captured sources and lazy prepared views; dispose after use.
 */
async function createContentSessionInternal(
    {
        config = loadPackConfig(),
        contentBase = config.paths.content,
        assetsBase = config.paths.assets,
        skipDirectories = config.skipDirectories,
        router = routerFor(config),
        timings = createContentTimings(),
        trackChanges = false,
        sqlTimings,
        exceptionStage,
        indexExceptionStage,
        sqlExceptionStage,
        sqlMode = "answer",
        sqlNotes,
    } = {},
    archives,
) {
    sql.assertSqlMode(sqlMode);
    if (sqlNotes !== undefined && sqlMode !== "skip")
        throw new Error("sqlNotes requires sqlMode: skip");
    if (sqlNotes !== undefined)
        sqlNotes = Object.freeze([...new Set(sqlNotes.map((file) => path.resolve(file)))]);
    if (config.art?.archives?.length && !archives) {
        const { openArtArchive } = await import("./art-archive.mjs");
        const opened = [];
        try {
            for (const [index, archive] of config.art.archives.entries()) {
                try {
                    const { root, scratch, directory, reused, dispose } = await openArtArchive(
                        archive.url,
                        archive.sha256,
                    );
                    opened.push({ root, scratch, directory, reused, dispose });
                } catch (cause) {
                    const field = `art.archives[${index}]`;
                    const error = Object.assign(new Error(`${field}: ${cause.message}`), { field });
                    throw locateConfigError(error, configSourcePath(config));
                }
            }
            const session = await createContentSessionInternal(
                {
                    config,
                    contentBase,
                    assetsBase,
                    skipDirectories,
                    router,
                    timings,
                    trackChanges,
                    sqlTimings,
                    exceptionStage,
                    indexExceptionStage,
                    sqlExceptionStage,
                    sqlMode,
                    sqlNotes,
                },
                opened.map(({ root, scratch }) => ({ root, scratch })),
            );
            session.artArchives = opened.map(({ directory, reused }) => ({ directory, reused }));
            const dispose = session.dispose.bind(session);
            let closing;
            session.dispose = () =>
                (closing ??= (async () => {
                    try {
                        await dispose();
                    } finally {
                        await Promise.all(opened.map((entry) => entry.dispose()));
                    }
                })());
            return session;
        } catch (error) {
            await Promise.all(opened.map((entry) => entry.dispose()));
            throw error;
        }
    }
    const tree = path.resolve(contentBase);
    const assets = path.resolve(assetsBase);
    const scope = [...skipDirectories];
    const inventory = timings.sync("source capture", () =>
        captureContentSources(tree, assets, scope),
    );
    const roots = archives?.map((archive) => archive.root) ?? config.art?.masterRoots ?? [];
    const componentRoots = config.art?.componentRoots ?? [];
    const artModule =
        roots.length || componentRoots.length ? await import("./art-masters.mjs") : undefined;
    const { assertPrivateArtRoots } = await import("./art-masters.mjs");
    assertPrivateArtRoots(privateArtRoots(config), [assets], { role: "input" });
    const art =
        artModule ?
            (await import("./art-collection.mjs")).collectPackageArtMasters(roots, config, {
                componentRoots,
                sources: inventory.sources,
                gameIcons: archives && {
                    scratch: new Map(archives.map((archive) => [archive.root, archive.scratch])),
                },
            })
        :   { masters: new Map(), findings: [], paths: [] };
    const fingerprint = (file) => {
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        return stat ? `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}` : "absent";
    };
    const fingerprints =
        trackChanges ?
            new Map(
                [
                    ...new Set([
                        tree,
                        ...DEPLOYED_ASSET_TYPES.map((entry) => path.resolve(assets, entry.root)),
                        ...inventory.paths.map((entry) => entry.file),
                        ...art.paths,
                    ]),
                ].map((file) => [file, fingerprint(file)]),
            )
        :   undefined;
    const parsed = new Map();
    const problems = [];
    const warnings = [];
    problems.push(...art.findings.filter(isErrorFinding));
    warnings.push(...art.findings.filter((finding) => !isErrorFinding(finding)));
    const foreign = timings.sync("dependency indexes", () =>
        loadForeignIndexes(config, [config.contentPackage]),
    );
    const syntaxCache = new Map();
    const prepared = new Map();
    const settledSqlAudiences = new Set();
    let disposed = false;
    let disposal;
    let sqlScope;
    const releaseSqlScope = () => {
        sqlScope?.dispose();
        sqlScope = undefined;
    };
    const active = () => {
        if (disposed) throw new Error("Content session has been disposed");
    };
    const syntax = (source) => {
        active();
        const text = String(source ?? "");
        if (!syntaxCache.has(text))
            syntaxCache.set(text, {
                blocks: blocks.scanBlocks(text),
                alerts: alerts.scanAlerts(text),
                spans: spans.scanSpans(text),
            });
        return syntaxCache.get(text);
    };
    const records = timings.sync("index derivation", () =>
        contentIndex.indexRecordsFor({
            config,
            contentBase: tree,
            assetsBase: assets,
            skipDirectories: scope,
            sources: inventory.indexSources,
            parsed,
            problems,
            warnings,
            foreignIndex: foreign.index,
            foreignReferences: foreign.references,
            syntax,
            timings,
            masterRecords: artModule ? artModule.masterAssetRecords(art.masters) : [],
            identifiedMasters: art.identified,
        }),
    );
    if (indexExceptionStage) {
        registerExceptionNotes(indexExceptionStage, records);
        const missingRecords = new Set();
        for (const collection of [problems, warnings]) {
            const retained = collection.filter((finding) => {
                const suppressed =
                    typeof finding.rule === "string" &&
                    typeof finding.address === "string" &&
                    config.exceptions?.some((entry) => entry.rule === finding.rule) &&
                    indexExceptionStage.suppress({
                        rule: finding.rule,
                        address: finding.address,
                    });
                if (suppressed && finding.recordMissing && finding.severity === "error")
                    missingRecords.add(finding.file);
                return !suppressed;
            });
            collection.splice(0, collection.length, ...retained);
        }
        for (const file of missingRecords)
            problems.push({
                file,
                recordMissing: true,
                severity: "error",
                rule: "content.index-incomplete",
                message: "the note cannot be included in the content index",
            });
    }
    // A warning reaches `problems` from a producer that reports both
    // severities in one list. It moves to `warnings`, which every command
    // prints and none fails on.
    const misfiled = problems.filter((finding) => !isErrorFinding(finding));
    if (misfiled.length) {
        problems.splice(0, problems.length, ...problems.filter(isErrorFinding));
        warnings.push(...misfiled.map((finding) => ({ ...finding, severity: "warning" })));
    }
    const memo = (key, make) => {
        active();
        if (!prepared.has(key))
            prepared.set(
                key,
                Promise.resolve().then(() => timings.measure(key, make)),
            );
        else timings.hit(key);
        return prepared.get(key);
    };
    const settlementWarnings = new Set();
    const session = {
        eventWarnings: new Set(),
        settlementWarnings,
        timings,
        config,
        contentBase: tree,
        assetsBase: assets,
        skipDirectories: scope,
        router,
        inventory,
        sources: inventory.sources,
        records,
        parsed,
        problems,
        warnings,
        masters: art.masters,
        identified: art.identified ?? new Map(),
        foreign,
        syntax,
        exceptionStage,
        indexExceptionStage,
        sqlExceptionStage,
        sqlMode,
        sqlNotes,
        /** Refuse a stale capture after any build phase changes an input. */
        assertUnchanged() {
            active();
            if (!fingerprints)
                throw new Error("Content change tracking was not enabled for this session");
            for (const [file, before] of fingerprints)
                if (fingerprint(file) !== before)
                    throw new Error(
                        `Content sources changed during the build: ${file}. Finish source generation before content build.`,
                    );
        },
        /** Refuse use with a different configuration, root, scope or router. */
        assertContext(options = {}) {
            active();
            if (
                (options.config !== undefined && options.config !== config) ||
                (options.contentBase !== undefined && path.resolve(options.contentBase) !== tree) ||
                (options.assetsBase !== undefined && path.resolve(options.assetsBase) !== assets) ||
                (options.skipDirectories !== undefined &&
                    JSON.stringify(options.skipDirectories) !== JSON.stringify(scope)) ||
                (options.router !== undefined && options.router !== router)
            )
                throw new Error(
                    "Content session context does not match configuration, roots, scope or router",
                );
        },
        async sqlTables(audience = "all") {
            if (audience !== "all" && audience !== "public")
                throw new Error(`Unknown SQL audience: ${audience}`);
            return memo(`sql:${audience}`, async () => {
                try {
                    return await sql.prepareTreeSqlTables(tree, {
                        config,
                        records,
                        parsed,
                        audience,
                        skipDirectories: scope,
                        foreignIndex: foreign.index,
                        foreignStubs: foreign.stubs,
                        syntax,
                        exceptionTracker:
                            sqlExceptionStage ?? indexExceptionStage ?? exceptionStage,
                        sqlTimings,
                        settlementWarnings,
                        sqlMode,
                        sqlNotes,
                        database: async () => {
                            active();
                            if (!sqlScope) {
                                const dependencies = await sql.cachedDependencies(config);
                                active();
                                sqlScope ??= sql.createConfiguredNotesDatabaseScope(
                                    records,
                                    config,
                                    {
                                        dependencies,
                                        foreign,
                                        contentBase: tree,
                                    },
                                );
                            }
                            return sqlScope.database(audience);
                        },
                    });
                } finally {
                    // Each audience has one cached preparation. Both settling
                    // drains every query while retaining the rendered results.
                    settledSqlAudiences.add(audience);
                    if (settledSqlAudiences.size === 2) releaseSqlScope();
                }
            });
        },
        async linkTables() {
            return memo("link-tables", () =>
                sql.prepareLinkSqlTables(tree, {
                    config,
                    records,
                    parsed,
                    skipDirectories: scope,
                    foreignIndex: foreign.index,
                    prepareAudience: (audience) => session.sqlTables(audience),
                }),
            );
        },
        async audit(kind = "links") {
            if (kind !== "lint" && kind !== "links") throw new Error(`Unknown audit view: ${kind}`);
            return memo(`audit:${kind}`, async () =>
                buildLinkIndex(tree, {
                    config,
                    records,
                    parsed,
                    skipDirectories: scope,
                    foreign,
                    sqlTables:
                        kind === "lint" ?
                            await session.sqlTables("all")
                        :   await session.linkTables(),
                }),
            );
        },
        async publicationBodies() {
            return memo("publication-bodies", () =>
                contentIndex.preparePublicationBodies({
                    contentBase: tree,
                    config,
                    records,
                    parsed,
                    foreign,
                    router,
                    syntax,
                    prepareAudience: (audience) => session.sqlTables(audience),
                    sqlMode,
                    sqlNotes,
                    exceptionTracker: indexExceptionStage,
                    settlementWarnings,
                    deferReferences: true,
                    deferPageLists: true,
                }),
            );
        },
        async publication() {
            return memo("publication", () =>
                contentIndex.prepareContentIndex({ config, contentBase: tree, session }),
            );
        },
        async compileCorpus() {
            active();
            return memo("compile", async () => {
                assertSettlementRecords(records, {
                    fileOf: (record) => noteFile(tree, record),
                    rawOf: (file) => parsed.get(file)?.raw,
                    foreignIndex: foreign.index,
                    foreignStubs: foreign.stubs,
                    config,
                    exceptionTracker: exceptionStage,
                    settlementWarnings,
                });
                const tables = {};
                for (const audience of ["public", "all"])
                    tables[audience] = await session.sqlTables(audience);
                // Native conversion reports reference and page-list failures once per note.
                const bodies = await session.publicationBodies();
                const audiences = buildCompileAudiences(tree, router, {
                    config,
                    records,
                    tables,
                    foreign,
                    bodies,
                    syntax,
                });
                const { sqlTables, linkIndex } = audiences.public;
                return {
                    config,
                    currentDate: config.currentDate,
                    runs: runContext(config, records, {
                        referenceName: (target) => resolveReference(linkIndex, target)?.name,
                    }),
                    records,
                    foreign,
                    parsed,
                    pageSources: bodies.foundryBodies,
                    eventWarnings: session.eventWarnings,
                    problems,
                    rejectedNotes: rejectedCorpusNotes({ config, parsed, problems }),
                    sqlTables,
                    syntax,
                    linkIndex,
                    audiences,
                };
            });
        },
        /** Complete selected preparations before a caller starts a writer. */
        async prepare(targets) {
            active();
            for (const target of targets)
                if (!CONTENT_TARGETS.includes(target))
                    throw new Error(`Unknown content target: ${target}`);
            if (targets.includes("index") || targets.includes("compile")) {
                const stateErrors = lintNoteStates(tree, {
                    records,
                    parsed,
                    contentPackage: config.contentPackage,
                }).findings.filter((finding) => finding.severity === "error");
                const findings = [...problems, ...stateErrors];
                if (findings.length)
                    throw Object.assign(new Error("Content preparation failed"), { findings });
            }
            for (const target of CONTENT_TARGETS.filter((target) => targets.includes(target))) {
                if (target === "index") await session.publication();
                else if (target === "compile") await session.compileCorpus();
                else await session.audit(target);
            }
            return session;
        },
        /** Release this invocation's derived views; captured inputs stay unchanged. */
        dispose() {
            if (disposed) return disposal;
            disposed = true;
            // A preparation can still be querying after its database opens.
            // Keep the promises before clearing memoized results, and drain
            // both successful and failed work before closing native resources.
            const pending = [...prepared.values()];
            disposal = Promise.allSettled(pending).then(() => {
                releaseSqlScope();
                syntaxCache.clear();
            });
            prepared.clear();
            return disposal;
        },
    };
    return session;
}

/**
 * Capture one invocation's sources and artwork. Dispose after use.
 * @param {Parameters<typeof createContentSessionInternal>[0]} [options] Session context.
 * @returns {Promise<ContentSession>} Captured session.
 */
export async function createContentSession(options = {}) {
    return createContentSessionInternal(options);
}
