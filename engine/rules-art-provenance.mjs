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

/** Rules for artwork provenance and derivative metadata. */
export const ART_PROVENANCE_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "art.address-malformed",
        description: "An image address has the complete canonical shape.",
    },
    { code: "art.address-missing", description: "An image declares its address." },
    {
        code: "art.alternative-not-human",
        description: "The named alternative is explicitly non-AI.",
    },
    {
        code: "art.alternative-required",
        description: "An AI-generated master names a non-AI alternative.",
    },
    {
        code: "art.alternative-self-reference",
        description: "A master cannot name itself as its non-AI alternative.",
    },
    {
        code: "art.derivative-alternative-forbidden",
        description: "A derivative does not repeat its master alternative.",
    },
    {
        code: "art.derivative-composition-private",
        waivable: false,
        description: "A derivative does not disclose the private composition.",
    },
    {
        code: "art.derivative-field-absent-on-master",
        description: "Repeated derivative metadata is carried by its master.",
    },
    {
        code: "art.derivative-field-mismatch",
        description: "Repeated derivative metadata agrees with its master.",
    },
    { code: "art.derivative-from-mismatch", description: "A derivative names its master address." },
    {
        code: "art.derivative-marker-invalid",
        description: "A derivative marker has the required true value.",
    },
    {
        code: "art.derivative-marker-missing",
        description: "A WebP or JPEG is marked as a derivative.",
    },
    {
        code: "art.derivative-master-missing",
        description: "A derivative has a master among the checked files.",
    },
    {
        code: "art.derivative-note-missing",
        description: "Derivative note fields identify an indexed note.",
    },
    {
        code: "art.derivative-note-name-mismatch",
        description: "A derivative name agrees with its indexed note.",
    },
    {
        code: "art.derivative-note-private",
        waivable: false,
        description: "Derivative note fields identify a public note.",
    },
    {
        code: "art.derivative-note-selection-mismatch",
        description: "A derivative primary note agrees with the note naming the image.",
    },
    {
        code: "art.identifier-address-mismatch",
        description: "An image identifier agrees with its address.",
    },
    { code: "art.jpeg-derived-from", description: "A JPEG names its master address." },
    { code: "art.jpeg-foreign-metadata", description: "A JPEG carries no foreign metadata." },
    {
        code: "art.jpeg-metadata-forbidden",
        description: "A JPEG carries only the allowed metadata fields.",
    },
    {
        code: "art.master-address-duplicate",
        description: "Each original master has a unique address.",
    },
    { code: "art.png-derived-marker", description: "A PNG master is not marked as a derivative." },
    {
        code: "art.primary-note-malformed",
        description: "The primary note address has the complete canonical shape.",
    },
    {
        code: "art.primary-note-missing",
        description: "The primary note exists in the content index.",
    },
    {
        code: "art.primary-note-name-mismatch",
        description: "The artwork name agrees with the named primary note.",
    },
    {
        code: "art.primary-note-selection-mismatch",
        description: "The primary note agrees with the note naming the picture.",
    },
    { code: "art.standard-text-mismatch", description: "XMP and standard text agree." },
    {
        code: "art.standard-text-missing",
        description: "A PNG carries standard text for its XMP metadata.",
    },
    {
        code: "art.subject-xmp-malformed",
        description: "The subject declaration is valid XMP.",
    },
    {
        code: "art.subject-xmp-duplicate",
        description: "The XMP packet declares a single subject.",
    },
    {
        code: "art.subject-invalid",
        description: "An original declares a subject from the supported list.",
    },
    {
        code: "art.subject-other-description",
        description: "An original with subject other describes its subject.",
    },
    {
        code: "art.xmp-field-missing",
        description: "XMP contains the field declared in standard text.",
    },
    { code: "art.xmp-packet-missing", description: "An image contains its required XMP metadata." },
]);
