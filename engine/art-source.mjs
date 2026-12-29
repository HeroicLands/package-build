/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import path from "node:path";

const sources = new WeakMap();

/**
 * Associate a record with its private input without serializing the path.
 * @param {object} record Asset record.
 * @param {string} file Private input.
 * @param {{master?: boolean}} [options] Whether the input is a canonical master.
 * @returns {object} The record.
 */
export function setArtSource(record, file, { master = false } = {}) {
    sources.set(record, { file, master });
    return record;
}

/**
 * Preserve a source association across a record copy.
 * @param {object} from Original record.
 * @param {object} to Copied record.
 * @returns {object} The copy.
 */
export function copyArtSource(from, to) {
    const source = sources.get(from);
    return source ? setArtSource(to, source.file, { master: source.master }) : to;
}

/**
 * Locate the input named by an asset diagnostic.
 * @param {Record<string, any>} record Asset record.
 * @param {string} assetsBase Public asset root.
 * @returns {string} Diagnostic source path.
 */
export function artSource(record, assetsBase) {
    return sources.get(record)?.file ?? path.join(assetsBase, record.asset.path);
}

/**
 * Whether a record comes from a canonical master in this build.
 * @param {object} record Asset record.
 * @returns {boolean} Whether the source is a canonical master.
 */
export function hasMasterSource(record) {
    return sources.get(record)?.master === true;
}
