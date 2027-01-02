/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Diagnostic rules raised while reading and publishing the content index. */
export const CONTENT_INDEX_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.index-incomplete",
        waivable: false,
        description: "Every authored note can be included in the content index.",
    },
    {
        code: "content.note-shortcode",
        description: "A note shortcode uses lowercase letters and digits.",
    },
    { code: "content.derived-field", description: "A note cannot declare a derived index field." },
    {
        code: "content.address-shortcode-case",
        description: "An address shortcode uses lowercase letters.",
    },
    {
        code: "content.address-anchor",
        description: "An address field accepts only its declared anchor shape.",
    },
    { code: "content.address-invalid", description: "An address uses an accepted format." },
    { code: "content.address-type", description: "An address names an accepted type." },
    {
        code: "content.address-note-system",
        description: "A note reference names a note address.",
    },
    {
        code: "content.spoiler-reference-key",
        description: "A spoiler reference contains only declared keys.",
    },
    {
        code: "content.spoiler-reference-flag",
        description: "A spoiler reference sets `spoiler` to true.",
    },
    {
        code: "content.spoiler-reference-target",
        description: "A spoiler reference names an address.",
    },
    { code: "content.address-map", description: "An address-keyed field is a map." },
    { code: "content.address-list", description: "A list field contains addresses." },
    { code: "content.address-pack-map", description: "A pack field is an address or a map." },
    {
        code: "content.address-entry-list",
        description: "An address-containing entries field is a list.",
    },
    {
        code: "content.dependency-index-record",
        description: "A dependency index record uses the supported address format.",
    },
    { code: "content.culture-conflict", description: "The culture sources for a note agree." },
    { code: "content.frontmatter-parse", description: "A note's frontmatter can be parsed." },
    {
        code: "content.dependency-index-unusable",
        description: "A dependency content index is usable.",
    },
]);
