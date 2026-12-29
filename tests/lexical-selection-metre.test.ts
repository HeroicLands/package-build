/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { scanVerse } from "../engine/content-verse.mjs";
import { runContext, scanRuns, renderRuns } from "../engine/content-scripts.mjs";
import { lineBeats, metreFindings, LexicalSelectionError } from "../engine/verse-metre.mjs";
import { parseExtensionAttributes } from "../engine/extension-attributes.mjs";

const language = {
    type: "skill",
    subType: "language",
    shortcode: "jurt",
    name: { full: "Jurthati" },
    data: {
        roman: "abcdefghijklmnopqrstuvwxyz",
        words: [
            { form: "chen", class: "n", sense: "emperor", gloss: "emperor" },
            { form: "chen", class: "part", sense: "frost", gloss: "frost" },
        ],
    },
};
const metre = {
    type: "doc",
    subType: "reference",
    shortcode: "metres",
    data: { metres: [{ name: "single", beats: 1, kind: "accentual" }] },
};
const config = {
    contentPackage: "demo",
    languages: { jurt: { tag: "art-x-jurt", note: "skill-jurt" } },
};
const ctx = runContext(config, [language, metre]);
const book = ctx.metreBooks.get("jurt");
const attributes = (line: string, key: string) => {
    const start = line.indexOf("{") + 1;
    const parsed = parseExtensionAttributes(line.slice(start, line.lastIndexOf("}")), {
        positions: true,
    });
    return {
        key: start + parsed.positions[key].key.start + 1,
        value: start + parsed.positions[key].value.start + 1,
    };
};
const scan = (source: string) =>
    metreFindings(scanVerse(source, { checkWorks: false }).blocks, source.split("\n"), {
        ...ctx,
        attributeColumns: attributes,
    });
const poem = (line: string, extra = "") =>
    `::: {.verse lang=jurt scan=single ${extra}}\n${line}/\n:::`;
const located = (source: string, marker: string, from = 0) => {
    const offset = source.indexOf(marker, from),
        preceding = source.slice(0, offset);
    return {
        line: preceding.split("\n").length,
        column: [...preceding.slice(preceding.lastIndexOf("\n") + 1)].length + 1,
    };
};

describe("strict selected-sense metre adapters", () => {
    it.each([
        "[chen]{sense=frost lang=other}",
        "[[chen]{sense=frost}]{lang=other}",
        "[chen]{sense=frost enc=other}",
        "[chen]{sense=frost enc=other-default}",
        "[chen]{sense=frost font=other}",
        "[chen]{sense=frost sense=emperor}",
        "[chen]{sense=}",
        "[chen]{sense=Frost}",
        "[[chen]{lang=other}]{sense=frost}",
        "[[chen]{.emph .emph}]{sense=frost}",
    ])("refuses raw selection context and grammar: %s", (source) => {
        expect(() => lineBeats(source, book)).toThrow(LexicalSelectionError);
        expect(() => lineBeats(source, book)).toThrow(/sense/);
    });
    it("keeps name/emphasis text and the chosen class with matching authoritative scopes", () => {
        expect(lineBeats("[[chen]{.name}]{sense=emperor lang=jurt}", book)).toEqual({
            min: 1,
            max: 1,
        });
        expect(lineBeats("[[chen]{.emph}]{sense=frost lang=art-x-jurt}", book)).toEqual({
            min: 0,
            max: 0,
        });
        expect(lineBeats("chen", book)).toEqual({ min: 0, max: 1 });
        expect(
            lineBeats("[chen]{sense=frost enc=jurttengchouenc font=teng-chou}", book, undefined, {
                enc: "demo-note-doc-jurttengchouenc",
                font: "teng-chou",
            }),
        ).toEqual({ min: 0, max: 0 });
    });
    it.each([
        "lang=other",
        "enc=other",
        "font=other",
        "sense=emperor",
        ".emph .emph",
        'title="x"title="y"',
    ])("retains token grammar and scope refusal for %s", (invalid) => {
        const source = poem(
            `😀 [[chen]{.name}]{sense=frost ${invalid}}`,
            "enc=jurttengchouenc font=teng-chou",
        );
        const result = scan(source);
        expect(result.warnings).toEqual([]);
        expect(result.errors).toEqual([
            expect.objectContaining({
                ...located(source, "frost"),
                message: expect.stringContaining("sense"),
            }),
        ]);
    });
    it("keeps matching scopes and presentation valid in token scanning", () => {
        const source = poem(
            "[[chen]{.name}]{sense=emperor lang=art-x-jurt enc=jurttengchouenc font=teng-chou} [[chen]{.emph}]{sense=frost}",
            "enc=jurttengchouenc font=teng-chou",
        );
        expect(scan(source)).toEqual({ errors: [], warnings: [] });
    });
    it("maps repeated nested markers through CRLF, indentation and typed verse boundaries", () => {
        const source = [
            "::: {.verse lang=jurt scan=single}",
            "..😀🌨 [chen]{sense=emperor} [[chen]{.name}]{sense=absent}/",
            "..😀🌨 [chen]{sense=frost sense=emperor}/",
            ":::",
        ].join("\r\n");
        const absent = located(source, "absent"),
            duplicate = located(source, "frost");
        const direct = scan(source).errors;
        expect(direct).toEqual([
            expect.objectContaining({
                ...absent,
                message: expect.stringContaining("sense=absent"),
            }),
            expect.objectContaining({
                ...duplicate,
                message: expect.stringContaining("sense is written twice"),
            }),
        ]);
        for (const result of [scanRuns(source, ctx), renderRuns(source, ctx)]) {
            const markers = result.errors.filter((finding) =>
                finding.message.includes("sense=absent"),
            );
            expect(markers.length).toBeGreaterThan(0);
            for (const marker of markers) expect(marker).toMatchObject(absent);
        }
    });
    it("retains original UTF-16 marker offsets in raw metre errors", () => {
        const source = "😀 [chen]{sense=emperor}\n😀 [[chen]{.name}]{sense=frost lang=other}";
        try {
            lineBeats(source, book);
            throw new Error("the invalid selector is accepted");
        } catch (error) {
            expect(error).toBeInstanceOf(LexicalSelectionError);
            expect(error.sourceOffset).toBe(source.indexOf("frost"));
        }
    });
});
