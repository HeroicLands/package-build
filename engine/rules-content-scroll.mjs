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

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Diagnostic rules emitted by scroll scanning. */
export const CONTENT_SCROLL_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "content.scroll-empty", description: "A scroll contains text." },
    { code: "content.scroll-attributes-braces", description: "Scroll attributes use braces." },
    { code: "content.scroll-id", description: "A scroll does not declare an ID." },
    { code: "content.scroll-attribute-unknown", description: "A scroll attribute is recognized." },
    { code: "content.scroll-rows", description: "A scroll row count is a positive whole number." },
    {
        code: "content.scroll-cols",
        description: "A scroll column count is a positive whole number.",
    },
    { code: "content.scroll-unclosed", description: "A scroll has a closing fence." },
    {
        code: "content.scroll-script-horizontal",
        description: "A scroll sets a script written in columns.",
    },
]);
