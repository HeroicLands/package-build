/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Calendar diagnostic rule definitions. */
export const CALENDAR_RULES = Object.freeze([
    { code: "calendar.formats-required", description: "Calendar formats required." },
    { code: "calendar.format-name", description: "Calendar format name." },
    { code: "calendar.format-display", description: "Calendar format display." },
    { code: "calendar.season-order", description: "Calendar season order." },
    { code: "calendar.season-range", description: "Season starts fall within the year." },
    { code: "calendar.named-day-range", description: "Calendar named day range." },
    { code: "calendar.named-day-duplicate", description: "Named days have distinct positions." },
    { code: "calendar.world-fact-placement", description: "Calendar world fact placement." },
    { code: "calendar.moon-specific-day", description: "Calendar moon specific day." },
    { code: "calendar.year-duplicate", description: "A package states one year." },
    { code: "calendar.moon-duplicate", description: "A package states one moon." },
    { code: "calendar.moon-year-required", description: "Calendar moon year required." },
    {
        code: "calendar.calendar-field-placement",
        description: "Calendar calendar field placement.",
    },
    { code: "calendar.epoch-canonical", description: "Calendar epoch canonical." },
    { code: "calendar.epoch-specific-day", description: "Calendar epoch specific day." },
    { code: "calendar.month-sum", description: "Calendar month sum." },
    { code: "calendar.era-duplicate", description: "Calendar era duplicate." },
    { code: "calendar.era-label-slot", description: "Calendar era label slot." },
    { code: "calendar.months-required", description: "Calendar months required." },
    { code: "calendar.epoch-required", description: "Calendar epoch required." },
    { code: "calendar.eras-required", description: "Calendar eras required." },
    { code: "calendar.default-invalid", description: "Calendar default invalid." },
    { code: "calendar.parent-conflict", description: "Calendar parent conflict." },
]);
