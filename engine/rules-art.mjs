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

/** Artwork rules declared by the picture pipeline. */
export const ART_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "art.composition-self-reference",
        description: "A composition cannot use itself as a component.",
    },
    {
        code: "art.composition-component-missing",
        description: "A composition names an existing component.",
    },
    {
        code: "art.composition-component-duplicate",
        description: "A composition component has a unique address.",
    },
    {
        code: "art.composition-component-nested",
        description: "A composition component is a source without its own recipe.",
    },
    {
        code: "art.dependency-master-unindexed",
        description: "A dependency master appears in its pinned artwork index.",
    },
    {
        code: "art.dependency-master-mismatch",
        description: "A dependency master's metadata matches its pinned artwork index.",
    },
    {
        code: "art.referenced-master-missing",
        description: "A referenced indexed picture has its original available.",
    },
    { code: "art.slot-size", description: "A picture fits the dimensions required by its slot." },
]);
