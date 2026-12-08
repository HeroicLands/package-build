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

/** Diagnostic rules emitted by span attribute and verse helpers. */
export const SPAN_HELPER_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.attribute-assignment-invalid",
        description: "Each attribute that is neither an id nor a class is written as key=value.",
    },
    {
        code: "content.attribute-class-duplicate",
        description: "An attribute list writes each class once.",
    },
    {
        code: "content.attribute-class-invalid",
        description: "An attribute list writes each class as a valid name.",
    },
    {
        code: "content.attribute-event-handler",
        description: "An attribute list does not set an event handler.",
    },
    {
        code: "content.attribute-id-duplicate",
        description: "An attribute list has at most one id.",
    },
    {
        code: "content.attribute-id-invalid",
        description: "An attribute list writes its id as a valid name.",
    },
    {
        code: "content.attribute-key-duplicate",
        description: "An attribute list writes each key once.",
    },
    {
        code: "content.attribute-map",
        description: "An attribute list does not set the map key, which is not an attribute.",
    },
    {
        code: "content.attribute-owned",
        description:
            "An attribute list sets an id or a class with the shorthand rather than a key.",
    },
    {
        code: "content.attribute-quote-trailing",
        description: "A quoted attribute value is followed by whitespace or the end of the list.",
    },
    {
        code: "content.attribute-quote-unclosed",
        description: "A quoted attribute value is closed.",
    },
    {
        code: "content.attribute-value-quote",
        description: "An attribute value that holds braces, commas, quotes or brackets is quoted.",
    },
    { code: "content.attribute-value-required", description: "Each attribute key has a value." },
    {
        code: "content.cartouche-align",
        description: "A cartouche aligns itself in one of the accepted ways.",
    },
    {
        code: "content.cartouche-alt-label",
        description: "A cartouche writes its alternative text as its label.",
    },
    {
        code: "content.cartouche-attribute-refused",
        description: "A cartouche sets only the attribute keys it takes.",
    },
    {
        code: "content.cartouche-class-refused",
        description: "A cartouche sets no class of its own.",
    },
    {
        code: "content.cartouche-height",
        description: "A cartouche height is a number in an accepted unit.",
    },
    { code: "content.cartouche-id-refused", description: "A cartouche sets no id." },
    {
        code: "content.cartouche-slug-invalid",
        description: "A cartouche slug is made of letters, digits, hyphens and underscores.",
    },
    {
        code: "content.cartouche-slug-required",
        description: "A cartouche has a slug that names its picture.",
    },
    {
        code: "content.glyph-alt-label",
        description: "A glyph writes its alternative text as its label.",
    },
    {
        code: "content.glyph-attribute-refused",
        description: "A glyph sets only the attribute keys it takes.",
    },
    { code: "content.glyph-class-refused", description: "A glyph sets no class of its own." },
    { code: "content.glyph-frame", description: "A glyph frame is one of the accepted frames." },
    { code: "content.glyph-id-refused", description: "A glyph sets no id." },
    { code: "content.glyph-size", description: "A glyph size is one of the accepted sizes." },
    {
        code: "content.glyph-slug-invalid",
        description: "A glyph slug is made of letters, digits, hyphens and underscores.",
    },
    {
        code: "content.glyph-slug-required",
        description: "A glyph has a slug that names its picture.",
    },
    {
        code: "content.verse-attribute-refused",
        description: "A verse div sets only the attribute keys a verse takes.",
    },
    {
        code: "content.verse-canto-anchor-duplicate",
        description: "A canto anchor is written once.",
    },
    {
        code: "content.verse-canto-attribute",
        description: "A canto break sets only the attribute keys a canto takes.",
    },
    {
        code: "content.verse-canto-blank-line",
        description: "A canto break has a blank line before it.",
    },
    {
        code: "content.verse-canto-braces",
        description: "A canto break is written with attribute braces.",
    },
    {
        code: "content.verse-canto-class",
        description: "A canto break uses only the classes a canto takes.",
    },
    {
        code: "content.verse-canto-stanza",
        description: "A canto break has a stanza before and after it.",
    },
    {
        code: "content.verse-canto-syntax",
        description: "A canto break is written as a rule with the canto class, after a blank line.",
    },
    { code: "content.verse-div-empty", description: "A verse div has content." },
    {
        code: "content.verse-div-syntax",
        description: "A verse div opens with a fenced div that carries the verse class.",
    },
    { code: "content.verse-div-unclosed", description: "A verse div closes with a fence line." },
    {
        code: "content.verse-inline-attribute",
        description: "An inline verse quotation sets only the attribute keys it takes.",
    },
    {
        code: "content.verse-inline-blank-line",
        description:
            "An inline verse quotation marks a stanza break with a double slash, not a blank line.",
    },
    {
        code: "content.verse-inline-canto",
        description: "An inline verse quotation has no canto breaks.",
    },
    { code: "content.verse-tab", description: "Verse contains no tab characters." },
    {
        code: "content.verse-vertical-class",
        description: "A verse div leaves the vertical class to the script note's direction.",
    },
    {
        code: "content.verse-work-empty",
        description: "A verse work key is a nonempty page-local key.",
    },
]);
