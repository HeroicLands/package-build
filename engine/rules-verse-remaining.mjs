/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty")
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Diagnostics for verse div attributes and matching work versions. */
export const VERSE_REMAINING_RULES = Object.freeze([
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
