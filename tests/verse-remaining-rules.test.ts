/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { scanVerse } from "../engine/content-verse.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { VERSE_REMAINING_RULES } from "../engine/rules-verse-remaining.mjs";

describe("verse div diagnostic rules", () => {
    it("retains distinct shared attribute and div syntax rules", () => {
        const errors = scanVerse(":::verse {.a .a invalid onload=x}\nLine\n:::").errors;
        expect(errors.map(({ rule }) => rule)).toEqual([
            "content.attribute-class-duplicate",
            "content.attribute-assignment-invalid",
            "content.attribute-event-handler",
            "content.verse-attribute-refused",
        ]);
        expect(errors.map(({ line, column }) => [line, column])).toEqual([
            [1, 1],
            [1, 1],
            [1, 1],
            [1, 25],
        ]);
        const unbraced = scanVerse(":::verse lang=en\nLine\n:::").errors;
        expect(unbraced.map(({ rule }) => rule)).toEqual(["content.verse-div-attributes-braces"]);
    });

    it("separates one version, canto-count, and stanza-count findings", () => {
        const block = (body: string) => `::: {.verse work=w}\n${body}\n:::`;
        const single = scanVerse(block("One")).errors;
        expect(single.map(({ rule }) => rule)).toEqual(["content.verse-work-version-required"]);
        const mismatch = scanVerse(
            `${block("One\n\n--- {.canto}\n\nTwo")}\n\n${block("Three")}`,
        ).errors;
        expect(
            mismatch.filter(({ rule }) => rule === "content.verse-work-canto-count"),
        ).toHaveLength(2);
        expect(
            mismatch.filter(({ rule }) => rule === "content.verse-work-stanza-count"),
        ).toHaveLength(0);
        const sharedMismatch = scanVerse(
            `${block("One\n\nTwo\n\n--- {.canto}\n\nThree")}\n\n${block("Four")}`,
        ).errors;
        expect(
            sharedMismatch.filter(({ rule }) => rule === "content.verse-work-canto-count"),
        ).toHaveLength(2);
        expect(
            sharedMismatch.filter(({ rule }) => rule === "content.verse-work-stanza-count"),
        ).toHaveLength(2);
        const expected = [
            "content.verse-div-attributes-braces",
            "content.verse-work-version-required",
            "content.verse-work-canto-count",
            "content.verse-work-stanza-count",
        ];
        expect(VERSE_REMAINING_RULES.map(({ code }) => code)).toEqual(
            expect.arrayContaining(expected),
        );
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(VERSE_REMAINING_RULES),
            contentPackage: "demo",
            entries: [
                {
                    rule: "content.verse-work-canto-count",
                    address: "lore-poem",
                    reason: "Different traditions",
                },
            ],
        });
        tracker.registerNotes(["demo-note-lore-poem"]);
        const unsuppressed = mismatch.filter(
            (finding) => !tracker.suppress({ rule: finding.rule, address: "demo-note-lore-poem" }),
        );
        expect(unsuppressed).toEqual([]);
        const sharedUnsuppressed = sharedMismatch.filter(
            (finding) => !tracker.suppress({ rule: finding.rule, address: "demo-note-lore-poem" }),
        );
        expect(sharedUnsuppressed.map(({ rule }) => rule)).toEqual([
            "content.verse-work-stanza-count",
            "content.verse-work-stanza-count",
        ]);
        expect(tracker.counts()).toEqual([4]);
    });

    it("compares a later canto against the first version that contains it", () => {
        const block = (body: string) => `::: {.verse work=w}\n${body}\n:::`;
        const source = [
            block("One"),
            block("Two\n\n--- {.canto}\n\nThree\n\nFour"),
            block("Five\n\n--- {.canto}\n\nSix\n\nSeven\n\nEight"),
        ].join("\n\n");
        const result = scanVerse(source);
        const stanzaFindings = result.errors.filter(
            ({ rule }) => rule === "content.verse-work-stanza-count",
        );
        expect(stanzaFindings).toHaveLength(2);
        expect(stanzaFindings.map(({ line }) => line)).toEqual([
            result.blocks[1].start + 1,
            result.blocks[2].start + 1,
        ]);
        expect(stanzaFindings.every(({ message }) => message.includes("canto 2"))).toBe(true);
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(VERSE_REMAINING_RULES),
            contentPackage: "demo",
            entries: [
                {
                    rule: "content.verse-work-canto-count",
                    address: "lore-poem",
                    reason: "Different traditions",
                },
            ],
        });
        tracker.registerNotes(["demo-note-lore-poem"]);
        expect(
            result.errors.filter(
                (finding) =>
                    !tracker.suppress({ rule: finding.rule, address: "demo-note-lore-poem" }),
            ),
        ).toEqual(stanzaFindings);
    });
});
