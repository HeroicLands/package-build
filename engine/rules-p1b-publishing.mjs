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

/** Rules for the publishing builds: books, maps, assets, encodings, languages and the site. */
export const PUBLISHING_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "actor.item-json-unparseable",
        stages: ["compile"],
        description: "An actor's embedded item file parses as JSON.",
    },
    {
        code: "asset.binding-index-unavailable",
        description: "An asset binding has the index of the package it binds to.",
    },
    {
        code: "asset.binding-unresolved",
        description: "An asset binding resolves to an asset of its bound package.",
    },
    {
        code: "asset.field-type-mismatch",
        description: "A provenance field applies only to the asset type that declares it.",
    },
    {
        code: "asset.provenance-boolean-invalid",
        description: "A boolean provenance key is the YAML boolean true or false.",
    },
    {
        code: "asset.provenance-key-missing",
        description: "A provenance record states every key a record must carry.",
    },
    {
        code: "asset.provenance-key-unknown",
        description: "A provenance record states only keys it recognizes.",
    },
    {
        code: "asset.provenance-not-map",
        description: "A provenance file is a map of provenance keys.",
    },
    {
        code: "asset.provenance-subject-invalid",
        description:
            "A provenance record states a valid subject and describes it when the subject is other.",
    },
    {
        code: "asset.provenance-text-invalid",
        description: "A text provenance key is a single string.",
    },
    {
        code: "asset.provenance-uncovered",
        description: "Every asset file is covered by a provenance record.",
    },
    {
        code: "asset.provenance-unreadable",
        description: "A provenance file or a picture's embedded metadata can be read.",
    },
    {
        code: "asset.provenance-value-invalid",
        description: "A provenance key states one of its allowed values.",
    },
    { code: "asset.provenance-yaml-invalid", description: "A provenance file is valid YAML." },
    {
        code: "asset.public-superseded-by-master",
        description: "A public asset has no private master that supersedes it.",
    },
    {
        code: "asset.shortcode-duplicate",
        description: "Each asset shortcode within an asset root names one file.",
    },
    {
        code: "asset.shortcode-invalid",
        description: "An asset file is named by a lowercase letter and digit shortcode.",
    },
    {
        code: "asset.stage-conflict",
        description: "A picture does not overwrite a different file already in the stage.",
    },
    {
        code: "compile.corpus-problem",
        stages: ["compile"],
        description: "The corpus is free of problems that stop a note compiling.",
    },
    {
        code: "compile.emitted-key-undeclared",
        stages: ["compile"],
        description: "A compile emits only the keys its schema declares.",
    },
    {
        code: "compile.note-warning",
        stages: ["compile"],
        description: "A note compiles without a warning.",
    },
    {
        code: "encoding.capital-unwritable",
        description: "The encoding can capitalize the native writing of a capitalized word.",
    },
    {
        code: "encoding.definition-invalid",
        description: "An encoding definition declares a valid mapping.",
    },
    {
        code: "encoding.language-note-roman-missing",
        description: "A language note named by the configuration declares its Roman spelling.",
    },
    {
        code: "encoding.language-note-unresolved",
        description: "A configured language names a language note in the package.",
    },
    {
        code: "encoding.ordinal-unwritable",
        description:
            "The encoding writes the ordinal number a name span uses, with its own form or the shared ordinal marker.",
    },
    {
        code: "encoding.roman-spelling-invalid",
        description: "A native writing's Roman form is valid spelling for its encoding.",
    },
    {
        code: "encoding.script-not-skill",
        description: "A script address names a script skill note.",
    },
    {
        code: "encoding.selection-invalid",
        description: "A sense selection in encoded text names a sense the lexicon declares.",
    },
    {
        code: "encoding.selection-unwritten",
        description: "A selected sense has a writing under the encoding.",
    },
    {
        code: "encoding.signs-unknown",
        description: "Signs being decoded form a word of the language's lexicon.",
    },
    {
        code: "encoding.source-unencodable",
        description: "Text to encode uses only letters the encoding accepts.",
    },
    {
        code: "encoding.word-ambiguous",
        description:
            "A word has one writing in the language's lexicon, or a sense selects among several.",
    },
    {
        code: "encoding.word-not-in-lexicon",
        description: "A decoded word is in the language's lexicon.",
    },
    {
        code: "encoding.word-unwritten",
        description: "A word has a writing in the language's lexicon for the encoding.",
    },
    {
        code: "encoding.writing-invalid",
        description: "A native writing names a resolvable encoding and a face that draws it.",
    },
    {
        code: "encoding.writing-undecodable",
        description: "Native signs decode to letters the encoding defines.",
    },
    {
        code: "generate.content-unreadable",
        stages: ["compile"],
        description: "The content tree can be read for a build.",
    },
    {
        code: "generate.pass-dependency-unsatisfied",
        stages: ["compile"],
        description: "Every pass dependency is satisfied by a pass in the run.",
    },
    {
        code: "language.abbreviation-invalid",
        description: "A language's abbreviation is a nonblank tag on a language note.",
    },
    {
        code: "language.affix-class-invalid",
        description: "An affix attaches to word classes the language declares.",
    },
    {
        code: "language.agreement-invalid",
        description: "A language's agreement declares word classes and endings it defines.",
    },
    {
        code: "language.data-invalid",
        description: "A language note's data is shaped as language data requires.",
    },
    {
        code: "language.family-invalid",
        description: "A language's family names a language skill and forms no cycle.",
    },
    {
        code: "language.guide-sound-invalid",
        description: "A guide's sounds are shaped as language data requires.",
    },
    {
        code: "language.letter-tongue-invalid",
        description: "A sound letter names a tongue its language declares.",
    },
    {
        code: "language.names-invalid",
        description: "A language's name lists are shaped as name lists require.",
    },
    {
        code: "language.names-subtype",
        description: "Name lists appear only on a note of the language subtype that holds them.",
    },
    {
        code: "language.participle-invalid",
        description: "A participle names the endings and suffixes its language declares.",
    },
    {
        code: "language.reference-unresolved",
        description: "A language reference names a language skill that resolves.",
    },
    {
        code: "language.register-tongue-unmatched",
        description: "A registered name matches a language note that lists it.",
    },
    {
        code: "language.word-data-invalid",
        description: "A language's words are shaped as language data requires.",
    },
    {
        code: "map.border-unresolved",
        description: "Every border and route of a mapped place names a declared place.",
    },
    {
        code: "map.chart-border-unresolved",
        description: "Every border and route of a charted place names a declared place.",
    },
    {
        code: "map.layout-warning",
        description: "The map renderer lays out a map without warnings.",
    },
    { code: "map.parent-cycle", description: "A place's parents never form a cycle." },
    {
        code: "map.place-multiple-parents",
        description: "A place has a single parent unless it spans several.",
    },
    { code: "map.place-parent-missing", description: "A place states what it lies within." },
    { code: "map.place-parent-unresolved", description: "A place's parent resolves to a place." },
    {
        code: "map.polity-region-missing",
        description: "A polity sits in a directory holding a region note.",
    },
    {
        code: "map.region-pack-folder-missing",
        description: "A region declares the pack folder that files its documents.",
    },
    { code: "map.route-unresolved", description: "Every place a route graph names is declared." },
    {
        code: "pdf.banner-outside-package",
        stages: ["pdf"],
        description: "A section banner is a file this package ships.",
    },
    {
        code: "pdf.banner-unreadable",
        stages: ["pdf"],
        description: "A section banner can be read.",
    },
    { code: "pdf.book-file-missing", stages: ["pdf"], description: "A file a book names exists." },
    {
        code: "pdf.book-selection-empty",
        stages: ["pdf"],
        description: "A book selects at least one note.",
    },
    {
        code: "pdf.book-unknown",
        stages: ["pdf"],
        description: "A requested book is one the configuration declares.",
    },
    {
        code: "pdf.cover-unreadable",
        stages: ["pdf"],
        description: "A book's cover image can be read.",
    },
    { code: "pdf.coverage-query-failed", stages: ["pdf"], description: "A coverage query runs." },
    {
        code: "pdf.coverage-uncovered",
        stages: ["pdf"],
        description: "Every note is carried by a book.",
    },
    {
        code: "pdf.embed-unresolved",
        stages: ["pdf"],
        description: "An embed is resolved to a picture before a book is set.",
    },
    {
        code: "pdf.entry-page-moved",
        stages: ["pdf"],
        description: "An entry starts on the page the references to it cite.",
    },
    {
        code: "pdf.expression-unresolved",
        stages: ["pdf"],
        description: "An expression is evaluated before a book is set.",
    },
    { code: "pdf.filter-failed", stages: ["pdf"], description: "A book filter runs." },
    {
        code: "pdf.front-unreadable",
        stages: ["pdf"],
        description: "A book's front-matter file can be read.",
    },
    {
        code: "pdf.gm-note-unpaged",
        stages: ["pdf"],
        description: "A selected GM note has a page to print.",
    },
    {
        code: "pdf.homepage-undeclared",
        stages: ["pdf"],
        description: "A package that cites pages in a book declares its homepage.",
    },
    {
        code: "pdf.html-comment-unclosed",
        stages: ["pdf"],
        description: "An HTML comment in book text is closed.",
    },
    {
        code: "pdf.html-tag-unsupported",
        stages: ["pdf"],
        description: "Book text uses no HTML tag a book cannot set.",
    },
    {
        code: "pdf.icon-font-unreadable",
        stages: ["pdf"],
        description: "An icon font a book names can be read.",
    },
    {
        code: "pdf.icon-glyph-missing",
        stages: ["pdf"],
        description: "An icon names a glyph its font carries.",
    },
    {
        code: "pdf.image-pathname-invalid",
        stages: ["pdf"],
        description: "A book image pathname resolves.",
    },
    {
        code: "pdf.image-stage-failed",
        stages: ["pdf"],
        description: "A book image stages without error.",
    },
    {
        code: "pdf.image-unreadable",
        stages: ["pdf"],
        description: "A staged book image can be read.",
    },
    {
        code: "pdf.image-unshipped",
        stages: ["pdf"],
        description: "A book image is a file this package ships.",
    },
    {
        code: "pdf.link-section-redirected",
        stages: ["pdf"],
        description: "A link in a book finds the section it names.",
    },
    {
        code: "pdf.link-unresolved",
        stages: ["pdf"],
        description: "A link in a book finds the destination it names.",
    },
    {
        code: "pdf.map-background-failed",
        stages: ["pdf"],
        description: "A map background stages without error.",
    },
    {
        code: "pdf.map-background-unresolved",
        stages: ["pdf"],
        description: "A map background resolves to a file.",
    },
    {
        code: "pdf.page-uncollected",
        stages: ["pdf"],
        description: "Every selected note has a collected page.",
    },
    {
        code: "pdf.page-unread",
        stages: ["pdf"],
        description: "The page of each entry can be read.",
    },
    {
        code: "pdf.prose-unreadable",
        stages: ["pdf"],
        description: "A prose file a document tree names can be read.",
    },
    {
        code: "pdf.site-gate-failed",
        stages: ["pdf"],
        description: "A book passes the same gates as the site.",
    },
    {
        code: "pdf.tree-invalid",
        stages: ["pdf"],
        description: "A document tree is shaped as a document tree requires.",
    },
    {
        code: "pdf.tree-unreadable",
        stages: ["pdf"],
        description: "A document tree named by a book can be read.",
    },
    {
        code: "pdf.tree-yaml-invalid",
        stages: ["pdf"],
        description: "A document tree is valid YAML.",
    },
    {
        code: "pdf.typst-failed",
        stages: ["pdf"],
        description: "The Typst compiler sets a book without error.",
    },
    {
        code: "pdf.typst-warning",
        stages: ["pdf"],
        description: "The Typst compiler sets a book without warnings.",
    },
    {
        code: "pdf.wikilink-unresolved",
        stages: ["pdf"],
        description: "A wikilink is resolved to an address before a book is set.",
    },
    {
        code: "preview.current-date-invalid",
        stages: ["configuration"],
        description: "The preview's current date is a valid date.",
    },
    {
        code: "script-font.file-missing",
        description:
            "The package's fonts ship their stylesheet, their license and every file their " +
            "manifest lists.",
    },
    {
        code: "site.address-underivable",
        stages: ["site"],
        description: "A page has an address the site can derive a URL from.",
    },
    {
        code: "site.banner-missing",
        stages: ["site"],
        description: "A hero banner names a banner in the shared artwork set.",
    },
    {
        code: "site.frontmatter-unparseable",
        stages: ["tooling"],
        description: "A page's frontmatter parses.",
    },
    {
        code: "site.frontmatter-wikilink",
        stages: ["site"],
        description: "Frontmatter holds data and carries no authored wikilink.",
    },
    {
        code: "site.home-page-missing",
        stages: ["site"],
        description: "The site has a homepage note or a configured home to draw.",
    },
    {
        code: "site.homepage-unaddressable",
        stages: ["site"],
        description: "A homepage has an address the site can publish at.",
    },
    {
        code: "site.image-asset-host-missing",
        stages: ["site"],
        description: "The site configures an asset host for the package files a page cites.",
    },
    {
        code: "site.image-pathname-invalid",
        stages: ["site"],
        description: "An image pathname on a page resolves to a published address.",
    },
    {
        code: "site.infobox-layout-unknown",
        stages: ["site"],
        description: "An infobox section uses a layout the theme draws.",
    },
    {
        code: "site.notfound-link-unpublished",
        stages: ["site"],
        description: "The not-found page links only to pages the site publishes.",
    },
    {
        code: "site.search-index-failed",
        stages: ["site"],
        description: "The site's search index builds.",
    },
    {
        code: "site.section-address-missing",
        stages: ["site"],
        description: "Each configured site section names a note that has an address.",
    },
    {
        code: "site.table-in-body",
        stages: ["site"],
        description: "A site table is declared in frontmatter, and the build supplies it.",
    },
    {
        code: "site.table-in-frontmatter",
        stages: ["site"],
        description: "A site table in frontmatter is shaped as the table requires.",
    },
    {
        code: "site.texinfo-converter-failed",
        stages: ["site"],
        description: "The Texinfo converter runs and exits cleanly.",
    },
    {
        code: "site.texinfo-converter-message",
        stages: ["site"],
        description: "The Texinfo converter reports no error or warning.",
    },
    {
        code: "site.texinfo-converter-missing",
        stages: ["site"],
        description: "The Texinfo converter is installed when a package has Texinfo files.",
    },
    {
        code: "site.texinfo-converter-stopped",
        stages: ["site"],
        description: "The Texinfo converter finishes a manual before it is stopped.",
    },
    {
        code: "site.texinfo-manual-name-duplicate",
        stages: ["site"],
        description: "Each Texinfo manual name is used once, apart from case.",
    },
    {
        code: "site.texinfo-manual-name-invalid",
        stages: ["site"],
        description: "A Texinfo manual has a name the site can publish.",
    },
]);
