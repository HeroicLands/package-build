/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Pure encoding-note compiler and script execution. No files or Node APIs are needed. */
import { soundAt, spellSounds } from "./encoding-sounds.mjs";
import { templateProgram } from "./encoding-template.mjs";
import { ORDINAL_UNWRITABLE_RULE, STANDARD_CONTROLS } from "./encoding-standard.mjs";
const OPEN = "⟦";
const CLOSE = "⟧";
const OPEN_MARK = "\u{E0112}";
const CLOSE_MARK = "\u{E0113}";
const ESCAPE_MARK = "\u{E0115}";
const WHITE = /^[\p{Zs}\u0009-\u000D]$/u;
const SPACE = /^\p{White_Space}$/u;
const LETTER = /^\p{L}$/u;
const WORD = /^[\p{L}\p{N}_]$/u;
const BOUNDARY = /^[\p{P}\p{S}]$/u;
const SLUG = /^[a-z0-9-]+$/;
const TOP_KEYS = new Set([
    "name",
    "kind",
    "fonts",
    "codes",
    "controls",
    "accepts",
    "separator",
    "vowels",
    "rows",
    "faces",
    "roundTrip",
    "groupCase",
    "verseMarks",
]);
/** Each verse mark and the structural control it precedes. */
const VERSE_MARKS = Object.freeze({ stanza: "verseStanza", canto: "verseCanto" });
const CONTROL_KEYS = new Set([
    "verseStanza",
    "verseCanto",
    "wordSeparator",
    "literalOpen",
    "literalClose",
    "literalEscape",
    "capital",
    "ordinal",
]);
const compiled = new WeakSet();
const templateReaders = new WeakMap();
const templateSources = new WeakMap();
const chars = (text) => [...text];
const length = (text) => chars(text).length;
const firstAt = (text, at) =>
    at < text.length ? String.fromCodePoint(text.codePointAt(at)) : undefined;
const previousAt = (text, at) => {
    const last = text.charCodeAt(at - 1);
    return (
            at > 1 &&
                last >= 0xdc00 &&
                last <= 0xdfff &&
                text.charCodeAt(at - 2) >= 0xd800 &&
                text.charCodeAt(at - 2) <= 0xdbff
        ) ?
            text.slice(at - 2, at)
        :   text.slice(at - 1, at);
};
function pointSlice(text, at, count) {
    let end = at;
    while (count-- > 0 && end < text.length) end += firstAt(text, end).length;
    return text.slice(at, end);
}
const scalar = (text) =>
    !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text);
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const wordy = (char) => char !== undefined && WORD.test(char);

/**
 * A schema fault or text refusal. Text offsets are UTF-16; columns count code points.
 */
export class EncodingError extends Error {
    /** @param {string} message @param {{text?: string, offset?: number, key?: string, rule?: string}} [details] */
    constructor(message, { text, offset = 0, key, rule } = {}) {
        super(message);
        this.name = "EncodingError";
        if (key !== undefined) this.key = key;
        if (rule !== undefined) this.rule = rule;
        if (text !== undefined) {
            this.offset = offset;
            this.line = text.slice(0, offset).split("\n").length;
            this.column = length(text.slice(text.lastIndexOf("\n", offset - 1) + 1, offset)) + 1;
        }
    }
}

function fault(key, message) {
    throw new EncodingError(message, { key });
}
function textError(text, offset, message) {
    throw new EncodingError(message, { text, offset });
}
function keys(value, allowed, at) {
    for (const key of Object.keys(value))
        if (!allowed.has(key))
            fault(
                at ? `${at}.${key}` : key,
                `Unknown key \`${key}\`; an encoding is self-contained`,
            );
}
function string(value, key, nonempty = false) {
    if (typeof value !== "string" || (nonempty && !value) || !scalar(value))
        fault(key, `\`${key}\` must be ${nonempty ? "a nonempty" : "a"} Unicode scalar string`);
}
function rows(value, key, vowels, allowEmpty) {
    if (!Array.isArray(value)) fault(key, `\`${key}\` must be a list of rows`);
    return value.map((value, order) => {
        const at = `${key}.${order}`;
        let from, to, after, before, position;
        if (Array.isArray(value)) {
            if (value.length !== 2) fault(at, "A row is two strings, [from, to]");
            [from, to] = value;
        } else if (object(value)) {
            keys(value, new Set(["from", "to", "after", "before", "at"]), at);
            ({ from, to, after, before, at: position } = value);
        } else fault(at, "A row is [from, to] or {from, to, after?, before?, at?}");
        string(from, `${at}.from`, true);
        string(to, `${at}.to`);
        if (from.includes(OPEN) || from.includes(CLOSE))
            fault(`${at}.from`, "Literal markers enclose codes and cannot be row sources");
        if (from !== " " && chars(from).some((c) => WHITE.test(c)))
            fault(`${at}.from`, "Whitespace is stated by separator");
        if (!to && !allowEmpty && from !== " ")
            fault(`${at}.to`, "An exact row must write a nonempty output");
        if (after !== undefined) {
            if (
                !["vowel", "consonant"].includes(after) &&
                (typeof after !== "string" ||
                    !LETTER.test(after) ||
                    after !== after.normalize("NFC"))
            )
                fault(`${at}.after`, "after is one NFC Unicode letter, vowel or consonant");
            if (["vowel", "consonant"].includes(after) && !vowels)
                fault(`${at}.after`, "after categories need vowels");
        }
        if (before !== undefined && !["vowel", "consonant"].includes(before))
            fault(`${at}.before`, "before is vowel or consonant");
        if (before && !vowels) fault(`${at}.before`, "before needs vowels");
        if (position !== undefined && !["start", "end", "line-start"].includes(position))
            fault(`${at}.at`, "at is start, end or line-start");
        return Object.freeze({ from, to, after, before, at: position, order, key: at });
    });
}
function indexRows(rows) {
    const index = new Map();
    for (const row of rows) {
        const first = chars(row.from)[0];
        if (!index.has(first)) index.set(first, []);
        index.get(first).push(row);
    }
    for (const group of index.values())
        group.sort(
            (a, b) =>
                length(b.from) - length(a.from) ||
                Number(Boolean(b.after || b.before || b.at)) -
                    Number(Boolean(a.after || a.before || a.at)) ||
                a.order - b.order,
        );
    return index;
}
function readings(rows) {
    const seen = new Set();
    const out = new Map();
    for (const row of rows) {
        if (!row.to || seen.has(row.to)) continue;
        seen.add(row.to);
        const first = chars(row.to)[0];
        if (!out.has(first)) out.set(first, []);
        out.get(first).push(row);
    }
    for (const group of out.values()) group.sort((a, b) => length(b.to) - length(a.to));
    return out;
}
function tier(rows, shared = [], prefix = []) {
    return { rows, index: indexRows(rows), readings: readings([...prefix, ...rows, ...shared]) };
}

/**
 * Validate and compile an encoding note with a separately resolved font code table.
 * @param {any} data Encoding-note data with mappings and executable rules.
 * @param {{codes?: Record<string,string>, name?: string, sounds?: any[]}} [options] Font codes, the language’s guide-subset sound inventory, and canonical note identity.
 */
export function compileEncoding(data, options = {}) {
    if (
        data?.language === "zxx" &&
        (Object.keys(data.mappings ?? {}).length || data.rules?.["contextual-mappings"]?.length)
    )
        fault("mappings", "A zxx encoding writes literal codage; mappings must be empty");
    if (
        data?.rules?.roundTrip !== "none" &&
        data?.language !== "zxx" &&
        options.sounds === undefined
    )
        fault(
            "options.sounds",
            "An exact sound encoding needs its language's data.sounds.letters inventory; supply options.sounds",
        );
    const program = templateProgram(data, options, fault);
    try {
        return compileRows(program.definition, program.metadata);
    } catch (error) {
        const row = error instanceof EncodingError && error.key?.match(/^rows\.(\d+)(?:\.|$)/u);
        if (row) error.key = program.rowKeys[Number(row[1])];
        throw error;
    }
}

/**
 * Compile the internal row program, including isolated execution conformance fixtures.
 * Application inputs go through compileEncoding's closed note schema.
 * @internal
 * @param {any} definition Fully resolved internal rows.
 * @param {Partial<ReturnType<typeof templateProgram>["metadata"]>} [metadata] Validated note metadata, supplied by the template compiler.
 */
export function compileRows(definition, metadata = {}) {
    if (!object(definition)) fault("", "An encoding must be an object");
    keys(definition, TOP_KEYS, "");
    const d = definition;
    if (typeof d.name !== "string" || !SLUG.test(d.name))
        fault("name", "name must be a lowercase slug");
    if (d.kind !== undefined && d.kind !== "encoding")
        fault("kind", "Only an encoding can encode text; codes belong inside its codes rows");
    if (!Array.isArray(d.fonts) || !d.fonts.length)
        fault("fonts", "fonts must name at least one face");
    for (const [i, font] of d.fonts.entries())
        if (
            typeof font !== "string" ||
            !SLUG.test(font) ||
            ["mono", "serif", "sans"].includes(font) ||
            d.fonts.indexOf(font) !== i
        )
            fault(`fonts.${i}`, "A face must be a unique font slug");
    if (!Array.isArray(d.accepts))
        fault("accepts", "accepts must be a list of characters or ranges");
    const accepted = new Set();
    for (const [i, item] of d.accepts.entries()) {
        string(item, `accepts.${i}`, true);
        const c = chars(item);
        if (c.length === 1) accepted.add(item);
        else if (c.length === 3 && c[1] === "-" && c[0].codePointAt(0) < c[2].codePointAt(0)) {
            for (let point = c[0].codePointAt(0); point <= c[2].codePointAt(0); point++) {
                if (point >= 0xd800 && point <= 0xdfff)
                    fault(`accepts.${i}`, "A range cannot contain surrogates");
                accepted.add(String.fromCodePoint(point));
            }
        } else
            fault(
                `accepts.${i}`,
                "An accepted item is one character or an ascending range such as a-z",
            );
    }
    string(d.separator, "separator");
    if (/[\t\n\r⟦⟧]/u.test(d.separator))
        fault("separator", "separator cannot contain a line break or literal marker");
    const vowels = d.vowels ?? "";
    string(vowels, "vowels");
    if (d.roundTrip !== undefined && !["exact", "none"].includes(d.roundTrip))
        fault("roundTrip", "roundTrip is exact or none");
    if (d.groupCase !== undefined && d.groupCase !== "initial")
        fault("groupCase", "groupCase is initial");
    const controls = d.controls ?? {};
    if (!object(controls)) fault("controls", "controls must be an object");
    keys(controls, CONTROL_KEYS, "controls");
    for (const [key, value] of Object.entries(controls)) string(value, `controls.${key}`, true);
    if (controls.literalOpen !== undefined && controls.literalOpen !== OPEN_MARK)
        fault("controls.literalOpen", "literalOpen must be U+E0112");
    if (controls.literalClose !== undefined && controls.literalClose !== CLOSE_MARK)
        fault("controls.literalClose", "literalClose must be U+E0113");
    if (controls.literalEscape !== undefined && controls.literalEscape !== ESCAPE_MARK)
        fault("controls.literalEscape", "literalEscape must be U+E0115");
    const verseMarks = d.verseMarks ?? {};
    if (!object(verseMarks)) fault("verseMarks", "verseMarks must be an object");
    keys(verseMarks, new Set(Object.keys(VERSE_MARKS)), "verseMarks");
    for (const [kind, value] of Object.entries(verseMarks)) {
        string(value, `verseMarks.${kind}`, true);
        if (!controls[VERSE_MARKS[kind]])
            fault(`verseMarks.${kind}`, `A ${kind} mark precedes controls.${VERSE_MARKS[kind]}`);
    }
    const sharedRows = rows(d.rows, "rows", vowels, d.roundTrip === "none");
    const codeRows = rows(d.codes ?? [], "codes", "", false);
    const separatorRow = { from: " ", to: d.separator, key: "separator" };
    const prefix = d.separator ? [separatorRow] : [];
    const controlRows = [];
    // A declared verse mark and its control form one boundary output. A run of
    // adjacent verse boundaries draws one mark, so a marked encoding also reads
    // a bare stanza control beside another boundary output, and a prose canto
    // line writes the bare canto control.
    if (controls.verseStanza) {
        controlRows.push({ from: "\n\n", to: (verseMarks.stanza ?? "") + controls.verseStanza });
        if (verseMarks.stanza)
            controlRows.push({ from: "\n\n", to: controls.verseStanza, beside: true });
    }
    if (controls.verseCanto) {
        controlRows.push({ from: "***\n", to: (verseMarks.canto ?? "") + controls.verseCanto });
        if (verseMarks.canto) controlRows.push({ from: "***\n", to: controls.verseCanto });
    }
    const shared = tier(sharedRows, [], [...prefix, ...controlRows]);
    const faces = new Map();
    if (d.faces !== undefined && !object(d.faces))
        fault("faces", "faces must map face slugs to rows");
    for (const [font, face] of Object.entries(d.faces ?? {})) {
        if (!d.fonts.includes(font)) fault(`faces.${font}`, "Face must be listed in fonts");
        if (!object(face)) fault(`faces.${font}`, "A face is {rows: [...]} ");
        keys(face, new Set(["rows"]), `faces.${font}`);
        faces.set(
            font,
            tier(
                rows(face.rows ?? [], `faces.${font}.rows`, vowels, d.roundTrip === "none"),
                sharedRows,
                [...prefix, ...controlRows],
            ),
        );
    }
    if (d.roundTrip !== "none") {
        for (const group of [
            sharedRows,
            ...[...faces.values()].map((face) => [...sharedRows, ...face.rows]),
        ]) {
            const outputs = new Map(prefix.map((row) => [row.to, row]));
            for (const row of group) {
                if (outputs.has(row.to) && outputs.get(row.to).from !== row.from)
                    fault(
                        row.key,
                        `Output duplicates ${outputs.get(row.to).key}; exact encodings need distinct outputs`,
                    );
                if (!outputs.has(row.to)) outputs.set(row.to, row);
            }
        }
    }
    const result = {
        name: d.name,
        fonts: Object.freeze([...d.fonts]),
        separator: d.separator,
        separatorRow,
        vowels: new Set(chars(vowels)),
        accepted,
        controls: Object.freeze({ ...controls }),
        verseMarks: Object.freeze({ ...verseMarks }),
        groupCase: d.groupCase,
        roundTrip: d.roundTrip ?? "exact",
        shared,
        faces,
        codes: tier(codeRows),
        ...metadata,
    };
    compiled.add(result);
    return Object.freeze(result);
}
/**
 * The native text a verse stanza or canto end writes when it draws its mark:
 * the encoding's declared verse mark, if any, followed by the structural
 * control. A stanza end that does not draw writes the bare control.
 * @param {ReturnType<typeof compileEncoding>} enc - Compiled encoding.
 * @param {"stanza"|"canto"} kind - The boundary.
 * @returns {string|undefined} Undefined when the encoding has no control for the boundary.
 */
export function verseEnd(enc, kind) {
    const control = enc.controls[VERSE_MARKS[kind]];
    return control === undefined ? undefined : (enc.verseMarks[kind] ?? "") + control;
}
/**
 * Whether a row may read native text from start to end: a bare stanza control
 * of a marked encoding reads only directly after a verse control or directly
 * before a verse boundary output, never alone between content.
 */
function reads(enc, row, text, start, end) {
    if (!row.beside) return true;
    const controls = [enc.controls.verseStanza, enc.controls.verseCanto].filter(Boolean);
    const outputs = [...controls, verseEnd(enc, "stanza"), verseEnd(enc, "canto")].filter(Boolean);
    return (
        controls.some(
            (control) =>
                start >= control.length && text.startsWith(control, start - control.length),
        ) || outputs.some((output) => text.startsWith(output, end))
    );
}
function tiers(enc, font) {
    if (!compiled.has(enc))
        throw new EncodingError("Compile the encoding definition before using it");
    font ??= enc.fonts[0];
    if (!enc.fonts.includes(font))
        throw new EncodingError(`\`${enc.name}\` serves ${enc.fonts.join(", ")}, not \`${font}\``, {
            key: "font",
        });
    return enc.faces.has(font) ? [enc.faces.get(font), enc.shared] : [enc.shared];
}
function boundary(char) {
    // Python str.isspace also includes the four information separators.
    return SPACE.test(char) || /[\u001C-\u001F]/u.test(char) || BOUNDARY.test(char);
}
function beforeHolds(condition, char, vowels) {
    return Boolean(
        char && (condition === "vowel" ? vowels.has(char) : !vowels.has(char) && LETTER.test(char)),
    );
}
function holds(row, text, start, end, vowels) {
    if (row.after) {
        const preceding = start > 0 ? previousAt(text, start) : undefined;
        if (
            ["vowel", "consonant"].includes(row.after) ?
                !beforeHolds(row.after, preceding, vowels)
            :   preceding !== row.after
        )
            return false;
    }
    if (row.before && !beforeHolds(row.before, firstAt(text, end), vowels)) return false;
    if (row.at === "line-start") {
        let slash = text.lastIndexOf("/", start - 1);
        while (slash >= 0 && (/\\+$/.exec(text.slice(0, slash))?.[0].length ?? 0) % 2)
            slash = text.lastIndexOf("/", slash - 1);
        const prefix = text.slice(Math.max(text.lastIndexOf("\n", start - 1), slash) + 1, start);
        if (prefix.replaceAll("^", "")) return false;
    }
    if (row.at === "start" && start > 0 && !boundary(previousAt(text, start))) return false;
    if (row.at === "end" && end < text.length && !boundary(firstAt(text, end))) return false;
    return true;
}
function rowAt(enc, groups, text, at, bound = text.length) {
    const first = firstAt(text, at);
    for (const group of groups)
        for (const row of group.index.get(first) ?? [])
            if (
                at + row.from.length <= bound &&
                text.startsWith(row.from, at) &&
                holds(row, text, at, at + row.from.length, enc.vowels)
            )
                return row;
    return null;
}
function refused(enc, text, at, known, decoding = false) {
    const char = firstAt(text, at);
    const shown = `${JSON.stringify(char)} (U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")})`;
    textError(
        text,
        at,
        known ?
            `No row of the \`${enc.name}\` encoding ${decoding ? "writes" : "matches"} ${shown} here`
        :   `${shown} is ${decoding ? "written by no row of" : "not in"} the \`${enc.name}\` encoding`,
    );
}
function span(text, at, opener, closer) {
    let cursor = at + opener.length;
    while (cursor < text.length) {
        if (opener === OPEN_MARK && text.startsWith(ESCAPE_MARK, cursor)) {
            const following = firstAt(text, cursor + ESCAPE_MARK.length);
            if (![OPEN_MARK, CLOSE_MARK, ESCAPE_MARK].includes(following))
                textError(
                    text,
                    cursor,
                    "A literal escape must quote its open, close or escape control",
                );
            cursor += ESCAPE_MARK.length + following.length;
            continue;
        }
        if (text.startsWith(closer, cursor)) return cursor;
        if (text.startsWith(opener, cursor))
            textError(text, cursor, "A literal span opens inside another");
        cursor += firstAt(text, cursor).length;
    }
    textError(text, at, "A literal span opens with no closing marker");
}
function unicodeCode(code) {
    if (!/^U\+[0-9A-F]{4,6}$/.test(code)) return null;
    const value = Number.parseInt(code.slice(2), 16);
    return value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff) ?
            String.fromCodePoint(value)
        :   null;
}
function piece(from, to, start, end, row) {
    return { from, to, start, end, row };
}
function codePieces(enc, text, start, end) {
    const out = [];
    let at = start;
    while (at < end) {
        const first = firstAt(text, at);
        if (WHITE.test(first)) {
            let stop = at + first.length;
            while (stop < end && WHITE.test(firstAt(text, stop)))
                stop += firstAt(text, stop).length;
            out.push(piece(text.slice(at, stop), "", at, stop, null));
            at = stop;
            continue;
        }
        if (text.startsWith("U+", at)) {
            let stop = at + 2;
            while (stop < end && /^[\p{L}\p{N}+]$/u.test(firstAt(text, stop)))
                stop += firstAt(text, stop).length;
            const code = text.slice(at, stop);
            const target = unicodeCode(code);
            if (target === null)
                textError(
                    text,
                    at,
                    `\`${code}\` is not a Unicode scalar code (U+0000 to U+10FFFF)`,
                );
            out.push(piece(code, target, at, stop, null));
            at = stop;
            continue;
        }
        const row = rowAt(enc, [enc.codes], text, at);
        if (row) {
            out.push(piece(row.from, row.to, at, at + row.from.length, row));
            at += row.from.length;
            continue;
        }
        let begin = at;
        if (wordy(first))
            while (begin > start && wordy(previousAt(text, begin)))
                begin -= previousAt(text, begin).length;
        textError(text, begin, "This code is not defined by the encoding");
    }
    return out;
}

function checkGroupCase(enc, groups, text, at, bound) {
    if (enc.groupCase === "initial") {
        const invalid = groups
            .flatMap((group) => group.rows)
            .map((row) => ({ row, value: pointSlice(text, at, length(row.from)) }))
            .find(
                ({ row, value }) =>
                    at + row.from.length <= bound &&
                    length(row.from) > 1 &&
                    /^\p{L}+$/u.test(row.from) &&
                    value.toLowerCase() === row.from.toLowerCase() &&
                    value !== row.from.toLowerCase() &&
                    value !==
                        chars(row.from.toLowerCase())[0].toUpperCase() +
                            chars(row.from.toLowerCase()).slice(1).join(""),
            );
        if (invalid)
            textError(
                text,
                at,
                `\`${invalid.value}\` is an illegal group spelling; use lowercase or initial capital`,
            );
    }
}

/**
 * Encode into matched pieces; start/end are offsets in the original UTF-16 input.
 * Each piece has from, to, start, end and its matched row (null for literal syntax).
 * @param {ReturnType<typeof compileEncoding>} enc
 * @param {string} text
 * @param {{font?: string, verse?: boolean, start?: number, end?: number}} [options]
 */
function encodeRawPieces(
    enc,
    text,
    { font, verse = false, start = 0, end = text.length, stops = [] } = {},
) {
    const groups = tiers(enc, font);
    if (typeof text !== "string") throw new EncodingError("Text must be a string");
    if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        end > text.length
    )
        throw new EncodingError("Encoding bounds must be ordered UTF-16 offsets within the input", {
            key: "start",
        });
    const bound = end;
    const out = [];
    let at = start,
        stop = 0,
        afterCanto = -1;
    while (at < bound) {
        const first = firstAt(text, at);
        while (stop < stops.length && stops[stop] <= at) stop++;
        // A row never spans the start of a diaeresis vowel written by its plain vowel.
        const limit = Math.min(bound, stops[stop] ?? bound);
        if (first === OPEN) {
            const close = span(text.slice(0, bound), at, OPEN, CLOSE);
            out.push(
                piece(OPEN, OPEN_MARK, at, at + 1, null),
                ...codePieces(enc, text, at + 1, close).map((one) => ({
                    ...one,
                    to: chars(one.to)
                        .map((char) =>
                            [OPEN_MARK, CLOSE_MARK, ESCAPE_MARK].includes(char) ?
                                ESCAPE_MARK + char
                            :   char,
                        )
                        .join(""),
                })),
                piece(CLOSE, CLOSE_MARK, close, close + 1, null),
            );
            at = close + 1;
            continue;
        }
        if (first === CLOSE) textError(text, at, "A closing literal marker has no opening marker");
        const canto = cantoEnd(enc, text, at, bound);
        if (canto !== undefined) {
            const end = canto;
            // Only verse draws the canto mark, once for cantos with no text
            // between them; a prose canto line writes the bare control.
            const to =
                verse && at !== afterCanto ? verseEnd(enc, "canto") : enc.controls.verseCanto;
            out.push(piece(text.slice(at, end), to, at, end, null));
            at = end;
            if (verse) {
                while (at < bound && /[ \t\r\n]/.test(text[at])) at++;
                afterCanto = at;
            }
            continue;
        }
        if (verse && /[\r\n]/.test(first) && enc.controls.verseStanza) {
            let end = at;
            while (end < bound && /[ \t\r\n]/.test(text[end])) end++;
            const run = text.slice(at, end).replaceAll("\r\n", "\n").replaceAll("\r", "\n");
            // A canto directly after the stanza end draws only its own mark.
            const row =
                run.split("\n").length === 2 ? rowAt(enc, groups, "/", 0)
                : cantoEnd(enc, text, end, bound) !== undefined ? { to: enc.controls.verseStanza }
                : { to: verseEnd(enc, "stanza") };
            if (!row) textError(text, at, "The encoding has no verse line row");
            out.push(piece(text.slice(at, end), row.to, at, end, row));
            at = end;
            continue;
        }
        if (WHITE.test(first)) {
            let end = at + first.length;
            while (end < bound && WHITE.test(firstAt(text, end))) end += firstAt(text, end).length;
            const following = end < text.length ? rowAt(enc, groups, text, end) : null;
            const row =
                /[\r\n]/.test(text.slice(at, end)) && following?.at === "line-start" ?
                    rowAt(enc, groups, "/", 0)
                :   enc.separatorRow;
            if (!row) textError(text, at, "The encoding has no line row");
            out.push(piece(text.slice(at, end), row.to, at, end, row));
            at = end;
            continue;
        }
        if (enc.sound) {
            if (first === "-") {
                out.push(piece(first, enc.sound.controls.compoundBoundary, at, at + 1, null));
                at++;
                continue;
            }
            const sound = soundAt(enc.sound, text, at, bound, (offset, message) =>
                textError(text, offset, message),
            );
            if (sound) {
                out.push(piece(sound.from, sound.to, at, sound.end, sound));
                at = sound.end;
                continue;
            }
        }
        if (!enc.template) checkGroupCase(enc, groups, text, at, bound);
        const row = enc.accepted.has(first) ? rowAt(enc, groups, text, at, limit) : null;
        if (!row)
            refused(
                enc,
                text,
                at,
                enc.accepted.has(first) && groups.some((group) => group.index.has(first)),
            );
        out.push(piece(row.from, row.to, at, at + row.from.length, row));
        at += row.from.length;
    }
    return out;
}

function sourceProjection(enc, text, options) {
    if (typeof text !== "string") throw new EncodingError("Text must be a string");
    const start = options.start ?? 0,
        end = options.end ?? text.length;
    if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        end > text.length
    )
        throw new EncodingError("Encoding bounds must be ordered UTF-16 offsets within the input", {
            key: "start",
        });
    if (!enc.template) return { normalized: text, sourceAt: null, begin: start, bound: end };
    // Each canonical combining sequence has a source-boundary projection. Both
    // diagnostics and pieces therefore refer to authored UTF-16, even after NFC.
    let projection = templateSources.get(enc);
    if (projection?.text !== text) {
        let normalized = "";
        const sourceAt = [0],
            normalizedAt = new Map([[0, 0]]);
        for (const match of text.matchAll(
            /(?:[\u1100-\u1112][\u1161-\u1175][\u11A8-\u11C2]?|[\uAC00-\uD7A3][\u11A8-\u11C2]?|[^\p{M}])\p{M}*|\p{M}+/gu,
        )) {
            const source = match[0],
                from = match.index,
                value = source.normalize("NFC");
            normalizedAt.set(from, normalized.length);
            for (let i = 0; i < value.length; i++)
                sourceAt[normalized.length + i] = source === value ? from + i : from;
            normalized += value;
            sourceAt[normalized.length] = from + source.length;
            normalizedAt.set(from + source.length, normalized.length);
        }
        projection = { text, normalized, sourceAt, normalizedAt };
        templateSources.set(enc, projection);
    }
    const { normalized, sourceAt, normalizedAt } = projection;
    if (!normalizedAt.has(start) || !normalizedAt.has(end))
        textError(
            text,
            !normalizedAt.has(start) ? start : end,
            "Encoding bounds cannot split a combining sequence",
        );
    const begin = normalizedAt.get(start),
        bound = normalizedAt.get(end);
    return { normalized, sourceAt, begin, bound };
}
function cantoEnd(enc, text, at, bound) {
    const source = "***";
    return (
            enc.controls.verseCanto &&
                at + source.length <= bound &&
                text.startsWith(source, at) &&
                !text
                    .slice(
                        Math.max(text.lastIndexOf("\n", at - 1), text.lastIndexOf("\r", at - 1)) +
                            1,
                        at,
                    )
                    .trim() &&
                !text
                    .slice(at + source.length, bound)
                    .split(/[\r\n]/, 1)[0]
                    .trim()
        ) ?
            at + source.length
        :   undefined;
}
function sourceDetails(enc, text, options) {
    const groups = tiers(enc, options.font);
    const projection = sourceProjection(enc, text, options);
    const { normalized, sourceAt, begin, bound } = projection;
    try {
        for (let at = begin; at < bound;) {
            const char = firstAt(normalized, at);
            if (char === OPEN) {
                const close = span(normalized.slice(0, bound), at, OPEN, CLOSE);
                codePieces(enc, normalized, at + OPEN.length, close);
                at = close + CLOSE.length;
                continue;
            }
            if (char === CLOSE)
                textError(normalized, at, "A closing literal marker has no opening marker");
            const canto = cantoEnd(enc, normalized, at, bound);
            if (canto !== undefined) {
                at = canto;
                continue;
            }
            const decomposed = char.normalize("NFD");
            if (enc.template?.diaeresis && decomposed.includes("\u0308"))
                textError(normalized, at, "Diaeresis is forbidden by the encoding");
            if (enc.template?.grave && decomposed.includes("\u0300"))
                textError(normalized, at, "Grave accents are forbidden by the encoding");
            if (!WHITE.test(char) && !enc.accepted.has(char)) refused(enc, normalized, at, false);
            if (char === "^" && !rowAt(enc, groups, normalized, at, bound))
                textError(normalized, at, "Indentation is allowed only at line start");
            at += char.length;
        }
        for (let at = begin; at < bound;) {
            if (normalized[at] === OPEN) {
                at = span(normalized.slice(0, bound), at, OPEN, CLOSE) + CLOSE.length;
                continue;
            }
            const canto = cantoEnd(enc, normalized, at, bound);
            if (canto !== undefined) {
                at = canto;
                continue;
            }
            checkGroupCase(enc, groups, normalized, at, bound);
            const row = rowAt(enc, groups, normalized, at, bound);
            at += row?.from.length ?? firstAt(normalized, at).length;
        }
        for (let at = begin; at < bound;) {
            if (normalized[at] === OPEN) {
                at = span(normalized.slice(0, bound), at, OPEN, CLOSE) + CLOSE.length;
                continue;
            }
            const canto = cantoEnd(enc, normalized, at, bound);
            if (canto !== undefined) {
                at = canto;
                continue;
            }
            const lookahead =
                enc.template ?
                    pointSlice(normalized.slice(0, bound), at, enc.template.maxVowelGroup)
                :   "";
            const lower = lookahead.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
            const group = enc.template?.vowelGroups.find(
                (value) =>
                    lower.startsWith(value) &&
                    [...lookahead]
                        .slice(1, [...value].length)
                        .every((letter) => !/[\u0308\u0300]/u.test(letter.normalize("NFD"))),
            );
            if (group) {
                let cursor = at;
                for (let i = 0; i < [...group].length; i++) {
                    const vowel = firstAt(normalized, cursor);
                    if (i > 0 && enc.template.stress && vowel.normalize("NFD").includes("\u0301"))
                        textError(
                            normalized,
                            cursor,
                            "Stress belongs on the first vowel of an established vowel group",
                        );
                    cursor += vowel.length;
                }
                at = cursor;
            } else at += firstAt(normalized, at).length;
        }
    } catch (error) {
        if (error instanceof EncodingError && error.offset !== undefined && sourceAt)
            throw new EncodingError(error.message, {
                text,
                offset: sourceAt[error.offset],
                key: error.key,
            });
        throw error;
    }
    const letters = enc.template?.apart?.letters;
    if (!letters) return { ...projection, folded: normalized, stops: [] };
    const stops = [];
    let folded = "";
    for (let at = 0; at < normalized.length; at++) {
        const plain = at >= begin && at < bound ? letters[normalized[at]] : undefined;
        if (plain) stops.push(at);
        folded += plain ?? normalized[at];
    }
    return { ...projection, folded, stops };
}

/**
 * Validate sound spelling and coverage, or logographic source spelling and literal syntax.
 * Logographic words may have registered native writings in the language note.
 * @param {ReturnType<typeof compileEncoding>} enc - Compiled encoding and its font codes.
 * @param {string} text - Authored Roman source, normalized to NFC for template rules.
 * @param {{font?:string,start?:number,end?:number}} [options] - Face and authored UTF-16 bounds.
 * @returns {void} Throws EncodingError at the authored UTF-16 offset and code-point column.
 */
export function validateSource(enc, text, options = {}) {
    if (options.marks) {
        const { start = 0, end = text.length } = options;
        const lowered = foldCapitals(text, start, end);
        for (const part of markRanges(text, start, end))
            if (!part.ordinal && part.to > part.from)
                validateSource(enc, lowered, {
                    ...options,
                    marks: false,
                    start: part.from,
                    end: part.to,
                });
        return;
    }
    if (enc.sound) encodePieces(enc, text, options);
    else sourceDetails(enc, text, options);
}

const ownedOutputs = new WeakMap();
/**
 * Whether a shared marker control is free in this encoding: an encoding that
 * writes the control as an output of its own rows keeps that meaning, and
 * reads no marker there.
 * @param {ReturnType<typeof compileRows>} enc - Compiled encoding.
 * @param {"capital"|"ordinal"} kind - The marker.
 * @returns {boolean}
 */
export function markerFree(enc, kind) {
    if (!ownedOutputs.has(enc)) {
        const owned = new Set();
        const take = (tier) => {
            for (const row of tier?.rows ?? []) for (const char of row.to ?? "") owned.add(char);
        };
        take(enc.shared);
        take(enc.codes);
        for (const face of enc.faces?.values() ?? []) take(face);
        ownedOutputs.set(enc, owned);
    }
    return !ownedOutputs.get(enc).has(STANDARD_CONTROLS[kind]);
}

const isCapital = (char) =>
    char !== char.toLowerCase() && char.toLowerCase().length === char.length;

/** The text with each capital lowered, leaving literal codage as written. */
function foldCapitals(text, start, end) {
    let out = text.slice(0, start);
    let at = start;
    while (at < end) {
        if (text.startsWith(OPEN, at)) {
            const close = span(text.slice(0, end), at, OPEN, CLOSE);
            out += text.slice(at, close + CLOSE.length);
            at = close + CLOSE.length;
            continue;
        }
        const char = firstAt(text, at);
        out += isCapital(char) ? char.toLowerCase() : char;
        at += char.length;
    }
    return out + text.slice(end);
}

/**
 * Split a range into text and ordinal tokens: `#` immediately before digits.
 * Literal codage is never read for the notation.
 */
function markRanges(text, start, end) {
    const parts = [];
    let from = start;
    for (let at = start; at < end;) {
        if (text.startsWith(OPEN, at)) {
            at = span(text.slice(0, end), at, OPEN, CLOSE) + CLOSE.length;
            continue;
        }
        const ordinal = text[at] === "#" ? /^#[0-9]+/.exec(text.slice(at, end)) : null;
        if (ordinal) {
            parts.push({ from, to: at, ordinal: false });
            parts.push({ from: at, to: at + ordinal[0].length, ordinal: true });
            at += ordinal[0].length;
            from = at;
            continue;
        }
        at += firstAt(text, at).length;
    }
    parts.push({ from, to: end, ordinal: false });
    return parts;
}

function ordinalPieces(enc, text, part, options) {
    const token = text.slice(part.from, part.to);
    const groups = tiers(enc, options.font);
    const refuse = (message) =>
        new EncodingError(message, {
            text,
            offset: part.from,
            rule: ORDINAL_UNWRITABLE_RULE,
        });
    const row = rowAt(enc, groups, token, 0);
    if (row?.from === token) return [piece(token, row.to, part.from, part.to, row)];
    for (const digit of token.slice(1)) {
        const written = rowAt(enc, groups, digit, 0);
        if (written?.from !== digit)
            throw refuse(
                `The \`${enc.language ?? enc.name}\` encoding has no ordinal form or marker for the number ${token.slice(1)}`,
            );
    }
    if (!markerFree(enc, "ordinal"))
        throw refuse(
            `The \`${enc.language ?? enc.name}\` encoding writes U+E014C itself, so it has no ordinal marker for the number ${token.slice(1)}`,
        );
    return [
        piece("#", STANDARD_CONTROLS.ordinal, part.from, part.from + 1, null),
        ...encodePieces(enc, text, {
            ...options,
            marks: false,
            start: part.from + 1,
            end: part.to,
        }),
    ];
}

function capitalPieces(enc, text, lowered, from, to, options) {
    const inner = { ...options, marks: false, start: from, end: to };
    const plain = encodePieces(enc, lowered, inner);
    if (lowered.slice(from, to) === text.slice(from, to)) return plain;
    let own = [];
    try {
        own = encodePieces(enc, text, inner);
    } catch (error) {
        if (!(error instanceof EncodingError)) throw error;
    }
    const written = new Map(own.map((one) => [`${one.start}:${one.end}`, one]));
    // A row that matches the authored capitals writes them itself, whatever span it covers.
    const stated = own.filter(
        (one) =>
            one.row &&
            [...one.from].some(isCapital) &&
            plain
                .filter((low) => one.start <= low.start && low.end <= one.end)
                .map((low) => low.to)
                .join("") !== one.to,
    );
    const emitted = new Set();
    const pieces = [];
    for (const one of plain) {
        const row = stated.find((a) => a.start <= one.start && one.end <= a.end);
        if (!row) {
            pieces.push(one);
            continue;
        }
        if (emitted.has(row)) continue;
        emitted.add(row);
        pieces.push(row);
    }
    return pieces.map((one) => {
        if (emitted.has(one)) return one;
        const source = text.slice(one.start, one.end);
        const letters = [...source].filter((char) => /\p{L}/u.test(char));
        const leading = letters.findIndex((char) => !isCapital(char));
        const count = leading < 0 ? letters.length : leading;
        if (!letters.some(isCapital)) return { ...one, from: source };
        const kept = written.get(`${one.start}:${one.end}`);
        if (kept && kept.to !== one.to) return kept;
        if (!markerFree(enc, "capital"))
            throw new EncodingError(
                `The \`${enc.language ?? enc.name}\` encoding writes U+E014B itself, so it has no capital marker for \`${source}\``,
                { text, offset: one.start, rule: "encoding.capital-unwritable" },
            );
        if (letters.slice(count).some(isCapital))
            throw new EncodingError(
                `The capital letters of \`${source}\` must begin it: a capital marker precedes a sound or letter`,
                { text, offset: one.start, rule: "encoding.capital-unwritable" },
            );
        return { ...one, from: source, to: STANDARD_CONTROLS.capital.repeat(count) + one.to };
    });
}

function encodeMarked(enc, text, options) {
    const { start = 0, end = text?.length } = options;
    const plainOptions = { ...options, marks: false };
    if (
        typeof text !== "string" ||
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        end > text.length
    )
        return encodePieces(enc, text, plainOptions);
    const lowered = foldCapitals(text, start, end);
    return markRanges(text, start, end).flatMap((part) =>
        part.ordinal ? ordinalPieces(enc, text, part, options)
        : part.to > part.from ? capitalPieces(enc, text, lowered, part.from, part.to, options)
        : [],
    );
}

/**
 * Encode matched pieces while preserving offsets into the original source.
 * @param {ReturnType<typeof compileEncoding>} enc - Compiled encoding note.
 * @param {string} text - Authored Roman source.
 * @param {{font?: string, verse?: boolean, start?: number, end?: number, marks?: boolean}} [options] - Source bounds
 *   and presentation. `marks` reads the capital and ordinal notation of a name span.
 */
export function encodePieces(enc, text, options = {}) {
    if (options.marks) return encodeMarked(enc, text, options);
    if (!enc?.template) return encodeRawPieces(enc, text, options);
    if (enc.sound) {
        const { normalized, sourceAt, begin, bound } = sourceProjection(enc, text, options);
        try {
            return encodeRawPieces(enc, normalized, { ...options, start: begin, end: bound }).map(
                (one) => ({
                    ...one,
                    from: text.slice(sourceAt[one.start], sourceAt[one.end]),
                    start: sourceAt[one.start],
                    end: sourceAt[one.end],
                }),
            );
        } catch (error) {
            if (error instanceof EncodingError && error.offset !== undefined)
                throw new EncodingError(error.message, {
                    text,
                    offset: sourceAt[error.offset],
                    key: error.key,
                });
            throw error;
        }
    }

    const { normalized, folded, stops, sourceAt, begin, bound } = sourceDetails(enc, text, options);
    try {
        const pieces = encodeRawPieces(enc, folded, {
            ...options,
            start: begin,
            end: bound,
            stops,
        });
        if (enc.roundTrip === "exact" && stops.length) {
            const native = pieces.map((one) => one.to).join("");
            const decoded = decodeTemplatePieces(enc, native, options);
            let nativeAt = 0;
            for (const one of pieces) {
                const expected = normalized.slice(one.start, one.end);
                const marked = stops.find(
                    (at) =>
                        at >= one.start &&
                        at < one.end &&
                        splitsDeclaredGroup(enc, normalized, at, begin, bound),
                );
                if (
                    marked !== undefined &&
                    !decoded.some(
                        (step) =>
                            step.start === nativeAt &&
                            step.end === nativeAt + one.to.length &&
                            step.from === expected,
                    )
                )
                    textError(
                        folded,
                        marked,
                        "The encoding cannot distinguish this diaeresis split in an exact round trip",
                    );
                nativeAt += one.to.length;
            }
        }
        return pieces.map((one) => ({
            ...one,
            from: text.slice(sourceAt[one.start], sourceAt[one.end]),
            start: sourceAt[one.start],
            end: sourceAt[one.end],
        }));
    } catch (error) {
        if (error instanceof EncodingError && error.offset !== undefined)
            throw new EncodingError(error.message, {
                text,
                offset: sourceAt[error.offset],
                key: error.key,
            });
        throw error;
    }
}

/**
 * Encode text using exactly the rows of its compiled encoding. Unknown input is refused.
 * @param {ReturnType<typeof compileEncoding>} enc
 * @param {string} text
 * @param {{font?: string, verse?: boolean}} [options]
 * @returns {string}
 */
export function encodeText(enc, text, options = {}) {
    return encodePieces(enc, text, options)
        .map((piece) => piece.to)
        .join("");
}
function decodeCodes(enc, text, start, end) {
    let payload = "";
    for (let at = start; at < end;) {
        let char = firstAt(text, at);
        if (char === ESCAPE_MARK) {
            const escapedAt = at;
            at += ESCAPE_MARK.length;
            char = firstAt(text, at);
            if (at >= end || ![OPEN_MARK, CLOSE_MARK, ESCAPE_MARK].includes(char))
                textError(
                    text,
                    escapedAt,
                    "A literal escape must quote its open, close or escape control",
                );
        }
        if (!scalar(char)) textError(text, at, "A literal span contains a non-scalar surrogate");
        payload += char;
        at += char.length;
    }
    text = payload;
    let out = "";
    let at = 0;
    end = text.length;
    while (at < end) {
        const first = firstAt(text, at);
        const row = (enc.codes.readings.get(first) ?? []).find(
            (row) => at + row.to.length <= end && text.startsWith(row.to, at),
        );
        const code =
            row?.from ?? `U+${first.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
        if (wordy(chars(out).at(-1)) && wordy(chars(code)[0])) out += " ";
        out += code;
        at += row ? row.to.length : first.length;
    }
    return out;
}

/**
 * Decode by longest output match, with source positions on any unidentified scalar.
 * @param {ReturnType<typeof compileEncoding>} enc
 * @param {string} text
 * @param {{font?: string}} [options]
 * @returns {string}
 */
function decodeRawText(enc, text, { font } = {}) {
    const readings = tiers(enc, font)[0].readings;
    if (typeof text !== "string") throw new EncodingError("Text must be a string");
    let out = "";
    let at = 0;
    while (at < text.length) {
        if (text.startsWith(OPEN_MARK, at)) {
            const end = span(text, at, OPEN_MARK, CLOSE_MARK);
            out += OPEN + decodeCodes(enc, text, at + OPEN_MARK.length, end) + CLOSE;
            at = end + CLOSE_MARK.length;
            continue;
        }
        if (text.startsWith(CLOSE_MARK, at))
            textError(text, at, "The closing literal mark has no opening mark");
        const first = firstAt(text, at);
        const row = (readings.get(first) ?? []).find(
            (row) => text.startsWith(row.to, at) && reads(enc, row, text, at, at + row.to.length),
        );
        if (!row) refused(enc, text, at, readings.has(first), true);
        out += row.from;
        at += row.to.length;
    }
    return out;
}

/**
 * Decode exact output or the registered readings of a logographic note.
 * @param {ReturnType<typeof compileEncoding>} enc - Compiled encoding note.
 * @param {string} text - Native text with optional literal spans.
 * @param {{font?: string}} [options] - Selected encoding face.
 * @returns {string} Roman source, with literals kept between their visible markers.
 */
export function decodeText(enc, text, options = {}) {
    if (
        typeof text === "string" &&
        ((text.includes(STANDARD_CONTROLS.capital) && splitsCapitals(enc)) ||
            (text.includes(STANDARD_CONTROLS.ordinal) && markerFree(enc, "ordinal")))
    )
        return decodeMarked(enc, text, options);
    return decodeBare(enc, text, options);
}

/**
 * Whether decoding splits the text at capital markers. A sound encoding reads
 * its capital markers inside the sound decoder, so they never split its text.
 */
function splitsCapitals(enc) {
    return !enc?.sound && markerFree(enc, "capital");
}

/** Decode text with no marker outside its literal spans; a sound encoding also reads capital markers. */
function decodeBare(enc, text, options) {
    if (enc?.sound) return decodeSoundText(enc, text, options);
    if (!enc?.template) return decodeRawText(enc, text, options);
    return decodeTemplatePieces(enc, text, options)
        .map((one) => one.from)
        .join("");
}

/**
 * Decode text holding capital and ordinal markers: each marker applies to the
 * decoded text that follows it, and literal codage is never searched for them.
 */
function decodeMarked(enc, text, options) {
    let out = "";
    let from = 0;
    let capitals = 0;
    let ordinal = false;
    const flush = (to) => {
        if (to === from) return;
        const decoded = decodeBare(enc, text.slice(from, to), options);
        if (ordinal) {
            if (!/^[0-9]/.test(decoded))
                textError(text, from, "An ordinal marker must precede a number");
            out += "#" + decoded;
        } else if (capitals) {
            let left = capitals;
            out += [...decoded]
                .map((char) =>
                    left > 0 && /\p{L}/u.test(char) ? (left--, char.toUpperCase()) : char,
                )
                .join("");
            if (left > 0) textError(text, from, "A capital marker must precede letters");
        } else out += decoded;
        capitals = 0;
        ordinal = false;
        from = to;
    };
    for (let at = 0; at < text.length;) {
        if (text.startsWith(OPEN_MARK, at)) {
            at = span(text, at, OPEN_MARK, CLOSE_MARK) + CLOSE_MARK.length;
            continue;
        }
        const kind =
            text.startsWith(STANDARD_CONTROLS.capital, at) && splitsCapitals(enc) ? "capital"
            : text.startsWith(STANDARD_CONTROLS.ordinal, at) && markerFree(enc, "ordinal") ?
                "ordinal"
            :   null;
        if (!kind) {
            at += firstAt(text, at).length;
            continue;
        }
        flush(at);
        if ((kind === "capital" && ordinal) || (kind === "ordinal" && (capitals || ordinal)))
            textError(text, at, "A marker must precede text of its own kind");
        if (kind === "capital") capitals++;
        else ordinal = true;
        at += STANDARD_CONTROLS[kind].length;
        from = at;
    }
    flush(text.length);
    if (capitals || ordinal) textError(text, text.length, "A marker has no text after it");
    return out;
}

function decodeTemplatePieces(enc, text, options = {}) {
    const readings = tiers(enc, options.font)[0].readings;
    if (typeof text !== "string") throw new EncodingError("Text must be a string");
    if (!templateReaders.has(enc)) {
        const root = { children: new Map(), row: undefined, rows: [] };
        const rows = new Set([...readings.values()].flat().concat(enc.shared.rows));
        for (const row of rows) {
            if (!row.to) continue;
            let node = root;
            for (const char of row.to) {
                if (!node.children.has(char))
                    node.children.set(char, { children: new Map(), row: undefined, rows: [] });
                node = node.children.get(char);
            }
            node.row ??= row;
            node.rows.push(row);
        }
        templateReaders.set(enc, root);
    }
    const reader = templateReaders.get(enc);
    // Right-to-left segmentation can look past a greedy dead end without
    // recursion or copies of the remaining passage at each candidate.
    const starts = [];
    for (let at = 0; at < text.length; at += firstAt(text, at).length) starts.push(at);
    const paths = new Map([[text.length, { from: "", next: text.length }]]);
    let failedContext = text.length;
    for (let i = starts.length - 1; i >= 0; i--) {
        const at = starts[i];
        if (text.startsWith(OPEN_MARK, at)) {
            try {
                const close = span(text, at, OPEN_MARK, CLOSE_MARK),
                    next = close + CLOSE_MARK.length;
                if (paths.has(next))
                    paths.set(at, {
                        from: OPEN + decodeCodes(enc, text, at + OPEN_MARK.length, close) + CLOSE,
                        next,
                    });
            } catch (error) {
                if (!(error instanceof EncodingError)) throw error;
            }
            continue;
        }
        let cursor = reader,
            next = at;
        while (next < text.length) {
            const char = firstAt(text, next);
            cursor = cursor.children.get(char);
            if (!cursor) break;
            next += char.length;
            if (!cursor.row || !paths.has(next)) continue;
            const candidates = cursor.rows.filter((row) => reads(enc, row, text, at, next));
            if (!candidates.length) continue;
            const following = firstAt(paths.get(next).from, 0);
            const preferred = candidates.find(
                (row) => !row.before || beforeHolds(row.before, following, enc.vowels),
            );
            // A logographic source can omit the marker that selected a form.
            // Context selects a segmentation; a logograph retains every registered reading.
            const row = preferred ?? (enc.roundTrip === "none" ? candidates[0] : undefined);
            if (!row) {
                failedContext = Math.min(failedContext, at);
                continue;
            }
            const alternatives =
                enc.roundTrip === "none" && row.from !== " " ?
                    [...new Set(candidates.map((candidate) => candidate.from))]
                :   [row.from];
            paths.set(at, {
                from: alternatives.length > 1 ? `[${alternatives.join(" | ")}]` : row.from,
                row,
                next,
            });
        }
    }
    if (!paths.has(0)) {
        // A greedy dead end is not necessarily the first unsupported scalar.
        // Reach every complete prefix with the same trie before locating refusal.
        const reachable = new Set([0]);
        let furthest = 0;
        for (const at of starts) {
            if (!reachable.has(at)) continue;
            if (text.startsWith(OPEN_MARK, at)) {
                const close = span(text, at, OPEN_MARK, CLOSE_MARK);
                decodeCodes(enc, text, at + OPEN_MARK.length, close);
                const next = close + CLOSE_MARK.length;
                reachable.add(next);
                furthest = Math.max(furthest, next);
                continue;
            }
            let cursor = reader,
                next = at;
            while (next < text.length) {
                const char = firstAt(text, next);
                cursor = cursor.children.get(char);
                if (!cursor) break;
                next += char.length;
                if (cursor.rows.some((row) => reads(enc, row, text, at, next))) {
                    reachable.add(next);
                    furthest = Math.max(furthest, next);
                }
            }
        }
        if (furthest < text.length) {
            if (text.startsWith(CLOSE_MARK, furthest))
                textError(text, furthest, "The closing literal mark has no opening mark");
            refused(enc, text, furthest, reader.children.has(firstAt(text, furthest)), true);
        }
        textError(
            text,
            failedContext < text.length ? failedContext : 0,
            "Native output does not satisfy the encoding's contextual mappings",
        );
    }
    const out = [];
    for (let at = 0; at < text.length;) {
        const step = paths.get(at);
        out.push({ from: step.from, row: step.row, start: at, end: step.next });
        at = step.next;
    }
    const apart = enc.template.apart;
    if (!apart) return out;
    return restoreDiaeresis(enc, out, options);
}

/** Restore only joins contradicted by the selected native row boundaries. */
function restoreDiaeresis(enc, pieces, options) {
    const text = pieces.map((one) => one.from).join("");
    const letters = [];
    let offset = 0;
    for (const [part, piece] of pieces.entries()) {
        for (const char of piece.from) {
            letters.push({ char, part, offset, literal: !piece.row });
            offset += char.length;
        }
    }
    const groups = tiers(enc, options.font);
    for (let i = 0; i < letters.length; i++) {
        if (letters[i].literal) continue;
        const group = enc.template.apart.groups.find((value) => {
            const span = [...value];
            if (
                !span.every((char, k) => {
                    const letter = letters[i + k];
                    return (
                        letter &&
                        !letter.literal &&
                        letter.char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() ===
                            char &&
                        (k === 0 || letter.char.normalize("NFD").length === 1)
                    );
                })
            )
                return false;
            const row = rowAt(enc, groups, text, letters[i].offset);
            return row && row.from.toLowerCase() === value;
        });
        if (!group) continue;
        const end = i + [...group].length;
        let boundary = i + 1;
        while (boundary < end && letters[boundary].part === letters[i].part) boundary++;
        if (boundary === end) {
            i = end - 1;
            continue;
        }
        const letter = letters[boundary];
        const marked = (letter.char + "\u0308").normalize("NFC");
        if (enc.template.apart.letters[marked]) {
            letter.char = marked;
            i = boundary - 1;
        }
    }
    const output = pieces.map((piece) => ({ ...piece, from: "" }));
    for (const letter of letters) output[letter.part].from += letter.char;
    return output;
}

/** Whether a derived mark actually splits one of this note's declared groups. */
function splitsDeclaredGroup(enc, text, at, begin, bound) {
    for (const group of enc.template.apart.groups) {
        const count = [...group].length;
        // The supported diaeresis letters are one NFC UTF-16 unit each.
        for (let start = Math.max(begin, at - count + 1); start < at; start++) {
            const span = pointSlice(text.slice(0, bound), start, count);
            if (start + span.length <= at) continue;
            if (span.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() === group) return true;
        }
    }
    return false;
}

/** Decode each selected sound form without lexical recovery. */
function decodeSoundText(enc, text, options) {
    const readings = tiers(enc, options.font)[0].readings;
    if (typeof text !== "string") throw new EncodingError("Text must be a string");
    const pieces = [];
    const marker = enc.sound.capital;
    // Capital markers raise the letters that follow them, one letter each.
    let capitals = 0;
    const push = (piece) => {
        if (capitals)
            piece.from = [...piece.from]
                .map((char) =>
                    capitals > 0 && /\p{L}/u.test(char) ? (capitals--, char.toUpperCase()) : char,
                )
                .join("");
        pieces.push(piece);
    };
    for (let at = 0; at < text.length;) {
        if (marker && text.startsWith(marker, at)) {
            capitals++;
            at += marker.length;
            continue;
        }
        if (text.startsWith(OPEN_MARK, at)) {
            const end = span(text, at, OPEN_MARK, CLOSE_MARK);
            push({
                from: OPEN + decodeCodes(enc, text, at + OPEN_MARK.length, end) + CLOSE,
            });
            at = end + CLOSE_MARK.length;
            continue;
        }
        if (text.startsWith(CLOSE_MARK, at))
            textError(text, at, "The closing literal mark has no opening mark");
        const first = firstAt(text, at);
        if (first === enc.sound.controls.compoundBoundary) {
            push({ from: "-" });
            at += first.length;
            continue;
        }
        const roman = enc.sound.outputs.get(first);
        if (roman !== undefined) {
            at += first.length;
            let from = roman;
            const tone =
                text.startsWith(enc.sound.controls.toneRising, at) ? "\u030C"
                : text.startsWith(enc.sound.controls.toneFalling, at) ? "\u0302"
                : "";
            if (tone) {
                if (!/^(aa|ii|uu)$/iu.test(roman))
                    textError(text, at, "Tone must follow a held vowel sound");
                from = (roman[0] + tone).normalize("NFC") + roman.slice(1);
                at += enc.sound.controls.toneRising.length;
            }
            if (text.startsWith(enc.sound.controls.stress, at)) {
                if (!/^[aeiouàìòù]/iu.test(roman))
                    textError(text, at, "Stress must follow a vowel sound");
                from = (from[0] + "\u0301").normalize("NFC") + from.slice(1);
                at += enc.sound.controls.stress.length;
            }
            push({
                from,
                sound:
                    enc.sound.inventory.has(roman.toLowerCase()) ? roman.toLowerCase() : undefined,
            });
            continue;
        }
        const row = (readings.get(first) ?? []).find(
            (row) => text.startsWith(row.to, at) && reads(enc, row, text, at, at + row.to.length),
        );
        if (!row) refused(enc, text, at, readings.has(first), true);
        push({ from: row.from });
        at += row.to.length;
    }
    if (capitals) textError(text, text.length, "A capital marker must precede letters");
    return spellSounds(pieces)
        .map((piece) => piece.from)
        .join("");
}
