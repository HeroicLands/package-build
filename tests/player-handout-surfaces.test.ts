/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { markupAnchorFindings } from "../engine/anchors.mjs";
import { extractableHandouts, hasAdventureHandouts } from "../engine/player-handouts.mjs";
import { buildJournalEntry } from "../engine/journals.mjs";
import { renderBlocks, scanBlocks } from "../engine/content-blocks.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";

const letter = (id: string, text: string) => `::: {.handout #${id} title="Letter"}\n${text}\n:::`;
const page = (body: string, type = "scenario", subType = "adventure") => ({
    body,
    fm: { type, subType },
});

describe("handout publication", () => {
    it.each([
        letter("letter", "Second letter."),
        "## Existing page {#letter}\n\nExisting prose.",
        "[An inline target]{#letter}",
    ])("keeps a colliding handout inline beside %s", (other) => {
        const markdown = `${letter("letter", "First letter.")}\n\n${other}`;
        expect(extractableHandouts(markdown)).toEqual([]);
        expect(markupAnchorFindings(markdown)).toEqual([
            expect.objectContaining({
                rule: "content.handout-anchor-duplicate",
                severity: "warning",
                line: 5,
            }),
        ]);
        const entry = buildJournalEntry({
            id: "story00000000000",
            name: "Story",
            markdown,
            playerHandouts: true,
        });
        const html = entry.pages.map((one) => one.text.content).join("\n");
        expect(html).toContain("First letter.");
        expect(entry.pages.some((one) => one.ownership?.default === 2)).toBe(false);
    });

    it("still extracts unrelated handouts when another id collides", () => {
        const markdown = [
            letter("letter", "First."),
            letter("letter", "Second."),
            letter("receipt", "Receipt."),
        ].join("\n\n");
        expect(extractableHandouts(markdown).map((one) => one.id)).toEqual(["receipt"]);
    });

    it("keeps ordinary duplicate-anchor errors beside the handout warning", () => {
        const markdown = `${letter("letter", "First.")}\n\n[One]{#letter} [Two]{#letter}`;
        expect(markupAnchorFindings(markdown).map((one) => one.rule)).toEqual([
            "content.handout-anchor-duplicate",
            "content.markup-anchor-duplicate",
        ]);
    });

    it("does not extract a handout that contains a spoiler", () => {
        expect(extractableHandouts(letter("letter", ":::secret\nHidden.\n:::"))).toEqual([]);
    });

    it("limits whole-site fallback to adventures with a handout at any depth", () => {
        const nested = `::: {.wide}\n${letter("letter", "Visible.")}\n:::`;
        expect(hasAdventureHandouts(page(nested))).toBe(true);
        expect(extractableHandouts(nested)[0].start).toBe(1);
        expect(hasAdventureHandouts(page("::: {.wide}\nOrdinary prose.\n:::"))).toBe(false);
        expect(hasAdventureHandouts(page(nested, "lore", "handout"))).toBe(false);
        expect(hasAdventureHandouts(page(`:::secret\n${nested}\n:::`))).toBe(true);
    });

    it("keeps the title in the scanned block, rendered aside, and extracted page", () => {
        const markdown = letter("letter", "Visible.");
        const block = scanBlocks(markdown).blocks[0];
        expect(block.title).toBe("Letter");
        expect(block.attributes.title).toBeUndefined();
        const html = renderBlocks(markdown, "site").markdown;
        expect(html).toContain("<strong>Letter</strong>");
        const entry = buildJournalEntry({
            id: "story00000000000",
            name: "Story",
            markdown,
            playerHandouts: true,
        });
        const page = entry.pages.find((one) => one.ownership?.default === 2);
        expect(page?.name).toBe("Letter");
        expect(entry.pages.map((one) => one.text.content).join("\n")).not.toContain("undefined");
    });

    it("prints titled player boxes without inventing a read-aloud label", () => {
        const handout = markdownToTypst(letter("letter", "Visible."));
        expect(handout).toContain('fill: rgb("f3f4f6")');
        expect(handout).toContain('stroke: (left: 2pt + rgb("6b7280"))');
        expect(handout).toContain('#text(weight: "bold")[Letter]');
        const readaloud = markdownToTypst("::: {.readaloud}\nVisible.\n:::");
        expect(readaloud).toContain('fill: rgb("f3f4f6")');
        expect(readaloud).not.toContain("Read aloud");
    });
});
