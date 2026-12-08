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

/** The independently actionable conditions in a wikilink. */
export const LINK_REASON_RULES = Object.freeze({
    unlabelled: "link.unlabelled",
    "not-an-address": "link.invalid-address",
    "not-lowercase": "link.segment-case",
    "shortcode-not-lowercase": "link.shortcode-case",
    "unknown-type": "link.unknown-type",
    "not-an-asset": "link.embed-not-asset",
    unresolved: "link.unresolved",
    stub: "link.stub",
    ambiguous: "link.ambiguous",
    "unknown-anchor": "link.unknown-anchor",
    "event-anchor": "link.event-anchor",
    "no-content-index": "link.no-content-index",
});

/** Rules that classify the findings of the content-link checks. */
export const CONTENT_LINK_RULES = ownedBy(
    ["links"],
    [
        {
            code: "link.system-unresolved",
            description: "An address in a system field resolves to a declared note.",
        },
        {
            code: "link.pathname-empty",
            stages: PIPELINE_STAGES,
            description: "A pathname names a file.",
        },
        {
            code: "link.pathname-foundry-root",
            stages: PIPELINE_STAGES,
            description:
                "A pathname uses a package address rather than a Foundry installation path.",
        },
        {
            code: "link.ref-attribute",
            stages: PIPELINE_STAGES,
            description: "A wikilink does not declare a ref attribute.",
        },
        { code: "link.unlabelled", description: "A wikilink carries a label." },
        { code: "link.invalid-address", description: "A link target uses the address grammar." },
        { code: "link.segment-case", description: "Address segments use lowercase." },
        { code: "link.shortcode-case", description: "A link shortcode uses lowercase." },
        { code: "link.unknown-type", description: "A link names a known content type." },
        { code: "link.embed-not-asset", description: "An embed names a file asset." },
        { code: "link.unresolved", description: "A link target resolves to a published note." },
        { code: "link.stub", description: "A link target has a published body." },
        { code: "link.ambiguous", description: "A link identifies one published target." },
        { code: "link.unknown-anchor", description: "A link names a published section." },
        { code: "link.event-anchor", description: "A prose link does not name an event." },
        {
            code: "link.no-content-index",
            description: "A linked package publishes a content index.",
        },
        { code: "link.homepage-wikilink", description: "A homepage uses Markdown links." },
        {
            code: "link.frontmatter-wikilink",
            description: "Frontmatter contains data rather than wikilinks.",
        },
        {
            code: "link.homepage-landing-url",
            description: "A homepage uses the host-free landing address.",
        },
        {
            code: "link.homepage-package-url",
            description: "A homepage uses relocatable package addresses.",
        },
        {
            code: "link.embed-packagebuild",
            stages: PIPELINE_STAGES,
            description: "A Foundry embed does not depend on package-build assets.",
        },
        {
            code: "link.embed-documentation-package",
            stages: PIPELINE_STAGES,
            description: "A Foundry embed does not name documentation-only assets.",
        },
        {
            code: "link.embed-missing-relationship",
            stages: PIPELINE_STAGES,
            description: "A Foundry embed names a declared package relationship.",
        },
    ],
);
