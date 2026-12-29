/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { checkDataKeys } from "../engine/data-keys.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { DATA_KEY_RULES } from "../engine/rules-data-keys.mjs";

const fields = [
    {
        name: "profile",
        kind: "map",
        fields: [
            { name: "mode", kind: "string", allowed: ["red", "blue"] },
            { name: "title", kind: "string", shape: "a title", required: true },
            { name: "details", kind: "list", shape: "a list" },
        ],
    },
];

const makeNote = (shortcode: string, address: string) => ({
    file: `/tree/${shortcode}.md`,
    type: "lore",
    address,
    raw: `---\ntype: lore\nshortcode: ${shortcode}\ndata:\n  profile:\n    mode: green\n    details: wrong\n    extra: value\n---\n`,
    fm: {
        type: "lore",
        shortcode,
        data: { profile: { mode: "green", details: "wrong", extra: "value" } },
    },
});

describe("nested data diagnostic rules", () => {
    it("identifies unknown keys, missing fields, invalid shapes and vocabulary independently", () => {
        const findings = checkDataKeys(makeNote("one", "demo-note-lore-one"), fields);
        expect(findings.map(({ rule }) => rule)).toEqual([
            "data-key.unknown",
            "data-key.allowed",
            "data-key.required",
            "data-key.shape",
        ]);
    });

    it("suppresses the selected rule only for its verified source note", () => {
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...DATA_KEY_RULES]),
            contentPackage: "demo",
            entries: [
                { rule: "data-key.allowed", address: "demo-note-lore-one", reason: "Example." },
            ],
        });
        const notes = [
            makeNote("one", "demo-note-lore-one"),
            makeNote("two", "demo-note-lore-two"),
            makeNote("three", "demo-note-lore-wrong"),
        ];
        const result = lintFrontmatter({ notes, contentPackage: "demo", types: ["lore"] } as any, {
            schemas: { lore: [] } as any,
            vocabulary: { lore: { data: fields } },
            references: false,
            exceptionTracker: tracker,
        });
        const findings = result.findings.filter(({ rule }) => rule?.startsWith("data-key."));
        expect(
            findings.filter(({ file }) => file === "/tree/one.md").map(({ rule }) => rule),
        ).toEqual(["data-key.unknown", "data-key.required", "data-key.shape"]);
        expect(findings.filter(({ file }) => file === "/tree/two.md")).toHaveLength(4);
        expect(
            findings
                .filter(({ file }) => file === "/tree/two.md")
                .every(({ address }) => address === "demo-note-lore-two"),
        ).toBe(true);
        expect(findings.filter(({ file }) => file === "/tree/three.md")).toHaveLength(4);
        expect(
            findings
                .filter(({ file }) => file === "/tree/three.md")
                .every(({ address }) => address === undefined),
        ).toBe(true);
        expect(tracker.counts()).toEqual([1]);
    });
});
