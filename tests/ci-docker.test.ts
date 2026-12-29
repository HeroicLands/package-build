/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
    spawnSync: vi.fn(),
    mkdtempSync: vi.fn(() => "/scratch/export"),
    rmSync: vi.fn(),
    realpathSync: vi.fn(() => "/package/ci/ci-docker.mjs"),
}));
vi.mock("node:child_process", () => ({ spawnSync: fixtures.spawnSync }));
vi.mock("node:fs", () => ({ default: fixtures }));

afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    vi.clearAllMocks();
});

it("marks only the disposable Docker run as CI replay without impersonating Gitea", async () => {
    const hostEnv = { ...process.env };
    fixtures.spawnSync.mockImplementation((_command, args) => ({
        status: 0,
        stdout: args.includes("--show-toplevel") ? "/repository\n" : "",
        stderr: "",
    }));
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await import("../ci/ci-docker.mjs");

    const calls = fixtures.spawnSync.mock.calls;
    const dockerRuns = calls.filter(([command, args]) => command === "docker" && args[0] === "run");
    expect(dockerRuns).toHaveLength(1);
    const [, args] = dockerRuns[0];
    const marker = args.indexOf("HEROICLANDS_CI_REPLAY=1");
    expect(marker).toBeGreaterThan(0);
    expect(args[marker - 1]).toBe("--env");
    expect(marker).toBeLessThan(args.indexOf("node:24-bookworm"));
    expect(args).toContain("--rm");
    expect(args).toContain("/scratch/export:/source:ro");
    expect(args.join(" ")).not.toContain("GITEA_ACTIONS");
    expect(
        calls
            .filter((call) => call !== dockerRuns[0])
            .every(([, argv]) => !argv.includes("HEROICLANDS_CI_REPLAY=1")),
    ).toBe(true);
    expect(process.env).toEqual(hostEnv);
    expect(fixtures.rmSync).toHaveBeenCalledWith("/scratch/export", {
        recursive: true,
        force: true,
    });
    expect(exit).toHaveBeenCalledWith(0);
});
