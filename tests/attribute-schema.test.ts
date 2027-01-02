// This file is part of HeroicLands.
// Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { markupFindings } from "../engine/markup-validation.mjs";
import { scanHeadingAttributes } from "../engine/heading-attributes.mjs";
import { scanSpans } from "../engine/content-spans.mjs";

describe("construct attributes", () => {
    it("warns at unknown attributes on fences, spans, links, headings and captions", () => {
        const source = [
            '::: {.box tite="Box"}',
            "body",
            ":::",
            "",
            '[word]{.name addr=being-tomr tite="Word"}',
            "",
            '[[place-arden|Arden]]{tite="Link"}',
            "",
            '## Title {tite="Title"}',
            "",
            ': Caption {tite="Caption"}',
            "",
            "A paragraph.",
            "",
        ].join("\n");
        const found = markupFindings(source, "note.md").filter(
            (item) => item.rule === "content.attribute-unknown",
        );
        expect(found.map((item) => item.line)).toEqual([1, 5, 7, 9, 11]);
        expect(
            found.every((item) => item.severity === "warning" && item.message.includes("title=")),
        ).toBe(true);
    });

    it("leaves code and footnotes alone and accepts the name address", () => {
        const source =
            "A note[^one] and [Tom]{.name addr=being-tomr}.\n\n[^one]: Footnote.\n\n```md\n::: {.box tite=x}\n```\n";
        expect(
            markupFindings(source, "note.md").filter(
                (item) => item.rule === "content.attribute-unknown",
            ),
        ).toEqual([]);
    });

    it("keeps a terminal span's attributes inside the heading text", () => {
        const source = '### The assembly on [Domsei]{lang="nord"}';
        expect(scanHeadingAttributes(source)).toMatchObject({
            errors: [],
            headings: [{ text: 'The assembly on [Domsei]{lang="nord"}', values: {} }],
        });
        expect(scanSpans(source).spans[0].attrs).toContainEqual(["lang", "nord"]);
        expect(
            markupFindings(source, "note.md").filter(
                (item) => item.rule === "content.heading-run-attribute",
            ),
        ).toEqual([]);
        expect(scanHeadingAttributes("## [Title]{lang=en}").errors).toEqual([]);
        expect(scanHeadingAttributes("## [Title]{lang=en} {font=example}").errors).toMatchObject([
            { rule: "content.heading-run-attribute" },
        ]);
    });

    it("locates old contextual spellings without refusing them", () => {
        const source =
            ': Caption {type=table}\n\n| A |\n| - |\n| B |\n\n[X]{.glyph slug=x size=block}\n\n{{ref "#a" form="full"}}\n';
        const found = markupFindings(source, "note.md").filter(
            (item) => item.rule === "content.attribute-deprecated",
        );
        expect(found.map(({ line, column, severity }) => ({ line, column, severity }))).toEqual([
            { line: 1, column: 12, severity: "warning" },
            { line: 7, column: 19, severity: "warning" },
            { line: 9, column: 12, severity: "warning" },
        ]);
        expect(
            markupFindings('```md\n{{ref "#a" form="full"}}\n```', "note.md").filter(
                (item) => item.rule === "content.attribute-deprecated",
            ),
        ).toEqual([]);
    });

    it("reports an unknown verse attribute once", () => {
        const found = markupFindings("::: {.verse form=free bogus=1}\nOne\n:::", "note.md").filter(
            (item) => item.message.includes("bogus"),
        );
        expect(found).toHaveLength(1);
        expect(found[0].severity).toBe("warning");
    });

    it("refuses language attributes directly on headings", () => {
        for (const key of ["lang", "enc", "font"]) {
            const found = scanHeadingAttributes(`## Title {${key}=example}`).errors;
            expect(found).toMatchObject([{ rule: "content.heading-run-attribute" }]);
        }
        expect(scanHeadingAttributes("## [Title]{lang=en} {#title}").errors).toEqual([]);
    });
});
