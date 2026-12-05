/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fixture, note, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const CLI = path.resolve(__dirname, "../bin/package-build.mjs");

describe("lint with a shared content session", () => {
    it.each([["lint"], ["content", "run", "lint"]])(
        "%s retains malformed note identities and reports each shortcode once",
        (...args) => {
            const input = fixture(0);
            try {
                write(
                    path.join(input.config.paths.content, "One.md"),
                    note({ type: "lore", shortcode: "Wrong!", name: { full: "One" } }),
                );
                const run = () =>
                    spawnSync(process.execPath, [CLI, ...args], {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    });
                const single = run();
                const singleOutput = `${single.stdout ?? ""}${single.stderr ?? ""}`;
                expect(single.status).not.toBe(0);
                expect(singleOutput).not.toContain("holds no content notes");
                expect(singleOutput.match(/\[content\.note-shortcode\]/g)).toHaveLength(1);
                write(
                    path.join(input.config.paths.content, "Two.md"),
                    note({ type: "lore", shortcode: "Wrong!", name: { full: "Two" } }),
                );
                const result = run();
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status).not.toBe(0);
                expect(output).not.toContain("holds no content notes");
                expect(output.match(/\[content\.note-shortcode\]/g)).toHaveLength(2);
                expect(output.match(/\[content\.duplicate-address\]/g)).toHaveLength(2);
                expect(output).toContain("One.md");
                expect(output).toContain("Two.md");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
