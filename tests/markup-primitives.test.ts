/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import MarkdownIt from "markdown-it";
import { scanBlocks, renderBlocks } from "../engine/content-blocks.mjs";
import { scanVerse, renderVerse } from "../engine/content-verse.mjs";
import { spanMarkdownPlugin, scanSpans, renderSpans } from "../engine/content-spans.mjs";
describe("markup primitives", () => {
    it("wraps attributed nested divs with a visible title", () => {
        const source = '::: {#outer .wide title="Example"}\nText.\n::: {.inner}\nMore.\n:::\n:::';
        expect(scanBlocks(source).errors).toEqual([]);
        const result = renderBlocks(source, "web").markdown;
        expect(result).toContain('class="wide" id="outer"');
        expect(result).toContain('<header class="block-title">Example</header>');
        expect(result).toContain('<div class="inner">');
        expect(result).not.toContain("<summary");
    });
    it("reads verse fences, preserving stanza and period indentation", () => {
        const source = "::: {.verse form=ballad}\n    Base  line/\n    .Indented\n\n    Last\n:::";
        expect(scanVerse(source).errors).toEqual([]);
        const result = renderVerse(source).markdown;
        expect(result).toContain('class="verse-line i1"');
        expect(result).toContain("Base  line");
        expect(scanVerse("::: {.verse}\nA\tline\n:::").errors[0]).toMatchObject({
            line: 2,
            column: 2,
        });
        expect(scanBlocks(":::verse\nA line\n:::").errors).toEqual([]);
    });
    it("does not read verse inside literal examples", () => {
        expect(scanVerse("````md\n::: {.verse}\nVerse\n:::\n````").blocks).toEqual([]);
    });
    it("preserves literal headings in a fenced poem inside a div", () => {
        expect(
            scanBlocks("::: {.outer}\n::: {.verse}\n# Verse {#literal}\n:::\n:::").errors,
        ).toEqual([]);
    });
    it("collects nested spans and leaves wiki and footnote markers alone", () => {
        const source = "[outer [inner]{#nested}]{#outer} [[wiki]] [^note]\n\n[^note]: Note.";
        expect(scanSpans(source).spans.map((span) => span.id)).toEqual(["outer", "nested"]);
        expect(renderSpans(source).markdown).toContain(
            '<span id="outer">outer <span id="nested">inner</span></span>',
        );
    });
    it("excludes image, link, reference and wiki bracket syntax even unresolved", () => {
        const source =
            "![label] [label]() [label][missing] [[wiki]] [broken](unclosed [also]{#yes}";
        const scanned = scanSpans(source);
        expect(scanned.spans.map((span) => span.text)).toEqual(["also"]);
        expect(renderSpans("![label]{.art} [label][missing]{.link} [[wiki]]{.wiki}").markdown).toBe(
            "![label]{.art} [label][missing]{.link} [[wiki]]{.wiki}",
        );
    });
    it("finds and renders verse spans with original file locations", () => {
        const source =
            'Before.\n\n::: {.verse}\n  A [bright]{#Light} lantern\n  [bad]{onclick="bad"}\n:::\n\n```text\n[literal]{#No}\n```';
        const result = scanSpans(source);
        expect(result.spans.map((span) => [span.id, span.line, span.column])).toEqual([
            ["light", 4, 5],
            ["", 5, 3],
        ]);
        expect(result.errors[0]).toMatchObject({ line: 5, column: 3 });
        expect(renderSpans(source).markdown).toContain('A <span id="light">bright</span> lantern');
        expect(renderSpans(source).markdown).toContain("[literal]{#No}");
    });
    it("renders canonical anchor IDs for every primitive", () => {
        expect(renderBlocks("::: {#SomeId}\nText\n:::", "web").markdown).toContain('id="someid"');
        expect(renderVerse("::: {.verse #SomeId}\nText\n:::").markdown).toContain('id="someid"');
        expect(renderSpans("[Text]{#SomeId}").markdown).toContain('id="someid"');
    });
    it("renders nested Markdown spans and preserves link precedence", () => {
        const md = new MarkdownIt().use(spanMarkdownPlugin);
        const html = md.render(
            "[Some *verse*]{#verse .special lang=en} [plain] [link](https://example.org) [ref][x] ![art](a.png) `[[literal]]`\n\n[x]: https://example.org",
        );
        expect(html).toContain(
            '<span id="verse" class="special" lang="en">Some <em>verse</em></span>',
        );
        expect(html).toContain("<span>plain</span>");
        expect(html).toContain('<a href="https://example.org">ref</a>');
        expect(html).toContain('<img src="a.png"');
        expect(scanSpans('[text]{onclick="bad"}').errors[0]).toMatchObject({ line: 1 });
    });
});

it("keeps Foundry native content links ahead of spans", () => {
    const source = "@UUID[Compendium.demo.journals.JournalEntry.123]{A link}";
    expect(renderSpans(source).markdown).toBe(source);
    expect(new MarkdownIt().use(spanMarkdownPlugin).renderInline(source)).toBe(source);
});
