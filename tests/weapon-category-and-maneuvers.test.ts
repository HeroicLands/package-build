/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A weapon's `weaponCategory` and a skill's `combatManeuvers` are declared in
 * the stock item fields, checked against their closed lists and shape in both
 * compilation and the frontmatter check.
 */

import { describe, expect, it } from "vitest";

import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { ITEM_BUILDERS } from "../sohl/item-builders.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { WEAPON_CATEGORIES } from "../sohl/weapon-categories.mjs";
import { IMPACT_ASPECTS } from "../sohl/impact-aspects.mjs";
import {
    COMBAT_MANEUVER_SHAPE,
    LEAF_KINDS,
    REQUIRED_MANEUVER_KEYS,
    combatManeuverFindings,
} from "../sohl/combat-maneuver-shape.mjs";
import * as sohl from "../sohl/index.mjs";
import { applyDerivedKbcat, kbcatField } from "../engine/derived-kbcat.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { readMatter } from "../engine/note-matter.mjs";

/** Build one type's `system` block from a bare `sohl:` block. */
const build = (type: string, block: object = {}, fm: object = {}) =>
    (ITEM_BUILDERS as any)[type].system({ type, sohl: block, ...fm });

/** The located findings the frontmatter check reports on one authored note. */
function lint(type: string, lines: string[]) {
    const raw = [
        "---",
        `type: ${type}`,
        "shortcode: test",
        "name: {full: Test}",
        ...(type === "skill" ? ["subType: combat"] : ["data: {kind: miscgear}"]),
        "sohl:",
        ...lines,
        "---",
    ].join("\n");
    const fm = readMatter(raw).data;
    const findings: any[] = lintNote(
        { file: "Note.md", type, raw, fm } as any,
        { schemas: NOTE_SCHEMAS, index: { notes: [], shortcodeHit: () => null } } as any,
    );
    return {
        fm,
        findings: findings.filter((finding) =>
            /weaponCategory|kbcat|combatManeuvers/.test(finding.message),
        ),
    };
}

/** A maneuver stating only the required keys. */
const MANEUVER = Object.freeze({ shortcode: "hook", name: "Hook", weaponCategory: ["trip"] });

describe("the closed lists", () => {
    it("are the lists the shape check reads, and reach the sohl barrel", () => {
        expect(sohl.WEAPON_CATEGORIES).toBe(WEAPON_CATEGORIES);
        expect(sohl.IMPACT_ASPECTS).toBe(IMPACT_ASPECTS);
        expect(Object.isFrozen(WEAPON_CATEGORIES)).toBe(true);
        expect(new Set(WEAPON_CATEGORIES).size).toBe(WEAPON_CATEGORIES.length);
        expect(WEAPON_CATEGORIES).toHaveLength(31);
        expect(IMPACT_ASPECTS).toEqual(["blunt", "edged", "piercing", "fire"]);
    });

    it("gives every maneuver leaf a declared kind", () => {
        const leaves = (shape: object): string[] =>
            Object.values(shape).flatMap((kind) =>
                typeof kind === "string" ? [kind] : leaves(kind as object),
            );
        for (const kind of leaves(COMBAT_MANEUVER_SHAPE)) expect(LEAF_KINDS).toContain(kind);
        for (const key of REQUIRED_MANEUVER_KEYS) expect(COMBAT_MANEUVER_SHAPE).toHaveProperty(key);
    });
});

describe("a weapon's weaponCategory", () => {
    it("is declared once on weapon gear without deriving a listing category", () => {
        const fields = ITEM_FIELDS.weapongear as readonly any[];
        expect(fields.filter((field) => field.to === "weaponCategory")).toHaveLength(1);
        expect(kbcatField(fields)).toBeUndefined();
        for (const [type, declared] of Object.entries(ITEM_FIELDS)) {
            if (type === "weapongear") continue;
            expect(kbcatField(declared as readonly any[]), type).toBeUndefined();
        }
        expect(NOTE_SCHEMAS.weapongear).toContain(
            fields.find((field) => field.to === "weaponCategory"),
        );
    });

    it.each(WEAPON_CATEGORIES.map((category) => [category]))(
        "compiles the valid category %s",
        (category) => {
            expect(build("weapongear", { system: { weaponCategory: category } })).toMatchObject({
                weaponCategory: category,
            });
            expect(build("weapongear", { weaponCategory: category }).weaponCategory).toBe(category);
        },
    );

    it("compiles null when the weapon states none", () => {
        expect(build("weapongear").weaponCategory).toBeNull();
        expect(build("weapongear", { system: { weaponCategory: null } }).weaponCategory).toBeNull();
    });

    it.each(["sabre", "", "Sword", 3, ["sword"], { sword: true }].map((value) => [value]))(
        "refuses %j at its authored location",
        (value) => {
            expect(() => build("weapongear", { system: { weaponCategory: value } })).toThrow(
                expect.objectContaining({
                    message: expect.stringContaining("Invalid weapongear weaponCategory"),
                    keyPath: ["sohl", "system", "weaponCategory"],
                }),
            );
            expect(() => build("weapongear", { weaponCategory: value })).toThrow(
                expect.objectContaining({ keyPath: ["sohl", "weaponCategory"] }),
            );
        },
    );

    it("is refused in the frontmatter check at the authored line", () => {
        const { fm, findings } = lint("weapongear", ["  system:", "    weaponCategory: sabre"]);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ file: "Note.md", line: 8, severity: "error" });
        expect(findings[0].message).toContain('Invalid weapongear weaponCategory "sabre"');
        expect(() => ITEM_BUILDERS.weapongear.system(fm as object)).toThrow(
            /Invalid weapongear weaponCategory "sabre"/,
        );
        expect(lint("weapongear", ["  system:", "    weaponCategory: sword"]).findings).toEqual([]);
    });
});

describe("a skill's combatManeuvers", () => {
    it("is declared once on skills", () => {
        const fields = ITEM_FIELDS.skill as readonly any[];
        expect(fields.filter((field) => field.to === "combatManeuvers")).toHaveLength(1);
        expect(NOTE_SCHEMAS.skill).toContain(
            fields.find((field) => field.to === "combatManeuvers"),
        );
    });

    it("compiles a valid block as authored", () => {
        const maneuvers = [
            {
                ...MANEUVER,
                aspects: ["blunt", null],
                traits: { anything: "goes" },
                addlTAs: { impact: 0, action: 1, setup: 2, precision: 0 },
                impact: { modifier: -2 },
                spread: { modifier: 0.5 },
                attack: { disabled: false, modifier: -10, successLevelMod: 0 },
                defense: {
                    block: { disabled: true },
                    counterstrike: { modifier: 5, successLevelMod: -1 },
                },
            },
            { shortcode: "lock", name: "Lock", weaponCategory: ["hold", "grab"], aspects: [] },
        ];
        expect(combatManeuverFindings(maneuvers)).toEqual([]);
        expect(
            build("skill", { subType: "combat", system: { combatManeuvers: maneuvers } })
                .combatManeuvers,
        ).toEqual(maneuvers);
        expect(build("skill", { subType: "combat", combatManeuvers: [MANEUVER] })).toMatchObject({
            combatManeuvers: [MANEUVER],
        });
        expect(
            lint("skill", [
                "  system:",
                "    combatManeuvers:",
                "      - shortcode: hook",
                "        name: Hook",
                "        weaponCategory: [trip]",
            ]).findings,
        ).toEqual([]);
    });

    it("compiles a fresh empty list when the skill teaches none", () => {
        const first = build("skill", { subType: "combat" });
        const second = build("skill", { subType: "combat", system: { combatManeuvers: null } });
        expect(first.combatManeuvers).toEqual([]);
        expect(second.combatManeuvers).toEqual([]);
        expect(first.combatManeuvers).not.toBe(second.combatManeuvers);
    });

    it.each([
        ["a block that is not a list", { shortcode: "hook" }],
        ["a maneuver that is not a map", ["hook"]],
        ["a missing name", [{ shortcode: "hook", weaponCategory: ["trip"] }]],
        ["a malformed shortcode", [{ ...MANEUVER, shortcode: "Hook-1" }]],
        ["an empty category list", [{ ...MANEUVER, weaponCategory: [] }]],
        ["an unknown category", [{ ...MANEUVER, weaponCategory: ["trip", "sabre"] }]],
        ["an unknown aspect", [{ ...MANEUVER, aspects: ["cold"] }]],
        ["an undeclared key", [{ ...MANEUVER, reach: 2 }]],
        ["an undeclared nested key", [{ ...MANEUVER, defense: { parry: {} } }]],
        ["a negative count", [{ ...MANEUVER, addlTAs: { setup: -1 } }]],
        ["a fractional modifier", [{ ...MANEUVER, attack: { modifier: 1.5 } }]],
        ["a repeated shortcode", [MANEUVER, { ...MANEUVER, name: "Second" }]],
    ] as const)("refuses %s with the shape check's first finding, located", (_label, value) => {
        const [first] = combatManeuverFindings(value);
        expect(first).toBeDefined();
        expect(() =>
            build("skill", { subType: "combat", system: { combatManeuvers: value } }),
        ).toThrow(
            expect.objectContaining({
                message: `Invalid skill ${first.message}`,
                keyPath: ["sohl", "system", "combatManeuvers", ...first.path],
            }),
        );
        expect(() => build("skill", { subType: "combat", combatManeuvers: value })).toThrow(
            expect.objectContaining({
                keyPath: ["sohl", "combatManeuvers", ...first.path],
            }),
        );
    });

    it("reports every departure from the shape, in authored order", () => {
        const findings = combatManeuverFindings([
            { shortcode: "hook", weaponCategory: ["sabre"], reach: 2 },
            { ...MANEUVER },
        ]);
        expect(findings.map((finding) => finding.path)).toEqual([
            [0],
            [0, "weaponCategory", 0],
            [0, "reach"],
            [1, "shortcode"],
        ]);
    });

    it("is refused in the frontmatter check at the offending key", () => {
        const { findings } = lint("skill", [
            "  system:",
            "    combatManeuvers:",
            "      - shortcode: hook",
            "        name: Hook",
            "        weaponCategory: [trip]",
            "        reach: 2",
        ]);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ file: "Note.md", line: 12, severity: "error" });
        expect(findings[0].message).toContain("combatManeuvers[0].reach");
    });
});

describe("the derived knowledgebase category", () => {
    it("does not derive a listing category from a weapon's system category", () => {
        const fm: any = { type: "weapongear", sohl: { system: { weaponCategory: "sword" } } };
        applyDerivedKbcat(fm, { itemFields: ITEM_FIELDS });
        expect(fm.data?.category).toBeUndefined();
    });
});
