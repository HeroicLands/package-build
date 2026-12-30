/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fixture, note, write } from "./content-session-fixture.js";
import { subprocessTimeout } from "./subprocess-timeout.js";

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
        subprocessTimeout(2),
    );

    it.each([
        ["lint"],
        ["content", "run", "lint"],
        ["package", "compile"],
        ["content", "run", "compile"],
    ])(
        "%s prints located index warnings for deprecated name lists",
        (...args) => {
            const input = fixture(8);
            try {
                write(
                    path.join(input.config.paths.content, "River.md"),
                    note({
                        type: "lore",
                        shortcode: "river",
                        name: { full: "Andara", tongue: ["Andara"] },
                    }),
                );
                const result = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).toBe(0);
                expect(output.match(/\[frontmatter\.name-full-redundant\]/g)).toHaveLength(1);
                expect(output).toMatch(/River\.md:\d+:\d+: warning: `name\.full` repeats/);
                expect(output.match(/\[frontmatter\.name-list-deprecated\]/g)).toHaveLength(1);
                expect(output).toContain(
                    'assets/content/River.md:6:3: warning: `name.tongue` on river is a deprecated list; write `name.tongue: {"full":"Andara"}` [frontmatter.name-list-deprecated]',
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(3),
    );
});
