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

/** Rules for artwork provenance parser and writer validation. */
export const ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "art.ai-invalid", description: "The ai field is a boolean." },
    {
        code: "art.ai-source-type-conflict",
        description: "The ai field agrees with the digitalSourceType field.",
    },
    {
        code: "art.ai-xmp-ambiguous",
        description: "An image carries one XMP packet, so its ai declaration is unambiguous.",
    },
    { code: "art.ai-xmp-boolean", description: "The ai XMP property holds a boolean value." },
    { code: "art.ai-xmp-duplicate", description: "The ai XMP property appears once." },
    {
        code: "art.alternative-xmp-duplicate",
        description: "The nonAiAlternative XMP property appears once.",
    },
    {
        code: "art.alternative-xmp-malformed",
        description: "The nonAiAlternative XMP property is well formed.",
    },
    {
        code: "art.composition-recipe-json",
        description: "An embedded composition contains valid JSON.",
    },
    {
        code: "art.composition-xmp-attribute",
        description:
            "The composition XMP property is one JSON text element rather than an attribute.",
    },
    {
        code: "art.composition-xmp-duplicate",
        description: "The composition XMP property appears once.",
    },
    {
        code: "art.composition-xmp-malformed",
        description: "The composition XMP property is well formed.",
    },
    {
        code: "art.composition-xmp-namespace",
        description: "The composition XMP property uses its own namespace.",
    },
    {
        code: "art.composition-xmp-parent",
        description: "The composition XMP property belongs to an RDF Description.",
    },
    {
        code: "art.composition-xmp-shape",
        description: "The composition XMP property holds JSON text only.",
    },
    {
        code: "art.creator-invalid",
        description: "The creator field is a nonempty list of nonempty strings.",
    },
    {
        code: "art.creator-public-ambiguous",
        description:
            "The creator field of a public credit is one unambiguous list of text entries.",
    },
    {
        code: "art.derivative-field-forbidden",
        description: "A derivative does not repeat a field its source already declares.",
    },
    {
        code: "art.derivative-generation-forbidden",
        description: "A derivative does not repeat generation detail from its source.",
    },
    {
        code: "art.name-history-invalid",
        description: "The formerNames field is a nonempty list of distinct nonempty strings.",
    },
    {
        code: "art.generation-xmp-duplicate-attributes",
        description: "The generation metadata XMP carries each attribute once.",
    },
    {
        code: "art.generation-xmp-malformed",
        description: "The generation metadata XMP is well formed.",
    },
    {
        code: "art.generator-invalid",
        description: "The generator field is a JSON object written as a string.",
    },
    { code: "art.jpeg-marker-invalid", description: "A JPEG file holds only valid markers." },
    { code: "art.jpeg-segment-length", description: "Each JPEG segment declares a valid length." },
    { code: "art.jpeg-segment-truncated", description: "Each JPEG segment is complete." },
    {
        code: "art.jpeg-signature-missing",
        description: "A JPEG file begins with the JPEG signature.",
    },
    { code: "art.jpeg-xmp-duplicate", description: "A JPEG file holds one XMP packet." },
    {
        code: "art.master-role-unselected",
        description: "Master dimensions select a supported role.",
    },
    { code: "art.png-chunk-crc", description: "Each PNG chunk passes its CRC check." },
    { code: "art.png-chunk-truncated", description: "Each PNG chunk is complete." },
    { code: "art.png-iend-missing", description: "A PNG file ends with an IEND chunk." },
    { code: "art.png-signature-missing", description: "A PNG file begins with the PNG signature." },
    { code: "art.png-text-keyword-invalid", description: "A PNG text keyword has valid syntax." },
    {
        code: "art.source-type-xmp-duplicate",
        description: "The digitalSourceType XMP property appears once.",
    },
    {
        code: "art.source-type-xmp-uri",
        description: "The digitalSourceType XMP property holds a URI.",
    },
    { code: "art.svg-input-type", description: "An SVG is given as text or bytes." },
    {
        code: "art.svg-metadata-duplicate",
        description: "An SVG contains at most one hl-provenance metadata element.",
    },
    {
        code: "art.svg-metadata-element-invalid",
        description: "The hl-provenance ID is on an SVG metadata element.",
    },
    { code: "art.svg-root-invalid", description: "The SVG root element is svg." },
    { code: "art.svg-root-missing", description: "An SVG has a root element." },
    { code: "art.svg-utf8-invalid", description: "An SVG is valid UTF-8." },
    { code: "art.webp-chunk-header-truncated", description: "Each WebP chunk header is complete." },
    { code: "art.webp-chunk-truncated", description: "Each WebP chunk fits inside the file." },
    {
        code: "art.webp-generation-xmp-ambiguous",
        description: "A WebP file carries one XMP packet for its generation metadata.",
    },
    {
        code: "art.webp-primary-chunk-invalid",
        description: "A WebP file with no VP8X header starts with a VP8 or VP8L image chunk.",
    },
    { code: "art.webp-riff-size", description: "The WebP RIFF size matches the file." },
    {
        code: "art.webp-signature-missing",
        description: "A WebP file begins with the RIFF and WEBP signature.",
    },
    { code: "art.xml-character-invalid", description: "Text uses characters XML can represent." },
    {
        code: "art.alternative-address-invalid",
        description:
            "The non-AI alternative is a complete image or icon address or the path of a master in the repository.",
    },
    {
        code: "art.source-type-invalid",
        description: "The digital source type is a supported token or full URI.",
    },
    { code: "art.svg-root-prefixed", description: "An SVG has an unprefixed root element." },
]);
