/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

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

export const CONTENT_LINK_RULES = Object.freeze([
    {
        code: "link.system-unresolved",
        description: "An address in a system field resolves to a declared note.",
    },
    { code: "link.pathname-empty", description: "A pathname names a file." },
    {
        code: "link.pathname-foundry-root",
        description: "A pathname uses a package address rather than a Foundry installation path.",
    },
    { code: "link.ref-attribute", description: "A wikilink does not declare a ref attribute." },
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
    { code: "link.no-content-index", description: "A linked package publishes a content index." },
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
        description: "A Foundry embed does not depend on package-build assets.",
    },
    {
        code: "link.embed-documentation-package",
        description: "A Foundry embed does not name documentation-only assets.",
    },
    {
        code: "link.embed-missing-relationship",
        description: "A Foundry embed names a declared package relationship.",
    },
]);
