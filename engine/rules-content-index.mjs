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
        description: "A language reference names a note address.",
    },
    {
        code: "content.secret-reference-key",
        description: "A secret reference contains only declared keys.",
    },
    {
        code: "content.secret-reference-flag",
        description: "A secret reference sets secret to true.",
    },
    {
        code: "content.secret-reference-target",
        description: "A secret reference names an address.",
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
