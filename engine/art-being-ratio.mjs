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
import { buildPrimaryNoteIndex, resolvePrimaryNote } from "./art-primary-note.mjs";

/**
 * Identify masters named by being notes, including their linked alternatives.
 * Only the image addresses are retained for the rendering pass.
 * @param {Map<string, any>} masters Private master records by image Address.
 * @param {readonly Record<string, any>[]} records Content index records.
 * @returns {Set<string>} Being image Addresses.
 */
export function classifyBeingMasters(masters, records) {
    const index = buildPrimaryNoteIndex(records);
    const addresses = new Set();
    for (const [address] of masters) {
        if (resolvePrimaryNote(index, address).note?.type === "being") addresses.add(address);
    }
    for (const address of [...addresses]) {
        const master = masters.get(address);
        const alternative =
            master.indexed ? master.indexed.nonAiAlternative : master.record.nonAiAlternative;
        const other = masters.get(alternative);
        const sourceNote = resolvePrimaryNote(index, address).note;
        const alternativeNote = resolvePrimaryNote(index, alternative);
        if (
            other &&
            sourceNote &&
            other.record.primaryNote === sourceNote.address &&
            ["no-note", "not-being-or-affiliation"].includes(alternativeNote.reason)
        )
            addresses.add(alternative);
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
