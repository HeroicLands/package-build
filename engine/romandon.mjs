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
 * **Rómandon text in body prose.** A name, a coined word or a word of one of
 * the setting's tongues written in the roman alphabet is read by the spelling
 * guide's rules, not as English. Every such run in a note's body carries the
 * class {@link ROMANDON_CLASS}, so the site, the journal and the book can set it
 * in its own face.
 *
 * The runs are selected from declared data alone; prose is never read for a
 * fact.
 *
 * 1. **Marked text, whole.** A `.name` span (a name link is a link inside
 *    one), unless its `lang` is English; a span whose `lang` is a language
 *    of the package and that is written in
 *    roman, with no script face, generic font or `.ipa`; an italic run whose
 *    whole text is a word a language note declares in `data.words`, which is
 *    how a note cites a lexicon word.
 * 2. **Declared forms, as whole words.** Every form a note lists under a
 *    tongue's code in `name`, every code but `en`; every demonym a note's
 *    `name` states, its own `demonym` and each language's, with its regular
 *    plural (the demonym plus `s`, unless it already ends in `s`); every
 *    `data.register` row's `name`; and every `data.words` entry whose class
 *    base is `name`, with its variants. A form matches
 *    whatever its case and apostrophe, the longest form first, only where the
 *    text begins with a capital, never inside a word joined by an apostrophe
 *    or a hyphen, and with a possessive `'s` left outside. Forms that stand
 *    side by side with one space between them are one run.
 * 3. **English stays English.** A form a people note declares in
 *    `data.english` (its demonym, adjective, land or plural, with the demonym
 *    plus `s` only when `plural` is omitted) is an English word: an italic
 *    citation or prose match stays in the body face, also where rule 2
 *    declares the same form. An explicit `.name` mark takes precedence.
 *
 * Nothing inside verse, code, a URL or an email address, an image's
 * alternative text, a script run, IPA or a
 * `.name` span marked with English is selected, and nothing already selected
 * is selected again. A language of
 * the package is one its configuration declares under `languages`, other
 * than English. Heading ids, a heading's `{…}` attribute suffix and link
 * addresses do not change. A Foundry `@UUID` link with a label that is wholly
 * a selected form is wrapped intact; mixed labels remain intact and unwrapped.
 *
 * {@link romandonSelection} gathers the forms from the content index's
 * records; {@link romandonPlugin} applies the rule to the parsed tokens of
 * every target, after the first-use marks and the typographer. A render with
 * no selection, which has no package behind it, selects nothing.
 *
 * @module
 */

import { isNoteRecord } from "./index-records.mjs";
import { isLanguageRecord, noteAddressOf } from "./word-rows.mjs";
import { daleChall } from "dale-chall";
import { matchAllOutsideCode } from "./code-fences.mjs";
import { WIKILINK, parseWikilink } from "./wikilink-syntax.mjs";
import { isAddressTuple, parseAddress, readCanonicalKey, renderAddress } from "./address.mjs";
import { parseWordClass } from "./word-classes.mjs";
import { englishNameForms } from "./english-names.mjs";
import { FALLBACK_LANGUAGE, demonymsOf, nameFormLists } from "./name-forms.mjs";

/**
 * A demonym and its regular plural: the demonym plus `s`, unless it already
 * ends in `s`. A demonym whose plural is the same word selects that word
 * either way.
 *
 * @param {unknown} demonym - A declared demonym.
 * @returns {string[]} The forms to select; empty for a non-string.
 */
export function demonymForms(demonym) {
    if (typeof demonym !== "string" || !demonym.trim()) return [];
    const form = demonym.trim();
    return /s$/iu.test(form) ? [form] : [form, `${form}s`];
}

/** The class every selected run carries. */
export const ROMANDON_CLASS = "rmn";

/** The word class base of a proper name. */
const NAME_CLASS = "name";

/** Familiar words and reviewed landscape terms requiring context as names. */
const COMMON_ENGLISH = new Set([...daleChall, "dun", "fen", "ford", "mere", "moor", "wold"]);

/**
 * Classes whose text is never Rómandon: verse, a script face or generic font,
 * IPA, and the pictures a glyph or cartouche draws.
 */
const LITERAL_CLASS =
    /^(?:verse(?:-.*)?|script(?:-block)?|nativefont|ipa|glyph|cartouche|font-.*)$/;

/** Raw HTML elements whose content is never Rómandon. */
const LITERAL_ELEMENTS = new Set(["code", "pre", "kbd", "samp", "script", "style", "button"]);

/** Raw HTML elements that never close. */
const VOID_ELEMENTS = new Set([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "source",
    "track",
    "wbr",
]);

/** A word: letters, marks and digits, joined by apostrophes and hyphens. */
const WORD = /[\p{L}\p{M}\p{N}]+(?:['‘’ʼ\-‐‑][\p{L}\p{M}\p{N}]+)*/gu;

/** A Foundry enricher's type, target and optional label. */
const FOUNDRY_ENRICHER = /@([A-Za-z]+)\[([^\]]*)\](?:\{([^}]*)\})?/g;

/** Addresses left intact in prose. */
const PROTECTED_ADDRESSES = [
    /\b[A-Za-z][A-Za-z0-9+.-]*:\/\/\S+/g,
    /\bwww\.\S+/gi,
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
];

/**
 * Ranges occupied by URLs, email addresses or enrichers.
 * @param {string} text - The text to scan.
 * @param {RegExp[]} patterns - Global patterns for the protected forms.
 * @returns {Array<{start: number, end: number}>} The protected ranges.
 */
function protectedRanges(text, patterns) {
    return patterns.flatMap((pattern) =>
        [...text.matchAll(pattern)].map((match) => ({
            start: match.index,
            end: match.index + match[0].length,
        })),
    );
}

/** A heading's trailing attribute suffix, excluding an enricher label after `]`. */
const HEADING_SUFFIX = /(?<!\])\s*\{[^{}]*\}\s*$/;

/** A possessive ending a word. */
const POSSESSIVE = /['’]s$/u;

/** Every tag in a run of raw HTML. */
const HTML_TAG = /<\/?[A-Za-z][\w-]*(?:\s[^<>]*)?\/?>/g;

/**
 * A form as it is matched: NFC, one apostrophe, single spaces, case folded.
 *
 * @param {string} text - A form or a run of prose.
 * @returns {string} Its matching key.
 */
export function romandonKey(text) {
    return String(text)
        .normalize("NFC")
        .replace(/[‘’ʼ]/g, "'")
        .replace(/[‐‑]/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

/**
 * The forms the rule reads.
 *
 * @typedef {object} RomandonSelection
 * @property {ReadonlySet<string>} forms - Rule 2's declared forms, as keys.
 * @property {ReadonlySet<string>} words - Every word `data.words` declares, as
 *   keys, for an italic citation.
 * @property {ReadonlySet<string>} english - Every `data.english` form, as keys.
 * @property {ReadonlyMap<string, ReadonlySet<string>>} subjectsByForm - Note
 *   identities for each name form.
 * @property {ReadonlySet<string>} commonEnglish - Common English word keys.
 * @property {ReadonlySet<string>} linkedSubjects - Note identities linked by
 *   the rendered page.
 * @property {ReadonlySet<string>} tongues - The code and the tag of every
 *   language the package configures other than English, lowercased: the
 *   `lang` values rule 1 selects.
 * @property {number} longest - The most words in one form, English included.
 */

/** A selection with no forms: only marked text is selected. */
export const EMPTY_ROMANDON_SELECTION = Object.freeze({
    forms: new Set(),
    subjectsByForm: new Map(),
    commonEnglish: COMMON_ENGLISH,
    linkedSubjects: new Set(),
    words: new Set(),
    english: new Set(),
    tongues: new Set(),
    longest: 1,
});

/** A list value, or an empty one. */
const listOf = (value) => (Array.isArray(value) ? value : []);

/** Whether a value is a plain map. */
const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Whether a language tag names English, or no language. */
function englishTag(tag) {
    return /^(?:en|zxx)(?:-|$)/i.test(String(tag ?? "").trim());
}

/**
 * Whether a `lang` value names a language of the package's setting: one it
 * configures under `languages`, other than English.
 *
 * @param {string} lang - A `lang` value, lowercased.
 * @param {RomandonSelection} selection - The forms and languages.
 * @returns {boolean} Whether text in it is Rómandon.
 */
function settingLanguage(lang, selection) {
    return selection.tongues.has(lang);
}

/**
 * Gather the forms the rule reads from a package's records and languages.
 *
 * @param {Iterable<Record<string, any>>} [records] - The content index's
 *   records.
 * @param {Record<string, {tag?: string}>} [languages] - The configured
 *   languages, by code.
 * @returns {RomandonSelection} The forms; a selection with no forms without
 *   records.
 */
export function romandonSelection(records, languages) {
    const forms = new Set(),
        words = new Set(),
        english = new Set(),
        tongues = new Set(),
        subjectsByForm = new Map();
    for (const [code, entry] of Object.entries(isMap(languages) ? languages : {})) {
        const tag = isMap(entry) && typeof entry.tag === "string" ? entry.tag.trim() : "";
        if (code === FALLBACK_LANGUAGE || englishTag(code) || (tag && englishTag(tag))) continue;
        tongues.add(code.toLowerCase());
        if (tag) tongues.add(tag.toLowerCase());
    }
    const add = (set, value) => {
        if (typeof value !== "string") return;
        const key = romandonKey(value);
        if (key) set.add(key);
    };
    for (const record of records && typeof records === "object" ? records : []) {
        if (!isNoteRecord(record)) continue;
        const rawIdentity = noteAddressOf(record) ?? record.address?.canonical;
        const identity = isAddressTuple(rawIdentity) ? renderAddress(rawIdentity) : rawIdentity;
        const addName = (form) => {
            add(forms, form);
            if (typeof form !== "string" || typeof identity !== "string") return;
            const key = romandonKey(form);
            if (!key) return;
            if (!subjectsByForm.has(key)) subjectsByForm.set(key, new Set());
            subjectsByForm.get(key).add(identity);
        };
        for (const [code, list] of nameFormLists(record.name)) {
            if (code === FALLBACK_LANGUAGE) continue;
            for (const form of list) addName(form);
        }
        for (const form of demonymsOf(record.name).flatMap(demonymForms)) addName(form);
        const data = isMap(record.data) ? record.data : {};
        for (const form of englishNameForms(data.english)) add(english, form);
        if (!isLanguageRecord(record)) continue;
        for (const row of listOf(data.register)) if (isMap(row)) addName(row.name);
        for (const entry of listOf(data.words)) {
            if (!isMap(entry)) continue;
            const spelled = [entry.form, ...listOf(entry.variants)];
            for (const form of spelled) add(words, form);
            if (parseWordClass(entry.class).base === NAME_CLASS)
                for (const form of spelled) addName(form);
        }
    }
    let longest = 1;
    for (const key of [...forms, ...english]) longest = Math.max(longest, key.split(" ").length);
    return Object.freeze({
        forms,
        words,
        english,
        tongues,
        longest,
        subjectsByForm,
        commonEnglish: COMMON_ENGLISH,
        linkedSubjects: new Set(),
    });
}

/**
 * Select the linked note identities of one authored page.
 *
 * @param {RomandonSelection} selection - The package's shared selection.
 * @param {string} source - The page body before links are converted.
 * @param {string} contentPackage - The page's package.
 * @param {ReadonlyMap<string, object>} [foreignIndex] - Published dependency notes.
 * @returns {RomandonSelection} The selection with page-local subjects.
 */
export function romandonPageSelection(selection, source, contentPackage, foreignIndex) {
    const linkedSubjects = new Set();
    const foreignNotes = foreignNoteForms(foreignIndex);
    const types = new Set([
        ...selectionSubjectTypes(selection),
        ...foreignSubjectTypes(foreignNotes),
    ]);
    for (const [literal, inner] of matchAllOutsideCode(
        String(source ?? ""),
        new RegExp(WIKILINK.source, "g"),
    )) {
        const parsed = parseWikilink(inner, literal);
        if (!parsed.labelled || !parsed.target) continue;
        const address = parseAddress(
            parsed.target,
            { package: contentPackage, system: "note", types },
            { declared: true },
        );
        if (isAddressTuple(address))
            linkedSubjects.add(renderAddress({ ...address, system: "note" }));
    }
    let forms = selection.forms;
    let english = selection.english;
    let subjectsByForm = selection.subjectsByForm;
    let longest = selection.longest;
    for (const subject of linkedSubjects) {
        const foreign = foreignNotes.get(subject);
        if (!foreign) continue;
        if (forms === selection.forms) {
            forms = new Set(forms);
            english = new Set(english);
            subjectsByForm = new Map(subjectsByForm);
        }
        for (const form of englishNameForms(
            foreign.english ?? foreign.settlementRecord?.data?.english,
        )) {
            const key = romandonKey(form);
            english.add(key);
            longest = Math.max(longest, key.split(" ").length);
        }
        // A dependency's demonyms are selected with its non-English forms.
        const lists = Object.entries(foreign.forms ?? {})
            .filter(([code]) => code !== FALLBACK_LANGUAGE)
            .map(([, list]) => list);
        lists.push(
            [foreign.demonym, ...Object.values(foreign.demonyms ?? {})].flatMap(demonymForms),
        );
        for (const list of lists) {
            for (const form of Array.isArray(list) ? list : []) {
                if (typeof form !== "string") continue;
                const key = romandonKey(form);
                if (!key) continue;
                forms.add(key);
                const subjects = new Set(subjectsByForm.get(key) ?? []);
                subjects.add(subject);
                subjectsByForm.set(key, subjects);
                longest = Math.max(longest, key.split(" ").length);
            }
        }
    }
    return Object.freeze({ ...selection, forms, english, subjectsByForm, linkedSubjects, longest });
}

/** The Address types a selection and dependency index contain. */
const selectionTypesCache = new WeakMap();
const foreignTypesCache = new WeakMap();
const emptyForeignNotes = new Map();
function selectionSubjectTypes(selection) {
    const cached = selectionTypesCache.get(selection);
    if (cached) return cached;
    const types = new Set();
    for (const subjects of selection.subjectsByForm?.values() ?? []) {
        for (const subject of subjects) {
            const address = readCanonicalKey(subject);
            if (address) types.add(address.type);
        }
    }
    selectionTypesCache.set(selection, types);
    return types;
}
function foreignSubjectTypes(notes) {
    const cached = foreignTypesCache.get(notes);
    if (cached) return cached;
    const types = new Set();
    for (const note of notes.values()) if (note.type) types.add(note.type);
    foreignTypesCache.set(notes, types);
    return types;
}

/** Dependency name forms keyed by their canonical note address. */
const foreignNameCache = new WeakMap();
function foreignNoteForms(index) {
    if (!(index instanceof Map)) return emptyForeignNotes;
    const cached = foreignNameCache.get(index);
    if (cached) return cached;
    const notes = new Map();
    for (const [key, entry] of index) {
        if (!(entry?.forms || entry?.demonym || entry?.demonyms) || entry.gm) continue;
        const address = readCanonicalKey(key);
        if (!address) continue;
        const note = renderAddress({ ...address, system: "note" });
        if (!notes.has(note)) notes.set(note, entry);
    }
    foreignNameCache.set(index, notes);
    return notes;
}

/**
 * What a construct's classes and attributes make of the text inside it.
 *
 * @param {string[]} classes - Its classes.
 * @param {(key: string) => string|undefined} attribute - Reads an attribute.
 * @param {RomandonSelection} selection - The forms and languages.
 * @returns {"literal"|"selected"|"language"|"marked"|"plain"} `literal` when
 *   nothing inside is Rómandon, including a `.name` span marked with English;
 *   `selected` when it already carries the class; `language` for a roman run
 *   in a language of the package;
 *   `marked` for a `.name` span without an English `lang`; `plain` otherwise.
 */
function constructKind(classes, attribute, selection) {
    if (classes.some((name) => LITERAL_CLASS.test(name))) return "literal";
    if (attribute("font") !== undefined || attribute("enc") !== undefined) return "literal";
    if (classes.includes(ROMANDON_CLASS)) return "selected";
    const lang = String(attribute("lang") ?? "")
        .trim()
        .toLowerCase();
    if (classes.includes("name")) return /^en(?:-|$)/.test(lang) ? "literal" : "marked";
    if (lang && settingLanguage(lang, selection)) return "language";
    return "plain";
}

/**
 * The text from `open` to its matching close, when nothing but text and soft
 * breaks lies between.
 *
 * @param {object[]} children - Inline children.
 * @param {number} open - The index of the opening token.
 * @param {string} openType - Its type.
 * @param {string} closeType - The type that closes it.
 * @returns {string|undefined} The text, or `undefined` when anything else lies
 *   between.
 */
function enclosedText(children, open, openType, closeType) {
    let depth = 0,
        text = "";
    for (let at = open + 1; at < children.length; at++) {
        const child = children[at];
        if (child.type === openType) depth++;
        else if (child.type === closeType) {
            if (depth === 0) return text;
            depth--;
        } else if (child.type === "text") text += child.content;
        else if (child.type === "softbreak") text += " ";
        else return undefined;
    }
    return undefined;
}

/**
 * The runs of `text` rule 2 selects, as UTF-16 ranges.
 *
 * @param {string} text - One text token's content.
 * @param {RomandonSelection} selection - The forms.
 * @param {{linkedSubjects?: ReadonlySet<string>, inLink?: boolean, onMatch?: Function}} [options] -
 *   Page identities, link scope, and a callback for each matched form.
 * @returns {Array<{start: number, end: number}>} The runs, in order, side by
 *   side forms joined.
 */
export function selectRomandonRuns(
    text,
    selection,
    { linkedSubjects = selection.linkedSubjects ?? new Set(), inLink = false, onMatch } = {},
) {
    if (!selection.forms.size) return [];
    const source = String(text);
    const kept = protectedRanges(source, [FOUNDRY_ENRICHER, ...PROTECTED_ADDRESSES]);
    const words = [...source.matchAll(WORD)]
        .map((match) => ({ start: match.index, end: match.index + match[0].length }))
        .filter((word) => !kept.some((range) => word.start < range.end && range.start < word.end));
    const runs = [];
    const spaced = (a, b) => /^\s+$/.test(source.slice(a.end, b.start));
    for (let at = 0; at < words.length;) {
        let english = 0,
            found;
        for (let count = Math.min(selection.longest, words.length - at); count > 0; count--) {
            const last = words[at + count - 1];
            if (count > 1 && !spaced(words[at + count - 2], last)) continue;
            const slice = source.slice(words[at].start, last.end);
            const key = romandonKey(slice);
            const bare = POSSESSIVE.test(slice) ? romandonKey(slice.replace(POSSESSIVE, "")) : "";
            if (!english && (selection.english.has(key) || (bare && selection.english.has(bare))))
                english = count;
            const form =
                selection.forms.has(key) ? key
                : bare && selection.forms.has(bare) ? bare
                : undefined;
            const ambiguous = form && selection.commonEnglish?.has(form);
            const subjects = form && selection.subjectsByForm?.get(form);
            const linked = subjects && [...subjects].some((subject) => linkedSubjects.has(subject));
            if (form && !found && /^\p{Lu}/u.test(slice) && (!ambiguous || inLink || linked))
                found = {
                    form,
                    count,
                    start: words[at].start,
                    end: form === key ? last.end : last.end - 2,
                };
        }
        if (english && (!found || english >= found.count)) {
            at += english;
            continue;
        }
        if (!found) {
            at++;
            continue;
        }
        onMatch?.({ form: found.form, start: found.start, end: found.end });
        const previous = runs.at(-1);
        if (previous && source.slice(previous.end, found.start) === " ") previous.end = found.end;
        else runs.push({ start: found.start, end: found.end });
        at += found.count;
    }
    return runs;
}

/** A raw HTML tag's name, whether it closes, and its attributes. */
function readTag(html) {
    const match = /^<(\/)?([A-Za-z][\w-]*)([^>]*?)(\/)?>$/.exec(String(html).trim());
    if (!match) return undefined;
    const attributes = match[3] ?? "";
    const attribute = (key) => {
        const found = new RegExp(
            `(?:^|\\s)${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
            "i",
        ).exec(attributes);
        return found ? (found[1] ?? found[2] ?? found[3] ?? "") : undefined;
    };
    return {
        name: match[2].toLowerCase(),
        closing: Boolean(match[1]),
        empty: Boolean(match[4]),
        attribute,
    };
}

/** The classes a raw HTML tag states. */
function tagClasses(tag) {
    return (tag.attribute("class") ?? "").split(/\s+/).filter(Boolean);
}

/** An opening tag with the class added to its `class`. */
function withClassAttribute(html) {
    if (/\sclass\s*=\s*"/i.test(html))
        return html.replace(
            /(\sclass\s*=\s*")([^"]*)"/i,
            (_, open, value) => `${open}${value ? `${value} ` : ""}${ROMANDON_CLASS}"`,
        );
    if (/\sclass\s*=\s*'/i.test(html))
        return html.replace(
            /(\sclass\s*=\s*')([^']*)'/i,
            (_, open, value) => `${open}${value ? `${value} ` : ""}${ROMANDON_CLASS}'`,
        );
    return html.replace(/^<([A-Za-z][\w-]*)/, `<$1 class="${ROMANDON_CLASS}"`);
}

/** Add the class to a token's own `class`. */
function addClass(token) {
    const classes = (token.attrGet("class") ?? "").split(/\s+/).filter(Boolean);
    if (!classes.includes(ROMANDON_CLASS))
        token.attrSet("class", [...classes, ROMANDON_CLASS].join(" "));
}

/**
 * Follow the raw HTML blocks of a document, so a paragraph inside a verse, a
 * script block or a `<pre>` is passed over.
 *
 * @param {Array<{name: string, literal: boolean}>} open - The elements open
 *   before this block; updated in place.
 * @param {string} html - The block's text.
 * @param {RomandonSelection} selection - The forms and languages.
 */
function followBlock(open, html, selection) {
    for (const [text] of String(html).matchAll(HTML_TAG)) {
        const tag = readTag(text);
        if (!tag || tag.empty || VOID_ELEMENTS.has(tag.name)) continue;
        if (tag.closing) {
            const index = open.findLastIndex((entry) => entry.name === tag.name);
            if (index >= 0) open.splice(index);
            continue;
        }
        const literal =
            LITERAL_ELEMENTS.has(tag.name) ||
            constructKind(tagClasses(tag), tag.attribute, selection) === "literal";
        open.push({ name: tag.name, literal });
    }
}

/**
 * Select the Rómandon runs of every inline token, by the rule this module
 * states.
 *
 * A run prose matches is wrapped in a `romandon_open` and a `romandon_close`
 * token, which an HTML target writes as a `<span>` carrying
 * {@link ROMANDON_CLASS} and the book as its own hook. A marked span takes the
 * class on itself: a span token's `class` attribute, or the `class` of the
 * raw tag the site's span stage wrote. The forms come from `env.romandon` or
 * `env.runs.romandon`, a {@link RomandonSelection}; a render with neither
 * selects nothing.
 *
 * @param {import("markdown-it")} md - Markdown parser to extend.
 */
export function romandonPlugin(md) {
    md.renderer.rules.romandon_open = () => `<span class="${ROMANDON_CLASS}">`;
    md.renderer.rules.romandon_close = () => "</span>";
    md.core.ruler.push("romandon", (state) => {
        const selection = state.env?.romandon ?? state.env?.runs?.romandon;
        if (!selection) return;
        const Token = state.Token;
        const blocks = [];
        for (const [index, token] of state.tokens.entries()) {
            if (token.type === "html_block") {
                followBlock(blocks, token.content, selection);
                continue;
            }
            if (token.type !== "inline" || !token.children) continue;
            if (blocks.some((entry) => entry.literal)) continue;
            token.children = selectChildren(token.children, selection, Token, {
                heading: state.tokens[index - 1]?.type === "heading_open",
                foundryJournal: state.env.foundryJournal,
            });
        }
    });
}

/**
 * One inline token's children with the selected runs wrapped and the marked
 * spans classed.
 *
 * @param {object[]} children - The children.
 * @param {RomandonSelection} selection - The forms.
 * @param {any} Token - markdown-it's token class.
 * @param {{heading?: boolean, foundryJournal?: boolean}} [where] - Whether to skip
 *   a heading's attribute suffix or write mixed-label markers for journal views.
 * @returns {object[]} The new children.
 */
function selectChildren(
    children,
    selection,
    Token,
    { heading = false, foundryJournal = false } = {},
) {
    const out = [];
    // Each open construct, and what it makes of the text inside it.
    const stack = [];
    const passed = () =>
        stack.some((entry) => entry.kind === "literal" || entry.kind === "selected");
    const marker = (type, nesting, level) => {
        const made = new Token(type, "span", nesting);
        made.level = level;
        return made;
    };
    const english = (text) => {
        const key = romandonKey(text ?? "");
        return Boolean(key) && selection.english.has(key);
    };
    for (let at = 0; at < children.length; at++) {
        const child = children[at];
        switch (child.type) {
            case "span_open":
            case "link_open":
            case "em_open": {
                let kind = "plain";
                if (child.type === "link_open") {
                    if (["autolink", "linkify"].includes(child.markup)) kind = "literal";
                } else if (child.type === "em_open") {
                    if (!passed()) {
                        const text = enclosedText(children, at, "em_open", "em_close");
                        const key = text === undefined ? "" : romandonKey(text);
                        if (key && selection.words.has(key) && !english(text)) {
                            out.push(child, marker("romandon_open", 1, child.level + 1));
                            stack.push({ type: "em_close", kind: "selected", wrapped: true });
                            continue;
                        }
                    }
                } else {
                    const classes = (child.attrGet("class") ?? "").split(/\s+/).filter(Boolean);
                    kind = constructKind(
                        classes,
                        (key) => child.attrGet(key) ?? undefined,
                        selection,
                    );
                    if (kind === "marked" || kind === "language") {
                        if (passed()) kind = "plain";
                        else {
                            addClass(child);
                            kind = "selected";
                        }
                    }
                }
                stack.push({ type: child.type.replace("_open", "_close"), kind });
                out.push(child);
                break;
            }
            case "span_close":
            case "link_close":
            case "em_close": {
                const index = stack.findLastIndex((entry) => entry.type === child.type);
                const [entry] = index < 0 ? [] : stack.splice(index);
                if (entry?.wrapped) out.push(marker("romandon_close", -1, child.level + 1));
                out.push(child);
                break;
            }
            case "html_inline": {
                const tag = readTag(child.content);
                if (!tag || tag.empty || VOID_ELEMENTS.has(tag.name)) {
                    out.push(child);
                    break;
                }
                if (tag.closing) {
                    const index = stack.findLastIndex((entry) => entry.html === tag.name);
                    if (index >= 0) stack.splice(index);
                    out.push(child);
                    break;
                }
                let kind =
                    LITERAL_ELEMENTS.has(tag.name) ? "literal" : (
                        constructKind(tagClasses(tag), tag.attribute, selection)
                    );
                if (kind === "marked" || kind === "language") {
                    if (passed()) kind = "plain";
                    else {
                        child.content = withClassAttribute(child.content);
                        kind = "selected";
                    }
                }
                stack.push({ html: tag.name, kind });
                out.push(child);
                break;
            }
            case "text": {
                if (passed()) {
                    out.push(child);
                    break;
                }
                const suffix =
                    heading && at === children.length - 1 ?
                        child.content.search(HEADING_SUFFIX)
                    :   -1;
                const searchable = suffix < 0 ? child.content : child.content.slice(0, suffix);
                const inLink = stack.some((entry) => entry.type === "link_close");
                const mayMarkLink =
                    foundryJournal && !inLink && !stack.some((entry) => entry.html === "a");
                /** @type {Array<{start: number, end: number, linkLabel?: string}>} */
                const runs = selectRomandonRuns(searchable, selection, { inLink });
                let addresses;
                for (const match of searchable.matchAll(FOUNDRY_ENRICHER)) {
                    const [, type, target, label] = match;
                    if (type !== "UUID" || !target || !label) continue;
                    const start = match.index;
                    addresses ??= protectedRanges(searchable, PROTECTED_ADDRESSES);
                    if (addresses.some((address) => address.start < start && start < address.end))
                        continue;
                    const selected = selectRomandonRuns(label, selection, { inLink: true });
                    if (!selected.length) continue;
                    const end = start + match[0].length;
                    if (
                        selected.length === 1 &&
                        selected[0].start === 0 &&
                        selected[0].end === label.length
                    )
                        runs.push({ start, end });
                    else if (mayMarkLink)
                        runs.push({
                            start,
                            end,
                            linkLabel: JSON.stringify({ label, runs: selected }),
                        });
                }
                runs.sort((a, b) => a.start - b.start);
                if (!runs.length) {
                    out.push(child);
                    break;
                }
                let cursor = 0;
                const piece = (content) => {
                    const made = new Token("text", "", 0);
                    made.content = content;
                    made.level = child.level;
                    return made;
                };
                for (const run of runs) {
                    if (run.start > cursor) out.push(piece(child.content.slice(cursor, run.start)));
                    const open = marker(
                        run.linkLabel === undefined ? "romandon_open" : "romandon_link_open",
                        1,
                        child.level,
                    );
                    if (run.linkLabel !== undefined)
                        open.attrSet("data-sohl-rmn-link", run.linkLabel);
                    out.push(
                        open,
                        piece(child.content.slice(run.start, run.end)),
                        marker("romandon_close", -1, child.level),
                    );
                    cursor = run.end;
                }
                if (cursor < child.content.length) out.push(piece(child.content.slice(cursor)));
                break;
            }
            default:
                out.push(child);
        }
    }
    return out;
}

/**
 * The size factor the face takes beside a body face.
 *
 * @param {{sizes: Readonly<Record<string, number>>}} romandon - The resolved
 *   `romandon` section.
 * @param {string|undefined} body - The body face's family; `undefined` when
 *   the target's body face is not the package's to know.
 * @returns {number} The stated factor, or 1 for a body face with no entry.
 */
export function romandonSizeFactor(romandon, body) {
    if (body === undefined) return 1;
    const key = body.trim().toLowerCase();
    const found = Object.entries(romandon.sizes ?? {}).find(
        ([family]) => family.trim().toLowerCase() === key,
    );
    return found ? found[1] : 1;
}
