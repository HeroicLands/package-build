// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import YAML from "yaml";
import {
    compileEncoding,
    decodeText,
    encodeText,
    EncodingError,
    verseEnd,
} from "../engine/encoding.mjs";
import * as rowNote from "./helpers/encoding-row-note.js";
import { decodeWithLanguage, encodeWithLanguage } from "../engine/encoding-language.mjs";
import { encodingsFromRecords } from "../engine/encoding-notes.mjs";
import { renderRuns, scanRuns } from "../engine/content-scripts.mjs";
import { STANDARD_CONTROLS } from "../engine/encoding-standard.mjs";
import { template, codes as soundCodes, sounds } from "./helpers/encoding-note.js";

const line = "\u{E010C}",
    stanza = "\u{E010D}",
    canto = "\u{E010E}";
const SUN = "\u{F0400}",
    MOON = "\u{F0401}",
    SINGLE = "\u{F0452}",
    DOUBLE = "\u{F0453}";
const codes = { SUN, MOON, SINGLE_DIVIDER: SINGLE, DOUBLE_DIVIDER: DOUBLE };
const rules = { normalization: "NFC", matching: "longest-first", roundTrip: "none" };
const both = { stanza: "SINGLE_DIVIDER", canto: "DOUBLE_DIVIDER" };
const compile = (
    marks?: Record<string, unknown>,
    mappings: Record<string, unknown> = { sun: "SUN", moon: "MOON" },
    extra: Record<string, string> = {},
) =>
    compileEncoding(
        {
            language: "vedy",
            font: "signs",
            mappings,
            rules: { ...rules, ...(marks ? { "verse-marks": marks } : {}) },
        },
        { codes: { ...codes, ...extra }, name: "signs" },
    );
const refusal = (run: () => unknown) => {
    try {
        run();
    } catch (error) {
        expect(error).toBeInstanceOf(EncodingError);
        return error as any;
    }
    throw new Error("The encoding was accepted");
};

// A rendering context that writes the language `vedy` with the encoding.
const verseContext = (enc: ReturnType<typeof compile>) => ({
    languages: { vedy: { tag: "art-x-vedy" } },
    romanInventories: new Map([["vedy", { language: "vedy", characters: new Set("sunmo") }]]),
    faces: new Map([
        [
            "signs",
            {
                slug: "signs",
                family: "Signs",
                class: "hl-signs",
                draws: new Set([SUN, MOON, SINGLE, DOUBLE].map((c) => c.codePointAt(0))),
            },
        ],
    ]),
    encodings: new Map([["signs", enc]]),
});
const count = (text: string, part: string) => text.split(part).length - 1;

// A stanza end, then a canto written alone on its line, inside one passage.
const poem = "sun moon\n\nmoon\n\n***\nsun";

describe("verse marks in an encoding note", () => {
    it("writes bare controls when the note states no verse marks", () => {
        const enc = compile();
        expect(enc.verseMarks).toEqual({});
        expect(verseEnd(enc, "stanza")).toBe(stanza);
        expect(verseEnd(enc, "canto")).toBe(canto);
        expect(encodeText(enc, poem, { verse: true })).toBe(
            `${SUN} ${MOON}${stanza}${MOON}${stanza}${canto}${SUN}`,
        );
    });

    it("writes the stanza glyph immediately before a stanza control no canto follows", () => {
        const enc = compile({ stanza: "SINGLE_DIVIDER" });
        expect(verseEnd(enc, "stanza")).toBe(SINGLE + stanza);
        expect(verseEnd(enc, "canto")).toBe(canto);
        expect(encodeText(enc, poem, { verse: true })).toBe(
            `${SUN} ${MOON}${SINGLE}${stanza}${MOON}${stanza}${canto}${SUN}`,
        );
    });

    it("writes the canto glyph immediately before each canto control", () => {
        const enc = compile({ canto: "DOUBLE_DIVIDER" });
        expect(verseEnd(enc, "stanza")).toBe(stanza);
        expect(verseEnd(enc, "canto")).toBe(DOUBLE + canto);
        expect(encodeText(enc, poem, { verse: true })).toBe(
            `${SUN} ${MOON}${stanza}${MOON}${stanza}${DOUBLE}${canto}${SUN}`,
        );
    });

    it("draws only the double divider at a canto end and keeps the verse line mark", () => {
        const enc = compile(both);
        expect(encodeText(enc, "sun\nmoon\n\nsun\n\n***\n\nmoon", { verse: true })).toBe(
            `${SUN}${line}${MOON}${SINGLE}${stanza}${SUN}${stanza}${DOUBLE}${canto}${MOON}`,
        );
        expect(encodeWithLanguage(enc, poem, { verse: true })).toMatchObject({
            text: `${SUN} ${MOON}${SINGLE}${stanza}${MOON}${stanza}${DOUBLE}${canto}${SUN}`,
            findings: [],
        });
    });

    it.each([
        ["a stanza end", "sun\n\nmoon", `${SUN}${SINGLE}${stanza}${MOON}`],
        ["a canto end", "***\nsun", `${DOUBLE}${canto}${SUN}`],
        [
            "a canto after a stanza end",
            "sun\n\n***\nmoon",
            `${SUN}${stanza}${DOUBLE}${canto}${MOON}`,
        ],
        [
            "a canto at the start, then a stanza end",
            "***\nsun\n\nmoon",
            `${DOUBLE}${canto}${SUN}${SINGLE}${stanza}${MOON}`,
        ],
    ])("round trips %s with one mark drawn", (_label, source, native) => {
        const enc = compile(both);
        expect(encodeText(enc, source, { verse: true })).toBe(native);
        expect(decodeText(enc, native)).toBe(source);
        expect(decodeWithLanguage(enc, native)).toEqual({ text: source, findings: [] });
        const plain = compile();
        expect(decodeText(plain, encodeText(plain, source, { verse: true }))).toBe(source);
    });

    it.each([
        [
            "two canto lines with a blank line between",
            "sun\n\n***\n\n***\nmoon",
            `${SUN}${stanza}${DOUBLE}${canto}${canto}${MOON}`,
        ],
        ["two canto lines at the start", "***\n***\nsun", `${DOUBLE}${canto}${canto}${SUN}`],
    ])("draws one canto mark for %s", (_label, source, native) => {
        const enc = compile(both),
            plain = compile();
        expect(encodeText(enc, source, { verse: true })).toBe(native);
        expect(decodeText(enc, native)).toBe(
            decodeText(plain, encodeText(plain, source, { verse: true })),
        );
        expect(count(native, DOUBLE)).toBe(1);
    });

    it("round trips two canto lines at the start", () => {
        const enc = compile(both);
        const source = "***\n***\nsun";
        expect(decodeText(enc, encodeText(enc, source, { verse: true }))).toBe(source);
    });

    it("decodes a run of adjacent boundaries to the Roman text the unmarked encoding gives", () => {
        const enc = compile(both),
            plain = compile();
        for (const [marked, bare] of [
            [`${SUN}${SINGLE}${stanza}${stanza}${MOON}`, `${SUN}${stanza}${stanza}${MOON}`],
            [`${SUN}${stanza}${DOUBLE}${canto}${MOON}`, `${SUN}${stanza}${canto}${MOON}`],
            [`${SUN}${DOUBLE}${canto}${stanza}${MOON}`, `${SUN}${canto}${stanza}${MOON}`],
            [
                `${SUN}${stanza}${stanza}${DOUBLE}${canto}${stanza}${MOON}`,
                `${SUN}${stanza}${stanza}${canto}${stanza}${MOON}`,
            ],
        ])
            expect(decodeText(enc, marked)).toBe(decodeText(plain, bare));
    });

    it("writes the bare canto control for a prose canto line", () => {
        const enc = compile(both),
            plain = compile();
        const source = "sun\n***\nmoon";
        const native = encodeText(enc, source);
        expect(native).toBe(encodeText(plain, source));
        expect(native).toContain(canto);
        expect(native).not.toContain(DOUBLE);
        expect(decodeText(enc, native)).toBe(decodeText(plain, native));
    });

    it.each([
        ["no marks", undefined],
        ["a stanza mark", { stanza: "SINGLE_DIVIDER" }],
        ["a canto mark", { canto: "DOUBLE_DIVIDER" }],
        ["both marks", both],
    ])("round trips verse with %s", (_label, marks) => {
        const enc = compile(marks);
        for (const newline of ["\n", "\r\n"]) {
            const source = poem.replaceAll("\n", newline);
            const native = encodeText(enc, source, { verse: true });
            expect(decodeText(enc, native)).toBe(poem);
            expect(encodeText(enc, poem, { verse: true })).toBe(native);
            expect(decodeWithLanguage(enc, native)).toEqual({ text: poem, findings: [] });
        }
    });

    it("decodes each glyph and control pair to exactly its boundary", () => {
        const enc = compile(both);
        expect(decodeText(enc, SINGLE + stanza)).toBe("\n\n");
        expect(decodeText(enc, DOUBLE + canto)).toBe("***\n");
        expect(decodeText(enc, `${SUN}${SINGLE}${stanza}${MOON}`)).toBe("sun\n\nmoon");
    });

    it("refuses a bare stanza control alone between content", () => {
        const enc = compile(both);
        expect(refusal(() => decodeText(enc, `${SUN}${stanza}${MOON}`)).offset).toBe(SUN.length);
        expect(
            refusal(() => decodeText(enc, `${SUN}${SINGLE}${stanza}${MOON}${stanza}${MOON}`))
                .offset,
        ).toBe(SUN.length * 2 + SINGLE.length + stanza.length);
        expect(decodeText(enc, `${SUN}${canto}${MOON}`)).toBe("sun***\nmoon");
    });

    it("keeps the glyph an ordinary mapped character in prose", () => {
        const enc = compile(both, { sun: "SUN", moon: "MOON", "|": "SINGLE_DIVIDER" });
        expect(encodeText(enc, "sun | moon")).toBe(`${SUN} ${SINGLE} ${MOON}`);
        expect(decodeText(enc, `${SUN} ${SINGLE} ${MOON}`)).toBe("sun | moon");
        const native = encodeText(enc, "sun |\n\nmoon", { verse: true });
        expect(native).toBe(`${SUN} ${SINGLE}${SINGLE}${stanza}${MOON}`);
        expect(decodeText(enc, native)).toBe("sun |\n\nmoon");
    });

    it("refuses the glyph in prose when no mapping writes it", () => {
        const enc = compile(both);
        expect(refusal(() => decodeText(enc, `${SUN}${SINGLE}${MOON}`)).offset).toBe(SUN.length);
    });

    it("writes the marks in a rendered verse div and its canto heading", () => {
        const enc = compile(both);
        const context = verseContext(enc);
        const source = [
            "::: {.verse lang=vedy enc=signs}",
            "sun",
            "",
            "moon",
            "",
            "--- {.canto}",
            "sun",
            ":::",
        ].join("\n");
        expect(scanRuns(source, context).errors).toEqual([]);
        const result = renderRuns(source, context);
        expect(result.errors).toEqual([]);
        const model = [...result.verses.values()][0].model;
        expect(model.groups.find((group) => group.cantoBreak)).toMatchObject({
            text: DOUBLE + canto,
        });
        expect(
            model.groups.filter((group) => !group.cantoBreak).map((group) => group.lines[0].text),
        ).toEqual([SUN + SINGLE + stanza, MOON + stanza, SUN]);
        expect(result.markdown).toContain(SINGLE + stanza);
        expect(result.markdown).toContain(DOUBLE + canto);
        expect(result.markdown).not.toContain(SINGLE + stanza + "\n" + DOUBLE);
    });

    it("draws one stanza mark where a stanza ends with // and a blank line", () => {
        const enc = compile(both);
        const context = verseContext(enc);
        const source = [
            "::: {.verse lang=vedy enc=signs}",
            "sun /",
            "moon //",
            "",
            "sun",
            ":::",
        ].join("\n");
        const result = renderRuns(source, context);
        expect(result.errors).toEqual([]);
        expect(count(result.markdown, SINGLE)).toBe(1);
        expect(count(result.markdown, stanza)).toBe(2);
        expect(result.markdown).toContain(MOON + SINGLE + stanza);
    });

    it("draws only the double divider where a blank line follows a canto heading", () => {
        const enc = compile(both);
        const context = verseContext(enc);
        const source = [
            "::: {.verse lang=vedy enc=signs}",
            "sun",
            "",
            "moon",
            "",
            "--- {.canto}",
            "",
            "sun",
            ":::",
        ].join("\n");
        expect(scanRuns(source, context).errors).toEqual([]);
        const result = renderRuns(source, context);
        expect(result.errors).toEqual([]);
        const model = [...result.verses.values()][0].model;
        expect(model.groups.find((group) => group.cantoBreak)).toMatchObject({
            text: DOUBLE + canto,
        });
        expect(result.markdown).toContain(DOUBLE + canto + "\n" + stanza);
        expect(count(result.markdown, DOUBLE)).toBe(1);
        expect(count(result.markdown, SINGLE)).toBe(1);
        expect(result.markdown).toContain(SUN + "\n" + SINGLE + stanza);
    });
});

describe("verse marks leave an encoding without them byte-identical", () => {
    const read = (file: string) =>
        JSON.parse(
            fs.readFileSync(
                new URL(`./fixtures/encoding-notes/${file}.json`, import.meta.url),
                "utf8",
            ),
        );
    const fixtureCodes = { ...read("semaron-codes"), SINGLE_DIVIDER: SINGLE };
    const note = (marks?: Record<string, string>) => {
        const data = read("aelwythi-semaron");
        if (marks) data.rules["verse-marks"] = marks;
        return rowNote.compileEncoding(data, { codes: fixtureCodes, name: "semaron" });
    };
    const sources = [
        "Chány nyb Nyá ai Ái",
        "Chány nyb\nNyá ai\n\nÁi",
        "Chány nyb\n\nNyá\n\n***\n\nai Ái",
        "nyb\r\n\r\n***\r\nNyá",
    ];

    it("writes exactly the bare controls of the shared standard", () => {
        const plain = note();
        expect(plain.verseMarks).toEqual({});
        expect(verseEnd(plain, "stanza")).toBe(STANDARD_CONTROLS.verseStanza);
        expect(verseEnd(plain, "canto")).toBe(STANDARD_CONTROLS.verseCanto);
        expect(encodeText(plain, sources[2], { verse: true })).toBe(
            encodeText(plain, "Chány nyb") +
                stanza +
                encodeText(plain, "Nyá") +
                stanza +
                canto +
                encodeText(plain, "ai Ái"),
        );
    });

    it("differs from the marked encoding only by the glyph before each stanza control no canto follows", () => {
        const plain = note(),
            marked = note({ stanza: "SINGLE_DIVIDER" });
        for (const source of sources) {
            const bare = encodeText(plain, source, { verse: true });
            expect(encodeText(marked, source, { verse: true })).toBe(
                bare.replace(new RegExp(`${stanza}(?!${canto})`, "gu"), SINGLE + stanza),
            );
            expect(encodeText(marked, source)).toBe(encodeText(plain, source));
            expect(decodeText(plain, bare)).toBe(
                decodeText(marked, encodeText(marked, source, { verse: true })),
            );
        }
    });
});

describe("verse mark validation", () => {
    it("refuses an unknown glyph code at its own key", () => {
        const error = refusal(() => compile({ stanza: "SINGLE_DIVIDER", canto: "TRIPLE" }));
        expect(error.key).toBe("rules.verse-marks.canto");
        expect(error.message).toMatch(/Unknown glyph code TRIPLE/);
    });

    it("refuses a code sequence, an empty block and an unknown entry", () => {
        expect(refusal(() => compile({ stanza: ["SINGLE_DIVIDER"] })).key).toBe(
            "rules.verse-marks.stanza",
        );
        expect(refusal(() => compile({})).key).toBe("rules.verse-marks");
        expect(refusal(() => compile({ line: "SINGLE_DIVIDER" })).key).toBe(
            "rules.verse-marks.line",
        );
        expect(refusal(() => compile("SINGLE_DIVIDER" as any)).key).toBe("rules.verse-marks");
    });

    it("refuses a code that resolves to whitespace, a mark, an ignorable or a structural control", () => {
        for (const value of [
            " ",
            "\u{E010D}",
            "\u{E010E}",
            "\u{E010C}",
            "\u200B",
            "\u0301",
            "\u3164",
            "\u115F",
        ]) {
            const error = refusal(() => compile({ stanza: "MARK" }, undefined, { MARK: value }));
            expect(error.key).toBe("rules.verse-marks.stanza");
            expect(error.message).toMatch(/visible glyph/);
        }
    });

    it("refuses verse marks on a zxx encoding", () => {
        const error = refusal(() =>
            compileEncoding(
                {
                    language: "zxx",
                    font: "signs",
                    mappings: {},
                    accepts: [],
                    rules: {
                        normalization: "NFC",
                        matching: "longest-first",
                        "verse-marks": both,
                    },
                },
                { codes },
            ),
        );
        expect(error.key).toBe("rules.verse-marks");
    });

    it("refuses verse marks on a sound encoding, which follows the shared guide", () => {
        const data = structuredClone(template);
        data.rules = { ...data.rules, "verse-marks": { stanza: "ANKRON_MIN" } };
        const error = refusal(() =>
            compileEncoding(data, { codes: soundCodes, sounds, name: "aelw-sounds" }),
        );
        expect(error.key).toBe("rules.verse-marks");
        expect(error.message).toMatch(/shared guide/);
    });

    it("locates an unknown glyph code in the encoding note", () => {
        const fm = {
            type: "doc",
            shortcode: "signsenc",
            name: { full: "Signs" },
            data: {
                language: "vedy",
                font: "signs",
                mappings: { sun: "SUN" },
                rules: { ...rules, "verse-marks": { stanza: "SINGLE_DIVIDER", canto: "TRIPLE" } },
            },
        };
        const raw = `---\n${YAML.stringify(fm)}---\n`;
        const fonts: any = {
            root: "/installed/fonts",
            version: "1.0.0",
            manifest: {
                families: [
                    {
                        class: "hl-signs",
                        codepoints: [
                            { codepoint: "U+F0400", code: "SUN" },
                            { codepoint: "U+F0452", code: "SINGLE_DIVIDER" },
                        ],
                    },
                ],
            },
        };
        const { findings } = encodingsFromRecords(
            [{ ...fm, package: "demo", file: { path: "Docs/Signs.md" }, raw }],
            { contentPackage: "demo", languages: { vedy: { tag: "art-x-vedy" } } },
            fonts,
        );
        const lines = raw.split("\n");
        expect(findings).toEqual([
            expect.objectContaining({
                rule: "encoding.definition-invalid",
                severity: "error",
                line: lines.findIndex((text) => /^\s+canto: TRIPLE$/u.test(text)) + 1,
                message: expect.stringMatching(/Unknown glyph code TRIPLE/),
            }),
        ]);
    });
});
