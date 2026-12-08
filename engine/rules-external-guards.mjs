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

import { EXCEPTION_STAGES, ownedBy, UNCONSULTED_STAGES } from "./diagnostic-rules.mjs";

/**
 * Names a guard cannot take, because they name a stage or the coordinated
 * content command.
 */
export const RESERVED_GUARD_NAMES = Object.freeze([
    ...EXCEPTION_STAGES,
    ...UNCONSULTED_STAGES,
    "content",
]);

/** The form of a guard name: lowercase letters, digits and hyphens. */
export const GUARD_NAME = /^[a-z][a-z0-9-]*$/;

/** Rules supplied by the built-in outline and coverage guards, each owned by its guard. */
export const EXTERNAL_GUARD_RULES = Object.freeze([
    ...ownedBy(
        ["outline"],
        [
            {
                code: "outline.missing-required",
                description: "A note has its required outline anchor.",
            },
            {
                code: "outline.forbidden-slot",
                description: "A note omits slots forbidden for its kind.",
            },
            { code: "outline.see-also-not-last", description: "See Also is the final section." },
            {
                code: "outline.misplaced-level",
                description: "An outline anchor uses its required level.",
            },
            {
                code: "outline.out-of-order",
                description: "Outline slots occur in their required order.",
            },
            {
                code: "outline.scenario-backlink",
                description: "A scenario location links back to the scenario.",
            },
        ],
    ),
    ...ownedBy(
        ["coverage"],
        [
            { code: "coverage.homed-being", description: "A settlement has a homed being." },
            ...[
                "warrior",
                "skirmisher",
                "infiltrator",
                "mage",
                "cleric",
                "healer",
                "scholar",
                "courtier",
                "woodsman",
                "mariner",
                "artisan",
                "trader",
                "commoner",
                "entertainer",
                "guildsperson",
            ].map((archetype) => ({
                code: `coverage.archetype-${archetype}`,
                description: `A land has ${archetype} coverage.`,
            })),
            {
                code: "coverage.unpointed-child",
                description: "A child note is linked from its parent.",
            },
            {
                code: "coverage.shared-governance",
                description: "A distinct polity has distinct governance.",
            },
            { code: "coverage.reciprocal-links", description: "Related places link reciprocally." },
            {
                code: "coverage.cast-resolves",
                description: "A scenario's cast and locations resolve.",
            },
            {
                code: "coverage.unique-linked",
                description: "A unique item is linked to a person or place.",
            },
            { code: "coverage.district-parent", description: "A district has a valid parent." },
            {
                code: "coverage.affiliation-location-required",
                description: "An affiliation declares its location.",
            },
            {
                code: "coverage.affiliation-location-unresolved",
                description: "An affiliation location resolves.",
            },
            {
                code: "coverage.affiliation-location-land",
                description: "An affiliation location reaches a registered land.",
            },
        ],
    ),
]);

/** The trusted guard participant responsible for each published guard rule. */
export const EXTERNAL_GUARD_RULE_OWNERS = Object.freeze(
    Object.fromEntries(EXTERNAL_GUARD_RULES.map(({ code, stages: [owner] }) => [code, owner])),
);
