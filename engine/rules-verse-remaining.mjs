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
