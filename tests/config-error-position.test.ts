/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A configuration error names the **line** its key is on, not just the key.
 *
 * Every check in `content-config.mjs` and `config.mjs` reports through one
 * `fail()`, which knew the offending key's dotted path and nothing about where
 * that path was written. The position is resolvable — the source is YAML and
 * the loader knows which file it read — so it is attached once, at the loader,
 * for all of them.
 *
 * These cases assert the two halves that matter: that the emitted line is the
 * `file:line:column: severity: message` form the rest of the build already
 * uses, and that the position it names is **true** — each case reads the line
 * back out of the file it wrote and requires the key to be on it.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

import { CONFIG_BASENAME, configFromData, locateConfigError } from "../engine/pack-config.mjs";
import { yamlKeyPath, positionOfYamlPath } from "../engine/diagnostics.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The smallest configuration body that resolves, as YAML lines. */
const MINIMAL = [
    "contentPackage: sohl",
    "packageKind: systems",
    "compatibility:",
    '    minimum: "14.359"',
    "stats:",
    "    lastModifiedBy: sohlbuilder00000",
    "packs:",
    "    - name: items",
    "      type: Item",
].join("\n");

/**
 * Write a throwaway repository whose configuration is exactly `text`.
 *
 * @returns The absolute path of the configuration file.
 */
function configFile(text: string, extension = "yaml"): string {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cb-pos-")));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sohl", version: "1.2.3" }),
        "utf8",
    );
    const file = path.join(root, `${CONFIG_BASENAME}.${extension}`);
    fs.writeFileSync(file, text, "utf8");
    return file;
}

/** Resolve a YAML configuration the way the loader does, and return the throw. */
function failureFor(text: string): { err: Error; file: string } {
    const file = configFile(text);
    try {
        configFromData(YAML.parse(text), file);
    } catch (err) {
        return { err: err as Error, file };
    }
    throw new Error("expected the configuration to be rejected");
}

/** The `line:column` a diagnostic names, parsed back out of its message. */
function locatorOf(message: string): { line: number; column: number } {
    const at = /:(\d+):(\d+): error: /.exec(message);
    if (!at) throw new Error(`no line:column locator in: ${message}`);
    return { line: Number(at[1]), column: Number(at[2]) };
}

/** What the file actually holds at a 1-based line and column. */
function textAt(source: string, line: number, column: number): string {
    return source.split("\n")[line - 1].slice(column - 1);
}

/**
 * Load a configuration through the real loader, in a fresh module registry.
 *
 * The loader memoises, so a second configuration in one process would be
 * ignored; resetting the registry gives each case its own loader.
 */
async function loadFresh(file: string): Promise<Error> {
    vi.resetModules();
    vi.stubEnv("PACKAGE_BUILD_CONFIG", file);
    const { loadPackageBuildConfig } = await import("../config.mjs");
    try {
        loadPackageBuildConfig();
    } catch (err) {
        return err as Error;
    }
    throw new Error("expected the configuration to be rejected");
}

afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
});

describe("currentDate locator", () => {
    it.each([
        'currentDate: "datefrom calendar 720 AF"',
        "currentDate: 720.130",
        "currentDate: null",
    ])("locates the explicit invalid setting", (line) => {
        const source = `${MINIMAL}\n${line}\n`;
        const { err } = failureFor(source);
        const at = locatorOf(err.message);
        expect(textAt(source, at.line, at.column)).toContain("currentDate");
    });
});

describe("diagnostic exception locator", () => {
    it("locates the bad address of a later exception at its authored field", () => {
        const source = `${MINIMAL}\nexceptions:\n  - rule: settlement.notes\n    address: place-valid\n    reason: First\n  - rule: settlement.notes\n    address: place--bad\n    reason: Second\n`;
        const { err } = failureFor(source);
        expect(err.message).toContain("`exceptions[1].address` must be a note address pattern");
        const at = locatorOf(err.message);
        expect(textAt(source, at.line, at.column)).toContain("place--bad");
        expect(err.message).toContain("[config.exception-address]");
    });

    it("locates an unknown exception rule at its authored field", () => {
        const source = `${MINIMAL}\nexceptions:\n  - rule: settlement.misspelled\n    address: place-valid\n    reason: Example\n`;
        const { err } = failureFor(source);
        expect(err.message).toContain("[config.exception-unknown-rule]");
        const at = locatorOf(err.message);
        expect(textAt(source, at.line, at.column)).toContain("settlement.misspelled");
    });

    it("locates an unwaivable exception rule at its authored field", () => {
        const source = `${MINIMAL}\nexceptions:\n  - rule: content.table-incomplete\n    address: place-valid\n    reason: Example\n`;
        const { err } = failureFor(source);
        expect(err.message).toContain(
            "`exceptions[0].rule` names content.table-incomplete, which no exception can waive",
        );
        expect(err.message).toContain("[config.exception-unwaivable]");
        const at = locatorOf(err.message);
        expect(textAt(source, at.line, at.column)).toContain("content.table-incomplete");
    });

    it("refuses an exception for a rule only the configuration stage owns at load", () => {
        const source = `${MINIMAL}\nexceptions:\n  - rule: config.list\n    address: place-valid\n    reason: Example\n`;
        const { err } = failureFor(source);
        expect(err.message).toContain(
            "`exceptions[0].rule` names config.list, which no exception can waive",
        );
        expect(err.message).toContain("[config.exception-unwaivable]");
    });

    it("refuses an urban-share exception under the complete population policy at load", () => {
        const source = `${MINIMAL}\npackageBuild:\n  settlementPopulation:\n    mode: complete\nexceptions:\n  - rule: settlement.urban-share\n    address: place-valid\n    reason: Example\n`;
        const { err } = failureFor(source);
        expect(err.message).toContain(
            "`exceptions[0].rule` urban-share is not allowed in complete mode",
        );
        expect(err.message).toContain("[config.exception-urban-share-complete]");
        const at = locatorOf(err.message);
        expect(textAt(source, at.line, at.column)).toContain("settlement.urban-share");
    });
});

describe("yamlKeyPath", () => {
    it("splits a dotted path into map keys", () => {
        expect(yamlKeyPath("site.sections.affliction.title")).toEqual([
            "site",
            "sections",
            "affliction",
            "title",
        ]);
    });

    it("reads a bracketed segment as a sequence index", () => {
        expect(yamlKeyPath("packs[0].name")).toEqual(["packs", 0, "name"]);
        expect(yamlKeyPath("relationships.systems[1].id")).toEqual([
            "relationships",
            "systems",
            1,
            "id",
        ]);
        expect(yamlKeyPath("packs[1].folders[2]")).toEqual(["packs", 1, "folders", 2]);
    });

    it("yields nothing for what is not a path", () => {
        expect(yamlKeyPath("")).toEqual([]);
        expect(yamlKeyPath(undefined as never)).toEqual([]);
    });
});

describe("positionOfYamlPath, addressing the key rather than its value", () => {
    const yaml = ["site:", "    sections:", "        gear: { title: X }", ""].join("\n");

    it("points at the declaring key when asked for it", () => {
        // The value is what a type error is about; the *key* is what a message
        // naming a field sends the reader to look for, and in a flow mapping
        // the two are different columns on the same line.
        expect(
            positionOfYamlPath(yaml, ["site", "sections", "gear", "title"], {
                key: true,
            }),
        ).toEqual({ line: 3, column: 17 });
        expect(positionOfYamlPath(yaml, ["site", "sections", "gear", "title"])).toEqual({
            line: 3,
            column: 24,
        });
    });

    it("still yields nothing when the key is not there", () => {
        expect(
            positionOfYamlPath(yaml, ["site", "sections", "nope"], {
                key: true,
            }),
        ).toEqual({});
    });
});

describe("a configuration error carries the position of its key", () => {
    it("locates an unrecognised key, path first", () => {
        const text = `${MINIMAL}\nsite:\n    notfound: { tagline: T, sitenoun: S, sitenown: Nope }\n`;
        const { err, file } = failureFor(text);

        expect(err.message).toBe(
            `${file}:11:42: error: package-build config: ` +
                "`site.notfound.sitenown` is not a recognized option " +
                "(expected one of: tagline, sitenoun, heroimage, links). [config.unknown-key]",
        );
        const { line, column } = locatorOf(err.message);
        expect(textAt(text, line, column)).toMatch(/^sitenown/);
    });

    it("locates a wrong-typed value nested in a sequence", () => {
        const text = `${MINIMAL}\n    - name: 42\n      type: Item\n`;
        const { err } = failureFor(text);

        expect(err.message).toContain("`packs[1].name` must be a non-empty string.");
        const { line, column } = locatorOf(err.message);
        expect(textAt(text, line, column)).toMatch(/^name: 42/);
    });

    it("names the mapping a required key is missing from", () => {
        // There is no node for a key that was never written, so the position
        // names the entry that lacks it — the mapping the reader must edit —
        // rather than defaulting to a line that is not wrong.
        const text = `${MINIMAL}\n    - type: Item\n`;
        const { err } = failureFor(text);

        expect(err.message).toContain("`packs[1].name` must be a non-empty string.");
        const { line, column } = locatorOf(err.message);
        expect(textAt(text, line, column)).toMatch(/^type: Item/);
    });

    it("locates a `verified` build declared below the package's own `minimum`", () => {
        const text = MINIMAL.replace(
            '    minimum: "14.359"\n',
            '    minimum: "14.359"\n    verified: "14.356"\n',
        );
        const { err } = failureFor(text);

        expect(err.message).toContain(
            "`compatibility.verified` declares `14.356`, below " +
                "`compatibility.minimum`'s `14.359`",
        );
        const { line, column } = locatorOf(err.message);
        expect(textAt(text, line, column)).toMatch(/^verified: "14\.356"/);
    });

    it("drops the position, keeping the file, for a missing top-level key", () => {
        const text = `${MINIMAL.split("\n").slice(0, 6).join("\n")}\n`;
        const { err, file } = failureFor(text);

        expect(err.message).toBe(
            `${file}: error: package-build config: \`packs\` must be an array. [config.list]`,
        );
    });

    it("locates a key in the reserved packageBuild section", async () => {
        const text = `${MINIMAL}\npackageBuild:\n    container:\n        stages:\n            qa: { port: "30000" }\n`;
        const file = configFile(text);
        const err = await loadFresh(file);

        expect(err.message).toBe(
            `${file}:13:19: error: package-build config: ` +
                "`packageBuild.container.stages.qa.port` must be a number. [config.number]",
        );
        const { line, column } = locatorOf(err.message);
        expect(textAt(text, line, column)).toMatch(/^port/);
    });

    it("locates it through the loader, not only through configFromData", async () => {
        const text = `${MINIMAL}\nskipDirectories: nope\n`;
        const file = configFile(text);
        const err = await loadFresh(file);

        expect(err.message).toBe(
            `${file}:10:1: error: package-build config: ` +
                "`skipDirectories` must be an array. [config.list]",
        );
    });
});

describe("what cannot be located", () => {
    it("reports a missing Foundry core floor at the configuration file", () => {
        const text = MINIMAL.replace(/compatibility:\n    minimum: "14\.359"\n/, "");
        const { err, file } = failureFor(text);
        expect(err.message).toBe(
            `${file}: error: package-build config: ` +
                "`compatibility.minimum` is required for a Foundry package. [config.compatibility-minimum-required]",
        );
    });

    it("keeps the file and drops the position for an .mjs configuration", async () => {
        // There is no YAML text to resolve a key path against, and parsing JS
        // source as YAML would resolve some paths to positions that are not
        // there — which is worse than no position at all.
        const entry = path.join(HERE, "..", "content-config.mjs").split(path.sep).join("/");
        const file = configFile(
            [
                `import { defineConfig } from "file://${entry}";`,
                "export default defineConfig({",
                `    rootDir: ${JSON.stringify(os.tmpdir())},`,
                '    foundryPackage: "sohl",',
                '    contentPackage: "sohl",',
                '    packageKind: "systems",',
                '    packs: "nope",',
                "});",
            ].join("\n"),
            "mjs",
        );
        const err = await loadFresh(file);

        expect(err.message).toBe(
            `${file}: error: package-build config: \`packs\` must be an array. [config.list]`,
        );
        // A dropped field must not leave an empty one behind: `file::` is a
        // malformed locator that no parser resolves.
        expect(err.message).not.toContain("::");
    });

    it("leaves an error that names no field alone", () => {
        const err = locateConfigError(new Error("something else"), "x.yaml");
        expect(err.message).toBe("something else");
    });

    it("decorates once, however many boundaries it crosses", () => {
        const text = `${MINIMAL}\n    - name: 42\n      type: Item\n`;
        const { err } = failureFor(text);
        const again = locateConfigError(err, "package-build.config.yaml");
        expect(again.message).toBe(err.message);
    });
});

describe("settlement population locator", () => {
    it("locates an invalid urban share at its authored key", () => {
        const source = `${MINIMAL}\npackageBuild:\n    settlementPopulation:\n        urbanShare: 1.2\n`;
        const { err, file } = failureFor(source);
        const at = locatorOf(err.message);
        expect(textAt(source, at.line, at.column)).toMatch(/^urbanShare:/);
        expect(err.message).toContain(`${file}:${at.line}:${at.column}: error:`);
        expect(err.message).toContain("must be a finite fraction from 0 to 1");
    });
});
