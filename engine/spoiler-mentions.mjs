/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Mentions of a membership marked as a spoiler.**
 *
 * A being's `data.affiliations` entry marked `spoiler: true` is a spoiler, so
 * the note's spoiler-free prose does not name the body either. A wikilink to
 * the body outside a `:::spoiler` block and a `.spoiler` section is a finding;
 * inside either it is spoiler text.
 *
 * @module
 */

import { isAddressTuple, parseAddress, renderAddress } from "./address.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { splitFrontmatter } from "./diagnostics.mjs";
import { withheldSections } from "./heading-attributes.mjs";
import { spoilerBodies } from "./standings.mjs";
import { parseWikilink } from "./wikilink-syntax.mjs";
import { WIKILINK } from "./wikilink-pattern.mjs";

/**
 * Findings for each wikilink to a spoiler membership in a being's public prose.
 *
 * @param {object} note - The note, with its whole file in `raw`.
 * @param {{index?: object}} [options] - The lint's options.
 * @returns {object[]} Located findings.
 */
export function checkSpoilerMentions(note, { index } = {}) {
    const context = {
        package: index?.contentPackage,
        types: index?.types,
        packages: index?.packages,
    };
    const spoilers = spoilerBodies(note.fm?.data?.affiliations, context);
    if (!spoilers.size) return [];
    const raw = String(note.raw ?? "");
    const split = splitFrontmatter(raw);
    if (!split) return [];
    const body = split.body;
    const bodyLine = raw.slice(0, raw.length - body.length).split("\n").length;

    const lines = body.split("\n");
    const hidden = new Set();
    for (const block of scanBlocks(body).blocks)
        if (block.name === "spoiler")
            for (let line = block.start; line <= block.end; line++) hidden.add(line);
    for (const section of withheldSections(body, bodyLine).sections)
        for (let line = section.start; line < section.end; line++) hidden.add(line);

    const findings = [];
    lines.forEach((text, line) => {
        if (hidden.has(line)) return;
        for (const match of text.matchAll(WIKILINK)) {
            const { target } = parseWikilink(match[1], match[0]);
            if (!target) continue;
            const tuple = parseAddress(
                target,
                { ...context, system: "note", type: "affiliation" },
                { declared: true },
            );
            if (!isAddressTuple(tuple) || !spoilers.has(renderAddress(tuple))) continue;
            findings.push({
                file: note.file,
                line: bodyLine + line,
                column: match.index + 1,
                severity: "error",
                rule: "content.spoiler-membership-mention",
                message:
                    `the link ${match[0]} names ${renderAddress(tuple)}, a body this being's ` +
                    "`data.affiliations` marks `spoiler: true`; state the membership only " +
                    "inside a `:::spoiler` block or a `.spoiler` section",
            });
        }
    });
    return findings;
}
