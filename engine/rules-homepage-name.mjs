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

/** Diagnostic rules for the package homepage. */
export const HOMEPAGE_NAME_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "homepage.required", description: "A content tree contains a homepage." },
    { code: "homepage.duplicate", description: "A content tree has only one homepage." },
    { code: "homepage.shortcode-required", description: "A homepage declares a shortcode." },
    { code: "homepage.id-forbidden", description: "A homepage has no compendium document ID." },
    { code: "homepage.landing-forbidden", description: "A homepage has no landing card block." },
]);
