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
        "fails closed while other exception stages are incomplete",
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
                expect(result.status, output).not.toBe(0);
                expect(output).toContain("[config.exception-incomplete]");
                expect(output).not.toContain("[config.exception-unmatched]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
