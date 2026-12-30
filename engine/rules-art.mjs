/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
    { code: "art.slot-size", description: "A picture fits the dimensions required by its slot." },
]);
