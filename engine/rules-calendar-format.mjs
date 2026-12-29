/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
