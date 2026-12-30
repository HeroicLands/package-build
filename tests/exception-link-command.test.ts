/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { fixture, note, write } from "./content-session-fixture.js";
import { subprocessTimeout } from "./subprocess-timeout.js";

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
                expect(after).toContain(
                    "Exception link.unresolved at lore-one suppressed 1 finding(s).",
                );
                expect(after).toContain(
                    "Exception link.unknown-anchor at * suppressed 2 finding(s).",
                );
                expect(after).toContain("Exceptions suppressed 3 finding(s) in total.");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
    it.each([["links"], ["content", "run", "links"]])(
        "reports an unused exception for a rule %s owns, but not for a partial root",
        (...args) => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "link.unresolved", address: "lore-n1", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(output).toContain("[config.exception-unused]");
                expect(result.status, output).toBe(0);
                if (args[0] !== "links") return;
                const partial = spawnSync(
                    process.execPath,
                    [CLI, "links", input.config.paths.content],
                    {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    },
                );
                const partialOutput = `${partial.stdout ?? ""}${partial.stderr ?? ""}`;
                expect(partialOutput).not.toContain("[config.exception-");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});
