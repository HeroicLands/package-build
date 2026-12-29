/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolvePackageBuildConfig } from "../config.mjs";
import { readPackConfig } from "../engine/pack-config.mjs";
import { checkCommandDocumentation } from "../engine/command-documentation-check.mjs";

const roots: string[] = [];
afterEach(() =>
    roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);
function fixture() {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "command-docs-"));
    roots.push(rootDir);
    fs.writeFileSync(
        path.join(rootDir, "package.json"),
        JSON.stringify({ scripts: { check: "node tools/check.mjs" } }),
    );
    fs.mkdirSync(path.join(rootDir, "tools"));
    fs.writeFileSync(path.join(rootDir, "tools/check.mjs"), "console.log('check');\n");
    return { rootDir, packageKind: "documentation", packageBuild: {} };
}

describe("command documentation integration", () => {
    it("accepts this repository's documented commands", () => {
        const root = path.resolve(import.meta.dirname, "..");
        const config = readPackConfig(path.join(root, "package-build.config.yaml"));
        expect(checkCommandDocumentation({ config })).toEqual([]);
    }, 60_000);
    it("orders declaration and program findings by bytewise source path", () => {
        const config = fixture();
        for (const name of ["z.md", "A.md", "a-error.md"]) {
            fs.writeFileSync(
                path.join(config.rootDir, name),
                "---\ncommands: [{name: missing, script: absent}]\n---\n",
            );
        }
        const findings = checkCommandDocumentation({ config });
        expect(findings.map(({ file }) => path.relative(config.rootDir, file))).toEqual([
            "A.md",
            "a-error.md",
            "package.json",
            "z.md",
        ]);
        expect(
            findings
                .filter(({ file }) => file.endsWith(".md"))
                .every(
                    ({ line, rule }) => line === 2 && rule === "frontmatter.command-script-missing",
                ),
        ).toBe(true);
    });

    it("rejects malformed declarations and dead references even with documented dynamic commands", () => {
        const config = fixture();
        fs.writeFileSync(
            path.join(config.rootDir, "package.json"),
            JSON.stringify({ scripts: { check: "$RUNNER" } }),
        );
        fs.writeFileSync(
            path.join(config.rootDir, "CONTRIBUTING.md"),
            "---\ncommands: [{name: check, script: check}]\n---\n",
        );
        fs.writeFileSync(
            path.join(config.rootDir, "invalid.md"),
            "---\ncommands: [{name: invalid, script: check, typo: true}]\n---\n",
        );
        fs.mkdirSync(path.join(config.rootDir, "engine"));
        fs.writeFileSync(
            path.join(config.rootDir, "engine/library.mjs"),
            "import '../tools/absent.mjs';\nimport '../tools/check.mjs';\n",
        );
        const findings = checkCommandDocumentation({ config });
        expect(findings).toEqual([
            expect.objectContaining({
                file: path.join(config.rootDir, "engine/library.mjs"),
                line: 1,
                message: 'referenced program "tools/absent.mjs" does not exist',
            }),
            expect.objectContaining({
                file: path.join(config.rootDir, "invalid.md"),
                line: 2,
                message: expect.stringContaining("typo"),
            }),
        ]);
    });

    it("reads declarations from contributor pages without a manual", () => {
        const config = fixture();
        fs.writeFileSync(
            path.join(config.rootDir, "CONTRIBUTING.md"),
            "---\ncommands:\n  - name: npm run check\n    script: check\n---\n\n# Check\n",
        );
        expect(checkCommandDocumentation({ config })).toEqual([]);
    });
    it("accepts command declarations in a dot-directory contributor page", () => {
        const config = fixture();
        const dir = path.join(config.rootDir, ".github");
        fs.mkdirSync(dir);
        fs.writeFileSync(
            path.join(dir, "CONTRIBUTING.md"),
            "---\ncommands: [{name: npm run check, script: check}]\n---\n",
        );
        expect(checkCommandDocumentation({ config })).toEqual([]);
    });
    it.each([".cache", "node_modules", "build", ".github/__tests__"])(
        "ignores declaration evidence under %s",
        (dir) => {
            const config = fixture();
            const folder = path.join(config.rootDir, dir);
            fs.mkdirSync(folder, { recursive: true });
            fs.writeFileSync(
                path.join(folder, "CONTRIBUTING.md"),
                "---\ncommands: [{name: npm run check, script: check}]\n---\n",
            );
            expect(checkCommandDocumentation({ config })).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        severity: "error",
                        message: expect.stringContaining("check"),
                    }),
                ]),
            );
        },
    );
    it.each([
        ["plain", "commands:\n  - name: npm run check\n    script: check"],
        ["quoted", '"commands": [{name: npm run check, script: check}]'],
        ["flow", "{commands: [{name: npm run check, script: check}]}"],
    ])("reads %s YAML command declarations", (_name, declaration) => {
        const config = fixture();
        const file = path.join(config.rootDir, "CONTRIBUTING.md");
        fs.writeFileSync(file, `---\n${declaration}\n---\n\n# Check\n`);
        expect(checkCommandDocumentation({ config })).toEqual([]);
        fs.writeFileSync(
            file,
            `---\n${declaration.replace("script: check", "script: missing")}\n---\n\n# Check\n`,
        );
        expect(checkCommandDocumentation({ config })).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    file,
                    line: _name === "plain" ? 4 : 2,
                    column: declaration.split("\n").at(-1)!.indexOf("script: ") + 9,
                    message: expect.stringContaining("missing"),
                }),
            ]),
        );
    });
    it.each([
        "__tests__/commands.md",
        "commands.test.md",
        "commands.spec.md",
        "fixtures/commands.md",
    ])("ignores fixture declaration %s", (name) => {
        const config = fixture();
        const file = path.join(config.rootDir, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, "---\ncommands: [{name: npm run check, script: check}]\n---\n");
        expect(checkCommandDocumentation({ config })).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    message: expect.stringContaining("check"),
                    severity: "error",
                }),
            ]),
        );
    });
    it.each(["yaml", "yml"])(
        "refuses the documentationExemptions key at its position in %s",
        (extension) => {
            const config = fixture();
            const file = path.join(config.rootDir, `package-build.config.${extension}`);
            fs.writeFileSync(
                file,
                'contentPackage: example\npackageKind: documentation\nauthors: [{name: Writer}]\npackageBuild:\n  documentationExemptions:\n    files:\n      tools/check.mjs: "A reason"\n',
            );
            expect(() => checkCommandDocumentation({ config: readPackConfig(file) })).toThrow(
                new RegExp(`${file}:5:3: error:.*documentationExemptions.*is not a recognized key`),
            );
        },
    );
    it("reports a directory declared as a program at the authored position", () => {
        const config = fixture();
        fs.writeFileSync(
            path.join(config.rootDir, "CONTRIBUTING.md"),
            "---\ncommands:\n  - name: tools\n    file: tools\n---\n\n# Tools\n",
        );
        expect(checkCommandDocumentation({ config })).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    file: path.join(config.rootDir, "CONTRIBUTING.md"),
                    line: 4,
                    severity: "error",
                }),
            ]),
        );
    });
    it.each(["yaml", "yml"])(
        "honors docs-commands exceptions and audits them at their address in %s",
        (extension) => {
            const config = fixture();
            const file = path.join(config.rootDir, `package-build.config.${extension}`);
            fs.writeFileSync(
                file,
                [
                    "contentPackage: example",
                    "packageKind: documentation",
                    "authors: [{name: Writer}]",
                    "exceptions:",
                    "  - rule: commands.script-undeclared",
                    "    address: check",
                    "    reason: A maintainer entry point.",
                    "  - rule: commands.script-undeclared",
                    "    address: missing",
                    "    reason: Reason",
                    "",
                ].join("\n"),
            );
            const lines: string[][] = [];
            const findings = checkCommandDocumentation({
                config: readPackConfig(file),
                summary: (summary) => lines.push(summary),
            });
            expect(findings).toEqual([
                {
                    file,
                    line: 9,
                    column: 5,
                    severity: "warning",
                    rule: "config.exception-unmatched",
                    message: 'exception "missing" matches no npm script',
                },
            ]);
            expect(lines).toEqual([
                [
                    "Exception commands.script-undeclared at check suppressed 1 finding(s).",
                    "Exception commands.script-undeclared at missing suppressed 0 finding(s).",
                    "Exceptions suppressed 1 finding(s) in total.",
                ],
            ]);
        },
    );
    it("refuses the documentationExemptions key", () => {
        const config = fixture();
        expect(() =>
            resolvePackageBuildConfig({
                ...config,
                packageBuild: { documentationExemptions: { scripts: { check: "Reason" } } },
            }),
        ).toThrow(/documentationExemptions/);
    });
});
