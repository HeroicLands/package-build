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

/** Browser-safe adapters for the shared span attribute grammar. @module */
import { parseExtensionAttributes } from "./extension-attributes.mjs";
import { derivedForms, foldWord } from "./word-forms.mjs";
import { WORD } from "./word-pattern.mjs";

/**
 * @typedef {object} LexicalSelection
 * @property {number} from - First logical UTF-16 unit of the lexical form.
 * @property {number} to - Offset past the lexical form.
 * @property {string} sense - Declared entry marker.
 * @property {number} sourceOffset - Authored marker value's first UTF-16 unit.
 * @property {number} sourceEnd - Offset past the authored marker value.
 * @property {string} [problem] - Invalid span structure or attribute grammar.
 */

/**
 * Scan bracket spans in raw conversion input. The shared attribute parser owns
 * quoting, duplicate keys and values; literal codage is opaque.
 * @param {string} source
 * @returns {import("./roman-run.mjs").RomanSpan[]}
 */
export function selectionSpans(source) {
    const spans = [],
        stack = [];
    for (let at = 0; at < source.length; at++) {
        if (source[at] === "\\") {
            at++;
            continue;
        }
        if (source[at] === "⟦") {
            const close = source.indexOf("⟧", at + 1);
            at = close < 0 ? source.length : close;
            continue;
        }
        if (source[at] === "[") stack.push(at);
        if (source[at] !== "]" || !stack.length) continue;
        const start = stack.pop(),
            contentEnd = at;
        if (source[at + 1] !== "{") continue;
        let close = at + 2,
            quoted = false;
        for (; close < source.length; close++) {
            if (source[close] === "\\") {
                close++;
                continue;
            }
            if (source[close] === '"') quoted = !quoted;
            if (source[close] === "}" && !quoted) break;
        }
        const parsed = parseExtensionAttributes(source.slice(at + 2, close), { positions: true });
        const attrs = Object.entries(parsed.values);
        if (parsed.classes.length) attrs.push(["class", parsed.classes.join(" ")]);
        const end = Math.min(source.length, close + 1);
        spans.push({
            start,
            end,
            contentEnd,
            attrs,
            problems: parsed.problems,
            attributePositions: Object.fromEntries(
                Object.entries(parsed.positions).map(([key, positions]) => [
                    key,
                    {
                        value: {
                            start: contentEnd + 2 + positions.value.start,
                            end: contentEnd + 2 + positions.value.end,
                        },
                    },
                ]),
            ),
        });
        at = end - 1;
    }
    return spans;
}

/**
 * Attach author origins and structural refusals to projected selection ranges.
 * @param {string} source
 * @param {import("./roman-run.mjs").ProjectedSpan[]} spans
 * @param {string} [text] - Logical text, including presentation name braces.
 * @returns {LexicalSelection[]}
 */
export function projectedSelections(source, spans, text = "") {
    const selected = spans.filter(
        (span) => span.included && span.source.attrs?.some(([key]) => key === "sense"),
    );
    return selected.map((span) => {
        const start = span.source.contentEnd + 2;
        const closed = source[span.source.end - 1] === "}";
        const parsed = parseExtensionAttributes(
            source.slice(start, span.source.end - (closed ? 1 : 0)),
            { positions: true },
        );
        const value = parsed.positions.sense?.value;
        const children = spans.filter(
            (child) =>
                child !== span &&
                child.source.start > span.source.start &&
                child.source.end < span.source.end,
        );
        const problems = [...parsed.problems];
        if (!closed) problems.push("sense attributes need closing braces");
        if (
            children.some(
                (child) =>
                    !child.included ||
                    child.source.attrs?.some(([key]) => ["lang", "enc", "font"].includes(key)),
            )
        )
            problems.push("sense selection cannot contain a separate language or encoding run");
        if (
            selected.some(
                (child) =>
                    child !== span &&
                    child.source.start < span.source.end &&
                    child.source.end > span.source.start,
            )
        )
            problems.push("sense selections cannot nest or overlap");
        if (/[\r\n]/.test(source.slice(span.source.start + 1, span.source.contentEnd)))
            problems.push("sense selection cannot cross a line break");
        let from = span.contentFrom,
            to = span.contentTo;
        while (text[from] === "{" && text[to - 1] === "}") {
            from++;
            to--;
        }
        return {
            from,
            to,
            sense: parsed.values.sense ?? "",
            sourceOffset:
                span.source.attributePositions?.sense?.value.start ?? start + (value?.start ?? 0),
            sourceEnd:
                span.source.attributePositions?.sense?.value.end ?? start + (value?.end ?? 0),
            ...(problems.length ? { problem: problems.join("; ") } : {}),
        };
    });
}

/**
 * @typedef {object} SelectionContext
 * @property {string} [lang] - Configured language key.
 * @property {string} [tag] - That language's BCP 47 tag.
 * @property {string} [enc] - Authoritative encoding choice; omission means Roman.
 * @property {string} [font] - Authoritative face, when selected.
 */

/**
 * Retain grammar refusals and check scopes enclosing each selected lexical span.
 * Descendant run choices remain separate runs; a selector cannot encompass one.
 * @param {{selections: LexicalSelection[], spans: import("./roman-run.mjs").ProjectedSpan[]}} projection
 * @param {SelectionContext} context
 * @returns {LexicalSelection[]} Copies carrying the first located refusal.
 */
export function scopedSelections(projection, context) {
    return projection.selections.map((selection) => {
        const candidates = projection.spans.filter((span) =>
            span.source.attrs?.some(([key]) => key === "sense"),
        );
        const origin =
            candidates.find(
                (span) =>
                    span.source.attributePositions?.sense?.value.start === selection.sourceOffset,
            ) ??
            candidates
                .filter(
                    (span) => span.contentFrom <= selection.from && span.contentTo >= selection.to,
                )
                .sort((a, b) => a.source.end - a.source.start - (b.source.end - b.source.start))[0];
        if (!origin) return selection;
        let problem = selection.problem;
        const scopes = projection.spans.filter(
            (span) =>
                (span.source.start <= origin.source.start &&
                    span.source.end >= origin.source.end) ||
                (span.source.start >= origin.source.start && span.source.end <= origin.source.end),
        );
        for (const span of scopes) {
            if (span.source.problems?.length) problem ??= span.source.problems.join("; ");
            const descendant = span.source.start > origin.source.start;
            if (
                descendant &&
                (!span.included ||
                    span.source.attrs?.some(([key]) => ["lang", "enc", "font"].includes(key)))
            )
                problem ??= "sense selection cannot contain a separate language or encoding run";
            if (descendant) continue;
            for (const [key, value] of span.source.attrs ?? []) {
                if (!["lang", "enc", "font"].includes(key)) continue;
                const expected =
                    key === "lang" ? context.lang
                    : key === "enc" ? (context.enc ?? "default")
                    : context.font;
                const sameTag =
                    key === "lang" &&
                    context.tag !== undefined &&
                    value.toLowerCase() === context.tag.toLowerCase();
                const sameEncoding =
                    key === "enc" && expected !== undefined && expected.endsWith(`-${value}`);
                if (value !== expected && !sameTag && !sameEncoding)
                    problem ??= "sense selection contains a different language or encoding choice";
            }
        }
        return problem ? { ...selection, problem } : selection;
    });
}

/**
 * Validate one complete lexical unit and select its actual entry through the
 * same staged resolver used for native writing and accentual word classes.
 * @param {string} text - Logical Roman text.
 * @param {LexicalSelection[]} selections
 * @param {ReturnType<import("./language-writings.mjs").writingsOf>} writings
 * @returns {Array<{selection: LexicalSelection, writing?: import("./language-writings.mjs").Writing, message?: string}>}
 */
export function resolveSelections(text, selections, writings) {
    const wordUnit = /[\p{L}\p{M}\p{N}’'–-]/u;
    return selections.map((selection) => {
        const { from, to, sense } = selection;
        let message = selection.problem;
        if (typeof sense !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sense))
            message ??= "sense needs a nonempty lowercase identifier";
        if (text.lastIndexOf("⟦", from) > text.lastIndexOf("⟧", from))
            message ??= "sense selection cannot select literal codage";
        const form = text.slice(from, to);
        const units = [...form.matchAll(WORD)];
        if (
            !Number.isInteger(from) ||
            !Number.isInteger(to) ||
            from < 0 ||
            to > text.length ||
            to <= from ||
            !units.length ||
            units[0].index !== 0 ||
            units.at(-1).index + units.at(-1)[0].length !== form.length ||
            units.some(
                (unit, index) =>
                    index &&
                    !/^[ \t]+$/.test(
                        form.slice(units[index - 1].index + units[index - 1][0].length, unit.index),
                    ),
            ) ||
            /[\r\n⟦⟧]/u.test(form) ||
            wordUnit.test(text[from - 1] ?? "") ||
            wordUnit.test(text[to] ?? "")
        )
            message ??= "sense selection must cover one complete lexical form";
        if (selections.some((other) => other !== selection && other.from < to && other.to > from))
            message ??= "sense selections cannot nest or overlap";
        if (message)
            return {
                selection,
                message: message.includes("sense") ? message : `sense: ${message}`,
            };
        const writing = writings.word(form, sense);
        if ("selectionError" in writing) return { selection, message: writing.selectionError };
        return { selection, writing };
    });
}

/**
 * Unmarked derived spellings keep their first entry; declared senses retain each contributor.
 * @param {Record<string, any>|undefined} data
 * @returns {import("./word-forms.mjs").DerivedForm[]}
 */
export function lexicalDerivedForms(data) {
    const words = Array.isArray(data?.words) ? data.words : [];
    const stated = new Set(
        words.filter((word) => typeof word?.form === "string").map((word) => foldWord(word.form)),
    );
    const shared = derivedForms(data);
    if (!words.some((word) => typeof word?.sense === "string")) return shared;
    const byWord = new Map();
    for (const entry of shared) {
        if (!byWord.has(entry.word)) byWord.set(entry.word, []);
        byWord.get(entry.word).push(entry);
    }
    return words.flatMap((word) =>
        typeof word?.sense === "string" ?
            derivedForms({ ...data, words: [word] }).filter(
                ({ form }) => !stated.has(foldWord(form)),
            )
        :   (byWord.get(word) ?? []),
    );
}

/**
 * Matched emphasis delimiters in raw selection input. Bracket presentation is
 * opaque at each surrounding level, and literal codage contributes no markup.
 * @param {string} source
 * @param {import("./roman-run.mjs").RomanSpan[]} spans
 * @returns {Array<[number, number]>} Authored presentation ranges.
 */
export function selectionEmphasis(source, spans) {
    const excluded = [];
    const levels = [{ start: -1, contentEnd: source.length }, ...spans];
    for (const level of levels) {
        const stack = [];
        for (let at = level.start + 1; at < level.contentEnd;) {
            const child = spans.find((span) => span !== level && span.start === at);
            if (child) {
                at = child.end;
                continue;
            }
            if (source[at] === "\\") {
                at += 2;
                continue;
            }
            if (source[at] === "⟦") {
                const end = source.indexOf("⟧", at);
                at = end < 0 ? level.contentEnd : end + 1;
                continue;
            }
            if (!/[*_]/.test(source[at])) {
                at++;
                continue;
            }
            const start = at,
                char = source[at];
            while (source[at] === char && at < level.contentEnd) at++;
            const before = source[start - 1] ?? " ",
                after = source[at] ?? " ";
            const space = (value) => /\s/u.test(value);
            const punctuation = (value) => /[\p{P}\p{S}]/u.test(value);
            const left =
                !space(after) && (!punctuation(after) || space(before) || punctuation(before));
            const right =
                !space(before) && (!punctuation(before) || space(after) || punctuation(after));
            const opens = left && (char === "*" || !right || punctuation(before));
            const closes = right && (char === "*" || !left || punctuation(after));
            const length = at - start;
            const opener =
                closes ?
                    stack.findLastIndex(
                        (one) =>
                            one.char === char &&
                            one.length === length &&
                            (!(opens || one.closes) ||
                                length % 3 === 0 ||
                                (one.length + length) % 3 !== 0),
                    )
                :   -1;
            if (opener >= 0) {
                const one = stack[opener];
                excluded.push([one.start, one.start + length], [start, at]);
                stack.splice(opener);
            } else if (opens) stack.push({ start, length, char, closes });
        }
    }
    return excluded;
}
