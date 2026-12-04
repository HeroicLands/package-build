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

import path from "node:path";
import sharp from "sharp";
import { readCanonicalKey } from "./address.mjs";

// Both package names identify the same artwork collection during its address transition.
const ART_PACKAGES = new Set(["thalorna", "artthalorna"]);
const BEING_KINDS = new Set(["portrait", "creature-landscape"]);
const OTHER_ROLES = new Set([
    "banner",
    "icon",
    "icon-source",
    "emblem",
    "map",
    "background",
    "media",
]);

/**
 * Identify being masters from their artwork provenance, not from notes.
 * The artwork collection's own kind describes each master and alternative.
 * @param {Map<string, any>} masters Private master records by image Address.
 * @returns {Set<string>} Being image Addresses.
 */
export function classifyBeingMasters(masters) {
    const addresses = new Set();
    for (const [address, master] of masters) {
        const tuple = readCanonicalKey(address);
        if (
            !tuple ||
            tuple.system !== "none" ||
            tuple.type !== "image" ||
            !ART_PACKAGES.has(tuple.package) ||
            (master.dependency && !master.indexed) ||
            !BEING_KINDS.has(master.record.kind) ||
            OTHER_ROLES.has(
                String(master.record.role ?? "")
                    .trim()
                    .toLowerCase(),
            )
        )
            continue;
        addresses.add(address);
    }
    return addresses;
}

/**
 * Refuse a being derivative that differs from its own master's proportions.
 * One output pixel of height rounding is allowed for width-driven resizes.
 * @param {Buffer|Uint8Array} source Master bytes.
 * @param {Buffer|Uint8Array} output Derived bytes, including cached bytes.
 * @param {string} file Source file for the diagnostic.
 * @returns {Promise<void>} Resolves when proportions match.
 */
export async function assertBeingRatio(source, output, file) {
    const relative = path.relative(process.cwd(), file) || file;
    const failure = () => {
        const error = new Error(
            `${relative}: error: being picture derivative proportions differ from its master`,
        );
        error.located = true;
        return error;
    };
    let original;
    let derived;
    try {
        original = await sharp(source).metadata();
        derived = await sharp(output).metadata();
    } catch {
        throw failure();
    }
    const { width: sw, height: sh } = original;
    const { width: dw, height: dh } = derived;
    if (!sw || !sh || !dw || !dh || Math.abs(sw * dh - sh * dw) > sw) throw failure();
}
