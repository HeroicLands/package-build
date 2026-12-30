/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **SoHL's note-type → document-subtype map** — which Foundry document, and
 * which subtype of it, a note of each content type compiles into.
 *
 * The mechanism is `engine/document-subtypes.mjs`; what a *game system* does
 * with it is here, which is the `engine/` ÷ `sohl/` line this package draws
 * everywhere else. A second system declares its own map in its own half
 * and shares nothing but the mechanism.
 *
 * **Every row is written out, identity rows included.** `skill → skill` looks
 * like a row that could be derived from the item registry's keys, and deriving
 * it is precisely the defect this map exists to remove: the note vocabulary
 * and the document vocabulary would once again be the same identifier because
 * one list generated the other, and a rename on either side would follow
 * silently. Sixteen lines of data are the price of the two vocabularies being
 * separately stated.
 *
 * **What this map is not.** It says which document a note becomes, never what
 * that document contains: the `system` block comes from the item registry's
 * builders (`item-builders.mjs`), and an item's own `system.subType` field —
 * a skill's `physical` / `combattechnique`, an affliction's kind — is a
 * *data-model field*, unrelated to the document subtype named here.
 *
 * @module
 */

import { defineDocumentSubtypes } from "../engine/document-subtypes.mjs";

/**
 * Every content type SoHL compiles into a Foundry document, and what it
 * becomes.
 *
 * The Item rows are the thirteen types the item registry declares; the Actor
 * rows are `being`, `cohort`, and `vehicle`. Types this
 * map does not name — `doc`, `macro`, the three map types — compile into
 * documents that carry no system subtype at all, so they have no row and never
 * needed one.
 *
 * @type {import("../engine/document-subtypes.mjs").DocumentSubtypeMap}
 */
export const SOHL_DOCUMENT_SUBTYPES = defineDocumentSubtypes({
    system: "sohl",
    types: {
        affiliation: { document: "Item", subType: "affiliation" },
        affliction: { document: "Item", subType: "affliction" },
        armorgear: { document: "Item", subType: "armorgear" },
        attribute: { document: "Item", subType: "attribute" },
        concoctiongear: { document: "Item", subType: "concoctiongear" },
        containergear: { document: "Item", subType: "containergear" },
        miscgear: { document: "Item", subType: "miscgear" },
        mystery: { document: "Item", subType: "mystery" },
        mysticalability: { document: "Item", subType: "mysticalability" },
        projectilegear: { document: "Item", subType: "projectilegear" },
        skill: { document: "Item", subType: "skill" },
        trauma: { document: "Item", subType: "trauma" },
        weapongear: { document: "Item", subType: "weapongear" },

        being: { document: "Actor", subType: "being" },
        cohort: { document: "Actor", subType: "cohort" },
        vehicle: { document: "Actor", subType: "vehicle" },
    },
});
