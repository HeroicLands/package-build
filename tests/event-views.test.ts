/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A note's event views are generated sections appended to its body**, each a
 * `sql` fence over `events` under a heading with a fixed anchor. A view with no
 * rows is not generated, and a note whose own body declares the view's anchor
 * keeps its own section and gets no generated one.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import YAML from "yaml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { renderAddress } from "../engine/address.mjs";
import { collectContentIndex } from "../engine/content-index.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { EVENT_VIEWS, eventViewSections, selfForms } from "../engine/event-views.mjs";
import { GENERATED_SECTIONS, sectionHeading } from "../engine/generated-sections.mjs";
import { renderMarkdownExpressions } from "../engine/markdown-expressions.mjs";
import { reckoningContext } from "../engine/reckoning-markers.mjs";
import { parseMarkdownFile } from "../engine/helpers.mjs";
import { findSqlBlocks, openNotesDatabase, prepareTreeSqlTables } from "../engine/sql-tables.mjs";

const PACKAGE = "demo";

/** The notes of the fixture, by file. */
const NOTES: Record<string, { fm: object; body?: string }> = {
    "ReachRoot.md": { fm: { type: "place", subType: "region", shortcode: "reachroot" } },
    "ReachOne.md": {
        fm: {
            type: "place",
            subType: "settlement",
            shortcode: "reachone",
            data: { parents: ["reachroot"], notes: "A settlement in the reach." },
        },
    },
    "ReachTwo.md": {
        fm: {
            type: "place",
            subType: "settlement",
            shortcode: "reachtwo",
            data: { parents: ["reachroot"], notes: "A settlement in the reach." },
        },
    },
    "ReachHidden.md": {
        fm: {
            type: "place",
            subType: "settlement",
            shortcode: "reachhidden",
            tags: ["gm"],
            data: { parents: ["reachroot"], notes: "A settlement in the reach." },
        },
    },
    "ReachEvent.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "reachevent",
            data: {
                events: [
                    {
                        when: 100,
                        summary: "The river rises.",
                        where: {
                            reach: [
                                { place: "reachtwo", how: "the bridge closes", knowledge: "named" },
                                {
                                    place: "reachroot",
                                    how: "the council meets",
                                    knowledge: "named",
                                },
                                {
                                    place: "reachhidden",
                                    how: "private consequence",
                                    knowledge: "named",
                                },
                                { place: "reachone", how: "the road floods", knowledge: "named" },
                                {
                                    place: "missingplace",
                                    how: "unresolved consequence",
                                    knowledge: "named",
                                },
                                { place: "reachone", how: "", knowledge: "named" },
                            ],
                        },
                    },
                ],
            },
        },
    },
    "EmptyReach.md": {
        fm: {
            type: "place",
            subType: "region",
            shortcode: "emptyreach",
            data: {
                events: [
                    {
                        when: 90,
                        summary: "An event here.",
                        where: {
                            locus: ["emptyreach"],
                            reach: [{ place: "emptyreach", how: "", knowledge: "named" }],
                        },
                    },
                ],
            },
        },
    },
    "North.md": { fm: { type: "place", subType: "region", shortcode: "north" } },
    "South.md": { fm: { type: "place", subType: "region", shortcode: "south" } },
    "Rha.md": {
        fm: { type: "place", subType: "region", shortcode: "rha", data: { parents: ["north"] } },
    },
    "Rhb.md": {
        fm: { type: "place", subType: "region", shortcode: "rhb", data: { parents: ["south"] } },
    },
    "Ta.md": {
        fm: {
            type: "place",
            subType: "settlement",
            shortcode: "ta",
            data: { parents: ["rha"], notes: "A settlement." },
        },
    },
    "Tb.md": {
        fm: {
            type: "place",
            subType: "settlement",
            shortcode: "tb",
            data: { parents: ["rhb"], notes: "A settlement." },
        },
    },
    "Quiet.md": {
        fm: { type: "place", subType: "region", shortcode: "quiet", data: { parents: ["north"] } },
    },
    "Sequence.md": {
        fm: {
            type: "place",
            subType: "region",
            shortcode: "sequence",
            data: {
                events: [
                    {
                        id: "start",
                        when: 10,
                        summary: "The sequence starts.",
                        where: { locus: ["sequence"] },
                    },
                    {
                        id: "end",
                        when: 20,
                        summary: "The sequence ends.",
                        where: { locus: ["sequence"] },
                    },
                    {
                        id: "unknown",
                        when: "unknown",
                        summary: "The undated event.",
                        where: { locus: ["sequence"] },
                        follows: [{ event: "lore-bridge", how: "enabled" }],
                    },
                ],
            },
        },
    },
    "Bridge.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "bridge",
            tags: ["gm"],
            data: {
                events: [{ when: 15, summary: "A hidden bridge.", where: { locus: ["sequence"] } }],
            },
        },
    },
    "Own.md": {
        fm: {
            type: "place",
            subType: "region",
            shortcode: "own",
            data: {
                events: [{ when: 300, summary: "Own is walled.", where: { locus: ["own"] } }],
            },
        },
        body:
            "Own's prose.\n\n# Chronology {#chronology}\n\nThe walls rise in 300.\n\n" +
            "# Dated events {#datedevents}\n\nThe walls are its one date.\n",
    },
    "Plague.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "plague",
            data: {
                calendar: "localcal",
                events: [
                    {
                        when: 200,
                        kind: "plague",
                        summary: "A plague crosses the sea.",
                        where: {
                            reach: [
                                { place: "ta", how: "the wells fail", knowledge: "named" },
                                { place: "tb", how: "the grain rots", knowledge: "unlinked" },
                            ],
                        },
                        who: [
                            { ref: "being-aran", role: "witness" },
                            { ref: "affiliation-crown", role: "witness" },
                            { ref: "affiliation-council", role: "observer" },
                            { ref: "affiliation-guild", role: "witness" },
                            { ref: "affiliation-bards", role: "chronicler" },
                        ],
                        accounts: [
                            { by: "affiliation-council", says: "A warning.", agrees: "partly" },
                            { by: "affiliation-bards", says: "The song.", agrees: "partly" },
                            { by: "place-rha", says: "Smoke seen.", agrees: "yes" },
                            { by: "affiliation-farsight", says: "News arrived.", agrees: "partly" },
                            {
                                by: "affiliation-guild",
                                says: "The trade stopped.",
                                agrees: "partly",
                            },
                            {
                                by: "affiliation-crown",
                                says: "A judgement on the south.",
                                agrees: "partly",
                            },
                        ],
                    },
                ],
            },
        },
    },
    "Sundering.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "sundering",
            data: {
                events: [
                    { when: 10, depth: "world", summary: "The world is sundered." },
                    {
                        when: 11,
                        depth: "world",
                        summary: "The north is shaken.",
                        where: { locus: ["ta", "wrld"] },
                    },
                ],
            },
        },
    },
    "Famine.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "famine",
            data: {
                events: [
                    {
                        id: "famine",
                        when: "~210",
                        summary: "Famine follows the plague.",
                        who: [
                            { ref: "affiliation-crown", role: "relief" },
                            { ref: "affiliation-farsight", role: "witness" },
                        ],
                        follows: [{ event: "lore-plague", how: "caused" }],
                    },
                    {
                        id: "aftermath",
                        when: "unknown",
                        summary: "The plague's undated aftermath.",
                        follows: [{ event: "lore-plague", how: "enabled" }],
                    },
                ],
            },
        },
    },
    "Lone.md": {
        fm: {
            type: "place",
            subType: "region",
            shortcode: "lone",
            data: {
                events: [{ when: 250, summary: "Lone is founded.", where: { locus: ["lone"] } }],
            },
        },
    },
    "World.md": {
        fm: {
            type: "place",
            subType: "world",
            shortcode: "wrld",
            data: { year: { days: 365 } },
        },
    },
    "Demcal.md": {
        fm: {
            type: "lore",
            subType: "calendar",
            shortcode: "demcal",
            data: {
                epoch: "1.1",
                months: Array.from({ length: 12 }, (_, index) => ({
                    name: `Month ${index + 1}`,
                    days: index === 11 ? 35 : 30,
                })),
                eras: [
                    { shortcode: "before", name: "Before", abbreviation: "BF", start: null },
                    { shortcode: "after", name: "After", abbreviation: "AF", start: 1 },
                ],
            },
        },
    },
    "Localcal.md": {
        fm: {
            type: "lore",
            subType: "calendar",
            shortcode: "localcal",
            data: {
                epoch: "101.1",
                months: Array.from({ length: 12 }, (_, index) => ({
                    name: `Month ${index + 1}`,
                    days: index === 11 ? 35 : 30,
                })),
                eras: [{ shortcode: "local", name: "Local", abbreviation: "LC", start: 1 }],
            },
        },
    },
    "Dates.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "dates",
            data: {
                events: [
                    { when: "~-100", summary: "An approximate old event." },
                    { when: -300, summary: "A negative event." },
                    { when: "250.100", summary: "An exact day." },
                    { when: "unknown", summary: "An undated event." },
                ],
            },
        },
    },
    "Secret.md": {
        fm: {
            type: "lore",
            subType: "history",
            shortcode: "secret",
            tags: ["gm"],
            data: { events: [{ when: 400, summary: "A pact is sealed in secret." }] },
        },
    },
    "Cael.md": {
        fm: {
            type: "affiliation",
            subType: "polity",
            shortcode: "cael",
            data: {
                events: [
                    {
                        when: 150,
                        summary: "Cael rides from Ta to the north.",
                        where: { locus: ["ta", "hollow", "north"] },
                        who: [{ ref: "affiliation-cael", role: "rider" }],
                    },
                ],
            },
        },
    },
    // A stub: it publishes no page, so a view names it as plain text.
    "Hollow.md": {
        fm: { type: "place", subType: "site", shortcode: "hollow", data: { parents: ["north"] } },
        body: "",
    },
    "Aran.md": { fm: { type: "being", subType: "npc", shortcode: "aran" } },
    "Bryn.md": { fm: { type: "being", subType: "npc", shortcode: "bryn" } },
    "Crown.md": { fm: { type: "affiliation", subType: "polity", shortcode: "crown" } },
    "Guild.md": { fm: { type: "affiliation", subType: "guild", shortcode: "guild" } },
    "Farsight.md": { fm: { type: "affiliation", subType: "polity", shortcode: "farsight" } },
    "Bards.md": {
        fm: { type: "affiliation", subType: "polity", shortcode: "bards" },
        body: "# Events {#events}\n\nThe bards' own events.\n",
    },
    "Council.md": {
        fm: { type: "affiliation", subType: "polity", shortcode: "council" },
        body: "# Accounts {#accounts}\n\nThe council's own account.\n",
    },
};

let dir: string;
let prepared: any;
const stubComparisons: string[] = [];

/** A note's authored body, as the builds read it. */
const bodyOf = (file: string) => parseMarkdownFile(path.join(dir, file)).body;

/** A note's body after its tables are expanded, as every surface receives it. */
function expanded(file: string): string {
    const absPath = path.join(dir, file);
    const { markdown, errors } = expandContentTables(bodyOf(file), {
        source: file,
        sqlTables: prepared?.get(absPath),
    });
    expect(errors, file).toEqual([]);
    return markdown;
}

/** The headings of the sections generated for a note. */
const generated = (file: string) =>
    String(prepared?.get(path.join(dir, file))?.generated ?? "")
        .split("\n")
        .filter((line) => line.startsWith("# "));

beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "event-views-"));
    for (const [file, { fm, body }] of Object.entries(NOTES)) {
        const name = { full: (fm as any).shortcode };
        fs.writeFileSync(
            path.join(dir, file),
            `---\n${YAML.stringify({ name, ...fm })}---\n\n${body ?? `Prose about ${(fm as any).shortcode}.\n`}`,
        );
    }
    const records = collectContentIndex(dir, {
        contentPackage: PACKAGE,
        skipDirectories: [],
        defaultCalendar: "demcal",
    });
    const cael = records.find((record: any) => record.shortcode === "cael");
    expect(cael?.data.events[0].where.locus.map((place: any) => renderAddress(place))).toEqual([
        "demo-note-place-ta",
        "demo-note-place-hollow",
        "demo-note-place-north",
    ]);
    expect(renderAddress(cael?.data.events[0].who[0].ref)).toBe("demo-note-affiliation-cael");
    const db = await openNotesDatabase(records);
    try {
        prepared = await prepareTreeSqlTables(dir, {
            records,
            config: { contentPackage: PACKAGE, defaultCalendar: "demcal" } as any,
            database: {
                ...db,
                stubsExcluded: async (sql: string) => {
                    stubComparisons.push(sql);
                    return 0;
                },
            },
        });
    } finally {
        await db.close();
    }
}, 60_000);

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("the views", () => {
    it("answers every generated view without a stub-inclusion comparison", () => {
        const sections = [...prepared.values()]
            .map((tables: any) => tables.generated ?? "")
            .join("\n");
        for (const view of EVENT_VIEWS) expect(sections).toContain(`{#${view.slug}}`);
        for (const block of findSqlBlocks(sections)) {
            expect(block.query).not.toMatch(/\b(?:FROM|JOIN)\s+"?notes"?\b/i);
        }
        expect(stubComparisons).toEqual([]);
    });
    it("are five sections, each with its own anchor, in a fixed order", () => {
        expect(EVENT_VIEWS.map((view: any) => view.slug)).toEqual([
            "chronology",
            "events",
            "accounts",
            "followed",
            "datedevents",
        ]);
    });
});

describe("a region's chronology", () => {
    it("lists an event felt in places under two continents in each region's chronology", () => {
        const rha = expanded("Rha.md");
        const rhb = expanded("Rhb.md");
        expect(rha).toContain("# Chronology {#chronology}");
        expect(rha).toContain("A plague crosses the sea.");
        expect(rha).toContain("the wells fail");
        expect(rha).not.toContain("the grain rots");
        expect(rhb).toContain("A plague crosses the sea.");
        expect(rhb).toContain("the grain rots");
        expect(rhb).not.toContain("the wells fail");
        for (const continent of ["North.md", "South.md"])
            expect(expanded(continent), continent).toContain("A plague crosses the sea.");
    });

    it("includes only world events that name the place or a descendant", () => {
        const rha = expanded("Rha.md");
        expect(rha).toContain("The north is shaken.");
        expect(rha).not.toContain("The world is sundered.");
        expect(expanded("Rhb.md")).not.toContain("The north is shaken.");
        expect(expanded("North.md")).toContain("The north is shaken.");
        expect(expanded("World.md")).toContain("The world is sundered.");
    });

    it("is generated after everything the author wrote, as an SQL fence", () => {
        const views = String(prepared.get(path.join(dir, "Rha.md")).generated);
        expect(views).toMatch(/^# Chronology \{#chronology\}\n\n```sql\n/m);
        expect(views).toContain("FROM events");
        expect(views).toContain("WITH RECURSIVE");
        const rha = expanded("Rha.md");
        expect(rha.indexOf("Prose about rha.")).toBeLessThan(rha.indexOf("# Chronology"));
    });
});

describe("the batched existence check", () => {
    it.each(EVENT_VIEWS.filter((view: any) => view.owners).map((view: any) => view.slug))(
        "names the same notes as counting each note's %s rows one at a time",
        async (slug) => {
            const records = collectContentIndex(dir, {
                contentPackage: PACKAGE,
                skipDirectories: [],
            });
            const db = await openNotesDatabase(records, { audience: "public" });
            try {
                const view: any = EVENT_VIEWS.find((one: any) => one.slug === slug);
                const shape = {
                    parents: true,
                    locus: true,
                    reach: true,
                    who: true,
                    accounts: true,
                    follows: true,
                    depth: true,
                } as any;
                const selves = records
                    .filter((record: any) => !record.documents && view.applies(record))
                    .map((record: any) => selfForms(record));
                const batched: Set<string> = await view.owners(db, selves, shape);
                const counted = new Set<string>();
                for (const self of selves) {
                    const query = view.query(self, shape);
                    const { rows } = await db.query(
                        `SELECT count(*) AS n FROM (${query.own ?? query.fence})`,
                    );
                    if (Number(rows[0].n) > 0) counted.add(self[0]);
                }
                expect(counted.size).toBeGreaterThan(0);
                expect(counted.size).toBeLessThan(selves.length);
                expect([...batched].sort()).toEqual([...counted].sort());
            } finally {
                await db.close();
            }
        },
    );
});

describe("overlapping Events and Accounts", () => {
    it.each(["all", "public"] as const)(
        "checks all overlapping owners in one query for the %s audience",
        async (audience) => {
            const records = collectContentIndex(dir, {
                contentPackage: PACKAGE,
                skipDirectories: [],
            });
            const db = await openNotesDatabase(records, { audience });
            try {
                const queries: string[] = [];
                const proxy = {
                    ...db,
                    async query(sql: string) {
                        queries.push(sql);
                        return db.query(sql);
                    },
                };
                const sections = await eventViewSections(
                    proxy,
                    records,
                    (record: any) => `${record.shortcode}.md`,
                );
                expect(queries.filter((sql) => sql.includes("AS unaccounted_owner"))).toHaveLength(
                    1,
                );
                expect(queries.filter((sql) => sql.includes("SELECT count(*) AS n"))).toHaveLength(
                    0,
                );
                expect(sections.get("crown.md")?.has("events")).toBe(true);
                expect(sections.get("guild.md")?.has("events")).toBe(false);
                expect(sections.get("guild.md")?.has("accounts")).toBe(true);
                expect(sections.get("council.md")?.has("events")).toBe(true);
            } finally {
                await db.close();
            }
        },
    );
});

describe("the batched chronologies", () => {
    /** The fixture's records, with or without a default calendar. */
    const recordsOf = (calendar: boolean) =>
        collectContentIndex(dir, {
            contentPackage: PACKAGE,
            skipDirectories: [],
            ...(calendar ? { defaultCalendar: "demcal" } : {}),
        });

    it.each(["public", "all"] as const)(
        "keeps reach labels paired and in order in both %s audience paths",
        async (audience) => {
            const records = recordsOf(true);
            const db = await openNotesDatabase(records, { audience });
            try {
                const answers = new Map<string, any>();
                const sections = await eventViewSections(
                    db,
                    records,
                    (record: any) => `${record.shortcode}.md`,
                    undefined,
                    answers,
                );
                const fence = findSqlBlocks(
                    String(sections.get("reachroot.md")?.get("chronology")),
                )[0].query;
                const alone = await db.query(fence);
                expect(answers.get(fence)).toEqual(alone);
                const felt = alone.rows.find(
                    (row: any) => row["What happened"] === "The river rises.",
                )["Felt here"];
                expect(felt).toContain("reachtwo|reachtwo]]: the bridge closes");
                expect(felt).toContain("reachroot|reachroot]]: the council meets");
                expect(felt).toContain("reachone|reachone]]: the road floods");
                expect(felt.indexOf("the bridge closes")).toBeLessThan(
                    felt.indexOf("the council meets"),
                );
                expect(felt.indexOf("the council meets")).toBeLessThan(
                    felt.indexOf("the road floods"),
                );
                expect(felt.match(/demo-note-place-reachone/g)).toHaveLength(1);
                expect(felt).not.toContain("missingplace");
                expect(felt).not.toContain("unresolved consequence");
                expect(felt.includes("private consequence")).toBe(audience === "all");
                if (audience === "public") expect(felt).not.toContain("reachhidden");
            } finally {
                await db.close();
            }
        },
    );

    it.each(["public", "all"] as const)(
        "orders only events visible to the %s audience in standalone and batched views",
        async (audience) => {
            const records = recordsOf(true);
            const db = await openNotesDatabase(records, { audience });
            try {
                const answers = new Map<string, any>();
                const sections = await eventViewSections(
                    db,
                    records,
                    (record: any) => `${record.shortcode}.md`,
                    undefined,
                    answers,
                );
                const fence = findSqlBlocks(
                    String(sections.get("sequence.md")?.get("chronology")),
                )[0].query;
                const standalone = await db.query(fence);
                expect(answers.get(fence)).toEqual(standalone);
                const summaries = standalone.rows.map((row: any) => row["What happened"]);
                expect(summaries).toEqual(
                    audience === "public" ?
                        ["The sequence starts.", "The sequence ends.", "The undated event."]
                    :   [
                            "The sequence starts.",
                            "A hidden bridge.",
                            "The undated event.",
                            "The sequence ends.",
                        ],
                );
            } finally {
                await db.close();
            }
        },
    );

    it.each([
        ["all", true],
        ["all", false],
        ["public", true],
        ["public", false],
    ] as const)(
        "answer each chronology fence exactly as running it alone does (%s audience, calendar %s)",
        async (audience, calendar) => {
            const records = recordsOf(calendar);
            const db = await openNotesDatabase(records, { audience });
            try {
                const answers = new Map<string, any>();
                const sections = await eventViewSections(
                    db,
                    records,
                    (record: any) => `${record.shortcode}.md`,
                    undefined,
                    answers,
                );
                const fences = [...sections.values()]
                    .map((views) => views.get("chronology"))
                    .filter(Boolean)
                    .flatMap((text) => findSqlBlocks(String(text)).map((block) => block.query));
                // Felt and unfelt chronologies are both among them.
                expect(fences.some((fence) => fence.includes('"Felt here"'))).toBe(true);
                expect(fences.some((fence) => !fence.includes('"Felt here"'))).toBe(true);
                expect([...answers.keys()].sort()).toEqual([...fences].sort());
                for (const fence of fences) {
                    const alone = await db.query(fence);
                    expect(answers.get(fence), fence).toEqual(alone);
                    expect(JSON.stringify(answers.get(fence)), fence).toBe(JSON.stringify(alone));
                }
            } finally {
                await db.close();
            }
        },
    );

    it("leave no chronology fence to run alone, and a failed batch to the fences themselves", async () => {
        const records = recordsOf(true);
        const db = await openNotesDatabase(records);
        try {
            const prepare = async (failBatch: boolean) => {
                const alone: string[] = [];
                const prepared: any = await prepareTreeSqlTables(dir, {
                    records,
                    config: { contentPackage: PACKAGE } as any,
                    database: {
                        ...db,
                        async query(sql: string) {
                            if (failBatch && sql.includes("AS __root"))
                                throw new Error("batch refused");
                            if (sql.startsWith("WITH RECURSIVE below(place)")) alone.push(sql);
                            return db.query(sql);
                        },
                    },
                });
                return { prepared, alone };
            };
            const batched = await prepare(false);
            const fallback = await prepare(true);
            expect(batched.alone).toEqual([]);
            expect(fallback.alone.length).toBeGreaterThan(0);
            expect([...batched.prepared.keys()].sort()).toEqual(
                [...fallback.prepared.keys()].sort(),
            );
            for (const [file, results] of fallback.prepared) {
                expect(JSON.stringify(batched.prepared.get(file)), file).toBe(
                    JSON.stringify(results),
                );
                expect(batched.prepared.get(file).generated, file).toBe(results.generated);
            }
        } finally {
            await db.close();
        }
    });
});

describe("a shared database and parse", () => {
    it("give the same results as a preparation that opens and parses its own, and leave the database open", async () => {
        const parsed = new Map();
        const records = collectContentIndex(dir, {
            contentPackage: PACKAGE,
            skipDirectories: [],
            parsed,
        });
        expect(parsed.size).toBe(Object.keys(NOTES).length);
        const db = await openNotesDatabase(records, { audience: "public" });
        try {
            const options = {
                records,
                config: { contentPackage: PACKAGE } as any,
                audience: "public" as const,
            };
            const own: any = await prepareTreeSqlTables(dir, options);
            const shared: any = await prepareTreeSqlTables(dir, {
                ...options,
                parsed,
                database: db,
            });
            expect([...shared.keys()].sort()).toEqual([...own.keys()].sort());
            for (const [file, results] of own) {
                expect(JSON.stringify(shared.get(file)), file).toBe(JSON.stringify(results));
                expect(shared.get(file).generated, file).toBe(results.generated);
            }
            const { rows } = await db.query("SELECT count(*) AS n FROM notes");
            expect(Number(rows[0].n)).toBeGreaterThan(0);
        } finally {
            await db.close();
        }
    });
});

describe("an author's own section", () => {
    it("replaces the generated one, and stands byte for byte", () => {
        expect(generated("Own.md")).toEqual([]);
        expect(expanded("Own.md")).toBe(bodyOf("Own.md"));
    });
});

describe("a view with no rows", () => {
    it("is not generated", () => {
        expect(generated("Quiet.md")).toEqual([]);
        expect(generated("Bryn.md")).toEqual([]);
        expect(generated("Sundering.md")).toEqual(["# Dated events {#datedevents}"]);
        expect(expanded("Quiet.md")).toBe(bodyOf("Quiet.md"));
    });
});

describe("the other views", () => {
    it("lists the events a being took part in, with its role", () => {
        expect(generated("Aran.md")).toEqual(["# Events {#events}"]);
        const aran = expanded("Aran.md");
        expect(aran).toContain("A plague crosses the sea.");
        expect(aran).toContain("witness");
    });

    it("lists the accounts an affiliation gives", () => {
        expect(generated("Crown.md")).toEqual(["# Events {#events}", "# Accounts {#accounts}"]);
        const crown = expanded("Crown.md");
        expect(crown).toContain("A judgement on the south.");
        expect(crown).toContain("witness");
        expect(crown).toContain("| When | Event | What they say | Agrees | Role |");
        expect(crown).toContain("Famine follows the plague.");
        expect(crown).toContain("relief");
        expect(crown.match(/A plague crosses the sea\./g)).toHaveLength(1);
    });

    it("omits the Role column for accounts with no participation on those events", () => {
        const rha = expanded("Rha.md");
        const far = expanded("Farsight.md");
        expect(rha.split("\n")).toContain("| When | Event | What they say | Agrees |");
        expect(far.split("\n")).toContain("| When | Event | What they say | Agrees |");
        expect(far).toContain("News arrived.");
        expect(far).toContain("Famine follows the plague.");
    });

    it("keeps a relevant account role when the author supplies their own Events section", () => {
        const bards = expanded("Bards.md");
        expect(bards).toContain("The bards' own events.");
        expect(bards).toContain("| When | Event | What they say | Agrees | Role |");
        expect(bards).toContain("chronicler");
    });

    it("keeps Events when the author supplies their own Accounts section", () => {
        const council = expanded("Council.md");
        expect(council).toContain("The council's own account.");
        expect(council).toContain("A plague crosses the sea.");
        expect(council).toContain("observer");
    });

    it("lists what followed a note's events", () => {
        expect(generated("Plague.md")).toEqual([
            "# What followed {#followed}",
            "# Dated events {#datedevents}",
        ]);
        const plague = expanded("Plague.md");
        expect(plague).toContain("Famine follows the plague.");
        expect(plague).toContain("caused");
    });
});

/** The column names of a view's query, in order. */
function columnsOf(slug: string): string[] {
    const view: any = EVENT_VIEWS.find((one: any) => one.slug === slug);
    const shape = {
        parents: true,
        locus: true,
        reach: true,
        who: true,
        accounts: true,
        follows: true,
        depth: true,
    } as any;
    const { fence } = view.query(["demo-note-place-x"], shape);
    return [...fence.matchAll(/ AS "([^"]+)"/g)].map((match) => match[1]);
}

describe("column order", () => {
    it.each([
        ["chronology", ["When", "What happened", "Felt here"]],
        ["events", ["When", "What happened", "Role"]],
        ["accounts", ["When", "Event", "What they say", "Agrees"]],
        ["followed", ["When", "What followed", "How"]],
        ["datedevents", ["When", "What happened", "Where"]],
    ])("puts When first in the %s view", (slug, columns) => {
        expect(columnsOf(slug)).toEqual(columns);
    });
});

describe("the What followed date", () => {
    it("prints the page and configured reference calendars in the generated view", () => {
        const plague = expanded("Plague.md");
        expect(plague).toContain("~110 LC (~210 AF)");
        expect(plague).toMatch(/unknown[^\n]*The plague's undated aftermath/);
        expect(plague).not.toContain("unknown (unknown)");
    });

    it("omits the reference when its printed date is the same", async () => {
        const records = collectContentIndex(dir, {
            contentPackage: PACKAGE,
            skipDirectories: [],
            defaultCalendar: "demcal",
        });
        const db = await openNotesDatabase(records);
        try {
            const view: any = EVENT_VIEWS.find((one: any) => one.slug === "followed");
            const shape = { follows: true };
            const reference = "demo-note-lore-demcal";
            const { fence } = view.query(["demo-note-lore-plague"], shape, {
                calendar: reference,
                defaultCalendar: reference,
            });
            const result = await db.query(fence);
            expect(result.rows.length).toBeGreaterThan(0);
            expect(result.rows.every((row: any) => !String(row.When).includes(" ("))).toBe(true);
            expect(fence).toContain("CASE");
            const withoutReference = view.query(["demo-note-lore-plague"], shape, {
                calendar: reference,
            });
            const plain = await db.query(withoutReference.fence);
            expect(plain.rows).toEqual(result.rows);
        } finally {
            await db.close();
        }
    });
});

describe("the When column", () => {
    it("prints each date in the default calendar, as dateformat does", async () => {
        const records = collectContentIndex(dir, {
            contentPackage: PACKAGE,
            skipDirectories: [],
            defaultCalendar: "demcal",
        });
        const dates = reckoningContext({ notes: records, contentPackage: PACKAGE });
        const db = await openNotesDatabase(records);
        try {
            const { rows } = await db.query(
                `SELECT "when" AS written, whenText FROM events WHERE note LIKE '%lore-dates'`,
            );
            const byWritten = new Map(rows.map((row: any) => [String(row.written), row.whenText]));
            const expected = (written: string) =>
                renderMarkdownExpressions(`{{dateformat "demcal" "${written}"}}`, { dates })
                    .markdown;
            for (const written of ["~-100", "-300", "250.100"]) {
                expect(byWritten.get(written), written).toBe(expected(written));
            }
            expect(byWritten.get("~-100")).toMatch(/^~/);
            expect(byWritten.get("~-100")).not.toMatch(/^~~/);
            expect(byWritten.get("-300")).toContain("BF");
            expect(byWritten.get("250.100")).toContain("AF");
            expect(byWritten.get("unknown")).toBe("unknown");
        } finally {
            await db.close();
        }
    });

    it("is what a chronology prints", () => {
        const rha = expanded("Rha.md");
        expect(rha).toContain("|200 AF]]");
        expect(rha).not.toContain("|200]]");
    });
});

describe("the Felt here column", () => {
    it("names the visible affected descendant beside its own account", () => {
        const north = expanded("North.md");
        expect(north).toContain("the wells fail");
        expect(north).toContain("demo-note-place-ta");
        expect(north).not.toContain("the grain rots");
        const town = expanded("Ta.md");
        expect(town).toContain("the wells fail");
        expect(town).toContain("demo-note-place-ta");
    });

    it("is kept in a chronology where some row is felt", () => {
        expect(expanded("Rha.md")).toContain("Felt here");
    });

    it("is left out of a chronology where no row is felt", () => {
        expect(expanded("EmptyReach.md")).not.toContain("Felt here");
        const lone = expanded("Lone.md");
        expect(lone).toContain("Lone is founded.");
        expect(lone).not.toContain("Felt here");
        expect(String(prepared.get(path.join(dir, "Lone.md")).generated)).not.toContain(
            "Felt here",
        );
    });
});

describe("a note's dated events", () => {
    it("is headed Dated events under its own anchor, last of the generated sections", () => {
        expect(sectionHeading("datedevents")).toBe("# Dated events {#datedevents}");
        expect(GENERATED_SECTIONS[GENERATED_SECTIONS.length - 1].slug).toBe("datedevents");
        expect(generated("Lone.md")).toEqual([
            "# Chronology {#chronology}",
            "# Dated events {#datedevents}",
        ]);
    });

    it("lists the note's own events in date order, undated last", () => {
        const dates = expanded("Dates.md");
        expect(generated("Dates.md")).toEqual(["# Dated events {#datedevents}"]);
        const order = [
            "A negative event.",
            "An approximate old event.",
            "An exact day.",
            "An undated event.",
        ].map((summary) => dates.indexOf(summary));
        expect(order.every((at) => at > dates.indexOf("# Dated events"))).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it("links each published place an event happened at, in the order the event lists them", () => {
        const cael = expanded("Cael.md");
        expect(cael.split("\n")).toContain("| When | What happened | Where |");
        expect(cael).toContain("Cael rides from Ta to the north.");
        expect(cael).toContain(
            "[[demo-note-place-ta\\|ta]], hollow, [[demo-note-place-north\\|north]]",
        );
    });

    it("names a stub place as plain text, since it publishes no page", () => {
        const cael = expanded("Cael.md");
        expect(cael).toContain(", hollow, ");
        expect(cael).not.toContain("demo-note-place-hollow");
    });

    it("leaves the Where column out where no event of the note states a place", () => {
        const dates = expanded("Dates.md");
        expect(dates.split("\n")).toContain("| When | What happened |");
        expect(dates).not.toContain("| Where |");
        expect(String(prepared.get(path.join(dir, "Dates.md")).generated)).not.toContain('"Where"');
    });

    it("selects only the events the note declares", () => {
        const fence = String(prepared.get(path.join(dir, "Lone.md")).generated);
        expect(fence).toContain("WHERE e.note IN ('demo-note-place-lone'");
        expect(expanded("EmptyReach.md")).not.toContain("Felt here");
        const lone = expanded("Lone.md");
        expect(lone.match(/Lone is founded\./g)).toHaveLength(2);
        expect(lone).not.toContain("A plague crosses the sea.");
    });

    it("is not generated for a note that declares no events", () => {
        for (const file of ["Aran.md", "Crown.md", "Rha.md", "Quiet.md"])
            expect(generated(file), file).not.toContain("# Dated events {#datedevents}");
    });

    it("stands beside the Events view of an affiliation that also takes part in the event", () => {
        expect(generated("Cael.md")).toEqual([
            "# Events {#events}",
            "# Dated events {#datedevents}",
        ]);
        const cael = expanded("Cael.md");
        expect(cael.split("\n")).toContain("| When | What happened | Role |");
        expect(cael).toContain("rider");
        expect(cael.match(/Cael rides from Ta to the north\./g)).toHaveLength(2);
    });

    it("is replaced by the author's own section with its anchor", () => {
        expect(generated("Own.md")).not.toContain("# Dated events {#datedevents}");
        expect(expanded("Own.md")).toContain("The walls are its one date.");
    });

    it("leaves out a Game Master note's events on a public surface", async () => {
        const records = collectContentIndex(dir, { contentPackage: PACKAGE, skipDirectories: [] });
        const db = await openNotesDatabase(records, { audience: "public" });
        try {
            const sections = await eventViewSections(
                db,
                records,
                (record: any) => `${record.shortcode}.md`,
            );
            expect(sections.get("secret.md")?.has("datedevents") ?? false).toBe(false);
            expect(sections.get("dates.md")?.has("datedevents")).toBe(true);
        } finally {
            await db.close();
        }
    });
});
