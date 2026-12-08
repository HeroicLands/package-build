/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Rules for English names, private reference targets and office rungs. */
export const NAME_AND_REFERENCE_RULES = Object.freeze([
    {
        code: "frontmatter.english-name-subtype",
        description:
            "Only a culture or folk lore note, or a polity affiliation, declares an English name.",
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
