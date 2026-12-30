/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { applyDerivedKbcat } from "../engine/derived-kbcat.mjs";
import { dataFields } from "../engine/note-vocabulary.mjs";

describe("shared gear and category data", () => {
    it.each([
        "being",
        "skill",
        "affliction",
        "trauma",
        "miscgear",
        "armorgear",
        "weapongear",
        "doc",
    ])("%s declares a shared category", (type) =>
        expect(dataFields(type)?.some((field: any) => field.name === "category")).toBe(true),
    );

    it("derives a configured category into data without overwriting an authored category", () => {
        const tables = {
            itemFields: { miscgear: [{ name: "family", to: "family", kbcat: true }] },
        };
        const inferred = { type: "miscgear", sohl: { family: "Tools" } };
        applyDerivedKbcat(inferred, tables);
        expect(inferred).toMatchObject({ data: { category: "Tools" } });
        const authored = {
            type: "miscgear",
            data: { category: "Supplies" },
            sohl: { family: "Tools" },
        };
        applyDerivedKbcat(authored, tables);
        expect(authored.data.category).toBe("Supplies");
    });
    it("does not derive a category from a rejected configured value", () => {
        const tables = {
            itemFields: {
                miscgear: [
                    {
                        name: "family",
                        to: "family",
                        kbcat: true,
                        validate(value: string) {
                            if (value !== "Tools") throw new Error("invalid family");
                        },
                    },
                ],
            },
        };
        const fm: any = { type: "miscgear", sohl: { family: "Other" } };
        applyDerivedKbcat(fm, tables);
        expect(fm.data?.category).toBeUndefined();
    });

    it("uses the configured system's field", () => {
        const fm: any = {
            type: "miscgear",
            hm3: { family: "Tools" },
            sohl: { family: "Supplies" },
        };
        applyDerivedKbcat(fm, {
            itemFieldsBySystem: {
                hm3: { miscgear: [{ name: "family", to: "family", kbcat: true }] },
            },
        });
        expect(fm.data.category).toBe("Tools");
    });
    it("uses system identifier order independently of registry insertion order", () => {
        const field = [{ name: "family", to: "family", kbcat: true }];
        for (const itemFieldsBySystem of [
            { sohl: { miscgear: field }, hm3: { miscgear: field } },
            { hm3: { miscgear: field }, sohl: { miscgear: field } },
        ]) {
            const fm: any = {
                type: "miscgear",
                sohl: { family: "Supplies" },
                hm3: { family: "Tools" },
            };
            applyDerivedKbcat(fm, { itemFieldsBySystem });
            expect(fm.data.category).toBe("Tools");
        }
    });
});
