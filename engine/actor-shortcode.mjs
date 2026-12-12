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
import { systemData } from "./system-block.mjs";

/**
 * The shortcode a SoHL Actor emits after native system data overlays its defaults.
 * @param {object} fm - A note's frontmatter or published content record.
 * @returns {unknown} The authored runtime shortcode.
 */
export function sohlActorShortcode(fm) {
    const native = systemData(fm, "sohl");
    return Object.hasOwn(native, "shortcode") ? native.shortcode : fm.shortcode || "";
}
