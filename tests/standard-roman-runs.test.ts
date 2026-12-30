/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { compileRows as compileEncoding, encodeText } from "../engine/encoding.mjs";
import { renderRuns, scanRuns } from "../engine/content-scripts.mjs";
import { createRenderer } from "../engine/content-render.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";

const definitions = ["semaron", "qalezu"].map((name) =>
    JSON.parse(
        fs.readFileSync(new URL(`./fixtures/encodings/${name}.json`, import.meta.url), "utf8"),
    ),
);
const encodings = new Map(
    definitions.map((definition) => [definition.name, compileEncoding(definition)]),
);
const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const faces = new Map(
    definitions.flatMap((definition) =>
        definition.fonts.map((font: string) => [
            font,
            {
                slug: font,
                family: font,
                class: `hl-${font}`,
                features: [],
                draws: new Set(
                    [
                        ...definition.rows.flatMap((row: any) => [
                            ...(Array.isArray(row) ? row[1] : row.to),
                        ]),
                        ...Object.values(definition.controls).flatMap((value: any) => [...value]),
                    ].map((char: string) => char.codePointAt(0)),
                ),
            },
        ]),
    ),
);
const ctx = {
    languages: { vyl: { tag: "art-x-vyl" } },
    encodings,
    faces,
    romanInventories: new Map([["vyl", { language: "vyl", characters: new Set(alphabet) }]]),
};
const semaron = "lang=vyl enc=semaron font=semaron-kuriale";
const qalezu = "lang=vyl enc=qalezu font=qalezu-hand";
const visible = (source: string) =>
    createRenderer("foundry")
        .renderInline(source)
        .replace(/<[^>]+>/g, "");

describe("standard Roman handoff through actual language runs", () => {
    it.each([".", "?", "‼", "!"])("locates opening terminal %s in actual runs", (terminal) => {
        for (const source of [
            `😀 [ ${terminal} a]{lang=vyl}`,
            `[a. \t${terminal} b]{lang=vyl}`,
            `[«${terminal} a»]{lang=vyl}`,
            `[a «b ‹${terminal} c›»]{lang=vyl}`,
            `[ ${terminal} a]{${semaron}}`,
        ]) {
            const errors = scanRuns(source, ctx).errors;
            expect(errors, source).toEqual([
                expect.objectContaining({
                    line: 1,
                    column: [...source.slice(0, source.lastIndexOf(terminal))].length + 1,
                    message: expect.stringContaining("no sentence text"),
                }),
            ]);
        }
    });
    it.each([
        ["[! a]{lang=vyl}", 1, 2],
        ["😀 [! a]{lang=vyl}", 1, 4],
        [`[! a]{${semaron}}`, 1, 2],
        ["Before\n😀 [! a/b]{.verse lang=vyl}", 2, 4],
        [`Before\n😀 [! a/b]{.verse ${semaron}}`, 2, 4],
    ])("locates a bare opening exclamation in %s", (source, line, column) => {
        expect(scanRuns(source, ctx).errors).toEqual([
            {
                line,
                column,
                message: "terminal `!` has no sentence text before it",
                rule: "content.roman-terminal-empty",
            },
        ]);
    });
    it.each(["\n", "\r\n"])(
        "retains sentence state across physical and logical verse boundaries (%j)",
        (newline) => {
            for (const opener of [":::verse {lang=vyl}", "::: {.verse lang=vyl}"])
                for (const boundary of [
                    newline,
                    "/",
                    "/" + newline,
                    "//" + newline,
                    newline + newline,
                    newline + newline + "--- {.canto}" + newline,
                ]) {
                    const source = [opener, "a." + boundary + "! b/", ":::"].join(newline);
                    const before = source.slice(0, source.indexOf("!"));
                    expect(scanRuns(source, ctx).errors, source).toEqual([
                        expect.objectContaining({
                            line: before.split("\n").length,
                            column: [...before.slice(before.lastIndexOf("\n") + 1)].length + 1,
                            message: expect.stringContaining("no sentence text"),
                        }),
                    ]);
                    expect(scanRuns(source.replace("a.", "a"), ctx).errors, source).toEqual([]);
                }
        },
    );
    it("checks escaped terminals at the mark and excludes code outside runs", () => {
        const source = "`!` 😀 [\\! a]{lang=vyl}";
        expect(scanRuns(source, ctx).errors).toEqual([
            expect.objectContaining({
                line: 1,
                column: 9,
                message: expect.stringContaining("no sentence text"),
            }),
        ]);
        expect(scanRuns("`[! a]{lang=vyl}`", ctx).errors).toEqual([]);
    });
    it("preserves names, codage and independent language children as sentence text", () => {
        for (const source of [
            "[[ab]{.name}!]{lang=vyl}",
            "[[ab]{lang=en}!]{lang=vyl}",
            `[⟦U+E0100⟧!]{${semaron}}`,
            "[«a ‹b?›!»!]{lang=vyl}",
            "[a\\!]{lang=vyl}",
        ]) {
            expect(scanRuns(source, ctx).errors, source).toEqual([]);
        }
    });
    it("does not count verse indentation or name boundaries as sentence text", () => {
        expect(scanRuns(":::verse {lang=vyl}\n...! a/\n:::", ctx).errors).toEqual([
            expect.objectContaining({
                line: 2,
                column: 4,
                message: expect.stringContaining("no sentence text"),
            }),
        ]);
        expect(scanRuns("[[? ab]{.name}]{lang=vyl}", ctx).errors).toEqual([
            expect.objectContaining({
                line: 1,
                column: 3,
                message: expect.stringContaining("no sentence text"),
            }),
        ]);
    });
    it("selects conversion and the default face from an explicit encoding alone", () => {
        const result = renderRuns("[ab]{enc=semaron}", ctx);
        expect(result.errors).toEqual([]);
        expect(result.markdown).toContain(".hl-semaron-kuriale");
        expect(visible(result.markdown)).toBe(encodeText(encodings.get("semaron")!, "ab"));
        expect(renderRuns("[ab]{enc=semaron}", ctx).errors).toEqual([]);
    });
    it("accepts an explicit face of the encoding and refuses another encoding's face", () => {
        expect(renderRuns("[ab]{enc=semaron font=semaron-kuriale}", ctx).errors).toEqual([]);
        expect(scanRuns("[ab]{enc=semaron font=qalezu-hand}", ctx).errors).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    message: expect.stringContaining("not a font of the encoding"),
                }),
            ]),
        );
    });
    it("chooses a requested alternate face instead of the default", () => {
        const dual = compileEncoding({
            ...definitions[0],
            name: "dual-face",
            fonts: ["semaron-kuriale", "qalezu-hand"],
        });
        const local = {
            ...ctx,
            encodings: new Map([...encodings, ["dual-face", dual]]),
            faces: new Map([
                ...faces,
                [
                    "qalezu-hand",
                    {
                        ...faces.get("qalezu-hand"),
                        draws: new Set([
                            ...faces.get("qalezu-hand")!.draws,
                            ...faces.get("semaron-kuriale")!.draws,
                        ]),
                    },
                ],
            ]),
        };
        const result = renderRuns("[ab]{enc=dual-face font=qalezu-hand}", local);
        expect(result.errors).toEqual([]);
        expect(result.markdown).toContain(".hl-qalezu-hand");
        expect(result.markdown).not.toContain(".hl-semaron-kuriale");
    });
    it("uses the new encoding's default face instead of another language default", () => {
        const result = renderRuns("[a]{lang=vyl enc=qalezu}", ctx);
        expect(result.errors).toEqual([]);
        expect(result.markdown).toContain(".hl-qalezu-hand");
    });
    it("reports an unavailable encoding package once without per-run cascades", () => {
        const unavailable = {
            ...ctx,
            encodings: new Map(),
            encodingFindings: [
                {
                    message: "The encoding document is invalid",
                },
            ],
        };
        const result = scanRuns("[ab]{enc=semaron} [ab]{lang=vyl}", unavailable);
        expect(result.errors).toEqual([
            { line: 1, column: 1, message: unavailable.encodingFindings[0].message },
        ]);
    });
    it("retains English Markdown emphasis under the same native convention", () => {
        const local = {
            ...ctx,
            emphases: new Map([["semaron-kuriale", { em: "rubric", strong: "rubric" }]]),
        };
        const star = renderRuns("[a *b*]{lang=en enc=semaron}", local);
        const span = renderRuns("[a [b]{.emph}]{lang=en enc=semaron}", local);
        expect(star.errors).toEqual([]);
        expect(span.errors).toEqual([]);
        expect(createRenderer("foundry").render(star.markdown)).toBe(
            createRenderer("foundry").render(span.markdown),
        );
    });
    it("leaves literal codage out of lexical word checks", () => {
        const withWords = {
            ...ctx,
            wordBooks: new Map([
                ["vyl", { language: "vyl", accepts: (word: string) => word === "a" }],
            ]),
        };
        expect(renderRuns(`[a ⟦U+F0230⟧]{${semaron}}`, withWords).errors).toEqual([]);
    });
    it("does not encode opaque child placeholders as empty names", () => {
        const result = renderRuns(`[a [foreign]{lang=en} b]{${semaron}}`, ctx);
        expect(result.errors).toEqual([]);
        expect(result.markdown).not.toContain("\u{E0110}");
        expect(result.markdown).not.toContain("\u{E0111}");
        expect(result.markdown).toContain("foreign");
    });
    it("validates one quotation across nested emphasis", () => {
        const source = `[«a [b]{.emph} d»]{${semaron}}`;
        const result = renderRuns(source, ctx);
        expect(result.errors).toEqual([]);
        expect(visible(result.markdown)).toBe(encodeText(encodings.get("semaron")!, "«a b d»"));
    });
    it("validates a quotation across prose lines", () => {
        expect(scanRuns("::: {lang=vyl}\n«a\nb»\n:::", ctx).errors).toEqual([]);
    });
    it("refuses an interruption before an inherited child at its source mark", () => {
        const source = `[a—[b]{.emph}]{${semaron}}`;
        expect(scanRuns(source, ctx).errors).toEqual(
            expect.arrayContaining([
                {
                    line: 1,
                    column: source.indexOf("—") + 1,
                    message: expect.stringContaining("terminal"),
                    rule: "content.roman-pause-terminal",
                },
            ]),
        );
    });
    it("hands names to the encoding between standard braces", () => {
        const result = renderRuns(`[a [b]{.name} d]{${semaron}}`, ctx);
        expect(result.errors).toEqual([]);
        expect(visible(result.markdown)).toBe(encodeText(encodings.get("semaron")!, "a {b} d"));
    });
    it("never supplies a missing sentence terminal", () => {
        const result = renderRuns(`[ab]{${semaron}}`, ctx);
        expect(result.errors).toEqual([]);
        expect(visible(result.markdown)).toBe(encodeText(encodings.get("semaron")!, "ab"));
    });
    it("allows literal codage but refuses the same directly typed native sign", () => {
        const literal = renderRuns(`[⟦U+F0230⟧]{${semaron}}`, ctx);
        expect(literal.errors).toEqual([]);
        expect(visible(literal.markdown)).toBe(encodeText(encodings.get("semaron")!, "⟦U+F0230⟧"));
        expect(scanRuns(`[\u{F0230}]{${semaron}}`, ctx).errors).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ message: expect.stringContaining("⟦U+F0230⟧") }),
            ]),
        );
    });
    it("draws a verse mark only at explicit line endings", () => {
        const result = renderRuns(`:::verse {${qalezu}}\na/\n...b\n\na\n:::`, ctx);
        expect(result.errors).toEqual([]);
        const line = encodeText(encodings.get("qalezu")!, "/");
        expect(result.markdown.split(line)).toHaveLength(2);
        expect(result.markdown).toContain(definitions[1].controls.verseStanza);
        expect(result.markdown).not.toContain(encodeText(encodings.get("qalezu")!, ".").repeat(3));
    });
    it("retains an explicit native line boundary after an independent Roman child", () => {
        const source = `:::verse {${qalezu}}\na [b]{lang=en}/\n:::`;
        const result = renderRuns(source, ctx);
        expect(result.errors).toEqual([]);
        const line = encodeText(encodings.get("qalezu")!, "/");
        expect(result.markdown).toContain(`]{lang=en .font-serif}${line}`);
        const pair = [...result.verses.values()][0];
        expect(pair.model.groups[0].lines[0].text).toContain(line);
        expect(pair.model.groups[0].lines[0].romanText).toBe("a [b]{lang=en}");
    });
    it("pairs native and Roman readings derived from one fence", () => {
        const source = `:::verse {${qalezu}}\n...ab/\nab\n:::`;
        const result = renderRuns(source, ctx);
        expect(result.errors).toEqual([]);
        const pair = [...result.verses.values()][0];
        expect(pair.model.groups[0].lines).toMatchObject([
            { romanText: "ab", level: 3 },
            { romanText: "ab", level: 0 },
        ]);
        expect(pair.model.groups[0].lines[0].text).toContain(
            encodeText(encodings.get("qalezu")!, "/"),
        );
    });
    it("accepts an explicit slash in a native mid-line fragment", () => {
        const result = renderRuns(":::verse\nbefore [a/b]{enc=qalezu} after\n:::", ctx);
        expect(result.errors).toEqual([]);
        expect(result.markdown).toContain(encodeText(encodings.get("qalezu")!, "/"));
    });
    it("adds no verse line mark to a native mid-line fragment without a slash", () => {
        const result = renderRuns(":::verse\nbefore [ab]{enc=qalezu} after\n:::", ctx);
        expect(result.errors).toEqual([]);
        expect(result.markdown).not.toContain(encodeText(encodings.get("qalezu")!, "/"));
    });
    it("keeps explicit line marks and canto controls independent", () => {
        const result = renderRuns(`:::verse {${qalezu}}\na/\n\n--- {.canto}\nb\n:::`, ctx);
        expect(result.errors).toEqual([]);
        expect(result.markdown.split(definitions[1].controls.verseCanto)).toHaveLength(2);
        expect(result.markdown.split(encodeText(encodings.get("qalezu")!, "/"))).toHaveLength(2);
        const pair = [...result.verses.values()][0];
        expect(pair.model.groups.find((group) => group.cantoBreak)?.text).toBe(
            definitions[1].controls.verseCanto,
        );
    });
    it("accepts a typed verse slash at its authored location", () => {
        expect(scanRuns(":::verse {lang=vyl}\na/b\n:::", ctx).errors).toEqual([]);
    });
    it("protects authored catch signs and hyphens from web typography", () => {
        const local = {
            ...ctx,
            romanInventories: new Map([
                ["vyl", { language: "vyl", characters: new Set(alphabet + "'-") }],
            ]),
        };
        const result = renderRuns("[ab--b a'b]{lang=vyl}", local);
        expect(result.errors).toEqual([]);
        for (const target of ["foundry", "web", "preview"] as const)
            expect(createRenderer(target, { source: false }).render(result.markdown)).toContain(
                "ab--b a'b",
            );
    });
    it("keeps Roman spellings and quotation marks unchanged on every target", () => {
        const source = "[«ab», a—]{lang=vyl}";
        const result = renderRuns(source, ctx);
        expect(result.errors).toEqual([]);
        for (const target of ["foundry", "web", "preview"] as const)
            expect(createRenderer(target, { source: false }).render(result.markdown)).toContain(
                "«ab», a—",
            );
        expect(markdownToTypst(source, { runs: ctx })).toContain("«ab», a—");
    });
});

describe("a sentence across adjacent runs of one language", () => {
    const two = {
        ...ctx,
        languages: { ...ctx.languages, oth: { tag: "art-x-oth" } },
        romanInventories: new Map([
            ...ctx.romanInventories,
            ["oth", { language: "oth", characters: new Set(alphabet) }],
        ]),
    };
    const opening = (source: string, terminal = ".") => [
        {
            line: 1,
            column: [...source.slice(0, source.lastIndexOf(`[${terminal}`) + 1)].length + 1,
            message: `terminal \`${terminal}\` has no sentence text before it`,
            rule: "content.roman-terminal-empty",
        },
    ];
    it("continues a sentence through spans and links of that language", () => {
        for (const source of [
            "[Ab ce]{lang=vyl}[[pa|Mer]]{lang=vyl}[, ]{lang=vyl}[[pb|Ushber]]{lang=vyl}[. Tim narem.]{lang=vyl}",
            "[Ab ce]{lang=vyl} [. Tim]{lang=vyl}",
            "[Ab]{lang=vyl}\n[[pb|Ushber]]{lang=vyl}\n[. Tim]{lang=vyl}",
            `[Ab]{${semaron}}[. Tim]{${semaron}}`,
        ])
            expect(scanRuns(source, two).errors, source).toEqual([]);
    });
    it("breaks the stream at another language, prose or encoding", () => {
        for (const source of [
            "[Ab ce]{lang=vyl}[[pb|Ushber]]{lang=oth}[. Tim]{lang=vyl}",
            "[Ab ce]{lang=vyl}[Ushber]{lang=oth}[. Tim]{lang=vyl}",
            "[Ab ce]{lang=vyl} and [. Tim]{lang=vyl}",
            "[[pb|Ushber]]{lang=vyl} and [. Tim]{lang=vyl}",
            `[Ab ce]{lang=vyl}[. Tim]{${semaron}}`,
        ])
            expect(scanRuns(source, two).errors, source).toEqual(opening(source));
    });
    it("still reports a run that opens with a terminal after a finished sentence", () => {
        for (const source of [
            "[Ab ce.]{lang=vyl}[. Tim]{lang=vyl}",
            "[Ab ce]{lang=vyl}[[pb|Ushber.]]{lang=vyl}[! Tim]{lang=vyl}",
            "[Ab ce.]{lang=vyl}[, ]{lang=vyl}[? Tim]{lang=vyl}",
        ]) {
            const terminal = source.match(/\[([.!?]) Tim/)![1];
            expect(scanRuns(source, two).errors, source).toEqual(opening(source, terminal));
        }
    });
    it("still reports a link label that opens with a terminal after a finished sentence", () => {
        const source = "[Ab ce.]{lang=vyl}[[pb|. Ushber]]{lang=vyl}";
        expect(scanRuns(source, two).errors).toEqual([
            {
                line: 1,
                column: source.indexOf("|") + 2,
                message: "terminal `.` has no sentence text before it",
                rule: "content.roman-terminal-empty",
            },
        ]);
        expect(scanRuns("[Ab ce]{lang=vyl}[[pb|. Ushber]]{lang=vyl}", two).errors).toEqual([]);
    });
    it("compares the resolved language, not the authored alias or tag", () => {
        const tagged = {
            ...two,
            romanInventories: new Map([
                ...two.romanInventories,
                ["art-x-vyl", two.romanInventories.get("vyl")!],
            ]),
        };
        for (const source of [
            "[Ab]{lang=vyl}[. Tim]{lang=art-x-vyl}",
            "[Ab]{lang=art-x-vyl}[[pb|Ushber]]{lang=vyl}[. Tim]{lang=art-x-vyl}",
        ])
            expect(scanRuns(source, tagged).errors, source).toEqual([]);
        const other = "[Ab]{lang=oth}[. Tim]{lang=art-x-vyl}";
        expect(scanRuns(other, tagged).errors).toEqual(opening(other));
    });
    it("carries quotations through the stream and closes them at its end", () => {
        for (const source of [
            "[«Ab]{lang=vyl}[[pb|Ushber]]{lang=vyl}[.»]{lang=vyl}",
            "[«Ab ‹ce]{lang=vyl}[[pb|Ushber]]{lang=vyl}[!› Tim.»]{lang=vyl}",
            "[Ab «ce]{lang=vyl} [[pb|Ushber.»]]{lang=vyl} [Tim.]{lang=vyl}",
        ])
            expect(scanRuns(source, two).errors, source).toEqual([]);
        expect(
            scanRuns("[«Ab]{lang=vyl}[[pb|Ushber]]{lang=vyl}[ Tim.]{lang=vyl}", two).errors,
        ).toEqual([
            {
                line: 1,
                column: 2,
                message: "quotation `«` needs its closing `»`",
                rule: "content.roman-quotation-unclosed",
            },
        ]);
        expect(scanRuns("[«Ab]{lang=vyl}[[pb|Ushber]]{lang=vyl}", two).errors).toEqual([
            {
                line: 1,
                column: 2,
                message: "quotation `«` needs its closing `»`",
                rule: "content.roman-quotation-unclosed",
            },
        ]);
        expect(scanRuns("[«Ab]{lang=vyl} and [.»]{lang=vyl}", two).errors).toEqual([
            {
                line: 1,
                column: 2,
                message: "quotation `«` needs its closing `»`",
                rule: "content.roman-quotation-unclosed",
            },
            {
                line: 1,
                column: 22,
                message: "terminal `.` has no sentence text before it",
                rule: "content.roman-terminal-empty",
            },
            {
                line: 1,
                column: 23,
                message: "quotation closer `»` has no opening quotation",
                rule: "content.roman-quotation-unopened",
            },
        ]);
        expect(scanRuns("[«Ab]{lang=vyl}[Tim]{lang=oth}[.»]{lang=vyl}", two).errors).toEqual([
            {
                line: 1,
                column: 2,
                message: "quotation `«` needs its closing `»`",
                rule: "content.roman-quotation-unclosed",
            },
            {
                line: 1,
                column: 32,
                message: "terminal `.` has no sentence text before it",
                rule: "content.roman-terminal-empty",
            },
            {
                line: 1,
                column: 33,
                message: "quotation closer `»` has no opening quotation",
                rule: "content.roman-quotation-unopened",
            },
        ]);
    });
    it("measures blocks and spans on one position scale", () => {
        const opens = (line: number, column = 1) => [
            {
                line,
                column,
                message: "terminal `.` has no sentence text before it",
                rule: "content.roman-terminal-empty",
            },
        ];
        const rosa =
            "[Ab]{lang=vyl}" + "\n".repeat(20) + "English prose\n\n::: {lang=vyl}\n. Tim\n:::\n";
        expect(scanRuns(rosa, two).errors).toEqual(opens(24));
        expect(
            scanRuns("Pre\n\n::: {lang=vyl}\nAb\n:::\n\nprose\n\n[. Tim]{lang=vyl}\n", two).errors,
        ).toEqual(opens(9, 2));
    });
    it("keeps a block a stream of its own beside a span", () => {
        const opens = (line: number, column = 1) => [
            {
                line,
                column,
                message: "terminal `.` has no sentence text before it",
                rule: "content.roman-terminal-empty",
            },
        ];
        expect(scanRuns("[Ab]{lang=vyl}\n\n::: {lang=vyl}\n. Tim\n:::\n", two).errors).toEqual(
            opens(4),
        );
        expect(scanRuns("::: {lang=vyl}\nAb\n:::\n\n[. Tim]{lang=vyl}\n", two).errors).toEqual(
            opens(5, 2),
        );
    });
    it("accepts a terminal written inside the link label", () => {
        expect(scanRuns("[[pb|Ushber.]]{lang=vyl}[ Tim narem.]{lang=vyl}", two).errors).toEqual([]);
    });
});
