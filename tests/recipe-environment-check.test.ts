/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The website image ZIP: written reproducibly, read back strictly, and planned
 * for the CDN without a build.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import os from "node:os";
import { checkRecipeEnvironment } from "../engine/recipe-environment.mjs";

type Call = { command: string; args: string[] };

/** A runner that records calls and fails those whose arguments contain a key of `failures`. */
function runner(failures: Record<string, object> = {}) {
    const calls: Call[] = [];
    const run = async (command: string, args: string[]) => {
        calls.push({ command, args });
        for (const [key, error] of Object.entries(failures))
            if (args.join(" ").includes(key)) throw Object.assign(new Error("failed"), error);
        return { stdout: "", stderr: "" };
    };
    return { run, calls };
}

describe("checkRecipeEnvironment", () => {
    it("passes when every command works and downloads nothing by default", async () => {
        const { run, calls } = runner();
        const result = await checkRecipeEnvironment({ run, env: {} });
        expect(result.problems).toEqual([]);
        expect(calls.map((c) => c.args.join(" "))).toEqual([
            "--version",
            "-m venv --help",
            "-m ensurepip --version",
        ]);
    });

    it("names a missing python3", async () => {
        const { run, calls } = runner({ "--version": { code: "ENOENT" } });
        const result = await checkRecipeEnvironment({ run, env: {} });
        expect(result.problems).toEqual(["`python3` is not on the search path"]);
        expect(calls).toHaveLength(1);
    });

    it("names a missing venv module with the command's error", async () => {
        const { run } = runner({ "venv --help": { stderr: "No module named venv" } });
        const result = await checkRecipeEnvironment({ run, env: {} });
        expect(result.problems).toHaveLength(1);
        expect(result.problems[0]).toMatch(
            /^the `venv` module of `python3` is missing: No module named venv/u,
        );
    });

    it("names a missing pip", async () => {
        const { run } = runner({ ensurepip: { stderr: "No module named ensurepip" } });
        const result = await checkRecipeEnvironment({ run, env: {} });
        expect(result.problems[0]).toMatch(/^pip is missing/u);
    });

    it("reports a command that ran too long", async () => {
        const { run } = runner({ "venv --help": { killed: true } });
        const result = await checkRecipeEnvironment({ run, env: {} });
        expect(result.problems[0]).toMatch(/ran past 600 seconds/u);
    });

    it("downloads pip into a temporary directory only when asked, and removes it", async () => {
        const root = fs.mkdtempSync(`${os.tmpdir()}/check-env-`);
        try {
            let dest = "";
            const calls: string[][] = [];
            const run = async (_command: string, args: string[]) => {
                calls.push(args);
                if (args.includes("download")) {
                    dest = args[args.indexOf("--dest") + 1];
                    expect(fs.existsSync(dest)).toBe(true);
                }
                return { stdout: "", stderr: "" };
            };
            const result = await checkRecipeEnvironment({
                run,
                env: {},
                network: true,
                tmpDir: root,
            });
            expect(result.problems).toEqual([]);
            const download = calls.at(-1)!;
            expect(download).toEqual(expect.arrayContaining(["pip", "download", "--no-deps"]));
            expect(dest.startsWith(root)).toBe(true);
            expect(fs.existsSync(dest)).toBe(false);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("names PyPI when the download fails", async () => {
        const { run } = runner({ download: { stderr: "connection refused" } });
        const result = await checkRecipeEnvironment({ run, env: {}, network: true });
        expect(result.problems[0]).toMatch(/^PyPI cannot be reached.*connection refused/u);
    });

    it("gives pip no configuration file", async () => {
        const seen: any[] = [];
        const run = async (_c: string, _a: string[], options: any) => {
            seen.push(options.env);
            return { stdout: "", stderr: "" };
        };
        await checkRecipeEnvironment({ run, env: { PIP_INDEX_URL: "https://example.invalid" } });
        expect(seen[0].PIP_INDEX_URL).toBeUndefined();
        expect(seen[0].PIP_CONFIG_FILE).toBeDefined();
    });
});

describe("website-images --check-network", () => {
    it("is rejected without --check-environment, before any configuration loads or ZIP is written", () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-network-"));
        try {
            const cli = path.resolve(__dirname, "../bin/package-build.mjs");
            const result = spawnSync(
                process.execPath,
                [cli, "website-images", "--check-network", "--out", "zips"],
                { cwd: dir, encoding: "utf8" },
            );
            expect(result.status).not.toBe(0);
            expect(result.stderr).toContain("--check-network needs --check-environment");
            expect(result.stderr).not.toMatch(/package-build\.config/u);
            expect(fs.readdirSync(dir)).toEqual([]);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }, 60000);
});
