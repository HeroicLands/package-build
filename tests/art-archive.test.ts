/* SPDX-License-Identifier: GPL-3.0-or-later */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { expandedArchiveName, openArtArchive } from "../engine/art-archive.mjs";
import { removeTree } from "../engine/cache-prune.mjs";

const hooks = vi.hoisted(() => ({
    lstat: undefined as undefined | ((file: string) => Promise<void>),
    opened: undefined as undefined | ((file: string, handle: any) => void),
}));
vi.mock("node:fs/promises", async (original) => {
    const actual = await original<typeof import("node:fs/promises")>();
    return {
        ...actual,
        lstat: async (file: string) => {
            await hooks.lstat?.(file);
            return actual.lstat(file);
        },
        open: async (...args: Parameters<typeof actual.open>) => {
            const handle = await actual.open(...args);
            hooks.opened?.(String(args[0]), handle);
            return handle;
        },
    };
});

const roots: string[] = [];
async function setup() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "art-archive-test-"));
    roots.push(dir);
    const cacheDir = path.join(dir, "cache");
    await fs.mkdir(cacheDir);
    return { dir, cacheDir };
}
const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR7sAAAAASUVORK5CYII=",
    "base64",
);
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
const zip = (files: Record<string, Uint8Array>) => Buffer.from(zipSync(files, { level: 0 }));
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const fetcher = (bytes: Buffer) => async () => new Response(bytes);
const url = "https://example.test/originals";
const refuse = async (): Promise<Response> => {
    throw new Error("the expanded directory must be reused");
};
// Temporary expansions, private scratch directories, downloads and ZIPs left in the cache.
async function leftovers(cacheDir: string) {
    return (await fs.readdir(cacheDir)).filter(
        (name) =>
            /^\.(?:art-expand-|art-scratch-|download-|prune-)/u.test(name) ||
            /\.zip$/u.test(name) ||
            /^[0-9a-f]{64}$/u.test(name),
    );
}
async function expanded(cacheDir: string) {
    return (await fs.readdir(cacheDir)).filter((name) => /-[0-9a-f]{64}$/u.test(name));
}
afterEach(async () => {
    hooks.lstat = undefined;
    hooks.opened = undefined;
    vi.restoreAllMocks();
    await Promise.all(roots.splice(0).map((dir) => removeTree(dir)));
});

it("expands exact original bytes into a read-only directory named by the ZIP and digest", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({
        "README.md": new TextEncoder().encode("Release information"),
        "CHANGELOG.md": new TextEncoder().encode("Release changes"),
        "CATALOG.md": new TextEncoder().encode("Picture catalog"),
        "images/sample.png": png,
        "icons/sample.svg": svg,
    });
    const archiveUrl = "https://example.test/download/artsample-originals-1.0.0.zip";
    const result = await openArtArchive(archiveUrl, hash(bytes), {
        cacheDir,
        fetch: fetcher(bytes),
    });
    expect(result.reused).toBe(false);
    expect(result.directory).toBe(path.join(cacheDir, `artsample-originals-1.0.0-${hash(bytes)}`));
    expect(result.root).toBe(path.join(result.directory, "files"));
    expect(await fs.readFile(path.join(result.root, "images/sample.png"))).toEqual(
        Buffer.from(png),
    );
    expect(await fs.readFile(path.join(result.root, "icons/sample.svg"))).toEqual(Buffer.from(svg));
    expect((await fs.readdir(result.root)).sort()).toEqual(["icons", "images"]);
    expect((await fs.readdir(result.directory)).sort()).toEqual(["complete.json", "files"]);
    const marker = JSON.parse(
        await fs.readFile(path.join(result.directory, "complete.json"), "utf8"),
    );
    expect(marker).toEqual({
        sha256: hash(bytes),
        manifest: expect.stringMatching(/^[0-9a-f]{64}$/u),
        metadataIndex: null,
    });
    for (const dir of [result.directory, result.root, path.join(result.root, "images")])
        expect((await fs.stat(dir)).mode & 0o777).toBe(0o555);
    expect((await fs.stat(path.join(result.root, "images/sample.png"))).mode & 0o777).toBe(0o444);
    expect((await fs.stat(result.scratch)).mode & 0o777).toBe(0o700);
    expect(await fs.readdir(result.scratch)).toEqual([]);
    expect(await leftovers(cacheDir)).toEqual([path.basename(result.scratch)]);
    await result.dispose();
    await expect(fs.stat(result.scratch)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await fs.readFile(path.join(result.root, "images/sample.png"))).toEqual(
        Buffer.from(png),
    );
    expect(await leftovers(cacheDir)).toEqual([]);
});

it("reuses a complete directory without downloading, and records the use on its marker", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({ "images/sample.png": png });
    const first = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    await first.dispose();
    const marker = path.join(first.directory, "complete.json");
    const old = new Date(Date.now() - 10 * 86_400_000);
    await fs.utimes(marker, old, old);
    const opened: string[] = [];
    hooks.opened = (file) => opened.push(file);
    const second = await openArtArchive(url, hash(bytes), { cacheDir, fetch: refuse });
    expect(second.reused).toBe(true);
    expect(second.root).toBe(first.root);
    expect(opened).toEqual([]);
    expect((await fs.stat(marker)).mtimeMs).toBeGreaterThan(old.getTime() + 86_400_000);
    expect(await fs.readFile(path.join(second.root, "images/sample.png"))).toEqual(
        Buffer.from(png),
    );
    await second.dispose();
    expect(await leftovers(cacheDir)).toEqual([]);
});

it("names the directory archive when the URL has no plain ZIP file name", () => {
    const digest = "a".repeat(64);
    expect(expandedArchiveName("https://example.test/a/originals.ZIP", digest)).toBe(
        `originals-${digest}`,
    );
    expect(expandedArchiveName("https://example.test/a/originals", digest)).toBe(
        `originals-${digest}`,
    );
    for (const odd of [
        "https://example.test/",
        "https://example.test/a/.zip",
        "https://example.test/%2E%2E.zip",
        "https://example.test/x%20y.zip",
    ])
        expect(expandedArchiveName(odd, digest)).toBe(`archive-${digest}`);
});

it.each([
    "../outside.png",
    "/outside.png",
    "a\\outside.png",
    "bad.txt",
    ".env",
    "nested/README.md",
    "nested/CATALOG.md",
    "catalog.md",
    "readme.md",
])("rejects unsafe archive entry %s", async (name) => {
    const { cacheDir } = await setup();
    const bytes = zip({ [name]: png });
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) }),
    ).rejects.toThrow();
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it("rejects case collisions, bad CRC and truncated archives", async () => {
    const { cacheDir } = await setup();
    const collision = zip({ "A.png": png, "a.png": png });
    await expect(
        openArtArchive(url, hash(collision), { cacheDir, fetch: fetcher(collision) }),
    ).rejects.toThrow(/duplicate/);
    const corrupt = zip({ "a.png": png });
    const start = 30 + corrupt.readUInt16LE(26) + corrupt.readUInt16LE(28);
    corrupt[start] ^= 1;
    await expect(
        openArtArchive(url, hash(corrupt), { cacheDir, fetch: fetcher(corrupt) }),
    ).rejects.toThrow(/checksum/);
    const truncated = corrupt.subarray(0, corrupt.length - 5);
    await expect(
        openArtArchive(url, hash(truncated), { cacheDir, fetch: fetcher(truncated) }),
    ).rejects.toThrow();
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it.each(["README.md", "CATALOG.md"])(
    "checks %s CRC and limits without exposing it as artwork",
    async (doc) => {
        const { cacheDir } = await setup();
        const info = new TextEncoder().encode("release information");
        const corrupted = zip({ [doc]: info, "image.png": png });
        const start = 30 + corrupted.readUInt16LE(26) + corrupted.readUInt16LE(28);
        corrupted[start] ^= 1;
        await expect(
            openArtArchive(url, hash(corrupted), { cacheDir, fetch: fetcher(corrupted) }),
        ).rejects.toThrow(/checksum/);
        const duplicate = zip({ "README.md": info, "readme.md": info, "image.png": png });
        await expect(
            openArtArchive(url, hash(duplicate), { cacheDir, fetch: fetcher(duplicate) }),
        ).rejects.toThrow(/duplicate/);
        const oversized = zip({ "README.md": info, "image.png": png });
        const largeDoc = zip({ [doc]: new Uint8Array(png.length + 1), "image.png": png });
        await expect(
            openArtArchive(url, hash(largeDoc), {
                cacheDir,
                fetch: fetcher(largeDoc),
                maxEntryBytes: png.length,
            }),
        ).rejects.toThrow(/size/);
        await expect(
            openArtArchive(url, hash(oversized), {
                cacheDir,
                fetch: fetcher(oversized),
                maxEntries: 1,
            }),
        ).rejects.toThrow(/directory/);
        await expect(
            openArtArchive(url, hash(oversized), {
                cacheDir,
                fetch: fetcher(oversized),
                maxTotalBytes: png.length,
            }),
        ).rejects.toThrow(/size/);
    },
);

it("enforces entry limits and cancellation without leaving session files", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({ "sample.png": png });
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes), maxEntryBytes: 2 }),
    ).rejects.toThrow(/size/);
    const abort = new AbortController();
    abort.abort();
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes), signal: abort.signal }),
    ).rejects.toThrow();
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it("lets two concurrent first builds share the directory the first rename places", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({ "sample.png": png });
    let requests = 0;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetch = async () => {
        if (++requests === 2) release();
        await gate;
        return new Response(bytes);
    };
    const [a, b] = await Promise.all([
        openArtArchive(url, hash(bytes), { cacheDir, fetch }),
        openArtArchive(url, hash(bytes), { cacheDir, fetch }),
    ]);
    expect(requests).toBe(2);
    expect([a.reused, b.reused].sort()).toEqual([false, true]);
    expect(a.root).toBe(b.root);
    expect(a.scratch).not.toBe(b.scratch);
    expect(await expanded(cacheDir)).toEqual([path.basename(a.directory)]);
    await a.dispose();
    expect(await fs.readFile(path.join(b.root, "sample.png"))).toEqual(Buffer.from(png));
    await b.dispose();
    expect(await leftovers(cacheDir)).toEqual([]);
});

it("never reuses an interrupted expansion", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({ "a.png": png, "b.png": png });
    const controller = new AbortController();
    hooks.opened = (file) => {
        if (file.endsWith(".zip")) controller.abort();
    };
    await expect(
        openArtArchive(url, hash(bytes), {
            cacheDir,
            fetch: fetcher(bytes),
            signal: controller.signal,
        }),
    ).rejects.toThrow();
    hooks.opened = undefined;
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
    // A directory under the final name without its marker is discarded and expanded again.
    const name = expandedArchiveName(url, hash(bytes));
    await fs.mkdir(path.join(cacheDir, name, "files"), { recursive: true });
    await fs.writeFile(path.join(cacheDir, name, "files", "a.png"), "partial");
    let requests = 0;
    const counted = async () => {
        requests++;
        return new Response(bytes);
    };
    const opened = await openArtArchive(url, hash(bytes), { cacheDir, fetch: counted });
    expect(requests).toBe(1);
    expect(opened.reused).toBe(false);
    expect(await fs.readFile(path.join(opened.root, "a.png"))).toEqual(Buffer.from(png));
    await opened.dispose();
    expect(await leftovers(cacheDir)).toEqual([]);
});

it("discards a directory whose marker names another digest", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({ "a.png": png });
    const first = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    await first.dispose();
    const marker = path.join(first.directory, "complete.json");
    await fs.chmod(first.directory, 0o755);
    await fs.chmod(marker, 0o644);
    await fs.writeFile(
        marker,
        JSON.stringify({ sha256: "0".repeat(64), manifest: "0".repeat(64), metadataIndex: null }),
    );
    const second = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    expect(second.reused).toBe(false);
    expect(JSON.parse(await fs.readFile(marker, "utf8")).sha256).toBe(hash(bytes));
    await second.dispose();
    expect(await leftovers(cacheDir)).toEqual([]);
});

it("refuses symbolic links and size mismatches", async () => {
    const { cacheDir } = await setup();
    const link = zip({ "link.png": png });
    const eocd = link.length - 22;
    const central = link.readUInt32LE(eocd + 16);
    link.writeUInt32LE((0o120777 << 16) >>> 0, central + 38);
    await expect(
        openArtArchive(url, hash(link), { cacheDir, fetch: fetcher(link) }),
    ).rejects.toThrow(/unsupported/);
    const wrong = zip({ "sample.png": png });
    const directory = wrong.readUInt32LE(wrong.length - 22 + 16);
    wrong.writeUInt32LE(png.length + 1, directory + 24);
    await expect(
        openArtArchive(url, hash(wrong), { cacheDir, fetch: fetcher(wrong) }),
    ).rejects.toThrow();
});

it("extracts a deflated entry without changing its bytes", async () => {
    const { cacheDir } = await setup();
    const bytes = Buffer.from(zipSync({ "icons/sample.svg": svg }, { level: 6 }));
    const archive = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    expect(await fs.readFile(path.join(archive.root, "icons/sample.svg"))).toEqual(
        Buffer.from(svg),
    );
    await archive.dispose();
});

function withDescriptor(input: Buffer, signed: boolean) {
    const old = input.readUInt32LE(input.length - 22 + 16);
    const extra = Buffer.alloc(signed ? 16 : 12);
    const at = signed ? 4 : 0;
    if (signed) extra.writeUInt32LE(0x08074b50);
    input.copy(extra, at, old + 16, old + 28);
    const out = Buffer.concat([input.subarray(0, old), extra, input.subarray(old)]);
    const central = old + extra.length;
    out.writeUInt16LE(out.readUInt16LE(6) | 8, 6);
    out.writeUInt16LE(out.readUInt16LE(central + 8) | 8, central + 8);
    out.fill(0, 14, 26);
    out.writeUInt32LE(central, out.length - 22 + 16);
    return { out, descriptor: old, central };
}

it.each([true, false])("validates streamed entry descriptors (signature %s)", async (signed) => {
    const { cacheDir } = await setup();
    const { out } = withDescriptor(zip({ "image.png": png }), signed);
    const result = await openArtArchive(url, hash(out), { cacheDir, fetch: fetcher(out) });
    expect(await fs.readFile(path.join(result.root, "image.png"))).toEqual(png);
    await result.dispose();
});

it("rejects missing and mismatched descriptors", async () => {
    const { cacheDir } = await setup();
    const missing = zip({ "image.png": png });
    const center = missing.readUInt32LE(missing.length - 6);
    missing.writeUInt16LE(missing.readUInt16LE(6) | 8, 6);
    missing.writeUInt16LE(missing.readUInt16LE(center + 8) | 8, center + 8);
    missing.fill(0, 14, 26);
    await expect(
        openArtArchive(url, hash(missing), { cacheDir, fetch: fetcher(missing) }),
    ).rejects.toThrow(/descriptor/);
    const { out, descriptor } = withDescriptor(zip({ "image.png": png }), true);
    out[descriptor + 4] ^= 1;
    await expect(openArtArchive(url, hash(out), { cacheDir, fetch: fetcher(out) })).rejects.toThrow(
        /descriptor/,
    );
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it.each([2, 4, 6])("accepts DEFLATE option bits %i", async (flags) => {
    const { cacheDir } = await setup();
    const bytes = Buffer.from(zipSync({ "image.png": png }, { level: 6 }));
    const central = bytes.readUInt32LE(bytes.length - 6);
    bytes.writeUInt16LE(bytes.readUInt16LE(6) | flags, 6);
    bytes.writeUInt16LE(bytes.readUInt16LE(central + 8) | flags, central + 8);
    const result = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    expect(await fs.readFile(path.join(result.root, "image.png"))).toEqual(png);
    await result.dispose();
});

it("rejects trailing bytes after a deflate stream", async () => {
    const { cacheDir } = await setup();
    const source = Buffer.from(zipSync({ "image.png": png }, { level: 6 }));
    const center = source.readUInt32LE(source.length - 6);
    const bytes = Buffer.concat([
        source.subarray(0, center),
        Buffer.from([1, 2, 3]),
        source.subarray(center),
    ]);
    const next = center + 3;
    bytes.writeUInt32LE(bytes.readUInt32LE(18) + 3, 18);
    bytes.writeUInt32LE(bytes.readUInt32LE(next + 20) + 3, next + 20);
    bytes.writeUInt32LE(next, bytes.length - 6);
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) }),
    ).rejects.toThrow(/trailing/);
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it("rejects decompression output larger than both matching headers claim", async () => {
    const { cacheDir } = await setup();
    const bytes = Buffer.from(zipSync({ "image.png": png }, { level: 6 }));
    const center = bytes.readUInt32LE(bytes.length - 6);
    bytes.writeUInt32LE(2, 22);
    bytes.writeUInt32LE(2, center + 24);
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) }),
    ).rejects.toThrow(/size limit/);
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it("rejects a truncated data descriptor", async () => {
    const { cacheDir } = await setup();
    const { out, descriptor, central } = withDescriptor(zip({ "image.png": png }), true);
    const bytes = Buffer.concat([out.subarray(0, descriptor + 8), out.subarray(central)]);
    bytes.writeUInt32LE(descriptor + 8, bytes.length - 6);
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) }),
    ).rejects.toThrow(/descriptor/);
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await expanded(cacheDir)).toEqual([]);
});

it("rejects a signed descriptor that overlaps the central directory", async () => {
    const { cacheDir } = await setup();
    const { out, descriptor, central } = withDescriptor(zip({ "image.png": png }), true);
    // The signature, CRC and compressed length fit; the plain length would
    // begin at the central-directory boundary.
    const bytes = Buffer.concat([out.subarray(0, central - 4), out.subarray(central)]);
    bytes.writeUInt32LE(central - 4, bytes.length - 6);
    expect(central - 4 - descriptor).toBe(12);
    await expect(
        openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) }),
    ).rejects.toThrow("invalid artwork entry descriptor");
    expect(await leftovers(cacheDir)).toEqual([]);
});

it.each(["encrypted", "unsupported method", "ZIP64 sizes", "ZIP64 footer", "ZIP64 extra"])(
    "refuses %s without exposing extracted originals",
    async (kind) => {
        const { cacheDir } = await setup();
        let bytes = zip({ "image.png": png });
        const center = bytes.readUInt32LE(bytes.length - 6);
        if (kind === "encrypted") {
            bytes.writeUInt16LE(1, 6);
            bytes.writeUInt16LE(1, center + 8);
        } else if (kind === "unsupported method") {
            bytes.writeUInt16LE(12, 8);
            bytes.writeUInt16LE(12, center + 10);
        } else if (kind === "ZIP64 sizes") {
            bytes.writeUInt32LE(0xffffffff, 22);
            bytes.writeUInt32LE(0xffffffff, center + 24);
        } else if (kind === "ZIP64 footer") {
            const end = bytes.length - 22;
            const locator = Buffer.alloc(20);
            locator.writeUInt32LE(0x07064b50);
            bytes = Buffer.concat([bytes.subarray(0, end), locator, bytes.subarray(end)]);
        } else {
            const end = bytes.length - 22;
            const extra = Buffer.from([1, 0, 0, 0]);
            bytes = Buffer.concat([bytes.subarray(0, end), extra, bytes.subarray(end)]);
            bytes.writeUInt16LE(4, center + 30);
            bytes.writeUInt32LE(bytes.readUInt32LE(bytes.length - 10) + 4, bytes.length - 10);
        }
        await expect(
            openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) }),
        ).rejects.toThrow(/unsupported|ZIP64/);
        expect(await leftovers(cacheDir)).toEqual([]);
    },
);

it("reclaims abandoned temporary entries of dead local processes only", async () => {
    const { cacheDir } = await setup();
    const bytes = zip({ "image.png": png });
    const a = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    const host = createHash("sha256").update(os.hostname()).digest("hex").slice(0, 16);
    const deadPid = process.pid + 100000;
    const dead = path.join(cacheDir, `.art-expand-${host}-${deadPid}-stale`);
    const deadZip = `${dead}.zip`;
    const deadScratch = path.join(cacheDir, `.art-scratch-${host}-${deadPid}-stale`);
    const foreign = path.join(cacheDir, `.art-expand-otherhost-${deadPid}-keep`);
    const unknown = path.join(cacheDir, `.art-scratch-${host}-unknown`);
    for (const dir of [dead, deadScratch, foreign, unknown]) {
        await fs.mkdir(dir);
        await fs.writeFile(path.join(dir, "original.png"), png);
    }
    await fs.chmod(dead, 0o555);
    await fs.writeFile(deadZip, bytes);
    const kill = process.kill.bind(process);
    vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
        if (pid === deadPid) throw Object.assign(new Error("absent"), { code: "ESRCH" });
        return kill(pid, signal);
    });
    const b = await openArtArchive(url, hash(bytes), { cacheDir, fetch: refuse });
    for (const gone of [dead, deadZip, deadScratch])
        await expect(fs.stat(gone)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await fs.readdir(a.scratch)).toEqual([]);
    for (const dir of [foreign, unknown])
        expect(await fs.readFile(path.join(dir, "original.png"))).toEqual(png);
    await a.dispose();
    expect(await fs.readFile(path.join(b.root, "image.png"))).toEqual(png);
    await b.dispose();
});

const indexBytes = new TextEncoder().encode('{"id":"a"}\n{"id":"b"}\n');
async function openWith(files: Record<string, Uint8Array>, options = {}) {
    const { cacheDir } = await setup();
    const bytes = zip(files);
    return openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes), ...options });
}

it("returns one root-level metadata index and never extracts it as a picture", async () => {
    const opened = await openWith({ "art-metadata.jsonl": indexBytes, "image.png": png });
    const index = await opened.readMetadataIndex();
    expect(Buffer.from(index!).equals(Buffer.from(indexBytes))).toBe(true);
    expect(await fs.readdir(opened.root)).toEqual(["image.png"]);
    expect((await fs.readdir(opened.directory)).sort()).toEqual([
        "art-metadata.jsonl",
        "complete.json",
        "files",
    ]);
    await opened.dispose();
});

it("reads an empty and a deflated metadata index", async () => {
    const empty = await openWith({ "art-metadata.jsonl": new Uint8Array(0), "image.png": png });
    expect(await empty.readMetadataIndex()).toEqual(Buffer.alloc(0));
    await empty.dispose();
    const { cacheDir } = await setup();
    const big = new TextEncoder().encode("{}\n".repeat(5000));
    const bytes = Buffer.from(
        zipSync({ "art-metadata.jsonl": [big, { level: 9 }], "image.png": png }),
    );
    const opened = await openArtArchive(url, hash(bytes), { cacheDir, fetch: fetcher(bytes) });
    expect(Buffer.from((await opened.readMetadataIndex())!).equals(Buffer.from(big))).toBe(true);
    await opened.dispose();
});

it("reads no index from an archive without one", async () => {
    const opened = await openWith({ "README.md": indexBytes, "image.png": png });
    expect(await opened.readMetadataIndex()).toBeUndefined();
    expect(await fs.readdir(opened.root)).toEqual(["image.png"]);
    await opened.dispose();
});

it("refuses a second index, a wrong name, a nested path and an oversize index", async () => {
    await expect(
        openWith({ "a-metadata.jsonl": indexBytes, "b-metadata.jsonl": indexBytes, "i.png": png }),
    ).rejects.toThrow(/more than one metadata index/);
    for (const name of [
        "Art-metadata.jsonl",
        "art_metadata.jsonl",
        "art-metadata.json",
        "-metadata.jsonl",
        "my-art-metadata.jsonl",
        "artwork/art-metadata.jsonl",
        "sub/art-metadata.jsonl",
    ])
        await expect(openWith({ [name]: indexBytes, "i.png": png })).rejects.toThrow(
            /unsupported artwork archive content/,
        );
    const { cacheDir } = await setup();
    const big = zip({ "art-metadata.jsonl": new Uint8Array(64 * 1024 ** 2 + 1), "i.png": png });
    await expect(
        openArtArchive(url, hash(big), {
            cacheDir,
            fetch: fetcher(big),
            maxEntryBytes: 100 * 1024 ** 2,
        }),
    ).rejects.toThrow(/metadata index exceeds its limit/);
});

it("refuses an index whose bytes fail the checksum or whose size differs from its header", async () => {
    const { cacheDir } = await setup();
    const files = { "art-metadata.jsonl": indexBytes, "i.png": png };
    const corrupted = zip(files);
    corrupted[30 + corrupted.readUInt16LE(26) + corrupted.readUInt16LE(28)] ^= 1;
    await expect(
        openArtArchive(url, hash(corrupted), { cacheDir, fetch: fetcher(corrupted) }),
    ).rejects.toThrow(/checksum or size mismatch/);
    const lying = zip(files);
    const directory = lying.readUInt32LE(lying.length - 6);
    lying.writeUInt32LE(indexBytes.length + 1, directory + 24);
    lying.writeUInt32LE(indexBytes.length + 1, 22);
    await expect(
        openArtArchive(url, hash(lying), { cacheDir, fetch: fetcher(lying) }),
    ).rejects.toThrow(/checksum or size mismatch/);
});

it("fetchArtArchives expands each declared archive, keeps no ZIP and refuses a wrong digest", async () => {
    const { fetchArtArchives } = await import("../engine/art-archive.mjs");
    const { cacheDir } = await setup();
    const bytes = zip({ "assets/masters/non-ai/a.png": png });
    const config = { art: { archives: [{ url, sha256: hash(bytes) }] } };
    expect(await fetchArtArchives(config, { fetch: fetcher(bytes), cacheDir })).toBe(1);
    const directory = path.join(cacheDir, expandedArchiveName(url, hash(bytes)));
    expect(await fs.readFile(path.join(directory, "files/assets/masters/non-ai/a.png"))).toEqual(
        Buffer.from(png),
    );
    expect(await leftovers(cacheDir)).toEqual([]);
    expect(await fetchArtArchives(config, { fetch: refuse, cacheDir })).toBe(1);
    const wrong = { art: { archives: [{ url, sha256: "0".repeat(64) }] } };
    await expect(fetchArtArchives(wrong, { fetch: fetcher(bytes), cacheDir })).rejects.toThrow(
        /art\.archives\[0\]/u,
    );
    expect(await fetchArtArchives({}, { cacheDir })).toBe(0);
});
