/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { fixture, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const CLI = path.resolve(__dirname, "../bin/package-build.mjs");

describe("exception auditing in a full content run", () => {
    it(
        "does not audit exceptions during a partial content run",
        () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "settlement.notes", address: "place-absent", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(
                    process.execPath,
                    [CLI, "content", "run", "lint", "compile"],
                    {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    },
                );
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).toBe(0);
                expect(output).not.toContain("[config.exception-unmatched]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "reports an unmatched address after all content stages complete",
        () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "settlement.notes", address: "place-absent", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(
                    process.execPath,
                    [CLI, "content", "run", "index", "lint", "links", "compile"],
                    {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    },
                );
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).not.toBe(0);
                expect(output).toContain("[config.exception-unmatched]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it.each([
        {
            rule: "settlement.notes",
            address: "lore-n0",
            expected: "config.exception-unused",
            absent: "config.exception-unmatched",
        },
        {
            rule: "coverage.homed-being",
            address: "lore-n0",
            expected: "config.exception-incomplete",
            absent: "config.exception-unused",
        },
    ])(
        "keeps $expected distinct after a full run",
        ({ rule, address, expected, absent }) => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [{ rule, address, reason: "Example." }];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(
                    process.execPath,
                    [CLI, "content", "run", "index", "lint", "links", "compile"],
                    {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    },
                );
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).not.toBe(0);
                expect(output).toContain(`[${expected}]`);
                expect(output).not.toContain(`[${absent}]`);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
