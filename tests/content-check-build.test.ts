/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A check build runs the whole content build in the `skip` SQL mode. It opens
 * no SQL database, writes a placeholder where each fence's table would be, and
 * stamps its output so no release step accepts it.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    SKIPPED_SQL,
    SKIPPED_SQL_PLACEHOLDER,
    expandContentTables,
    skippedSqlResult,
} from "../engine/content-tables.mjs";
import * as sql from "../engine/sql-tables.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { emitContentIndex } from "../engine/content-index.mjs";
import { generatePacksJson } from "../engine/generate.mjs";
import {
    CHECK_BUILD_MARKER,
    assertNotCheckBuild,
    checkBuildDirectories,
    writeCheckBuildMarker,
} from "../engine/check-build.mjs";
import { packRelease } from "../release.mjs";
import { fixture, note, write } from "./content-session-fixture.js";

const roots: string[] = [];
afterEach(() => {
    vi.restoreAllMocks();
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
function repo() {
    const input = fixture();
    roots.push(input.root);
    return input;
}
function scratch() {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pb-check-build-")));
    roots.push(root);
    return root;
}
const FENCE = "Before.\n\n```sql\nSELECT name.full AS Name FROM notes\n```\n\nAfter.";

describe("a skipped SQL fence", () => {
    it("expands to the placeholder line and reports nothing", () => {
        const result = expandContentTables(FENCE, {
            source: "note.md",
            sqlTables: [skippedSqlResult({ allowEmpty: false })],
        });
        expect(result.errors).toEqual([]);
        expect(result.unsafe).toEqual([]);
        expect(result.warnings).toEqual([]);
        expect(result.markdown.split("\n")).toContain(SKIPPED_SQL_PLACEHOLDER);
        expect(result.markdown).not.toContain("SELECT");
        expect(result.markdown).toContain("Before.");
        expect(result.markdown).toContain("After.");
        expect(result.lineMap.some((line) => line.generated && line.line === 2)).toBe(true);
    });

    it("is reached only through the symbol, never through a plain value", () => {
        for (const sqlTables of [undefined, [], [{ skipped: true, allowEmpty: false }]]) {
            const result = expandContentTables(FENCE, { source: "note.md", sqlTables });
            expect(result.errors.map((error) => error.rule)).toEqual([
                "content.table-sql-unprepared",
            ]);
            expect(result.markdown).not.toContain(SKIPPED_SQL_PLACEHOLDER);
        }
        expect(JSON.parse(JSON.stringify(skippedSqlResult({})))[SKIPPED_SQL]).toBeUndefined();
    });

    it("keeps a fence's own problems when the preparation runs no query", async () => {
        const prepared = await sql.prepareSqlTables(
            undefined,
            [
                {
                    source: "note.md",
                    markdown:
                        "```sql\nSELECT 1 AS One\n```\n\n```sql {colour=red}\nSELECT 2 AS Two\n```",
                },
            ],
            { skip: true },
        );
        const [first, second] = prepared.get("note.md")!;
        expect(first[SKIPPED_SQL]).toBe(true);
        expect(second[SKIPPED_SQL]).toBeUndefined();
        expect(second.findings[0].rule).toBe("table.sql-attribute-unknown");
    });

    it("refuses a database in a skipped preparation", async () => {
        await expect(sql.prepareSqlTables({ query: vi.fn() }, [], { skip: true })).rejects.toThrow(
            /runs no query/,
        );
    });
});

describe("the skip SQL mode", () => {
    it("prepares a tree without opening a database", async () => {
        const input = repo();
        const database = vi.fn();
        const prepared = await sql.prepareTreeSqlTables(input.config.paths.content, {
            config: input.config,
            sqlMode: "skip",
            database,
        });
        expect(database).not.toHaveBeenCalled();
        expect(prepared?.sqlMode).toBe("skip");
        const file = path.join(input.config.paths.content, "Note0.md");
        expect(prepared?.get(file)?.[0]?.[SKIPPED_SQL]).toBe(true);
    });

    it("refuses an unknown mode", async () => {
        const input = repo();
        await expect(
            sql.prepareTreeSqlTables(input.config.paths.content, {
                config: input.config,
                sqlMode: "partial" as any,
            }),
        ).rejects.toThrow(/Unknown SQL mode/);
        await expect(
            createContentSession({ config: input.config, sqlMode: "partial" as any }),
        ).rejects.toThrow(/Unknown SQL mode/);
    });

    it("runs index, lint, links and compile in a session that loads no database", async () => {
        const input = repo();
        const scope = vi.spyOn(sql, "createConfiguredNotesDatabaseScope");
        const dependencies = vi.spyOn(sql, "cachedDependencies");
        const session = await createContentSession({ config: input.config, sqlMode: "skip" });
        try {
            expect(session.sqlMode).toBe("skip");
            await session.prepare(["index", "lint", "links", "compile"]);
            const publication = await session.publication();
            expect(publication.sqlMode).toBe("skip");
            const file = path.join(input.config.paths.content, "Note0.md");
            // The spies see only calls made through the module namespace. The
            // (all, public) publication pass opens its database through a
            // module-local binding, so this placeholder assertion is what
            // proves that pass ran in the skip mode.
            expect(publication.expandedBodies.get(file)!.markdown).toContain(
                SKIPPED_SQL_PLACEHOLDER,
            );
            expect(scope).not.toHaveBeenCalled();
            expect(dependencies).not.toHaveBeenCalled();

            expect(() => emitContentIndex({ config: input.config, publication })).toThrow(
                /check: true/,
            );
            const written = emitContentIndex({ config: input.config, publication, check: true });
            expect(fs.existsSync(written.file)).toBe(true);
            expect(
                fs.readFileSync(
                    path.join(input.config.paths.contentIndex, CHECK_BUILD_MARKER),
                    "utf8",
                ),
            ).toMatch(/not valid for release/);
        } finally {
            await session.dispose();
        }
    });

    it("loads the database in the default mode and clears an earlier stamp", async () => {
        const input = repo();
        writeCheckBuildMarker(input.config.paths.contentIndex, input.config.contentPackage);
        const scope = vi.spyOn(sql, "createConfiguredNotesDatabaseScope");
        const session = await createContentSession({ config: input.config });
        try {
            expect(session.sqlMode).toBe("answer");
            const publication = await session.publication();
            expect(scope).toHaveBeenCalled();
            const file = path.join(input.config.paths.content, "Note0.md");
            expect(publication.expandedBodies.get(file)!.markdown).not.toContain(
                SKIPPED_SQL_PLACEHOLDER,
            );
            emitContentIndex({ config: input.config, publication });
            expect(
                fs.existsSync(path.join(input.config.paths.contentIndex, CHECK_BUILD_MARKER)),
            ).toBe(false);
        } finally {
            await session.dispose();
        }
    });
});

describe("selected SQL in a check build", () => {
    it("answers selected notes in each audience and keeps every note in the compile", async () => {
        const input = repo();
        const selected = path.join(input.config.paths.content, "Note0.md");
        const skipped = path.join(input.config.paths.content, "Note1.md");
        fs.appendFileSync(skipped, "\n```sql\nSELECT broken FROM absent\n```\n");
        const selectedFiles = [path.relative(process.cwd(), selected), selected];
        const session = await createContentSession({
            config: input.config,
            sqlMode: "skip",
            sqlNotes: selectedFiles,
        });
        selectedFiles.length = 0;
        expect(session.sqlNotes).toEqual([selected]);
        try {
            const all = await session.sqlTables("all");
            const publicTables = await session.sqlTables("public");
            expect(all?.get(selected)?.[0].markdown).toContain("Private");
            expect(publicTables?.get(selected)?.[0].markdown).toContain("Public");
            expect(all?.get(skipped)?.[0]?.[SKIPPED_SQL]).toBe(true);
            expect(publicTables?.get(skipped)?.[0]?.[SKIPPED_SQL]).toBe(true);
            expect(await session.sqlTables("all")).toBe(all);
            await session.prepare(["index", "lint", "links", "compile"]);
            const publication = await session.publication();
            expect(publication.expandedBodies.size).toBe(input.size);
            expect(publication.expandedBodies.get(selected)!.markdown).toContain("Private");
            expect(publication.foundryBodies.get(selected)!.markdown).toContain("Public");
            expect(await generatePacksJson({ config: input.config, session })).toBe(0);
            expect(publication.expandedBodies.get(skipped)!.markdown).toContain(
                SKIPPED_SQL_PLACEHOLDER,
            );
            expect(() => emitContentIndex({ config: input.config, publication })).toThrow(
                /check: true/,
            );
            emitContentIndex({ config: input.config, publication, check: true });
            expect(() => assertNotCheckBuild("deploy", [input.config.paths.contentIndex])).toThrow(
                /check build/,
            );
        } finally {
            await session.dispose();
        }
        const skippedSession = await createContentSession({
            config: input.config,
            sqlMode: "skip",
        });
        try {
            expect((await skippedSession.sqlTables())?.get(selected)?.[0]?.[SKIPPED_SQL]).toBe(
                true,
            );
        } finally {
            await skippedSession.dispose();
        }
    });

    it("reports selected query failures and empty tables while skipping other queries", async () => {
        const input = repo();
        const selected = path.join(input.config.paths.content, "Note0.md");
        const parsed = new Map([
            [
                selected,
                {
                    body: "```sql\nSELECT missing FROM absent\n```\n\n```sql\nSELECT 1 AS One WHERE false\n```",
                    frontmatter: {},
                },
            ],
        ]);
        const session = await createContentSession({ config: input.config, sqlMode: "skip" });
        try {
            const prepared = await sql.prepareTreeSqlTables(input.config.paths.content, {
                config: input.config,
                records: session.records,
                parsed,
                sqlMode: "skip",
                sqlNotes: [selected],
            });
            const expanded = expandContentTables(parsed.get(selected)!.body, {
                source: selected,
                sqlTables: prepared?.get(selected),
            });
            expect(expanded.errors.map((finding) => finding.rule)).toContain(
                "table.sql-query-failed",
            );
            expect(expanded.errors.map((finding) => finding.rule)).toContain("table.sql-empty");
        } finally {
            await session.dispose();
        }
    });

    it("answers only the selected event views and scalar expressions", async () => {
        const input = repo();
        const selected = path.join(input.config.paths.content, "Note0.md");
        const skipped = path.join(input.config.paths.content, "Note1.md");
        for (const [file, code] of [
            [selected, "n0"],
            [skipped, "n1"],
        ])
            write(
                file,
                note(
                    {
                        type: "lore",
                        subType: "history",
                        shortcode: code,
                        name: { full: code },
                        data: {
                            events: [
                                { when: 100, kind: "founding", summary: "The city is founded." },
                            ],
                        },
                    },
                    '{{sql "SELECT 42"}}',
                ),
            );
        const session = await createContentSession({
            config: input.config,
            sqlMode: "skip",
            sqlNotes: [selected],
        });
        try {
            const prepared = await session.sqlTables();
            expect(prepared?.get(selected)?.generated).toContain("Dated events");
            expect(prepared?.get(skipped)?.generated ?? "").not.toContain("Dated events");
            expect(prepared?.inline.get(selected).get("SELECT 42").value).toBe(42);
            expect(prepared?.inline.get(skipped).get("SELECT 42").skipped).toBe(true);
            const publication = await session.publication();
            expect(publication.expandedBodies.get(selected)!.markdown).toContain("Dated events");
            expect(publication.expandedBodies.get(skipped)!.markdown).not.toContain("Dated events");
        } finally {
            await session.dispose();
        }
    });

    it("keeps selected private notes out of the public SQL preparation", async () => {
        const input = repo();
        const selected = path.join(input.config.paths.content, `Note${input.size - 1}.md`);
        fs.appendFileSync(selected, "\n```sql\nSELECT broken FROM absent\n```\n");
        const database = vi.fn();
        const prepared = await sql.prepareTreeSqlTables(input.config.paths.content, {
            config: input.config,
            sqlMode: "skip",
            sqlNotes: [selected],
            audience: "public",
            database,
        });
        expect(database).not.toHaveBeenCalled();
        expect(prepared?.has(selected)).toBe(false);
        expect(
            prepared?.get(path.join(input.config.paths.content, "Note0.md"))?.[0]?.[SKIPPED_SQL],
        ).toBe(true);
    });

    it("opens no database for an empty selection and refuses selection in a full build", async () => {
        const input = repo();
        const database = vi.fn();
        const prepared = await sql.prepareTreeSqlTables(input.config.paths.content, {
            config: input.config,
            sqlMode: "skip",
            sqlNotes: [],
            database,
        });
        expect(database).not.toHaveBeenCalled();
        expect(
            prepared?.get(path.join(input.config.paths.content, "Note0.md"))?.[0]?.[SKIPPED_SQL],
        ).toBe(true);
        await expect(createContentSession({ config: input.config, sqlNotes: [] })).rejects.toThrow(
            /sqlNotes requires sqlMode: skip/,
        );
        await expect(
            sql.prepareTreeSqlTables(input.config.paths.content, {
                config: input.config,
                sqlNotes: [],
            }),
        ).rejects.toThrow(/sqlNotes requires sqlMode: skip/);
    });
});

describe("the check-build stamp", () => {
    it("refuses a stamped directory and accepts an unstamped one", () => {
        const root = scratch();
        const build = path.join(root, "build");
        expect(() => assertNotCheckBuild("release", [build])).not.toThrow();
        writeCheckBuildMarker(build, "pkg");
        expect(() => assertNotCheckBuild("release", [build])).toThrow(
            /release refused: .*CHECK-BUILD.*check build/,
        );
    });

    it("names the build directory and the content index directory", () => {
        const root = scratch();
        expect(
            checkBuildDirectories({
                rootDir: root,
                paths: { contentIndex: path.join(root, "build", "content-index") },
            }),
        ).toEqual([path.join(root, "build"), path.join(root, "build", "content-index")]);
    });

    it("stops a release of check-build output before it reads the stage", async () => {
        const root = scratch();
        const build = path.join(root, "build");
        fs.mkdirSync(path.join(build, "stage"), { recursive: true });
        writeCheckBuildMarker(build, "pkg");
        await expect(
            packRelease({
                stageDir: path.join(build, "stage"),
                outDir: path.join(build, "dist"),
                metadataDir: path.join(build, "content-index"),
                pdf: false,
            }),
        ).rejects.toThrow(/release refused/);
        expect(fs.existsSync(path.join(build, "dist"))).toBe(false);
    });
});
