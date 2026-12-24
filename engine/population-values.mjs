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

import { fitsKind } from "./data-keys.mjs";
import { publicStandings, secretBodies, readStandings, isSecretStanding } from "./standings.mjs";
import { AddressEntries } from "./address-values.mjs";
import { isAddressTuple, parseAddress, renderAddress, readCanonicalKey } from "./address.mjs";
import { PUBLIC_CULTURE } from "./index-records.mjs";
import {
    hasPrivateMarker,
    publicLocationReferences,
    publicSystemSkillReferences,
} from "./secret-references.mjs";

/** @typedef {{actual: number|string|null, apparent?: number|string|null}} Population */
/** @typedef {{actual: number|null, apparent: number|null}} ProjectedPopulation */

/** @param {number|string|null} value @returns {number|null} */
function numberOrNull(value) {
    if (value === null) return null;
    if (!fitsKind(value, "number"))
        throw new TypeError("Population figure must be a number or null");
    return Number(value);
}
/** @typedef {"public"|"all"} PopulationAudience */

/** @param {Population|undefined} value @returns {number|null|undefined} */
export function populationActual(value) {
    return value === undefined ? undefined : numberOrNull(value.actual);
}
/** @param {Population|undefined} value @returns {number|null|undefined} */
export function populationApparent(value) {
    return (
        value === undefined ? undefined
        : Object.hasOwn(value, "apparent") ?
            numberOrNull(/** @type {number|string|null} */ (value.apparent))
        :   numberOrNull(value.actual)
    );
}
/** @param {Population|undefined} value @param {PopulationAudience} [audience] @returns {number|null|undefined} */
export function populationForAudience(value, audience = "public") {
    if (audience !== "public" && audience !== "all")
        throw new Error(`Unknown population audience: ${audience}`);
    return audience === "all" ? populationActual(value) : populationApparent(value);
}
/** @param {Population|undefined} value @returns {boolean} */
export function populationDiffers(value) {
    return value !== undefined && populationActual(value) !== populationApparent(value);
}
/** @param {Population|undefined} value @param {PopulationAudience} [audience] @returns {ProjectedPopulation|undefined} */
export function projectPopulation(value, audience = "public") {
    populationForAudience(value, audience);
    if (value === undefined) return undefined;
    const apparent = numberOrNull(
        Object.hasOwn(value, "apparent") ?
            /** @type {number|string|null} */ (value.apparent)
        :   value.actual,
    );
    return {
        actual:
            audience === "public" && populationDiffers(value) ? null : numberOrNull(value.actual),
        apparent,
    };
}
/** Omit public ties that name a body whose membership is secret. */
function publicSocialTies(ties, affiliations, contentPackage) {
    const context = {
        package: contentPackage ?? "local",
        system: "note",
        types: new Set(["being", "affiliation"]),
    };
    const hidden = secretBodies(affiliations, context);
    if (!hidden.size) return ties;
    const hiddenShortcodes = new Set(
        [...hidden].map((address) => readCanonicalKey(address)?.shortcode),
    );
    const ambiguousShortcodes = new Set();
    if (!contentPackage) {
        for (const { body, standing } of readStandings(affiliations).entries) {
            if (!isSecretStanding(standing) || isAddressTuple(body) || readCanonicalKey(body))
                continue;
            const tuple = parseAddress(
                body,
                { ...context, type: "affiliation" },
                { declared: true },
            );
            if (isAddressTuple(tuple)) ambiguousShortcodes.add(tuple.shortcode);
        }
    }
    const visible = (target) => {
        const tuple =
            isAddressTuple(target) ? target : parseAddress(target, context, { declared: true });
        if (!isAddressTuple(tuple) || tuple.type !== "affiliation") return true;
        if (hidden.has(renderAddress(tuple))) return false;
        if (contentPackage) return true;
        const fullyQualified = isAddressTuple(target) || Boolean(readCanonicalKey(target));
        return !(fullyQualified ? ambiguousShortcodes : hiddenShortcodes).has(tuple.shortcode);
    };
    if (ties instanceof AddressEntries)
        return new AddressEntries(ties.entries.filter(({ target }) => visible(target)));
    if (!ties || typeof ties !== "object" || Array.isArray(ties)) return ties;
    return Object.fromEntries(Object.entries(ties).filter(([target]) => visible(target)));
}

/**
 * Frontmatter as an audience sees it: the population figures it may read and,
 * for the public, none of the memberships, governments or seats marked secret.
 *
 * @param {any} fm
 * @param {PopulationAudience} [audience]
 * @param {{contentPackage?: string, system?: string, authoredItems?: unknown}} [options] - The
 *   package that qualifies bare social-tie Addresses, the system, and captured authored item entries.
 * @returns {any}
 */
export function projectPopulationFrontmatter(fm, audience = "public", options = {}) {
    populationForAudience(undefined, audience);
    if (!fm || typeof fm !== "object") return fm;
    const visible = audience === "public" ? publicSystemSkillReferences(fm, options) : { ...fm };
    if (audience === "public") delete visible[PUBLIC_CULTURE];
    const data = fm.data;
    if (data === undefined) return visible;
    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(data))
    )
        throw new TypeError("Frontmatter data must be a plain map");
    const projected = audience === "public" ? publicLocationReferences(data) : { ...data };
    if (audience === "public" && Object.hasOwn(fm, PUBLIC_CULTURE)) {
        if (fm[PUBLIC_CULTURE] === undefined) delete projected.culture;
        else projected.culture = fm[PUBLIC_CULTURE];
    }
    if (audience === "public" && Object.hasOwn(data, "items")) {
        if (Array.isArray(data.items)) projected.items = visible.data.items;
        else delete projected.items;
    }
    if (audience === "public")
        for (const key of ["government", "seat"])
            if (hasPrivateMarker(data[key])) delete projected[key];
    for (const key of ["population", "territorial_population"]) {
        if (Object.hasOwn(data, key)) projected[key] = projectPopulation(data[key], audience);
    }
    if (audience === "public" && Object.hasOwn(data, "affiliations")) {
        if (Object.hasOwn(data, "socialTies"))
            projected.socialTies = publicSocialTies(
                data.socialTies,
                data.affiliations,
                options.contentPackage ?? fm.package,
            );
        projected.affiliations = publicStandings(data.affiliations);
    }
    for (const key of ["settlements", "sites"])
        if (Array.isArray(data[key]))
            projected[key] = projected[key].map((row) => {
                if (
                    !row ||
                    typeof row !== "object" ||
                    ![Object.prototype, null].includes(Object.getPrototypeOf(row)) ||
                    !Object.hasOwn(row, "population")
                )
                    return row;
                return { ...row, population: projectPopulation(row.population, audience) };
            });
    // The seat row names the secret seat when the seat itself is withheld.
    if (audience === "public" && hasPrivateMarker(data.seat)) delete visible.seatRow;
    return { ...visible, data: projected };
}

/**
 * Project an index record, including its captured authored item entries.
 * @param {object} record - A captured index record.
 * @param {PopulationAudience} [audience] - The intended audience.
 * @returns {object} The projected index record.
 */
export function projectPopulationRecord(record, audience = "public") {
    const { authoredItems, ...frontmatter } = record;
    const projected = projectPopulationFrontmatter(frontmatter, audience, { authoredItems });
    if (audience === "all" && authoredItems !== undefined) projected.authoredItems = authoredItems;
    return projected;
}
