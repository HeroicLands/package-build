/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { BLOCK_NAMES, scanBlocks, renderBlocks } from "../engine/content-blocks.mjs";
import { renderFoundryMarkdown } from "../engine/helpers.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
describe("secret blocks and general divs", () => {
    it("uses the same spoiler disclosure for named and class fences", () => {
        for (const prefix of [":::secret", ":::spoiler", "::: {.secret}", "::: {.spoiler}"]) {
            const source = `${prefix}\nHidden clue.\n:::`;
            const block = scanBlocks(source);
            expect(block.errors).toEqual([]);
            expect(block.blocks[0].name).toBe("spoiler");
            expect(renderBlocks(source, "web").markdown).toContain('<details class="spoiler"');
            expect(renderBlocks(source, "foundry").markdown).toContain(
                '<section class="spoiler secret"',
            );
            expect(markdownToTypst(source)).toContain('fill: rgb("#f2eefb")');
        }
    });
    it("keeps secret as the named prose block alongside opaque verse", () => {
        expect(BLOCK_NAMES).toEqual({ spoiler: "Spoiler" });
        expect(scanBlocks(":::verse\nBody\n:::").errors).toEqual([]);
        for (const name of ["info", "warn", "figure", "caution"])
            expect(scanBlocks(`:::${name}\nBody\n:::`).errors[0].message).toContain(
                `no ${name} block`,
            );
    });
    it("renders secret classes, IDs, custom title and attributes on both surfaces", () => {
        const source =
            ':::secret {#mine title="GM *Only*" .wide data-source=survey}\nHidden clue.\n:::';
        const web = renderBlocks(source, "web");
        expect(web.errors).toEqual([]);
        expect(web.markdown).toContain(
            '<details class="spoiler wide" id="mine" data-source="survey" data-pagefind-ignore>',
        );
        expect(web.markdown).toContain('<summary class="spoiler">GM <em>Only</em></summary>');
        const foundry = renderBlocks(source, "foundry").markdown;
        expect(foundry).toContain('<section class="spoiler wide secret"');
        expect(foundry).toContain("<strong>GM <em>Only</em></strong>");
    });
    it("generates stable IDs for Foundry secrets and keeps title HTML escaped", () => {
        const html = renderFoundryMarkdown(":::secret\nHidden clue.\n:::");
        expect(html).toMatch(/id="spoiler-[a-f0-9]{12}"/);
        expect(
            renderBlocks(':::secret {title="</summary><script>x</script>"}\nBody\n:::', "web")
                .markdown,
        ).not.toContain("<script>");
    });
    it("renders a div title as a visible label on each surface", () => {
        const result = renderBlocks('::: {#group .wide title="A title" lang=en}\nBody\n:::', "web");
        expect(result.errors).toEqual([]);
        expect(result.markdown).toContain('<div class="wide" id="group" lang="en">');
        expect(result.markdown).toContain('<header class="block-title">A title</header>');
        expect(result.markdown).not.toContain("style=");
        expect(markdownToTypst('::: {title="A title"}\nBody\n:::')).toContain(
            '#text(weight: "bold")[A title]',
        );
    });
    it("refuses event handlers and keys reserved for identifier and classes", () => {
        for (const prefix of [":::secret", ":::"]) {
            expect(scanBlocks(`${prefix} {onclick="bad"}\nBody\n:::`).errors[0].message).toContain(
                "event handler",
            );
            expect(scanBlocks(`${prefix} {id=x}\nBody\n:::`).errors[0].message).toContain("#id");
            expect(scanBlocks(`${prefix} {class=x}\nBody\n:::`).errors[0].message).toContain(
                ".class",
            );
        }
    });
    it("locates empty, unclosed and malformed blocks", () => {
        expect(scanBlocks(":::secret\n\n:::").errors[0].message).toContain("empty");
        expect(scanBlocks(":::secret\nBody").errors[0]).toMatchObject({ line: 1, column: 1 });
        expect(scanBlocks("::: {.bad!}\nBody\n:::").errors[0].message).toContain("invalid class");
    });
    it("renders good blocks surrounding a malformed one", () => {
        const source =
            ":::secret\nFirst\n:::\n\n:::secret {size}\nBad\n:::\n\n:::secret\nLast\n:::";
        const result = renderBlocks(source, "web");
        expect(result.errors).toHaveLength(1);
        expect(result.markdown.match(/<details/g)).toHaveLength(2);
        expect(result.markdown).toContain(":::secret {size}");
    });
    it("keeps code examples literal", () => {
        const source = "```md\n:::info\nBody\n:::\n```";
        expect(scanBlocks(source).errors).toEqual([]);
        expect(renderBlocks(source, "web").markdown).toBe(source);
    });
    it("refuses page-starting headings in secret and div bodies", () => {
        for (const prefix of [":::secret", "::: {.group}"])
            for (const heading of ["# Heading", "### Heading {#anchored}"])
                expect(scanBlocks(`${prefix}\n${heading}\n:::`).errors[0]).toMatchObject({
                    line: 2,
                    column: 1,
                });
        expect(scanBlocks(":::secret\n## Ordinary heading\nBody\n:::").errors).toEqual([]);
    });
    it("holds a div within a secret and checks headings within it", () => {
        const source = ":::secret\nBefore\n::: {.inner}\nBody\n:::\nAfter\n:::";
        expect(scanBlocks(source).errors).toEqual([]);
        const result = renderBlocks(source, "web").markdown;
        expect(result).toContain('<details class="spoiler" data-pagefind-ignore>');
        expect(result).toContain('<div class="inner">');
        expect(result).toContain("After");
        expect(scanBlocks(source.replace("Body", "# Heading")).errors[0]).toMatchObject({
            line: 4,
        });
    });
    it("refuses a secret nested within another secret", () => {
        const errors = scanBlocks(":::secret\nOuter\n:::secret\nInner\n:::\n:::").errors;
        expect(errors[0]).toMatchObject({ line: 3 });
        expect(errors[0].message).toContain("nested spoiler");
        expect(errors).toHaveLength(1);
    });
    it("keeps the print secret title and its disclosure color", () => {
        const typst = markdownToTypst(':::secret {title="GM Only"}\nHidden clue.\n:::');
        expect(typst).toContain('fill: rgb("#f2eefb")');
        expect(typst).toContain("GM Only");
    });
});

describe("player blocks", () => {
    it("renders a titled handout inline with its language", () => {
        const source = '::: {.handout #letter title="Letter" lang=en}\nWords.\n:::';
        expect(scanBlocks(source).blocks[0].role).toBe("handout");
        expect(renderBlocks(source, "foundry").markdown).toContain(
            '<aside class="handout" id="letter" lang="en">\n<strong>Letter</strong>',
        );
    });
    it("warns about both roles and checks handout attributes", () => {
        const result = scanBlocks("::: {.readaloud .handout}\nWords.\n:::");
        expect(result.warnings[0].rule).toBe("content.player-roles-both");
        expect(result.errors.map((one) => one.rule)).toContain("content.handout-needs-id");
        expect(result.errors.map((one) => one.rule)).toContain("content.handout-needs-title");
    });
    it("rejects handouts inside spoilers", () => {
        const source = ':::secret\n::: {.handout #note title="Note"}\nWords.\n:::\n:::';
        expect(scanBlocks(source).errors.map((one) => one.rule)).toContain(
            "content.handout-in-spoiler",
        );
    });
    it("finds alerts without treating code or quoted examples as alerts", () => {
        const wrap = (body) => `::: {.readaloud}\n${body}\n\n:::`;
        expect(
            scanBlocks(wrap("> [!NOTE]\n> Secret instruction.")).errors.map((one) => one.rule),
        ).toContain("content.player-holds-alert");
        expect(
            scanBlocks(wrap("```md\n> [!NOTE]\n> Example.\n```")).errors.map((one) => one.rule),
        ).not.toContain("content.player-holds-alert");
        expect(
            scanBlocks(wrap("> A quotation.\n>\n> > [!NOTE]\n> > Example.")).errors.map(
                (one) => one.rule,
            ),
        ).not.toContain("content.player-holds-alert");
    });
    it("keeps a lazy quote fence literal outside a container", () => {
        const source = "> Quoted example.\n:::\n\n::: {.readaloud}\n> Spoken.\n\n:::";
        const result = scanBlocks(source);
        expect(result.errors).toEqual([]);
        expect(result.blocks).toHaveLength(1);
        expect(result.blocks[0].role).toBe("readaloud");
    });
    it("reports spoiler headings and warns for inline spoilers outside code", () => {
        const source =
            "::: {.readaloud}\n## Hidden {#hidden .spoiler}\n[Hidden]{.spoiler}\n`[Example]{.spoiler}`\n:::";
        const result = scanBlocks(source);
        expect(result.errors.map((one) => one.rule)).toContain("content.player-holds-spoiler");
        expect(
            result.warnings.filter((one) => one.rule === "content.player-inline-spoiler"),
        ).toHaveLength(1);
    });
    it.each(["spoiler", "secret"])("warns for inline %s in a player block", (name) => {
        const result = scanBlocks(`::: {.readaloud}\n[Hidden]{.other .${name}}\n:::`);
        expect(
            result.warnings.filter((one) => one.rule === "content.player-inline-spoiler"),
        ).toHaveLength(1);
    });
    it("permits read-aloud within a spoiler and rejects nested player blocks", () => {
        const allowed = ":::secret\n::: {.readaloud}\nRead this.\n:::\n:::";
        expect(scanBlocks(allowed).errors).toEqual([]);
        expect(renderBlocks(allowed, "web").markdown).toContain('<aside class="readaloud">');
        const nested = "::: {.readaloud}\n::: {.handout #letter title=Letter}\nWords.\n:::\n:::";
        expect(scanBlocks(nested).errors.map((one) => one.rule)).toContain("content.player-nested");
    });
    it("rejects a handout in a spoiler heading and a spoiler class on a player block", () => {
        const source =
            "## Hidden {#hidden .spoiler}\n::: {.handout #letter title=Letter}\nWords.\n:::";
        expect(scanBlocks(source).errors.map((one) => one.rule)).toContain(
            "content.handout-in-spoiler",
        );
        expect(
            scanBlocks("::: {.readaloud .spoiler}\nWords.\n:::").errors.map((one) => one.rule),
        ).toContain("content.player-holds-spoiler");
    });
});
