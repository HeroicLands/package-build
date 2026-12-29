/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import {
    FOREIGN_CLAIM,
    cacheLeases,
    hostId,
    leaseCacheKey,
    tryLockCacheKey,
    withCacheKeyLock,
} from "../engine/cache-lock.mjs";
import { removeTree, setCacheDirectoryAside } from "../engine/cache-prune.mjs";

const LOCK_MODULE = pathToFileURL(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../engine/cache-lock.mjs"),
).href;
const NAME = `Art-${"a".repeat(64)}`;
const roots: string[] = [];
afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(roots.splice(0).map((dir) => removeTree(dir)));
});

async function cache() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "cache-lock-"));
    roots.push(root);
    return root;
}

const locks = (cacheDir: string) => fs.readdir(path.join(cacheDir, ".locks"));

it("gives .locks and its files group-sharing modes under a 022 umask", async () => {
    const cacheDir = await cache();
    await fs.chmod(cacheDir, 0o2775);
    const script = `process.umask(0o022);
const { leaseCacheKey } = await import(${JSON.stringify(LOCK_MODULE)});
await leaseCacheKey(${JSON.stringify(cacheDir)}, "key");`;
    await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script]);
    expect((await fs.stat(path.join(cacheDir, ".locks"))).mode & 0o7777).toBe(0o2775);
    const [lease] = await locks(cacheDir);
    expect((await fs.stat(path.join(cacheDir, ".locks", lease))).mode & 0o7777).toBe(0o664);
});

it("takes one lock for two spellings of one key", async () => {
    const cacheDir = await cache();
    const held = await tryLockCacheKey(cacheDir, NAME);
    expect(held).toBeDefined();
    expect(await tryLockCacheKey(cacheDir, NAME.toLowerCase())).toBeUndefined();
    expect(await locks(cacheDir)).toEqual([path.basename(held!.file)]);
    expect(path.basename(held!.file).startsWith(NAME.toLowerCase())).toBe(true);
    await held!.release();
    const lease = await leaseCacheKey(cacheDir, NAME);
    expect(path.basename(lease.file).startsWith(`${NAME.toLowerCase()}.lease.`)).toBe(true);
    await lease.release();
});

it("reclaims the lock of a process that is gone by renaming it aside", async () => {
    const cacheDir = await cache();
    const gone = await tryLockCacheKey(cacheDir, NAME);
    const kill = process.kill.bind(process);
    const absent = vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
        if (pid === process.pid) throw Object.assign(new Error("absent"), { code: "ESRCH" });
        return kill(pid, signal);
    });
    const next = await tryLockCacheKey(cacheDir, NAME);
    absent.mockRestore();
    expect(next).toBeDefined();
    expect(await locks(cacheDir)).toEqual([path.basename(next!.file)]);
    // The old owner's release never reaches the new owner's file.
    await gone!.release();
    expect(await locks(cacheDir)).toEqual([path.basename(next!.file)]);
    await next!.release();
});

it("refuses a lock another host holds and says how to clear it", async () => {
    const cacheDir = await cache();
    await fs.mkdir(path.join(cacheDir, ".locks"));
    const foreign = path.join(
        cacheDir,
        ".locks",
        `${NAME.toLowerCase()}.lock.${"f".repeat(16)}.4242.${"0".repeat(12)}`,
    );
    await fs.writeFile(foreign, "");
    expect(hostId()).not.toBe("f".repeat(16));
    await expect(withCacheKeyLock(cacheDir, NAME, undefined, async () => 1)).rejects.toThrow(
        `${foreign} belongs to another host. The shared download cache serves one host and must not be shared across hosts. When no build runs on that host, remove the file by hand.`,
    );
    await expect(tryLockCacheKey(cacheDir, NAME)).rejects.toMatchObject({
        code: FOREIGN_CLAIM,
        file: foreign,
    });
    expect(await cacheLeases(cacheDir)).toEqual({
        keys: new Set([NAME.toLowerCase()]),
        foreign: [foreign],
    });
    expect(await locks(cacheDir)).toEqual([path.basename(foreign)]);
});

it("aborts a mutation whose lock was reclaimed, without touching the directory", async () => {
    const cacheDir = await cache();
    await fs.mkdir(path.join(cacheDir, NAME));
    const suspended = await tryLockCacheKey(cacheDir, NAME);
    // While the writer is suspended its process looks gone, and another build reclaims the lock.
    const kill = process.kill.bind(process);
    const absent = vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
        if (pid === process.pid) throw Object.assign(new Error("absent"), { code: "ESRCH" });
        return kill(pid, signal);
    });
    const replacement = await tryLockCacheKey(cacheDir, NAME);
    absent.mockRestore();
    expect(replacement).toBeDefined();
    await expect(setCacheDirectoryAside(cacheDir, NAME, suspended!)).rejects.toThrow(
        `the lock of cache key ${NAME.toLowerCase()} has been lost; nothing was changed`,
    );
    expect(await fs.readdir(cacheDir)).toEqual(expect.arrayContaining([NAME]));
    expect((await fs.readdir(cacheDir)).filter((name) => name.startsWith(".prune-"))).toEqual([]);
    await replacement!.release();
});
