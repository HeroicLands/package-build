/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import path from "node:path";
import { canonicalKey, expandAddress, readCanonicalKey, readQualifier } from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { encodeAddresses } from "./address-values.mjs";
import { formatLocator } from "./diagnostics.mjs";
import { FOLDER_TYPE } from "./folder-notes.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { isGmNote, NOTE_VOCABULARY } from "./note-vocabulary.mjs";
import { readNameRef } from "./name-refs.mjs";
import { demonymForms } from "./romandon.mjs";
import { WORD } from "./word-pattern.mjs";
import { demonymsOf, displayName, nameFormsOf, normalizeName } from "./name-forms.mjs";

const compare = (a, b) =>
    a < b ? -1
    : a > b ? 1
    : 0;

/**
 * An indexed whole-label match. Ambiguous labels retain every candidate.
 * @typedef {object} NameMatch
 * @property {string} key - Canonical page identity, or the ambiguous label identity.
 * @property {string} full - Declared full name.
 * @property {true} indexed - The identity belongs to the indexed catalog.
 * @property {boolean} [fullUse] - The label is a form of the full name rather than a listed form.
 * @property {string} [type] - The note's type, absent on an ambiguous label identity.
 * @property {string|null} [subType] - The note's subtype, or null.
 * @property {NameMatch[]} [candidates] - Indexed identities sharing the label.
 * @property {string} [destination] - Canonical Address used by a resolved link.
 */

/**
 * The prepared lookup of full names and listed forms.
 * @typedef {object} NameCatalog
 * @property {(label: string, preferred?: {key: string}, kind?: NameKind) => NameMatch|undefined} recognize - Match a whole visible label, among notes of `kind` when it supplies a type.
 * @property {(target: string) => NameMatch|undefined} resolve - Resolve an Address target without its anchor to its indexed identity.
 * @property {(target: string) => boolean} addressProblem - Whether a target is malformed.
 */

/**
 * What a typed `.name` span says the named thing is. A null type matches any note;
 * a type matches only notes of that type, and a subtype only notes of that subtype.
 * @typedef {object} NameKind
 * @property {string|null} type - Supplied type, or null.
 * @property {string|null} subType - Supplied subtype, or null.
 */

/**
 * One captured marked-name occurrence.
 * @typedef {object} MarkedName
 * @property {string} name - Rendered visible text.
 * @property {string|null} type - Supplied valid type, or null.
 * @property {string|null} subType - Supplied valid subtype, or null.
 * @property {string|null} ref - The `ref=` as written, a note address or a `#key`, or null.
 * @property {number} line - Original 1-based file line.
 * @property {number} column - Original 1-based UTF-16 file column.
 */

/**
 * One reported source use.
 * @typedef {object} NameUse
 * @property {string|null} owner - Canonical NOTE owner, or null for an unaddressed record.
 * @property {string|undefined} file - Stored path relative to the content root.
 * @property {number} line - Original 1-based file line.
 * @property {number} column - Original 1-based UTF-16 file column.
 */

/**
 * Unwritten names sharing one supplied kind.
 * @typedef {object} UnwrittenNameGroup
 * @property {string|null} type - Supplied type, or null.
 * @property {string|null} subType - Supplied subtype, or null.
 * @property {Array<{name: string, uses: NameUse[]}>} names - Normalized labels and every source use.
 */

/**
 * A parsed span with its original source sites and visible text.
 * @typedef {object} ParsedNameSpan
 * @property {string} visible - Text from the actual parsed children.
 * @property {ReadonlyArray<readonly [string, string]>} attrs - Retained permitted attributes.
 * @property {number} line - Original 1-based file line of the opening bracket.
 * @property {number} column - Original 1-based UTF-16 file column of the bracket.
 * @property {Readonly<Record<string, {key: {line: number, column: number}}>>} [attributePositions] - Actual attribute-key sites.
 */

/**
 * One invalid supplied name kind.
 * @typedef {object} NameKindFinding
 * @property {string} [file] - Authored source file.
 * @property {number} [line] - Actual attribute-key line when supplied by the parser.
 * @property {number} [column] - Actual attribute-key UTF-16 column when known.
 * @property {"error"} severity - Invalid supplied values fail validation.
 * @property {string} message - The invalid value and the declaration it must follow.
 */

/**
 * A marked name whose supplied kinds disagree.
 * @typedef {object} NameConflict
 * @property {string} name - Normalized visible label.
 * @property {Array<{type: string, subType: string|null, uses: NameUse[]}>} kinds - Every supplied typed use; untyped uses are excluded.
 */

/**
 * The current package's unwritten names and incompatible supplied facts.
 * @typedef {object} NamesReport
 * @property {string} package - Owning content package.
 * @property {UnwrittenNameGroup[]} unwritten - Unresolved labels grouped by supplied kind.
 * @property {NameConflict[]} conflicts - Labels with incompatible supplied kinds.
 */

// A label's matching key folds case; its display form keeps it.
export { displayName, normalizeName } from "./name-forms.mjs";

/**
 * Whole-label possessives and regular plurals, as matching keys; any other
 * form is one a note's name lists.
 * @param {string} text - Full name or a listed form.
 * @returns {string[]} Supported whole-label forms, case folded.
 */
export function nameForms(text) {
    return inflectedNames(normalizeName(text));
}

function inflectedNames(value) {
    const last = [...value.matchAll(WORD)].at(-1);
    if (!last) return [value];
    const word = last[0];
    const plural =
        /[^aeiou]y$/i.test(word) ? word.slice(0, -1) + "ies"
        : /(?:s|x|z|ch|sh)$/i.test(word) ? word + "es"
        : word + "s";
    return [...new Set([word, word + "'s", plural, plural + "'s", plural + "'"])].map(
        (ending) => value.slice(0, last.index) + ending + value.slice(last.index + word.length),
    );
}

/** Stable record identity independent of a shared display name. */
function identity(record) {
    return record.address?.canonical ? encodeAddresses(record.address.canonical) : undefined;
}

/**
 * Prepare full names, every listed form and link identities from captured records.
 * @param {object} options - The invocation's existing corpus and link index.
 * @param {readonly object[]} options.records - Captured local records.
 * @param {ReturnType<typeof import("./content-links.mjs").buildLinkIndex>} options.index - Captured address space.
 * @returns {NameCatalog} Pure whole-label and Address lookups.
 */
export function createNameCatalog({ records, index }) {
    const names = new Map(),
        byFile = new Map(),
        entries = new Map();
    const addName = (key, full, forms, type, subType) => {
        const entry = entries.get(key) ?? {
            key,
            full,
            indexed: true,
            type,
            subType: typeof subType === "string" && subType ? subType : null,
        };
        entries.set(key, entry);
        for (const text of [full, ...(forms ?? [])]) {
            if (typeof text !== "string" || !text.trim()) continue;
            for (const spelling of nameForms(text)) {
                if (!names.has(spelling)) names.set(spelling, new Map());
                const targets = names.get(spelling);
                targets.set(key, {
                    ...entry,
                    fullUse:
                        targets.get(key)?.fullUse || normalizeName(text) === normalizeName(full),
                });
            }
        }
        return entry;
    };
    for (const record of records.filter(isNoteRecord)) {
        const canonical = identity(record);
        const parts = readCanonicalKey(canonical);
        const full = record.name?.full;
        if (!parts || parts.type === FOLDER_TYPE || typeof full !== "string") continue;
        const page = canonicalKey(parts.package, "note", parts.type, parts.shortcode);
        const entry = addName(
            index.resolve(page) ? page : canonical,
            full,
            nameFormsOf(record.name),
            parts.type,
            record.subType,
        );
        entries.set(canonical, entry);
        if (index.resolve(page)) entries.set(page, entry);
        if (record.file?.path) byFile.set(record.file.path, entry);
    }
    for (const [canonical, hit] of index.foreign?.index ?? []) {
        const parts = readCanonicalKey(canonical);
        if (
            !parts ||
            parts.system === "none" ||
            parts.type === FOLDER_TYPE ||
            typeof hit.name !== "string"
        )
            continue;
        const page = canonicalKey(parts.package, "note", parts.type, parts.shortcode);
        const key = index.foreign.index.has(page) ? page : canonical;
        entries.set(
            canonical,
            addName(key, hit.name, nameFormsOf(hit.forms), parts.type, hit.subType),
        );
    }
    return {
        recognize(label, preferred, kind) {
            const candidates = [...(names.get(normalizeName(label))?.values() ?? [])].filter(
                (entry) =>
                    !kind?.type ||
                    (entry.type === kind.type &&
                        (kind.subType == null || entry.subType === kind.subType)),
            );
            const target =
                candidates.find((entry) => entry.key === preferred?.key) ??
                (candidates.length === 1 ? candidates[0] : undefined);
            return (
                target ??
                (candidates.length ?
                    {
                        key: "name:" + normalizeName(label),
                        full: label,
                        indexed: true,
                        fullUse: true,
                        candidates,
                    }
                :   undefined)
            );
        },
        addressProblem(target) {
            const result = readQualifier(
                target,
                new Set([...Object.keys(NOTE_VOCABULARY), ...(index.types ?? [])]),
                index.packages,
                index.noIndexPackages,
                index.config,
            );
            return !result || (result.reason && result.reason !== "no-content-index");
        },
        resolve(target) {
            const qualified = readQualifier(
                target,
                index.types,
                index.packages,
                index.noIndexPackages,
                index.config,
            );
            if (!qualified || qualified.reason) return undefined;
            const canonical = expandAddress(qualified, {
                package: index.contentPackage,
                system: "note",
            });
            const hit = index.resolve(target) ?? index.manifestHit(target);
            if (!hit) return undefined;
            const entry = entries.get(canonical) ?? byFile.get(hit.rel);
            return entry ? { ...entry, destination: canonical } : undefined;
        },
    };
}

const LEADING_ARTICLE = /^(?:the|an?) /iu;
const PLACE_SUFFIX =
    / (?:region|city|language|town|village|settlement|district|province|county|kingdom|realm|island|islands|mountains?|river|forest|lake|sea|ocean|valley|desert|bay|harbor|port)$/iu;

const withoutArticle = (text) => displayName(text).replace(LEADING_ARTICLE, "");
const withoutDiacritics = (text) => text.normalize("NFD").replace(/\p{M}/gu, "");
const spellingKey = (text) => normalizeName(withoutArticle(text));

/**
 * Index accepted spellings and the forms that supply them. Diacritic folds
 * locate candidates, while the exact keys decide whether a spelling is valid.
 * @param {object} options - Captured local and published dependency metadata.
 * @param {readonly object[]} options.records - Captured local records.
 * @param {ReturnType<typeof import("./content-links.mjs").buildLinkIndex>} options.index - Captured address space.
 * @returns {{
 *   match: (text: string, owner?: {key: string}, kind?: NameKind) =>
 *     {declared?: string, replacement?: string}|undefined,
 *   canStart: (word: string) => boolean,
 *   longest: number
 * }} The spelling lookup and the bounds for scanning prose.
 */
export function createNameFormMatcher({ records, index }) {
    const bySpelling = new Map();
    const firstWords = new Set();
    let longest = 1;
    const addRecord = (key, type, subType, name, demonyms, exempt) => {
        const full = typeof name.full === "string" ? withoutArticle(name.full) : "";
        const declared = [name.full, ...nameFormsOf(name)].map((text) => [text, text]);
        if (type === "being") {
            const words = [...full.matchAll(WORD)].map(([word]) => word);
            declared.push([name.given, name.given], [name.clan, name.clan]);
            if (words.length > 1) declared.push([words[0], name.full], [words.at(-1), name.full]);
        }
        if (type === "place" || subType === "language") {
            const short = full.replace(PLACE_SUFFIX, "");
            if (short !== full) declared.push([short, name.full]);
        }
        const add = (replacement, source) => {
            const exact = spellingKey(replacement);
            if (!exact) return;
            const folded = withoutDiacritics(exact);
            if (!folded) return;
            const words = [...folded.matchAll(WORD)];
            if (words.length === 0) return;
            firstWords.add(words[0][0]);
            longest = Math.max(longest, words.length);
            if (!bySpelling.has(folded)) bySpelling.set(folded, new Map());
            const identities = bySpelling.get(folded);
            if (!identities.has(key))
                identities.set(key, { type, subType, exempt, forms: new Map() });
            const { forms } = identities.get(key);
            if (!forms.has(exact)) forms.set(exact, { declared: source, replacement });
        };
        for (const [text, source] of declared)
            if (typeof text === "string" && text.trim())
                for (const form of inflectedNames(withoutArticle(text))) add(form, source);
        for (const demonym of demonyms) {
            const forms = demonymForms(demonym);
            for (const form of forms) {
                add(form, demonym);
                add(form + "'s", demonym);
                if (form.endsWith("s")) add(form + "'", demonym);
            }
        }
    };
    for (const record of records.filter(isNoteRecord)) {
        const canonical = identity(record);
        const parts = readCanonicalKey(canonical);
        if (!parts || parts.type === FOLDER_TYPE || !record.name) continue;
        const page = canonicalKey(parts.package, "note", parts.type, parts.shortcode);
        addRecord(
            index.resolve(page) ? page : canonical,
            parts.type,
            record.subType,
            record.name,
            demonymsOf(record.name),
            isGmNote(record),
        );
    }
    for (const [canonical, hit] of index.foreign?.index ?? []) {
        const parts = readCanonicalKey(canonical);
        if (!parts || parts.system === "none" || parts.type === FOLDER_TYPE) continue;
        const page = canonicalKey(parts.package, "note", parts.type, parts.shortcode);
        const key = index.foreign.index.has(page) ? page : canonical;
        addRecord(
            key,
            parts.type,
            hit.subType,
            { ...hit.forms, full: hit.name, given: hit.nameGiven, clan: hit.nameClan },
            [hit.demonym, ...Object.values(hit.demonyms ?? {})],
            hit.gm,
        );
    }
    return {
        longest,
        canStart(word) {
            return firstWords.has(withoutDiacritics(normalizeName(word)));
        },
        match(text, owner, kind) {
            const exact = spellingKey(text);
            const identities = bySpelling.get(withoutDiacritics(exact));
            if (!identities) return undefined;
            const candidates =
                owner ?
                    [identities.get(owner.key)].filter(Boolean)
                :   [...identities.values()].filter(
                        ({ type, subType }) =>
                            !kind?.type ||
                            (type === kind.type &&
                                (kind.subType == null || kind.subType === subType)),
                    );
            if (!candidates.length) return undefined;
            const [candidate] = candidates;
            if (
                candidates.length !== 1 ||
                candidate.exempt ||
                candidate.forms.has(exact) ||
                candidate.forms.size !== 1
            )
                return {};
            return candidate.forms.values().next().value;
        },
    };
}

/** Compare captured sites without inventing an absent source position. */
function compareUses(a, b) {
    return (
        compare(a.file ?? "\uffff", b.file ?? "\uffff") ||
        compare(a.line, b.line) ||
        compare(a.column, b.column)
    );
}

/** Preserve the captured site and derive only its real NOTE owner. */
function nameUse(record, occurrence) {
    const parts = readCanonicalKey(identity(record));
    return {
        owner: parts ? canonicalKey(parts.package, "note", parts.type, parts.shortcode) : null,
        file: record.file?.path,
        line: occurrence.line,
        column: occurrence.column,
    };
}

/** The first real reported site, without a package-level fallback. */
function firstNameUse(uses) {
    return uses
        .filter((use) => use.file && Number.isFinite(use.line) && Number.isFinite(use.column))
        .sort(compareUses)[0];
}

/**
 * Group unwritten marked names from captured record fields alone.
 * @param {object} options - Current package records and prepared known names.
 * @param {readonly object[]} options.records - Authored records carrying `names` entries.
 * @param {NameCatalog} options.catalog - Invocation-owned indexed name lookup.
 * @returns {{groups: UnwrittenNameGroup[], firstUse: NameUse|undefined}} Every use and the earliest located reported occurrence.
 */
export function collectUnwrittenNames({ records, catalog }) {
    const kinds = new Map();
    for (const record of records.filter(isNoteRecord)) {
        for (const occurrence of record.names ?? []) {
            if (catalog.recognize(occurrence.name, undefined, occurrence)) continue;
            const type = occurrence.type,
                subType = occurrence.subType,
                kind = JSON.stringify([type, subType]);
            if (!kinds.has(kind)) kinds.set(kind, { type, subType, names: new Map() });
            const names = kinds.get(kind).names,
                name = normalizeName(occurrence.name);
            if (!names.has(name))
                names.set(name, { display: displayName(occurrence.name), uses: [] });
            names.get(name).uses.push(nameUse(record, occurrence));
        }
    }
    const groups = [...kinds.values()]
        .sort(
            (a, b) =>
                compare(a.type ?? "", b.type ?? "") || compare(a.subType ?? "", b.subType ?? ""),
        )
        .map(({ type, subType, names }) => ({
            type,
            subType,
            names: [...names]
                .sort(([a], [b]) => compare(a, b))
                .map(([, { display, uses }]) => ({ name: display, uses: uses.sort(compareUses) })),
        }));
    const firstUse = firstNameUse(
        groups.flatMap((group) => group.names.flatMap((name) => name.uses)),
    );
    return { groups, firstUse };
}

/** Read one supplied kind against actual note declarations. */
function readNameKind(value, vocabulary, types) {
    const parts = value.split("/");
    const prefix = `data-type ${JSON.stringify(value)}`;
    if (parts.length > 2 || parts.some((part) => !isAddressSegment(part)))
        return `${prefix} must be a note type or type/subType using lowercase letters and digits`;
    const [type, subType] = parts;
    if (!Object.hasOwn(vocabulary, type) && !types.has(type))
        return `${prefix} does not name a declared note type`;
    if (subType !== undefined) {
        const entry = vocabulary[type];
        if (!entry || !Object.hasOwn(entry, "subTypes"))
            return `${prefix} supplies a subtype for ${type}, which declares no subtypes`;
        if (entry.subTypes !== null && !entry.subTypes.includes(subType))
            return `${prefix} does not name a subtype declared by ${type} (${entry.subTypes.join(", ")})`;
    }
    return { type, subType: subType ?? null };
}

/**
 * Analyze actual parsed name spans using one supplied-kind validation route.
 * @param {readonly ParsedNameSpan[]} spans - Parsed spans at original file coordinates.
 * @param {object} [options] - Existing note declarations and source context.
 * @param {string} [options.file] - Authored source file.
 * @param {Readonly<Record<string, {subTypes?: readonly string[]|null}>>} [options.vocabulary] - Actual note vocabulary.
 * @param {Iterable<string>} [options.types] - Additional bare types from configured declarations.
 * @returns {{names: MarkedName[], findings: NameKindFinding[]}} Valid occurrence fields and every invalid supplied attribute.
 */
export function analyzeNameSpans(spans, { file, vocabulary = NOTE_VOCABULARY, types = [] } = {}) {
    const names = [],
        findings = [],
        declared = new Set(types);
    for (const span of spans) {
        if (
            !span.attrs.some(
                ([key, value]) => key === "class" && value.split(/\s+/).includes("name"),
            )
        )
            continue;
        const attribute = span.attrs.find(([key]) => key === "data-type");
        const kind =
            attribute ?
                readNameKind(attribute[1], vocabulary, declared)
            :   { type: null, subType: null };
        if (typeof kind === "string") {
            const site = span.attributePositions?.["data-type"]?.key;
            findings.push({
                ...(file === undefined ? {} : { file }),
                ...(Number.isFinite(site?.line) ? { line: site.line } : {}),
                ...(Number.isFinite(site?.column) ? { column: site.column } : {}),
                severity: "error",
                rule: "names.kind-invalid",
                message: kind,
            });
            continue;
        }
        names.push({
            name: span.visible,
            type: kind.type,
            subType: kind.subType,
            ref: readNameRef(span),
            line: span.line,
            column: span.column,
        });
    }
    return { names, findings };
}

/**
 * Build one package report from captured explicit names and the prepared catalog.
 * Untyped facts and matching parent/subtype refinements are compatible.
 * @param {object} options - Existing package corpus and lookup.
 * @param {string} options.package - Owning content package.
 * @param {readonly object[]} options.records - Captured current-package records.
 * @param {NameCatalog} options.catalog - Invocation-owned indexed name lookup.
 * @returns {NamesReport} Deterministic structured groups without diagnostics or I/O.
 */
export function createNamesReport({ package: contentPackage, records, catalog }) {
    const names = new Map();
    const displays = new Map();
    for (const record of records.filter(isNoteRecord))
        for (const occurrence of record.names ?? []) {
            if (occurrence.type === null) continue;
            const name = normalizeName(occurrence.name);
            if (!names.has(name)) names.set(name, new Map());
            if (!displays.has(name)) displays.set(name, displayName(occurrence.name));
            const kinds = names.get(name),
                key = JSON.stringify([occurrence.type, occurrence.subType]);
            if (!kinds.has(key))
                kinds.set(key, { type: occurrence.type, subType: occurrence.subType, uses: [] });
            kinds.get(key).uses.push(nameUse(record, occurrence));
        }
    const conflicts = [];
    for (const [name, kinds] of [...names].sort(([a], [b]) => compare(a, b))) {
        const parents = new Map();
        for (const kind of kinds.values()) {
            if (!parents.has(kind.type)) parents.set(kind.type, new Set());
            if (kind.subType !== null) parents.get(kind.type).add(kind.subType);
        }
        if (parents.size < 2 && ![...parents.values()].some((values) => values.size > 1)) continue;
        conflicts.push({
            name: displays.get(name),
            kinds: [...kinds.values()]
                .sort(
                    (a, b) => compare(a.type, b.type) || compare(a.subType ?? "", b.subType ?? ""),
                )
                .map((kind) => ({ ...kind, uses: kind.uses.sort(compareUses) })),
        });
    }
    return {
        package: contentPackage,
        unwritten: collectUnwrittenNames({ records, catalog }).groups,
        conflicts,
    };
}

/**
 * Format one readable advisory containing every reported source use.
 * @param {NamesReport} report - Structured package report.
 * @param {object} [options] - Source-path context for the caller's diagnostics.
 * @param {string} [options.contentBase] - Content root for stored relative paths.
 * @returns {{file?: string, line?: number, column?: number, severity: "warning", rule: string, message: string}|undefined} One advisory, or none when both groups are empty.
 */
export function namesReportFinding(report, { contentBase } = {}) {
    if (!report.unwritten.length && !report.conflicts.length) return undefined;
    const located = (use) => ({
        ...use,
        file: contentBase && use.file ? path.resolve(contentBase, use.file) : use.file,
    });
    const kindLabel = ({ type, subType }) =>
        type ? type + (subType ? `/${subType}` : "") : "untyped";
    const usesText = (uses) =>
        uses.map((use) => formatLocator(located(use)) || "source location unavailable").join("; ");
    const count = new Set(
        report.unwritten.flatMap((group) => group.names.map((entry) => entry.name)),
    ).size;
    const summary = [];
    if (count) summary.push(`${count} unwritten name${count === 1 ? "" : "s"}`);
    if (report.conflicts.length)
        summary.push(
            `${report.conflicts.length} conflicting name${report.conflicts.length === 1 ? "" : "s"}`,
        );
    const lines = [`names: ${summary.join("; ")}.`];
    for (const group of report.unwritten) {
        lines.push(`  Unwritten ${kindLabel(group)}:`);
        for (const entry of group.names) lines.push(`    ${entry.name} — ${usesText(entry.uses)}`);
    }
    for (const conflict of report.conflicts) {
        lines.push(`  Incompatible ${conflict.name}:`);
        for (const kind of conflict.kinds)
            lines.push(`    ${kindLabel(kind)} — ${usesText(kind.uses)}`);
    }
    const firstUse = firstNameUse([
        ...report.unwritten.flatMap((group) => group.names.flatMap((entry) => entry.uses)),
        ...report.conflicts.flatMap((conflict) => conflict.kinds.flatMap((kind) => kind.uses)),
    ]);
    const at = firstUse ? located(firstUse) : {};
    return {
        ...(at.file === undefined ? {} : { file: at.file }),
        ...(at.line === undefined ? {} : { line: at.line }),
        ...(at.column === undefined ? {} : { column: at.column }),
        severity: "warning",
        rule: "names.unwritten-or-conflicting",
        message: lines.join("\n"),
    };
}
