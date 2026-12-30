/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { compileEncoding, encodeText } from "./helpers/encoding-row-note.js";
import { encodeWithLanguage, decodeWithLanguage } from "../engine/encoding-language.mjs";
import { writingsOf } from "../engine/language-writings.mjs";
import { plainRomanRun, romanInput } from "../engine/roman-run.mjs";
import { plainRomanVerse } from "../engine/roman-verse.mjs";
import { scanSpans } from "../engine/content-spans.mjs";
import { lexicalDerivedForms } from "../engine/lexical-selection.mjs";
import { lineBeats, metreBooksFromRecords, nucleiOf } from "../engine/verse-metre.mjs";
import { encode, decode, checkRoman } from "../convert.mjs";

const name = "demo-note-doc-jurttengchouenc";
// Teng Chou font codes CHEN and CHWEN name these actual characters.
const codes = { CHEN: "\u{F101F}", CHWEN: "\u{F100E}" };
const data = {
    language: "jurt",
    font: "teng-chou",
    mappings: {},
    rules: {
        normalization: "NFC",
        matching: "longest-first",
        roundTrip: "none",
        "word-spaces": "none",
    },
};
const words = [
    {
        form: "chen",
        class: "n",
        sense: "emperor",
        gloss: "emperor",
        native: [{ enc: name, text: codes.CHEN }],
    },
    {
        form: "chen",
        class: "n",
        sense: "frost",
        gloss: "frost",
        native: [{ enc: name, text: codes.CHWEN }],
    },
];
const lexicon = { language: "jurt", data: { words } };
const encoding = () => compileEncoding(data, { name, codes });
const converter = () =>
    JSON.parse(
        JSON.stringify({
            format: 2,
            contentPackage: "demo",
            encodings: { [name]: { data, codes } },
            languages: { jurt: { name: "Jurthati", lexicon } },
        }),
    );

describe("declared lexical sense selection", () => {
    it("chooses actual distinct natives and retains the selector through canonical round trips", () => {
        const enc = encoding();
        for (const [sense, native] of [
            ["emperor", codes.CHEN],
            ["frost", codes.CHWEN],
        ]) {
            const source = `[chen]{sense=${sense}}`;
            expect(encodeWithLanguage(enc, source, { lexicon })).toMatchObject({
                text: native,
                findings: [],
            });
            const decoded = decodeWithLanguage(enc, native, { lexicon });
            expect(decoded).toEqual({ text: source, findings: [] });
            expect(encodeWithLanguage(enc, decoded.text, { lexicon }).text).toBe(native);
        }
        expect(encodeWithLanguage(enc, "chen", { lexicon }).findings[0].message).toContain(
            "ambiguous",
        );
        expect(encodeWithLanguage(enc, "[chen]{sense=absent}", { lexicon })).toMatchObject({
            text: "",
            findings: [{ offset: 13, message: expect.stringContaining("sense") }],
        });
    });
    it("keeps literal normalization, unspaced boundaries and punctuation", () => {
        const enc = encoding();
        const literal = encodeText(enc, "⟦CHWEN⟧");
        expect(decodeWithLanguage(enc, literal, { lexicon }).text).toBe("⟦CHWEN⟧");
        const source = "[chen]{sense=emperor} [chen]{sense=frost}.";
        const encoded = encodeWithLanguage(enc, source, { lexicon });
        expect(encoded.findings).toEqual([]);
        expect(decodeWithLanguage(enc, encoded.text, { lexicon }).text).toBe(source);
    });
    it("keeps genuine aliases explicit by complete selected identity", () => {
        const aliases = {
            language: "jurt",
            data: {
                words: words.map((word) => ({
                    ...word,
                    native: [{ enc: name, text: codes.CHEN }],
                })),
            },
        };
        expect(decodeWithLanguage(encoding(), codes.CHEN, { lexicon: aliases }).text).toBe(
            "[[chen]{sense=emperor} | [chen]{sense=frost}]",
        );
        expect(encodeWithLanguage(encoding(), "chen", { lexicon: aliases }).findings).toEqual([]);
    });
    it("does not confuse same-marker class collisions with agreement on native text", () => {
        const collision = {
            language: "jurt",
            data: { words: [words[0], { ...words[0], class: "part" }] },
        };
        expect(
            encodeWithLanguage(encoding(), "[chen]{sense=emperor}", { lexicon: collision })
                .findings[0].message,
        ).toContain("more than one");
        expect(encodeWithLanguage(encoding(), "chen", { lexicon: collision }).findings).toEqual([]);
    });
    it.each([
        "[chen]{sense=}",
        "[chen]{sense=Frost}",
        "[chen]{sense=frost sense=emperor}",
        "[[chen]{sense=frost}]{sense=frost}",
        "[chen chen]{sense=frost}",
        "[che]{sense=frost}n",
        "[chen\nchen]{sense=frost}",
        "[⟦CHWEN⟧]{sense=frost}",
        "[[chen]{lang=other}]{sense=frost}",
        "[chen]{sense=frost lang=other}",
    ])("refuses invalid selection %s without bare fallback", (source) => {
        expect(encodeWithLanguage(encoding(), source, { lexicon })).toMatchObject({
            text: "",
            findings: expect.arrayContaining([
                expect.objectContaining({ message: expect.stringContaining("sense") }),
            ]),
        });
    });
    it.each(["[**chen**]{sense=frost}", "*[chen]{sense=frost}*", "[[chen]{.name}]{sense=frost}"])(
        "keeps presentation outside the lexical form: %s",
        (source) => {
            expect(encodeWithLanguage(encoding(), source, { lexicon }).findings).toEqual([]);
            expect(romanInput(source).text.replace(/[{}]/g, "")).toBe("chen");
        },
    );
    it("preserves variant, NFC, folded, derived and multiword entry association", () => {
        const data = {
            words: [
                { ...words[0], variants: ["chén"], plural: "chena" },
                { ...words[1], variants: ["chén"], plural: "chena" },
                { ...words[1], form: "chen chen", sense: "phrase" },
            ],
            grammar: { native: [{ ending: "plural", enc: name, text: codes.CHEN }] },
        };
        const writing = writingsOf(data, name, undefined);
        for (const form of ["chen", "che\u0301n", "CHÉN"])
            expect(writing.word(form, "frost")).toMatchObject({
                text: codes.CHWEN,
                selected: { sense: "frost" },
            });
        expect(writing.word("chena", "frost")).toMatchObject({ text: codes.CHWEN + codes.CHEN });
        expect(writing.word("chena", "missing")).toHaveProperty("selectionError");
        expect(
            decodeWithLanguage(encoding(), codes.CHWEN + codes.CHEN, {
                lexicon: { language: "jurt", data },
            }).text,
        ).toBe("[chena]{sense=frost}");
        expect(
            encodeWithLanguage(encoding(), "[chen chen]{sense=phrase}", {
                lexicon: { language: "jurt", data },
            }),
        ).toMatchObject({ text: codes.CHWEN, findings: [] });
    });
    it("locates repeated and nested markers after supplementary characters", () => {
        const source = "⟦CHEN⟧ [chen]{sense=frost}\n😀 [[chen]{.emph}]{sense=absent}";
        const projection = romanInput(source);
        expect(projection.text).toBe("⟦CHEN⟧ chen\n😀 chen");
        const result = encodeWithLanguage(encoding(), source, { lexicon });
        const problem = result.findings.find((finding) => finding.message.includes("sense"));
        expect(problem).toMatchObject({
            offset: source.indexOf("absent"),
            line: 2,
            column: [...source.split("\n")[1].split("absent")[0]].length + 1,
        });
    });
    it("projects presentation and names with stable logical ranges and authored marker origins", () => {
        const source = "[[chen]{.emph}]{sense=frost .name}";
        const projection = plainRomanRun(source, { spans: scanSpans(source).spans });
        expect(projection.text).toBe("{chen}");
        expect(projection.selections).toMatchObject([
            { from: 1, to: 5, sense: "frost", sourceOffset: source.indexOf("frost") },
        ]);
        const verseSource = "[chen]{sense=frost}/..[chen]{sense=emperor}//";
        const verse = plainRomanVerse(verseSource, { spans: scanSpans(verseSource).spans });
        expect(verse.selections.map(({ from, to }) => verse.text.slice(from, to))).toEqual([
            "chen",
            "chen",
        ]);
        expect(verse.boundaries.map(({ kind }) => kind)).toEqual(["line", "stanza"]);
    });
    it("shares serialized lexicons and raw markup through the pure converter", () => {
        const payload = converter();
        const source = "[chen]{sense=frost}";
        expect(encode(payload, "jurt", source, { enc: name })).toMatchObject({
            text: codes.CHWEN,
            findings: [],
        });
        expect(decode(payload, "jurt", codes.CHWEN, { enc: name }).text).toBe(source);
        expect(checkRoman(payload, "jurt", source, { enc: name }).findings).toEqual([]);
    });
    it("keeps same-class selections identical in nuclei and beats", () => {
        const records = [
            { type: "skill", subType: "language", shortcode: "jurt", data: { words } },
        ];
        const book = metreBooksFromRecords(records, {
            contentPackage: "demo",
            languages: { jurt: { tag: "art-x-jurt", note: "skill-jurt" } },
        }).get("jurt");
        for (const sense of ["emperor", "frost"]) {
            const source = `[chen]{sense=${sense}}`;
            expect(nucleiOf(romanInput(source).text)).toEqual(nucleiOf("chen"));
            expect(lineBeats(source, book)).toEqual(lineBeats("chen", book));
        }
    });
    it("writes a selected entry with no native through alphabetic rows, as an unselected word", () => {
        const enc = compileEncoding(
            { ...data, mappings: { ch: "CHEN", e: "CHEN", n: "CHEN" } },
            { name, codes },
        );
        const missing = {
            language: "jurt",
            data: { words: [{ form: "chen", class: "n", sense: "frost" }] },
        };
        const unselected = encodeWithLanguage(enc, "chen", { lexicon: missing });
        expect(unselected.findings).toEqual([]);
        expect(unselected.text).not.toBe("");
        expect(encodeWithLanguage(enc, "[chen]{sense=frost}", { lexicon: missing })).toMatchObject({
            text: unselected.text,
            findings: [],
        });
    });
    it("counts visible nuclei and the selected entry's existing word class", () => {
        const records = [
            {
                type: "skill",
                subType: "language",
                shortcode: "jurt",
                address: { canonical: "demo-note-skill-jurt" },
                data: { words: [words[0], { ...words[1], class: "part" }] },
            },
        ];
        const book = metreBooksFromRecords(records, {
            contentPackage: "demo",
            languages: { jurt: { tag: "art-x-jurt", note: "skill-jurt" } },
        }).get("jurt");
        expect(lineBeats("chen", book)).toEqual({ min: 0, max: 1 });
        expect(lineBeats("[chen]{sense=emperor}", book)).toEqual({ min: 1, max: 1 });
        expect(lineBeats("[chen]{sense=frost}", book)).toEqual({ min: 0, max: 0 });
    });
});

describe("unmarked lexical behavior", () => {
    const unmarked = {
        words: [
            {
                form: "read",
                class: "n",
                variants: ["shared"],
                native: [{ enc: name, text: codes.CHEN }],
            },
            {
                form: "run",
                class: "part",
                variants: ["shared"],
                native: [{ enc: name, text: codes.CHWEN }],
            },
        ],
    };
    it("keeps unselected raw input literal in lexical and bare converter APIs", () => {
        const enc = compileEncoding(
            { ...data, mappings: { r: "CHEN", e: "CHEN", a: "CHEN", d: "CHEN" } },
            { name, codes },
        );
        const source = "[read]{.name}";
        expect(
            encodeWithLanguage(enc, source, { lexicon: { language: "jurt", data: unmarked } })
                .findings.length,
        ).toBeGreaterThan(0);
        const payload = converter();
        delete payload.languages.jurt.lexicon;
        expect(encode(payload, "jurt", source, { enc: name }).findings.length).toBeGreaterThan(0);
    });
    it("lists each derived spelling once and keeps its first declared metre class", () => {
        expect(lexicalDerivedForms(unmarked).map(({ form, word }) => [form, word.form])).toEqual([
            ["shared", "read"],
        ]);
        const book = metreBooksFromRecords(
            [{ type: "skill", subType: "language", shortcode: "sample", data: unmarked }],
            {
                contentPackage: "demo",
                languages: { sample: { tag: "art-x-sample", note: "skill-sample" } },
            },
        ).get("sample");
        expect(lineBeats("shared", book)).toEqual({ min: 1, max: 1 });
    });
    it("resolves stated variants without inventing native plural or verb writings from them", () => {
        const grammar = {
            plural: [{ ending: "", becomes: "s" }],
            verbs: { persons: { I: "ing", you: "", heShe: "", we: "", youAll: "", they: "" } },
            native: [
                { ending: "plural", enc: name, text: codes.CHWEN },
                { ending: "I", enc: name, text: codes.CHWEN },
            ],
        };
        const nouns = writingsOf({ ...unmarked, grammar }, name, undefined);
        expect(nouns.word("shared")).toHaveProperty("ambiguous");
        expect(nouns.word("reads")).toMatchObject({ text: codes.CHEN + codes.CHWEN });
        expect(nouns.word("shareds")).toEqual({ missing: true });
        const verbs = writingsOf(
            { grammar, words: [{ ...unmarked.words[0], class: "v" }] },
            name,
            undefined,
        );
        expect(verbs.word("reading")).toMatchObject({ text: codes.CHEN + codes.CHWEN });
        expect(verbs.word("shareding")).toEqual({ missing: true });
    });
});
