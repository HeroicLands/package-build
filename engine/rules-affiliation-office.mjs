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

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for affiliation ranks and office holders. */
export const AFFILIATION_OFFICE_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "affiliation.rank-floor-missing",
        description: "An affiliation declares its excluded and member rungs.",
    },
    {
        code: "affiliation.rank-member-missing",
        description: "An affiliation declares a member rung at level 1.",
    },
    {
        code: "affiliation.rank-excluded-missing",
        description: "An affiliation declares an excluded rung at level 0.",
    },
    {
        code: "affiliation.rank-level-duplicate",
        description: "Each rung on a ladder has a distinct level.",
    },
    {
        code: "affiliation.office-holder-address",
        description: "An office holder names a being address.",
    },
    {
        code: "affiliation.office-holder-unresolved",
        description: "An office holder resolves to a being.",
    },
    {
        code: "affiliation.office-holder-secret",
        waivable: false,
        description: "An office roster does not expose a secret member.",
    },
    {
        code: "affiliation.office-holder-deceased",
        description: "A deceased being does not hold an office currently.",
    },
    {
        code: "affiliation.office-holder-date-day",
        description: "A holder date has a day that can be ordered.",
    },
    {
        code: "affiliation.office-holder-date-unresolved",
        description: "A holder date can be resolved.",
    },
    {
        code: "affiliation.office-holder-date-order",
        description: "A holder's term ends no earlier than it starts.",
    },
    {
        code: "affiliation.office-holder-overlap",
        description: "Uncontested terms for an office do not overlap.",
    },
]);
