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
 * Opt-in accounting of the SQL work one content build does.
 *
 * Three things are kept apart:
 *
 * - **Occurrences**: each place a query is asked for, counted before any answer
 *   cache is consulted. A fence written in five notes is five occurrences.
 * - **Executions**: each statement that actually reaches DuckDB, timed by wall
 *   clock. A query answered from a cache has an occurrence and no execution.
 * - **Loads** and **stub checks**: opening an audience's database, which loads
 *   every relation at once, and each request for a fence's stub comparison,
 *   which runs SQL only when the corpus holds a stub and the fence may read
 *   `notes`. A stub check that runs SQL is also an execution.
 *
 * A recorder wraps one audience's database. Callers name the occurrence the
 * next statements serve with `locate(kind, file, line, column, text)`; a
 * `locate` without `text` names a location whose every statement is its own
 * occurrence, for queries no cache stands in front of. Without a recorder no
 * wrapper exists and `db.locate?.(…)` evaluates nothing, so a build that does
 * not ask for the report does no extra work. Timings reach only the report,
 * never a compiled output.
 *
 * @module engine/sql-timings
 */

import { formatLocator } from "./diagnostics.mjs";

/**
 * What a query answers.
 *
 * - `sql-block`: an authored `sql` fence.
 * - `event-view`: a generated event view's fence.
 * - `event-view-shape`: reading the relation types the event views depend on.
 * - `event-view-owners`: one corpus-wide query naming the notes a view has rows for.
 * - `event-view-count`: one note's row count for a view with no owner query.
 * - `event-view-rows`: one query answering many notes' generated fences of a view.
 * - `stubs-excluded`: an authored fence asked again over the stub-inclusive relation.
 * - `inline-sql`: an inline scalar expression.
 * - `labels`: the note names a dictionary or glossary prints.
 * - `other`: any query asked without a location.
 *
 * @typedef {"sql-block"|"event-view"|"event-view-shape"|"event-view-owners"|"event-view-count"|"event-view-rows"|"stubs-excluded"|"inline-sql"|"labels"|"other"} SqlTimingKind
 */

/**
 * Where a query is asked, and what it answers.
 *
 * @typedef {object} SqlSite
 * @property {"all"|"public"} audience - The preparation's audience.
 * @property {string} file - The note the query answers, or the content root for a corpus-wide query.
 * @property {boolean} note - Whether `file` is a note.
 * @property {number} line - 1-based file line.
 * @property {number} column - 1-based file column.
 * @property {SqlTimingKind} kind - What the query answers.
 * @property {string} text - The query text.
 */

/** @typedef {SqlSite & {elapsed: number}} SqlExecution */
/** @typedef {SqlExecution & {ran: boolean}} SqlStubCheck */
/** @typedef {{audience: "all"|"public", file: string, elapsed: number}} SqlLoad */

/**
 * @typedef {object} SqlTimingsRecord
 * @property {SqlLoad[]} loads - Database openings.
 * @property {SqlSite[]} occurrences - Each query asked for, before any cache.
 * @property {SqlExecution[]} executions - Each statement DuckDB ran.
 * @property {SqlStubCheck[]} stubChecks - Each stub comparison requested.
 */

/** How many of the slowest executions and query texts the report lists. */
export const SLOWEST_QUERIES = 40;
/** How many notes the per-note totals list. */
export const SLOWEST_NOTES = 20;
/** How many characters of a query the report shows. */
export const QUERY_TEXT_WIDTH = 80;

/**
 * Whether a build asked for the SQL timing report.
 *
 * @param {{sqlTimings?: boolean, sqlTimingsFile?: string}} argv - Parsed options.
 * @param {NodeJS.ProcessEnv} [env] - The environment read for `PACKAGE_BUILD_SQL_TIMINGS`.
 * @returns {boolean} True for `--sql-timings`, `--sql-timings-file` or `PACKAGE_BUILD_SQL_TIMINGS=1`.
 */
export function sqlTimingsRequested(argv, env = process.env) {
    return (
        argv.sqlTimings === true ||
        (typeof argv.sqlTimingsFile === "string" && argv.sqlTimingsFile !== "") ||
        env.PACKAGE_BUILD_SQL_TIMINGS === "1"
    );
}

/**
 * A recorder for one invocation's SQL preparations.
 *
 * @returns {SqlTimingsRecord & {wrap: (db: object, audience: "all"|"public", context: {root: string, lineOf?: (file: string) => number}) => object, open: <T>(audience: "all"|"public", root: string, work: () => Promise<T>) => Promise<T>}}
 */
export function createSqlTimings() {
    /** @type {SqlTimingsRecord} */
    const record = { loads: [], occurrences: [], executions: [], stubChecks: [] };
    return {
        ...record,
        /**
         * Time loading an audience's database.
         * @template T
         * @param {"all"|"public"} audience
         * @param {string} root - The content root the load is reported at.
         * @param {() => Promise<T>} work
         * @returns {Promise<T>}
         */
        async open(audience, root, work) {
            const started = performance.now();
            try {
                return await work();
            } finally {
                record.loads.push({ audience, file: root, elapsed: performance.now() - started });
            }
        },
        /**
         * Wrap one audience's database so each statement it runs is timed.
         * @param {object} db - From `openNotesDatabase`.
         * @param {"all"|"public"} audience
         * @param {{root: string, lineOf?: (file: string) => number}} context - The
         *   content root, located at for corpus-wide queries, and each note's
         *   1-based body line.
         * @returns {object} The database with timed `query` and `stubsExcluded`
         *   and a `locate` naming the occurrence the next statements serve.
         */
        wrap(db, audience, { root, lineOf = () => 1 }) {
            let at = { kind: "other", file: root, note: false, line: 1, column: 1 };
            // Whether the current location's occurrence is already counted; a
            // location without a cache counts each statement as one.
            let counted = false;
            return {
                ...db,
                /**
                 * Name the occurrence the next statements serve.
                 * @param {SqlTimingKind} kind
                 * @param {string} [file] - The note; absent, the query reads the corpus.
                 * @param {number} [bodyLine] - 0-based line within the note's body;
                 *   absent, the note's first line.
                 * @param {number} [column] - 1-based column.
                 * @param {string} [text] - The query asked for, before any cache;
                 *   absent, each statement is its own occurrence.
                 */
                locate(kind, file, bodyLine, column, text) {
                    at =
                        file === undefined ?
                            { kind, file: root, note: false, line: 1, column: 1 }
                        :   {
                                kind,
                                file,
                                note: true,
                                line: bodyLine === undefined ? 1 : lineOf(file) + bodyLine,
                                column: bodyLine === undefined ? 1 : (column ?? 1),
                            };
                    counted = text !== undefined;
                    if (counted) record.occurrences.push({ audience, ...at, text: String(text) });
                },
                async query(sql) {
                    const site = { audience, ...at, text: String(sql ?? "") };
                    if (!counted) record.occurrences.push(site);
                    const started = performance.now();
                    try {
                        return await db.query(sql);
                    } finally {
                        record.executions.push({ ...site, elapsed: performance.now() - started });
                    }
                },
                stubsExcluded:
                    db.stubsExcluded &&
                    (async (sql, rows) => {
                        const site = {
                            audience,
                            ...at,
                            kind: "stubs-excluded",
                            text: String(sql ?? ""),
                        };
                        const ranSql = db.stubCheckRuns?.(sql) === true;
                        const started = performance.now();
                        try {
                            return await db.stubsExcluded(sql, rows);
                        } finally {
                            const elapsed = performance.now() - started;
                            record.stubChecks.push({ ...site, elapsed, ran: ranSql });
                            if (ranSql) record.executions.push({ ...site, elapsed });
                        }
                    }),
            };
        },
    };
}

/**
 * Code-unit order, independent of locale.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareText(a, b) {
    return (
        a < b ? -1
        : a > b ? 1
        : 0
    );
}

/**
 * Order executions slowest first; ties by file, line, column, kind, audience and text.
 * @param {SqlExecution} a
 * @param {SqlExecution} b
 * @returns {number}
 */
function slowestFirst(a, b) {
    return (
        b.elapsed - a.elapsed ||
        compareText(a.file, b.file) ||
        a.line - b.line ||
        a.column - b.column ||
        compareText(a.kind, b.kind) ||
        compareText(a.audience, b.audience) ||
        compareText(a.text, b.text)
    );
}

/**
 * A query's text on one line, cut to {@link QUERY_TEXT_WIDTH} characters.
 * @param {string} text
 * @returns {string}
 */
export function queryExcerpt(text) {
    return String(text).replace(/\s+/g, " ").trim().slice(0, QUERY_TEXT_WIDTH);
}

/**
 * Milliseconds as the report prints them.
 * @param {number} ms
 * @returns {string}
 */
const millis = (ms) => `${ms.toFixed(1)} ms`;

/** @param {Array<{elapsed: number}>} list @returns {number} */
const sum = (list) => list.reduce((total, entry) => total + entry.elapsed, 0);

/**
 * Executions and occurrences grouped by a key, slowest first; ties by more
 * executions, then key.
 * @param {SqlSite[]} occurrences
 * @param {SqlExecution[]} executions
 * @param {(site: SqlSite) => string} keyOf
 * @returns {Array<{key: string, elapsed: number, executions: number, occurrences: number}>}
 */
function totalsBy(occurrences, executions, keyOf) {
    const totals = new Map();
    const total = (site) => {
        const key = keyOf(site);
        if (!totals.has(key)) totals.set(key, { key, elapsed: 0, executions: 0, occurrences: 0 });
        return totals.get(key);
    };
    for (const site of occurrences) total(site).occurrences += 1;
    for (const execution of executions) {
        const entry = total(execution);
        entry.executions += 1;
        entry.elapsed += execution.elapsed;
    }
    return [...totals.values()].sort(
        (a, b) => b.elapsed - a.elapsed || b.executions - a.executions || compareText(a.key, b.key),
    );
}

/**
 * One totals line.
 * @param {{key: string, elapsed: number, executions: number, occurrences: number}} total
 * @param {string} label - What the key is shown as.
 * @returns {string}
 */
const totalLine = (total, label) =>
    `${millis(total.elapsed)} ${total.executions} executions ${total.occurrences} occurrences ${label}`;

/**
 * The summary of one audience, or of all.
 * @param {SqlTimingsRecord} record
 * @returns {string}
 */
function summary({ loads, occurrences, executions, stubChecks }) {
    const ran = stubChecks.filter((check) => check.ran).length;
    return (
        `${occurrences.length} occurrences, ` +
        `${new Set(occurrences.map((site) => site.text)).size} distinct texts; ` +
        `${executions.length} SQL executions ${millis(sum(executions))}; ` +
        `${loads.length} loads ${millis(sum(loads))}; ` +
        `${stubChecks.length} stub checks, ${ran} ran SQL, ${millis(sum(stubChecks))}`
    );
}

/**
 * The SQL timing report.
 *
 * Sections, in order: a summary per audience and overall (occurrences,
 * distinct query texts, SQL executions and their time, database loads, stub
 * checks attempted and how many ran SQL, and the audience's stage time where
 * given); the slowest {@link SLOWEST_QUERIES} executions as `<elapsed ms>
 * <audience> <file>:<line>:<column> <kind> <query excerpt>`; the slowest
 * query texts of each kind, each with its executions and occurrences; the
 * {@link SLOWEST_NOTES} notes with the most execution time; the totals by
 * kind; and each database load. Paths are shown as diagnostics show them.
 *
 * @param {SqlTimingsRecord} record - From {@link createSqlTimings}.
 * @param {object} [options]
 * @param {Record<string, number>} [options.stages] - Exclusive stage
 *   milliseconds, of which `sql:all` and `sql:public` are reported.
 * @returns {string} The report, ending in a newline.
 */
export function formatSqlTimingsReport(record, { stages = {} } = {}) {
    const { loads, occurrences, executions, stubChecks } = record;
    const lines = ["SQL timings"];
    for (const audience of ["all", "public"]) {
        const own = (list) => list.filter((entry) => entry.audience === audience);
        const stage = stages[`sql:${audience}`];
        lines.push(
            `audience ${audience}: ${summary({
                loads: own(loads),
                occurrences: own(occurrences),
                executions: own(executions),
                stubChecks: own(stubChecks),
            })}` + (Number.isFinite(stage) ? `; stage sql:${audience} ${millis(stage)}` : ""),
        );
    }
    lines.push(`total: ${summary(record)}`);
    lines.push("", `slowest ${SLOWEST_QUERIES} SQL executions:`);
    for (const entry of [...executions].sort(slowestFirst).slice(0, SLOWEST_QUERIES))
        lines.push(
            [
                millis(entry.elapsed),
                entry.audience,
                formatLocator(entry),
                entry.kind,
                queryExcerpt(entry.text),
            ]
                .filter(Boolean)
                .join(" "),
        );
    lines.push("", `slowest ${SLOWEST_QUERIES} query texts:`);
    // Keyed by kind as well: a stub check repeats its fence's text.
    for (const total of totalsBy(
        occurrences,
        executions,
        (site) => `${site.kind}\u0000${site.text}`,
    ).slice(0, SLOWEST_QUERIES)) {
        const [kind, text] = total.key.split("\u0000");
        lines.push(totalLine(total, `${kind} ${queryExcerpt(text)}`));
    }
    lines.push("", `slowest ${SLOWEST_NOTES} notes:`);
    for (const total of totalsBy(
        occurrences.filter((site) => site.note),
        executions.filter((site) => site.note),
        (site) => formatLocator({ file: site.file }),
    ).slice(0, SLOWEST_NOTES))
        lines.push(totalLine(total, total.key));
    lines.push("", "by kind:");
    for (const total of totalsBy(occurrences, executions, (site) => site.kind))
        lines.push(totalLine(total, total.key));
    lines.push("", "loads:");
    for (const load of [...loads].sort(
        (a, b) => b.elapsed - a.elapsed || compareText(a.audience, b.audience),
    ))
        lines.push(
            `${millis(load.elapsed)} ${load.audience} ${formatLocator({ file: load.file })}`,
        );
    return `${lines.join("\n")}\n`;
}
