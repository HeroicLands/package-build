/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { downloadCached, downloadCacheDirectory } from "../engine/download-cache.mjs";

const hooks = vi.hoisted(() => ({
    beforeLstat: undefined as undefined | ((file: string) => Promise<void>),
}));
vi.mock("node:fs/promises", async (importOriginal) => {
    const actual = await importOriginal<typeof import("node:fs/promises")>();
    return {
        ...actual,
        lstat: async (file: string) => {
            await hooks.beforeLstat?.(file);
            return actual.lstat(file);
        },
    };
});

const roots: string[] = [];
const content = Buffer.from("A shared verified file\n");
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const digest = sha(content);
const url = "https://example.test/art";
async function root() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "download-cache-test-"));
    roots.push(dir);
    return dir;
}
const response = () =>
    new Response(content, { headers: { "content-length": String(content.length) } });
afterEach(async () => {
    await Promise.all(roots.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
    hooks.beforeLstat = undefined;
    vi.unstubAllEnvs();
});

it("shares a verified download across callers and works offline on a hit", async () => {
    const cacheDir = await root();
    const fetcher = vi.fn(async () => response());
    const first = await downloadCached(url, digest, { cacheDir, fetch: fetcher });
    const second = await downloadCached("https://other.test/index", digest, {
        cacheDir,
        fetch: async () => {
            throw new Error("network unavailable");
        },
    });
    expect(first).toBe(second);
    expect(await fs.readFile(second)).toEqual(content);
    expect(fetcher).toHaveBeenCalledTimes(1);
});

it("replaces a corrupt cache entry only after verifying the download", async () => {
    const cacheDir = await root();
    const file = path.join(cacheDir, digest);
    await fs.writeFile(file, "corrupt");
    await expect(
        downloadCached(url, digest, { cacheDir, fetch: async () => new Response("wrong") }),
    ).rejects.toThrow(/SHA-256/);
    expect(await fs.readFile(file, "utf8")).toBe("corrupt");
    await downloadCached(url, digest, { cacheDir, fetch: async () => response() });
    expect(await fs.readFile(file)).toEqual(content);
    expect(await fs.readdir(cacheDir)).toEqual([digest]);
});

it("rejects interrupted, truncated and oversized responses without caching", async () => {
    const cacheDir = await root();
    const broken = new ReadableStream({
        start(controller) {
            controller.enqueue(new Uint8Array([1]));
            controller.error(new Error("interrupted"));
        },
    });
    await expect(
        downloadCached(url, digest, { cacheDir, fetch: async () => new Response(broken) }),
    ).rejects.toThrow();
    await expect(
        downloadCached(url, digest, {
            cacheDir,
            fetch: async () => new Response(content, { headers: { "content-length": "100" } }),
        }),
    ).rejects.toThrow(/incomplete/);
    await expect(
        downloadCached(url, digest, { cacheDir, maxBytes: 2, fetch: async () => response() }),
    ).rejects.toThrow(/size/);
    expect(await fs.readdir(cacheDir)).toEqual([]);
});

it("installs only verified bytes when callers download concurrently", async () => {
    const cacheDir = await root();
    const results = await Promise.all(
        Array.from({ length: 4 }, () =>
            downloadCached(url, digest, { cacheDir, fetch: async () => response() }),
        ),
    );
    expect(new Set(results).size).toBe(1);
    expect(await fs.readFile(results[0])).toEqual(content);
    expect(await fs.readdir(cacheDir)).toEqual([digest]);
});

it("uses an absolute XDG cache outside caller directories", async () => {
    const base = await root();
    vi.stubEnv("PACKAGE_BUILD_CACHE_DIR", "");
    vi.stubEnv("XDG_CACHE_HOME", path.join(base, "cache"));
    expect(downloadCacheDirectory()).toBe(path.join(base, "cache", "heroiclands", "downloads"));
    const actual = await downloadCached(url, digest, { fetch: async () => response() });
    expect(actual).toBe(path.join(downloadCacheDirectory(), digest));
});

it("takes the cache from PACKAGE_BUILD_CACHE_DIR before XDG, and an explicit cacheDir before both", async () => {
    const base = await root();
    vi.stubEnv("XDG_CACHE_HOME", path.join(base, "xdg"));
    vi.stubEnv("PACKAGE_BUILD_CACHE_DIR", path.join(base, "host"));
    expect(downloadCacheDirectory()).toBe(path.join(base, "host"));
    const shared = await downloadCached(url, digest, { fetch: async () => response() });
    expect(shared).toBe(path.join(base, "host", digest));
    expect((await fs.stat(path.join(base, "host"))).mode & 0o7777).toBe(0o2775);
    expect((await fs.stat(shared)).mode & 0o777).toBe(0o664);
    const cacheDir = path.join(base, "explicit");
    const explicit = await downloadCached(url, digest, { cacheDir, fetch: async () => response() });
    expect(explicit).toBe(path.join(cacheDir, digest));
    vi.stubEnv("PACKAGE_BUILD_CACHE_DIR", "relative/cache");
    expect(() => downloadCacheDirectory()).toThrow(
        "PACKAGE_BUILD_CACHE_DIR must be an absolute path",
    );
});

it("rejects malformed pins, credentialed URLs and relative cache directories", async () => {
    await expect(downloadCached(url, digest.toUpperCase())).rejects.toThrow(/SHA-256/);
    await expect(downloadCached("https://user:secret@example.test/file", digest)).rejects.toThrow(
        /URL/,
    );
    await expect(downloadCached(url, digest, { cacheDir: "relative" })).rejects.toThrow(/absolute/);
});

it("does not accept a digest-named symlink even when its target matches", async () => {
    const base = await root();
    const cacheDir = path.join(base, "cache");
    await fs.mkdir(cacheDir);
    const external = path.join(base, "external");
    await fs.writeFile(external, content);
    await fs.symlink(external, path.join(cacheDir, digest));
    const fetcher = vi.fn(async () => response());
    const file = await downloadCached(url, digest, { cacheDir, fetch: fetcher });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((await fs.lstat(file)).isSymbolicLink()).toBe(false);
    expect(await fs.readFile(external)).toEqual(content);
    expect(await fs.readFile(file)).toEqual(content);
});

it.each(["http://example.test/insecure", "https://user:secret@example.test/private"])(
    "refuses a redirect before requesting %s",
    async (location) => {
        const cacheDir = await root();
        const fetcher = vi.fn(
            async () => new Response("redirect", { status: 302, headers: { location } }),
        );
        await expect(downloadCached(url, digest, { cacheDir, fetch: fetcher })).rejects.toThrow(
            /URL/,
        );
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(await fs.readdir(cacheDir)).toEqual([]);
    },
);

it("rejects an insecure intermediate redirect even if it could redirect back to HTTPS", async () => {
    const cacheDir = await root();
    const fetcher = vi.fn(async (request: string) =>
        request === url ?
            new Response(null, {
                status: 302,
                headers: { location: "http://example.test/intermediate" },
            })
        :   new Response(null, {
                status: 302,
                headers: { location: "https://example.test/final" },
            }),
    );
    await expect(downloadCached(url, digest, { cacheDir, fetch: fetcher })).rejects.toThrow(/URL/);
    expect(fetcher).toHaveBeenCalledTimes(1);
});

it("bounds redirect loops and cancels their response bodies", async () => {
    const cacheDir = await root();
    let cancelled = 0;
    const fetcher = vi.fn(
        async () =>
            new Response(
                new ReadableStream({
                    cancel() {
                        cancelled++;
                    },
                }),
                {
                    status: 302,
                    headers: { location: "/loop" },
                },
            ),
    );
    await expect(downloadCached(url, digest, { cacheDir, fetch: fetcher })).rejects.toThrow(
        /redirect/,
    );
    expect(fetcher).toHaveBeenCalledTimes(6);
    expect(cancelled).toBe(6);
    expect(await fs.readdir(cacheDir)).toEqual([]);
});

it("honors cancellation before verifying a cache hit", async () => {
    const cacheDir = await root();
    await fs.writeFile(path.join(cacheDir, digest), content);
    const controller = new AbortController();
    controller.abort();
    const fetcher = vi.fn(async () => response());
    await expect(
        downloadCached(url, digest, { cacheDir, fetch: fetcher, signal: controller.signal }),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
});

it("rechecks a verified file replaced by another writer during verification", async () => {
    const cacheDir = await root();
    const target = path.join(cacheDir, digest);
    let observations = 0;
    hooks.beforeLstat = async (file) => {
        if (file !== target || ++observations !== 3) return;
        const replacement = path.join(cacheDir, "other-writer");
        await fs.writeFile(replacement, content);
        await fs.rename(replacement, target);
    };
    const fetcher = vi.fn(async () => response());
    expect(await downloadCached(url, digest, { cacheDir, fetch: fetcher })).toBe(target);
    expect(observations).toBe(5);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await fs.readFile(target)).toEqual(content);
    expect(await fs.readdir(cacheDir)).toEqual([digest]);
});

it("keeps mirror credentials on the original origin and restricts HTTP to loopback", async () => {
    const cacheDir = await root();
    const seen: string[] = [];
    const fetcher = vi.fn(async (request: string, options: RequestInit) => {
        seen.push(`${request} ${new Headers(options.headers).get("Authorization")}`);
        return new Response(null, {
            status: 302,
            headers: { location: "https://other.test/file" },
        });
    });
    await expect(
        downloadCached("https://mirror.test/file", digest, {
            cacheDir,
            token: "secret",
            fetch: fetcher,
        }),
    ).rejects.toThrow(/redirect refused/);
    expect(seen).toEqual(["https://mirror.test/file token secret"]);
    await expect(
        downloadCached("http://mirror.test/file", digest, {
            cacheDir,
            allowLoopback: true,
            fetch: fetcher,
        }),
    ).rejects.toThrow(/HTTPS/);
    const loopback = await downloadCached("http://127.0.0.1/file", digest, {
        cacheDir,
        allowLoopback: true,
        token: "secret",
        fetch: async () => response(),
    });
    expect(await fs.readFile(loopback)).toEqual(content);
});

it("refuses an HTTPS downgrade even when initial loopback mirrors are allowed", async () => {
    const cacheDir = await root();
    const fetcher = vi.fn(
        async () =>
            new Response(null, { status: 302, headers: { location: "http://127.0.0.1/file" } }),
    );
    await expect(
        downloadCached("https://mirror.test/file", digest, {
            cacheDir,
            allowLoopback: true,
            fetch: fetcher,
        }),
    ).rejects.toThrow(/redirect refused/);
    expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([403, 404, 503])(
    "reports HTTP %i and the public URL without response or signed secrets",
    async (status) => {
        const cacheDir = await root();
        const error = await downloadCached(`${url}?token=query-secret#fragment-secret`, digest, {
            cacheDir,
            token: "header-secret",
            fetch: async () => new Response("body-secret", { status, statusText: "status-secret" }),
        }).catch((error) => error);
        expect(error.message).toBe(`download request failed: ${url} (HTTP ${status})`);
        expect(error.retryable).toBe(status >= 500);
        expect(await fs.readdir(cacheDir)).toEqual([]);
    },
);

it("bounds failed request URLs and omits raw network error details", async () => {
    const cacheDir = await root();
    const error = await downloadCached(
        `https://example.test/${"a".repeat(2000)}?token=secret`,
        digest,
        {
            cacheDir,
            fetch: async () => {
                throw new Error("secret network detail");
            },
        },
    ).catch((error) => error);
    expect(error.message).toHaveLength("download request failed: ".length + 512);
    expect(error.message).not.toContain("secret");
});
