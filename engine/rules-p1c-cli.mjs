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

/** Rules for the command-line sinks and the configuration validators. */
export const CLI_DIAGNOSTIC_RULES = ownedBy(
    ["configuration"],
    [
        {
            code: "config.default-calendar-shortcode",
            description: "The default calendar names a calendar note's shortcode.",
        },
        {
            code: "config.languages-mapping",
            description: "The languages option maps each language name to its settings.",
        },
        {
            code: "config.language-name",
            description:
                "A language name uses lowercase letters, digits and single hyphens and starts with a letter.",
        },
        {
            code: "config.language-name-key",
            description: "A language is not named by a key that holds a single string.",
        },
        { code: "config.language-entry", description: "A language entry is a mapping with a tag." },
        {
            code: "config.language-tag-type",
            description: "A language entry declares its tag as a BCP 47 language tag.",
        },
        {
            code: "config.language-tag-invalid",
            description: "A language tag is a valid BCP 47 tag.",
        },
        {
            code: "config.language-note",
            description: "A language entry names the address of its language note.",
        },
        {
            code: "config.content-package-name",
            description: "The content package name is lowercase alphanumeric.",
        },
        {
            code: "config.content-package-reserved",
            description: "The content package name is not a reserved name.",
        },
        {
            code: "config.content-package-note-type",
            description: "The content package name is not a note type.",
        },
        {
            code: "config.contact-form",
            description: "A contact value is written in an accepted form.",
        },
        {
            code: "config.authors-list",
            description: "The authors are a list of people, each a mapping with at least a name.",
        },
        {
            code: "config.author-entry",
            description: "An author is a mapping with at least a name.",
        },
        { code: "config.author-role", description: "An author role is one of the accepted roles." },
        {
            code: "config.pack-name-reserved",
            description: "A pack is not named for the marker that routes a note to no pack.",
        },
        { code: "config.pack-type", description: "A pack declares an accepted document type." },
        {
            code: "config.pack-companion-default",
            description: "A companion pack is not the default pack.",
        },
        {
            code: "config.pack-companion-nested",
            description: "A companion pack declares no companions of its own.",
        },
        {
            code: "config.pack-companion-prebuilt",
            description: "A companion pack is not prebuilt.",
        },
        {
            code: "config.pack-prebuilt-companions",
            description: "A prebuilt pack declares no companions.",
        },
        {
            code: "config.pack-prebuilt-default",
            description: "A prebuilt pack is not the default pack.",
        },
        {
            code: "config.icons-path-empty",
            description: "An icon registry path names a file or the registry is written inline.",
        },
        {
            code: "config.icons-file-unreadable",
            description: "A named icon registry file can be read.",
        },
        {
            code: "config.icons-file-yaml",
            description: "A named icon registry file holds readable YAML.",
        },
        {
            code: "config.icons-file-empty",
            description: "A named icon registry file holds a registry.",
        },
        {
            code: "config.icons-shape",
            description:
                "The icon registry declares families and icons or names a file holding them.",
        },
        {
            code: "config.icons-families",
            description: "The icon registry's families are a mapping of name to family.",
        },
        {
            code: "config.icons-entries",
            description: "The icon registry's icons are a mapping of name to entry.",
        },
        {
            code: "config.icons-name",
            description: "An icon name uses lowercase letters, digits and hyphens.",
        },
        {
            code: "config.icons-default-family",
            description: "The default icon family is one of the declared families.",
        },
        { code: "config.icons-registry", description: "The icon registry passes validation." },
        {
            code: "config.path-relative",
            description: "A configured path is relative to the root directory.",
        },
        { code: "config.archive-url-https", description: "A pinned download URL is an HTTPS URL." },
        {
            code: "config.archive-url-credentials",
            description: "A pinned download URL carries no user information.",
        },
        {
            code: "config.archive-sha256",
            description: "A pinned download declares a lowercase SHA-256 digest.",
        },
        {
            code: "config.fonts-mirror-duplicate",
            description: "A fonts mirror repeats neither the fonts URL nor another mirror.",
        },
        {
            code: "config.art-archive-duplicate",
            description: "An artwork archive is declared once.",
        },
        {
            code: "config.picture-package-name",
            description: "A picture package is named by a content package name.",
        },
        {
            code: "config.picture-package-self",
            description: "A picture package is not the package itself.",
        },
        {
            code: "config.picture-package-reserved",
            description: "A picture package is not a reserved package name.",
        },
        {
            code: "config.picture-package-system",
            description: "A picture package is not a system the package compiles for.",
        },
        {
            code: "config.picture-package-relationship",
            description: "A picture package is not also declared as a relationship.",
        },
        {
            code: "config.picture-package-duplicate",
            description: "A picture package is declared once.",
        },
        {
            code: "config.art-directories",
            description: "An artwork root option is an array of directories.",
        },
        { code: "config.art-roots-overlap", description: "Artwork roots do not overlap." },
        {
            code: "config.art-icons-ship",
            description: "The icon master shipping option is `named` or `all`.",
        },
        {
            code: "config.art-icons-include",
            description:
                "Each extra icon names a unique icon master of the artwork inputs and requires named shipping.",
        },
        {
            code: "config.art-game-icons-ship",
            description: "The Game-Icons shipping option is `named` or `all`.",
        },
        {
            code: "config.art-game-icons-archive",
            description: "Shipping every Game-Icons icon needs an artwork archive.",
        },
        {
            code: "config.art-game-icons-include",
            description:
                "Each extra icon has a unique shortcode in the declared archives and requires named shipping.",
        },
        {
            code: "config.art-archives-private",
            description: "Artwork archives are not combined with private artwork roots.",
        },
        { code: "config.stats-derived", description: "A derived statistic is not authored." },
        {
            code: "config.docs-preamble",
            description: "A documentation preamble is a list of lines.",
        },
        {
            code: "config.site-assets-url",
            description: "The site assets address is an absolute HTTP or HTTPS address.",
        },
        {
            code: "config.site-description-markup",
            description: "The site description is plain text without markup.",
        },
        {
            code: "config.site-base",
            description: "The site base path begins and ends with a slash.",
        },
        {
            code: "config.site-section-name",
            description: "A site section is named by one address segment.",
        },
        {
            code: "config.site-section-reserved",
            description: "A site section is not named for a path the site writes itself.",
        },
        {
            code: "config.site-sections-mapping",
            description: "The site sections map each section name to its page address.",
        },
        { code: "config.site-section-page", description: "A site section page is a note address." },
        {
            code: "config.site-section-homepage",
            description: "A site section page is not the homepage.",
        },
        {
            code: "config.site-section-page-claimed",
            description: "A note is the page of one site section.",
        },
        {
            code: "config.site-packages-list",
            description: "The site packages are a list of package sites.",
        },
        {
            code: "config.site-package-entry",
            description: "A site package entry names a package site by its content package.",
        },
        {
            code: "config.site-package-self",
            description: "A site package entry is not the site's own package.",
        },
        { code: "config.site-package-duplicate", description: "A site package is named once." },
        {
            code: "config.site-sitemaps-root",
            description: "The site sitemap index belongs at the site root.",
        },
        {
            code: "config.site-merge-indexes-search",
            description: "Merged search indexes require site search.",
        },
        {
            code: "config.site-inputs-path",
            description: "The site inputs option is a relative module path without dot segments.",
        },
        {
            code: "config.site-texinfo-path",
            description: "The site Texinfo option is a relative folder path without dot segments.",
        },
        {
            code: "config.pdf-icon-fonts",
            description: "The PDF icon fonts map each icon family to a font file.",
        },
        {
            code: "config.pdf-coverage",
            description: "The PDF coverage option is one of the accepted values.",
        },
        {
            code: "config.pdf-copyright-line",
            description: "The PDF copyright statement is a single line.",
        },
        {
            code: "config.pdf-index-heads",
            description: "The PDF index heads are a list of strings.",
        },
        {
            code: "config.pdf-books-required",
            description: "The PDF configuration lists its books.",
        },
        { code: "config.pdf-books-list", description: "The PDF books are a non-empty list." },
        {
            code: "config.pdf-book-id",
            description: "A PDF book identifier uses lowercase letters, digits and hyphens.",
        },
        {
            code: "config.pdf-book-id-duplicate",
            description: "A PDF book identifier is declared once.",
        },
        {
            code: "config.pdf-book-abbreviation",
            description: "A PDF book abbreviation belongs to one book.",
        },
        {
            code: "config.pdf-book-source",
            description: "A PDF book declares exactly one of contents and document.",
        },
        {
            code: "config.pdf-book-contents",
            description: "A PDF book's contents are a list of sections.",
        },
        {
            code: "config.pdf-book-front",
            description: "A PDF book's front matter is a list of Markdown files.",
        },
        { code: "config.pdf-book-stem", description: "A PDF book output name is a file stem." },
        {
            code: "config.pdf-book-stem-duplicate",
            description: "A PDF book output name is used by one book.",
        },
        {
            code: "config.pdf-book-companion-stem",
            description: "A PDF book companion output name does not collide with another book.",
        },
        {
            code: "config.compatibility-order",
            description: "The verified compatibility version is not below the minimum.",
        },
        {
            code: "config.systems-mapping",
            description: "The systems option maps each system id to its specification.",
        },
        { code: "config.system-id-empty", description: "A declared system id is not empty." },
        {
            code: "config.build-manifest-manifest",
            description: "A build manifest declaration names a manifest.",
        },
        {
            code: "config.build-manifest-url",
            description:
                "A build manifest declaration uses HTTP or HTTPS URLs without credentials, query or fragment.",
        },
        {
            code: "config.build-manifest-verified",
            description: "A build manifest declaration names a verified compatibility version.",
        },
        {
            code: "config.item-catalog-manifest",
            description: "An item catalog declaration names the manifest to fetch.",
        },
        {
            code: "config.content-index-catalog",
            description: "A content index is built when an item catalog is declared.",
        },
        {
            code: "config.package-build-section",
            description: "The package build section is a mapping.",
        },
        {
            code: "config.builder-shape",
            description: "A builder is a function or an object with a system builder.",
        },
        { code: "config.builder-system", description: "A system builder is a function." },
        {
            code: "config.builder-field",
            description:
                "A builder field is a declaration object, and at most one field of a type declares `kbcat`.",
        },
        {
            code: "config.builder-field-to",
            description: "An author-only metadata field declares no target.",
        },
        {
            code: "config.registry-shape",
            description: "An item registry declares a system and its builders.",
        },
        { code: "config.registry-duplicate", description: "A system declares one item registry." },
        {
            code: "config.sql-memory-limit",
            description: "The SQL memory limit is an accepted size.",
        },
        {
            code: "config.romandon-face-unregistered",
            description: "A named Rómandon face is a text face the package's fonts register.",
        },
        {
            code: "config.romandon-family-blank",
            description: "A Rómandon size entry names a body font family.",
        },
        {
            code: "config.romandon-size-number",
            description: "A Rómandon size factor is a finite number.",
        },
        {
            code: "config.romandon-size-range",
            description: "A Rómandon size factor is from 0.5 to 2.",
        },
        {
            code: "config.publish-site",
            description: "The publish option is not configured with a site.",
        },
        {
            code: "config.publish-prefix-end",
            description: "A publish address prefix ends in a slash.",
        },
        {
            code: "config.publish-prefix-start",
            description: "A publish address prefix does not begin with a slash.",
        },
        {
            code: "config.root-dir-absolute",
            description: "The root directory is an absolute path.",
        },
        {
            code: "config.package-kind",
            description: "The package kind is one of the accepted kinds.",
        },
        {
            code: "config.documentation-key",
            description: "A documentation package declares only the options it accepts.",
        },
        { code: "config.pack-duplicate", description: "A pack is declared once." },
        {
            code: "config.requires-system-declared",
            description: "The required system is a declared system.",
        },
        {
            code: "config.pack-system-declared",
            description: "A pack's system is a declared system.",
        },
        {
            code: "config.pack-system-mismatch",
            description: "A pack's system matches the required system.",
        },
        {
            code: "config.pack-default-duplicate",
            description: "One pack is the default for each document type.",
        },
        {
            code: "config.user-agent-host",
            description: "A user agent email host is a valid host name.",
        },
        {
            code: "config.compatibility-minimum-required",
            description: "A Foundry package declares its minimum compatibility version.",
        },
        { code: "config.current-date", description: "The current date option is a valid date." },
        {
            code: "prose.score-band",
            stages: ["tooling"],
            description: "A note's prose score falls within its configured band.",
        },
        {
            code: "config.load-failed",
            description: "The package configuration loads without error.",
        },
        {
            code: "content.item-fields-stale",
            stages: ["tooling"],
            description: "The generated item-field page matches the item-field declarations.",
        },
        {
            code: "schema.field-undeclared",
            description: "A field a note type emits is declared in its schema.",
        },
        {
            code: "schema.field-unemitted",
            description: "A field a schema declares is emitted by its note type.",
        },
        {
            code: "art.generated-art-forbidden",
            stages: PIPELINE_STAGES,
            description: "A package that forbids generated art ships none.",
        },
        {
            code: "report.destination-refused",
            description: "A report is written only to a destination inside the build directory.",
        },
        {
            code: "content.index-unusable",
            stages: PIPELINE_STAGES,
            description: "A cached content index is usable.",
        },
        {
            code: "encoding.language-unknown",
            stages: PIPELINE_STAGES,
            description: "A mapping command names a language the configuration declares.",
        },
        {
            code: "encoding.word-unmappable",
            stages: PIPELINE_STAGES,
            description:
                "A word of a mapping command's passage can be written in the requested encoding.",
        },
        {
            code: "encoding.note-unknown",
            stages: PIPELINE_STAGES,
            description: "A mapping command names a map or face that a note declares.",
        },
        {
            code: "content.core-report-problem",
            stages: ["tooling"],
            description:
                "The core vocabulary report names a language note and finds notes that state concepts.",
        },
        {
            code: "content.note-unreachable",
            stages: ["tooling"],
            description: "Every note of a document is reachable from the document's root.",
        },
        {
            code: "content.address-changed",
            stages: ["tooling"],
            description: "A published address stays the same as the baseline address.",
        },
        {
            code: "content.address-withdrawn",
            stages: ["tooling"],
            description: "A published address is not withdrawn against the baseline.",
        },
        {
            code: "content.item-block-missing",
            stages: ["tooling"],
            description: "An item note carries a block for the reported system.",
        },
        {
            code: "content.item-block-complete",
            stages: ["tooling"],
            description: "No item note lacks a block for the reported system.",
        },
        { code: "command.failure", description: "A command finishes without a reported failure." },
        {
            code: "settlement.input-error",
            stages: ["tooling"],
            description: "The settlement inputs load without error.",
        },
        {
            code: "settlement.loader-problem",
            stages: ["tooling"],
            description: "The settlement loader accepts its inputs.",
        },
        {
            code: "settlement.selection-problem",
            stages: ["tooling"],
            description:
                "The settlement selection inputs choose placements the polity and the map support.",
        },
        {
            code: "settlement.checks-module-missing",
            stages: ["tooling"],
            description: "A settlement run is given a trusted local setting-check module.",
        },
        {
            code: "settlement.authoring-problem",
            stages: ["tooling"],
            description: "The proposed settlement names and rows pass the setting checks.",
        },
        {
            code: "settlement.write-cleanup",
            stages: ["tooling"],
            description: "A settlement write removes its temporary files.",
        },
        {
            code: "init.project-not-ready",
            description: "A project passes the readiness check before its first build.",
        },
        {
            code: "container.tree-leftover",
            description: "A deployment removes the previous package tree.",
        },
        {
            code: "art.upload-failed",
            stages: ["tooling"],
            description: "An artwork upload to the content store succeeds.",
        },
        {
            code: "art.cdn-picture-unknown",
            stages: ["tooling"],
            description: "A picture a note names during a CDN publish is one the package has.",
        },
        {
            code: "art.cdn-left-out-missing",
            stages: ["tooling"],
            description: "A left-out picture a note names is on the CDN after a publish.",
        },
        {
            code: "encoding.conversion-failed",
            stages: ["tooling"],
            description: "A conversion command's input converts without a reported finding.",
        },
    ],
);
