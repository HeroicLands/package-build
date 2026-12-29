/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy } from "./diagnostic-rules.mjs";

/** Additional diagnostic rules for note metadata. */
export const FRONTMATTER_MORE_RULES = ownedBy(
    ["lint"],
    [
        {
            code: "frontmatter.pack-key",
            description: "A keyed map names a declared pack or its default.",
        },
        {
            code: "frontmatter.map-entry-shape",
            description: "A map entry has its declared value shape.",
        },
        {
            code: "frontmatter.subtype-forbidden",
            description: "A note declares a subtype only when its type accepts one.",
        },
        {
            code: "frontmatter.subtype-charset",
            description: "A subtype uses the address character set.",
        },
        {
            code: "frontmatter.subtype-unknown",
            description: "A subtype belongs to the type's declared vocabulary.",
        },
        {
            code: "frontmatter.tag-near-miss",
            description: "A classifying tag is spelled as declared.",
        },
        {
            code: "frontmatter.embedded-shortcode-duplicate",
            description: "Embedded items have unique type and shortcode pairs.",
        },
        {
            code: "frontmatter.package-forbidden",
            description: "A note does not declare its package.",
        },
        {
            code: "frontmatter.art-empty",
            description: "An artwork field names an image or is omitted.",
        },
        {
            code: "frontmatter.art-inert",
            description: "An artwork field reaches the note's emitted document.",
        },
        { code: "frontmatter.entry-string", description: "A text entry has a string shape." },
        {
            code: "frontmatter.reference-shortcode",
            description: "A reference shortcode uses the accepted format.",
        },
        {
            code: "frontmatter.address-unresolved",
            description: "A data reference resolves to a note in this package or a dependency.",
        },
    ],
);
