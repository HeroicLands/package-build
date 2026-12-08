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

/** Calendar format diagnostic rule definitions. */
export const CALENDAR_FORMAT_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "calendar.format-unclosed", description: "Calendar format groups close." },
    { code: "calendar.format-empty-group", description: "Calendar format groups are nonempty." },
    { code: "calendar.format-unmatched", description: "Calendar format closing delimiters match." },
    {
        code: "calendar.format-unsupported-token",
        description: "Standard format tokens are readable.",
    },
    {
        code: "calendar.format-adjacent-numeric",
        description: "Adjacent numeric fields are unambiguous.",
    },
    {
        code: "calendar.format-year-required",
        description: "A standard format identifies the year.",
    },
    { code: "calendar.format-era-required", description: "A year in an era has an era label." },
    { code: "calendar.format-day-required", description: "A standard format identifies a day." },
]);
