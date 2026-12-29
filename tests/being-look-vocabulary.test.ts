/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { formatDiagnostic } from "../engine/diagnostics.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import * as vocabularyModule from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

/**
 * A being's gender, frame and appearance take their words from one closed
 * vocabulary. What `appearance.extra_features` admits is `being-appearance.test.ts`'s.
 *
 * The fields are named here and their words read from the declaration, so a
 * word added to the vocabulary is covered without an edit. Every assertion
 * goes through the frontmatter lint, the check an author meets.
 */
const CLOSED_FIELDS = [
    "gender",
    "frame",
    "appearance.eye_color",
    "appearance.hair_color",
    "appearance.skin_color",
    "appearance.complexion",
    "appearance.hair_texture",
    "appearance.hair_style",
    "appearance.facial_hair",
    "appearance.face_shape",
    "appearance.ears",
    "appearance.nose",
    "appearance.brow",
    "appearance.mouth",
] as const;

const { NOTE_VOCABULARY } = vocabularyModule;
const LOOK = ((vocabularyModule as Record<string, unknown>).BEING_LOOK_VOCABULARY ?? {}) as Record<
    string,
    ReadonlyArray<{ value: string; label: string; describe: string }>
>;

const file = "assets/content/Beings/Someone.md";

/** The frontmatter lines a field's value takes, below `data:`. */
function fieldLines(field: string, value: unknown): string[] {
    const [head, leaf] = field.split(".");
    const scalar = (v: unknown) => (typeof v === "string" ? JSON.stringify(v) : String(v));
    const rendered =
        Array.isArray(value) ?
            [`${leaf ?? head}:`, ...value.map((entry) => `    - ${scalar(entry)}`)]
        :   [`${leaf ?? head}: ${scalar(value)}`];
    if (!leaf) return rendered.map((line) => `    ${line}`);
    return ["    appearance:", ...rendered.map((line) => `        ${line}`)];
}

/** A creature stating one field, written as an author would. */
function being(field: string, value: unknown) {
    const lines = [
        "---",
        "shortcode: someone",
        'name: { full: "Someone" }',
        "type: being",
        "subType: creature",
        "data:",
        ...fieldLines(field, value),
        "---",
        "",
        "Someone stands in the road and looks at the travellers as they pass by the inn door.",
        "",
    ];
    const raw = lines.join("\n");
    const fm = YAML.parse(raw.split("---\n")[1]);
    return { file, raw, type: "being", fm };
}

/** The findings that name one field. */
function findingsOn(field: string, value: unknown) {
    const label = `data.${field}`;
    return lintNote(being(field, value), {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    } as any).filter((finding: { message: string }) => finding.message.includes(label));
}

/** The 1-based line and column of the `index`-th value line of a field. */
function valueAt(note: { raw: string }, field: string, index?: number) {
    const leaf = field.split(".").at(-1) as string;
    const lines = note.raw.split("\n");
    const keyLine = lines.findIndex((line) => line.trimStart().startsWith(`${leaf}:`));
    if (index === undefined) {
        const column = lines[keyLine].indexOf(`${leaf}:`) + `${leaf}: `.length + 1;
        return { line: keyLine + 1, column };
    }
    const line = keyLine + 1 + index;
    return { line: line + 1, column: lines[line].indexOf("- ") + 3 };
}

describe("a being's visible gill count", () => {
    it("accepts zero and a count per side and refuses invalid counts", () => {
        for (const count of [0, 3]) expect(findingsOn("appearance.gill_slits", count)).toEqual([]);
        for (const count of [-1, 1.5, "several"])
            expect(findingsOn("appearance.gill_slits", count).length).toBeGreaterThan(0);
    });
});

describe("a being's look takes its words from a closed vocabulary", () => {
    it("declares a described word list for every closed field", () => {
        expect(Object.keys(LOOK).sort()).toEqual([...CLOSED_FIELDS].sort());
        for (const field of CLOSED_FIELDS) {
            const words = LOOK[field] ?? [];
            expect(words.length, field).toBeGreaterThan(0);
            for (const word of words) {
                expect(word.value, field).toMatch(/^[a-z]+(?:_[a-z]+)*$/);
                expect(word.label.trim(), `${field} ${word.value}`).toBeTruthy();
                expect(word.describe.trim(), `${field} ${word.value}`).toBeTruthy();
            }
        }
    });

    for (const field of CLOSED_FIELDS) {
        // A complexion is a list, so each word is written as a list of one.
        const listed = field === "appearance.complexion";
        const as = (word: string) => (listed ? [word] : word);
        describe(`data.${field}`, () => {
            it("accepts every word of its vocabulary", () => {
                for (const { value } of LOOK[field] ?? []) {
                    expect(findingsOn(field, as(value)), value).toEqual([]);
                }
            });

            it("refuses a word outside it, naming every allowed word", () => {
                const note = being(field, as("turquoise"));
                const findings = findingsOn(field, as("turquoise"));
                expect(findings).toHaveLength(1);
                const at = valueAt(note, field, listed ? 0 : undefined);
                expect(formatDiagnostic(findings[0])).toMatch(
                    new RegExp(`^${file}:${at.line}:${at.column}: error: `),
                );
                expect(findings[0].message).toContain('"turquoise"');
                for (const { value } of LOOK[field] ?? []) {
                    expect(findings[0].message).toContain(`\`${value}\``);
                }
            });

            it("refuses an empty value, which is no word", () => {
                expect(findingsOn(field, as(""))).toHaveLength(1);
            });

            it("refuses a near-miss spelling of a word", () => {
                const first = LOOK[field]?.[0]?.value ?? "word";
                const spelt = first.toUpperCase();
                const findings = findingsOn(field, as(spelt));
                expect(findings).toHaveLength(1);
                expect(findings[0].message).toContain(JSON.stringify(spelt));
            });
        });
    }

    it("reads a complexion list word by word, refusing the stray at its own entry", () => {
        const words = (LOOK["appearance.complexion"] ?? []).map(({ value }) => value);
        expect(findingsOn("appearance.complexion", words)).toEqual([]);

        const value = [words[0] ?? "clear", "attractive"];
        const note = being("appearance.complexion", value);
        const findings = findingsOn("appearance.complexion", value);
        expect(findings).toHaveLength(1);
        const at = valueAt(note, "appearance.complexion", 1);
        expect(formatDiagnostic(findings[0])).toMatch(
            new RegExp(`^${file}:${at.line}:${at.column}: error: `),
        );
        expect(findings[0].message).toContain("data.appearance.complexion[1]");
        expect(findings[0].message).toContain('"attractive"');
    });

    it("accepts the owner's added words", () => {
        const added: Array<[string, string]> = [
            ["appearance.skin_color", "dark"],
            ["appearance.skin_color", "swarthy"],
            ["appearance.hair_color", "strawberry_blond"],
            ["appearance.eye_color", "black"],
            ["appearance.eye_color", "red"],
            ["appearance.eye_color", "gold"],
            ["appearance.eye_color", "yellow"],
            ["appearance.eye_color", "white"],
            ["appearance.eye_color", "silver"],
            ["appearance.eye_color", "pink"],
            ["appearance.hair_color", "light_brown"],
        ];
        for (const [field, value] of added) {
            expect(
                (LOOK[field] ?? []).some((word) => word.value === value),
                `${field} ${value}`,
            ).toBe(true);
            expect(findingsOn(field, value), `${field} ${value}`).toEqual([]);
        }
    });

    it("declares hair tied back and hair pinned up as hair styles", () => {
        const words = (LOOK["appearance.hair_style"] ?? []).map(({ value }) => value);
        expect(words).toContain("tied_back");
        expect(words).toContain("pinned_up");
        for (const value of ["tied_back", "pinned_up"]) {
            expect(findingsOn("appearance.hair_style", value), value).toEqual([]);
        }
        for (const value of ["tied-back", "tiedback", "pinned"]) {
            expect(findingsOn("appearance.hair_style", value), value).toHaveLength(1);
        }
    });

    it("accepts gray and grey for eyes and hair", () => {
        for (const field of ["appearance.eye_color", "appearance.hair_color"]) {
            expect(findingsOn(field, "grey"), field).toEqual([]);
            expect(findingsOn(field, "gray"), field).toEqual([]);
        }
        for (const value of [
            "greying_auburn",
            "greying_black",
            "greying_blonde",
            "greying_brown",
            "greying_chestnut",
            "greying_dark_blonde",
            "greying_dark_brown",
            "greying_light_brown",
            "greying_red",
            "greying_strawberry_blond",
        ]) {
            expect(findingsOn("appearance.hair_color", value), value).toEqual([]);
            expect(
                findingsOn("appearance.hair_color", value.replace("greying_", "graying_")),
                value,
            ).toEqual([]);
        }
    });

    it("displays American labels for both spellings", () => {
        for (const field of ["appearance.eye_color", "appearance.hair_color"]) {
            const gray = LOOK[field].find((word) => word.value === "grey");
            expect(gray?.label, field).toBe("Gray");
            expect(findingsOn(field, "grey"), field).toEqual([]);
            expect(findingsOn(field, "gray"), field).toEqual([]);
        }
        for (const word of LOOK["appearance.hair_color"].filter((word) =>
            word.value.startsWith("greying_"),
        )) {
            expect(word.label).toMatch(/^Graying /);
            expect(findingsOn("appearance.hair_color", word.value)).toEqual([]);
        }
    });

    it("gives every hair colour but grey, silver and white a greying form", () => {
        const words = LOOK["appearance.hair_color"] ?? [];
        const values = new Set(words.map((word) => word.value));
        const bases = words.filter(
            (word) =>
                !word.value.startsWith("greying_") &&
                !word.value.startsWith("graying_") &&
                !["gray", "grey", "silver", "white"].includes(word.value),
        );
        expect(bases.length).toBeGreaterThan(0);
        for (const base of bases) {
            const greying = words.find((word) => word.value === `greying_${base.value}`);
            expect(values.has(`greying_${base.value}`), base.value).toBe(true);
            expect(greying?.label, base.value).toBe(`Graying ${base.label}`);
            expect(greying?.describe, base.value).toBe(
                `${base.label} still dominant, gray coming in.`,
            );
            const graying = words.find((word) => word.value === `graying_${base.value}`);
            expect(graying?.label, base.value).toBe(greying?.label);
            expect(graying?.describe, base.value).toBe(greying?.describe);
        }
    });

    it("admits a physical mark among the extra features", () => {
        const features = [
            "a burn scar across the left hand",
            "a missing finger",
            "Walks with a limp",
        ];
        expect(findingsOn("appearance.extra_features", features)).toEqual([]);
    });
});
