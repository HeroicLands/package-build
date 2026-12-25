/* SPDX-License-Identifier: GPL-3.0-or-later */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { resolvePackageBuildConfig } from "../config.mjs";
import {
    DEFAULT_CACHE_DAYS,
    cachePruneDays,
    cachePrunePlanLines,
    pruneCache,
    pruneCacheAfterBuild,
    removeTree,
} from "../engine/cache-prune.mjs";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 25, 12);
const roots: string[] = [];
afterEach(async () => {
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
    expect((await fs.readdir(cacheDir)).sort()).toEqual([edge, recent].sort());
    expect(cachePrunePlanLines(plan).at(-1)).toBe("Removed 2 directories.");
    const wider = await pruneCache({ cacheDir, days: 30, now: NOW + 10 * DAY, yes: true });
    expect(wider.remove).toEqual([]);
    expect(cachePrunePlanLines(wider).at(-1)).toBe("Nothing to remove.");
});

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
    expect((await fs.readdir(cacheDir)).sort()).toEqual([".prune.stamp"]);
});

it("skips the end-of-build prune while another build holds the lock", async () => {
    const cacheDir = await cache();
    const old = await expanded(cacheDir, "artsample-originals-1.0.0", "a", 5);
    await fs.writeFile(path.join(cacheDir, ".prune.lock"), "");
    const { log } = silent();
    expect(await pruneCacheAfterBuild({ cacheDir, env: {}, log })).toBe(undefined);
    expect(await fs.readdir(cacheDir)).toContain(old);
    // A lock older than an hour belongs to a build that stopped.
    const stale = new Date(Date.now() - 2 * 3_600_000);
    await fs.utimes(path.join(cacheDir, ".prune.lock"), stale, stale);
    const plan = await pruneCacheAfterBuild({ cacheDir, env: {}, log });
    expect(plan?.remove.map((item) => item.name)).toEqual([old]);
    expect(await fs.readdir(cacheDir)).toEqual([".prune.stamp"]);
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
