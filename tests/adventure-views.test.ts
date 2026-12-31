/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import path from "node:path";
import { adventureViews, adventureViewSections } from "../engine/adventure-views.mjs";
import { insertDeclaredSections } from "../engine/declared-sections.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { generatedSectionsFor, attachGeneratedSections } from "../engine/sql-tables.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { buildJournalEntry } from "../engine/journals.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { MAX_NESTING } from "../engine/adventure-limits.mjs";
import { noteFile } from "../engine/index-records.mjs";
import { fixture, note, write } from "./content-session-fixture.js";

/** A whole adventure, every key a view reads stated once. */
const ADVENTURE = {
    plannedSessions: 1,
    scenes: [
        {
            id: "SX",
            title: "The Gatehouse",
            role: "adventure",
            objectives: [
                { name: "Can the heir bring the count to the gate?", visibility: ["player"] },
                {
                    id: "R1",
                    name: "The count was cut at the upper hall",
                    notes: "Someone altered the forts' count",
                    gmnotes: "The steward cut it",
                    visibility: ["player"],
                    objectives: [{ name: "Find the steward", gmnotes: "Asleep in the loft" }],
                },
            ],
            cast: [
                { ref: "being-steward", role: "antagonist", text: "Cut the count" },
                { name: "The wardens", role: "split", count: 6 },
            ],
            locations: [
                { ref: "place-thornhaven", role: "start" },
                { id: "P1", text: "The gate-chamber", role: "area" },
            ],
            prerequisites: [{ ref: "scenario-firstride", text: "The heir's first ride is played" }],
            rewards: [{ ref: "lore-letter", text: "The steward's letter" }],
            maps: [{ id: "M1", ref: "map-forest", name: "The forest", text: "For the ride" }],
            obstacles: [
                {
                    id: "bear",
                    kind: "encounter",
                    text: "A brown bear in the timber",
                    cast: [{ ref: "being-bear", count: 1 }],
                    odds: [
                        { scene: "S1", prob: 10, period: 1, unit: "hour", text: "Only at night" },
                        { scene: "P1", prob: 5, period: 10, unit: "minute" },
                    ],
                },
                {
                    kind: "pursuit",
                    text: "Riders from the upper hall",
                    without: "The heir is caught",
                },
            ],
            clock: [
                { event: "A rider leaves for Thornhaven", sign: "Fresh hoofprints", day: 1 },
                { event: "The rider buys silence", sign: "The chief will not meet them" },
                { event: "Raiders are paid", sign: "Smoke at dusk", time: "dusk" },
            ],
            environment: {
                region: "place-forest",
                when: { season: "autumn", duration: { days: 2 } },
            },
        },
        {
            id: "S0",
            title: "The heir's request",
            role: "opening",
            minutes: 20,
            prerequisites: [{ text: "A speaker of the forest tongue" }],
            rewards: [{ id: "C1", ref: "#R1", text: "The copy is in a fresh hand" }],
        },
        {
            id: "S1",
            title: "The council",
            role: "middle",
            minutes: 45,
            leans: ["social", "travel"],
            objectives: [
                {
                    name: "Win the council's ear",
                    visibility: ["player"],
                    rewards: [{ id: "seal", text: "The wardens' seal" }],
                },
            ],
            obstacles: [
                {
                    kind: "negotiation",
                    text: "The seats will not speak first",
                    without: "The council adjourns",
                },
            ],
            rewards: [{ id: "C2", ref: "#R1", text: "The tally is a third larger" }],
            maps: ["map-council"],
        },
        {
            id: "S2",
            title: "The gate at dusk",
            role: "middle",
            minutes: 70,
            leans: ["combat", "stealth"],
            prerequisites: [{ ref: "#seal", condition: "The party arrives after dark" }],
            obstacles: [
                {
                    id: "raid",
                    kind: "encounter",
                    text: "Raiders test the gaps",
                    without: "The raiders take the grain store",
                    cast: [
                        { ref: "being-raider", name: "Raider archers", role: "archer", count: 3 },
                        { ref: "being-raider", name: "Raider fighters", role: "fighter", count: 5 },
                    ],
                },
            ],
            rewards: [{ id: "C3", ref: "#R1", text: "A scorched tally" }],
            clock: [{ event: "The first gap falls", sign: "Torches on the bank" }],
        },
        {
            id: "SC",
            title: "The count at the gate",
            role: "climax",
            minutes: 50,
            leans: ["social", "combat"],
            prerequisites: [{ ref: "#R1", text: "The climax needs the truth" }],
            rewards: [
                { text: "The forts' purse", condition: "The heir comes back alive" },
                { ref: "scenario-grainstore", text: "Opens the grain-store dispute" },
            ],
        },
    ],
};

/** Notes the fixture's refs name, each with a page. */
const PAGES: Record<string, { type: string; subType?: string }> = {
    "being-steward": { type: "being" },
    "being-raider": { type: "being" },
    "place-thornhaven": { type: "place" },
    "place-forest": { type: "place" },
    "lore-letter": { type: "lore", subType: "handout" },
    "map-forest": { type: "map" },
    "scenario-grainstore": { type: "scenario" },
};

/** A resolver over {@link PAGES}, as the build's would answer. */
function resolve(ref: any, type?: string) {
    const written = String(ref);
    const key = written.includes("-") ? written : `${type}-${written}`;
    const page = PAGES[key];
    return page ?
            { link: `[[${key}|]]`, type: page.type, handout: page.subType === "handout" }
        :   null;
}

const byHeading = (views: any[], heading: string) =>
    views.find((one) => !one.card && one.heading === heading)?.markdown ?? "";
const byCard = (views: any[], card: string) =>
    views.find((one) => one.card === card)?.markdown ?? "";

describe("an adventure's generated views", () => {
    const views = adventureViews(ADVENTURE, { resolve, gm: true });

    it("places every view directly under its heading and leaves the heading as written", () => {
        for (const one of views) {
            expect(one.placement).toBe("start");
            expect(one.anchor).toBe(false);
        }
    });

    it("gives At a glance where and when, the adventure's objectives and what it requires", () => {
        const glance = byHeading(views, "At a glance");
        expect(glance).toContain(
            "**Where and when.** [[place-forest|]]; starts at [[place-thornhaven|]]; autumn; runs 2 days.",
        );
        expect(glance).toContain("- **R1** The count was cut at the upper hall.");
        expect(glance).toContain("*GM:* The steward cut it. (players see it)");
        expect(glance).toContain("  - Find the steward. *GM:* Asleep in the loft. (GM only)");
        const requires = glance.slice(glance.indexOf("**Requires.**"));
        expect(requires.indexOf("first ride")).toBeLessThan(requires.indexOf("forest tongue"));
        expect(requires).toContain("- A speaker of the forest tongue.");
    });

    it("writes Needs with the scenes that give what a prerequisite names", () => {
        expect(byCard(views, "SC")).toContain(
            "- R1 · The count was cut at the upper hall: The climax needs the truth. It is rewarded in S0, S1 and S2.",
        );
        expect(byCard(views, "S2")).toContain(
            "- seal · The wardens' seal. *When:* The party arrives after dark. It is rewarded in S1.",
        );
    });

    it("writes Gives from the scene's rewards, and each objective's rewards once, on its line", () => {
        const card = byCard(views, "S1");
        expect(card).toContain(
            "- **C2** toward R1 · The count was cut at the upper hall: The tally is a third larger.",
        );
        expect(card).toContain("*Gives:* **seal**: The wardens' seal.");
        expect(card).not.toContain("- **seal**");
        expect(card.split("The wardens' seal").length).toBe(2);
    });

    it("writes the obstacles of a card with each cast entry under its obstacle", () => {
        const card = byCard(views, "S2");
        expect(card).toContain(
            "- **raid**: Raiders test the gaps (encounter). *Without it:* The raiders take the grain store.",
        );
        expect(card).toContain("  - Raider archers ([[being-raider|]]), archer, ×3.");
        expect(card).toContain("  - Raider fighters ([[being-raider|]]), fighter, ×5.");
    });

    it("gives each scene card an Objectives line, its maps and its own clock", () => {
        expect(byCard(views, "S1")).toContain("**Objectives.**\n\n- Win the council's ear.");
        expect(byCard(views, "S1")).toContain("**Maps.**\n\n- map-council.");
        expect(byCard(views, "S2")).toContain("| 1 | The first gap falls | Torches on the bank |");
    });

    it("builds the obstacle table, the adventure scene's obstacles first and random ones left out", () => {
        const table = byHeading(views, "Party fit");
        const rows = table.split("\n").slice(2);
        expect(rows[0]).toBe(
            "| Any scene | Riders from the upper hall (pursuit) |  | The heir is caught |",
        );
        expect(table).toContain(
            "| S1 The council | The seats will not speak first (negotiation) | social, travel | The council adjourns |",
        );
        expect(table).toContain(
            "| SC The count at the gate | The scene itself | social, combat | |",
        );
        expect(table).not.toContain("brown bear");
    });

    it("tables the antagonist's clock with its day and time", () => {
        const clock = byHeading(views, "Clock");
        expect(clock).toContain("| Step | What happens | Sign the players see | When |");
        expect(clock).toContain("| 1 | A rider leaves for Thornhaven | Fresh hoofprints | Day 1 |");
        expect(clock).toContain("| 3 | Raiders are paid | Smoke at dusk | dusk |");
    });

    it("maps each revelation to the scenes needing it and its clues, and indexes the clues by scene", () => {
        const revelations = byHeading(views, "Revelations");
        expect(revelations).toContain(
            "| R1 · The count was cut at the upper hall | SC | C1 in S0, C2 in S1, C3 in S2 |",
        );
        expect(revelations).toContain("- **S0 · The heir's request**");
        expect(revelations).toContain(
            "  - **C3** toward R1 · The count was cut at the upper hall: A scorched tally.",
        );
    });

    it("tables the random encounters under the scene and the keyed area each row names", () => {
        expect(byCard(views, "S1")).toContain(
            "| A brown bear in the timber | 10% | hour | Only at night |",
        );
        expect(byCard(views, "P1")).toContain(
            "| A brown bear in the timber | 5% | 10 minutes |  |",
        );
        expect(views.find((one) => one.card === "P1")?.heading).toBe("P1 · The gate-chamber");
        expect(byCard(views, "S0")).not.toContain("Random encounters");
    });

    it("splits the climax's rewards from its loose threads and adds the adventure scene's rewards", () => {
        const outcomes = byHeading(views, "Outcomes");
        expect(outcomes).toContain(
            "**Rewards.**\n\n- The forts' purse. *When:* The heir comes back alive.",
        );
        expect(outcomes).toContain(
            "**Loose threads.**\n\n- [[scenario-grainstore|]]: Opens the grain-store dispute.",
        );
        expect(outcomes).toContain(
            "**At any point.**\n\n- [[lore-letter|]]: The steward's letter.",
        );
    });

    it("lists the handouts with where each is given", () => {
        expect(byHeading(views, "Handouts")).toBe(
            "- [[lore-letter|]], given at any point: The steward's letter.",
        );
    });

    it("merges every cast entry into one roster with its role, count and scenes", () => {
        const cast = byHeading(views, "Cast");
        expect(cast).toContain("| [[being-steward\\|]] | antagonist |  | Any scene |");
        expect(cast).toContain("| The wardens | split | 6 | Any scene |");
        expect(cast).toContain("| Raider archers ([[being-raider\\|]]) | archer | 3 | S2 |");
        expect(cast).toContain("| Raider fighters ([[being-raider\\|]]) | fighter | 5 | S2 |");
        expect(cast).toContain("| being-bear |  | 1 | Any scene |");
    });

    it("gives Places the map of the whole adventure", () => {
        expect(byHeading(views, "Places")).toBe(
            "**Maps.**\n\n- **M1** The forest ([[map-forest|]]): For the ride.",
        );
    });

    it("shows players only the objectives visible to them, with notes and no GM notes", () => {
        const players = byHeading(views, "Player objectives");
        expect(players).toBe(
            [
                "- Can the heir bring the count to the gate?",
                "- The count was cut at the upper hall. Someone altered the forts' count.",
                "- Win the council's ear.",
            ].join("\n"),
        );
        expect(players).not.toContain("steward");
    });

    it("prints an entry's words where its ref names no note with a page", () => {
        const plain = adventureViews(ADVENTURE, { gm: true });
        expect(byHeading(plain, "Handouts")).toBe("");
        expect(byHeading(plain, "Outcomes")).toContain("- The steward's letter.");
        expect(byHeading(plain, "Outcomes")).toContain(
            "**Loose threads.**\n\n- Opens the grain-store dispute.",
        );
    });

    it("escapes markup in authored words", () => {
        const [glance] = adventureViews(
            {
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        prerequisites: [{ text: "A [[link]] | *bold*" }],
                    },
                ],
            },
            { gm: true },
        );
        expect(glance.markdown).toContain("A \\[\\[link\\]\\] \\| \\*bold\\*.");
    });
});

describe("an adventure with only its adventure scene", () => {
    const views = adventureViews(
        {
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    cast: [{ name: "The patron", role: "patron" }],
                    clock: [{ event: "The patron leaves", sign: "Packed bags" }],
                    obstacles: [
                        {
                            kind: "encounter",
                            text: "Wolves",
                            odds: [{ prob: 5, period: 1, unit: "day" }],
                        },
                    ],
                },
            ],
        },
        { resolve, gm: true },
    );

    it("gives the cast and the clock, and no card, table or list it has no data for", () => {
        expect(views.map((one) => one.heading)).toEqual(["Clock", "Cast"]);
        expect(byHeading(views, "Cast")).toContain("| The patron | patron |  | Any scene |");
    });
});

describe("an adventure that is only an idea", () => {
    it("generates nothing without scenes", () => {
        expect(adventureViews({})).toEqual([]);
        expect(adventureViews({ plannedSessions: 2, subjects: [{ kind: "intrigue" }] })).toEqual(
            [],
        );
        expect(adventureViews({ scenes: [] })).toEqual([]);
    });

    it("generates nothing for a scene that states only an id and a title", () => {
        expect(
            adventureViews({ scenes: [{ id: "S0", title: "An idea", role: "opening" }] }),
        ).toEqual([]);
    });

    it("generates nothing from the keys older adventure notes carry", () => {
        expect(
            adventureViews({
                parents: ["campaign"],
                locations: ["bethura"],
                cast: [{ ref: "aselia", role: "antagonist" }],
                follows: [],
                party: { size: "standard", archetypes: [] },
                packFolder: "adventures",
            }),
        ).toEqual([]);
    });
});

describe("placing a view under its heading", () => {
    const body = [
        "## At a glance",
        "",
        "Authored prose.",
        "",
        "### S1 · The council",
        "",
        "**Question.** Who speaks?",
        "",
        "## Cast",
        "",
        "Cards.",
    ].join("\n");

    it("puts it directly under the heading, before the prose, leaving the heading as written", () => {
        const { markdown } = insertDeclaredSections(body, [
            {
                slug: "ataglance",
                heading: "At a glance",
                markdown: "**Where.** Here.",
                placement: "start",
                anchor: false,
            },
            {
                slug: "card-s1",
                heading: "S1 · x",
                card: "S1",
                markdown: "**Needs.** A seal.",
                placement: "start",
                anchor: false,
            },
        ]);
        const lines = markdown.split("\n");
        expect(lines[0]).toBe("## At a glance");
        expect(markdown.indexOf("**Where.** Here.")).toBeLessThan(
            markdown.indexOf("Authored prose."),
        );
        expect(markdown).toContain("### S1 · The council\n\n**Needs.** A seal.");
        expect(markdown.indexOf("**Needs.** A seal.")).toBeLessThan(
            markdown.indexOf("**Question.**"),
        );
        expect(markdown).not.toMatch(/\{#/);
    });

    it("appends a view whose heading the body lacks under a heading with no anchor", () => {
        const { markdown } = insertDeclaredSections(body, [
            {
                slug: "handouts",
                heading: "Handouts",
                markdown: "- A letter.",
                placement: "start",
                anchor: false,
            },
        ]);
        expect(markdown.trimEnd().endsWith("# Handouts\n\n- A letter.")).toBe(true);
    });

    it("matches the heading in any case", () => {
        const { markdown } = insertDeclaredSections("## AT A GLANCE\n\nProse.", [
            {
                slug: "ataglance",
                heading: "At a glance",
                markdown: "View.",
                placement: "start",
                anchor: false,
            },
        ]);
        expect(markdown).toBe("## AT A GLANCE\n\nView.\n\n\nProse.");
    });
});

describe("the views on a compiled adventure", () => {
    it("are placed under the note's own headings, with links to the notes the surface publishes", async () => {
        const repo = fixture(0, "advviews");
        const content = repo.config.paths.content;
        const add = (file: string, fm: object, body?: string) =>
            write(path.join(content, file), note(fm, body));
        add("steward.md", {
            type: "being",
            shortcode: "steward",
            name: { full: "The Steward" },
            description: "A steward.",
        });
        add("letter.md", {
            type: "lore",
            subType: "handout",
            shortcode: "letter",
            name: { full: "The Letter" },
            description: "A letter.",
            tags: ["gm"],
        });
        add(
            "gate.md",
            {
                type: "scenario",
                subType: "adventure",
                shortcode: "gate",
                name: { full: "The Gate" },
                description: "A gate.",
                tags: ["gm"],
                data: {
                    scenes: [
                        {
                            id: "SX",
                            role: "adventure",
                            cast: [{ ref: "being-steward", role: "antagonist" }, "missing"],
                            rewards: [{ ref: "lore-letter", text: "The letter" }],
                        },
                        {
                            id: "S1",
                            title: "The council",
                            role: "middle",
                            prerequisites: [{ text: "A speaker" }],
                        },
                    ],
                },
            },
            "## At a glance\n\nProse.\n\n### S1 · The council\n\n**Question.** Who speaks?",
        );
        add("idea.md", {
            type: "scenario",
            subType: "adventure",
            shortcode: "idea",
            name: { full: "An Idea" },
            description: "Only an idea.",
        });
        const records = indexRecordsFor({ config: repo.config });
        const generated = await generatedSectionsFor(undefined, records, content, {
            config: repo.config,
        });
        const gate = noteFile(
            content,
            records.find((one: any) => one.shortcode === "gate"),
        );
        const idea = noteFile(
            content,
            records.find((one: any) => one.shortcode === "idea"),
        );
        expect(generated.declared.has(idea)).toBe(false);
        const prepared = new Map();
        attachGeneratedSections(prepared, generated);
        const body =
            "## At a glance\n\nProse.\n\n### S1 · The council\n\n**Question.** Who speaks?\n";
        const { markdown } = expandContentTables(body, { sqlTables: prepared.get(gate) });
        expect(markdown).toContain("### S1 · The council\n\n**Needs.**\n\n- A speaker.");
        expect(markdown).toContain(
            "| [[advviews-note-being-steward\\|]] | antagonist |  | Any scene |",
        );
        expect(markdown).toContain("| being-missing |  |  | Any scene |");
        expect(markdown).toContain(
            "# Handouts\n\n- [[advviews-note-lore-letter|]], given at any point: The letter.",
        );
        expect(markdown).toContain("# Cast\n\n");
        const entry = buildJournalEntry({ id: "gate0000000000000", name: "The Gate", markdown });
        expect(entry.pages.map((page: any) => page.name)).toEqual([
            "Introduction",
            "Outcomes",
            "Handouts",
            "Cast",
        ]);
    });

    it("are built only for the scenarios among the records given", () => {
        const records = [
            {
                kind: "note",
                type: "place",
                shortcode: "x",
                data: { scenes: [{ id: "SX", role: "adventure", cast: ["a"] }] },
            },
        ];
        expect(adventureViewSections(records as any, { fileOf: () => "x.md" }).size).toBe(0);
    });
});

describe("an adventure without the gm tag", () => {
    it("is given only its Player objectives", () => {
        const views = adventureViews(ADVENTURE, { resolve });
        expect(views.map((one) => one.heading)).toEqual(["Player objectives"]);
        const all = views.map((one) => one.markdown).join("\n");
        for (const secret of ["The steward cut it", "Asleep in the loft", "Find the steward"])
            expect(all).not.toContain(secret);
    });
});

describe("an objective's name, needs and depth", () => {
    const scenes = (objectives: any[]) => ({
        scenes: [
            { id: "SX", role: "adventure", objectives },
            {
                id: "S1",
                role: "middle",
                rewards: [{ id: "seal", text: "The wardens' seal" }],
            },
        ],
    });

    it("names an objective stated by its ref alone, and shows it to players", () => {
        const views = adventureViews(
            scenes([
                { ref: "lore-letter", visibility: ["player"], notes: "Read it aloud" },
                { ref: "lore-unknown", visibility: ["player"] },
            ]),
            { resolve, gm: true },
        );
        const glance = byHeading(views, "At a glance");
        expect(glance).toContain("- [[lore-letter|]]. Read it aloud. (players see it)");
        expect(glance).toContain("- lore-unknown. (players see it)");
        expect(byHeading(views, "Player objectives")).toBe(
            "- [[lore-letter|]]. Read it aloud.\n- lore-unknown.",
        );
    });

    it("shows an objective's prerequisites on its line", () => {
        const views = adventureViews(
            scenes([
                {
                    name: "Open the vault",
                    prerequisites: [{ ref: "#seal", text: "The warden's key" }],
                },
            ]),
            { gm: true },
        );
        expect(byHeading(views, "At a glance")).toContain(
            "- Open the vault. (GM only) *Needs:* seal · The wardens' seal: The warden's key. It is rewarded in S1.",
        );
    });

    it("stops at the nesting limit when an objective holds itself", () => {
        const loop: any = { name: "Loop", visibility: ["player"] };
        loop.objectives = [loop];
        const views = adventureViews(scenes([loop]), { gm: true });
        const lines = byHeading(views, "At a glance").split("\n").slice(2);
        expect(lines).toHaveLength(MAX_NESTING);
        expect(byHeading(views, "Player objectives").split("\n")).toHaveLength(MAX_NESTING);
    });
});

describe("the revelation map", () => {
    it("matches an id by its slug and gives the scene a twist lands in", () => {
        const views = adventureViews(
            {
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        objectives: [{ id: "R1", name: "The steward lies" }],
                    },
                    {
                        id: "S1",
                        role: "middle",
                        rewards: [
                            { id: "C1", ref: "#r1", text: "A torn page" },
                            { id: "C2", ref: "#T1", text: "A second seal" },
                        ],
                    },
                    {
                        id: "S2",
                        role: "middle",
                        obstacles: [{ id: "T1", kind: "twist", text: "The heir lied" }],
                    },
                ],
            },
            { gm: true },
        );
        const map = byHeading(views, "Revelations");
        expect(map).toContain("| R1 · The steward lies |  | C1 in S1 |");
        expect(map).toContain("| T1 · The heir lied | S2 | C2 in S1 |");
        expect(map.match(/^\| r1 /gim)).toHaveLength(1);
    });
});

describe("unresolved places and recurring cast", () => {
    it("prints a region and a start place as written, and each differing count with its scene", () => {
        const views = adventureViews(
            {
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        environment: { region: "place-nowhere" },
                        locations: [{ ref: "place-gate", role: "start" }],
                        cast: [{ name: "Wardens", count: 6 }],
                    },
                    { id: "S1", role: "middle", cast: [{ name: "Wardens", count: 4 }] },
                ],
            },
            { gm: true },
        );
        expect(byHeading(views, "At a glance")).toContain(
            "**Where and when.** place-nowhere; starts at place-gate.",
        );
        expect(byHeading(views, "Cast")).toContain(
            "| Wardens |  | 6 (Any scene), 4 (S1) | Any scene, S1 |",
        );
    });
});

describe("a view's heading level", () => {
    const clock = (maxLevel: number) => ({
        slug: "clock",
        heading: "Clock",
        markdown: "The adventure's clock.",
        placement: "start" as const,
        anchor: false,
        maxLevel,
    });

    it("skips a deeper heading with the same words, such as a Clock inside a card", () => {
        const body = [
            "## Scenes",
            "",
            "### S1 · The council",
            "",
            "#### Clock",
            "",
            "The scene's clock.",
            "",
            "## Antagonist",
            "",
            "### Clock",
            "",
            "Prose.",
        ].join("\n");
        const { markdown } = insertDeclaredSections(body, [clock(3)]);
        expect(markdown).toContain("### Clock\n\nThe adventure's clock.");
        expect(markdown).toContain("#### Clock\n\nThe scene's clock.");
    });

    it("appends the view when the only heading with its words is too deep", () => {
        const body = "### S1 · The council\n\n#### Clock\n\nThe scene's clock.";
        const { markdown } = insertDeclaredSections(body, [clock(3)]);
        expect(markdown).toContain("#### Clock\n\nThe scene's clock.");
        expect(markdown.trimEnd().endsWith("# Clock\n\nThe adventure's clock.")).toBe(true);
    });

    it("is stated on every view", () => {
        for (const one of adventureViews(ADVENTURE, { resolve, gm: true }))
            expect(one.maxLevel).toBe(one.card || one.heading === "Clock" ? 3 : 2);
    });
});

describe("the views each output publishes", () => {
    const GM_SECRETS = ["The steward cut it", "Asleep in the loft", "Find the steward"];

    async function build(tags: string[]) {
        const repo = fixture(0, "advaudience");
        const content = repo.config.paths.content;
        write(
            path.join(content, "gate.md"),
            note(
                {
                    type: "scenario",
                    subType: "adventure",
                    shortcode: "gate",
                    name: { full: "The Gate" },
                    description: "A gate.",
                    tags,
                    data: {
                        scenes: [
                            {
                                id: "SX",
                                role: "adventure",
                                objectives: [
                                    {
                                        id: "R1",
                                        name: "Bring the count to the gate",
                                        notes: "The forts wait",
                                        gmnotes: "The steward cut it",
                                        visibility: ["player"],
                                        objectives: [
                                            {
                                                name: "Find the steward",
                                                gmnotes: "Asleep in the loft",
                                            },
                                        ],
                                    },
                                ],
                                cast: [{ name: "The wardens", role: "split" }],
                            },
                            {
                                id: "S1",
                                title: "The council",
                                role: "middle",
                                minutes: 30,
                                leans: ["social"],
                                prerequisites: [{ text: "A speaker" }],
                            },
                        ],
                        party: { assumes: { social: 1 } },
                    },
                },
                "## At a glance\n\nProse.\n\n### S1 · The council\n\n**Question.** Who speaks?",
            ),
        );
        const records = indexRecordsFor({ config: repo.config });
        const file = noteFile(
            content,
            records.find((one: any) => one.shortcode === "gate"),
        );
        const generated = await generatedSectionsFor(undefined, records, content, {
            config: repo.config,
            audience: "public",
        });
        const prepared = new Map();
        attachGeneratedSections(prepared, generated);
        const body =
            "## At a glance\n\nProse.\n\n### S1 · The council\n\n**Question.** Who speaks?\n";
        const site = expandContentTables(body, { sqlTables: prepared.get(file) }).markdown;
        const journal = buildJournalEntry({
            id: "gate0000000000000",
            name: "The Gate",
            markdown: site,
        });
        const foundry = JSON.stringify(journal.pages);
        const book = markdownToTypst(site);
        return { site, foundry, book, journal };
    }

    it("keeps GM notes and GM-only objectives out of the site, the Foundry journal and the book for a note without the gm tag", async () => {
        const { site, foundry, book, journal } = await build([]);
        for (const output of [site, foundry, book]) {
            for (const secret of GM_SECRETS) expect(output).not.toContain(secret);
            expect(output).toContain("Bring the count to the gate");
            expect(output).toContain("The forts wait");
        }
        expect(site).not.toContain("**Needs.**");
        expect(site).not.toContain("The wardens");
        for (const view of ["Time budget", "Short on", "Strong in", "Party fit"])
            expect(site).not.toContain(view);
        expect(journal.pages.map((page: any) => page.name)).toEqual([
            "Introduction",
            "Player objectives",
        ]);
    });

    it("still gives a gm-tagged note its GM views", async () => {
        const { site, foundry, book } = await build(["gm"]);
        for (const output of [site, foundry, book])
            for (const secret of GM_SECRETS) expect(output).toContain(secret);
        expect(site).toContain("### S1 · The council\n\n**Needs.**\n\n- A speaker.");
        expect(site).toContain(
            "# Time budget\n\n| Session | Scenes | Likely minutes | Worst minutes |",
        );
        expect(site).toContain("**Short on social.** No proficient character.");
    });
});

describe("the time budget table", () => {
    it("gives each session its scenes, likely and worst minutes, with the random encounters", () => {
        const table = byHeading(adventureViews(ADVENTURE, { resolve, gm: true }), "Time budget");
        // 30 + 20 + 45 + 70 + 50, and the bear's 10% check in S1 at 15
        // minutes; at worst, the bear fight, 10 × (1 + 4).
        expect(table).toContain(
            [
                "| Session | Scenes | Likely minutes | Worst minutes |",
                "| ------- | ------ | -------------- | ------------- |",
                "| 1 | S0, S1, S2, SC | 217 | 265 |",
            ].join("\n"),
        );
        expect(table).toContain(
            "Each session starts at the 30-minute planning constant. The worst case counts each fight at 10 minutes for each combatant. A random encounter adds",
        );
    });

    it("costs an encounter at the minutes its scenario note states", () => {
        const data = {
            scenes: [
                {
                    id: "SX",
                    role: "adventure",
                    obstacles: [
                        {
                            ref: "scenario-bearden",
                            kind: "encounter",
                            odds: [{ scene: "S1", prob: 50 }],
                        },
                    ],
                },
                { id: "S1", role: "middle", minutes: 60, combatants: 9 },
            ],
        };
        const withMinutes = (ref: any, type?: string) =>
            String(ref) === "scenario-bearden" ?
                { link: "[[scenario-bearden|]]", type: "scenario", minutes: 40 }
            :   resolve(ref, type);
        expect(
            byHeading(adventureViews(data, { resolve: withMinutes, gm: true }), "Time budget"),
        ).toContain("| 1 | S1 | 110 | 160 |");
        expect(byHeading(adventureViews(data, { gm: true }), "Time budget")).toContain(
            "| 1 | S1 | 98 | 135 |",
        );
    });

    it("follows the package's terms", () => {
        const table = byHeading(
            adventureViews(ADVENTURE, {
                resolve,
                gm: true,
                terms: {
                    overheadMinutes: 0,
                    minutesPerCombatant: 5,
                    plannedHeroes: 4,
                    encounterMinutes: 20,
                },
            }),
            "Time budget",
        );
        expect(table).toContain("| 1 | S0, S1, S2, SC | 187 | 210 |");
        expect(table).toContain("the 0-minute planning constant");
    });

    it("appears only when a scene states its minutes", () => {
        const views = adventureViews(
            {
                scenes: [
                    { id: "SX", role: "adventure" },
                    { id: "S1", role: "middle", combatants: 6 },
                ],
            },
            { gm: true },
        );
        expect(byHeading(views, "Time budget")).toBe("");
    });
});

describe("the Short on and Strong in lines", () => {
    const data = {
        party: { assumes: { social: 2, stealth: 1, lore: 0, combat: "many" } },
        scenes: [
            { id: "SX", role: "adventure" },
            { id: "S1", title: "The council", role: "middle", leans: ["social"] },
            { id: "SC", title: "The vault", role: "climax", leans: ["social", "stealth"] },
        ],
    };

    it("gives each assumed capability its thresholds and the scenes that lean on it", () => {
        const fit = byHeading(adventureViews(data, { gm: true }), "Party fit");
        expect(fit).toBe(
            [
                "**Short on social.** Fewer than 2 proficient characters. Leaned on in S1 · The council and SC · The vault.",
                "**Strong in social.** 4 or more proficient characters. Leaned on in S1 · The council and SC · The vault.",
                "**Short on stealth.** No proficient character. Leaned on in SC · The vault.",
                "**Strong in stealth.** 3 or more proficient characters. Leaned on in SC · The vault.",
            ].join("\n\n"),
        );
    });

    it("leaves a line the body writes itself to the body", () => {
        const body = "## Party fit\n\n**Short on Social.** Lend them a herald.\n";
        const fit = byHeading(adventureViews(data, { gm: true, body }), "Party fit");
        expect(fit).not.toContain("Short on social");
        expect(fit).toContain("**Strong in social.**");
        expect(fit).toContain("**Short on stealth.**");
    });

    it("prints no scene list for a capability no scene leans on", () => {
        const fit = byHeading(
            adventureViews(
                { party: { assumes: { travel: 1 } }, scenes: [{ id: "S1", role: "middle" }] },
                { gm: true },
            ),
            "Party fit",
        );
        expect(fit).toBe(
            "**Short on travel.** No proficient character.\n\n**Strong in travel.** 3 or more proficient characters.",
        );
    });

    it("sits before the obstacle table", () => {
        const fit = byHeading(
            adventureViews(
                { ...ADVENTURE, party: { assumes: { social: 1 } } },
                { resolve, gm: true },
            ),
            "Party fit",
        );
        expect(fit.indexOf("**Short on social.**")).toBeLessThan(fit.indexOf("| Scene |"));
    });
});

describe("a same-note #id in the views", () => {
    const body = [
        "## Revelations",
        "",
        "### R1 · The count was cut at the upper hall {#R1}",
        "",
        "The seal is lent here. [The seal]{#seal}",
        "",
        "# Secrets {.secret}",
        "",
        "[Hidden]{#C1}",
    ].join("\n");

    it("links the id when the body declares its anchor", () => {
        const views = adventureViews(ADVENTURE, { resolve, gm: true, body });
        expect(byCard(views, "S1")).toContain(
            "- **C2** toward [[#R1|R1]] · The count was cut at the upper hall: The tally is a third larger.",
        );
        expect(byCard(views, "S2")).toContain("- [[#seal|seal]] · The wardens' seal.");
        expect(byHeading(views, "Revelations")).toContain(
            "| [[#R1\\|R1]] · The count was cut at the upper hall | SC |",
        );
    });

    it("prints the id as text without a matching anchor, or with one in a secret section", () => {
        const views = adventureViews(ADVENTURE, { resolve, gm: true });
        expect(byCard(views, "S1")).toContain("- **C2** toward R1 · The count");
        const secret = adventureViews(
            {
                scenes: [
                    { id: "S1", role: "middle", rewards: [{ id: "C1", text: "A page" }] },
                    { id: "S2", role: "middle", prerequisites: [{ ref: "#C1" }] },
                ],
            },
            { gm: true, body },
        );
        expect(byCard(secret, "S2")).toContain("- C1 · A page.");
        expect(byCard(secret, "S2")).not.toContain("[[#C1");
    });
});

describe("the new views of an idea or an adventure scene alone", () => {
    it("generates nothing for an idea that states only its party", () => {
        expect(adventureViews({ party: { assumes: { social: 2 } } }, { gm: true })).toEqual([]);
        expect(
            adventureViews(
                { party: { assumes: { social: 2 } }, plannedSessions: 2 },
                {
                    gm: true,
                    body: "## Party fit\n\n[x]{#R1}",
                },
            ),
        ).toEqual([]);
    });

    it("gives an adventure scene alone no time budget and no anchor link", () => {
        const views = adventureViews(
            {
                plannedSessions: 1,
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        obstacles: [{ text: "Wolves", odds: [{ prob: 50 }] }],
                    },
                ],
            },
            { gm: true, body: "[x]{#R1}" },
        );
        expect(views).toEqual([]);
    });
});

describe("an untagged adventure's new views", () => {
    it("holds no GM view: no time budget, party-fit line or link", () => {
        const views = adventureViews(
            { ...ADVENTURE, party: { assumes: { social: 1 } } },
            { resolve, body: "### R1 · The count {#R1}" },
        );
        expect(views.map((one) => one.heading)).toEqual(["Player objectives"]);
        const all = views.map((one) => one.markdown).join("\n");
        for (const gm of ["Short on", "Strong in", "Likely minutes", "[[#R1"])
            expect(all).not.toContain(gm);
    });
});

describe("the views read the note's own body", () => {
    it("link an anchor the body declares and leave its authored party-fit line alone", async () => {
        const repo = fixture(0, "advbody");
        const content = repo.config.paths.content;
        const body = [
            "## Party fit",
            "",
            "**Strong in social.** Add a rival speaker.",
            "",
            "### R1 · The truth {#R1}",
            "",
            "### S1 · The council",
        ].join("\n");
        write(
            path.join(content, "gate.md"),
            note(
                {
                    type: "scenario",
                    subType: "adventure",
                    shortcode: "gate",
                    name: { full: "The Gate" },
                    description: "A gate.",
                    tags: ["gm"],
                    data: {
                        party: { assumes: { social: 1 } },
                        scenes: [
                            {
                                id: "SX",
                                role: "adventure",
                                objectives: [{ id: "R1", name: "The truth" }],
                            },
                            {
                                id: "S1",
                                title: "The council",
                                role: "middle",
                                leans: ["social"],
                                rewards: [{ id: "C1", ref: "#R1", text: "A torn page" }],
                            },
                        ],
                    },
                },
                body,
            ),
        );
        const records = indexRecordsFor({ config: repo.config });
        const file = noteFile(
            content,
            records.find((one: any) => one.shortcode === "gate"),
        );
        const generated = await generatedSectionsFor(undefined, records, content, {
            config: repo.config,
        });
        const views = generated.declared.get(file) ?? [];
        const all = views.map((one: any) => one.markdown).join("\n");
        expect(all).toContain("- **C1** toward [[#R1|R1]] · The truth: A torn page.");
        expect(all).toContain("**Short on social.** No proficient character.");
        expect(all).not.toContain("**Strong in social.**");
    });
});
