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
 * **A people's English respelling**: `data.english`, deprecated. The people's
 * demonym is `name.demonym`, a Rómandon word; this block holds an English
 * respelling kept in the body face as a reading aid.
 *
 * A declared English form follows English spelling, carries no diacritic, and
 * carries its English reading beside it. The people's own words stay in
 * `name`, the registers and the note's name forms.
 *
 * The key is declared once and accepted on the notes that stand for a people: a
 * `lore` note of subType `culture` or `folk`, an `affiliation` of subType
 * `polity`, and a `place` of subType `region` or `settlement`. `DataFieldSpec`
 * declares the keys a type accepts and not the subType that may write them,
 * so {@link checkEnglishNames} scopes the key to
 * those subTypes. Its inner keys are closed by the declaration, which the
 * shape check enforces: all entries are optional, and any other key is a finding. An empty reading is accepted; an
 * empty value on another inner key is a finding from {@link checkEnglishNames}.
 * The demonym and reading are marked `allowEmpty` so this check handles their
 * empty values. Each inner key carries an
 * infobox label that names it as English, because its rows sit beside the
 * note's own name forms.
 *
 * @module
 */

import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { DEMONYM_SUBTYPES } from "./name-forms.mjs";

/**
 * The subTypes that may state `data.english`, by note type: the notes that
 * stand for a people, which are the notes that may state a demonym.
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const ENGLISH_NAME_SUBTYPES = DEMONYM_SUBTYPES;

/** The inner keys that hold an English word, each held to the English letters. */
export const ENGLISH_WORD_KEYS = Object.freeze(["demonym", "adjective", "plural", "land"]);

/**
 * The declared English forms, with the regular plural only when `plural` is
 * omitted. The adjective defaults to the demonym; land has no default.
 *
 * @param {unknown} english - A note's `data.english` map.
 * @returns {string[]} The nonempty forms, without duplicate spellings.
 */
export function englishNameForms(english) {
    if (!english || typeof english !== "object" || Array.isArray(english)) return [];
    const forms = ENGLISH_WORD_KEYS.map((key) => english[key])
        .filter((value) => typeof value === "string" && value.trim())
        .map((value) => value.trim());
    if (
        !Object.hasOwn(english, "plural") &&
        typeof english.demonym === "string" &&
        english.demonym.trim()
    )
        forms.push(`${english.demonym.trim()}s`);
    return [...new Set(forms)];
}

/** The inner key that holds the reading, held to the letters with free case. */
const READING_KEY = "reading";

/** The inner keys of `data.english`. */
const ENGLISH_NAME_KEYS = Object.freeze([
    {
        name: "demonym",
        label: "English demonym",
        kind: "string",
        shape: "string",
        allowEmpty: true,
        describe:
            "Deprecated: an English respelling of the demonym, written in the letters " +
            "A to Z with no diacritic — Vylarian, Nordman. The demonym is `name.demonym`.",
    },
    {
        name: "reading",
        label: "English reading",
        kind: "string",
        shape: "string",
        allowEmpty: true,
        describe:
            "How the demonym is said in English, as a respelling in the letters A to Z " +
            "with no diacritic — vy-LAIR-ee-un.",
    },
    {
        name: "adjective",
        label: "English adjective",
        kind: "string",
        shape: "string",
        describe: "Deprecated: delete this key.",
    },
    {
        name: "plural",
        label: "English plural",
        kind: "string",
        shape: "string",
        describe: "Deprecated: delete this key. The plural follows the regular rule.",
    },
    {
        name: "land",
        label: "English name of the land",
        kind: "string",
        shape: "string",
        describe: "Deprecated: delete this key. The land’s name is its own note’s name.",
    },
]);

/** Apostrophe-like letters, each written as a straight or curly apostrophe. */
const APOSTROPHE_LETTERS = new Set(["\u02BC", "\u02BB"]);

/**
 * A character as a message shows it: quoted when it prints on its own, by
 * code point when it is a mark, a space, a control, or a letter that reads as
 * an apostrophe.
 *
 * @param {string} char - The character.
 * @returns {string} The character as the message names it.
 */
function showCharacter(char) {
    if (APOSTROPHE_LETTERS.has(char)) return codePoint(char);
    if (/^[\p{L}\p{N}\p{P}\p{S}]$/u.test(char)) return `"${char}"`;
    return codePoint(char);
}

/**
 * A character's code point, as `U+0301`.
 *
 * @param {string} char - The character.
 * @returns {string} The code point.
 */
function codePoint(char) {
    return `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
}

/** The separators an English form or a reading puts between its letters. */
const SEPARATORS = new Set([" ", "'", "\u2019", "-", "\u2010", "\u2011"]);

/**
 * What is wrong with an English form or a reading, if anything.
 *
 * Both are the letters A to Z with single separators between them: a space, a
 * hyphen (U+002D, U+2010, U+2011) or an apostrophe (U+0027, U+2019), never two
 * in a row. Both begin and end with a letter; an English form begins with a
 * capital, and a reading may begin with either case, because its capitals mark
 * the stress. The first character outside that set is the problem; a lone
 * combining mark is named with the letter it sits on, and an apostrophe-like
 * letter (U+02BC, U+02BB) with the apostrophe to write instead.
 *
 * @param {string} value - The authored form.
 * @param {{reading?: boolean}} [options] - `reading` holds the value to the
 *   rule for a reading rather than an English form.
 * @returns {{char: string, index: number, problem: string}|undefined} The
 *   offending character, its UTF-16 offset in the form and what to say about
 *   it, or `undefined` when the form is English.
 */
export function englishFormProblem(value, { reading = false } = {}) {
    const what = reading ? "a reading" : "an English form";
    const chars = [...value];
    let index = 0;
    for (const [position, char] of chars.entries()) {
        const at = index;
        index += char.length;
        if (/^[A-Za-z]$/.test(char)) continue;
        if (SEPARATORS.has(char)) {
            const before = chars[position - 1];
            if (char === " " && before === " ")
                return {
                    char,
                    index: at,
                    problem: `has two spaces in a row: ${what} separates its words with one`,
                };
            if (SEPARATORS.has(before))
                return {
                    char,
                    index: at,
                    problem:
                        `has ${showCharacter(char)} after ${showCharacter(before)}: ${what} ` +
                        "puts one space, hyphen or apostrophe between letters",
                };
            continue;
        }
        if (APOSTROPHE_LETTERS.has(char))
            return {
                char,
                index: at,
                problem: `has ${showCharacter(char)}: write the apostrophe as ' or ’`,
            };
        if (/^\p{M}$/u.test(char)) {
            const base = position > 0 ? ` on "${chars[position - 1]}"` : "";
            return {
                char,
                index: at,
                problem:
                    `has the combining mark ${showCharacter(char)}${base}: ${what} is ` +
                    "written in the letters A to Z, with no diacritic",
            };
        }
        if (/^\p{L}$/u.test(char))
            return {
                char,
                index: at,
                problem:
                    `has ${showCharacter(char)}: ${what} is written in the letters ` +
                    "A to Z, with no diacritic",
            };
        return {
            char,
            index: at,
            problem:
                `has ${showCharacter(char)}: ${what} holds only the letters A to Z, ` +
                "spaces, hyphens and apostrophes",
        };
    }
    if (!chars.length) return undefined;
    if (!/^[A-Za-z]$/.test(chars[0]))
        return {
            char: chars[0],
            index: 0,
            problem: `does not begin with a letter: ${what} begins with ${reading ? "a letter" : "a capital letter"}`,
        };
    if (!reading && !/^[A-Z]$/.test(chars[0]))
        return {
            char: chars[0],
            index: 0,
            problem: "begins with a lowercase letter: an English name begins with a capital",
        };
    const last = chars[chars.length - 1];
    if (!/^[A-Za-z]$/.test(last))
        return {
            char: last,
            index: value.length - last.length,
            problem: `does not end with a letter: ${what} does`,
        };
    return undefined;
}

/**
 * Where a character sits in a note's frontmatter value: the value's own
 * position, moved along its line to the character. The value is found on its
 * line as written, so the offset lands on the right character even where the
 * same character appears earlier; a value written with escapes falls back to
 * the first occurrence of the character from the value's column.
 *
 * @param {string} raw - The note's full contents.
 * @param {ReadonlyArray<string>} keyPath - Path to the value.
 * @param {string} value - The value as parsed.
 * @param {{char: string, index: number}} found - The character and its offset in the value.
 * @returns {{line?: number, column?: number}} Spreadable position fields.
 */
function positionOfCharacter(raw, keyPath, value, found) {
    const position = positionOfFrontmatterPath(raw, keyPath);
    if (position.line === undefined || position.column === undefined) return position;
    const line = raw.split("\n")[position.line - 1] ?? "";
    const start = line.indexOf(value, position.column - 1);
    if (start >= 0) return { line: position.line, column: start + found.index + 1 };
    const at = line.indexOf(found.char, position.column - 1);
    return at < 0 ? position : { line: position.line, column: at + 1 };
}

/**
 * Hold `data.english` to the subTypes that may state it, each English form and
 * a nonempty reading to the English letters, and every English form to a value
 * that is not empty.
 *
 * An `english:` with no value is reported at the key. A value of any other
 * wrong shape is skipped here, because the shape check has already reported
 * it.
 *
 * @param {{file?: string, raw?: string, fm?: Record<string, any>}} note - The note.
 * @returns {object[]} Findings.
 */
export function checkEnglishNames(note) {
    const data = note.fm?.data;
    if (!data || typeof data !== "object" || !Object.hasOwn(data, "english")) return [];
    const english = data.english;
    const raw = note.raw ?? "";
    const type = String(note.fm?.type ?? "");
    const subType = String(note.fm?.subType ?? "").toLowerCase();
    const accepted = ENGLISH_NAME_SUBTYPES[type] ?? [];
    if (!accepted.includes(subType)) {
        return [
            {
                file: note.file,
                ...positionOfFrontmatterPath(raw, ["data", "english"], { key: true }),
                severity: "error",
                rule: "frontmatter.english-name-subtype",
                message:
                    "`data.english` is for a lore note of subType culture or folk, an " +
                    "affiliation of subType polity, or a place of subType region or settlement; " +
                    `this note is ${type} of subType ` +
                    `${subType || "none"}`,
            },
        ];
    }
    if (
        english === null ||
        (typeof english === "object" &&
            !Array.isArray(english) &&
            Object.keys(english).length === 0)
    )
        return [
            {
                file: note.file,
                ...positionOfFrontmatterPath(raw, ["data", "english"], { key: true }),
                severity: "error",
                rule: "frontmatter.english-name-missing",
                message:
                    "`data.english` should be a nonempty map — `{ reading?, demonym?, adjective?, plural?, " +
                    "land? }` — and has no value",
            },
        ];
    if (typeof english !== "object" || Array.isArray(english)) return [];
    const findings = [];
    for (const key of ENGLISH_WORD_KEYS) {
        if (!Object.hasOwn(english, key)) continue;
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(raw, ["data", "english", key], { key: true }),
            severity: "warning",
            rule: "english.retired-key",
            message:
                `\`data.english.${key}\` is deprecated; ` +
                (key === "demonym" ? "state the demonym in `name.demonym`"
                : key === "land" ? "delete the key; the land's name is its own note's name"
                : "delete the key"),
        });
    }
    for (const key of [...ENGLISH_WORD_KEYS, READING_KEY]) {
        const value = english[key];
        if (typeof value !== "string") continue;
        if (value.trim() === "") {
            if (key === READING_KEY && value === "") continue;
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(raw, ["data", "english", key], { key: true }),
                severity: "error",
                rule: "frontmatter.english-name-empty",
                message:
                    `\`data.english.${key}\` is empty: leave the key out` +
                    (key === READING_KEY ? ", or state the form" : ""),
            });
            continue;
        }
        const found = englishFormProblem(value, { reading: key === READING_KEY });
        if (found === undefined) continue;
        findings.push({
            file: note.file,
            ...positionOfCharacter(raw, ["data", "english", key], value, found),
            severity: "error",
            rule: "frontmatter.english-name-form",
            message: `\`data.english.${key}\` ${JSON.stringify(value)} ${found.problem}`,
        });
    }
    return findings;
}

/**
 * `data.english`: the English name of a people, declared on the notes that
 * stand for one.
 *
 * @type {Readonly<object>}
 */
export const ENGLISH_NAME_FIELD = Object.freeze({
    name: "english",
    kind: "map",
    shape: "a map — `{ reading?, demonym?, adjective?, plural?, land? }`",
    fields: ENGLISH_NAME_KEYS,
    check: checkEnglishNames,
    describe:
        "An English pronunciation reading on `culture`, `folk`, `polity`, " +
        "`region` and `settlement` notes. The demonym is `name.demonym`. See " +
        "[English names of peoples](format-details.md#english-names-of-peoples).",
});
