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
import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";

const CLI = path.resolve(__dirname, "../bin/package-build.mjs");

describe("standalone culture parent warnings", () => {
    it(
        "reports a located warning once and honors a waiver on its note",
        () => {
            const input = fixture(8);
            try {
                write(
                    path.join(input.config.paths.content, "child.md"),
                    note(
                        {
                            type: "lore",
                            subType: "culture",
                            shortcode: "child",
                            name: { full: "Child" },
                            data: { parents: ["law"] },
                        },
                        "A culture.",
                    ),
                );
                write(
                    path.join(input.config.paths.content, "law.md"),
                    note(
                        {
                            type: "lore",
                            subType: "law",
                            shortcode: "law",
                            name: { full: "Law" },
                        },
                        "A law.",
                    ),
                );
                const run = () =>
                    spawnSync(process.execPath, [CLI, "content-index"], {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    });
                const first = run();
                const lines = `${first.stdout ?? ""}${first.stderr ?? ""}`
                    .split("\n")
                    .filter((line) => line.includes("[culture.parents-target-subtype]"));
                expect(first.status).toBe(0);
                expect(lines).toHaveLength(1);
                expect(lines[0]).toMatch(/child\.md:\d+:\d+: warning:/);
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "culture.parents-target-subtype",
                        address: "lore-child",
                        reason: "Known.",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const waived = run();
                expect(waived.status).toBe(0);
                expect(`${waived.stdout ?? ""}${waived.stderr ?? ""}`).not.toContain(
                    "[culture.parents-target-subtype]",
                );
                expect(`${waived.stdout ?? ""}${waived.stderr ?? ""}`).toContain(
                    "Exception culture.parents-target-subtype at lore-child suppressed 1 finding(s).",
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});

describe("exception auditing in a full content run", () => {
    it(
        "completes a full run whose only exception is for a rule outside the settlement family",
        () => {
            const input = fixture(8);
            try {
                write(
                    path.join(input.config.paths.content, "firstanchor.md"),
                    note(
                        {
                            type: "doc",
                            subType: "rules",
                            shortcode: "firstanchor",
                            name: { full: "firstanchor" },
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
                expect(output).not.toContain("[config.exception-");
                expect(output).not.toContain("[content.markup-anchor-duplicate]");
                expect(output).toMatch(
                    /Exception content\.markup-anchor-duplicate at doc-firstanchor suppressed [1-9]\d* finding\(s\)\./,
                );
                expect(result.status, output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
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
        subprocessTimeout(3),
    );
    it(
        "reports the exception audit of content-index once for complete, partial and failed runs",
        () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    {
                        rule: "content.culture-conflict",
                        address: "place-absent",
                        reason: "Example.",
                    },
                ];
                write(input.configFile, YAML.stringify(config));
                const run = (args: string[]) =>
                    spawnSync(process.execPath, [CLI, "content-index", ...args], {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    });
                const totals = (output: string) =>
                    output.split("\n").filter((line) => line.includes("Exceptions suppressed"));
                const complete = run([]);
                const output = `${complete.stdout ?? ""}${complete.stderr ?? ""}`;
                expect(totals(output), output).toHaveLength(1);
                // The rule has owner stages besides `index`, so content-index
                // alone does not audit the entry.
                expect(output).not.toContain("[config.exception-");
                expect(complete.status, output).toBe(0);
                const partial = run([input.config.paths.content]);
                const partialOutput = `${partial.stdout ?? ""}${partial.stderr ?? ""}`;
                expect(totals(partialOutput), partialOutput).toHaveLength(1);
                expect(partialOutput).not.toContain("[config.exception-");
                expect(partial.status, partialOutput).toBe(0);
                fs.rmSync(input.config.paths.content, { recursive: true, force: true });
                const missing = run([]);
                const missingOutput = `${missing.stdout ?? ""}${missing.stderr ?? ""}`;
                expect(totals(missingOutput), missingOutput).toHaveLength(1);
                expect(missingOutput).not.toContain("[config.exception-");
                expect(missing.status, missingOutput).not.toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(3),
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
        subprocessTimeout(2),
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
        subprocessTimeout(2),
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
        "warns once about an unmatched address after all content stages complete and passes",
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
                expect(result.status, output).toBe(0);
                const warnings = output
                    .split("\n")
                    .filter((line) => line.includes("[config.exception-unmatched]"));
                expect(warnings).toHaveLength(1);
                expect(warnings[0]).toContain(
                    'warning: exception "place-absent" matches no note [config.exception-unmatched]',
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "keeps config.exception-unused distinct from an unmatched address after a full run",
        () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "settlement.notes", address: "lore-n0", reason: "Example." },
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
                expect(result.status, output).toBe(0);
                expect(output).toContain(
                    'warning: unused exception for settlement.notes at "lore-n0" [config.exception-unused]',
                );
                expect(output).not.toContain("[config.exception-unmatched]");
                expect(output).toContain(
                    "Exception settlement.notes at lore-n0 suppressed 0 finding(s).",
                );
                expect(output).toContain("Exceptions suppressed 0 finding(s) in total.");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it.each([
        ["coverage.homed-being", "lore-n0"],
        ["site.table-in-body", "lore-absent"],
    ])(
        "neither reports nor drops %s at %s in a full run its owner is not part of",
        (rule, address) => {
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
                expect(result.status, output).toBe(0);
                expect(output).not.toContain("[config.exception-");
                expect(output).toContain(
                    `Exception ${rule} at ${address} suppressed 0 finding(s).`,
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "refuses a configuration rule's exception at load",
        () => {
            const input = fixture(8);
            try {
                const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
                config.exceptions = [
                    { rule: "config.load-failed", address: "lore-n0", reason: "Example." },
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
                expect(output).toContain(
                    "`exceptions[0].rule` names config.load-failed, which no exception can waive",
                );
                expect(output).toContain("[config.exception-unwaivable]");
                expect(output).not.toContain("[config.exception-unused]");
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

/** Run the command line in a fixture and return its status and combined output. */
function runCli(input: ReturnType<typeof fixture>, args: string[]) {
    const result = spawnSync(process.execPath, [CLI, ...args], {
        cwd: input.root,
        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
        encoding: "utf8",
    });
    return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** Replace the fixture's exceptions. */
function setExceptions(
    input: ReturnType<typeof fixture>,
    exceptions: { rule: string; address: string; reason: string }[],
) {
    const config = YAML.parse(fs.readFileSync(input.configFile, "utf8"));
    config.exceptions = exceptions;
    write(input.configFile, YAML.stringify(config));
}

describe("exception auditing in a standalone lint", () => {
    it.each([["lint"], ["content", "run", "index", "lint", "links", "compile"]])(
        "matches charset exceptions to their source notes in %s",
        (...args) => {
            const input = fixture(8);
            try {
                const files = [...input.files.keys()];
                write(files[1], `${input.files.get(files[1])}\n😀 cafe\u0301\n`);
                write(path.join(input.config.paths.content, "extra.yaml"), "glyph: 😀\n");
                setExceptions(input, [
                    { rule: "content.charset-refused", address: "lore-n0", reason: "Example." },
                    { rule: "content.charset-decomposed", address: "lore-n1*", reason: "Example." },
                ]);
                const { status, output } = runCli(input, args);
                const refused = output
                    .split("\n")
                    .filter((line) => line.includes("[content.charset-refused]"));
                expect(refused).toHaveLength(2);
                expect(refused.some((line) => line.includes("Note1.md"))).toBe(true);
                expect(refused.some((line) => line.includes("extra.yaml"))).toBe(true);
                expect(refused.some((line) => line.includes("Note0.md"))).toBe(false);
                expect(output).not.toContain("[content.charset-decomposed]");
                expect(output).not.toContain("[config.exception-unused]");
                expect(output).not.toContain("[config.exception-unmatched]");
                expect(output).toContain(
                    "Exception content.charset-refused at lore-n0 suppressed 2 finding(s).",
                );
                expect(output).toContain(
                    "Exception content.charset-decomposed at lore-n1* suppressed 1 finding(s).",
                );
                expect(status, output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it.each([["lint"], ["content", "run", "index", "lint", "links", "compile"]])(
        "audits a charset exception that names an unrelated note as unused in %s",
        (...args) => {
            const input = fixture(8);
            try {
                setExceptions(input, [
                    { rule: "content.charset-refused", address: "lore-n1", reason: "Example." },
                ]);
                const { status, output } = runCli(input, args);
                expect(output).toContain("[content.charset-refused]");
                expect(output).toContain("Note0.md");
                expect(output).toContain("[config.exception-unused]");
                expect(output).not.toContain("[config.exception-unmatched]");
                expect(status, output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "defers unused charset exceptions when lint omits references",
        () => {
            const input = fixture(8);
            try {
                const files = [...input.files.keys()];
                write(
                    files[3],
                    note({
                        type: "lore",
                        subType: "history",
                        shortcode: "folk",
                        name: { full: "The Folk" },
                    }),
                );
                setExceptions(input, [
                    { rule: "content.charset-refused", address: "lore-n1", reason: "Example." },
                ]);
                const { status, output } = runCli(input, ["lint", "--no-references"]);
                expect(output).toContain("[content.charset-refused]");
                expect(output).toContain("Note0.md");
                expect(output).not.toContain("[config.exception-unused]");
                expect(output).not.toContain("[config.exception-unmatched]");
                expect(output).toContain(
                    "Exception content.charset-refused at lore-n1 suppressed 0 finding(s).",
                );
                expect(status, output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "keeps charset findings on notes that cannot be indexed",
        () => {
            const input = fixture(8);
            try {
                write(
                    path.join(input.config.paths.content, "broken.md"),
                    "---\ntype: [\n---\n😀\n",
                );
                setExceptions(input, [
                    { rule: "content.charset-refused", address: "*", reason: "Example." },
                ]);
                const { output } = runCli(input, ["lint", "--no-references"]);
                const refused = output
                    .split("\n")
                    .filter((line) => line.includes("[content.charset-refused]"));
                expect(refused).toHaveLength(1);
                expect(refused[0]).toContain("broken.md");
                expect(refused[0]).toMatch(/broken\.md:4:1: warning:/);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "suppresses and counts a finding of a rule the lint owns",
        () => {
            const input = fixture(8);
            try {
                const file = [...input.files.keys()][0];
                write(file, input.files.get(file)!.replace("---\n", "---\nunknown: true\n"));
                const before = runCli(input, ["lint"]);
                expect(before.output).toContain("[frontmatter.top-level-key]");
                setExceptions(input, [
                    { rule: "frontmatter.top-level-key", address: "lore-n0", reason: "Example." },
                ]);
                const { status, output } = runCli(input, ["lint"]);
                expect(output).not.toContain("[frontmatter.top-level-key]");
                expect(output).not.toContain("[config.exception-");
                expect(output).toContain(
                    "Exception frontmatter.top-level-key at lore-n0 suppressed 1 finding(s).",
                );
                expect(output).toContain("Exceptions suppressed 1 finding(s) in total.");
                expect(status, output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
    it(
        "reports an unused exception for a rule the lint owns, but not without references",
        () => {
            const input = fixture(8);
            try {
                setExceptions(input, [
                    { rule: "frontmatter.top-level-key", address: "lore-n0", reason: "Example." },
                ]);
                const full = runCli(input, ["lint"]);
                expect(full.output).toContain("[config.exception-unused]");
                expect(full.status, full.output).toBe(0);
                const partial = runCli(input, ["lint", "--no-references"]);
                expect(partial.output).not.toContain("[config.exception-");
                expect(partial.output).toContain(
                    "Exception frontmatter.top-level-key at lore-n0 suppressed 0 finding(s).",
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});

describe("exception auditing in a standalone compile", () => {
    it(
        "suppresses and counts a compile finding",
        () => {
            const input = fixture(8);
            try {
                write(
                    path.join(input.config.paths.content, "firstanchor.md"),
                    note(
                        {
                            type: "doc",
                            subType: "rules",
                            shortcode: "firstanchor",
                            name: { full: "firstanchor" },
                        },
                        "[One]{#same} and [Two]{#same}.",
                    ),
                );
                setExceptions(input, [
                    {
                        rule: "content.markup-anchor-duplicate",
                        address: "doc-firstanchor",
                        reason: "Known",
                    },
                ]);
                const { status, output } = runCli(input, ["package", "compile"]);
                expect(output).not.toContain("[content.markup-anchor-duplicate]");
                expect(output).not.toContain("[config.exception-");
                expect(output).toMatch(
                    /Exception content\.markup-anchor-duplicate at doc-firstanchor suppressed [1-9]\d* finding\(s\)\./,
                );
                expect(status, output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "reports an unused exception for a rule the compile owns, but not for one pack",
        () => {
            const input = fixture(8);
            try {
                setExceptions(input, [
                    { rule: "compile.note-warning", address: "lore-n0", reason: "Example." },
                ]);
                const full = runCli(input, ["package", "compile"]);
                expect(full.output).toContain("[config.exception-unused]");
                expect(full.status, full.output).toBe(0);
                const partial = runCli(input, ["package", "compile", "journals"]);
                expect(partial.output).not.toContain("[config.exception-");
                expect(partial.status, partial.output).toBe(0);
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});
