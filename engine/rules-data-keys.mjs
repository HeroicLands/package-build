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

/** Diagnostic rules for nested data declarations. */
export const DATA_KEY_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "data-key.shape", description: "A nested data value has its declared shape." },
    {
        code: "data-key.allowed",
        description: "A nested data value belongs to its declared vocabulary.",
    },
    { code: "data-key.unknown", description: "A nested data map contains only declared keys." },
    { code: "data-key.required", description: "A nested data map contains its required keys." },
]);
