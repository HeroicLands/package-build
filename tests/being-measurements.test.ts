/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { parseBeingHeight, parseBeingWeight } from "../engine/being-measurements.mjs";
import { noteInfobox } from "../engine/infobox.mjs";
import { lintNote, lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { FRONTMATTER_PEOPLE_DIAGNOSTIC_RULES } from "../engine/rules-frontmatter-people.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

function findings(data: object) {
    return lintNote(
        {
            file: "Being.md",
            raw: "---\ntype: being\ndata:\n  height: bad\n  weight: bad\n---\n",
            fm: { type: "being", data },
        },
        { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY },
    );
}

describe("being measurements", () => {
    it("reads metric and imperial height to the nearest inch", () => {
        expect(parseBeingHeight(1.91)).toBe(75);
        expect(parseBeingHeight("1.91m")).toBe(75);
        expect(parseBeingHeight("1.91 m")).toBe(75);
        expect(parseBeingHeight("6' 3\"")).toBe(75);
        expect(parseBeingHeight("6'3\"")).toBe(75);
        expect(parseBeingHeight("6'")).toBe(72);
        for (const value of [
            "6' 12\"",
            "1.91",
            "191cm",
            "6 feet",
            -1,
            1e30,
            "9".repeat(320) + "m",
            {},
        ])
            expect(parseBeingHeight(value)).toBeNull();
    });

    it("reads metric and imperial weight to the nearest pound", () => {
        expect(parseBeingWeight(85)).toBe(187);
        expect(parseBeingWeight("85kg")).toBe(187);
        expect(parseBeingWeight("85 kg")).toBe(187);
        expect(parseBeingWeight("187lbs")).toBe(187);
        expect(parseBeingWeight("187 lbs")).toBe(187);
        for (const value of [
            "85",
            "85g",
            "187lb",
            "187.5 lbs",
            -1,
            1e30,
            "9".repeat(320) + "kg",
            {},
        ])
            expect(parseBeingWeight(value)).toBeNull();
    });

    it("shows either input unit in imperial without a second conversion", () => {
        for (const data of [
            { height: 1.91, weight: 85 },
            { height: "1.91m", weight: "85kg" },
            { height: "6' 3\"", weight: "187 lbs" },
        ]) {
            const box = noteInfobox({ type: "being", name: { full: "Someone" }, data });
            const appearance = box.sections[0].rows.find(
                (row: { label: string }) => row.label === "Appearance",
            );
            expect(appearance.value).toEqual(["6′ 3″", "187 lbs"]);
        }
    });

    it("validates being units while keeping Item gear weight numeric", () => {
        expect(findings({ height: "6' 3\"", weight: "187 lbs" })).toEqual([]);
        expect(findings({ height: "1.91m", weight: "85kg" })).toEqual([]);
        const invalid = findings({ height: "6' 12\"", weight: "85 stones" });
        expect(invalid).toHaveLength(2);
        expect(invalid.map((finding) => finding.message).join(" ")).toContain("data.height");
        expect(invalid.map((finding) => finding.message).join(" ")).toContain("data.weight");
        expect(invalid.map((finding) => finding.line)).toEqual([4, 5]);
    });
});

it("assigns distinct measurement rules only to the verified owning note", () => {
    const note = {
        file: "Being.md",
        address: "sample-sohl-being-hero",
        raw: "---\ntype: being\nshortcode: hero\ndata:\n  height: bad\n  weight: bad\n---\n",
        fm: { type: "being", shortcode: "hero", data: { height: "bad", weight: "bad" } },
    };
    const options = {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        addressContext: { package: "sample" },
    };
    const own = lintNote(note, options).filter((finding) =>
        finding.rule?.startsWith("frontmatter.being-"),
    );
    expect(own).toMatchObject([
        { rule: "frontmatter.being-height-invalid", address: note.address, line: 5 },
        { rule: "frontmatter.being-weight-invalid", address: note.address, line: 6 },
    ]);
    const forged = lintNote({ ...note, address: "sample-sohl-being-someoneelse" }, options).filter(
        (finding) => finding.rule?.startsWith("frontmatter.being-"),
    );
    expect(forged).toHaveLength(2);
    expect(forged.every((finding) => finding.address === undefined)).toBe(true);
});

it("suppresses only the selected measurement on the verified note", () => {
    const address = "sample-sohl-being-hero";
    const note = {
        file: "Being.md",
        address,
        raw: "---\ntype: being\nshortcode: hero\ndata:\n  height: bad\n  weight: bad\n---\n",
        fm: { type: "being", shortcode: "hero", data: { height: "bad", weight: "bad" } },
    };
    const tracker = createExceptionTracker({
        rules: createDiagnosticRuleRegistry(FRONTMATTER_PEOPLE_DIAGNOSTIC_RULES),
        contentPackage: "sample",
        entries: [
            {
                rule: "frontmatter.being-height-invalid",
                address: "being-hero",
                reason: "Documented",
            },
        ],
    });
    const index = {
        notes: [note],
        contentPackage: "sample",
        types: new Set(["being"]),
        packages: new Set(["sample"]),
    };
    const result = lintFrontmatter(index, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        exceptionTracker: tracker,
    });
    expect(result.findings.map((finding) => finding.rule)).not.toContain(
        "frontmatter.being-height-invalid",
    );
    expect(result.findings.map((finding) => finding.rule)).toContain(
        "frontmatter.being-weight-invalid",
    );
});

it("does not waive a tie that shows a spoiler membership", () => {
    const address = "sample-sohl-being-hero";
    const note = {
        file: "Being.md",
        address,
        raw: "---\ntype: being\nshortcode: hero\ndata:\n  affiliations:\n    guild: {secret: true}\n  socialTies:\n    affiliation-guild: friend\n---\n",
        fm: {
            type: "being",
            shortcode: "hero",
            data: {
                affiliations: { guild: { secret: true } },
                socialTies: { "affiliation-guild": "friend" },
            },
        },
    };
    const tracker = createExceptionTracker({
        rules: createDiagnosticRuleRegistry(FRONTMATTER_PEOPLE_DIAGNOSTIC_RULES),
        contentPackage: "sample",
        entries: [
            {
                rule: "frontmatter.social-tie-spoiler-membership",
                address: "being-hero",
                reason: "Documented",
            },
        ],
    });
    const index = {
        notes: [note],
        contentPackage: "sample",
        types: new Set(["being", "affiliation"]),
        packages: new Set(["sample"]),
        addressHit: () => true,
    };
    const result = lintFrontmatter(index, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        exceptionTracker: tracker,
        references: true,
    });
    expect(result.findings).toContainEqual(
        expect.objectContaining({
            rule: "frontmatter.social-tie-spoiler-membership",
            address,
            severity: "error",
        }),
    );
    expect(tracker.audit()).toContainEqual({ index: 0, kind: "unused-exception" });
    const permissive = {
        supportsRule: () => true,
        registerNotes: () => {},
        suppress: () => true,
    };
    expect(
        lintFrontmatter(index, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            exceptionTracker: permissive,
            references: true,
        }).findings,
    ).toContainEqual(
        expect.objectContaining({ rule: "frontmatter.social-tie-spoiler-membership", address }),
    );
});
