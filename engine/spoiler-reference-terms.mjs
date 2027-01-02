/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** The closed fields of a spoiler reference. */
export const SPOILER_REFERENCE_FIELDS = Object.freeze([
    Object.freeze({
        name: "ref",
        kind: "address",
        required: true,
        shape: "an Address",
        describe: "The actual referenced note.",
    }),
    Object.freeze({
        name: "spoiler",
        kind: "boolean",
        required: true,
        allowed: Object.freeze([true]),
        shape: "true",
        describe: "The reference is marked as a spoiler and left out of the spoiler-free view.",
    }),
]);
