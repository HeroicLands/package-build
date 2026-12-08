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
 * **A verse div declares its metre, and the build counts its beats.** A
 * metre is declared once, as an entry of a `doc` note's `data.metres`:
 *
 * ```yaml
 * data:
 *   metres:
 *     - { name: hexameter, beats: 6, kind: accentual }
 * ```
 *
 * A div that states `scan=` with the `name` and `lang=` naming a configured
 * language note is counted line by line, and a line
 * that cannot have the metre's beats is a warning at that line. No `scan=`
 * means no check.
 *
 * **Pronunciation** follows Pronouncing Thalorna alone, through the same
 * guide reader as sound encodings. Each vowel sound is a syllable. An acute
 * chooses the stressed syllable, otherwise a tone does, otherwise the first
 * of two or the penultimate of a longer word is stressed. A hyphen prevents
 * grouping across it without dividing a compound into separate words.
 *
 * **Beats** follow the accentual convention:
 *
 * - a word of two or more syllables has one beat, on its stressed syllable;
 * - a one-syllable noun, verb, adjective, numeral or proper name has a beat;
 *   a one-syllable particle, preposition, conjunction, adverb or pronoun has
 *   none, by the `class` of the lexicon entry the word is, or is derived
 *   from; a word whose entries differ is a beat that may be left out;
 * - a one-syllable word the lexicon does not hold is a content word;
 * - a word of four or more syllables whose stress is not on its first may take
 *   a second, lighter beat on its first syllable, and a line scans when its
 *   count can be the metre's, choosing second beats as it needs;
 * - the caesura is not written.
 *
 * @module
 */

import { nearest } from "./near-miss.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { METRE_KINDS, METRE_NAME } from "./metre-declaration.mjs";
import { lexiconsFromRecords, encodingFor } from "./encoding-lexicon.mjs";
import { guideSoundAt } from "./encoding-sounds.mjs";
import { parseWordClass } from "./word-classes.mjs";
import { foldWord } from "./word-forms.mjs";
import { WORD } from "./word-pattern.mjs";
import { romanInput } from "./roman-run.mjs";
import { resolveSelections, lexicalDerivedForms, scopedSelections } from "./lexical-selection.mjs";
import { writingsOf } from "./language-writings.mjs";

import MarkdownIt from "markdown-it";
import { spanMarkdownPlugin } from "./content-spans.mjs";
import { parseVerse } from "./content-verse.mjs";
import { inlineText } from "./name-markup.mjs";
import { WIKILINK, authoredLabel, parseWikilink } from "./wikilink-syntax.mjs";

const verseParser = new MarkdownIt().use(spanMarkdownPlugin);
const wikilinkAt = new RegExp(WIKILINK.source, "y");

// Parse link labels in place so neighbouring spans keep their source offsets.
verseParser.inline.ruler.before("link", "metre_wikilink", (state, silent) => {
    const start = state.pos;
    wikilinkAt.lastIndex = start;
    const match = wikilinkAt.exec(state.src);
    if (!match || start + match[0].length > state.posMax) return false;
    const finish = start + match[0].length;
    if (silent) {
        state.pos = finish;
        return true;
    }
    const parsed = parseWikilink(match[1], match[0]);
    const label = authoredLabel(parsed) ?? state.env.referenceName?.(parsed.target);
    const token = state.push("span_open", "span", 1);
    token.meta = {
        span: true,
        start,
        end: finish,
        unresolvedReference: !parsed.labelled || label === undefined || label === "",
    };
    if (parsed.attributes?.classes.length)
        token.attrSet("class", parsed.attributes.classes.join(" "));
    for (const [key, value] of Object.entries(parsed.attributes?.values ?? {}))
        token.attrSet(key, value);
    const nested = [];
    state.md.inline.parse(label ?? "", state.md, state.env, nested);
    const labelStart = start + match[0].indexOf("|") + 1;
    for (const child of nested)
        if (child.meta?.span) {
            child.meta.start += labelStart;
            child.meta.end += labelStart;
        }
    state.tokens.push(...nested);
    state.push("span_close", "span", -1);
    state.pos = finish;
    return true;
});

export { METRE_KINDS, METRE_NAME, checkMetresField } from "./metre-declaration.mjs";

/** The bases whose one-syllable words carry a beat. */
export const BEAT_BASES = Object.freeze(["n", "v", "adj", "num", "name"]);

/** A letter, which a counted word holds at least one of. */
const LETTER = /\p{L}/u;

/** Whether a value is a plain map. */
const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** A list value, or an empty one. */
const listOf = (value) => (Array.isArray(value) ? value : []);

/** A pronunciation failure that can be reported on the verse line. */
class GuidePronunciationError extends Error {}

/** The vowel sounds of a word, read by the shared guide. */
function guideNuclei(word) {
    const text = String(word).normalize("NFC");
    const nuclei = [];
    const fail = (_offset, message) => {
        throw new GuidePronunciationError(`Cannot scan \`${text}\`: ${message}`);
    };
    for (let at = 0; at < text.length;) {
        const sound = guideSoundAt(text, at, text.length, fail);
        if (sound?.vowel) nuclei.push(sound);
        at = sound?.end ?? at + String.fromCodePoint(text.codePointAt(at)).length;
    }
    if (nuclei.filter((sound) => sound.stress).length > 1)
        fail(0, "A word carries at most one acute");
    if (nuclei.filter((sound) => sound.tone).length > 1) fail(0, "A word carries at most one tone");
    return nuclei;
}

/**
 * The syllables of a word, each as its guide vowel group in NFC.
 *
 * @param {string} word - The word as written.
 * @returns {string[]} The nuclei, in order; none for a word with no vowel.
 */
export function nucleiOf(word) {
    return guideNuclei(word).map((sound) => sound.from);
}

/** The stressed nucleus, with acute taking precedence over tone. */
function stressedNucleus(nuclei) {
    const acute = nuclei.findIndex((sound) => sound.stress);
    if (acute >= 0) return acute;
    const tone = nuclei.findIndex((sound) => sound.tone);
    if (tone >= 0) return tone;
    return Math.max(0, nuclei.length - 2);
}

/**
 * The guide's stressed syllable of a word.
 *
 * @param {string} word - The word as written.
 * @returns {number} The 0-based syllable; 0 for a word of one syllable or none.
 */
export function stressIndex(word) {
    return stressedNucleus(guideNuclei(word));
}

/**
 * What a language's lines are counted by.
 *
 * @typedef {object} MetreBook
 * @property {string} language - The language's configured name.
 * @property {string} [tag] - Its configured BCP 47 tag.
 * @property {Record<string, any>} data - Language lexical data for explicit selections.
 * @property {ReadonlyMap<string, ReadonlySet<string>>} classes - Each lexicon
 *   form, and each form its rules derive, folded, with the class bases of its
 *   entries.
 */

/**
 * Each configured language's metre book: one per language whose `note` names a
 * language note. The lexicon supplies word classes, never pronunciation.
 *
 * @param {Iterable<Record<string, any>>|undefined} records - Index records.
 * @param {{languages?: Readonly<Record<string, {tag: string, note?: string}>>, contentPackage?: string}} config -
 *   The resolved configuration.
 * @returns {Map<string, MetreBook>} The books by language name.
 */
export function metreBooksFromRecords(records, config = {}) {
    const books = new Map();
    for (const [language, lexicon] of lexiconsFromRecords(records, config)) {
        const data = lexicon.data;
        const classes = new Map();
        const add = (form, word) => {
            const base = parseWordClass(word.class).base;
            if (base === undefined) return;
            const folded = foldWord(form);
            if (!classes.has(folded)) classes.set(folded, new Set());
            classes.get(folded).add(base);
        };
        for (const word of listOf(data.words))
            if (isMap(word) && typeof word.form === "string") add(word.form, word);
        for (const { form, word } of lexicalDerivedForms(data)) add(form, word);
        books.set(
            language,
            Object.freeze({
                language,
                tag: config.languages?.[language]?.tag,
                classes,
                data,
            }),
        );
    }
    return books;
}

/**
 * Every metre the index's `doc` notes declare, by name. The first note to
 * declare a name keeps it.
 *
 * @param {Iterable<Record<string, any>>|undefined} records - Index records.
 * @returns {Map<string, import("./metre-declaration.mjs").Metre>} The metres.
 */
export function metresFromRecords(records) {
    const metres = new Map();
    for (const record of records ?? []) {
        if (!record || !isNoteRecord(record)) continue;
        for (const entry of listOf(record.data?.metres)) {
            if (
                !isMap(entry) ||
                typeof entry.name !== "string" ||
                !METRE_NAME.test(entry.name) ||
                !Number.isInteger(Number(entry.beats)) ||
                Number(entry.beats) < 1 ||
                !METRE_KINDS.includes(entry.kind) ||
                metres.has(entry.name)
            )
                continue;
            metres.set(
                entry.name,
                Object.freeze({ name: entry.name, beats: Number(entry.beats), kind: entry.kind }),
            );
        }
    }
    return metres;
}

/**
 * The beats a word can carry.
 *
 * @param {string} word - The word as written.
 * @param {MetreBook} book - The language's book.
 * @param {Record<string, any>} [selected] - The explicitly chosen lexical entry.
 * @returns {{min: number, max: number}} The fewest and the most.
 */
function wordBeats(word, book, selected) {
    const folded = foldWord(word);
    const nuclei = guideNuclei(word);
    const count = nuclei.length;
    if (count === 0) return { min: 0, max: 0 };
    const bases =
        selected ? new Set([parseWordClass(selected.class).base]) : book.classes.get(folded);
    if (count > 1) {
        const functionWord = bases && [...bases].every((base) => !BEAT_BASES.includes(base));
        const first = stressedNucleus(nuclei) === 0;
        return { min: functionWord ? 0 : 1, max: count >= 4 && !first ? 2 : 1 };
    }
    if (!bases) return { min: 1, max: 1 };
    const carrying = [...bases].filter((base) => BEAT_BASES.includes(base)).length;
    if (carrying === bases.size) return { min: 1, max: 1 };
    return { min: 0, max: carrying ? 1 : 0 };
}

/**
 * The beats a line of verse can have.
 *
 * @param {string} text - The line.
 * @param {MetreBook} book - The line's language's book.
 * @param {import("./lexical-selection.mjs").LexicalSelection[]} [selections] - Explicit logical ranges; omission parses author markup.
 * @param {{enc?: string, font?: string}} [context] - Authoritative encoding and face for raw selection scopes; omission means Roman/default with no face.
 * @throws {LexicalSelectionError} A selected entry is invalid or ambiguous.
 * @returns {{min: number, max: number}} The beats without the second beats a
 *   long word may take, and with all of them.
 */
export function lineBeats(text, book, selections, context = {}) {
    const projection =
        selections === undefined ? romanInput(String(text)) : { text: String(text), selections };
    const selected = resolveSelections(
        projection.text,
        selections === undefined ?
            scopedSelections(projection, {
                lang: book.language,
                tag: book.tag,
                enc: context.enc,
                font: context.font,
            })
        :   projection.selections,
        writingsOf(book.data, "", undefined),
    );
    const failed = selected.find((entry) => entry.message);
    if (failed) throw new LexicalSelectionError(failed.message, failed.selection.sourceOffset);
    let min = 0;
    let max = 0;
    for (const match of projection.text.matchAll(WORD)) {
        const [whole] = match;
        if (!LETTER.test(whole)) continue;
        const selectedWord = selected.find(
            ({ selection }) => match.index >= selection.from && match.index < selection.to,
        )?.writing?.selected;
        const beats = wordBeats(whole, book, selectedWord);
        min += beats.min;
        max += beats.max;
    }
    return { min, max };
}

/** A located refusal of a lexical marker in an accentual line. */
export class LexicalSelectionError extends Error {
    constructor(message, sourceOffset) {
        super(message);
        this.name = "LexicalSelectionError";
        this.sourceOffset = sourceOffset;
    }
}

/** Visible token text and selected ranges, retaining Markdown's source positions. */
function selectedTokenText(tokens, context) {
    let text = "";
    const stack = [],
        spans = [],
        selections = [];
    for (const token of tokens) {
        if (token.nesting === 1) {
            const source =
                token.meta?.span ?
                    {
                        start: token.meta.start,
                        end: token.meta.end,
                        contentEnd: token.meta.start + 1 + (token.meta.text?.length ?? 0),
                        attrs: token.attrs ?? [],
                        attributePositions: token.meta.attributePositions ?? {},
                        problems: [
                            ...(token.meta.problems ?? []),
                            ...((
                                token.attrGet("sense") !== null &&
                                /[\r\n]/.test(token.meta.text ?? "")
                            ) ?
                                ["sense selection cannot cross a line break"]
                            :   []),
                        ],
                    }
                :   undefined;
            const span =
                source ?
                    {
                        source,
                        from: text.length,
                        to: text.length,
                        contentFrom: text.length,
                        contentTo: text.length,
                        name: false,
                        included: true,
                    }
                :   undefined;
            if (span) spans.push(span);
            stack.push(span);
        } else if (token.nesting === -1) {
            const span = stack.pop();
            if (span) {
                span.to = span.contentTo = text.length;
                const sense = span.source.attrs.find(([key]) => key === "sense")?.[1];
                if (sense !== undefined) {
                    const problems = [...span.source.problems];
                    selections.push({
                        from: span.from,
                        to: span.to,
                        sense,
                        sourceOffset:
                            span.source.attributePositions.sense?.value.start ?? span.source.start,
                        sourceEnd:
                            span.source.attributePositions.sense?.value.end ?? span.source.end,
                        ...(problems.length ? { problem: problems.join("; ") } : {}),
                    });
                }
            }
        }
        text += inlineText([token]);
    }
    return { text, selections: scopedSelections({ spans, selections }, context) };
}

/**
 * The warning for a line that cannot have its metre's beats.
 *
 * @param {{min: number, max: number}} beats - The line's beats.
 * @param {import("./metre-declaration.mjs").Metre} metre - The div's metre.
 * @returns {string} The message.
 */
export function metreMessage({ min, max }, metre) {
    const has = max === min ? `${min} beats` : `${min} beats (${max} with secondary beats)`;
    return `this line has ${has}; the metre \`${metre.name}\` has ${metre.beats}`;
}

/**
 * Check the verse divs that state `scan=`.
 *
 * @param {ReadonlyArray<{start: number, end: number, indent: string, attributes: Record<string, string>, classes: string[]}>} blocks -
 *   The divs, from {@link module:engine/content-verse.scanVerse}.
 * @param {string[]} lines - The source's lines.
 * @param {{contentPackage?: string, encodings?: ReadonlyMap<string, object>, languages?: Readonly<Record<string, {tag: string}>>, metres?: ReadonlyMap<string, import("./metre-declaration.mjs").Metre>, metreBooks?: ReadonlyMap<string, MetreBook>, referenceName?: (target: string) => string|undefined, attributeColumns: (line: string, key: string) => {key: number, value: number}}} ctx -
 *   The metres and books, and how the div says its columns and where its
 *   keys sit. Supplied compiled encodings provide the verse's authoritative face and canonical encoding identity.
 * @returns {{errors: object[], warnings: object[]}} The findings at 1-based
 *   positions, with Unicode code-point columns. Source offsets and parser columns remain UTF-16.
 */
export function metreFindings(blocks, lines, ctx) {
    const errors = [];
    const warnings = [];
    const metres = ctx.metres ?? new Map();
    for (const block of blocks) {
        const name = block.attributes.scan;
        if (name === undefined) continue;
        const opening = lines[block.start];
        const at = (key, part) => ({
            line: block.start + 1,
            column: ctx.attributeColumns(opening, key)[part],
        });
        const error = (position, message, rule) => errors.push({ ...position, message, rule });
        const metre = metres.get(name);
        if (!metre) {
            const near = nearest(name, [...metres.keys()]);
            error(
                at("scan", "value"),
                `\`${name}\` is not a declared metre: \`scan=\` names the \`name\` of a \`data.metres\` entry of a \`doc\` note` +
                    (near ? `; did you mean \`${near}\`?` : ""),
                "content.metre-unknown",
            );
            continue;
        }
        const lang = block.attributes.lang;
        if (lang === undefined) {
            error(
                at("scan", "key"),
                "`scan=` needs a `lang=` to look up word classes in its language note",
                "content.metre-language-required",
            );
            continue;
        }
        const book = ctx.metreBooks?.get(lang);
        if (!book) {
            error(
                at("lang", "value"),
                `the language \`${lang}\` is not a configured language with a \`note\` for \`scan=\` to look up word classes`,
                "content.metre-language-unconfigured",
            );
            continue;
        }
        const native = encodingFor(ctx, {
            lang,
            enc: block.attributes.enc,
            font: block.attributes.font,
        });
        const selectionContext = {
            lang,
            tag: ctx.languages?.[lang]?.tag,
            enc: native?.encoding.name ?? block.attributes.enc,
            font: native?.font ?? block.attributes.font,
        };
        const body = lines.slice(block.start + 1, block.end).join("\n");
        const model = block.model ?? parseVerse(body);
        const sourcePosition = (offset) => {
            const preceding = body.slice(0, offset);
            return {
                line: block.start + 2 + preceding.split("\n").length - 1,
                column: preceding.length - preceding.lastIndexOf("\n"),
            };
        };
        for (const group of model.groups) {
            if (group.cantoBreak) continue;
            for (const reading of group.lines) {
                const units = reading.text
                    .split("")
                    .map((text, index) => ({ text, offset: reading.offsets[index] }))
                    .filter(
                        ({ offset }) =>
                            !model.layout.some(([from, to]) => offset >= from && offset < to),
                    );
                const inlineContext = { referenceName: ctx.referenceName };
                const parsed =
                    verseParser.parseInline(
                        units.map((unit) => unit.text).join(""),
                        inlineContext,
                    )[0]?.children ?? [];
                let presentationDepth = 0;
                const tokens = parsed.filter((token) => {
                    if (presentationDepth) {
                        presentationDepth += token.nesting;
                        return false;
                    }
                    if (
                        token.type === "span_open" &&
                        token
                            .attrGet("class")
                            ?.split(/\s+/)
                            .some((name) => name === "speaker" || name === "direction")
                    ) {
                        presentationDepth = 1;
                        return false;
                    }
                    return true;
                });
                const { text, selections } = selectedTokenText(tokens, selectionContext);
                if (!text.trim() && !selections.length) continue;
                const tag = (name) => (ctx.languages?.[name]?.tag ?? name).toLowerCase();
                const foreign = tokens.find(
                    (token) =>
                        token.type === "span_open" &&
                        token.attrGet("lang") &&
                        tag(token.attrGet("lang")) !== tag(lang),
                );
                if (foreign && !selections.some((selection) => selection.problem)) {
                    error(
                        sourcePosition(units[foreign.meta.start]?.offset ?? reading.from),
                        "`scan=` counts one language's beats; this verse line contains another language",
                        "content.metre-language-mixed",
                    );
                    continue;
                }
                if (
                    tokens.some((token) => token.meta?.unresolvedReference) &&
                    !selections.some((selection) => selection.problem)
                )
                    continue;
                let beats;
                try {
                    beats = lineBeats(text, book, selections);
                } catch (cause) {
                    if (cause instanceof LexicalSelectionError) {
                        error(
                            sourcePosition(units[cause.sourceOffset]?.offset ?? reading.from),
                            cause.message,
                            "encoding.selection-invalid",
                        );
                        continue;
                    }
                    if (!(cause instanceof GuidePronunciationError)) throw cause;
                    error(
                        sourcePosition(reading.from),
                        cause.message,
                        "content.metre-word-unscannable",
                    );
                    continue;
                }
                if (metre.beats >= beats.min && metre.beats <= beats.max) continue;
                warnings.push({
                    ...sourcePosition(reading.from),
                    message: metreMessage(beats, metre),
                    rule: "content.metre-beats",
                });
            }
        }
    }
    const located = (findings) =>
        findings.map((finding) => ({
            ...finding,
            column:
                [...(lines[finding.line - 1] ?? "").slice(0, Math.max(0, finding.column - 1))]
                    .length + 1,
        }));
    return { errors: located(errors), warnings: located(warnings) };
}
