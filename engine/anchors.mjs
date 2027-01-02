/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The anchors a note declares on headings, captions, divs, poems and spans,
 * and on its events.
 *
 * **Every anchor has a kind** — one of {@link ANCHOR_KINDS} — so a position
 * that accepts an anchor can say which kinds it takes: a `follows` edge names
 * an `event`, and a wikilink a `prose` anchor. **A note has one namespace**: its event `id`s
 * sit beside its body anchors, and a slug two of them share is a finding.
 *
 * **A leaf, deliberately.** This is asked by the link checker, by the content
 * index, and by the builds that emit a link, and they cannot all import one
 * another: `helpers.mjs` is imported by the compilers, while the index imports
 * the manifest emitter, which imports them back. A reader that imports nothing
 * can be shared by all three — which is the point, because the question "what
 * anchors does this note declare?" had two answers and they disagreed on
 * `{#CalendarFormat}`.
 *
 * The suffix itself is read by {@link module:engine/heading-attributes}, which
 * {@link module:engine/journals.splitPages} also reads it through — so the index
 * cannot name an anchor the pages do not carry.
 *
 * @module
 */

import { scanAlerts } from "./content-alerts.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { scanVerse } from "./content-verse.mjs";
import { scanSpans } from "./content-spans.mjs";
import { slugify } from "./content-slug.mjs";
import { scanFigures } from "./content-figures.mjs";
import { withheldSections, scanHeadingAttributes } from "./heading-attributes.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { MAX_NESTING } from "./adventure-limits.mjs";

/**
 * What an anchor marks. `prose` is every anchor the body declares — a heading,
 * a caption, a block, an alert, a poem or a span — `event` is the `id` of an
 * entry in `data.events`, and `entry` is the `id` of an entry in a scenario's
 * scenes: a scene, and a scene's objective at any depth, keyed area, map,
 * prerequisite, reward or obstacle.
 */
export const ANCHOR_KINDS = Object.freeze(["prose", "event", "entry"]);

/**
 * The identifiers a note declares on headings, captions, divs, poems and spans.
 *
 * Headings and captions may start journal pages. Div, poem and inline-span
 * anchors address locations within their containing pages.
 *
 * @param {string} body - The note's markdown body, frontmatter already removed.
 * @param {number} [bodyLine] - The 1-based file line the body starts on, from
 *   `parseMarkdownFile`. Anchors are reported at their position in the **file**,
 *   so an editor can jump straight to one; passing nothing numbers from the body.
 * @param {(address: string) => string|undefined} [resolveRole] - From a
 *   picture's address to the role its asset declares, so a figure anchor's
 *   `name` reads `Map 1` rather than `Figure 1` where it is due — see
 *   {@link module:engine/content-figures.scanFigures}.
 * @param {import("./content-session.mjs").ContentSyntax} [syntax] - Exact-text scanner projections.
 * @returns {Array<{slug: string, name: string, level: number, line: number,
 *   kind: string, spoiler?: boolean, secret?: boolean, playerRole?: string}>} In document order.
 */
export function collectAnchors(body, bodyLine = 1, resolveRole, syntax) {
    const anchors = [];
    const headings = scanHeadingAttributes(body, bodyLine).headings;
    for (const heading of headings) {
        if (!heading.id) continue;
        anchors.push({
            slug: heading.id,
            name: heading.text,
            level: heading.level,
            line: heading.line,
            kind: "prose",
        });
    }
    for (const figure of scanFigures(body, { resolveRole }).figures) {
        if (!figure.id) continue;
        anchors.push({
            slug: figure.id,
            name: figure.label || figure.caption,
            level: 1,
            line: bodyLine + figure.line - 1,
            kind: "prose",
        });
    }
    const spoilerBlocks = [];
    const blockAnchors = (source, firstLine) => {
        const sourceLines = source.split("\n");
        for (const block of (syntax ? syntax(source).blocks : scanBlocks(source)).blocks) {
            if (block.name === "spoiler")
                spoilerBlocks.push({ start: firstLine + block.start, end: firstLine + block.end });
            if (block.id)
                anchors.push({
                    slug: slugify(block.id),
                    name: block.title || block.id,
                    level: 0,
                    line: firstLine + block.start,
                    kind: "prose",
                    ...(block.role ? { playerRole: block.role } : {}),
                });
            blockAnchors(
                sourceLines.slice(block.start + 1, block.end).join("\n"),
                firstLine + block.start + 1,
            );
        }
    };
    blockAnchors(String(body ?? ""), bodyLine);
    for (const alert of (syntax ? syntax(body).alerts : scanAlerts(body)).blocks) {
        if (alert.id)
            anchors.push({
                slug: slugify(alert.id),
                name: alert.title,
                level: 0,
                line: bodyLine + alert.start,
                kind: "prose",
            });
    }
    for (const poem of scanVerse(body).blocks) {
        for (const group of poem.model.groups)
            if (group.cantoBreak && group.id)
                anchors.push({
                    slug: slugify(group.id),
                    name: group.title || group.id,
                    level: 0,
                    line:
                        bodyLine +
                        String(body)
                            .slice(0, poem.bodyStart + group.from)
                            .split("\n").length -
                        1,
                    kind: "prose",
                });
        if (poem.id)
            anchors.push({
                slug: slugify(poem.id),
                name: poem.id,
                level: 0,
                line: bodyLine + poem.start,
                kind: "prose",
            });
    }
    const spans = (syntax ? syntax(body).spans : scanSpans(body)).spans;
    for (const span of spans) {
        if (span.id)
            anchors.push({
                slug: slugify(span.id),
                name: span.text,
                level: 0,
                line: bodyLine + span.line - 1,
                kind: "prose",
            });
    }
    const sections =
        headings.some((heading) => heading.classes.includes("spoiler")) ?
            withheldSections(body).sections
        :   [];
    const spoilerSpans = spans.filter((span) =>
        span.attrs.some(
            ([key, value]) => key === "class" && value.split(/\s+/).includes("spoiler"),
        ),
    );
    const spoilerSpanAnchors = new Set(
        spans
            .filter(
                (target) =>
                    target.id &&
                    spoilerSpans.some(
                        (parent) => parent.start <= target.start && parent.end >= target.end,
                    ),
            )
            .map((span) => span.id),
    );
    for (const anchor of anchors) {
        const line = anchor.line - bodyLine;
        if (
            sections.some((section) => line >= section.start && line < section.end) ||
            spoilerBlocks.some((block) => anchor.line >= block.start && anchor.line <= block.end) ||
            spoilerSpanAnchors.has(anchor.slug)
        )
            Object.assign(anchor, { spoiler: true, secret: true });
    }
    return anchors.sort((a, b) => a.line - b.line);
}

/** Collisions involving a div, verse or inline-span anchor.
 * Heading and caption collisions are diagnosed by their existing scanners.
 * @param {string} body - Authored Markdown.
 * @param {import("./content-session.mjs").ContentSyntax} [syntax] - Exact-text scanner projections.
 * @returns {Array<{line: number, column: number, rule: string, message: string, severity?: string}>} Located collisions.
 */
export function markupAnchorFindings(body, syntax) {
    const groups = new Map();
    for (const anchor of collectAnchors(body, 1, undefined, syntax)) {
        const slug = slugify(anchor.slug);
        if (!groups.has(slug)) groups.set(slug, []);
        groups.get(slug).push(anchor);
    }
    const errors = [];
    for (const [slug, anchors] of groups) {
        if (anchors.length < 2 || !anchors.some((anchor) => anchor.level === 0)) continue;
        if (anchors.some((anchor) => anchor.playerRole === "handout")) {
            errors.push({
                line: anchors[1].line,
                column: 1,
                rule: "content.handout-anchor-duplicate",
                severity: "warning",
                message: `handout anchor "${slug}" is shared; give each target a unique id to publish the handout separately`,
            });
        }
        const ordinary = anchors.filter((anchor) => anchor.playerRole !== "handout");
        for (const anchor of ordinary.slice(1))
            errors.push({
                line: anchor.line,
                column: 1,
                rule: "content.markup-anchor-duplicate",
                message: `duplicate markup anchor "${slug}"`,
            });
    }
    return errors;
}

/**
 * The anchors a note's events declare: one per `data.events` entry carrying
 * an `id`, at the line its `id` is written on.
 *
 * The `id` is taken as written — {@link module:engine/note-events} holds it to
 * the address-segment charset — and named by the note's own name for the event
 * when one is given, else by its summary.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {string} [raw] - The note's full text, for the line; without it the
 *   line is omitted rather than guessed.
 * @returns {Array<{slug: string, name: string, level: number, line?: number,
 *   kind: "event"}>} In entry order.
 */
export function eventAnchors(fm, raw) {
    const events = fm?.data?.events;
    if (!Array.isArray(events)) return [];
    const out = [];
    events.forEach((entry, position) => {
        if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !entry.id)
            return;
        const named =
            Array.isArray(entry.names) ? entry.names.find((n) => n?.name)?.name : undefined;
        const { line } =
            raw ? positionOfFrontmatterPath(raw, ["data", "events", position, "id"]) : {};
        out.push({
            slug: entry.id,
            name: String(named ?? entry.summary ?? entry.id),
            level: 0,
            ...(line ? { line } : {}),
            kind: "event",
        });
    });
    return out;
}

/**
 * Event `id`s that repeat one of the note's body anchors.
 *
 * A note's anchors are one namespace, so `place-ironfells#sack` names one
 * thing whether `sack` is a heading or an event. Two body anchors that collide
 * are reported by the scanners that read them, and two events sharing an `id`
 * by the event check; this reports the remaining case, an event against a body
 * anchor, at the event's `id`.
 *
 * @param {{file: string, fm: object, raw?: string, body?: string}} note - The
 *   note, as the link index hands it over.
 * @returns {object[]} Findings, each at the colliding `id`.
 */
export function noteAnchorFindings(note) {
    const events = eventAnchors(note.fm, note.raw);
    if (!events.length) return [];
    const body =
        typeof note.body === "string" ?
            note.body
        :   String(note.raw ?? "").replace(/^---\n[\s\S]*?\n---\n?/, "");
    const taken = new Map();
    for (const anchor of collectAnchors(body)) {
        const slug = slugify(anchor.slug);
        if (!taken.has(slug)) taken.set(slug, anchor);
    }
    const findings = [];
    const entries = note.fm.data.events;
    for (const event of events) {
        const other = taken.get(slugify(event.slug));
        if (!other) continue;
        const position = entries.findIndex((entry) => entry?.id === event.slug);
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(note.raw ?? "", ["data", "events", position, "id"]),
            severity: "error",
            rule: "content.event-anchor-duplicate",
            message:
                `\`data.events.${position}.id\` ${event.slug} is already a prose anchor ` +
                "in this note — a note's anchors are one namespace, so an event's `id` " +
                "differs from every heading, caption and block slug",
        });
    }
    return findings;
}

/** The lists inside a scene whose entries carry an `entry` anchor beside the scene's own `id`. */
const SCENE_ENTRY_LISTS = Object.freeze([
    "locations",
    "maps",
    "prerequisites",
    "rewards",
    "obstacles",
]);

/** The lists inside an objective whose entries carry an `entry` anchor. */
const OBJECTIVE_ENTRY_LISTS = Object.freeze(["rewards", "prerequisites"]);

/**
 * The anchors a scenario's scenes declare: one per scene, and one per entry of
 * a scene's lists that carries an `id`, objectives and their rewards and
 * prerequisites at any depth included, at the line its `id` is written on.
 *
 * The `id` is taken as written. Two ids whose slugs match collide, which the
 * structural check reports at the later one.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {string} [raw] - The note's full text, for the line; without it the
 *   line is omitted rather than guessed.
 * @returns {Array<{slug: string, name: string, level: number, line?: number,
 *   kind: "entry"}>} In entry order, a scene before its own entries.
 */
export function entryAnchors(fm, raw) {
    if (fm?.type !== "scenario") return [];
    const data = fm?.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return [];
    const out = [];
    const add = (entry, path) => {
        if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !entry.id)
            return;
        const { line } = raw ? positionOfFrontmatterPath(raw, ["data", ...path, "id"]) : {};
        out.push({
            slug: entry.id,
            name: String(entry.title ?? entry.name ?? entry.text ?? entry.id),
            level: 0,
            ...(line ? { line } : {}),
            kind: "entry",
        });
    };
    /** An objective list, each objective before its rewards, prerequisites and sub-objectives. */
    const objectives = (list, path, level) => {
        if (!Array.isArray(list) || level > MAX_NESTING) return;
        list.forEach((objective, index) => {
            const at = [...path, index];
            add(objective, at);
            if (!objective || typeof objective !== "object") return;
            for (const inner of OBJECTIVE_ENTRY_LISTS)
                if (Array.isArray(objective[inner]))
                    objective[inner].forEach((item, i) => add(item, [...at, inner, i]));
            objectives(objective.objectives, [...at, "objectives"], level + 1);
        });
    };
    if (!Array.isArray(data.scenes)) return out;
    data.scenes.forEach((scene, position) => {
        add(scene, ["scenes", position]);
        if (!scene || typeof scene !== "object") return;
        objectives(scene.objectives, ["scenes", position, "objectives"], 1);
        for (const inner of SCENE_ENTRY_LISTS)
            if (Array.isArray(scene[inner]))
                scene[inner].forEach((item, index) =>
                    add(item, ["scenes", position, inner, index]),
                );
    });
    return out;
}
