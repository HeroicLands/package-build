/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A field a note level has no business supplying.**
 *
 * `resolveFieldValue`'s third step reads the top-level property named after the
 * field, on the reasoning that a shared source and the field it feeds are
 * usually the same quantity. For some fields they are not. An `affiliation`
 * item's `system.title` is the style of address the office carries — "Ajaw",
 * "Warden" — and it belongs to the membership that holds the office, so nothing
 * outside the item supplies it.
 *
 * The failure step 3 produces where that holds is a stringified `null`: it
 * returns *without* applying `field.default` — only step 2 does — so a null
 * reaches the `STRING` coercion as-is and the document ships
 * `"system": { "title": "null" }`.
 *
 * The exemption is declared with {@link FieldSpec.topLevelMeans}, whose value is
 * the reason the note level is not a source for this field. Step 3 is the right
 * default for most fields, so the mechanism is a per-field opt-out that states
 * its case, not a change to the resolution order.
 */

import { describe, it, expect } from "vitest";

import { resolveFieldValue } from "../engine/system-block.mjs";
import { buildFromFields, readField, STRING } from "../engine/field-spec.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";

/** The declaration under test — SoHL's `affiliation` item's `title`. */
const TITLE = ITEM_FIELDS.affiliation.find((field) => field.name === "title");

/** The whole `affiliation` builder, so the assertions run the real emission. */
const buildAffiliation = buildFromFields(ITEM_FIELDS.affiliation);

const GEAR_TYPES = [
    "armorgear",
    "concoctiongear",
    "containergear",
    "miscgear",
    "projectilegear",
    "weapongear",
];

/* --------------------------------------------------------------------- */
/*  The mechanism                                                         */
/* --------------------------------------------------------------------- */

describe("a field that declares what the top-level key means instead", () => {
    /** A field whose shared source is genuinely the same quantity. */
    const shared = { name: "society", to: "society", ...STRING, default: "", describe: "" };

    /** The same field, exempted from the shared top-level position. */
    const exempt = {
        ...shared,
        topLevelMeans: "something else entirely, for the sake of this test",
    };

    it("skips the shared top-level property", () => {
        expect(resolveFieldValue(exempt, { society: "The Guild" })).toEqual({
            value: "",
            from: "default",
        });
    });

    it("falls to the field's own default rather than passing the value on", () => {
        // The failure mode the defect actually produced: a `null` that reached
        // the coercion unguarded and stringified. The default has to apply.
        expect(readField(exempt, { society: null })).toBe("");
        expect(readField(exempt, { society: "The Guild" })).toBe("");
    });

    it("leaves the destination path authorable", () => {
        expect(resolveFieldValue(exempt, { sohl: { system: { society: "The Guild" } } })).toEqual({
            value: "The Guild",
            from: "system",
        });
    });

    it("leaves the legacy in-block position authorable", () => {
        expect(resolveFieldValue(exempt, { sohl: { society: "The Guild" } })).toEqual({
            value: "The Guild",
            from: "block",
        });
    });

    it("changes nothing for a field that does not declare it", () => {
        // The exemption is per-field. Step 3 is legitimate wherever the two
        // levels mean the same thing, and most fields are that case.
        expect(resolveFieldValue(shared, { society: "The Guild" })).toEqual({
            value: "The Guild",
            from: "shared",
        });
    });

    it("does not confuse a dotted shared source with a bare one", () => {
        // A field drawing from `data.title` states a real path, not a colliding
        // name, so exempting `title` must not reach it.
        const dotted = { name: "data.title", to: "title", ...STRING, default: "", describe: "" };
        expect(resolveFieldValue(dotted, { data: { title: "Ajaw" } })).toEqual({
            value: "Ajaw",
            from: "shared",
        });
    });
});

/* --------------------------------------------------------------------- */
/*  The declaration the defect was reported against                       */
/* --------------------------------------------------------------------- */

describe("an affiliation's `system.title`", () => {
    it("declares why the note level is not its source", () => {
        // The reason is the mechanism: a bare boolean would record the decision
        // and lose the case for it, and the next person adding a field needs to
        // know the question exists.
        expect(TITLE?.topLevelMeans).toMatch(/\S/);
    });

    it("takes nothing from a note-level property of its name", () => {
        const fm = { subType: "order", title: "The Order of the Silver Hand", sohl: {} };
        expect(buildAffiliation(fm).title).toBe("");
    });

    it("does not stringify a note-level `title: null`", () => {
        // The symptom step 3 produces unguarded: the literal string "null",
        // because it answers without applying the default.
        expect(buildAffiliation({ subType: "order", title: null, sohl: {} }).title).toBe("");
    });

    it("does not take an authored blank either", () => {
        expect(buildAffiliation({ subType: "order", title: "", sohl: {} }).title).toBe("");
    });

    it("is still authorable at `sohl.system.title`", () => {
        // The position that has to keep working, or the field becomes
        // unauthorable. It is also the only one the format accepts: `title` is
        // neither a top-level key nor a `data:` property any type declares.
        const fm = {
            subType: "order",
            title: "The Order of the Silver Hand",
            sohl: { system: { title: "Warden" } },
        };
        expect(buildAffiliation(fm).title).toBe("Warden");
    });

    it("is still authorable at the legacy in-block `sohl.title`", () => {
        const fm = {
            subType: "order",
            title: "The Order of the Silver Hand",
            sohl: { title: "Warden" },
        };
        expect(buildAffiliation(fm).title).toBe("Warden");
    });

    it("emits its default when nothing authors it", () => {
        expect(buildAffiliation({ subType: "order", sohl: {} }).title).toBe("");
    });

    it("leaves its neighbours resolving from the shared position", () => {
        // `society`, `office` and `level` share the affiliation declaration and
        // are *not* exempted — nothing at the note level claims those names, so
        // step 3 is still the right answer for them.
        const built = buildAffiliation({
            subType: "order",
            society: "The Guild",
            office: "Reeve",
            level: 4,
        });
        expect(built).toMatchObject({ society: "The Guild", office: "Reeve", level: 4 });
    });
});

/* --------------------------------------------------------------------- */
/*  The rest of the vocabulary                                            */
/* --------------------------------------------------------------------- */

describe("the fields that keep the shared top-level position", () => {
    it("exempts distinct top-level meanings", () => {
        // A guard on the blast radius. `subType` is the other declared item
        // field spelled like a note-level key, and there the two levels mean the
        // same thing by design — every mapping table names it a shared source.
        const exempted = Object.entries(ITEM_FIELDS).flatMap(([type, fields]) =>
            fields
                .filter((field) => field.topLevelMeans !== undefined)
                .map((f) => `${type}.${f.name}`),
        );
        expect([...exempted].sort()).toEqual(
            [
                "affiliation.title",
                "affiliation.commonSkills",
                ...GEAR_TYPES.flatMap((type) =>
                    ["craftCost", "craftTime", "craft.skill", "craft.secondary"].map(
                        (name) => `${type}.${name}`,
                    ),
                ),
                "skill.craft",
            ].sort(),
        );
    });

    it.each(GEAR_TYPES)("keeps %s crafting inputs inside its system block", (type) => {
        const fm = {
            craftCost: 12,
            craftTime: 240,
            craft: { skill: "wpnc", secondary: ["mtlc"] },
        };
        const fields = ITEM_FIELDS[type];
        for (const [name, value] of [
            ["craftCost", null],
            ["craftTime", null],
            ["craft.skill", ""],
            ["craft.secondary", []],
        ] as const) {
            const field = fields.find((entry) => entry.name === name);
            expect(field, name).toBeDefined();
            expect(readField(field!, fm), name).toEqual(value);
        }
    });

    it("keeps `subType` reading the note's own", () => {
        const built = buildAffiliation({ subType: "order", sohl: {} });
        expect(built.subType).toBe("order");
    });
});
