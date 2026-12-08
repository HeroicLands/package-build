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

/** Site rows joined to indexed place notes. @module */
import fs from "node:fs";
import { checkDataKeys } from "./data-keys.mjs";
import { formatDiagnostic } from "./diagnostics.mjs";
import { SITES_FIELD } from "./site-terms.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { isAddressTuple, parseAddress, renderAddress } from "./address.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { populationForAudience } from "./population-values.mjs";
import { SETTLEMENT_TYPES } from "./settlement-terms.mjs";
import { SITE_TYPES, SITE_CONDITIONS } from "./site-terms.mjs";
import { declaredHeadings } from "./declared-sections.mjs";
import { FENCE_LINE } from "./code-fences.mjs";
import { isGmNote } from "./note-vocabulary.mjs";
import { settlementNoteAddress } from "./settlement-tables.mjs";
import { encodeAddresses } from "./address-values.mjs";

const fields = ["location", "type", "condition", "occupants", "population", "notes"];
const fmOf = (item) => {
    const record = item?.fm ?? item?.settlementRecord ?? item ?? {};
    return item?.gm === true && record.gm !== true ? { ...record, gm: true } : record;
};
const text = (value) => (typeof value === "string" ? value.trim() : "");
const nameOf = (fm) => text(typeof fm.name === "string" ? fm.name : fm.name?.full);
const nameKey = (value) => text(value).normalize("NFC").toLowerCase();
const address = (value, pkg, type = "place") => {
    const parsed =
        isAddressTuple(value) ? value : (
            parseAddress(
                value,
                {
                    package: pkg,
                    system: "note",
                    type,
                    types: new Set(["place", "lore", "affiliation"]),
                },
                { declared: true },
            )
        );
    return isAddressTuple(parsed) ? renderAddress({ ...parsed, system: "note" }) : "";
};
const keyOf = (fm, pkg) =>
    fm.shortcode ?
        renderAddress({
            package: fm.package ?? pkg,
            system: "note",
            type: fm.type,
            shortcode: fm.shortcode,
        })
    :   "";
const gm = (record) => record.gm === true || isGmNote(record);
const valueKey = (value) => (isAddressTuple(value) ? renderAddress(value) : JSON.stringify(value));
const equalFigure = (left, right) =>
    left === right || (left !== null && right !== null && Number(left) === Number(right));
const recordIndexes = new WeakMap();
const siteExceptionOccurrences = new WeakMap();
function recordsOf(index) {
    if (!index) return [];
    if (recordIndexes.has(index)) return recordIndexes.get(index);
    const unique = new Map();
    for (const item of [
        ...(index.notes ?? []),
        ...(index.foreign?.index?.values() ?? []),
        ...(index.foreign?.stubs?.values() ?? []),
    ]) {
        const fm = fmOf(item);
        const key = fm.type && fm.shortcode ? keyOf(fm, fm.package ?? index.contentPackage) : "";
        if (key && !unique.has(key)) unique.set(key, fm);
    }
    const records = [...unique.values()];
    recordIndexes.set(index, records);
    return records;
}
const parentKeys = (fm, pkg) =>
    (Array.isArray(fm.data?.parents) ? fm.data.parents : [])
        .map((v) => address(v, fm.package ?? pkg))
        .filter(Boolean);
const siteName = (fm) => nameOf(fm) || text(fm.shortcode);
// Records are immutable for a build. Index them once per audience and package.
const siteIndexes = new WeakMap();
function siteIndex(records, pkg, includeGm) {
    let variants = siteIndexes.get(records);
    if (!variants) {
        variants = new Map();
        siteIndexes.set(records, variants);
    }
    const variant = `${pkg ?? ""}:${includeGm}`;
    if (variants.has(variant)) return variants.get(variant);
    const byParent = new Map();
    const seen = new Set();
    const places = new Map();
    for (const item of records) {
        const fm = fmOf(item);
        if ((!includeGm && gm(fm)) || fm.type !== "place") continue;
        const key = keyOf(fm, pkg);
        if (key && !places.has(key)) places.set(key, fm);
    }
    for (const fm of places.values()) {
        if (fm.subType !== "site") continue;
        const key = keyOf(fm, pkg);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const pending = parentKeys(fm, pkg);
        const visited = new Set([key]);
        while (pending.length) {
            const parent = pending.pop();
            if (visited.has(parent)) continue;
            visited.add(parent);
            if (!byParent.has(parent)) byParent.set(parent, new Map());
            const names = byParent.get(parent);
            const name = nameKey(siteName(fm));
            if (!names.has(name)) names.set(name, []);
            names.get(name).push(fm);
            const enclosing = places.get(parent);
            if (enclosing) pending.push(...parentKeys(enclosing, pkg));
        }
    }
    variants.set(variant, byParent);
    return byParent;
}
const supplyIndexes = new WeakMap();
function siteSupplies(index) {
    if (supplyIndexes.has(index)) return supplyIndexes.get(index);
    const records = recordsOf(index);
    const supplies = new Map();
    for (const owner of records) {
        if (owner.type !== "place" || !Array.isArray(owner.data?.sites)) continue;
        const pkg = owner.package ?? index.contentPackage;
        const sites = siteIndex(records, pkg, gm(owner));
        const ownerKey = keyOf(owner, pkg);
        for (const group of sites.get(ownerKey)?.values() ?? []) {
            for (const site of group) {
                if (gm(owner) && !gm(site)) continue;
                const key = keyOf(site, pkg);
                if (!supplies.has(key)) supplies.set(key, []);
            }
        }
        for (const row of owner.data.sites) {
            if (!row || typeof row !== "object") continue;
            const matches = sites.get(address(row.location, pkg))?.get(nameKey(row.site)) ?? [];
            if (matches.length !== 1) continue;
            if (gm(owner) && !gm(matches[0])) continue;
            const key = keyOf(matches[0], pkg);
            if (!supplies.has(key)) supplies.set(key, []);
            supplies.get(key).push(row);
        }
    }
    supplyIndexes.set(index, supplies);
    return supplies;
}
const hasFigure = (value) => {
    if (value === null) return true;
    const n = typeof value === "string" && value.trim() ? Number(value) : value;
    return (
        Number.isSafeInteger(n) && n >= 0 && (n === 0 || String(n).replace(/0+$/, "").length <= 2)
    );
};
const issue = (note, path, message) => ({
    rule: "site.table-in-frontmatter",
    file: note.file,
    ...positionOfFrontmatterPath(note.raw ?? "", path, { key: true }),
    severity: "error",
    message: `site table: ${message}`,
});

/** Locate authored Sites tables without reading their cells. */
function siteBodyTables(raw) {
    const lines = String(raw ?? "").split("\n");
    let i = lines[0] === "---" ? lines.indexOf("---", 1) + 1 : 0;
    const headings = new Map(declaredHeadings(raw).map((heading) => [heading.line - 1, heading]));
    const out = [];
    let inside = false;
    let siteLevel = 0;
    for (; i < lines.length; i++) {
        const fence = FENCE_LINE.exec(lines[i]);
        if (fence) {
            const close = new RegExp(`^[ \t]*${fence[2][0]}{${fence[2].length},}[ \t]*$`);
            while (++i < lines.length && !close.test(lines[i])) {}
            continue;
        }
        const heading = headings.get(i);
        if (heading) {
            if (heading.text === "Sites" || heading.id === "sites") {
                inside = true;
                siteLevel = heading.level;
            } else if (inside && heading.level <= siteLevel) inside = false;
            continue;
        }
        if (
            inside &&
            lines[i].includes("|") &&
            /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "")
        )
            out.push(i + 1);
    }
    return out;
}

/**
 * Validate site declarations without exposing hidden site notes to public declarations.
 * @param {object} note - The source note and frontmatter.
 * @param {{index?: object, settlementPopulation?: object}} [options] - Resolution and population policy.
 * @returns {object[]} Located findings.
 */
export function checkSiteTables(note, { index, settlementPopulation } = {}) {
    const fm = fmOf(note);
    if (fm.type !== "place") return [];
    const data = fm.data ?? {};
    const findings = [];
    const report = (path, message) => findings.push(issue(note, path, message));
    if (fm.subType === "site" && data.type !== undefined && !SITE_TYPES.includes(data.type))
        report(["data", "type"], "a site type must be one of the declared site types");
    if (fm.subType !== "site" && data.type !== undefined && !SETTLEMENT_TYPES.includes(data.type))
        report(["data", "type"], "a non-site place type must be a settlement type");
    if (fm.subType !== "site" && (data.condition !== undefined || data.occupants !== undefined))
        report(["data"], "condition and occupants describe site notes");
    if (fm.subType === "site") {
        if (data.type === "other" && !text(data.notes)) {
            const pkg = fm.package ?? index?.contentPackage;
            const participating = index && pkg && siteSupplies(index).has(keyOf(fm, pkg));
            if (!participating) report(["data", "notes"], "a site of type other requires notes");
        }
        if (data.condition !== undefined && !SITE_CONDITIONS.includes(data.condition))
            report(["data", "condition"], "site condition must be one of the declared conditions");
        if (data.occupants !== undefined && (index?.resolve || index?.addressHit)) {
            const pkg = fm.package ?? index.contentPackage;
            const target = address(data.occupants, pkg, undefined);
            const hit = index.addressHit?.(target) ?? index.resolve?.(data.occupants);
            const resolved = fmOf(hit);
            if (
                !hit ||
                (!gm(fm) && gm(resolved)) ||
                !["lore", "affiliation"].includes(resolved.type) ||
                (resolved.type === "lore" && !["folk", "bestiary"].includes(resolved.subType))
            )
                report(["data", "occupants"], "occupants must resolve to a species or affiliation");
        }
        if (
            data.population !== undefined &&
            data.population &&
            typeof data.population === "object"
        ) {
            for (const figure of ["actual", "apparent"])
                if (Object.hasOwn(data.population, figure) && !hasFigure(data.population[figure]))
                    report(
                        ["data", "population", figure],
                        "population must be null or a nonnegative whole number with at most two significant digits",
                    );
        }
    }
    if (fm.subType === "site" && index) {
        const pkg = fm.package ?? index.contentPackage;
        const parents = parentKeys(fm, pkg);
        const sites = siteIndex(recordsOf(index), pkg, gm(fm));
        const peers = parents
            .flatMap((parent) => sites.get(parent)?.get(nameKey(siteName(fm))) ?? [])
            .filter(
                (candidate) =>
                    candidate !== fm &&
                    parentKeys(candidate, pkg).some((parent) => parents.includes(parent)),
            );
        if (peers.length)
            report(["name"], "multiple visible site notes have this name in the same place");
    }
    if (data.sites !== undefined && !Array.isArray(data.sites))
        report(["data", "sites"], "sites must be a list of site rows");
    if (data.sites !== undefined)
        for (const line of siteBodyTables(note.raw))
            findings.push({
                rule: "site.table-in-body",
                file: note.file,
                line,
                severity: "error",
                message:
                    "site table: declare site facts in frontmatter; the build supplies the table",
            });
    const rows = Array.isArray(data.sites) ? data.sites : [];
    for (const [i, row] of rows.entries())
        if (!row || typeof row !== "object" || Array.isArray(row))
            report(["data", "sites", i], "each site row must be a map");
    const seen = new Set();
    const pkg = fm.package ?? index?.contentPackage;
    const self = pkg ? keyOf(fm, pkg) : "";
    const resolveVisible = (value, canonical) => {
        const hit = index?.addressHit?.(canonical) ?? index?.resolve?.(value);
        return hit && (gm(fm) || !gm(fmOf(hit))) ? hit : undefined;
    };
    const visibleSites = siteIndex(recordsOf(index), pkg, gm(fm));
    const allSites = [...(visibleSites.get(self)?.values() ?? [])].flat();
    const counted = new Set();
    const matchedRows = new Map();
    const matchedSites = new Map();
    let knownTotal = 0;
    for (const [i, row] of rows.entries()) {
        if (!row || typeof row !== "object" || Array.isArray(row)) continue;
        const at = ["data", "sites", i];
        const key = nameKey(row.site);
        if (!key) continue;
        const rowKey = `${key}\0${address(row.location, pkg)}`;
        if (seen.has(rowKey))
            report([...at, "site"], "a site name occurs more than once at this location");
        seen.add(rowKey);
        if (row.type === "other" && !text(row.notes))
            report([...at, "notes"], "a site of type other requires notes");
        if (row.population !== undefined) {
            if (
                !row.population ||
                typeof row.population !== "object" ||
                Array.isArray(row.population)
            )
                report([...at, "population"], "population must be a map with an actual figure");
            else
                for (const figure of ["actual", "apparent"])
                    if (Object.hasOwn(row.population, figure) && !hasFigure(row.population[figure]))
                        report(
                            [...at, "population", figure],
                            "population must be null or a nonnegative whole number with at most two significant digits",
                        );
        }
        if (index?.resolve || index?.addressHit) {
            const within = (value, visited = new Set()) => {
                const canonical = address(value, pkg);
                if (!canonical || visited.has(canonical)) return false;
                if (canonical === self) return true;
                visited.add(canonical);
                const hit = resolveVisible(value, canonical);
                return hit ?
                        parentKeys(fmOf(hit), pkg).some((parent) => within(parent, visited))
                    :   false;
            };
            if (row.location !== undefined && !within(row.location))
                report([...at, "location"], "location must be this place or a place within it");
            for (const [field, types] of [
                ["location", ["place"]],
                ["occupants", ["lore", "affiliation"]],
            ]) {
                if (row[field] === undefined) continue;
                const target = address(row[field], pkg, field === "location" ? "place" : undefined);
                const hit = resolveVisible(row[field], target);
                const resolved = fmOf(hit);
                if (
                    !hit ||
                    !types.includes(resolved.type) ||
                    (field === "occupants" &&
                        resolved.type === "lore" &&
                        !["folk", "bestiary"].includes(resolved.subType))
                )
                    report(
                        [...at, field],
                        `${field} must resolve to ${field === "occupants" ? "a species or affiliation" : "a place"}`,
                    );
            }
        }
        const matches = visibleSites.get(address(row.location, pkg))?.get(key) ?? [];
        if (matches.length > 1)
            report([...at, "site"], "multiple visible site notes have this name in the same place");
        if (matches.length !== 1) {
            if (row.population?.actual != null) knownTotal += Number(row.population.actual) || 0;
            continue;
        }
        const found = matches[0];
        const siteKey = keyOf(found, pkg);
        if (matchedRows.has(siteKey)) {
            const previous = matchedRows.get(siteKey);
            for (const field of ["type", "condition", "occupants", "population", "notes"]) {
                const left = previous[field];
                const right = row[field];
                if (left === undefined || right === undefined) continue;
                const differs =
                    (
                        field === "population" &&
                        left &&
                        right &&
                        typeof left === "object" &&
                        typeof right === "object"
                    ) ?
                        ["actual", "apparent"].some(
                            (figure) =>
                                left[figure] !== undefined &&
                                right[figure] !== undefined &&
                                !(
                                    figure === "actual" &&
                                    (left[figure] === null || right[figure] === null)
                                ) &&
                                !equalFigure(left[figure], right[figure]),
                        )
                    : field === "occupants" ?
                        address(left, pkg, undefined) !== address(right, pkg, undefined)
                    :   valueKey(left) !== valueKey(right);
                if (differs)
                    report([...at, field], `multiple rows for the same site conflict in ${field}`);
            }
            matchedRows.set(siteKey, {
                ...row,
                ...previous,
                population: {
                    ...row.population,
                    ...previous.population,
                    ...(previous.population?.actual == null && row.population?.actual != null ?
                        { actual: row.population.actual }
                    :   {}),
                },
            });
        } else {
            matchedRows.set(siteKey, row);
        }
        counted.add(siteKey);
        matchedSites.set(siteKey, found);
        for (const field of fields) {
            const listed = row[field];
            if (field === "location") continue;
            const actual = found.data?.[field];
            if (listed === undefined || actual === undefined) continue;
            if (
                field === "population" &&
                listed &&
                actual &&
                typeof listed === "object" &&
                typeof actual === "object"
            ) {
                for (const figure of ["actual", "apparent"]) {
                    if (
                        listed[figure] !== undefined &&
                        actual[figure] !== undefined &&
                        !(
                            figure === "actual" &&
                            (actual[figure] === null || listed[figure] === null)
                        ) &&
                        !equalFigure(listed[figure], actual[figure])
                    )
                        report(
                            [...at, field, figure],
                            `listed ${field}.${figure} conflicts with the matching site note`,
                        );
                }
                continue;
            }
            const left =
                field === "location" || field === "occupants" ?
                    address(listed, pkg, field === "location" ? "place" : undefined)
                :   valueKey(listed);
            const right =
                field === "location" ? actual
                : field === "occupants" ? address(actual, found.package ?? pkg, undefined)
                : valueKey(actual);
            if (left !== right)
                report([...at, field], `listed ${field} conflicts with the matching site note`);
        }
    }
    for (const [siteKey, row] of matchedRows) {
        const site = matchedSites.get(siteKey);
        const actual = site.data?.population?.actual ?? row.population?.actual;
        if (actual != null) knownTotal += Number(actual) || 0;
    }
    for (const site of allSites) {
        const siteKey = keyOf(site, pkg);
        const row = matchedRows.get(siteKey);
        if (data.sites !== undefined) {
            for (const field of ["type", "condition"])
                if (site.data?.[field] === undefined && row?.[field] === undefined)
                    report(
                        ["data", "sites"],
                        `a site in this place needs ${field} in its note or matching row`,
                    );
            if (
                (site.data?.type ?? row?.type) === "other" &&
                !text(site.data?.notes) &&
                !text(row?.notes)
            )
                report(["data", "sites"], "a site of type other requires notes");
        }
        if (counted.has(siteKey)) continue;
        const actual = site.data?.population?.actual;
        if (actual != null) knownTotal += Number(actual) || 0;
    }
    if (data.sites !== undefined) {
        const total = data.population?.actual;
        if (total != null && Number.isFinite(Number(total))) {
            const ceiling = Number(total);
            const complete = settlementPopulation?.mode === "complete";
            if (knownTotal > ceiling * (complete ? 1.05 : 1))
                report(
                    ["data", "population"],
                    "site populations do not satisfy the place population policy",
                );
        }
    }
    return findings;
}

/** Render the direct sites of a place after audience filtering. */
export function siteMarkdown(
    record,
    records = [],
    { audience = "public", references = new Map() } = {},
) {
    if (record.type !== "place" || !Array.isArray(record.data?.sites)) return "";
    const self = keyOf(record, record.package);
    const indexed = siteIndex(records, record.package, gm(record));
    const audienceSites = siteIndex(records, record.package, audience === "all" || gm(record));
    const byName = audienceSites.get(self) ?? new Map();
    const notes = [...byName.values()].flat();
    const rows = [];
    const used = new Set();
    const rowBySite = new Map();
    for (const row of Array.isArray(record.data?.sites) ? record.data.sites : []) {
        const key = nameKey(row?.site);
        if (!key) continue;
        const candidates = indexed.get(address(row.location, record.package))?.get(key) ?? [];
        const note = candidates.length === 1 ? candidates[0] : undefined;
        if (note) used.add(note);
        const values = { ...row };
        if (note)
            for (const field of fields)
                if (field !== "location" && note.data?.[field] !== undefined)
                    values[field] =
                        field === "population" ?
                            {
                                ...row.population,
                                ...note.data.population,
                                ...((
                                    note.data.population?.actual === null &&
                                    row.population?.actual != null
                                ) ?
                                    { actual: row.population.actual }
                                :   {}),
                            }
                        :   note.data[field];
        const siteKey = note ? keyOf(note, record.package) : "";
        if (siteKey && rowBySite.has(siteKey)) {
            const previous = rowBySite.get(siteKey);
            for (const field of fields)
                if (previous[field] === undefined && values[field] !== undefined)
                    previous[field] = values[field];
            if (previous.population && values.population)
                previous.population = {
                    ...values.population,
                    ...previous.population,
                    ...(previous.population.actual == null && values.population.actual != null ?
                        { actual: values.population.actual }
                    :   {}),
                };
        } else {
            const result = { ...values, note };
            rows.push(result);
            if (siteKey) rowBySite.set(siteKey, result);
        }
    }
    const destinations = new Map(references);
    for (const item of records) {
        const fm = fmOf(item);
        const key = keyOf(fm, record.package);
        if (key) destinations.set(key, fm);
    }
    for (const note of notes)
        if (!used.has(note))
            rows.push({
                ...note.data,
                site: siteName(note),
                location:
                    parentKeys(note, record.package).find((key) => {
                        const target = destinations.get(key);
                        return target && (audience === "all" || gm(record) || !gm(target));
                    }) ?? self,
                note,
            });
    if (!rows.length) return "";
    const escape = (value) =>
        String(value ?? "")
            .replace(/([\\`*_[\]<>{}|#!~])/g, "\\$1")
            .replace(/\s*\n\s*/g, " ");
    const link = (value, type = "place") => {
        const target = address(value, record.package, type);
        const entry = destinations.get(target);
        if (!entry) return "";
        const found = fmOf(entry);
        if (audience !== "all" && !gm(record) && gm(found)) return "";
        return found.address === null || entry.address === null ?
                escape(nameOf(found) || found.shortcode)
            :   `[[${target}\\|]]`;
    };
    const header = "| Site | Location | Type | Condition | Occupants | Population | Notes |";
    const lines = [header, "| --- | --- | --- | --- | --- | --- | --- |"];
    for (const row of rows) {
        const target = row.note && row.note.address !== null ? keyOf(row.note, record.package) : "";
        const name = target ? `[[${target}\\|]]` : escape(row.site);
        const pop = row.population ? populationForAudience(row.population, audience) : undefined;
        lines.push(
            `| ${name} | ${link(row.location)} | ${escape(row.type)} | ${escape(row.condition)} | ${link(row.occupants, undefined)} | ${pop == null ? "" : Number(pop).toLocaleString("en-US")} | ${escape(row.notes)} |`,
        );
    }
    return lines.join("\n");
}

/**
 * Enforce the site table contract before generating indexed content.
 * @param {object[]} records - Captured records.
 * @param {{fileOf?: Function, rawOf?: Function, foreignIndex?: Map<string, object>, config?: object, exceptionTracker?: import("./diagnostic-rules.mjs").ExceptionTracker}} [options] - Source, dependency and exception context.
 * @returns {void}
 */
export function assertSiteRecords(
    records,
    { fileOf, rawOf, foreignIndex = new Map(), config, exceptionTracker } = {},
) {
    const notes = records.filter(isNoteRecord).map((record) => {
        const file = fileOf?.(record) ?? record.file ?? "";
        return {
            fm: record,
            file,
            ...(record.address !== undefined ?
                {
                    address:
                        record.address?.canonical == null ?
                            null
                        :   encodeAddresses(record.address.canonical),
                }
            :   {}),
            raw:
                rawOf?.(file) ?? (file && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""),
        };
    });
    const contentPackage = config?.contentPackage ?? records.find((r) => r.package)?.package;
    const owners = new Map();
    for (const note of notes) {
        const owner = note.address == null ? null : settlementNoteAddress(note, contentPackage);
        if (owner) owners.set(owner, (owners.get(owner) ?? 0) + 1);
    }
    exceptionTracker?.registerNotes([...owners.keys()]);
    const indexed = [...notes, ...new Set(foreignIndex.values())];
    const lookup = new Map(foreignIndex);
    for (const entry of notes) {
        const key = keyOf(fmOf(entry), contentPackage);
        if (key) lookup.set(key, entry);
    }
    const index = {
        notes: indexed,
        contentPackage,
        resolve: (value) => lookup.get(address(value, contentPackage, undefined)),
    };
    const findings = notes.flatMap((note) => {
        const owner = note.address == null ? null : settlementNoteAddress(note, contentPackage);
        const address = owner && owners.get(owner) === 1 ? owner : null;
        const occurrences = new Map();
        const unsafe = [];
        const data = note.fm.data ?? {};
        const shape =
            data.sites === undefined ?
                []
            :   checkDataKeys({ ...note, fm: { data: { sites: data.sites } } }, [SITES_FIELD], {
                    includePath: true,
                });
        return [
            ...shape
                .filter((finding) => {
                    if (
                        !address ||
                        !exceptionTracker ||
                        !finding.rule ||
                        !exceptionTracker.supportsRule(finding.rule)
                    )
                        return true;
                    const key = JSON.stringify([
                        note.file,
                        finding.line,
                        finding.column,
                        finding.rule,
                        address,
                        finding.message,
                    ]);
                    const ordinal = occurrences.get(key) ?? 0;
                    occurrences.set(key, ordinal + 1);
                    let cached = siteExceptionOccurrences.get(exceptionTracker);
                    if (!cached)
                        siteExceptionOccurrences.set(exceptionTracker, (cached = new Map()));
                    const verdicts = cached.get(key) ?? [];
                    if (!(ordinal in verdicts)) {
                        verdicts[ordinal] = exceptionTracker.suppress({
                            rule: finding.rule,
                            address,
                        });
                        cached.set(key, verdicts);
                    }
                    const [, , rowIndex, field] = finding.fieldPath ?? [];
                    const value = data.sites?.[rowIndex]?.[field];
                    const renderableScalar =
                        ["type", "condition", "notes"].includes(field) &&
                        value != null &&
                        ["string", "number", "boolean"].includes(typeof value);
                    if (
                        verdicts[ordinal] &&
                        ((finding.rule === "data-key.shape" && !renderableScalar) ||
                            (Array.isArray(data.sites) &&
                                data.sites.some((row) => !text(row?.site))))
                    )
                        unsafe.push({
                            file: finding.file,
                            line: finding.line,
                            column: finding.column,
                            severity: "error",
                            rule: "content.table-incomplete",
                            message: "site table: invalid site data prevents a complete table",
                        });
                    return !verdicts[ordinal];
                })
                .map(({ fieldPath, ...finding }) => ({
                    ...finding,
                    ...(address ? { address } : {}),
                })),
            ...unsafe,
            ...checkSiteTables(note, {
                index,
                settlementPopulation: config?.packageBuild?.settlementPopulation,
            }),
        ];
    });
    if (!findings.length) {
        const declared = new Map();
        const sources = recordsOf(index);
        const ordered = [...notes].sort((a, b) => Number(gm(a.fm)) - Number(gm(b.fm)));
        for (const note of ordered) {
            const owner = note.fm;
            if (owner.type !== "place" || !Array.isArray(owner.data?.sites)) continue;
            const pkg = owner.package ?? contentPackage;
            const sites = siteIndex(sources, pkg, gm(owner));
            for (const [i, row] of owner.data.sites.entries()) {
                const matches = sites.get(address(row.location, pkg))?.get(nameKey(row.site)) ?? [];
                if (matches.length !== 1) continue;
                const site = matches[0];
                const privateRowForPublicSite = gm(owner) && !gm(site);
                for (const figure of ["actual", "apparent"]) {
                    const value = row.population?.[figure];
                    if (value === undefined || (figure === "actual" && value === null)) continue;
                    const key = `${keyOf(site, pkg)}\0${figure}`;
                    const previous = declared.get(key);
                    if (previous && !equalFigure(previous.value, value))
                        findings.push(
                            issue(
                                note,
                                ["data", "sites", i, "population", figure],
                                `population.${figure} for ${siteName(site)} conflicts with the declaration in ${previous.file}`,
                            ),
                        );
                    else if (!previous && !privateRowForPublicSite)
                        declared.set(key, { value, file: note.file });
                }
            }
        }
    }
    if (!findings.length) {
        const merged = mergeSitePopulations(records, { index: foreignIndex });
        const effectiveNotes = merged.filter(isNoteRecord).map((fm, i) => ({ ...notes[i], fm }));
        const effectiveLookup = new Map(lookup);
        for (const note of effectiveNotes) {
            const key = keyOf(note.fm, contentPackage);
            if (key) effectiveLookup.set(key, note);
        }
        const effectiveIndex = {
            ...index,
            notes: [...effectiveNotes, ...new Set(foreignIndex.values())],
            resolve: (value) => effectiveLookup.get(address(value, contentPackage, undefined)),
        };
        for (const note of effectiveNotes.filter((entry) => entry.fm.data?.sites !== undefined))
            findings.push(
                ...checkSiteTables(note, {
                    index: effectiveIndex,
                    settlementPopulation: config?.packageBuild?.settlementPopulation,
                }).filter((finding) => finding.message.includes("site populations do not satisfy")),
            );
    }
    if (findings.length)
        throw Object.assign(new Error(findings.map(formatDiagnostic).join("\n")), {
            located: true,
            findings,
        });
}

/**
 * Resolve shared site populations before a consumer projects them. The inputs
 * remain unchanged, and GM-only rows never alter a public site's record.
 * @param {object[]} records - Complete source records.
 * @returns {object[]} Records with consistent site population facts.
 */
export function mergeSitePopulations(records, foreign = {}) {
    const context = [
        ...records,
        ...(foreign?.index?.values() ?? []),
        ...(foreign?.stubs?.values() ?? []),
    ];
    const byKey = new Map();
    records.forEach((record, i) => {
        if (record?.type && record.shortcode && record.package && isNoteRecord(record))
            byKey.set(keyOf(record, record.package), i);
    });
    const populations = new Map();
    const edges = [];
    const combine = (left, right) => {
        if (!left) return right ? { ...right } : undefined;
        if (!right) return { ...left };
        const merged = { ...left };
        for (const field of ["actual", "apparent"]) {
            if (right[field] === undefined) continue;
            if (field === "actual" && right[field] === null && merged[field] != null) continue;
            if (
                merged[field] !== undefined &&
                !(field === "actual" && merged[field] === null) &&
                !equalFigure(merged[field], right[field])
            )
                throw new Error(
                    `site table: conflicting population.${field} in matching site declarations`,
                );
            merged[field] = right[field];
        }
        return merged;
    };
    for (const [i, owner] of records.entries()) {
        if (owner.type !== "place" || !Array.isArray(owner.data?.sites)) continue;
        const sites = siteIndex(context, owner.package, gm(owner));
        for (const [rowIndex, row] of owner.data.sites.entries()) {
            if (!row || typeof row !== "object") continue;
            const matches =
                sites.get(address(row.location, owner.package))?.get(nameKey(row.site)) ?? [];
            if (matches.length !== 1) continue;
            const site = matches[0];
            const siteKey = keyOf(site, owner.package);
            const j = byKey.get(siteKey);
            if (j === undefined) {
                const remote = site.data?.population;
                if (remote) {
                    const known = { ...remote };
                    if (known.actual === null && row.population?.actual != null)
                        delete known.actual;
                    edges.push({
                        i,
                        rowIndex,
                        row,
                        remotePopulation: combine(row.population, known),
                    });
                }
                continue;
            }
            const publicSiteFromGmOwner = gm(owner) && !gm(site);
            const base = populations.get(j) ?? site.data?.population;
            if (!publicSiteFromGmOwner) populations.set(j, combine(base, row.population));
            edges.push({ i, j, rowIndex, publicSiteFromGmOwner, row });
        }
    }
    const result = records.slice();
    const applyData = (i, data) => {
        result[i] = { ...result[i], data };
    };
    for (const [i, population] of populations) {
        if (population) applyData(i, { ...result[i].data, population });
    }
    for (const edge of edges) {
        const owner = result[edge.i];
        const rows = [...owner.data.sites];
        const site = result[edge.j];
        const population =
            edge.remotePopulation ??
            (edge.publicSiteFromGmOwner ?
                combine(site.data?.population, edge.row.population)
            :   populations.get(edge.j));
        if (!population) continue;
        rows[edge.rowIndex] = { ...rows[edge.rowIndex], population };
        applyData(edge.i, { ...owner.data, sites: rows });
    }
    return result;
}
