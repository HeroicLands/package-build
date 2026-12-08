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

/** Diagnostic rules emitted by span scanning. */
export const CONTENT_SPAN_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.span-attributes-unclosed",
        description: "Span attributes have closing braces.",
    },
    {
        code: "content.span-verse-brackets",
        description: "An inline verse has balanced brackets and attributes.",
    },
    {
        code: "content.span-emphasis-non-english",
        description: "A span in a language other than English holds no bold or italic markup.",
    },
    {
        code: "content.run-word-unknown",
        description:
            "A word in a language run is in the language's lexicon, a registered name, or a regular form of one.",
    },
]);
