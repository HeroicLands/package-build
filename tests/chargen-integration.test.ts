/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectContentIndex, serializeContentIndex } from "../engine/content-index.mjs";
import { openNotesDatabase, renderSqlTable, runSqlQuery } from "../engine/sql-tables.mjs";

function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "chargen-index-"));
    const note = (file: string, body: string) =>
        fs.writeFileSync(path.join(root, file), `---\n${body}\n---\n\nText.\n`);
    note(
        "culture.md",
        `type: lore\nsubType: culture\nshortcode: folk\nname: {full: Folk}\ndata:\n  lang: en\n  occupations:\n    - {key: porter, name: Grain porter, description: Carries grain., occupationNote: porter, skills: [lifting], affiliations: [guild]}\n    - {key: clerk, name: Tally clerk, description: Counts grain.}`,
    );
    note(
        "guide.md",
        `type: doc\nsubType: settingguide\nshortcode: guide\nname: {full: Guide}\ndata: {culture: folk}`,
    );
    note("place.md", `type: place\nshortcode: town\nname: {full: Town}`);
    note("skill.md", `type: skill\nsubType: physical\nshortcode: lifting\nname: {full: Lifting}`);
    note("template.md", `type: being\nsubType: npc\nshortcode: porter\nname: {full: Porter}`);
    note(
        "guild.md",
        `type: affiliation\nsubType: guild\nshortcode: guild\nname: {full: Porters Guild}`,
    );
    note(
        "chargen.md",
        `type: doc\nsubType: chargen\nshortcode: creating\nname: {full: Creating}\ndata:\n  culture: folk\n  guide: guide\n  origins: [{key: town, place: town}]\n  tables:\n    - {key: home, kind: origin, rows: [{ref: town}]}\n    - key: trade\n      kind: occupation\n      purpose: adventurer\n      die: 20\n      rows: [{ref: porter, weight: 12}, {ref: clerk, weight: 8}]`,
    );
    note(
        "secondculture.md",
        `type: lore\nsubType: culture\nshortcode: coast\nname: {full: Coast Folk}\ndata:\n  lang: en\n  occupations: [{key: porter, name: Dock porter, description: Carries cargo.}]`,
    );
    note(
        "secondchargen.md",
        `type: doc\nsubType: chargen\nshortcode: coastal\nname: {full: Coastal Character}\ndata:\n  culture: coast\n  tables: [{key: trade, kind: occupation, rows: [{ref: porter}]}]`,
    );
    return root;
}

describe("character creation index and SQL", () => {
    it.each(["local", "dependency"])(
        "keeps choice-only optional columns typed in %s relations",
        async (surface) => {
            const root = fixture();
            try {
                const records = collectContentIndex(root, {
                    contentPackage: "test",
                    skipDirectories: [],
                    problems: [],
                }).filter((record: any) => ["coast", "coastal"].includes(record.shortcode));
                const dependency = path.join(root, "choices.jsonl");
                if (surface === "dependency")
                    fs.writeFileSync(dependency, serializeContentIndex(records));
                const db = await openNotesDatabase(surface === "local" ? records : [], {
                    audience: "public",
                    dependencies:
                        surface === "dependency" ? [{ id: "choices", file: dependency }] : [],
                });
                const prefix = surface === "dependency" ? "choices." : "";
                try {
                    const selections = await runSqlQuery(
                        db,
                        `SELECT key FROM ${prefix}chargen_tables WHERE originKey = 'town' OR purpose = 'adventurer'`,
                    );
                    expect(selections.rows).toEqual([]);
                    for (const relation of ["occupations", "rows"]) {
                        const linked = await runSqlQuery(
                            db,
                            `SELECT name FROM ${prefix}chargen_${relation} WHERE occupationNote = 'test-note-being-porter' OR list_contains(skills, 'test-note-skill-lifting') OR list_contains(affiliations, 'test-note-affiliation-guild')`,
                        );
                        expect(linked.rows).toEqual([]);
                    }
                    const tables = await runSqlQuery(
                        db,
                        `SELECT typeof(purpose) AS purposeType, typeof(originKey) AS originType, typeof(die) AS dieType FROM ${prefix}chargen_tables`,
                    );
                    expect(tables.rows).toEqual([
                        { purposeType: "VARCHAR", originType: "VARCHAR", dieType: "BIGINT" },
                    ]);
                    const rows = await runSqlQuery(
                        db,
                        `SELECT typeof(occupationNote) AS noteType, typeof(skills) AS skillsType, typeof(weight) AS weightType, typeof(rangeStart) AS startType, typeof(rangeEnd) AS endType FROM ${prefix}chargen_rows`,
                    );
                    expect(rows.rows).toEqual([
                        {
                            noteType: "VARCHAR",
                            skillsType: "VARCHAR[]",
                            weightType: "BIGINT",
                            startType: "BIGINT",
                            endType: "BIGINT",
                        },
                    ]);
                } finally {
                    await db.close();
                }
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
    );

    it("joins occupation names and renders weighted ranges in source order", async () => {
        const root = fixture();
        try {
            const problems: any[] = [];
            const records = collectContentIndex(root, {
                contentPackage: "test",
                skipDirectories: [],
                problems,
            });
            const page = records.find((record: any) => record.shortcode === "creating");
            expect(
                page.chargen.rows
                    .filter((row: any) => row.tableKey === "trade")
                    .map((row: any) => [row.name, row.rangeStart, row.rangeEnd]),
            ).toEqual([
                ["Grain porter", 1, 12],
                ["Tally clerk", 13, 20],
            ]);
            expect(problems.filter((finding: any) => finding.rule?.startsWith("chargen."))).toEqual(
                [],
            );
            const published = serializeContentIndex(records)
                .trim()
                .split("\n")
                .map((line: string) => JSON.parse(line));
            const data = published.find((record: any) => record.shortcode === "creating").chargen;
            expect(data.cultureAddress).toEqual({
                address: "test-note-lore-folk",
                anchor: null,
                anchorKind: null,
            });
            expect(data.rows.find((row: any) => row.ref === "porter").skills[0].address).toBe(
                "test-note-skill-lifting",
            );
            const db = await openNotesDatabase(records, { audience: "public" });
            try {
                const result = await runSqlQuery(
                    db,
                    `SELECT rangeStart || '–' || rangeEnd AS "Roll", name AS "Occupation" FROM chargen_rows WHERE tableKey = 'trade' AND cultureAddress = 'test-note-lore-folk' ORDER BY ordinal`,
                );
                const rendered = renderSqlTable(result);
                expect(rendered).toContain("1–12");
                expect(rendered).toContain("Grain porter");
                expect(rendered).toContain("13–20");
                expect(rendered).toContain("Tally clerk");
                expect(rendered).not.toContain("Dock porter");
                const linked = renderSqlTable(
                    await runSqlQuery(
                        db,
                        "SELECT placeAddress AS _ref, name AS Place FROM chargen_origins WHERE chargenAddress = 'test-note-doc-creating'",
                    ),
                );
                expect(linked).toContain("[[test-note-place-town\\|Town]]");
                const guides = await runSqlQuery(
                    db,
                    "SELECT shortcode FROM notes WHERE type = 'doc' AND subType = 'settingguide'",
                );
                expect(guides.rows).toEqual([{ shortcode: "guide" }]);
                const companions = await runSqlQuery(
                    db,
                    "SELECT shortcode FROM notes WHERE type = 'doc' AND subType = 'chargen' ORDER BY shortcode",
                );
                expect(companions.rows).toEqual([
                    { shortcode: "coastal" },
                    { shortcode: "creating" },
                ]);
            } finally {
                await db.close();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it.each(["gm", "draft"])(
        "excludes rows and nested data when a source becomes %s",
        async (tag) => {
            const root = fixture();
            try {
                const records = collectContentIndex(root, {
                    contentPackage: "test",
                    skipDirectories: [],
                    problems: [],
                });
                const place = records.find((record: any) => record.type === "place");
                place.tags = [tag];
                const db = await openNotesDatabase(records, { audience: "public" });
                try {
                    const result = await runSqlQuery(
                        db,
                        "SELECT * FROM chargen_rows WHERE cultureAddress = 'test-note-lore-folk'",
                    );
                    expect(result.rows).toEqual([]);
                    const nested = await runSqlQuery(
                        db,
                        "SELECT chargen IS NULL AS hidden FROM notes WHERE shortcode = 'creating'",
                    );
                    expect(nested.rows).toEqual([{ hidden: true }]);
                    const entries = await runSqlQuery(
                        db,
                        "SELECT chargen IS NULL AS hidden FROM entries WHERE shortcode = 'creating'",
                    );
                    expect(entries.rows).toEqual([{ hidden: true }]);
                } finally {
                    await db.close();
                }
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
    );
    it("omits derived public data when a referenced place is a draft", () => {
        const root = fixture();
        try {
            const file = path.join(root, "place.md");
            fs.writeFileSync(
                file,
                fs.readFileSync(file, "utf8").replace("type: place", "tags: [draft]\ntype: place"),
            );
            const problems: any[] = [];
            const records = collectContentIndex(root, {
                contentPackage: "test",
                skipDirectories: [],
                problems,
            });
            const published = serializeContentIndex(records)
                .trim()
                .split("\n")
                .map((line: string) => JSON.parse(line));
            expect(
                published.find((record: any) => record.shortcode === "creating").chargen,
            ).toBeUndefined();
            expect(problems.some((problem: any) => problem.rule === "chargen.visibility")).toBe(
                true,
            );
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("makes the same rows available from a dependency index", async () => {
        const root = fixture();
        try {
            const records = collectContentIndex(root, {
                contentPackage: "test",
                skipDirectories: [],
                problems: [],
            });
            const dependency = path.join(root, "dependency.jsonl");
            fs.writeFileSync(dependency, serializeContentIndex(records));
            const db = await openNotesDatabase(records, {
                audience: "public",
                dependencies: [{ id: "testdep", file: dependency }],
            });
            try {
                const result = await runSqlQuery(
                    db,
                    "SELECT name FROM testdep.chargen_rows WHERE tableKey = 'trade' AND cultureAddress = 'test-note-lore-folk' ORDER BY ordinal",
                );
                expect(result.rows).toEqual([{ name: "Grain porter" }, { name: "Tally clerk" }]);
            } finally {
                await db.close();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it.each(["gm", "draft"])(
        "checks current dependency visibility for nested data and table rows (%s)",
        async (tag) => {
            const root = fixture();
            try {
                const records = collectContentIndex(root, {
                    contentPackage: "test",
                    skipDirectories: [],
                    problems: [],
                });
                const published = serializeContentIndex(records)
                    .trim()
                    .split("\n")
                    .map((line: string) => JSON.parse(line));
                published.find((record: any) => record.type === "place").tags = [tag];
                const dependency = path.join(root, "dependency.jsonl");
                fs.writeFileSync(
                    dependency,
                    published.map((record: any) => JSON.stringify(record)).join("\n"),
                );
                const db = await openNotesDatabase([], {
                    audience: "public",
                    dependencies: [{ id: "remote", file: dependency }],
                });
                try {
                    expect(
                        (
                            await runSqlQuery(
                                db,
                                "SELECT * FROM remote.chargen_rows WHERE cultureAddress = 'test-note-lore-folk'",
                            )
                        ).rows,
                    ).toEqual([]);
                    for (const relation of ["notes", "entries"])
                        expect(
                            (
                                await runSqlQuery(
                                    db,
                                    `SELECT chargen IS NULL AS hidden FROM remote.${relation} WHERE shortcode = 'creating'`,
                                )
                            ).rows,
                        ).toEqual([{ hidden: true }]);
                } finally {
                    await db.close();
                }
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
    );

    it("locates invalid table fields and throws when findings have no collector", () => {
        const root = fixture();
        try {
            const file = path.join(root, "chargen.md");
            fs.writeFileSync(
                file,
                fs.readFileSync(file, "utf8").replace("weight: 12", "weight: -1"),
            );
            const problems: any[] = [];
            collectContentIndex(root, { contentPackage: "test", skipDirectories: [], problems });
            const finding = problems.find((finding) => finding.rule === "chargen.weight");
            expect(finding.file).toBe(file);
            expect(finding.line).toBeGreaterThan(1);
            expect(fs.readFileSync(file, "utf8").split("\n")[finding.line - 1]).toContain(
                "weight: -1",
            );
            expect(() =>
                collectContentIndex(root, { contentPackage: "test", skipDirectories: [] }),
            ).toThrow(/weighted row requires/);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});
