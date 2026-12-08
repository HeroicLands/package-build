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

/** Diagnostic rules for authored Markdown expressions. */
export const EXPRESSION_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "expression.syntax", description: "An expression uses valid syntax." },
    {
        code: "expression.comparison-operands",
        description: "A comparison uses finite numeric operands.",
    },
    { code: "expression.sql-query", description: "An SQL helper names a nonempty query." },
    { code: "expression.sql-unprepared", description: "An SQL helper has a prepared result." },
    {
        code: "expression.sql-query-failed",
        description: "An SQL expression query executes successfully.",
    },
    {
        code: "expression.sql-result-shape",
        description: "An SQL expression returns one row and one column.",
    },
    {
        code: "expression.sql-result-empty",
        description: "An SQL expression returns a nonempty scalar.",
    },
    {
        code: "expression.sql-result-type",
        description: "An SQL expression returns a supported scalar type.",
    },
    { code: "expression.date-arguments", description: "Date formatting receives valid arguments." },
    { code: "expression.date-invalid", description: "A formatted date resolves." },
    { code: "expression.date-calendar", description: "The selected calendar prints the date." },
    { code: "expression.words-integer", description: "Words receives a whole number." },
    { code: "expression.words-range", description: "Words receives a supported number." },
    { code: "expression.digits-number", description: "Digits receives a finite number." },
    { code: "expression.ref-field-quoted", description: "An event reference field is quoted." },
    {
        code: "expression.ref-form-and-field",
        description: "A reference selects a figure form or an event field.",
    },
    { code: "expression.ref-form-quoted", description: "A figure reference form is quoted." },
    { code: "expression.ref-form", description: "A figure reference uses an accepted form." },
    { code: "expression.ref-address", description: "A figure reference names an address." },
    { code: "expression.ref-own-figure", description: "A reference names a figure on its note." },
    {
        code: "expression.ref-target-note",
        description: "A figure reference names a resolved note.",
    },
    {
        code: "expression.ref-target-figure",
        description: "A reference names a figure on its target note.",
    },
    { code: "expression.ref-unnumbered", description: "An unnumbered figure uses a caption form." },
    { code: "expression.ref-caption", description: "A caption form names a captioned figure." },
    { code: "expression.event-field", description: "An event reference uses an accepted field." },
    { code: "expression.event-address", description: "An event reference names an address." },
    {
        code: "expression.event-resolution",
        description: "An event reference has an event resolver.",
    },
    { code: "expression.event-own-note", description: "An event reference resolves its own note." },
    {
        code: "expression.event-target-note",
        description: "An event reference names a resolved note.",
    },
    {
        code: "expression.event-anchor-kind",
        description: "An event reference names an event anchor.",
    },
    {
        code: "expression.event-anchor-missing",
        description: "An event reference names an existing anchor.",
    },
    {
        code: "expression.event-absent",
        description: "An event reference names a note with an event.",
    },
    { code: "expression.event-ambiguous", description: "An event reference selects one event." },
    {
        code: "expression.event-field-missing",
        description: "The referenced event states the requested field.",
    },
]);
