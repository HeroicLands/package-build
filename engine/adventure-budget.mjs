/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * An adventure's **time budget**, one row per planned session, read in one
 * place by the adventures report and by the Time budget view.
 *
 * Every session starts at the planning constant, `overheadMinutes`. The likely
 * figure adds the `minutes` of each playable scene in the session. The worst
 * figure adds, for each of those scenes, the larger of its `minutes` and the
 * fight estimate, `minutesPerCombatant` for each of its `combatants`. A scene's
 * minutes cover its planned obstacles, so a planned encounter adds nothing.
 *
 * A **random encounter** is an obstacle with `odds`. Each odds row is one check
 * in each scene it applies to: the playable scene that carries the obstacle,
 * or, on the adventure scene, the scene its `scene` names, the scene that lists
 * the keyed area or holds the puzzle it names, or every playable scene when it
 * names none. An encounter costs the `minutes` of the scenario note its `ref`
 * names, or `encounterMinutes` when that note states none. Its worst cost is
 * the larger of that cost and the fight estimate for its cast, the cast counts
 * plus `plannedHeroes`. The likely figure adds `cost × prob / 100` for each
 * check; the worst adds the worst cost of each check whose `prob` is above 0.
 * The likely figure is rounded to the nearest minute.
 *
 * In a one-session adventure, a scene with no `session` is in session 1.
 *
 * @module
 */

import { DEFAULT_ADVENTURE_TERMS } from "./adventure-terms.mjs";
import { slugify } from "./content-slug.mjs";
import { adventureScenes, playableScenes } from "./scenario-scenes.mjs";

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const number = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const minutesOf = (value) => (Number.isInteger(value) && value >= 0 ? value : null);
const idKey = (value) =>
    (typeof value === "string" && value) || typeof value === "number" ? slugify(String(value)) : "";

/**
 * The number of sessions an adventure plans: `plannedSessions` from 1 to 4,
 * or 1 when it states none in range.
 *
 * @param {unknown} data - The note's `data`.
 * @returns {number} The session count.
 */
export function plannedSessionCount(data) {
    const sessions = isMap(data) ? data.plannedSessions : undefined;
    return Number.isInteger(sessions) && sessions >= 1 && sessions <= 4 ? sessions : 1;
}

/**
 * The session a scene belongs to: its own `session`, or session 1 when it
 * states none and the adventure plans a single session.
 *
 * @param {unknown} scene - One scene.
 * @param {number} sessions - The planned session count.
 * @returns {unknown} The session number, or `undefined` when the scene has none.
 */
export function sceneSession(scene, sessions) {
    const session = isMap(scene) ? scene.session : undefined;
    return session === undefined && sessions === 1 ? 1 : session;
}

/**
 * The table minutes a scenario note states: the sum of its playable scenes'
 * `minutes`.
 *
 * @param {unknown} data - The scenario's `data`.
 * @returns {number|null} The minutes, or `null` when no playable scene states
 *   any.
 */
export function scenarioMinutes(data) {
    const stated = playableScenes(isMap(data) ? data.scenes : undefined)
        .map((scene) => minutesOf(isMap(scene) ? scene.minutes : undefined))
        .filter((minutes) => minutes !== null);
    return stated.length ? stated.reduce((sum, minutes) => sum + minutes, 0) : null;
}

/**
 * Whether any playable scene states its `minutes`, which is what a time
 * budget is built from.
 *
 * @param {unknown} data - The note's `data`.
 * @returns {boolean} Whether a scene states minutes.
 */
export function hasSceneMinutes(data) {
    return scenarioMinutes(data) !== null;
}

/**
 * @typedef {object} BudgetRow
 * @property {number} session - The session number, from 1.
 * @property {unknown[]} scenes - The ids of the playable scenes in it, in
 *   authored order.
 * @property {number} likely - The likely minutes, the planning constant included.
 * @property {number} worst - The worst-case minutes.
 */

/**
 * Each planned session's likely and worst-case minutes.
 *
 * @param {unknown} data - The note's `data`.
 * @param {object} [options]
 * @param {object} [options.terms] - The adventure terms.
 * @param {(ref: unknown) => number|null} [options.encounterMinutes] - The
 *   minutes the scenario note a random encounter's `ref` names states, or
 *   `null` when it names none or the note states none.
 * @returns {BudgetRow[]} One row per session; empty when the note has no scenes.
 */
export function sessionBudget(data, { terms = DEFAULT_ADVENTURE_TERMS, encounterMinutes } = {}) {
    const term = (key) =>
        Number.isFinite(terms?.[key]) ? terms[key] : DEFAULT_ADVENTURE_TERMS[key];
    const all = list(isMap(data) ? data.scenes : undefined).filter(isMap);
    if (!all.length) return [];
    const sessions = plannedSessionCount(data);
    const playable = playableScenes(all).filter(isMap);
    const sessionOf = (scene) => sceneSession(scene, sessions);
    const perCombatant = term("minutesPerCombatant");

    // Each random-encounter check, with the playable scene it applies to.
    const appliesTo = (place) => {
        const key = idKey(place);
        return playable.filter(
            (scene) =>
                idKey(scene.id) === key ||
                list(scene.locations).some(
                    (entry) =>
                        isMap(entry) &&
                        (idKey(entry.id) === key ||
                            (typeof entry.ref === "string" &&
                                entry.ref.startsWith("#") &&
                                idKey(entry.ref.slice(1)) === key)),
                ) ||
                list(scene.obstacles).some((entry) => isMap(entry) && idKey(entry.id) === key),
        );
    };
    const checks = [];
    const adventure = new Set(adventureScenes(all));
    for (const scene of all)
        for (const obstacle of list(scene.obstacles).filter(isMap))
            for (const odds of list(obstacle.odds).filter(isMap)) {
                const where =
                    !adventure.has(scene) ? [scene]
                    : idKey(odds.scene) ? appliesTo(odds.scene)
                    : playable;
                for (const one of where) checks.push({ scene: one, obstacle, odds });
            }
    const costOf = (obstacle) => {
        const stated = encounterMinutes?.(obstacle.ref);
        const cost = Number.isFinite(stated) ? stated : term("encounterMinutes");
        const cast = list(obstacle.cast);
        if (!cast.length) return { likely: cost, worst: cost };
        const opponents = cast.reduce((sum, entry) => {
            const count = isMap(entry) ? entry.count : undefined;
            return sum + (Number.isInteger(count) && count >= 0 ? count : 1);
        }, 0);
        return {
            likely: cost,
            worst: Math.max(cost, perCombatant * (opponents + term("plannedHeroes"))),
        };
    };

    const budget = [];
    for (let session = 1; session <= sessions; session++) {
        let likely = term("overheadMinutes"),
            worst = term("overheadMinutes");
        const inSession = playable.filter((scene) => sessionOf(scene) === session);
        for (const scene of inSession) {
            const minutes = number(scene.minutes);
            likely += minutes;
            worst += Math.max(minutes, perCombatant * number(scene.combatants));
            for (const check of checks) {
                if (check.scene !== scene) continue;
                const prob = number(check.odds.prob);
                if (prob <= 0) continue;
                const cost = costOf(check.obstacle);
                likely += (cost.likely * Math.min(prob, 100)) / 100;
                worst += cost.worst;
            }
        }
        budget.push({
            session,
            scenes: inSession.map((scene) => scene.id),
            likely: Math.round(likely),
            worst: Math.round(worst),
        });
    }
    return budget;
}
