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

import { ownedBy } from "./diagnostic-rules.mjs";

/** Rules for the format specification check and the asset rows of the configuration. */
export const TOOLING_CHECK_RULES = ownedBy(
    ["tooling"],
    [
        {
            code: "format.schema-target-undeclared",
            description:
                "Every `system.*` target the format specification names is a field the system's schema declares.",
        },
        {
            code: "format.field-drift",
            description:
                "The format specification and the field declarations map a shared source to the same target.",
        },
        {
            code: "config.asset-row-picture-root",
            stages: ["configuration"],
            description:
                "A `packageBuild.assets` row copies nothing from the icon or image roots, which the stage copies itself.",
        },
    ],
);
