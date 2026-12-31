/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **What a scenario without the `gm` tag gives its readers.** Such a note is
 * published to players, so every output a reader sees carries only what the
 * players may know of its scenes:
 *
 * - No `gmnotes`, at any depth of a scene.
 * - Only the objectives whose `visibility` holds `player`. A player objective
 *   held by an objective the players do not see takes that objective's place.
 * - No objective with no `name` whose `ref` is a `#id` naming an entry the
 *   players do not see. The Player objectives view leaves that objective out
 *   too.
 * - No obstacle of kind `twist`.
 * - No reward, prerequisite or obstacle `text` or `condition`, no obstacle
 *   `without` or `odds`, no clock step `event`, and no map `text`. The
 *   adventure guide names each of these GM-facing.
 * - No reward or prerequisite whose `ref` is a `#id` naming an entry left out,
 *   followed through every chain of such names.
 * - No `entry` anchor for an entry left out. A kept `entry` anchor is named
 *   from what remains of its entry, or by its id.
 *
 * Everything else stays: each entry's `id`, `ref`, `name`, `kind`, `role`
 * and `count`, a scene's `title` and timing, its `locations`, `cultures`,
 * `cast`, `maps` and `environment`, and a clock step's `sign`, `day` and
 * `time`. The cast, place and culture unions and the map lists therefore read
 * as before.
 *
 * The SQL tables and a website page's front matter read a scenario through
 * {@link playerScenarioNote}. A note tagged `gm` is published only to the GM,
 * so it keeps every entry. The compile, the generated views, the adventures
 * report and the checks read the full data, never this projection.
 *
 * @module
 */

import { isAddressTuple, readRef } from "./address.mjs";
import { MAX_NESTING } from "./adventure-limits.mjs";
import { slugify } from "./content-slug.mjs";
import { isGmNote } from "./note-vocabulary.mjs";

/** The visibility word that names every player. */
const PLAYER = "player";

/** The obstacle kind that holds a twist. */
const TWIST = "twist";

/** The lists of a scene and an objective that hold rewards and prerequisites. */
const NAMED_LISTS = Object.freeze(["rewards", "prerequisites"]);

/** The GM-facing keys of a reward or a prerequisite. */
const ENTRY_GM_KEYS = Object.freeze(["text", "condition"]);

/** The GM-facing keys of an obstacle. */
const OBSTACLE_GM_KEYS = Object.freeze([...ENTRY_GM_KEYS, "without", "odds"]);

/** The GM-facing keys of a map entry. */
const MAP_GM_KEYS = Object.freeze(["text"]);

/** The GM-facing keys of a clock step. */
const CLOCK_GM_KEYS = Object.freeze(["event"]);

/** The lists of a scene whose entries carry an `entry` anchor. */
const SCENE_ENTRY_LISTS = Object.freeze([
    "locations",
    "maps",
    "prerequisites",
    "rewards",
    "obstacles",
]);

const isMap = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value) && !isAddressTuple(value);
const list = (value) => (Array.isArray(value) ? value : []);
const said = (value) =>
    (typeof value === "string" && value.trim() !== "") ||
    (typeof value === "number" && Number.isFinite(value));
/** An id as the note's anchor namespace compares it: by its slug. */
const idKey = (value) => slugify(String(value ?? ""));

/**
 * The same-note id a `ref` names, or `null` where it names a note or nothing.
 *
 * @param {unknown} ref - The `ref` as written or encoded.
 * @returns {string|null} The id's slug.
 */
function anchorOf(ref) {
    if (isAddressTuple(ref)) return null;
    const read = readRef(ref);
    return read && !read.address && read.anchor ? idKey(read.anchor) : null;
}

/**
 * A value with every `gmnotes` key removed, at any depth. A value that holds
 * itself is cut where it repeats.
 *
 * @param {unknown} value - Part of a scene.
 * @param {Set<object>} [above] - The values holding this one.
 * @returns {unknown} A copy without GM notes.
 */
function withoutGmNotes(value, above = new Set()) {
    if (value === null || typeof value !== "object" || isAddressTuple(value)) return value;
    const plain =
        Array.isArray(value) || [Object.prototype, null].includes(Object.getPrototypeOf(value));
    if (!plain) return value;
    if (above.has(value)) return null;
    above.add(value);
    const copy =
        Array.isArray(value) ?
            value.map((inner) => withoutGmNotes(inner, above))
        :   Object.fromEntries(
                Object.entries(value)
                    .filter(([key]) => key !== "gmnotes")
                    .map(([key, inner]) => [key, withoutGmNotes(inner, above)]),
            );
    above.delete(value);
    return copy;
}

/**
 * An entry without the given keys; anything that is not a map is kept as is.
 *
 * @param {unknown} entry - A list entry.
 * @param {readonly string[]} keys - The keys to leave out.
 * @returns {unknown} The entry, or a copy without the keys.
 */
function without(entry, keys) {
    if (!isMap(entry) || !keys.some((key) => key in entry)) return entry;
    return Object.fromEntries(Object.entries(entry).filter(([key]) => !keys.includes(key)));
}

/**
 * The scenes of a scenario as its players may read them.
 *
 * @param {unknown[]} scenes - `data.scenes` as written.
 * @returns {{scenes: unknown[], withheld: Set<string>}} The scenes, and the
 *   slug of every entry id left out.
 */
function playerScenes(scenes) {
    const maps = scenes.filter(isMap);

    // Every objective of the note by id, as the Player objectives view reads it.
    const objectives = new Map();
    const index = (value, level) => {
        if (level > MAX_NESTING) return;
        for (const objective of list(value).filter(isMap)) {
            if (said(objective.id) && !objectives.has(idKey(objective.id)))
                objectives.set(idKey(objective.id), objective);
            index(objective.objectives, level + 1);
        }
    };
    for (const scene of maps) index(scene.objectives, 1);

    const playerSees = (objective) => list(objective.visibility).includes(PLAYER);
    const shown = (objective) => {
        if (!playerSees(objective)) return false;
        if (said(objective.name)) return true;
        const anchor = anchorOf(objective.ref);
        if (!anchor) return true;
        const target = objectives.get(anchor);
        return Boolean(target && playerSees(target));
    };
    const isTwist = (obstacle) => isMap(obstacle) && obstacle.kind === TWIST;

    // The entries left out, settled before anything is copied: each hidden
    // objective with the entries it holds, each twist, then every reward or
    // prerequisite naming one of those, until no more are found.
    const withheld = new Set();
    const withhold = (entry) => {
        if (isMap(entry) && said(entry.id)) withheld.add(idKey(entry.id));
    };
    const named = [];
    // A player objective under a hidden one is lifted, not hidden. Nothing
    // past the nesting limit is published, so the walk stops there.
    const mark = (value, level) => {
        if (level > MAX_NESTING) return;
        for (const objective of list(value).filter(isMap)) {
            const out = !shown(objective);
            if (out) withhold(objective);
            for (const key of NAMED_LISTS)
                for (const entry of list(objective[key]).filter(isMap))
                    if (out) withhold(entry);
                    else named.push(entry);
            mark(objective.objectives, level + 1);
        }
    };
    for (const scene of maps) {
        mark(scene.objectives, 1);
        for (const key of NAMED_LISTS) named.push(...list(scene[key]).filter(isMap));
        for (const obstacle of list(scene.obstacles)) if (isTwist(obstacle)) withhold(obstacle);
    }
    const namesWithheld = (entry) => {
        const anchor = anchorOf(entry.ref);
        return anchor !== null && withheld.has(anchor);
    };
    for (let grew = true; grew;) {
        const before = withheld.size;
        for (const entry of named) if (namesWithheld(entry)) withhold(entry);
        grew = withheld.size > before;
    }

    const keepNamed = (entries) =>
        entries
            .filter((entry) => !isMap(entry) || !namesWithheld(entry))
            .map((entry) => without(entry, ENTRY_GM_KEYS));
    const withNamed = (holder) => {
        const copy = { ...holder };
        for (const key of NAMED_LISTS)
            if (Array.isArray(copy[key])) copy[key] = keepNamed(copy[key]);
        return copy;
    };
    const keep = (value, level) =>
        level > MAX_NESTING ?
            []
        :   list(value)
                .filter(isMap)
                .flatMap((objective) => {
                    const inner = keep(objective.objectives, level + 1);
                    if (!shown(objective)) return inner;
                    const copy = withNamed(objective);
                    if ("objectives" in copy) copy.objectives = inner;
                    return [copy];
                });
    const out = scenes.map((scene) => {
        if (!isMap(scene)) return withoutGmNotes(scene);
        const copy = withNamed(scene);
        if ("objectives" in copy) copy.objectives = keep(copy.objectives, 1);
        if (Array.isArray(copy.obstacles))
            copy.obstacles = copy.obstacles
                .filter((obstacle) => !isTwist(obstacle))
                .map((obstacle) => without(obstacle, OBSTACLE_GM_KEYS));
        if (Array.isArray(copy.maps)) copy.maps = copy.maps.map((map) => without(map, MAP_GM_KEYS));
        if (Array.isArray(copy.clock))
            copy.clock = copy.clock.map((step) => without(step, CLOCK_GM_KEYS));
        return withoutGmNotes(copy);
    });
    return { scenes: out, withheld };
}

/**
 * The name each kept entry's anchor carries, read from what players may read
 * of it, as the anchor index names an entry: its title, name or text.
 *
 * @param {unknown[]} scenes - The scenes players read.
 * @returns {Map<string, string>} An id's slug to its name.
 */
function anchorNames(scenes) {
    const names = new Map();
    const add = (entry) => {
        if (!isMap(entry) || !said(entry.id) || names.has(idKey(entry.id))) return;
        const name = [entry.title, entry.name, entry.text].find(said);
        names.set(idKey(entry.id), String(name ?? entry.id));
    };
    const objectives = (value, level) => {
        if (level > MAX_NESTING) return;
        for (const objective of list(value).filter(isMap)) {
            add(objective);
            for (const key of NAMED_LISTS) list(objective[key]).forEach(add);
            objectives(objective.objectives, level + 1);
        }
    };
    for (const scene of scenes.filter(isMap)) {
        add(scene);
        objectives(scene.objectives, 1);
        for (const key of SCENE_ENTRY_LISTS) list(scene[key]).forEach(add);
    }
    return names;
}

/**
 * A note as an output read by players carries it.
 *
 * A scenario without the `gm` tag loses what its players may not read, as
 * the module states. Any other note, a scenario tagged `gm`, and a scenario
 * with no scenes come back unchanged.
 *
 * @template {{type?: unknown, tags?: unknown, data?: unknown, anchors?: unknown}} T
 * @param {T} note - A content-index record or a note's front matter.
 * @returns {T} The note, or a copy holding only what players may read.
 */
export function playerScenarioNote(note) {
    if (!isMap(note) || note.type !== "scenario" || isGmNote(note)) return note;
    const data = note.data;
    if (!isMap(data) || !Array.isArray(data.scenes)) return note;
    const { scenes, withheld } = playerScenes(data.scenes);
    const copy = { ...note, data: { ...data, scenes } };
    if (Array.isArray(note.anchors)) {
        const names = anchorNames(scenes);
        copy.anchors = note.anchors
            .filter((anchor) => !(anchor?.kind === "entry" && withheld.has(idKey(anchor.slug))))
            .map((anchor) =>
                anchor?.kind === "entry" ?
                    { ...anchor, name: names.get(idKey(anchor.slug)) ?? String(anchor.slug) }
                :   anchor,
            );
    }
    return copy;
}
