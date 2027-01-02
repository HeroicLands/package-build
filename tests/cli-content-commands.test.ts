/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The content commands run against a content tree.
 *
 * This repository ships no content, so nothing here had ever *run*
 * `package-build lint` or `package-build site` over a tree — every test called
 * the engine functions directly, with arguments a test supplies. So when
 * `walkMarkdownTree` stopped defaulting its scope, two CLI callers that
 * had been living on that default broke, and the whole suite stayed green:
 * `lint` and `site` failed on the first note for every consumer.
 *
 * These tests are cheap and shallow on purpose. They do not check what the
 * commands report — other suites do that. They check that the commands *reach*
 * the content at all.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";
import { fixture as sessionFixture } from "./content-session-fixture.js";
const PKG_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLI = path.join(PKG_ROOT, "bin", "package-build.mjs");

let root: string;

beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "cli-content-"));
    fs.mkdirSync(path.join(root, "assets", "content", "Templates"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sohl", version: "1.0.0" }),
    );
    fs.writeFileSync(
        path.join(root, "package-build.config.yaml"),
        `contentPackage: sohl
packageKind: systems
compatibility:
    minimum: "14"
    verified: "14.367"
stats:
    lastModifiedBy: clitestbuild000000
systems:
    sohl:
        compatibility: { verified: "0.9.0" }
itemBuilders: [sohl]
skipDirectories: [Templates]
packs:
    - { name: items, label: Items, type: Item, system: sohl, default: true }
    - { name: journals, label: Journals, type: JournalEntry }
`,
    );
    const note = (name: string, code: string) =>
        `---\nname:\n  full: ${name}\ndescription: A ${name}.\nid: ${code.padEnd(16, "x")}\n` +
        `shortcode: ${code}\ntype: miscgear\ndata: {category: cooking}\nsohl:\n  templatePriority: 0\n  quality: 0\n` +
        `  durability: 2\n  value: 6\n  weight: 3\n---\n\nProse.\n`;
    fs.writeFileSync(path.join(root, "assets", "content", "Bowl.md"), note("Bowl", "bowl"));
    // A note the configured scope excludes, so a command that ignores the
    // scope reads a file it was told not to.
    fs.writeFileSync(
        path.join(root, "assets", "content", "Templates", "Skeleton.md"),
        note("Skeleton", "skel"),
    );
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

/** Run one content command against the fixture tree. */
function run(...args: string[]): string {
    const r = spawnSync(process.execPath, [CLI, ...args], {
        cwd: root,
        env: { ...process.env, PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml") },
        encoding: "utf8",
    });
    return `${r.stdout ?? ""}${r.stderr ?? ""}`;
}

describe("character creation reference warnings", () => {
    it.each([["lint"], ["content", "build", "--calendaria-version", "1.4.2"]])(
        "reports one warning for a missing reference through %s",
        (...args) => {
            const input = sessionFixture();
            const file = path.join(input.config.paths.content, "MissingChargen.md");
            fs.writeFileSync(
                file,
                `---\ntype: lore\nsubType: culture\nshortcode: missingfolk\nname: {full: Missing Folk}\ndata:\n  occupations:\n    - {key: porter, name: Porter, description: Carries goods., skills: [missing]}\n---\n\nText.\n`,
            );
            try {
                const result = spawnSync(process.execPath, [CLI, ...args], {
                    cwd: input.root,
                    env: {
                        ...process.env,
                        PACKAGE_BUILD_CONFIG: input.configFile,
                    },
                    encoding: "utf8",
                });
                expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
                const warnings = `${result.stdout ?? ""}\n${result.stderr ?? ""}`
                    .split("\n")
                    .filter((line) => line.includes("[chargen.unresolved]"));
                expect(warnings).toHaveLength(1);
                if (args[0] === "content")
                    expect(
                        fs.existsSync(
                            path.join(input.config.paths.contentIndex, ".publication-ready"),
                        ),
                    ).toBe(true);
                expect(warnings[0]).toMatch(
                    /(?:^|[/\\])MissingChargen\.md:8:73: warning: Address sessionproof-note-skill-missing does not resolve to a note \[chargen\.unresolved\]$/,
                );
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});

it(
    "reports a missing secret relationship in the complete build",
    () => {
        const input = sessionFixture();
        fs.writeFileSync(
            path.join(input.config.paths.content, "MissingGovernment.md"),
            "---\ntype: place\nsubType: region\nshortcode: missinggovernment\nname: {full: Missing Government}\ndata:\n  government: {ref: affiliation-absent, spoiler: true}\n---\n\nA place.\n",
        );
        try {
            const result = spawnSync(
                process.execPath,
                [CLI, "content", "build", "--calendaria-version", "1.4.2"],
                {
                    cwd: input.root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                    encoding: "utf8",
                },
            );
            const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
            expect(result.status, output).toBe(0);
            expect(output.match(/warning: Government references a missing target/g)).toHaveLength(
                1,
            );
            expect(output).toContain("[population.spoiler-relation-unresolved]");
        } finally {
            fs.rmSync(input.root, { recursive: true, force: true });
        }
    },
    subprocessTimeout(2),
);

describe("inline name references in the complete build", () => {
    it.each([
        ["place-missing", 0, "warning", "name.ref-unresolved"],
        ["place-BAD", 1, "error", "name.ref-invalid"],
    ])(
        "reports %s without changing its authored name",
        (target, status, severity, rule) => {
            const input = sessionFixture();
            const file = path.join(input.config.paths.content, "NamedPlace.md");
            fs.writeFileSync(
                file,
                `---\ntype: lore\nsubType: history\nshortcode: namedplace\nname: {full: Named Place}\n---\n\nThe [Unwritten Haven]{.name ref=${target}} awaits.\n`,
            );
            try {
                const result = spawnSync(
                    process.execPath,
                    [CLI, "content", "build", "--calendaria-version", "1.4.2"],
                    {
                        cwd: input.root,
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: input.configFile },
                        encoding: "utf8",
                    },
                );
                const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
                expect(result.status, output).toBe(status);
                expect(output).toContain(
                    status === 0 ?
                        `${severity}: ref "${target}"`
                    :   `${severity}: ref= must be a full note address`,
                );
                expect(output).toContain(`[${rule}]`);
                if (status === 0) {
                    expect(
                        fs.existsSync(
                            path.join(input.config.paths.contentIndex, ".publication-ready"),
                        ),
                    ).toBe(true);
                    const journalDir = path.join(input.config.paths.packJson, "journals");
                    const pages = fs
                        .readdirSync(journalDir)
                        .filter((name) => name.endsWith(".json"))
                        .map((name) => fs.readFileSync(path.join(journalDir, name), "utf8"))
                        .join("\n");
                    expect(pages).toContain("Unwritten Haven");
                }
            } finally {
                fs.rmSync(input.root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});

describe("a content command reaches the content", () => {
    it(
        "documents the selected-note SQL option on content check",
        () => {
            expect(run("content", "check", "--help")).toContain("--notes");
            expect(run("content", "build", "--help")).not.toContain("--notes");
            expect(run("content", "check", "--calendaria-version", "1.4.2", "--notes")).toMatch(
                /Not enough arguments following: notes/,
            );
        },
        subprocessTimeout(3),
    );

    it("documents the mirror token file in dependency help", () => {
        expect(run("deps", "--help")).toContain("PACKAGE_BUILD_FORGE_TOKEN_FILE");
    });

    it(
        "analyzes one note with positioned, optional prose suggestions",
        () => {
            const file = path.join(root, "assets", "content", "Prose.md");
            fs.writeFileSync(
                file,
                "---\nshortcode: utilization\n---\n\nThe utilization is high.\n",
            );
            try {
                const result = spawnSync(
                    process.execPath,
                    [CLI, "prose", "lint", file, "--rules", "simplify"],
                    {
                        cwd: root,
                        env: {
                            ...process.env,
                            PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
                        },
                        encoding: "utf8",
                    },
                );
                expect(result.status).toBe(0);
                expect(result.stderr).toMatch(
                    /Prose\.md:5:5: warning: retext-simplify\/utilization:/,
                );
                expect(result.stderr).toContain('expected=["use"]');
                const gated = spawnSync(
                    process.execPath,
                    [CLI, "prose", "lint", file, "--rules", "simplify", "--fail-on-warning"],
                    {
                        cwd: root,
                        env: {
                            ...process.env,
                            PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
                        },
                        encoding: "utf8",
                    },
                );
                expect(gated.status).toBe(1);
            } finally {
                fs.rmSync(file, { force: true });
            }
        },
        subprocessTimeout(2),
    );

    it(
        "scores one note without failing unless band failure is explicitly requested",
        () => {
            const file = path.join(root, "assets", "content", "Prose.md");
            const scoreConfig = path.join(root, "package-build.score.config.yaml");
            fs.writeFileSync(file, "The cat sat on the mat. The dog ran to the gate.\n");
            try {
                const args = [CLI, "prose", "score", file, "--min-words", "5"];
                const result = spawnSync(process.execPath, args, {
                    cwd: root,
                    env: {
                        ...process.env,
                        PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
                    },
                    encoding: "utf8",
                });
                expect(result.status).toBe(0);
                expect(result.stdout).toContain("flesch=");
                expect(result.stdout).toContain("coverage=");
                expect(result.stdout).toContain("Total: 1 scored");
                fs.writeFileSync(
                    scoreConfig,
                    fs.readFileSync(path.join(root, "package-build.config.yaml"), "utf8") +
                        "\npackageBuild:\n  proseScore:\n    bands:\n      flesch: { max: 80 }\n",
                );
                const gated = spawnSync(process.execPath, [...args, "--fail-outside"], {
                    cwd: root,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: scoreConfig },
                    encoding: "utf8",
                });
                expect(gated.status).toBe(1);
                expect(gated.stderr).toContain("prose-score/band:");
            } finally {
                fs.rmSync(file, { force: true });
                fs.rmSync(scoreConfig, { force: true });
            }
        },
        subprocessTimeout(2),
    );

    it.each(["lint", "links", "site"])(
        "`package-build %s` states the walk's scope",
        (cmd) => {
            // The failure this exists for: a caller that omits `skipDirectories`
            // throws on the first note, so the command reports nothing about the
            // tree and its exit code is the only symptom.
            expect(run(cmd)).not.toMatch(/requires `skipDirectories`/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "honours the configured scope rather than reading every file",
        () => {
            // `Templates/` is excluded by the configuration. A command that fell
            // back to an ambient default — or to none — would compile the skeleton
            // note that directory exists to keep out.
            const out = run("lint");

            expect(out).not.toMatch(/Skeleton/);
            expect(out).toMatch(
                /Stage timings: index \d+\.\d ms; SQL \d+\.\d ms; validation \d+\.\d ms\./,
            );
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

/*
 * Every check reads the content index now, so every one of them meets the note
 * the index cannot record — and none of them may be silenced by it.
 */
describe("a note the content index cannot record", () => {
    let bad: string;

    beforeAll(() => {
        bad = path.join(root, "assets", "content", "Legacy.md");
        fs.writeFileSync(
            bad,
            "---\nname:\n  full: Legacy\ndescription: A legacy note.\n" +
                "id: legacyxxxxxxxxxx\nshortcode: legacy\ntype: miscgear\npackage: sohl\ndata: {category: cooking}\n" +
                "sohl:\n  templatePriority: 0\n  quality: 0\n  durability: 2\n" +
                "  value: 6\n  weight: 3\n---\n\nProse.\n",
        );
    });
    afterAll(() => fs.rmSync(bad, { force: true }));

    it.each(["lint", "links"])(
        "`package-build %s` reports it with a position and still reads the tree",
        (cmd) => {
            const out = run(...cmd.split(" "));

            // Located and correctly advised — `package:` is retired, not
            // renamed — rather than a bare abort.
            expect(out).toMatch(
                /Legacy\.md:\d+:\d+: error: `package: sohl` is not a frontmatter field/,
            );
            // And the rest of the tree was still read: the one good note is
            // counted. (Each command words its tally differently — "1 notes:"
            // from `links`, "across 1 note(s)" from the other two.)
            expect(out).toMatch(/\b1 note/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("a note whose frontmatter cannot be parsed", () => {
    let bad: string;

    beforeAll(() => {
        bad = path.join(root, "assets", "content", "Malformed.md");
        fs.writeFileSync(
            bad,
            "---\nname: Malformed\nshortcode: malformed\ntype: miscgear\n" +
                "sohl: { system: { commonSkills: [ } }\n---\n\nProse.\n",
        );
    });
    afterAll(() => fs.rmSync(bad, { force: true }));

    it.each([["lint"], ["links"], ["package", "compile"]])(
        "`package-build %s` reports the parse error and exits nonzero",
        (...args) => {
            const result = spawnSync(process.execPath, [CLI, ...args], {
                cwd: root,
                env: {
                    ...process.env,
                    PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
                },
                encoding: "utf8",
            });
            const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

            expect(result.status, output).toBe(1);
            expect(output).toMatch(/Malformed\.md:5:\d+: error: YAML parse error:/);
            expect(output).not.toMatch(/\[WARN\]: YAML parse error/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
