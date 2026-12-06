/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { fixture, note, write } from "./content-session-fixture.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const CLI = path.resolve(__dirname, "../bin/package-build.mjs");

describe("exception auditing in a full content run", () => {
    it(
        "filters event-to-prose anchor collisions only on the owning note",
        () => {
            const input = fixture(8);
            try {
                for (const code of ["firstevent", "secondevent"])
                    write(
                        path.join(input.config.paths.content, `${code}.md`),
                        note(
                            {
                                type: "lore",
                                subType: "history",
                                shortcode: code,
                                name: { full: code },
                                data: { events: [{ id: "same", summary: "An event", when: "1" }] },
                            },
                            "# Heading {#same}\n\nText.",
                        ),
                    );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "content.event-anchor-duplicate",
                        address: "lore-firstevent",
                        reason: "Known",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, "lint", "--no-references"], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                expect(result.status).not.toBe(0);
                const lines = `${result.stdout ?? ""}${result.stderr ?? ""}`
                    .split("\n")
                    .filter((line) => line.includes("[content.event-anchor-duplicate]"));
                expect(lines).toHaveLength(1);
                expect(lines[0]).toContain("secondevent.md");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "filters duplicate markup anchors only for the owning note during lint",
        () => {
            const input = fixture(8);
            try {
                for (const code of ["firstanchor", "secondanchor"])
                    write(
                        path.join(input.config.paths.content, `${code}.md`),
                        note(
                            {
                                type: "doc",
                                subType: "rules",
                                shortcode: code,
                                name: { full: code },
                            },
                            "[One]{#same} and [Two]{#same}.",
                        ),
                    );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "content.markup-anchor-duplicate",
                        address: "doc-firstanchor",
                        reason: "Known",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, "lint", "--no-references"], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                expect(result.status).not.toBe(0);
                const lines = `${result.stdout ?? ""}${result.stderr ?? ""}`
                    .split("\n")
                    .filter((line) => line.includes("[content.markup-anchor-duplicate]"));
                expect(lines).toHaveLength(1);
                expect(lines[0]).toContain("secondanchor.md");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "applies a page-break exception only to the selected note during lint",
        () => {
            const input = fixture(8);
            try {
                for (const code of ["firstbreak", "secondbreak"])
                    write(
                        path.join(input.config.paths.content, `${code}.md`),
                        note(
                            {
                                type: "doc",
                                subType: "rules",
                                shortcode: code,
                                name: { full: code },
                            },
                            "Text.\n--- {.page-break}",
                        ),
                    );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "content.page-break-placement",
                        address: "doc-firstbreak",
                        reason: "Known",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, "lint", "--no-references"], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                expect(result.status).not.toBe(0);
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                const lines = output
                    .split("\n")
                    .filter((line) => line.includes("[content.page-break-placement]"));
                expect(lines).toHaveLength(1);
                expect(lines[0]).toContain("secondbreak.md");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "applies an alert exception only to the verified source note in lint",
        () => {
            const input = fixture(8);
            try {
                for (const code of ["firstalert", "secondalert"])
                    write(
                        path.join(input.config.paths.content, `${code}.md`),
                        note(
                            {
                                type: "doc",
                                subType: "rules",
                                shortcode: code,
                                name: { full: code },
                            },
                            "> [!NOPE]\n> Body.",
                        ),
                    );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "content.alert-type-invalid",
                        address: "doc-firstalert",
                        reason: "Known",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, "lint", "--no-references"], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                expect(result.status).not.toBe(0);
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                const lines = output
                    .split("\n")
                    .filter((line) => line.includes("[content.alert-type-invalid]"));
                expect(lines).toHaveLength(1);
                expect(lines[0]).toContain("secondalert.md");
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
        "filters a homepage finding in %s while retaining independent errors",
        (...args) => {
            const input = fixture(8);
            try {
                const file = path.join(input.config.paths.content, "Note6.md");
                write(
                    file,
                    input.files
                        .get(file)!
                        .replace("type: homepage", "type: homepage\nid: forbidden\nlanding: {}"),
                );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "homepage.id-forbidden", address: "homepage-root", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(output).not.toContain("[homepage.id-forbidden]");
                expect(output).toContain("[homepage.landing-forbidden]");
                expect(output).not.toContain("unused exception");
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
        "defers link exception audits in partial invocation %s",
        (...args) => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "link.unresolved", address: "lore-n0", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(output).not.toContain("unused exception");
                expect(output).not.toContain("[config.exception-unused]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "does not publish an index missing a note rejected during derivation",
        () => {
            const input = fixture(8);
            try {
                const file = path.join(input.config.paths.content, "Rejected.md");
                write(
                    file,
                    note({
                        type: "lore",
                        subType: "history",
                        shortcode: "rejected",
                        name: { full: "Rejected" },
                        anchors: [],
                    }),
                );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "content.derived-field", address: "lore-rejected", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const outputDir = input.config.paths.contentIndex;
                fs.mkdirSync(outputDir, { recursive: true });
                const sentinel = path.join(outputDir, "sentinel");
                fs.writeFileSync(sentinel, "unchanged");
                const result = spawnSync(process.execPath, [CLI, "content", "run", "index"], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).not.toBe(0);
                expect(output).toContain("[content.index-incomplete]");
                expect(output).not.toContain("[content.derived-field]");
                expect(fs.readFileSync(sentinel, "utf8")).toBe("unchanged");
                expect(fs.readdirSync(outputDir)).toEqual(["sentinel"]);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it.each([
        [["content-index"], ["content", "run", "index"]],
        [["links"], ["content", "run", "links"]],
    ])(
        "applies the same index exception to %s and its partial runner",
        (direct, combined) => {
            const input = fixture(8);
            try {
                const content = input.config.paths.content;
                for (const [shortcode, type, data] of [
                    ["northfolk", "lore", { lang: "en" }],
                    ["southfolk", "lore", { lang: "en" }],
                    ["north", "place", { culture: "lore-northfolk" }],
                    ["south", "place", { culture: "lore-southfolk" }],
                    ["pass", "place", { parents: ["north", "south"] }],
                ] as const) {
                    write(
                        path.join(content, `${shortcode}.md`),
                        note({
                            type,
                            ...(type === "lore" ? { subType: "culture" } : {}),
                            shortcode,
                            name: { full: shortcode },
                            data,
                        }),
                    );
                }
                const run = (args: string[]) =>
                    spawnSync(process.execPath, [CLI, ...args], {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    });
                const baseline = run(direct);
                expect(`${baseline.stdout ?? ""}${baseline.stderr ?? ""}`).toContain(
                    "[content.culture-conflict]",
                );
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "content.culture-conflict", address: "place-pass", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                for (const args of [direct, combined]) {
                    const result = run(args);
                    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                    expect(output).not.toContain("[content.culture-conflict]");
                    expect(output).not.toContain("unused exception");
                }
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it.each(["index", "compile"])(
        "uses the shared tracker in the %s publication path",
        (target) => {
            const input = fixture(8);
            try {
                write(
                    path.join(input.config.paths.content, "Lineage.md"),
                    note({
                        type: "affiliation",
                        subType: "lineage",
                        shortcode: "kin",
                        name: { full: "Kin" },
                        data: { population: { actual: 10, typo: 2 } },
                    }),
                );
                const run = () =>
                    spawnSync(process.execPath, [CLI, "content", "run", target], {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    });
                const baseline = run();
                const before = `${baseline.stdout ?? ""}${baseline.stderr ?? ""}`;
                expect(before).toContain("[settlement.population-extra-key]");
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "settlement.population-extra-key",
                        address: "affiliation-kin",
                        reason: "Example.",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = run();
                const after = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(after).not.toContain("[settlement.population-extra-key]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it.each([["lint"], ["content", "run", "lint"], ["lint", "--no-references"]])(
        "defers unused checks for partial invocation %s",
        (...args) => {
            const input = fixture(8);
            try {
                const baseline = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "settlement.notes", address: "lore-n0", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const result = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                });
                const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
                expect(result.status, output).toBe(baseline.status);
                expect(output).not.toContain("unused exception");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "audits unused exceptions even when an ordinary lint finding is reported",
        () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "settlement.notes", address: "place-absent", reason: "Example." },
                ];
                write(input.configFile, YAML.stringify(config));
                const file = [...input.files.keys()][0];
                write(file, input.files.get(file)!.replace("---\n", "---\nunknown: true\n"));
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
                expect(output).toContain("unknown");
                expect(output).toContain("[config.exception-unmatched]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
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
