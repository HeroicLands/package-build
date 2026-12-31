/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A scenario's scenes, read in one place: which scene stands for the whole
 * adventure, which scenes are played, and the cast, places and cultures every
 * scene names.
 *
 * A scene whose `role` is `adventure` (conventionally `SX`) stands for the
 * whole adventure. It holds what applies across every scene: the adventure-wide
 * cast, places and cultures, the antagonist's clock, the environment, and the
 * prerequisites, rewards and obstacles that can arise in any scene. Every other
 * scene is a playable scene. Every check that counts, orders or times scenes
 * reads {@link playableScenes}, so the adventure scene is skipped in one place.
 *
 * @module
 */

import { isAddressTuple, renderAddress } from "./address.mjs";
import { MAX_NESTING } from "./adventure-limits.mjs";

/** The `role` of the scene that stands for the whole adventure. */
export const ADVENTURE_ROLE = "adventure";

/**
 * The keys only a playable scene carries: the adventure scene is never played,
 * so it has no kind, session, time, fight, leaning or next scene.
 */
export const PLAYABLE_SCENE_KEYS = Object.freeze([
    "kind",
    "session",
    "minutes",
    "combatants",
    "fought",
    "leans",
    "leads",
]);

/** The `environment` keys a playable scene holds for itself. */
export const SCENE_ENVIRONMENT_KEYS = Object.freeze(["when", "conditions"]);

/** The role lists a scene names notes in, which the SQL tables, the infobox and site search unite. */
export const SCENE_ROLE_LISTS = Object.freeze(["cast", "locations", "cultures"]);

const isMap = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value) && !isAddressTuple(value);
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * Whether a scene stands for the whole adventure.
 *
 * @param {unknown} scene - One entry of `data.scenes`.
 * @returns {boolean} Whether its `role` is `adventure`.
 */
export function isAdventureScene(scene) {
    return isMap(scene) && scene.role === ADVENTURE_ROLE;
}

/**
 * The scenes that are played: every scene whose role is not `adventure`.
 *
 * @param {unknown} scenes - `data.scenes` as written.
 * @returns {object[]} The playable scenes, in authored order.
 */
export function playableScenes(scenes) {
    return list(scenes).filter((scene) => isMap(scene) && !isAdventureScene(scene));
}

/**
 * The scenes that stand for the whole adventure. A note holds at most one; the
 * adventures report warns at a second.
 *
 * @param {unknown} scenes - `data.scenes` as written.
 * @returns {object[]} The adventure scenes, in authored order.
 */
export function adventureScenes(scenes) {
    return list(scenes).filter(isAdventureScene);
}

/**
 * The key one role entry is told apart by: its note's Address where it names
 * one, else its `name` or `text`.
 *
 * @param {unknown} entry - A bare Address or a role entry.
 * @returns {string|null} The key, or `null` for an entry that says nothing.
 */
function entryKey(entry) {
    const ref = isMap(entry) ? entry.ref : entry;
    if (isAddressTuple(ref)) return `ref:${renderAddress(ref)}`;
    if (ref !== undefined && ref !== null && ref !== "") return `ref:${String(ref)}`;
    if (!isMap(entry)) return null;
    for (const key of ["name", "text"])
        if (typeof entry[key] === "string" && entry[key].trim()) return `${key}:${entry[key]}`;
    return null;
}

/**
 * Every entry a scenario names in one role list, each once: the list stated at
 * the top level of `data`, then the adventure scene's, then each playable
 * scene's in authored order. For `cast`, each scene's obstacles add their cast
 * after the scene's own.
 *
 * Two entries naming the same note, or stating the same `name` or `text`
 * without a note, are one entry; the first is kept. This union is what the
 * SQL tables give as `data.cast`, `data.locations` and `data.cultures`, what
 * the infobox shows, and where site search reads a scenario's places.
 *
 * @param {Record<string, unknown>} data - The note's `data`.
 * @param {"cast"|"locations"|"cultures"} key - The role list.
 * @returns {unknown[]} The entries, as written.
 */
export function scenarioRoleUnion(data, key) {
    const scenes = list(data?.scenes);
    const ordered = [...adventureScenes(scenes), ...playableScenes(scenes)];
    const entries = [...list(data?.[key])];
    for (const scene of ordered) {
        entries.push(...list(scene[key]));
        if (key === "cast")
            for (const obstacle of list(scene.obstacles))
                if (isMap(obstacle)) entries.push(...list(obstacle.cast));
    }
    const seen = new Set();
    return entries.filter((entry) => {
        const id = entryKey(entry);
        if (id === null || seen.has(id)) return false;
        seen.add(id);
        return true;
    });
}

/** How many levels of objectives the scenes are read to: the format's nesting limit. */
export const OBJECTIVE_LEVELS = MAX_NESTING;

/**
 * Visit every objective of a list, each before its sub-objectives, to
 * {@link OBJECTIVE_LEVELS} levels.
 *
 * @param {unknown} objectives - An `objectives` list as written.
 * @param {ReadonlyArray<string|number>} path - Where the list sits.
 * @param {(objective: object, path: Array<string|number>, parent: object|null) => void} visit -
 *   Called with each objective that is a map, its path and the objective
 *   holding it.
 * @returns {void}
 */
export function eachObjective(objectives, path, visit) {
    const walk = (value, at, parent, level) => {
        if (level > OBJECTIVE_LEVELS) return;
        list(value).forEach((objective, i) => {
            if (!isMap(objective)) return;
            const here = [...at, i];
            visit(objective, here, parent);
            walk(objective.objectives, [...here, "objectives"], objective, level + 1);
        });
    };
    walk(objectives, path, null, 1);
}
