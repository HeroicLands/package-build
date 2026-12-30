/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildInfo } from "../engine/info-build.mjs";

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "info-input-protection-"));
const markdown =
    "---\ntype: doc\nshortcode: guide\nname: {full: Guide}\ntexinfo: {parent: null}\n---\n\n# Guide\n\nInstructions.\n";
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }));
beforeEach(() => vi.stubEnv("SOURCE_DATE_EPOCH", "1700000000"));
afterEach(() => vi.unstubAllEnvs());
function fixture(source: string, page = "index.md", body = markdown) {
    const rootDir = fs.mkdtempSync(path.join(scratch, "consumer-"));
    const input = path.join(rootDir, source, page);
    fs.mkdirSync(path.dirname(input), { recursive: true });
    fs.writeFileSync(input, body);
    fs.writeFileSync(
        path.join(rootDir, "package.json"),
        JSON.stringify({ name: "consumer", version: "1.0.0", author: "Writer" }),
    );
    return {
        input,
        config: {
            rootDir,
            contentPackage: "consumer",
            packageKind: "documentation",
            packageBuild: { texinfoSource: source, texinfo: [{ page }] },
        },
    };
}
const tools = () => ({ status: 0, stdout: "makeinfo (GNU texinfo) 7.3\n", stderr: "" });

describe("manual input protection", () => {
    it.each([false, true])(
        "preserves existing build/docs on success and failure (failure=%s)",
        (failure) => {
            const { config } = fixture("manual");
            const sentinel = path.join(config.rootDir, "build/docs/typedoc.md");
            fs.mkdirSync(path.dirname(sentinel), { recursive: true });
            fs.writeFileSync(sentinel, "TypeDoc output");
            if (failure) {
                fs.writeFileSync(
                    path.join(config.rootDir, "manual/lost.md"),
                    markdown
                        .replace("shortcode: guide", "shortcode: lost")
                        .replace("parent: null", "parent: guide"),
                );
            }
            const result = buildInfo({ config, texinfoOnly: true });
            expect(result.findings.some((finding) => finding.severity === "error")).toBe(failure);
            expect(fs.readFileSync(sentinel, "utf8")).toBe("TypeDoc output");
            if (!failure)
                expect(result.files).toContain(
                    path.join(config.rootDir, "build/texinfo/consumer.texi"),
                );
        },
    );
    it.each([
        ["build", "texinfo/index.md"],
        ["build", "info/index.md"],
        ["build/texinfo", "index.md"],
        ["build/texinfo/source", "index.md"],
        ["build/info/source", "index.md"],
    ])("rejects overlapping source %s/%s before either output is removed", (source, page) => {
        for (const check of [false, true]) {
            const { input, config } = fixture(source, page);
            const sentinel = path.join(config.rootDir, "build/texinfo/keep.txt");
            fs.mkdirSync(path.dirname(sentinel), { recursive: true });
            fs.writeFileSync(sentinel, "keep generated tree until validation passes");
            const result = buildInfo({ config, check, run: tools });
            expect(result.findings).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        severity: "error",
                        message: expect.stringContaining("overlaps"),
                    }),
                ]),
            );
            expect(fs.readFileSync(input, "utf8")).toBe(markdown);
            expect(fs.readFileSync(sentinel, "utf8")).toBe(
                "keep generated tree until validation passes",
            );
            expect(result.files).toEqual([]);
        }
    });
    it.each(["docs", "build/source"])(
        "accepts disjoint source %s and preserves authored bytes",
        (source) => {
            const { input, config } = fixture(source);
            const result = buildInfo({ config, texinfoOnly: true });
            expect(result.findings.filter((finding) => finding.severity === "error")).toEqual([]);
            expect(result.files).toContain(
                path.join(config.rootDir, "build/texinfo/consumer.texi"),
            );
            expect(fs.readFileSync(input, "utf8")).toBe(markdown);
        },
    );
    it.each([false, true])(
        "protects image inputs beneath the second output tree (check=%s)",
        (check) => {
            const body = markdown.replace(
                "Instructions.",
                "Instructions. ![Picture](../build/info/picture.png)",
            );
            const { input, config } = fixture("docs", "index.md", body);
            const image = path.join(config.rootDir, "build/info/picture.png");
            const sentinel = path.join(config.rootDir, "build/texinfo/keep.txt");
            fs.mkdirSync(path.dirname(image), { recursive: true });
            fs.mkdirSync(path.dirname(sentinel), { recursive: true });
            fs.writeFileSync(image, "authored image bytes");
            fs.writeFileSync(sentinel, "keep");
            const result = buildInfo({ config, check, run: tools });
            expect(result.findings).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        file: "build/info/picture.png",
                        severity: "error",
                        message: expect.stringContaining("overlaps"),
                    }),
                ]),
            );
            expect(fs.readFileSync(image, "utf8")).toBe("authored image bytes");
            expect(fs.readFileSync(input, "utf8")).toBe(body);
            expect(fs.readFileSync(sentinel, "utf8")).toBe("keep");
        },
    );
    it("recognizes a source directory through a symbolic link", () => {
        const { input, config } = fixture("docs");
        fs.mkdirSync(path.join(config.rootDir, "build"));
        fs.symlinkSync(
            path.join(config.rootDir, "docs"),
            path.join(config.rootDir, "build/texinfo"),
            "dir",
        );
        const result = buildInfo({ config, check: true });
        expect(
            result.findings.some(
                (finding) => finding.severity === "error" && finding.message.includes("overlaps"),
            ),
        ).toBe(true);
        expect(fs.readFileSync(input, "utf8")).toBe(markdown);
    });
});
