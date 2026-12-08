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

/** Rules for artwork metadata field and writer validation. */
export const ART_WRITER_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "art.png-xmp-rewrite-ambiguous",
        description: "PNG metadata writes require at most one XMP packet.",
    },
    {
        code: "art.webp-xmp-rewrite-ambiguous",
        description: "WebP metadata writes require at most one XMP packet.",
    },
    { code: "art.ai-xmp-parent", description: "AI belongs to an RDF Description." },
    { code: "art.ai-xmp-shape", description: "AI uses an allowed XMP value shape." },
    {
        code: "art.source-type-xmp-parent",
        description: "Digital source type belongs to an RDF Description.",
    },
    {
        code: "art.source-type-xmp-shape",
        description: "Digital source type uses an allowed XMP value shape.",
    },
    {
        code: "art.alternative-xmp-parent",
        description: "Non-AI alternative belongs to an RDF Description.",
    },
    {
        code: "art.alternative-xmp-shape",
        description: "Non-AI alternative uses an allowed XMP value shape.",
    },
    { code: "art.subject-xmp-parent", description: "Subject belongs to an RDF Description." },
    { code: "art.subject-xmp-shape", description: "Subject uses an allowed XMP value shape." },
    {
        code: "art.source-type-xmp-conflict",
        description: "The source type does not combine an RDF resource and text.",
    },
    {
        code: "art.creator-credit-duplicate",
        description: "The creator credit occurs at most once when retained.",
    },
    {
        code: "art.creator-credit-unpreservable",
        description: "The creator credit can be retained without losing details.",
    },
    {
        code: "art.rights-credit-duplicate",
        description: "The rights credit occurs at most once when retained.",
    },
    {
        code: "art.rights-credit-unpreservable",
        description: "The rights credit can be retained without losing details.",
    },
    { code: "art.kind-value-invalid", description: "The kind field is a non-empty string." },
    { code: "art.name-value-invalid", description: "The name field is a non-empty string." },
    { code: "art.role-value-invalid", description: "The role field is a non-empty string." },
    {
        code: "art.derived-from-value-invalid",
        description: "The derived from field is a non-empty string.",
    },
    { code: "art.prompt-value-invalid", description: "The prompt field is a non-empty string." },
    { code: "art.title-value-invalid", description: "The title field is a non-empty string." },
    { code: "art.rights-value-invalid", description: "The rights field is a non-empty string." },
    { code: "art.license-value-invalid", description: "The license field is a non-empty string." },
    {
        code: "art.digital-source-type-value-invalid",
        description: "The digital source type field is a non-empty string.",
    },
    { code: "art.created-value-invalid", description: "The created field is a non-empty string." },
    {
        code: "art.software-value-invalid",
        description: "The software field is a non-empty string.",
    },
    {
        code: "art.description-value-invalid",
        description: "The description field is a non-empty string.",
    },
    { code: "art.source-value-invalid", description: "The source field is a non-empty string." },
    {
        code: "art.processing-value-invalid",
        description: "The processing field is a non-empty string.",
    },
]);
