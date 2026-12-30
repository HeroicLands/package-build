/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    result: { infoFiles: [] as string[], findings: [] as object[], dir: "" },
}));
vi.mock("../engine/info-build.mjs", () => ({ buildInfo: vi.fn(() => state.result) }));
import { buildInfo } from "../engine/info-build.mjs";
import { packRelease } from "../release.mjs";
const roots: string[] = [];
afterEach(() =>
    roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);
function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "release-info-"));
    roots.push(root);
    const stageDir = path.join(root, "build/stage");
    const outDir = path.join(root, "build/dist");
    fs.mkdirSync(stageDir, { recursive: true });
    fs.writeFileSync(
        path.join(stageDir, "system.json"),
        JSON.stringify({ id: "demo", version: "1.0.0" }),
    );
    const info = path.join(root, "manual.info");
    const dir = path.join(root, "dir");
    fs.writeFileSync(info, "manual");
    fs.writeFileSync(dir, "directory");
    state.result = { infoFiles: [info], findings: [], dir };
    return { root, stageDir, outDir };
}
describe("release Info delivery", () => {
    it("copies manuals beside the archive even when PDF is disabled", async () => {
        const { stageDir, outDir, root } = fixture();
        const result = await packRelease({
            stageDir,
            outDir,
            pdf: false,
            config: {
                rootDir: root,
                packageKind: "documentation",
                packageBuild: { texinfo: [{ page: "index.md" }] },
            },
        });
        expect(result.infoFiles.map((file: string) => path.basename(file))).toEqual([
            "manual.info",
            "dir",
        ]);
        expect(fs.readFileSync(path.join(outDir, "manual.info"), "utf8")).toBe("manual");
        const entries = execFileSync("unzip", ["-Z1", result.zip], { encoding: "utf8" });
        expect(entries).not.toMatch(/\.info|(^|\/)dir$|\.texi|report\.txt/m);
    });
    it.each(["build", "build/texinfo", "build/info", "build/texinfo/nested"])(
        "refuses overlapping stage %s before invoking the builder",
        async (relative) => {
            const { root } = fixture();
            const stageDir = path.join(root, relative);
            fs.mkdirSync(stageDir, { recursive: true });
            fs.writeFileSync(
                path.join(stageDir, "system.json"),
                JSON.stringify({ id: "demo", version: "1.0.0" }),
            );
            fs.writeFileSync(path.join(stageDir, "sentinel"), "untouched");
            vi.mocked(buildInfo).mockClear();
            const config = {
                rootDir: root,
                packageKind: "documentation",
                packageBuild: { texinfo: [{ page: "index.md" }] },
            };
            await expect(
                packRelease({ stageDir, outDir: path.join(root, "downloads"), pdf: false, config }),
            ).rejects.toThrow(/overlaps manual output/);
            expect(buildInfo).not.toHaveBeenCalled();
            expect(fs.readFileSync(path.join(stageDir, "sentinel"), "utf8")).toBe("untouched");
        },
    );
    it("refuses a symlink alias of the manual output tree", async () => {
        const { root } = fixture();
        const output = path.join(root, "build/texinfo");
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(
            path.join(output, "system.json"),
            JSON.stringify({ id: "demo", version: "1.0.0" }),
        );
        fs.writeFileSync(path.join(output, "sentinel"), "untouched");
        const alias = path.join(root, "stage-alias");
        fs.symlinkSync(output, alias, "dir");
        vi.mocked(buildInfo).mockClear();
        const config = {
            rootDir: root,
            packageKind: "documentation",
            packageBuild: { texinfo: [{ page: "index.md" }] },
        };
        await expect(
            packRelease({
                stageDir: alias,
                outDir: path.join(root, "downloads"),
                pdf: false,
                config,
            }),
        ).rejects.toThrow(/overlaps manual output/);
        expect(buildInfo).not.toHaveBeenCalled();
        expect(fs.readFileSync(path.join(output, "sentinel"), "utf8")).toBe("untouched");
    });
    it("permits an overlapping stage when no manual is declared", async () => {
        const { root } = fixture();
        const stageDir = path.join(root, "build");
        fs.writeFileSync(
            path.join(stageDir, "system.json"),
            JSON.stringify({ id: "demo", version: "1.0.0" }),
        );
        state.result = { infoFiles: [], findings: [], dir: "" };
        const result = await packRelease({
            stageDir,
            outDir: path.join(root, "downloads"),
            pdf: false,
            config: { rootDir: root },
        });
        expect(result.infoFiles).toEqual([]);
    });
    it("fails on a manual error before writing a release", async () => {
        const { stageDir, outDir, root } = fixture();
        state.result.findings = [
            { file: "docs/index.md", severity: "error", message: "bad manual" },
        ];
        await expect(
            packRelease({ stageDir, outDir, pdf: false, config: { rootDir: root } }),
        ).rejects.toThrow("Info manual generation failed");
        expect(fs.existsSync(outDir)).toBe(false);
    });
});
