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

/** Rules for the emitters that no other rule module covers: charset, icons, first use, Info, paths and population policy. */
export const REMAINING_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    // Art alternatives.
    {
        code: "art.alternative-invalid",
        description: "A non-AI alternative names a valid, human-made art asset.",
    },

    // Content charset.
    {
        code: "content.charset-refused",
        description: "Note text uses only characters the content charset accepts.",
        stages: ["lint"],
    },
    {
        code: "content.charset-decomposed",
        description: "Note text is written in precomposed form wherever one exists.",
        stages: ["lint"],
    },

    // Embeds.
    {
        code: "link.embed-invalid",
        description: "An embed resolves and stands alone with a valid directive.",
    },

    // Icons.
    {
        code: "content.icon-obsolete-form",
        description: "An icon is written in the current `:icon name:` form.",
    },
    {
        code: "content.icon-undeclared",
        description: "An icon names an entry the icon registry declares.",
    },
    {
        code: "content.icon-attribute-invalid",
        description: "An icon's attributes are ones the registry's family supports.",
    },
    {
        code: "config.icons-registry-invalid",
        stages: ["configuration"],
        description: "The icon registry declares well-formed families and entries.",
    },

    // First use.
    {
        code: "first-use.unlinked-name",
        description: "A name that has an entry is linked or tied to that entry at its first use.",
    },

    {
        code: "names.undeclared-form",
        stages: ["lint"],
        description: "A name uses the diacritics of a declared form.",
    },

    // Info manuals.
    {
        code: "info.input-overlaps-output",
        stages: ["tooling"],
        description: "An authored input does not overlap a generated manual directory.",
    },
    {
        code: "info.tool-unavailable",
        stages: ["tooling"],
        description:
            "The Texinfo tools needed for the Info build are installed at version 7 or later.",
    },
    {
        code: "info.tool-failed",
        stages: ["tooling"],
        description: "Each Texinfo tool the Info build runs completes without an error.",
    },
    {
        code: "info.output-missing",
        stages: ["tooling"],
        description: "The makeinfo run produces the Info file it was asked for.",
    },

    // Paths.
    {
        code: "path.non-ascii",
        description: "A content or asset path uses printable ASCII only.",
    },

    // Secrets.
    {
        code: "content.secret-membership-mention",
        waivable: false,
        description: "A secret membership is stated only inside a secret block or section.",
    },
    {
        code: "content.secret-heading-no-page",
        waivable: false,
        description: "A heading marked `.secret` opens a page for the class to withhold.",
    },

    // SQL.
    {
        code: "sql.memory-exhausted",
        description: "The SQL load fits within the configured memory limit.",
    },

    // Settlement population policy.
    {
        code: "config.settlement-population-shape",
        stages: ["configuration"],
        description: "The settlement population policy is a mapping.",
    },
    {
        code: "config.settlement-population-key",
        stages: ["configuration"],
        description: "The settlement population policy uses only recognized keys.",
    },
    {
        code: "config.settlement-population-mode",
        stages: ["configuration"],
        description: "The settlement population mode is ceiling or complete.",
    },
    {
        code: "config.settlement-population-urban-share-mode",
        stages: ["configuration"],
        description: "The settlement population policy sets an urban share only in ceiling mode.",
    },
    {
        code: "config.settlement-population-urban-share-range",
        stages: ["configuration"],
        description: "The settlement urban share is a finite fraction from zero to one.",
    },
    {
        code: "config.exception-urban-share-complete",
        stages: ["configuration"],
        waivable: false,
        description:
            "An urban-share exception is declared only while the population mode is ceiling.",
    },

    // Diagnostics themselves.
    {
        code: "diagnostic.missing-rule",
        stages: ["tooling"],
        description: "Every diagnostic carries the registered rule that identifies it.",
    },

    // Site configuration.
    {
        code: "config.site-description-required",
        stages: ["configuration"],
        description: "A site build declares the site description its meta tag reads from.",
    },
    {
        code: "config.site-assets-required",
        stages: ["configuration"],
        description: "A site build declares the asset host its packages' imagery is served from.",
    },
]);
