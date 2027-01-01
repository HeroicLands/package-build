/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **What lint says about a note's spoiler spellings.**
 *
 * The parsers read the `spoiler` and `secret` spellings of a spoiler mark as
 * one (see {@link module:engine/spoiler-aliases}). Lint counts the marks a
 * note writes in the `secret` spelling and reports the count once, as a
 * warning, so an author can move the note to the `spoiler` spelling. A map
 * that states both `secret` and `spoiler` with different values is an error.
 *
 * @module
 */

import YAML from "yaml";
import { matchAllOutsideCode } from "./code-fences.mjs";
import { positionOfFrontmatterPath, splitFrontmatter } from "./diagnostics.mjs";
import { SPOILER, secretSpellingsInFrontmatter, spoilerKeyConflicts } from "./spoiler-aliases.mjs";

/** A word any spoiler spelling in frontmatter contains. */
const MARK_WORDS = /\b(?:secret|spoiler|gm)\b/i;

/** A `:::secret` block opener. */
const SECRET_BLOCK = /^ *:::secret(?=[ \t{]|$)/gm;

/** A braced attribute list: a heading's, a span's, a div's or a link's. */
const BRACES = /\{([^{}\n]*)\}/g;

/** A quoted attribute value, which may hold any text. */
const QUOTED = /"(?:\\.|[^"\\])*"/g;

/** The class `.secret` in an attribute list. */
const SECRET_CLASS = /(?:^|\s)\.secret(?=\s|$)/g;

/**
 * How many spoiler marks a body writes in the `secret` spelling: each
 * `:::secret` opener and each `.secret` class, outside code.
 *
 * @param {string} body - A note's Markdown body.
 * @returns {number} The count.
 */
export function secretSpellingsInBody(body) {
    const source = String(body ?? "");
    let count = matchAllOutsideCode(source, SECRET_BLOCK).length;
    for (const match of matchAllOutsideCode(source, BRACES))
        count += (match[1].replace(QUOTED, '""').match(SECRET_CLASS) ?? []).length;
    return count;
}

/**
 * The spoiler-spelling findings for one note.
 *
 * `frontmatter.spoiler-key-conflict` is an error at each map whose `secret` and
 * `spoiler` keys differ. `content.deprecated-spoiler-spelling` is one warning
 * for the note, counting its marks in the `secret` spelling.
 *
 * @param {{file?: string, raw?: string, body?: string}} note - The note as
 *   indexed, with its full source in `raw`.
 * @param {(rule: string) => object} ruleFields - The rule code and the note's
 *   address, as the caller writes them onto a finding.
 * @returns {object[]} The findings.
 */
export function spoilerSpellingFindings(note, ruleFields) {
    const raw = String(note.raw ?? "");
    const split = splitFrontmatter(raw);
    let data;
    try {
        // Frontmatter naming none of the three words holds no spelling to count.
        data = split && MARK_WORDS.test(split.yaml) ? YAML.parse(split.yaml) : undefined;
    } catch {
        // A frontmatter YAML cannot parse draws its own finding.
        data = undefined;
    }
    const findings = [];
    for (const keyPath of spoilerKeyConflicts(data))
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(raw, [...keyPath, SPOILER], { key: true }),
            severity: "error",
            ...ruleFields("frontmatter.spoiler-key-conflict"),
            message:
                `\`${keyPath.join(".")}\` states \`secret\` and \`spoiler\` with different ` +
                "values; the two keys are one flag, so keep one of them",
        });
    const count =
        secretSpellingsInFrontmatter(data) + secretSpellingsInBody(split ? split.body : note.body);
    if (count)
        findings.push({
            file: note.file,
            severity: "warning",
            ...ruleFields("content.deprecated-spoiler-spelling"),
            message:
                `${count} spoiler ${count === 1 ? "mark is" : "marks are"} written in the ` +
                "`secret` spelling; write `:::spoiler`, the class `.spoiler`, the key " +
                "`spoiler` and the tag `spoiler` in place of `:::secret`, `.secret`, the key " +
                "`secret` and the tag `gm`",
        });
    return findings;
}
