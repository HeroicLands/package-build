/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The SQL timing report is opt-in and changes no output.** A content build
 * asked for it counts and times its SQL work and writes the report to a file of
 * its own; every compiled file and every diagnostic is the same as a build that
 * was not asked. Occurrences are counted before any answer is reused, SQL
 * executions only when DuckDB runs a statement, and database loads and stub
 * checks apart from both.
 */

import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ClassicLevel } from "classic-level";
import YAML from "yaml";
import { configFromData } from "../engine/pack-config.mjs";
import {
    mayReadNotes,
    openNotesDatabase,
    prepareInlineSqlExpressions,
    prepareSqlTables,
} from "../engine/sql-tables.mjs";
import {
    QUERY_TEXT_WIDTH,
    SLOWEST_NOTES,
    SLOWEST_QUERIES,
    createSqlTimings,
    formatSqlTimingsReport,
    queryExcerpt,
    sqlTimingsRequested,
} from "../engine/sql-timings.mjs";
import { fixture, note, outputBytes, write } from "./content-session-fixture.js";
import { subprocessTimeout } from "./subprocess-timeout.js";

const packageRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cli = path.join(packageRoot, "bin/package-build.mjs");
const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function site(over: Record<string, unknown>): any {
    return {
        audience: "all",
        file: "/n/A.md",
        note: true,
        line: 3,
        column: 1,
        kind: "sql-block",
        text: "SELECT 1",
        ...over,
    };
}

describe("the report formatter", () => {
    it("separates occurrences, executions, loads and stub checks, ordered and grouped", () => {
        const report = formatSqlTimingsReport(
            {
                loads: [{ audience: "all", file: "/c", elapsed: 2 }],
                occurrences: [
                    site({}),
                    site({ file: "/n/B.md", line: 9 }),
                    site({ kind: "stubs-excluded" }),
                    site({ audience: "public" }),
                ],
                executions: [site({ elapsed: 5 }), site({ audience: "public", elapsed: 4 })],
                stubChecks: [site({ kind: "stubs-excluded", elapsed: 0.25, ran: false })],
            },
            { stages: { "sql:all": 40, other: 99 } },
        );
        expect(report).toBe(
            [
                "SQL timings",
                "audience all: 3 occurrences, 1 distinct texts; 1 SQL executions 5.0 ms; 1 loads 2.0 ms; 1 stub checks, 0 ran SQL, 0.3 ms; stage sql:all 40.0 ms",
                "audience public: 1 occurrences, 1 distinct texts; 1 SQL executions 4.0 ms; 0 loads 0.0 ms; 0 stub checks, 0 ran SQL, 0.0 ms",
                "total: 4 occurrences, 1 distinct texts; 2 SQL executions 9.0 ms; 1 loads 2.0 ms; 1 stub checks, 0 ran SQL, 0.3 ms",
                "",
                `slowest ${SLOWEST_QUERIES} SQL executions:`,
                "5.0 ms all /n/A.md:3:1 sql-block SELECT 1",
                "4.0 ms public /n/A.md:3:1 sql-block SELECT 1",
                "",
                `slowest ${SLOWEST_QUERIES} query texts:`,
                "9.0 ms 2 executions 3 occurrences sql-block SELECT 1",
                "0.0 ms 0 executions 1 occurrences stubs-excluded SELECT 1",
                "",
                `slowest ${SLOWEST_NOTES} notes:`,
                "9.0 ms 2 executions 3 occurrences /n/A.md",
                "0.0 ms 0 executions 1 occurrences /n/B.md",
                "",
                "by kind:",
                "9.0 ms 2 executions 3 occurrences sql-block",
                "0.0 ms 0 executions 1 occurrences stubs-excluded",
                "",
                "loads:",
                "2.0 ms all /c",
                "",
            ].join("\n"),
        );
    });

    it("orders executions by elapsed, then file and line, and lists at most the limits", () => {
        const executions = Array.from({ length: SLOWEST_QUERIES + 10 }, (_, n) =>
            site({
                elapsed: n % 2 ? 1 : n,
                file: `/n/N${String(n).padStart(3, "0")}.md`,
                text: `SELECT ${n}`,
            }),
        );
        const lines = formatSqlTimingsReport({
            loads: [],
            occurrences: executions,
            executions,
            stubChecks: [],
        }).split("\n");
        const slowest = lines.indexOf(`slowest ${SLOWEST_QUERIES} SQL executions:`);
        const texts = lines.indexOf(`slowest ${SLOWEST_QUERIES} query texts:`);
        const notes = lines.indexOf(`slowest ${SLOWEST_NOTES} notes:`);
        expect(texts - slowest - 2).toBe(SLOWEST_QUERIES);
        expect(notes - texts - 2).toBe(SLOWEST_QUERIES);
        expect(lines.indexOf("by kind:") - notes - 2).toBe(SLOWEST_NOTES);
        expect(lines[slowest + 1]).toBe("48.0 ms all /n/N048.md:3:1 sql-block SELECT 48");
        // Equal times fall back to file order.
        const ones = lines
            .slice(slowest + 1, texts - 1)
            .filter((line) => line.startsWith("1.0 ms"));
        expect(ones).toEqual([...ones].sort());
    });

    it("collapses whitespace and cuts a query's text", () => {
        expect(queryExcerpt(`  SELECT\n\n  ${"x".repeat(200)}`)).toBe(
            `SELECT ${"x".repeat(QUERY_TEXT_WIDTH - 7)}`,
        );
    });
});

describe("the switch", () => {
    it("is the option, the file option or the environment variable", () => {
        expect(sqlTimingsRequested({}, {})).toBe(false);
        expect(sqlTimingsRequested({ sqlTimings: false }, { PACKAGE_BUILD_SQL_TIMINGS: "0" })).toBe(
            false,
        );
        expect(sqlTimingsRequested({ sqlTimings: true }, {})).toBe(true);
        expect(sqlTimingsRequested({ sqlTimingsFile: "build/t.txt" }, {})).toBe(true);
        expect(sqlTimingsRequested({}, { PACKAGE_BUILD_SQL_TIMINGS: "1" })).toBe(true);
    });
});

describe("the recorder", () => {
    const fake = (hasStubs: boolean) => ({
        addressContext: { package: "demo" },
        stubCheckRuns: () => hasStubs,
        query: async (sql: string) => ({ columnNames: [], rows: [sql] }),
        stubsExcluded: async () => 2,
    });
    const kinds = (list: Array<{ kind: string }>) => list.map((entry) => entry.kind);

    it("counts an occurrence per locate with a text and an execution per statement", async () => {
        const recorder = createSqlTimings();
        const db: any = recorder.wrap(fake(true), "public", { root: "/c", lineOf: () => 5 });
        expect(db.addressContext).toEqual({ package: "demo" });
        expect(await db.query("SELECT 0")).toEqual({ columnNames: [], rows: ["SELECT 0"] });
        db.locate("sql-block", "/c/A.md", 3, 4, "SELECT 1");
        await db.query("SELECT 1");
        db.locate("stubs-excluded", "/c/A.md", 3, 4, "SELECT 1");
        expect(await db.stubsExcluded("SELECT 1", 0)).toBe(2);
        // A cached answer: an occurrence and no statement.
        db.locate("sql-block", "/c/B.md", 0, 1, "SELECT 1");
        // No cache: each statement is its own occurrence.
        db.locate("labels");
        await db.query("SELECT 2");
        await db.query("SELECT 3");
        expect(kinds(recorder.occurrences)).toEqual([
            "other",
            "sql-block",
            "stubs-excluded",
            "sql-block",
            "labels",
            "labels",
        ]);
        expect(kinds(recorder.executions)).toEqual([
            "other",
            "sql-block",
            "stubs-excluded",
            "labels",
            "labels",
        ]);
        expect(recorder.stubChecks.map(({ kind, ran }) => ({ kind, ran }))).toEqual([
            { kind: "stubs-excluded", ran: true },
        ]);
        const { elapsed, ...first } = recorder.executions[1];
        expect(elapsed).toBeGreaterThanOrEqual(0);
        expect(first).toEqual({
            audience: "public",
            file: "/c/A.md",
            note: true,
            line: 8,
            column: 4,
            kind: "sql-block",
            text: "SELECT 1",
        });
        expect(recorder.occurrences[3]).toMatchObject({ file: "/c/B.md", line: 5, column: 1 });
        expect(recorder.occurrences[4]).toMatchObject({
            file: "/c",
            note: false,
            text: "SELECT 2",
        });
    });

    it("records a stub check that runs no SQL as an attempt only", async () => {
        const recorder = createSqlTimings();
        const db: any = recorder.wrap(fake(false), "all", { root: "/c" });
        db.locate("stubs-excluded", "/c/A.md", 0, 1, "SELECT 1");
        await db.stubsExcluded("SELECT 1", 0);
        expect(recorder.stubChecks.map(({ ran }) => ran)).toEqual([false]);
        expect(recorder.executions).toEqual([]);
        expect(recorder.occurrences).toHaveLength(1);
    });

    it("records a database load apart from executions", async () => {
        const recorder = createSqlTimings();
        expect(await recorder.open("all", "/c", async () => "db")).toBe("db");
        expect(recorder.loads.map(({ audience, file }) => ({ audience, file }))).toEqual([
            { audience: "all", file: "/c" },
        ]);
        expect(recorder.executions).toEqual([]);
        expect(formatSqlTimingsReport(recorder)).toContain("0 SQL executions 0.0 ms; 1 loads ");
    });
});

describe("a preparation", () => {
    const FENCE = "SELECT shortcode FROM notes";
    const full = (shortcode: string) => ({
        type: "lore",
        shortcode,
        package: "demo",
        address: `demo-note-lore-${shortcode}`,
        name: { full: shortcode },
    });
    const stub = {
        type: "lore",
        shortcode: "stub",
        package: "demo",
        address: null,
        name: { full: "Stub" },
    };
    // Three notes write the same fence; the first also asks it inline.
    const sources = () =>
        Array.from({ length: 3 }, (_, i) => ({
            source: `${i}.md`,
            markdown:
                (i === 0 ? `Shortcode {{sql "${FENCE}"}}.\n\n` : "") +
                `\`\`\`sql\n${FENCE}\n\`\`\``,
            frontmatter: {},
        }));
    const timed = async (records: object[]) => {
        const recorder = createSqlTimings();
        const opened = await openNotesDatabase(records);
        try {
            const db = recorder.wrap(opened, "all", { root: "/c" });
            await prepareSqlTables(db, sources());
            await prepareInlineSqlExpressions(db, sources());
        } finally {
            await opened.close();
        }
        return recorder;
    };
    const count = (list: Array<{ kind: string; text: string }>, kind: string) =>
        list.filter((entry) => entry.kind === kind && entry.text === FENCE).length;

    it("counts repeated fences before the cache and runs each text once per kind", async () => {
        const recorder = await timed([full("one"), stub]);
        expect(count(recorder.occurrences, "sql-block")).toBe(3);
        expect(count(recorder.executions, "sql-block")).toBe(1);
        expect(count(recorder.occurrences, "stubs-excluded")).toBe(3);
        expect(count(recorder.executions, "stubs-excluded")).toBe(1);
        // Inline expressions keep their own cache, so the text runs again.
        expect(count(recorder.occurrences, "inline-sql")).toBe(1);
        expect(count(recorder.executions, "inline-sql")).toBe(1);
        expect(recorder.stubChecks.map(({ ran }) => ran)).toEqual([true]);
        const report = formatSqlTimingsReport(recorder);
        expect(report).toContain("1 stub checks, 1 ran SQL");
        expect(report).toMatch(
            /^\d+\.\d ms 1 executions 3 occurrences sql-block SELECT shortcode FROM notes$/m,
        );
        expect(report).toMatch(
            /^\d+\.\d ms 1 executions 1 occurrences inline-sql SELECT shortcode FROM notes$/m,
        );
        expect(report).toMatch(/^\d+\.\d ms 1 executions 3 occurrences stubs-excluded$/m);
        expect(report).toMatch(/^total: 7 occurrences, 1 distinct texts; 3 SQL executions /m);
    });

    it("runs no stub-check SQL over a corpus without stubs", async () => {
        const recorder = await timed([full("one")]);
        expect(count(recorder.occurrences, "stubs-excluded")).toBe(3);
        expect(count(recorder.executions, "stubs-excluded")).toBe(0);
        expect(recorder.stubChecks.map(({ ran }) => ran)).toEqual([false]);
        const report = formatSqlTimingsReport(recorder);
        expect(report).toContain("1 stub checks, 0 ran SQL");
        expect(report).toMatch(/^0\.0 ms 0 executions 3 occurrences stubs-excluded$/m);
        expect(report).toMatch(/^total: 7 occurrences, 1 distinct texts; 2 SQL executions /m);
    });

    it.each([
        "SELECT shortcode FROM entries WHERE address IS NOT NULL",
        "SELECT shortcode FROM entries WHERE type = 'lore' AND address IS NOT NULL",
    ])(
        "runs no stub-check SQL for the static fence %s, whose text cannot name notes",
        async (fence) => {
            const recorder = createSqlTimings();
            const opened = await openNotesDatabase([full("one"), stub]);
            try {
                const db = recorder.wrap(opened, "all", { root: "/c" });
                const prepared = await prepareSqlTables(db, [
                    {
                        source: "a.md",
                        markdown: `\`\`\`sql\n${fence}\n\`\`\``,
                        frontmatter: {},
                    },
                ]);
                expect(prepared.get("a.md")?.[0]).toMatchObject({ rows: 1, stubsExcluded: 0 });
            } finally {
                await opened.close();
            }
            expect(recorder.stubChecks.map(({ ran }) => ran)).toEqual([false]);
            expect(recorder.executions.map(({ kind }) => kind)).toEqual(["sql-block"]);
        },
    );

    it.each([
        "SELECT shortcode FROM query_table('no' || 'tes')",
        "SELECT shortcode FROM query_table('no'\n'tes')",
        "SELECT shortcode FROM query_table('no'\n-- the rest of the name\n'tes')",
        // A literal relation is looked up in the catalog first, and SQL joins
        // literals that only whitespace and comments separate, so these read
        // `notes` with no function the word list names.
        "SELECT shortcode FROM 'no'\n'tes'",
        "SELECT shortcode FROM 'no'\n-- the rest of the name\n'tes'",
    ])("runs the stub check for the fence %j, which names notes at run time", async (fence) => {
        const recorder = createSqlTimings();
        const opened = await openNotesDatabase([full("one"), stub]);
        try {
            const db = recorder.wrap(opened, "all", { root: "/c" });
            const prepared = await prepareSqlTables(db, [
                {
                    source: "a.md",
                    markdown: `\`\`\`sql\n${fence}\n\`\`\``,
                    frontmatter: {},
                },
            ]);
            expect(prepared.get("a.md")?.[0]).toMatchObject({ rows: 1, stubsExcluded: 1 });
        } finally {
            await opened.close();
        }
        expect(recorder.stubChecks.map(({ ran }) => ran)).toEqual([true]);
        expect(recorder.executions.map(({ kind }) => kind)).toEqual([
            "sql-block",
            "stubs-excluded",
        ]);
    });

    it("runs the stub check for a fence that spells notes with an escaped literal", async () => {
        const recorder = createSqlTimings();
        const opened = await openNotesDatabase([full("one"), stub]);
        try {
            const db = recorder.wrap(opened, "all", { root: "/c" });
            const prepared = await prepareSqlTables(db, [
                {
                    source: "a.md",
                    markdown: "```sql\nSELECT shortcode FROM query_table(E'no\\x74es')\n```",
                    frontmatter: {},
                },
            ]);
            expect(prepared.get("a.md")?.[0]).toMatchObject({ rows: 1, stubsExcluded: 1 });
        } finally {
            await opened.close();
        }
        expect(recorder.stubChecks.map(({ ran }) => ran)).toEqual([true]);
        expect(recorder.executions.map(({ kind }) => kind)).toEqual([
            "sql-block",
            "stubs-excluded",
        ]);
    });

    it("treats only demonstrably static text as unable to read notes", () => {
        for (const sql of [
            "SELECT word FROM words",
            "SELECT shortcode FROM entries WHERE address IS NOT NULL",
            'SELECT "word" AS word_1 FROM "words"',
            "SELECT word FROM words WHERE lang = 'tsn' AND word <> 'x'",
            "SELECT w.word FROM words w WHERE w.word IN (SELECT word FROM affixes) AND w.lang = 'a'",
        ])
            expect(mayReadNotes(sql), sql).toBe(false);
        for (const sql of [
            "SELECT shortcode FROM notes",
            'SELECT shortcode FROM "NOTES"',
            "SELECT shortcode FROM query_table('no' || 'tes')",
            "SELECT * FROM query('SELECT shortcode FROM ' || 'no' || 'tes')",
            "SELECT * FROM query_table(concat('no', 'tes'))",
            "SELECT * FROM query_table(getvariable('t'))",
            "SELECT * FROM query_table(format('{}{}', 'no', 'tes'))",
            "SELECT * FROM read_json_auto('x.jsonl')",
            "SELECT * FROM duckdb_tables()",
            "SELECT * FROM information_schema.tables",
            "SELECT * FROM words WHERE word = $1",
            "SET search_path = 'x'; SELECT * FROM words",
            'SELECT shortcode FROM U&"no\\0074es"',
            'SELECT shortcode FROM u & "no\\0074es"',
            "SELECT shortcode FROM U&\"no!0074es\" UESCAPE '!'",
            "SELECT * FROM query_table(E'no\\x74es')",
            'SELECT "word count" FROM words',
            "SELECT shortcode FROM nōtes",
            "SELECT shortcode FROM 'no'\n'tes'",
            "SELECT shortcode FROM 'no' /* split */ 'tes'",
            "SELECT shortcode FROM 'no'\n-- the rest of the name\n'tes'",
            "SELECT shortcode FROM 'notes'",
            "SELECT shortcode FROM 'entries.jsonl'",
            "SELECT shortcode FROM words, 'x.csv'",
            "SELECT shortcode FROM words JOIN 'x.csv' USING (word)",
            "SELECT shortcode FROM unnest(['a']) AS t(shortcode)",
            "SELECT shortcode FROM (SELECT * FROM 'x.csv') WHERE true",
            "SELECT word FROM words WHERE word = 'it''s'",
            "SELECT word FROM words WHERE word = 'open",
            "SELECT 'no' 'tes' AS word FROM words",
            "TABLE words",
        ])
            expect(mayReadNotes(sql), sql).toBe(true);
    });

    it("prepares the same results with and without the recorder", async () => {
        const opened = await openNotesDatabase([full("one"), stub]);
        try {
            const plain = await prepareSqlTables(opened, sources());
            const wrapped = await prepareSqlTables(
                createSqlTimings().wrap(opened, "all", { root: "/c" }),
                sources(),
            );
            expect([...wrapped]).toEqual([...plain]);
        } finally {
            await opened.close();
        }
    });
});

function buildRepo() {
    const input = fixture();
    roots.push(input.root);
    const data = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
    data.packageBuild = { assets: [{ from: "build/calendars", to: "calendars" }] };
    write(input.configFile, YAML.stringify(data));
    input.config = configFromData(data, input.configFile);
    for (const [name, fm] of Object.entries({
        World: {
            type: "place",
            subType: "world",
            shortcode: "world",
            name: { full: "World" },
            data: {
                year: { days: 365, hoursPerDay: 24, minutesPerHour: 60, secondsPerMinute: 60 },
            },
        },
        Calendar: {
            type: "lore",
            subType: "calendar",
            shortcode: "calendar",
            name: { full: "Calendar" },
            data: {
                epoch: "720.1",
                months: [{ name: "Year", days: 365 }],
                eras: [
                    { shortcode: "before", name: "Before", start: null },
                    { shortcode: "present", name: "Present", start: 1 },
                ],
            },
        },
    })) {
        const file = path.join(input.config.paths.content, `${name}.md`);
        const raw = note(fm);
        write(file, raw);
        input.files.set(file, raw);
    }
    return input;
}

function build(root: string, configFile: string, args: string[], env: Record<string, string>) {
    const result = spawnSync(
        process.execPath,
        [cli, "content", "build", "--calendaria-version", "1.4.2", ...args],
        {
            cwd: root,
            env: {
                ...process.env,
                PACKAGE_BUILD_SQL_TIMINGS: "",
                ...env,
                PACKAGE_BUILD_CONFIG: configFile,
            },
            encoding: "utf8",
        },
    );
    return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

async function outputs(input: ReturnType<typeof buildRepo>) {
    // A compiled pack's LevelDB files vary between runs; its records do not.
    const native: Record<string, unknown> = {};
    for (const pack of input.config.packDirectories) {
        const db = new ClassicLevel(path.join(input.config.paths.stage, pack), {
            valueEncoding: "json",
        });
        try {
            native[pack] = await db.iterator().all();
        } finally {
            await db.close();
        }
    }
    return {
        index: outputBytes(input.config.paths.contentIndex),
        packs: outputBytes(input.config.paths.packJson),
        calendars: outputBytes(path.join(input.root, "build/calendars")),
        stagedCalendars: outputBytes(path.join(input.root, "build/stage/calendars")),
        native,
    };
}

const located = (text: string) =>
    text.split("\n").filter((line) => /: (?:warning|error): /.test(line));

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("a content build", () => {
    it(
        "compiles the same files with the report on and off, and the report lists the fence",
        async () => {
            const input = buildRepo();
            const off = build(input.root, input.configFile, [], {});
            expect(off.status, off.stdout + off.stderr).toBe(0);
            expect(off.stderr).not.toContain("SQL timings");
            const expected = await outputs(input);

            const reportFile = path.join(input.root, "build", "reports", "sql-timings.txt");
            // An earlier report is replaced by a fresh file, not written over.
            write(reportFile, "an earlier report\n");
            const earlier = fs.statSync(reportFile).ino;
            const on = build(input.root, input.configFile, ["--sql-timings-file", reportFile], {});
            expect(on.status, on.stdout + on.stderr).toBe(0);
            expect(fs.statSync(reportFile).ino).not.toBe(earlier);
            expect(
                fs.readdirSync(path.dirname(reportFile)).filter((name) => name.endsWith(".tmp")),
            ).toEqual([]);
            expect(await outputs(input)).toEqual(expected);
            expect(located(on.stderr)).toEqual(located(off.stderr));
            expect(on.stderr).not.toContain("SQL timings");

            const report = fs.readFileSync(reportFile, "utf8");
            const fenced = [...input.files.keys()].find((file) => file.endsWith("Note0.md"))!;
            const raw = input.files.get(fenced)!;
            const line = raw.slice(0, raw.indexOf("```sql")).split("\n").length;
            const shown = path.relative(input.root, fenced);
            for (const audience of ["all", "public"]) {
                expect(report).toMatch(
                    new RegExp(`^audience ${audience}: [1-9]\\d* occurrences, `, "m"),
                );
                expect(report).toMatch(
                    new RegExp(
                        `^\\d+\\.\\d ms ${audience} ${escaped(`${shown}:${line}:1`)} sql-block SELECT CASE WHEN count\\(\\*\\) > 0 `,
                        "m",
                    ),
                );
            }
            expect(report).toMatch(/stage sql:all \d+\.\d ms$/m);
            expect(report).toMatch(
                new RegExp(
                    `^\\d+\\.\\d ms 2 executions 2 occurrences sql-block SELECT CASE WHEN `,
                    "m",
                ),
            );
            expect(report).toMatch(
                new RegExp(
                    `^\\d+\\.\\d ms [1-9]\\d* executions [1-9]\\d* occurrences ${escaped(shown)}$`,
                    "m",
                ),
            );
            expect(report).toMatch(/^\d+\.\d ms 2 executions 2 occurrences sql-block$/m);
            const loads = report.split("\nloads:\n")[1].trim().split("\n");
            expect(
                loads.map((entry) => entry.replace(/^\d+\.\d ms /, "").split(" ")[0]).sort(),
            ).toEqual(["all", "public"]);

            const env = build(input.root, input.configFile, [], { PACKAGE_BUILD_SQL_TIMINGS: "1" });
            expect(env.status, env.stdout + env.stderr).toBe(0);
            expect(await outputs(input)).toEqual(expected);
            expect(env.stderr).toContain("SQL timings\naudience all: ");
            expect(env.stderr).toContain("sql-block SELECT CASE WHEN");
        },
        subprocessTimeout(6),
    );

    it(
        "still writes the report to its checked file when preparation fails",
        () => {
            const input = buildRepo();
            write(
                path.join(input.config.paths.content, "Malformed.md"),
                "---\ntype: doc\nbroken: [ }\n---\n\nProse.\n",
            );
            const config = fs.readFileSync(input.configFile, "utf8");
            const reportFile = path.join(input.root, "build", "sql-timings.txt");
            const result = build(
                input.root,
                input.configFile,
                ["--sql-timings-file", reportFile],
                {},
            );
            expect(result.status, result.stdout + result.stderr).toBe(1);
            expect(result.stderr).toContain("YAML parse error");
            expect(fs.readFileSync(reportFile, "utf8")).toMatch(/^SQL timings\naudience all: /);
            expect(fs.readFileSync(input.configFile, "utf8")).toBe(config);
            for (const [file, raw] of input.files) expect(fs.readFileSync(file, "utf8")).toBe(raw);
        },
        subprocessTimeout(2),
    );

    it(
        "refuses a report file hard-linked to a note or the configuration, whether or not preparation fails",
        () => {
            const input = buildRepo();
            const noteFile = [...input.files.keys()].find((file) => file.endsWith("Note1.md"))!;
            const config = fs.readFileSync(input.configFile, "utf8");
            const buildDir = path.join(input.root, "build");
            fs.mkdirSync(buildDir, { recursive: true });
            const links = [
                [noteFile, path.join(buildDir, "note-hard.txt")],
                [input.configFile, path.join(buildDir, "config-hard.txt")],
            ];
            for (const [target, link] of links) fs.linkSync(target, link);
            const unchanged = () => {
                expect(fs.readFileSync(input.configFile, "utf8")).toBe(config);
                for (const [file, raw] of input.files)
                    expect(fs.readFileSync(file, "utf8")).toBe(raw);
                for (const [target, link] of links) {
                    expect(fs.statSync(link).ino).toBe(fs.statSync(target).ino);
                    expect(fs.readFileSync(link, "utf8")).toBe(fs.readFileSync(target, "utf8"));
                }
            };
            for (const failing of [false, true]) {
                if (failing)
                    write(
                        path.join(input.config.paths.content, "Malformed.md"),
                        "---\ntype: doc\nbroken: [ }\n---\n\nProse.\n",
                    );
                for (const [, link] of links) {
                    const result = build(
                        input.root,
                        input.configFile,
                        ["--sql-timings-file", link],
                        {},
                    );
                    expect(result.status, `${link}\n${result.stdout}${result.stderr}`).toBe(1);
                    expect(result.stderr).toMatch(
                        /^\S+: error: --sql-timings-file names a file with more than one hard link/m,
                    );
                    expect(result.stderr).not.toContain("SQL timings");
                    unchanged();
                }
            }
        },
        subprocessTimeout(4),
    );

    it(
        "refuses a report path outside build/ or over an input or output before any work",
        () => {
            const input = buildRepo();
            const buildDir = path.join(input.root, "build");
            const noteFile = [...input.files.keys()].find((file) => file.endsWith("Note1.md"))!;
            const stale = path.join(input.config.paths.packJson, "stale.json");
            write(stale, "stale");
            fs.symlinkSync(noteFile, path.join(buildDir, "note-link.txt"));
            fs.symlinkSync(
                path.join(input.root, "nowhere.txt"),
                path.join(buildDir, "dangling.txt"),
            );
            fs.symlinkSync(input.config.paths.content, path.join(buildDir, "content-link"));
            fs.mkdirSync(path.join(buildDir, "a-directory"));
            const refused = [
                input.configFile,
                noteFile,
                path.join(input.root, "sql-timings.txt"),
                buildDir,
                path.join(input.config.paths.contentIndex, "sql-timings.txt"),
                stale,
                path.join(input.config.paths.stage, "sql-timings.txt"),
                path.join(buildDir, "calendars", "sql-timings.txt"),
                path.join(buildDir, "cache", "metadata", "sql-timings.txt"),
                path.join(buildDir, "note-link.txt"),
                path.join(buildDir, "dangling.txt"),
                path.join(buildDir, "content-link", "sql-timings.txt"),
                path.join(buildDir, "a-directory"),
            ];
            for (const target of refused) {
                const before =
                    fs.existsSync(target) && fs.statSync(target).isFile() ?
                        fs.readFileSync(target, "utf8")
                    :   undefined;
                const result = build(
                    input.root,
                    input.configFile,
                    ["--sql-timings-file", target],
                    {},
                );
                expect(result.status, `${target}\n${result.stdout}${result.stderr}`).toBe(1);
                expect(result.stderr).toMatch(/^\S+: error: --sql-timings-file /m);
                expect(result.stderr).not.toContain("SQL timings");
                if (before !== undefined) expect(fs.readFileSync(target, "utf8")).toBe(before);
                // Refused before outputs are cleared or any index is published.
                expect(fs.readFileSync(stale, "utf8")).toBe("stale");
                expect(
                    fs.existsSync(path.join(input.config.paths.contentIndex, ".publication-ready")),
                ).toBe(false);
            }
            expect(fs.existsSync(path.join(input.root, "nowhere.txt"))).toBe(false);
            expect(fs.existsSync(path.join(input.config.paths.content, "sql-timings.txt"))).toBe(
                false,
            );
            const empty = build(input.root, input.configFile, ["--sql-timings-file", ""], {});
            expect(empty.status).not.toBe(0);
        },
        subprocessTimeout(4),
    );
});
