/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The `addr=` attribute of a `.name` span: the note a spelling belongs to, or a
 * page-local key for a subject with no note. Shape findings need no catalog;
 * resolution findings take the prepared name catalog.
 * @module
 */

import { rebaseNameSpans } from "./name-markup.mjs";
import { scanSpans } from "./content-spans.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { parseAddress } from "./address.mjs";
import { NOTE_VOCABULARY } from "./note-vocabulary.mjs";

/** A page-local key: `#` then a word of letters, digits, `_` and `-`. */
const LOCAL_KEY = /^#[\p{L}\p{N}][\p{L}\p{N}_-]*$/u;

const isName = (span) =>
    span.attrs.some(([key, value]) => key === "class" && value.split(/\s+/).includes("name"));

/**
 * Whether a `ref` value is a page-local key rather than a note address.
 * @param {string} ref - The attribute value as written.
 * @returns {boolean} True for a value beginning with `#`.
 */
export const isLocalRef = (ref) => ref.startsWith("#");

/**
 * The address a span states, with its type supplied by `data-type` when needed.
 * @param {{attrs: ReadonlyArray<readonly [string, string]>}} span - A parsed span.
 * @returns {string|null} The address or page-local key, or null when absent.
 */
export function readNameRef(span) {
    const addr = span.attrs.find(([key]) => key === "addr")?.[1];
    const value = addr ?? span.attrs.find(([key]) => key === "ref")?.[1];
    const kind = span.attrs.find(([key]) => key === "data-type")?.[1];
    if (value == null) return null;
    return kind && !isLocalRef(value) && isAddressSegment(value) ?
            `${kind.split("/")[0]}-${value}`
        :   value;
}

/** A finding at a named attribute part, with the position left out when unknown. */
function at(span, key, part, file, rule, message, severity = "error") {
    const site = span.attributePositions?.[key]?.[part];
    return {
        ...(file === undefined ? {} : { file }),
        ...(Number.isFinite(site?.line) ? { line: site.line } : {}),
        ...(Number.isFinite(site?.column) ? { column: site.column } : {}),
        severity,
        rule,
        message,
    };
}

/**
 * The `ref=` findings that depend on the span alone.
 * @param {ReadonlyArray<import("./names.mjs").ParsedNameSpan>} spans - Every parsed span, at file coordinates.
 * @param {{file?: string, types?: readonly string[]}} [options] - Authored source file and declared address types.
 * @returns {Array<{file?: string, line?: number, column?: number, severity: "error", rule: string, message: string}>} One error per defect.
 */
export function nameRefFindings(spans, { file, types = [] } = {}) {
    const findings = [];
    for (const span of spans) {
        const key = span.attrs.some(([name]) => name === "addr") ? "addr" : "ref";
        const ref = span.attrs.find(([name]) => name === key)?.[1];
        if (ref === undefined) continue;
        if (!isName(span)) {
            findings.push(
                at(
                    span,
                    key,
                    "key",
                    file,
                    "name.ref-placement",
                    `${key}= belongs on a .name span; a wikilink has its own address`,
                ),
            );
            continue;
        }
        const kind = span.attrs.find(([name]) => name === "data-type")?.[1];
        if (
            span.attrs.some(([name]) => name === "addr") &&
            span.attrs.some(([name]) => name === "ref")
        )
            findings.push(
                at(span, "ref", "key", file, "name.ref-invalid", "write addr= or ref=, not both"),
            );
        if (isLocalRef(ref) && !LOCAL_KEY.test(ref))
            findings.push(
                at(
                    span,
                    key,
                    "value",
                    file,
                    "name.ref-invalid",
                    `${key} ${JSON.stringify(ref)} must be a note address or a page-local key such as #jane`,
                ),
            );
        if (!isLocalRef(ref)) {
            const qualified = parseAddress(
                ref,
                {
                    package: "local",
                    system: "note",
                    types: new Set([...Object.keys(NOTE_VOCABULARY), ...types]),
                },
                { declared: true },
            );
            if (kind ? !isAddressSegment(ref) : qualified.reason)
                findings.push(
                    at(
                        span,
                        key,
                        "value",
                        file,
                        "name.ref-invalid",
                        kind ?
                            `${key}= must be a shortcode when data-type is present`
                        :   `${key}= must be a full note address when data-type is absent`,
                    ),
                );
        }
    }
    return findings;
}

/**
 * Check name addresses and report the deprecated `ref=` spelling.
 * @param {object} options - The lint's prepared inputs.
 * @param {import("./names.mjs").NameCatalog} options.catalog - Resolves an address to its note.
 * @param {Map<string, {raw: string, body: string, bodyLine?: number, bodyColumn?: number}>} [options.parsed] - Captured authored bodies.
 * @param {import("./content-session.mjs").ContentSyntax} [options.syntax] - Exact-text scanner projections.
 * @returns {(note: {file: string, raw: string}) => Array<{file: string, line?: number, column?: number, severity: "error"|"warning", rule: string, message: string}>} Located findings.
 */
export function createNameRefChecker({ catalog, parsed, syntax }) {
    return ({ file, raw }) => {
        const authored = parsed?.get(file);
        const spans =
            authored?.raw === raw && Number.isInteger(authored.bodyLine) ?
                rebaseNameSpans(
                    (syntax ? syntax(authored.body).spans : scanSpans(authored.body)).names,
                    {
                        raw,
                        bodyLine: authored.bodyLine,
                        bodyColumn: authored.bodyColumn,
                    },
                )
            :   scanSpans(raw).names;
        const findings = [];
        for (const span of spans) {
            const authoredKey = span.attrs.some(([key]) => key === "addr") ? "addr" : "ref";
            if (authoredKey === "ref" && readNameRef(span) !== null)
                findings.push(
                    at(
                        span,
                        "ref",
                        "key",
                        file,
                        "name.ref-deprecated",
                        "ref= is deprecated; write addr=",
                        "warning",
                    ),
                );
            const ref = readNameRef(span);
            if (ref === null || isLocalRef(ref)) continue;
            const entry = catalog.resolve(ref);
            const kind = span.attrs.find(([key]) => key === "data-type")?.[1]?.split("/");
            if (entry) {
                if (kind && (entry.type !== kind[0] || (kind[1] && entry.subType !== kind[1])))
                    findings.push(
                        at(
                            span,
                            authoredKey,
                            "value",
                            file,
                            "name.ref-data-type",
                            `the note at ${JSON.stringify(ref)} does not match data-type`,
                        ),
                    );
                continue;
            }
            const invalid = catalog.addressProblem?.(ref);
            findings.push(
                at(
                    span,
                    authoredKey,
                    "value",
                    file,
                    invalid ? "name.ref-invalid" : "name.ref-unresolved",
                    invalid ?
                        `${authoredKey} ${JSON.stringify(ref)} must be a note address or a page-local key such as #jane`
                    :   `${authoredKey} ${JSON.stringify(ref)} names no note in this package or its declared dependencies`,
                    invalid ? "error" : "warning",
                ),
            );
        }
        return findings;
    };
}
