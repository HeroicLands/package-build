/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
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
