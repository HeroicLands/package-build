/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runContext, renderRuns, scanRuns } from "../engine/content-scripts.mjs";
import { buildConverterData } from "../engine/converter-data.mjs";
import {
    lexiconEntries,
    lexiconsFromRecords,
    serializeLexicon,
} from "../engine/encoding-lexicon.mjs";
import { scanVerse } from "../engine/content-verse.mjs";
import { metreFindings } from "../engine/verse-metre.mjs";
import { parseExtensionAttributes } from "../engine/extension-attributes.mjs";
import { encode, decode } from "../convert.mjs";
import { pinFontsFixture } from "./helpers/pinned-fonts";

// Both codepoints are characters the pinned Teng Chou fixture subset draws.
const frost = "\u{F100E}",
    emperor = "\u{F101F}";
const words = [
    {
        form: "chen",
        class: "n",
        sense: "emperor",
        gloss: "emperor",
        native: [{ enc: "jurttengchouenc", text: emperor }],
    },
    {
        form: "chen",
        class: "n",
        sense: "frost",
        gloss: "frost",
        native: [{ enc: "jurttengchouenc", text: frost }],
    },
];
const tongue = {
    type: "skill",
    subType: "language",
    shortcode: "jurthatlng",
    name: { full: "Jurthati" },
    address: { canonical: "demo-note-skill-jurthatlng" },
    data: { roman: "abcdefghijklmnopqrstuvwxyz", words },
};
const encoding = {
    type: "doc",
    subType: "reference",
    shortcode: "jurttengchouenc",
    name: { full: "Jurthati Teng Chou Encoding" },
    data: {
        language: "jurt",
        font: "teng-chou",
        mappings: {},
        rules: {
            normalization: "NFC",
            matching: "longest-first",
            roundTrip: "none",
            "word-spaces": "none",
        },
    },
};
const records = [tongue, encoding];
const metadataCache = fs.mkdtempSync(path.join(os.tmpdir(), "lexical-selection-"));
afterAll(() => fs.rmSync(metadataCache, { recursive: true, force: true }));
const config = {
    rootDir: process.cwd(),
    fonts: pinFontsFixture(metadataCache),
    paths: { metadataCache },
    contentPackage: "demo",
    languages: { jurt: { tag: "art-x-jurt", note: "skill-jurthatlng" } },
};

describe("sense selection through pinned font and content adapters", () => {
    it("renders the actual selected glyph and hides the marker in Roman display", () => {
        const ctx = runContext(config, records);
        expect(ctx.encodingFindings).toEqual([]);
        const source = "[[chen]{sense=frost}]{lang=jurt enc=jurttengchouenc}";
        const native = renderRuns(source, ctx);
        expect(native.errors).toEqual([]);
        expect(native.markdown).toContain(frost);
        expect(native.markdown).not.toContain("sense=");
        const roman = renderRuns("[[chen]{sense=frost}]{lang=jurt enc=default}", ctx);
        expect(roman.errors).toEqual([]);
        expect(roman.markdown).toContain("chen");
        expect(roman.markdown).not.toContain("sense=");
    });
    it("selects a marker carried on the language span itself", () => {
        const rendered = renderRuns(
            "[chen]{lang=jurt enc=jurttengchouenc sense=frost}",
            runContext(config, records),
        );
        expect(rendered.errors).toEqual([]);
        expect(rendered.markdown).toContain(frost);
    });
    it("locates each authored marker independently in repeated and nested content", () => {
        const source =
            "[[chen]{sense=wrong}]{lang=jurt enc=jurttengchouenc}\n\n😀 [[[chen]{.name}]{sense=absent}]{lang=jurt enc=jurttengchouenc}";
        const findings = scanRuns(source, runContext(config, records)).errors.filter((problem) =>
            problem.message.includes("sense="),
        );
        expect(findings).toMatchObject([
            { line: 1, column: source.split("\n")[0].indexOf("wrong") + 1 },
            { line: 3, column: [...source.split("\n")[2].split("absent")[0]].length + 1 },
        ]);
        expect(
            renderRuns(source, runContext(config, records)).errors.filter((problem) =>
                problem.message.includes("sense="),
            ),
        ).toEqual(findings);
    });
    it("keeps sense data through actual converter-data serialization and lexical listing", () => {
        const data = JSON.parse(JSON.stringify(buildConverterData(config, records)));
        const options = { enc: "jurttengchouenc" };
        expect(encode(data, "jurt", "[chen]{sense=frost}", options)).toMatchObject({
            text: frost,
            findings: [],
        });
        expect(decode(data, "jurt", frost, options).text).toBe("[chen]{sense=frost}");
        const listed = lexiconEntries(runContext(config, records), {
            lang: "jurt",
            enc: "jurttengchouenc",
        });
        expect(listed.entries).toMatchObject([
            { sense: "emperor", native: emperor },
            { sense: "frost", native: frost },
        ]);
    });
    it("passes a native verse's resolved default font into metre scope checks", () => {
        const metre = {
            type: "doc",
            subType: "reference",
            shortcode: "metres",
            data: { metres: [{ name: "single", kind: "accentual", beats: 1 }] },
        };
        const ctx = runContext(config, [...records, metre]);
        const source =
            "::: {.verse lang=jurt enc=jurttengchouenc scan=single}\n[chen]{sense=frost enc=jurttengchouenc font=teng-chou}/\n:::";
        const direct = metreFindings(
            scanVerse(source, { checkWorks: false }).blocks,
            source.split("\n"),
            {
                ...ctx,
                attributeColumns: (line, key) => {
                    const from = line.indexOf("{") + 1;
                    const parsed = parseExtensionAttributes(
                        line.slice(from, line.lastIndexOf("}")),
                        { positions: true },
                    );
                    return {
                        key: from + parsed.positions[key].key.start + 1,
                        value: from + parsed.positions[key].value.start + 1,
                    };
                },
            },
        );
        expect(direct).toEqual({ errors: [], warnings: [] });
        expect(scanRuns(source, ctx)).toMatchObject({ errors: [], warnings: [] });
        expect(renderRuns(source, ctx).errors).toEqual([]);
    });
    it("inherits both selected entries and shadows only the matching identity", () => {
        const daughter = {
            ...tongue,
            shortcode: "daughter",
            address: { canonical: "demo-note-skill-daughter" },
            data: { family: "skill-jurthatlng", words: [{ ...words[1], gloss: "daughter frost" }] },
        };
        const familyConfig = {
            contentPackage: "demo",
            languages: { daughter: { tag: "art-x-daughter", note: "skill-daughter" } },
        };
        const projected = serializeLexicon(
            lexiconsFromRecords([tongue, daughter], familyConfig).get("daughter"),
        );
        expect(projected.data.words).toHaveLength(2);
        expect(projected.data.words.map((word) => word.sense).sort()).toEqual(["emperor", "frost"]);
        expect(projected.data.words.find((word) => word.sense === "frost").gloss).toBe(
            "daughter frost",
        );
    });
});
