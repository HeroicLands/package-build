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

/** Rules for English names, private reference targets and office rungs. */
export const NAME_AND_REFERENCE_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "english.retired-key",
        description: "Deprecated English name keys are deleted; state the demonym in name.demonym.",
    },
    {
        code: "frontmatter.english-name-subtype",
        description:
            "Only a culture or folk lore note, a polity affiliation, or a region or settlement place declares an English name.",
    },
    {
        code: "frontmatter.english-name-missing",
        description: "A declared English name is a map of its forms.",
    },
    {
        code: "frontmatter.english-name-empty",
        description: "Each declared English name form states a value.",
    },
    {
        code: "frontmatter.english-name-form",
        description: "Each English name form is written in English letters and spacing.",
    },
    {
        code: "content.secret-reference-type",
        description: "A private reference names a note of a type its field accepts.",
    },
    {
        code: "affiliation.office-rung-missing",
        description: "An office that declares heldBy names a whole-number rung.",
    },
    {
        code: "affiliation.office-rung-undeclared",
        description: "An office's heldBy rung is declared in the affiliation's ranks.",
    },
]);
