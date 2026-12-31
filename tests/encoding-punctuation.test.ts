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
const DOT = "·";

/** Codes and mappings for every sound, the ten digits and the given extra characters. */
function parts(extra: string[]) {
    const codes: Record<string, string> = {};
    const mappings: Record<string, string> = {};
    sounds.forEach((row: any, index: number) => {
        codes[`S${index}`] = String.fromCodePoint(0xf0000 + index);
        codes[SHARED_SOUNDS[row.ipa].code] = SHARED_SOUNDS[row.ipa].invisible;
        mappings[row.letters[0]] = `S${index}`;
    });
    let next = 0xf1000;
    for (const character of [..."0123456789", ...extra]) {
        codes[`N${next}`] = String.fromCodePoint(next);
        mappings[character] = `N${next++}`;
    }
    return { codes, mappings };
}

function compile({
    mapped = [DOT],
    declared = [DOT] as unknown,
    numerals = undefined as unknown,
    edit = (_: { codes: Record<string, string>; mappings: Record<string, any> }) => {},
    roundTrip = "exact",
} = {}) {
    const { codes, mappings } = parts(mapped);
    edit({ codes, mappings });
    return compileEncoding(
        {
            language: "demo",
            font: "demo-font",
            mappings,
            rules: {
                normalization: "NFC",
                matching: "longest-first",
                roundTrip,
                ...(declared === null ? {} : { punctuation: declared }),
                ...(numerals === undefined ? {} : { numerals }),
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
const decode = (enc: any, text: string) => {
    const result = decodeWithLanguage(enc, text);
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

describe("extra punctuation of an exact sound encoding", () => {
    it("writes a declared mark as its glyph and reads it back", () => {
        const enc = compile();
        const text = "razel nazu qu· gar· meqes";
        const encoded = encode(enc, text);
        const glyph = output(enc, DOT);
        expect([...encoded].filter((char) => char === glyph)).toHaveLength(2);
        expect(decode(enc, encoded)).toBe(text);
    });

    it("writes the mark at the end of a verse line", () => {
        const enc = compile();
        const text = "razel nazu qu·\nwanel telu·\n";
        const encoded = encode(enc, text, { verse: true });
        expect([...encoded].filter((char) => char === output(enc, DOT))).toHaveLength(2);
        // Decoding writes each verse line end as the line mark.
        expect(decode(enc, encoded)).toBe("razel nazu qu·/wanel telu·/");
    });

    it("keeps the ordinal notation and the line-start row beside a declared mark", () => {
        const enc = compile({ mapped: ["#", "^"], declared: ["#", "^"] });
        const text = "^gar #6 meqes ^#";
        const encoded = encode(enc, text, { marks: true });
        expect([...encoded].filter((char) => char === ORDINAL)).toHaveLength(1);
        expect([...encoded].filter((char) => char === INDENT)).toHaveLength(1);
        expect(decode(enc, encoded)).toBe(text);
    });

    it("accepts punctuation beside numerals", () => {
        const enc = compile({ mapped: [DOT, "@"], declared: [DOT], numerals: ["@"] });
        const text = "gar @· meqes";
        expect(decode(enc, encode(enc, text))).toBe(text);
    });

    it("refuses a character listed both as a numeral and as punctuation", () => {
        expect(faultKey(() => compile({ declared: [DOT], numerals: [DOT] }))).toBe(
            "rules.punctuation.0",
        );
    });

    it("refuses a mark that is not declared under rules.punctuation", () => {
        expect(() => compile({ declared: null })).toThrow(
            /punctuation declared under rules\.punctuation/,
        );
    });

    it("needs a mapping for every declared mark", () => {
        expect(() => compile({ declared: [DOT, "|"] })).toThrow(
            /Missing form for the punctuation mark \|/,
        );
    });

    it("refuses a punctuation list that is not distinct single characters", () => {
        expect(faultKey(() => compile({ declared: DOT }))).toBe("rules.punctuation");
        expect(faultKey(() => compile({ declared: [] }))).toBe("rules.punctuation");
        expect(() => compile({ declared: [DOT, DOT] })).toThrow(/once each/);
        expect(() => compile({ mapped: ["··"], declared: ["··"] })).toThrow(/one character/);
    });

    it("refuses a letter, a digit, a hyphen or a standard punctuation mark", () => {
        for (const mark of ["x", "5", "-", "'", "⟦", ".", "/", "\\", "{", "?"])
            expect(faultKey(() => compile({ mapped: [mark], declared: [mark] }))).toBe(
                "rules.punctuation.0",
            );
    });

    it("keeps the distinct-output and control checks on punctuation rows", () => {
        expect(() =>
            compile({
                edit: ({ mappings }) => {
                    mappings[DOT] = mappings["0"];
                },
            }),
        ).toThrow(/Output duplicates mappings\.0/);
        expect(() =>
            compile({
                edit: ({ codes }) => {
                    codes[`N${0xf1000 + 10}`] = "\u{E010D}";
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
                    mappings: { [DOT]: "VERSE" },
                    rules: {
                        normalization: "NFC",
                        matching: "longest-first",
                        roundTrip: "none",
                        punctuation: [DOT],
                    },
                },
                { codes: { VERSE: "\u{F1000}" }, name: "demo-signs" },
            ),
        ).toThrow(/Only an exact sound encoding declares rules\.punctuation/);
    });
});
