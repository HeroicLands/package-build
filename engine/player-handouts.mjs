/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { collectAnchors } from "./anchors.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { slugify } from "./content-slug.mjs";

/**
 * Handouts within ordinary containers, with positions in the whole note.
 * Handouts inside spoiler or player containers stay inline.
 * @param {string} source - Authored Markdown.
 * @returns {ReturnType<typeof scanBlocks>["blocks"]} Candidate handouts.
 */
export function playerHandoutBlocks(source) {
    const lines = source.split("\n");
    const found = [];
    const visit = (blocks, offset) => {
        for (const block of blocks) {
            const start = offset + block.start;
            const end = offset + block.end;
            if (block.role === "handout") found.push({ ...block, start, end });
            else if (block.name === "div" && !block.role && !block.spoiler)
                visit(scanBlocks(lines.slice(start + 1, end).join("\n")).blocks, start + 1);
        }
    };
    visit(scanBlocks(source).blocks, 0);
    return found;
}

/**
 * Publish only well-formed handouts whose anchors identify one target.
 * Collisions stay inline; markupAnchorFindings reports one located warning.
 * @param {string} source - Authored Markdown.
 * @returns {ReturnType<typeof playerHandoutBlocks>} Independently publishable handouts.
 */
export function extractableHandouts(source) {
    const scanned = scanBlocks(source);
    if (scanned.errors.length || scanned.unsafeSpoilers.length) return [];
    const counts = new Map();
    for (const anchor of collectAnchors(source)) {
        const id = slugify(anchor.slug);
        counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return playerHandoutBlocks(source).filter((block) => counts.get(slugify(block.id)) === 1);
}

/**
 * Whether an adventure has handouts whose child pages a single-note update cannot replace.
 * @param {{body: string, fm: object}|undefined} page - A collected content page.
 * @returns {boolean} Whether a full site render is needed.
 */
export function hasAdventureHandouts(page) {
    if (page?.fm.type !== "scenario" || page.fm.subType !== "adventure") return false;
    const visit = (source) =>
        scanBlocks(source).blocks.some((block) => block.role === "handout" || visit(block.body));
    return visit(page.body);
}
