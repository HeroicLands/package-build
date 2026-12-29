/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import { resolvePackageBuildConfig } from "../config.mjs";
import { hostId, leaseCacheKey } from "../engine/cache-lock.mjs";
import {
    DEFAULT_CACHE_DAYS,
    cacheDiscardLines,
    cachePruneDays,
    cachePrunePlanLines,
    pruneCache,
    discardCacheDirectories,
    pruneCacheAfterBuild,
    removeTree,
} from "../engine/cache-prune.mjs";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 25, 12);
const roots: string[] = [];
afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(roots.splice(0).map((dir) => removeTree(dir)));
});

async function cache() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "cache-prune-"));
    roots.push(root);
    return root;
}

/** An expanded, read-only archive directory last used `days` days before NOW. */
async function expanded(cacheDir: string, stem: string, digit: string, days: number) {
    const name = `${stem}-${digit.repeat(64)}`;
    const dir = path.join(cacheDir, name);
    await fs.mkdir(path.join(dir, "files/images"), { recursive: true });
    await fs.writeFile(path.join(dir, "files/images/a.png"), "png");
    const marker = path.join(dir, "complete.json");
    await fs.writeFile(marker, "{}\n");
    for (const file of [marker, path.join(dir, "files/images/a.png")]) await fs.chmod(file, 0o444);
    for (const sub of [path.join(dir, "files/images"), path.join(dir, "files"), dir])
        await fs.chmod(sub, 0o555);
    const used = new Date(NOW - days * DAY);
    await fs.utimes(marker, used, used);
    return name;
}

const silent = () => {
    const lines: string[] = [];
    return {
        lines,
        log: {
            info: (line: string) => lines.push(line),
            warn: (line: string) => lines.push(`warn: ${line}`),
        },
    };
};

it("plans by the marker's last use and removes nothing without yes", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const recent = await expanded(cacheDir, "artsample-originals-1.1.0", "b", 1);
    await fs.mkdir(path.join(cacheDir, "unrelated"));
    await fs.writeFile(path.join(cacheDir, "c".repeat(64)), "a cached download");
    const plan = await pruneCache({ cacheDir, days: 3, now: NOW });
    expect(plan.remove.map((item) => item.name)).toEqual([old]);
    expect(plan.keep.map((item) => item.name)).toEqual([recent]);
    expect(plan.removed).toBe(false);
    expect((await fs.readdir(cacheDir)).sort()).toEqual(
        [old, recent, "c".repeat(64), "unrelated"].sort(),
    );
    const lines = cachePrunePlanLines(plan);
    expect(lines).toContain(`remove  ${old} (last used 2026-12-20)`);
    expect(lines).toContain(`keep    ${recent} (last used 2026-12-24)`);
    expect(lines.at(-1)).toBe("Nothing removed: run with --yes to remove 1 directory.");
});

it("removes read-only directories unused for longer than the window with yes", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const recent = await expanded(cacheDir, "artsample-originals-1.1.0", "b", 1);
    const edge = await expanded(cacheDir, "artsample-originals-1.2.0", "d", 3);
    await fs.mkdir(path.join(cacheDir, `.prune-${old}-0011aabbccdd`));
    const plan = await pruneCache({ cacheDir, days: 3, now: NOW, yes: true });
    expect(plan.remove.map((item) => item.name)).toEqual([old]);
    expect(plan.removed).toBe(true);
    expect((await fs.readdir(cacheDir)).sort()).toEqual([".locks", edge, recent].sort());
    expect(cachePrunePlanLines(plan).at(-1)).toBe("Removed 2 directories.");
    const wider = await pruneCache({ cacheDir, days: 30, now: NOW + 10 * DAY, yes: true });
    expect(wider.remove).toEqual([]);
    expect(cachePrunePlanLines(wider).at(-1)).toBe("Nothing to remove.");
});

it.skipIf(process.getuid?.() === 0)(
    "dates a directory whose marker this account cannot reach by the directory itself",
    async () => {
        const cacheDir = await cache();
        const name = await expanded(cacheDir, "artsample-originals-1.0.0", "c", 1);
        const dir = path.join(cacheDir, name);
        const used = new Date(NOW - 5 * DAY);
        await fs.utimes(dir, used, used);
        await fs.chmod(dir, 0o000);
        const plan = await pruneCache({ cacheDir, days: 3, now: NOW });
        expect(plan.remove).toEqual([{ name, lastUsed: used.getTime() }]);
        expect(plan.keep).toEqual([]);
    },
);

it("keeps a directory a build used after the plan was made", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const now = new Date();
    await fs.utimes(path.join(cacheDir, old, "complete.json"), now, now);
    const plan = await pruneCache({ cacheDir, days: 3, now: now.getTime(), yes: true });
    expect(plan.remove).toEqual([]);
    expect(await fs.readdir(cacheDir)).toEqual([old]);
});

it("treats an absent cache as empty and refuses a bad window", async () => {
    const cacheDir = path.join(await cache(), "absent");
    expect(await pruneCache({ cacheDir, days: 3, now: NOW, yes: true })).toMatchObject({
        keep: [],
        remove: [],
        abandoned: [],
    });
    await expect(pruneCache({ cacheDir, days: 0 })).rejects.toThrow(/positive whole number/);
    await expect(pruneCache({ cacheDir: "relative" })).rejects.toThrow(/absolute/);
});

it("takes the window from the variable, then the setting, then the default", () => {
    expect(DEFAULT_CACHE_DAYS).toBe(3);
    expect(cachePruneDays({ env: {} })).toBe(3);
    expect(cachePruneDays({ env: { PACKAGE_BUILD_CACHE_DAYS: "" }, setting: 9 })).toBe(9);
    expect(cachePruneDays({ env: { PACKAGE_BUILD_CACHE_DAYS: "14" }, setting: 9 })).toBe(14);
    for (const bad of ["0", "-1", "2.5", "three", "1e3"])
        expect(() => cachePruneDays({ env: { PACKAGE_BUILD_CACHE_DAYS: bad } })).toThrow(
            /PACKAGE_BUILD_CACHE_DAYS must be a positive whole number of days/,
        );
});

it("validates packageBuild.cache.pruneDays", () => {
    const shared = { rootDir: "/fixture", packageKind: "documentation" };
    expect(resolvePackageBuildConfig(shared).cachePruneDays).toBeNull();
    expect(
        resolvePackageBuildConfig({ ...shared, packageBuild: { cache: { pruneDays: 7 } } })
            .cachePruneDays,
    ).toBe(7);
    for (const cache of [{ pruneDays: 0 }, { pruneDays: 1.5 }, { pruneDays: "7" }, { other: 1 }, 3])
        expect(() => resolvePackageBuildConfig({ ...shared, packageBuild: { cache } })).toThrow(
            /packageBuild\.cache/,
        );
});

it("prunes at the end of a build at most once a day", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const { lines, log } = silent();
    const first = await pruneCacheAfterBuild({ cacheDir, env: {}, now: NOW, log });
    expect(first?.remove.map((item) => item.name)).toEqual([old]);
    expect(lines).toEqual([
        `Pruned ${old} from the shared download cache: unused for more than 3 days.`,
    ]);
    const later = await expanded(cacheDir, "artsample-originals-1.1.0", "b", 5);
    expect(await pruneCacheAfterBuild({ cacheDir, env: {}, now: NOW + DAY / 2, log })).toBe(
        undefined,
    );
    expect(await fs.readdir(cacheDir)).toContain(later);
    const next = await pruneCacheAfterBuild({ cacheDir, env: {}, now: NOW + DAY + 1, log });
    expect(next?.remove.map((item) => item.name)).toEqual([later]);
    expect((await fs.readdir(cacheDir)).sort()).toEqual([".locks", ".prune.stamp"]);
});

/** A lock or lease file of `key`, owned by `pid` on `host`. */
async function claim(cacheDir: string, key: string, kind: string, pid: number, host = hostId()) {
    await fs.mkdir(path.join(cacheDir, ".locks"), { recursive: true });
    const file = path.join(
        cacheDir,
        ".locks",
        `${key}.${kind}.${host}.${pid}.${"0".repeat(11)}${pid % 10}`,
    );
    await fs.writeFile(file, "");
    return file;
}
const DEAD_PID = process.pid + 100000;
function deadProcess() {
    const kill = process.kill.bind(process);
    vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
        if (pid === DEAD_PID) throw Object.assign(new Error("absent"), { code: "ESRCH" });
        return kill(pid, signal);
    });
}

it("skips the end-of-build prune while another build holds the lock", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const owner = await claim(cacheDir, "prune", "lock", process.pid);
    const { log } = silent();
    expect(await pruneCacheAfterBuild({ cacheDir, env: {}, log })).toBe(undefined);
    expect(await fs.readdir(cacheDir)).toContain(old);
    expect(await fs.readdir(path.join(cacheDir, ".locks"))).toEqual([path.basename(owner)]);
    // A lock from a process that is gone on this host belongs to a build that stopped.
    await fs.rm(owner);
    deadProcess();
    await claim(cacheDir, "prune", "lock", DEAD_PID);
    const plan = await pruneCacheAfterBuild({ cacheDir, env: {}, log });
    expect(plan?.remove.map((item) => item.name)).toEqual([old]);
    expect((await fs.readdir(cacheDir)).sort()).toEqual([".locks", ".prune.stamp"]);
    expect(await fs.readdir(path.join(cacheDir, ".locks"))).toEqual([]);
});

it("clears a stale prune lock without touching the lock of the owner that replaced it", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    deadProcess();
    const stale = await claim(cacheDir, "prune", "lock", DEAD_PID);
    const backdated = new Date(Date.now() - 1000);
    await fs.utimes(stale, backdated, backdated);
    const replacement = await claim(cacheDir, "prune", "lock", process.pid);
    const { log } = silent();
    expect(await pruneCacheAfterBuild({ cacheDir, env: {}, log })).toBe(undefined);
    expect(await fs.readdir(path.join(cacheDir, ".locks"))).toEqual([path.basename(replacement)]);
    expect(await fs.readdir(cacheDir)).toContain(old);
});

it("keeps a leased directory until its lease ends or its process is gone", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const lease = await leaseCacheKey(cacheDir, old);
    const plan = await pruneCache({ cacheDir, days: 3, now: NOW, yes: true });
    expect(plan.remove).toEqual([]);
    expect(cachePrunePlanLines(plan)).toContain(`keep    ${old} (last used 2026-12-20, in use)`);
    await lease.release();
    deadProcess();
    await claim(cacheDir, old, "lease", DEAD_PID);
    const after = await pruneCache({ cacheDir, days: 3, now: NOW, yes: true });
    expect(after.remove.map((item) => item.name)).toEqual([old]);
    expect(await fs.readdir(path.join(cacheDir, ".locks"))).toEqual([]);
});

it("never reclaims a lock or lease from another host and says how to clear it", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const foreignLease = await claim(cacheDir, old, "lease", 4242, "f".repeat(16));
    const plan = await pruneCache({ cacheDir, days: 3, now: NOW, yes: true });
    expect(plan.remove).toEqual([]);
    expect(plan.foreign).toEqual([foreignLease]);
    expect(cachePrunePlanLines(plan)).toContain(
        `warning: ${foreignLease} belongs to another host. The shared download cache serves one host and must not be shared across hosts. When no build runs on that host, remove the file by hand.`,
    );
    const foreignLock = await claim(cacheDir, "prune", "lock", 4242, "f".repeat(16));
    const { lines, log } = silent();
    expect(await pruneCacheAfterBuild({ cacheDir, env: {}, now: NOW, log })).toBe(undefined);
    expect(lines).toEqual([
        `warn: Skipped the daily prune of the shared download cache: ${foreignLock} belongs to another host. The shared download cache serves one host and must not be shared across hosts. When no build runs on that host, remove the file by hand.`,
    ]);
    expect((await fs.readdir(path.join(cacheDir, ".locks"))).sort()).toEqual(
        [path.basename(foreignLease), path.basename(foreignLock)].sort(),
    );
});

it("keeps the directory a lock from another host holds and prunes the others", async () => {
    const cacheDir = await cache();
    const held = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const free = await expanded(cacheDir, "artsample-originals-1.0.1", "b", 5);
    const foreignLock = await claim(cacheDir, held.toLowerCase(), "lock", 4242, "f".repeat(16));
    const plan = await pruneCache({ cacheDir, days: 3, now: NOW, yes: true });
    expect(plan.remove.map((item) => item.name)).toEqual([free]);
    expect(plan.keep).toEqual([{ name: held, lastUsed: expect.any(Number), inUse: true }]);
    expect(plan.foreign).toEqual([foreignLock]);
    expect(cachePrunePlanLines(plan)).toContain(
        `warning: ${foreignLock} belongs to another host. The shared download cache serves one host and must not be shared across hosts. When no build runs on that host, remove the file by hand.`,
    );
    expect((await fs.readdir(cacheDir)).sort()).toEqual([".locks", held]);
    const { lines, log } = silent();
    await fs.rm(path.join(cacheDir, ".prune.stamp"), { force: true });
    const after = await pruneCacheAfterBuild({ cacheDir, env: {}, now: NOW, log });
    expect(after?.remove).toEqual([]);
    expect(lines).toEqual([
        `warn: ${foreignLock} belongs to another host. The shared download cache serves one host and must not be shared across hosts. When no build runs on that host, remove the file by hand.`,
    ]);
});

it("keeps a directory another account's running build leases", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const otherAccount = process.pid + 200000;
    const kill = process.kill.bind(process);
    vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
        if (pid === otherAccount)
            throw Object.assign(new Error("not permitted"), { code: "EPERM" });
        return kill(pid, signal);
    });
    const lease = await claim(cacheDir, old, "lease", otherAccount);
    const plan = await pruneCache({ cacheDir, days: 3, now: NOW, yes: true });
    expect(plan.remove).toEqual([]);
    expect(plan.keep.map((item) => item.inUse)).toEqual([true]);
    expect(await fs.readdir(path.join(cacheDir, ".locks"))).toEqual([path.basename(lease)]);
});

it("never prunes at the end of a build with a bad window, and leaves an absent cache alone", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    const { lines, log } = silent();
    const env = { PACKAGE_BUILD_CACHE_DAYS: "soon" };
    expect(await pruneCacheAfterBuild({ cacheDir, env, now: NOW, log })).toBe(undefined);
    expect(await fs.readdir(cacheDir)).toEqual([old]);
    expect(lines).toEqual([
        'warn: Skipped the daily prune of the shared download cache: PACKAGE_BUILD_CACHE_DAYS must be a positive whole number of days, not "soon".',
    ]);
    const absent = path.join(cacheDir, "absent");
    expect(await pruneCacheAfterBuild({ cacheDir: absent, env: {}, now: NOW, log })).toBe(
        undefined,
    );
    await expect(fs.stat(absent)).rejects.toMatchObject({ code: "ENOENT" });
});

it("discards a named read-only directory and leaves the others", async () => {
    const cacheDir = await cache();
    const named = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 0);
    const other = await expanded(cacheDir, "artsample-originals-1.0.1", "b", 0);
    const absent = `artsample-originals-2.0.0-${"c".repeat(64)}`;
    const result = await discardCacheDirectories({ cacheDir, names: [named, absent, named] });
    expect(result).toEqual({
        cacheDir,
        discarded: [named],
        absent: [absent],
        inUse: [],
        leftover: [],
        foreign: [],
    });
    expect(cacheDiscardLines(result)).toEqual([
        `Shared download cache: ${cacheDir}`,
        `removed ${named}`,
        `absent  ${absent} (not in the cache)`,
    ]);
    expect((await fs.readdir(cacheDir)).sort()).toEqual([".locks", other]);
    expect(await fs.readdir(path.join(cacheDir, ".locks"))).toEqual([]);
});

it("refuses a name that is not an expanded directory's before removing anything", async () => {
    const cacheDir = await cache();
    const named = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 0);
    for (const bad of ["../escape", `sub/${named}`, ".locks", "artsample-originals-1.0.0"])
        await expect(discardCacheDirectories({ cacheDir, names: [named, bad] })).rejects.toThrow(
            "is not the name of an expanded archive directory, which is <zip name>-<sha256>",
        );
    await expect(discardCacheDirectories({ cacheDir, names: [] })).rejects.toThrow(
        "name at least one expanded archive directory to discard",
    );
    expect((await fs.readdir(cacheDir)).sort()).toEqual([named]);
});

it("treats every name as absent in an absent cache and creates nothing", async () => {
    const root = await cache();
    const cacheDir = path.join(root, "absent");
    const name = `artsample-originals-1.0.0-${"a".repeat(64)}`;
    expect((await discardCacheDirectories({ cacheDir, names: [name] })).absent).toEqual([name]);
    await expect(fs.stat(cacheDir)).rejects.toMatchObject({ code: "ENOENT" });
});

it("keeps a directory a build is reading and one a lock from another host holds", async () => {
    const cacheDir = await cache();
    const leased = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 0);
    const locked = await expanded(cacheDir, "artsample-originals-1.0.1", "b", 0);
    const foreignLeased = await expanded(cacheDir, "artsample-originals-1.0.2", "c", 0);
    const lease = await leaseCacheKey(cacheDir, leased);
    const foreignLock = await claim(cacheDir, locked, "lock", 4242, "f".repeat(16));
    const foreignLease = await claim(cacheDir, foreignLeased, "lease", 4242, "f".repeat(16));
    const result = await discardCacheDirectories({
        cacheDir,
        names: [leased, locked, foreignLeased],
    });
    expect(result.discarded).toEqual([]);
    expect(result.inUse).toEqual([leased, locked, foreignLeased]);
    expect(result.foreign).toEqual([foreignLock, foreignLease]);
    expect(cacheDiscardLines(result)).toContain(`kept    ${leased} (in use)`);
    expect(cacheDiscardLines(result)).toContain(
        `warning: ${foreignLock} belongs to another host. The shared download cache serves one host and must not be shared across hosts. When no build runs on that host, remove the file by hand.`,
    );
    expect((await fs.readdir(cacheDir)).sort()).toEqual(
        [".locks", leased, locked, foreignLeased].sort(),
    );
    await lease.release();
    expect((await discardCacheDirectories({ cacheDir, names: [leased] })).discarded).toEqual([
        leased,
    ]);
});

it(
    "discards from the command line outside a repository, and fails while the directory is in use",
    async () => {
        const cacheDir = await cache();
        const cwd = await cache();
        const named = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 0);
        const leased = await expanded(cacheDir, "artsample-originals-1.0.1", "b", 0);
        const lease = await leaseCacheKey(cacheDir, leased);
        const bin = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
        const env = { ...process.env, PACKAGE_BUILD_CACHE_DIR: cacheDir };
        delete env.PACKAGE_BUILD_CONFIG;
        const run = promisify(execFile);
        const { stdout } = await run(process.execPath, [bin, "cache", "discard", named], {
            cwd,
            env,
        });
        expect(stdout).toBe(`Shared download cache: ${cacheDir}\nremoved ${named}\n`);
        await expect(
            run(process.execPath, [bin, "cache", "discard", leased], { cwd, env }),
        ).rejects.toMatchObject({ code: 1, stdout: expect.stringContaining(`kept    ${leased}`) });
        await expect(
            run(process.execPath, [bin, "cache", "prune", leased], { cwd, env }),
        ).rejects.toMatchObject({
            code: 1,
            stderr: expect.stringContaining("cache prune takes no directory names"),
        });
        await lease.release();
        expect((await fs.readdir(cacheDir)).sort()).toEqual([".locks", leased]);
    },
    SUBPROCESS_TEST_TIMEOUT,
);
