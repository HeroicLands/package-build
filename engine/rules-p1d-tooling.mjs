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

/** Rules for the repository tooling: bundles, changelogs, documentation, localization and release. */
export const TOOLING_DIAGNOSTIC_RULES = ownedBy(
    ["tooling"],
    [
        // Foundry bundle entries.
        {
            code: "bundle.entry-declared-twice",
            description: "A bundle entry is listed under esmodules or scripts, never both.",
        },
        {
            code: "bundle.entry-undeclared",
            description: "A bundle entry is listed under esmodules or scripts.",
        },
        {
            code: "bundle.module-unparseable",
            description: "An entry listed under esmodules parses as an ES module.",
        },
        {
            code: "bundle.script-unparseable",
            description: "An entry listed under scripts parses as a classic script.",
        },
        {
            code: "bundle.script-global-binding",
            description: "A classic script declares no global lexical binding that could collide.",
        },

        // Converter and encoding text.
        {
            code: "convert.encoding-error",
            description: "Text converts through its selected encoding without an error.",
        },
        {
            code: "convert.unknown-word",
            description: "Each word of converted text appears in the language's word book.",
        },

        // Localization coverage and files.
        {
            code: "coverage.source-unparseable",
            description: "A source file that references localization keys parses.",
        },
        {
            code: "coverage.lang-json-invalid",
            description: "A localization file checked for coverage is valid JSON.",
        },
        {
            code: "coverage.key-undeclared",
            description:
                "Each localization key a source references is declared in the language file.",
        },
        {
            code: "coverage.key-unreferenced",
            stages: ["lang-coverage"],
            subject: "lang-key",
            description: "Each localization key the language file declares is referenced.",
        },
        {
            code: "lang.json-invalid",
            description: "A localization file is valid JSON.",
        },
        {
            code: "lang.shape",
            description: "A localization file is a JSON object.",
        },
        {
            code: "lang.handlebars-braces",
            description:
                "A localization string uses single-braced placeholders, never double braces.",
        },
        {
            code: "lang.unbalanced-brace",
            description: "A localization string balances its braces.",
        },
        {
            code: "lang.key-segment",
            description:
                "Each segment of a localization key uses letters, digits, underscores and hyphens.",
        },
        {
            code: "lang.key-prefix-collision",
            description: "A localization key is not also the prefix of another key.",
        },
        {
            code: "lang.hardcoded-text",
            stages: ["lang-hardcoded"],
            subject: "template-text",
            description: "User-visible text in a template goes through localization.",
        },
        {
            code: "lang.template-unparseable",
            description: "A template compiles as Handlebars.",
        },

        // End-to-end runs.
        {
            code: "e2e.previous-tree-leftover",
            description: "A previous install tree is removed once the new package is installed.",
        },

        // Changelog entries and grouping.
        {
            code: "changelog.code-fence",
            description: "A changelog entry holds no fenced code block.",
        },
        {
            code: "changelog.commit-hash",
            description: "A changelog entry names no commit hash.",
        },
        {
            code: "changelog.issue-reference",
            description: "A changelog entry names no issue or pull-request number.",
        },
        {
            code: "changelog.verification-paragraph",
            description: "A changelog entry describes the change, not how it was checked.",
        },
        {
            code: "changelog.scoreboard-phrase",
            description:
                "A changelog entry reports a change a user meets, not a test or file count.",
        },
        {
            code: "changelog.long-bullet",
            description: "A changelog bullet is one short sentence.",
        },
        {
            code: "changelog.nested-list",
            description: "A changelog entry holds a flat list of bullets.",
        },
        {
            code: "changelog.heading",
            description: "A changelog entry holds no heading of its own.",
        },
        {
            code: "changelog.too-many-bullets",
            description: "A changelog entry has no more top-level bullets than the limit.",
        },
        {
            code: "changelog.too-many-lines",
            description: "A release section has no more lines than the limit.",
        },
        {
            code: "changelog.code-like-token",
            description: "A code-like token in a changelog entry sits inside a code span.",
        },
        {
            code: "changelog.empty-block",
            description: "A labelled changelog block holds at least one bullet.",
        },
        {
            code: "changelog.label-line",
            description: "A changelog label stands on a line of its own.",
        },
        {
            code: "changelog.unknown-label",
            description: "A changelog label is one the configuration declares.",
        },
        {
            code: "changelog.unlabelled",
            description: "A changelog bullet sits under a label.",
        },
        {
            code: "changelog.lead-paragraph",
            description: "A changelog entry opens with a label, not a paragraph.",
        },
        {
            code: "changelog.stray-prose",
            description: "Only bullets sit under a changelog label.",
        },
        {
            code: "changelog.changes-heading",
            description: "A released changelog keeps no leftover Changes heading.",
        },
        {
            code: "changelog.no-release-section",
            description: "A changelog holds a heading for the release version.",
        },
        {
            code: "changelog.group-unknown-label",
            description: "Changelog grouping files each bullet under a declared label.",
        },

        // Declaration files.
        {
            code: "declaration.file-missing",
            description: "Each exported declaration file exists.",
        },
        {
            code: "declaration.typescript-error",
            description: "Exported declaration files compile without a TypeScript error.",
        },

        // Documentation links and index.
        {
            code: "docs.root-missing",
            description: "The documentation root is a directory that exists.",
        },
        {
            code: "docs.index-missing",
            description: "The documentation root holds an index page.",
        },
        {
            code: "docs.link-encoding",
            description: "A documentation link is validly percent-encoded.",
        },
        {
            code: "docs.link-target-missing",
            description: "A documentation link points at a file that exists.",
        },
        {
            code: "docs.link-anchor-missing",
            description: "A documentation link points at an anchor its target declares.",
        },
        {
            code: "docs.page-unlinked",
            description: "Each documentation page is linked from the index.",
        },

        // Command documentation and runnable programs.
        {
            code: "commands.root-missing",
            description: "The repository root is a directory that exists.",
        },
        {
            code: "commands.package-json-missing",
            description: "The repository root holds a package.json.",
        },
        {
            code: "commands.package-json-invalid",
            description: "The root package.json is valid JSON.",
        },
        {
            code: "commands.package-json-shape",
            description: "The root package.json is an object whose scripts are a mapping.",
        },
        {
            code: "commands.script-not-string",
            description: "Each npm script is a string.",
        },
        {
            code: "commands.documented-script-missing",
            description: "An npm script a page documents exists in package.json.",
        },
        {
            code: "commands.documented-program-missing",
            description: "A program a page documents exists in the repository.",
        },
        {
            code: "commands.referenced-program-missing",
            description: "A program that a script, workflow, hook or program runs exists.",
        },
        {
            code: "commands.referenced-script-missing",
            description: "An npm script that a script, workflow, hook or program runs exists.",
        },
        {
            code: "commands.script-pattern-unmatched",
            description: "An npm script pattern matches at least one npm script.",
        },
        {
            code: "commands.contrib-readme-missing",
            description: "A populated contrib directory holds a README.",
        },
        {
            code: "commands.script-undeclared",
            stages: ["docs-commands"],
            subject: "script",
            description: "An npm script has a command declaration or is reached from one.",
        },
        {
            code: "commands.script-unresolved",
            stages: ["docs-commands"],
            subject: "script",
            description: "Each command an undocumented npm script runs resolves to a known target.",
        },
        {
            code: "commands.program-unreferenced",
            stages: ["docs-commands"],
            subject: "file",
            description:
                "A runnable program is reached from an npm script, workflow, hook, program or command declaration.",
        },
        {
            code: "commands.program-unresolved",
            stages: ["docs-commands"],
            subject: "file",
            description:
                "Each module, process and working directory a runnable program uses resolves to a known target.",
        },
        {
            code: "commands.program-unparseable",
            stages: ["docs-commands"],
            subject: "file",
            description: "A runnable JavaScript program parses.",
        },
        {
            code: "commands.program-unclassified",
            stages: ["docs-commands"],
            subject: "file",
            description: "A runnable program's language can be determined.",
        },

        // Texinfo manual conversion.
        {
            code: "texinfo.construct",
            description: "A Markdown construct converts to Texinfo without loss.",
        },
        {
            code: "texinfo.fallback",
            description:
                "A manual page declares a name, so its node is not named from its first heading.",
        },
        {
            code: "texinfo.address",
            description: "A page type and shortcode form a valid address.",
        },
        {
            code: "texinfo.structure",
            description: "The top page of a manual exists and declares Texinfo front matter.",
        },
        {
            code: "texinfo.non-participating",
            description: "A page a manual links to carries Texinfo front matter.",
        },
        {
            code: "texinfo.excluded",
            description: "A page in a manual declares Texinfo metadata the converter accepts.",
        },
        {
            code: "texinfo.hint",
            description: "A Texinfo ordering hint is a list.",
        },
        {
            code: "texinfo.hint-cycle",
            description: "Page ordering hints do not form a cycle.",
        },
        {
            code: "texinfo.fold",
            description: "A page sits no deeper in the manual than its own heading level.",
        },
        {
            code: "texinfo.name",
            description: "Each chapter file of a manual has a unique name.",
        },
        {
            code: "texinfo.rename",
            description: "Each node name in a manual is unique.",
        },
        {
            code: "texinfo.native-link",
            description: "A native Texinfo reference resolves to a target in the manual.",
        },
        {
            code: "texinfo.dropped",
            description: "Markdown content converts to Texinfo without being dropped.",
        },
        {
            code: "texinfo.unresolved",
            description: "A reference in a manual page resolves to a target.",
        },
        {
            code: "texinfo.restructured",
            description: "A table fits its columns in the manual.",
        },
        {
            code: "texinfo.dircategory",
            description: "A package declares a Texinfo directory category.",
        },
        {
            code: "texinfo.author",
            description: "A package declares an author or contributors for its manual.",
        },
        {
            code: "texinfo.package",
            description: "The package.json a manual is built from is readable and complete.",
        },
        {
            code: "texinfo.configuration",
            description: "A configured manual has a unique output name and an existing top page.",
        },
        {
            code: "texinfo.unreached",
            description: "A page with Texinfo front matter is included in a configured manual.",
        },

        // Manifest generation.
        {
            code: "manifest.pack-folder-unknown-pack",
            description: "A pack folder names only packs the package ships.",
        },
        {
            code: "manifest.pack-folder-unnamed-pack",
            description: "A package that declares pack folders places each shipped pack in one.",
        },
        {
            code: "manifest.title-missing",
            description: "A generated manifest has a title.",
        },

        // Prose formatting and Markdown checks.
        {
            code: "prose.format-not-converged",
            description: "Formatting a file settles within the permitted number of passes.",
        },
        {
            code: "prose.not-formatted",
            description: "A prose file is formatted as the shared conventions require.",
        },
        {
            code: "prose.unparseable",
            description: "A prose file parses for formatting.",
        },
        {
            code: "prose.prettier-config-missing",
            description: "A repository declares a Prettier configuration.",
        },
        {
            code: "prose.prettier-convention-divergence",
            description:
                "A repository's Prettier configuration agrees with the shared conventions.",
        },
        {
            code: "prose.markdownlint",
            description: "A Markdown file satisfies the repository's Markdown lint rules.",
        },
        {
            code: "prose.markdown-config-invalid",
            description: "The Markdown lint configuration is valid.",
        },

        // Readability and YAML linting.
        {
            code: "readability.sentence",
            description: "A sentence in prose reads easily at the configured confidence.",
        },
        {
            code: "yaml.lint-violation",
            description: "A YAML file satisfies the repository's YAML lint rules.",
        },

        // Outbound request identification.
        {
            code: "user-agent.config-unloadable",
            description: "The package configuration loads so outbound requests carry its contact.",
        },
        {
            code: "user-agent.contact-ignored",
            description: "Each User-Agent contact setting holds a value the header can carry.",
        },
        {
            code: "user-agent.email-hosts-empty",
            description: "A User-Agent email is sent to at least one listed host.",
        },

        // Releases.
        {
            code: "release.stage-overlap",
            description: "A Foundry stage does not overlap manual output.",
        },
        {
            code: "release.book-builder-unavailable",
            description: "The book builder loads so a release can attach its PDFs.",
        },
    ],
);
