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

/** Rules for the field checks a note type declares, and for the private art masters. */
export const NOTE_FIELD_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "post.field-subtype",
        description: "Only a post states `data.date` or `data.author`.",
    },
    {
        code: "post.date-required",
        description: "A post states the day it was published as `data.date`.",
    },
    {
        code: "post.date-invalid",
        description: "A post's `data.date` is a calendar day written `YYYY-MM-DD`.",
    },
    {
        code: "post.author-blank",
        description: "A post's `data.author` is left out rather than written blank.",
    },
    {
        code: "literature.field-subtype",
        description:
            "Only a literature lore note states the fields that describe a work of literature.",
    },
    {
        code: "calendar.choice-subtype",
        description: "A note's `data.calendar` names a calendar lore note.",
    },
    {
        code: "metre.name-charset",
        description: "A declared metre's name is lowercase letters, digits and hyphens.",
    },
    {
        code: "metre.name-duplicate",
        description: "A declared metre's name is unique across the package.",
    },
    {
        code: "metre.beats-invalid",
        description: "A declared metre has one or more beats.",
    },
    {
        code: "concept.id-charset",
        description: "A core concept's id is lowercase letters, digits and hyphens.",
    },
    {
        code: "concept.id-duplicate",
        description: "A core concept's id is stated once across the package.",
    },
    {
        code: "concept.field-blank",
        description: "A core concept's gloss and group are not blank.",
    },
    {
        code: "concept.core-flag-subtype",
        description: "Only a language skill note states `data.core`.",
    },
    {
        code: "script.emphasis-subtype",
        description: "Only a language skill note states `data.emphasis`.",
    },
    {
        code: "script.data-subtype",
        description: "Only a script skill note states `data.script`.",
    },
    {
        code: "script.fonts-empty",
        description: "A script note lists at least one face in `data.script.fonts`.",
    },
    {
        code: "script.font-generic",
        description: "A script note lists faces, not generic font families.",
    },
    {
        code: "script.font-duplicate",
        description: "A script note lists each face once.",
    },
    {
        code: "script.font-shared",
        description: "A face belongs to the script of one script note.",
    },
    {
        code: "script.font-uninstalled",
        description: "Every face a script note lists is installed.",
    },
    {
        code: "see-also.entry-shape",
        description: "Each `data.seeAlso` entry is a map with an address.",
    },
    {
        code: "see-also.address-anchor",
        description: "A `data.seeAlso` address names a whole note, without an anchor.",
    },
    {
        code: "see-also.address-invalid",
        description: "A `data.seeAlso` address is a note address.",
    },
    {
        code: "see-also.address-unresolved",
        description:
            "A `data.seeAlso` address resolves in the package or its declared dependencies.",
    },
    {
        code: "see-also.address-self",
        description: "A `data.seeAlso` address names a note other than the note itself.",
    },
    {
        code: "see-also.address-duplicate",
        description: "Each `data.seeAlso` address names a different destination.",
    },
    {
        code: "see-also.address-secret",
        waivable: false,
        description: "A `data.seeAlso` address names no body the note's affiliations mark secret.",
    },
    {
        code: "cohort.roster-invalid",
        waivable: false,
        description:
            "A cohort lists unique SoHL actor shortcodes and valid roles, with an optional leader from its members.",
    },
    {
        code: "vehicle.data-invalid",
        description:
            "A vehicle note's data states its facts in the shapes and ranges the vehicle vocabulary declares.",
    },
    {
        code: "movement.profiles-invalid",
        description:
            "A note's `data.movementProfiles` lists movement records in the declared shape.",
    },
    {
        code: "vehicle.appearance-invalid",
        description: "A vehicle's appearance uses the look words its declared locomotion admits.",
    },
    {
        code: "vehicle.portrait-invalid",
        description:
            "A vehicle's portrait record and settings are complete and match the stored channels.",
    },
    {
        code: "calendar.shortcode-charset",
        description: "A calendar note's shortcode is lowercase ASCII letters and digits.",
    },
    {
        code: "calendar.shortcode-duplicate",
        description: "Each calendar note has its own shortcode.",
    },
    {
        code: "calendar.world-year-required",
        description: "Calendar notes are accompanied by a world note that declares `data.year`.",
    },
    {
        code: "frontmatter.event-reference",
        description: "An event reference names an address and an event anchor that resolve.",
    },
    {
        code: "frontmatter.entry-kind",
        description: "A reference entry holds a value of its declared kind.",
    },
    {
        code: "art.master-directory-unreadable",
        description: "A private master directory can be read.",
    },
    {
        code: "art.master-symbolic-link",
        description: "A private master root holds no symbolic link.",
    },
    {
        code: "art.master-unreadable",
        description: "A private master file can be read and its provenance parsed.",
    },
    {
        code: "art.master-format-mismatch",
        description: "A private master's file extension matches its format.",
    },
    {
        code: "art.master-derived-marker",
        description: "A private master carries no `hl:derived` marker.",
    },
    {
        code: "art.master-address-identifier-mismatch",
        description: "A private master's `hl:address` and `dc:identifier` agree.",
    },
    {
        code: "art.master-address-missing",
        description: "A private master states its address.",
    },
    {
        code: "art.icon-alternative-not-icon",
        description: "An icon master's non-AI alternative is another icon master.",
    },
    {
        code: "art.icon-provenance-missing",
        description: "An icon master states its creator, license and AI status in its XMP.",
    },
    {
        code: "art.game-icons-outside-archive",
        description: "The vendored Game-Icons directory is read only from an artwork archive.",
    },
    {
        code: "art.game-icons-license",
        description: "The vendored Game-Icons `license.txt` is present and states its terms.",
    },
    {
        code: "art.game-icon-unsupported",
        description: "A vendored Game-Icons icon has a shortcode and the Game-Icons SVG form.",
    },
    {
        code: "art.master-address-invalid",
        description: "A private master's address names an image or icon in the package.",
    },
    {
        code: "art.master-package-undeclared",
        description: "A private master's address names this package or a declared picture package.",
    },
    {
        code: "art.component-creator-missing",
        description: "A private component names its creators.",
    },
    {
        code: "art.component-rights-missing",
        description: "A private component states its rights.",
    },
    {
        code: "art.component-recipe",
        description: "A private component is a source image without a composition recipe.",
    },
]);
