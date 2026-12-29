/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import { writeSvgProvenance } from "../engine/art-provenance.mjs";
import { defineConfig } from "../index.mjs";
import { buildSite, siteBuildFailed } from "../engine/site-build.mjs";
import { buildPackageSite } from "../engine/site-render.mjs";
import { DATA_KEY_RULES } from "../engine/rules-data-keys.mjs";
import { renderSitePage } from "../engine/site-page.mjs";
import { createExceptionTracker } from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { PAGE_LIST_RULES } from "../engine/rules-page-lists.mjs";
import { TABLE_FIGURE_RULES } from "../engine/rules-table-figure.mjs";
import { SQL_TABLE_RULES } from "../engine/rules-sql-tables.mjs";
import { preparePageLists } from "../engine/page-lists.mjs";
import { findSqlBlocks } from "../engine/sql-tables.mjs";
import { prepareTreeSqlTables } from "../engine/sql-tables.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { createExceptionRun, createExceptionRunId } from "../engine/exception-run.mjs";
import { serveSite } from "../engine/site-serve.mjs";
import { cacheNavigation, fixtureConfig } from "./helpers/parity";
import { expandedArchiveName } from "../engine/art-archive.mjs";
import {
    removeTreeSync,
    serveArchive,
    stopServingArchives,
    withdrawArchive,
} from "./helpers/art-archive-server.js";

const roots: string[] = [];
afterEach(() => {
    stopServingArchives();
    for (const root of roots.splice(0)) removeTreeSync(root);
    vi.unstubAllEnvs();
});

function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-exception-"));
    roots.push(root);
    const content = path.join(root, "assets/content");
    fs.mkdirSync(content, { recursive: true });
    fs.writeFileSync(path.join(root, "package.json"), '{"name":"demo","version":"1.0.0"}');
    fs.writeFileSync(
        path.join(content, "home.md"),
        "---\ntype: homepage\nshortcode: root\n---\nHome.\n",
    );
    for (const name of ["first", "second"]) {
        fs.writeFileSync(
            path.join(content, `${name}.md`),
            `---\ntype: doc\nsubType: rules\nshortcode: ${name}\nname: { full: ${name} }\n---\nSee [[doc-absent|missing]].\n[Words]{.verse\n`,
        );
    }
    const config = defineConfig({
        rootDir: root,
        contentPackage: "demo",
        foundryPackage: "demo",
        packageKind: "modules",
        compatibility: { minimum: "14.359" },
        stats: { lastModifiedBy: "demobuilder0000" },
        packs: [{ name: "journals", type: "JournalEntry" }],
        publish: { address: { prefix: "kb/" } },
        site: {},
    });
    return { root, config };
}

describe("site exceptions", () => {
    it("reports event-to-prose collisions unless the owning note is excepted", () => {
        const { root, config } = fixture();
        for (const code of ["first", "second"])
            fs.writeFileSync(
                path.join(root, `assets/content/${code}.md`),
                `---\ntype: doc\nsubType: rules\nshortcode: ${code}\nname: { full: ${code} }\ndata:\n  events:\n    - id: same\n      summary: An event\n      when: "1"\n---\n\n# Heading {#same}\n\nText.\n`,
            );
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "content.event-anchor-duplicate", address: "doc-first", reason: "Known" },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        const errors = result.secretErrors.filter(
            (finding) => finding.rule === "content.event-anchor-duplicate",
        );
        expect(errors).toMatchObject([{ address: "demo-note-doc-second", line: 8 }]);
        expect(tracker.counts()).toEqual([1]);
    });
    it("filters duplicate markup anchors only for the addressed note", () => {
        const { root, config } = fixture();
        for (const code of ["first", "second"])
            fs.writeFileSync(
                path.join(root, `assets/content/${code}.md`),
                `---\ntype: doc\nsubType: rules\nshortcode: ${code}\nname: { full: ${code} }\n---\n\n[One]{#same} and [Two]{#same}.\n`,
            );
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "content.markup-anchor-duplicate", address: "doc-first", reason: "Known" },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(result.secretErrors.map((finding) => [finding.rule, finding.address])).toEqual([
            ["content.markup-anchor-duplicate", "demo-note-doc-second"],
        ]);
        expect(tracker.counts()).toEqual([1]);
    });
    it("waives page-break placement only on the selected note", () => {
        const { root, config } = fixture();
        for (const code of ["first", "second"])
            fs.writeFileSync(
                path.join(root, `assets/content/${code}.md`),
                `---\ntype: doc\nsubType: rules\nshortcode: ${code}\nname: { full: ${code} }\n---\n\nText.\n--- {.page-break}\n`,
            );
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "content.page-break-placement", address: "doc-first", reason: "Known" },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(result.secretErrors.map((finding) => [finding.rule, finding.address])).toEqual([
            ["content.page-break-placement", "demo-note-doc-second"],
        ]);
        expect(tracker.counts()).toEqual([1]);
    });
    it("filters alert findings only on the selected indexed note", () => {
        const { root, config } = fixture();
        for (const code of ["first", "second"])
            fs.writeFileSync(
                path.join(root, `assets/content/${code}.md`),
                `---\ntype: doc\nsubType: rules\nshortcode: ${code}\nname: { full: ${code} }\n---\n\n> [!TIP] {.bad!}\n> Body.\n`,
            );
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "content.attribute-class-invalid", address: "doc-first", reason: "Known" },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(result.secretErrors.map((finding) => [finding.rule, finding.address])).toEqual([
            ["content.attribute-class-invalid", "demo-note-doc-second"],
        ]);
        expect(tracker.counts()).toEqual([1]);
    });
    it("does not apply an unclosed-marker exception to an empty alert type", () => {
        const { root, config } = fixture();
        fs.writeFileSync(
            path.join(root, "assets/content/first.md"),
            "---\ntype: doc\nsubType: rules\nshortcode: first\nname: { full: first }\n---\n\n> [!]\n> Body.\n",
        );
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "content.alert-marker-unclosed", address: "doc-first", reason: "Known" },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(
            result.secretErrors.some(
                (finding) =>
                    finding.rule === "content.alert-type-invalid" &&
                    finding.address === "demo-note-doc-first",
            ),
        ).toBe(true);
        expect(tracker.counts()).toEqual([0]);
    });
    it("revalidates frontmatter edits and retains the last good page on a new culture conflict", async () => {
        const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "site-parent-live-")));
        roots.push(root);
        fs.cpSync(path.join(process.cwd(), "tests/fixtures/site-search"), root, {
            recursive: true,
        });
        const content = path.join(root, "assets/content");
        for (const [code, type, data] of [
            ["northfolk", "lore", "lang: en"],
            ["southfolk", "lore", "lang: en"],
            ["north", "place", "culture: lore-northfolk"],
            ["south", "place", "culture: lore-southfolk"],
            ["pass", "place", "parents: [north]"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: ${type}\n${type === "lore" ? "subType: culture\n" : ""}shortcode: ${code}\nname: { full: ${code} }\ndata: { ${data} }\n---\n\nOriginal body.\n`,
            );
        const config = fixtureConfig(root);
        cacheNavigation(config);
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: config.contentPackage,
            entries: [],
            stages: ["preview"],
        });
        const stage = run.stage("preview");
        const events: any[] = [];
        const served = await serveSite({
            config,
            out: path.join(root, "build/site/searchdemo"),
            port: 0,
            search: false,
            exceptionTracker: stage,
            report: (event) => events.push(event),
        });
        try {
            await served.settled();
            expect(events.some((event) => event.kind === "built")).toBe(true);
            stage.finish();
            expect(run.finalize().counts).toEqual([]);
            const before = run.snapshot("preview").stages[0].findings.length;
            const file = path.join(content, "pass.md");
            fs.writeFileSync(
                file,
                fs
                    .readFileSync(file, "utf8")
                    .replace("parents: [north]", "parents: [north, south]")
                    .replace("Original body.", "Invalid changed body."),
            );
            for (let i = 0; i < 200 && !events.some((event) => event.kind === "failed"); i++)
                await new Promise((resolve) => setTimeout(resolve, 25));
            const failure = events.find((event) => event.kind === "failed");
            expect(
                failure?.findings?.some(
                    (finding: any) => finding.rule === "content.culture-conflict",
                ),
            ).toBe(true);
            expect(
                events.filter(
                    (event) => event.kind === "progress" && event.message === "indexing content",
                ),
            ).toHaveLength(2);
            const html = await (await fetch(new URL("place-pass/", served.url))).text();
            expect(html).toContain("Original body.");
            expect(html).not.toContain("Invalid changed body.");
            expect(run.snapshot("preview").stages[0].findings).toHaveLength(before);
        } finally {
            await served.close();
        }
    }, 240_000);
    it.each([false, true])(
        "validates live edits with archive=%s and keeps the last good site",
        async (archive) => {
            const root = fs.realpathSync(
                fs.mkdtempSync(path.join(os.tmpdir(), "site-state-live-")),
            );
            roots.push(root);
            fs.cpSync(path.join(process.cwd(), "tests/fixtures/site-search"), root, {
                recursive: true,
            });
            const initialConfig = fixtureConfig(root);
            const cacheHome = path.join(root, "user-cache");
            vi.stubEnv("XDG_CACHE_HOME", cacheHome);
            let config = initialConfig;
            let archiveUrl: string | undefined;
            let archiveBytes: Buffer | undefined;
            let expanded: string | undefined;
            if (archive) {
                const icon = writeSvgProvenance('<svg xmlns="http://www.w3.org/2000/svg"/>', {
                    address: "searchdemo-none-icon-standin",
                    subject: "graphic",
                    creator: ["Artist"],
                    rights: "Terms",
                    license: "CC-BY-SA-4.0",
                    ai: false,
                }).bytes;
                const bytes = Buffer.from(zipSync({ "icons/standin.svg": icon }));
                const sha256 = createHash("sha256").update(bytes).digest("hex");
                archiveUrl = serveArchive("https://127.0.0.1:1/archive.zip", bytes);
                archiveBytes = bytes;
                expanded = path.join(
                    cacheHome,
                    "heroiclands/downloads",
                    expandedArchiveName(archiveUrl, sha256),
                );
                config = {
                    ...initialConfig,
                    art: {
                        ...initialConfig.art,
                        archives: [{ url: archiveUrl, sha256 }],
                    },
                };
            }
            cacheNavigation(config);
            const file = path.join(root, "assets/content/Places/portlow.md");
            const original = fs.readFileSync(file, "utf8");
            const rule = {
                rule: "content.note-body-placeholder",
                address: "place-portlow",
                reason: "Known",
            };
            for (const waived of [false, true]) {
                fs.writeFileSync(file, original);
                const configured = { ...config, exceptions: waived ? [rule] : [] };
                const run = createExceptionRun({
                    runId: createExceptionRunId(),
                    contentPackage: config.contentPackage,
                    entries: configured.exceptions,
                    stages: ["preview"],
                });
                const stage = run.stage("preview");
                const events: string[] = [];
                const details: string[] = [];
                const progress: string[] = [];
                const served = await serveSite({
                    config: configured,
                    out: path.join(root, `build/site-${waived}/searchdemo`),
                    port: 0,
                    search: false,
                    exceptionTracker: stage,
                    report: (event) => {
                        events.push(event.kind);
                        if (event.error) details.push(String(event.error));
                        if (event.message) progress.push(event.message);
                    },
                });
                const waitFor = async (kind: string, count = 1) => {
                    for (
                        let i = 0;
                        i < 200 && events.filter((event) => event === kind).length < count;
                        i++
                    )
                        await new Promise((resolve) => setTimeout(resolve, 25));
                    expect(events.filter((event) => event === kind).length).toBeGreaterThanOrEqual(
                        count,
                    );
                };
                try {
                    await served.settled();
                    expect(events, details.join("\n")).toContain("built");
                    stage.finish();
                    expect(run.finalize().counts).toEqual(waived ? [0] : []);
                    const initialFindings = run.snapshot("preview").stages[0].findings.length;
                    const initialIndexing = progress.filter(
                        (message) => message === "indexing content",
                    ).length;
                    // An edit that opened the archive again would find it neither cached nor served.
                    if (expanded && archiveUrl) {
                        withdrawArchive(archiveUrl);
                        fs.renameSync(expanded, `${expanded}.aside`);
                    }
                    fs.writeFileSync(
                        file,
                        original.replace("Portlow is a place of the small world.", "TBD"),
                    );
                    await waitFor(waived ? "page" : "failed");
                    const afterEdit = await (
                        await fetch(new URL("place-portlow/", served.url))
                    ).text();
                    expect(afterEdit).toContain(waived ? "TBD" : "small world");
                    expect(
                        progress.filter((message) => message === "indexing content"),
                    ).toHaveLength(initialIndexing);
                    if (expanded && archiveUrl && archiveBytes) {
                        fs.renameSync(`${expanded}.aside`, expanded);
                        serveArchive(archiveUrl, archiveBytes);
                    }
                    const failedBefore = events.filter((event) => event === "failed").length;
                    fs.writeFileSync(
                        file,
                        fs
                            .readFileSync(file, "utf8")
                            .replace("full: Portlow", "full: Portlow Village"),
                    );
                    await waitFor(waived ? "built" : "failed", waived ? 2 : failedBefore + 1);
                    const afterRebuild = await (
                        await fetch(new URL("place-portlow/", served.url))
                    ).text();
                    expect(afterRebuild).toContain(waived ? "Portlow Village" : "small world");
                    expect(
                        progress.filter((message) => message === "indexing content"),
                    ).toHaveLength(initialIndexing + 1);
                    expect(run.snapshot("preview").stages[0].findings).toHaveLength(
                        initialFindings,
                    );
                } finally {
                    await served.close();
                }
            }
        },
        240_000,
    );
    it("serves and fully rebuilds a site after a waived culture conflict without recounting", async () => {
        const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "site-culture-live-")));
        roots.push(root);
        fs.cpSync(path.join(process.cwd(), "tests/fixtures/site-search"), root, {
            recursive: true,
        });
        const content = path.join(root, "assets/content");
        for (const [code, type, data] of [
            ["northfolk", "lore", "lang: en"],
            ["southfolk", "lore", "lang: en"],
            ["north", "place", "culture: lore-northfolk"],
            ["south", "place", "culture: lore-southfolk"],
            ["pass", "place", "parents: [north, south]"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: ${type}\n${type === "lore" ? "subType: culture\n" : ""}shortcode: ${code}\nname: { full: ${code} }\ndata: { ${data} }\n---\n\nPublished content.\n`,
            );
        const rule = { rule: "content.culture-conflict", address: "place-pass", reason: "Known" };
        const config = { ...fixtureConfig(root), exceptions: [rule] };
        cacheNavigation(config);
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: config.contentPackage,
            entries: [rule],
            stages: ["preview"],
        });
        const stage = run.stage("preview");
        const session = await createContentSession({ config, indexExceptionStage: stage });
        expect(session.problems).toEqual([]);
        const events: string[] = [];
        const served = await serveSite({
            config,
            out: path.join(root, "build/site/searchdemo"),
            port: 0,
            search: false,
            session,
            exceptionTracker: stage,
            report: (event) => events.push(event.kind),
        });
        try {
            await served.settled();
            expect(events).toContain("built");
            stage.finish();
            expect(run.finalize().counts).toEqual([1]);
            const initial = run.snapshot("preview").stages[0].findings.length;
            const file = path.join(content, "pass.md");
            fs.writeFileSync(
                file,
                fs.readFileSync(file, "utf8").replace("full: pass", "full: pass changed"),
            );
            for (let i = 0; i < 200 && events.filter((event) => event === "built").length < 2; i++)
                await new Promise((resolve) => setTimeout(resolve, 25));
            expect(events.filter((event) => event === "built")).toHaveLength(2);
            expect(await (await fetch(new URL("place-pass/", served.url))).text()).toContain(
                "pass changed",
            );
            expect(run.snapshot("preview").stages[0].findings).toHaveLength(initial);
        } finally {
            await served.close();
            await session.dispose();
        }
    }, 240_000);
    it("uses a validated index for site SQL preparation after a culture exception", async () => {
        const { root, config } = fixture();
        const content = path.join(root, "assets/content");
        for (const [code, type, data] of [
            ["northfolk", "lore", "lang: en"],
            ["southfolk", "lore", "lang: en"],
            ["north", "place", "culture: lore-northfolk"],
            ["south", "place", "culture: lore-southfolk"],
            ["pass", "place", "parents: [north, south]"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: ${type}\n${type === "lore" ? "subType: culture\n" : ""}shortcode: ${code}\nname: { full: ${code} }\ndata: { ${data} }\n---\n\nPublished content.\n`,
            );
        const rule = { rule: "content.culture-conflict", address: "place-pass", reason: "Known" };
        const configured = { ...config, exceptions: [rule] };
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [rule],
        });
        const session = await createContentSession({
            config: configured,
            indexExceptionStage: tracker,
        });
        try {
            expect(session.problems).toEqual([]);
            expect(tracker.counts()).toEqual([1]);
            const sqlTables = await prepareTreeSqlTables(content, {
                config: configured,
                records: session.records,
                parsed: session.parsed,
                audience: "all",
                populationAudience: "public",
            });
            expect(
                buildSite({
                    config: configured,
                    sqlTables,
                    records: session.records,
                    exceptionTracker: tracker,
                }).site,
            ).toBeDefined();
            expect(tracker.counts()).toEqual([1]);
        } finally {
            await session.dispose();
        }
    });
    it("blocks unsafe page lists even when their findings are waived and permits a waived empty list", () => {
        const { root, config } = fixture();
        const registry = createPackageDiagnosticRuleRegistry();
        const rules = registry.extend(
            [...PAGE_LIST_RULES, ...TABLE_FIGURE_RULES, ...SQL_TABLE_RULES].filter(
                (rule) => !registry.has(rule.code),
            ),
        );
        const note = path.join(root, "assets/content/first.md");
        const write = (body: string) =>
            fs.writeFileSync(
                note,
                `---\ntype: doc\nsubType: rules\nshortcode: first\nname: { full: first }\n---\n${body}\n`,
            );
        const invalidBody = "```pagelist {sort=wrong extra=value}\n:::secret\nPrivate\n:::\n```";
        write(invalidBody);
        const prepared = (body: string) => {
            const tables: any = new Map();
            tables.pageLists = preparePageLists([], [{ source: note, markdown: body }]);
            return tables;
        };
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                "page-list.attribute-unknown",
                "page-list.tag-required",
                "page-list.sort-invalid",
                "page-list.body-forbidden",
                "content.table-incomplete",
            ].map((rule) => ({ rule, address: "doc-*", reason: "Known" })),
        });
        const invalid = buildSite({
            config,
            sqlTables: prepared(invalidBody),
            exceptionTracker: tracker,
        });
        expect(siteBuildFailed(invalid)).toBe(true);
        expect(
            invalid.tableErrors.some((finding) => finding.rule === "content.table-incomplete"),
        ).toBe(true);
        const page = invalid.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!;
        expect(page.markdown).not.toContain("Private");
        expect(page.markdown).not.toContain("pagelist");
        expect(tracker.counts()).toEqual([1, 1, 1, 1, 0]);
        const emptyBody = "Before\n\n```pagelist {tag=nonexistent}\n```\n\nAfter";
        write(emptyBody);
        const emptyTracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [{ rule: "page-list.empty", address: "doc-*", reason: "Known" }],
        });
        const empty = buildSite({
            config,
            sqlTables: prepared(emptyBody),
            exceptionTracker: emptyTracker,
        });
        expect(empty.tableErrors).toEqual([]);
        const emptyPage = empty.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!;
        expect(emptyPage.markdown).toContain("Before");
        expect(emptyPage.markdown).toContain("After");
        expect(emptyPage.markdown).not.toContain("pagelist");
        expect(emptyTracker.counts()).toEqual([1]);
        const code = "```text\nordinary example\n```";
        write(code);
        const codeResult = buildSite({ config });
        expect(
            codeResult.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.markdown,
        ).toContain("ordinary example");
        const sql = "```sql\nSELECT private FROM notes\n```";
        write(sql);
        const sqlTracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                "content.table-sql-unprepared",
                "content.table-incomplete",
                "table.sql-empty",
            ].map((rule) => ({ rule, address: "doc-*", reason: "Known" })),
        });
        const invalidHeader = "```sql {allow-empty=yes section-level=9}\nSELECT 1\n```";
        write(invalidHeader);
        const [header] = findSqlBlocks(invalidHeader);
        const headerTables = new Map([
            [note, [{ reason: header.problems.join("; "), findings: header.findings }]],
        ]);
        const selective = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [{ rule: "table.sql-allow-empty-boolean", address: "doc-*", reason: "Known" }],
        });
        const headerResult = buildSite({
            config,
            sqlTables: headerTables,
            exceptionTracker: selective,
        });
        expect(headerResult.tableErrors.map((finding) => finding.rule)).toEqual([
            "table.sql-section-level-invalid",
            "content.table-incomplete",
        ]);
        expect(selective.counts()).toEqual([1]);
        expect(
            headerResult.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.markdown,
        ).not.toContain("SELECT 1");
        write(sql);
        const unprepared = buildSite({ config, exceptionTracker: sqlTracker });
        expect(siteBuildFailed(unprepared)).toBe(true);
        expect(
            unprepared.tableErrors.some((finding) => finding.rule === "content.table-incomplete"),
        ).toBe(true);
        expect(
            unprepared.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.markdown,
        ).not.toContain("SELECT private");
        expect(sqlTracker.counts()).toEqual([1, 0, 0]);
        const invalidSql = new Map([
            [note, [{ reason: "SQL query uses a forbidden file reference" }]],
        ]);
        const invalidQuery = buildSite({
            config,
            sqlTables: invalidSql,
            exceptionTracker: sqlTracker,
        });
        expect(siteBuildFailed(invalidQuery)).toBe(true);
        expect(
            invalidQuery.tableErrors.some(
                (finding) =>
                    finding.reason === "SQL query uses a forbidden file reference" && !finding.rule,
            ),
        ).toBe(true);
        expect(
            invalidQuery.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.markdown,
        ).not.toContain("SELECT private");
        expect(sqlTracker.counts()).toEqual([1, 0, 0]);
        const sqlTables = new Map([
            [note, [{ markdown: "| Name |\n| --- |", rows: 0, allowEmpty: false }]],
        ]);
        const emptySql = buildSite({ config, sqlTables, exceptionTracker: sqlTracker });
        expect(emptySql.tableErrors).toEqual([]);
        const rendered = emptySql.site!.pages.find(
            (entry) => entry.page.fm.shortcode === "first",
        )!.markdown;
        expect(rendered).toContain("Name");
        expect(rendered).not.toContain("SELECT private");
        expect(sqlTracker.counts()).toEqual([1, 0, 1]);
        const missingMarkdown = new Map([[note, [{ rows: 0, allowEmpty: false }]]]);
        const missing = buildSite({
            config,
            sqlTables: missingMarkdown,
            exceptionTracker: sqlTracker,
        });
        expect(siteBuildFailed(missing)).toBe(true);
        expect(
            missing.tableErrors.some((finding) => finding.rule === "content.table-incomplete"),
        ).toBe(true);
        expect(
            missing.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.markdown,
        ).not.toContain("SELECT private");
        write("```sql\nSELECT private");
        const unclosed = buildSite({ config, exceptionTracker: sqlTracker });
        expect(siteBuildFailed(unclosed)).toBe(true);
        expect(
            unclosed.tableErrors.some(
                (finding) => finding.rule === "content.table-sql-fence-unclosed",
            ),
        ).toBe(true);
        expect(
            unclosed.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.markdown,
        ).not.toContain("SELECT private");
    });
    it("filters only the selected rule and note while retaining all rendered pages", () => {
        const { config } = fixture();
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                {
                    rule: "link.unresolved",
                    address: "doc-first",
                    reason: "A deliberate broken link",
                },
                {
                    rule: "content.span-attributes-unclosed",
                    address: "doc-second",
                    reason: "A deliberate malformed span",
                },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(result.site?.pages).toHaveLength(2);
        expect(result.wikiErrors.map((e) => e.address)).toEqual(["demo-note-doc-second"]);
        expect(result.secretErrors.map((e) => e.address)).toEqual(["demo-note-doc-first"]);
        expect(tracker.counts()).toEqual([1, 1]);
        expect(siteBuildFailed(result)).toBe(true);
        const first = result.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!;
        expect(result.site!.renderNote(first.page.file)).not.toBeNull();
        expect(tracker.counts()).toEqual([1, 1]);
    });

    it.each([
        ["site", [{ index: 1, kind: "unused-exception" }]],
        ["preview", []],
    ] as const)(
        "counts suppressions in the %s stage and audits only the rules it owns",
        (stage, findings) => {
            const { config } = fixture();
            const run = createExceptionRun({
                runId: createExceptionRunId(),
                contentPackage: "demo",
                stages: [stage],
                entries: [
                    { rule: "link.unresolved", address: "doc-first", reason: "Deliberate." },
                    { rule: "site.table-in-body", address: "doc-second", reason: "Unused." },
                ],
            });
            const participant = run.stage(stage);
            participant.registerNotes(["demo-note-doc-first", "demo-note-doc-second"]);
            const result = buildSite({ config, exceptionTracker: participant });
            expect(result.wikiErrors.map((e) => e.address)).toEqual(["demo-note-doc-second"]);
            participant.finish();
            // `link.unresolved` is owned by the links stage, so neither audits it.
            expect(run.finalize()).toEqual({ counts: [1, 0], findings });
        },
    );

    it("retains the findings without a tracker", () => {
        const { config } = fixture();
        const result = buildSite({ config });
        expect(result.wikiErrors).toHaveLength(2);
        expect(result.secretErrors).toHaveLength(2);
        expect(siteBuildFailed(result)).toBe(true);
    });

    it("keeps each rendered page when all of its findings are excepted", () => {
        const { config } = fixture();
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "link.unresolved", address: "doc-*", reason: "A deliberate broken link" },
                {
                    rule: "content.span-attributes-unclosed",
                    address: "doc-*",
                    reason: "A deliberate malformed span",
                },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(siteBuildFailed(result)).toBe(false);
        expect(result.site?.pages).toHaveLength(2);
        expect(result.site?.pages.every((entry) => entry.markdown.includes("Words"))).toBe(true);
        expect(tracker.counts()).toEqual([2, 2]);
    });

    it("does not use a mismatched or absent owner to suppress a finding", () => {
        const { config } = fixture();
        const result = buildSite({ config });
        const page = result.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.page;
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                {
                    rule: "link.unresolved",
                    address: "doc-first",
                    reason: "A deliberate broken link",
                },
            ],
        });
        for (const ownerAddress of ["demo-note-doc-second", undefined]) {
            const rendered = renderSitePage(
                { ...page, ownerAddress },
                {
                    index: result.site!.index,
                    foreign: result.site!.foreign,
                    config,
                    exceptionTracker: tracker,
                },
            );
            expect(rendered.wikiErrors).toHaveLength(1);
        }
        expect(tracker.counts()).toEqual([0]);
    });

    it("refreshes a waived page without recording new use and rejects a new error", async () => {
        const root = fs.realpathSync(
            fs.mkdtempSync(path.join(os.tmpdir(), "site-exception-live-")),
        );
        roots.push(root);
        const fixturePath = path.join(
            path.dirname(new URL(import.meta.url).pathname),
            "fixtures/site-search",
        );
        fs.cpSync(fixturePath, root, { recursive: true });
        fs.mkdirSync(path.join(root, "build/cache/metadata"), { recursive: true });
        const config = fixtureConfig(root);
        cacheNavigation(config);
        const note = path.join(root, "assets/content/Places/portlow.md");
        fs.appendFileSync(note, "\n[[place-absent|Missing]]\n");
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: config.contentPackage,
            entries: [
                {
                    rule: "link.unresolved",
                    address: "place-portlow",
                    reason: "A deliberate broken link",
                },
            ],
            stages: ["preview"],
        });
        const stage = run.stage("preview");
        stage.registerNotes([`${config.contentPackage}-note-place-portlow`]);
        const events: string[] = [];
        const served = await serveSite({
            config,
            out: path.join(root, "build/site/searchdemo"),
            port: 0,
            search: false,
            year: 2026,
            exceptionTracker: stage,
            report: (event) => events.push(event.kind),
        });
        const waitFor = async (kind: string, count = 1) => {
            for (let i = 0; i < 200 && events.filter((event) => event === kind).length < count; i++)
                await new Promise((resolve) => setTimeout(resolve, 25));
            expect(events.filter((event) => event === kind).length).toBeGreaterThanOrEqual(count);
        };
        try {
            await served.settled();
            expect(events).toContain("built");
            stage.finish();
            expect(run.finalize().counts).toEqual([1]);
            const initialFindings = run.snapshot("preview").stages[0].findings.length;
            fs.writeFileSync(
                note,
                fs.readFileSync(note, "utf8").replace("small world", "wide sea"),
            );
            await waitFor("page");
            expect(await (await fetch(new URL("place-portlow/", served.url))).text()).toContain(
                "wide sea",
            );
            expect(run.snapshot("preview").stages[0].findings).toHaveLength(initialFindings);
            const buildCount = events.filter((event) => event === "built").length;
            fs.writeFileSync(
                note,
                fs.readFileSync(note, "utf8").replace("full: Portlow", "full: Portlow Village"),
            );
            await waitFor("built", buildCount + 1);
            expect(await (await fetch(new URL("place-portlow/", served.url))).text()).toContain(
                "Portlow Village",
            );
            expect(run.snapshot("preview").stages[0].findings).toHaveLength(initialFindings);
            fs.appendFileSync(note, "\n[Words]{.verse\n");
            await waitFor("failed");
            expect(await (await fetch(new URL("place-portlow/", served.url))).text()).toContain(
                "wide sea",
            );
            expect(run.snapshot("preview").stages[0].findings).toHaveLength(initialFindings);
        } finally {
            await served.close();
        }
    }, 240_000);
});

describe("site table exception builds", () => {
    it("publishes a safe waived extra key but refuses a waived missing site name", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-data-build-"));
        roots.push(root);
        fs.cpSync(path.join(process.cwd(), "tests/fixtures/site-search"), root, {
            recursive: true,
        });
        const source = path.join(root, "assets/content/Places/world.md");
        const original = fs.readFileSync(source, "utf8");
        const write = (row: string) =>
            fs.writeFileSync(
                source,
                original.replace(
                    "  parents: []",
                    `  parents: []\n  sites:\n    - ${row}\n      location: place-world\n      type: ruin\n      condition: ruined`,
                ),
            );
        const config = fixtureConfig(root);
        cacheNavigation(config);
        const registry = createPackageDiagnosticRuleRegistry();
        const rules = registry.extend(DATA_KEY_RULES.filter((rule) => !registry.has(rule.code)));
        const tracker = (rule: string) =>
            createExceptionTracker({
                rules,
                contentPackage: "searchdemo",
                entries: [{ rule, address: "searchdemo-note-place-world", reason: "Example." }],
            });
        write("site: Old tower\n      extra: value");
        const safeTracker = tracker("data-key.unknown");
        const out = path.join(root, "build/site/searchdemo");
        const built = await buildPackageSite({
            config,
            out,
            year: 2026,
            exceptionTracker: safeTracker,
        });
        expect(built.written).toBeTruthy();
        expect(safeTracker.counts()).toEqual([1]);
        expect(fs.readFileSync(path.join(out, "place-world/index.html"), "utf8")).toContain(
            "Old tower",
        );
        write("site: Old tower");
        fs.writeFileSync(
            source,
            fs.readFileSync(source, "utf8").replace("condition: ruined", "condition: mysterious"),
        );
        const conditionTracker = tracker("data-key.allowed");
        const conditionBuild = await buildPackageSite({
            config,
            out,
            year: 2026,
            exceptionTracker: conditionTracker,
        });
        expect(conditionBuild.written).toBeTruthy();
        expect(fs.readFileSync(path.join(out, "place-world/index.html"), "utf8")).toContain(
            "mysterious",
        );
        expect(conditionTracker.counts()).toEqual([1]);
        write("site: Old tower\n      notes: 123");
        const scalarTracker = tracker("data-key.shape");
        const scalarBuild = await buildPackageSite({
            config,
            out,
            year: 2026,
            exceptionTracker: scalarTracker,
        });
        expect(scalarBuild.written).toBeTruthy();
        expect(fs.readFileSync(path.join(out, "place-world/index.html"), "utf8")).toContain("123");
        expect(scalarTracker.counts()).toEqual([1]);
        write("site: Old tower\n      notes: {text: Hidden chamber}");
        const shapeTracker = tracker("data-key.shape");
        await expect(
            buildPackageSite({ config, out, year: 2026, exceptionTracker: shapeTracker }),
        ).rejects.toThrow(/invalid site data prevents a complete table/);
        expect(shapeTracker.counts()).toEqual([1]);
        expect(fs.readFileSync(path.join(out, "place-world/index.html"), "utf8")).not.toContain(
            "[object Object]",
        );
        write("notes: A nameless ruin");
        const unsafeTracker = tracker("data-key.required");
        await expect(
            buildPackageSite({ config, out, year: 2026, exceptionTracker: unsafeTracker }),
        ).rejects.toThrow(/invalid site data prevents a complete table/);
        expect(unsafeTracker.counts()).toEqual([1]);
    });
});
