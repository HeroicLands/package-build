/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isAddressTuple } from "./address.mjs";

/**
 * Whether a value is a plain object, for {@link deepMerge}.
 *
 * @param {unknown} v - The value.
 * @returns {boolean} True for a plain object.
 */
export function isPlainObject(v) {
    return (
        !isAddressTuple(v) &&
        v !== null &&
        typeof v === "object" &&
        !Array.isArray(v) &&
        Object.getPrototypeOf(v) === Object.prototype
    );
}

/**
 * Recursively merge `overlay` onto `base`. Plain objects merge key-by-key;
 * everything else (arrays, primitives, null) replaces. Inputs are not
 * mutated.
 *
 * @param {any} base - The catalogue entry.
 * @param {any} overlay - The note's own values.
 * @returns {any} The merged value.
 */
export function deepMerge(base, overlay) {
    if (overlay === undefined) return base;
    if (!isPlainObject(base) || !isPlainObject(overlay)) {
        return overlay;
    }
    const out = { ...base };
    for (const [k, v] of Object.entries(overlay)) {
        out[k] = k in base ? deepMerge(base[k], v) : v;
    }
    return out;
}
