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
 * A note's names, by language.
 *
 * `name` is `{full?, demonym?, <code>: [forms] | {full?, demonym?, aliases?}}`.
 * `full` is the name a page, a compendium entry and an index print, and
 * `demonym` is the one word for a member of the people the note stands for.
 * Every other name the subject goes by is listed under the code of its
 * language: a code `languages:` declares, or `en`, which needs no declaration.
 *
 * A language's names take one of two shapes. A list holds its forms, the first
 * being that language's standard form. A map holds the name as that language
 * writes it in `full`, its demonym in `demonym`, and its aliases, further
 * declared name forms, in `aliases`; its forms are `full` followed by
 * `aliases`, so the list `[A, B]` and the map `{full: A, aliases: [B]}` name
 * the same forms.
 *
 * `en` is different: the English title is `full` itself, so every form under
 * `en` is an English alias. `en` is a list of aliases or a map of `aliases`
 * alone, and has no standard form.
 *
 * A demonym is no name form: it never resolves a link or a name span and never
 * makes a name ambiguous, so {@link nameFormLists} leaves it out. Only a note
 * that stands for a people, of a type and subType in {@link DEMONYM_SUBTYPES},
 * states one.
 *
 * `sort`, `demonym`, and a character's `given` and `clan`, are single strings
 * and no language's forms, so a configured language may not take one of those
 * names.
 *
 * A note may leave `full` out, and {@link nameFullOf} then gives the name it
 * prints: the standard form of its one configured language, or, where it names the
 * subject in several, the standard form in the note's own language. The
 * content index writes that name onto the note record, so every reader of a
 * record reads `name.full`; a file keeps the name as written.
 *
 * A leaf module, importing nothing.
 *
 * @module
 */

/**
 * A whole visible label as names are matched: NFC, straight apostrophes,
 * single spaces, trimmed, and case folded. Matching ignores case; a name is
 * displayed as it was written, never in this form.
 *
 * @param {string} text - A visible name, `full` or a form.
 * @returns {string} Its matching key.
 */
export function normalizeName(text) {
    return displayName(text).toLowerCase();
}

/**
 * A whole visible label as it is displayed: NFC, straight apostrophes, single
 * spaces and trimmed, its case as written.
 *
 * @param {string} text - A visible name, `full` or a form.
 * @returns {string} The label for display.
 */
export function displayName(text) {
    return text.normalize("NFC").replaceAll("’", "'").replace(/\s+/g, " ").trim();
}

/** The language every note falls back to, and a code no configuration need declare. */
export const FALLBACK_LANGUAGE = "en";

/** The single-string name keys every note accepts, in display order. */
export const NOTE_NAME_KEYS = Object.freeze(["full", "demonym", "sort"]);

/** Additional name components accepted by an individual character. */
export const CHARACTER_NAME_KEYS = Object.freeze(["given", "clan"]);

/** Every `name` key that is not a language's list of forms. */
export const NAME_STRING_KEYS = Object.freeze([...NOTE_NAME_KEYS, ...CHARACTER_NAME_KEYS]);

const STRING_KEYS = new Set(NAME_STRING_KEYS);

/**
 * The subTypes, by note type, whose notes stand for a people and so may state a
 * demonym.
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const DEMONYM_SUBTYPES = Object.freeze({
    lore: Object.freeze(["culture", "folk"]),
    affiliation: Object.freeze(["polity"]),
    place: Object.freeze(["region", "settlement"]),
});

/** The keys of a language's map of names, in display order. */
export const LANGUAGE_NAME_KEYS = Object.freeze(["full", "demonym", "aliases"]);

/** A nonempty string. */
const isForm = (value) => typeof value === "string" && value.trim() !== "";

/**
 * Whether a value is a language's map of names rather than a list of forms.
 *
 * @param {unknown} value - A value under a language code of `name`.
 * @returns {boolean} True for a plain map.
 */
export function isLanguageNameMap(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * A language's forms in authored order: the list itself, or a map's `full`
 * followed by its `aliases`.
 *
 * @param {unknown} value - A value under a language code of `name`.
 * @returns {string[]} The nonempty string forms.
 */
function languageForms(value) {
    if (Array.isArray(value)) return value.filter(isForm);
    if (!isLanguageNameMap(value)) return [];
    const aliases = Array.isArray(value.aliases) ? value.aliases : [];
    return [value.full, ...aliases].filter(isForm);
}

/**
 * A note's form lists, in authored order: each key of `name` that is not one
 * of {@link NAME_STRING_KEYS} and holds a list or a language's map of names,
 * with its string forms.
 *
 * Read without the configuration, so a reader of an index gets every list a
 * note states; which codes a note may state is the frontmatter lint's
 * question, not a reader's.
 *
 * @param {unknown} name - A note's `name`.
 * @returns {Array<[string, string[]]>} `[code, forms]` pairs; a form that is
 *   not a nonempty string is left out, and so is a list left empty by that.
 */
export function nameFormLists(name) {
    if (!name || typeof name !== "object" || Array.isArray(name)) return [];
    const out = [];
    for (const [code, value] of Object.entries(name)) {
        if (STRING_KEYS.has(code)) continue;
        const forms = languageForms(value);
        if (forms.length) out.push([code, forms]);
    }
    return out;
}

/**
 * Every form a note's name lists, in authored order, without `full`.
 *
 * @param {unknown} name - A note's `name`.
 * @returns {string[]} The forms; empty where it lists none.
 */
export function nameFormsOf(name) {
    return nameFormLists(name).flatMap(([, forms]) => forms);
}

/**
 * The demonyms each language's map of names states, in authored order.
 *
 * @param {unknown} name - A note's `name`.
 * @returns {Array<[string, string]>} `[code, demonym]` pairs; a demonym that is
 *   not a nonempty string is left out.
 */
export function languageDemonyms(name) {
    if (!name || typeof name !== "object" || Array.isArray(name)) return [];
    const out = [];
    for (const [code, value] of Object.entries(name)) {
        if (STRING_KEYS.has(code) || code === FALLBACK_LANGUAGE || !isLanguageNameMap(value))
            continue;
        if (isForm(value.demonym)) out.push([code, value.demonym]);
    }
    return out;
}

/**
 * Every demonym a note's name states: `demonym` first, then each language's,
 * in authored order, without repeating a spelling.
 *
 * @param {unknown} name - A note's `name`.
 * @returns {string[]} The demonyms; empty where it states none.
 */
export function demonymsOf(name) {
    if (!name || typeof name !== "object" || Array.isArray(name)) return [];
    const all = [name.demonym, ...languageDemonyms(name).map(([, demonym]) => demonym)];
    return [...new Set(all.filter(isForm))];
}

/**
 * A language's standard form: a list's first form, or a map's `full`. The
 * forms under `en` are aliases of `full` and have none; ask this of a
 * configured language's value.
 *
 * @param {unknown} value - A value under a configured language's code of `name`.
 * @returns {string|undefined} The form, or `undefined` where it states none.
 */
export function standardForm(value) {
    if (Array.isArray(value)) return isForm(value[0]) ? value[0] : undefined;
    if (isLanguageNameMap(value)) return isForm(value.full) ? value.full : undefined;
    return undefined;
}

/**
 * The name a note prints when it writes no `full`, from its language forms
 * alone: the standard form of its one configured language, or, where several
 * state a standard form, the one in `lang`. `full` itself is not read, and
 * neither is `en`, whose forms are aliases of `full`.
 *
 * @param {unknown} name - A note's `name`.
 * @param {string} [lang] - The language the note states, through `data.lang`,
 *   its culture or its parents; omitted where it states none, and the
 *   fallback language is never assumed.
 * @returns {{code: string, full: string}|undefined} The form and the code it
 *   is under, or `undefined` where no single form is the note's name.
 */
export function synthesizedNameFull(name, lang) {
    if (!name || typeof name !== "object" || Array.isArray(name)) return undefined;
    const standards = [];
    for (const [code, value] of Object.entries(name)) {
        if (STRING_KEYS.has(code) || code === FALLBACK_LANGUAGE) continue;
        const form = standardForm(value);
        if (form !== undefined) standards.push({ code, full: form });
    }
    if (standards.length === 1) return standards[0];
    if (typeof lang !== "string" || !lang) return undefined;
    return standards.find((standard) => standard.code === lang);
}

/**
 * The name a note prints: `name.full` where the note writes it, otherwise
 * {@link synthesizedNameFull}. Every reader of raw frontmatter asks this
 * rather than `name.full`, so a note that leaves `full` out reads the same
 * through a file as through its record.
 *
 * @param {unknown} name - A note's `name`.
 * @param {string} [lang] - The language the note states; see
 *   {@link synthesizedNameFull}.
 * @returns {string|undefined} The name, or `undefined` where the note has
 *   none.
 */
export function nameFullOf(name, lang) {
    if (!name || typeof name !== "object" || Array.isArray(name)) return undefined;
    if (isForm(name.full)) return name.full;
    return synthesizedNameFull(name, lang)?.full;
}

/**
 * A `name` as its note wrote it, where the content index derived its `full`:
 * the map without `full`. A check of what an author wrote, such as the
 * frontmatter lint, reads this rather than the record's `name`.
 *
 * @param {unknown} name - A note's `name`, from its record.
 * @param {boolean} derived - Whether the record's `full` is derived, as the
 *   record's `nameFullDerived` states.
 * @returns {unknown} The same value, or a copy without `full`.
 */
export function writtenName(name, derived) {
    if (!derived || !name || typeof name !== "object" || Array.isArray(name)) return name;
    return Object.fromEntries(Object.entries(name).filter(([key]) => key !== "full"));
}
