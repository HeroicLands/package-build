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

import path from "node:path";
import { authoredFrontmatter, isNoteRecord, noteFile } from "./index-records.mjs";
import { createPackageDiagnosticRuleRegistry } from "./rule-registry.mjs";
import { settlementNoteAddress } from "./settlement-tables.mjs";
import { isErrorFinding } from "./reference-warnings.mjs";

const DIAGNOSTIC_RULES = createPackageDiagnosticRuleRegistry();

/** Locate table findings, including the unwaivable incomplete-output failures. */
export function pdfTableFindings(page, expanded) {
    return [
        ...expanded.tables.map((err) => ({
            file: page.file,
            ...(typeof err.line === "number" ?
                { line: (page.bodyLine ?? 1) + err.line, column: err.column }
            :   {}),
            severity: isErrorFinding(err) ? "error" : "warning",
            message: err.reason ?? String(err.message ?? err),
            ...(err.rule ? { rule: err.rule } : {}),
        })),
        ...expanded.unsafeTables.map((err) => ({
            file: page.file,
            line: (page.bodyLine ?? 1) + err.line,
            column: err.column,
            severity: "error",
            rule: "content.table-incomplete",
            message: "content table has no safe prepared output",
        })),
    ];
}

/** Filter note-local PDF findings by their verified source owner. */
export function createPdfFindingFilter({ records, contentBase, contentPackage, exceptionTracker }) {
    const owners = new Map();
    for (const record of records) {
        if (
            !isNoteRecord(record) ||
            !record.address?.canonical ||
            record.package !== contentPackage
        )
            continue;
        const owner = settlementNoteAddress(
            { fm: authoredFrontmatter(record), address: record.address.canonical },
            contentPackage,
        );
        if (owner) owners.set(path.resolve(noteFile(contentBase, record)), owner);
    }
    const verdicts = new Map();
    return (findings) => {
        return findings.filter((finding) => {
            const owner =
                typeof finding.file === "string" ?
                    owners.get(path.resolve(finding.file))
                :   undefined;
            if (
                !exceptionTracker ||
                !owner ||
                !finding.rule ||
                !DIAGNOSTIC_RULES.waivable(finding.rule) ||
                (finding.address !== undefined && finding.address !== owner)
            )
                return true;
            const key = JSON.stringify([
                path.resolve(finding.file),
                finding.line,
                finding.column,
                finding.rule,
                finding.message,
                owner,
            ]);
            if (!verdicts.has(key))
                verdicts.set(
                    key,
                    exceptionTracker.suppress({ rule: finding.rule, address: owner }),
                );
            return !verdicts.get(key);
        });
    };
}
