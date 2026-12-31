/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Place declared content in its authored section, or create that section. */
import { scanHeadingAttributes } from "./heading-attributes.mjs";
import { scanBlocks } from "./content-blocks.mjs";

/** Authored headings, excluding literal examples and named containers. */
export function declaredHeadings(markdown, syntax) {
    const blocks = (syntax ? syntax(markdown).blocks : scanBlocks(markdown)).blocks;
    return scanHeadingAttributes(markdown).headings.filter(
        (heading) =>
            !blocks.some(
                (block) => heading.line - 1 >= block.start && heading.line - 1 <= block.end,
            ),
    );
}

/**
 * Whether an authored heading is the one a declared section belongs under.
 *
 * A section naming a `card` belongs under the heading whose id is the card's,
 * or whose text opens with `<card> · `. Any other section belongs under the
 * heading whose id is its slug or whose text is its heading; a section that
 * leaves the heading untouched (`anchor: false`) matches the text in any case.
 * A section stating `maxLevel` matches only a heading at that level or above,
 * so a deeper heading with the same words is left alone.
 *
 * @param {{id?: string, text: string, level: number}} heading - An authored heading.
 * @param {{slug: string, heading: string, card?: string, anchor?: boolean, maxLevel?: number}} section - Declared content.
 * @returns {boolean} Whether the section belongs under it.
 */
function ownHeading(heading, section) {
    if (section.maxLevel !== undefined && heading.level > section.maxLevel) return false;
    if (section.card)
        return heading.id === section.card || heading.text.startsWith(`${section.card} · `);
    if (heading.id === section.slug || heading.text === section.heading) return true;
    return (
        section.anchor === false &&
        heading.text.trim().toLowerCase() === section.heading.toLowerCase()
    );
}

/**
 * Insert indexed content at its heading while preserving subsequent source lines.
 *
 * A section is placed at the end of its heading's section, or, with
 * `placement: "start"`, directly under the heading, before the prose. A
 * section matched to a heading without an id gives that heading the section's
 * slug as its anchor, unless the section says `anchor: false`, which leaves
 * the authored heading as written. A section whose heading the body lacks is
 * appended under a heading of its own, anchored by its slug unless it says
 * `anchor: false`.
 *
 * @param {string} markdown - Expanded body.
 * @param {Array<{slug:string,heading:string,markdown:string,card?:string,placement?:"start",anchor?:boolean,maxLevel?:number}>} [sections] - Declared content.
 * @param {{authored?:string,lineMap?:object[],generatedFrom?:number,syntax?:Function,headingMarker?:string}} [context] - Captured source mappings and an optional marker for inserted headings.
 * @returns {{markdown:string,lineMap:object[],generatedFrom?:number}} Expanded body and locations.
 */
export function insertDeclaredSections(
    markdown,
    sections = [],
    { authored = markdown, lineMap, generatedFrom, syntax, headingMarker } = {},
) {
    const lines = String(markdown ?? "").split("\n");
    const locations = lineMap ? [...lineMap] : lines.map((_, line) => ({ line, generated: false }));
    if (!sections.length)
        return {
            markdown: lines.join("\n"),
            lineMap: locations,
            ...(generatedFrom === undefined ? {} : { generatedFrom }),
        };
    const headings = declaredHeadings(authored, syntax)
        .map((heading) => ({
            ...heading,
            sourceLine: heading.line - 1,
            line: locations.findIndex(
                (location, at) =>
                    location.line === heading.line - 1 &&
                    !location.generated &&
                    (generatedFrom === undefined || at < generatedFrom),
            ),
        }))
        .filter((h) => h.line >= 0);
    const edits = [];
    for (const section of sections) {
        const own = headings.find((h) => ownHeading(h, section));
        const next = own && headings.find((h) => h.line > own.line && h.level <= own.level);
        const at =
            own && section.placement === "start" ?
                own.line + 1
            :   (next?.line ?? generatedFrom ?? lines.length);
        if (own && !own.id && section.anchor !== false) {
            const line = lines[own.line].replace(/\s*#*\s*$/, "");
            lines[own.line] =
                /\{[^{}]*\}$/.test(line) ?
                    line.replace(/\}$/, ` #${section.slug}}`)
                :   line + ` {#${section.slug}}`;
        }
        edits.push({
            at,
            source: own?.sourceLine ?? Math.max(0, String(authored).split("\n").length - 1),
            lines: [
                "",
                ...(own ?
                    section.markdown
                :   `${headingMarker ? `${headingMarker}\n\n` : ""}# ${section.heading}${section.anchor === false ? "" : ` {#${section.slug}}`}\n\n${section.markdown}`
                ).split("\n"),
                "",
            ],
        });
    }
    // Later positions first keep earlier indexes valid; edits at one position
    // apply last-declared first so the declared order reads top to bottom.
    const ordered = edits.map((edit, index) => ({ ...edit, index }));
    for (const edit of ordered.sort((a, b) => b.at - a.at || b.index - a.index)) {
        lines.splice(edit.at, 0, ...edit.lines);
        locations.splice(
            edit.at,
            0,
            ...edit.lines.map(() => ({ line: edit.source, generated: true })),
        );
        if (generatedFrom !== undefined && edit.at <= generatedFrom)
            generatedFrom += edit.lines.length;
    }
    return {
        markdown: lines.join("\n"),
        lineMap: locations,
        ...(generatedFrom === undefined ? {} : { generatedFrom }),
    };
}
