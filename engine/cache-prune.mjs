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
 * Prune the expanded artwork archives of the shared download cache by last use,
 * and discard named ones.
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
import {
    cacheKey,
    cacheLeases,
    FOREIGN_CLAIM,
    foreignClaimMessage,
    tryLockCacheKey,
    withCacheKeyLock,
} from "./cache-lock.mjs";
import { CACHE_DIR_MODE, CACHE_FILE_MODE, downloadCacheDirectory } from "./download-cache.mjs";

/** The completion marker an expanded archive directory holds. */
export const EXPANDED_MARKER = "complete.json";

/** Days without use after which a prune removes an expanded archive. */
export const DEFAULT_CACHE_DAYS = 3;

const DAY_MS = 86_400_000;
const EXPANDED_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._+-]*[A-Za-z0-9_+-])?-[0-9a-f]{64}$/u;
const ASIDE_PREFIX = ".prune-";
const STAMP_FILE = ".prune.stamp";
// The lock key of the end-of-build prune; no expanded directory has this name.
const PRUNE_KEY = "prune";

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
    // Removal lists and changes the directory. A group-writable directory of another
    // account allows that, and only its owner may chmod it.
    if ((info.mode & 0o700) !== 0o700) await chmod(target, CACHE_DIR_MODE);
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
 * Remove a tree as {@link removeTree} does, and leave it in place when the
 * file system refuses the removal because another account owns part of it.
 * Any other failure throws.
 *
 * @param {string} target - The absolute path to remove.
 * @returns {Promise<boolean>} True when the tree is gone, false when it is
 *   left in place.
 */
export async function removeTreeIfPermitted(target) {
    try {
        await removeTree(target);
        return true;
    } catch (error) {
        if (error.code === "EACCES" || error.code === "EPERM") return false;
        throw error;
    }
}

/**
 * Rename one directory of the cache aside, so no build sees a partly removed
 * tree under its name. The caller holds the directory's lock and removes the
 * returned tree after releasing it. The lock is checked immediately before the
 * rename, and a lock reclaimed as stale fails the call without touching the
 * directory.
 *
 * @param {string} cacheDir - The shared download cache.
 * @param {string} name - The directory's name in the cache.
 * @param {{assertHeld: () => Promise<void>}} lock - The directory's lock.
 * @returns {Promise<string|undefined>} The tree to remove, or `undefined`
 *   when the directory is absent.
 */
export async function setCacheDirectoryAside(cacheDir, name, lock) {
    const aside = path.join(cacheDir, `${ASIDE_PREFIX}${name}-${randomBytes(6).toString("hex")}`);
    await lock.assertHeld();
    try {
        await rename(path.join(cacheDir, name), aside);
    } catch (error) {
        if (error.code === "ENOENT") return undefined;
        throw error;
    }
    return aside;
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

// A marker this account cannot reach, in a directory another account keeps
// private, counts as absent.
async function lastUse(directory) {
    try {
        return (await lstat(path.join(directory, EXPANDED_MARKER))).mtimeMs;
    } catch (error) {
        if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(error.code)) throw error;
        return (await lstat(directory)).mtimeMs;
    }
}

/**
 * @typedef {object} CachePrunePlan
 * @property {string} cacheDir - The shared download cache.
 * @property {number} days - The prune window.
 * @property {{name: string, lastUsed: number, inUse?: true}[]} keep - Directories used
 *   within the window, and directories a build is reading.
 * @property {{name: string, lastUsed: number}[]} remove - Directories unused for longer.
 * @property {string[]} abandoned - Directories a stopped prune or build moved aside.
 * @property {string[]} leftover - Directories moved aside that another account
 *   owns, so this account cannot delete them. A prune run by the owning account
 *   deletes them.
 * @property {string[]} foreign - Lock and lease files another host made,
 *   which the prune treats as live and never removes.
 * @property {boolean} removed - Whether the plan was carried out.
 */

/**
 * Plan a prune of the shared download cache and, with `yes`, carry it out.
 *
 * A directory named `<zip name>-<sha256>` is removed when its completion
 * marker was last modified more than `days` days before `now`; one without a
 * marker, or with a marker this account cannot reach, counts from its own
 * modification time. A directory with a live
 * reader lease is kept, whatever its age. Each removal takes the directory's
 * lock, checks the leases and the last use again and renames the directory
 * aside, then deletes it after releasing the lock. A directory a stopped
 * prune or build left aside is deleted too, and so are stale locks and leases.
 * A tree moved aside that the file system refuses to delete, because another
 * account owns it, stays aside and the plan lists it under `leftover`. A lock
 * or lease from another host is never removed: the plan lists it, keeps the
 * directory whose key it holds and prunes the others. Nothing else in the
 * cache is touched.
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
    const plan = {
        cacheDir,
        days,
        keep: [],
        remove: [],
        abandoned: [],
        leftover: [],
        foreign: [],
        removed: yes,
    };
    let entries;
    try {
        entries = await readdir(cacheDir, { withFileTypes: true });
    } catch (error) {
        if (error.code === "ENOENT") return plan;
        throw error;
    }
    const limit = days * DAY_MS;
    const leases = await cacheLeases(cacheDir, yes);
    const leased = leases.keys;
    plan.foreign = leases.foreign;
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (entry.name.startsWith(ASIDE_PREFIX)) plan.abandoned.push(entry.name);
        else if (entry.isDirectory() && isExpandedArchiveName(entry.name)) {
            const item = {
                name: entry.name,
                lastUsed: await lastUse(path.join(cacheDir, entry.name)),
            };
            if (leased.has(cacheKey(item.name))) plan.keep.push({ ...item, inUse: true });
            else (now - item.lastUsed > limit ? plan.remove : plan.keep).push(item);
        }
    }
    if (!yes) return plan;
    const cleared = [];
    for (const name of plan.abandoned)
        if (await removeTreeIfPermitted(path.join(cacheDir, name))) cleared.push(name);
        else plan.leftover.push(name);
    plan.abandoned = cleared;
    const removed = [];
    for (const item of plan.remove) {
        // A build may have opened or used the directory since the plan was made.
        const aside = await withCacheKeyLock(cacheDir, item.name, undefined, async (lock) => {
            if ((await cacheLeases(cacheDir)).keys.has(cacheKey(item.name))) {
                plan.keep.push({ ...item, inUse: true });
                return undefined;
            }
            const lastUsed = await lastUse(path.join(cacheDir, item.name)).catch(() => undefined);
            if (lastUsed === undefined) return undefined;
            if (now - lastUsed <= limit) {
                plan.keep.push({ name: item.name, lastUsed });
                return undefined;
            }
            return setCacheDirectoryAside(cacheDir, item.name, lock);
        }).catch((error) => {
            // Another host locked the key after the plan was made.
            if (error.code !== FOREIGN_CLAIM) throw error;
            if (!plan.foreign.includes(error.file)) plan.foreign.push(error.file);
            plan.keep.push({ ...item, inUse: true });
            return undefined;
        });
        if (aside === undefined) continue;
        if (await removeTreeIfPermitted(aside)) removed.push(item);
        else plan.leftover.push(path.basename(aside));
    }
    plan.remove = removed;
    return plan;
}

/**
 * @typedef {object} CacheDiscard
 * @property {string} cacheDir - The shared download cache.
 * @property {string[]} discarded - Directories removed.
 * @property {string[]} absent - Names with no directory in the cache.
 * @property {string[]} inUse - Directories kept because a build is reading
 *   them, or because a lock or lease from another host holds them.
 * @property {string[]} leftover - Directories moved aside that another account
 *   owns, so this account cannot delete them. A prune run by the owning account
 *   deletes them.
 * @property {string[]} foreign - Lock and lease files another host made,
 *   which keep the directories they hold.
 */

/**
 * Discard named expanded archive directories from the shared download cache.
 *
 * Each name is a directory name `<zip name>-<sha256>`; any other name refuses
 * the call before anything is removed. Under the directory's lock, a
 * directory with a live reader lease is kept, and any other is moved aside.
 * The tree moved aside is deleted after the lock is released, so no build sees
 * a partly removed tree. The next build that needs the archive downloads,
 * verifies and expands it again, which checks its digest afresh. A lock or
 * lease from another host keeps its directory and is never removed.
 *
 * @param {{cacheDir?: string, names: string[]}} options - The cache and the
 *   directory names.
 * @returns {Promise<CacheDiscard>} What was removed and what was kept.
 */
export async function discardCacheDirectories({ cacheDir = downloadCacheDirectory(), names }) {
    if (!path.isAbsolute(cacheDir)) throw new Error("download cache directory must be absolute");
    if (!Array.isArray(names) || !names.length)
        throw new Error("name at least one expanded archive directory to discard");
    for (const name of names)
        if (typeof name !== "string" || !isExpandedArchiveName(name))
            throw new Error(
                `${JSON.stringify(String(name).slice(0, 160))} is not the name of an expanded ` +
                    "archive directory, which is <zip name>-<sha256>",
            );
    const result = { cacheDir, discarded: [], absent: [], inUse: [], leftover: [], foreign: [] };
    const unique = [...new Set(names)];
    try {
        if (!(await lstat(cacheDir)).isDirectory())
            throw new Error(`${cacheDir} is not a directory`);
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        result.absent.push(...unique);
        return result;
    }
    for (const name of unique) {
        const key = cacheKey(name);
        let outcome;
        try {
            outcome = await withCacheKeyLock(cacheDir, name, undefined, async (lock) => {
                const leases = await cacheLeases(cacheDir);
                if (leases.keys.has(key)) {
                    for (const file of leases.foreign)
                        if (path.basename(file).startsWith(`${key}.`)) result.foreign.push(file);
                    return { state: "in-use" };
                }
                const aside = await setCacheDirectoryAside(cacheDir, name, lock);
                return aside === undefined ? { state: "absent" } : { state: "aside", aside };
            });
        } catch (error) {
            if (error.code !== FOREIGN_CLAIM) throw error;
            result.foreign.push(error.file);
            result.inUse.push(name);
            continue;
        }
        if (outcome.state === "in-use") result.inUse.push(name);
        else if (outcome.state === "absent") result.absent.push(name);
        else if (await removeTreeIfPermitted(outcome.aside)) result.discarded.push(name);
        else result.leftover.push(path.basename(outcome.aside));
    }
    return result;
}

/**
 * Describe the result of a discard, one line per directory.
 *
 * @param {CacheDiscard} result - What {@link discardCacheDirectories} returned.
 * @returns {string[]} The lines to print.
 */
export function cacheDiscardLines(result) {
    const lines = [`Shared download cache: ${result.cacheDir}`];
    for (const name of result.discarded) lines.push(`removed ${name}`);
    for (const name of result.absent) lines.push(`absent  ${name} (not in the cache)`);
    for (const name of result.inUse) lines.push(`kept    ${name} (in use)`);
    for (const name of result.leftover)
        lines.push(`warning: ${leftoverMessage(result.cacheDir, name)}`);
    for (const file of result.foreign) lines.push(`warning: ${foreignClaimMessage(file)}`);
    return lines;
}

function leftoverMessage(cacheDir, name) {
    return (
        `${path.join(cacheDir, name)} is moved aside, and another account owns files in it, ` +
        "so this account cannot delete it. A prune run by the owning account deletes it."
    );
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
        lines.push(
            `keep    ${item.name} (last used ${when(item.lastUsed)}${item.inUse ? ", in use" : ""})`,
        );
    for (const item of plan.remove)
        lines.push(`remove  ${item.name} (last used ${when(item.lastUsed)})`);
    for (const name of plan.abandoned) lines.push(`remove  ${name} (moved aside earlier)`);
    for (const name of plan.leftover)
        lines.push(`warning: ${leftoverMessage(plan.cacheDir, name)}`);
    for (const file of plan.foreign) lines.push(`warning: ${foreignClaimMessage(file)}`);
    const count = plan.remove.length + plan.abandoned.length;
    if (!count) lines.push("Nothing to remove.");
    else if (plan.removed) lines.push(`Removed ${count} director${count === 1 ? "y" : "ies"}.`);
    else
        lines.push(
            `Nothing removed: run with --yes to remove ${count} director${count === 1 ? "y" : "ies"}.`,
        );
    return lines;
}

/**
 * Prune the shared download cache at the end of a build, at most once a day.
 *
 * The run holds the cache's prune lock, so two builds never prune at once,
 * and records its time in `.prune.stamp`; a run within a day of the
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
    let lock;
    try {
        lock = await tryLockCacheKey(cacheDir, PRUNE_KEY);
    } catch (error) {
        log.warn(`Skipped the daily prune of the shared download cache: ${error.message}`);
        return undefined;
    }
    if (!lock) return undefined;
    try {
        const stamp = path.join(cacheDir, STAMP_FILE);
        const last = await lstat(stamp).then(
            (info) => info.mtimeMs,
            () => undefined,
        );
        if (last !== undefined && now - last < DAY_MS) return undefined;
        const plan = await pruneCache({ cacheDir, days, now, yes: true });
        // A new file moved over the stamp, since only a file's owner may set its times.
        const next = `${stamp}.${randomBytes(6).toString("hex")}`;
        await (await open(next, "wx", CACHE_FILE_MODE)).close();
        await chmod(next, CACHE_FILE_MODE);
        await utimes(next, now / 1000, now / 1000);
        await rename(next, stamp);
        for (const item of plan.remove)
            log.info(
                `Pruned ${item.name} from the shared download cache: unused for more than ${days} days.`,
            );
        for (const name of plan.leftover) log.warn(leftoverMessage(cacheDir, name));
        for (const file of plan.foreign) log.warn(foreignClaimMessage(file));
        return plan;
    } finally {
        await lock.release();
    }
}
