/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { scanSpans } from "../engine/content-spans.mjs";
import { scanVerse } from "../engine/content-verse.mjs";
import { parseExtensionAttributes, refusedAttributes } from "../engine/extension-attributes.mjs";
import { SPAN_HELPER_RULES } from "../engine/rules-span-helpers.mjs";

describe("span helper diagnostics", () => {
    it.each([
        ["[x]{.glyph .glyph slug=x}", "content.attribute-class-duplicate"],
        ["[x]{#one #two}", "content.attribute-id-duplicate"],
        ["[x]{oops}", "content.attribute-assignment-invalid"],
        ["[x]{foo=a foo=b}", "content.attribute-key-duplicate"],
        ["[x]{foo=}", "content.attribute-value-required"],
        ["[x]{onclick=evil}", "content.attribute-event-handler"],
        ["[x]{.glyph frame=bad}", "content.glyph-slug-required"],
        ["[x]{.glyph frame=bad}", "content.glyph-frame"],
        ["[x]{.glyph slug=x alt=text}", "content.glyph-alt-label"],
        ["[x]{.cartouche slug=x align=middle}", "content.cartouche-align"],
        ["[x]{.cartouche slug=x height=bad}", "content.cartouche-height"],
        ["[one / two]{.verse work=a}", "content.verse-inline-attribute"],
    ])("assigns a registered rule for %s", (input, code) => {
        const findings = scanSpans(input).errors;
        expect(findings.some((finding) => finding.rule === code && finding.line === 1)).toBe(true);
        expect(SPAN_HELPER_RULES.some((rule) => rule.code === code)).toBe(true);
    });
    it("keeps the established string messages for other attribute consumers", () => {
        expect(parseExtensionAttributes(".one .one").problems).toEqual([
            "class .one is written twice",
        ]);
        expect(refusedAttributes({ onclick: "bad" })).toEqual([
            "onclick is an event handler and is not written",
        ]);
    });
    it("preserves verse rules when translating offsets into source locations", () => {
        const findings = scanVerse("::: {.verse}\nline\n\tline\n:::").errors;
        expect(findings).toContainEqual(
            expect.objectContaining({ rule: "content.verse-tab", line: 3 }),
        );
    });
    it("registers each rule exactly once", () => {
        const codes = SPAN_HELPER_RULES.map((entry) => entry.code);
        expect(new Set(codes).size).toBe(codes.length);
    });
});

describe("book verse diagnostics", () => {
    it.each([
        ["::: {.verse}\nline\tword\n:::", 11],
        [":::secret\n::: {.verse}\nline\tword\n:::\n:::", 12],
    ])("preserves verse rule and location in %s", async (source, line) => {
        const { markdownToTypst } = await import("../engine/pdf-render.mjs");
        const findings: { rule?: string; line?: number; column?: number; file?: string }[] = [];
        markdownToTypst(source, { file: "note.md", bodyLine: 10, findings });
        expect(findings).toContainEqual(
            expect.objectContaining({
                file: "note.md",
                line,
                column: 5,
                rule: "content.verse-tab",
            }),
        );
    });
});
