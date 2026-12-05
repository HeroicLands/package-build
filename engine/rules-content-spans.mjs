/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Diagnostic rules emitted by span scanning. */
export const CONTENT_SPAN_RULES = Object.freeze([
    {
        code: "content.span-attributes-unclosed",
        description: "Span attributes have closing braces.",
    },
    {
        code: "content.span-verse-brackets",
        description: "An inline verse has balanced brackets and attributes.",
    },
]);
