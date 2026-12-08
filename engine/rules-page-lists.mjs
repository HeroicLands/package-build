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

/** Diagnostic rules emitted by page-list preparation and fence headers. */
export const PAGE_LIST_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "content.fence-attributes-braces", description: "Fence attributes use braces." },
    { code: "content.fence-id-forbidden", description: "Code fences do not declare an id." },
    { code: "content.fence-class-forbidden", description: "Code fences do not declare classes." },
    { code: "page-list.attribute-unknown", description: "Page-list attributes are recognized." },
    { code: "page-list.tag-required", description: "A page list declares a tag." },
    { code: "page-list.type-invalid", description: "A page-list type names a note type." },
    { code: "page-list.sort-invalid", description: "A page-list sort order is recognized." },
    {
        code: "page-list.descriptions-boolean",
        description: "Page-list descriptions use a Boolean.",
    },
    { code: "page-list.allow-empty-boolean", description: "Page-list allow-empty uses a Boolean." },
    { code: "page-list.fence-unclosed", description: "A page list has a closing fence." },
    { code: "page-list.body-forbidden", description: "A page-list fence has no body." },
    {
        code: "page-list.empty",
        description: "A page list selects at least one page unless allowed empty.",
    },
]);
