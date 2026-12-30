/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The `only` a query preparation takes: one note file, several, or none.
 *
 * @module
 */

/**
 * Whether a note file falls outside a preparation's `only`.
 *
 * @param {string|Iterable<string>|undefined} only - One note file, several,
 *   or none, which keeps every note.
 * @param {string} file - The note file.
 * @returns {boolean} Whether `only` is given and leaves `file` out.
 */
export function outsideOnly(only, file) {
    if (only === undefined) return false;
    if (typeof only === "string") return file !== only;
    return !(only instanceof Set ? only : new Set(only)).has(file);
}
