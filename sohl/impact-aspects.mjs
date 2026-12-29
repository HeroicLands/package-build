/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The impact aspects a combat maneuver's `aspects` list may name: how a strike
 * wounds.
 *
 * Plain ESM for the reason `./weapon-categories.mjs` is, and equal to the
 * runtime's `IMPACT_ASPECT` under the same rule: comparing them is the
 * system's to test. Ordered as the runtime declares them.
 *
 * @type {readonly string[]}
 */
export const IMPACT_ASPECTS = Object.freeze(["blunt", "edged", "piercing", "fire"]);
