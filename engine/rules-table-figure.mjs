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

/** Diagnostic rules emitted by captions and prepared content tables. */
export const TABLE_FIGURE_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "content.caption-text-required", description: "A caption has text." },
    { code: "content.caption-blank-lines", description: "A caption has surrounding blank lines." },
    {
        code: "content.caption-attributes-malformed",
        description: "Caption attributes use closing braces.",
    },
    { code: "content.caption-type-unsupported", description: "A caption type is supported." },
    { code: "content.caption-item-required", description: "A caption has a following item." },
    { code: "content.caption-div-unclosed", description: "A captioned div has a closing fence." },
    { code: "content.caption-fence-unsupported", description: "A captioned fence is supported." },
    {
        code: "content.caption-item-unsupported",
        description: "The item after a caption is supported.",
    },
    {
        code: "content.caption-block-unsupported",
        description: "A captioned HTML block is supported.",
    },
    { code: "content.caption-id-duplicate", description: "Figure identifiers are unique." },
    {
        code: "content.caption-heading-anchor-duplicate",
        description: "A figure and heading do not share an anchor.",
    },
    {
        code: "content.table-language-unsupported",
        description: "A table uses a supported query language.",
    },
    { code: "content.page-list-unprepared", description: "A page list has a prepared result." },
    {
        code: "content.table-incomplete",
        waivable: false,
        description: "A content table has a safe prepared output.",
    },
    { code: "content.table-sql-unprepared", description: "A SQL table has a prepared result." },
    { code: "content.table-sql-fence-unclosed", description: "A SQL table has a closing fence." },
    {
        code: "content.table-sql-stubs-excluded",
        description: "A SQL table identifies excluded stubs.",
    },
]);
