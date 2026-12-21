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

/** Language-aware conversion over plain JSON lexicons, usable in browsers and Node. */
import {
    encodePieces,
    encodeText,
    decodeText,
    EncodingError,
    validateSource,
    markerFree,
} from "./encoding.mjs";
import { STANDARD_CONTROLS } from "./encoding-standard.mjs";
import { writingsOf } from "./language-writings.mjs";
import { foldWord } from "./word-forms.mjs";
import { WORD } from "./word-pattern.mjs";
import { romanInput } from "./roman-run.mjs";
import { resolveSelections, lexicalDerivedForms, scopedSelections } from "./lexical-selection.mjs";

const OPEN = "\u{E0112}",
    CLOSE = "\u{E0113}",
    ESCAPE = "\u{E0115}";
const MARKS = /[\u{E0100}-\u{E01EF}]/u;
const stripMarks = (text) => text.replace(/[\u{E0100}-\u{E01EF}]/gu, "");
const list = (value) => (Array.isArray(value) ? value : []);
const letter = /\p{L}/u;
const cp = (text, at) => String.fromCodePoint(text.codePointAt(at));
const lexical = (text) => /^[\p{L}\p{M}\p{N}’'–-]+$/u.test(text);
function finding(rule, text, offset, message) {
    return {
        rule,
        severity: "error",
        offset,
        line: text.slice(0, offset).split("\n").length,
        column: [...text.slice(text.lastIndexOf("\n", offset - 1) + 1, offset)].length + 1,
        message,
    };
}
function optionsFor(enc, options) {
    return { ...options, font: options.font ?? enc.fonts[0] };
}
/** The rows' pieces for a span, or `undefined` where the rows cannot write it. */
function rowPieces(enc, text, options, start, end) {
    try {
        return encodePieces(enc, text, {
            font: options.font,
            verse: options.verse,
            marks: options.marks,
            start,
            end,
        });
    } catch (error) {
        if (!(error instanceof EncodingError)) throw error;
        return undefined;
    }
}
/** The capital markers a word's leading capitals need, or undefined when its capitals are not a prefix. */
function capitalMarkers(word) {
    const letters = [...word].filter((char) => /\p{L}/u.test(char));
    const isUpper = (char) => char !== char.toLowerCase();
    const leading = letters.findIndex((char) => !isUpper(char));
    const count = leading < 0 ? letters.length : leading;
    return letters.slice(count).some(isUpper) ? undefined : STANDARD_CONTROLS.capital.repeat(count);
}
function initialCapital(word) {
    const first = cp(word, 0);
    return first.toUpperCase() + word.slice(first.length);
}
function capitalWriting(enc, word, native, font) {
    const first = (source) => {
        try {
            return encodePieces(enc, source, { font })[0];
        } catch (error) {
            if (!(error instanceof EncodingError) || !(error.offset > 0)) return undefined;
            try {
                return encodePieces(enc, source, { font, end: error.offset })[0];
            } catch {
                return undefined;
            }
        }
    };
    const lower = first(word.toLowerCase()),
        upper = first(word);
    return (
            lower && upper && lower.from.length === upper.from.length && native.startsWith(lower.to)
        ) ?
            upper.to + native.slice(lower.to.length)
        :   undefined;
}
/** Each lexicon's forms, found once; a lexicon is not modified once it is converted with. */
const formsOf = new WeakMap();
function entryForms(lexicon) {
    if (!lexicon) return findEntryForms(lexicon);
    if (!formsOf.has(lexicon)) formsOf.set(lexicon, findEntryForms(lexicon));
    return formsOf.get(lexicon);
}
function findEntryForms(lexicon) {
    const data = lexicon?.data ?? {};
    const derived = new Map();
    for (const entry of lexicalDerivedForms(data)) {
        if (!derived.has(entry.word)) derived.set(entry.word, []);
        derived.get(entry.word).push(entry);
    }
    // Authored word order decides recovery ties. Each citation precedes its
    // own variants and derived forms, before the next word's citation.
    const words = list(data.words).filter((word) => typeof word?.form === "string");
    return [
        ...words.flatMap((word) => {
            const seen = new Set();
            const seenComponents = new Set();
            const forms = [];
            for (const form of [
                word.form,
                ...list(word.variants),
                ...(derived.get(word) ?? []).map((entry) => entry.form),
            ]) {
                if (typeof form !== "string" || !form || seen.has(form)) continue;
                seen.add(form);
                forms.push({ form, word });
                const parts = [...form.matchAll(WORD)].map(([part]) => part);
                if (parts.length > 1)
                    for (const part of parts) {
                        if (seenComponents.has(part)) continue;
                        seenComponents.add(part);
                        // Components establish recovery and known-word membership,
                        // not ownership of their expression's native spelling.
                        forms.push({ form: part, component: true });
                    }
            }
            return forms;
        }),
        ...list(data.register)
            .filter((row) => typeof row?.name === "string" && row.tongue !== "translation")
            .flatMap((row) => {
                const canonical = foldWord(row.name);
                const forms = [...new Set([row.name, canonical])].map((form) => ({
                    form,
                    name: true,
                    canonical,
                }));
                if ([...row.name.matchAll(WORD)].length > 1)
                    for (const [part] of row.name.matchAll(WORD))
                        for (const form of new Set([part, foldWord(part)]))
                            forms.push({ form, name: false, namePart: true });
                return forms;
            }),
    ];
}

/** Each lexicon's phrases of more than one word, with the patterns that find them. */
const phrasesFound = new WeakMap();
function phrasesOf(lexicon) {
    if (!phrasesFound.has(lexicon))
        phrasesFound.set(
            lexicon,
            entryForms(lexicon)
                .map((entry) => entry.form)
                .filter((form) => [...form.matchAll(WORD)].length > 1)
                .map((form) => ({
                    form,
                    spaces: form.match(/[\p{Zs}\u0009-\u000D]+/gu) ?? [],
                    pattern: new RegExp(
                        form
                            .split(/[\p{Zs}\u0009-\u000D]+/u)
                            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
                            .join("[\\p{Zs}\\u0009-\\u000D]+"),
                        "iuy",
                    ),
                })),
        );
    return phrasesFound.get(lexicon);
}

/** Each lexicon's words' forms and variants, as written. */
const statedFound = new WeakMap();
function statedForms(lexicon) {
    if (!statedFound.has(lexicon)) {
        const forms = new Set();
        for (const entry of list(lexicon.data.words)) {
            forms.add(entry.form);
            for (const variant of list(entry.variants)) forms.add(variant);
        }
        statedFound.set(lexicon, forms);
    }
    return statedFound.get(lexicon);
}

function literalEnd(text, at) {
    let cursor = at + OPEN.length;
    while (cursor < text.length) {
        if (text.startsWith(ESCAPE, cursor)) {
            cursor +=
                ESCAPE.length +
                (cursor + ESCAPE.length < text.length ?
                    cp(text, cursor + ESCAPE.length).length
                :   0);
            continue;
        }
        if (text.startsWith(CLOSE, cursor)) return cursor + CLOSE.length;
        cursor += cp(text, cursor).length;
    }
    return text.length;
}

/**
 * Encode sound choices directly, or logographs through registered native writings.
 * @param {ReturnType<import("./encoding.mjs").compileEncoding>} enc
 * @param {string} text
 * @param {{font?:string,verse?:boolean,lexicon?:{language:string,data:Record<string,any>}, selections?: import("./lexical-selection.mjs").LexicalSelection[]}} [options]
 * @returns {{text:string,pieces:object[],findings:object[]}}
 */
export function encodeWithLanguage(enc, text, options = {}) {
    if (options.selections !== undefined) return encodeProjected(enc, text, options);
    const projection = romanInput(text);
    if (!projection.selections.length) return encodeProjected(enc, text, options);
    projection.selections = scopedSelections(projection, {
        lang: options.lexicon?.language ?? enc.language,
        enc: enc.name,
        font: options.font ?? enc.fonts[0],
    });
    const result = encodeProjected(enc, projection.text, {
        ...options,
        selections: projection.selections,
    });
    if (!projection.selections.length) return result;
    return {
        ...result,
        findings: result.findings.map((problem) =>
            finding(
                problem.rule,
                text,
                problem.sourceOffset ?? projection.offsets[problem.offset] ?? text.length,
                problem.message,
            ),
        ),
    };
}

/** Convert logical text with explicit selection ranges; piece offsets stay logical. */
function encodeProjected(enc, text, options) {
    options = optionsFor(enc, options);
    const writing = writingsOf(options.lexicon?.data, enc.name, options.font);
    const selected = resolveSelections(text, options.selections ?? [], writing);
    const selectionProblems = selected
        .filter((entry) => entry.message)
        .map(({ selection, message }) => ({
            ...finding("encoding.selection-invalid", text, selection.from, message),
            sourceOffset: selection.sourceOffset,
        }));
    if (selectionProblems.length) return { text: "", pieces: [], findings: selectionProblems };
    if (enc.sound) {
        try {
            const pieces = encodePieces(enc, text, options);
            return { text: pieces.map((piece) => piece.to).join(""), pieces, findings: [] };
        } catch (error) {
            if (!(error instanceof EncodingError)) throw error;
            return {
                text: "",
                pieces: [],
                findings: [
                    finding(
                        error.rule ?? "encoding.source-unencodable",
                        text,
                        error.offset ?? 0,
                        error.message,
                    ),
                ],
            };
        }
    }

    const findings = [],
        pieces = [];
    // Codes-only lexicons supply native words; encodePieces checks the remaining spans.
    if (enc.template && (!options.lexicon || [...enc.accepted].some((char) => letter.test(char)))) {
        try {
            validateSource(enc, text, { font: options.font, marks: options.marks });
        } catch (error) {
            if (!(error instanceof EncodingError)) throw error;
            return {
                text: "",
                pieces,
                findings: [
                    finding(
                        error.rule ?? "encoding.source-unencodable",
                        text,
                        error.offset ?? 0,
                        error.message,
                    ),
                ],
            };
        }
    }
    const phrases = options.lexicon ? phrasesOf(options.lexicon) : [];
    let at = 0;
    const appendRows = (from, to) => {
        let cursor = from;
        while (cursor < to) {
            try {
                pieces.push(
                    ...encodePieces(enc, text, {
                        font: options.font,
                        verse: options.verse,
                        marks: options.marks,
                        start: cursor,
                        end: to,
                    }),
                );
                return;
            } catch (error) {
                if (!(error instanceof EncodingError)) throw error;
                const offset = error.offset ?? cursor;
                findings.push(
                    finding(
                        error.rule ?? "encoding.source-unencodable",
                        text,
                        offset,
                        error.message,
                    ),
                );
                if (offset > cursor) {
                    try {
                        pieces.push(
                            ...encodePieces(enc, text, {
                                font: options.font,
                                verse: options.verse,
                                marks: options.marks,
                                start: cursor,
                                end: offset,
                            }),
                        );
                    } catch {
                        /* An invalid literal is refused as one span. */
                    }
                }
                const open = text.lastIndexOf("⟦", offset),
                    close = text.lastIndexOf("⟧", offset);
                if (open > close) {
                    const end = text.indexOf("⟧", offset);
                    cursor = end < 0 ? to : end + 1;
                } else cursor = offset + (offset < text.length ? cp(text, offset).length : 1);
            }
        }
    };
    for (const match of text.matchAll(WORD)) {
        const start = match.index;
        if (start < at) continue;
        // The digits of an ordinal belong to the notation, not to a word.
        if (options.marks && text[start - 1] === "#" && /^[0-9]/.test(match[0])) continue;
        // Literal contents belong to the encoding's codes, not to a language lexicon.
        const open = text.lastIndexOf("⟦", start),
            close = text.lastIndexOf("⟧", start);
        if (open > close) continue;
        // The authored longest phrase wins before individual word overrides.
        // Match only complete words, and leave literal payloads to the codes.
        const selection = selected.find((entry) => entry.selection.from === start);
        let phrase;
        for (const candidate of selection ? [] : phrases) {
            candidate.pattern.lastIndex = start;
            const found = candidate.pattern.exec(text)?.[0];
            if (
                !found ||
                found.includes("⟦") ||
                found.includes("⟧") ||
                selected.some(
                    (entry) =>
                        entry.selection.from < start + found.length && entry.selection.to > start,
                ) ||
                /[\p{L}\p{M}\p{N}’'–-]/u.test(text[start + found.length] ?? "")
            )
                continue;
            let space = 0;
            const lookup = found.replace(
                /[\p{Zs}\u0009-\u000D]+/gu,
                () => candidate.spaces[space++],
            );
            const own = writing.word(lookup);
            if (!("text" in own) && !("ambiguous" in own)) continue;
            if (!phrase || found.length > phrase.text.length) phrase = { text: found, lookup, own };
        }
        if (selection) match[0] = text.slice(start, selection.selection.to);
        else if (phrase) match[0] = phrase.text;
        const lookup = phrase?.lookup ?? match[0];
        const own = selection?.writing ?? phrase?.own ?? writing.word(lookup);
        if (selection && !("text" in own)) {
            appendRows(at, start);
            // A selected entry with no native or built writing is written by
            // the rows, as an unselected word is, where the encoding writes letters.
            const rows =
                "missing" in own && [...enc.accepted].some((char) => letter.test(char)) ?
                    rowPieces(enc, text, options, start, selection.selection.to)
                :   undefined;
            if (rows) {
                pieces.push(...rows);
                at = selection.selection.to;
                continue;
            }
            findings.push({
                ...finding(
                    "encoding.selection-unwritten",
                    text,
                    start,
                    `sense=${selection.selection.sense} has no writing for \`${match[0]}\` under \`${enc.name}\``,
                ),
                sourceOffset: selection.selection.sourceOffset,
            });
            at = selection.selection.to;
            continue;
        }
        if (own && "ambiguous" in own) {
            appendRows(at, start);
            findings.push(
                finding(
                    "encoding.word-ambiguous",
                    text,
                    start,
                    `\`${match[0]}\` has ambiguous writings in the \`${options.lexicon.language}\` lexicon: ${own.ambiguous.glosses.join("; ")}`,
                ),
            );
            at = start + match[0].length;
        } else if (own && "text" in own) {
            appendRows(at, start);
            let native = own.text;
            const exact =
                own.selected ?
                    [own.selected.form, ...list(own.selected.variants)].some(
                        (form) => form.normalize("NFC") === lookup.normalize("NFC"),
                    )
                :   statedForms(options.lexicon).has(lookup);
            if (!exact && match[0] !== match[0].toLowerCase()) {
                const capital =
                    match[0] === initialCapital(match[0].toLowerCase()) ?
                        capitalWriting(enc, match[0], native, options.font)
                    :   undefined;
                const marked =
                    options.marks && markerFree(enc, "capital") ?
                        capitalMarkers(match[0])
                    :   undefined;
                if (capital === undefined && marked !== undefined) native = marked + native;
                else if (capital === undefined) {
                    findings.push(
                        finding(
                            "encoding.capital-unwritable",
                            text,
                            start,
                            `The encoding cannot capitalize the native writing of \`${match[0].toLowerCase()}\`; author \`${match[0]}\` with its own native entry`,
                        ),
                    );
                    at = start + match[0].length;
                    continue;
                } else native = capital;
            }
            pieces.push({
                from: match[0],
                to: native,
                start,
                end: start + match[0].length,
                row: null,
                native: true,
                source: own.source,
            });
            at = start + match[0].length;
        } else if (letter.test(match[0]) && ![...enc.accepted].some((char) => letter.test(char))) {
            appendRows(at, start);
            findings.push(
                finding(
                    "encoding.word-unwritten",
                    text,
                    start,
                    `\`${match[0]}\` has no writing in the \`${options.lexicon?.language ?? "unspecified language"}\` lexicon for \`${enc.name}\`; write it from the lexicon or as ⟦codage⟧`,
                ),
            );
            at = start + match[0].length;
        }
    }
    appendRows(at, text.length);
    return { text: findings.length ? "" : pieces.map((p) => p.to).join(""), pieces, findings };
}

/**
 * Decode sound choices directly or list registered logographic readings.
 * @param {ReturnType<import("./encoding.mjs").compileEncoding>} enc
 * @param {string} text
 * @param {{font?:string,lexicon?:{language:string,data:Record<string,any>}}} [options]
 * @returns {{text:string,findings:object[]}}
 */
export function decodeWithLanguage(enc, text, options = {}) {
    options = optionsFor(enc, options);
    if (enc.sound || !options.lexicon) {
        try {
            return { text: decodeText(enc, text, options), findings: [] };
        } catch (error) {
            if (!(error instanceof EncodingError)) throw error;
            return {
                text: "",
                findings: [
                    finding("encoding.writing-undecodable", text, error.offset ?? 0, error.message),
                ],
            };
        }
    }
    const findings = [],
        forms = entryForms(options.lexicon),
        writing = writingsOf(options.lexicon.data, enc.name, options.font);
    const own = [];
    const skeletons = new Map();
    const knownForms = new Set(
        forms.filter((entry) => !entry.name).map((entry) => foldWord(entry.form)),
    );
    for (const entry of forms) {
        const native =
            entry.name || entry.component ? undefined : writing.word(entry.form, entry.word?.sense);
        // Keep authored senses in order; entry-specific native texts can share a spelling.
        // Derived forms instead use their composed stem and ending writing above.
        const authored =
            entry.form === entry.word?.form || list(entry.word?.variants).includes(entry.form);
        const explicit =
            authored ?
                list(entry.word?.native).filter(
                    (n) => n.enc === enc.name && (!n.font || n.font === options.font),
                )
            :   [];
        const chosen =
            explicit.find((n) => n.font === options.font) ?? explicit.find((n) => !n.font);
        if (!(native && "selectionError" in native) && (chosen || (native && "text" in native))) {
            const target = chosen?.text ?? native.text;
            own.push({
                text: target,
                form: entry.word?.sense !== undefined && authored ? entry.word.form : entry.form,
                name: entry.name,
                sense: entry.word?.sense,
            });
            if (entry.form === entry.form.toLowerCase()) {
                const title = initialCapital(entry.form),
                    capital = capitalWriting(enc, title, target, options.font);
                if (capital !== undefined && capital !== target)
                    own.push({ text: capital, form: title, sense: entry.word?.sense });
            }
        }
        if (entry.name) {
            const encoded = encodeWithLanguage(enc, entry.form, options);
            if (!encoded.findings.length) {
                const target = stripMarks(encoded.text);
                if (target)
                    own.push({ text: target, form: entry.canonical, name: true, recovery: true });
            }
        }
        try {
            const skeleton = decodeText(
                enc,
                stripMarks(encodeText(enc, entry.form, options)),
                options,
            );
            if (skeleton && !skeletons.has(skeleton)) skeletons.set(skeleton, entry);
        } catch (error) {
            if (!(error instanceof EncodingError)) throw error;
        }
    }
    own.sort((a, b) => [...b.text].length - [...a.text].length);
    const nativeReadings = new Map();
    for (const entry of own) {
        if (!entry.text) continue;
        const first = cp(entry.text, 0);
        if (!nativeReadings.has(first)) nativeReadings.set(first, []);
        nativeReadings.get(first).push(entry);
    }
    const reader = enc.faces.get(options.font)?.readings ?? enc.shared.readings;
    const noLetters = ![...enc.accepted].some((char) => letter.test(char));
    let out = "",
        at = 0,
        named = false;
    function plain(raw, offset) {
        try {
            return decodeText(enc, raw, options);
        } catch (error) {
            if (!(error instanceof EncodingError)) throw error;
            findings.push(
                finding(
                    "encoding.writing-undecodable",
                    text,
                    offset + (error.offset ?? 0),
                    error.message,
                ),
            );
            return "";
        }
    }
    const rowAt = (offset) =>
        (reader.get(cp(text, offset)) ?? []).find((row) => text.startsWith(row.to, offset));
    // A script without word spaces ends a stretch of mapped letters where the
    // next lexical word begins, and a lexical word needs no letter boundary.
    const unspaced = !enc.separator;
    const wordEnd = (from, beforeNative = false) => {
        let cursor = from;
        while (cursor < text.length && !text.startsWith(OPEN, cursor)) {
            const row = rowAt(cursor);
            if (row && !lexical(row.from)) break;
            if (beforeNative && cursor > from && nativeAt(cursor)) break;
            cursor += row?.to.length ?? cp(text, cursor).length;
        }
        return cursor;
    };
    const nativeAt = (offset) =>
        (nativeReadings.get(cp(text, offset)) ?? []).find((entry) => {
            if (!entry.text || !text.startsWith(entry.text, offset)) return false;
            if (noLetters || unspaced) return true;
            // A shorter native spelling must not consume a prefix of a complete
            // alphabetic word. A native writing may itself cross spaces or marks.
            const end = offset + entry.text.length;
            return end === wordEnd(end);
        });
    let previousWord = false;
    // A script without word spaces writes none, so the spaces of the Roman
    // text come back from what each piece is: words, literals and closing
    // marks end a piece that a following word, literal or opening mark follows.
    const OPENING = new Set(["{", "«", "‹"]);
    const SPANNING = new Set(["—", "/"]);
    let last = "none",
        lastMark = "",
        boundary = false;
    const join = (kind, mark = "") => {
        // Two verse slashes in a row are the stanza mark and stay together.
        const stanza = mark === "/" && lastMark === "/" && !boundary;
        lastMark = mark;
        if (stanza) {
            last = kind;
            return;
        }
        const ends = last === "word" || last === "close" || last === "span";
        const begins = kind === "word" || kind === "open" || kind === "span";
        if (
            (ends && begins) ||
            (boundary && last !== "none" && last !== "open" && kind !== "close")
        )
            out += " ";
        boundary = false;
        last = kind;
    };
    const appendWord = (roman) => {
        if (unspaced) join("word");
        else if (noLetters && previousWord) out += " ";
        out += roman;
        previousWord = true;
    };
    const readingOf = (entry) =>
        entry.sense === undefined ? entry.form : `[${entry.form}]{sense=${entry.sense}}`;
    // A marker applies to the first letters, or digits, written after it.
    const marked = [];
    while (at < text.length) {
        const marker = ["capital", "ordinal"]
            .filter((kind) => markerFree(enc, kind))
            .map((kind) => STANDARD_CONTROLS[kind])
            .find((control) => text.startsWith(control, at));
        if (marker) {
            marked.push({ at: out.length, ordinal: marker === STANDARD_CONTROLS.ordinal });
            at += marker.length;
            continue;
        }
        if (text.startsWith(OPEN, at)) {
            const end = literalEnd(text, at);
            const literal = plain(text.slice(at, end), at);
            if (unspaced && literal) appendWord(literal);
            else {
                out += literal;
                previousWord = false;
            }
            at = end;
            continue;
        }
        const native = nativeAt(at);
        if (native) {
            const aliases = own.filter((entry) => entry.text === native.text && !entry.recovery);
            const readings =
                enc.roundTrip === "none" || aliases.some((entry) => entry.sense !== undefined) ?
                    [
                        ...new Set([
                            ...aliases.map(readingOf),
                            ...(enc.roundTrip === "none" ? enc.shared.rows : [])
                                .filter((row) => row.to === native.text && lexical(row.from))
                                .map((row) => row.from),
                        ]),
                    ]
                :   [];
            appendWord(
                readings.length > 1 ? `[${readings.join(" | ")}]`
                : native.name && !named ? `{${native.form}}`
                : readingOf(native),
            );
            at += native.text.length;
            continue;
        }
        if (unspaced && /\s/u.test(cp(text, at))) {
            boundary = true;
            at += cp(text, at).length;
            continue;
        }
        const row = rowAt(at);
        if (row && !lexical(row.from)) {
            if (unspaced)
                join(
                    OPENING.has(row.from) ? "open"
                    : SPANNING.has(row.from) ? "span"
                    : "close",
                    row.from,
                );
            out += row.from;
            named =
                row.from === "{" ? true
                : row.from === "}" ? false
                : named;
            at += row.to.length;
            previousWord = false;
            continue;
        }
        const start = at;
        if (noLetters) {
            // An unknown stretch ends before the next known writing, so a
            // missing word cannot swallow the rest of a sign passage.
            at += row?.to.length ?? cp(text, at).length;
            while (at < text.length && !text.startsWith(OPEN, at) && !nativeAt(at)) {
                const following = rowAt(at);
                if (following && !lexical(following.from)) break;
                at += following?.to.length ?? cp(text, at).length;
            }
            const raw = text.slice(start, at);
            const roman = `⟦${[...raw].map((char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`).join(" ")}⟧`;
            appendWord(decodeText(enc, encodeText(enc, roman, options), options));
            findings.push(
                finding(
                    "encoding.signs-unknown",
                    text,
                    start,
                    `These signs are not a word of the \`${options.lexicon.language}\` lexicon`,
                ),
            );
            continue;
        }
        at = wordEnd(at, unspaced);
        const raw = text.slice(start, at);
        const decoded = plain(raw, start);
        if (unspaced && decoded) join("word");
        if (enc.roundTrip === "none" || MARKS.test(raw)) {
            out += decoded;
            continue;
        }
        const recovered = skeletons.get(decoded);
        if (recovered)
            out +=
                recovered.name && !named ? `{${recovered.canonical ?? recovered.form}}`
                : recovered.name ? (recovered.canonical ?? recovered.form)
                : recovered.form;
        else if (knownForms.has(foldWord(decoded))) out += decoded;
        else {
            out += decoded;
            findings.push(
                finding(
                    "encoding.word-not-in-lexicon",
                    text,
                    start,
                    `\`${decoded}\` is not in the \`${options.lexicon.language}\` lexicon`,
                ),
            );
        }
    }
    for (let index = marked.length - 1; index >= 0; index--) {
        const mark = marked[index];
        const chars = [...out.slice(mark.at)];
        const head = out.slice(0, mark.at);
        if (mark.ordinal) {
            const digit = chars.findIndex((char) => /[0-9]/.test(char));
            out =
                head +
                (digit < 0 ?
                    chars.join("")
                :   [...chars.slice(0, digit), "#", ...chars.slice(digit)].join(""));
            continue;
        }
        // Markers at one place capitalize successive letters.
        const same = marked.filter((other) => !other.ordinal && other.at === mark.at);
        if (same[0] !== mark) continue;
        let left = same.length;
        out =
            head +
            chars
                .map((char) =>
                    left > 0 && /\p{L}/u.test(char) ? (left--, char.toUpperCase()) : char,
                )
                .join("");
    }
    return { text: out, findings };
}
