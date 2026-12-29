/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { fixture, note, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

it(
    "reports independent glossary findings on both notes without references",
    () => {
        const input = fixture(8);
        try {
            for (const shortcode of ["one", "two"]) {
                write(
                    path.join(input.config.paths.content, `${shortcode}.md`),
                    note(
                        {
                            type: "lore",
                            subType: "culture",
                            shortcode,
                            name: { full: shortcode },
                            data: { glossary: [{ name: "Stone" }, { name: "Stone" }] },
                        },
                        "A culture described in sufficient detail for its people to be understood by readers.",
                    ),
                );
            }
            const result = spawnSync(
                process.execPath,
                [path.resolve(__dirname, "../bin/package-build.mjs"), "lint", "--no-references"],
                {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                },
            );
            const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
            expect(output.match(/\[glossary\.duplicate-name\]/g)).toHaveLength(2);
            expect(output).toContain("one.md");
            expect(output).toContain("two.md");
        } finally {
            fs.rmSync(input.root, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it.each([
    ["lint", "--no-references"],
    ["content", "run", "lint"],
])(
    "applies a selective glossary exception in %s",
    (...args) => {
        const input = fixture(8);
        try {
            for (const shortcode of ["one", "two"]) {
                write(
                    path.join(input.config.paths.content, `${shortcode}.md`),
                    note({
                        type: "lore",
                        subType: "culture",
                        shortcode,
                        name: { full: shortcode },
                        data: {
                            glossary: [
                                { name: "Stone" },
                                { name: "Stone" },
                                { name: "Hill", pronunciation: "HILL-TOP" },
                            ],
                        },
                    }),
                );
            }
            const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
            config.exceptions = [
                { rule: "glossary.duplicate-name", address: "lore-one", reason: "Example." },
            ];
            write(input.configFile, YAML.stringify(config));
            const result = spawnSync(
                process.execPath,
                [path.resolve(__dirname, "../bin/package-build.mjs"), ...args],
                {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                },
            );
            const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
            expect(output.match(/\[glossary\.duplicate-name\]/g)).toHaveLength(1);
            expect(output.match(/\[glossary\.pronunciation\]/g)).toHaveLength(2);
            expect(output).not.toContain("unused exception");
        } finally {
            fs.rmSync(input.root, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);
