/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Indexed polity settlement facts, validation and shared table markup. @module */
import { referenceSeverity } from "./reference-warnings.mjs";
import { isSpoilerReference, referenceValue } from "./spoiler-references.mjs";
import { glossaryName } from "./culture-reach.mjs";
import { assertSiteRecords } from "./site-tables.mjs";
import {
    populationActual,
    populationApparent,
    populationForAudience,
    projectPopulationFrontmatter,
} from "./population-values.mjs";
import fs from "node:fs";
import { normalizeSettlementPopulation } from "./settlement-population.mjs";
import { fail } from "../config.mjs";
import { createDiagnosticRuleRegistry, createExceptionTracker } from "./diagnostic-rules.mjs";
import { SETTLEMENT_RULES } from "./settlement-rules.mjs";
import { declaredHeadings } from "./declared-sections.mjs";
import { positionOfFrontmatterPath, formatDiagnostic, emitDiagnostic } from "./diagnostics.mjs";
import { FENCE_LINE } from "./code-fences.mjs";
import { nameFormsOf } from "./name-forms.mjs";
import { checkDataKeys, fitsKind, isPlainMap, pathLabel } from "./data-keys.mjs";
import {
    isAddressTuple,
    renderAddress,
    parseAddress,
    readQualifier,
    splitAnchor,
    ownDocumentSystem,
    canonicalKey,
} from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { encodeAddresses } from "./address-values.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { isGmNote, NOTE_VOCABULARY } from "./note-vocabulary.mjs";
import {
    SETTLEMENT_COLUMNS,
    SETTLEMENT_ROW_FIELDS,
    SETTLEMENT_LOCATION_KEYS,
    SETTLEMENT_REQUIRED_LOCATION_KEYS,
    SETTLEMENT_LOCATION_KEYS_UNMIGRATED,
    GENERATOR_SOURCE_FIELD,
    SETTLEMENT_MODES,
    INDEX_SETTLEMENT_TYPES,
    INDEX_CUTOFF,
    ACCOUNTED_SHARE_MIN,
    ACCOUNTED_SHARE_MAX,
    populationField,
} from "./settlement-terms.mjs";
import { seatRowOf } from "./settlement-seat.mjs";
import { coordinateProblem, placeCoordinateCheck, writtenNumber } from "./geo-coordinates.mjs";
export {
    SETTLEMENTS_HEADING,
    SETTLEMENT_COLUMNS,
    SETTLEMENT_ROW_FIELDS,
    SETTLEMENTS_FIELD,
    SETTLEMENT_TABLE_RULES,
} from "./settlement-terms.mjs";

/** Locate body tables without reading their cells. Fenced examples do not count. */
function bodyTables(raw) {
    const lines = String(raw ?? "").split("\n");
    let i = lines[0] === "---" ? lines.indexOf("---", 1) + 1 : 0;
    const headings = new Map(declaredHeadings(raw).map((h) => [h.line - 1, h]));
    const out = [];
    let section = false;
    for (; i < lines.length; i++) {
        const fence = FENCE_LINE.exec(lines[i]);
        if (fence) {
            const close = new RegExp(`^[ \\t]*${fence[2][0]}{${fence[2].length},}[ \\t]*$`);
            while (++i < lines.length && !close.test(lines[i])) {}
            continue;
        }
        const heading = headings.get(i);
        if (heading) {
            if (heading.level <= 2)
                section =
                    ["Settlements", "Settlement index"].includes(heading.text) ||
                    ["settlements", "settlementindex"].includes(heading.id);
            continue;
        }
        if (
            section &&
            lines[i].includes("|") &&
            /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "")
        )
            out.push(i + 1);
    }
    return out;
}
const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : "");
const nameKey = (value) => text(value).normalize("NFC").toLowerCase();
const map = (value) =>
    value && typeof value === "object" && !Array.isArray(value) && !isAddressTuple(value);
const ref = (value) =>
    isAddressTuple(value) ? renderAddress(value)
    : typeof value?.address === "string" ? value.address
    : text(value);
const fmOf = (note) => note?.fm ?? note?.settlementRecord ?? note ?? {};
const polity = (note) => fmOf(note).type === "affiliation" && fmOf(note).subType === "polity";
const settlement = (note) => fmOf(note).type === "place" && fmOf(note).subType === "settlement";
const actualOf = (value) =>
    (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        (value.actual === null || fitsKind(value.actual, "number"))
    ) ?
        populationActual(value)
    :   undefined;
const apparentOf = (value) =>
    value.apparent === null || fitsKind(value.apparent, "number") ?
        populationApparent(value)
    :   undefined;
const population = (value) =>
    Number.isSafeInteger(value) && value > 0 && String(value).replace(/0+$/, "").length <= 2;
const namesOf = (fm) =>
    new Set(
        [typeof fm.name === "string" ? fm.name : fm.name?.full, ...nameFormsOf(fm.name)]
            .filter((v) => typeof v === "string")
            .map(nameKey),
    );

// Indexes and record arrays are immutable for the lifetime of a build.
const corpusCache = new WeakMap();
const renderCache = new WeakMap();

/** Build one canonical graph from indexed frontmatter, including dependency notes.
 * @param {object} index - Immutable note and dependency capture.
 * @param {(units:number)=>void} [charge] - Reserve graph work before expansion.
 * @returns {object} Cached canonical membership corpus.
 */
function corpusOf(index, charge = () => {}) {
    if (corpusCache.has(index)) return corpusCache.get(index);
    const nodes = new Map();
    const byRecord = new Map();
    const noteShortcodes = new Map();
    const rowShortcodes = new Map();
    const localNotes = index.notes ?? [];
    charge(localNotes.length + (index.foreign?.index?.size ?? 0));
    const notes = [...localNotes, ...(index.foreign?.index?.values() ?? [])];
    const types = new Set([...Object.keys(NOTE_VOCABULARY), ...(index.types ?? [])]);
    const packages = new Set(
        [
            index.contentPackage,
            ...(index.packages ?? []),
            ...notes.map((note) => fmOf(note).package),
        ].filter(Boolean),
    );
    const explicit = (value) => {
        if (isAddressTuple(value)) return true;
        const qualifier = readQualifier(splitAnchor(ref(value)).address, types, packages);
        return (
            qualifier !== null &&
            (qualifier.reason === undefined || qualifier.reason === "shortcode-not-lowercase")
        );
    };
    const keyOf = (value, type, sourcePackage = index.contentPackage) => {
        const tuple =
            isAddressTuple(value) ? value : (
                parseAddress(
                    splitAnchor(ref(value)).address,
                    {
                        package: sourcePackage,
                        system: "note",
                        type,
                        types,
                        packages,
                    },
                    { declared: true },
                )
            );
        return isAddressTuple(tuple) ? renderAddress({ ...tuple, system: "note" }) : undefined;
    };
    for (const note of notes) {
        charge(1);
        const fm = fmOf(note);
        if (!isNoteRecord(fm) || !fm.shortcode) continue;
        const key = renderAddress({
            package: fm.package ?? index.contentPackage,
            system: "note",
            type: fm.type,
            shortcode: fm.shortcode,
        });
        if (!nodes.has(key)) {
            const node = { key, note, fm, names: namesOf(fm), parents: [], direct: [] };
            nodes.set(key, node);
            byRecord.set(fm, node);
            if (!noteShortcodes.has(fm.shortcode)) noteShortcodes.set(fm.shortcode, []);
            noteShortcodes.get(fm.shortcode).push(node);
        }
    }
    const resolve = (value, type, sourcePackage) => {
        const key = keyOf(value, type, sourcePackage);
        if (key && nodes.has(key)) return nodes.get(key);
        const hit = index.resolve?.(ref(value)) ?? index.addressHit?.(ref(value));
        if (!hit) return undefined;
        const fm = fmOf(hit);
        const found = byRecord.get(fm);
        return (
            found ?? {
                key: key ?? ref(value),
                note: hit,
                fm,
                names: namesOf(fm),
                parents: [],
                direct: [],
            }
        );
    };
    const names = new Map();
    for (const node of nodes.values()) {
        charge(node.names.size + 1);
        for (const name of node.names) {
            const key = `${node.fm.type}:${name}`;
            if (!names.has(key)) names.set(key, []);
            names.get(key).push(node);
        }
    }
    const contextRef = (value, type, sourcePackage, requirePolity = false) => {
        value = referenceValue(value);
        if (!ref(value)) return "";
        const match = resolve(value, type, sourcePackage);
        if (match && match.fm.type === type && (!requirePolity || polity(match.fm)))
            return match.key;
        if (explicit(value))
            return requirePolity ? "" : (keyOf(value, type, sourcePackage) ?? ref(value));
        const matches = (names.get(`${type}:${nameKey(value)}`) ?? []).filter(
            (node) => !requirePolity || polity(node.fm),
        );
        return matches.length === 1 ? matches[0].key : "";
    };
    const context = (row, sourcePackage, listed = true) => ({
        polity: contextRef(row.polity, "affiliation", sourcePackage, listed),
        location: contextRef(row.location, "place", sourcePackage),
    });
    const notedContext = (node) =>
        context(
            {
                polity: referenceValue(node.fm.data?.government),
                location: node.fm.data?.parents?.[0],
            },
            node.fm.package,
            false,
        );
    const distinct = (a, b) =>
        Boolean(
            a.polity &&
            b.polity &&
            a.location &&
            b.location &&
            a.polity !== b.polity &&
            a.location !== b.location,
        );
    for (const node of nodes.values()) {
        charge(1);
        if (polity(node.fm)) {
            charge(Array.isArray(node.fm.data?.parents) ? node.fm.data.parents.length : 0);
            node.parents = [
                ...new Set(
                    (Array.isArray(node.fm.data?.parents) ? node.fm.data.parents : [])
                        .map((v) => resolve(v, "affiliation", node.fm.package))
                        .filter((p) => p && polity(p.fm))
                        .map((p) => p.key),
                ),
            ];
        }
    }
    const ancestorCache = new Map();
    const ancestors = (key) => {
        if (ancestorCache.has(key)) return ancestorCache.get(key);
        const seen = new Set();
        charge(nodes.get(key)?.parents.length ?? 0);
        const pending = [...(nodes.get(key)?.parents ?? [])];
        while (pending.length) {
            charge(1);
            const parent = pending.pop();
            if (seen.has(parent)) continue;
            seen.add(parent);
            charge(nodes.get(parent)?.parents.length ?? 0);
            for (const ancestor of nodes.get(parent)?.parents ?? []) pending.push(ancestor);
        }
        ancestorCache.set(key, seen);
        return seen;
    };
    for (const node of nodes.values()) {
        charge(node.parents.length + 1);
        node.direct = node.parents.filter(
            (parent) =>
                !node.parents.some((other) => {
                    charge(1);
                    return other !== parent && ancestors(other).has(parent);
                }),
        );
    }
    const owners = new Map();
    const children = new Map();
    const notedNames = new Map();
    const listedRows = new Map();
    const notedByOwner = new Map();
    const addTo = (map, key, value) => {
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(value);
    };
    for (const node of nodes.values()) {
        charge(
            1 + (Array.isArray(node.fm.data?.settlements) ? node.fm.data.settlements.length : 0),
        );
        for (const row of Array.isArray(node.fm.data?.settlements) ?
            node.fm.data.settlements
        :   []) {
            if (!map(row)) continue;
            const name = nameKey(row.settlement);
            addTo(listedRows, name, context(row, node.fm.package));
            if (typeof row.shortcode === "string") addTo(rowShortcodes, row.shortcode, node);
        }
        if (polity(node.fm)) {
            const above = ancestors(node.key);
            charge(above.size + node.direct.length + 1);
            addTo(owners, node.key, node);
            for (const key of above) addTo(owners, key, node);
            for (const key of node.direct) addTo(children, key, node);
            // A seat naming a row of the polity's own list is counted with
            // that list; only a seat note joins the polity's noted settlements.
            const seat =
                seatRowOf(node.fm, node.fm.package) ? undefined : (
                    resolve(referenceValue(node.fm.data?.seat), "place", node.fm.package)
                );
            if (seat && settlement(seat.fm)) addTo(notedByOwner, node.key, seat);
        }
        if (settlement(node.fm)) {
            for (const name of node.names) addTo(notedNames, name, node);
            const government = resolve(
                referenceValue(node.fm.data?.government),
                "affiliation",
                node.fm.package,
            );
            if (government) addTo(notedByOwner, government.key, node);
        }
    }
    const order = new Map([...nodes.keys()].map((key, i) => [key, i]));
    const corpus = {
        nodes,
        byRecord,
        noteShortcodes,
        rowShortcodes,
        keyOf,
        resolve,
        ancestors,
        explicit,
        owners,
        children,
        notedNames,
        listedRows,
        context,
        notedContext,
        distinct,
        notedByOwner,
        order,
    };
    corpusCache.set(index, corpus);
    return corpus;
}

/** Actual settlements in a polity's territory, each listed or noted identity counted once. */
function rowsOf(corpus, owner, recursive, state = { duplicates: false }) {
    const owners = recursive ? (corpus.owners.get(owner.key) ?? []) : [owner];
    const rows = [];
    const buckets = new Map();
    const add = (row) => {
        const node =
            row.noted ?
                corpus.nodes.get(row.settlement)
            :   corpus.resolve(row.settlement, "place", row.source?.fm.package);
        const keys = new Set([
            ...(row.noted ? [...(node?.names ?? [])] : [nameKey(row.settlement)]).map(
                (name) => `name:${name}`,
            ),
            ...(node?.key ? [`ref:${node.key}`]
            : row.noted ? [`ref:${row.settlement}`]
            : []),
        ]);
        if (
            [...keys].some((key) =>
                (buckets.get(key) ?? []).some((held) => sameRow(corpus, held, row)),
            )
        ) {
            state.duplicates = true;
            return;
        }
        rows.push(row);
        for (const key of keys) {
            if (!buckets.has(key)) buckets.set(key, []);
            buckets.get(key).push(row);
        }
    };
    for (const node of owners)
        for (const row of Array.isArray(node.fm.data?.settlements) ? node.fm.data.settlements : [])
            if (map(row))
                add({
                    ...row,
                    population: row.population,
                    source: node,
                });
    const noted = new Map();
    for (const node of owners)
        for (const place of corpus.notedByOwner.get(node.key) ?? []) noted.set(place.key, place);
    for (const node of [...noted.values()].sort(
        (a, b) => corpus.order.get(a.key) - corpus.order.get(b.key),
    )) {
        const government = corpus.resolve(
            referenceValue(node.fm.data?.government),
            "affiliation",
            node.fm.package,
        );
        add({
            ...node.fm.data,
            population: node.fm.data?.population,
            settlement: node.key,
            polity: government?.key,
            location: node.fm.data?.parents?.[0],
            source: node,
            noted: true,
        });
    }
    return rows;
}

/**
 * Resolve a polity's directly subordinate polities and noted settlements.
 * @param {object} record - Indexed polity record.
 * @param {object[]} records - Records from the same content session.
 * @param {Map<string, object>} [foreignIndex] - Dependency index from that session.
 * @returns {{polities: object[], settlements: object[]}} Indexed records and canonical addresses.
 */
export function settlementMembership(record, records, foreignIndex = new Map()) {
    return createSettlementMembership(records, foreignIndex, record.package)(record);
}

/**
 * Reuse one immutable captured corpus across polity membership queries.
 * @param {object[]} records - Local records from one content session.
 * @param {Map<string, object>} foreignIndex - Dependency records from that session.
 * @param {string} contentPackage - Local package for unqualified references.
 * @param {(units:number)=>void} [charge] - Reserve work before expanding graph/query entries.
 * @returns {(record:object)=>{polities:object[],settlements:object[]}} Membership query.
 */
export function createSettlementMembership(
    records,
    foreignIndex,
    contentPackage,
    charge = () => {},
) {
    const index = { notes: records, contentPackage, foreign: { index: foreignIndex } };
    return (record) => {
        const corpus = corpusOf(index, charge);
        const owner = corpus.byRecord.get(record);
        if (!owner || !polity(record)) throw new Error("An indexed polity is required");
        const children = corpus.children.get(owner.key) ?? [];
        const noted = corpus.notedByOwner.get(owner.key) ?? [];
        charge(children.length + 2 * noted.length + 1);
        const view = (node) => ({ address: node.key, record: node.fm });
        return {
            polities: children.map(view),
            settlements: [...new Map(noted.map((node) => [node.key, node])).values()].map(view),
        };
    };
}

/**
 * Resolve a note's own address for exception matching.
 * @param {any} note The indexed note.
 * @param {string} contentPackage Local package.
 * @returns {string|null} The canonical address, if the note is local.
 */
export function settlementNoteAddress(note, contentPackage) {
    const fm = fmOf(note);
    if (
        !isAddressSegment(contentPackage) ||
        !isAddressSegment(fm.type) ||
        !isAddressSegment(fm.shortcode) ||
        (fm.package && fm.package !== contentPackage)
    )
        return null;
    const system = ownDocumentSystem(fm.type);
    if (!isAddressSegment(system)) return null;
    const expected = canonicalKey(contentPackage, system, fm.type, fm.shortcode);
    if (note.address !== undefined) {
        if (typeof note.address === "string") return note.address === expected ? expected : null;
        if (isAddressTuple(note.address)) {
            const supplied = note.address;
            return (
                    supplied.package === contentPackage &&
                        supplied.system === system &&
                        supplied.type === fm.type &&
                        supplied.shortcode === fm.shortcode
                ) ?
                    expected
                :   null;
        }
        return null;
    }
    return expected;
}

/**
 * Classify settlement field checks from their exact authored schema path.
 * @param {any} note The indexed note.
 * @param {unknown} path The structured authored field path.
 * @returns {string|null} The corresponding settlement rule, if applicable.
 */
export function settlementFieldRule(note, path) {
    if (!Array.isArray(path) || path[0] !== "data") return null;
    let kind;
    let tail;
    if (path[1] === "population") {
        kind = "population";
        tail = path.slice(2);
    } else if (path[1] === "territorial_population") {
        kind = "territorial";
        tail = path.slice(2);
    } else if (
        path[1] === "settlements" &&
        typeof path[2] === "number" &&
        path[3] === "population"
    ) {
        kind = "population";
        tail = path.slice(4);
    } else if (
        path[1] === "settlements" &&
        typeof path[2] === "number" &&
        path[3] === "generatorSource"
    ) {
        const tail = path.slice(4);
        if (!tail.length) return "settlement.generator-source-map";
        const known = /** @type {Record<string, string>} */ ({
            kind: "settlement.generator-source-kind",
            mapId: "settlement.generator-source-map-id",
            id: "settlement.generator-source-id",
            slot: "settlement.generator-source-slot",
        });
        return tail.length === 1 && typeof tail[0] === "string" && Object.hasOwn(known, tail[0]) ?
                known[tail[0]]
            :   "settlement.generator-source-extra-key";
    } else return null;
    if (!tail.length) return `settlement.${kind}-shape`;
    if (
        tail.length === 1 &&
        typeof tail[0] === "string" &&
        ["actual", "apparent"].includes(tail[0])
    )
        return `settlement.${kind}-${tail[0]}`;
    return `settlement.${kind}-extra-key`;
}

/**
 * Refuse urban-share exceptions when the population policy has no urban-share rule.
 * @param {readonly {rule:string,address:string,reason:string}[]} entries Configured exceptions.
 * @param {{mode?: string}} population Population policy.
 * @returns {void}
 */
export function validateSettlementExceptions(entries, population) {
    if (population.mode !== "complete") return;
    const index = entries.findIndex((entry) => entry.rule === "settlement.urban-share");
    if (index !== -1)
        fail(
            `exceptions[${index}].rule`,
            "urban-share is not allowed in complete mode",
            "config.exception-urban-share-complete",
        );
}

const settlementExceptionOccurrences = new WeakMap();

/**
 * Adapt a run-scoped exception tracker to settlement validation.
 * @param {readonly {rule:string,address:string,reason:string}[]} entries Configured exceptions.
 * @param {string} contentPackage Local package.
 * @param {object} [options] Shared registry or tracker context.
 * @returns {object} Finding filter and usage information.
 */
export function settlementExceptionTracker(entries = [], contentPackage = "local", options = {}) {
    const rules = options.rules ?? createDiagnosticRuleRegistry(SETTLEMENT_RULES);
    const tracker = options.tracker ?? createExceptionTracker({ rules, entries, contentPackage });
    const affected = new Set();
    return {
        tracker,
        registerNotes(addresses) {
            tracker.registerNotes(addresses);
        },
        filter(note, findings) {
            const address = settlementNoteAddress(note, contentPackage);
            if (!address) return findings;
            const occurrences = new Map();
            const retained = findings.filter((finding) => {
                if (!finding.rule) return true;
                if (!finding.file || !Number.isInteger(finding.line))
                    return !tracker.suppress({ rule: finding.rule, address });
                const key = JSON.stringify([
                    finding.file,
                    finding.line,
                    finding.column,
                    finding.rule,
                    address,
                    finding.message,
                ]);
                const ordinal = occurrences.get(key) ?? 0;
                occurrences.set(key, ordinal + 1);
                let cached = settlementExceptionOccurrences.get(tracker);
                if (!cached) settlementExceptionOccurrences.set(tracker, (cached = new Map()));
                const verdicts = cached.get(key) ?? [];
                if (!(ordinal in verdicts)) {
                    verdicts[ordinal] = tracker.suppress({ rule: finding.rule, address });
                    cached.set(key, verdicts);
                }
                return !verdicts[ordinal];
            });
            if (retained.length < findings.length) affected.add(address);
            return retained;
        },
        get count() {
            return affected.size;
        },
    };
}

/**
 * Check settlement facts and political hierarchy at their authored positions.
 * @param {object} note - The indexed note and its source.
 * @param {{index?: any, settlementExceptions?: any, settlementPopulation?: {mode?: "ceiling"|"complete", urbanShare?: number}, publishing?: boolean}} [options] - The address index, optional exception tracker and publication mode.
 * @returns {object[]} Findings at known positions.
 */
export function checkSettlementTables(
    note,
    {
        index,
        settlementExceptions,
        settlementPopulation: authoredPopulation,
        publishing = false,
    } = {},
) {
    const settlementPopulation = normalizeSettlementPopulation(authoredPopulation, fail);
    if (settlementExceptions)
        return settlementExceptions.filter(
            note,
            checkSettlementTables(note, { index, settlementPopulation, publishing }),
            settlementPopulation,
        );
    if (!index) return [];
    const fm = fmOf(note);
    const findings = [];
    const noteAddress = settlementNoteAddress(note, index.contentPackage);
    const report = (rule, label, path, message, severity = referenceSeverity(rule)) => {
        let at = Array.isArray(path) ? {} : path;
        if (Array.isArray(path))
            for (let length = path.length; length; length--) {
                at = positionOfFrontmatterPath(note.raw ?? "", path.slice(0, length), {
                    key: true,
                });
                if (at.line) break;
            }
        findings.push({
            file: note.file,
            ...at,
            severity,
            rule,
            ...(noteAddress ? { address: noteAddress } : {}),
            message: `${label}: ${message}`,
        });
    };
    const base = ["data", "settlements"];
    const declaration = fm.data?.settlements;
    for (const line of bodyTables(note.raw))
        report(
            "settlement.body-table",
            "body settlements table",
            { line },
            "declare settlement facts in frontmatter; the build supplies the table",
        );
    if (!polity(fm) && !settlement(fm) && declaration === undefined) return findings;
    const corpus = corpusOf(index);
    const self = corpus.byRecord.get(fm);
    const checkRef = (
        value,
        types,
        at,
        requirePolity = false,
        allowName = false,
        government = false,
    ) => {
        const secret = isSpoilerReference(value);
        value = referenceValue(value);
        if (allowName && text(value) && !corpus.explicit(value)) return;
        const type = types.length === 1 ? types[0] : undefined;
        const hit = corpus.keyOf(value, type) ? corpus.resolve(value, type) : undefined;
        if (
            !hit ||
            !types.includes(hit.fm.type) ||
            (requirePolity && !polity(hit.fm)) ||
            (government && !["polity", "lineage"].includes(hit.fm.subType))
        )
            report(
                `settlement.reference-${typeof at.at(-1) === "number" || at.at(-1) === "ref" ? at.at(-2) : at.at(-1)}`,
                "unresolved settlement reference",
                secret ? [...at, "ref"] : at,
                `${at.at(-1)} must resolve to ${
                    government ? "a polity or lineage"
                    : requirePolity ? "a polity"
                    : types.join(" or ")
                }: ${ref(value) || "missing"}`,
            );
    };
    const checkFacts = (row, at, listed) => {
        const nonnegativeInteger = (value) =>
            (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
            Number.isSafeInteger(Number(value)) &&
            Number(value) >= 0;
        if (
            row.households != null &&
            !nonnegativeInteger(row.households) &&
            (publishing ||
                listed ||
                typeof row.households === "number" ||
                (typeof row.households === "string" &&
                    row.households.trim() !== "" &&
                    Number.isFinite(Number(row.households))))
        )
            report(
                "settlement.households",
                "settlement field",
                [...at, "households"],
                "households is a nonnegative whole number or null",
            );
        if (
            row.economicFocus !== undefined &&
            (typeof row.economicFocus !== "string" || !row.economicFocus.trim())
        )
            report(
                "settlement.economic-focus",
                "settlement field",
                [...at, "economicFocus"],
                "economicFocus is nonempty text",
            );
        if (row.estates !== undefined && !(Number.isSafeInteger(row.estates) && row.estates >= 0))
            report(
                "settlement.estates",
                "settlement field",
                [...at, "estates"],
                "estates is a nonnegative whole number",
            );
        if (
            row.ruralPop !== undefined &&
            !(
                typeof row.ruralPop === "number" &&
                Number.isFinite(row.ruralPop) &&
                row.ruralPop >= 0
            )
        )
            report(
                "settlement.rural-pop",
                "settlement field",
                [...at, "ruralPop"],
                "ruralPop is a nonnegative number",
            );
        if (listed && row.district !== undefined && !text(row.district))
            report(
                "settlement.district",
                "settlement field",
                [...at, "district"],
                "district is nonempty text",
            );
        if (listed && row.generatorSource !== undefined && !map(row.generatorSource))
            report(
                "settlement.generator-source-map",
                "settlement field",
                [...at, "generatorSource"],
                "generatorSource is a map identity",
            );
        if (listed && map(row.generatorSource)) {
            const source = row.generatorSource;
            for (const key of ["id", "slot"])
                if (
                    Object.hasOwn(source, key) &&
                    !(
                        key === "id" &&
                        (source[key] === null ||
                            (typeof source[key] === "string" && !source[key].trim()))
                    ) &&
                    !nonnegativeInteger(source[key])
                )
                    report(
                        `settlement.generator-source-${key}`,
                        "settlement field",
                        [...at, "generatorSource", key],
                        `generatorSource.${key} is a nonnegative whole number`,
                    );
            if (source.kind === "burg" && source.slot !== undefined)
                report(
                    "settlement.generator-burg-slot",
                    "settlement field",
                    [...at, "generatorSource", "slot"],
                    "generatorSource for a burg has no slot",
                );
        }
        for (const field of SETTLEMENT_ROW_FIELDS) {
            if (field.table === false) continue;
            const key = field.name;
            const value = row[key];
            if (!listed && ["settlement", "polity", "location"].includes(key)) continue;
            const required =
                listed ?
                    field.required
                :   key === "notes" ||
                    (actualOf(row.population) > 0 && ["type", "market"].includes(key));
            if (key === "population") {
                if (value === null) continue;
                if (
                    value &&
                    typeof value === "object" &&
                    Object.hasOwn(value, "apparent") &&
                    apparentOf(value) !== null &&
                    apparentOf(value) !== 0 &&
                    !population(apparentOf(value))
                )
                    report(
                        "settlement.population-apparent",
                        "people figure",
                        [...at, key, "apparent"],
                        "apparent population is zero, null, or a positive whole number with at most two significant digits",
                    );
                if (value === undefined) {
                    report(
                        "settlement.population-required",
                        "people figure",
                        [...at, key],
                        "population must be provided; use actual: null when unknown",
                        "warning",
                    );
                    continue;
                }
                if (
                    value &&
                    typeof value === "object" &&
                    (actualOf(value) === null || actualOf(value) === 0)
                )
                    continue;
            }
            if (value == null && field.nullable) continue;
            if (value === undefined && !required) continue;
            if (key === "population") {
                if (!value || typeof value !== "object" || !population(actualOf(value)))
                    report(
                        "settlement.population-actual",
                        "people figure",
                        [...at, key, "actual"],
                        "population is a positive whole number with at most two significant digits",
                    );
            } else if (field.allowed) {
                if (!field.allowed.includes(value))
                    report(
                        `settlement.${key}`,
                        "settlement field",
                        [...at, key],
                        `${key} must be ${field.allowed.join(", ")}${field.nullable ? ", or null" : ""}`,
                    );
            } else if (key === "location") checkRef(value, ["place"], [...at, key]);
            else if (key === "polity") checkRef(value, ["affiliation"], [...at, key], true, true);
            else if (key === "holder") checkRef(value, field.accepts, [...at, key], false, true);
            else if (!text(value))
                report(
                    `settlement.${key}`,
                    "settlement field",
                    [...at, key],
                    `${key} is nonempty short text`,
                );
        }
    };
    const checkLocationKeys = (row, at, i, rows) => {
        const migrated = rows.some(
            (other) =>
                map(other) && SETTLEMENT_LOCATION_KEYS.some((key) => Object.hasOwn(other, key)),
        );
        const missing = SETTLEMENT_REQUIRED_LOCATION_KEYS.filter((key) => !Object.hasOwn(row, key));
        if (missing.length && (migrated || SETTLEMENT_LOCATION_KEYS_UNMIGRATED !== "off"))
            report(
                "settlement.row-location-keys",
                "settlements shape",
                at,
                `a row states ${SETTLEMENT_REQUIRED_LOCATION_KEYS.join(", ")}; this row lacks ${missing.join(", ")}`,
                migrated ? "error" : SETTLEMENT_LOCATION_KEYS_UNMIGRATED,
            );
        for (const axis of ["lat", "long"]) {
            const path = [...at, axis];
            const problem = coordinateProblem(
                axis,
                row[axis],
                writtenNumber(note.raw ?? "", [...path]),
            );
            if (problem) report("settlement.row-coordinate", "settlement field", path, problem);
        }
        const code = row.shortcode;
        if (code !== undefined && (typeof code !== "string" || !isAddressSegment(code)))
            report(
                "settlement.row-shortcode",
                "settlement field",
                [...at, "shortcode"],
                "shortcode is lowercase ASCII letters and digits",
            );
        else if (typeof code === "string") {
            const rowsWith = corpus.rowShortcodes.get(code) ?? [];
            const inList = rows.filter((other) => map(other) && other.shortcode === code).length;
            const elsewhere = rowsWith.filter((node) => node.fm !== fm).length;
            const notes = corpus.noteShortcodes.get(code) ?? [];
            if (inList > 1 || elsewhere > 0 || notes.length > 0)
                report(
                    "settlement.row-shortcode-duplicate",
                    "duplicate settlement",
                    [...at, "shortcode"],
                    `shortcode ${code} is also used by ${
                        notes.length ? "a note" : "another settlement row"
                    }; row and note shortcodes are unique`,
                );
        }
        const target = row.tributeTo;
        if (target === undefined || target === null) return;
        if (typeof target !== "string" || !target) {
            report(
                "settlement.tribute-to",
                "settlement field",
                [...at, "tributeTo"],
                "tributeTo is a shortcode or null",
            );
            return;
        }
        const firstOf = new Map();
        rows.forEach((other, j) => {
            if (map(other) && typeof other.shortcode === "string" && !firstOf.has(other.shortcode))
                firstOf.set(other.shortcode, j);
        });
        if (target === code) {
            report(
                "settlement.tribute-cycle",
                "settlement field",
                [...at, "tributeTo"],
                "tributeTo names this row itself",
            );
            return;
        }
        if (!firstOf.has(target)) {
            const sourcePackage = fm.package ?? index.contentPackage;
            const owner = corpus.nodes.get(corpus.context(row, sourcePackage).polity);
            const place = corpus.resolve(target, "place", sourcePackage);
            const ownerPackage = owner?.fm.package ?? sourcePackage;
            const seat =
                owner && !seatRowOf(owner.fm, ownerPackage) ?
                    corpus.resolve(referenceValue(owner.fm.data?.seat), "place", ownerPackage)
                :   undefined;
            const siteSeat =
                place?.fm.type === "place" &&
                place.fm.subType === "site" &&
                place.key === seat?.key;
            if (
                !siteSeat &&
                !(corpus.noteShortcodes.get(target) ?? []).some((node) => settlement(node.fm))
            )
                report(
                    "settlement.tribute-to",
                    "settlement field",
                    [...at, "tributeTo"],
                    `tributeTo ${target} names no other row of this list, settlement note or site declared as its polity seat`,
                    "warning",
                );
            return;
        }
        const seen = new Set([i]);
        let next = firstOf.get(target);
        while (next !== undefined && !seen.has(next)) {
            seen.add(next);
            const onward = rows[next].tributeTo;
            next = typeof onward === "string" ? firstOf.get(onward) : undefined;
        }
        if (next === i)
            report(
                "settlement.tribute-cycle",
                "settlement field",
                [...at, "tributeTo"],
                `the tribute chain from ${code ?? "this row"} through ${target} returns to this row`,
            );
    };
    if (declaration !== undefined) {
        if (!polity(fm) || !Array.isArray(declaration)) {
            report(
                "settlement.declaration-shape",
                "settlements shape",
                base,
                "data.settlements is a list on a polity",
            );
        } else
            for (const [i, row] of declaration.entries()) {
                const at = [...base, i];
                if (!map(row)) {
                    report(
                        "settlement.row-shape",
                        "settlements shape",
                        at,
                        "a settlement row is a map",
                    );
                    continue;
                }
                if (
                    Object.keys(row).some(
                        (key) => !SETTLEMENT_ROW_FIELDS.some((f) => f.name === key),
                    )
                )
                    report(
                        "settlement.row-keys",
                        "settlements shape",
                        at,
                        `a row carries only ${SETTLEMENT_ROW_FIELDS.map((f) => f.name).join(", ")}`,
                    );
                checkFacts(row, at, true);
                checkLocationKeys(row, at, i, declaration);
                if (
                    seatRowOf(fm, fm.package ?? index.contentPackage) === row &&
                    row.tributeTo !== null
                )
                    report(
                        "settlement.seat-tribute",
                        "settlement field",
                        [...at, "tributeTo"],
                        `${row.shortcode} is this polity's seat, so its tributeTo is null`,
                    );
                const name = nameKey(row.settlement);
                const named = corpus.resolve(row.settlement, "place", fm.package);
                const context = corpus.context(row, fm.package);
                if (corpus.explicit(row.settlement))
                    report(
                        "settlement.settlement-name",
                        "settlement field",
                        [...at, "settlement"],
                        "settlement is a name without a note; noted settlements are derived from government",
                    );
                const noted =
                    (corpus.notedNames.get(name) ?? []).some(
                        (node) => !corpus.distinct(context, corpus.notedContext(node)),
                    ) ||
                    (named &&
                        settlement(named.fm) &&
                        (corpus.explicit(row.settlement) ||
                            !corpus.distinct(context, corpus.notedContext(named))));
                const listed =
                    (corpus.listedRows.get(name) ?? []).filter(
                        (other) => !corpus.distinct(context, other),
                    ).length > 1;
                if (name && (noted || listed))
                    report(
                        "settlement.duplicate-entry",
                        "duplicate settlement",
                        [...at, "settlement"],
                        `${row.settlement} is already listed or noted; each settlement has one source`,
                    );
            }
    }
    const headings = declaredHeadings(note.raw ?? "").filter(
        (h) => h.id === "settlements" || h.text === "Settlements",
    );
    if (headings.length > 1 || headings.some((h) => h.id && h.id !== "settlements"))
        report(
            "settlement.heading",
            "settlements shape",
            { line: headings.at(-1).line },
            "use one Settlements heading with the #settlements anchor",
        );
    if (settlement(fm)) {
        checkFacts(fm.data ?? {}, ["data"], false);
        if (fm.data?.population && actualOf(fm.data.population) > 0)
            checkRef(
                referenceValue(fm.data?.government),
                ["affiliation"],
                ["data", "government", ...(isSpoilerReference(fm.data?.government) ? ["ref"] : [])],
                false,
                false,
                true,
            );
        return findings;
    }
    if (!polity(fm) || !self) return findings;
    for (const [i, parent] of (Array.isArray(fm.data?.parents) ? fm.data.parents : []).entries())
        checkRef(parent, ["affiliation"], ["data", "parents", i], true);
    const mode = fm.data?.settlementMode;
    if (mode !== undefined && !SETTLEMENT_MODES.includes(mode))
        report(
            "settlement.mode",
            "settlement field",
            ["data", "settlementMode"],
            `settlementMode is ${SETTLEMENT_MODES.join(" or ")}`,
        );
    const designation = fm.data?.designation;
    if (designation !== undefined) {
        const term = glossaryName(text(designation));
        const headwords = (owner) =>
            (Array.isArray(owner?.data?.glossary) ? owner.data.glossary : []).some(
                (entry) =>
                    map(entry) && text(entry.name) && glossaryName(text(entry.name)) === term,
            );
        const cultureValue = referenceValue(fm.data?.culture);
        const culture =
            ref(cultureValue) && corpus.keyOf(cultureValue, "lore") ?
                corpus.resolve(cultureValue, "lore", fm.package)
            :   undefined;
        if (!term)
            report(
                "settlement.designation",
                "settlement field",
                ["data", "designation"],
                "designation is nonempty text: the culture's own term for the kind of polity this is",
            );
        else if (
            !headwords(fm) &&
            (!cultureValue || culture) &&
            !(culture && headwords(culture.fm))
        )
            report(
                "settlement.designation-unresolved",
                "settlement field",
                ["data", "designation"],
                `designation \`${text(designation)}\` is a headword in neither this polity's \`data.glossary\` nor its culture's; add an entry for it to ${
                    culture ?
                        "this polity's glossary or its culture's glossary"
                    :   "this polity's glossary, or state `data.culture` and add it to that culture's glossary"
                }`,
            );
    }
    if (mode === "index" && Array.isArray(declaration))
        for (const [i, row] of declaration.entries()) {
            if (!map(row)) continue;
            const stated = actualOf(row.population);
            const small = Number.isFinite(stated) && stated < INDEX_CUTOFF;
            if (!INDEX_SETTLEMENT_TYPES.includes(row.type) || small)
                report(
                    "settlement.index-row",
                    "territorial population",
                    [...base, i],
                    `an index polity lists only ${INDEX_SETTLEMENT_TYPES.join(", ")} of at least ${INDEX_CUTOFF.toLocaleString("en-US")} people; ${row.settlement ?? "this row"} is ${row.type ?? "of no type"}${small ? ` with ${stated.toLocaleString("en-US")} people` : ""}`,
                    "warning",
                );
        }
    if (corpus.ancestors(self.key).has(self.key))
        report(
            "settlement.polity-cycle",
            "polity cycle",
            ["data", "parents"],
            "the subordinate chain returns to this polity",
        );
    if (Array.isArray(fm.data?.parents) && fm.data.parents.length > 1)
        report(
            "settlement.polity-superior",
            "polity superior",
            ["data", "parents"],
            "a polity declares at most one superior",
        );
    const total =
        fm.data?.territorial_population === undefined ?
            undefined
        :   actualOf(fm.data.territorial_population);
    // A null seat states that the polity has none, so it holds land only by
    // listing settlements, being named as a settlement's government, or
    // having subordinate polities; an empty list holds nothing.
    const governs =
        (Array.isArray(declaration) ? declaration.length > 0 : declaration !== undefined) ||
        corpus.notedByOwner.has(self.key) ||
        corpus.children.has(self.key);
    const totalRequired = (fm.data?.seat !== undefined && fm.data?.seat !== null) || governs;
    if ((total === undefined || total === null) && totalRequired)
        report(
            "settlement.territorial-required",
            "territorial population",
            ["data", "territorial_population"],
            "a polity with a seat, a governed settlement, or subordinate polities requires a territorial population",
        );
    const territorial = fm.data?.territorial_population;
    if (
        territorial &&
        typeof territorial === "object" &&
        Object.hasOwn(territorial, "apparent") &&
        apparentOf(territorial) !== null &&
        apparentOf(territorial) !== 0 &&
        !population(apparentOf(territorial))
    )
        report(
            "settlement.territorial-apparent",
            "territorial population",
            ["data", "territorial_population", "apparent"],
            "apparent territorial population is zero, null, or a positive whole number with at most two significant digits",
        );
    if (total !== undefined && total !== null) {
        // A total of zero states a polity whose people are gone; its listed
        // settlements must then hold nobody.
        if (total !== 0 && !population(total))
            report(
                "settlement.territorial-actual",
                "territorial population",
                ["data", "territorial_population", "actual"],
                "territorial population is zero or a positive whole number with at most two significant digits",
            );
        else {
            const state = { duplicates: false };
            const rows = rowsOf(corpus, self, true, state);
            const sum = rows.reduce(
                (sum, row) =>
                    sum +
                    (Number.isFinite(actualOf(row.population)) ? actualOf(row.population) : 0),
                0,
            );
            const urban = rows.reduce(
                (sum, row) =>
                    sum +
                    ((
                        ["town", "city", "metropolis"].includes(row.type) &&
                        Number.isFinite(actualOf(row.population))
                    ) ?
                        actualOf(row.population)
                    :   0),
                0,
            );
            const format = (n) => n.toLocaleString("en-US");
            // A share of a zero total has no meaning, so its message omits it.
            const shareOf = (n, before, after) =>
                total > 0 ? `${before}${format((n / total) * 100)} percent${after}` : "";
            const name = typeof fm.name === "string" ? fm.name : (fm.name?.full ?? fm.shortcode);
            const rural = rows.reduce(
                (sum, row) =>
                    sum +
                    (typeof row.ruralPop === "number" && Number.isFinite(row.ruralPop) ?
                        Math.max(0, row.ruralPop)
                    :   0),
                0,
            );
            // A full polity accounts for its rural residents as well; an index
            // polity lists only large places and leaves the rest unlisted.
            const accounted = mode === "full" ? sum + rural : sum;
            if (mode === "full" && rows.length) {
                const low = accounted < total * ACCOUNTED_SHARE_MIN;
                if (low || accounted > total * ACCOUNTED_SHARE_MAX)
                    report(
                        "settlement.accounted-share",
                        "territorial population",
                        ["data", "territorial_population"],
                        `${name}: settlements account for ${format(accounted)} people (${format(sum)} in settlements and ${format(rural)} rural) against territorial population ${format(total)}${shareOf(accounted, ", ", "")}; a full polity accounts for ${format(ACCOUNTED_SHARE_MIN * 100)} to ${format(ACCOUNTED_SHARE_MAX * 100)} percent`,
                        "warning",
                    );
            }
            if (settlementPopulation.mode === "complete") {
                if (
                    accounted - total > total * 0.05 ||
                    (mode !== "index" &&
                        !state.duplicates &&
                        rows.every((row) => Number.isFinite(actualOf(row.population))) &&
                        total - accounted > total * 0.05)
                )
                    report(
                        "settlement.complete-population",
                        "territorial population",
                        ["data", "territorial_population"],
                        `${name}: settlements account for ${format(accounted)} people against territorial population ${format(total)}; the allowed difference is five percent; list the settlements or declare a reasoned exceptions entry for that polity.`,
                    );
            } else {
                const share = settlementPopulation.urbanShare ?? 0.1;
                if (sum > total)
                    report(
                        "settlement.territorial-ceiling",
                        "territorial population",
                        ["data", "territorial_population"],
                        `${name}: listed settlements total ${format(sum)} people and exceed the territorial ceiling of ${format(total)}; urban settlements total ${format(urban)}${shareOf(urban, " (", ")")} with an allowed share of ${format(share * 100)} percent.`,
                    );
                if (total > 0 && urban / total > share)
                    report(
                        "settlement.urban-share",
                        "territorial population",
                        ["data", "territorial_population"],
                        `${name}: listed settlements total ${format(sum)} people against territorial population ${format(total)}; urban settlements total ${format(urban)}${shareOf(urban, " (", ")")} and exceed the allowed share of ${format(share * 100)} percent.`,
                    );
            }
        }
    }
    return findings;
}

/**
 * Fail publishing before invalid settlement facts become output.
 * @param {object[]} records - Indexed notes.
 * @param {{fileOf?: Function, foreignIndex?: Map<string, object>, foreignStubs?: Map<string, object>, rawOf?: Function, config?: object, exceptionTracker?: import("./diagnostic-rules.mjs").ExceptionTracker, settlementWarnings?: Set<string>}} [options] - Source, configuration, dependency and exception access.
 * @returns {void}
 */
export function assertSettlementRecords(
    records,
    {
        fileOf,
        foreignIndex = new Map(),
        foreignStubs = new Map(),
        rawOf,
        config,
        exceptionTracker,
        settlementWarnings,
    } = {},
) {
    assertSiteRecords(records, {
        fileOf,
        rawOf,
        foreignIndex: new Map([...foreignStubs, ...foreignIndex]),
        config,
        exceptionTracker,
    });
    // The index record's derived address, which no note authors.
    const notes = records.filter(isNoteRecord).map((record) => {
        const file = fileOf(record);
        return {
            fm: record,
            file,
            raw: rawOf?.(file) ?? (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""),
            ...(record.address !== undefined ?
                {
                    address:
                        record.address?.canonical == null ?
                            null
                        :   encodeAddresses(record.address.canonical),
                }
            :   {}),
        };
    });
    const index = {
        notes: [...notes, ...new Set([...foreignIndex.values()].map((record) => fmOf(record)))],
        contentPackage: records.find((r) => r.package)?.package,
    };
    const settlementPopulation = normalizeSettlementPopulation(
        config?.packageBuild?.settlementPopulation,
        fail,
    );
    validateSettlementExceptions(config?.exceptions ?? [], settlementPopulation);
    const tracker = settlementExceptionTracker(
        (config?.exceptions ?? []).filter((entry) => entry.rule.startsWith("settlement.")),
        index.contentPackage,
        { tracker: exceptionTracker },
    );
    tracker.registerNotes(
        notes.flatMap((note) => {
            const address = settlementNoteAddress(note, index.contentPackage);
            return address ? [address] : [];
        }),
    );
    const populationSpec = populationField("population");
    const populationFields = [
        populationSpec,
        populationField("territorial_population"),
        { name: "settlements", kind: "list", entries: { kind: "map", fields: [populationSpec] } },
    ];
    const shapeFindings = notes.flatMap((note) => {
        const source = note.fm.data;
        if (!isPlainMap(source)) return [];
        const data = {};
        const findings = [];
        const noteAddress = settlementNoteAddress(note, index.contentPackage);
        const checkOuter = (value, at) => {
            if (isPlainMap(value)) return true;
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(note.raw, ["data", ...at]),
                severity: "error",
                rule:
                    at[0] === "territorial_population" ?
                        "settlement.territorial-shape"
                    :   "settlement.population-shape",
                ...(noteAddress ? { address: noteAddress } : {}),
                message: `\`${pathLabel(["data", ...at])}\` must be a population map with an actual figure`,
            });
            return false;
        };
        for (const key of ["population", "territorial_population"]) {
            if (Object.hasOwn(source, key) && checkOuter(source[key], [key]))
                data[key] = source[key];
        }
        if (Array.isArray(source.settlements))
            data.settlements = source.settlements.map((row, index) => {
                if (!isPlainMap(row) || !Object.hasOwn(row, "population")) return {};
                return checkOuter(row.population, ["settlements", index, "population"]) ?
                        { population: row.population }
                    :   {};
            });
        const populationFindings = checkDataKeys({ ...note, fm: { data } }, populationFields, {
            includePath: true,
        }).map((finding) => {
            const rule = settlementFieldRule(note, finding.fieldPath);
            return {
                ...finding,
                ...(rule ? { rule } : {}),
                ...(noteAddress ? { address: noteAddress } : {}),
            };
        });
        return tracker.filter(note, [...findings, ...populationFindings]);
    });
    if (shapeFindings.length)
        throw Object.assign(new Error(shapeFindings.map(formatDiagnostic).join("\n")), {
            located: true,
            findings: shapeFindings,
        });
    const sourceField = {
        name: "settlements",
        kind: "list",
        entries: { kind: "map", fields: [GENERATOR_SOURCE_FIELD] },
    };
    const findings = notes.flatMap((note) => {
        const settlements = note.fm.data?.settlements;
        const noteAddress = settlementNoteAddress(note, index.contentPackage);
        const sourceNote = {
            ...note,
            fm: {
                data: {
                    settlements:
                        Array.isArray(settlements) ?
                            settlements.map((row) =>
                                map(row) && Object.hasOwn(row, "generatorSource") ?
                                    { generatorSource: row.generatorSource }
                                :   {},
                            )
                        :   [],
                },
            },
        };
        return [
            ...(note.fm.type === "place" ?
                ["lat", "long"].flatMap((axis) => placeCoordinateCheck(axis)(note))
            :   []),
            ...checkSettlementTables(note, {
                index,
                settlementExceptions: tracker,
                settlementPopulation,
                publishing: true,
            }),
            ...tracker.filter(
                note,
                checkDataKeys(sourceNote, [sourceField], { includePath: true }).map((finding) => {
                    const rule = settlementFieldRule(note, finding.fieldPath);
                    return {
                        ...finding,
                        ...(rule ? { rule } : {}),
                        ...(noteAddress ? { address: noteAddress } : {}),
                    };
                }),
            ),
        ];
    });
    for (const finding of findings) {
        if (finding.severity !== "warning") continue;
        if (settlementWarnings) {
            const key = JSON.stringify([
                finding.file,
                finding.line,
                finding.column,
                finding.rule,
                finding.message,
            ]);
            if (settlementWarnings.has(key)) continue;
            settlementWarnings.add(key);
        }
        emitDiagnostic(finding);
    }
    const errors = findings.filter((finding) => finding.severity === "error");
    if (errors.length)
        throw Object.assign(new Error(errors.map(formatDiagnostic).join("\n")), {
            located: true,
            findings,
        });
}

/** Whether two rows represent the same settlement. */
function sameRow(corpus, a, b) {
    if (a.noted && b.noted) return a.settlement === b.settlement;
    if (a.noted || b.noted) {
        const noted = a.noted ? a : b;
        const listed = a.noted ? b : a;
        const node = corpus.nodes.get(noted.settlement);
        if (!node) return false;
        const named = corpus.resolve(listed.settlement, "place", listed.source?.fm.package);
        if (!node.names.has(nameKey(listed.settlement)) && named?.key !== node.key) return false;
        return (
            (corpus.explicit(listed.settlement) && named?.key === node.key) ||
            !corpus.distinct(
                corpus.context(listed, listed.source?.fm.package),
                corpus.notedContext(node),
            )
        );
    }
    return (
        nameKey(a.settlement) === nameKey(b.settlement) &&
        !corpus.distinct(
            corpus.context(a, a.source?.fm.package),
            corpus.context(b, b.source?.fm.package),
        )
    );
}

/** A polity's direct subjects: its own rows plus its subordinate polities' seats. */
function directRows(corpus, owner) {
    const rows = rowsOf(corpus, owner, false);
    for (const child of corpus.children.get(owner.key) ?? []) {
        const seatRow = seatRowOf(child.fm, child.fm.package);
        const seat =
            seatRow ? undefined : (
                corpus.resolve(referenceValue(child.fm.data?.seat), "place", child.fm.package)
            );
        if (seatRow) {
            if (!rows.some((r) => r.source === child && r.shortcode === seatRow.shortcode))
                rows.push({
                    ...seatRow,
                    polity: seatRow.polity ?? child.key,
                    source: child,
                });
        } else if (seat && settlement(seat.fm)) {
            if (!rows.some((r) => r.noted && r.settlement === seat.key))
                rows.push({
                    ...seat.fm.data,
                    settlement: seat.key,
                    polity: child.key,
                    location: seat.fm.data?.parents?.[0],
                    noted: true,
                });
        } else
            rows.push({
                settlement: child.key,
                polity: child.key,
                population: child.fm.data?.territorial_population,
                noted: true,
            });
    }
    return rows;
}

/**
 * Render a polity's direct subjects, or with `recursive` the settlements
 * beneath it that the direct table does not list.
 */
export function settlementMarkdown(
    record,
    records = [record],
    { recursive = false, audience = "public" } = {},
) {
    populationForAudience(undefined, audience);
    if (!polity(record)) return "";
    let indexes = renderCache.get(records);
    if (!indexes) {
        indexes = new Map();
        renderCache.set(records, indexes);
    }
    const visibility = isGmNote(fmOf(record)) ? "all" : "public";
    const cacheKey = `${record.package ?? ""}:${visibility}:${audience}`;
    if (!indexes.has(cacheKey))
        indexes.set(cacheKey, {
            notes: records
                .filter((n) => visibility === "all" || !isGmNote(fmOf(n)))
                .map((n) => projectPopulationFrontmatter(fmOf(n), audience)),
            contentPackage: record.package,
        });
    const corpus = corpusOf(indexes.get(cacheKey));
    const owner = corpus.nodes.get(
        renderAddress({
            package: record.package,
            system: "note",
            type: record.type,
            shortcode: record.shortcode,
        }),
    );
    if (!owner) return "";
    const direct = directRows(corpus, owner);
    const rows =
        recursive ?
            rowsOf(corpus, owner, true).filter(
                (row) => !direct.some((held) => sameRow(corpus, held, row)),
            )
        :   direct;
    if (!rows.length) return "";
    const escape = (value) =>
        String(value ?? "")
            .replace(/([\\`*_[\]<>{}|#!~])/g, "\\$1")
            .replace(/\s*\n\s*/g, " ");
    const link = (value) => `[[${ref(value)}\\|]]`;
    const named = (value) =>
        !value ? ""
        : corpus.keyOf(value) ? link(value)
        : `[${escape(value)}]{.name}`;
    const location = (value) => {
        const target = corpus.resolve(value, "place");
        return target?.fm.type === "place" ? link(target.key) : escape(ref(value));
    };
    const label = (value) =>
        value == null ? "None" : String(value).replace(/\b\w/g, (c) => c.toUpperCase());
    const columns = SETTLEMENT_COLUMNS.map((c) => c.name);
    const lines = [`| ${columns.join(" | ")} |`, `| ${columns.map(() => "---").join(" | ")} |`];
    for (const row of rows)
        lines.push(
            `| ${[
                row.noted ? link(row.settlement) : `[${escape(row.settlement)}]{.name}`,
                named(row.polity),
                row.location ? location(referenceValue(row.location)) : "",
                row.type ? label(row.type) : "",
                label(row.fortification),
                label(row.stronghold),
                row.holder ?
                    corpus.keyOf(row.holder) ?
                        link(row.holder)
                    :   escape(row.holder)
                :   "",
                populationForAudience(row.population, audience) == null ? "" : (
                    populationForAudience(row.population, audience).toLocaleString("en-US")
                ),
                row.market ? label(row.market) : "",
                escape(row.notes),
            ].join(" | ")} |`,
        );
    return lines.join("\n");
}
