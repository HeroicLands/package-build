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

import { completeAddress, ownDocumentSystem, renderAddress } from "./address.mjs";
import { NOTE_SYSTEM } from "./systems.mjs";
import { sohlActorShortcode } from "./actor-shortcode.mjs";
import { JOURNAL_TYPES, packForType } from "./ids.mjs";
import { hasDocEntry } from "./item-docs.mjs";
import { standingsDigest } from "./standings.mjs";
import { currencyDigest } from "./currencies.mjs";
import { isGmNote } from "./note-vocabulary.mjs";
import { nameFullOf } from "./name-forms.mjs";

/**
 * Names and published destinations for reference presentation.
 * Stubs contribute names, never pages or documents. The published index
 * remains separate so body-link validation retains its publication rules.
 * @param {readonly object[]} records - Decoded local or fetched records.
 * @param {Map<string, object>} [published] - Actual published link destinations.
 * @param {import("../content-config.mjs").ContentBuildConfig} [config] - The resolved configuration.
 * @returns {Map<string, object>} Canonical lookup keys and presentation values.
 */
export function buildReferenceTargets(records, published = new Map(), config) {
    const targets = new Map();
    for (const record of records) {
        if (!record.package || !record.type || !record.shortcode) continue;
        // `subType` and the standings a body confers both ride along for the
        // same reason: a caller resolving a reference often needs to know what
        // it found, not only where it is. A rank is a number on the *being*
        // and what that number is called is declared on the *body*, so the
        // ladder travels with the reference rather than being looked up a
        // second way. A currency note's coins travel for the same reason: a
        // polity states only where its par differs from the coin's. Whether
        // the note is tagged `gm` travels too, so a public page leaves out
        // what it may not show.
        const standings = standingsDigest(record);
        const currency = currencyDigest(record);
        const value = {
            // Raw frontmatter as well as records reach here, so the name is
            // read through the normalizer a record's `name.full` came from: a
            // string, or nothing where only an inherited language decides it.
            name:
                typeof record.name === "string" ?
                    record.name
                :   nameFullOf(record.name, record.data?.lang),
            ...(record.subType !== undefined ? { subType: record.subType } : {}),
            ...(standings ? { standings } : {}),
            ...(currency ? { currency } : {}),
            ...(isGmNote(record) ? { gm: true } : {}),
        };
        const systems = new Set([ownDocumentSystem(record.type)]);
        if (JOURNAL_TYPES.has(record.type) || hasDocEntry(record.type, config))
            systems.add(NOTE_SYSTEM);
        for (const system of systems) {
            const address = completeAddress({
                package: record.package,
                system,
                type: record.type,
                shortcode: record.shortcode,
            });
            const key = renderAddress(address);
            targets.set(key, { ...targets.get(key), ...value });
        }
        for (const [system, entry] of Object.entries(record.foundry ?? {})) {
            const address = completeAddress({
                package: record.package,
                system,
                type: record.type,
                shortcode: record.shortcode,
            });
            const key = renderAddress(address);
            targets.set(key, {
                ...targets.get(key),
                ...value,
                ...(entry.uuid ? { uuid: entry.uuid } : {}),
                ...(system === "sohl" && packForType(record.type).docType === "Actor" ?
                    { actorShortcode: sohlActorShortcode(record) }
                :   {}),
            });
        }
    }
    for (const [key, value] of published) targets.set(key, { ...targets.get(key), ...value });
    return targets;
}
