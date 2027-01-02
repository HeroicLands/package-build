/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The notes a note's front matter names, as links for the Related card.
 *
 * A note connects to another through its prose and through its structure. The
 * prose is wikilinks, which the site build reads off the rendered body. The
 * structure is every Address the note format declares in the front matter:
 * `data.subjects`, `data.culture`, `data.parents`, `data.government`, a
 * settlement row's `location` and the rest. This module lists those Addresses
 * for one note, so each becomes a link in the same graph.
 *
 * **The caller passes the front matter a page publishes**, from
 * {@link module:engine/site-page.publicPageFrontmatter}. Whatever that
 * projection withholds adds nothing: a membership marked as a spoiler and the social ties
 * to it, a home or location marked as a spoiler, an item model marked as a spoiler and the system entry
 * that shares its key, and a scenario entry players do not see.
 *
 * **Which fields count** is not decided here. {@link addressPositions} answers
 * it from the note format's own declarations, so a field added to the format
 * reaches the Related card with no change to this module.
 *
 * **What is left out:**
 *
 * - An asset or a folder position (art slots, `packFolder`). Those name files,
 *   not pages.
 * - An event's Addresses. The event views the build generates list them.
 * - `data.seeAlso`. Its entries are the author's deliberate references, which
 *   the card already shows first, with their glosses.
 * - A private reference, `{ref, secret: true}`, wherever one remains in the
 *   value passed in.
 * - A value that did not parse as an Address, which the front-matter check
 *   reports at its own position.
 *
 * @module
 */

import { isAddressTuple } from "./address.mjs";
import { AddressEntries, AddressLink } from "./address-values.mjs";
import { ASSET_TYPE_NAMES } from "./asset-types.mjs";
import { addressPositions } from "./note-addresses.mjs";
import { isSpoilerReference } from "./spoiler-references.mjs";

/**
 * The values at a declared path, expanding `*` over a list's entries or a
 * map's values.
 *
 * @param {unknown} value - The value at the current step.
 * @param {readonly string[]} path - The steps left.
 * @returns {unknown[]} Every value the path reaches.
 */
function valuesAt(value, path) {
    if (!path.length) return [value];
    if (!value || typeof value !== "object" || isAddressTuple(value)) return [];
    const [head, ...tail] = path;
    if (head === "*") {
        const entries = Array.isArray(value) ? value : Object.values(value);
        return entries.flatMap((entry) => valuesAt(entry, tail));
    }
    return valuesAt(value[head], tail);
}

/**
 * Every Address tuple inside one position's value.
 *
 * @param {unknown} value - What the position holds.
 * @param {object[]} out - Collects the tuples.
 * @returns {void}
 */
function collect(value, out) {
    if (value == null || typeof value !== "object") return;
    if (isAddressTuple(value)) {
        out.push(value);
        return;
    }
    if (value instanceof AddressLink) {
        out.push(value.target);
        return;
    }
    if (value instanceof AddressEntries) {
        for (const entry of value.entries) out.push(entry.target);
        return;
    }
    if (isSpoilerReference(value)) return;
    if (Array.isArray(value)) {
        for (const entry of value) collect(entry, out);
        return;
    }
    // A role entry keeps its Address under `ref`; the other keys are text.
    if (Object.hasOwn(value, "ref")) collect(value.ref, out);
}

/**
 * The Addresses a note's front matter names.
 *
 * @param {object} fm - The note's front matter as its page publishes it.
 * @param {object} [context] - The address context, as
 *   {@link module:engine/note-addresses.noteAddressContext} builds it.
 * @returns {object[]} The Address tuples, in field order, repeats included.
 */
export function frontMatterAddresses(fm, context = {}) {
    if (!fm || typeof fm !== "object") return [];
    const out = [];
    for (const position of addressPositions(fm, context)) {
        if (position.system === "none" || position.path.includes("events")) continue;
        if (position.path[0] === "data" && position.path[1] === "seeAlso") continue;
        for (const value of valuesAt(fm, position.path)) collect(value, out);
    }
    return out.filter((tuple) => !ASSET_TYPE_NAMES.has(tuple.type));
}
