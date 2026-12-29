/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for validated artwork composition recipes. */
export const ART_COMPOSITION_VALIDATION_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "art.composition-object-invalid",
        description: "Each composition and layer is an object.",
    },
    { code: "art.composition-key-unknown", description: "Each composition key is recognized." },
    {
        code: "art.composition-key-required",
        description: "Each required composition key is present.",
    },
    {
        code: "art.composition-integer-invalid",
        description: "Composition dimensions and positions are safe integers within their bounds.",
    },
    {
        code: "art.composition-pixel-limit",
        description: "Composition canvas and layers stay within the pixel limit.",
    },
    {
        code: "art.composition-recipe-unsupported",
        description: "The composition recipe names a supported algorithm.",
    },
    {
        code: "art.composition-layer-count",
        description: "A composition contains the allowed number of layers.",
    },
    {
        code: "art.composition-address-invalid",
        description: "A composition layer names a complete image or icon address.",
    },
    {
        code: "art.composition-layer-duplicate",
        description: "A composition names each layer address once.",
    },
    {
        code: "art.composition-layer-outside",
        description: "Each composition layer fits inside the canvas.",
    },
    {
        code: "art.composition-kernel-unknown",
        description: "A composition layer names a supported resampling kernel.",
    },
]);
