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

/** Date and reckoning diagnostic rule definitions. */
export const DATE_RUNTIME_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "date.canonical-required",
        description: "A calendar conversion receives a canonical day.",
    },
    {
        code: "calendar.date-outside",
        description: "A canonical date falls within the requested calendar.",
    },
    {
        code: "calendar.date-unprintable",
        description: "A canonical date can be expressed in the requested calendar.",
    },
    { code: "date.canonical-day-range", description: "A canonical day is inside the world year." },
    {
        code: "calendar.date-outside-era",
        description: "A date falls within the requested calendar era.",
    },
    {
        code: "calendar.epoch-invalid",
        description: "A calendar epoch is a canonical year and day.",
    },
    { code: "calendar.era-ambiguous", description: "A referenced calendar era resolves uniquely." },
    {
        code: "calendar.era-before-required",
        description: "A calendar has exactly one era before its epoch.",
    },
    { code: "calendar.era-end-explicit", description: "An era ends at the start of the next era." },
    {
        code: "calendar.era-first-required",
        description: "A calendar has exactly one era starting at year one.",
    },
    {
        code: "calendar.era-start-duplicate",
        description: "Calendar eras have distinct starting years.",
    },
    {
        code: "calendar.era-start-invalid",
        description: "An era starts at a positive whole year or before the epoch.",
    },
    {
        code: "calendar.era-start-range",
        description: "An era starts within the supported day range.",
    },
    {
        code: "calendar.eras-overlap",
        description: "A date resolves to at most one era in a calendar.",
    },
    {
        code: "calendar.human-era-ambiguous",
        description: "A named date identifies one matching era.",
    },
    {
        code: "calendar.human-era-required",
        description: "A named date supplies an era when necessary.",
    },
    { code: "calendar.human-era-unknown", description: "A named date identifies a declared era." },
    {
        code: "calendar.human-month-ambiguous",
        description: "A named date identifies one matching month.",
    },
    {
        code: "calendar.human-month-missing",
        description: "A named day identifies a month in the calendar.",
    },
    {
        code: "calendar.human-year-conflict",
        description: "Calendar year and era year identify the same year.",
    },
    {
        code: "calendar.human-year-range",
        description: "A named date has a positive year inside its era.",
    },
    { code: "calendar.marker-duplicate", description: "Reckoning markers are unique." },
    {
        code: "calendar.marker-invalid",
        description: "Reckoning markers use uppercase letters and digits.",
    },
    {
        code: "calendar.reference-ambiguous",
        description: "A calendar reference identifies one calendar.",
    },
    {
        code: "calendar.reference-missing",
        description: "A calendar reference identifies a declared calendar.",
    },
    {
        code: "date.ambiguous-numeric-day",
        description: "A numeric date cannot lose an authored trailing zero.",
    },
    {
        code: "date.approximate-day",
        description: "An approximate date uses month or year precision.",
    },
    {
        code: "date.canonical-offset-invalid",
        description: "A canonical offset uses whole days and a valid year length.",
    },
    {
        code: "date.canonical-offset-range",
        description: "A canonical day offset fits the supported integer range.",
    },
    {
        code: "date.canonical-parts-invalid",
        description: "A canonical date has a whole year and an in-range day.",
    },
    { code: "date.canonical-range", description: "A resolved date fits the supported day range." },
    { code: "date.canonical-syntax", description: "A canonical date uses a valid year and day." },
    {
        code: "date.canonical-time-range",
        description: "A canonical time identifies a second inside one day.",
    },
    {
        code: "date.canonical-year-range",
        description: "A canonical year fits the supported integer range.",
    },
    { code: "date.day-range", description: "A date day is within its month." },
    { code: "date.day-without-month", description: "A date with a day also identifies a month." },
    { code: "date.era-ambiguous", description: "A date era identifies one calendar era." },
    {
        code: "date.era-conversion-invalid",
        description: "Era conversion uses whole canonical and epoch years.",
    },
    { code: "date.era-ended", description: "A named date falls before its era ends." },
    {
        code: "date.era-months-required",
        description: "A named date uses a calendar with declared months.",
    },
    {
        code: "date.era-qualifier-invalid",
        description: "An era qualifier follows the calendar and era address format.",
    },
    {
        code: "date.era-qualifier-required",
        description: "A named reckoning identifies its calendar and era.",
    },
    { code: "date.era-unknown", description: "A date names a declared calendar era." },
    { code: "date.era-year-positive", description: "A named era date has a positive year." },
    { code: "date.frontmatter-syntax", description: "A frontmatter date uses an admitted form." },
    { code: "date.month-range", description: "A date month is within its calendar." },
    { code: "date.named-required", description: "A named conversion includes a calendar date." },
    { code: "date.number-range", description: "Date components fit the supported integer range." },
    { code: "date.syntax", description: "A date uses an admitted form." },
    { code: "date.time-range", description: "A date time uses valid 24-hour values." },
    {
        code: "date.unknown-disallowed",
        description: "Unknown dates occur only in fields that admit them.",
    },
    {
        code: "date.world-year-required",
        description: "A named date has a declared world year length.",
    },
    {
        code: "date.year-zero",
        description: "A dated event does not use year zero unless its field admits it.",
    },
]);
