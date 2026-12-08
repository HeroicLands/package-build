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

/** Rules for the content tree's note vocabulary and addresses. */
export const CONTENT_LINT_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.package-type",
        description: "A documentation package uses note types it can publish.",
    },
    {
        code: "content.empty-tree",
        description: "A content tree contains at least one content note.",
    },
    {
        code: "content.duplicate-address",
        description: "A note address identifies one note in its package.",
    },
    { code: "content.note-body-empty", description: "A note has authored or generated content." },
    {
        code: "content.note-body-placeholder",
        description: "A note body contains content rather than a placeholder.",
    },
    {
        code: "content.note-body-short",
        description: "A short note is marked as a draft when appropriate.",
    },
]);
