/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A weapon's `weaponCategory` and a skill's `combatManeuvers` are declared in
 * the stock item fields, checked against their closed lists and shape in both
 * compilation and the frontmatter check, and a weapon's category is its
 * knowledgebase category in the content index and on its page.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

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
import { collectContentIndex } from "../engine/content-index.mjs";
import { contentPage } from "../engine/site-page.mjs";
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
    it("is declared once on weapon gear, as the type's knowledgebase category", () => {
        const fields = ITEM_FIELDS.weapongear as readonly any[];
        expect(fields.filter((field) => field.to === "weaponCategory")).toHaveLength(1);
        expect(kbcatField(fields)?.to).toBe("weaponCategory");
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

    it("accepts a kbcat naming the same category and refuses one naming another", () => {
        expect(
            build("weapongear", { kbcat: "sword", system: { weaponCategory: "sword" } })
                .weaponCategory,
        ).toBe("sword");
        expect(build("weapongear", { kbcat: "blown" }).weaponCategory).toBeNull();
        expect(() =>
            build("weapongear", { kbcat: "club", system: { weaponCategory: "sword" } }),
        ).toThrow(
            expect.objectContaining({
                message: expect.stringContaining("disagrees with its weaponCategory"),
                keyPath: ["sohl", "kbcat"],
            }),
        );
        const { findings } = lint("weapongear", [
            "  kbcat: club",
            "  system:",
            "    weaponCategory: sword",
        ]);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ line: 7, severity: "error" });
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
    const tables = { itemFields: ITEM_FIELDS, itemFieldsBySystem: {} };

    it("writes a weapon's category as its kbcat, from whichever position states it", () => {
        const fromSystem: any = { type: "weapongear", sohl: { system: { weaponCategory: "axe" } } };
        applyDerivedKbcat(fromSystem, tables);
        expect(fromSystem.sohl.kbcat).toBe("axe");
        const fromBlock: any = { type: "weapongear", sohl: { weaponCategory: "bow" } };
        applyDerivedKbcat(fromBlock, tables);
        expect(fromBlock.sohl.kbcat).toBe("bow");
    });

    it("leaves an authored kbcat, an unstated category and other types alone", () => {
        const authored: any = {
            type: "weapongear",
            sohl: { kbcat: "blown", system: { weaponCategory: "axe" } },
        };
        applyDerivedKbcat(authored, tables);
        expect(authored.sohl.kbcat).toBe("blown");
        for (const fm of [
            { type: "weapongear", sohl: {} },
            { type: "weapongear", sohl: { system: { weaponCategory: "" } } },
            { type: "weapongear", sohl: { system: { weaponCategory: null } } },
            { type: "armorgear", sohl: { system: { weaponCategory: "axe" } } },
        ] as any[]) {
            applyDerivedKbcat(fm, tables);
            expect(fm.sohl).not.toHaveProperty("kbcat");
        }
        const noBlock: any = { type: "weapongear", weaponCategory: "axe" };
        applyDerivedKbcat(noBlock, tables);
        expect(noBlock).toEqual({ type: "weapongear", weaponCategory: "axe" });
        const noTables: any = { type: "weapongear", sohl: { weaponCategory: "axe" } };
        applyDerivedKbcat(noTables, undefined);
        expect(noTables.sohl).not.toHaveProperty("kbcat");
    });

    it("derives nothing from a category outside the closed list", () => {
        for (const fm of [
            { type: "weapongear", sohl: { system: { weaponCategory: "sabre" } } },
            { type: "weapongear", sohl: { weaponCategory: "Sword" } },
        ] as any[]) {
            applyDerivedKbcat(fm, tables);
            expect(fm.sohl).not.toHaveProperty("kbcat");
        }
    });

    it("asks each system's block of that system's registry", () => {
        const fm: any = {
            type: "weapongear",
            sohl: { weaponCategory: "axe" },
            hm3: { weaponCategory: "club" },
        };
        applyDerivedKbcat(fm, {
            itemFields: {},
            itemFieldsBySystem: { hm3: { weapongear: ITEM_FIELDS.weapongear } },
        });
        expect(fm.hm3.kbcat).toBe("club");
        expect(fm.sohl).not.toHaveProperty("kbcat");
    });

    describe("in the content index", () => {
        const roots: string[] = [];
        afterAll(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

        it("records the derived kbcat and keeps the authored frontmatter", () => {
            const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "derived-kbcat-")));
            roots.push(root);
            const file = path.join(root, "Broadsword.md");
            fs.writeFileSync(
                file,
                [
                    "---",
                    "type: weapongear",
                    "shortcode: brsw",
                    "name: {full: Broadsword}",
                    "sohl:",
                    "  system:",
                    "    weaponCategory: sword",
                    "---",
                    "A broad, straight blade.",
                    "",
                ].join("\n"),
            );
            const parsed = new Map();
            const records = collectContentIndex(root, {
                contentPackage: "demo",
                skipDirectories: [],
                parsed,
                problems: [],
                itemFieldTables: tables,
            });
            const record = records.find((entry: any) => entry.shortcode === "brsw");
            expect(record?.sohl?.kbcat).toBe("sword");
            expect(parsed.get(file)?.frontmatter.sohl).not.toHaveProperty("kbcat");
        });
    });

    describe("on a content page", () => {
        /**
         * The page `contentPage` publishes one weapon as, under the configuration
         * given, the item field tables when none is given; an explicit
         * `undefined` is no configuration.
         */
        function page(sohlBlock: object, ...given: [config?: object | undefined]) {
            const config = given.length ? given[0] : tables;
            const made = contentPage(
                {
                    fm: {
                        type: "weapongear",
                        shortcode: "brsw",
                        name: { full: "Broadsword" },
                        sohl: sohlBlock,
                    },
                    body: "A broad, straight blade.\n",
                    bodyLine: 8,
                },
                {
                    file: "Gear/Broadsword.md",
                    fileBase: "Broadsword.md",
                    relPath: "Gear/Broadsword.md",
                    folder: "Gear",
                    base: "/demo/",
                    packages: new Set(["demo"]),
                    contentPackage: "demo",
                    sectionPages: new Map(),
                    config,
                },
            );
            expect(made?.page).toBeDefined();
            return made!.page!;
        }

        it("carries the kbcat the weapon's category gives", () => {
            const published = page({ system: { weaponCategory: "sword" } });
            expect(published.fm.sohl.kbcat).toBe("sword");
            expect(published.fm.sohl.system).toEqual({ weaponCategory: "sword" });
        });

        it("leaves a written kbcat naming the same category as written", () => {
            const published = page({ kbcat: "sword", system: { weaponCategory: "sword" } });
            expect(published.fm.sohl).toEqual({
                kbcat: "sword",
                system: { weaponCategory: "sword" },
            });
        });

        it("carries no kbcat without the configuration or from a category outside the list", () => {
            expect(
                page({ system: { weaponCategory: "sword" } }, undefined).fm.sohl,
            ).not.toHaveProperty("kbcat");
            expect(page({ system: { weaponCategory: "sabre" } }).fm.sohl).not.toHaveProperty(
                "kbcat",
            );
        });
    });
});
