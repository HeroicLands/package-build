/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for English names, spoiler reference targets and office rungs. */
export const NAME_AND_REFERENCE_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "english.retired-key",
        description: "English pronunciation readings use only the reading key.",
    },
    {
        code: "frontmatter.english-name-subtype",
        description:
            "Only a culture or folk lore note, a polity affiliation, or a region or settlement place declares an English name.",
    },
    {
        code: "frontmatter.english-name-missing",
        description: "An English pronunciation reading is a nonempty map.",
    },
    {
        code: "frontmatter.english-name-empty",
        description: "A declared English pronunciation reading states a value.",
    },
    {
        code: "frontmatter.english-name-form",
        description: "An English pronunciation reading uses English letters and spacing.",
    },
    {
        code: "content.spoiler-reference-type",
        description: "A spoiler reference names a note of a type its field accepts.",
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
