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

/** Diagnostic rules for frontmatter and note fields. */
export const FRONTMATTER_RULES = ownedBy(
    ["lint"],
    [
        {
            code: "frontmatter.gm-secret-markup",
            description: "A GM note does not contain secret markup.",
        },
        {
            code: "frontmatter.archetypes-required",
            description: "A character or NPC declares an archetype.",
        },
        {
            code: "frontmatter.archetype-unknown",
            description: "An archetype belongs to the reference vocabulary.",
        },
        {
            code: "frontmatter.archetype-commoner",
            description: "The commoner archetype stands alone.",
        },
        { code: "frontmatter.name-map", description: "A name is a map." },
        {
            code: "frontmatter.name-key",
            description: "A name contains only declared keys and language codes.",
        },
        { code: "frontmatter.name-full", description: "A written full name is nonempty." },
        {
            code: "frontmatter.name-language-forms",
            description:
                "Language forms are a list of nonempty strings, or a map for a configured language.",
        },
        {
            code: "frontmatter.name-language-map",
            description: "A language's map of names holds valid full, demonym and aliases forms.",
        },
        {
            code: "frontmatter.name-romandon",
            description: "An in-world name follows the Rómandon letter and mark rules.",
        },
        { code: "frontmatter.name-demonym", description: "A demonym is a nonempty string." },
        {
            code: "frontmatter.name-demonym-scope",
            description: "Only a note that stands for a people states a demonym.",
        },
        {
            code: "frontmatter.name-duplicate-full",
            description: "An English alias does not repeat the full name.",
        },
        { code: "frontmatter.name-sort", description: "A sort name is a nonempty string." },
        {
            code: "frontmatter.name-character-part",
            description: "A character name part is a nonempty string.",
        },
        { code: "frontmatter.top-level-key", description: "A note uses declared top-level keys." },
        {
            code: "frontmatter.type-charset",
            description: "A note type uses the address character set.",
        },
        { code: "frontmatter.type-schema", description: "A note type has a declared schema." },
        { code: "frontmatter.data-map", description: "The data block is a map." },
        {
            code: "frontmatter.data-key",
            description: "The data block contains fields declared for the note type.",
        },
        {
            code: "frontmatter.data-field-shape",
            description: "A data field has its declared shape.",
        },
        {
            code: "frontmatter.data-misplaced",
            description: "A data field is written in the data block.",
        },
        {
            code: "frontmatter.system-key",
            description: "A system block contains fields declared for the note type.",
        },
        { code: "frontmatter.field-required", description: "A required field is present." },
        { code: "frontmatter.field-shape", description: "A field has its declared shape." },
        {
            code: "frontmatter.field-shortcode",
            description: "An embedded reference uses a shortcode.",
        },
        {
            code: "frontmatter.field-shortcode-unresolved",
            description: "An embedded reference names a known shortcode.",
        },
        {
            code: "frontmatter.crafting-skill-ambiguous",
            description: "A crafting skill shortcode identifies one skill.",
        },
    ],
);
