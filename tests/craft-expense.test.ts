/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import {
    calculateCraftExpenses,
    craftSkillExpense,
    validateCraftExpense,
} from "../sohl/craft-expense.mjs";

const ceramic = { valuePerDay: 6, costPerDay: 3, hoursPerDay: 10 };
const glass = { valuePerDay: 6, costPerDay: 2.5, hoursPerDay: 10 };
const skill = (shortcode: string, expense: object = ceramic) => ({
    type: "skill",
    subType: "craft",
    shortcode,
    sohl: { craft: { expense } },
});

describe("indexed craft expenses", () => {
    it("keeps exact fractional values without rounding", () => {
        expect(calculateCraftExpenses(9, ceramic)).toEqual({ cost: 4.5, time: 15 });
        expect(calculateCraftExpenses(2.5, glass)).toEqual({ cost: 25 / 24, time: 25 / 6 });
        expect(() =>
            calculateCraftExpenses(Number.MAX_VALUE, { ...ceramic, hoursPerDay: Number.MAX_VALUE }),
        ).toThrow(/finite/);
    });

    it("resolves local and dependency skill records in shortcode lookup order", () => {
        const local = { ...skill("cmcs"), address: { canonical: "relics-sohl-skill-cmcs" } };
        const foreign = skill("glas", glass);
        const records = [local];
        const index = new Map([["sohl-sohl-skill-glas", foreign]]);
        expect(craftSkillExpense(records, index, "cmcs")).toEqual(ceramic);
        expect(craftSkillExpense(records, index, "glas")).toEqual(glass);
        records.push({
            type: "skill",
            subType: "craft",
            shortcode: "other",
            address: { canonical: "relics-sohl-skill-other" },
        } as any);
        expect(craftSkillExpense(records, index, "other")).toBeUndefined();
        expect(craftSkillExpense(records, index, "missing")).toBeUndefined();
        records.push({ ...skill("glas"), address: { canonical: "relics-sohl-skill-glas" } });
        expect(craftSkillExpense(records, index, "glas")).toEqual(ceramic);
    });

    it("restricts local GM tags and dependency GM projections to private audiences", () => {
        const records = [{ ...skill("local"), tags: ["gm"], package: "relics" }];
        const index = new Map([
            ["sohl-sohl-skill-remote", { ...skill("remote", glass), gm: true }],
        ]);
        for (const code of ["local", "remote"]) {
            expect(() => craftSkillExpense(records, index, code)).toThrow(
                /not available to the spoiler-free view/,
            );
        }
        expect(craftSkillExpense(records, index, "local", { audience: "all" })).toEqual(ceramic);
        expect(craftSkillExpense(records, index, "remote", { audience: "all" })).toEqual(glass);
    });

    it("checks the audience only of a producer that names exactly one skill", () => {
        const foreign = new Map([
            ["rates-sohl-skill-glas", { ...skill("glas", glass), gm: true }],
            ["other-sohl-skill-glas", { ...skill("glas", ceramic), gm: true }],
        ]);
        expect(craftSkillExpense([], foreign, "glas")).toBeUndefined();
        expect(craftSkillExpense([], foreign, "absent")).toBeUndefined();
    });

    it("takes distinct dependency producers as written while deduplicating their address aliases", () => {
        const foreign = new Map([
            ["rates-sohl-skill-glas", skill("glas", glass)],
            ["rates-note-skill-glas", skill("glas", glass)],
        ]);
        expect(craftSkillExpense([], foreign, "glas")).toEqual(glass);
        foreign.set("other-sohl-skill-glas", skill("glas", ceramic));
        expect(craftSkillExpense([], foreign, "glas")).toBeUndefined();
        const local = [{ ...skill("glas"), address: { canonical: "relics-sohl-skill-glas" } }];
        expect(craftSkillExpense(local, foreign, "glas")).toEqual(ceramic);
    });

    it("validates every required rate and refuses malformed or unknown fields", () => {
        expect(() =>
            validateCraftExpense(skill("cmcs", { ...ceramic, costPerDay: 0 })),
        ).not.toThrow();
        for (const expense of [
            null,
            {},
            { ...ceramic, valuePerDay: 0 },
            { ...ceramic, hoursPerDay: Infinity },
            { ...ceramic, costPerDay: -1 },
            { ...ceramic, extra: 1 },
        ])
            expect(() => validateCraftExpense(skill("cmcs", expense as object))).toThrow();
    });
});
