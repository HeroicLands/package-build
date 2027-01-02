// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { scanBlocks } from "../engine/content-blocks.mjs";
import { CONTENT_BLOCK_RULES } from "../engine/rules-content-blocks.mjs";

describe("block diagnostic rules", () => {
    it.each([
        [":::secret\n\n:::", "content.block-empty", 1],
        [":::unknown\nBody\n:::", "content.block-unknown", 1],
        [":::secret\nOuter\n:::secret\nInner\n:::\n:::", "content.block-nested-spoiler", 3],
        [":::secret title=hidden\nBody\n:::", "content.block-attributes-braces", 1],
        [":::secret\nBody", "content.block-unclosed", 1],
        [":::secret\n# Heading\nBody\n:::", "content.block-page-heading", 2],
    ])("codes the actual block error for %s", (source, rule, line) => {
        expect(scanBlocks(source).errors).toContainEqual(
            expect.objectContaining({ rule, line, column: 1 }),
        );
        expect(CONTENT_BLOCK_RULES.some((entry) => entry.code === rule)).toBe(true);
    });

    it("preserves distinct rules from the shared attribute parser", () => {
        const errors = scanBlocks(':::secret {.bad! onclick="bad"}\nBody\n:::').errors;
        expect(errors.map(({ rule }) => rule)).toEqual([
            "content.attribute-class-invalid",
            "content.attribute-event-handler",
        ]);
        expect(errors.every(({ line, column }) => line === 1 && column === 1)).toBe(true);
    });

    it("passes a nested verse finding through without changing its code", () => {
        const errors = scanBlocks(":::secret\n:::verse\nA\tB\n:::\n:::").errors;
        expect(errors).toContainEqual(
            expect.objectContaining({ rule: "content.verse-tab", line: 3 }),
        );
    });
});
