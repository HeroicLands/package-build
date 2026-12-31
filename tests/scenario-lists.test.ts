/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import fs from "node:fs";
import path from "node:path";
import { indexRecordsFor, serializeContentIndex } from "../engine/content-index.mjs";
import { openNotesDatabase } from "../engine/sql-tables.mjs";
import { fixture, note, write } from "./content-session-fixture.js";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { noteInfobox } from "../engine/infobox.mjs";

const context = { package: "demo", system: "note" };
const targets = new Map([
    ["demo-note-lore-letter", { name: "The Letter", file: "letter.md", subType: "history" }],
    ["demo-note-lore-folk", { name: "Folk", file: "folk.md", subType: "culture" }],
    ["foreign-note-lore-people", { name: "People", file: "people.md", subType: "culture" }],
    ["demo-note-lore-moss", { name: "Grey Moss", file: "moss.md" }],
    ["foreign-note-lore-oath", { name: "The Oath", file: "oath.md" }],
    ["demo-note-being-wolf", { name: "Wolf", file: "wolf.md" }],
    ["demo-note-weapongear-spear", { name: "Spear", file: "spear.md" }],
    ["demo-note-concoctiongear-salve", { name: "Salve", file: "salve.md" }],
    ["foreign-note-miscgear-rope", { name: "Rope", file: "rope.md" }],
    ["demo-note-affliction-fever", { name: "Fever", file: "fever.md" }],
]);
const index = {
    contentPackage: "demo",
    packages: new Set(["demo", "foreign"]),
    types: new Set(Object.keys(NOTE_VOCABULARY)),
    referenceTargets: targets,
    addressHit: (key: string) => targets.get(key),
};

function check(lore: unknown, key = "lore", inScene = false) {
    const fm = {
        type: "scenario",
        subType: "adventure",
        shortcode: "raid",
        data:
            inScene ? { scenes: [{ id: "SX", role: "adventure", [key]: lore }] } : { [key]: lore },
    };
    const raw = `---\n${stringify(fm)}---\n`;
    return {
        raw,
        findings: lintNote(
            { file: "raid.md", fm, raw },
            {
                schemas: ENGINE_NOTE_SCHEMAS,
                vocabulary: NOTE_VOCABULARY,
                addressContext: context,
                index,
            },
        ),
    };
}

const resolve = (ref: any) => {
    const key =
        typeof ref === "string" ? ref : `${ref.package}-${ref.system}-${ref.type}-${ref.shortcode}`;
    const found = targets.get(key);
    return found ? { name: found.name, url: `/${found.file}` } : undefined;
};

function infoboxRow(data: object, label: string) {
    const box = noteInfobox(
        {
            type: "scenario",
            subType: "adventure",
            shortcode: "raid",
            name: { full: "The Raid" },
            data,
        },
        { resolve },
    );
    return box.sections
        .flatMap((section: any) => section.rows ?? [])
        .find((row: any) => row.label === label);
}

describe("a scenario's cast", () => {
    it("takes bare Addresses beside role entries on a scene, and reads each entry's ref", () => {
        const { raw, findings } = check(
            [
                "wolf",
                { ref: "affiliation-missing", role: "antagonist" },
                { text: "Raiders", role: "antagonist" },
                { name: "The gate guards", count: 4 },
                { ref: "lore-letter", role: "witness" },
            ],
            "cast",
            true,
        );
        expect(findings.map((f: any) => f.rule)).toEqual(["frontmatter.address-unresolved"]);
        const [finding] = findings;
        expect(raw.split("\n")[finding.line - 1].slice(finding.column - 1)).toBe(
            "affiliation-missing",
        );
    });

    it("shows the union of every scene's cast, each entry once with its role, in the note infobox", () => {
        expect(
            infoboxRow(
                {
                    cast: ["demo-note-being-wolf"],
                    scenes: [
                        {
                            id: "S1",
                            cast: [{ text: "Raiders", role: "antagonist" }],
                            obstacles: [
                                {
                                    cast: [
                                        { ref: "demo-note-being-wolf", count: 6 },
                                        { ref: "demo-note-being-wolf", name: "The pack", count: 3 },
                                    ],
                                },
                            ],
                        },
                        {
                            id: "SX",
                            role: "adventure",
                            cast: [{ ref: "demo-note-lore-letter", role: "witness" }],
                        },
                    ],
                },
                "Cast",
            ),
        ).toEqual({
            label: "Cast",
            kind: "links",
            value: [
                { text: "Wolf", url: "/wolf.md" },
                { text: "The Letter (witness)", url: "/letter.md" },
                { text: "Raiders (antagonist)" },
            ],
        });
    });
});

describe("a scenario's cultures", () => {
    it.each(["adventure", "campaign", "encounter"])("accepts culture lists on %s", (subType) => {
        for (const data of [
            {},
            { cultures: [] },
            { cultures: ["folk"] },
            { cultures: ["folk", "foreign-note-lore-people"] },
        ]) {
            const fm = { type: "scenario", subType, shortcode: "raid", data };
            const raw = `---\n${stringify(fm)}---\n`;
            expect(
                lintNote(
                    { file: "raid.md", fm, raw },
                    {
                        schemas: ENGINE_NOTE_SCHEMAS,
                        vocabulary: NOTE_VOCABULARY,
                        addressContext: context,
                        index,
                    },
                ),
            ).toEqual([]);
        }
    });

    it("locates invalid shapes, missing addresses and wrong targets", () => {
        expect(check("folk", "cultures").findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    rule: "frontmatter.data-field-shape",
                    message: expect.stringContaining("data.cultures"),
                }),
            ]),
        );
        for (const inScene of [false, true]) {
            const { raw, findings } = check(
                ["missing", "being-wolf", inScene ? { ref: "lore-letter" } : "lore-letter"],
                "cultures",
                inScene,
            );
            const at = inScene ? "data.scenes.0.cultures" : "data.cultures";
            for (const [value, rule] of [
                ["missing", "frontmatter.address-unresolved"],
                ["being-wolf", "content.address-type"],
                ["lore-letter", "scenario.culture-not-culture"],
            ]) {
                const finding = findings.find((f: any) => f.rule === rule);
                expect(finding?.message, `${at} ${rule}`).toContain(at);
                expect(raw.split("\n")[finding.line - 1].slice(finding.column - 1)).toBe(value);
            }
        }
    });

    it("indexes culture addresses and selects each finished scenario once for either culture", async () => {
        const repo = fixture(0, "scenarioquery");
        const add = (
            shortcode: string,
            subType: string,
            data: Record<string, unknown>,
            tags: string[] = [],
        ) =>
            write(
                path.join(repo.config.paths.content, `${shortcode}.md`),
                note(
                    {
                        type: "scenario",
                        subType,
                        shortcode,
                        name: { full: shortcode },
                        description: `Pitch for ${shortcode}.`,
                        data,
                        tags,
                    },
                    "A complete scenario.",
                ),
            );
        add(
            "shared",
            "adventure",
            {
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        cultures: ["folk", { ref: "people", role: "host" }, { text: "x" }],
                        cast: ["wolf"],
                        locations: [{ id: "P1", text: "A hall" }, "harbor"],
                        maps: ["gatehouse", { id: "M1", ref: "image-sketch", name: "Sketch" }],
                        objectives: [
                            { name: "Can the seal be found?", visibility: ["player"] },
                            {
                                id: "R1",
                                name: "Learn who took it",
                                objectives: [
                                    {
                                        name: "Ask the steward",
                                        objectives: [{ name: "Find him", gmnotes: "Asleep" }],
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        id: "S1",
                        cultures: ["folk"],
                        cast: [{ name: "Guards", count: 4 }],
                        obstacles: [{ cast: [{ ref: "raider", count: 8 }, "wolf"] }],
                    },
                ],
            },
            ["gm"],
        );
        add("other", "campaign", { cultures: ["other"] });
        add(
            "draft",
            "adventure",
            { scenes: [{ id: "SX", cultures: ["folk"], objectives: [{ name: "Why?" }] }] },
            ["draft"],
        );
        add("meeting", "encounter", { cultures: ["folk"] });
        try {
            const records = indexRecordsFor({ config: repo.config });
            const published = serializeContentIndex(records);
            expect(published).toContain("scenarioquery-note-lore-folk");
            expect(published).toContain("scenarioquery-note-lore-people");
            const db = await openNotesDatabase(records);
            const publicDb = await openNotesDatabase(records, { audience: "public" });
            try {
                for (const culture of ["folk", "people"]) {
                    const sql = `SELECT name.full AS title, subType, description FROM notes
                        WHERE type = 'scenario' AND subType IN ('adventure', 'campaign')
                        AND state = 'full' AND list_contains(data.cultures, 'scenarioquery-note-lore-${culture}')
                        ORDER BY nameSort`;
                    expect((await db.query(sql)).rows).toEqual([
                        { title: "shared", subType: "adventure", description: "Pitch for shared." },
                    ]);
                    expect((await publicDb.query(sql)).rows).toEqual([]);
                }
                const lists = await db.query(
                    `SELECT data.cast AS cast, data.locations AS locations FROM notes
                        WHERE shortcode = 'shared'`,
                );
                const objectives = await db.query(
                    `SELECT o.name AS name, CAST(len(o.objectives) AS INTEGER) AS subs FROM notes,
                        unnest(data.scenes) AS t(s), unnest(s.objectives) AS u(o)
                        WHERE shortcode = 'shared' ORDER BY name`,
                );
                const maps = await db.query(
                    `SELECT m.ref AS ref, m.name AS name FROM notes,
                        unnest(data.scenes) AS t(s), unnest(s.maps) AS u(m)
                        WHERE shortcode = 'shared' ORDER BY ref`,
                );
                expect(maps.rows).toEqual([
                    { ref: "scenarioquery-none-image-sketch", name: "Sketch" },
                    { ref: "scenarioquery-note-map-gatehouse", name: null },
                ]);
                expect(objectives.rows).toEqual([
                    { name: "Can the seal be found?", subs: null },
                    { name: "Learn who took it", subs: 1 },
                ]);
                expect(lists.rows).toEqual([
                    {
                        cast: ["scenarioquery-note-being-wolf", "scenarioquery-note-being-raider"],
                        locations: ["scenarioquery-note-place-harbor"],
                    },
                ]);
            } finally {
                await publicDb.close();
                await db.close();
            }
        } finally {
            fs.rmSync(repo.root, { recursive: true, force: true });
        }
    });
});
