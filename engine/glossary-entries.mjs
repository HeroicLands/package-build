/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A culture's or an affiliation's own glossary terms: `data.glossary` on a
 * `lore` note of `subType: culture` or on an `affiliation`, a list of
 * `{ name, name_sort?, common?, definition?, pronunciation?, language? }`.
 *
 * An entry chooses a common word, gives a dictionary word a contextual
 * meaning, or defines a phrase, compound or term of art. An entry naming a
 * word of its resolved language carries that word's senses and class unless
 * its own `definition` supplies the sense. A rank or office can also be named.
 * Common marks, sort keys and pronunciation overrides belong to the entry's
 * own glossary.
 *
 * The shape is the inner-key check's; this check owns what an entry means:
 *
 * - an error on `data.glossary` written on a `lore` note that is not a
 *   culture, at the key;
 * - an error on two entries of one name, compared after NFC normalisation and
 *   case kept, at the second;
 * - an error on an invalid language address or a non-language note, at the value;
 * - a warning on an unresolved language reference, at the value or entry;
 * - an error on an entry with no stated or inherited language
 *   ({@link module:engine/glossary-language}), at the entry;
 * - a warning on an entry with no definition that names no term of the note, at
 *   its name;
 * - an error on a pronunciation that is not a respelling, at the value;
 * - a warning on a definition that only repeats the one sense it replaces, at
 *   the definition.
 *
 * @module
 */

import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import {
    addressKeyOf,
    entryLanguage,
    glossaryName,
    isCultureNote,
    noteTerms,
} from "./culture-reach.mjs";
import { pronunciationProblem } from "./word-terms.mjs";
import { noteLang } from "./glossary-language.mjs";
import { canonicalKey, isAddressTuple, ownDocumentSystem } from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { referenceSeverity } from "./reference-warnings.mjs";

/** Whether a value is a plain map. */
const isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Return the indexed owner's address only when its authored identity agrees. */
function ownerAddress(note, pkg) {
    const fm = note?.fm ?? note;
    if (
        !isAddressSegment(pkg) ||
        !isAddressSegment(fm?.type) ||
        !isAddressSegment(fm?.shortcode) ||
        (fm.package && fm.package !== pkg)
    )
        return undefined;
    const system = ownDocumentSystem(fm.type);
    const expected = canonicalKey(pkg, system, fm.type, fm.shortcode);
    const supplied = note?.address;
    if (typeof supplied === "string") return supplied === expected ? expected : undefined;
    if (
        isAddressTuple(supplied) &&
        supplied.package === pkg &&
        supplied.system === system &&
        supplied.type === fm.type &&
        supplied.shortcode === fm.shortcode
    )
        return expected;
    return undefined;
}

/**
 * Check a culture's or an affiliation's `data.glossary`.
 *
 * @typedef {object} GlossaryFinding
 * @property {string|undefined} file - Source file, when available.
 * @property {number} [line] - Source line, when available.
 * @property {number} [column] - Source column, when available.
 * @property {"error"|"warning"} severity - Finding severity.
 * @property {string} rule - Diagnostic rule code.
 * @property {string} [address] - Verified address of the owning note.
 * @property {string} message - Description of the finding.
 *
 * @param {object} note - A `lore` or `affiliation` note.
 * @param {{index?: object, addressContext?: {package?: string}}} [context]
 *   The index supplies terms and languages. The address context supplies the
 *   owning package when reference checks are disabled.
 * @returns {GlossaryFinding[]} The findings.
 */
export function checkGlossary(note, { index, addressContext } = {}) {
    const data = note?.fm?.data;
    if (!isMap(data) || data.glossary === undefined || data.glossary === null) return [];
    const raw = note.raw ?? "";
    const address = ownerAddress(note, index?.contentPackage ?? addressContext?.package);
    /** @returns {GlossaryFinding} */
    const at = (path, severity, rule, message, key = false) => ({
        file: note.file,
        ...positionOfFrontmatterPath(raw, ["data", "glossary", ...path], { key }),
        severity: severity === "error" ? referenceSeverity(rule) : severity,
        rule,
        ...(address ? { address } : {}),
        message,
    });
    const type = String(note?.type ?? note?.fm?.type ?? "").toLowerCase();
    if (type !== "affiliation" && !isCultureNote(note))
        return [
            at(
                [],
                "error",
                "glossary.owner-type",
                "`data.glossary` states a culture's own glossary terms, and this note's " +
                    "`subType` is not `culture`",
                true,
            ),
        ];
    if (!Array.isArray(data.glossary)) return [];

    const findings = [];
    const hasTerms = Boolean(index?.notes);
    const seen = new Set();
    data.glossary.forEach((entry, i) => {
        if (!isMap(entry) || typeof entry.name !== "string" || !entry.name.trim()) return;
        const name = glossaryName(entry.name);
        if (seen.has(name)) {
            findings.push(
                at(
                    [i, "name"],
                    "error",
                    "glossary.duplicate-name",
                    `\`${entry.name}\` stands twice in this glossary; one entry says ` +
                        "everything the note says of a term",
                ),
            );
            return;
        }
        seen.add(name);
        if (typeof entry.pronunciation === "string") {
            const problem = pronunciationProblem(entry.pronunciation);
            if (problem)
                findings.push(
                    at(
                        [i, "pronunciation"],
                        "error",
                        "glossary.pronunciation",
                        `\`data.glossary[${i}].pronunciation\` is not a respelling: ${problem}`,
                    ),
                );
        }
        if (!hasTerms) return;
        const stated = entry.language !== undefined && entry.language !== null;
        const named = stated ? languageProblem(index, entry.language) : undefined;
        if (named) {
            findings.push(at([i, "language"], "error", named.rule, named.message));
            return;
        }
        const language = entryLanguage(index, note, entry);
        if (!language) {
            findings.push(
                at(
                    [i],
                    "error",
                    note.statedLanguage ?
                        "glossary.language-default-unresolved"
                    :   "glossary.language-missing",
                    `\`${entry.name}\` resolves to no language: the entry states no ` +
                        "`language`, and the note's language" +
                        (noteLang(note) ? ` ${noteLang(note)}` : "") +
                        " has no `note` in `languages:`; state `language` on the entry, or " +
                        "`data.lang` on the note naming a language with a note",
                ),
            );
            return;
        }
        const senses = noteTerms(index, note, entry).get(name);
        const defined = typeof entry.definition === "string" && entry.definition.trim() !== "";
        if (!defined && !senses)
            findings.push(
                at(
                    [i, "name"],
                    "error",
                    "glossary.term-missing",
                    `\`${entry.name}\` names nothing: it is no word of its resolved language ` +
                        "and no rank or office that reaches this note, and the entry gives no " +
                        "`definition` to make it a term",
                ),
            );
        else if (defined && senses?.length === 1 && senses[0].trim() === entry.definition.trim())
            findings.push(
                at(
                    [i, "definition"],
                    "warning",
                    "glossary.definition-redundant",
                    `the definition of \`${entry.name}\` repeats the one sense it replaces; ` +
                        "leave `definition` out",
                ),
            );
    });
    return findings;
}

/**
 * Why an entry's `language` names no language skill, or `undefined` when it
 * names one.
 *
 * @param {object} index - The link index.
 * @param {unknown} value - The entry's `language`.
 * @returns {{rule: string, message: string}|undefined}
 */
function languageProblem(index, value) {
    const key = addressKeyOf(value, index, "skill");
    if (!key)
        return {
            rule: "glossary.language-address",
            message: `\`language\` is not an Address: ${JSON.stringify(value)}`,
        };
    const target = index.addressHit?.(key);
    if (!target)
        return {
            rule: "glossary.language-unresolved",
            message:
                `\`language\` names ${key}, which does not resolve in this package or its declared ` +
                "dependencies",
        };
    const fm = target.fm ?? target;
    if (String(fm.type ?? "").toLowerCase() === "skill" && fm.subType === "language")
        return undefined;
    return {
        rule: "glossary.language-type",
        message: `\`language\` names ${key}, which is not a skill whose subType is language`,
    };
}
