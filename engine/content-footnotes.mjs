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
 * Where a footnote's two halves belong, and the two findings that hold the
 * line.
 *
 * A reference (`[^id]`) may be written anywhere prose can be written — a
 * paragraph, a list item, a block quote, a table cell, a heading, a
 * definition-list term. A definition (`[^id]: text`) belongs at the top
 * level of the note, the one place {@link separateFootnotes} looks for it:
 * the web and Foundry can resolve one nested in a list or a block quote, but
 * the book cannot, so the three surfaces would otherwise disagree about what
 * one note means. {@link misplacedFootnoteDefinitions} and
 * {@link unresolvedFootnoteReferences} are what every surface reports
 * instead of rendering the three different wrong things a misplaced or
 * missing definition otherwise produces.
 *
 * @module
 */

import { inlineSyntaxRanges, verseRegions } from "./verse-regions.mjs";
import { codeRegions, matchAllOutsideCode } from "./code-fences.mjs";

/**
 * Where a character offset in `source` falls, as a 1-based line and column.
 * @param {string} source - The text the offset indexes into.
 * @param {number} offset - A 0-based character offset.
 * @returns {{line: number, column: number}}
 */
function lineColumn(source, offset) {
    const before = source.slice(0, offset);
    const nl = before.lastIndexOf("\n");
    return { line: before.split("\n").length, column: offset - nl };
}

/**
 * Separate top-level footnote definitions from prose while retaining line numbers.
 * Definitions belong to the note and can be used by any rendered page.
 * @param {string} source - Authored Markdown.
 * @returns {{markdown: string, definitions: string}} Body with blanked definitions and their source.
 */
export function separateFootnotes(source) {
    const lines = String(source ?? "").split("\n");
    const body = [...lines];
    const verseLines = new Set(
        verseRegions(String(source ?? "")).flatMap((region) =>
            Array.from({ length: region.end - region.start + 1 }, (_, i) => region.start + i),
        ),
    );
    const definitions = [];
    let fence = null;
    for (let i = 0; i < lines.length; i++) {
        if (verseLines.has(i)) continue;
        const marker = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i]);
        if (fence) {
            if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length)
                fence = null;
            continue;
        }
        if (marker) {
            fence = marker[1];
            continue;
        }
        if (!/^\[\^[^\]\s]+\]:/.test(lines[i])) continue;
        const start = i;
        i++;
        while (i < lines.length && (!lines[i].trim() || /^(?: {4}|\t)/.test(lines[i]))) i++;
        definitions.push(lines.slice(start, i).join("\n").trimEnd());
        for (let at = start; at < i; at++) body[at] = "";
        i--;
    }
    return { markdown: body.join("\n"), definitions: definitions.join("\n\n") };
}

/** A top-level footnote definition's opening line. */
const TOP_LEVEL_DEF = /^\[\^([^\]\s]+)\]:/;

/**
 * A footnote reference's shape, wherever it is written — excluding a
 * definition's own `[^id]:` opener, which this never matches.
 *
 * @type {RegExp}
 */
export const FOOTNOTE_REFERENCE = /\[\^([^\]\s]+)\](?!:)/;

/**
 * A list marker or a block quote marker, stripped as many times as it
 * repeats — a block quote can hold a list, and either can nest.
 */
const CONTAINER_PREFIX = /^(?:[ \t]{0,3}>[ \t]?|[ \t]{0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+)+/;

/**
 * A footnote definition written inside a list item or a block quote, where
 * the web and Foundry can resolve it but the book drops it silently.
 *
 * A definition inside a table cell is not reported here: a table cell is
 * inline content, so `[^id]:` there is never recognised as a definition on
 * any surface and simply prints as written — the reference it was meant to
 * answer is what {@link unresolvedFootnoteReferences} reports.
 *
 * @param {string} source - A note's markdown body.
 * @returns {Array<{line: number, column: number, label: string, message: string, rule: string}>}
 */
export function misplacedFootnoteDefinitions(source) {
    const lines = String(source ?? "").split("\n");
    const verseLines = new Set(
        verseRegions(String(source ?? "")).flatMap((region) =>
            Array.from({ length: region.end - region.start + 1 }, (_, i) => region.start + i),
        ),
    );
    const errors = [];
    let fence = null;
    // Inside the continuation of a genuine top-level definition: a blank
    // line or a four-space indent belongs to it, not to a new mistake.
    let continuation = false;
    for (let i = 0; i < lines.length; i++) {
        if (verseLines.has(i)) {
            continuation = false;
            continue;
        }
        const line = lines[i];
        const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
        if (fence) {
            if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length)
                fence = null;
            continue;
        }
        if (marker) {
            fence = marker[1];
            continue;
        }
        if (TOP_LEVEL_DEF.test(line)) {
            continuation = true;
            continue;
        }
        if (continuation) {
            if (!line.trim() || /^(?: {4}|\t)/.test(line)) continue;
            continuation = false;
        }
        const prefix = CONTAINER_PREFIX.exec(line);
        if (!prefix) continue;
        const rest = line.slice(prefix[0].length);
        const match = TOP_LEVEL_DEF.exec(rest);
        if (!match) continue;
        errors.push({
            line: i + 1,
            column: prefix[0].length + 1,
            label: match[1],
            rule: "content.footnote-definition-nested",
            message:
                "a footnote definition belongs at the top level of the note " +
                "— a reference may be written anywhere, but move this " +
                `\`[^${match[1]}]:\` definition out of the list or block quote`,
        });
    }
    return errors;
}

/**
 * A footnote reference with no top-level definition to resolve against.
 *
 * Covers both commoner slips alike: a label never defined at all, and one
 * "defined" only inside a table cell, which is inline content and never
 * registers as a definition on any surface. A label misplaced in a list or a
 * block quote is excluded — {@link misplacedFootnoteDefinitions} already
 * reports that mistake at the definition's own line, and reporting it again
 * at the reference would say the same thing twice.
 *
 * @param {string} source - A note's markdown body.
 * @param {string} [definitions] - Its top-level definitions, when a caller
 *   already extracted them with {@link separateFootnotes}. Derived from
 *   `source` when omitted; a caller already holding both passes its own
 *   extraction instead, so the two cannot disagree about what is defined.
 * @returns {Array<{line: number, column: number, message: string, rule: string}>}
 */
export function unresolvedFootnoteReferences(source, definitions) {
    const src = String(source ?? "");
    const resolvedAgainst = definitions ?? separateFootnotes(src).definitions;
    const resolved = new Set([...resolvedAgainst.matchAll(/\[\^([^\]\s]+)\]:/g)].map((m) => m[1]));
    const misplaced = new Set(misplacedFootnoteDefinitions(src).map((e) => e.label));
    const errors = [];
    for (const match of matchAllOutsideCode(src, new RegExp(FOOTNOTE_REFERENCE.source, "g"))) {
        const label = match[1];
        if (resolved.has(label) || misplaced.has(label)) continue;
        errors.push({
            ...lineColumn(src, match.index),
            rule: "content.footnote-undefined",
            message:
                `footnote [^${label}] has no definition, so it is set as text — write ` +
                `\`[^${label}]: …\` at the top level of the note`,
        });
    }
    return errors;
}

/**
 * A top-level footnote definition no reference anywhere in the note uses.
 *
 * `separateFootnotes` lifts it out correctly, nothing resolves against it,
 * and the paragraph it held vanishes from every surface with the build
 * exiting 0 — a dropped paragraph is not something a reader can notice is
 * missing, so it is an error here rather than a warning, the same severity
 * every other silent loss this pass catches already carries. A note mid-edit,
 * with the reference already deleted and the definition not yet followed, is
 * exactly the case this refuses — which is the point: the alternative is
 * shipping it.
 *
 * @param {string} source - A note's markdown body.
 * @returns {Array<{line: number, column: number, message: string, rule: string}>}
 */
export function unusedFootnoteDefinitions(source) {
    const src = String(source ?? "");
    const { definitions } = separateFootnotes(src);
    const referenced = new Set(
        [...matchAllOutsideCode(src, new RegExp(FOOTNOTE_REFERENCE.source, "g"))].map((m) => m[1]),
    );
    const errors = [];
    for (const match of definitions.matchAll(/^\[\^([^\]\s]+)\]:/gm)) {
        const label = match[1];
        if (referenced.has(label)) continue;
        const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const at = new RegExp(`^\\[\\^${escaped}\\]:`, "m").exec(src);
        if (!at) continue;
        errors.push({
            ...lineColumn(src, at.index),
            rule: "content.footnote-unused",
            message:
                `footnote [^${label}] is defined but no reference uses it — delete the ` +
                `definition, or add a [^${label}] where it belongs`,
        });
    }
    return errors;
}

/**
 * Every footnote placement finding for one note body — the union
 * {@link misplacedFootnoteDefinitions}, {@link unresolvedFootnoteReferences}
 * and {@link unusedFootnoteDefinitions} report, in document order.
 *
 * @param {string} source - A note's markdown body.
 * @returns {Array<{line: number, column: number, message: string, rule: string}>}
 */
export function footnoteFindings(source) {
    const misplaced = misplacedFootnoteDefinitions(source).map(({ label, ...rest }) => rest);
    const unresolved = unresolvedFootnoteReferences(source);
    const unused = unusedFootnoteDefinitions(source);
    return [...misplaced, ...unresolved, ...unused].sort(
        (a, b) => a.line - b.line || a.column - b.column,
    );
}

/**
 * Labels defined at the top level of this note.
 * @param {string} source - Complete authored note Markdown.
 * @returns {Set<string>} Same-note footnote labels.
 */
export function footnoteLabels(source) {
    if (!source.includes("[^")) return new Set();
    return new Set(
        [...separateFootnotes(source).definitions.matchAll(/^\[\^([^\]\s]+)\]:/gm)].map(
            (match) => match[1],
        ),
    );
}

/**
 * Actual defined references, excluding literal code, escapes and metadata.
 * @param {string} source - Full note or raw inline fragment.
 * @param {object} [options] - Definition context and source grammar.
 * @param {ReadonlySet<string>} [options.definitions] - Same-note labels; derived from source when omitted.
 * @param {boolean} [options.inline] - Treat all source as inline verse/prose.
 * @returns {Array<{from:number,to:number,key:string,text:string}>} Original UTF-16 source ranges.
 */
export function footnoteReferences(
    source,
    { definitions = footnoteLabels(source), inline = false } = {},
) {
    if (!definitions.size || !source.includes("[^")) return [];
    const protectedRanges = inlineSyntaxRanges(source).filter(
        ([from]) => source[from] !== "{" || source[from - 1] === "]",
    );
    const code = inline ? [] : codeRegions(source);
    return [...source.matchAll(/\[\^([^\]\s]+)\]/g)].flatMap((match) => {
        const from = match.index,
            to = from + match[0].length;
        const escapes = /\\+$/.exec(source.slice(0, from))?.[0].length ?? 0;
        if (
            !definitions.has(match[1]) ||
            escapes % 2 ||
            protectedRanges.some(([first, past]) => from >= first && from < past) ||
            code.some((range) => from >= range.start && from < range.end)
        )
            return [];
        if (
            !inline &&
            source[to] === ":" &&
            /^[ \t]*$/.test(source.slice(source.lastIndexOf("\n", from - 1) + 1, from))
        )
            return [];
        return [{ from, to, key: match[1], text: match[0] }];
    });
}
