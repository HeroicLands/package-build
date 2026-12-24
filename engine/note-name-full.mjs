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
 * **A note record's `name.full`**, written where the note leaves it out. The
 * name a note prints is the first of:
 *
 * 1. its own `name.full`;
 * 2. the standard form of its one configured language: a list's first form,
 *    or a map's `full`;
 * 3. where several languages state a standard form, the one in the note's
 *    language, as {@link module:engine/note-language} resolves it through
 *    `data.lang`, its culture and its parents. The fallback language is never
 *    assumed here.
 *
 * The forms under `en` are English aliases of `full`, so no rule takes one.
 *
 * The pass runs once the content index has resolved every note's language,
 * and writes the name onto the record's `name`, never onto the file: the
 * frontmatter keeps what the author wrote, and every reader of a record reads
 * `name.full`. The record says so in `nameFullDerived: true`.
 *
 * Findings:
 *
 * - `frontmatter.name-unresolved`, an error at `name`: a `name` map with no
 *   `full` and no form that is the note's name. A missing `full` is never
 *   guessed.
 * - `frontmatter.name-full-redundant`, a warning at `name.full`: a `full` that
 *   repeats the form the note would print without it. A `full` repeating an
 *   `en` alias is `frontmatter.name-duplicate-full` instead.
 *
 * @module
 */

import fs from "node:fs";

import { canonicalKey, ownDocumentSystem } from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { replaceOutsideCode } from "./code-fences.mjs";
import { formatDiagnostic, positionOfFrontmatterPath } from "./diagnostics.mjs";
import { isNoteRecord, noteFile } from "./index-records.mjs";
import { asciiName } from "./name-sort.mjs";
import {
    FALLBACK_LANGUAGE,
    NAME_STRING_KEYS,
    normalizeName,
    standardForm,
    synthesizedNameFull,
} from "./name-forms.mjs";
import { statedNoteLanguage } from "./note-language.mjs";
import { WIKILINK, authoredLabel, parseWikilink } from "./wikilink-syntax.mjs";

const STRING_KEYS = new Set(NAME_STRING_KEYS);

/** A plain map. */
const isMap = (value) => !!value && typeof value === "object" && !Array.isArray(value);

/**
 * The codes of a note's name that state a standard form, in authored order.
 *
 * @param {Record<string, unknown>} name - A note's `name` map.
 * @returns {string[]} The codes.
 */
function standardCodes(name) {
    return Object.keys(name).filter(
        (code) =>
            !STRING_KEYS.has(code) &&
            code !== FALLBACK_LANGUAGE &&
            standardForm(name[code]) !== undefined,
    );
}

/**
 * Why a note's name resolves to no `name.full`, and what the author writes.
 *
 * @param {Record<string, unknown>} name - The note's `name` map.
 * @param {string|undefined} lang - The language the note states.
 * @returns {string} The message.
 */
function unresolvedMessage(name, lang) {
    const lead = "neither name.full nor a name in the note's language";
    const codes = standardCodes(name);
    if (!codes.length)
        return (
            `${lead}: write \`name.full\`, or the note's name under its language's code` +
            (Object.hasOwn(name, FALLBACK_LANGUAGE) ?
                `; the forms under \`name.${FALLBACK_LANGUAGE}\` are aliases of \`name.full\``
            :   "")
        );
    const named = `${codes.slice(0, -1).join(", ")} and ${codes.at(-1)}`;
    if (!lang)
        return (
            `${lead}: the note names its subject in ${named} but states no language; ` +
            "write `name.full`, or state data.lang on the note, its culture or a parent"
        );
    return (
        `${lead}: the note names its subject in ${named}, but its language is ${lang}; ` +
        `write \`name.full\`, or the note's name under \`name.${lang}\``
    );
}

/**
 * Write each note record's `name.full` where its note leaves it out, and report
 * a name that resolves to none and a `full` that repeats the name it would
 * resolve to.
 *
 * Runs after {@link module:engine/note-language.resolveNoteLanguages}, which
 * records the language each note states. A record's `name` is replaced, never
 * changed in place, so the authored frontmatter a record was spread from keeps
 * its own. A record whose `full` is derived carries `nameFullDerived: true`,
 * and {@link module:engine/name-forms.writtenName} gives a check of what the
 * author wrote the map without it. The documentation journal of a note takes
 * the note's name.
 *
 * @param {Array<Record<string, any>>} records - Index records. A note record
 *   whose `name` is absent or not a map is passed over: the frontmatter lint
 *   reports a `name` that is not a map.
 * @param {object} [options] - Options.
 * @param {string} [options.contentBase] - The content tree, for opening a note
 *   to locate a finding.
 * @param {object[]} [options.problems] - Receives each error. Omitted, the
 *   errors are collected and one Error lists them all.
 * @param {object[]} [options.warnings] - Receives each warning. Omitted, the
 *   warnings are dropped.
 * @param {Record<string, object>} [options.languages] - Configured language codes.
 * @param {Map<string, {raw: string}>} [options.parsed] - Notes already read,
 *   keyed by file.
 * @returns {Array<Record<string, any>>} The same records.
 * @throws {Error} When `problems` is omitted and a name resolves to none.
 */
export function synthesizeNameFulls(
    records,
    { contentBase, problems, warnings, parsed, languages } = {},
) {
    const findings = [];
    const report = (severity, rule, record, keyPath, message) => {
        const file = contentBase ? noteFile(contentBase, record) : record.file?.path;
        const raw =
            parsed?.get(file)?.raw ??
            (contentBase && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);
        findings.push({
            file,
            ...positionOfFrontmatterPath(raw, keyPath, { key: true }),
            severity,
            rule,
            message,
            ...((
                rule === "frontmatter.name-list-deprecated" &&
                record.package &&
                record.type &&
                isAddressSegment(String(record.shortcode ?? ""))
            ) ?
                {
                    address: canonicalKey(
                        record.package,
                        ownDocumentSystem(record.type),
                        record.type,
                        record.shortcode,
                    ),
                }
            :   {}),
        });
    };

    /** The name each note record prints, by type and shortcode. */
    const synthesized = new Map();
    const identity = (record) => `${record.type}\u0000${record.shortcode}`;
    for (const record of records) {
        if (!isNoteRecord(record) || !isMap(record.name)) continue;
        const name = record.name;
        for (const [code, forms] of Object.entries(name)) {
            if (
                code === FALLBACK_LANGUAGE ||
                !Object.hasOwn(languages ?? {}, code) ||
                !Array.isArray(forms) ||
                forms.some((form) => typeof form !== "string" || !form.trim())
            )
                continue;
            const replacement = forms.length && {
                full: forms[0],
                ...(forms.length > 1 ? { aliases: forms.slice(1) } : {}),
            };
            report(
                "warning",
                "frontmatter.name-list-deprecated",
                record,
                ["name", code],
                `\`name.${code}\` on ${record.shortcode} is a deprecated list; ` +
                    (replacement ?
                        `write \`name.${code}: ${JSON.stringify(replacement)}\``
                    :   "remove the empty entry"),
            );
        }
        const lang = statedNoteLanguage(record);
        const resolved = synthesizedNameFull(name, lang);
        if (Object.hasOwn(name, "full")) {
            if (
                typeof name.full === "string" &&
                resolved &&
                normalizeName(name.full) === normalizeName(resolved.full)
            )
                report(
                    "warning",
                    "frontmatter.name-full-redundant",
                    record,
                    ["name", "full"],
                    `\`name.full\` repeats the note's name under \`name.${resolved.code}\` ` +
                        `(${resolved.full}); leave it out`,
                );
            continue;
        }
        if (!resolved) {
            report(
                "error",
                "frontmatter.name-unresolved",
                record,
                ["name"],
                unresolvedMessage(name, lang),
            );
            continue;
        }
        record.name = { full: resolved.full, ...name };
        record.nameFullDerived = true;
        record.nameAscii = asciiName(resolved.full);
        synthesized.set(identity(record), resolved.full);
    }
    for (const record of records) {
        if (!record?.documents || !isMap(record.name) || Object.hasOwn(record.name, "full"))
            continue;
        const full = synthesized.get(identity(record));
        if (full === undefined) continue;
        record.name = { full, ...record.name };
        record.nameFullDerived = true;
        record.nameAscii = asciiName(full);
    }

    findings.sort(
        (a, b) =>
            String(a.file).localeCompare(String(b.file), "en") ||
            (a.line ?? 0) - (b.line ?? 0) ||
            (a.column ?? 0) - (b.column ?? 0),
    );
    warnings?.push(...findings.filter((finding) => finding.severity === "warning"));
    const errors = findings.filter((finding) => finding.severity === "error");
    if (problems) problems.push(...errors);
    else if (errors.length)
        throw Object.assign(new Error(errors.map(formatDiagnostic).join("\n")), {
            located: true,
        });
    return records;
}

/**
 * Whether a body holds a link whose label two resolvers give differently: a
 * link with an empty label, which takes its target's `name.full`, outside
 * code. Every form an Address is written in is read, the slash form and a
 * documentation journal's included, because each target goes to the resolvers
 * as written.
 *
 * @param {string} body - A note body.
 * @param {(target: string) => string|undefined} before - The labels the first
 *   pass gave.
 * @param {(target: string) => string|undefined} after - The labels the records
 *   give.
 * @returns {boolean} Whether any label differs.
 */
export function relabelsLinks(body, before, after) {
    let differs = false;
    replaceOutsideCode(String(body ?? ""), WIKILINK, (literal, inner) => {
        if (differs) return literal;
        const link = parseWikilink(inner, literal);
        if (link.labelled && authoredLabel(link) === null && link.target)
            differs = before(link.target) !== after(link.target);
        return literal;
    });
    return differs;
}
