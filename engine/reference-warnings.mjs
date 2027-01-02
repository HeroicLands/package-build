/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The rules a build reports as warnings rather than errors.
 *
 * Each rule names a reference between notes, packages or files that is
 * missing, unlabelled, unused or ambiguous, that names something unwritten, or
 * that names a note of an unexpected type.
 * A few name a figure derived across notes that does not add up, or a content
 * table whose query the database refuses, and one counts the spoiler marks a
 * note writes in the `secret` spelling. A corpus grows by hand over time, so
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
        "affiliation.office-holder-address",
        "affiliation.office-holder-date-unresolved",
        "affiliation.office-holder-deceased",
        "affiliation.office-holder-overlap",
        "affiliation.office-holder-unresolved",
        "affiliation.standing-body-type",
        "affiliation.standing-body-unresolved",
        "affiliation.standing-office-blank",
        "affiliation.standing-office-no-roster",
        "affiliation.standing-office-unlisted",
        "affiliation.standing-rank-invalid",
        "affiliation.standing-rank-no-ladder",
        "affiliation.standing-rank-unconferred",
        "art.composition-component-missing",
        "art.primary-note-missing",
        "asset.binding-unresolved",
        "asset.provenance-uncovered",
        "chargen.unresolved",
        "compile.address-field-uuid-missing",
        "compile.asset-alternative-unshipped",
        "compile.asset-stand-in-missing",
        "content.deprecated-spoiler-spelling",
        "content.attribute-unknown",
        "content.attribute-deprecated",
        "content.scroll-attribute-unknown",
        "content.verse-attribute-refused",
        "content.footnote-undefined",
        "content.footnote-unused",
        "content.run-language-unknown",
        "content.run-word-unknown",
        "coverage.affiliation-location-unresolved",
        "culture.affiliation-reach",
        "culture.language-unresolved",
        "culture.parents-field-conflict",
        "culture.parents-target-subtype",
        "culture.parents-target-type",
        "culture.parents-unresolved",
        "encoding.language-note-unresolved",
        "event.reference-unresolved",
        "expression.event-absent",
        "expression.event-ambiguous",
        "expression.event-anchor-missing",
        "expression.event-field-missing",
        "expression.event-target-note",
        "frontmatter.address-unresolved",
        "frontmatter.field-shortcode-unresolved",
        "frontmatter.social-tie-target-unresolved",
        "glossary.language-default-unresolved",
        "glossary.language-unresolved",
        "glossary.term-missing",
        "image-recipe.encoding-unknown",
        "image-recipe.font-unknown",
        "image-recipe.font-unreadable",
        "image-recipe.input-missing",
        "image-recipe.master-path-unknown",
        "item.model-not-item-note",
        "item.model-unresolved",
        "item.unique-link",
        "language.reference-unresolved",
        "link.ambiguous",
        "link.stub",
        "link.system-unresolved",
        "link.unknown-anchor",
        "link.unlabelled",
        "link.unresolved",
        "map.border-unresolved",
        "map.chart-border-unresolved",
        "map.place-parent-unresolved",
        "map.route-unresolved",
        "name.ref-unresolved",
        "name.ref-deprecated",
        "page-list.empty",
        "place.relation-route-days-mismatch",
        "place.relation-target-unresolved",
        "population.spoiler-relation-unresolved",
        "portrait.items-unresolved",
        "see-also.address-unresolved",
        "settlement.complete-population",
        "settlement.designation-unresolved",
        "settlement.duplicate-entry",
        "settlement.reference-government",
        "settlement.reference-holder",
        "settlement.reference-location",
        "settlement.reference-parents",
        "settlement.reference-polity",
        "settlement.territorial-ceiling",
        "settlement.territorial-required",
        "settlement.urban-share",
        "table.sql-query-failed",
        "yield.term-unresolved",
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

/**
 * Index publication and native rendering can visit the same event call.
 * Count an exception or report the warning once per authored location.
 */
export function retainEventWarning(finding, reported, exceptionTracker) {
    if (!finding.rule?.startsWith("expression.event-") || isErrorFinding(finding)) return true;
    // A hidden note can look absent in one audience and lack an anchor in another.
    const { file, line, column, rule, address } = finding;
    const key = JSON.stringify([file, line, column]);
    if (reported.has(key)) return false;
    reported.add(key);
    return !(address && exceptionTracker?.suppress({ rule, address }));
}
