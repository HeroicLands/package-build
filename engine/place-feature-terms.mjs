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

/** A feature kind: one lowercase word, or two joined by a hyphen. */
export const FEATURE_KIND_PATTERN = /^[a-z]+(?:-[a-z]+)?$/;

/**
 * The keys a feature row carries, as inner-key declarations.
 *
 * @type {readonly import("./data-keys.mjs").InnerKeySpec[]}
 */
export const FEATURE_FIELDS = Object.freeze(
    [
        {
            name: "kind",
            kind: "string",
            required: true,
            shape: "a slug: one lowercase word, or two joined by a hyphen",
            describe:
                "What the feature is, in the singular: `volcano`, `salt-lake`. The set of kinds is open.",
        },
        {
            name: "name",
            kind: "map",
            required: true,
            shape: "a map of language code to a name or a list of names",
            values: Object.freeze({
                kind: "string-or-list",
                shape: "a name or a list of names",
                describe: "The feature's name in the language the key names.",
                entries: Object.freeze({ kind: "string", shape: "a name" }),
            }),
            describe:
                "The feature's name under the code of each language that names it, as a note's `name` lists its forms.",
        },
        {
            name: "description",
            kind: "string",
            shape: "one line of text",
            describe: "A one-line description of the feature.",
        },
        {
            name: "shortcode",
            kind: "address",
            shape: "a place shortcode, or its Address",
            describe: "The place note that describes the feature, where one exists.",
        },
    ].map(Object.freeze),
);

/** A region's listed features. */
export const FEATURES_FIELD = Object.freeze({
    name: "features",
    kind: "list",
    advisory: true,
    shape: "list of `{ kind, name, description?, shortcode? }`",
    entries: Object.freeze({
        kind: "map",
        shape: "a feature — `{ kind, name, description?, shortcode? }`",
        fields: FEATURE_FIELDS,
    }),
    describe:
        "Region only: the named natural and built features inside the region, most without a note. `kind` is open: any singular slug is accepted. Every shape problem in the list is a warning.",
});
