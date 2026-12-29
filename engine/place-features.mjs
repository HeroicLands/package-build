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

/**
 * A region's named features: `data.features`, a list of the volcanoes, lakes,
 * passes and other landmarks inside a region, most of which have no note.
 *
 * A row is `{ kind, name, description?, shortcode? }`. `kind` is a slug from
 * an open set: any lowercase word, or two joined by a hyphen, is accepted, and
 * the check holds no list of kinds. `name` is a map from language code to the
 * feature's name in that language, a string or a list of strings. `shortcode`
 * names the place note that describes the feature, where one exists.
 *
 * Every finding about the list is a warning. The field is declared
 * `advisory`, so the container check and the inner-key check report a wrong
 * shape as a warning too, and a feature list never stops a build.
 *
 * @module
 */

import { acceptsType, parseAddress, renderAddress } from "./address.mjs";
import { encodeAddresses } from "./address-values.mjs";
import { fitsKind, isPlainMap } from "./data-keys.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { FALLBACK_LANGUAGE } from "./name-forms.mjs";
import { NOTE_SYSTEM } from "./systems.mjs";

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

/** Whether a value is a nonempty string. */
const nonempty = (value) => typeof value === "string" && value.trim() !== "";

/**
 * Check a place note's `data.features`.
 *
 * The container and inner-key checks report a value of the wrong kind, an
 * undeclared key and a missing key. This check adds what those cannot say: a
 * list on a place that is not a region, a kind that is not a slug, a name map
 * that is empty, keyed by an undeclared language or holding a form that is not
 * text, and a shortcode that names no place.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @param {object} [opts]
 * @param {object} [opts.index] - The link index, for resolving `shortcode`.
 *   Absent, the shortcode is not resolved.
 * @param {Iterable<string>} [opts.languages] - The configured language codes.
 *   A name key is one of them, or `en`.
 * @returns {object[]} Findings, each a warning.
 */
export function checkFeatures(note, { index, languages } = {}) {
    const list = note.fm?.data?.features;
    if (list === undefined || list === null) return [];
    const raw = note.raw ?? "";
    const warn = (path, rule, message) => ({
        file: note.file,
        ...positionOfFrontmatterPath(raw, ["data", "features", ...path]),
        severity: "warning",
        rule,
        message,
    });
    if (
        String(note.fm?.type ?? "").toLowerCase() !== "place" ||
        String(note.fm?.subType ?? "").toLowerCase() !== "region"
    )
        return [warn([], "place.feature-scope", "`data.features` is for region notes only")];
    if (!Array.isArray(list)) return [];

    const codes = new Set([FALLBACK_LANGUAGE, ...(languages ?? [])]);
    const here = {
        types: index?.types ?? new Set(["place"]),
        packages: index?.packages,
        package: index?.contentPackage,
        system: NOTE_SYSTEM,
        type: "place",
    };
    const findings = [];
    list.forEach((row, i) => {
        if (!isPlainMap(row)) return;
        const label = (key) => `\`data.features[${i}].${key}\``;

        if (typeof row.kind === "string" && !FEATURE_KIND_PATTERN.test(row.kind))
            findings.push(
                warn(
                    [i, "kind"],
                    "place.feature-kind",
                    `${label("kind")} should be a slug, one lowercase word or two joined by a ` +
                        `hyphen, but reads ${JSON.stringify(row.kind)}`,
                ),
            );

        const name = row.name;
        if (isPlainMap(name) || (Array.isArray(name) && name.length === 0)) {
            const entries = isPlainMap(name) ? Object.entries(name) : [];
            if (!entries.length)
                findings.push(
                    warn(
                        [i, "name"],
                        "place.feature-name",
                        `${label("name")} should name the feature in at least one language`,
                    ),
                );
            for (const [code, forms] of entries) {
                if (!codes.has(code))
                    findings.push(
                        warn(
                            [i, "name", code],
                            "place.feature-name",
                            `${label(`name.${code}`)} is not a language code \`languages:\` ` +
                                `declares, or \`${FALLBACK_LANGUAGE}\``,
                        ),
                    );
                // A map in place of a name, and a list entry that is not text,
                // are the inner-key check's findings.
                if (isPlainMap(forms)) continue;
                const text =
                    nonempty(forms) ||
                    (Array.isArray(forms) &&
                        forms.length > 0 &&
                        forms.every((form) => typeof form !== "string" || nonempty(form)));
                if (!text)
                    findings.push(
                        warn(
                            [i, "name", code],
                            "place.feature-name",
                            `${label(`name.${code}`)} should be a name or a list of names, ` +
                                `but reads ${JSON.stringify(forms)}`,
                        ),
                    );
            }
        }

        const shortcode = row.shortcode;
        // Absent, or not one value: the inner-key check reports the shape.
        if (shortcode === undefined || shortcode === null || shortcode === "") return;
        if (!fitsKind(shortcode, "address")) return;
        const read = parseAddress(shortcode, here);
        if (read.reason || !acceptsType(read, ["place"])) {
            findings.push(
                warn(
                    [i, "shortcode"],
                    "place.feature-shortcode",
                    `${label("shortcode")} should name a place, by its shortcode or its ` +
                        `Address, but reads ${JSON.stringify(encodeAddresses(shortcode))}`,
                ),
            );
            return;
        }
        if (!index?.addressHit) return;
        const address = renderAddress(read);
        if (!index.addressHit(address))
            findings.push(
                warn(
                    [i, "shortcode"],
                    "place.feature-shortcode",
                    `${label("shortcode")} names "${encodeAddresses(shortcode)}", and no place ` +
                        `at ${address} is declared by this package or by a fetched index`,
                ),
            );
    });
    return findings;
}
