/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { convertDocs } from "../engine/docs-texinfo.mjs";
import { resolvePackageBuildConfig } from "../config.mjs";

const page = (shortcode: string, parent: string | null, body: string, commands = "") =>
    `---\ntype: doc\nshortcode: ${shortcode}\nname: {full: ${shortcode}}\ntexinfo: {parent: ${parent === null ? "null" : parent}}\n${commands}---\n\n# ${shortcode}\n\n${body}\n`;
function convert(pages: Record<string, string>, manuals = [{ page: "index.md" }]) {
    const files = {
        "package.json": JSON.stringify({
            name: "fixture",
            version: "1.0.0",
            scripts: { check: "node tools/check.mjs" },
            author: "Writer",
            texinfo: { dircategory: "Tests" },
        }),
        "tools/check.mjs": "console.log('ok');",
        ...pages,
    };
    return convertDocs({
        root: "/fixture",
        manuals,
        epoch: 1700000000,
        read: (file: string) => {
            if (!(file in files)) throw Error(file);
            return files[file];
        },
        exists: (file: string) => file in files,
        isFile: (file: string) => file in files,
        list: (dir: string) => Object.keys(files).filter((file) => file.startsWith(`${dir}/`)),
    });
}
const index = (body: string) => page("intro", null, body);
describe("consumer manuals", () => {
    it("indexes an npm command without bin on a one-page manual", () => {
        const result = convert({
            "docs/index.md": page(
                "intro",
                null,
                "## Check\n\nRun the check.",
                "commands:\n  - name: npm run check\n    script: check\n    anchor: check\n",
            ),
        });
        expect(result.findings.filter((f) => f.severity === "error")).toEqual([]);
        expect(result.manuals[0].texinfo).toContain("@cmindex npm run check");
    });
    it.each<[string, string, number]>([
        ["{parent: null, typo: true}", "unknown texinfo key", 25],
        ["{parent: null, after: other}", "texinfo.after must be a list", 32],
    ])(
        "validates texinfo-only metadata %s at the authored key or value",
        (metadata, message, column) => {
            const result = convert({
                "docs/index.md": index("Opening.").replace("{parent: null}", metadata),
            });
            expect(result.findings).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        file: "docs/index.md",
                        line: 5,
                        column,
                        severity: "error",
                        message: expect.stringContaining(message),
                    }),
                ]),
            );
        },
    );
    it("accepts closed texinfo-only metadata", () => {
        const result = convert({
            "docs/index.md": index("Opening.").replace(
                "{parent: null}",
                "{parent: null, before: [], after: []}",
            ),
        });
        expect(result.findings.filter((finding) => finding.severity === "error")).toEqual([]);
    });
    it("crawls native links, writes internal cross-references and reports each fallback once", () => {
        const result = convert({
            "docs/index.md": index(
                "[[doc-command|Run]] and {@link doc-command#check | check}. {@link external.Symbol | outside}. `[[doc-absent]]`",
            ),
            "docs/command.md": page("command", "intro", "## Check\n\nInstructions."),
        });
        expect(result.findings.filter((f) => f.severity === "error")).toEqual([]);
        expect(result.manuals[0].chapters).toHaveLength(1);
        expect(result.manuals[0].texinfo).toContain("@ref{command");
        expect(result.findings.filter((f) => f.kind === "native-link")).toHaveLength(1);
        expect(result.manuals[0].texinfo).toContain("outside");
    });
    it("preserves literal native syntax and reports distinct prose occurrences", () => {
        const result = convert({
            "docs/index.md": index(
                "{@link external.Symbol | `outside`} and {@link external.Symbol | outside}.\n\n`{@link literal.Symbol}`\n\n```text\n[[doc-literal]]\n```",
            ),
        });
        const reports = result.findings.filter((finding) => finding.kind === "native-link");
        expect(reports).toHaveLength(2);
        expect(reports[0].column).not.toBe(reports[1].column);
        expect(result.manuals[0].texinfo).not.toContain("{@link external.Symbol");
    });
    it("follows a native link whose label wraps across a source line", () => {
        const result = convert({
            "docs/index.md": index("[[doc-command|Command\nreference]]"),
            "docs/command.md": page("command", "intro", "Instructions."),
        });
        expect(result.findings.filter((finding) => finding.severity === "error")).toEqual([]);
        expect(result.manuals[0].chapters).toHaveLength(1);
    });
    it("refuses unreachable marked pages", () => {
        const result = convert({
            "docs/index.md": index("Opening."),
            "docs/lost.md": page("lost", "intro", "Unreachable."),
        });
        expect(result.findings.some((f) => f.kind === "unreached" && f.severity === "error")).toBe(
            true,
        );
    });
    it("accepts two separate manuals without reporting each other's pages", () => {
        const result = convert(
            {
                "docs/index.md": index("Opening."),
                "docs/second.md": page("second", null, "Second manual."),
            },
            [{ page: "index.md" }, { page: "second.md" }],
        );
        expect(result.findings.filter((f) => f.severity === "error")).toEqual([]);
        expect(result.manuals).toHaveLength(2);
    });
    it("validates the optional source root", () => {
        const shared = {
            rootDir: "/fixture",
            packageKind: "documentation",
            packageBuild: { texinfoSource: "assets/content/Guides" },
        };
        expect(resolvePackageBuildConfig(shared).texinfoSource).toBe("assets/content/Guides");
        expect(() =>
            resolvePackageBuildConfig({ ...shared, packageBuild: { texinfoSource: "../outside" } }),
        ).toThrow();
    });
});
