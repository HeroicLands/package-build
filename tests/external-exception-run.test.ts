/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import { exceptionAuditFindings, runCoordinatedExceptions } from "../engine/exception-run.mjs";
import { fixture, note, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const moduleUrl = pathToFileURL(path.resolve(__dirname, "../engine/exception-run.mjs")).href;
const entry = { rule: "coverage.homed-being", address: "lore-n1", reason: "Test." };
const outlineEntry = { rule: "outline.missing-required", address: "lore-n1", reason: "Test." };

function buildFixture(entries: (typeof entry)[]) {
    const input = fixture(8);
    const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
    config.packageBuild = { assets: [{ from: "build/calendars", to: "calendars" }] };
    config.exceptions = entries;
    write(input.configFile, YAML.stringify(config));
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
    }))
        write(path.join(input.config.paths.content, `${name}.md`), note(fm));
    return input;
}

function writeGuard(root: string, suppress: boolean) {
    const guard = path.join(root, "guard.mjs");
    write(
        guard,
        `import {createExceptionGuard} from ${JSON.stringify(moduleUrl)};\nconst participant=createExceptionGuard({name:process.env.PACKAGE_BUILD_EXCEPTION_STAGE});\nparticipant.registerNotes(["sessionproof-note-lore-n1"]);\nif(${JSON.stringify(suppress)}) participant.suppress({rule:"coverage.homed-being",address:"sessionproof-note-lore-n1"});\nawait participant.finish();\n`,
    );
    return guard;
}

const build = { kind: "build" as const, calendariaVersion: "1.4.2" };

describe("coordinated exception runs", () => {
    it.each([true, false])(
        "audits a real content build and a separate guard (guard suppresses: %s)",
        async (suppress) => {
            const input = buildFixture([entry]);
            try {
                const guard = writeGuard(input.root, suppress);
                const result = await runCoordinatedExceptions({
                    contentPackage: "sessionproof",
                    entries: [entry],
                    cwd: input.root,
                    content: {
                        ...build,
                        sqlTimings: true,
                        sqlTimingsFile: "build/sql-timings.txt",
                    },
                    guards: [{ name: "coverage", module: guard }],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                });
                expect(result.counts).toEqual([suppress ? 1 : 0]);
                expect(result.findings).toEqual(
                    suppress ? [] : [{ index: 0, kind: "unused-exception" }],
                );
                expect(result.exitCode).toBe(0);
                expect(
                    exceptionAuditFindings(result.findings, { exceptions: [entry] }).map(
                        ({ severity, rule, message }) => ({ severity, rule, message }),
                    ),
                ).toEqual(
                    suppress ?
                        []
                    :   [
                            {
                                severity: "warning",
                                rule: "config.exception-unused",
                                message: 'unused exception for coverage.homed-being at "lore-n1"',
                            },
                        ],
                );
                expect(
                    fs.readFileSync(path.join(input.root, "build/sql-timings.txt"), "utf8"),
                ).toMatch(/^SQL timings\naudience all: /);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "passes SQL timing destinations through content build's output validation",
        async () => {
            const input = buildFixture([]);
            try {
                const source = path.join(input.config.paths.content, "Note0.md");
                const before = fs.readFileSync(source, "utf8");
                await expect(
                    runCoordinatedExceptions({
                        contentPackage: "sessionproof",
                        entries: [],
                        cwd: input.root,
                        guards: [],
                        content: { ...build, sqlTimingsFile: source },
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    }),
                ).rejects.toThrow(/did not report every stage/);
                expect(fs.readFileSync(source, "utf8")).toBe(before);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "runs the real content build without exceptions or guards",
        async () => {
            const input = buildFixture([]);
            try {
                const result = await runCoordinatedExceptions({
                    contentPackage: "sessionproof",
                    entries: [],
                    cwd: input.root,
                    content: build,
                    guards: [],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                });
                expect(result).toEqual({ exitCode: 0, counts: [], findings: [] });
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "audits unused exceptions even when a completed build reports an ordinary lint error",
        async () => {
            const input = buildFixture([entry]);
            try {
                const file = path.join(input.config.paths.content, "Note1.md");
                write(file, fs.readFileSync(file, "utf8").replace("---\n", "---\nunknown: true\n"));
                const guard = writeGuard(input.root, false);
                const result = await runCoordinatedExceptions({
                    contentPackage: "sessionproof",
                    entries: [entry],
                    cwd: input.root,
                    content: build,
                    guards: [{ name: "coverage", module: guard }],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                });
                expect(result.exitCode).toBe(1);
                expect(result.findings).toEqual([{ index: 0, kind: "unused-exception" }]);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "refuses a final audit when content build aborts before its stages finish",
        async () => {
            const input = buildFixture([entry]);
            try {
                write(
                    path.join(input.config.paths.content, "Malformed.md"),
                    "---\ntype: doc\nbroken: [ }\n---\n",
                );
                const guard = writeGuard(input.root, true);
                await expect(
                    runCoordinatedExceptions({
                        contentPackage: "sessionproof",
                        entries: [entry],
                        cwd: input.root,
                        content: build,
                        guards: [{ name: "coverage", module: guard }],
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    }),
                ).rejects.toThrow(/did not report every stage/);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "combines a real content run and an independent guard before auditing",
        async () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [entry];
                write(input.configFile, YAML.stringify(config));
                const guard = path.join(input.root, "guard.mjs");
                write(
                    guard,
                    `import {createExceptionGuard} from ${JSON.stringify(moduleUrl)};\nconst p=createExceptionGuard({name:process.env.PACKAGE_BUILD_EXCEPTION_STAGE});\np.registerNotes(["sessionproof-note-lore-n1"]);\nif(!p.suppress({rule:"coverage.homed-being",address:"sessionproof-note-lore-n1"})) process.exitCode=1;\nawait p.finish();\n`,
                );
                const result = await runCoordinatedExceptions({
                    contentPackage: "sessionproof",
                    entries: [entry],
                    cwd: input.root,
                    guards: [{ name: "coverage", module: guard }],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                });
                expect(result.findings).toEqual([]);
                expect(result.counts).toEqual([1]);
                expect(result.exitCode).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "rejects a guard that does not complete its assigned stage",
        async () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [entry];
                write(input.configFile, YAML.stringify(config));
                const guard = path.join(input.root, "guard.mjs");
                write(guard, "process.exitCode = 0;\n");
                await expect(
                    runCoordinatedExceptions({
                        contentPackage: "sessionproof",
                        entries: [entry],
                        cwd: input.root,
                        guards: [{ name: "coverage", module: guard }],
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    }),
                ).rejects.toThrow("did not report every stage");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "leaves an exception unaudited when the roster omits its guard",
        async () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [entry];
                write(input.configFile, YAML.stringify(config));
                const guard = writeGuard(input.root, false);
                const result = await runCoordinatedExceptions({
                    contentPackage: "sessionproof",
                    entries: [entry],
                    cwd: input.root,
                    guards: [{ name: "outline", module: guard }],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                });
                expect(result).toEqual({ exitCode: 0, counts: [0], findings: [] });
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "rejects a separate guard reporting another guard's rule",
        async () => {
            const input = fixture(8);
            try {
                const entries = [outlineEntry, entry];
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = entries;
                write(input.configFile, YAML.stringify(config));
                const guard = path.join(input.root, "guard.mjs");
                write(
                    guard,
                    `import {createExceptionRun} from ${JSON.stringify(moduleUrl)};\nconst run=createExceptionRun({runId:process.env.PACKAGE_BUILD_EXCEPTION_RUN_ID,contentPackage:"sessionproof",entries:${JSON.stringify(entries)},stages:["outline"]});\nconst stage=run.stage("outline"); stage.registerNotes(["sessionproof-note-lore-n1"]); stage.finish();\nconst snapshot=run.snapshot("outline"); snapshot.stages[0].findings.push({rule:"coverage.homed-being",address:"sessionproof-note-lore-n1"});\nawait new Promise((resolve,reject)=>process.send({kind:"package-build-exception-snapshot",snapshot},error=>error?reject(error):resolve()));\n`,
                );
                await expect(
                    runCoordinatedExceptions({
                        contentPackage: "sessionproof",
                        entries,
                        cwd: input.root,
                        guards: [
                            { name: "outline", module: guard },
                            { name: "coverage", module: guard },
                        ],
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    }),
                ).rejects.toThrow("exception guard outline does not own rule coverage.homed-being");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "accepts the independent outline and coverage participants for their own rules",
        async () => {
            const input = fixture(8);
            try {
                const entries = [outlineEntry, entry];
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = entries;
                write(input.configFile, YAML.stringify(config));
                const guard = path.join(input.root, "guard.mjs");
                write(
                    guard,
                    `import {createExceptionGuard} from ${JSON.stringify(moduleUrl)};\nconst p=createExceptionGuard({name:process.env.PACKAGE_BUILD_EXCEPTION_STAGE});\np.registerNotes(["sessionproof-note-lore-n1"]);\nconst rule=process.env.PACKAGE_BUILD_EXCEPTION_STAGE==="outline"?"outline.missing-required":"coverage.homed-being";\nif(!p.suppress({rule,address:"sessionproof-note-lore-n1"})) process.exitCode=1;\nawait p.finish();\n`,
                );
                const result = await runCoordinatedExceptions({
                    contentPackage: "sessionproof",
                    entries,
                    cwd: input.root,
                    guards: [
                        { name: "outline", module: guard },
                        { name: "coverage", module: guard },
                    ],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                });
                expect(result.findings).toEqual([]);
                expect(result.counts).toEqual([1, 1]);
                expect(result.exitCode).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it.each(["stale", "wrong-stage", "malformed"])(
        "rejects a separate guard's %s snapshot",
        async (fault) => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [entry];
                write(input.configFile, YAML.stringify(config));
                const guard = path.join(input.root, "guard.mjs");
                write(
                    guard,
                    `import {createExceptionRun,createExceptionRunId} from ${JSON.stringify(moduleUrl)};\nconst run=createExceptionRun({runId:process.env.PACKAGE_BUILD_EXCEPTION_RUN_ID,contentPackage:"sessionproof",entries:${JSON.stringify([entry])},stages:["coverage"]});\nrun.stage("coverage").finish();\nconst snapshot=run.snapshot("coverage");\nif(${JSON.stringify(fault)}==="stale") snapshot.runId=createExceptionRunId();\nif(${JSON.stringify(fault)}==="wrong-stage") snapshot.stages[0].name="other";\nif(${JSON.stringify(fault)}==="malformed") snapshot.stages[0].notes=[7];\nawait new Promise((resolve,reject)=>process.send({kind:"package-build-exception-snapshot",snapshot},error=>error?reject(error):resolve()));\n`,
                );
                await expect(
                    runCoordinatedExceptions({
                        contentPackage: "sessionproof",
                        entries: [entry],
                        cwd: input.root,
                        guards: [{ name: "coverage", module: guard }],
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    }),
                ).rejects.toThrow(/invocation|participant|note addresses/);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
