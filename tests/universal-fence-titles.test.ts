/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { renderVerse, scanVerse } from "../engine/content-verse.mjs";
import { renderScroll, scanScrolls } from "../engine/content-scroll.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";

describe("universal fence labels", () => {
    it("keeps a verse title outside the paired rows", () => {
        const source = '::: {.verse title="A & B"}\nOne/\nTwo\n:::';
        expect(scanVerse(source).errors).toEqual([]);
        expect(renderVerse(source).markdown).toContain(
            '<header class="block-title">A &amp; B</header>',
        );
        expect(markdownToTypst(source)).toContain("A & B");
    });
    it("keeps scroll anchors and visible titles", () => {
        const source = '```scroll {#letter title="A & B" rows=3}\none two\n```';
        const parsed = scanScrolls(source);
        expect(parsed.errors).toEqual([]);
        expect(parsed.blocks[0].id).toBe("letter");
        const output = renderScroll(source).markdown;
        expect(output).toContain('id="letter"');
        expect(output).toContain('<header class="block-title">A &amp; B</header>');
    });
});

it("keeps transitional unknown-key findings advisory without publishing the keys", () => {
    const scroll = "```scroll {tite=Letter}\ntext\n```";
    expect(scanScrolls(scroll).errors).toContainEqual(
        expect.objectContaining({ severity: "warning" }),
    );
    expect(renderScroll(scroll).markdown).not.toContain("tite=");
    expect(scanVerse("::: {.verse tite=Song}\nLine\n:::").errors).toContainEqual(
        expect.objectContaining({ severity: "warning" }),
    );
});
