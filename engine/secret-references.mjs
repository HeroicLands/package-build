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

import { isAddressTuple } from "./address.mjs";

/**
 * Whether a government or seat carries the closed secret-reference form.
 * Address syntax and target resolution are checked in the field's context.
 * @param {unknown} value - An authored or decoded reference.
 * @returns {boolean} True for a complete secret-reference wrapper.
 */
export function isSecretReference(value) {
    return (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        !isAddressTuple(value) &&
        Object.keys(value).length === 2 &&
        Object.hasOwn(value, "ref") &&
        Object.hasOwn(value, "secret") &&
        value.secret === true &&
        ((typeof value.ref === "string" && value.ref.trim() !== "") || isAddressTuple(value.ref))
    );
}

/**
 * The actual Address a government or seat names, without changing its source.
 * Ordinary references, explicit null and absence retain their own meanings.
 * @param {any} value - An authored or decoded reference.
 * @returns {any} The actual reference, or the value as supplied.
 */
export function referenceValue(value) {
    return isSecretReference(value) ? value.ref : value;
}
