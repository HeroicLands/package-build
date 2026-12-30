// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import fs from "node:fs";
import YAML from "yaml";
import { describe, expect, it } from "vitest";
import { compileEncoding } from "../engine/encoding.mjs";
import { decodeWithLanguage, encodeWithLanguage } from "../engine/encoding-language.mjs";
import { SHARED_SOUNDS, STANDARD_CONTROLS } from "../engine/encoding-standard.mjs";

const raw = fs.readFileSync(
    new URL("./fixtures/sound-guides/Pronouncing_Thalorna.md", import.meta.url),
    "utf8",
);
const sounds = YAML.parse(raw.split("---")[1]).data.sounds.letters;
const ORDINAL = STANDARD_CONTROLS.ordinal;
const INDENT = "\u{E0104}";
const BASE_SIXTEEN = ["@", "#", "$", "%", "^", "&"];

/** Codes and mappings for every sound, the ten digits and the given extra numerals. */
function parts(numerals: string[]) {
    const codes: Record<string, string> = {};
    const mappings: Record<string, string> = {};
    sounds.forEach((row: any, index: number) => {
        codes[`S${index}`] = String.fromCodePoint(0xf0000 + index);
        codes[SHARED_SOUNDS[row.ipa].code] = SHARED_SOUNDS[row.ipa].invisible;
        mappings[row.letters[0]] = `S${index}`;
    });
    let next = 0xf1000;
    for (const digit of [..."0123456789", ...numerals]) {
        codes[`N${next}`] = String.fromCodePoint(next);
        mappings[digit] = `N${next++}`;
    }
    return { codes, mappings };
}

function compile({
    numerals = BASE_SIXTEEN,
    declared = BASE_SIXTEEN as unknown,
    edit = (_: { codes: Record<string, string>; mappings: Record<string, any> }) => {},
} = {}) {
    const { codes, mappings } = parts(numerals);
    edit({ codes, mappings });
    return compileEncoding(
        {
            language: "demo",
            font: "demo-font",
            mappings,
            rules: {
                normalization: "NFC",
                matching: "longest-first",
                roundTrip: "exact",
                ...(declared === null ? {} : { numerals: declared }),
            },
        },
        { codes, sounds, name: "demo-script" },
    );
}

const encode = (enc: any, text: string, options = {}) => {
    const result = encodeWithLanguage(enc, text, options);
    expect(result.findings).toEqual([]);
    return result.text;
};
const output = (enc: any, from: string) =>
    enc.sound.rows.find((row: string[]) => row[0] === from)[1];
const faultKey = (run: () => unknown) => {
    try {
        run();
    } catch (error: any) {
        return error.key;
    }
    return undefined;
};
const decode = (enc: any, text: string) => {
    const result = decodeWithLanguage(enc, text);
    expect(result.findings).toEqual([]);
    return result.text;
};

describe("extra numerals of an exact sound encoding", () => {
    it("writes each declared numeral as its own glyph and reads it back", () => {
        const enc = compile();
        const text = "gar @ #$ %^& 1@";
        const encoded = encode(enc, text);
        for (const numeral of BASE_SIXTEEN) expect(encoded).toContain(output(enc, numeral));
        expect(encoded).not.toContain(ORDINAL);
        expect(encoded).not.toContain(INDENT);
        expect(decode(enc, encoded)).toBe(text);
    });

    it("keeps the ordinal notation and the line-start row beside the numerals", () => {
        const enc = compile();
        const text = "^gar #6 @#/^^meqes ^&";
        const encoded = encode(enc, text, { marks: true });
        // The name notation reads #6 as an ordinal, and a lone # as thirteen.
        expect([...encoded].filter((char) => char === ORDINAL)).toHaveLength(1);
        // Carets that open a line, after a line row, indent it; a later caret is fourteen.
        expect([...encoded].filter((char) => char === INDENT)).toHaveLength(3);
        const fourteen = output(enc, "^");
        expect([...encoded].filter((char) => char === fourteen)).toHaveLength(1);
        expect(decode(enc, encoded)).toBe(text);
    });

    it("reads # before digits as a numeral where the name notation is not read", () => {
        const enc = compile();
        const encoded = encode(enc, "#6");
        expect(encoded).not.toContain(ORDINAL);
        expect(decode(enc, encoded)).toBe("#6");
    });

    it("refuses a numeral that is not declared under rules.numerals", () => {
        expect(() => compile({ declared: null })).toThrow(
            /Map only declared guide sounds, their capital forms, digits, numerals declared under rules\.numerals/,
        );
    });

    it("needs a mapping for every declared numeral", () => {
        expect(() => compile({ numerals: ["@"], declared: ["@", "#"] })).toThrow(
            /Missing form for the numeral #/,
        );
    });

    it("refuses a numeral list that is not distinct single characters", () => {
        expect(faultKey(() => compile({ declared: "@#$%^&" }))).toBe("rules.numerals");
        expect(faultKey(() => compile({ declared: [] }))).toBe("rules.numerals");
        expect(() => compile({ numerals: ["@"], declared: ["@", "@"] })).toThrow(/once each/);
        expect(() => compile({ numerals: ["10"], declared: ["10"] })).toThrow(/one character/);
    });

    it("refuses a letter, a digit, a hyphen or a standard punctuation mark as a numeral", () => {
        for (const numeral of ["x", "5", "-", "'", "⟦", ".", "/", "\\", "{"])
            expect(faultKey(() => compile({ numerals: [numeral], declared: [numeral] }))).toBe(
                "rules.numerals.0",
            );
    });

    it("keeps the distinct-output and invisible-character checks on numeral rows", () => {
        expect(() =>
            compile({
                edit: ({ mappings }) => {
                    mappings["&"] = mappings["@"];
                },
            }),
        ).toThrow(/Output duplicates mappings\.@/);
        expect(() =>
            compile({
                edit: ({ codes }) => {
                    const first = Object.values(SHARED_SOUNDS)[0] as any;
                    codes[`N${0xf1000 + 10}`] = first.invisible;
                },
            }),
        ).toThrow(/shared invisible character belongs only to its own sound/);
        expect(() =>
            compile({
                edit: ({ codes }) => {
                    codes[`N${0xf1000 + 10}`] = "\u{E0100}";
                },
            }),
        ).toThrow(/punctuation or structural controls/);
    });

    it("is refused on an encoding that is not an exact sound encoding", () => {
        expect(() =>
            compileEncoding(
                {
                    language: "demo",
                    font: "demo-font",
                    mappings: { "@": "TEN" },
                    rules: {
                        normalization: "NFC",
                        matching: "longest-first",
                        roundTrip: "none",
                        numerals: ["@"],
                    },
                },
                { codes: { TEN: "\u{F1000}" }, name: "demo-signs" },
            ),
        ).toThrow(/Only an exact sound encoding declares rules\.numerals/);
    });
});
