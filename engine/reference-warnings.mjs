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

/**
 * The rules a build reports as warnings rather than errors.
 *
 * Each rule names a reference between notes, packages or files that is
 * missing, unlabelled, unused or ambiguous, that names something unwritten, or
 * that names a note of an unexpected type.
 * A few name a figure derived across notes that does not add up, or a content
 * table whose query the database refuses. A corpus grows by hand over time, so
 * such a finding informs the author and never stops a build. A link renders its
 * label marked unresolved, a field that needs the target is left out, an
 * embedded item that names nothing is skipped, and a failed table is omitted.
 *
 * A shape check of authored data is never on this list, and neither is a
 * check whose failure would publish a secret, write two documents at one
 * address, or loop.
 *
 * @module
 */

/** The rule codes whose findings are warnings. */
export const REFERENCE_WARNING_RULES = Object.freeze(
    new Set([
        "actor.item-model-documentation-unpublished",
        "actor.item-model-unresolved",
        "actor.item-predefined-missing",
        "art.primary-note-missing",
        "art.referenced-master-missing",
        "asset.provenance-uncovered",
        "compile.address-field-uuid-missing",
        "content.footnote-undefined",
        "content.footnote-unused",
        "content.run-language-unknown",
        "content.run-word-unknown",
        "frontmatter.address-unresolved",
        "frontmatter.field-shortcode-unresolved",
        "frontmatter.social-tie-target-unresolved",
        "item.model-not-item-note",
        "item.model-unresolved",
        "item.unique-link",
        "link.ambiguous",
        "link.stub",
        "link.system-unresolved",
        "link.unknown-anchor",
        "link.unlabelled",
        "link.unresolved",
        "place.relation-route-days-mismatch",
        "place.relation-target-unresolved",
        "see-also.address-unresolved",
        "settlement.complete-population",
        "settlement.reference-government",
        "settlement.reference-holder",
        "settlement.reference-location",
        "settlement.reference-parents",
        "settlement.reference-polity",
        "settlement.territorial-ceiling",
        "settlement.urban-share",
        "table.sql-query-failed",
    ]),
);

/**
 * The severity a finding of one rule carries.
 *
 * @param {string|undefined} rule - The finding's rule code.
 * @returns {"warning"|"error"} `warning` for a {@link REFERENCE_WARNING_RULES}
 *   code, `error` otherwise.
 */
export function referenceSeverity(rule) {
    return REFERENCE_WARNING_RULES.has(rule) ? "warning" : "error";
}

/**
 * Whether a finding is an error.
 *
 * A finding is a warning when it says so in its `severity` or when its rule is
 * one of {@link REFERENCE_WARNING_RULES}.
 *
 * @param {{severity?: string, rule?: string}} finding - The finding.
 * @returns {boolean} `false` for a warning.
 */
export function isErrorFinding(finding) {
    return finding?.severity !== "warning" && !REFERENCE_WARNING_RULES.has(finding?.rule);
}
