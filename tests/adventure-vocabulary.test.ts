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
        const subject = note({
            goal: "Who?",
            shape: "hub",
            genres: ["mystery"],
            sessions: 2,
            overhead: 30,
            tone: ["tense"],
            themes: ["trust"],
            content: ["violence"],
            antagonists: ["being-rival", "affiliation-guild"],
            leads: ["scenario-next"],
            party: { size: "standard", archetypes: ["scout"], assumes: { social: 2, lore: 1 } },
            scenes: [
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
                },
            ],
            puzzles: [{ id: "P1", title: "Lock", at: "S1", session: 1, minutes: 10 }],
            areas: [{ id: "A1", title: "Hall" }],
            clock: [{ event: "Arrival", sign: "Noise" }],
            revelations: [
                { id: "R1", kind: "must", clues: [{ id: "C1", at: "S1", kind: "witness" }] },
            ],
        });
        expect(checkDataKeys(subject, fields)).toEqual([]);
        expect(findings(subject.fm.data).filter((f: any) => f.message.includes("`data."))).toEqual(
            [],
        );
        expect(checkDataKeys(note({}), fields)).toEqual([]);
    });
    it("warns at every new nested field while legacy siblings remain strict", () => {
        const result = checkDataKeys(
            note({
                party: { size: 3, assumes: { social: "many" } },
                scenes: [{ minutes: "many", typo: true }],
                revelations: [{ clues: [{ typo: true }] }],
            }),
            fields,
        );
        expect(
            result
                .filter((f: any) => f.message.includes("assumes"))
                .every((f: any) => f.severity === "warning"),
        ).toBe(true);
        expect(
            result
                .filter((f: any) => f.message.includes("scenes") || f.message.includes("clues"))
                .every((f: any) => f.severity === "warning"),
        ).toBe(true);
        expect(result.filter((f: any) => f.rule === "data-key.unknown")).toHaveLength(2);
        expect(
            findings({ party: { size: [3], assumes: { social: "many" } } }).some(
                (f: any) => f.severity === "error" && f.message.includes("party.size"),
            ),
        ).toBe(true);
    });
    it("warns for malformed or wrong-type new Addresses but keeps legacy references strict", () => {
        const result = findings({
            antagonists: ["place-north", "bad!"],
            leads: ["being-rival"],
            locations: ["being-rival"],
        });
        expect(
            result
                .filter(
                    (f: any) => f.message.includes("antagonists") || f.message.includes("leads"),
                )
                .every((f: any) => f.severity === "warning"),
        ).toBe(true);
        expect(
            result.some((f: any) => f.message.includes("locations") && f.severity === "error"),
        ).toBe(true);
    });
    it("shows the designed counts and legacy rows without structural machinery", () => {
        const result = rows({
            party: { size: "standard", archetypes: ["scout"], assumes: { social: 2, lore: 1 } },
            overhead: 30,
            scenes: [{ id: "S1" }],
            puzzles: [{ id: "P1" }],
            areas: [{ id: "A1" }],
            clock: [{ event: "x" }],
            revelations: [{ id: "R1" }],
        });
        expect(result).toContainEqual({
            label: "Designed for",
            kind: "list",
            value: ["social 2", "lore 1"],
        });
        expect(result.some((row: any) => row.label === "Party size")).toBe(true);
        expect(result.some((row: any) => row.label === "Written for")).toBe(true);
        expect(
            result.filter((row: any) =>
                ["Overhead", "Scenes", "Puzzles", "Areas", "Clock", "Revelations"].includes(
                    row.label,
                ),
            ),
        ).toEqual([]);
        expect(
            rows({ party: { size: "standard" } }).some((row: any) => row.label === "Designed for"),
        ).toBe(false);
    });
});
