/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The regnal number of a name in English prose.
 *
 * A `.name` span with no `lang`, `font` or `enc` writes a regnal number with
 * the ordinal notation, `#` immediately before the digits, after the name.
 * Every target shows the number as an uppercase Roman numeral, so the sixth
 * Gar-Au Meqes reads `Gar-Au Meqes VI`. A span inside a run that states one of
 * those keys belongs to that run, which reads the notation itself, and so does
 * a run inside the name.
 *
 * @module engine/regnal-numbers
 */
import { scanBlocks } from "./content-blocks.mjs";
import { RUN_KEYS } from "./content-scripts.mjs";
import { scanSpans } from "./content-spans.mjs";
import { scanVerse } from "./content-verse.mjs";

/** The largest number an uppercase Roman numeral writes. */
export const REGNAL_NUMBER_MAX = 3999;

const NUMERALS = Object.freeze([
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
]);

/**
 * The uppercase Roman numeral for a whole number from 1 to
 * {@link REGNAL_NUMBER_MAX}.
 *
 * @param {number} value - The number.
 * @returns {string|undefined} The numeral, or `undefined` outside the range.
 */
export function romanNumeral(value) {
    if (!Number.isSafeInteger(value) || value < 1 || value > REGNAL_NUMBER_MAX) return undefined;
    let rest = value;
    let out = "";
    for (const [amount, letters] of NUMERALS) for (; rest >= amount; rest -= amount) out += letters;
    return out;
}

/**
 * The ordinal notation after a name: `#`, then digits with no leading zero,
 * after whitespace that follows other text in the span, and before no letter,
 * digit or further `#`.
 */
const ORDINAL = /(?<=\S\s+)#([1-9][0-9]*)(?![\p{L}\p{N}#])/gu;

const hasRunKey = (attributes) =>
    Object.keys(attributes ?? {}).some((key) => RUN_KEYS.includes(key));

/** Offsets of each line's start, with one past the end. */
function lineOffsets(text) {
    const starts = [0];
    for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
    starts.push(text.length + 1);
    return starts;
}

/** The source ranges of the divs, nested or not, that state a run key. */
function divRuns(text, base = 0) {
    const starts = lineOffsets(text);
    const lineAt = (line) => Math.min(starts[line], text.length);
    return scanBlocks(text).blocks.flatMap((block) =>
        hasRunKey(block.attributes) ?
            [[base + lineAt(block.start), base + lineAt(block.end + 1)]]
        :   divRuns(
                text.slice(lineAt(block.start + 1), lineAt(block.end)),
                base + lineAt(block.start + 1),
            ),
    );
}

/**
 * Write the regnal numbers of the untagged name spans in Markdown as Roman
 * numerals, leaving everything else as written.
 *
 * `#` is read only in a `.name` span that states no `lang`, `font` or `enc`
 * and sits in no span, div or verse div that states one, outside any span
 * inside the name that states one. It is plain text
 * everywhere else: at the start of a span, inside a word, before a letter,
 * after a backslash, and in a wikilink label. A number above {@link REGNAL_NUMBER_MAX}
 * stays as written.
 *
 * @param {string} source - Authored Markdown.
 * @returns {string} The Markdown with each regnal number written as a numeral.
 */
export function renderRegnalNumbers(source) {
    const text = String(source ?? "");
    if (!/#[1-9]/.test(text) || !text.includes(".name")) return text;
    const { spans } = scanSpans(text);
    const names = spans.filter(
        (span) =>
            !hasRunKey(Object.fromEntries(span.attrs)) &&
            span.attrs.some(
                ([key, value]) => key === "class" && value.split(/\s+/).includes("name"),
            ),
    );
    if (!names.length) return text;
    const runs = [
        ...spans
            .filter((span) => hasRunKey(Object.fromEntries(span.attrs)))
            .map((span) => [span.start, span.end]),
        ...divRuns(text),
        ...scanVerse(text, { checkWorks: false })
            .blocks.filter((poem) => hasRunKey(poem.attributes))
            .map((poem) => [poem.from, poem.to]),
    ];
    // A name inside another name is written with the outer one's text.
    const outer = names.filter(
        (span) => !names.some((other) => other.start < span.start && span.end <= other.end),
    );
    const edits = [];
    for (const span of outer) {
        if (runs.some(([from, to]) => from < span.start && span.end <= to)) continue;
        const from = span.start + 1;
        const content = text.slice(from, span.contentEnd);
        // A run inside the name reads its own notation.
        const inner = runs.filter(([start, end]) => span.start < start && end <= span.end);
        const written = content.replace(ORDINAL, (notation, digits, offset) =>
            inner.some(([start, end]) => start <= from + offset && from + offset < end) ? notation
            :   (romanNumeral(Number(digits)) ?? notation),
        );
        if (written !== content) edits.push({ from, to: span.contentEnd, written });
    }
    let out = text;
    for (const edit of edits.sort((a, b) => b.from - a.from))
        out = out.slice(0, edit.from) + edit.written + out.slice(edit.to);
    return out;
}
