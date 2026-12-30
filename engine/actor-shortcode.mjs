/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
