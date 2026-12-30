/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Diagnostics for verse div attributes and matching work versions. */
export const VERSE_REMAINING_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.verse-div-attributes-braces",
        description: "Verse div attributes require braces.",
    },
    {
        code: "content.verse-work-version-required",
        description: "A verse work requires multiple versions.",
    },
    {
        code: "content.verse-work-canto-count",
        description: "Verse work versions require matching canto counts.",
    },
    {
        code: "content.verse-work-stanza-count",
        description: "Corresponding cantos require matching stanza counts.",
    },
]);
