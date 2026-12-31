/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { checkDataKeys } from "../engine/data-keys.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { noteInfobox } from "../engine/infobox.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";

const fields = NOTE_VOCABULARY.scenario.data;
const context = {
    package: "world",
    system: "none",
    type: "scenario",
    types: new Set(["scenario", "being", "affiliation", "place"]),
};
function note(data: object) {
    const fm = { type: "scenario", subType: "adventure", name: { full: "Example" }, data };
    return { file: "example.md", type: "scenario", fm, raw: `---\n${stringify(fm)}---\n` };
}
function findings(data: object) {
    return lintNote(note(data), {
        schemas: ENGINE_NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        addressContext: context,
    });
}
function rows(data: object) {
    return noteInfobox(note(data).fm).sections.flatMap((section: any) => section.rows ?? []);
}

describe("adventure vocabulary", () => {
    it("accepts the declared fields and nested structures", () => {
        const environment = {
            region: "place-north",
            when: { season: "autumn", period: "After the rolls", duration: { days: 3 } },
            travel: [{ from: "north", to: "south", mode: "horse", days: 2, text: "Slow" }],
            layouts: [{ ref: "place-north", text: "A tower" }],
            conditions: {
                weather: "Rain",
                light: "Dark",
                hazards: [{ text: "A spate" }],
                supply: "Water",
                law: [{ ref: "lore-law", text: "A bargain binds" }],
                customs: [{ text: "Guests eat first" }],
                safety: "risky",
            },
            world: {
                situation: "Half-burned forts",
                recent: [{ text: "A war-band left" }],
                elsewhere: [{ text: "Agents watch" }],
            },
            languages: [{ lang: "varokh", text: "Spoken in the villages" }],
            economy: { currency: "Silver", prices: [{ text: "2 pennies" }], text: "Barter" },
        };
        const subject = note({
            shape: "hub",
            plannedSessions: 2,
            subjects: [{ kind: "intrigue" }, { kind: "nsfw", text: "off the page" }, { text: "x" }],
            party: { archetypes: ["scout"], assumes: { social: 2, lore: 1 } },
            scenes: [
                {
                    id: "SX",
                    title: "Example",
                    role: "adventure",
                    objectives: [
                        { name: "Who?", visibility: ["player"] },
                        { id: "R2", name: "Learn who", rewards: [{ text: "A name" }] },
                    ],
                    cast: [
                        "brwnbr",
                        { ref: "being-rival", role: "antagonist", text: "The rival" },
                        { ref: "affiliation-guild", role: "split" },
                        { text: "Raiders, about nine", role: "antagonist" },
                        { name: "The gate guards", role: "ally", count: 4 },
                        { ref: "being-graywolf", name: "The pack", count: 0 },
                    ],
                    locations: [
                        { ref: "place-north", role: "start" },
                        { id: "P1", text: "Hall", role: "area" },
                    ],
                    cultures: [{ ref: "lore-folk", role: "host" }],
                    prerequisites: [{ ref: "scenario-first", text: "The party played the first" }],
                    rewards: [{ text: "A purse", condition: "On return" }],
                    obstacles: [
                        {
                            id: "bear",
                            kind: "encounter",
                            cast: [{ ref: "being-brwnbr", count: 1 }],
                            odds: [
                                {
                                    scene: "S1",
                                    prob: 10,
                                    period: 1,
                                    unit: "hour",
                                    text: "At night",
                                },
                                { prob: 5, period: 10, unit: "minute" },
                            ],
                        },
                    ],
                    clock: [{ event: "Arrival", sign: "Noise", day: 1, time: "dusk" }],
                    environment,
                },
                {
                    id: "S1",
                    title: "Arrival",
                    role: "opening",
                    kind: "investigation",
                    session: 1,
                    minutes: 20,
                    combatants: 4,
                    fought: true,
                    leans: ["lore"],
                    leads: ["S2"],
                    cast: [{ name: "A ferryman", role: "informant" }],
                    prerequisites: [
                        { id: "R1", text: "The truth" },
                        { ref: "#P1", condition: "After dark" },
                    ],
                    rewards: [
                        { id: "C1", ref: "#R1", text: "A clue" },
                        { ref: "place-north#the-gate", text: "The gate" },
                    ],
                    obstacles: [
                        {
                            id: "PZ1",
                            ref: "#P1",
                            kind: "puzzle",
                            text: "The gate-bar",
                            condition: "At night",
                            without: "Break the bar",
                        },
                        {
                            id: "raid",
                            kind: "encounter",
                            cast: [
                                { ref: "being-chief", name: "Uthrak", role: "leader", count: 1 },
                                { ref: "being-raider", name: "Raiders", role: "fighter", count: 8 },
                            ],
                        },
                        { text: "Wolves", odds: [{ prob: 20, period: 1, unit: "hour" }] },
                    ],
                    clock: [{ event: "The raiders reach the gap", sign: "Torches" }],
                    environment: { when: { time: "dusk" }, conditions: { weather: "Rain" } },
                },
            ],
        });
        expect(checkDataKeys(subject, fields)).toEqual([]);
        expect(findings(subject.fm.data).filter((f: any) => f.message.includes("`data."))).toEqual(
            [],
        );
        expect(checkDataKeys(note({}), fields)).toEqual([]);
    });
    it("checks an idea of an adventure, with only a name, a description and a one-line cast on the adventure scene, with no finding", () => {
        const fm = {
            type: "scenario",
            subType: "adventure",
            shortcode: "idea",
            name: { full: "An Idea" },
            description: "A pitch in one line.",
            data: {
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        cast: [{ text: "A ferryman who lies", role: "antagonist" }],
                    },
                ],
            },
        };
        expect(
            lintNote(
                { file: "idea.md", type: "scenario", fm, raw: `---\n${stringify(fm)}---\n` },
                {
                    schemas: ENGINE_NOTE_SCHEMAS,
                    vocabulary: NOTE_VOCABULARY,
                    addressContext: context,
                },
            ),
        ).toEqual([]);
    });
    it("accepts the deprecated keys without a finding, and shows none of them", () => {
        const data = {
            goal: "Who?",
            sessions: 2,
            cast: ["rival"],
            locations: ["north"],
            cultures: ["folk"],
            clock: [{ event: "x", sign: "y" }],
            overhead: 30,
            tone: ["tense"],
            themes: ["trust"],
            genres: ["mystery"],
            content: ["violence"],
            revelations: [{ id: "R1", kind: "must", clues: [{ id: "C1", at: "S1" }] }],
            puzzles: [{ id: "PZ1", at: "S1" }],
            areas: [{ id: "A1", title: "Hall" }],
            follows: ["hrsfrstrd"],
            leads: ["scenario-next"],
            antagonists: ["being-rival"],
            factions: ["guild"],
            lore: ["tally"],
            items: [],
            party: { size: "standard", archetypes: ["scout"] },
        };
        expect(findings(data)).toEqual([]);
        const shown = rows(data).map((row: any) => row.label);
        for (const label of [
            "Goal",
            "Sessions",
            "Clock",
            "Overhead",
            "Tone",
            "Follows",
            "Factions",
            "Lore",
            "Party size",
        ])
            expect(shown).not.toContain(label);
        expect(shown).toContain("Written for");
    });
    it("refuses those keys on any other type", () => {
        const fm = {
            type: "place",
            subType: "region",
            name: { full: "North" },
            data: { follows: [] },
        };
        const result = lintNote(
            { file: "north.md", type: "place", fm, raw: `---\n${stringify(fm)}---\n` },
            { schemas: ENGINE_NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY, addressContext: context },
        );
        expect(result.some((f: any) => f.rule === "frontmatter.data-key")).toBe(true);
    });
    it("refuses an unknown or misshapen key in every list", () => {
        const result = checkDataKeys(
            note({
                party: { assumes: { social: "many" } },
                subjects: [{ kind: "x", weight: 1 }],
                scenes: [
                    {
                        minutes: "many",
                        typo: true,
                        rewards: [
                            { ref: "R1", text: "x" },
                            { ref: "#", text: "y" },
                        ],
                        obstacles: [
                            { text: "z", leans: ["combat"] },
                            { text: "x", odds: [{ scene: "S1", chance: 3 }] },
                        ],
                        environment: { conditions: { safety: "deadly" } },
                    },
                ],
            }),
            fields,
        );
        expect(result.length).toBeGreaterThan(0);
        expect(result.every((f: any) => f.severity === "error")).toBe(true);
        expect(result.filter((f: any) => f.rule === "data-key.unknown")).toHaveLength(4);
        expect(result.filter((f: any) => f.message.includes("rewards[")).length).toBe(2);
        expect(result.some((f: any) => f.rule === "data-key.allowed")).toBe(true);
    });
    it("reads a scene cast entry's ref as a bare entry is read, and keeps the list strict", () => {
        const result = findings({
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    cast: ["bad!", { ref: "bad!", role: "patron" }, { text: "x", typo: true }],
                    locations: ["being-rival", { ref: "being-rival" }],
                    obstacles: [{ cast: [{ ref: "bad!", count: 2 }, { count: -1 }] }],
                },
            ],
        });
        expect(
            result
                .filter((f: any) => f.message.includes("data.scenes.0.cast"))
                .map((f: any) => f.severity),
        ).toEqual(["error", "error"]);
        expect(result.filter((f: any) => f.message.includes('"typo" is not a key'))).toHaveLength(
            1,
        );
        expect(
            result.filter(
                (f: any) =>
                    f.message.includes("data.scenes.0.locations") &&
                    f.rule === "content.address-type",
            ),
        ).toHaveLength(2);
        const obstacle = result
            .filter((f: any) => f.message.includes("obstacles"))
            .map((f: any) => f.message);
        expect(obstacle).toEqual(
            expect.arrayContaining([
                expect.stringContaining("data.scenes.0.obstacles.0.cast.0.ref"),
                expect.stringContaining(
                    "`data.scenes[0].obstacles[0].cast[1].count` should be a non-negative whole number",
                ),
                "`data.scenes[0].obstacles[0].cast[1]` must state `ref` or `name` or `text`",
            ]),
        );
    });
    it("shows the designed counts and the cast of every scene, each with its role", () => {
        const result = rows({
            party: { archetypes: ["scout"], assumes: { social: 2, lore: 1 } },
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    cast: [
                        "brwnbr",
                        { ref: "being-rival", role: "antagonist" },
                        { text: "Raiders", role: "antagonist" },
                    ],
                    clock: [{ event: "x" }],
                    environment: { conditions: { weather: "Rain" } },
                },
                {
                    id: "S1",
                    cast: ["brwnbr", { name: "The gate guards", count: 4, role: "ally" }],
                    obstacles: [{ cast: [{ ref: "being-wolf", name: "The pack", count: 6 }] }],
                },
            ],
            subjects: [{ kind: "intrigue" }],
        });
        expect(result).toContainEqual({
            label: "Designed for",
            kind: "list",
            value: ["social 2", "lore 1"],
        });
        const cast = result.find((row: any) => row.label === "Cast");
        expect(cast.value.map((link: any) => link.text)).toEqual([
            "brwnbr",
            "being rival (antagonist)",
            "Raiders (antagonist)",
            "The gate guards ×4 (ally)",
            "The pack ×6",
        ]);
        expect(
            result.filter((row: any) =>
                ["Scenes", "Clock", "Subjects", "Encounters", "Environment"].includes(row.label),
            ),
        ).toEqual([]);
    });
});

describe("the structural lint is strict about what is written, and requires nothing to be written", () => {
    const errors = (data: object) => findings(data).filter((f: any) => f.severity === "error");
    it("checks a note with no scenes, and lists present but empty, with no finding", () => {
        expect(findings({})).toEqual([]);
        expect(findings({ subjects: [], scenes: [] })).toEqual([]);
        expect(
            findings({
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        cast: [],
                        locations: [],
                        cultures: [],
                        clock: [],
                        environment: {},
                    },
                    { id: "S1", prerequisites: [], rewards: [], obstacles: [] },
                ],
            }),
        ).toEqual([]);
    });
    it("refuses a scene without an id", () => {
        expect(errors({ scenes: [{ title: "Arrival" }] })).toEqual([
            expect.objectContaining({
                rule: "data-key.required",
                message: expect.stringContaining("`data.scenes[0]` must state `id`"),
            }),
        ]);
    });
    it("refuses an entry with neither ref nor text, and a subject with neither kind nor text", () => {
        const found = errors({
            subjects: [{}],
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    cast: [{ role: "antagonist" }],
                    locations: [{ role: "start" }],
                    obstacles: [{ odds: [{ scene: "S1" }] }],
                    environment: { conditions: { law: [{}] } },
                },
                { id: "S1", prerequisites: [{ condition: "After dark" }] },
            ],
        }).map((f: any) => f.message);
        expect(found).toEqual(
            expect.arrayContaining([
                "`data.subjects[0]` must state `kind` or `text`",
                "`data.scenes[0].cast[0]` must state `ref` or `name` or `text`",
                "`data.scenes[0].locations[0]` must state `ref` or `text`",
                "`data.scenes[0].obstacles[0]` must state `ref` or `text` or `cast`",
                "`data.scenes[0].environment.conditions.law[0]` must state `ref` or `text`",
                "`data.scenes[1].prerequisites[0]` must state `ref` or `text`",
            ]),
        );
        expect(found).toHaveLength(6);
    });
    it("refuses odds out of range and an unknown unit, and takes a row without a scene", () => {
        const found = errors({
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    obstacles: [
                        {
                            text: "Wolves",
                            odds: [
                                { scene: "S1", prob: 150, period: "often", unit: "week" },
                                { prob: 5 },
                            ],
                        },
                    ],
                },
            ],
        }).map((f: any) => f.message);
        const at = "`data.scenes[0].obstacles[0].odds[0]";
        expect(found).toEqual([
            expect.stringContaining(`${at}.prob\` should be a number from 0 to 100`),
            expect.stringContaining(`${at}.period\` should be number`),
            expect.stringContaining(
                `${at}.unit\` should be \`round\` or \`minute\` or \`hour\` or \`day\``,
            ),
        ]);
    });
    it("leaves the adventure scene's keys to the adventures report", () => {
        expect(
            findings({
                scenes: [
                    { id: "SX", role: "adventure", kind: "exploration", minutes: 20 },
                    { id: "SY", role: "adventure" },
                    { id: "S1", environment: { region: "place-north" } },
                ],
            }),
        ).toEqual([]);
    });
    it("refuses a ref outside the grammar and an unknown inner key", () => {
        const found = errors({
            scenes: [
                {
                    id: "S1",
                    rewards: [
                        { ref: "brwnbr", text: "x" },
                        { ref: "#", text: "y" },
                    ],
                    typo: 1,
                },
            ],
        }).map((f: any) => f.rule);
        expect(found.sort()).toEqual(["data-key.shape", "data-key.shape", "data-key.unknown"]);
    });
    it("refuses two frontmatter ids sharing a slug, at the second", () => {
        const data = {
            scenes: [
                { id: "SX", role: "adventure", locations: [{ id: "P1", text: "A hall" }] },
                { id: "S1", rewards: [{ id: "p1", text: "x" }] },
            ],
        };
        const found = errors(data);
        const raw = note(data).raw.split("\n");
        expect(found).toEqual([
            expect.objectContaining({
                rule: "scenario.entry-id-duplicate",
                line: raw.findIndex((text: string) => text.includes("id: p1")) + 1,
                message: expect.stringContaining('id "p1" repeats the id "P1"'),
            }),
        ]);
    });
});

describe("a scenario declares no gaps list", () => {
    it("refuses data.gaps as an undeclared key", () => {
        expect(
            findings({ gaps: [{ id: "count", kind: "missing", text: "No count" }] }).map(
                (f: any) => f.rule,
            ),
        ).toEqual(["frontmatter.data-key"]);
    });
});

describe("objectives", () => {
    const errors = (data: object) => findings(data).filter((f: any) => f.severity === "error");
    const nest = (depth: number): object => ({
        name: `Level ${depth}`,
        ...(depth > 1 ? { objectives: [nest(depth - 1)] } : {}),
    });
    it("checks a note with only the adventure scene's objectives, with no finding", () => {
        const fm = {
            type: "scenario",
            subType: "adventure",
            shortcode: "idea",
            name: { full: "An Idea" },
            description: "A pitch in one line.",
            data: {
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        objectives: [
                            { name: "Can the heir bring the count to the gate?" },
                            {
                                id: "R1",
                                name: "Learn who cut the count",
                                notes: "Someone in the upper hall",
                                gmnotes: "The steward",
                                visibility: ["player", "courtier-2"],
                                ref: "#S1",
                                rewards: [{ text: "The steward's ledger" }],
                                prerequisites: [{ ref: "scenario-first" }],
                                objectives: [{ name: "Find the tally", visibility: [] }],
                            },
                        ],
                    },
                ],
            },
        };
        expect(
            lintNote(
                { file: "idea.md", type: "scenario", fm, raw: `---\n${stringify(fm)}---\n` },
                {
                    schemas: ENGINE_NOTE_SCHEMAS,
                    vocabulary: NOTE_VOCABULARY,
                    addressContext: context,
                },
            ),
        ).toEqual([]);
    });
    it("refuses a visibility word that is no slug, an unknown key and an objective naming nothing", () => {
        const found = errors({
            scenes: [
                {
                    id: "S1",
                    objectives: [
                        { name: "Win", visibility: ["Player", "two words", "player"], text: "x" },
                        { notes: "Only notes" },
                        { name: "Deep", objectives: [{ gmnotes: "x", kind: "must" }] },
                    ],
                },
            ],
        }).map((f: any) => f.message);
        expect(found).toEqual(
            expect.arrayContaining([
                expect.stringContaining(
                    "`data.scenes[0].objectives[0].visibility[0]` should be a slug",
                ),
                expect.stringContaining(
                    "`data.scenes[0].objectives[0].visibility[1]` should be a slug",
                ),
                expect.stringContaining('"text" is not a key of `data.scenes[0].objectives[0]`'),
                "`data.scenes[0].objectives[1]` must state `ref` or `name`",
                "`data.scenes[0].objectives[2].objectives[0]` must state `ref` or `name`",
                expect.stringContaining(
                    '"kind" is not a key of `data.scenes[0].objectives[2].objectives[0]`',
                ),
            ]),
        );
        expect(found).toHaveLength(6);
    });
    it("reads sub-objectives to eight levels, and refuses a ninth", () => {
        expect(errors({ scenes: [{ id: "S1", objectives: [nest(8)] }] })).toEqual([]);
        const deep = errors({ scenes: [{ id: "S1", objectives: [nest(9)] }] });
        expect(deep).toEqual([
            expect.objectContaining({
                rule: "data-key.shape",
                message: expect.stringContaining("nests deeper than 8 levels"),
            }),
        ]);
    });
    it("puts an objective's id, and its rewards' ids, in the note's one namespace", () => {
        const found = errors({
            scenes: [
                {
                    id: "S1",
                    objectives: [
                        {
                            id: "R1",
                            name: "Learn",
                            objectives: [
                                { id: "sub", name: "Ask", rewards: [{ id: "r1", text: "x" }] },
                            ],
                        },
                    ],
                },
            ],
        });
        expect(found).toEqual([
            expect.objectContaining({
                rule: "scenario.entry-id-duplicate",
                message: expect.stringContaining('id "r1" repeats the id "R1"'),
            }),
        ]);
    });
});

describe("maps and the banner", () => {
    const idea = (data: object) => {
        const fm = {
            type: "scenario",
            subType: "adventure",
            shortcode: "idea",
            name: { full: "An Idea" },
            description: "A pitch in one line.",
            data,
        };
        return lintNote(
            { file: "idea.md", type: "scenario", fm, raw: `---\n${stringify(fm)}---\n` },
            { schemas: ENGINE_NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY, addressContext: context },
        );
    };
    it("checks a note with only the adventure scene's maps, with no finding", () => {
        expect(
            idea({
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        maps: [
                            "gatehouse",
                            { id: "M1", ref: "map-vristwald", name: "The forest", text: "Roads" },
                            { ref: "image-sketch", text: "A sketch of the hall" },
                            { name: "The cellar plan" },
                        ],
                    },
                ],
            }),
        ).toEqual([]);
    });
    it("checks an adventure with a banner, with no finding", () => {
        expect(idea({ banner: "image-gatehouse" })).toEqual([]);
        expect(idea({ banner: "none" })).toEqual([]);
    });
    it("refuses a map entry naming nothing, an unknown key, and an Address of another type", () => {
        const found = findings({
            scenes: [
                {
                    id: "S1",
                    maps: [{ id: "M1" }, { name: "x", size: 3 }, "being-rival", { ref: "bad!" }],
                },
            ],
        }).filter((f: any) => f.severity === "error");
        const messages = found.map((f: any) => f.message);
        expect(messages).toEqual(
            expect.arrayContaining([
                "`data.scenes[0].maps[0]` must state `ref` or `name` or `text`",
                expect.stringContaining('"size" is not a key of `data.scenes[0].maps[1]`'),
                expect.stringContaining("data.scenes.0.maps.2"),
                expect.stringContaining("data.scenes.0.maps.3.ref"),
            ]),
        );
        expect(found.find((f: any) => f.message.includes("maps.2")).rule).toBe(
            "content.address-type",
        );
        expect(found).toHaveLength(4);
    });
    it("puts a map's id in the note's one namespace", () => {
        expect(
            findings({
                scenes: [
                    { id: "SX", role: "adventure", maps: [{ id: "M1", name: "x" }] },
                    { id: "S1", rewards: [{ id: "m1", text: "y" }] },
                ],
            }).map((f: any) => f.rule),
        ).toEqual(["scenario.entry-id-duplicate"]);
    });
});
