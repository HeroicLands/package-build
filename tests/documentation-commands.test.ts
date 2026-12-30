/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import * as diagnostics from "../engine/diagnostics.mjs";
import { readDocumentationCommands } from "../engine/documentation-commands.mjs";

const source = (commands: string, extra = "") =>
    `---\ncommands:\n${commands}\n${extra}---\n\n# Commands\n\n## Check\n`;
const read = (text: string) =>
    readDocumentationCommands({
        source: text,
        file: "docs/commands.md",
        packageJson: { scripts: { check: "node tools/check.mjs" } },
        exists: (file: string) => file === "tools/check.mjs",
    });

describe("declared documentation commands", () => {
    it("reads npm and file identities with their authored positions", () => {
        const result = read(
            source(
                "  - name: npm run check\n    script: check\n    anchor: check\n  - name: node tools/check.mjs\n    file: tools/check.mjs",
            ),
        );
        expect(result.findings).toEqual([]);
        expect(result.commands.map(({ name }) => name)).toEqual([
            "npm run check",
            "node tools/check.mjs",
        ]);
        expect(result.commands[0].source).toMatchObject({ file: "docs/commands.md", line: 3 });
    });
    it.each([
        "  - name: npm run absent\n    script: absent",
        "  - name: node tools/absent.mjs\n    file: tools/absent.mjs",
        "  - name: both\n    script: check\n    file: tools/check.mjs",
        "  - name: neither",
        "  - name: ''\n    script: check",
        "  - name: check\n    script: check\n    unknown: true",
        "  - name: check\n    script: check\n    anchor: absent",
        "  - name: escape\n    file: ../escape.mjs",
    ])("rejects an invalid declaration at its source", (declaration) => {
        const result = read(source(declaration));
        expect(result.findings.length).toBeGreaterThan(0);
        expect(result.findings[0]).toMatchObject({ file: "docs/commands.md", severity: "error" });
        expect(result.findings[0].line).toBeGreaterThan(1);
        expect(result.commands).toEqual([]);
    });
    it("locates an absent required parent at its containing mapping", () => {
        const result = read("---\ntexinfo: {}\n---\n\n# Manual\n");
        expect(result.findings).toEqual([
            expect.objectContaining({
                file: "docs/commands.md",
                line: 2,
                column: 10,
                severity: "error",
                message: expect.stringContaining("texinfo.parent"),
            }),
        ]);
    });
    it("omits unavailable positions without dropping the declaration error", () => {
        const locate = vi.spyOn(diagnostics, "positionOfYamlPath").mockReturnValue({});
        try {
            expect(read(source("  - name: absent\n    script: missing")).findings).toEqual([
                {
                    file: "docs/commands.md",
                    severity: "error",
                    rule: "frontmatter.command-script-missing",
                    message: 'npm script "missing" does not exist in package.json',
                },
            ]);
        } finally {
            locate.mockRestore();
        }
    });
    it("accepts equivalent pages with no texinfo and validates marked page shapes", () => {
        expect(read(source("  - name: npm run check\n    script: check")).findings).toEqual([]);
        expect(
            read(
                source(
                    "  - name: npm run check\n    script: check",
                    "texinfo: {parent: null, typo: true}\n",
                ),
            ).findings[0].message,
        ).toContain("typo");
    });
});

it("identifies command resolution and YAML errors independently", () => {
    const cases = [
        ["---\ncommands: [\n---\n", "frontmatter.documentation-yaml-syntax"],
        [source("  - name: absent\n    script: absent"), "frontmatter.command-script-missing"],
        [
            source("  - name: absent\n    file: tools/absent.mjs"),
            "frontmatter.command-file-missing",
        ],
        [
            source("  - name: check\n    script: check\n    anchor: absent"),
            "frontmatter.command-anchor-missing",
        ],
    ];
    for (const [text, rule] of cases) {
        expect(read(text).findings[0]).toMatchObject({
            rule,
            file: "docs/commands.md",
            severity: "error",
        });
    }
});
