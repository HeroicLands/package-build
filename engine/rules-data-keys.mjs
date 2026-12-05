/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Diagnostic rules for nested data declarations. */
export const DATA_KEY_RULES = Object.freeze([
    { code: "data-key.shape", description: "A nested data value has its declared shape." },
    {
        code: "data-key.allowed",
        description: "A nested data value belongs to its declared vocabulary.",
    },
    { code: "data-key.unknown", description: "A nested data map contains only declared keys." },
    { code: "data-key.required", description: "A nested data map contains its required keys." },
]);
