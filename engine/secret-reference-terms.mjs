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

/** The closed fields of a private reference. */
export const SECRET_REFERENCE_FIELDS = Object.freeze([
    Object.freeze({
        name: "ref",
        kind: "address",
        required: true,
        shape: "an Address",
        describe: "The actual referenced note.",
    }),
    Object.freeze({
        name: "secret",
        kind: "boolean",
        required: true,
        allowed: Object.freeze([true]),
        shape: "true",
        describe: "The reference is left out of every public surface.",
    }),
]);
