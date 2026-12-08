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

/** Rules for package configuration values and loading. */
export const CONFIG_DIAGNOSTIC_RULES = ownedBy(
    ["configuration"],
    [
        {
            code: "config.unknown-key",
            description: "A configuration mapping uses recognized keys.",
        },
        { code: "config.nonempty-string", description: "A required string is not empty." },
        { code: "config.boolean", description: "A configured switch is a boolean." },
        { code: "config.mapping", description: "A configured mapping has mapping form." },
        { code: "config.list", description: "A configured list has list form." },
        { code: "config.number", description: "A configured numeric value is a number." },
        { code: "config.string", description: "A configured string value is a string." },
        {
            code: "config.positive-integer",
            description: "A configured positive integer is at least one.",
        },
        { code: "config.finite-number", description: "A configured number is finite." },
        {
            code: "config.derived-manifest-field",
            description: "Derived manifest fields are not declared.",
        },
        {
            code: "config.texinfo-index-empty",
            description: "A Texinfo index names at least one page.",
        },
        {
            code: "config.texinfo-page-path",
            description: "A Texinfo page is a relative Markdown path.",
        },
        { code: "config.texinfo-page-duplicate", description: "A Texinfo page is listed once." },
        {
            code: "config.texinfo-output-name",
            description: "A Texinfo output name has the required form.",
        },
        {
            code: "config.texinfo-output-duplicate",
            description: "Each Texinfo output name is unique.",
        },
        { code: "config.texinfo-source", description: "The Texinfo source is a relative folder." },
        {
            code: "config.converter-data",
            description: "Converter data names a JSON artifact in the build stage.",
        },
        { code: "config.container-name", description: "A container name uses valid characters." },
        {
            code: "config.build-target",
            description: "A build target names a script or is a mapping.",
        },
        {
            code: "config.command-list",
            description: "A suite command names a program and its arguments.",
        },
        { code: "config.homepage-required", description: "The package declares a homepage." },
        { code: "config.homepage-url", description: "The package homepage is an absolute URL." },
        {
            code: "config.homepage-base",
            description: "The homepage matches the configured site base.",
        },
        {
            code: "config.homepage-package-path",
            description: "The homepage path matches the content package.",
        },
        { code: "config.prose-rules", description: "The prose lint rule selection is recognized." },
        {
            code: "config.prose-threshold",
            description: "The prose lint threshold is within its allowed range.",
        },
        {
            code: "config.score-band-empty",
            description: "A score band declares a minimum or maximum.",
        },
        {
            code: "config.score-band-order",
            description: "A score band's minimum does not exceed its maximum.",
        },
        { code: "config.document-mapping", description: "A configuration document is a mapping." },
        { code: "config.file-unreadable", description: "The configuration file can be read." },
        { code: "config.yaml-syntax", description: "The configuration has valid YAML syntax." },
        { code: "config.yaml-duplicate-key", description: "A YAML mapping has unique keys." },
        {
            code: "config.yaml-unresolved-alias",
            description: "A YAML alias names a preceding anchor.",
        },
        {
            code: "config.yaml-conversion",
            description: "A YAML document can be converted to configuration data.",
        },
        {
            code: "config.yaml-object-key",
            description: "A YAML scalar mapping key does not resolve to an object.",
        },
        { code: "config.yaml-collection-key", description: "A YAML mapping key is scalar." },
        { code: "config.yaml-merge-source", description: "A YAML merge source is a mapping." },
        {
            code: "config.yaml-alias-limit",
            description: "YAML alias expansion stays within the safety limit.",
        },
        { code: "config.yaml-tag", description: "A YAML tag can be resolved." },
        {
            code: "config.yaml-flow-indentation",
            description: "A YAML flow collection is indented consistently.",
        },
        { code: "config.yaml-directive", description: "A YAML directive is recognized." },
        {
            code: "config.yaml-ambiguous-alias",
            description: "A YAML anchor or alias is unambiguous.",
        },
        {
            code: "config.yaml-collection-tag",
            description: "A YAML collection tag matches its collection.",
        },
        {
            code: "config.shadowed-configuration",
            description: "The selected configuration belongs to the intended repository.",
        },
        {
            code: "config.shipping-licenses",
            description: "The shipping licenses are declared in an accepted form.",
        },
    ],
);
