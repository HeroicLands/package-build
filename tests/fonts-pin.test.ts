/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The fonts a package pins.** The `fonts` entry names the fonts release zip
 * by its URL and SHA-256. `deps fetch` downloads it through the shared
 * download cache and extracts it under the metadata cache; every reader of the
 * faces then reads the extracted directory, which has the layout of the
 * installed package's root. Without the entry, an installed
 * `@heroiclands/fonts` is read; with both, the pin wins.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { zipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import YAML from "yaml";

import { runContext } from "../engine/content-scripts.mjs";
import {
    cachedPinnedFontsDir,
    fetchPinnedFonts,
    pinnedFontsDir,
    pinnedFontsVersion,
} from "../engine/fonts-pin.mjs";
import { noteTree } from "../engine/note-cache.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { romandonFaceFindings } from "../engine/romandon-face.mjs";
import { scriptFontFiles, siteFontsParam } from "../engine/script-font-delivery.mjs";
import { resolveScriptFonts } from "../engine/script-fonts.mjs";
import { copyFixture, fixtureConfig } from "./helpers/parity";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, "fixtures", "script-fonts", "fonts");
const ZIP_URL = "https://example.test/fonts/releases/download/v2.2.0/fonts-2.2.0.zip";

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

/** A fresh package root outside every repository, so nothing above it installs fonts. */
function scratch(): string {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fonts-pin-")));
    roots.push(root);
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    return root;
}

/** Every file under a directory, as `/`-separated paths relative to it. */
function filesUnder(dir: string): string[] {
    return fs
        .readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
        .map((file) => file.split(path.sep).join("/"))
        .sort();
}

/**
 * A fonts release zip built from the installed-fonts fixture: the package's
 * root without its `package.json`, less the members `omit` names.
 */
function fontsZip({
    omit = [],
    extra = {},
}: { omit?: string[]; extra?: Record<string, string> } = {}): Buffer {
    const entries: Record<string, Uint8Array> = {};
    for (const file of filesUnder(FIXTURE)) {
        if (file === "package.json" || omit.includes(file)) continue;
        entries[file] = new Uint8Array(fs.readFileSync(path.join(FIXTURE, file)));
    }
    for (const [file, text] of Object.entries(extra)) entries[file] = Buffer.from(text);
    // A fixed date, so the same members always make the same bytes.
    return Buffer.from(zipSync(entries, { mtime: new Date("2026-01-01T00:00:00Z") }));
}

const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** Install the fixture as `@heroiclands/fonts` under a root. */
function install(root: string) {
    fs.cpSync(FIXTURE, path.join(root, "node_modules", "@heroiclands", "fonts"), {
        recursive: true,
    });
}

/** A consuming package's configuration, written to disk so diagnostics are located. */
function consumer(root: string, extra: Record<string, unknown> = {}) {
    const data = {
        contentPackage: "sample",
        packageKind: "modules",
        stats: { lastModifiedBy: "samplebuilder000" },
        compatibility: { minimum: "14", verified: "14" },
        packs: [],
        ...extra,
    };
    const file = path.join(root, "package-build.config.yaml");
    fs.writeFileSync(file, YAML.stringify(data));
    return configFromData(data, file) as any;
}

/** A consumer pinning the given zip bytes at {@link ZIP_URL}. */
const pinning = (root: string, bytes: Buffer) =>
    consumer(root, { fonts: { url: ZIP_URL, sha256: digest(bytes) } });

/** A fetch answering every request with the given bytes, counting the requests. */
function serving(bytes: Buffer, status = 200) {
    const served = { requests: 0 };
    const fetch = async () => {
        served.requests += 1;
        return new Response(status === 200 ? bytes : "", { status });
    };
    return { fetch: fetch as any, served };
}

const MIRROR_URL = "https://mirror.example.test/fonts/fonts-2.2.0.zip";
const SECOND_MIRROR_URL = "https://second.example.test/fonts/fonts-2.2.0.zip";

/**
 * A fetch answering by URL: the bytes a URL maps to with status 200, and 404
 * for any other. Every request is recorded, in order.
 */
function routing(routes: Record<string, Buffer>) {
    const requested: string[] = [];
    const fetch = async (url: string | URL) => {
        const href = String(url);
        requested.push(href);
        const bytes = routes[href];
        return bytes ? new Response(bytes, { status: 200 }) : new Response("", { status: 404 });
    };
    return { fetch: fetch as any, requested };
}

/** A consumer pinning the given zip bytes at {@link ZIP_URL}, with mirrors. */
const mirrored = (root: string, bytes: Buffer, mirrors: string[]) =>
    consumer(root, { fonts: { url: ZIP_URL, sha256: digest(bytes), mirrors } });

/** Fetch the pinned zip through a private download cache under the root. */
const fetchFonts = (config: any, fetch: any) =>
    fetchPinnedFonts(config, { fetch, cacheDir: path.join(config.rootDir, "downloads") });

/** A located error at the `fonts` entry. */
const AT_FONTS = /package-build\.config\.yaml:\d+:\d+: error: fonts: /;

/** The faces of a fonts result, with each file relative to its root. */
const facesOf = (fonts: any) =>
    [...fonts.faces].map(([slug, face]: [string, any]) => {
        const file = face.file && path.relative(fonts.root, face.file);
        return [slug, { ...face, draws: [...face.draws], file }];
    });

describe("the `fonts` entry", () => {
    it("pins the zip by URL and SHA-256, and is null when absent", () => {
        const root = scratch();
        const sha256 = "a".repeat(64);
        expect(consumer(root, { fonts: { url: ZIP_URL, sha256 } }).fonts).toEqual({
            url: ZIP_URL,
            sha256,
        });
        expect(consumer(root).fonts).toBeNull();
    });

    it("refuses every other shape with the documented messages", () => {
        const root = scratch();
        const refused = (fonts: unknown, message: string) =>
            expect(() => consumer(root, { fonts })).toThrow(message);
        const sha256 = "0".repeat(64);
        refused("fonts.zip", "package-build config: `fonts` must be an object.");
        refused(
            { url: ZIP_URL },
            "package-build config: `fonts.sha256` must be a lowercase SHA-256 digest.",
        );
        refused(
            { url: ZIP_URL, sha256: "A".repeat(64) },
            "package-build config: `fonts.sha256` must be a lowercase SHA-256 digest.",
        );
        refused({ sha256 }, "package-build config: `fonts.url` must be an HTTPS URL.");
        refused(
            { url: "http://example.test/fonts-2.2.0.zip", sha256 },
            "package-build config: `fonts.url` must be an HTTPS URL without user information.",
        );
        refused(
            { url: "https://user:secret@example.test/fonts-2.2.0.zip", sha256 },
            "package-build config: `fonts.url` must be an HTTPS URL without user information.",
        );
        refused(
            { url: ZIP_URL, sha256, package: "fonts" },
            "package-build config: `fonts.package` is not a recognized option (expected one of: url, sha256, mirrors).",
        );
    });

    it("takes optional mirrors, kept in order, and states none when there are none", () => {
        const root = scratch();
        const sha256 = "a".repeat(64);
        const mirrors = [MIRROR_URL, SECOND_MIRROR_URL];
        expect(consumer(root, { fonts: { url: ZIP_URL, sha256, mirrors } }).fonts).toEqual({
            url: ZIP_URL,
            sha256,
            mirrors,
        });
        expect(consumer(root, { fonts: { url: ZIP_URL, sha256, mirrors: [] } }).fonts).toEqual({
            url: ZIP_URL,
            sha256,
        });
    });

    it("refuses a malformed `mirrors` with the documented messages", () => {
        const root = scratch();
        const sha256 = "0".repeat(64);
        const refused = (mirrors: unknown, message: string) =>
            expect(() => consumer(root, { fonts: { url: ZIP_URL, sha256, mirrors } })).toThrow(
                message,
            );
        const credentials = "must be an HTTPS URL without user information.";
        refused(MIRROR_URL, "package-build config: `fonts.mirrors` must be an array.");
        refused([MIRROR_URL, 7], "package-build config: `fonts.mirrors[1]` must be an HTTPS URL.");
        refused(
            [MIRROR_URL, "not a url"],
            "package-build config: `fonts.mirrors[1]` must be an HTTPS URL.",
        );
        refused(
            ["http://mirror.example.test/fonts-2.2.0.zip"],
            `package-build config: \`fonts.mirrors[0]\` ${credentials}`,
        );
        refused(
            ["https://user:secret@mirror.example.test/fonts-2.2.0.zip"],
            `package-build config: \`fonts.mirrors[0]\` ${credentials}`,
        );
        refused(
            ["file:///srv/fonts/fonts-2.2.0.zip"],
            `package-build config: \`fonts.mirrors[0]\` ${credentials}`,
        );
        refused(
            [ZIP_URL],
            "package-build config: `fonts.mirrors[0]` repeats the `fonts.url` or an earlier mirror.",
        );
        refused(
            [MIRROR_URL, MIRROR_URL],
            "package-build config: `fonts.mirrors[1]` repeats the `fonts.url` or an earlier mirror.",
        );
    });

    it("names the version the zip's file name carries, or the digest's first digits", () => {
        const sha256 = "0123456789abcdef".repeat(4);
        expect(pinnedFontsVersion({ url: ZIP_URL, sha256 })).toBe("2.2.0");
        expect(pinnedFontsVersion({ url: "https://example.test/latest.zip", sha256 })).toBe(
            "0123456789ab",
        );
        expect(pinnedFontsVersion({ url: "https://example.test/fonts-..zip", sha256 })).toBe(
            "0123456789ab",
        );
    });
});

describe("fetching the pinned zip", () => {
    it("extracts the zip into a directory named for its digest, and downloads it once", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = pinning(root, zip);
        const { fetch, served } = serving(zip);
        expect(await fetchFonts(config, fetch)).toBe(true);
        expect(served.requests).toBe(1);
        const dir = pinnedFontsDir(config);
        expect(dir).toBe(path.join(config.paths.metadataCache, ".fonts", digest(zip)));
        expect(cachedPinnedFontsDir(config)).toBe(dir);
        expect(filesUnder(dir).filter((file) => file !== ".complete")).toEqual(
            filesUnder(FIXTURE).filter((file) => file !== "package.json"),
        );
        // A second fetch keeps the extraction and asks for nothing.
        expect(await fetchFonts(config, fetch)).toBe(true);
        expect(served.requests).toBe(1);
        // Without the extraction, the shared download cache still holds the zip.
        fs.rmSync(dir, { recursive: true, force: true });
        expect(await fetchFonts(config, fetch)).toBe(true);
        expect(served.requests).toBe(1);
        expect(fs.existsSync(path.join(dir, "fonts.json"))).toBe(true);
    });

    it("does nothing for a package that pins no fonts", async () => {
        const root = scratch();
        const { fetch, served } = serving(fontsZip());
        expect(await fetchFonts(consumer(root), fetch)).toBe(false);
        expect(served.requests).toBe(0);
    });

    it("refuses bytes whose SHA-256 is not the pinned one, at the entry", async () => {
        const root = scratch();
        const config = pinning(root, fontsZip());
        const { fetch } = serving(fontsZip({ extra: { "README.md": "another build\n" } }));
        await expect(fetchFonts(config, fetch)).rejects.toThrow(AT_FONTS);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(
            /fonts: download SHA-256 does not match: https:\/\/example\.test\/fonts\/releases\/download\/v2\.2\.0\/fonts-2\.2\.0\.zip/,
        );
        expect(fs.existsSync(pinnedFontsDir(config))).toBe(false);
    });

    it("refuses a URL that does not answer, at the entry", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = pinning(root, zip);
        const { fetch } = serving(zip, 404);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(AT_FONTS);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(
            /fonts: download request failed: https:\/\/example\.test\/.*fonts-2\.2\.0\.zip \(HTTP 404\)/,
        );
    });

    it("refuses a zip without `fonts.json` at its top level, naming the pin", async () => {
        const root = scratch();
        const zip = fontsZip({ omit: ["fonts.json"] });
        const config = pinning(root, zip);
        const { fetch } = serving(zip);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(AT_FONTS);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(
            `fonts: the fonts zip pinned at ${ZIP_URL} holds no \`fonts.json\` at its top level`,
        );
        expect(fs.existsSync(pinnedFontsDir(config))).toBe(false);
        expect(fs.readdirSync(path.dirname(pinnedFontsDir(config)))).toEqual([]);
    });

    it("refuses bytes that are not a zip, naming the pin", async () => {
        const root = scratch();
        const bytes = Buffer.from("not a zip\n");
        const config = pinning(root, bytes);
        const { fetch } = serving(bytes);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(
            `fonts: the fonts zip pinned at ${ZIP_URL} is not a readable zip`,
        );
    });
});

describe("fetching the pinned zip from mirrors", () => {
    it("tries the primary first and never touches a mirror when it serves the zip", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = mirrored(root, zip, [MIRROR_URL]);
        const { fetch, requested } = routing({ [ZIP_URL]: zip, [MIRROR_URL]: zip });
        expect(await fetchFonts(config, fetch)).toBe(true);
        expect(requested).toEqual([ZIP_URL]);
    });

    it("takes the next source when the primary does not answer", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = mirrored(root, zip, [MIRROR_URL, SECOND_MIRROR_URL]);
        const { fetch, requested } = routing({ [MIRROR_URL]: zip, [SECOND_MIRROR_URL]: zip });
        expect(await fetchFonts(config, fetch)).toBe(true);
        expect(requested).toEqual([ZIP_URL, MIRROR_URL]);
        const dir = pinnedFontsDir(config);
        expect(cachedPinnedFontsDir(config)).toBe(dir);
        expect(fs.existsSync(path.join(dir, "fonts.json"))).toBe(true);
        expect(JSON.parse(fs.readFileSync(path.join(dir, ".complete"), "utf8")).url).toBe(
            MIRROR_URL,
        );
    });

    it("skips a source whose bytes have the wrong checksum", async () => {
        const root = scratch();
        const zip = fontsZip();
        const other = fontsZip({ extra: { "README.md": "another build\n" } });
        const config = mirrored(root, zip, [MIRROR_URL, SECOND_MIRROR_URL]);
        const { fetch, requested } = routing({
            [ZIP_URL]: other,
            [MIRROR_URL]: other,
            [SECOND_MIRROR_URL]: zip,
        });
        expect(await fetchFonts(config, fetch)).toBe(true);
        expect(requested).toEqual([ZIP_URL, MIRROR_URL, SECOND_MIRROR_URL]);
        expect(cachedPinnedFontsDir(config)).toBe(pinnedFontsDir(config));
    });

    it("names every URL tried and why each failed, in order, when all fail", async () => {
        const root = scratch();
        const zip = fontsZip();
        const other = fontsZip({ extra: { "README.md": "another build\n" } });
        const config = mirrored(root, zip, [MIRROR_URL, SECOND_MIRROR_URL]);
        const { fetch, requested } = routing({ [MIRROR_URL]: other });
        await expect(fetchFonts(config, fetch)).rejects.toThrow(AT_FONTS);
        await expect(fetchFonts(config, fetch)).rejects.toThrow(
            `fonts: none of the 3 sources supplied the fonts zip. ` +
                `1. ${ZIP_URL}: download request failed (HTTP 404); ` +
                `2. ${MIRROR_URL}: download SHA-256 does not match (HTTP 200); ` +
                `3. ${SECOND_MIRROR_URL}: download request failed (HTTP 404)`,
        );
        expect(requested.slice(0, 3)).toEqual([ZIP_URL, MIRROR_URL, SECOND_MIRROR_URL]);
        expect(fs.existsSync(pinnedFontsDir(config))).toBe(false);
    });

    it("reports the one failure as before when the pin has no mirrors", async () => {
        const root = scratch();
        const config = pinning(root, fontsZip());
        const { fetch } = routing({});
        await expect(fetchFonts(config, fetch)).rejects.toThrow(
            `fonts: download request failed: ${ZIP_URL} (HTTP 404)`,
        );
    });

    it("touches no URL when the zip is cached or already extracted", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = mirrored(root, zip, [MIRROR_URL]);
        const first = routing({ [MIRROR_URL]: zip });
        expect(await fetchFonts(config, first.fetch)).toBe(true);
        expect(first.requested).toEqual([ZIP_URL, MIRROR_URL]);
        // The extraction stands.
        const none = routing({});
        expect(await fetchFonts(config, none.fetch)).toBe(true);
        // Without the extraction, the download cache still holds the zip.
        fs.rmSync(pinnedFontsDir(config), { recursive: true, force: true });
        expect(await fetchFonts(config, none.fetch)).toBe(true);
        expect(none.requested).toEqual([]);
        expect(fs.existsSync(path.join(pinnedFontsDir(config), "fonts.json"))).toBe(true);
    });
});

describe("reading the faces", () => {
    it("reads the extracted zip exactly as the installed package", async () => {
        const pinnedRoot = scratch();
        const zip = fontsZip();
        const config = pinning(pinnedRoot, zip);
        await fetchFonts(config, serving(zip).fetch);
        const installedRoot = scratch();
        install(installedRoot);

        const pinned: any = resolveScriptFonts(pinnedRoot, config);
        const installed: any = resolveScriptFonts(installedRoot, consumer(installedRoot));

        expect(Object.keys(pinned).sort()).toEqual(Object.keys(installed).sort());
        expect(pinned.root).toBe(pinnedFontsDir(config));
        expect(pinned.version).toBe("2.2.0");
        expect(pinned.source).toBe("the fonts zip fonts-2.2.0.zip pinned under `fonts`");
        expect(installed.source).toBe("@heroiclands/fonts 1.4.0");
        expect(pinned.manifest).toEqual(installed.manifest);
        expect(facesOf(pinned)).toEqual(facesOf(installed));
        expect(pinned.faces.get("semaron-kuriale").file).toBe(
            path.join(pinnedFontsDir(config), "fonts", "SemaronKuriale-Regular.ttf"),
        );
    });

    it("prefers the pin to an installed package", async () => {
        const root = scratch();
        install(root);
        const zip = fontsZip();
        const config = pinning(root, zip);
        await fetchFonts(config, serving(zip).fetch);
        const fonts: any = resolveScriptFonts(root, config);
        expect(fonts.root).toBe(pinnedFontsDir(config));
        expect(fonts.version).toBe("2.2.0");
    });

    it("reads the installed package while no pin is configured", () => {
        const root = scratch();
        install(root);
        const fonts: any = resolveScriptFonts(root, consumer(root));
        expect(fonts.root).toBe(path.join(root, "node_modules", "@heroiclands", "fonts"));
        expect(fonts.version).toBe("1.4.0");
        expect(resolveScriptFonts(scratch(), undefined)).toBeUndefined();
    });

    it("refuses a pin that has not been fetched, even beside an installed package", () => {
        const root = scratch();
        install(root);
        const config = pinning(root, fontsZip());
        const read = () => resolveScriptFonts(root, config);
        expect(read).toThrow(AT_FONTS);
        expect(read).toThrow(
            `fonts: the fonts zip pinned at ${ZIP_URL} has not been fetched. ` +
                "Run `package-build deps fetch` first.",
        );
        expect(() => runContext(config)).toThrow(AT_FONTS);
    });

    it("reads nothing of the extraction of another pin", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = pinning(root, zip);
        await fetchFonts(config, serving(zip).fetch);
        const other = fontsZip({ extra: { "README.md": "another build\n" } });
        const repinned = pinning(root, other);
        expect(() => resolveScriptFonts(root, repinned)).toThrow(/has not been fetched/);
        await fetchFonts(repinned, serving(other).fetch);
        expect((resolveScriptFonts(root, repinned) as any).root).not.toBe(pinnedFontsDir(config));
    });

    it("gives `font=` the pinned faces", async () => {
        const root = scratch();
        const zip = fontsZip();
        const config = pinning(root, zip);
        await fetchFonts(config, serving(zip).fetch);
        expect(runContext(config).faces.has("semaron-kuriale")).toBe(true);
    });

    it("names the pin when a package has no fonts to register its Rómandon face", () => {
        const root = scratch();
        const config = consumer(root, { romandon: { face: "Gentium Plus", sizes: {} } });
        expect(romandonFaceFindings(config)).toEqual([
            expect.objectContaining({
                rule: "config.romandon-face-unregistered",
                message: expect.stringContaining("pins no fonts under `fonts`"),
            }),
        ]);
    });

    it("delivers the pinned faces, under a site directory named for the pin's version", async () => {
        const root = scratch();
        fs.mkdirSync(path.join(root, "content", "Lore"), { recursive: true });
        fs.writeFileSync(
            path.join(root, "content", "Lore", "Note.md"),
            "---\ntype: lore\nshortcode: note\n---\n\nCut as [\u{F0239}\u{F0230}]{lang=und font=semaron-kuriale}.\n",
        );
        const zip = fontsZip();
        const config = pinning(root, zip);
        await fetchFonts(config, serving(zip).fetch);
        const delivery = { ...config, paths: { ...config.paths, content: "content" } };
        const found: any = scriptFontFiles(delivery, ["woff2"]);
        expect(found.root).toBe(pinnedFontsDir(config));
        expect(found.version).toBe("2.2.0");
        expect(found.files).toContain("fonts.css");
        expect(found.files).toContain("LICENSE");
        expect(found.files).toContain("fonts/SemaronKuriale-Regular.woff2");
        expect(siteFontsParam(delivery)).toBe("fonts/heroiclands/2.2.0/fonts.css");
    });
});

describe("the note cache with pinned fonts", () => {
    it("is reused while the pin and its extraction stand, and derived again when either changes", async () => {
        const root = copyFixture();
        roots.push(root);
        const configFile = path.join(root, "package-build.config.yaml");
        const authored = fs.readFileSync(configFile, "utf8");
        /** Pin a zip in the fixture's configuration, and fetch it. */
        const pin = async (bytes: Buffer) => {
            fs.writeFileSync(
                configFile,
                `${authored}\nfonts:\n    url: ${ZIP_URL}\n    sha256: "${digest(bytes)}"\n`,
            );
            const config: any = fixtureConfig(root);
            await fetchFonts(config, serving(bytes).fetch);
            return config;
        };
        const tree = async (config: any) => ((await noteTree(config)) as any).cache.tree;

        let config = await pin(fontsZip());
        expect(await tree(config)).toBe("miss");
        expect(await tree(config)).toBe("hit");
        // The extracted manifest is part of the key.
        fs.appendFileSync(path.join(pinnedFontsDir(config), "fonts.json"), "\n");
        expect(await tree(config)).toBe("miss");
        expect(await tree(config)).toBe("hit");
        // Another pinned zip is another key.
        config = await pin(fontsZip({ extra: { "README.md": "another build\n" } }));
        expect(await tree(config)).toBe("miss");
        expect(await tree(config)).toBe("hit");
    }, 240_000);
});
