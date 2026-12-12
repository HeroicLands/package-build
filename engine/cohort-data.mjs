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
/** Cohort roster validation shared by note lint and Actor compilation. @module */
import { isAddressSegment } from "./address-charset.mjs";
import { sohlActorShortcode } from "./actor-shortcode.mjs";
import { canonicalKey, readCanonicalKey } from "./address.mjs";
import { isPlainMap, pathLabel } from "./data-keys.mjs";
import { locatedFinding } from "./diagnostics.mjs";
import { packForType } from "./ids.mjs";

/** Roles stored by SoHL's cohort Actor. */
export const COHORT_ROLES = Object.freeze(["director", "member", "subordinate"]);

/** Authorable roster fields. */
export const COHORT_FIELDS = Object.freeze([
    {
        name: "members",
        kind: "list",
        shape: "An ordered list of actor shortcodes and roles.",
        describe:
            "Required roster; an empty list is a cohort with no members. Each actor has its own note and items.",
        entries: {
            kind: "map",
            shape: "A member record.",
            fields: [
                {
                    name: "shortcode",
                    kind: "string",
                    required: true,
                    shape: "An actor shortcode.",
                    describe:
                        "A unique emitted SoHL actor shortcode in this package or its dependencies.",
                },
                {
                    name: "role",
                    kind: "string",
                    required: true,
                    allowed: COHORT_ROLES,
                    shape: "A cohort role.",
                    describe: "The member's role: director, member, or subordinate.",
                },
            ],
        },
    },
    {
        name: "leader",
        kind: "string",
        shape: "A member shortcode.",
        describe: "Optional leader, selected from members. Omit for a leaderless cohort.",
    },
]);

/**
 * Count distinct SoHL actors carrying a runtime shortcode.
 * Lint's local notes retain their system blocks; pack indexes and dependencies
 * expose the published Actor UUID. A name without an Actor cannot supply a member.
 * @param {any} index - The content or pack reference index.
 * @param {string} code - The authored shortcode.
 * @returns {number} Distinct actor identities.
 */
function actorMatches(index, code) {
    const actors = new Map();
    const references = new Map([
        ...(index.foreign?.index ?? index.foreign ?? []),
        ...(index.foreignReferences ?? []),
        ...(index.referenceTargets ?? []),
    ]);
    for (const [key, hit] of references) {
        const address = readCanonicalKey(key);
        if (
            address?.system === "sohl" &&
            packForType(address.type).docType === "Actor" &&
            typeof hit?.uuid === "string" &&
            hit.uuid.includes(".Actor.")
        )
            actors.set(key, hit.actorShortcode);
    }
    for (const note of index.notes ?? []) {
        const fm = note.fm ?? note;
        if (packForType(fm.type).docType === "Actor" && isPlainMap(fm.sohl))
            actors.set(
                canonicalKey(index.contentPackage, "sohl", fm.type, fm.shortcode),
                sohlActorShortcode(fm),
            );
    }
    const matches = [...actors.values()].filter((shortcode) => shortcode === code);
    return matches.length;
}

/**
 * Validate the complete authored roster without modifying any actor.
 * @param {any} note - The note and its source.
 * @param {{index?: any}} [options] - Available actor reference index.
 * @returns {object[]} Located errors.
 */
export function checkCohortData(note, { index } = {}) {
    const fm = note.fm ?? note;
    if (fm.type !== "cohort") return [];
    const data = fm.data ?? {};
    const out = [];
    const report = (path, message) =>
        out.push(
            locatedFinding(note, path, `${pathLabel(path)}: ${message}`, "cohort.roster-invalid"),
        );
    for (const key of ["members", "leaderCode"])
        if (Object.hasOwn(fm.sohl?.system ?? {}, key))
            report(
                ["sohl", "system", key],
                "the roster is authored only in data.members and data.leader",
            );
    for (const [container, value] of [
        ["data", data],
        ["sohl", fm.sohl ?? {}],
    ])
        if (Object.hasOwn(value, "items"))
            report([container, "items"], "items belong to member actors, not the cohort");
    if (!Array.isArray(data.members)) {
        report(["data", "members"], "must be an ordered list; write [] for no members");
        return out;
    }
    const seen = new Set();
    data.members.forEach((row, i) => {
        const path = ["data", "members", i];
        if (!isPlainMap(row)) {
            report(path, "must be a member record with shortcode and role");
            return;
        }
        for (const key of Object.keys(row))
            if (key !== "shortcode" && key !== "role")
                report([...path, key], "is not a member field");
        if (!COHORT_ROLES.includes(row.role))
            report([...path, "role"], "must be director, member, or subordinate");
        const code = row.shortcode;
        if (!isAddressSegment(code)) {
            report(
                [...path, "shortcode"],
                "must be a nonblank lowercase alphanumeric actor shortcode",
            );
            return;
        }
        if (code === sohlActorShortcode(fm))
            report([...path, "shortcode"], "a cohort cannot be its own member");
        else if (seen.has(code))
            report([...path, "shortcode"], `duplicates member ${JSON.stringify(code)}`);
        else if (index) {
            const count = actorMatches(index, code);
            if (count !== 1)
                report(
                    [...path, "shortcode"],
                    count ?
                        `${JSON.stringify(code)} is ambiguous across SoHL actors; each member needs a unique shortcode`
                    :   `${JSON.stringify(code)} does not resolve to a SoHL Actor in this package or its dependencies`,
                );
        }
        seen.add(code);
    });
    if (Object.hasOwn(data, "leader") && (!isAddressSegment(data.leader) || !seen.has(data.leader)))
        report(["data", "leader"], "must name a member shortcode; omit it for no leader");
    return out;
}
