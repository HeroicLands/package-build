/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
