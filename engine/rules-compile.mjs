/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy } from "./diagnostic-rules.mjs";

/** Rules for the findings a pack compile makes of the notes it builds. */
export const COMPILE_RULES = ownedBy(
    ["compile"],
    [
        {
            code: "actor.anchor-section-misplaced",
            description: "An anchor that feeds an actor field sits on a top-level heading.",
        },
        {
            code: "actor.hm3-vehicle-block-missing",
            description:
                "A vehicle note carries an `hm3:` block, or it compiles into no HM3 document.",
        },
        {
            code: "actor.item-model-unresolved",
            description: "An embedded item's model resolves to an item the build can read.",
        },
        {
            code: "actor.item-type-invalid",
            description: "An embedded item's type is one the system declares.",
        },
        {
            code: "actor.item-model-documentation-unpublished",
            description: "An embedded item's model documentation has a published page.",
        },
        {
            code: "actor.item-entry-invalid",
            description: "An embedded item entry is an object.",
        },
        {
            code: "actor.item-model-type-conflict",
            description: "An embedded item states a model or a type, not both.",
        },
        {
            code: "actor.item-type-required",
            description: "An embedded item states a model or a type.",
        },
        {
            code: "actor.item-model-required",
            description: "An embedded item's `model` is an address.",
        },
        {
            code: "actor.item-model-invalid",
            description:
                "An embedded item's `model` is a readable address of a known content type.",
        },
        {
            code: "actor.item-model-system",
            description: "An embedded item's `model` names an item of the actor's own system.",
        },
        {
            code: "actor.item-subtype-invalid",
            description: "An embedded item's type maps to an item subtype.",
        },
        {
            code: "actor.item-runtime-only-field",
            description: "An embedded item writes no field the system computes at run time.",
        },
        {
            code: "actor.item-predefined-missing",
            description: "An embedded item's type and shortcode name a predefined item.",
        },
        {
            code: "actor.item-shortcode-missing",
            description: "An embedded item has a shortcode or enough fields to stand alone.",
        },
        {
            code: "actor.item-model-affiliation",
            description:
                "A neutral embedded item names no affiliation; a membership is written in `data.affiliations`.",
        },
        {
            code: "actor.item-model-system-specific",
            description: "A neutral embedded item names no attribute or armor location.",
        },
        {
            code: "actor.item-system-type-unsupported",
            description:
                "An embedded item whose note type the system has no Item type for is reported and left out.",
        },
        {
            code: "actor.item-system-type-required",
            description:
                "An embedded item whose note type maps to several Item types names one for the system.",
        },
        {
            code: "actor.item-system-type-invalid",
            description: "An embedded item's system type is an Item type of that system.",
        },
        {
            code: "actor.item-system-key-undeclared",
            description:
                "A completed embedded item writes only system fields its Item subtype declares.",
        },
        {
            code: "actor.item-required-value-missing",
            description: "An embedded item states every value its Item type requires.",
        },
        {
            code: "compile.item-type-unsupported",
            description:
                "An item note whose type the system has no Item type for is reported and compiles into no Item.",
        },
        {
            code: "actor.item-identity-duplicate",
            description: "Each embedded item on an actor has its own type and shortcode.",
        },
        {
            code: "compile.art-type-unaccepted",
            description: "An art field names a picture of a type the field accepts.",
        },
        {
            code: "compile.system-key-undeclared",
            description: "Authored system data writes only fields the document subtype declares.",
        },
        {
            code: "compile.asset-alternative-unshipped",
            description: "An excluded picture's human-made alternative has a shipped Foundry path.",
        },
        {
            code: "compile.asset-stand-in-missing",
            description:
                "A package that leaves out a picture ships a stand-in to draw in its place.",
        },
        {
            code: "compile.pack-routing-incomplete",
            waivable: false,
            description: "A document has a pack destination and can be emitted.",
        },
        {
            code: "compile.pack-routing-invalid",
            description: "A note routes to exactly one declared pack.",
        },
        {
            code: "compile.derived-field-authored",
            description: "A note writes no system field the build derives.",
        },
        {
            code: "compile.runtime-only-field-authored",
            description: "A note writes no system field the system computes at run time.",
        },
        {
            code: "compile.document-incomplete",
            waivable: false,
            description: "A claimed note produces a valid document despite any waived findings.",
        },
        {
            code: "compile.document-id-duplicate",
            description: "Each note compiles under its own document id.",
        },
        {
            code: "compile.address-field-unreadable",
            description: "An address field holds a readable address.",
        },
        {
            code: "compile.address-field-unaccepted",
            description: "An address field names a note of a type the field accepts.",
        },
        {
            code: "compile.address-field-uuid-missing",
            description:
                "An address field that emits a UUID names an item with a published Item UUID.",
        },
        {
            code: "compile.address-field-shortcode-collision",
            description: "Two addresses in one field do not reduce to the same shortcode.",
        },
        {
            code: "compile.address-field-repeated",
            description: "A keyed address field names each address once.",
        },
    ],
);
