/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The curated Foundry region-event vocabulary, as plain data.
 *
 * Deliberately **plain ESM** — no TypeScript, no `@src` aliases, no Foundry —
 * so the Foundry runtime and any build-time consumer read one list, and the
 * events a region trigger forwards cannot drift between them.
 *
 * The runtime reaches it through the package's `./engine/region-events` entry
 * point. It is engine-side, not SoHL-side, because a Scene region exported
 * from any content module — an adventure module included — names its events
 * from this vocabulary.
 *
 * The prose explaining *why* each event is curated or excluded lives with the
 * typed re-exports in `src/entity/event/region-triggers.ts`, which is the
 * documented surface.
 */

/**
 * The curated Foundry region-event → SoHL trigger-name map. The keys are the
 * `CONST.REGION_EVENTS` string values SoHL forwards.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const REGION_EVENT_TO_TRIGGER = Object.freeze({
    tokenEnter: "regionTokenEnter",
    tokenExit: "regionTokenExit",
    tokenTurnStart: "regionTokenTurnStart",
    tokenTurnEnd: "regionTokenTurnEnd",
    tokenRoundStart: "regionTokenRoundStart",
    tokenRoundEnd: "regionTokenRoundEnd",
});

/**
 * The Foundry region-event names SoHL forwards (the keys of the map).
 *
 * @type {readonly string[]}
 */
export const CURATED_REGION_EVENTS = Object.freeze(Object.keys(REGION_EVENT_TO_TRIGGER));

/**
 * Region events SoHL deliberately does **not** forward: the continuous
 * (`tokenMove*`), view-dependent (`tokenAnimate*`) and lifecycle
 * (`behavior*`, `regionBoundary`) streams.
 *
 * @type {readonly string[]}
 */
export const EXCLUDED_REGION_EVENTS = Object.freeze([
    "tokenMoveIn",
    "tokenMoveOut",
    "tokenMoveWithin",
    "tokenAnimateIn",
    "tokenAnimateOut",
    "regionBoundary",
    "behaviorActivated",
    "behaviorDeactivated",
    "behaviorViewed",
    "behaviorUnviewed",
]);
