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

/** Calendar diagnostic rule definitions. */
export const CALENDAR_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "calendar.formats-required",
        description: "A calendar declares at least one named format.",
    },
    {
        code: "calendar.format-name",
        description: "A calendar format has a name made of letters and digits.",
    },
    {
        code: "calendar.format-display",
        description: "A calendar display format is a valid pattern.",
    },
    {
        code: "calendar.season-order",
        description: "Calendar season starts increase through the year.",
    },
    { code: "calendar.season-range", description: "Season starts fall within the year." },
    { code: "calendar.named-day-range", description: "Calendar named days fall within the year." },
    { code: "calendar.named-day-duplicate", description: "Named days have distinct positions." },
    {
        code: "calendar.world-fact-placement",
        description: "A fact about a heavenly body sits on a note that describes one.",
    },
    {
        code: "calendar.moon-specific-day",
        description: "A moon's new-moon date names a specific day.",
    },
    { code: "calendar.year-duplicate", description: "A package states one year." },
    { code: "calendar.moon-duplicate", description: "A package states one moon." },
    {
        code: "calendar.moon-year-required",
        description: "A moon cycle is measured against a year that some calendar provides.",
    },
    {
        code: "calendar.calendar-field-placement",
        description: "A calendar field sits on a calendar note.",
    },
    {
        code: "calendar.epoch-canonical",
        description: "A calendar epoch is calendar year 1, day 1 in canonical form.",
    },
    { code: "calendar.epoch-specific-day", description: "A calendar epoch names a specific day." },
    {
        code: "calendar.month-sum",
        description: "A calendar's month lengths sum to the length of its year.",
    },
    { code: "calendar.era-duplicate", description: "A calendar declares each era once." },
    {
        code: "calendar.era-label-slot",
        description: "A calendar era label uses after or before with exactly one date slot.",
    },
    { code: "calendar.months-required", description: "A calendar declares its months." },
    { code: "calendar.epoch-required", description: "A calendar declares its epoch." },
    { code: "calendar.eras-required", description: "A calendar declares its eras." },
    {
        code: "calendar.default-invalid",
        description: "A package's default calendar resolves to a declared calendar.",
    },
    {
        code: "calendar.parent-conflict",
        description: "The parents of a place resolve to one calendar.",
    },
]);
