/* SPDX-License-Identifier: GPL-3.0-or-later */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { collectContentIndex, serializeContentIndex } from "../engine/content-index.mjs";
import { ENGLISH_NAME_SUBTYPES, firstNonEnglishLetter } from "../engine/english-names.mjs";

const file = "assets/content/Cultures/Example.md";

/** A note's raw text from its frontmatter lines. */
const source = (...lines: string[]) => ["---", ...lines, "---", "", "Body.", ""].join("\n");

/** Lint a note written as raw frontmatter, keeping the findings about `data.english`. */
function lintEnglish(raw: string) {
    const fm = parse(raw.split("---")[1]);
    return lintNote({ file, type: fm.type, raw, fm, body: "Body." } as any, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    }).filter((finding: any) => /english/.test(finding.message));
}

/** A note of a type and subType carrying the given `data.english` lines. */
function people(type: string, subType: string, ...english: string[]) {
    return source(
        `type: ${type}`,
        `subType: ${subType}`,
        "shortcode: someclt",
        "name: { full: Example }",
        "data:",
        "    english:",
        ...english.map((line) => `        ${line}`),
    );
}

describe("data.english", () => {
    it("is accepted on exactly a culture, a folk and a polity", () => {
        expect(ENGLISH_NAME_SUBTYPES).toEqual({
            lore: ["culture", "folk"],
            affiliation: ["polity"],
        });
        for (const [type, subTypes] of Object.entries(ENGLISH_NAME_SUBTYPES))
            for (const subType of subTypes) {
                const raw = people(
                    type,
                    subType,
                    "demonym: Nordman",
                    "reading: NORD-mun",
                    "adjective: Nordic",
                    "plural: Nordmen",
                    "land: Nordheim",
                );
                expect(lintEnglish(raw), `${type}:${subType}`).toEqual([]);
            }
    });

    it("accepts spaces, hyphens and apostrophes in an English form", () => {
        const raw = people(
            "lore",
            "culture",
            "demonym: Gorge-folk",
            "reading: GORJ-fohk",
            "adjective: Canopy Forager",
            "land: O'Neill's Reach",
        );
        expect(lintEnglish(raw)).toEqual([]);
    });

    it("refuses a diacritic in the demonym, at the accented letter", () => {
        const raw = people("lore", "culture", "demonym: Vilérian", "reading: vih-LEER-ee-un");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                file,
                line: 8,
                column: 21,
                severity: "error",
                message: expect.stringMatching(
                    /^`data\.english\.demonym` "Vilérian" has "é": an English form is written in the letters A to Z/,
                ),
            }),
        ]);
    });

    it("refuses a diacritic in the plural, the adjective and the land", () => {
        const raw = people(
            "affiliation",
            "polity",
            "demonym: Vilerian",
            "reading: vih-LEER-ee-un",
            "adjective: Vilárian",
            "plural: Vilerïans",
            "land: Vilária",
        );
        const findings = lintEnglish(raw);
        expect(findings.map((f: any) => [f.line, f.message.split(" ")[0]])).toEqual([
            [10, "`data.english.adjective`"],
            [11, "`data.english.plural`"],
            [12, "`data.english.land`"],
        ]);
    });

    it("reads a decomposed accent and a letter outside A to Z as not English", () => {
        expect(firstNonEnglishLetter("Vilérian")).toBe("́");
        expect(firstNonEnglishLetter("Førland")).toBe("ø");
        expect(firstNonEnglishLetter("Aelwythan")).toBeUndefined();
    });

    it("leaves the reading free of the letter rule", () => {
        const raw = people("lore", "folk", "demonym: Senali", "reading: seh-NAH-lee (sɛˈnɑli)");
        expect(lintEnglish(raw)).toEqual([]);
    });

    it("requires the reading, at the english key", () => {
        const raw = people("lore", "culture", "demonym: Vylarian");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 7,
                column: 5,
                severity: "error",
                message: "`data.english` must state `reading` — string",
            }),
        ]);
    });

    it("requires the demonym", () => {
        const raw = people("lore", "culture", "reading: vy-LAIR-ee-un");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                message: "`data.english` must state `demonym` — string",
            }),
        ]);
    });

    it("refuses an unknown key, at that key", () => {
        const raw = people(
            "lore",
            "culture",
            "demonym: Vylarian",
            "reading: vy-LAIR-ee-un",
            "lands: Vylaria",
        );
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 10,
                column: 9,
                severity: "error",
                message: expect.stringContaining('"lands" is not a key of `data.english`'),
            }),
        ]);
    });

    it("refuses the key on a lore subType that is not a people", () => {
        const raw = people("lore", "law", "demonym: Vylarian", "reading: vy-LAIR-ee-un");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 7,
                column: 5,
                severity: "error",
                message:
                    "`data.english` is for a lore note of subType culture or folk, or an " +
                    "affiliation of subType polity; this note is lore of subType law",
            }),
        ]);
    });

    it("refuses the key on an affiliation that is not a polity", () => {
        const raw = people("affiliation", "guild", "demonym: Vylarian", "reading: vy-LAIR-ee-un");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                message: expect.stringMatching(/this note is affiliation of subType guild$/),
            }),
        ]);
    });

    it("refuses the key on a note type that does not declare it", () => {
        const raw = people("place", "region", "demonym: Vylarian", "reading: vy-LAIR-ee-un");
        const findings = lintEnglish(raw);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ line: 7, severity: "error" });
        expect(findings[0].message).toMatch(/english/);
    });
});

describe("data.english in the content index", () => {
    let tmp: string;

    beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), "english-names-"));
    });

    afterEach(() => {
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    it("carries the declared block on the note's record, as written", () => {
        const full = path.join(tmp, "Cultures", "Nordheim.md");
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(
            full,
            people(
                "lore",
                "culture",
                "demonym: Nordman",
                "reading: NORD-mun",
                "plural: Nordmen",
                "land: Nordheim",
            ),
        );
        const records = collectContentIndex(tmp, {
            contentPackage: "thalorna",
            skipDirectories: [],
        });
        const english = {
            demonym: "Nordman",
            land: "Nordheim",
            plural: "Nordmen",
            reading: "NORD-mun",
        };
        expect(records).toHaveLength(1);
        expect(records[0].data.english).toEqual(english);
        const [line] = serializeContentIndex(records).split("\n");
        expect(JSON.parse(line).data.english).toEqual(english);
    });
});
