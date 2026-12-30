/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it, vi } from "vitest";
import { expandContentTables } from "../engine/content-tables.mjs";
import {
    joinGeneratedSections,
    openNotesDatabase,
    prepareSqlTables,
} from "../engine/sql-tables.mjs";

/** A corpus of one written note and one stub. */
const withStub = () =>
    openNotesDatabase([
        {
            type: "lore",
            shortcode: "full",
            package: "demo",
            address: "demo-note-lore-full",
            name: { full: "Full" },
        },
        { type: "lore", shortcode: "stub", package: "demo", address: null, name: { full: "Stub" } },
    ]);

/** Fences that select rows, select none, and select none by permission. */
const STUB_FENCES = [
    "```sql\nSELECT shortcode FROM notes\n```",
    "```sql\nSELECT shortcode FROM notes WHERE shortcode = 'stub'\n```",
    "```sql {allow-empty=true}\nSELECT shortcode FROM notes WHERE shortcode = 'stub'\n```",
    "```sql\nSELECT shortcode FROM notes WHERE shortcode = 'absent'\n```",
].join("\n\nProse.\n\n");

it("answers each authored fence once per stub context within a preparation", async () => {
    const db = await openNotesDatabase([
        {
            type: "lore",
            shortcode: "full",
            package: "demo",
            address: "demo-note-lore-full",
            name: { full: "Full" },
        },
        { type: "lore", shortcode: "stub", package: "demo", address: null, name: { full: "Stub" } },
    ]);
    try {
        const query = vi.spyOn(db, "query");
        const compare = vi.spyOn(db, "stubsExcluded");
        const queries = ["SELECT shortcode FROM notes", "SELECT name.full FROM notes"];
        const sources = Array.from({ length: 3 }, (_, i) => ({
            source: `${i}.md`,
            markdown: queries.map((sql) => `\`\`\`sql\n${sql}\n\`\`\``).join("\n\n"),
        }));
        for (let run = 1; run <= 2; run += 1) {
            const prepared = await prepareSqlTables(db, sources);
            for (const tables of prepared.values()) {
                for (const table of tables) {
                    expect(table.reason).toBeUndefined();
                    expect(table.rows).toBe(1);
                    expect(table.stubsExcluded).toBe(1);
                    expect(table.markdown).not.toMatch(/stub|Stub/);
                }
            }
            expect(query).toHaveBeenCalledTimes(queries.length * run);
            expect(compare).toHaveBeenCalledTimes(queries.length * run);
        }
    } finally {
        await db.close();
    }
});

it("keeps authored fences eligible when their SQL also appears in a generated section", async () => {
    const query = "SELECT shortcode FROM entries";
    const fence = `\`\`\`sql\n${query}\n\`\`\``;
    const sources = [{ source: "note.md", markdown: fence }];
    joinGeneratedSections(
        { sections: new Map([["note.md", `# Events\n\n${fence}`]]), views: new Set(["note.md"]) },
        sources,
    );
    const db = {
        query: vi.fn(async () => ({ rows: [{ shortcode: "one" }], columnNames: ["shortcode"] })),
        stubsExcluded: vi.fn(async () => 0),
    };
    const prepared = await prepareSqlTables(db, sources);
    expect(prepared.get("note.md")).toHaveLength(2);
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.stubsExcluded).toHaveBeenCalledTimes(1);
});

it("asks only a fence that fails as empty again when the stub check covers empty fences", async () => {
    const db = await withStub();
    try {
        const compare = vi.spyOn(db, "stubsExcluded");
        const prepared = await prepareSqlTables(db, [{ source: "n.md", markdown: STUB_FENCES }], {
            stubCheck: "empty",
        });
        expect(
            prepared.get("n.md")?.map(({ rows, stubsExcluded }: any) => ({ rows, stubsExcluded })),
        ).toEqual([
            { rows: 1, stubsExcluded: 0 },
            { rows: 0, stubsExcluded: 1 },
            { rows: 0, stubsExcluded: 0 },
            { rows: 0, stubsExcluded: 0 },
        ]);
        expect(compare.mock.calls.map(([sql]) => sql)).toEqual([
            "SELECT shortcode FROM notes WHERE shortcode = 'stub'",
            "SELECT shortcode FROM notes WHERE shortcode = 'absent'",
        ]);
    } finally {
        await db.close();
    }
});

it("checks empty fences that allow empty results for the complete audience", async () => {
    const db = await withStub();
    try {
        const compare = vi.spyOn(db, "stubsExcluded");
        const prepared = await prepareSqlTables(db, [{ source: "n.md", markdown: STUB_FENCES }], {
            stubCheck: "empty-including-allowed",
        });
        expect(
            prepared.get("n.md")?.map(({ rows, stubsExcluded }: any) => ({ rows, stubsExcluded })),
        ).toEqual([
            { rows: 1, stubsExcluded: 0 },
            { rows: 0, stubsExcluded: 1 },
            { rows: 0, stubsExcluded: 1 },
            { rows: 0, stubsExcluded: 0 },
        ]);
        expect(compare).toHaveBeenCalledTimes(2);
        const { errors, warnings } = expandContentTables(STUB_FENCES, {
            source: "n.md",
            sqlTables: prepared.get("n.md"),
        });
        expect(errors).toHaveLength(2);
        expect(warnings).toHaveLength(2);
    } finally {
        await db.close();
    }
});

it("gives every fence the same table and the same error under either stub check", async () => {
    const db = await withStub();
    try {
        const sources = [{ source: "n.md", markdown: STUB_FENCES }];
        const every = await prepareSqlTables(db, sources, { stubCheck: "every" });
        const empty = await prepareSqlTables(db, sources, { stubCheck: "empty" });
        const expand = (prepared: any) => {
            const { markdown, errors } = expandContentTables(STUB_FENCES, {
                source: "n.md",
                sqlTables: prepared.get("n.md"),
            });
            return { markdown, errors };
        };
        const fromEvery = expand(every);
        expect(fromEvery.errors.map((error: any) => error.reason)).toEqual([
            "SQL query selects no notes; 1 matching stubs are excluded by FROM notes. Use FROM entries or {allow-empty=true}",
            "SQL query selects no notes; use {allow-empty=true} if this is intended",
        ]);
        expect(JSON.stringify(expand(empty))).toBe(JSON.stringify(fromEvery));
    } finally {
        await db.close();
    }
});
