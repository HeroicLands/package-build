/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isAddressTuple, parseAddress, readCanonicalKey } from "./address.mjs";
import { ITEM_MODEL_TYPES } from "./item-terms.mjs";

/**
 * Whether a government or seat carries the closed spoiler reference form.
 * Address syntax and target resolution are checked in the field's context.
 * @param {unknown} value - An authored or decoded reference.
 * @returns {boolean} True for a complete spoiler reference wrapper.
 */
export function isSpoilerReference(value) {
    return (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        !isAddressTuple(value) &&
        Object.keys(value).length === 2 &&
        Object.hasOwn(value, "ref") &&
        (value.spoiler === true || value.secret === true) &&
        ((typeof value.ref === "string" && value.ref.trim() !== "") || isAddressTuple(value.ref))
    );
}

/**
 * The actual Address a government or seat names, without changing its source.
 * Ordinary references, explicit null and absence retain their own meanings.
 * @param {any} value - An authored or decoded reference.
 * @returns {any} The actual reference, or the value as supplied.
 */
export function referenceValue(value) {
    return isSpoilerReference(value) ? value.ref : value;
}

/**
 * Whether a value declares a spoiler marker, including malformed wrappers.
 * @param {unknown} value - A possible reference.
 * @returns {boolean} True for a map carrying a spoiler reference key.
 */
export function hasSpoilerMarker(value) {
    return (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        (Object.hasOwn(value, "spoiler") ||
            Object.hasOwn(value, "secret") ||
            Object.hasOwn(value, "ref"))
    );
}

/** Whether a value carries a spoiler reference marker. */
export const hasPrivateMarker = hasSpoilerMarker;

/** Remove spoiler home and settlement location references from public data.
 * @param {object} data - Authored data block.
 * @returns {object} A public copy of the data.
 */
export function publicLocationReferences(data) {
    const out = { ...data };
    if (Array.isArray(data.homes)) out.homes = data.homes.filter((home) => !hasSpoilerMarker(home));
    else if (Object.hasOwn(data, "homes")) delete out.homes;
    if (Array.isArray(data.settlements))
        out.settlements = data.settlements.map((row) => {
            if (
                !row ||
                typeof row !== "object" ||
                Array.isArray(row) ||
                !hasSpoilerMarker(row.location)
            )
                return row;
            const { location, ...visible } = row;
            return visible;
        });
    else if (Object.hasOwn(data, "settlements")) delete out.settlements;
    return out;
}

/** Original positions of entries that survive a public projection. */
const itemPositions = new WeakMap();

/** The index of a visible entry in the authored YAML array. */
export function authoredItemIndex(entries, index) {
    return itemPositions.get(entries)?.[index] ?? index;
}

function filterItemEntries(entries, visible) {
    const positions = [];
    const filtered = entries.filter((entry, index) => {
        if (!visible(entry)) return false;
        positions.push(authoredItemIndex(entries, index));
        return true;
    });
    if (filtered.length !== entries.length || itemPositions.has(entries))
        itemPositions.set(filtered, positions);
    return filtered;
}

/** Omit spoiler item references while preserving public item entries.
 * @param {unknown} value - An authored item list.
 * @param {Set<string>} [hiddenKeys] - Keys of private entries and their overrides.
 * @returns {unknown} The public list or its original non-list value.
 */
export function publicItemReferences(value, hiddenKeys = new Set()) {
    if (!Array.isArray(value)) return value;
    return filterItemEntries(
        value,
        (entry) =>
            !hasSpoilerMarker(entry) &&
            !hasSpoilerMarker(entry?.model) &&
            !hiddenKeys.has(entry?.key),
    );
}

/** Project system-specific skill references for a public audience.
 * @param {object} fm - Authored note.
 * @param {{system?: string, authoredItems?: unknown}} [options] - System and captured authored item entries.
 * @returns {object} A public copy.
 */
export function publicSystemSkillReferences(fm, { system, authoredItems = fm.authoredItems } = {}) {
    const out = { ...fm };
    const neutralEntries = [fm.data?.items, authoredItems].flatMap((entries) =>
        Array.isArray(entries) ? entries : [],
    );
    const neutralKeys = new Set(
        neutralEntries.map((entry) => entry?.key).filter((key) => typeof key === "string"),
    );
    const hiddenNeutralKeys = new Set(
        neutralEntries
            .filter((entry) => hasSpoilerMarker(entry?.model))
            .map((entry) => entry.key)
            .filter((key) => typeof key === "string"),
    );
    const identity = (value, defaultSystem) => {
        const tuple =
            isAddressTuple(value) ? value : (
                parseAddress(
                    value,
                    {
                        package: fm.package ?? "local",
                        system: defaultSystem,
                        type: "skill",
                        types: new Set(["skill"]),
                    },
                    { declared: true },
                )
            );
        return isAddressTuple(tuple) && tuple.type === "skill" ? tuple : undefined;
    };
    for (const systemName of ["sohl", "hm3"])
        for (const entry of Array.isArray(fm[systemName]?.items) ? fm[systemName].items : []) {
            if (
                typeof entry?.key !== "string" ||
                !neutralKeys.has(entry.key) ||
                !hasSpoilerMarker(entry.model)
            )
                continue;
            if (systemName === system) {
                hiddenNeutralKeys.add(entry.key);
                continue;
            }
            const privateIdentity = identity(entry.model.ref, systemName);
            const shared = neutralEntries.filter((item) => item?.key === entry.key);
            if (
                !privateIdentity ||
                shared.some((item) => {
                    const model = item?.model;
                    const publicIdentity = identity(model, "note");
                    const sameSkill =
                        publicIdentity &&
                        publicIdentity.shortcode === privateIdentity.shortcode &&
                        (publicIdentity.package === privateIdentity.package ||
                            (!fm.package &&
                                ((!isAddressTuple(model) && !readCanonicalKey(model)) ||
                                    (!isAddressTuple(entry.model.ref) &&
                                        !readCanonicalKey(entry.model.ref)))));
                    const inline =
                        model == null &&
                        typeof item?.name === "string" &&
                        item.name.trim() !== "" &&
                        typeof item?.type === "string" &&
                        item.type.trim() !== "";
                    return (
                        sameSkill ||
                        (!inline && typeof model !== "string" && !isAddressTuple(model))
                    );
                })
            )
                hiddenNeutralKeys.add(entry.key);
        }
    if (fm.data && typeof fm.data === "object" && Object.hasOwn(fm.data, "items")) {
        out.data = { ...fm.data };
        if (Array.isArray(fm.data.items))
            out.data.items = publicItemReferences(fm.data.items, hiddenNeutralKeys);
        else delete out.data.items;
    }
    if (Array.isArray(authoredItems))
        out.authoredItems = publicItemReferences(authoredItems, hiddenNeutralKeys);
    for (const key of ["sohl", "hm3"]) {
        const block = fm[key];
        if (!block || typeof block !== "object" || Array.isArray(block)) continue;
        const systemBlock = block.system;
        out[key] = { ...block };
        if (Array.isArray(block.items)) {
            const privateSystemKeys = new Set(
                block.items
                    .filter((entry) => hasSpoilerMarker(entry?.model))
                    .map((entry) => entry.key)
                    .filter((value) => typeof value === "string"),
            );
            const independent = (entry) => {
                if (!entry || typeof entry !== "object" || privateSystemKeys.has(entry.key))
                    return false;
                const privateModels = [
                    ...neutralEntries
                        .filter((item) => item?.key === entry.key && hasSpoilerMarker(item.model))
                        .map((item) => item.model.ref),
                    ...[fm.sohl, fm.hm3]
                        .flatMap((other) => (Array.isArray(other?.items) ? other.items : []))
                        .filter((item) => item?.key === entry.key && hasSpoilerMarker(item.model))
                        .map((item) => item.model.ref),
                ];
                const privateIdentities = privateModels.map((value) => identity(value, "note"));
                if (!privateIdentities.length || privateIdentities.some((value) => !value))
                    return false;
                if (entry.model == null)
                    return (
                        typeof entry.type === "string" &&
                        entry.type !== "skill" &&
                        typeof entry.name === "string" &&
                        entry.name.trim() !== ""
                    );
                const written = entry.model;
                if (hasSpoilerMarker(written)) return false;
                const tuple =
                    isAddressTuple(written) ? written : (
                        parseAddress(
                            written,
                            {
                                package: fm.package ?? "local",
                                system: key,
                                type: entry.type,
                                types: new Set([...ITEM_MODEL_TYPES, entry.type].filter(Boolean)),
                            },
                            { declared: true },
                        )
                    );
                if (!isAddressTuple(tuple)) return false;
                if (tuple.type !== "skill") return true;
                return privateIdentities.every(
                    (hidden) =>
                        tuple.shortcode !== hidden.shortcode ||
                        (fm.package && tuple.package !== hidden.package),
                );
            };
            out[key].items = filterItemEntries(
                block.items,
                (entry) =>
                    !hasSpoilerMarker(entry) &&
                    !hasSpoilerMarker(entry?.model) &&
                    !privateSystemKeys.has(entry?.key) &&
                    (!hiddenNeutralKeys.has(entry?.key) || independent(entry)),
            );
            for (let index = 0; index < out[key].items.length; index++) {
                const entry = out[key].items[index];
                if (!entry?.system || !Array.isArray(entry.system.commonSkills)) continue;
                out[key].items[index] = {
                    ...entry,
                    system: {
                        ...entry.system,
                        commonSkills: publicItemReferences(entry.system.commonSkills),
                    },
                };
            }
        } else if (Object.hasOwn(block, "items")) delete out[key].items;
        if (Array.isArray(block.commonSkills))
            out[key].commonSkills = publicItemReferences(block.commonSkills);
        else if (Object.hasOwn(block, "commonSkills")) delete out[key].commonSkills;
        if (
            systemBlock &&
            typeof systemBlock === "object" &&
            !Array.isArray(systemBlock) &&
            Object.hasOwn(systemBlock, "commonSkills")
        ) {
            out[key].system = { ...systemBlock };
            if (Array.isArray(systemBlock.commonSkills))
                out[key].system.commonSkills = publicItemReferences(systemBlock.commonSkills);
            else delete out[key].system.commonSkills;
        }
    }
    return out;
}
