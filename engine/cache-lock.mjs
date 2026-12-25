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
 * Locks and reader leases for the keys of the shared download cache.
 *
 * The cache serves one host. Both kinds are empty files in the cache's
 * `.locks/` directory, named `<key>.<kind>.<host>.<pid>.<token>`. The key is
 * lower-cased, so two spellings that a case-insensitive file system treats as
 * one name share one lock. The kind is `lock` or `lease`, the host is a hash
 * of the host name and the token is random, so only its owner names a file.
 *
 * `.locks/` has mode `2775` and each file mode `0664`, set after creation so
 * the umask cannot narrow them. Every account in the cache's group can then
 * add, read and remove these files.
 *
 * A claim from this host is live while its process exists, whichever account
 * runs it. A claim whose process is gone is stale. A stale claim is moved
 * aside before it is removed, so a removal never reaches another owner's
 * file. A claim from another host is never reclaimed: the cache must not be
 * shared across hosts, and a person removes such a file by hand.
 *
 * A lock claim holds the lock when no other live lock claim for its key
 * exists; two claims made together both give way and try again. A holder
 * calls `assertHeld` immediately before each change it makes under the lock.
 * That call fails once the holder's file is gone.
 *
 * @module
 */
import { createHash, randomBytes } from "node:crypto";
import { chmod, lstat, open, readdir, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CACHE_FILE_MODE, ensureCacheDirectory } from "./download-cache.mjs";

const LOCKS = ".locks";
const CLAIM = /^(.+)\.(lock|lease)\.([0-9a-f]{16})\.([1-9]\d*)\.[0-9a-f]{12}$/u;
const ASIDE = ".stale";

/**
 * A short hash of this host's name, which marks the entries this host owns.
 *
 * @returns {string} Sixteen lowercase hexadecimal digits.
 */
export function hostId() {
    return createHash("sha256").update(os.hostname()).digest("hex").slice(0, 16);
}

/**
 * The coordination key of a cache entry name: the name in lower case. Build
 * and prune both pass names through it.
 *
 * @param {string} name - A cache entry name, such as an expanded directory's.
 * @returns {string} The key.
 */
export function cacheKey(name) {
    return name.toLowerCase();
}

/** The `code` of the error a lock from another host gives. */
export const FOREIGN_CLAIM = "EFOREIGNCLAIM";

/**
 * The message for a lock or lease file another host made.
 *
 * @param {string} file - The file in `.locks/`.
 * @returns {string} What happened and how to clear it.
 */
export function foreignClaimMessage(file) {
    return (
        `${file} belongs to another host. The shared download cache serves one host ` +
        "and must not be shared across hosts. When no build runs on that host, remove the file by hand."
    );
}

function processGone(pid) {
    try {
        process.kill(pid, 0);
        return false;
    } catch (error) {
        // EPERM: the process exists and another account runs it.
        return error.code === "ESRCH";
    }
}

/**
 * @typedef {object} CacheClaim
 * @property {string} file - The claim's file in `.locks/`.
 * @property {() => Promise<void>} assertHeld - Throws when the claim's file
 *   is gone.
 * @property {() => Promise<void>} release - Removes the claim's file.
 */

/** @returns {Promise<CacheClaim>} */
async function claim(cacheDir, key, kind) {
    const dir = path.join(cacheDir, LOCKS);
    await ensureCacheDirectory(dir);
    const name = `${cacheKey(key)}.${kind}.${hostId()}.${process.pid}.${randomBytes(6).toString("hex")}`;
    const file = path.join(dir, name);
    await (await open(file, "wx", CACHE_FILE_MODE)).close();
    await chmod(file, CACHE_FILE_MODE);
    return {
        file,
        // Only this claim's token names the file, so its presence means the claim still holds.
        async assertHeld() {
            try {
                await lstat(file);
            } catch (error) {
                if (error.code !== "ENOENT") throw error;
                throw new Error(
                    `the ${kind} of cache key ${cacheKey(key)} has been lost; nothing was changed`,
                );
            }
        },
        release: () => rm(file, { force: true }),
    };
}

async function removeStale(file) {
    const aside = `${file}.${randomBytes(6).toString("hex")}${ASIDE}`;
    try {
        await rename(file, aside);
    } catch (error) {
        if (error.code === "ENOENT") return;
        throw error;
    }
    await rm(aside, { force: true });
}

/**
 * List the live claims of one kind, and remove the stale ones it meets when
 * `sweep` is set.
 *
 * @param {string} cacheDir - The shared download cache.
 * @param {{key?: string, kind: "lock"|"lease", sweep?: boolean, own?: string}} options -
 *   The key (every key when omitted), the kind, whether to remove stale
 *   claims, and the caller's own claim, which is always live.
 * @returns {Promise<{file: string, key: string, foreign: boolean}[]>} The live claims.
 */
async function liveClaims(cacheDir, { key, kind, sweep = true, own }) {
    const dir = path.join(cacheDir, LOCKS);
    let names;
    try {
        names = await readdir(dir);
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
    const host = hostId(),
        live = [];
    for (const name of names) {
        const file = path.join(dir, name);
        // A sweep that stopped between its rename and its removal left this file.
        if (name.endsWith(ASIDE)) {
            if (sweep) await rm(file, { force: true });
            continue;
        }
        const found = CLAIM.exec(name);
        if (!found || found[2] !== kind) continue;
        const claimKey = cacheKey(found[1]);
        if (key !== undefined && claimKey !== key) continue;
        const foreign = found[3] !== host;
        if (file === own || foreign || !processGone(Number(found[4])))
            live.push({ file, key: claimKey, foreign });
        else if (sweep) await removeStale(file);
    }
    return live;
}

/**
 * Try once to take the lock of one cache key.
 *
 * @param {string} cacheDir - The shared download cache.
 * @param {string} key - The key, such as an expanded directory's name.
 * @returns {Promise<CacheClaim|undefined>} The lock, or `undefined` when
 *   another owner on this host holds it.
 * @throws {Error} When a lock from another host holds the key. The error's
 *   `code` is {@link FOREIGN_CLAIM} and its `file` is the lock file.
 */
export async function tryLockCacheKey(cacheDir, key) {
    const lock = await claim(cacheDir, key, "lock");
    const others = (
        await liveClaims(cacheDir, { key: cacheKey(key), kind: "lock", own: lock.file })
    ).filter((other) => other.file !== lock.file);
    if (!others.length) return lock;
    await lock.release();
    const foreign = others.find((other) => other.foreign);
    if (foreign)
        throw Object.assign(new Error(foreignClaimMessage(foreign.file)), {
            code: FOREIGN_CLAIM,
            file: foreign.file,
        });
    return undefined;
}

/**
 * Run a function while holding the lock of one cache key, waiting while
 * another owner holds it.
 *
 * @template T
 * @param {string} cacheDir - The shared download cache.
 * @param {string} key - The key, such as an expanded directory's name.
 * @param {AbortSignal|undefined} signal - Stops the wait for the lock.
 * @param {(lock: CacheClaim) => Promise<T>} task - The work done under the
 *   lock, which calls `lock.assertHeld()` before each change.
 * @returns {Promise<T>} What the task returns.
 */
export async function withCacheKeyLock(cacheDir, key, signal, task) {
    let lock;
    while (!(lock = await tryLockCacheKey(cacheDir, key))) {
        signal?.throwIfAborted();
        await sleep(10 + Math.random() * 40, undefined, { signal });
    }
    try {
        return await task(lock);
    } finally {
        await lock.release();
    }
}

/**
 * Lease one cache key for reading until the lease is released.
 *
 * @param {string} cacheDir - The shared download cache.
 * @param {string} key - The expanded directory's name.
 * @returns {Promise<CacheClaim>} The lease.
 */
export async function leaseCacheKey(cacheDir, key) {
    return claim(cacheDir, key, "lease");
}

/**
 * The protected keys of the cache: every key with a live lease, and every key
 * a lock from another host holds. With `sweep`, every stale lease and lock is
 * removed on the way.
 *
 * @param {string} cacheDir - The shared download cache.
 * @param {boolean} [sweep] - Whether to remove stale leases and locks.
 * @returns {Promise<{keys: Set<string>, foreign: string[]}>} The protected
 *   keys, in lower case, and the lock and lease files another host made.
 */
export async function cacheLeases(cacheDir, sweep = false) {
    const locks = await liveClaims(cacheDir, { kind: "lock", sweep });
    const leases = await liveClaims(cacheDir, { kind: "lease", sweep });
    const foreign = [...locks, ...leases].filter((item) => item.foreign);
    return {
        keys: new Set([...leases, ...foreign].map((item) => item.key)),
        foreign: foreign.map((item) => item.file),
    };
}
