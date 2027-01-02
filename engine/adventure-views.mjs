/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The **generated views** of an adventure note: the lines and tables the build
 * derives from a scenario's `data.scenes`, so an author writes each fact once,
 * in the frontmatter, and the body holds only description.
 *
 * Each view is a declared section, {@link module:engine/declared-sections}: it
 * is placed directly under the authored heading it belongs to, before the
 * prose, and the authored heading is left exactly as written. A view whose
 * heading the body does not have is appended after the author's text under a
 * heading of its own. Nothing is written into the source note.
 *
 * | View                   | Placed under            | Built from                                                          |
 * | ---------------------- | ----------------------- | ------------------------------------------------------------------- |
 * | Where and when         | At a glance             | the adventure scene's `environment` and its `start` locations       |
 * | Objectives             | At a glance             | the adventure scene's `objectives`                                  |
 * | Requires               | At a glance             | the adventure scene's `prerequisites`, then the opening's           |
 * | Short on, Strong in    | Party fit               | `data.party.assumes`, with the scenes whose `leans` name each       |
 * | Obstacle table         | Party fit               | every planned obstacle, each scene's `leans`, each `without`        |
 * | Time budget table      | Time budget             | each session's scenes, their `minutes` and the random encounters    |
 * | Clock table            | Clock                   | the adventure scene's `clock`                                       |
 * | Revelation map         | Revelations             | rewards whose `ref` names an entry of this note as `#id`            |
 * | Clue index             | Revelations             | the same rewards, grouped by the scene that gives each              |
 * | Scene card lines       | the `<id> · ` card      | the scene's objectives, prerequisites, obstacles, rewards and maps  |
 * | Scene clock            | the `<id> · ` card      | the scene's own `clock`                                             |
 * | Random encounters      | the scene or area card  | obstacles carrying `odds` that apply there                          |
 * | Rewards, Loose threads | Outcomes                | the climax's rewards, then the adventure scene's as At any point    |
 * | Handouts               | Handouts                | rewards whose `ref` names a handout note                            |
 * | Cast roster            | Cast                    | every scene's cast and every obstacle's cast, each entry once       |
 * | Maps                   | Places                  | the adventure scene's `maps`                                        |
 * | Player objectives      | Player objectives       | objectives whose `visibility` holds `player`                        |
 *
 * Every view prints nothing when its data is absent, so an adventure that is
 * only an idea is given no view at all. A view reports nothing either: advice
 * and checks belong to the on-demand `package-build adventures` report.
 *
 * Every view is game master material except **Player objectives**, which
 * shows only what the objectives' `visibility` gives players: each objective's
 * `name`, or the note its `ref` names, and its `notes`, never its `gmnotes`.
 * An adventure without the `gm` tag publishes to players, so it is given only
 * the Player objectives.
 *
 * A view goes under an authored heading at the level its contract allows: the
 * note's own level-two headings, the antagonist's Clock at level three, and a
 * card at level three. A deeper heading with the same words, such as a Clock
 * inside a scene card, is left alone.
 *
 * Ids are matched by their slug, as every anchor of a note is, so `#r1` and
 * `#R1` name the same entry. A `#id` is printed as a link only when the body
 * declares the matching anchor outside any secret section, on a card heading
 * as `{#R1}` or on a span: an entry's id alone is no anchor in the page.
 *
 * The views leave authored prose alone: a Short on or Strong in line the body
 * already writes for a capability is not generated again.
 *
 * @module
 */

import { isAddressTuple, parseAddress, readRef, renderAddress } from "./address.mjs";
import { addressSuffixes } from "./address-render.mjs";
import { hasSceneMinutes, scenarioMinutes, sessionBudget } from "./adventure-budget.mjs";
import { MAX_NESTING } from "./adventure-limits.mjs";
import { DEFAULT_ADVENTURE_TERMS } from "./adventure-terms.mjs";
import { collectAnchors } from "./anchors.mjs";
import { slugify } from "./content-slug.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { NOTE_VOCABULARY, isGmNote } from "./note-vocabulary.mjs";
import { outsideOnly } from "./prepared-only.mjs";
import { adventureScenes, eachObjective, playableScenes } from "./scenario-scenes.mjs";

/**
 * The authored headings the views are placed under, each with the deepest
 * heading level it may sit at. A card view is placed under the card heading
 * `<id> · <title>` instead, at {@link CARD_LEVEL} or above.
 *
 * @type {Readonly<Record<string, Readonly<{slug: string, heading: string, maxLevel: number}>>>}
 */
export const ADVENTURE_VIEW_HEADINGS = Object.freeze({
    glance: Object.freeze({ slug: "ataglance", heading: "At a glance", maxLevel: 2 }),
    partyFit: Object.freeze({ slug: "partyfit", heading: "Party fit", maxLevel: 2 }),
    timeBudget: Object.freeze({ slug: "timebudget", heading: "Time budget", maxLevel: 2 }),
    clock: Object.freeze({ slug: "clock", heading: "Clock", maxLevel: 3 }),
    revelations: Object.freeze({ slug: "revelations", heading: "Revelations", maxLevel: 2 }),
    outcomes: Object.freeze({ slug: "outcomes", heading: "Outcomes", maxLevel: 2 }),
    handouts: Object.freeze({ slug: "handouts", heading: "Handouts", maxLevel: 2 }),
    cast: Object.freeze({ slug: "cast", heading: "Cast", maxLevel: 2 }),
    places: Object.freeze({ slug: "places", heading: "Places", maxLevel: 2 }),
    playerObjectives: Object.freeze({
        slug: "playerobjectives",
        heading: "Player objectives",
        maxLevel: 2,
    }),
});

/** The deepest heading level a scene's or an area's card may sit at. */
const CARD_LEVEL = 3;

/** The label the adventure scene's entries carry where a scene is named. */
const ANY_SCENE = "Any scene";

/** The visibility word that names every player. */
const PLAYER = "player";

const isMap = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value) && !isAddressTuple(value);
const list = (value) => (Array.isArray(value) ? value : []);
const said = (value) =>
    (typeof value === "string" && value.trim() !== "") ||
    (typeof value === "number" && Number.isFinite(value));
/** An id as the note's anchor namespace compares it: by its slug. */
const idKey = (value) => slugify(String(value ?? ""));

/**
 * Text set as plain Markdown, its inline markup characters escaped.
 *
 * @param {unknown} text - What the author wrote.
 * @returns {string} Text no surface reads as markup.
 */
export function plainText(text) {
    return String(text ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/([\\`*_[\]<>{}|#!~])/g, "\\$1");
}

/**
 * A `ref` as its author would write it, for a note the surface has no page
 * for: `type-shortcode`, or the text as written.
 *
 * @param {unknown} ref - The `ref` as the record carries it.
 * @returns {string} Plain Markdown text, or `""`.
 */
function writtenRef(ref) {
    // The second written suffix is the `type-shortcode` form.
    if (isAddressTuple(ref)) return plainText(addressSuffixes(ref)[1]);
    return typeof ref === "string" ? plainText(ref) : "";
}

/**
 * Markdown set in a table cell: a wikilink's label separator is escaped, so the
 * table does not read it as a column break.
 *
 * @param {string} markdown - The cell's content.
 * @returns {string} The content, safe in a cell.
 */
function cell(markdown) {
    return markdown.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "[[$1\\|$2]]");
}

/** An id a wikilink can carry as its anchor and its label unchanged. */
const LINKABLE_ID = /^[A-Za-z0-9_.-]+$/;

/**
 * The anchors the body is sure to carry, by slug: every anchor it declares
 * outside a secret section or span.
 *
 * @param {unknown} body - The note's authored body.
 * @returns {Map<string, string>} The slug of each anchor to the anchor as
 *   declared.
 */
function bodyAnchors(body) {
    const anchors = new Map();
    if (typeof body !== "string" || !body.includes("#")) return anchors;
    for (const anchor of collectAnchors(body))
        if (!anchor.spoiler && !anchor.secret && LINKABLE_ID.test(anchor.slug))
            anchors.set(slugify(anchor.slug), anchor.slug);
    return anchors;
}

/**
 * Whether the body writes a labelled line of its own, such as
 * `**Short on stealth.**`.
 *
 * @param {unknown} body - The note's authored body.
 * @param {string} label - The label's words, without the stop.
 * @returns {boolean} Whether the label is written in bold with its stop.
 */
function authoredLabel(body, label) {
    if (typeof body !== "string") return false;
    const words = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    return new RegExp(`\\*\\*${words}\\.\\*\\*`, "i").test(body);
}

/**
 * A list of names as a sentence: `S1`, `S1 and S2`, `S1, S2 and S3`.
 *
 * @param {readonly string[]} items - The names.
 * @returns {string} The sentence.
 */
function sentence(items) {
    return items.length < 2 ?
            items.join("")
        :   `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/**
 * A sentence's ending: a full stop unless it already ends in one.
 *
 * @param {string} text - Markdown.
 * @returns {string} The text, closed.
 */
function closed(text) {
    return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * @typedef {object} ResolvedNote
 * @property {string} link - Markdown that links the note and prints its name.
 * @property {string} [type] - The note's type.
 * @property {boolean} [handout] - Whether the note is a handout.
 * @property {number|null} [minutes] - The table minutes a scenario note's
 *   scenes state, or `null` when they state none.
 */

/**
 * @typedef {(ref: unknown, type?: string) => ResolvedNote|null} NoteResolver
 * Resolves an entry's `ref` to a note with a page; `type` is the type a bare
 * shortcode is read as.
 */

/**
 * What an entry's `ref` names.
 *
 * @param {unknown} ref - The `ref` as the record carries it.
 * @returns {{anchor: string|null, address: unknown}} A same-note anchor, or
 *   the note's Address as written or parsed.
 */
function refParts(ref) {
    if (isAddressTuple(ref)) return { anchor: null, address: ref };
    const read = readRef(ref);
    if (!read) return { anchor: null, address: null };
    return { anchor: read.address ? null : read.anchor, address: read.address };
}

/**
 * Build every view of one adventure.
 *
 * @param {Record<string, unknown>} data - The note's `data`.
 * @param {object} [options]
 * @param {NoteResolver} [options.resolve] - Resolves a `ref` to a note with a
 *   page. Without it, every note is printed as its entry's words.
 * @param {boolean} [options.gm=false] - Whether the note is for the GM alone.
 *   Without it, only the Player objectives are given.
 * @param {string} [options.body] - The note's authored body, for the anchors
 *   it declares and the party-fit lines it writes itself.
 * @param {object} [options.terms] - The adventure terms the time budget uses.
 * @returns {Array<{slug: string, heading: string, card?: string, markdown: string,
 *   placement: "start", anchor: false, maxLevel: number}>} The views, as
 *   declared sections, in the order they read; empty when the note states
 *   nothing a view shows.
 */
export function adventureViews(
    data,
    { resolve = () => null, gm = false, body, terms = DEFAULT_ADVENTURE_TERMS } = {},
) {
    const scenes = list(isMap(data) ? data.scenes : undefined).filter(isMap);
    if (!scenes.length) return [];
    const adventure = adventureScenes(scenes);
    const playable = playableScenes(scenes);
    const adventureIds = new Set(adventure.map((scene) => scene.id));
    const sceneLabel = (id) => (adventureIds.has(id) ? ANY_SCENE : plainText(id));

    // Every entry of the note, with the scene it sits in, so an id can be
    // named by its words and a `#id` can be traced to the scenes giving it.
    const entries = [];
    for (const scene of scenes) {
        eachObjective(scene.objectives, [], (objective) => {
            entries.push({ kind: "objectives", entry: objective, scene });
            for (const kind of ["rewards", "prerequisites"])
                for (const entry of list(objective[kind]).filter(isMap))
                    entries.push({ kind, entry, scene, objective });
        });
        for (const kind of ["prerequisites", "rewards", "obstacles"])
            for (const entry of list(scene[kind]).filter(isMap))
                entries.push({ kind, entry, scene });
    }
    const byId = new Map();
    for (const item of entries)
        if (said(item.entry.id) && !byId.has(idKey(item.entry.id)))
            byId.set(idKey(item.entry.id), item);
    const wordsOf = (item) => [item.entry.name, item.entry.text].find((value) => said(value)) ?? "";

    /** A note's link, or `null` where the `ref` names no note with a page. */
    const noteOf = (ref, type) => {
        const { address } = refParts(ref);
        return address ? resolve(address, type) : null;
    };
    /**
     * A same-note `#id` as its id and the words of the entry it names; the id
     * links its anchor when the body declares one.
     */
    const anchors = bodyAnchors(body);
    const anchorText = (anchor) => {
        const target = byId.get(idKey(anchor));
        const words = target ? wordsOf(target) : "";
        const declared = anchors.get(idKey(anchor));
        const id =
            declared && LINKABLE_ID.test(String(anchor)) ?
                `[[#${declared}|${anchor}]]`
            :   plainText(anchor);
        return words ? `${id} · ${plainText(words)}` : id;
    };
    /** The scenes giving what a `#id` names: the entry itself, or a clue toward it. */
    const giversOf = (anchor) => {
        const givers = [];
        for (const { kind, entry, scene } of entries) {
            if (kind !== "rewards") continue;
            const key = idKey(anchor);
            if (idKey(entry.id) !== key && idKey(refParts(entry.ref).anchor) !== key) continue;
            const label = sceneLabel(scene.id);
            if (!givers.includes(label)) givers.push(label);
        }
        return givers;
    };

    /**
     * One prerequisite, reward or obstacle in words.
     *
     * @param {Record<string, unknown>} entry - The entry.
     * @param {"prerequisites"|"rewards"|"obstacles"} kind - Its list.
     * @returns {string} Markdown.
     */
    const entryWords = (entry, kind) => {
        const parts = [];
        const { anchor } = refParts(entry.ref);
        const note = noteOf(entry.ref, entry.kind === "encounter" ? "scenario" : undefined);
        const id = said(entry.id) ? `**${plainText(entry.id)}**` : "";
        if (anchor && kind === "rewards")
            parts.push([id, `toward ${anchorText(anchor)}`].filter(Boolean).join(" "));
        else if (anchor) parts.push([id, anchorText(anchor)].filter(Boolean).join(" "));
        else if (id) parts.push(id);
        if (note) parts.push(note.link);
        const head = parts.join(", ");
        let line =
            said(entry.text) ?
                head ? `${head}: ${plainText(entry.text)}`
                :   plainText(entry.text)
            :   head;
        if (!line && !anchor && !note) line = writtenRef(entry.ref);
        if (line && kind === "obstacles" && said(entry.kind))
            line = `${line} (${plainText(entry.kind)})`;
        if (!line) return "";
        line = closed(line);
        if (said(entry.condition)) line += ` *When:* ${closed(plainText(entry.condition))}`;
        if (kind === "obstacles" && said(entry.without))
            line += ` *Without it:* ${closed(plainText(entry.without))}`;
        return line;
    };

    /** A cast entry in words: its name, role and count, and the note it names. */
    const castWords = (entry) => {
        const ref = isMap(entry) ? entry.ref : entry;
        const note = ref === undefined || ref === null ? null : noteOf(ref, "being");
        const name = isMap(entry) && said(entry.name) ? plainText(entry.name) : "";
        const parts = [];
        if (name) parts.push(note ? `${name} (${note.link})` : name);
        else if (note) parts.push(note.link);
        else if (isMap(entry) && said(entry.text)) parts.push(plainText(entry.text));
        else if (writtenRef(ref)) parts.push(writtenRef(ref));
        if (!parts.length) return "";
        if (isMap(entry) && said(entry.role)) parts.push(plainText(entry.role));
        if (isMap(entry) && Number.isInteger(entry.count)) parts.push(`×${entry.count}`);
        let line = parts.join(", ");
        if (isMap(entry) && said(entry.text) && (name || note))
            line += `: ${plainText(entry.text)}`;
        return closed(line);
    };

    /** A labelled list, or `""` when it has no lines. */
    const labelled = (label, lines) => {
        const shown = lines.filter(Boolean);
        return shown.length ? `**${label}.**\n\n${shown.join("\n")}` : "";
    };

    /**
     * What an objective is called: its `name`, or else the note or entry its
     * `ref` names, or the `ref` as written.
     *
     * @param {Record<string, unknown>} objective - The objective.
     * @returns {string} Markdown, or `""`.
     */
    const objectiveName = (objective) => {
        if (said(objective.name)) return plainText(objective.name);
        const { anchor } = refParts(objective.ref);
        if (anchor) return anchorText(anchor);
        return noteOf(objective.ref)?.link ?? writtenRef(objective.ref);
    };

    /** A prerequisite in words, with the scenes that give what it names. */
    const needWords = (entry) => {
        const words = entryWords(entry, "prerequisites");
        if (!words) return "";
        const { anchor } = refParts(entry.ref);
        const givers = anchor ? giversOf(anchor) : [];
        return givers.length ? `${words} It is rewarded in ${sentence(givers)}.` : words;
    };
    const needLine = (entry) => {
        const words = needWords(entry);
        return words ? `- ${words}` : "";
    };

    /** Objectives as nested list lines, each with who sees it. */
    const objectiveLines = (objectives) => {
        const lines = [];
        const walk = (value, depth) => {
            if (depth >= MAX_NESTING) return;
            for (const objective of list(value).filter(isMap)) {
                const indent = "  ".repeat(depth);
                const head = [
                    said(objective.id) ? `**${plainText(objective.id)}**` : "",
                    objectiveName(objective),
                ]
                    .filter(Boolean)
                    .join(" ");
                const seen = list(objective.visibility).filter(said).map(String);
                const audience =
                    seen.includes(PLAYER) ? "players see it"
                    : seen.length ? `seen by ${sentence(seen.map(plainText))}`
                    : "GM only";
                let line = `${indent}- ${head ? closed(head) : ""}`.trimEnd();
                if (said(objective.notes)) line += ` ${closed(plainText(objective.notes))}`;
                if (said(objective.gmnotes))
                    line += ` *GM:* ${closed(plainText(objective.gmnotes))}`;
                line += ` (${audience})`;
                const needs = list(objective.prerequisites)
                    .filter(isMap)
                    .map(needWords)
                    .filter(Boolean);
                if (needs.length) line += ` *Needs:* ${needs.join(" ")}`;
                const rewards = list(objective.rewards)
                    .filter(isMap)
                    .map((entry) => entryWords(entry, "rewards"))
                    .filter(Boolean);
                if (rewards.length) line += ` *Gives:* ${rewards.join(" ")}`;
                lines.push(line);
                walk(objective.objectives, depth + 1);
            }
        };
        walk(objectives, 0);
        return lines;
    };

    /** A clock as a table, or `""` for one with no step. */
    const clockTable = (clock) => {
        const steps = list(clock).filter(isMap);
        if (!steps.length) return "";
        const when = (step) =>
            [
                said(step.day) ? `Day ${plainText(step.day)}` : "",
                said(step.time) ? plainText(step.time) : "",
            ]
                .filter(Boolean)
                .join(", ");
        const timed = steps.some((step) => when(step));
        const rows = steps.map(
            (step, i) =>
                `| ${i + 1} | ${plainText(step.event)} | ${plainText(step.sign)} |${timed ? ` ${when(step)} |` : ""}`,
        );
        return [
            `| Step | What happens | Sign the players see |${timed ? " When |" : ""}`,
            `| ---- | ------------ | -------------------- |${timed ? " ---- |" : ""}`,
            ...rows,
        ].join("\n");
    };

    // Random encounters: an obstacle with odds. On a playable scene each row
    // applies to that scene; on the adventure scene a row names its scene or
    // keyed area, and a row naming none applies to every playable scene.
    const encounterRows = new Map();
    const addEncounter = (place, obstacle, odds) => {
        if (!encounterRows.has(place)) encounterRows.set(place, []);
        encounterRows.get(place).push({ obstacle, odds });
    };
    for (const scene of scenes)
        for (const obstacle of list(scene.obstacles).filter(isMap))
            for (const odds of list(obstacle.odds).filter(isMap)) {
                if (!adventureIds.has(scene.id)) addEncounter(String(scene.id), obstacle, odds);
                else if (said(odds.scene)) addEncounter(String(odds.scene), obstacle, odds);
                else
                    for (const one of playable)
                        if (said(one.id)) addEncounter(String(one.id), obstacle, odds);
            }
    const encounterTable = (place) => {
        const rows = encounterRows.get(place) ?? [];
        if (!rows.length) return "";
        const line = ({ obstacle, odds }) => {
            const note = noteOf(obstacle.ref, "scenario");
            const what =
                [note?.link, said(obstacle.text) ? plainText(obstacle.text) : ""]
                    .filter(Boolean)
                    .join(": ") ||
                list(obstacle.cast).map(castWords).filter(Boolean).join(" ") ||
                (said(obstacle.id) ? plainText(obstacle.id) : "");
            const chance = Number.isFinite(odds.prob) ? `${odds.prob}%` : "";
            const every =
                said(odds.unit) ?
                    `${Number.isFinite(odds.period) && odds.period !== 1 ? `${odds.period} ` : ""}${plainText(odds.unit)}${Number.isFinite(odds.period) && odds.period !== 1 ? "s" : ""}`
                :   "";
            return `| ${cell(what)} | ${chance} | ${every} | ${said(odds.text) ? plainText(odds.text) : ""} |`;
        };
        return [
            "**Random encounters.**",
            "",
            "| Encounter | Chance | Every | Note |",
            "| --------- | ------ | ----- | ---- |",
            ...rows.map(line),
        ].join("\n");
    };

    const views = [];
    const view = (target, blocks, card) => {
        const markdown = blocks.filter(Boolean).join("\n\n");
        if (!markdown) return;
        views.push({
            slug: card ? `card-${String(card).toLowerCase()}` : target.slug,
            heading: target.heading,
            ...(card ? { card: String(card) } : {}),
            markdown,
            placement: "start",
            anchor: false,
            maxLevel: card ? CARD_LEVEL : target.maxLevel,
        });
    };

    // At a glance: where and when, the adventure's objectives, and what it
    // requires, the adventure scene's prerequisites first.
    const opening = playable.find((scene) => scene.role === "opening");
    const climax = playable.find((scene) => scene.role === "climax");
    const where = [];
    for (const scene of adventure) {
        const environment = isMap(scene.environment) ? scene.environment : {};
        if (environment.region !== undefined && environment.region !== null) {
            const region = noteOf(environment.region, "place");
            const written = region?.link ?? writtenRef(environment.region);
            if (written) where.push(written);
        }
        for (const location of list(scene.locations).filter(
            (entry) => isMap(entry) && entry.role === "start",
        )) {
            const place = noteOf(location.ref, "place");
            const written =
                place?.link ??
                (said(location.text) ? plainText(location.text) : writtenRef(location.ref));
            if (written) where.push(`starts at ${written}`);
        }
        const when = isMap(environment.when) ? environment.when : {};
        const duration = isMap(when.duration) ? when.duration : {};
        const span = [
            Number.isFinite(duration.days) ?
                `${duration.days} day${duration.days === 1 ? "" : "s"}`
            :   "",
            Number.isFinite(duration.hours) ?
                `${duration.hours} hour${duration.hours === 1 ? "" : "s"}`
            :   "",
            said(duration.text) ? plainText(duration.text) : "",
        ].filter(Boolean);
        const moment = ["season", "date", "period", "time"]
            .filter((key) => said(when[key]))
            .map((key) => plainText(when[key]));
        if (moment.length) where.push(moment.join(", "));
        if (span.length) where.push(`runs ${span.join(", ")}`);
    }
    const requires = [
        ...adventure.flatMap((scene) => list(scene.prerequisites).filter(isMap)),
        ...(opening ? list(opening.prerequisites).filter(isMap) : []),
    ].map(needLine);
    view(ADVENTURE_VIEW_HEADINGS.glance, [
        where.length ? `**Where and when.** ${closed(where.join("; "))}` : "",
        labelled(
            "Objectives",
            adventure.flatMap((scene) => objectiveLines(scene.objectives)),
        ),
        labelled("Requires", requires),
    ]);

    // Party fit: one row for each planned obstacle, and one for a middle scene
    // or the climax that has none; the adventure scene's obstacles first.
    const obstacleRows = [];
    for (const scene of [...adventure, ...playable]) {
        const planned = list(scene.obstacles).filter(
            (entry) => isMap(entry) && !list(entry.odds).length,
        );
        const name =
            adventureIds.has(scene.id) ? ANY_SCENE : (
                [plainText(scene.id), plainText(scene.title)].filter(Boolean).join(" ")
            );
        const leans = list(scene.leans).filter(said).map(plainText).join(", ");
        for (const obstacle of planned) {
            const note = noteOf(obstacle.ref, "scenario");
            const what = [
                said(obstacle.id) ? `**${plainText(obstacle.id)}**` : "",
                note?.link ?? "",
                said(obstacle.text) ? plainText(obstacle.text) : "",
            ]
                .filter(Boolean)
                .join(" ");
            const kind = said(obstacle.kind) ? ` (${plainText(obstacle.kind)})` : "";
            obstacleRows.push({
                obstacle: true,
                row: `| ${name} | ${cell(what)}${kind} | ${leans} | ${said(obstacle.without) ? plainText(obstacle.without) : ""} |`,
            });
        }
        if (!planned.length && ["middle", "climax"].includes(scene.role) && leans)
            obstacleRows.push({
                obstacle: false,
                row: `| ${name} | The scene itself | ${leans} | |`,
            });
    }
    // The Short on and Strong in lines: for each capability the design
    // assumes, how many proficient characters make a party short or strong,
    // and the scenes that lean on it. A line the body writes itself is left
    // to the body.
    const assumes = isMap(data.party) && isMap(data.party.assumes) ? data.party.assumes : {};
    const fitLines = [];
    for (const [capability, count] of Object.entries(assumes)) {
        if (!Number.isInteger(count) || count < 1 || !said(capability)) continue;
        const name = plainText(capability);
        const leaning = playable
            .filter((scene) => list(scene.leans).includes(capability))
            .map((scene) =>
                [plainText(scene.id), plainText(scene.title)].filter(Boolean).join(" · "),
            )
            .filter(Boolean);
        const leaned = leaning.length ? ` Leaned on in ${sentence(leaning)}.` : "";
        if (!authoredLabel(body, `Short on ${capability}`))
            fitLines.push(
                `**Short on ${name}.** ${count === 1 ? "No proficient character." : `Fewer than ${count} proficient characters.`}${leaned}`,
            );
        if (!authoredLabel(body, `Strong in ${capability}`))
            fitLines.push(
                `**Strong in ${name}.** ${count + 2} or more proficient characters.${leaned}`,
            );
    }
    view(ADVENTURE_VIEW_HEADINGS.partyFit, [
        ...fitLines,
        obstacleRows.some((row) => row.obstacle) ?
            [
                "| Scene | Obstacle | Leans on | Without it |",
                "| ----- | -------- | -------- | ---------- |",
                ...obstacleRows.map((row) => row.row),
            ].join("\n")
        :   "",
    ]);

    // The time budget: each session's likely and worst-case minutes, once a
    // scene states its minutes.
    if (hasSceneMinutes(data)) {
        const budget = sessionBudget(data, {
            terms,
            encounterMinutes: (ref) => noteOf(ref, "scenario")?.minutes ?? null,
        });
        const term = (key) =>
            Number.isFinite(terms?.[key]) ? terms[key] : DEFAULT_ADVENTURE_TERMS[key];
        const random = scenes.some((scene) =>
            list(scene.obstacles).some((entry) => isMap(entry) && list(entry.odds).length),
        );
        view(ADVENTURE_VIEW_HEADINGS.timeBudget, [
            [
                "| Session | Scenes | Likely minutes | Worst minutes |",
                "| ------- | ------ | -------------- | ------------- |",
                ...budget.map(
                    (row) =>
                        `| ${row.session} | ${row.scenes.filter(said).map(plainText).join(", ")} | ${row.likely} | ${row.worst} |`,
                ),
            ].join("\n"),
            [
                `Each session starts at the ${term("overheadMinutes")}-minute planning constant.`,
                `The worst case counts each fight at ${term("minutesPerCombatant")} minutes for each combatant.`,
                random ?
                    "A random encounter adds its chance times its cost to the likely minutes, and its full cost to the worst."
                :   "",
            ]
                .filter(Boolean)
                .join(" "),
        ]);
    }

    // The antagonist's clock.
    view(
        ADVENTURE_VIEW_HEADINGS.clock,
        adventure.map((scene) => clockTable(scene.clock)),
    );

    // The revelation map and the clue index: every reward pointing at an
    // entry of this note by `#id`, the adventure scene's first.
    const clues = [];
    for (const scene of [...adventure, ...playable])
        for (const item of entries)
            if (item.scene === scene && item.kind === "rewards" && refParts(item.entry.ref).anchor)
                clues.push(item);
    if (clues.length) {
        // Each target once, by its slug, under the spelling its entry has.
        const clueKey = (clue) => idKey(refParts(clue.entry.ref).anchor);
        const targets = new Map();
        for (const item of entries)
            if (said(item.entry.id) && clues.some((clue) => clueKey(clue) === idKey(item.entry.id)))
                if (!targets.has(idKey(item.entry.id)))
                    targets.set(idKey(item.entry.id), String(item.entry.id));
        for (const clue of clues)
            if (!targets.has(clueKey(clue)))
                targets.set(clueKey(clue), refParts(clue.entry.ref).anchor);
        // A revelation is needed where a prerequisite names it; a twist is
        // needed in the scene where it lands.
        const neededIn = (key) => {
            const scenesNeeding = [];
            const add = (scene) => {
                const label = sceneLabel(scene.id);
                if (!scenesNeeding.includes(label)) scenesNeeding.push(label);
            };
            const target = byId.get(key);
            if (target?.kind === "obstacles") add(target.scene);
            for (const { kind, entry, scene } of entries)
                if (kind === "prerequisites" && idKey(refParts(entry.ref).anchor) === key)
                    add(scene);
            return scenesNeeding.join(", ");
        };
        const mapRows = [...targets].map(([key, anchor]) => {
            const toward = clues
                .filter((clue) => clueKey(clue) === key)
                .map((clue) =>
                    said(clue.entry.id) ?
                        `${plainText(clue.entry.id)} in ${sceneLabel(clue.scene.id)}`
                    :   `a clue in ${sceneLabel(clue.scene.id)}`,
                );
            return `| ${cell(anchorText(anchor))} | ${neededIn(key)} | ${toward.join(", ")} |`;
        });
        const index = [];
        for (const scene of [...adventure, ...playable]) {
            const given = clues.filter((clue) => clue.scene === scene);
            if (!given.length) continue;
            const name =
                adventureIds.has(scene.id) ? ANY_SCENE : (
                    [plainText(scene.id), plainText(scene.title)].filter(Boolean).join(" · ")
                );
            index.push(`- **${name}**`);
            for (const clue of given) index.push(`  - ${entryWords(clue.entry, "rewards")}`);
        }
        view(ADVENTURE_VIEW_HEADINGS.revelations, [
            [
                "**Revelation map.**",
                "",
                "| Clues point to | Needed in | Clues |",
                "| -------------- | --------- | ----- |",
                ...mapRows,
            ].join("\n"),
            labelled("Clue index", index),
        ]);
    }

    // Each playable scene's card.
    for (const scene of playable) {
        if (!said(scene.id)) continue;
        const target = {
            slug: "",
            heading: [plainText(scene.id), plainText(scene.title)].filter(Boolean).join(" · "),
        };
        // An objective's rewards print on its line under Objectives, so
        // Gives holds the scene's own.
        const rewards = list(scene.rewards).filter(isMap);
        const planned = list(scene.obstacles).filter(
            (entry) => isMap(entry) && !list(entry.odds).length,
        );
        const obstacleLines = planned.flatMap((obstacle) => {
            const words = entryWords(obstacle, "obstacles");
            const cast = list(obstacle.cast).map(castWords).filter(Boolean);
            return words || cast.length ?
                    [
                        `- ${words || `An obstacle${said(obstacle.kind) ? ` (${plainText(obstacle.kind)})` : ""}.`}`,
                        ...cast.map((line) => `  - ${line}`),
                    ]
                :   [];
        });
        view(
            target,
            [
                labelled("Objectives", objectiveLines(scene.objectives)),
                labelled("Needs", list(scene.prerequisites).filter(isMap).map(needLine)),
                labelled("Obstacles", obstacleLines),
                labelled(
                    "Gives",
                    rewards.map((entry) => {
                        const words = entryWords(entry, "rewards");
                        return words ? `- ${words}` : "";
                    }),
                ),
                labelled(
                    "Maps",
                    list(scene.maps).map((entry) => mapLine(entry, noteOf)),
                ),
                scene.clock ? labelled("Clock", [clockTable(scene.clock)]) : "",
                encounterTable(String(scene.id)),
            ],
            scene.id,
        );
    }
    // A keyed area's card takes the random encounters naming it.
    for (const scene of adventure)
        for (const area of list(scene.locations).filter(
            (entry) => isMap(entry) && said(entry.id),
        )) {
            const id = String(area.id);
            if (playable.some((one) => one.id === id)) continue;
            view(
                {
                    slug: "",
                    heading: [plainText(id), said(area.text) ? plainText(area.text) : ""]
                        .filter(Boolean)
                        .join(" · "),
                },
                [encounterTable(id)],
                id,
            );
        }

    // Outcomes: the climax's rewards, its loose threads, and what the party
    // can gain at any point.
    const nonClue = (entry) => !refParts(entry.ref).anchor;
    const climaxRewards = climax ? list(climax.rewards).filter(isMap).filter(nonClue) : [];
    const threads = climaxRewards.filter((entry) => {
        const { address } = refParts(entry.ref);
        if (!address) return false;
        const note = resolve(address, "scenario");
        if (note) return note.type === "scenario";
        const parsed =
            isAddressTuple(address) ? address : (
                parseAddress(String(address), {
                    package: "local",
                    system: "note",
                    types: new Set(Object.keys(NOTE_VOCABULARY)),
                })
            );
        return isAddressTuple(parsed) && parsed.type === "scenario";
    });
    const asLines = (items) =>
        items.map((entry) => {
            const words = entryWords(entry, "rewards");
            return words ? `- ${words}` : "";
        });
    view(ADVENTURE_VIEW_HEADINGS.outcomes, [
        labelled("Rewards", asLines(climaxRewards.filter((entry) => !threads.includes(entry)))),
        labelled("Loose threads", asLines(threads)),
        labelled(
            "At any point",
            asLines(
                adventure.flatMap((scene) => list(scene.rewards).filter(isMap).filter(nonClue)),
            ),
        ),
    ]);

    // Handouts: each reward naming a handout note, with where it is given.
    const handouts = [];
    for (const scene of [...adventure, ...playable])
        for (const item of entries) {
            if (item.scene !== scene || item.kind !== "rewards") continue;
            const note = noteOf(item.entry.ref, "lore");
            if (!note?.handout) continue;
            const where = adventureIds.has(scene.id) ? "at any point" : `in ${plainText(scene.id)}`;
            const words = said(item.entry.text) ? `: ${plainText(item.entry.text)}` : "";
            handouts.push(`- ${closed(`${note.link}, given ${where}${words}`)}`);
        }
    view(ADVENTURE_VIEW_HEADINGS.handouts, [handouts.join("\n")]);

    // Cast: every cast entry once, with the scenes it appears in. Two entries
    // are one when they name the same note and the same name, or, naming no
    // note, state the same name or words.
    const roster = new Map();
    const castKey = (entry) => {
        const ref = isMap(entry) ? entry.ref : entry;
        const address =
            ref === undefined || ref === null ? ""
            : isAddressTuple(ref) ? renderAddress(ref)
            : String(ref);
        const name = isMap(entry) && said(entry.name) ? String(entry.name) : "";
        const text =
            !address && !name && isMap(entry) && said(entry.text) ? String(entry.text) : "";
        return address || name || text ? `${address}\u0000${name}\u0000${text}` : null;
    };
    const enrol = (entry, scene) => {
        const key = castKey(entry);
        if (key === null) return;
        if (!roster.has(key)) roster.set(key, { entry, roles: [], counts: [], scenes: [] });
        const row = roster.get(key);
        if (isMap(entry) && said(entry.role) && !row.roles.includes(String(entry.role)))
            row.roles.push(String(entry.role));
        const label = sceneLabel(scene.id);
        if (isMap(entry) && Number.isInteger(entry.count))
            row.counts.push({ count: entry.count, label });
        if (!row.scenes.includes(label)) row.scenes.push(label);
    };
    for (const scene of [...adventure, ...playable]) {
        for (const entry of list(scene.cast)) enrol(entry, scene);
        for (const obstacle of list(scene.obstacles).filter(isMap))
            for (const entry of list(obstacle.cast)) enrol(entry, scene);
    }
    if (roster.size) {
        // One count when every entry agrees, or else each count with its scene.
        const countOf = (counts) =>
            new Set(counts.map((one) => one.count)).size < 2 ?
                String(counts[0]?.count ?? "")
            :   counts.map((one) => `${one.count} (${one.label})`).join(", ");
        const rows = [...roster.values()].map(({ entry, roles, counts, scenes: where }) => {
            const ref = isMap(entry) ? entry.ref : entry;
            const note = ref === undefined || ref === null ? null : noteOf(ref, "being");
            const name = isMap(entry) && said(entry.name) ? plainText(entry.name) : "";
            const words = isMap(entry) && said(entry.text) ? plainText(entry.text) : "";
            let shown = writtenRef(ref);
            if (words) shown = words;
            if (note) shown = note.link;
            if (name) shown = note ? `${name} (${note.link})` : name;
            return `| ${cell(shown)} | ${roles.map(plainText).join(", ")} | ${countOf(counts)} | ${where.join(", ")} |`;
        });
        view(ADVENTURE_VIEW_HEADINGS.cast, [
            ["| Name | Role | Count | Scenes |", "| ---- | ---- | ----- | ------ |", ...rows].join(
                "\n",
            ),
        ]);
    }

    // Places: the map of the whole adventure.
    view(ADVENTURE_VIEW_HEADINGS.places, [
        labelled(
            "Maps",
            adventure.flatMap((scene) => list(scene.maps).map((entry) => mapLine(entry, noteOf))),
        ),
    ]);

    // Player objectives: what the objectives' visibility gives every player.
    // An objective named by a `#id` alone shows the words of that entry only
    // when the entry is itself an objective the players see.
    const playerSees = (objective) =>
        isMap(objective) && list(objective.visibility).includes(PLAYER);
    const playerName = (objective) => {
        if (said(objective.name)) return plainText(objective.name);
        const { anchor } = refParts(objective.ref);
        if (!anchor) return noteOf(objective.ref)?.link ?? writtenRef(objective.ref);
        const target = byId.get(idKey(anchor));
        return target?.kind === "objectives" && playerSees(target.entry) ?
                objectiveName(target.entry)
            :   "";
    };
    const shown = [];
    const walk = (value, depth, level) => {
        if (level >= MAX_NESTING) return;
        for (const objective of list(value).filter(isMap)) {
            const name = playerSees(objective) ? playerName(objective) : "";
            if (name) {
                const notes = said(objective.notes) ? ` ${closed(plainText(objective.notes))}` : "";
                shown.push(`${"  ".repeat(depth)}- ${closed(name)}${notes}`);
            }
            walk(objective.objectives, name ? depth + 1 : depth, level + 1);
        }
    };
    for (const scene of [...adventure, ...playable]) walk(scene.objectives, 0, 0);
    view(ADVENTURE_VIEW_HEADINGS.playerObjectives, [shown.join("\n")]);

    return gm ? views : (
            views.filter((one) => one.slug === ADVENTURE_VIEW_HEADINGS.playerObjectives.slug)
        );
}

/**
 * One map entry in words.
 *
 * @param {unknown} entry - A bare Address, or `{id, ref, name, text}`.
 * @param {(ref: unknown, type?: string) => ResolvedNote|null} noteOf - Resolves a `ref`.
 * @returns {string} A list line, or `""` for an entry with nothing to show.
 */
function mapLine(entry, noteOf) {
    const ref = isMap(entry) ? entry.ref : entry;
    const note = ref === undefined || ref === null ? null : noteOf(ref, "map");
    const id = isMap(entry) && said(entry.id) ? `**${plainText(entry.id)}**` : "";
    const name = isMap(entry) && said(entry.name) ? plainText(entry.name) : "";
    const head = [id, name, note && name ? `(${note.link})` : (note?.link ?? "")]
        .filter(Boolean)
        .join(" ");
    const text = isMap(entry) && said(entry.text) ? plainText(entry.text) : "";
    const line = head && text ? `${head}: ${text}` : head || text || writtenRef(ref);
    return line ? `- ${closed(line)}` : "";
}

/**
 * Resolve a `ref` to a note with a page among the records a surface
 * publishes, and the fetched indexes.
 *
 * A ref naming a note the surface does not publish resolves to `null`, and
 * the view prints the entry's words instead of a link, so a view never adds a
 * link that cannot be followed.
 *
 * @param {object[]} records - The content-index records of the surface.
 * @param {object} [options]
 * @param {Map<string, object>} [options.foreignIndex] - The fetched indexes.
 * @param {object} [options.config] - The resolved configuration.
 * @returns {NoteResolver} The resolver.
 */
export function adventureNoteResolver(records, { foreignIndex = new Map(), config } = {}) {
    const pages = new Map();
    for (const record of records) {
        if (!isNoteRecord(record) || !record.address?.canonical) continue;
        const key = renderAddress({ ...record.address.canonical, system: "note" });
        if (!pages.has(key) || record.address.canonical.system === "note") pages.set(key, record);
    }
    const types = new Set(Object.keys(NOTE_VOCABULARY));
    return (ref, type) => {
        const tuple =
            isAddressTuple(ref) ? ref : (
                parseAddress(String(ref ?? ""), {
                    package: config?.contentPackage,
                    system: "note",
                    types,
                    config,
                    ...(type ? { type } : {}),
                })
            );
        if (!isAddressTuple(tuple)) return null;
        const key = renderAddress({ ...tuple, system: "note" });
        const record = pages.get(key);
        const foreign = record ? null : foreignIndex.get(key);
        const found = record ?? (foreign?.address ? foreign : null);
        if (!found) return null;
        return {
            link: `[[${key}|]]`,
            type: found.type,
            handout: found.type === "lore" && found.subType === "handout",
            minutes: found.type === "scenario" ? scenarioMinutes(found.data) : null,
        };
    };
}

/**
 * The views of every adventure among a surface's records.
 *
 * A note tagged `gm` is given every view. Any other note reaches players, so
 * it is given only its Player objectives.
 *
 * @param {object[]} records - The content-index records of the surface, of
 *   the audience it publishes to.
 * @param {object} options
 * @param {(record: object) => string} options.fileOf - A record's note file.
 * @param {Map<string, object>} [options.foreignIndex] - The fetched indexes.
 * @param {object} [options.config] - The resolved configuration.
 * @param {string|Set<string>} [options.only] - The note file, or files, to
 *   build views for; absent, every note.
 * @param {(file: string) => string|undefined} [options.bodyOf] - A note file's
 *   authored body; absent, the views read no body.
 * @returns {Map<string, ReturnType<typeof adventureViews>>} Note file to its
 *   views, for every note given at least one.
 */
export function adventureViewSections(
    records,
    { fileOf, foreignIndex, config, only, bodyOf } = {},
) {
    const out = new Map();
    const scenarios = records.filter(
        (record) =>
            isNoteRecord(record) &&
            record.type === "scenario" &&
            Array.isArray(record.data?.scenes),
    );
    if (!scenarios.length) return out;
    const resolve = adventureNoteResolver(records, { foreignIndex, config });
    for (const record of scenarios) {
        const file = fileOf(record);
        if (outsideOnly(only, file)) continue;
        const views = adventureViews(record.data, {
            resolve,
            gm: isGmNote(record),
            body: bodyOf?.(file),
            terms: config?.adventures?.terms,
        });
        if (views.length) out.set(file, views);
    }
    return out;
}
