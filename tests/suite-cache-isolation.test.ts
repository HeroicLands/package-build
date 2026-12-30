/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { downloadCacheDirectory } from "../engine/download-cache.mjs";

/**
 * A host may set `PACKAGE_BUILD_CACHE_DIR` for every job it runs, so the shell
 * that starts the suite can carry one cache shared by every run. The suite
 * configuration removes the variable, so each test starts from the cache its
 * own `XDG_CACHE_HOME` names, and a test that wants the variable sets it itself.
 */

afterEach(() => {
    vi.unstubAllEnvs();
});

it("removes the shared cache variable from the test environment", () => {
    expect(process.env.PACKAGE_BUILD_CACHE_DIR).toBeUndefined();
});

it("resolves the download cache under the test's XDG cache directory", async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), "pb-cache-isolation-"));
    try {
        vi.stubEnv("XDG_CACHE_HOME", base);
        expect(downloadCacheDirectory()).toBe(path.join(base, "heroiclands", "downloads"));
    } finally {
        await fs.rm(base, { recursive: true, force: true });
    }
});

it("passes no shared cache variable to a spawned process", () => {
    const child = spawnSync(
        process.execPath,
        ["-e", "process.stdout.write(String(process.env.PACKAGE_BUILD_CACHE_DIR))"],
        { encoding: "utf8" },
    );
    expect(child.status).toBe(0);
    expect(child.stdout).toBe("undefined");
});
