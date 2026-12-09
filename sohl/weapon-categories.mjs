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
 * The weapon categories a weapon's `weaponCategory` and a combat maneuver's
 * `weaponCategory` list may name.
 *
 * Plain ESM for the reason `./affiliation-standings.mjs` is: the pack scripts
 * run under bare `node`, so they cannot read the runtime's TypeScript
 * `WEAPON_CATEGORY`. This module is where the pipeline reads the list from.
 *
 * The runtime keeps its own `WEAPON_CATEGORY` declaration, because the build
 * guards that generate its type catalog and check its localization parse that
 * literal out of the source. The two lists must stay equal: a category the
 * runtime declares and this list lacks is refused at build time, and one this
 * list admits and the runtime lacks compiles into a value the system does not
 * know. Comparing them is the system's to test, since its tests can import
 * this package and this package cannot read the runtime; nothing here compares
 * them.
 *
 * Ordered as the runtime declares them: the weapon families, then one family
 * per kind of natural weapon.
 *
 * @type {readonly string[]}
 */
export const WEAPON_CATEGORIES = Object.freeze([
    "axe",
    "bow",
    "club",
    "crossbow",
    "flail",
    "knife",
    "net",
    "polearm",
    "shield",
    "siege",
    "sling",
    "sword",
    "thrown",
    "whip",
    "punch",
    "kick",
    "headbutt",
    "bite",
    "grab",
    "hold",
    "press",
    "trip",
    "limbblock",
    "claw",
    "talon",
    "tail",
    "gore",
    "sting",
    "constrict",
    "breath",
    "trample",
]);
