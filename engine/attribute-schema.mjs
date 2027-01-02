/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Attribute names accepted by each kind of authored construct. */
export const ATTRIBUTE_SCHEMAS = Object.freeze({
    universal: Object.freeze(["title", "lang", "enc", "font"]),
    heading: Object.freeze(["title"]),
    fence: Object.freeze(["dir", "data-pagefind-ignore"]),
    verse: Object.freeze(["form", "scan", "work"]),
    scroll: Object.freeze(["rows", "cols"]),
    caption: Object.freeze(["kind", "type"]),
    span: Object.freeze(["sense", "dir", "data-pagefind-ignore"]),
    name: Object.freeze(["data-type", "addr", "ref"]),
    glyph: Object.freeze(["slug", "frame", "display", "size"]),
    cartouche: Object.freeze(["slug", "align", "height", "caption"]),
    wikilink: Object.freeze([]),
    embed: Object.freeze(["size", "float"]),
    sql: Object.freeze(["allow-empty", "section-level", "key", "layout"]),
    pagelist: Object.freeze(["tag", "type", "sort", "descriptions", "allow-empty"]),
});

/** Accepted key names for one construct and its classes. */
export function attributeKeys(construct, classes = []) {
    const base = construct === "heading" ? ATTRIBUTE_SCHEMAS.heading : ATTRIBUTE_SCHEMAS.universal;
    return new Set([
        ...base,
        ...(ATTRIBUTE_SCHEMAS[construct] ?? []),
        ...classes.flatMap((name) => ATTRIBUTE_SCHEMAS[name] ?? []),
    ]);
}

/** The edit distance between two attribute names. */
function distance(left, right) {
    let row = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let i = 0; i < left.length; i++) {
        const next = [i + 1];
        for (let j = 0; j < right.length; j++)
            next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(left[i] !== right[j])));
        row = next;
    }
    return row[right.length];
}

/** Unknown keys and their closest suggested spelling. */
export function unknownAttributes(values, construct, classes = []) {
    const accepted = attributeKeys(construct, classes);
    return Object.keys(values)
        .filter(
            (key) =>
                !accepted.has(key) && !["id", "class", "map"].includes(key) && !/^on/i.test(key),
        )
        .map((key) => {
            const matches = [...accepted]
                .map((candidate) => [distance(key, candidate), candidate])
                .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
            const suggestion = matches[0]?.[0] <= 2 ? `; did you mean ${matches[0][1]}=?` : "";
            return { key, message: `unknown ${construct} attribute ${key}=${suggestion}` };
        });
}
