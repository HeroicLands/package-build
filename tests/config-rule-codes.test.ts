/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import * as YAML from "yaml";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { resolvePackageBuildConfig, checkHomepage } from "../config.mjs";
import { readPackConfig } from "../engine/pack-config.mjs";
import { CONFIG_DIAGNOSTIC_RULES } from "../engine/rules-config.mjs";
import { subprocessTimeout } from "./subprocess-timeout.js";

function failure(run: () => unknown): Error & { rule?: string; line?: number; column?: number } {
    try {
        run();
    } catch (error) {
        return error as Error & { rule?: string; line?: number; column?: number };
    }
    throw new Error("Expected a configuration error");
}

const shared = (packageBuild: Record<string, unknown>) => ({
    rootDir: "/repo",
    packageKind: "systems",
    foundryPackage: "sohl",
    packageBuild,
});

describe("configuration diagnostic CLI", () => {
    const cli = path.resolve("bin/package-build.mjs");
    function run(yaml: string, homepage?: string) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "config-rule-cli-"));
        const pkg = path.join(root, "package.json");
        fs.writeFileSync(
            pkg,
            JSON.stringify(
                { name: "demo", version: "1.0.0", ...(homepage === undefined ? {} : { homepage }) },
                null,
                2,
            ),
        );
        const config = path.join(root, "package-build.config.yaml");
        fs.writeFileSync(config, yaml);
        const child = spawnSync(process.execPath, [cli, "site", "build"], {
            cwd: root,
            env: { ...process.env, PACKAGE_BUILD_CONFIG: config },
            encoding: "utf8",
        });
        return { pkg, child };
    }
    const base = "contentPackage: demo\npackageKind: documentation\nauthors: [{name: Demo}]\n";
    it.each([
        [undefined, "", "config.homepage-required"],
        ["not a url", "", "config.homepage-url"],
        ["https://example.com/other/", "", "config.homepage-package-path"],
        ["https://example.com/other/", 'site: {base: "/"}\n', "config.homepage-base"],
    ])(
        "reports homepage %s as %s with its code in the package manifest",
        (homepage, extra, rule) => {
            const { child } = run(base + extra, homepage);
            expect(child.status).not.toBe(0);
            const line = child.stderr.split("\n").find((entry) => entry.includes(`[${rule}]`));
            expect(line).toBeDefined();
            expect(line).toMatch(/^package\.json(?::\d+:\d+)?: error:/);
        },
    );

    it("reports an unresolved YAML tag as a located warning", () => {
        const { child } = run(
            base.replace("contentPackage: demo", "contentPackage: !private demo") +
                "duplicate: a\nduplicate: b\n",
            "https://example.com/demo/",
        );
        const line = child.stderr.split("\n").find((entry) => entry.includes("[config.yaml-tag]"));
        expect(line).toMatch(/package-build\.config\.yaml:1:\d+: warning:/);
        expect(child.stderr).not.toContain("YAMLWarning");
    });

    it.each([
        ["name: [broken\n", "config.yaml-syntax"],
        ["name: x\nname: y\n", "config.yaml-duplicate-key"],
        ["name: *missing\n", "config.yaml-unresolved-alias"],
        [`a: &a [x]\nb: [${Array(110).fill("*a").join(",")}]\n`, "config.yaml-alias-limit"],
    ])("prints a coded YAML failure on one diagnostic line", (yaml, rule) => {
        const { child } = run(yaml);
        expect(child.status).not.toBe(0);
        const lines = child.stderr.split("\n").filter((entry) => entry.includes(`[${rule}]`));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/^package-build\.config\.yaml(?::\d+:\d+)?: error:/);
        expect(lines[0]).toMatch(new RegExp(`\\[${rule.replace(".", "\\.")}\\]$`));
    });

    it("locates a code configuration homepage in its own file", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "config-mjs-cli-"));
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "demo", version: "1.0.0" }),
        );
        const config = path.join(root, "package-build.config.mjs");
        fs.writeFileSync(
            config,
            `homepage: { break homepage; }
export default { rootDir: ${JSON.stringify(root)}, contentPackage: "demo", packageKind: "documentation", authors: [{ name: "Demo" }], homepage: "bad", site: { base: "" } };`,
        );
        const child = spawnSync(process.execPath, [cli, "site", "build"], {
            cwd: root,
            env: { ...process.env, PACKAGE_BUILD_CONFIG: config },
            encoding: "utf8",
        });
        expect(child.stderr).toMatch(
            /package-build\.config\.mjs: error:.*\[config\.homepage-url\]/,
        );
    });

    it("reports collection keys without a process warning", () => {
        const { child } = run("? [a, b]\n: value\n");
        expect(child.stderr).toMatch(
            /package-build\.config\.yaml:1:3: warning:.*\[config\.yaml-collection-key\]/,
        );
        expect(child.stderr).not.toContain("Warning:");
    });

    it("treats quoted merge keys as ordinary YAML keys", () => {
        const { child } = run('%YAML 1.1\n---\nx: { "<<": 3 }\n');
        expect(child.stderr).not.toContain("config.yaml-merge-source");
    });

    it("reports object-valued YAML timestamp keys without a process warning", () => {
        const { child } = run("%YAML 1.1\n---\n2001-01-01: value\n");
        expect(child.stderr).toMatch(
            /package-build\.config\.yaml:3:1: warning:.*\[config\.yaml-object-key\]/,
        );
        expect(child.stderr).not.toContain("Warning:");
    });

    it(
        "does not warn when a YAML set or ordered map retains object keys",
        () => {
            for (const yaml of [
                "%YAML 1.1\n---\nvalue: !!set { ? [a, b] : null }\n",
                "%YAML 1.1\n---\nvalue: !!omap [ { ? [a, b] : c } ]\n",
            ]) {
                const { child } = run(yaml);
                expect(child.stderr).not.toContain("config.yaml-collection-key");
                expect(child.stderr).not.toContain("Warning:");
            }
        },
        subprocessTimeout(2),
    );

    it(
        "matches ordered-map and set handling of merge-like keys",
        () => {
            for (const key of ["<<", '"<<"']) {
                const ordered = run(`%YAML 1.1\n---\nvalue: !!omap [ { ${key}: 3 } ]\n`);
                expect(ordered.child.stderr).not.toContain("config.yaml-merge-source");
            }
            const quotedSet = run('%YAML 1.1\n---\nvalue: !!set { "<<": null }\n');
            expect(quotedSet.child.stderr).not.toContain("config.yaml-merge-source");
            const plainSet = run("%YAML 1.1\n---\nvalue: !!set { <<: null }\n");
            expect(plainSet.child.stderr).toMatch(
                /package-build\.config\.yaml:3:\d+: error:.*\[config\.yaml-merge-source\]/,
            );
        },
        subprocessTimeout(4),
    );

    it("distinguishes an invalid YAML merge source", () => {
        const { child } = run("%YAML 1.1\n---\nx: { <<: 3 }\n");
        expect(child.stderr).toMatch(
            /package-build\.config\.yaml:3:\d+: error:.*\[config\.yaml-merge-source\]/,
        );
        expect(child.stderr).not.toContain("config.yaml-alias-limit");
    });

    it("reports a filesystem read failure with its code and reason through the CLI", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "config-directory-cli-"));
        const child = spawnSync(process.execPath, [cli, "site", "build"], {
            cwd: root,
            env: { ...process.env, PACKAGE_BUILD_CONFIG: root },
            encoding: "utf8",
        });
        expect(child.status).not.toBe(0);
        expect(child.stderr).toContain("[config.file-unreadable]");
        expect(child.stderr).toContain("EISDIR");
    });
});

describe("package configuration rule codes", () => {
    it("distinguishes unknown keys and invalid value shapes at their producers", () => {
        const unknown = failure(() =>
            resolvePackageBuildConfig(shared({ bundle: { entrypoint: "x" } })),
        );
        const mapping = failure(() => resolvePackageBuildConfig(shared({ bundle: "x" })));
        const boolean = failure(() =>
            resolvePackageBuildConfig(
                shared({ e2e: { build: { web: { script: "x", recreate: 2 } } } }),
            ),
        );
        expect([unknown.rule, mapping.rule, boolean.rule]).toEqual([
            "config.unknown-key",
            "config.mapping",
            "config.boolean",
        ]);
        expect(unknown.message).toContain("entrypoint");
    });

    it("uses distinct homepage conditions", () => {
        expect(failure(() => checkHomepage(null, "demo")).rule).toBe("config.homepage-required");
        expect(failure(() => checkHomepage("not a url", "demo")).rule).toBe("config.homepage-url");
        expect(failure(() => checkHomepage("https://example.com/other/", "demo")).rule).toBe(
            "config.homepage-package-path",
        );
    });

    it("locates malformed YAML and preserves its syntax rule", () => {
        const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "config-rule-")));
        const file = path.join(root, "package-build.config.yaml");
        fs.writeFileSync(file, "contentPackage: [unfinished\n");
        const error = failure(() => readPackConfig(file));
        expect(error.rule).toBe("config.yaml-syntax");
        expect(error.message).toMatch(/package-build\.config\.yaml:\d+:\d+: error: /);
        expect(error.message).toContain("[config.yaml-syntax]");
        expect(error.line).toBeGreaterThan(0);
        expect(error.column).toBeGreaterThan(0);
    });

    it("declares every code used in this packet once", () => {
        const declarations = CONFIG_DIAGNOSTIC_RULES.map(({ code }) => code);
        expect(new Set(declarations).size).toBe(declarations.length);
        const source = ["config.mjs", "engine/pack-config.mjs"]
            .map((file) => fs.readFileSync(file, "utf8"))
            .join("\n");
        for (const [literal] of source.matchAll(/"config\.[a-z0-9-]+"/g)) {
            expect(declarations).toContain(JSON.parse(literal));
        }
    });
});

describe("configuration loader diagnostics", () => {
    function yamlFile(text: string): string {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "config-yaml-rule-"));
        const file = path.join(root, "package-build.config.yaml");
        fs.writeFileSync(file, text);
        return file;
    }

    it("resolves many missing aliases in one ordered traversal", () => {
        const resolve = vi.spyOn(YAML.Alias.prototype, "resolve");
        try {
            const file = yamlFile(`values: [${Array(2500).fill("*missing").join(",")}]\n`);
            const error = failure(() => readPackConfig(file));
            expect(error.rule).toBe("config.yaml-unresolved-alias");
            expect(resolve).not.toHaveBeenCalled();
        } finally {
            resolve.mockRestore();
        }
    });

    it("respects anchor redefinitions and self-references", () => {
        const file = yamlFile(
            "a: &x one\nb: *x\nc: &x two\nd: *x\ne: &self [*self]\nmissing: *later\nlater: &later value\n",
        );
        const error = failure(() => readPackConfig(file));
        expect(error.rule).toBe("config.yaml-unresolved-alias");
        expect(error.message).toContain("*later");
        expect((error as Error & { findings: unknown[] }).findings).toHaveLength(1);
    });

    it("reports a duplicate key separately from malformed syntax on a single diagnostic line", () => {
        const duplicate = failure(() => readPackConfig(yamlFile("name: x\nname: y\n")));
        expect(duplicate.rule).toBe("config.yaml-duplicate-key");
        expect(duplicate.message.split("\n")).toHaveLength(1);
        expect(duplicate.message).toMatch(/:2:1: error: .* \[config\.yaml-duplicate-key\]$/);
        const malformed = failure(() => readPackConfig(yamlFile("name: [broken\n")));
        expect(malformed.rule).toBe("config.yaml-syntax");
        expect(malformed.message.split("\n")).toHaveLength(1);
        expect(malformed.message).toMatch(/:\d+:\d+: error: .* \[config\.yaml-syntax\]$/);
    });

    it("distinguishes an unresolved alias and alias expansion failure", () => {
        const alias = failure(() => readPackConfig(yamlFile("name: *missing\n")));
        expect(alias.rule).toBe("config.yaml-unresolved-alias");
        expect(alias.message).toMatch(/:1:7: error: .* \[config\.yaml-unresolved-alias\]$/);
        const expansion = failure(() =>
            readPackConfig(yamlFile(`a: &a [x]\nb: [${Array(110).fill("*a").join(",")} ]\n`)),
        );
        expect(expansion.rule).toBe("config.yaml-alias-limit");
        expect(expansion.message).toContain("[config.yaml-alias-limit]");
    });

    it("retains the system error for a file that cannot be read", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "config-absent-"));
        const missing = path.join(root, "missing.yaml");
        const error = failure(() => readPackConfig(missing)) as Error & {
            rule?: string;
            code?: string;
        };
        expect(error.rule).toBe("config.file-unreadable");
        expect(error.code).toBe("ENOENT");
        expect(error.message).toContain("ENOENT");
        expect(error.message).toContain("[config.file-unreadable]");
    });
});
