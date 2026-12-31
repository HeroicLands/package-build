/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The inner keys of a `data:` field**, and the one check that holds every
 * field's value to them.
 *
 * `data:` is closed at its own level by the frontmatter lint. A field whose value
 * holds maps is closed the same way one level down and at every level below: its
 * declaration states what the value holds, and a key the declaration does not
 * name is a finding at that key's own `file:line:column`.
 *
 * A declaration states its contents with the same descriptor vocabulary a
 * field uses — `name`, `kind`, `shape`, `describe` — plus three properties
 * saying where the maps are:
 *
 * - **`fields`** — the value is a map with these keys and no others. Each is an
 *   {@link InnerKeySpec}, which may itself carry `fields`, `entries` or
 *   `values`.
 * - **`entries`** — the value is a list, and this describes one entry. A list
 *   of Addresses states `entryKind` instead.
 * - **`values`** — the value is a map whose keys are data (an Address, a
 *   Shortcode, a pack, a name), and this describes the value under each key.
 *   The keys themselves are checked as the field's `keyKind` says.
 *
 * A map declaring both `fields` and `values` holds its declared keys, each
 * checked by its own declaration, beside keys named by the author, each
 * checked by `values`. A language's `data.names` is one: `pattern` and
 * `given` beside the lists the language names for itself.
 *
 * Dotted field names (`appearance.eye_color`) declare a container's keys by
 * their segments, and the container is closed to them just the same.
 *
 * **What the check owns is shape**: an undeclared key, a required key that is
 * absent, and a present value of the wrong kind. What a value *means* — whether
 * an Address resolves, a bearing is one of eight, a ladder repeats a level —
 * stays with the field's own `check`, which skips a value of the wrong shape
 * because this check has already reported it.
 *
 * @module
 */

import { isAddressTuple, readRef } from "./address.mjs";
import { AddressEntries, AddressLink } from "./address-values.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { nearest } from "./near-miss.mjs";
import { MAX_NESTING } from "./adventure-limits.mjs";

/**
 * One key inside a field's value.
 *
 * @typedef {object} InnerKeySpec
 * @property {string} name - The key as an author writes it.
 * @property {string} [kind] - Its value's shape: `string`, `date`, `number`,
 *   `integer`, `nonnegative-number`, `nonnegative-integer`, `slug`, `boolean`, `address`, `address-or-string`,
 *   `address-or-map`, `ref`, `percent`, `list`, `map`, `scalar-or-map`, `string-or-map`, `string-or-list`,
 *   `string-list-or-map` or `list-or-map` — see {@link fitsKind}. Absent, the check
 *   makes no claim about the value.
 * @property {readonly (string|boolean)[]} [allowed] - The closed set a present value is
 *   one of, where the key takes a fixed word.
 * @property {boolean} [verbatim] - The value is a symbol, such as a unit, and
 *   every surface shows it exactly as written, never recased.
 * @property {string} shape - The shape in words, for a finding and the reference.
 * @property {boolean} [required] - The key must be stated, with a value.
 * @property {readonly string[]} [requiresOneOf] - On a map: of these keys,
 *   at least one is stated, as an entry that names a note in `ref` or says
 *   something in `text`.
 * @property {boolean} [allowEmpty] - A required string may be empty where
 *   empty text is a stated value.
 * @property {boolean} [nullable] - An explicit `null` states the key, for a
 *   required key whose null has a meaning of its own.
 * @property {string} [label] - The infobox row label, where humanising the key
 *   reads wrongly.
 * @property {string} describe - One line, for the author-facing reference.
 * @property {boolean} [advisory] - On a top-level field: every finding about
 *   the field's value, at any depth, is a warning rather than an error.
 * @property {readonly InnerKeySpec[]} [fields] - Its own keys, where it is a map.
 * @property {object} [entries] - One entry, where it is a list of maps.
 * @property {object} [values] - One value, where it is a map keyed by data.
 * @property {boolean} [recursive] - On a list's `entries`: each entry has the
 *   shape of the map entry whose field holds the list, to {@link MAX_NESTING}
 *   levels of that map.
 */

/** A slug: lowercase letters and digits, joined by single hyphens. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Whether a value is a plain map rather than a list, an Address or a scalar. */
export function isPlainMap(value) {
    return (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        !isAddressTuple(value) &&
        !(value instanceof AddressLink) &&
        !(value instanceof AddressEntries)
    );
}

/** Whether a value is one value rather than a container of them. */
function isScalar(value) {
    return (
        typeof value !== "object" ||
        value === null ||
        isAddressTuple(value) ||
        value instanceof AddressLink
    );
}

/**
 * Whether a present value has a declared kind's shape.
 *
 * Shape alone: whether an Address resolves, or a word is in a closed set, is the
 * field's own check's question. Lenient where YAML is ambiguous — `"12"` is a
 * number, an emptied map arrives as `[]`, and a `date` may be the bare number
 * YAML reads `720.1` as — and strict where it is not: a `string` is text, so a
 * title or a description written as `5` is a finding rather than a value
 * nothing reads as text. An `address` is one value or a parsed Address; what it
 * names is the reference check's.
 *
 * @param {unknown} value - The authored value, not `undefined` or `null`.
 * @param {string|undefined} kind - The declared kind.
 * @returns {boolean} Whether it fits.
 */
export function fitsKind(value, kind) {
    switch (kind) {
        case "address-or-string":
            return typeof value === "string" || isAddressTuple(value);
        case "string":
            return typeof value === "string";
        case "date":
            return (
                typeof value === "string" || (typeof value === "number" && Number.isFinite(value))
            );
        case "address":
        case "shortcode":
            return isScalar(value) && typeof value !== "boolean";
        // A bare Address, or a map whose declared keys say more about it.
        case "address-or-map":
            return (isScalar(value) && typeof value !== "boolean") || isPlainMap(value);
        // `[address][#anchor]`, as {@link readRef} reads it.
        case "ref":
            return isAddressTuple(value) || value instanceof AddressLink || Boolean(readRef(value));
        case "number":
            return typeof value === "number" ?
                    Number.isFinite(value)
                :   typeof value === "string" &&
                        value.trim() !== "" &&
                        Number.isFinite(Number(value));
        // A percent: a number from 0 to 100.
        case "percent":
            return fitsKind(value, "number") && Number(value) >= 0 && Number(value) <= 100;
        case "nonnegative-number":
            return typeof value === "number" && Number.isFinite(value) && value >= 0;
        case "integer":
            return fitsKind(value, "number") && Number.isInteger(Number(value));
        case "slug":
            return typeof value === "string" && SLUG.test(value);
        // A count: 0, 1, 2 and up.
        case "nonnegative-integer":
            return fitsKind(value, "integer") && Number(value) >= 0;
        case "boolean":
            return typeof value === "boolean";
        case "list":
            return Array.isArray(value);
        case "map":
            return (
                isPlainMap(value) ||
                value instanceof AddressEntries ||
                (Array.isArray(value) && value.length === 0)
            );
        case "scalar-or-map":
            return isScalar(value) || fitsKind(value, "map");
        case "string-or-map":
            return typeof value === "string" || isPlainMap(value);
        case "string-or-list":
            return isScalar(value) || Array.isArray(value);
        // One value, a list of them described by `entries`, or a map of them
        // described by `values`.
        case "string-list-or-map":
            return fitsKind(value, "string-or-list") || fitsKind(value, "map");
        // A list described by `entries`, or a map with the keys `fields` names:
        // a mapping row is `[from, to]` or `{from, to, before?, at?}`.
        case "list-or-map":
            return Array.isArray(value) || fitsKind(value, "map");
        default:
            return true;
    }
}

/**
 * The entries of a map value, whatever form it reached the lint in.
 *
 * A map keyed by Address arrives as an {@link AddressEntries} once the note
 * boundary has typed its keys; `sourceKey` is the text the file holds, so a
 * finding locates on what the author wrote.
 *
 * @param {unknown} value - A map value.
 * @returns {Array<[string, unknown]>} Its authored keys and values.
 */
export function mapEntriesOf(value) {
    if (value instanceof AddressEntries)
        return value.entries.map((entry) => [entry.sourceKey, entry.value]);
    if (isPlainMap(value)) return Object.entries(value);
    return [];
}

/**
 * A field declaration as the tree its dotted names describe.
 *
 * `appearance.eye_color` and `appearance.hair_color` are two keys of one
 * container, `appearance`, which is itself a map closed to them. Grouping them
 * here is what lets one walk close the container and every field inside it.
 *
 * @param {readonly object[]} fields - The type's `data:` declaration.
 * @returns {object[]} One spec per top-level key, a dotted group as a `map`
 *   whose `fields` are its members, with `grouped: true`, and each member
 *   marked `kindChecked`.
 */
export function topLevelSpecs(fields) {
    const out = [];
    const groups = new Map();
    for (const field of fields) {
        const [head, ...rest] = field.name.split(".");
        if (!rest.length) {
            out.push(field);
            continue;
        }
        let group = groups.get(head);
        if (!group) {
            group = { name: head, kind: "map", shape: "a map", grouped: true, members: [] };
            groups.set(head, group);
            out.push(group);
        }
        // The frontmatter lint's container check has already held a dotted
        // field's leaf to its kind; `kindChecked` keeps the walk from saying
        // so a second time.
        group.members.push({ ...field, name: rest.join("."), kindChecked: true });
    }
    for (const group of groups.values()) {
        group.fields = topLevelSpecs(group.members);
        delete group.members;
    }
    return out;
}

/**
 * A path as a reader writes it: `data.routes[0].terrain`.
 *
 * @param {ReadonlyArray<string|number>} path - The path from the top of the frontmatter.
 * @returns {string} The label.
 */
export function pathLabel(path) {
    let out = "";
    for (const segment of path) {
        if (typeof segment === "number") out += `[${segment}]`;
        else out += out ? `.${segment}` : segment;
    }
    return out;
}

/** Whether a required key's value counts as stated. */
function stated(value, spec) {
    if (value === undefined) return false;
    if (value === null) return Boolean(spec.nullable);
    if (typeof value === "string") return Boolean(spec.allowEmpty) || value.trim() !== "";
    return true;
}

/**
 * Check every declared field's value against its stated inner keys.
 *
 * Run by the frontmatter lint after the container check has refused undeclared
 * top-level keys and checked each top-level field's own kind, so neither is
 * repeated here.
 *
 * @param {object} note - The note: `file`, `raw` and parsed `fm`.
 * @param {readonly object[]} fields - The type's `data:` declaration, shared
 *   fields included.
 * @param {{includePath?: boolean}} [options] - Include the structured field path on each finding.
 * @returns {object[]} Findings, `file:line:column` located on the key at fault.
 */
export function checkDataKeys(note, fields, { includePath = false } = {}) {
    const data = note.fm?.data;
    if (!isPlainMap(data)) return [];
    const findings = [];
    const raw = note.raw ?? "";
    // The severity of the top-level field being walked: an `advisory` field's
    // findings are warnings.
    let severity = "error";
    const finding = (rule, path, message, key = false, fieldPath = path) => ({
        file: note.file,
        ...positionOfFrontmatterPath(raw, path, { key }),
        severity,
        rule,
        ...(includePath ? { fieldPath: [...fieldPath] } : {}),
        message,
    });

    /** The maps being closed, outermost first, for a recursive entry's shape. */
    const maps = [];
    /**
     * Walk one value against its declaration.
     *
     * @param {object} spec - The declaration.
     * @param {unknown} value - The value, present and non-null.
     * @param {Array<string|number>} path - Where it sits.
     */
    const walk = (spec, value, path) => {
        if (spec.fields && isPlainMap(value)) {
            maps.push(spec);
            closeMap(spec.fields, value, path, spec.values, spec.requiresOneOf);
            maps.pop();
            return;
        }
        if (Array.isArray(value)) {
            let entry = spec.entries;
            if (!entry) return;
            // A recursive entry has the shape of the map whose field holds
            // this list, to a bounded depth.
            if (entry.recursive) {
                const owner = maps.findLast((map) =>
                    map.fields?.some((field) => field.entries === entry),
                );
                if (!owner) return;
                if (value.length && maps.filter((map) => map === owner).length >= MAX_NESTING) {
                    findings.push(
                        finding(
                            "data-key.shape",
                            path,
                            `\`${pathLabel(path)}\` nests deeper than ${MAX_NESTING} levels`,
                        ),
                    );
                    return;
                }
                entry = owner;
            }
            value.forEach((item, i) => visit(entry, item, [...path, i]));
            return;
        }
        if (spec.values) {
            for (const [key, item] of mapEntriesOf(value)) visit(spec.values, item, [...path, key]);
        }
    };

    /** Check one present value's kind, then walk it. */
    const visit = (spec, value, path) => {
        if (value === undefined || value === null) return;
        if (spec.secretReference && isPlainMap(value)) {
            closeMap(spec.fields ?? [], value, path);
            return;
        }
        if (!fitsKind(value, spec.kind)) {
            if (spec.kindChecked && !spec.fields) return;
            findings.push(
                finding(
                    "data-key.shape",
                    path,
                    `\`${pathLabel(path)}\` should be ${spec.shape ?? spec.kind}, but reads ` +
                        JSON.stringify(value),
                ),
            );
            return;
        }
        if (!inAllowed(spec, value, path)) return;
        walk(spec, value, path);
    };

    /**
     * Whether a present value is in the spec's closed set, if it has one; else a
     * finding. A list is not itself a word: its entries are checked against
     * their own declaration as the walk reaches them.
     */
    const inAllowed = (spec, value, path) => {
        if (!spec.allowed || Array.isArray(value) || spec.allowed.includes(value)) return true;
        const guess =
            typeof value === "string" ?
                nearest(
                    value,
                    spec.allowed.filter((entry) => typeof entry === "string"),
                )
            :   undefined;
        findings.push(
            finding(
                "data-key.allowed",
                path,
                `\`${pathLabel(path)}\` should be ${spec.allowed.map((word) => `\`${word}\``).join(" or ")}, ` +
                    `but reads ${JSON.stringify(value)}` +
                    (guess ? `. Did you mean "${guess}"?` : ""),
            ),
        );
        return false;
    };

    /**
     * Close one map to its declared keys, and walk each that is present. With
     * `rest`, a key it does not declare is walked against `rest` instead.
     */
    const closeMap = (inner, value, path, rest, oneOf) => {
        const names = inner.map((spec) => spec.name);
        if (oneOf && !oneOf.some((name) => stated(value[name], {})))
            findings.push(
                finding(
                    "data-key.required",
                    path,
                    `\`${pathLabel(path)}\` must state ${oneOf.map((name) => `\`${name}\``).join(" or ")}`,
                    typeof path.at(-1) !== "number",
                ),
            );
        for (const key of Object.keys(value)) {
            if (names.includes(key)) continue;
            if (rest) {
                visit(rest, value[key], [...path, key]);
                continue;
            }
            const guess = nearest(key, names);
            findings.push(
                finding(
                    "data-key.unknown",
                    [...path, key],
                    `"${key}" is not a key of \`${pathLabel(path)}\`; it takes only ` +
                        names.map((name) => `\`${name}\``).join(", ") +
                        (guess ? `. Did you mean "${guess}"?` : ""),
                    true,
                ),
            );
        }
        for (const spec of inner) {
            const item = value[spec.name];
            if (spec.required && !stated(item, spec)) {
                findings.push(
                    finding(
                        "data-key.required",
                        path,
                        `\`${pathLabel(path)}\` must state \`${spec.name}\` — ${spec.shape}`,
                        typeof path.at(-1) !== "number",
                        [...path, spec.name],
                    ),
                );
                continue;
            }
            const outerSeverity = severity;
            if (spec.advisory) severity = "warning";
            visit(spec, item, [...path, spec.name]);
            severity = outerSeverity;
        }
    };

    for (const spec of topLevelSpecs(fields)) {
        const value = data[spec.name];
        if (value === undefined || value === null) continue;
        const path = ["data", spec.name];
        severity = spec.advisory ? "warning" : "error";
        // A dotted group's own shape is checked here: the container check
        // reads its members' leaves and has nothing to say about the group.
        if (spec.grouped) visit(spec, value, path);
        else if (
            (fitsKind(value, spec.kind) || (spec.secretReference && isPlainMap(value))) &&
            inAllowed(spec, value, path)
        )
            walk(spec, value, path);
    }
    return findings;
}
