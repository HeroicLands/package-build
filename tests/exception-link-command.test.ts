/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { fixture, note, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const CLI = path.resolve(__dirname, "../bin/package-build.mjs");

describe("link exceptions", () => {
    it.each([["links"], ["content", "run", "links"]])(
        "suppresses only matching rules and note addresses in %s",
        (...args) => {
            const input = fixture(8);
            try {
                for (const shortcode of ["one", "two"]) {
                    write(
                        path.join(input.config.paths.content, `${shortcode}.md`),
                        note(
                            {
                                type: "lore",
                                subType: "history",
                                shortcode,
                                name: { full: shortcode },
                            },
                            "[[lore-missing|Missing]] and [[lore-n1#missing|Section]].",
                        ),
                    );
                }
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                const run = () => {
                    const result = spawnSync(process.execPath, [CLI, ...args], {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    });
                    return `${result.stdout ?? ""}${result.stderr ?? ""}`;
                };
                const before = run();
                expect(before.match(/\[link\.unresolved\]/g)).toHaveLength(2);
                expect(before.match(/\[link\.unknown-anchor\]/g)).toHaveLength(2);
                config.exceptions = [
                    { rule: "link.unresolved", address: "lore-one", reason: "Example." },
                    { rule: "link.unknown-anchor", address: "*", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const after = run();
                expect(after.match(/\[link\.unresolved\]/g)).toHaveLength(1);
                expect(after).toContain("two.md");
                expect(after).not.toContain("[link.unknown-anchor]");
                expect(after).not.toContain("unused exception");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
