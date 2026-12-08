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
        code: "frontmatter.social-tie-secret-membership",
        waivable: false,
        description: "A public social tie does not reveal secret membership.",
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
