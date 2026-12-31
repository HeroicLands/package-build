/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { playerScenarioNote } from "../engine/player-scenario.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import {
    attachGeneratedSections,
    generatedSectionsFor,
    openNotesDatabase,
    prepareSqlTables,
} from "../engine/sql-tables.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { buildJournalEntry } from "../engine/journals.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { noteInfobox } from "../engine/infobox.mjs";
import { pageFrontmatter } from "../engine/site-page.mjs";
import { noteFile } from "../engine/index-records.mjs";
import { fixture, note, write } from "./content-session-fixture.js";

/** Text only the GM may read; every marker starts the same way. */
const GM = "GMMARK";

/** Every GM-only text the scenes below hold, each in its own key. */
const MARKERS = [
    "objective gmnotes",
    "hidden objective",
    "hidden notes",
    "hidden reward",
    "pointer notes",
    "clue text",
    "reward text",
    "reward condition",
    "prerequisite text",
    "prerequisite condition",
    "twist text",
    "obstacle text",
    "obstacle condition",
    "without",
    "odds text",
    "clock event",
    "map text",
];

/** The scenes of an adventure that mixes player and GM-only entries. */
function scenes() {
    return [
        {
            id: "SX",
            role: "adventure",
            cast: ["wolf", { name: "The wardens", text: "Some twenty", role: "split" }],
            locations: [{ id: "P1", text: "The gate-chamber", role: "area" }, "harbor"],
            maps: [{ id: "M1", ref: "map-gatehouse", name: "Gatehouse", text: `${GM} map text` }],
            clock: [{ event: `${GM} clock event`, sign: "Smoke over the hill", day: 1 }],
            // Named before the reward it points at, to show the order does not matter.
            prerequisites: [{ id: "Q0", ref: "#C1" }],
            objectives: [
                {
                    id: "O1",
                    name: "Bring the count to the gate",
                    notes: "The forts wait",
                    gmnotes: `${GM} objective gmnotes`,
                    visibility: ["player"],
                    objectives: [
                        {
                            id: "O2",
                            name: `${GM} hidden objective`,
                            notes: `${GM} hidden notes`,
                            rewards: [{ id: "C9", text: `${GM} hidden reward` }],
                            objectives: [{ name: "Ask at the inn", visibility: ["player"] }],
                        },
                    ],
                },
                { ref: "#O2", visibility: ["player"], notes: `${GM} pointer notes` },
                { ref: "#O1", visibility: ["player"], notes: "Keep the count safe" },
            ],
            obstacles: [
                { id: "T1", kind: "twist", text: `${GM} twist text` },
                {
                    id: "B1",
                    kind: "guard",
                    text: `${GM} obstacle text`,
                    condition: `${GM} obstacle condition`,
                    without: `${GM} without`,
                    odds: [{ prob: 0.5, text: `${GM} odds text` }],
                    cast: [{ ref: "raider", count: 4 }],
                },
            ],
        },
        {
            id: "S1",
            title: "The council",
            role: "middle",
            rewards: [
                { id: "C1", ref: "#O2", text: `${GM} clue text` },
                {
                    id: "C2",
                    ref: "lore-letter",
                    text: `${GM} reward text`,
                    condition: `${GM} reward condition`,
                },
            ],
            prerequisites: [
                { ref: "#C9", text: `${GM} prerequisite text` },
                { id: "Q1", ref: "#T1" },
                {
                    id: "Q2",
                    text: `${GM} prerequisite text`,
                    condition: `${GM} prerequisite condition`,
                },
            ],
        },
    ];
}

const scenario = (tags: string[], data: object = { scenes: scenes() }) => ({
    type: "scenario",
    subType: "adventure",
    shortcode: "gate",
    name: { full: "The Gate" },
    description: "A gate.",
    tags,
    data,
});

describe("a scenario without the gm tag, as players read it", () => {
    const read = playerScenarioNote({
        ...scenario([]),
        anchors: [
            { slug: "O1", kind: "entry", name: "Bring the count to the gate" },
            { slug: "o2", kind: "entry", name: `${GM} hidden objective` },
            { slug: "Q0", kind: "entry", name: "Q0" },
            { slug: "T1", kind: "entry", name: `${GM} twist text` },
            { slug: "B1", kind: "entry", name: `${GM} obstacle text` },
            { slug: "M1", kind: "entry", name: "Gatehouse" },
            { slug: "P1", kind: "entry", name: "The gate-chamber" },
            { slug: "C1", kind: "entry", name: `${GM} clue text` },
            { slug: "C9", kind: "entry", name: `${GM} hidden reward` },
            { slug: "C2", kind: "entry", name: `${GM} reward text` },
            { slug: "Q1", kind: "entry", name: "Q1" },
            { slug: "Q2", kind: "entry", name: `${GM} prerequisite text` },
            { slug: "o2", kind: "heading", name: "O2" },
        ],
    }) as any;
    const [sx, s1] = read.data.scenes;

    it("holds no GM-only text", () => {
        expect(JSON.stringify(read)).not.toContain(GM);
    });

    it("keeps each player objective with its notes, in place of a hidden parent", () => {
        expect(sx.objectives).toEqual([
            {
                id: "O1",
                name: "Bring the count to the gate",
                notes: "The forts wait",
                visibility: ["player"],
                objectives: [{ name: "Ask at the inn", visibility: ["player"] }],
            },
            { ref: "#O1", visibility: ["player"], notes: "Keep the count safe" },
        ]);
    });

    it("keeps the cast, places, maps and clock signs, without their GM-facing text", () => {
        expect(sx.cast).toEqual(scenes()[0].cast);
        expect(sx.locations).toEqual(scenes()[0].locations);
        expect(sx.maps).toEqual([{ id: "M1", ref: "map-gatehouse", name: "Gatehouse" }]);
        expect(sx.clock).toEqual([{ sign: "Smoke over the hill", day: 1 }]);
    });

    it("drops twists, and keeps other obstacles with their kind and cast only", () => {
        expect(sx.obstacles).toEqual([
            { id: "B1", kind: "guard", cast: [{ ref: "raider", count: 4 }] },
        ]);
    });

    it("drops each reward and prerequisite naming a hidden entry, in any order, and the rest's text", () => {
        expect(sx.prerequisites).toEqual([]);
        expect(s1.rewards).toEqual([{ id: "C2", ref: "lore-letter" }]);
        expect(s1.prerequisites).toEqual([{ id: "Q2" }]);
    });

    it("drops the anchors of hidden entries, and names the rest from what remains", () => {
        expect(read.anchors).toEqual([
            { slug: "O1", kind: "entry", name: "Bring the count to the gate" },
            { slug: "B1", kind: "entry", name: "B1" },
            { slug: "M1", kind: "entry", name: "Gatehouse" },
            { slug: "P1", kind: "entry", name: "The gate-chamber" },
            { slug: "C2", kind: "entry", name: "C2" },
            { slug: "Q2", kind: "entry", name: "Q2" },
            { slug: "o2", kind: "heading", name: "O2" },
        ]);
    });

    it("removes GM notes at any depth, in a scene that is not a map too", () => {
        const one = playerScenarioNote(
            scenario([], {
                scenes: [
                    {
                        id: "S1",
                        obstacles: [{ kind: "guard", cast: [{ name: "Gang", gmnotes: GM }] }],
                    },
                    [{ name: "Loose", gmnotes: GM }],
                ],
            }),
        ) as any;
        expect(one.data.scenes).toEqual([
            { id: "S1", obstacles: [{ kind: "guard", cast: [{ name: "Gang" }] }] },
            [{ name: "Loose" }],
        ]);
    });

    it("stops at the nesting limit when an objective holds itself", () => {
        const objective: any = { name: "Again", visibility: ["player"], gmnotes: GM };
        objective.objectives = [objective];
        const one = playerScenarioNote(
            scenario([], { scenes: [{ id: "SX", role: "adventure", objectives: [objective] }] }),
        ) as any;
        expect(JSON.stringify(one.data)).not.toContain(GM);
    });

    it("leaves the note it was given unchanged", () => {
        const given = scenario([]);
        const before = JSON.stringify(given);
        playerScenarioNote(given);
        expect(JSON.stringify(given)).toBe(before);
    });
});

describe("a note players read in full", () => {
    it("is a scenario tagged gm, given back as it is", () => {
        const given = scenario(["gm"]);
        expect(playerScenarioNote(given)).toBe(given);
    });

    it("is a scenario that is only an idea", () => {
        const given = scenario([], {});
        expect(playerScenarioNote(given)).toBe(given);
    });

    it("is a scenario with only its adventure scene and nothing for the GM alone", () => {
        const data = {
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    cast: [{ name: "The wardens", role: "split" }],
                    maps: [{ id: "M1", ref: "map-gatehouse", name: "Gatehouse" }],
                    objectives: [{ name: "Reach the gate", visibility: ["player"] }],
                },
            ],
        };
        expect((playerScenarioNote(scenario([], data)) as any).data).toEqual(data);
    });

    it("is a note of any other type", () => {
        const given = { type: "place", data: { scenes: scenes() } };
        expect(playerScenarioNote(given)).toBe(given);
    });
});

describe("the outputs of a scenario", () => {
    const FENCE = "```sql\nSELECT CAST(data.scenes AS VARCHAR) AS Scenes FROM notes\n```";
    const BODY = `## At a glance\n\nProse.\n\n${FENCE}\n`;

    async function build(tags: string[], data: object = { scenes: scenes() }) {
        const repo = fixture(0, "advsecret");
        const content = repo.config.paths.content;
        write(path.join(content, "gate.md"), note(scenario(tags, data), BODY));
        try {
            const records = indexRecordsFor({ config: repo.config });
            const record = records.find((one: any) => one.shortcode === "gate");
            const file = noteFile(content, record);
            const out: Record<string, string> = {};
            // A gm-tagged note is absent from the public tables, which then hold no notes.
            const audiences =
                tags.includes("gm") ? (["all"] as const) : (["all", "public"] as const);
            for (const audience of audiences) {
                const db = await openNotesDatabase(records, { audience });
                try {
                    out[`sql-${audience}`] = JSON.stringify(
                        (
                            await db.query(
                                `SELECT CAST(data AS VARCHAR) AS row_data,
                                    CAST(anchors AS VARCHAR) AS row_anchors
                                    FROM notes WHERE shortcode = 'gate'`,
                            )
                        ).rows,
                    );
                    out[`unions-${audience}`] = JSON.stringify(
                        (
                            await db.query(
                                `SELECT data.cast AS cast, data.locations AS locations
                                    FROM notes WHERE shortcode = 'gate'`,
                            )
                        ).rows,
                    );
                    // The note's own page: its generated views and its query's table,
                    // as the site, the Foundry journal and the book publish it.
                    const prepared = (
                        await prepareSqlTables(db, [{ source: file, markdown: BODY }])
                    ).get(file);
                    const generated = await generatedSectionsFor(undefined, records, content, {
                        config: repo.config,
                        audience,
                    });
                    const tables = new Map([[file, prepared]]);
                    attachGeneratedSections(tables, generated);
                    const page = expandContentTables(BODY, {
                        sqlTables: tables.get(file),
                    }).markdown;
                    out[`page-${audience}`] = page;
                    out[`journal-${audience}`] = JSON.stringify(
                        buildJournalEntry({ id: "gate0000000000000", name: "Gate", markdown: page })
                            .pages,
                    );
                    out[`book-${audience}`] = markdownToTypst(page);
                } finally {
                    await db.close();
                }
            }
            out.infobox = JSON.stringify(noteInfobox(scenario(tags, data)));
            out.frontmatter = JSON.stringify(
                pageFrontmatter(
                    { fm: scenario(tags, data), slug: "gate", name: "The Gate", pkg: "advsecret" },
                    {},
                ),
            );
            out.record = JSON.stringify(record);
            return out;
        } finally {
            fs.rmSync(repo.root, { recursive: true, force: true });
        }
    }

    it("keeps GM-only text out of the SQL rows, the note's page, journal and book, its front matter and its infobox without the gm tag", async () => {
        const out = await build([]);
        // The content index keeps the full data for the compile and the checks.
        for (const marker of MARKERS) expect(out.record).toContain(`${GM} ${marker}`);
        const { record: _record, ...readers } = out;
        for (const [output, text] of Object.entries(readers))
            expect(text, output).not.toContain(GM);
        expect(out["sql-public"]).toContain("Bring the count to the gate");
        expect(out["sql-public"]).toContain("Ask at the inn");
        expect(out["page-public"]).toContain("# Player objectives");
        expect(out["page-public"]).toContain("The forts wait");
        // The query's table is on the page, so the check above read it.
        expect(out["page-public"]).toContain("Smoke over the hill");
        expect(out["journal-public"]).toContain("Keep the count safe");
        expect(out.frontmatter).toContain("Gatehouse");
    });

    it("still lists the cast, the places and the maps of a note without the gm tag", async () => {
        const out = await build([]);
        expect(JSON.parse(out["unions-public"])).toEqual([
            {
                cast: ["advsecret-note-being-wolf", "advsecret-note-being-raider"],
                locations: ["advsecret-note-place-harbor"],
            },
        ]);
        expect(out["sql-public"]).toContain("Gatehouse");
        expect(out["sql-public"]).toContain("advsecret-note-map-gatehouse");
        expect(out["sql-public"]).toContain("The gate-chamber");
        expect(out["sql-public"]).toContain("Smoke over the hill");
    });

    it("keeps every entry of a gm-tagged note for the GM", async () => {
        const out = await build(["gm"]);
        for (const output of ["sql-all", "frontmatter"])
            for (const marker of MARKERS) expect(out[output], output).toContain(`${GM} ${marker}`);
        for (const output of ["page-all", "journal-all", "book-all"])
            expect(out[output], output).toContain(`${GM} twist text`);
    });

    it("gives an adventure-scene-only note its scenes unchanged", async () => {
        const data = {
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    objectives: [
                        { name: "Reach the gate", notes: "Before dark", visibility: ["player"] },
                    ],
                },
            ],
        };
        const out = await build([], data);
        expect(out["sql-public"]).toContain("Before dark");
        expect(out.frontmatter).toContain("Before dark");
    });
});
