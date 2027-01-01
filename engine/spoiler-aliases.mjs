/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The `spoiler` spellings of the spoiler marks.**
 *
 * Every spoiler mark has two spellings, and the parsers read both as one:
 *
 * | Mark | Spelling | Read as |
 * | --- | --- | --- |
 * | a block | `:::spoiler` | `:::secret` |
 * | a class on a heading, a span, a div or a link | `.spoiler` | `.secret` |
 * | a reference, standing or item flag | `spoiler: true` | `secret: true` |
 * | a note's audience tag | `tags: [spoiler]` | `tags: [gm]` |
 *
 * Each parser maps the `spoiler` spelling to the `secret` or `gm` name at the
 * point it reads the text. Every check and every surface downstream sees one
 * name, so a note renders the same bytes whichever spelling it uses.
 *
 * A leaf module: the attribute grammar, the block scanner and both
 * frontmatter readers import it.
 *
 * @module
 */

/** The tag that marks a whole note as a spoiler for the GM. */
export const GM_TAG = "gm";

/** The word every `spoiler` spelling uses: the block, the class, the key and the tag. */
export const SPOILER = "spoiler";

/** The name a block, a class and a flag key carry once read. */
export const SECRET = "secret";

/**
 * The class a parser records for an authored class name.
 *
 * @param {string} name - A class as written, without its leading dot.
 * @returns {string} `secret` for `spoiler`, the name itself otherwise.
 */
export function spoilerClass(name) {
    return name === SPOILER ? SECRET : name;
}

/** Whether a value is a plain YAML map. */
function isMap(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Whether a value is a YAML scalar rather than a map or a list. */
function isScalar(value) {
    return value === null || typeof value !== "object" || value instanceof Date;
}

/** A tag as {@link module:engine/note-vocabulary.hasTag} compares it. */
function tagWord(entry) {
    return typeof entry === "string" ? entry.trim().replace(/^#/, "").toLowerCase() : undefined;
}

/**
 * The `tags` value with each `spoiler` entry read as `gm`.
 *
 * A list that carries both keeps one `gm`, where the first of the two stood.
 *
 * @param {unknown} tags - The authored `tags` value.
 * @returns {unknown} The value, with a `spoiler` entry replaced.
 */
function normalizeTags(tags) {
    if (tagWord(tags) === SPOILER) return GM_TAG;
    if (!Array.isArray(tags) || !tags.some((entry) => tagWord(entry) === SPOILER)) return tags;
    const out = [];
    let audience = false;
    for (const entry of tags) {
        const word = tagWord(entry);
        if (word === SPOILER || word === GM_TAG) {
            if (!audience) out.push(GM_TAG);
            audience = true;
        } else out.push(entry);
    }
    return out;
}

/**
 * The maps a `secret` flag may be written in, as key paths from the top of the
 * frontmatter. `*` stands for any one key or list index.
 *
 * These are the maps the engine reads the flag from: a spoiler reference
 * (`government`, `seat`, a home, a settlement row's `location`), a standing in
 * `data.affiliations`, and an item entry, its `model` and a common skill in a
 * system block, including a common skill of an item entry's own system data. A `spoiler` key anywhere else is data of its own.
 */
export const SPOILER_FLAG_PATHS = Object.freeze(
    [
        ["data", "government"],
        ["data", "seat"],
        ["data", "homes", "*"],
        ["data", "settlements", "*", "location"],
        ["data", "affiliations", "*"],
        ["data", "items", "*"],
        ["data", "items", "*", "model"],
        ["*", "items", "*"],
        ["*", "items", "*", "model"],
        ["*", "commonSkills", "*"],
        ["*", "system", "commonSkills", "*"],
        ["*", "items", "*", "system", "commonSkills", "*"],
    ].map((path) => Object.freeze(path)),
);

/** Whether a key path names a map a `secret` flag may be written in. */
function flagPosition(at) {
    return SPOILER_FLAG_PATHS.some(
        (path) =>
            path.length === at.length &&
            path.every((segment, index) => segment === "*" || segment === String(at[index])),
    );
}

/** Whether a key path is a prefix of some flag position, so the walk goes on. */
function leadsToFlag(at) {
    return SPOILER_FLAG_PATHS.some(
        (path) =>
            path.length > at.length &&
            at.every((segment, index) => path[index] === "*" || path[index] === String(segment)),
    );
}

/**
 * A flag map with its scalar `spoiler` key read as `secret`, in the position
 * the key was written in.
 *
 * A map that carries both keys holds one `secret` key where the first of the
 * two stood. Its value is `true` when either key is `true`, and the `secret`
 * value otherwise; lint reports the pair when the two values differ.
 */
function normalizeFlag(value) {
    if (!isMap(value) || value instanceof Date) return value;
    if (!Object.hasOwn(value, SPOILER) || !isScalar(value[SPOILER])) return value;
    const flag =
        !Object.hasOwn(value, SECRET) ? value[SPOILER]
        : value[SECRET] === true || value[SPOILER] === true ? true
        : value[SECRET];
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
        if (key === SPOILER || key === SECRET) {
            if (!Object.hasOwn(out, SECRET)) out[SECRET] = flag;
        } else out[key] = entry;
    }
    return out;
}

/** A value at a key path, with each flag map below it normalized. */
function normalizeAt(value, at) {
    const current = flagPosition(at) ? normalizeFlag(value) : value;
    if (!leadsToFlag(at)) return current;
    if (Array.isArray(current)) {
        let changed = false;
        const out = current.map((entry, index) => {
            const next = normalizeAt(entry, [...at, index]);
            if (next !== entry) changed = true;
            return next;
        });
        return changed ? out : current;
    }
    if (!isMap(current) || current instanceof Date) return current;
    let changed = current !== value;
    const out = {};
    for (const [key, entry] of Object.entries(current)) {
        const next = normalizeAt(entry, [...at, key]);
        if (next !== entry) changed = true;
        out[key] = next;
    }
    return changed ? out : value;
}

/** Every flag map in frontmatter, with its key path. */
function flagMaps(data) {
    const found = [];
    const visit = (value, at) => {
        if (flagPosition(at) && isMap(value) && !(value instanceof Date)) found.push([value, at]);
        if (!leadsToFlag(at)) return;
        if (Array.isArray(value)) value.forEach((entry, index) => visit(entry, [...at, index]));
        else if (isMap(value) && !(value instanceof Date))
            for (const [key, entry] of Object.entries(value)) visit(entry, [...at, key]);
    };
    if (isMap(data)) for (const [key, entry] of Object.entries(data)) visit(entry, [key]);
    return found;
}

/**
 * Parsed frontmatter with every `spoiler` spelling read as its `secret` or
 * `gm` name.
 *
 * A scalar `spoiler` key in a map of {@link SPOILER_FLAG_PATHS} is read as
 * `secret`, so `{ref: …, spoiler: true}` is `{ref: …, secret: true}`. A
 * `spoiler` entry in `tags` is read as `gm`. Every other map keeps its keys
 * as written.
 *
 * @param {unknown} data - Frontmatter as YAML parses it.
 * @returns {unknown} The same value when it has no `spoiler` spelling;
 *   otherwise a copy, with only the containers on a changed path copied.
 */
export function normalizeSpoilerFrontmatter(data) {
    if (!isMap(data)) return data;
    let changed = false;
    const out = {};
    for (const [key, entry] of Object.entries(data)) {
        const next = key === "tags" ? normalizeTags(entry) : normalizeAt(entry, [key]);
        if (next !== entry) changed = true;
        out[key] = next;
    }
    return changed ? out : data;
}

/**
 * The flag maps that state both `secret` and `spoiler` with different values.
 *
 * @param {unknown} data - Frontmatter as YAML parses it, before
 *   {@link normalizeSpoilerFrontmatter}.
 * @returns {Array<Array<string|number>>} The key path of each such map.
 */
export function spoilerKeyConflicts(data) {
    return flagMaps(data)
        .filter(
            ([map]) =>
                Object.hasOwn(map, SPOILER) &&
                Object.hasOwn(map, SECRET) &&
                isScalar(map[SPOILER]) &&
                map[SPOILER] !== map[SECRET],
        )
        .map(([, at]) => at);
}

/**
 * The `secret` spellings frontmatter states: each `secret` key in a flag map
 * and each `gm` tag.
 *
 * @param {unknown} data - Frontmatter as YAML parses it.
 * @returns {number} How many there are.
 */
export function secretSpellingsInFrontmatter(data) {
    if (!isMap(data)) return 0;
    let count = 0;
    const tags = data.tags;
    for (const entry of Array.isArray(tags) ? tags : [tags]) if (tagWord(entry) === GM_TAG) count++;
    for (const [map] of flagMaps(data))
        if (Object.hasOwn(map, SECRET) && isScalar(map[SECRET])) count++;
    return count;
}

/**
 * Whether an authored map flags itself with `secret: true` or `spoiler: true`.
 *
 * For a reader of raw YAML that has not passed through
 * {@link normalizeSpoilerFrontmatter}.
 *
 * @param {unknown} value - An authored map.
 * @returns {boolean} Whether either key is `true`.
 */
export function flaggedSpoiler(value) {
    return isMap(value) && (value[SECRET] === true || value[SPOILER] === true);
}
