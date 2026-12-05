/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import { runCoordinatedExceptions } from "../engine/exception-run.mjs";
import { fixture, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const moduleUrl = pathToFileURL(path.resolve(__dirname, "../engine/exception-run.mjs")).href;
const entry = { rule: "coverage.homed-being", address: "lore-n1", reason: "Test." };
const outlineEntry = { rule: "outline.missing-required", address: "lore-n1", reason: "Test." };

describe("coordinated exception runs", () => {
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
                    `import {createCoordinatedGuard} from ${JSON.stringify(moduleUrl)};\nconst p=createCoordinatedGuard({contentPackage:"sessionproof",entries:${JSON.stringify([entry])}});\np.stage.registerNotes(["sessionproof-note-lore-n1"]);\nif(!p.stage.suppress({rule:"coverage.homed-being",address:"sessionproof-note-lore-n1"})) process.exitCode=1;\nawait p.finish();\n`,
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
        "rejects a roster missing the owner of an exception before launching a guard",
        async () => {
            const input = fixture(8);
            try {
                const sentinel = path.join(input.root, "launched");
                const guard = path.join(input.root, "guard.mjs");
                write(
                    guard,
                    `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(sentinel)}, "launched");\n`,
                );
                await expect(
                    runCoordinatedExceptions({
                        contentPackage: "sessionproof",
                        entries: [entry],
                        cwd: input.root,
                        guards: [{ name: "outline", module: guard }],
                    }),
                ).rejects.toThrow("requires guard coverage");
                expect(fs.existsSync(sentinel)).toBe(false);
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
                    `import {createCoordinatedGuard} from ${JSON.stringify(moduleUrl)};\nconst p=createCoordinatedGuard({contentPackage:"sessionproof",entries:${JSON.stringify(entries)}});\np.stage.registerNotes(["sessionproof-note-lore-n1"]);\nconst rule=process.env.PACKAGE_BUILD_EXCEPTION_STAGE==="outline"?"outline.missing-required":"coverage.homed-being";\nif(!p.stage.suppress({rule,address:"sessionproof-note-lore-n1"})) process.exitCode=1;\nawait p.finish();\n`,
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
