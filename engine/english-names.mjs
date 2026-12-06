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
 * **A people's English name**: `data.english`, the exonym English uses for a
 * people, beside the people's own words.
 *
 * English names peoples with words of its own, the way it says "Japanese" where
 * the Japanese say "Nihonjin". A declared English form is therefore an English
 * word: it follows English spelling and carries no diacritic, and it carries its
 * English reading beside it. The people's own words stay in the registers and
 * the note's name forms.
 *
 * The key is declared once and accepted on the notes that stand for a people: a
 * `lore` note of subType `culture` or `folk`, and an `affiliation` of subType
 * `polity`. `DataFieldSpec` declares the keys a type accepts and not the
 * subType that may write them, so {@link checkEnglishNames} scopes the key to
 * those subTypes. Its inner keys are closed by the declaration, which the
 * shape check enforces: `demonym` and `reading` are required, the rest
 * optional, and any other key is a finding.
 *
 * @module
 */

import { positionOfFrontmatterPath } from "./diagnostics.mjs";

/**
 * The subTypes that may state `data.english`, by note type.
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const ENGLISH_NAME_SUBTYPES = Object.freeze({
    lore: Object.freeze(["culture", "folk"]),
    affiliation: Object.freeze(["polity"]),
});

/** The inner keys that hold an English word, each held to the English letters. */
export const ENGLISH_WORD_KEYS = Object.freeze(["demonym", "adjective", "plural", "land"]);

/** The inner keys of `data.english`. */
const ENGLISH_NAME_KEYS = Object.freeze([
    {
        name: "demonym",
        kind: "string",
        shape: "string",
        required: true,
        describe:
            "The English word for one of the people, written in the letters A to Z " +
            "with no diacritic — Vylarian, Nordman.",
    },
    {
        name: "reading",
        kind: "string",
        shape: "string",
        required: true,
        describe: "How the demonym is said in English, as a respelling — vy-LAIR-ee-un.",
    },
    {
        name: "adjective",
        kind: "string",
        shape: "string",
        describe:
            "An adjective form, where English uses one besides the demonym — Senalian " +
            "beside Senali. Unstated, the demonym is the adjective.",
    },
    {
        name: "plural",
        kind: "string",
        shape: "string",
        describe:
            "The plural, where it is not the demonym with an `s` added — Nordmen, or " +
            "Jenchai for a plural that equals the singular.",
    },
    {
        name: "land",
        kind: "string",
        shape: "string",
        describe: "The English name of the people's land — Vylaria.",
    },
]);

/**
 * The first character of an English form that is not an English letter: a
 * letter outside A to Z, a letter carrying a diacritic, or a combining mark.
 * Spaces, hyphens, apostrophes and other non-letters pass.
 *
 * @param {string} value - The authored form.
 * @returns {string|undefined} The character, or `undefined` when there is none.
 */
export function firstNonEnglishLetter(value) {
    for (const char of value) {
        if (/^[A-Za-z]$/.test(char)) continue;
        if (/\p{L}|\p{M}/u.test(char)) return char;
    }
    return undefined;
}

/**
 * Where a character sits in a note's frontmatter value: the value's own
 * position, moved along its line to the character where the line holds it.
 *
 * @param {string} raw - The note's full contents.
 * @param {ReadonlyArray<string>} keyPath - Path to the value.
 * @param {string} char - The character to find.
 * @returns {{line?: number, column?: number}} Spreadable position fields.
 */
function positionOfCharacter(raw, keyPath, char) {
    const position = positionOfFrontmatterPath(raw, keyPath);
    if (position.line === undefined || position.column === undefined) return position;
    const line = raw.split("\n")[position.line - 1] ?? "";
    const at = line.indexOf(char, position.column - 1);
    return at < 0 ? position : { line: position.line, column: at + 1 };
}

/**
 * Hold `data.english` to the subTypes that may state it, and each English form
 * in it to the English letters.
 *
 * A value of the wrong shape is skipped here, because the shape check has
 * already reported it.
 *
 * @param {{file?: string, raw?: string, fm?: Record<string, any>}} note - The note.
 * @returns {object[]} Findings.
 */
export function checkEnglishNames(note) {
    const english = note.fm?.data?.english;
    if (english === undefined || english === null) return [];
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
                message:
                    "`data.english` is for a lore note of subType culture or folk, or an " +
                    `affiliation of subType polity; this note is ${type} of subType ` +
                    `${subType || "none"}`,
            },
        ];
    }
    if (typeof english !== "object" || Array.isArray(english)) return [];
    const findings = [];
    for (const key of ENGLISH_WORD_KEYS) {
        const value = english[key];
        if (typeof value !== "string") continue;
        const char = firstNonEnglishLetter(value);
        if (char === undefined) continue;
        findings.push({
            file: note.file,
            ...positionOfCharacter(raw, ["data", "english", key], char),
            severity: "error",
            message:
                `\`data.english.${key}\` "${value}" has "${char}": an English form is ` +
                `written in the letters A to Z, with no diacritic`,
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
    shape: "a map — `{ demonym, reading, adjective?, plural?, land? }`",
    fields: ENGLISH_NAME_KEYS,
    check: checkEnglishNames,
    describe:
        "`culture`, `folk` and `polity` only: the English name of the people, an English " +
        "word with no diacritic, and its reading. See " +
        "[English names of peoples](format-details.md#english-names-of-peoples).",
});
