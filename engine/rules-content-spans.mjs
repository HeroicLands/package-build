/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
