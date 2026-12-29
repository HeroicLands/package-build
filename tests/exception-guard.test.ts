/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import { defineConfig } from "../content-config.mjs";
import {
    configuredGuardRules,
    createExceptionGuard,
    guardRuleOwners,
    runCoordinatedExceptions,
} from "../engine/exception-run.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { minimal } from "./helpers/configuration-surface.ts";
import { fixture, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const CLI = path.resolve(__dirname, "../bin/package-build.mjs");
const moduleUrl = pathToFileURL(path.resolve(__dirname, "../engine/exception-run.mjs")).href;

const spelling = {
    spelling: [{ code: "spelling.unknown-word", description: "A word is in the word list." }],
};

function failure(build: () => unknown): Error & { rule?: string } {
    try {
        build();
    } catch (error) {
        return error as Error & { rule?: string };
    }
    throw new Error("expected the configuration to be refused");
}

describe("guard declarations in the configuration", () => {
    it("registers a consumer guard's rules so that exceptions may name them", () => {
        const entry = { rule: "spelling.unknown-word", address: "lore-word", reason: "Loan." };
        const config = defineConfig(minimal({ guards: spelling, exceptions: [entry] }));
        expect(config.guards).toEqual(spelling);
        expect(config.exceptions).toEqual([entry]);
        expect(defineConfig(minimal({})).guards).toEqual({});
        expect(configuredGuardRules(config)).toEqual([
            {
                code: "spelling.unknown-word",
                description: "A word is in the word list.",
                owner: "spelling",
                stages: ["spelling"],
            },
        ]);
    });

    it("refuses an exception for a rule that neither package-build nor a guard declares", () => {
        const error = failure(() =>
            defineConfig(
                minimal({
                    exceptions: [
                        { rule: "spelling.unknown-word", address: "lore-word", reason: "Loan." },
                    ],
                }),
            ),
        );
        expect(error.message).toContain("names unknown rule spelling.unknown-word");
        expect(error.rule).toBe("config.exception-unknown-rule");
    });

    it.each([
        [{ lint: spelling.spelling }, "config.guard-name", /names a content stage/],
        [{ pdf: spelling.spelling }, "config.guard-name", /names a content stage/],
        [{ tooling: spelling.spelling }, "config.guard-name", /names a content stage/],
        [{ "docs-commands": spelling.spelling }, "config.guard-name", /names a content stage/],
        [{ Spelling: spelling.spelling }, "config.guard-name", /lowercase letters/],
        [{ spelling: [] }, "config.guard-shape", /non-empty list/],
        [
            { spelling: [{ code: "spelling.unknown-word" }] },
            "config.guard-shape",
            /description` must be a non-empty string/,
        ],
        [
            { spelling: [{ ...spelling.spelling[0], owner: "x" }] },
            "config.guard-shape",
            /not a recognized option/,
        ],
        [
            { spelling: [{ code: "spelling", description: "Undotted." }] },
            "config.guard-rule",
            /dotted rule code/,
        ],
        [
            { spelling: [{ code: "settlement.urban-share", description: "Taken." }] },
            "config.guard-rule",
            /is a package-build rule/,
        ],
        [
            { spelling: spelling.spelling, words: spelling.spelling },
            "config.guard-rule",
            /more than one guard/,
        ],
    ])("refuses guards %j with %s", (guards, rule, message) => {
        const error = failure(() => defineConfig(minimal({ guards })));
        expect(error.message).toMatch(message);
        expect(error.rule).toBe(rule);
    });

    it("refuses a guard owner that names a content stage at run time", () => {
        expect(() =>
            guardRuleOwners([{ code: "spelling.unknown-word", description: "x", owner: "links" }]),
        ).toThrow(/requires a guard owner/);
        expect(
            guardRuleOwners(configuredGuardRules({ guards: spelling })).get(
                "spelling.unknown-word",
            ),
        ).toBe("spelling");
    });
});

describe("a guard run on its own", () => {
    const entries = [
        { rule: "spelling.unknown-word", address: "lore-word", reason: "Loan." },
        { rule: "spelling.unknown-word", address: "lore-unused", reason: "Never reported." },
        { rule: "spelling.unknown-word", address: "lore-absent", reason: "No such note." },
        { rule: "coverage.homed-being", address: "lore-absent", reason: "Another guard." },
        { rule: "settlement.urban-share", address: "lore-absent", reason: "A content stage." },
    ];
    const config = defineConfig(minimal({ guards: spelling, exceptions: entries }));

    it("suppresses covered findings and audits only the rules it owns", async () => {
        const guard = createExceptionGuard({ name: "spelling", config });
        guard.registerNotes([
            "acme-note-lore-word",
            "acme-note-lore-unused",
            "acme-note-lore-other",
        ]);
        expect(
            guard.suppress({ rule: "spelling.unknown-word", address: "acme-note-lore-word" }),
        ).toBe(true);
        expect(
            guard.suppress({ rule: "spelling.unknown-word", address: "acme-note-lore-other" }),
        ).toBe(false);
        expect(
            guard.suppress({ rule: "spelling.unknown-word", address: "other-note-lore-word" }),
        ).toBe(false);
        const { findings } = await guard.finish();
        expect(findings).toEqual([
            {
                severity: "warning",
                rule: "config.exception-unused",
                message: 'unused exception for spelling.unknown-word at "lore-unused"',
            },
            {
                severity: "warning",
                rule: "config.exception-unmatched",
                message: 'exception "lore-absent" matches no note',
            },
        ]);
        expect(() => guard.registerNotes(["acme-note-lore-word"])).toThrow(/finished/);
    });

    it("refuses a rule it does not own and a non-canonical address", () => {
        const guard = createExceptionGuard({ name: "spelling", config });
        expect(() =>
            guard.suppress({ rule: "coverage.homed-being", address: "acme-note-lore-word" }),
        ).toThrow(/does not own rule coverage.homed-being/);
        expect(() =>
            guard.suppress({ rule: "spelling.not-declared", address: "acme-note-lore-word" }),
        ).toThrow(/does not own rule spelling.not-declared/);
        expect(() => guard.registerNotes(["lore-word"])).toThrow(
            /canonical note addresses <package>-<system>-<type>-<name>/,
        );
        expect(() =>
            guard.suppress({ rule: "spelling.unknown-word", address: "lore-word" }),
        ).toThrow(/canonical note addresses/);
    });

    it("runs a built-in guard and refuses a name that owns no rule", async () => {
        const coverage = createExceptionGuard({ name: "coverage", config });
        coverage.registerNotes(["acme-note-lore-word"]);
        expect((await coverage.finish()).findings).toEqual([
            {
                severity: "warning",
                rule: "config.exception-unmatched",
                message: 'exception "lore-absent" matches no note',
            },
        ]);
        expect(() => createExceptionGuard({ name: "glossary", config })).toThrow(
            /unknown exception guard glossary/,
        );
        expect(() => createExceptionGuard({ name: "lint", config })).toThrow(
            /unknown exception guard lint/,
        );
    });

    it("locates its findings on the entry in the configuration file", async () => {
        const input = fixture(2);
        try {
            const data = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
            data.guards = spelling;
            data.exceptions = [
                { rule: "spelling.unknown-word", address: "lore-n0", reason: "Loan." },
            ];
            write(input.configFile, YAML.stringify(data));
            const loaded = configFromData(data, input.configFile);
            const guard = createExceptionGuard({ name: "spelling", config: loaded });
            guard.registerNotes(["sessionproof-note-lore-n0"]);
            const [finding] = (await guard.finish()).findings;
            expect(finding).toMatchObject({
                file: input.configFile,
                rule: "config.exception-unused",
            });
            expect(finding.line).toBeGreaterThan(0);
        } finally {
            fs.rmSync(input.root, { recursive: true, force: true });
        }
    });
});

describe("a consumer guard under the coordinator", () => {
    function configure(root: string, configFile: string) {
        const data = YAML.parse(fs.readFileSync(configFile, "utf8"));
        data.guards = spelling;
        data.exceptions = [{ rule: "spelling.unknown-word", address: "lore-n1", reason: "Loan." }];
        write(configFile, YAML.stringify(data));
        const guard = path.join(root, "spelling-guard.mjs");
        write(
            guard,
            `import {createExceptionGuard} from ${JSON.stringify(moduleUrl)};\nconst guard=createExceptionGuard({name:"spelling"});\nguard.registerNotes(["sessionproof-note-lore-n1"]);\nif(process.env.SUPPRESS==="1"&&!guard.suppress({rule:"spelling.unknown-word",address:"sessionproof-note-lore-n1"})) process.exitCode=1;\nawait guard.finish();\n`,
        );
        return { data, guard };
    }

    it(
        "audits a configured guard's exceptions with the content stages",
        async () => {
            const input = fixture(8);
            try {
                const { data, guard } = configure(input.root, input.configFile);
                const config = configFromData(data, input.configFile);
                const result = await runCoordinatedExceptions({
                    contentPackage: config.contentPackage,
                    entries: [...config.exceptions],
                    externalRules: configuredGuardRules(config),
                    cwd: input.root,
                    guards: [{ name: "spelling", module: guard }],
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile, SUPPRESS: "1" },
                });
                expect(result).toEqual({ exitCode: 0, counts: [1], findings: [] });
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "runs the guard from the command line, warns about an unused exception and passes",
        () => {
            const input = fixture(8);
            try {
                configure(input.root, input.configFile);
                const result = spawnSync(
                    process.execPath,
                    [
                        CLI,
                        "content",
                        "run",
                        "index",
                        "lint",
                        "links",
                        "compile",
                        "--guard",
                        "spelling=spelling-guard.mjs",
                    ],
                    {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    },
                );
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).toBe(0);
                expect(output).toContain(
                    'warning: unused exception for spelling.unknown-word at "lore-n1" [config.exception-unused]',
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it("refuses --guard on a partial content run", () => {
        const result = spawnSync(
            process.execPath,
            [CLI, "content", "run", "lint", "--guard", "spelling=guard.mjs"],
            { encoding: "utf8" },
        );
        expect(result.status).not.toBe(0);
        expect(`${result.stdout}${result.stderr}`).toContain("--guard requires every target");
    });
});
