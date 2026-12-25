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
import { createHash } from "node:crypto";
import { constants, createWriteStream } from "node:fs";
import {
    chmod,
    lstat,
    mkdir,
    mkdtemp,
    open,
    readFile,
    readdir,
    rename,
    rm,
    utimes,
    writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import zlib, { createInflateRaw } from "node:zlib";
import { EXPANDED_MARKER, discardCacheDirectory, removeTree } from "./cache-prune.mjs";
import { downloadCacheDirectory, downloadVerified } from "./download-cache.mjs";
import { isGameIconsInput, isGameIconsMember } from "./game-icons.mjs";

/** The directory of an expanded archive that holds the extracted members. */
const FILES = "files";

function temporaryPrefix(kind) {
    const host = createHash("sha256").update(os.hostname()).digest("hex").slice(0, 16);
    return `.art-${kind}-${host}-`;
}

// Temporary entries belong to one host and process; a live owner's are never swept.
async function sweepAbandoned(cache) {
    const prefixes = [temporaryPrefix("expand"), temporaryPrefix("scratch")];
    for (const entry of await readdir(cache, { withFileTypes: true })) {
        const prefix = prefixes.find((candidate) => entry.name.startsWith(candidate));
        if (!prefix) continue;
        const owner = /^(\d+)-[A-Za-z0-9]+(?:\.zip)?$/u.exec(entry.name.slice(prefix.length));
        if (!owner || !Number.isSafeInteger(Number(owner[1])) || Number(owner[1]) <= 0) continue;
        try {
            process.kill(Number(owner[1]), 0);
        } catch (error) {
            if (error.code === "ESRCH") await removeTree(path.join(cache, entry.name));
        }
    }
}

/**
 * Continue a CRC-32 over the next chunk, using the platform's native routine.
 *
 * @param {number} previous - The CRC of the bytes so far, 0 for none.
 * @param {Uint8Array} bytes - The next chunk.
 * @returns {number} The CRC of all bytes so far.
 */
export function crc32(previous, bytes) {
    return zlib.crc32(bytes, previous);
}
const maxIndexBytes = 64 * 1024 ** 2;
const indexName = /^[a-z0-9]+-metadata\.jsonl$/u;
async function readAt(file, length, position) {
    const bytes = Buffer.alloc(length);
    let offset = 0;
    while (offset < length) {
        const { bytesRead } = await file.read(bytes, offset, length - offset, position + offset);
        if (!bytesRead) throw new Error("truncated artwork archive");
        offset += bytesRead;
    }
    return bytes;
}
/**
 * Read a byte range of an open file in chunks.
 *
 * Each chunk is a positioned read of the one handle, so reading every member
 * of a large archive attaches no listener to the handle.
 *
 * @param {import("node:fs/promises").FileHandle} file - The open archive.
 * @param {number} start - The first byte.
 * @param {number} length - The number of bytes.
 * @param {AbortSignal} [signal] - Stops the read.
 * @returns {AsyncGenerator<Buffer>} The chunks in order.
 */
async function* rangeChunks(file, start, length, signal) {
    for (let offset = 0; offset < length;) {
        signal?.throwIfAborted();
        const size = Math.min(64 * 1024, length - offset);
        yield await readAt(file, size, start + offset);
        offset += size;
    }
}
function checkExtra(bytes) {
    for (let offset = 0; offset < bytes.length;) {
        if (offset + 4 > bytes.length) throw new Error("invalid artwork archive extra field");
        const type = bytes.readUInt16LE(offset),
            size = bytes.readUInt16LE(offset + 2);
        if (offset + 4 + size > bytes.length)
            throw new Error("invalid artwork archive extra field");
        if (type === 1) throw new Error("ZIP64 artwork archives are unsupported");
        offset += 4 + size;
    }
}
function entryName(bytes) {
    const name = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!name || name.startsWith("/") || /[\\:<>"|?*\x00-\x1f\uFFFD]/u.test(name))
        throw new Error("unsafe artwork archive path");
    const parts = name.split("/");
    if (
        parts.some(
            (part, i) =>
                part === "." ||
                part === ".." ||
                /[. ]$/u.test(part) ||
                /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part) ||
                (!part && i !== parts.length - 1),
        )
    )
        throw new Error("unsafe artwork archive path");
    return name;
}
async function entries(file, size, limits, signal) {
    if (size < 22 || size > limits.maxArchiveBytes) throw new Error("invalid artwork archive size");
    const tailSize = Math.min(size, 65557),
        tail = await readAt(file, tailSize, size - tailSize);
    let end = -1;
    for (let i = tail.length - 22; i >= 0; i--)
        if (
            tail.readUInt32LE(i) === 0x06054b50 &&
            i + 22 + tail.readUInt16LE(i + 20) === tail.length
        ) {
            end = i;
            break;
        }
    if (end < 0) throw new Error("invalid artwork archive footer");
    for (let i = end + 1; i <= tail.length - 22; i++)
        if (tail.readUInt32LE(i) === 0x06054b50)
            throw new Error("ambiguous artwork archive footer");
    const absoluteEnd = size - tailSize + end;
    if (end >= 20 && tail.readUInt32LE(end - 20) === 0x07064b50)
        throw new Error("ZIP64 artwork archives are unsupported");
    const count = tail.readUInt16LE(end + 10),
        dirSize = tail.readUInt32LE(end + 12),
        dirStart = tail.readUInt32LE(end + 16);
    if (
        !count ||
        count === 65535 ||
        count > limits.maxEntries ||
        dirSize > limits.maxDirectoryBytes ||
        tail.readUInt16LE(end + 4) ||
        tail.readUInt16LE(end + 6) ||
        tail.readUInt16LE(end + 8) !== count ||
        dirStart + dirSize !== absoluteEnd
    )
        throw new Error("unsupported artwork archive directory");
    const directory = await readAt(file, dirSize, dirStart),
        result = [],
        seen = new Set(),
        ranges = [];
    let at = 0,
        total = 0,
        indexes = 0;
    for (let i = 0; i < count; i++) {
        signal?.throwIfAborted();
        if (at + 46 > directory.length || directory.readUInt32LE(at) !== 0x02014b50)
            throw new Error("invalid artwork archive directory");
        const flags = directory.readUInt16LE(at + 8),
            method = directory.readUInt16LE(at + 10),
            crc = directory.readUInt32LE(at + 16),
            compressed = directory.readUInt32LE(at + 20),
            plain = directory.readUInt32LE(at + 24),
            nl = directory.readUInt16LE(at + 28),
            el = directory.readUInt16LE(at + 30),
            cl = directory.readUInt16LE(at + 32),
            mode = directory.readUInt32LE(at + 38) >>> 16,
            local = directory.readUInt32LE(at + 42);
        if (
            at + 46 + nl + el + cl > directory.length ||
            flags & ~(method === 8 ? 0x080e : 0x0808) ||
            ![0, 8].includes(method) ||
            [compressed, plain, local].includes(0xffffffff) ||
            directory.readUInt16LE(at + 34) !== 0 ||
            (mode & 0xf000 && ![0x8000, 0x4000].includes(mode & 0xf000))
        )
            throw new Error("unsupported artwork archive entry");
        if (plain > limits.maxEntryBytes || (total += plain) > limits.maxTotalBytes)
            throw new Error("artwork archive exceeds size limits");
        checkExtra(directory.subarray(at + 46 + nl, at + 46 + nl + el));
        const nameBytes = directory.subarray(at + 46, at + 46 + nl),
            name = entryName(nameBytes),
            isDir = name.endsWith("/"),
            index = indexName.test(name),
            documentation =
                name === "README.md" || name === "CHANGELOG.md" || name === "CATALOG.md" || index,
            vendored = isGameIconsMember(name),
            discard = documentation || (vendored && !isGameIconsInput(name));
        if (index) {
            if (indexes++) throw new Error("artwork archive carries more than one metadata index");
            if (plain > maxIndexBytes)
                throw new Error("artwork archive metadata index exceeds its limit");
        }
        const key = name.replace(/\/$/u, "").normalize("NFC").toLowerCase();
        if (seen.has(key)) throw new Error("duplicate artwork archive path");
        seen.add(key);
        if (
            isDir ?
                plain !== 0 || compressed !== 0 || (mode & 0xf000) === 0x8000
            :   (!documentation && !vendored && !/\.(?:png|svg)$/iu.test(name)) ||
                (mode & 0xf000) === 0x4000
        )
            throw new Error("unsupported artwork archive content");
        const header = await readAt(file, 30, local);
        if (
            header.readUInt32LE(0) !== 0x04034b50 ||
            header.readUInt16LE(6) !== flags ||
            header.readUInt16LE(8) !== method ||
            [crc, compressed, plain].some((value, index) => {
                const localValue = header.readUInt32LE(14 + index * 4);
                return localValue !== value && (!(flags & 8) || localValue !== 0);
            })
        )
            throw new Error("invalid artwork archive local header");
        const localName = header.readUInt16LE(26),
            localExtra = header.readUInt16LE(28),
            start = local + 30 + localName + localExtra;
        if (
            localName !== nl ||
            start + compressed > dirStart ||
            !(await readAt(file, localName, local + 30)).equals(nameBytes)
        )
            throw new Error("invalid artwork archive local path");
        checkExtra(await readAt(file, localExtra, local + 30 + localName));
        let rangeEnd = start + compressed;
        if (flags & 8) {
            const remaining = dirStart - rangeEnd;
            if (remaining < 12) throw new Error("missing artwork entry descriptor");
            const descriptor = await readAt(file, Math.min(16, remaining), rangeEnd);
            const validAt = (offset) =>
                descriptor.length >= offset + 12 &&
                descriptor.readUInt32LE(offset) === crc &&
                descriptor.readUInt32LE(offset + 4) === compressed &&
                descriptor.readUInt32LE(offset + 8) === plain;
            const signed =
                descriptor.length >= 16 && descriptor.readUInt32LE(0) === 0x08074b50 && validAt(4);
            if (!signed && !validAt(0)) throw new Error("invalid artwork entry descriptor");
            rangeEnd += signed ? 16 : 12;
        }
        ranges.push([local, rangeEnd]);
        result.push({ name, isDir, discard, index, method, crc, compressed, plain, start });
        at += 46 + nl + el + cl;
    }
    if (at !== directory.length) throw new Error("invalid artwork archive directory length");
    ranges.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ranges.length; i++)
        if (ranges[i][0] < ranges[i - 1][1]) throw new Error("overlapping artwork archive entries");
    return result;
}

const DEFAULT_MAX_ARCHIVE_BYTES = 2_000_000_000;

function archiveLimits(options) {
    const limits = {
        maxArchiveBytes: options.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES,
        maxDirectoryBytes: options.maxDirectoryBytes ?? 16_000_000,
        maxEntries: options.maxEntries ?? 10000,
        maxEntryBytes: options.maxEntryBytes ?? 256_000_000,
        maxTotalBytes: options.maxTotalBytes ?? 2_000_000_000,
    };
    for (const value of Object.values(limits))
        if (!Number.isSafeInteger(value) || value <= 0)
            throw new Error("artwork archive limits must be positive safe integers");
    return limits;
}

async function prepareCache(cacheDir) {
    const cache = cacheDir ?? downloadCacheDirectory();
    if (typeof cache !== "string" || !path.isAbsolute(cache))
        throw new Error("download cache directory must be absolute");
    await mkdir(cache, { recursive: true });
    await sweepAbandoned(cache);
    return cache;
}

/**
 * Name the expanded directory of an archive in the shared download cache.
 *
 * The name is the ZIP's file name without `.zip`, a hyphen and the SHA-256.
 * A file name that is not one plain token (letters, digits, `.`, `+`, `_`,
 * `-`, starting with a letter or digit and not ending with `.`) is replaced
 * by `archive`.
 *
 * @param {string} url - The archive's HTTPS URL.
 * @param {string} sha256 - The archive's lowercase SHA-256.
 * @returns {string} `<zip name>-<sha256>`.
 */
export function expandedArchiveName(url, sha256) {
    let stem = "";
    try {
        stem = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
    } catch {}
    stem = stem.replace(/\.zip$/iu, "");
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9._+-]{0,126}[A-Za-z0-9_+-])?$/u.test(stem)) stem = "archive";
    return `${stem}-${sha256}`;
}

/**
 * Read the completion marker of an expanded directory.
 *
 * @returns {Promise<{state: "absent"} | {state: "broken"} | {state: "complete", marker: {sha256: string, manifest: string, metadataIndex: string|null}}>}
 */
async function readMarker(directory, sha256) {
    try {
        const info = await lstat(directory);
        if (!info.isDirectory()) return { state: "broken" };
    } catch (error) {
        if (error.code === "ENOENT") return { state: "absent" };
        throw error;
    }
    try {
        const file = path.join(directory, EXPANDED_MARKER);
        const info = await lstat(file);
        if (!info.isFile() || info.size > 4096) return { state: "broken" };
        const marker = JSON.parse(await readFile(file, "utf8"));
        const files = await lstat(path.join(directory, FILES));
        if (
            !files.isDirectory() ||
            marker?.sha256 !== sha256 ||
            typeof marker.manifest !== "string" ||
            !/^[0-9a-f]{64}$/u.test(marker.manifest) ||
            !(
                marker.metadataIndex === null ||
                (typeof marker.metadataIndex === "string" && indexName.test(marker.metadataIndex))
            )
        )
            return { state: "broken" };
        return {
            state: "complete",
            marker: {
                sha256: marker.sha256,
                manifest: marker.manifest,
                metadataIndex: marker.metadataIndex,
            },
        };
    } catch (error) {
        if (error.code === "ENOENT" || error.code === "ENOTDIR" || error instanceof SyntaxError)
            return { state: "broken" };
        throw error;
    }
}

// The marker's modification time is the directory's last use, which a prune reads.
async function touch(directory) {
    const now = new Date();
    try {
        await utimes(path.join(directory, EXPANDED_MARKER), now, now);
    } catch (error) {
        if (!["EPERM", "EACCES", "EROFS"].includes(error.code)) throw error;
    }
}

async function makeReadOnly(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            await makeReadOnly(file);
            await chmod(file, 0o555);
        } else await chmod(file, 0o444);
    }
}

/**
 * Expand a verified ZIP into a new directory and write its completion marker.
 *
 * Masters, vendored icons and the vendored `license.txt` go under `files/`,
 * the metadata index beside it, and every other member is checked and
 * discarded. Everything below the directory is read-only afterwards.
 */
async function expandArchive(file, sha256, tree, limits, signal) {
    let archive;
    try {
        archive = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
        const info = await archive.stat();
        if (!info.isFile()) throw new Error("invalid artwork archive download");
        const list = await entries(archive, info.size, limits, signal);
        const root = path.join(tree, FILES);
        await mkdir(root, { mode: 0o700 });
        const manifest = [];
        let metadataIndex = null;
        for (const item of list) {
            signal?.throwIfAborted();
            const relative = item.index ? item.name : `${FILES}/${item.name}`;
            const output = path.join(tree, ...relative.split("/"));
            if (item.isDir) {
                await mkdir(output, { recursive: true, mode: 0o700 });
                continue;
            }
            const keep = item.index || !item.discard;
            if (keep) await mkdir(path.dirname(output), { recursive: true, mode: 0o700 });
            let crc = 0,
                actual = 0;
            const digest = createHash("sha256");
            const check = new Transform({
                transform(chunk, _, done) {
                    actual += chunk.length;
                    if (actual > item.plain || actual > limits.maxEntryBytes)
                        return done(new Error("artwork entry exceeds size limit"));
                    crc = crc32(crc, chunk);
                    digest.update(chunk);
                    done(null, chunk);
                },
            });
            if (item.compressed === 0) {
                if (item.plain !== 0 || item.method !== 0)
                    throw new Error("invalid empty artwork entry");
                if (keep) await open(output, "wx", 0o600).then((f) => f.close());
            } else {
                const input = rangeChunks(archive, item.start, item.compressed, signal);
                const inflater = item.method === 8 ? createInflateRaw() : undefined;
                const target =
                    keep ?
                        createWriteStream(output, { flags: "wx", mode: 0o600 })
                    :   new Writable({
                            write(_chunk, _encoding, done) {
                                done();
                            },
                        });
                const streams =
                    inflater ? [input, inflater, check, target] : [input, check, target];
                await pipeline(streams, { signal });
                if (inflater && inflater.bytesWritten !== item.compressed)
                    throw new Error("artwork entry has trailing compressed bytes");
            }
            if (actual !== item.plain || crc !== item.crc)
                throw new Error("artwork entry checksum or size mismatch");
            if (item.index) metadataIndex = item.name;
            if (keep) manifest.push(`${relative}\t${actual}\t${digest.digest("hex")}`);
        }
        await archive.close();
        archive = undefined;
        signal?.throwIfAborted();
        const marker = {
            sha256,
            manifest: createHash("sha256").update(manifest.sort().join("\n")).digest("hex"),
            metadataIndex,
        };
        await writeFile(path.join(tree, EXPANDED_MARKER), `${JSON.stringify(marker)}\n`, {
            flag: "wx",
            mode: 0o600,
        });
        await makeReadOnly(tree);
        return marker;
    } finally {
        await archive?.close();
    }
}

/**
 * Find or create the expanded directory of one archive in the shared cache.
 *
 * @returns {Promise<{directory: string, marker: {sha256: string, manifest: string, metadataIndex: string|null}, reused: boolean}>}
 */
async function expandedArchive(url, sha256, cache, limits, options) {
    if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/u.test(sha256))
        throw new Error("expected a lowercase SHA-256 digest");
    const name = expandedArchiveName(url, sha256);
    const directory = path.join(cache, name);
    const found = await readMarker(directory, sha256);
    if (found.state === "complete") {
        await touch(directory);
        return { directory, marker: found.marker, reused: true };
    }
    if (found.state === "broken") await discardCacheDirectory(cache, name);
    const tree = await mkdtemp(path.join(cache, `${temporaryPrefix("expand")}${process.pid}-`));
    const download = `${tree}.zip`;
    try {
        await downloadVerified(url, sha256, download, {
            fetch: options.fetch,
            signal: options.signal,
            maxBytes: limits.maxArchiveBytes,
        });
        const marker = await expandArchive(download, sha256, tree, limits, options.signal);
        await rm(download, { force: true });
        try {
            await rename(tree, directory);
        } catch (error) {
            if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(error.code)) throw error;
            // Another build expanded the same archive first; use its directory.
            const winner = await readMarker(directory, sha256);
            if (winner.state !== "complete") throw error;
            await touch(directory);
            return { directory, marker: winner.marker, reused: true };
        }
        await chmod(directory, 0o555);
        await touch(directory);
        return { directory, marker, reused: false };
    } finally {
        await rm(download, { force: true });
        await removeTree(tree);
    }
}

/**
 * Expand every archive `art.archives` declares into the shared download cache.
 *
 * An archive whose expanded directory is already complete is kept, and its
 * last use is updated. Otherwise the archive is downloaded, verified and
 * expanded exactly as {@link openArtArchive} does it, and the ZIP is deleted.
 * No token is sent: the archives are public release downloads. A failure is
 * located at the `art.archives` entry and never names the query string of the
 * URL.
 *
 * @param {object} config The resolved build configuration.
 * @param {{fetch?: typeof globalThis.fetch, cacheDir?: string, signal?: AbortSignal}} [options] The fetch implementation, the shared download cache directory and a stop signal.
 * @returns {Promise<number>} How many archives are expanded in the cache.
 */
export async function fetchArtArchives(config, { fetch, cacheDir, signal } = {}) {
    const archives = config?.art?.archives ?? [];
    if (!archives.length) return 0;
    const { configSourcePath, locateConfigError } = await import("./pack-config.mjs");
    const limits = archiveLimits({});
    const cache = await prepareCache(cacheDir);
    for (const [index, archive] of archives.entries()) {
        try {
            await expandedArchive(archive.url, archive.sha256, cache, limits, { fetch, signal });
        } catch (cause) {
            const field = `art.archives[${index}]`;
            const error = Object.assign(new Error(`${field}: ${cause.message}`), { field });
            throw locateConfigError(error, configSourcePath(config));
        }
    }
    return archives.length;
}

/**
 * Open the expanded directory of an original-art ZIP in the shared cache.
 *
 * The directory is `<zip name>-<sha256>` (see {@link expandedArchiveName}).
 * When it holds its completion marker it is used as it is: nothing is
 * downloaded, hashed or extracted. Otherwise the ZIP is downloaded to a
 * temporary file in the cache, its SHA-256 is verified, and it is expanded
 * into a temporary directory beside the final one. The marker records the
 * digest and a hash of the expanded files' manifest; the tree is made
 * read-only and moved into place in one step. The ZIP is deleted whether
 * the expansion succeeds, fails or is cancelled. When two builds expand one
 * archive at once, the later rename fails and that build uses the
 * directory the first one placed. Every use updates the marker's
 * modification time.
 *
 * A member is a PNG or SVG master, a root `README.md`, `CHANGELOG.md`,
 * `CATALOG.md` or `<name>-metadata.jsonl`, or vendored Game-Icons content: a
 * file under `assets/vendor/game-icons/`, or `assets/vendor/game-icons.yaml`
 * or `assets/vendor/game-icons.manifest.sha256` beside it. Any other member
 * refuses the archive. Every member passes the same path, size and checksum
 * checks. Masters, vendored icons and the vendored `license.txt` are written
 * under the root; the metadata index is kept beside the root; every other
 * member is checked and discarded.
 * @param {string} url HTTPS archive URL.
 * @param {string} sha256 Expected lowercase SHA-256.
 * @param {{cacheDir?: string, fetch?: typeof globalThis.fetch, signal?: AbortSignal, maxArchiveBytes?: number, maxDirectoryBytes?: number, maxEntries?: number, maxEntryBytes?: number, maxTotalBytes?: number}} [options] Cache, request and archive limits.
 * @returns {Promise<{root: string, directory: string, reused: boolean, scratch: string, readMetadataIndex: () => Promise<Buffer|undefined>, dispose: () => Promise<void>}>} The read-only root of the extracted members, the expanded directory, whether that directory was already complete, an empty private directory the build may write derived inputs to, a reader of the root-level `<name>-metadata.jsonl` when the archive carries one, and the cleanup function that removes the private directory.
 */
export async function openArtArchive(url, sha256, options = {}) {
    const limits = archiveLimits(options);
    const cache = await prepareCache(options.cacheDir);
    const { directory, marker, reused } = await expandedArchive(
        url,
        sha256,
        cache,
        limits,
        options,
    );
    const scratch = await mkdtemp(path.join(cache, `${temporaryPrefix("scratch")}${process.pid}-`));
    return {
        root: path.join(directory, FILES),
        directory,
        reused,
        scratch,
        async readMetadataIndex() {
            return marker.metadataIndex === null ?
                    undefined
                :   readFile(path.join(directory, marker.metadataIndex));
        },
        async dispose() {
            await removeTree(scratch);
        },
    };
}
