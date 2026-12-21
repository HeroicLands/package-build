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

import { createDiagnosticRuleRegistry, ownedBy } from "./diagnostic-rules.mjs";
import { ART_DIAGNOSTIC_RULES } from "./rules-art.mjs";
import { ART_PROVENANCE_DIAGNOSTIC_RULES } from "./rules-art-provenance.mjs";
import { ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES } from "./rules-art-provenance-more.mjs";
import { ART_COMPOSITION_VALIDATION_RULES } from "./rules-art-composition-validation.mjs";
import { CONTENT_LINK_RULES } from "./rules-content-links.mjs";
import { CONTENT_INDEX_RULES } from "./rules-content-index.mjs";
import { CONTENT_LINT_RULES } from "./rules-content-lint.mjs";
import { CONTENT_SPAN_RULES } from "./rules-content-spans.mjs";
import { HOMEPAGE_NAME_RULES } from "./rules-homepage-name.mjs";
import { EXPRESSION_RULES } from "./rules-expressions.mjs";
import { SETTLEMENT_RULES } from "./settlement-rules.mjs";
import { SPAN_HELPER_RULES } from "./rules-span-helpers.mjs";
import { CALENDAR_RULES } from "./rules-calendar.mjs";
import { EXTERNAL_GUARD_RULES } from "./rules-external-guards.mjs";
import { CALENDAR_FORMAT_RULES } from "./rules-calendar-format.mjs";
import { CONTENT_BLOCK_RULES } from "./rules-content-blocks.mjs";
import { CONTENT_SCROLL_RULES } from "./rules-content-scroll.mjs";
import { DATE_RUNTIME_RULES } from "./rules-date-runtime.mjs";
import { VERSE_REMAINING_RULES } from "./rules-verse-remaining.mjs";
import { CONFIG_DIAGNOSTIC_RULES } from "./rules-config.mjs";
import { TABLE_FIGURE_RULES } from "./rules-table-figure.mjs";
import { PAGE_LIST_RULES } from "./rules-page-lists.mjs";
import { GLOSSARY_RULES } from "./rules-glossary.mjs";
import { SQL_TABLE_RULES } from "./rules-sql-tables.mjs";
import { ART_WRITER_DIAGNOSTIC_RULES } from "./rules-art-writer.mjs";
import { FRONTMATTER_RULES } from "./rules-frontmatter.mjs";
import { FRONTMATTER_MORE_RULES } from "./rules-frontmatter-more.mjs";
import { FRONTMATTER_DELEGATED_DIAGNOSTIC_RULES } from "./rules-frontmatter-delegated.mjs";
import { FRONTMATTER_PEOPLE_DIAGNOSTIC_RULES } from "./rules-frontmatter-people.mjs";
import { AFFILIATION_OFFICE_RULES } from "./rules-affiliation-office.mjs";
import { CURRENCY_RULES } from "./rules-currency.mjs";
import { DATA_KEY_RULES } from "./rules-data-keys.mjs";
import { NAME_AND_REFERENCE_RULES } from "./rules-names-and-references.mjs";
import { CLI_DIAGNOSTIC_RULES } from "./rules-p1c-cli.mjs";
import { TOOLING_DIAGNOSTIC_RULES } from "./rules-p1d-tooling.mjs";
import { PUBLISHING_RULES } from "./rules-p1b-publishing.mjs";
import { P1A_FRONTMATTER_RULES } from "./rules-p1a-frontmatter.mjs";
import { REMAINING_DIAGNOSTIC_RULES } from "./rules-p2-remaining.mjs";
import { MARKUP_SCANNER_RULES } from "./rules-markup-scanners.mjs";
import { NOTE_FIELD_RULES } from "./rules-note-fields.mjs";
import { IMAGE_CONFIG_RULES, IMAGE_RECIPE_RULES } from "./rules-image-recipes.mjs";
import { COMPILE_RULES } from "./rules-compile.mjs";
import { TOOLING_CHECK_RULES } from "./rules-tooling-checks.mjs";

/** Rules for the `exceptions` and `guards` sections and the rule reference. */
export const EXCEPTION_RULES = ownedBy(
    ["configuration"],
    [
        {
            code: "config.exception-shape",
            waivable: false,
            description: "An exception declares exactly the required fields.",
        },
        {
            code: "config.exception-rule",
            waivable: false,
            description: "An exception declares a valid rule code.",
        },
        {
            code: "config.exception-unknown-rule",
            waivable: false,
            description: "An exception names a registered rule.",
        },
        {
            code: "config.exception-unwaivable",
            waivable: false,
            description: "An exception names a rule that can be waived.",
        },
        {
            code: "config.exception-address",
            waivable: false,
            description: "An exception declares a valid address pattern.",
        },
        {
            code: "config.exception-reason",
            waivable: false,
            description: "An exception gives its reason.",
        },
        {
            code: "config.exception-unmatched",
            waivable: false,
            description: "An exception address matches a note.",
        },
        {
            code: "config.exception-unused",
            waivable: false,
            description: "An exception suppresses a finding.",
        },
        {
            code: "config.guard-shape",
            description:
                "A guard maps its name to a list of rules, each with exactly a code and a description.",
        },
        {
            code: "config.guard-name",
            description:
                "A guard name uses lowercase letters, digits and hyphens and names no content stage.",
        },
        {
            code: "config.guard-rule",
            description: "A guard rule declares a dotted code that no other rule declares.",
        },
        {
            code: "config.rule-reference",
            stages: ["tooling"],
            description: "The published diagnostic reference matches the registry.",
        },
    ],
);

/**
 * Create the registry used by package-build and participating external guards.
 *
 * @param {(import("./diagnostic-rules.mjs").DiagnosticRule & {owner?: string})[]} [externalRules] - Rules supplied by guards; a rule with an `owner` and no `stages` is owned by that guard.
 * @returns {import("./diagnostic-rules.mjs").DiagnosticRuleRegistry} Declared diagnostic rules.
 */
export function createPackageDiagnosticRuleRegistry(externalRules = []) {
    return createDiagnosticRuleRegistry([
        ...ART_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES,
        ...ART_COMPOSITION_VALIDATION_RULES,
        ...CONTENT_LINK_RULES,
        ...CONTENT_INDEX_RULES,
        ...CONTENT_LINT_RULES,
        ...CONTENT_SPAN_RULES,
        ...HOMEPAGE_NAME_RULES,
        ...EXPRESSION_RULES,
        ...SETTLEMENT_RULES,
        ...SPAN_HELPER_RULES,
        ...CALENDAR_RULES,
        ...CALENDAR_FORMAT_RULES,
        ...CONTENT_BLOCK_RULES,
        ...CONTENT_SCROLL_RULES,
        ...DATE_RUNTIME_RULES,
        ...VERSE_REMAINING_RULES,
        ...CONFIG_DIAGNOSTIC_RULES,
        ...TABLE_FIGURE_RULES,
        ...PAGE_LIST_RULES,
        ...GLOSSARY_RULES,
        ...SQL_TABLE_RULES,
        ...ART_WRITER_DIAGNOSTIC_RULES,
        ...FRONTMATTER_RULES,
        ...FRONTMATTER_MORE_RULES,
        ...FRONTMATTER_DELEGATED_DIAGNOSTIC_RULES,
        ...FRONTMATTER_PEOPLE_DIAGNOSTIC_RULES,
        ...DATA_KEY_RULES,
        ...AFFILIATION_OFFICE_RULES,
        ...CURRENCY_RULES,
        ...NAME_AND_REFERENCE_RULES,
        ...CLI_DIAGNOSTIC_RULES,
        ...TOOLING_DIAGNOSTIC_RULES,
        ...PUBLISHING_RULES,
        ...P1A_FRONTMATTER_RULES,
        ...REMAINING_DIAGNOSTIC_RULES,
        ...MARKUP_SCANNER_RULES,
        ...NOTE_FIELD_RULES,
        ...IMAGE_CONFIG_RULES,
        ...IMAGE_RECIPE_RULES,
        ...COMPILE_RULES,
        ...TOOLING_CHECK_RULES,
        ...EXTERNAL_GUARD_RULES,
        ...EXCEPTION_RULES,
        ...externalRules.map(({ code, description, stages, owner }) => ({
            code,
            description,
            ...(stages ? { stages }
            : owner ? { stages: [owner] }
            : {}),
        })),
    ]);
}
