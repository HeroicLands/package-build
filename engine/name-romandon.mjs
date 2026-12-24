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

import { DEMONYM_SUBTYPES, nameFormLists, normalizeName } from "./name-forms.mjs";

/** Check the letters and marks of one Rómandon name. */
export function romandonNameProblem(value) {
    if (typeof value !== "string" || !value.trim()) return undefined;
    if (/[^\p{L}\p{M}\p{N}\s'’\-‐‑.?!‼,«»‹›—…/#]/u.test(value))
        return "use only the letters and punctuation of Rómandon";
    const words =
        value
            .normalize("NFD")
            .toLowerCase()
            .match(/[\p{L}\p{M}'’]+/gu) ?? [];
    for (const word of words) {
        const letters = [...word.matchAll(/(\p{L}|['’])(\p{M}*)/gu)].map((match) => ({
            letter: match[1],
            marks: [...match[2]],
        }));
        if (letters.map(({ letter, marks }) => letter + marks.join("")).join("") !== word)
            return "marks belong on vowels";
        let acute = 0,
            tone = 0;
        for (let i = 0; i < letters.length; i++) {
            const { letter, marks } = letters[i];
            const prev = letters[i - 1]?.letter,
                next = letters[i + 1]?.letter;
            if (letter === "'" || letter === "’") {
                if (marks.length) return "marks belong on vowels";
                continue;
            }
            if (
                !"abcdefghijklmnopqrstuvwxyz".includes(letter) ||
                letter === "x" ||
                (letter === "c" && next !== "h")
            )
                return "use only the letters of Rómandon (c occurs only in ch, and x is not used)";
            if (
                letter === "y" &&
                !(next && "aeiou".includes(next)) &&
                !(prev && "iu".includes(prev))
            )
                return "y is a consonant, not a vowel";
            for (const mark of marks) {
                if (!"aeiou".includes(letter)) return "marks belong on vowels";
                if (mark === "\u0301") acute++;
                else if (mark === "\u0300") {
                    if (!"aiou".includes(letter)) return "a grave belongs on a, i, o or u";
                } else if (mark === "\u0308") {
                    if (
                        !prev ||
                        !["ai", "au", "ei", "oi", "ou", "aa", "ii", "uu"].includes(prev + letter)
                    )
                        return "a diaeresis separates a vowel group";
                } else if (mark === "\u0302" || mark === "\u030c") {
                    tone++;
                    if (!"aiu".includes(letter) || next !== letter || letters[i + 1].marks.length)
                        return "a tone mark belongs on the first vowel of aa, ii or uu";
                } else return "use only the marks of Rómandon";
            }
        }
        if (acute > 1) return "a word carries at most one acute";
        if (tone > 1) return "a word carries at most one tone mark";
    }
    return undefined;
}

/** Authored in-world name fields and their frontmatter paths. */
export function romandonNameFields(name, type, subtype, lang) {
    if (!name || typeof name !== "object" || Array.isArray(name)) return [];
    if (!(
        DEMONYM_SUBTYPES[type]?.includes(subtype) ||
        (type === "being" && lang && !/^en(?:-|$)/i.test(lang))
    ))
        return [];
    const fields = [];
    const add = (value, path) => {
        if (typeof value === "string" && value.trim()) fields.push({ value, path });
    };
    for (const key of ["demonym", "given", "clan"]) add(name[key], [key]);
    for (const [code, forms] of Object.entries(name)) {
        if (/^en(?:-|$)/i.test(code) || ["full", "demonym", "given", "clan", "sort"].includes(code))
            continue;
        if (Array.isArray(forms)) forms.forEach((form, i) => add(form, [code, i]));
        else if (forms && typeof forms === "object") {
            for (const key of ["full", "demonym"]) add(forms[key], [code, key]);
            if (Array.isArray(forms.aliases))
                forms.aliases.forEach((form, i) => add(form, [code, "aliases", i]));
        }
    }
    if (
        typeof name.full === "string" &&
        nameFormLists(name).some(
            ([code, forms]) =>
                !/^en(?:-|$)/i.test(code) &&
                forms.some((form) => normalizeName(form) === normalizeName(name.full)),
        )
    )
        add(name.full, ["full"]);
    return fields;
}
