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

/** Rules for the `images` configuration. */
export const IMAGE_CONFIG_RULES = ownedBy(
    ["configuration"],
    [
        {
            code: "config.images-long-edge-range",
            description: "A resolution class's long edge is within the supported pixel range.",
        },
    ],
);

/** Rules for image recipe files: their shape, and the renders that run them. */
export const IMAGE_RECIPE_RULES = ownedBy(
    ["tooling"],
    [
        {
            code: "image-recipe.file-unreadable",
            description: "An image recipe file is readable YAML or JSON holding one mapping.",
        },
        {
            code: "image-recipe.object-invalid",
            description: "Each image recipe section is a mapping, and each list holds mappings.",
        },
        {
            code: "image-recipe.key-unknown",
            description: "Each image recipe key is one the recipe's kind recognizes.",
        },
        {
            code: "image-recipe.key-required",
            description: "Each key an image recipe requires is present.",
        },
        {
            code: "image-recipe.value-invalid",
            description: "Each image recipe value has the type and range its key allows.",
        },
        {
            code: "image-recipe.kind-unknown",
            description: "An image recipe's kind is `composed` or `drawn`.",
        },
        {
            code: "image-recipe.address-invalid",
            description:
                "An image recipe's address is a complete `<package>-none-image-<shortcode>` address of the building package.",
        },
        {
            code: "image-recipe.address-duplicate",
            description: "Each image address has one recipe.",
        },
        {
            code: "image-recipe.script-path-invalid",
            description:
                "A drawn recipe's script, requirements and inputs are files inside the package root.",
        },
        {
            code: "image-recipe.script-placeholder-unknown",
            description: "A script argument names only a placeholder the recipe declares.",
        },
        {
            code: "image-recipe.input-missing",
            description: "Each file a drawn recipe declares exists.",
        },
        {
            code: "image-recipe.master-reference-invalid",
            description: "A composed recipe names its master as `<path>#sha256:<digest>`.",
        },
        {
            code: "image-recipe.master-path-unknown",
            description: "The master a composed recipe names exists at that repository path.",
        },
        {
            code: "image-recipe.master-checksum-mismatch",
            description: "The master at the named path has the pinned checksum.",
        },
        {
            code: "image-recipe.master-ai-refused",
            description: "A render for a profile that refuses AI images uses no AI master.",
        },
        {
            code: "image-recipe.crop-outside",
            description: "A composed recipe's crop box lies inside its master.",
        },
        {
            code: "image-recipe.crop-aspect",
            description:
                "A composed recipe's crop box has the aspect of its size, to within one pixel.",
        },
        {
            code: "image-recipe.seal-outside",
            description: "A composed recipe's seals lie inside its size.",
        },
        {
            code: "image-recipe.warp-outside",
            description: "A composed recipe's perspective warp lies inside its size.",
        },
        {
            code: "image-recipe.fonts-pin-missing",
            description:
                "A recipe that sets text or seals, or runs a script with a font, builds with a pinned fonts zip.",
        },
        {
            code: "image-recipe.fonts-unfetched",
            description: "The pinned fonts zip a recipe needs has been fetched.",
        },
        {
            code: "image-recipe.font-unknown",
            description: "A recipe names a face the pinned fonts zip lists, with a TrueType file.",
        },
        {
            code: "image-recipe.encoding-unknown",
            description: "A text layer or seal names an encoding the build has compiled.",
        },
        {
            code: "image-recipe.encoding-failed",
            description: "A text layer's or seal's text is one its encoding accepts.",
        },
        {
            code: "image-recipe.glyph-missing",
            description: "The face draws every character of a text layer or seal.",
        },
        {
            code: "image-recipe.requirements-invalid",
            description:
                "A drawn recipe's requirements file lists only exact `<name>==<version>` pins, each with a hash when any has one.",
        },
        {
            code: "image-recipe.environment-failed",
            description:
                "A drawn recipe's output and scratch directories and its environment are created, and its pinned wheels install from pip's index.",
        },
        {
            code: "image-recipe.environment-mismatch",
            description:
                "Each package a drawn recipe pins is installed in its environment at exactly the pinned version.",
        },
        {
            code: "image-recipe.script-failed",
            description: "A drawn recipe's script starts and exits with status 0.",
        },
        {
            code: "image-recipe.script-output-invalid",
            description: "A drawn recipe's script writes an image of the size the build requested.",
        },
        {
            code: "image-recipe.provenance-missing",
            description:
                "An image recipe states a license in its header, or the package's `images/provenance.yaml` does.",
        },
        {
            code: "image-recipe.render-failed",
            description: "The image library renders a recipe without error.",
        },
    ],
);
