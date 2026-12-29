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

import { FENCE_LINE } from "./code-fences.mjs";
import { PAGE_LIST_LANGUAGE } from "./page-lists.mjs";
import { appendGeneratedSections } from "./generated-sections.mjs";
import { insertDeclaredSections } from "./declared-sections.mjs";
import { insertLexicalSections } from "./lexical-sections.mjs";

/**
 * The key a check build's SQL preparation sets on the result of a fence it did
 * not run. A symbol keeps the state out of every result a query or a serialized
 * value can produce, so only a preparation in the `skip` SQL mode reaches it.
 * @type {unique symbol}
 */
export const SKIPPED_SQL = Symbol("SQL fence skipped in a check build");

/** The line a check build writes where a skipped SQL fence's table would be. */
export const SKIPPED_SQL_PLACEHOLDER = "*Table skipped in a check build.*";

/**
 * The result a check build's SQL preparation records for a fence it does not run.
 * @param {{allowEmpty?: boolean}} block - The fence, from `findSqlBlocks`.
 * @returns {{[SKIPPED_SQL]: true, allowEmpty: boolean}} The skipped result.
 */
export function skippedSqlResult(block) {
    return { [SKIPPED_SQL]: true, allowEmpty: Boolean(block?.allowEmpty) };
}

/**
 * Replace prepared SQL fences and page lists with Markdown while retaining
 * source lines.
 *
 * Both directives read the content index, so both are answered before this
 * pass runs — query execution in the asynchronous SQL preparation pass, page
 * lists in {@link module:engine/page-lists.preparePageLists} — and each is
 * looked up by the ordinal of its own kind of fence within the body.
 *
 * @param {string} markdown - The authored body.
 * @param {{source?: string, sqlTables?: object[], pageLists?: object[], keepUnprepared?: boolean, declaredHeadingMarker?: string, lexicalHeadingMarker?: string}} [context] -
 *   Prepared results. `keepUnprepared` keeps a directive without prepared
 *   output as its source, where a surface shows the author their own text, in
 *   place of withholding it.
 * A fence whose result carries {@link SKIPPED_SQL} was not run, because the
 * preparation belongs to a check build. It becomes the one line
 * {@link SKIPPED_SQL_PLACEHOLDER} and reports nothing.
 * A note's generated sections — see {@link module:engine/generated-sections} —
 * are appended to the body first, from the `generated` text the preparation
 * set on its results, and expanded with it. Automatic lexical lists, carried
 * on `lexical`, then fill their authored sections or append a new section.
 *
 * @returns {{markdown: string, errors: object[], unsafe: object[], warnings: object[], lineMap: object[],
 *   generatedFrom?: number}} `generatedFrom` is the 0-based line of the
 *   expanded body the generated sections start on, where there are any — what
 *   a surface reads to tell them from the author's text. `unsafe` identifies
 *   directives without prepared output.
 */
export function expandContentTables(
    markdown,
    {
        source = "",
        sqlTables,
        pageLists,
        keepUnprepared = false,
        declaredHeadingMarker,
        lexicalHeadingMarker,
    } = {},
) {
    // A note's generated sections follow its own text, joined exactly as the
    // pass that answered their fences joined them.
    const authored = String(markdown ?? "");
    const lines = String(appendGeneratedSections(authored, sqlTables?.generated)).split("\n");
    const sectionsStart =
        sqlTables?.generated ? authored.replace(/\s+$/, "").split("\n").length + 1 : -1;
    let generatedFrom;
    const out = [];
    const lineMap = [];
    const errors = [];
    const unsafe = [];
    const warnings = [];
    let sqlOrdinal = 0;
    let pageListOrdinal = 0;
    const emit = (value, line, generated = false) => {
        out.push(value);
        lineMap.push({ line, generated });
    };
    /** Record a directive without prepared output, keeping its source when asked. */
    const withhold = (block, line, entry) => {
        unsafe.push(entry);
        if (keepUnprepared) block.forEach((value, offset) => emit(value, line + offset));
    };
    for (let i = 0; i < lines.length; i++) {
        if (i === sectionsStart) generatedFrom = out.length;
        const opening = FENCE_LINE.exec(lines[i]);
        if (!opening) {
            emit(lines[i], i);
            continue;
        }
        const [, indent, marker, info] = opening;
        const closer = new RegExp(`^[ \\t]*${marker[0]}{${marker.length},}[ \\t]*$`);
        let close = i + 1;
        while (close < lines.length && !closer.test(lines[close])) close++;
        const block = lines.slice(i, Math.min(close + 1, lines.length));
        const language = info.trim().split(/\s+/)[0]?.toLowerCase();
        if (language === "dataview") {
            errors.push({
                source,
                directive: block.join("\n"),
                reason: "this table query language is unsupported; use a SQL fence",
                rule: "content.table-language-unsupported",
                line: i,
                column: indent.length + 1,
            });
            withhold(block, i, { source, line: i, column: indent.length + 1 });
            i = close;
            continue;
        }
        if (language === PAGE_LIST_LANGUAGE) {
            // The ordinal is consumed whether or not the fence was closed, so
            // the two readings agree: `findPageListBlocks` records an unclosed
            // directive as a directive with a problem rather than skipping it.
            const prepared = pageLists?.[pageListOrdinal++];
            const failure =
                !prepared ? "page list was not prepared"
                : prepared.reason ? prepared.reason
                : prepared.pages === 0 && !prepared.allowEmpty ? prepared.empty
                : undefined;
            if (failure) {
                const problems =
                    prepared?.findings?.length ?
                        prepared.findings
                    :   [
                            {
                                message: failure,
                                ...(!prepared ? { rule: "content.page-list-unprepared" }
                                : prepared.rule ? { rule: prepared.rule }
                                : !prepared.reason && prepared.pages === 0 && !prepared.allowEmpty ?
                                    { rule: prepared.emptyRule ?? "page-list.empty" }
                                :   {}),
                            },
                        ];
                for (const problem of problems) {
                    const finding = {
                        source,
                        directive: block.join("\n"),
                        reason: problem.message,
                        ...(problem.rule ? { rule: problem.rule } : {}),
                        line: problem.line ?? prepared?.line ?? i,
                        column: problem.column ?? prepared?.column ?? indent.length + 1,
                    };
                    Object.defineProperty(finding, "code", { value: "page-list" });
                    errors.push(finding);
                }
                if (!prepared || prepared.reason) {
                    withhold(block, i, {
                        source,
                        line: i,
                        column: indent.length + 1,
                        kind: "page-list",
                    });
                    i = close;
                    continue;
                }
            }
            // A list the directive permitted to be empty leaves nothing
            // behind, rather than a blank line where a list would have been.
            if (prepared.markdown) {
                if (out.length && out.at(-1).trim()) emit("", i, true);
                for (const row of prepared.markdown.split("\n")) emit(`${indent}${row}`, i, true);
                if (close + 1 < lines.length && lines[close + 1].trim()) emit("", i, true);
            }
            i = close;
            continue;
        }
        if (language !== "sql") {
            block.forEach((value, offset) => emit(value, i + offset));
            i = close;
            continue;
        }
        const prepared = sqlTables?.[sqlOrdinal++];
        if (close < lines.length && prepared?.[SKIPPED_SQL] === true) {
            if (out.length && out.at(-1).trim()) emit("", i, true);
            emit(`${indent}${SKIPPED_SQL_PLACEHOLDER}`, i, true);
            if (close + 1 < lines.length && lines[close + 1].trim()) emit("", i, true);
            i = close;
            continue;
        }
        // A query the database refused is a warning, and the table is left
        // out: nothing half-built reaches the page.
        if (close < lines.length && prepared?.rule === "table.sql-query-failed") {
            errors.push({
                source,
                directive: block.join("\n"),
                reason: `SQL query failed, so the table is left out: ${prepared.reason}`,
                rule: "table.sql-query-failed",
                severity: "warning",
                line: prepared.line ?? i,
                column: prepared.column ?? indent.length + 1,
            });
            i = close;
            continue;
        }
        const failure =
            close >= lines.length ? "SQL content table has no closing fence"
            : !prepared ? "SQL content table was not prepared"
            : prepared.reason ? prepared.reason
            : prepared.rows === 0 && !prepared.allowEmpty ?
                prepared.stubsExcluded > 0 ?
                    `SQL query selects no notes; ${prepared.stubsExcluded} matching stubs are excluded by FROM notes. Use FROM entries or {allow-empty=true}`
                :   "SQL query selects no notes; use {allow-empty=true} if this is intended"
            : typeof prepared.markdown !== "string" ? "SQL content table was not prepared"
            : undefined;
        if (failure) {
            const problems =
                close < lines.length && prepared?.reason && prepared.findings?.length ?
                    prepared.findings
                :   [
                        {
                            message: failure,
                            ...(close >= lines.length ? { rule: "content.table-sql-fence-unclosed" }
                            : !prepared ? { rule: "content.table-sql-unprepared" }
                            : prepared.rule ? { rule: prepared.rule }
                            : !prepared.reason && prepared.rows === 0 && !prepared.allowEmpty ?
                                { rule: prepared.emptyRule ?? "table.sql-empty" }
                            : prepared.reason ? {}
                            : { rule: "content.table-sql-unprepared" }),
                        },
                    ];
            for (const problem of problems)
                errors.push({
                    source,
                    directive: block.join("\n"),
                    reason: problem.message,
                    ...(problem.rule ? { rule: problem.rule } : {}),
                    line: close >= lines.length ? i : (problem.line ?? prepared?.line ?? i),
                    column:
                        close >= lines.length ?
                            indent.length + 1
                        :   (problem.column ?? prepared?.column ?? indent.length + 1),
                });
            if (
                !prepared ||
                prepared.reason ||
                close >= lines.length ||
                typeof prepared.markdown !== "string"
            ) {
                withhold(block, i, { source, line: i, column: indent.length + 1 });
                i = close;
                continue;
            }
        }
        if (prepared.stubsExcluded > 0) {
            warnings.push({
                source,
                line: i,
                column: indent.length + 1,
                rule: "content.table-sql-stubs-excluded",
                reason: `this table selects FROM notes; ${prepared.stubsExcluded} matching stubs require FROM entries`,
            });
        }
        if (out.length && out.at(-1).trim()) emit("", i, true);
        for (const row of prepared.markdown.split("\n")) emit(`${indent}${row}`, i, true);
        if (close + 1 < lines.length && lines[close + 1].trim()) emit("", i, true);
        i = close;
    }
    const declared = insertDeclaredSections(out.join("\n"), sqlTables?.declared, {
        authored,
        lineMap,
        generatedFrom,
        syntax: sqlTables?.syntax,
        headingMarker: declaredHeadingMarker,
    });
    return {
        ...insertLexicalSections(declared.markdown, sqlTables?.lexical, {
            authored,
            lineMap: declared.lineMap,
            generatedFrom: declared.generatedFrom,
            syntax: sqlTables?.syntax,
            headingMarker: lexicalHeadingMarker,
        }),
        errors,
        unsafe,
        warnings,
    };
}
