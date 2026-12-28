/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";

import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

const PROLOGUE = {
    type: "death",
    synopsis: "Two porters avoid a girl who sings beside a dying pilgrim.",
    question: "Why do the porters keep away from the girl?",
};
const TOPOTHESIA = {
    synopsis: "Four rivers run from a wall of ice to three seas.",
    viewpoint: "omniscient",
    timeOfDay: "predawn",
    vantage: "aerial",
    primarySense: "sight",
};

/** The findings for a setting guide whose opening is described this way. */
const lint = (opening: Record<string, unknown>) =>
    lintFrontmatter({
        type: "doc",
        subType: "settingguide",
        data: { culture: "lore-vedyariclt", ...opening },
    });

/** The findings for a note with this frontmatter. */
const lintFrontmatter = (fm: { type: string; subType: string; data: object }) => {
    const lines = Object.entries(fm).map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
    return lintNote(
        { file: "/tree/note.md", type: fm.type, raw: `---\n${lines.join("\n")}\n---\n`, fm },
        {
            schemas: NOTE_SCHEMAS as any,
            vocabulary: NOTE_VOCABULARY,
            addressContext: { package: "thalorna", system: "note" },
        },
    ) as Array<{ message: string; rule?: string }>;
};

describe("a setting guide describes its opening", () => {
    it("accepts a theme, and refuses one that is not text", () => {
        expect(lint({ theme: "The dead live on what others owe them." })).toEqual([]);
        expect(lint({ theme: ["debt"] })).toHaveLength(1);
    });

    it("accepts a full prologue and topothesia", () => {
        expect(lint({ prologue: PROLOGUE, topothesia: TOPOTHESIA })).toEqual([]);
    });

    it("requires neither", () => {
        expect(lint({})).toEqual([]);
    });

    it.each([
        ["prologue", { ...PROLOGUE, type: "eclipse" }],
        ["topothesia", { ...TOPOTHESIA, viewpoint: "exile" }],
        ["topothesia", { ...TOPOTHESIA, vantage: "treetop" }],
    ])("accepts a new word in an open key of `%s`", (key, value) => {
        expect(lint({ [key]: value })).toEqual([]);
    });

    it.each([
        ["timeOfDay", "teatime"],
        ["primarySense", "sixth"],
    ])("refuses a word outside the closed list of `%s`", (key, value) => {
        const findings = lint({ topothesia: { ...TOPOTHESIA, [key]: value } });
        expect(findings).toHaveLength(1);
        expect(findings[0].message).toContain(value);
    });

    it("refuses a key neither map declares", () => {
        expect(lint({ prologue: { ...PROLOGUE, mood: "quiet" } })).toHaveLength(1);
    });
});

describe("a culture states its stereotype", () => {
    const culture = (data: object) => lintFrontmatter({ type: "lore", subType: "culture", data });

    it("accepts text, and refuses a list", () => {
        expect(culture({ stereotype: "Sea raiders who answer to no law." })).toEqual([]);
        expect(culture({ stereotype: ["raiders"] })).toHaveLength(1);
    });

    it("is not a setting guide's to state", () => {
        expect(lint({ stereotype: "Sea raiders who answer to no law." })).toHaveLength(1);
    });
});

describe("the opening fields and the stereotype keep to their subType", () => {
    it("refuses a prologue on a post", () => {
        const findings = lintFrontmatter({
            type: "doc",
            subType: "post",
            data: { date: "2026-12-01", prologue: PROLOGUE },
        });
        expect(findings.map((finding) => finding.rule)).toEqual(["settingguide.opening-scope"]);
    });

    it.each([
        ["theme", "The dead live on what others owe them."],
        ["topothesia", TOPOTHESIA],
    ])("refuses `%s` on a doc that is not a setting guide", (key, value) => {
        const findings = lintFrontmatter({
            type: "doc",
            subType: "reference",
            data: { [key]: value },
        });
        expect(findings.map((finding) => finding.rule)).toEqual(["settingguide.opening-scope"]);
    });

    it.each([
        ["theme", "The dead live on what others owe them."],
        ["prologue", PROLOGUE],
        ["topothesia", TOPOTHESIA],
    ])("refuses `%s` on a racial guide", (key, value) => {
        const findings = lintFrontmatter({
            type: "doc",
            subType: "racialguide",
            data: { culture: "lore-vedyariclt", [key]: value },
        });
        expect(findings.map((finding) => finding.rule)).toEqual(["settingguide.opening-scope"]);
    });

    it("accepts a racial guide that states none of them", () => {
        expect(
            lintFrontmatter({
                type: "doc",
                subType: "racialguide",
                data: { culture: "lore-vedyariclt" },
            }),
        ).toEqual([]);
    });

    it("refuses a stereotype on a deity", () => {
        const findings = lintFrontmatter({
            type: "lore",
            subType: "deity",
            data: { stereotype: "Sea raiders who answer to no law." },
        });
        expect(findings.map((finding) => finding.rule)).toEqual(["culture.stereotype-scope"]);
    });

    it("accepts a setting guide with every opening field", () => {
        expect(
            lint({
                theme: "The dead live on what others owe them.",
                prologue: PROLOGUE,
                topothesia: TOPOTHESIA,
            }),
        ).toEqual([]);
    });

    it("accepts a setting guide and a culture that state none of them", () => {
        expect(lint({})).toEqual([]);
        expect(lintFrontmatter({ type: "lore", subType: "culture", data: {} })).toEqual([]);
    });
});
