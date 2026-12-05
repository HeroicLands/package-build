/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty")
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Diagnostic rules emitted by scroll scanning. */
export const CONTENT_SCROLL_RULES = Object.freeze([
    { code: "content.scroll-empty", description: "A scroll contains text." },
    { code: "content.scroll-attributes-braces", description: "Scroll attributes use braces." },
    { code: "content.scroll-id", description: "A scroll does not declare an ID." },
    { code: "content.scroll-attribute-unknown", description: "A scroll attribute is recognized." },
    { code: "content.scroll-rows", description: "A scroll row count is a positive whole number." },
    {
        code: "content.scroll-cols",
        description: "A scroll column count is a positive whole number.",
    },
    { code: "content.scroll-unclosed", description: "A scroll has a closing fence." },
]);
