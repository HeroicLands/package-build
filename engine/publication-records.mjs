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

import { isGmNote } from "./note-vocabulary.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { readCanonicalKey } from "./address.mjs";
import { encodeAddresses } from "./address-values.mjs";

/**
 * Records whose owning source note is public. A documentation record shares
 * its source's package, type and shortcode even when it has no destination.
 * Assets and package records do not inherit a note's visibility.
 * Derived citations omit hidden owners without changing the captured source.
 * @param {readonly object[]} records - Complete local index records.
 * @returns {object[]} Public sources and their companion records.
 */
export function publicContentRecords(records) {
    const identity = (record) => JSON.stringify([record.package, record.type, record.shortcode]);
    const hidden = new Set(
        records
            .filter(
                (record) =>
                    isNoteRecord(record) && record.type && record.shortcode && isGmNote(record),
            )
            .map(identity),
    );
    return records
        .filter(
            (record) =>
                !(isNoteRecord(record) && isGmNote(record)) &&
                (!(isNoteRecord(record) || record.documents) || !hidden.has(identity(record))),
        )
        .map((record) => {
            if (!Array.isArray(record.citations)) return record;
            return {
                ...record,
                citations: record.citations.map((citation) =>
                    !Array.isArray(citation?.notes) ?
                        citation
                    :   {
                            ...citation,
                            notes: citation.notes.filter((note) => {
                                const target = readCanonicalKey(encodeAddresses(note));
                                return !target || !hidden.has(identity(target));
                            }),
                        },
                ),
            };
        });
}
