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
import { ENGLISH_NAME_SUBTYPES, englishFormProblem } from "../engine/english-names.mjs";
import { noteInfobox } from "../engine/infobox.mjs";

const file = "assets/content/Cultures/Example.md";

/** A note's raw text from its frontmatter lines. */
const source = (...lines: string[]) => ["---", ...lines, "---", "", "Body.", ""].join("\n");

/** Lint a note written as raw frontmatter, keeping the findings about `data.english`. */
function lintEnglish(raw: string) {
    const fm = parse(raw.split("---")[1]);
    return lintNote({ file, type: fm.type, raw, fm, body: "Body." } as any, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    }).filter(
        (finding: any) => /english/.test(finding.message) && finding.rule !== "english.retired-key",
    );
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
    it("is accepted on exactly a culture, folk, polity, region and settlement", () => {
        expect(ENGLISH_NAME_SUBTYPES).toEqual({
            lore: ["culture", "folk"],
            affiliation: ["polity"],
            place: ["region", "settlement"],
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
        expect(englishFormProblem("Vile\u0301rian")).toEqual({
            char: "\u0301",
            index: 4,
            problem:
                'has the combining mark U+0301 on "e": an English form is written in the ' +
                "letters A to Z, with no diacritic",
        });
        expect(englishFormProblem("Førland")?.char).toBe("ø");
        expect(englishFormProblem("Aelwythan")).toBeUndefined();
        expect(englishFormProblem("O’Neill‐Reach")).toBeUndefined();
    });

    it("refuses a digit, a newline, a tab and a symbol as not a letter, space, hyphen or apostrophe", () => {
        for (const [value, shown] of [
            ["Clan 7", '"7"'],
            ["Nord\nman", "U+000A"],
            ["Nord\tman", "U+0009"],
            ["Nord*man", '"*"'],
        ])
            expect(englishFormProblem(value)?.problem, value).toBe(
                `has ${shown}: an English form holds only the letters A to Z, spaces, ` +
                    "hyphens and apostrophes",
            );
    });

    it("asks for a straight or curly apostrophe in place of a modifier-letter one", () => {
        expect(englishFormProblem("Ki\u02BCichchik")?.problem).toBe(
            "has U+02BC: write the apostrophe as ' or ’",
        );
        expect(englishFormProblem("Ki\u02BBichchik")?.problem).toBe(
            "has U+02BB: write the apostrophe as ' or ’",
        );
    });

    it("requires a form to begin with a capital letter and end with a letter", () => {
        expect(englishFormProblem("-folk")?.problem).toBe(
            "does not begin with a letter: an English form begins with a capital letter",
        );
        expect(englishFormProblem("'Nordman")?.char).toBe("'");
        expect(englishFormProblem(" Nordman")).toEqual(
            expect.objectContaining({ char: " ", index: 0 }),
        );
        expect(englishFormProblem("nordman")?.problem).toBe(
            "begins with a lowercase letter: an English name begins with a capital",
        );
        expect(englishFormProblem("Nordman ")).toEqual({
            char: " ",
            index: 7,
            problem: "does not end with a letter: an English form does",
        });
        expect(englishFormProblem("Gorge-")?.char).toBe("-");
        expect(englishFormProblem("-")?.problem).toBe(
            "does not begin with a letter: an English form begins with a capital letter",
        );
        expect(englishFormProblem("--")?.char).toBe("-");
    });

    it("refuses two spaces in a row", () => {
        expect(englishFormProblem("Canopy  Forager")).toEqual({
            char: " ",
            index: 7,
            problem: "has two spaces in a row: an English form separates its words with one",
        });
    });

    it("refuses a hyphen or apostrophe next to another separator", () => {
        expect(englishFormProblem("Gorge--folk")).toEqual({
            char: "-",
            index: 6,
            problem:
                'has "-" after "-": an English form puts one space, hyphen or apostrophe ' +
                "between letters",
        });
        expect(englishFormProblem("Gorge- folk")?.index).toBe(6);
        expect(englishFormProblem("Gorge -folk")?.index).toBe(6);
        expect(englishFormProblem("Shell-'Bead")?.char).toBe("'");
    });

    it("reports a trailing space at its own column, past an earlier space", () => {
        const raw = people("lore", "culture", 'demonym: "Canopy Forager "', "reading: KAN-uh-pee");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 8,
                column: 33,
                message: expect.stringContaining("does not end with a letter"),
            }),
        ]);
    });

    it("reports a lone combining mark at its column, named by code point", () => {
        const raw = people("lore", "culture", "demonym: Vile\u0301rian", "reading: vih-LEER-ee-un");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 8,
                column: 22,
                message: expect.stringContaining('has the combining mark U+0301 on "e"'),
            }),
        ]);
    });
    it("holds the reading to the letters A to Z, in either case", () => {
        expect(englishFormProblem("vy-LAIR-ee-un", { reading: true })).toBeUndefined();
        expect(englishFormProblem("NORD-mun", { reading: true })).toBeUndefined();
        expect(englishFormProblem("-mun", { reading: true })?.problem).toBe(
            "does not begin with a letter: a reading begins with a letter",
        );
        expect(englishFormProblem("NORD--mun", { reading: true })?.index).toBe(5);
    });

    it("refuses a diacritic in the reading, at the accented letter", () => {
        const raw = people("lore", "culture", "demonym: Nordman", "reading: nórd-mun");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 9,
                column: 19,
                severity: "error",
                message:
                    '`data.english.reading` "nórd-mun" has "ó": a reading is written in the ' +
                    "letters A to Z, with no diacritic",
            }),
        ]);
    });

    it("refuses an empty optional form at its key, as empty rather than missing", () => {
        const raw = people(
            "lore",
            "culture",
            "demonym: Nordman",
            "reading: NORD-mun",
            'plural: ""',
        );
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 10,
                column: 9,
                severity: "error",
                message: "`data.english.plural` is empty: leave the key out",
            }),
        ]);
    });

    it("refuses an empty demonym at its key, as empty rather than missing", () => {
        const raw = people("lore", "culture", 'demonym: ""', "reading: NORD-mun");
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 8,
                column: 9,
                severity: "error",
                message: "`data.english.demonym` is empty: leave the key out",
            }),
        ]);
    });

    it("accepts an explicitly blank reading without accepting a blank demonym", () => {
        expect(lintEnglish(people("lore", "culture", "demonym: Nordman", 'reading: ""'))).toEqual(
            [],
        );
        expect(lintEnglish(people("lore", "culture", 'demonym: ""', 'reading: ""'))).toEqual([
            expect.objectContaining({
                rule: "frontmatter.english-name-empty",
                message: "`data.english.demonym` is empty: leave the key out",
            }),
        ]);
    });

    it("refuses a whitespace-only reading", () => {
        expect(lintEnglish(people("lore", "culture", "demonym: Nordman", 'reading: "  "'))).toEqual(
            [
                expect.objectContaining({
                    rule: "frontmatter.english-name-empty",
                    message:
                        "`data.english.reading` is empty: leave the key out, or state the form",
                }),
            ],
        );
    });

    it("accepts either optional reading or legacy forms alone", () => {
        expect(lintEnglish(people("lore", "culture", "reading: NORD-mun"))).toEqual([]);
        expect(lintEnglish(people("lore", "culture", "demonym: Nordman"))).toEqual([]);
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
                    "`data.english` is for a lore note of subType culture or folk, an " +
                    "affiliation of subType polity, or a place of subType region or settlement; " +
                    "this note is lore of subType law",
            }),
        ]);
    });

    it("refuses an empty key on a note that may state it, as not a map", () => {
        expect(lintEnglish(people("lore", "culture"))).toEqual([
            expect.objectContaining({
                line: 7,
                column: 5,
                severity: "error",
                message: expect.stringMatching(
                    /^`data\.english` should be a nonempty map .* has no value$/,
                ),
            }),
        ]);
    });

    it("refuses an empty key on a note that may not state it", () => {
        const raw = source(
            "type: lore",
            "subType: law",
            "shortcode: somelaw",
            "name: { full: Example }",
            "data:",
            "    english:",
        );
        expect(lintEnglish(raw)).toEqual([
            expect.objectContaining({
                line: 7,
                column: 5,
                severity: "error",
                message: expect.stringMatching(/this note is lore of subType law$/),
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

    it.each(["world", "district", "site", "structure", "feature", "route", "celestial"])(
        "refuses an English block on a place of subtype %s",
        (subType) => {
            expect(
                lintEnglish(people("place", subType, "demonym: Nordman", "reading: NORD-mun")),
            ).toEqual([
                expect.objectContaining({
                    rule: "frontmatter.english-name-subtype",
                    line: 7,
                    column: 5,
                    severity: "error",
                    message: expect.stringContaining(`this note is place of subType ${subType}`),
                }),
            ]);
        },
    );

    it.each(["region", "settlement"])("checks the English block on a %s", (subType) => {
        expect(lintEnglish(people("place", subType, "demonym: Nordman"))).toEqual([]);
        expect(
            lintEnglish(people("place", subType, "demonym: Vilérian", "reading: vih-LEER-ee-un")),
        ).toEqual([expect.objectContaining({ rule: "frontmatter.english-name-form", line: 8 })]);
        expect(
            lintEnglish(
                people(
                    "place",
                    subType,
                    "demonym: Nordman",
                    "reading: NORD-mun",
                    "lands: Nordheim",
                ),
            ),
        ).toEqual([
            expect.objectContaining({
                message: expect.stringContaining('"lands" is not a key of `data.english`'),
            }),
        ]);
    });

    it("refuses the key on a note type that does not declare it", () => {
        const raw = people("doc", "reference", "demonym: Vylarian", "reading: vy-LAIR-ee-un");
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

    it.each([
        ["lore", "culture"],
        ["place", "region"],
        ["place", "settlement"],
    ])("carries the declared block on a %s %s record, as written", (type, subType) => {
        const full = path.join(tmp, "Cultures", "Nordheim.md");
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(
            full,
            people(
                type,
                subType,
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

describe("closed data fields", () => {
    it.each([
        ["affiliation", "polity"],
        ["place", "region"],
        ["place", "settlement"],
    ])("rejects an unrecognized field on %s %s", (type, subType) => {
        for (const value of ["Vilerian", "null", '""']) {
            const raw = people(
                type,
                subType,
                "demonym: Vilerian",
                "reading: vil-AIR-ee-un",
            ).replace("data:\n", `data:\n    demonym: ${value}\n`);
            const fm = parse(raw.split("---")[1]);
            const findings = lintNote({ file, type, raw, fm, body: "Body." } as any, {
                schemas: NOTE_SCHEMAS,
                vocabulary: NOTE_VOCABULARY,
            });
            expect(
                findings.filter((finding: any) => finding.rule === "frontmatter.data-key"),
            ).toEqual([expect.objectContaining({ message: expect.stringContaining('"demonym"') })]);
            expect(
                findings.filter((finding: any) => finding.rule === "frontmatter.english-name-form"),
            ).toEqual([]);
        }
    });
});

describe("data.english in the infobox", () => {
    it.each([
        ["lore", "culture"],
        ["place", "region"],
        ["place", "settlement"],
    ])("labels each row as English on a %s %s", (type, subType) => {
        const box = noteInfobox({
            type,
            subType,
            shortcode: "khazrynclt",
            name: { full: "Khazryn" },
            data: {
                english: {
                    demonym: "Tellumi",
                    reading: "teh-LOO-mee",
                    adjective: "Tellumic",
                    plural: "Tellumis",
                    land: "Tellum",
                },
            },
        });
        const rows = box.sections.flatMap((section: any) => section.rows ?? []);
        expect(rows.map((row: any) => [row.label, row.value])).toEqual([
            ["Name", "Khazryn"],
            ["English demonym", "Tellumi"],
            ["English reading", "teh-LOO-mee"],
            ["English adjective", "Tellumic"],
            ["English plural", "Tellumis"],
            ["English name of the land", "Tellum"],
        ]);
    });
});

it("warns at each retired form while keeping reading and name.en", () => {
    const raw = people(
        "lore",
        "culture",
        "demonym: Nordman",
        "reading: NORD-mun",
        "plural: Nordmen",
        "adjective: Nordic",
        "land: Nordheim",
    ).replace("name: { full: Example }", "name: { full: Example, en: [Nordman] }");
    const fm = parse(raw.split("---")[1]);
    const findings = lintNote({ file, type: fm.type, raw, fm, body: "Body." } as any, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    });
    const warnings = findings.filter((finding: any) => finding.rule === "english.retired-key");
    expect(warnings).toEqual([
        expect.objectContaining({
            severity: "warning",
            line: 8,
            message: "`data.english.demonym` is deprecated; state the demonym in `name.demonym`",
        }),
        expect.objectContaining({
            severity: "warning",
            line: 11,
            message: "`data.english.adjective` is deprecated; delete the key",
        }),
        expect.objectContaining({
            severity: "warning",
            line: 10,
            message: "`data.english.plural` is deprecated; delete the key",
        }),
        expect.objectContaining({
            severity: "warning",
            line: 12,
            message:
                "`data.english.land` is deprecated; delete the key; the land's name is its own note's name",
        }),
    ]);
    expect(findings.filter((finding: any) => finding.severity === "error")).toEqual([]);
    const readingOnly = people("lore", "culture", "reading: NORD-mun").replace(
        "name: { full: Example }",
        "name: { full: Example, en: [Nordman] }",
    );
    const readingFm = parse(readingOnly.split("---")[1]);
    expect(
        lintNote(
            { file, type: readingFm.type, raw: readingOnly, fm: readingFm, body: "Body." } as any,
            { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY },
        ),
    ).toEqual([]);
});

it("refuses an empty English name map", () => {
    const raw = people("lore", "culture", "reading: NORD-mun").replace(
        "english:\n        reading: NORD-mun",
        "english: {}",
    );
    const fm = parse(raw.split("---")[1]);
    const findings = lintNote({ file, type: fm.type, raw, fm, body: "Body." } as any, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    });
    expect(findings).toEqual(
        expect.arrayContaining([
            expect.objectContaining({
                rule: "frontmatter.english-name-missing",
                severity: "error",
            }),
        ]),
    );
});
