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
import {
    CHECK_BUILD_MARKER,
    assertNotCheckBuild,
    checkBuildDirectories,
    writeCheckBuildMarker,
} from "../engine/check-build.mjs";
import { packRelease } from "../release.mjs";
import { fixture } from "./content-session-fixture.js";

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
