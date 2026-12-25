/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Prune the expanded artwork archives of the shared download cache by last use.
 *
 * An expanded archive is a directory named `<zip name>-<sha256>` that holds a
 * completion marker. Every build that uses the directory updates the marker's
 * modification time, so that time is the directory's last use.
 *
 * @module
 */
import { randomBytes } from "node:crypto";
import { chmod, lstat, open, readdir, rename, rm, utimes } from "node:fs/promises";
import path from "node:path";
import { downloadCacheDirectory } from "./download-cache.mjs";

/** The completion marker an expanded archive directory holds. */
export const EXPANDED_MARKER = "complete.json";

/** Days without use after which a prune removes an expanded archive. */
export const DEFAULT_CACHE_DAYS = 3;

const DAY_MS = 86_400_000;
const EXPANDED_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._+-]*[A-Za-z0-9_+-])?-[0-9a-f]{64}$/u;
const ASIDE_PREFIX = ".prune-";
const LOCK_FILE = ".prune.lock";
const STAMP_FILE = ".prune.stamp";
// A lock older than this belongs to a build that stopped without releasing it.
const STALE_LOCK_MS = 3_600_000;

/**
 * Whether a cache entry name is an expanded archive directory's.
 *
 * @param {string} name - A file name in the shared download cache.
 * @returns {boolean} True for `<zip name>-<sha256>`.
 */
export function isExpandedArchiveName(name) {
    return EXPANDED_NAME.test(name);
}

async function makeWritable(target) {
    const info = await lstat(target);
    if (!info.isDirectory()) return;
    await chmod(target, 0o700);
    for (const entry of await readdir(target, { withFileTypes: true }))
        if (entry.isDirectory()) await makeWritable(path.join(target, entry.name));
}

/**
 * Remove a file or a directory tree, read-only directories included.
 *
 * Symbolic links are removed, never followed. An absent target is not an error.
 *
 * @param {string} target - The absolute path to remove.
 * @returns {Promise<void>}
 */
export async function removeTree(target) {
    try {
        await makeWritable(target);
    } catch (error) {
        if (error.code === "ENOENT") return;
        throw error;
    }
    await rm(target, { recursive: true, force: true });
}

/**
 * Remove one directory of the cache by renaming it aside first, so no build
 * sees a partly removed tree under its name.
 *
 * @param {string} cacheDir - The shared download cache.
 * @param {string} name - The directory's name in the cache.
 * @returns {Promise<boolean>} False when the directory is absent.
 */
export async function discardCacheDirectory(cacheDir, name) {
    const aside = path.join(cacheDir, `${ASIDE_PREFIX}${name}-${randomBytes(6).toString("hex")}`);
    try {
        await rename(path.join(cacheDir, name), aside);
    } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
    }
    await removeTree(aside);
    return true;
}

/**
 * Resolve the prune window in days.
 *
 * `PACKAGE_BUILD_CACHE_DAYS`, when set and not empty, wins over the setting;
 * the setting wins over {@link DEFAULT_CACHE_DAYS}.
 *
 * @param {{env?: Record<string, string|undefined>, setting?: number|null}} [options] -
 *   The environment and the configured `packageBuild.cache.pruneDays`.
 * @returns {number} A positive whole number of days.
 * @throws {Error} When the variable is not a positive whole number.
 */
export function cachePruneDays({ env = process.env, setting = null } = {}) {
    const raw = env.PACKAGE_BUILD_CACHE_DAYS;
    if (raw !== undefined && raw !== "") {
        if (!/^[1-9]\d{0,5}$/u.test(raw))
            throw new Error(
                `PACKAGE_BUILD_CACHE_DAYS must be a positive whole number of days, not "${raw.slice(0, 32)}"`,
            );
        return Number(raw);
    }
    return setting ?? DEFAULT_CACHE_DAYS;
}

async function lastUse(directory) {
    try {
        return (await lstat(path.join(directory, EXPANDED_MARKER))).mtimeMs;
    } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
        return (await lstat(directory)).mtimeMs;
    }
}

/**
 * @typedef {object} CachePrunePlan
 * @property {string} cacheDir - The shared download cache.
 * @property {number} days - The prune window.
 * @property {{name: string, lastUsed: number}[]} keep - Directories used within the window.
 * @property {{name: string, lastUsed: number}[]} remove - Directories unused for longer.
 * @property {string[]} abandoned - Directories a stopped prune moved aside.
 * @property {boolean} removed - Whether the plan was carried out.
 */

/**
 * Plan a prune of the shared download cache and, with `yes`, carry it out.
 *
 * A directory named `<zip name>-<sha256>` is removed when its completion
 * marker was last modified more than `days` days before `now`; one without a
 * marker counts from its own modification time. Each removal renames the
 * directory aside, then deletes it. A directory a stopped prune left aside is
 * deleted too. Nothing else in the cache is touched.
 *
 * @param {{cacheDir?: string, days?: number, now?: number, yes?: boolean}} [options] -
 *   The cache, the window, the current time in milliseconds and whether to remove.
 * @returns {Promise<CachePrunePlan>} The plan, and whether it was carried out.
 */
export async function pruneCache({
    cacheDir = downloadCacheDirectory(),
    days = DEFAULT_CACHE_DAYS,
    now = Date.now(),
    yes = false,
} = {}) {
    if (!path.isAbsolute(cacheDir)) throw new Error("download cache directory must be absolute");
    if (!Number.isSafeInteger(days) || days < 1)
        throw new Error("the prune window must be a positive whole number of days");
    const plan = { cacheDir, days, keep: [], remove: [], abandoned: [], removed: yes };
    let entries;
    try {
        entries = await readdir(cacheDir, { withFileTypes: true });
    } catch (error) {
        if (error.code === "ENOENT") return plan;
        throw error;
    }
    const limit = days * DAY_MS;
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.name.startsWith(ASIDE_PREFIX)) plan.abandoned.push(entry.name);
        else if (entry.isDirectory() && isExpandedArchiveName(entry.name)) {
            const lastUsed = await lastUse(path.join(cacheDir, entry.name));
            (now - lastUsed > limit ? plan.remove : plan.keep).push({
                name: entry.name,
                lastUsed,
            });
        }
    }
    if (!yes) return plan;
    for (const name of plan.abandoned) await removeTree(path.join(cacheDir, name));
    const removed = [];
    for (const item of plan.remove) {
        // A build may have used the directory since the plan was made.
        const lastUsed = await lastUse(path.join(cacheDir, item.name)).catch(() => undefined);
        if (lastUsed === undefined) continue;
        if (now - lastUsed <= limit) plan.keep.push({ name: item.name, lastUsed });
        else if (await discardCacheDirectory(cacheDir, item.name)) removed.push(item);
    }
    plan.remove = removed;
    return plan;
}

/**
 * Describe a prune plan, one line per directory.
 *
 * @param {CachePrunePlan} plan - The plan {@link pruneCache} returned.
 * @returns {string[]} The lines to print.
 */
export function cachePrunePlanLines(plan) {
    const when = (time) => new Date(time).toISOString().slice(0, 10);
    const lines = [`Shared download cache: ${plan.cacheDir} (window ${plan.days} days)`];
    for (const item of plan.keep)
        lines.push(`keep    ${item.name} (last used ${when(item.lastUsed)})`);
    for (const item of plan.remove)
        lines.push(`remove  ${item.name} (last used ${when(item.lastUsed)})`);
    for (const name of plan.abandoned) lines.push(`remove  ${name} (left by a stopped prune)`);
    const count = plan.remove.length + plan.abandoned.length;
    if (!count) lines.push("Nothing to remove.");
    else if (plan.removed) lines.push(`Removed ${count} director${count === 1 ? "y" : "ies"}.`);
    else
        lines.push(
            `Nothing removed: run with --yes to remove ${count} director${count === 1 ? "y" : "ies"}.`,
        );
    return lines;
}

async function takeLock(file, now) {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            return await open(file, "wx", 0o600);
        } catch (error) {
            if (error.code !== "EEXIST") throw error;
            const info = await lstat(file).catch(() => undefined);
            if (info && now - info.mtimeMs <= STALE_LOCK_MS) return undefined;
            await rm(file, { force: true });
        }
    }
    return undefined;
}

/**
 * Prune the shared download cache at the end of a build, at most once a day.
 *
 * The run holds `.prune.lock` in the cache, so two builds never prune at
 * once, and records its time in `.prune.stamp`; a run within a day of the
 * stamp does nothing. A cache that does not exist is left alone. A
 * `PACKAGE_BUILD_CACHE_DAYS` that is not a positive whole number skips the
 * prune with a warning.
 *
 * @param {{cacheDir?: string, env?: Record<string, string|undefined>, setting?: number|null, now?: number, log?: {info: (line: string) => void, warn: (line: string) => void}}} [options] -
 *   The cache, the environment, the configured window, the current time in
 *   milliseconds and where to report.
 * @returns {Promise<CachePrunePlan|undefined>} The plan carried out, or
 *   `undefined` when the run did nothing.
 */
export async function pruneCacheAfterBuild({
    cacheDir = downloadCacheDirectory(),
    env = process.env,
    setting = null,
    now = Date.now(),
    log = console,
} = {}) {
    let days;
    try {
        days = cachePruneDays({ env, setting });
    } catch (error) {
        log.warn(`Skipped the daily prune of the shared download cache: ${error.message}.`);
        return undefined;
    }
    try {
        if (!(await lstat(cacheDir)).isDirectory()) return undefined;
    } catch (error) {
        if (error.code === "ENOENT") return undefined;
        throw error;
    }
    const lockFile = path.join(cacheDir, LOCK_FILE);
    const lock = await takeLock(lockFile, now);
    if (!lock) return undefined;
    try {
        const stamp = path.join(cacheDir, STAMP_FILE);
        const last = await lstat(stamp).then(
            (info) => info.mtimeMs,
            () => undefined,
        );
        if (last !== undefined && now - last < DAY_MS) return undefined;
        const plan = await pruneCache({ cacheDir, days, now, yes: true });
        await (await open(stamp, "w", 0o600)).close();
        await utimes(stamp, now / 1000, now / 1000);
        for (const item of plan.remove)
            log.info(
                `Pruned ${item.name} from the shared download cache: unused for more than ${days} days.`,
            );
        return plan;
    } finally {
        await lock.close();
        await rm(lockFile, { force: true });
    }
}
