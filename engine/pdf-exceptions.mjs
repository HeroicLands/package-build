/* SPDX-License-Identifier: GPL-3.0-or-later */

import path from "node:path";
import { authoredFrontmatter, isNoteRecord, noteFile } from "./index-records.mjs";
import { settlementNoteAddress } from "./settlement-tables.mjs";

/** Locate table findings and preserve incomplete-output failures. */
export function pdfTableFindings(page, expanded) {
    return [
        ...expanded.tables.map((err) => ({
            file: page.file,
            ...(typeof err.line === "number" ?
                { line: (page.bodyLine ?? 1) + err.line, column: err.column }
            :   {}),
            severity: "error",
            message: err.reason ?? String(err.message ?? err),
            ...(err.rule ? { rule: err.rule } : {}),
        })),
        ...expanded.unsafeTables.map((err) => ({
            file: page.file,
            line: (page.bodyLine ?? 1) + err.line,
            column: err.column,
            severity: "error",
            rule: "content.table-incomplete",
            suppressible: false,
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
                finding.rule === "content.table-incomplete" ||
                finding.suppressible === false ||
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
