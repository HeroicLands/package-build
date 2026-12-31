// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import fs from "node:fs";
import YAML from "yaml";
import { describe, expect, it } from "vitest";
import {
    compileEncoding,
    compileRows,
    decodeText,
    encodeText,
    encodePieces,
} from "../engine/encoding.mjs";
import { decodeWithLanguage, encodeWithLanguage } from "../engine/encoding-language.mjs";
import { SHARED_SOUNDS, STANDARD_CONTROLS } from "../engine/encoding-standard.mjs";
import { romanTextProblems } from "../engine/roman-characters.mjs";
import { renderRuns, scanRuns } from "../engine/content-scripts.mjs";

const raw = fs.readFileSync(
    new URL("./fixtures/sound-guides/Pronouncing_Thalorna.md", import.meta.url),
    "utf8",
);
const sounds = YAML.parse(raw.split("---")[1]).data.sounds.letters;
const CAPITAL = STANDARD_CONTROLS.capital;
const ORDINAL = STANDARD_CONTROLS.ordinal;
const DIGITS = "0123456789";

/** An exact sound script with digits, and optional capital and ordinal forms. */
function script({ digits = DIGITS, capitals = [] as string[], ordinals = [] as string[] } = {}) {
    const codes: Record<string, string> = {};
    const mappings: Record<string, string> = {};
    sounds.forEach((row: any, index: number) => {
        codes[`S${index}`] = String.fromCodePoint(0xf0000 + index);
        codes[SHARED_SOUNDS[row.ipa].code] = SHARED_SOUNDS[row.ipa].invisible;
        mappings[row.letters[0]] = `S${index}`;
    });
    let next = 0xf1000;
    for (const digit of digits) {
        codes[`D${digit}`] = String.fromCodePoint(next++);
        mappings[digit] = `D${digit}`;
    }
    for (const capital of capitals) {
        codes[`C${capital}`] = String.fromCodePoint(next++);
        mappings[capital] = `C${capital}`;
    }
    for (const ordinal of ordinals) {
        codes[`O${ordinal}`] = String.fromCodePoint(next++);
        mappings[`#${ordinal}`] = `O${ordinal}`;
    }
    return compileEncoding(
        {
            language: "demo",
            font: "demo-font",
            mappings,
            rules: { normalization: "NFC", matching: "longest-first", roundTrip: "exact" },
        },
        { codes, sounds, name: "demo-script" },
    );
}
const encode = (enc: any, text: string, marks = true) => encodeWithLanguage(enc, text, { marks });
const roundTrip = (enc: any, text: string) => {
    const encoded = encode(enc, text);
    expect(encoded.findings).toEqual([]);
    const decoded = decodeWithLanguage(enc, encoded.text);
    expect(decoded.findings).toEqual([]);
    return { encoded: encoded.text, decoded: decoded.text };
};
const count = (text: string, char: string) => [...text].filter((one) => one === char).length;

describe("the shared capital and ordinal controls", () => {
    it("allocates the two markers beside the other shared controls", () => {
        expect(CAPITAL).toBe("\u{E014B}");
        expect(ORDINAL).toBe("\u{E014C}");
    });
});

describe("the capital marker", () => {
    it("precedes each capital of a name in a script with no capitals", () => {
        const enc = script();
        const { encoded, decoded } = roundTrip(enc, "Gar-Au");
        expect(count(encoded, CAPITAL)).toBe(2);
        expect(encoded.startsWith(CAPITAL)).toBe(true);
        expect(decoded).toBe("Gar-Au");
    });
    it("marks the capitals of a longer name and reads them back", () => {
        const enc = script();
        for (const name of ["Gar-Au Meqes", "Kau", "gar-Au", "Shau Gh'ar"]) {
            expect(roundTrip(enc, name).decoded).toBe(name);
        }
        expect(count(encode(enc, "Gar-Au Meqes").text, CAPITAL)).toBe(3);
    });
    it("carries one marker for each capital letter of a digraph", () => {
        const enc = script();
        const { encoded, decoded } = roundTrip(enc, "SHau");
        expect(count(encoded, CAPITAL)).toBe(2);
        expect(decoded).toBe("SHau");
        expect(roundTrip(enc, "Shau").decoded).toBe("Shau");
    });
    it("marks nothing in lowercase text and marks capitals outside a name span", () => {
        const enc = script();
        expect(encode(enc, "gar-au").text).not.toContain(CAPITAL);
        const plain = encode(enc, "Gar-Au", false);
        expect(count(plain.text, CAPITAL)).toBe(2);
        expect(plain.text).toBe(encode(enc, "Gar-Au").text);
        expect(decodeWithLanguage(enc, plain.text).text).toBe("Gar-Au");
    });
    it("needs no marker where the script has a capital of its own", () => {
        const enc = script({ capitals: ["G", "Au"] });
        const encoded = encode(enc, "Gar-Au");
        expect(encoded.findings).toEqual([]);
        expect(encoded.text).not.toContain(CAPITAL);
        expect(decodeWithLanguage(enc, encoded.text).text).toBe("Gar-Au");
        // A letter the script has no capital for still takes a marker.
        const mixed = encode(enc, "Meqes");
        expect(count(mixed.text, CAPITAL)).toBe(1);
        expect(decodeWithLanguage(enc, mixed.text).text).toBe("Meqes");
    });
    it("refuses a capital that does not begin its sound", () => {
        const enc = script();
        const result = encode(enc, "sHau");
        expect(result.findings).toEqual([
            expect.objectContaining({ rule: "encoding.capital-unwritable" }),
        ]);
    });
    it("is not read inside literal codage", () => {
        const enc = script();
        expect(roundTrip(enc, "Gar ⟦U+0041⟧").decoded).toContain("Gar ");
    });
    it("is an error to decode a marker with no letter after it", () => {
        const enc = script();
        const result = decodeWithLanguage(enc, CAPITAL);
        expect(result.findings).toEqual([
            expect.objectContaining({ rule: "encoding.writing-undecodable" }),
        ]);
        expect(() => decodeText(enc, ORDINAL + encodeText(enc, "k"))).toThrow(/ordinal marker/);
    });
});

describe("the ordinal marker", () => {
    it("is written before the number where the script has no ordinal form", () => {
        const enc = script();
        const { encoded, decoded } = roundTrip(enc, "gar-au meqes #6");
        expect(count(encoded, ORDINAL)).toBe(1);
        expect(decoded).toBe("gar-au meqes #6");
        const cardinal = encode(enc, "gar-au meqes 6");
        expect(cardinal.text).not.toContain(ORDINAL);
        expect(decodeWithLanguage(enc, cardinal.text).text).toBe("gar-au meqes 6");
        expect(cardinal.text).not.toBe(encoded);
    });
    it("covers every digit of a multi-digit number once", () => {
        const enc = script();
        const { encoded, decoded } = roundTrip(enc, "Gar-Au Meqes #12");
        expect(count(encoded, ORDINAL)).toBe(1);
        expect(decoded).toBe("Gar-Au Meqes #12");
    });
    it("uses the script's own ordinal form where a language supplies one", () => {
        const enc = script({ ordinals: ["6"] });
        const { encoded, decoded } = roundTrip(enc, "gar-au meqes #6");
        expect(encoded).not.toContain(ORDINAL);
        expect(decoded).toBe("gar-au meqes #6");
        const bare = encode(enc, "gar-au meqes 6");
        expect(bare.text).not.toBe(encoded);
        expect(decodeWithLanguage(enc, bare.text).text).toBe("gar-au meqes 6");
        // A number with no form of its own falls back to the marker.
        const other = roundTrip(enc, "meqes #7");
        expect(count(other.encoded, ORDINAL)).toBe(1);
        expect(other.decoded).toBe("meqes #7");
    });
    it("reports the language and number when no digit can be written", () => {
        const enc = script({ digits: "0123457" });
        const result = encode(enc, "meqes #6");
        expect(result.findings).toEqual([
            expect.objectContaining({
                rule: "encoding.ordinal-unwritable",
                message: expect.stringMatching(/`demo`.*number 6/),
            }),
        ]);
        expect(result.text).toBe("");
    });
    it("is plain characters where marks are not read", () => {
        const enc = script();
        const result = encode(enc, "meqes #6", false);
        expect(result.findings).toEqual([
            expect.objectContaining({ rule: "encoding.source-unencodable" }),
        ]);
    });
    it("is read only when a digit follows the number sign", () => {
        const enc = script();
        expect(encode(enc, "meqes # 6").findings).toEqual([
            expect.objectContaining({ rule: "encoding.source-unencodable" }),
        ]);
    });
    it("reaches the same pieces through encodePieces", () => {
        const enc = script();
        const pieces = encodePieces(enc, "#6", { marks: true });
        expect(pieces.map((piece: any) => piece.from)).toEqual(["#", "6"]);
        expect(pieces[0].to).toBe(ORDINAL);
    });
});

describe("the span pipeline", () => {
    const enc = script();
    const letters = [...enc.accepted].join("");
    const draws = new Set<number>([
        ...[...Object.values(SHARED_SOUNDS)].map((sound: any) => sound.invisible.codePointAt(0)),
        ...Array.from({ length: 60 }, (_, index) => 0xf0000 + index),
        ...Array.from({ length: 10 }, (_, index) => 0xf1000 + index),
        STANDARD_CONTROLS.capital.codePointAt(0)!,
        STANDARD_CONTROLS.ordinal.codePointAt(0)!,
    ]);
    const ctx = {
        encodings: new Map([["demo-script", enc]]),
        faces: new Map([
            [
                "demo-font",
                { slug: "demo-font", family: "Demo", class: "hl-demo", features: [], draws },
            ],
        ]),
        languages: { demo: { tag: "art-x-demo" } },
        romanInventories: new Map([
            ["demo", { language: "demo", characters: new Set(letters + DIGITS + "-") }],
        ]),
    };
    const mark = (text: string) => text.replaceAll(CAPITAL, "<C>").replaceAll(ORDINAL, "<O>");
    it("keeps the notation as written in a span with no encoding", () => {
        const source = "[gar-au meqes #6]{.name lang=demo}";
        expect(renderRuns(source, {}).markdown).toContain("[gar-au meqes #6]");
    });
    it("sets the notation of a language span in the script", () => {
        const source = "[Gar-Au #6]{lang=demo enc=demo-script font=demo-font}";
        const rendered = renderRuns(source, ctx);
        expect(rendered.errors).toEqual([]);
        expect(mark(rendered.markdown)).toContain("<C>");
        expect(mark(rendered.markdown)).toContain("<O>");
        expect(count(rendered.markdown, CAPITAL)).toBe(2);
    });
    it("leaves a wikilink label and a span with no language as plain characters", () => {
        const link = "[[doc-target|gar-au meqes #6]]";
        expect(renderRuns(link, ctx).markdown).toBe(link);
        const bare = "[Gar-Au #6]{enc=demo-script font=demo-font}";
        const result = scanRuns(bare, ctx);
        expect(result.errors.length).toBeGreaterThan(0);
    });
    describe("a capital in a language-tagged run", () => {
        const undeclared = (source: string) =>
            scanRuns(source, ctx).errors.filter(
                (error: any) => error.rule === "content.roman-character-undeclared",
            );
        it("passes in a span", () => {
            expect(undeclared("[Gar-Au]{lang=demo}")).toEqual([]);
        });
        it("passes in a wikilink label", () => {
            expect(undeclared("[[doc-target|Gar-Au]]{lang=demo}")).toEqual([]);
        });
        it("still reports a lower-case letter outside the character list in both", () => {
            const stray = [..."abcdefghijklmnopqrstuvwxyz"].find((char) => !letters.includes(char));
            expect(stray).toBeDefined();
            expect(undeclared(`[gar${stray}]{lang=demo}`)).toHaveLength(1);
            expect(undeclared(`[[doc-target|gar${stray}]]{lang=demo}`)).toHaveLength(1);
        });
    });
    it("does not flag the notation as undeclared Roman characters", () => {
        const inventory = { language: "demo", characters: new Set(letters + DIGITS + "-") };
        expect(romanTextProblems("Gar-Au #6", inventory, undefined, { marks: true })).toEqual([]);
        const outside = romanTextProblems("Gar-Au #6", inventory);
        expect(outside.map((problem) => problem.rule)).toEqual(
            expect.arrayContaining(["content.roman-character-undeclared"]),
        );
        expect(
            romanTextProblems("gar # 6", inventory, undefined, { marks: true }).length,
        ).toBeGreaterThan(0);
    });
});

describe("a lexicon's native writings", () => {
    const letters = compileRows({
        name: "letters",
        fonts: ["first"],
        accepts: ["a-z", "0-9"],
        separator: " ",
        rows: [
            ["a", "α"],
            ["b", "β"],
            ["6", "ϛ"],
        ],
    });
    const lexicon = {
        language: "test",
        data: {
            words: [
                {
                    form: "ab",
                    class: "n",
                    gloss: "a word",
                    native: [{ enc: "letters", text: "αχ" }],
                },
                { form: "6", class: "num", gloss: "six", native: [{ enc: "letters", text: "ϛ" }] },
            ],
        },
    };
    it("takes a capital marker before the writing of a name with a capital", () => {
        const result = encodeWithLanguage(letters, "Ab #6", { lexicon, marks: true });
        expect(result.findings).toEqual([]);
        expect(result.text).toBe(`${CAPITAL}αχ ${ORDINAL}ϛ`);
        expect(decodeWithLanguage(letters, result.text, { lexicon })).toMatchObject({
            text: "Ab #6",
            findings: [],
        });
    });
    it("still refuses a capital it cannot write where no marks are read", () => {
        const result = encodeWithLanguage(letters, "Ab", { lexicon });
        expect(result.findings).toEqual([
            expect.objectContaining({ rule: "encoding.capital-unwritable" }),
        ]);
    });
});
