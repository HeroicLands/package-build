/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Rewrite a note's spoiler marks from the `secret` spelling to the `spoiler`
 * spelling.**
 *
 * The rewrite changes one token at a time, and only at a position one of the
 * engine's own readers reports:
 *
 * | Mark | Reader | Before | After |
 * | --- | --- | --- | --- |
 * | a block opener | {@link scanBlocks} | `:::secret` | `:::spoiler` |
 * | a class on a div opener | {@link scanBlocks} | `{.secret}` | `{.spoiler}` |
 * | a class on a heading | {@link scanHeadingAttributes} | `{.secret}` | `{.spoiler}` |
 * | a class on a span | {@link scanSpans} | `[text]{.secret}` | `[text]{.spoiler}` |
 * | a class on a wikilink | {@link parseWikilink} | `[[a\|b]]{.secret}` | `[[a\|b]]{.spoiler}` |
 * | a flag key | a `yaml` document at {@link SPOILER_FLAG_PATHS} | `secret: true` | `spoiler: true` |
 *
 * The `gm` tag and SQL are never rewritten.
 *
 * A reader skips code, so a `:::secret` line inside a fence stays as written.
 * Prose, titles, quoted attribute values, ids such as `{#harbor-secret}`,
 * shortcodes and paths are never positions a reader reports, so none of them
 * changes. The edits apply from the end of the file backwards, so each offset
 * stays valid, and a second run finds nothing to change.
 *
 * A `secret` spelling the rewrite cannot place is reported, not guessed at:
 * after the rewrite, the engine's own count of `secret` spellings must be zero
 * for the note to be clean.
 *
 * {@link proveSpoilerMigration} checks one rewritten note: the text differs
 * from the original only at the reported tokens, and the front matter, blocks,
 * headings, spans, wikilinks and SQL parse the same before and after.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

import YAML, { isAlias, isMap, isScalar, isSeq } from "yaml";

import { matchAllOutsideCode } from "./code-fences.mjs";
import { BLOCK_CONTAINERS, scanBlocks } from "./content-blocks.mjs";
import { scanSpans } from "./content-spans.mjs";
import { splitFrontmatter } from "./diagnostics.mjs";
import { parseExtensionAttributes } from "./extension-attributes.mjs";
import { formatNoteFrontmatter } from "./note-format.mjs";
import {
    HEADING_LINE,
    scanHeadingAttributes,
    splitHeadingAttributes,
} from "./heading-attributes.mjs";
import { sqlQueriesInMarkdown } from "./markdown-expressions.mjs";
import {
    SECRET,
    SPOILER,
    SPOILER_FLAG_PATHS,
    normalizeSpoilerFrontmatter,
    secretSpellingsInFrontmatter,
} from "./spoiler-aliases.mjs";
import { secretSpellingsInBody } from "./spoiler-spellings.mjs";
import { findSqlBlocks } from "./sql-tables.mjs";
import { WIKILINK, parseWikilink } from "./wikilink-syntax.mjs";

/**
 * The kinds of edit, in the order a report lists them.
 *
 * @type {readonly string[]}
 */
export const SPOILER_EDIT_KINDS = Object.freeze([
    "block",
    "block-class",
    "heading-class",
    "span-class",
    "link-class",
    "flag",
]);

/** {@link HEADING_LINE} with match indices. */
const HEADING_AT = new RegExp(HEADING_LINE.source, "d");

/** A heading's trailing attribute braces, as the heading reader finds them. */
const HEADING_SUFFIX = /^(.*?)\s*\{([^}\n]*)\}\s*$/d;

/** A named block opener, as the block scanner reads it. */
const NAMED_OPENER = /^ *:::([A-Za-z][A-Za-z0-9-]*)(?:\s+(.*))?$/d;

/** A div opener, as the block scanner reads it. */
const DIV_OPENER = /^ *:::\s+(\{.*)$/d;

/** Offsets where each line of a text starts. */
function lineStarts(text) {
    const starts = [0];
    for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1))
        starts.push(at + 1);
    return starts;
}

/** The 1-based line and column of an offset. */
function locate(starts, offset) {
    let lo = 0,
        hi = starts.length;
    while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1;
        if (starts[mid] <= offset) lo = mid;
        else hi = mid;
    }
    return { line: lo + 1, column: offset - starts[lo] + 1 };
}

/**
 * Each class in a braced attribute list, with its offsets.
 *
 * Walks the grammar {@link parseExtensionAttributes} reads: whitespace
 * separates items, and a quoted value may hold any text, spaces and `.secret`
 * included, so a class is never found inside one.
 *
 * @param {string} text - The text inside the braces.
 * @returns {Array<{name: string, start: number, end: number}>} Offsets of the
 *   class name, after its dot.
 */
function classTokens(text) {
    const found = [];
    let at = 0;
    const skipWord = () => {
        while (at < text.length && !/\s/.test(text[at])) at++;
    };
    while (at < text.length) {
        while (/\s/.test(text[at] ?? "")) at++;
        if (at >= text.length) break;
        const start = at;
        if (text[at] === "#" || text[at] === ".") {
            skipWord();
            if (text[start] === ".")
                found.push({ name: text.slice(start + 1, at), start: start + 1, end: at });
            continue;
        }
        const key = /^[A-Za-z][A-Za-z0-9_-]*/.exec(text.slice(at))?.[0];
        if (!key || text[at + key.length] !== "=") {
            skipWord();
            continue;
        }
        at += key.length + 1;
        if (text[at] === '"') {
            at++;
            while (at < text.length) {
                if (text[at] === '"') {
                    at++;
                    break;
                }
                if (text[at] === "\\" && ["\\", '"'].includes(text[at + 1])) at++;
                at++;
            }
        }
        skipWord();
    }
    return found;
}

/**
 * The edit for the `.secret` class in one attribute list, or the reason there
 * is none.
 *
 * @param {object} site
 * @param {string} site.inner - The text inside the braces.
 * @param {number} site.offset - The file offset of `inner`.
 * @param {string[]} site.classes - The classes the engine's reader found,
 *   `spoiler` already read as `secret`.
 * @param {string} site.kind - The edit kind.
 * @returns {{edits: object[], problems: Array<{offset: number, rule: string, message: string}>}}
 */
function classEdit({ inner, offset, classes, kind }) {
    if (!classes.includes(SECRET)) return { edits: [], problems: [] };
    const tokens = classTokens(inner);
    const secret = tokens.filter((token) => token.name === SECRET);
    if (!secret.length && tokens.some((token) => token.name === SPOILER))
        return { edits: [], problems: [] };
    if (tokens.some((token) => token.name === SPOILER))
        return {
            edits: [],
            problems: [
                {
                    rule: "migrate.spoiler-unplaced",
                    offset,
                    message: "an attribute list writes both `.secret` and `.spoiler`",
                },
            ],
        };
    if (secret.length !== 1)
        return {
            edits: [],
            problems: [
                {
                    rule: "migrate.spoiler-unplaced",
                    offset,
                    message: "an attribute list's `.secret` class could not be placed",
                },
            ],
        };
    const [token] = secret;
    return {
        edits: [
            {
                kind,
                start: offset + token.start,
                end: offset + token.end,
                from: SECRET,
                to: SPOILER,
            },
        ],
        problems: [],
    };
}

/**
 * Every well-formed block in a body, nested blocks included, with its 0-based
 * body line.
 *
 * {@link scanBlocks} reports the outermost blocks; the body of each container
 * is scanned again for the blocks inside it.
 */
function allBlocks(lines, first = 0, found = []) {
    const scan = scanBlocks(lines.join("\n"));
    for (const block of scan.blocks) {
        found.push({ ...block, line: first + block.start, endLine: first + block.end });
        if (BLOCK_CONTAINERS.includes(block.name))
            allBlocks(lines.slice(block.start + 1, block.end), first + block.start + 1, found);
    }
    return found;
}

/** Edits to block openers: the `secret` name and a `.secret` class. */
function blockEdits(body, bodyOffset, lines, starts) {
    const edits = [],
        problems = [];
    for (const block of allBlocks(lines)) {
        const text = lines[block.line];
        const lineOffset = bodyOffset + starts[block.line];
        const named = NAMED_OPENER.exec(text);
        const div = named ? null : DIV_OPENER.exec(text);
        if (named?.[1] === SECRET) {
            const [start, end] = named.indices[1];
            edits.push({
                kind: "block",
                start: lineOffset + start,
                end: lineOffset + end,
                from: SECRET,
                to: SPOILER,
            });
        }
        const rawAt = named ? named.indices[2] : div?.indices[1];
        if (!rawAt) continue;
        const raw = text.slice(rawAt[0], rawAt[1]);
        const trimmed = raw.trim();
        if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) continue;
        const braceAt = rawAt[0] + (raw.length - raw.trimStart().length);
        const result = classEdit({
            inner: trimmed.slice(1, -1),
            offset: lineOffset + braceAt + 1,
            classes: block.classes ?? [],
            kind: "block-class",
        });
        edits.push(...result.edits);
        problems.push(...result.problems);
    }
    return { edits, problems };
}

/** Edits to the `.secret` class on headings. */
function headingEdits(body, bodyOffset, lines, starts) {
    const edits = [],
        problems = [];
    for (const heading of scanHeadingAttributes(body).headings) {
        if (!heading.classes.includes(SECRET)) continue;
        const index = heading.line - 1;
        const text = lines[index];
        const match = HEADING_AT.exec(text);
        const suffix = match && HEADING_SUFFIX.exec(match[2]);
        const parsed = match && splitHeadingAttributes(match[2]);
        if (!suffix || !parsed?.braces || !isDeepStrictEqual(parsed.classes, heading.classes)) {
            problems.push({
                rule: "migrate.spoiler-unplaced",
                offset: bodyOffset + starts[index],
                message: "a heading's `.secret` class could not be placed",
            });
            continue;
        }
        const result = classEdit({
            inner: suffix[2],
            offset: bodyOffset + starts[index] + match.indices[2][0] + suffix.indices[2][0],
            classes: heading.classes,
            kind: "heading-class",
        });
        edits.push(...result.edits);
        problems.push(...result.problems);
    }
    return { edits, problems };
}

/** The classes a span's attribute list names. */
function spanClasses(span) {
    return span.attrs
        .filter(([key]) => key === "class")
        .flatMap(([, value]) => value.split(/\s+/))
        .filter(Boolean);
}

/** Edits to the `.secret` class on bracketed spans. */
function spanEdits(body, bodyOffset) {
    const edits = [],
        problems = [];
    for (const span of scanSpans(body).spans) {
        const classes = spanClasses(span);
        if (!classes.includes(SECRET)) continue;
        const open = span.contentEnd + 1;
        if (body[span.contentEnd] !== "]" || body[open] !== "{" || body[span.end - 1] !== "}") {
            problems.push({
                rule: "migrate.spoiler-unplaced",
                offset: bodyOffset + span.start,
                message: "a span's `.secret` class could not be placed",
            });
            continue;
        }
        const inner = body.slice(open + 1, span.end - 1);
        const parsed = parseExtensionAttributes(inner);
        if (parsed.problems.length) {
            problems.push({
                rule: "migrate.spoiler-unplaced",
                offset: bodyOffset + span.start,
                message: "a span's attribute list does not parse",
            });
            continue;
        }
        const result = classEdit({
            inner,
            offset: bodyOffset + open + 1,
            classes: parsed.classes,
            kind: "span-class",
        });
        edits.push(...result.edits);
        problems.push(...result.problems);
    }
    return { edits, problems };
}

/** Each wikilink outside code, with its trailing attribute list. */
function wikilinks(body) {
    return matchAllOutsideCode(body, WIKILINK).map((match) => {
        const literal = match[0];
        const braces = literal.indexOf("]]") + 2;
        const parsed = parseWikilink(match[1], literal);
        return { index: match.index, literal, braces, parsed };
    });
}

/** Edits to the `.secret` class on wikilinks. */
function linkEdits(body, bodyOffset) {
    const edits = [],
        problems = [];
    for (const { index, literal, braces, parsed } of wikilinks(body)) {
        if (literal[braces] !== "{" || !parsed.attributes) continue;
        const result = classEdit({
            inner: literal.slice(braces + 1, -1),
            offset: bodyOffset + index + braces + 1,
            classes: parsed.attributes.classes,
            kind: "link-class",
        });
        edits.push(...result.edits);
        problems.push(...result.problems);
    }
    return { edits, problems };
}

/** Whether a key path names a map a `secret` flag may be written in. */
function flagPosition(at) {
    return SPOILER_FLAG_PATHS.some(
        (path) =>
            path.length === at.length &&
            path.every((segment, index) => segment === "*" || segment === String(at[index])),
    );
}

/** Whether a key path leads to a flag position. */
function leadsToFlag(at) {
    return SPOILER_FLAG_PATHS.some(
        (path) =>
            path.length > at.length &&
            at.every((segment, index) => path[index] === "*" || path[index] === String(segment)),
    );
}

/**
 * The edit renaming one scalar's text, when its source holds exactly the
 * expected word, bare or quoted.
 */
function scalarEdit(yaml, node, word, offset, kind) {
    const [start, end] = node.range;
    const source = yaml.slice(start, end);
    const quoted = node.type === "QUOTE_DOUBLE" || node.type === "QUOTE_SINGLE";
    if (source === word && !quoted)
        return { kind, start: offset + start, end: offset + end, from: word, to: SPOILER };
    if (quoted && source.slice(1, -1) === word)
        return { kind, start: offset + start + 1, end: offset + end - 1, from: word, to: SPOILER };
    return null;
}

/** Edits to the front matter's `secret` flag keys. */
function frontmatterEdits(yaml, offset) {
    const edits = [],
        problems = [];
    const doc = YAML.parseDocument(yaml);
    if (doc.errors.length) return { edits, problems, error: doc.errors[0].message };
    if (!isMap(doc.contents)) return { edits, problems };
    const visit = (node, at) => {
        if (isAlias(node)) return;
        if (flagPosition(at) && isMap(node)) {
            const keyed = (name) =>
                node.items.filter((pair) => isScalar(pair.key) && pair.key.value === name);
            const secret = keyed(SECRET).filter(
                (pair) => pair.value === null || isScalar(pair.value),
            );
            for (const pair of keyed(SECRET).filter((pair) => !secret.includes(pair)))
                problems.push({
                    rule: "migrate.spoiler-unplaced",
                    offset: offset + pair.key.range[0],
                    message: "a `secret` key whose value is not a scalar is no flag, so it stays",
                    uncounted: true,
                });
            if (secret.length && keyed(SPOILER).length)
                problems.push({
                    rule: "migrate.spoiler-unplaced",
                    offset: offset + secret[0].key.range[0],
                    message: `\`${at.join(".")}\` states both \`secret\` and \`spoiler\``,
                });
            else
                for (const pair of secret) {
                    const edit = scalarEdit(yaml, pair.key, SECRET, offset, "flag");
                    if (edit) edits.push(edit);
                    else
                        problems.push({
                            rule: "migrate.spoiler-unplaced",
                            offset: offset + pair.key.range[0],
                            message: "a `secret` key could not be placed",
                        });
                }
        }
        if (!leadsToFlag(at)) return;
        if (isSeq(node)) node.items.forEach((item, index) => visit(item, [...at, index]));
        else if (isMap(node))
            for (const pair of node.items)
                if (isScalar(pair.key) && typeof pair.key.value === "string")
                    visit(pair.value, [...at, pair.key.value]);
    };
    for (const pair of doc.contents.items) {
        if (!isScalar(pair.key) || typeof pair.key.value !== "string") continue;
        visit(pair.value, [pair.key.value]);
    }
    return { edits, problems };
}

/** A `:::secret` opener, as the engine's count of `secret` spellings finds it. */
const SECRET_OPENER = /^ *:::secret(?=[ \t{]|$)/gm;

/** A braced attribute list, as the engine's count of `secret` spellings finds it. */
const ATTRIBUTE_BRACES = /\{([^{}\n]*)\}/g;

/** A quoted attribute value, masked before a class is looked for. */
const QUOTED_VALUE = /"(?:\\.|[^"\\])*"/g;

/** The class `.secret` in an attribute list. */
const SECRET_CLASS = /(^|\s)\.secret(?=\s|$)/g;

/**
 * The offset of each `secret` spelling in a body that the engine's count
 * finds: each `:::secret` opener and each `.secret` class, outside code.
 *
 * @param {string} body - A note's Markdown body.
 * @returns {number[]} Body offsets, in order.
 */
function secretSpellingOffsets(body) {
    const found = matchAllOutsideCode(body, SECRET_OPENER).map(
        (match) => match.index + match[0].indexOf(":::"),
    );
    for (const match of matchAllOutsideCode(body, ATTRIBUTE_BRACES)) {
        const masked = match[1].replace(QUOTED_VALUE, (quoted) => " ".repeat(quoted.length));
        for (const hit of masked.matchAll(SECRET_CLASS))
            found.push(match.index + 1 + hit.index + hit[1].length);
    }
    return found.sort((a, b) => a - b);
}

/**
 * The offset in the original text of an offset in the rewritten one.
 *
 * @param {Array<{start: number, end: number, from: string, to: string}>} edits - Sorted.
 */
function originalOffset(edits) {
    return (offset) => {
        let shift = 0;
        for (const edit of edits) {
            if (edit.start + shift + edit.to.length > offset) break;
            shift += edit.to.length - edit.from.length;
        }
        return offset - shift;
    };
}

/**
 * How many `secret` flag keys parsed front matter states, as the engine counts
 * them. The `tags` value is set aside: the `gm` tag is not a `secret` spelling.
 *
 * @param {unknown} data - Front matter as YAML parses it.
 * @returns {number} The count.
 */
function flagSpellings(data) {
    if (data === null || typeof data !== "object" || Array.isArray(data)) return 0;
    return secretSpellingsInFrontmatter({ ...data, tags: undefined });
}

/** The parts of a note: its front matter and body, with their file offsets. */
function noteParts(raw) {
    const split = splitFrontmatter(raw);
    if (!split) return { yaml: null, yamlOffset: 0, body: raw, bodyOffset: 0 };
    const yamlOffset = raw.startsWith("---\r\n") ? 5 : 4;
    return {
        yaml: split.yaml,
        yamlOffset,
        body: split.body,
        bodyOffset: raw.length - split.body.length,
    };
}

/** A text with edits applied, from the last to the first. */
function applyEdits(text, edits) {
    let out = text;
    for (const edit of [...edits].sort((a, b) => b.start - a.start))
        out = out.slice(0, edit.start) + edit.to + out.slice(edit.end);
    return out;
}

/**
 * Rewrite one note's `secret` spellings to the `spoiler` spelling.
 *
 * @param {string} raw - The note's full source.
 * @returns {{text: string, edits: Array<{kind: string, start: number, end: number, from: string, to: string, line: number, column: number}>,
 *   problems: Array<{line: number, column: number, rule: string, message: string}>, error?: string}}
 *   The rewritten source, each edit with its offsets into `raw`, and each
 *   `secret` spelling left in place with why. `error` says why the note was
 *   not read at all; `text` is then `raw`.
 */
export function migrateSpoilerSource(raw) {
    const source = String(raw ?? "");
    const starts = lineStarts(source);
    const { yaml, yamlOffset, body, bodyOffset } = noteParts(source);
    const edits = [],
        problems = [];
    let frontUnplaced = 0;
    if (yaml !== null) {
        const front = frontmatterEdits(yaml, yamlOffset);
        if (front.error)
            return {
                text: source,
                edits: [],
                problems: [],
                error: `front matter does not parse: ${front.error}`,
            };
        edits.push(...front.edits);
        problems.push(...front.problems);
        frontUnplaced = front.problems.filter((problem) => !problem.uncounted).length;
    }
    const lines = body.split(/\r?\n/);
    const bodyStarts = lineStarts(body);
    for (const result of [
        blockEdits(body, bodyOffset, lines, bodyStarts),
        headingEdits(body, bodyOffset, lines, bodyStarts),
        spanEdits(body, bodyOffset),
        linkEdits(body, bodyOffset),
    ]) {
        edits.push(...result.edits);
        problems.push(...result.problems);
    }
    const placedLines = new Set(problems.map((problem) => locate(starts, problem.offset).line));
    const unique = [];
    for (const edit of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
        const last = unique.at(-1);
        if (last && last.start === edit.start && last.end === edit.end) continue;
        if (last && edit.start < last.end) {
            problems.push({
                rule: "migrate.spoiler-unplaced",
                offset: edit.start,
                message: "two readers place overlapping edits",
            });
            continue;
        }
        unique.push(edit);
    }
    const text = applyEdits(source, unique);
    const after = noteParts(text);
    if (after.yaml !== null) {
        let left = 0;
        try {
            left = flagSpellings(YAML.parse(after.yaml));
        } catch {
            // The front matter parsed before the rewrite, and a rename of a scalar keeps it parsing.
        }
        if (left > frontUnplaced)
            problems.push({
                rule: "migrate.spoiler-unplaced",
                offset: yamlOffset,
                message: `${left - frontUnplaced} \`secret\` spelling(s) remain in the front matter that no reader placed`,
            });
    }
    const original = originalOffset(unique);
    for (const offset of secretSpellingOffsets(after.body)) {
        const at = original(after.bodyOffset + offset);
        if (placedLines.has(locate(starts, at).line)) continue;
        problems.push({
            rule: "migrate.spoiler-unplaced",
            offset: at,
            message: "a `secret` spelling remains that no reader placed",
        });
    }
    return {
        text,
        edits: unique.map((edit) => ({ ...edit, ...locate(starts, edit.start) })),
        problems: problems
            .map(({ offset, rule, message }) => ({ ...locate(starts, offset), rule, message }))
            .sort((a, b) => a.line - b.line || a.column - b.column),
    };
}

/**
 * The offset in the rewritten text of an offset in the original.
 *
 * @param {Array<{start: number, end: number, from: string, to: string}>} edits - Sorted.
 */
function offsetMapper(edits) {
    return (offset) => {
        let shift = 0;
        for (const edit of edits) {
            if (edit.end > offset) break;
            shift += edit.to.length - edit.from.length;
        }
        return offset + shift;
    };
}

/** Each block's parsed shape, without its body text. */
function blockShapes(body) {
    const lines = body.split(/\r?\n/);
    const scan = scanBlocks(body);
    return {
        blocks: allBlocks(lines).map(({ line, endLine, name, title, id, classes, attributes }) => ({
            line,
            endLine,
            name,
            title,
            id,
            classes,
            attributes,
        })),
        errors: scan.errors.map(({ line, rule, message }) => ({ line, rule, message })),
        unsafe: scan.unsafeSecrets.map(({ line }) => line),
    };
}

/** Each span's parsed shape, with its offsets passed through `map`. */
function spanShapes(body, map) {
    const scan = scanSpans(body);
    return {
        spans: scan.spans.map((span) => ({
            start: map(span.start),
            end: map(span.end),
            line: span.line,
            id: span.id,
            attrs: span.attrs,
        })),
        errors: scan.errors.map(({ line, rule, message }) => ({ line, rule, message })),
    };
}

/** Each wikilink's parsed shape, with its offset passed through `map`. */
function linkShapes(body, map) {
    return wikilinks(body).map(({ index, parsed }) => ({
        index: map(index),
        inner: parsed.inner,
        target: parsed.target,
        anchor: parsed.anchor,
        display: parsed.display,
        attributes:
            parsed.attributes ?
                {
                    id: parsed.attributes.id,
                    classes: parsed.attributes.classes,
                    values: parsed.attributes.values,
                    problems: parsed.attributes.problems,
                }
            :   null,
    }));
}

/**
 * Check that a rewritten note is the original with only the reported tokens
 * substituted, and that it parses to the same marks.
 *
 * @param {string} before - The original source.
 * @param {string} after - The rewritten source.
 * @param {Array<{kind: string, start: number, end: number, from: string, to: string}>} edits
 *   The edits {@link migrateSpoilerSource} reported, with offsets into `before`.
 * @returns {string[]} Each way the proof fails; empty when it holds.
 */
export function proveSpoilerMigration(before, after, edits) {
    const failures = [];
    const sorted = [...edits].sort((a, b) => a.start - b.start);
    let from = 0,
        to = 0;
    for (const edit of sorted) {
        const gap = edit.start - from;
        if (gap < 0) {
            failures.push("two edits overlap");
            return failures;
        }
        if (before.slice(from, edit.start) !== after.slice(to, to + gap)) {
            failures.push(
                `the text differs outside the reported edits before offset ${edit.start}`,
            );
            return failures;
        }
        to += gap;
        if (edit.from !== SECRET || edit.to !== SPOILER)
            failures.push(`an edit substitutes \`${edit.to}\` for \`${edit.from}\``);
        if (
            before.slice(edit.start, edit.end) !== edit.from ||
            after.slice(to, to + edit.to.length) !== edit.to
        ) {
            failures.push(
                `the text at offset ${edit.start} is not the reported \`${edit.from}\` to \`${edit.to}\``,
            );
            return failures;
        }
        to += edit.to.length;
        from = edit.end;
    }
    if (before.slice(from) !== after.slice(to)) {
        failures.push("the text differs after the last reported edit");
        return failures;
    }
    const map = offsetMapper(sorted);
    const old = noteParts(before),
        next = noteParts(after);
    const bodyMap = (offset) => map(old.bodyOffset + offset) - next.bodyOffset;
    const same = (name, a, b) => {
        if (!isDeepStrictEqual(a, b))
            failures.push(`the ${name} parse differently after the rewrite`);
    };
    let oldData = {},
        nextData = {};
    if ((old.yaml === null) !== (next.yaml === null))
        failures.push("the front matter fence changed");
    else if (old.yaml !== null) {
        try {
            oldData = YAML.parse(old.yaml) ?? {};
            nextData = YAML.parse(next.yaml) ?? {};
            same(
                "front matter",
                normalizeSpoilerFrontmatter(oldData),
                normalizeSpoilerFrontmatter(nextData),
            );
        } catch (error) {
            failures.push(`the front matter does not parse: ${error.message}`);
        }
    }
    same("blocks", blockShapes(old.body), blockShapes(next.body));
    same("headings", scanHeadingAttributes(old.body), scanHeadingAttributes(next.body));
    same(
        "spans",
        spanShapes(old.body, bodyMap),
        spanShapes(next.body, (offset) => offset),
    );
    same(
        "wikilinks",
        linkShapes(old.body, bodyMap),
        linkShapes(next.body, (offset) => offset),
    );
    const oldFences = findSqlBlocks(old.body),
        nextFences = findSqlBlocks(next.body);
    const oldInline = sqlQueriesInMarkdown(old.body, normalizeSpoilerFrontmatter(oldData)),
        nextInline = sqlQueriesInMarkdown(next.body, normalizeSpoilerFrontmatter(nextData));
    if (
        !isDeepStrictEqual(
            oldFences.map((fence) => [fence.line, fence.query]),
            nextFences.map((fence) => [fence.line, fence.query]),
        ) ||
        !isDeepStrictEqual(oldInline, nextInline)
    )
        failures.push("the SQL reads differently after the rewrite");
    const counted = (text) => {
        const parts = noteParts(text);
        let count = secretSpellingsInBody(parts.body);
        if (parts.yaml !== null)
            try {
                count += flagSpellings(YAML.parse(parts.yaml));
            } catch {
                // The front matter check above reports a parse failure.
            }
        return count;
    };
    if (counted(before) - counted(after) !== sorted.length)
        failures.push(
            `the engine counts ${counted(before) - counted(after)} fewer \`secret\` spellings, not ${sorted.length}`,
        );
    return failures;
}

/** Every Markdown file under a directory, skipping hidden directories and `node_modules`. */
function markdownFiles(dir, found = []) {
    for (const entry of fs
        .readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) markdownFiles(full, found);
        else if (entry.isFile() && entry.name.endsWith(".md")) found.push(full);
    }
    return found;
}

/**
 * Rewrite the `secret` spellings of every note under the given paths.
 *
 * Each note is proved with {@link proveSpoilerMigration} before it is written,
 * and a note whose proof fails is left as it was.
 *
 * @param {string[]} paths - Files and directories. A directory contributes
 *   every `.md` file below it.
 * @param {object} [options]
 * @param {boolean} [options.check=false] - Prove and count without writing.
 * @returns {{files: number, changed: string[], counts: Record<string, number>,
 *   findings: Array<{file: string, line?: number, column?: number, severity: string, rule: string, message: string}>}}
 */
export function migrateSpoilerFiles(paths, { check = false } = {}) {
    const files = [];
    for (const entry of paths) {
        const stat = fs.statSync(entry, { throwIfNoEntry: false });
        if (!stat) throw new Error(`${entry} does not exist`);
        if (stat.isDirectory()) markdownFiles(entry, files);
        else files.push(entry);
    }
    const counts = Object.fromEntries(SPOILER_EDIT_KINDS.map((kind) => [kind, 0]));
    const changed = [];
    const findings = [];
    for (const file of [...new Set(files)]) {
        const raw = fs.readFileSync(file, "utf8");
        const result = migrateSpoilerSource(raw);
        if (result.error) {
            findings.push({
                file,
                severity: "error",
                rule: "migrate.spoiler-unreadable",
                message: result.error,
            });
            continue;
        }
        for (const problem of result.problems)
            findings.push({
                file,
                line: problem.line,
                column: problem.column,
                severity: "warning",
                rule: problem.rule,
                message: problem.message,
            });
        if (!result.edits.length) continue;
        const failures = proveSpoilerMigration(raw, result.text, result.edits);
        if (failures.length) {
            for (const message of failures)
                findings.push({ file, severity: "error", rule: "migrate.spoiler-proof", message });
            continue;
        }
        for (const edit of result.edits) counts[edit.kind]++;
        changed.push(file);
        if (formatNoteFrontmatter(result.text) !== result.text)
            findings.push({
                file,
                severity: "warning",
                rule: "migrate.spoiler-format",
                message: "rewritten frontmatter is not formatted; run package-build format --write",
            });
        if (!check) fs.writeFileSync(file, result.text);
    }
    return { files: new Set(files).size, changed, counts, findings };
}
