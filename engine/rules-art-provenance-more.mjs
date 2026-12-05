/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Rules for artwork provenance parser and writer validation. */
export const ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES = Object.freeze([
    { code: "art.ai-invalid", description: "ai must be a boolean" },
    { code: "art.ai-source-type-conflict", description: "ai conflicts with digitalSourceType" },
    {
        code: "art.ai-xmp-ambiguous",
        description: "ai: multiple XMP packets cannot carry an unambiguous declaration",
    },
    { code: "art.ai-xmp-boolean", description: "ai: expected a boolean XMP value" },
    { code: "art.ai-xmp-duplicate", description: "ai: duplicate XMP properties" },
    {
        code: "art.alternative-xmp-duplicate",
        description: "nonAiAlternative: duplicate XMP properties",
    },
    { code: "art.alternative-xmp-malformed", description: "nonAiAlternative: malformed XMP" },
    {
        code: "art.composition-recipe-json",
        description: "composition: invalid embedded recipe: error",
    },
    {
        code: "art.composition-xmp-attribute",
        description: "composition: use one JSON text element, not an attribute",
    },
    { code: "art.composition-xmp-duplicate", description: "composition: duplicate XMP properties" },
    { code: "art.composition-xmp-malformed", description: "composition: malformed XMP" },
    {
        code: "art.composition-xmp-namespace",
        description: "composition: property has the wrong namespace",
    },
    {
        code: "art.composition-xmp-parent",
        description: "composition: property must belong to an RDF Description",
    },
    {
        code: "art.composition-xmp-shape",
        description: "composition: property accepts JSON text only",
    },
    {
        code: "art.creator-invalid",
        description: "creator must be a non-empty list of non-empty strings",
    },
    {
        code: "art.creator-public-ambiguous",
        description: "creator: public credits require one unambiguous list of text entries",
    },
    { code: "art.derivative-field-forbidden", description: "field cannot be repeated" },
    {
        code: "art.derivative-generation-forbidden",
        description: "field is generation detail and is never repeated on a derivative",
    },
    {
        code: "art.former-names-invalid",
        description: "formerNames must be a non-empty list of distinct non-empty strings",
    },
    {
        code: "art.generation-xmp-duplicate-attributes",
        description: "generation metadata: duplicate XMP attributes",
    },
    { code: "art.generation-xmp-malformed", description: "generation metadata: malformed XMP" },
    {
        code: "art.generation-xmp-property-duplicate",
        description: "property: duplicate XMP properties",
    },
    {
        code: "art.generator-invalid",
        description: "generator must be a JSON object written as a string",
    },
    { code: "art.jpeg-marker-invalid", description: "invalid JPEG marker" },
    { code: "art.jpeg-segment-length", description: "invalid JPEG segment length" },
    { code: "art.jpeg-segment-truncated", description: "truncated JPEG segment" },
    { code: "art.jpeg-signature-missing", description: "not a JPEG" },
    { code: "art.jpeg-xmp-duplicate", description: "multiple JPEG XMP packets" },
    { code: "art.master-role-unselected", description: "a widthxheight picture selects no role" },
    { code: "art.png-chunk-crc", description: "PNG type chunk fails its CRC" },
    { code: "art.png-chunk-truncated", description: "PNG chunk is truncated" },
    { code: "art.png-iend-missing", description: "PNG has no IEND chunk" },
    { code: "art.png-signature-missing", description: "not a PNG: the signature is missing" },
    { code: "art.png-text-keyword-invalid", description: "invalid PNG text keyword keyword" },
    {
        code: "art.source-type-xmp-duplicate",
        description: "digitalSourceType: duplicate XMP properties",
    },
    { code: "art.source-type-xmp-uri", description: "digitalSourceType: expected a URI" },
    { code: "art.svg-input-type", description: "an SVG is given as text or bytes" },
    {
        code: "art.svg-metadata-duplicate",
        description: 'the SVG holds multiple elements with id="metadata ID"',
    },
    {
        code: "art.svg-metadata-element-invalid",
        description: 'id="metadata ID" is on <element>, not on <metadata>',
    },
    { code: "art.svg-root-invalid", description: "the root element is <root>, not <svg>" },
    { code: "art.svg-root-missing", description: "the SVG has no root element" },
    { code: "art.svg-utf8-invalid", description: "the SVG is not valid UTF-8" },
    { code: "art.webp-chunk-header-truncated", description: "a WebP chunk header is truncated" },
    { code: "art.webp-chunk-truncated", description: "WebP chunk type runs past the file" },
    {
        code: "art.webp-generation-xmp-ambiguous",
        description: "generation metadata: ambiguous WebP XMP packets",
    },
    {
        code: "art.webp-primary-chunk-invalid",
        description: "a WebP with no VP8X header must start with a VP8 or VP8L image chunk",
    },
    { code: "art.webp-riff-size", description: "the WebP RIFF size is wrong" },
    {
        code: "art.webp-signature-missing",
        description: "not a WebP: the RIFF/WEBP signature is missing",
    },
    { code: "art.xml-character-invalid", description: "Text uses characters XML can represent." },
    {
        code: "art.alternative-address-invalid",
        description: "The non-AI alternative uses a complete image or icon address.",
    },
    {
        code: "art.source-type-invalid",
        description: "The digital source type is a supported token or full URI.",
    },
    { code: "art.svg-root-prefixed", description: "An SVG has an unprefixed root element." },
]);
