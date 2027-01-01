/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Culture occupation catalogs and character creation choices.
 *
 * Local keys identify entries within one culture or companion. Address fields
 * identify notes. Normalized rows preserve source order and inclusive ranges.
 *
 * @module
 */

import { isAddressTuple, parseAddress, renderAddress } from "./address.mjs";
import { locatedFinding } from "./diagnostics.mjs";
import { checkOccupationChoice } from "./occupation-choice.mjs";
import { isErrorFinding, referenceSeverity } from "./reference-warnings.mjs";
import { GM_TAG, SPOILER } from "./spoiler-aliases.mjs";

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim().length > 0;
const isInteger = (value) => Number.isSafeInteger(value) && value > 0;
const frontmatter = (note) => note?.fm ?? note ?? {};
const isCulture = (note) => {
    const fm = frontmatter(note);
    return fm.type === "lore" && fm.subType === "culture";
};
const isChargen = (note) => {
    const fm = frontmatter(note);
    return fm.type === "doc" && fm.subType === "chargen";
};

/** Whether a guide is available to players. */
function publicGuide(note) {
    const fm = frontmatter(note);
    const tags = fm.tags;
    return !(Array.isArray(tags) ? tags : [tags]).some(
        (tag) =>
            typeof tag === "string" &&
            [GM_TAG, SPOILER, "draft"].includes(tag.trim().replace(/^#/, "").toLowerCase()),
    );
}

/**
 * @typedef {object} ChargenOptions
 * @property {object} [index] - Link index with `addressHit`, `contentPackage`, `types` and `packages`.
 * @property {object} [addressContext] - Address defaults and an optional `hit(canonical)` resolver.
 * @property {(record: object) => boolean} [isPublic] - Publication visibility for owners and referenced notes.
 */

/** Address defaults follow the source note's package. */
function contextFor(note, options) {
    const supplied = options.addressContext ?? {};
    return {
        package:
            note?.package ??
            frontmatter(note).package ??
            supplied.package ??
            options.index?.contentPackage,
        types: supplied.types ?? options.index?.types,
        packages: supplied.packages ?? options.index?.packages,
        hit:
            supplied.hit ??
            (options.index?.addressHit ? (key) => options.index.addressHit(key) : undefined),
    };
}

/** Read one note Address without changing the authored system or type. */
function address(value, type, context) {
    const tuple = parseAddress(value, {
        ...context,
        types: context.types ?? new Set([type]),
        system: "note",
        type,
    });
    return isAddressTuple(tuple) && tuple.type === type ? tuple : null;
}

/** Canonical identity of the source note. */
function ownAddress(note, options) {
    const fm = frontmatter(note);
    const tuple = address(fm.shortcode, fm.type, contextFor(note, options));
    return tuple ? renderAddress(tuple) : null;
}

/** The `doc` subtypes a companion's `data.guide` may name. */
const GUIDE_SUBTYPES = Object.freeze(["settingguide", "racialguide"]);

/**
 * A located semantic check and its resolved sources. Its `resolve` takes the
 * subType a target must carry, or a list of the subTypes it may carry.
 */
function checker(note, options) {
    const findings = [];
    const context = contextFor(note, options);
    const source = {
        file: typeof note.file === "string" ? note.file : note.file?.path,
        raw: note.raw,
    };
    const add = (path, message, rule) =>
        findings.push(locatedFinding(source, path, message, rule, referenceSeverity(rule)));
    const resolve = (value, type, path, subType, requirePublic = false) => {
        if (!context.package && !context.hit && isText(value))
            return { key: null, tuple: null, note: null };
        const tuple = address(value, type, context);
        if (!tuple) {
            add(path, `the value must be a ${type} note Address`, "chargen.target");
            return null;
        }
        const key = renderAddress(tuple);
        if (!context.hit) return { key, tuple, note: null };
        const target = context.hit(key);
        if (!target) {
            add(path, `Address ${key} does not resolve to a note`, "chargen.unresolved");
            return null;
        }
        const fm = frontmatter(target);
        const subTypes = subType === undefined ? [] : [subType].flat();
        if (fm.type !== type || (subTypes.length > 0 && !subTypes.includes(fm.subType))) {
            const named =
                subTypes.length > 0 ? subTypes.map((each) => `${type}/${each}`).join(" or ") : type;
            add(path, `Address ${key} must name ${named}`, "chargen.target");
            return null;
        }
        if (
            (options.isPublic && !options.isPublic(target)) ||
            (requirePublic && !publicGuide(target))
        ) {
            add(
                path,
                `Address ${key} is not available in public character creation data`,
                "chargen.visibility",
            );
            return null;
        }
        return { key, tuple, note: target };
    };
    return { findings, context, add, resolve };
}

/** Validate keyed collection entries and retain their authored positions. */
function collection(value, path, check) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
        check.add(path, "the value must be a list", "chargen.shape");
        return [];
    }
    const seen = new Set();
    return value.flatMap((entry, index) => {
        const at = [...path, index];
        if (!isMap(entry)) {
            check.add(at, "the entry must be a map", "chargen.shape");
            return [];
        }
        if (!isText(entry.key) || entry.key.trim() !== entry.key) {
            check.add(
                [...at, "key"],
                "the entry needs a nonempty local key without surrounding whitespace",
                "chargen.key",
            );
        } else if (seen.has(entry.key)) {
            check.add(
                [...at, "key"],
                `local key ${JSON.stringify(entry.key)} is defined more than once`,
                "chargen.duplicate-key",
            );
        }
        seen.add(entry.key);
        return [{ entry, at, ordinal: index + 1 }];
    });
}

/** Require one named text field. */
function textField(entry, field, at, check, required = true) {
    if (!required && entry[field] === undefined) return;
    if (!isText(entry[field]))
        check.add([...at, field], `${field} must be nonempty text`, "chargen.text");
}

/** Validate the catalog and resolve its optional note references. */
function catalog(note, options) {
    const check = checker(note, options);
    const fm = frontmatter(note);
    const value = fm.data?.occupations;
    const occupations = [];
    if (value !== undefined && !isCulture(note)) {
        check.add(
            ["data", "occupations"],
            "occupations belong to lore/culture notes",
            "chargen.scope",
        );
        return { ...check, occupations };
    }
    const cultureAddress = ownAddress(note, options);
    for (const { entry, at, ordinal } of collection(value, ["data", "occupations"], check)) {
        textField(entry, "name", at, check);
        textField(entry, "description", at, check);
        const occupationNote =
            entry.occupationNote === undefined ?
                null
            :   (check.resolve(entry.occupationNote, "being", [...at, "occupationNote"])?.key ??
                null);
        if (occupationNote) {
            const index = {
                contentPackage: check.context.package,
                types: check.context.types,
                packages: check.context.packages,
                addressHit: check.context.hit,
            };
            const template = { fm: { data: { occupationNote: entry.occupationNote } } };
            for (const finding of checkOccupationChoice(template, { index }))
                check.add([...at, "occupationNote"], finding.message, finding.rule);
        }
        const links = {};
        for (const [field, type] of [
            ["skills", "skill"],
            ["affiliations", "affiliation"],
        ]) {
            links[field] = [];
            if (entry[field] === undefined) continue;
            if (!Array.isArray(entry[field])) {
                check.add([...at, field], `${field} must be a list of Addresses`, "chargen.shape");
                continue;
            }
            entry[field].forEach((value, i) => {
                const target = check.resolve(value, type, [...at, field, i]);
                if (target) links[field].push(target.key);
            });
        }
        occupations.push({
            cultureAddress,
            key: entry.key,
            ordinal,
            name: entry.name,
            description: entry.description,
            occupationNote,
            ...links,
        });
    }
    return { ...check, occupations };
}

/**
 * Validate a culture's optional occupation catalog.
 * @param {object} note - Source note or content-index record.
 * @param {ChargenOptions} [options] - Address resolution and publication policy.
 * @returns {object[]} Located findings.
 */
export function checkOccupations(note, options = {}) {
    return catalog(note, options).findings;
}

/**
 * Normalize a culture's catalog with canonical typed links.
 * @param {object} note - Source note or content-index record.
 * @param {ChargenOptions} [options] - Address resolution and publication policy.
 * @returns {{cultureAddress: string|null, findings: object[], hidden: boolean, occupations: object[]}} Catalog result.
 */
export function normalizeOccupations(note, options = {}) {
    const cultureAddress = ownAddress(note, options);
    if (options.isPublic && !options.isPublic(note))
        return { cultureAddress, findings: [], hidden: true, occupations: [] };
    const result = catalog(note, options);
    if (isCulture(note) && !cultureAddress)
        result.add(
            ["shortcode"],
            "normalizing a catalog requires its canonical source Address",
            "chargen.identity",
        );
    if (
        !result.context.hit &&
        result.occupations.some(
            (entry) => entry.occupationNote || entry.skills.length || entry.affiliations.length,
        )
    )
        result.add(
            ["data", "occupations"],
            "normalizing referenced occupations requires an Address resolver",
            "chargen.index",
        );
    return {
        cultureAddress,
        findings: result.findings,
        hidden: false,
        occupations: result.findings.some(isErrorFinding) ? [] : result.occupations,
    };
}

/** Validate and join one companion without publishing incomplete rows. */
function companion(note, options) {
    const check = checker(note, options);
    const fm = frontmatter(note);
    const data = fm.data ?? {};
    const chargenAddress = ownAddress(note, options);
    let cultureAddress = null;
    let guideAddress = null;
    const occupations = [];
    const origins = [];
    const tables = [];
    const rows = [];
    const result = () => ({
        ...check,
        chargenAddress,
        cultureAddress,
        guideAddress,
        occupations,
        origins,
        tables,
        rows,
    });
    if (!isChargen(note)) {
        for (const field of ["guide", "origins", "tables"]) {
            if (data[field] !== undefined)
                check.add(
                    ["data", field],
                    `${field} belongs to doc/chargen notes`,
                    "chargen.scope",
                );
        }
        return result();
    }
    let culture = null;
    if (data.culture === undefined || data.culture === null || data.culture === "") {
        check.add(
            ["data", "culture"],
            "a chargen companion requires a lore/culture Address",
            "chargen.culture",
        );
    } else {
        culture = check.resolve(data.culture, "lore", ["data", "culture"], "culture");
        cultureAddress = culture?.key ?? null;
    }
    if (culture?.note) {
        const cultureOptions = {
            ...options,
            addressContext: { ...options.addressContext, package: culture.tuple.package },
        };
        const entries = catalog(culture.note, cultureOptions);
        for (const finding of entries.findings) {
            if (finding.file) check.findings.push(finding);
            else check.add(["data", "culture"], `${culture.key}: ${finding.message}`, finding.rule);
        }
        occupations.push(...entries.occupations);
    }
    if (data.guide !== undefined) {
        const guide = check.resolve(data.guide, "doc", ["data", "guide"], GUIDE_SUBTYPES, true);
        guideAddress = guide?.key ?? null;
        if (guide?.note && cultureAddress) {
            const guideContext = { ...check.context, package: guide.tuple.package };
            const guideCulture = address(
                frontmatter(guide.note).data?.culture,
                "lore",
                guideContext,
            );
            if (!guideCulture || renderAddress(guideCulture) !== cultureAddress)
                check.add(
                    ["data", "guide"],
                    "the guide must belong to the companion's culture",
                    "chargen.guide-culture",
                );
        }
    }
    const originKeys = new Set();
    for (const { entry, at, ordinal } of collection(data.origins, ["data", "origins"], check)) {
        originKeys.add(entry.key);
        textField(entry, "name", at, check, false);
        const place = check.resolve(entry.place, "place", [...at, "place"]);
        const placeFm = frontmatter(place?.note);
        origins.push({
            chargenAddress,
            key: entry.key,
            ordinal,
            placeAddress: place?.key ?? null,
            name:
                entry.name ??
                placeFm.name?.full ??
                placeFm.name?.display ??
                (typeof placeFm.name === "string" ? placeFm.name : null) ??
                placeFm.shortcode ??
                null,
        });
    }
    const originByKey = new Map(origins.map((entry) => [entry.key, entry]));
    const occupationByKey = new Map(occupations.map((entry) => [entry.key, entry]));
    for (const { entry, at, ordinal } of collection(data.tables, ["data", "tables"], check)) {
        if (!["origin", "household", "occupation"].includes(entry.kind))
            check.add(
                [...at, "kind"],
                "table kind must be origin, household or occupation",
                "chargen.kind",
            );
        const weighted = entry.die !== undefined;
        if (weighted && !isInteger(entry.die))
            check.add([...at, "die"], "die must be a positive safe integer", "chargen.die");
        if (
            (weighted || entry.purpose !== undefined) &&
            !["population", "adventurer"].includes(entry.purpose)
        )
            check.add(
                [...at, "purpose"],
                "purpose must be population or adventurer",
                "chargen.purpose",
            );
        let originKey = null;
        if (entry.when !== undefined) {
            if (!isMap(entry.when))
                check.add([...at, "when"], "when must be a map naming an origin", "chargen.shape");
            else if (!isText(entry.when.origin) || !originKeys.has(entry.when.origin))
                check.add(
                    [...at, "when", "origin"],
                    "the condition must name an origin in this companion",
                    "chargen.origin-ref",
                );
            else originKey = entry.when.origin;
        }
        tables.push({
            chargenAddress,
            cultureAddress,
            key: entry.key,
            ordinal,
            kind: entry.kind,
            purpose: entry.purpose ?? null,
            originKey,
            die: weighted ? entry.die : null,
        });
        if (!Array.isArray(entry.rows) || !entry.rows.length) {
            check.add([...at, "rows"], "a table requires a nonempty list of rows", "chargen.rows");
            continue;
        }
        let total = 0;
        let validWeights = true;
        entry.rows.forEach((row, i) => {
            const rowAt = [...at, "rows", i];
            if (!isMap(row)) {
                check.add(rowAt, "the row must be a map", "chargen.shape");
                validWeights = false;
                return;
            }
            const originRow = entry.kind === "origin";
            const target = (originRow ? originByKey : occupationByKey).get(row.ref);
            if (!isText(row.ref) || ((originRow || culture?.note) && !target))
                check.add(
                    [...rowAt, "ref"],
                    originRow ?
                        "the row must name an origin in this companion"
                    :   "the row must name an occupation key in the selected culture",
                    "chargen.row-ref",
                );
            let rangeStart = null;
            let rangeEnd = null;
            if (weighted) {
                if (!isInteger(row.weight)) {
                    check.add(
                        [...rowAt, "weight"],
                        "a weighted row requires a positive safe integer weight",
                        "chargen.weight",
                    );
                    validWeights = false;
                } else {
                    rangeStart = total + 1;
                    total += row.weight;
                    rangeEnd = total;
                    if (!Number.isSafeInteger(total)) validWeights = false;
                }
            } else if (row.weight !== undefined) {
                check.add(
                    [...rowAt, "weight"],
                    "a table without a die is a choice list and cannot have weights",
                    "chargen.weight",
                );
            }
            rows.push({
                chargenAddress,
                cultureAddress,
                tableKey: entry.key,
                ordinal: i + 1,
                ref: row.ref,
                sourceAddress: originRow ? (target?.placeAddress ?? null) : cultureAddress,
                name: target?.name ?? null,
                description: originRow ? null : (target?.description ?? null),
                placeAddress: originRow ? (target?.placeAddress ?? null) : null,
                occupationNote: originRow ? null : (target?.occupationNote ?? null),
                skills: originRow ? [] : [...(target?.skills ?? [])],
                affiliations: originRow ? [] : [...(target?.affiliations ?? [])],
                weight: weighted ? row.weight : null,
                rangeStart,
                rangeEnd,
            });
        });
        if (
            weighted &&
            isInteger(entry.die) &&
            ((!validWeights && !Number.isSafeInteger(total)) ||
                (validWeights && total !== entry.die))
        )
            check.add(
                [...at, "rows"],
                `row weights must total the die size ${entry.die}`,
                "chargen.weight-total",
            );
    }
    return result();
}

/**
 * Validate a companion's selections and references. Without an index, checks cover local fields and keys.
 * @param {object} note - Source note or content-index record.
 * @param {ChargenOptions} [options] - Address resolution and publication policy.
 * @returns {object[]} Located findings.
 */
export function checkChargen(note, options = {}) {
    return companion(note, options).findings;
}

/**
 * Normalize a companion into catalogs, origins, tables and joined rows.
 *
 * Ordinals start at one. Choice rows have null weight and ranges. Errors return
 * empty arrays. Unresolved sources omit dependent choices. A hidden owner returns
 * empty arrays without findings.
 * @param {object} note - Source note or content-index record.
 * @param {ChargenOptions} [options] - Address resolution and publication policy.
 * @returns {{chargenAddress: string|null, cultureAddress: string|null, guideAddress: string|null, findings: object[], hidden: boolean, occupations: object[], origins: object[], tables: object[], rows: object[]}} Normalized result.
 */
export function normalizeChargen(note, options = {}) {
    const empty = {
        chargenAddress: ownAddress(note, options),
        cultureAddress: null,
        guideAddress: null,
        findings: [],
        hidden: false,
        occupations: [],
        origins: [],
        tables: [],
        rows: [],
    };
    if (options.isPublic && !options.isPublic(note)) return { ...empty, hidden: true };
    const result = companion(note, options);
    if (isChargen(note) && !result.context.hit)
        result.add(
            ["data", "culture"],
            "normalizing a companion requires an Address resolver",
            "chargen.index",
        );
    if (isChargen(note) && !result.chargenAddress)
        result.add(
            ["shortcode"],
            "normalizing a companion requires its canonical source Address",
            "chargen.identity",
        );
    const { chargenAddress, cultureAddress, guideAddress, findings } = result;
    const base = { ...empty, chargenAddress, cultureAddress, guideAddress, findings };
    if (findings.some(isErrorFinding)) return base;
    const origins = result.origins.filter((origin) => origin.placeAddress);
    const availableOrigins = new Set(origins.map((origin) => origin.key));
    const tables = result.tables.filter((table) => {
        if (table.originKey && !availableOrigins.has(table.originKey)) return false;
        if (table.kind !== "origin" && !cultureAddress) return false;
        return !result.rows.some(
            (row) =>
                table.key === row.tableKey &&
                table.kind === "origin" &&
                !availableOrigins.has(row.ref),
        );
    });
    const availableTables = new Set(tables.map((table) => table.key));
    return {
        ...base,
        occupations: result.occupations,
        origins,
        tables,
        rows: result.rows.filter((row) => availableTables.has(row.tableKey)),
    };
}
