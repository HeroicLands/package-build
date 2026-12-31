/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The structural check of a scenario's frontmatter ids: each names one entry.
 *
 * A scenario's scenes and their objectives, keyed areas, maps, prerequisites,
 * rewards and obstacles declare ids in one namespace, read by {@link module:engine/anchors.entryAnchors}.
 * Two ids whose slugs match name one anchor, so the one written later in the
 * file is an error at its own `id`. Nothing here asks that an id exist or that a reference resolve.
 *
 * @module
 */

import { entryAnchors } from "./anchors.mjs";
import { slugify } from "./content-slug.mjs";

/**
 * Report each scenario id that repeats one written earlier in the file.
 *
 * @param {{file: string, fm: object, raw?: string}} note - The note.
 * @returns {object[]} One error per repeated id, at that id.
 */
export function checkScenarioIds(note) {
    const seen = new Map();
    const findings = [];
    const anchors = entryAnchors(note.fm, note.raw ?? "").toSorted(
        (a, b) => (a.line ?? Number.MAX_SAFE_INTEGER) - (b.line ?? Number.MAX_SAFE_INTEGER),
    );
    for (const anchor of anchors) {
        const slug = slugify(anchor.slug);
        const first = seen.get(slug);
        if (first === undefined) {
            seen.set(slug, anchor.slug);
            continue;
        }
        findings.push({
            file: note.file,
            line: anchor.line ?? 1,
            column: 1,
            severity: "error",
            rule: "scenario.entry-id-duplicate",
            message:
                `id ${JSON.stringify(anchor.slug)} repeats the id ${JSON.stringify(first)}; ` +
                "a scenario's ids share one namespace, so each names one entry",
        });
    }
    return findings;
}
