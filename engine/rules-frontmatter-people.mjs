/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for being measurements and social ties. */
export const FRONTMATTER_PEOPLE_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "frontmatter.being-height-invalid",
        description: "A being height uses supported metric or imperial units.",
    },
    {
        code: "frontmatter.being-weight-invalid",
        description: "A being weight uses supported metric or imperial units.",
    },
    { code: "frontmatter.social-ties-map", description: "A being’s social ties are a map." },
    {
        code: "frontmatter.social-tie-address-invalid",
        description: "A social tie target has a complete address.",
    },
    {
        code: "frontmatter.social-tie-target-type",
        description: "A social tie names a being or affiliation.",
    },
    {
        code: "frontmatter.social-tie-spoiler-membership",
        waivable: false,
        description:
            "A social tie in the spoiler-free view does not reveal a membership marked as a spoiler.",
    },
    {
        code: "frontmatter.social-tie-duplicate-target",
        description: "A being names each social tie target once.",
    },
    {
        code: "frontmatter.social-tie-self",
        description: "A social tie names another being or affiliation.",
    },
    {
        code: "frontmatter.social-tie-target-unresolved",
        description: "A social tie target resolves.",
    },
    {
        code: "frontmatter.social-tie-term-invalid",
        description: "A social tie uses a declared relationship term.",
    },
]);
