/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { subprocessTimeout } from "./subprocess-timeout.js";
import { describe, it, expect } from "vitest";

import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { packRelease } from "../release.mjs";

/** A throwaway stage, described as `{ relPath: contents }`. */
function stage(files: Record<string, string>): {
    root: string;
    stageDir: string;
    outDir: string;
} {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pkg-release-"));
    const stageDir = path.join(root, "build/stage");
    for (const [rel, body] of Object.entries(files)) {
        const abs = path.join(stageDir, ...rel.split("/"));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, body, "utf8");
    }
    return { root, stageDir, outDir: path.join(root, "build/dist") };
}

/**
 * File entry names inside a zip, via the system `unzip`.
 *
 * Directory entries (trailing `/`) are dropped: a zip records them, but they
 * are not what any assertion here is about.
 */
function zipEntries(zipPath: string): string[] {
    const out = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" });
    return out
        .split("\n")
        .filter(Boolean)
        .filter((e) => !e.endsWith("/"))
        .sort();
}

describe("packRelease", () => {
    it("writes <artifact>.zip and the manifest beside it", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
            "sohl.js": "console.log(1)",
            "lang/en.json": "{}",
        });

        const result = await packRelease({
            stageDir,
            outDir,
            artifact: "system",
        });

        expect(path.basename(result.zip)).toBe("system.zip");
        expect(path.basename(result.manifest)).toBe("system.json");
        expect(result.version).toBe("0.8.2");
        expect(fs.existsSync(result.zip)).toBe(true);
        expect(JSON.parse(fs.readFileSync(result.manifest, "utf8")).id).toBe("sohl");
    });

    // A consumer resolves this package's addresses by fetching the index
    // the manifest advertises, so a release that ships the manifest without it
    // publishes a promise it does not keep.
    it("publishes the content index the manifest advertises", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({
                id: "sohl",
                version: "0.8.2",
                flags: {
                    metadataUrl:
                        "https://github.com/HeroicLands/x/releases/download/v0.8.2/sohl-metadata.jsonl",
                },
            }),
            "sohl-metadata.jsonl": '{"address":{"canonical":"sohl-none-doc-gear"}}\n',
        });

        const result = await packRelease({ stageDir, outDir, artifact: "system" });

        expect(path.basename(result.metadata!)).toBe("sohl-metadata.jsonl");
        expect(fs.readFileSync(result.metadata!, "utf8")).toContain("sohl-none-doc-gear");
        const hash = createHash("sha256").update(fs.readFileSync(result.metadata!)).digest("hex");
        expect(fs.readFileSync(`${result.metadata!}.sha256`, "utf8")).toBe(
            `${hash}  sohl-metadata.jsonl\n`,
        );
    });

    // The asset name is the manifest's own, so the two cannot disagree about
    // what was published — and an absent file is a build error rather than a
    // dead link in somebody else's build months later.
    it("fails when the advertised index is nowhere to be found", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({
                id: "sohl",
                version: "0.8.2",
                flags: {
                    metadataUrl:
                        "https://github.com/HeroicLands/x/releases/download/v0.8.2/sohl-metadata.jsonl",
                },
            }),
        });

        await expect(packRelease({ stageDir, outDir })).rejects.toThrow(
            /advertises sohl-metadata\.jsonl/,
        );
    });

    // A package with no content tree advertises no index, and must still be
    // releasable — the artifact is conditional on there being content, not on
    // the package being of a particular kind.
    it("releases a package that advertises no index", async () => {
        const { stageDir, outDir } = stage({
            "module.json": JSON.stringify({ id: "x", version: "1.0.0" }),
        });

        const result = await packRelease({ stageDir, outDir, artifact: "module" });

        expect(result.metadata).toBeUndefined();
    });

    // Foundry unpacks the archive *into* the package directory, so an extra
    // top-level directory would nest the manifest deeper than it looks for it.
    it("archives the stage's contents with no wrapping directory", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ version: "1.0.0" }),
            "lang/en.json": "{}",
        });
        const { zip } = await packRelease({ stageDir, outDir });
        expect(zipEntries(zip)).toEqual(["lang/en.json", "system.json"]);
    });

    // The archive is complete on return, not merely finalized: `finalize()`
    // resolves before the bytes have necessarily reached disk, and a caller
    // that uploads immediately would ship a truncated file.
    it("returns only once the archive is fully written", async () => {
        const files: Record<string, string> = {
            "system.json": JSON.stringify({ version: "1.0.0" }),
        };
        // Enough content that a premature return would be visible as a short file.
        for (let i = 0; i < 200; i++) files[`pack/f${i}.json`] = "x".repeat(2048);
        const { stageDir, outDir } = stage(files);

        const { zip, bytes } = await packRelease({ stageDir, outDir });
        expect(fs.statSync(zip).size).toBe(bytes);
        expect(zipEntries(zip)).toHaveLength(201);
    });

    it("names the module artifact for a module", async () => {
        const { stageDir, outDir } = stage({
            "module.json": JSON.stringify({ version: "0.1.0" }),
        });
        const { zip, manifest } = await packRelease({
            stageDir,
            outDir,
            artifact: "module",
        });
        expect(path.basename(zip)).toBe("module.zip");
        expect(path.basename(manifest)).toBe("module.json");
    });

    // An archive with no manifest installs as nothing.
    it("refuses a stage with no manifest", async () => {
        const { stageDir, outDir } = stage({ "sohl.js": "x" });
        await expect(packRelease({ stageDir, outDir })).rejects.toThrow(/nothing to release/);
    });

    // `packageBuild.schema` names `build/schema.json` in `packageBuild.assets`,
    // so a repository that opted in has the schema staged at the stage root —
    // the precedent is the metadata index, published the same way.
    it("publishes schema.json beside the zip and manifest when the stage carries one", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
            "schema.json": JSON.stringify({ version: 1, system: "sohl", systemVersion: "0.8.2" }),
        });

        const result = await packRelease({ stageDir, outDir, artifact: "system" });

        expect(path.basename(result.schema!)).toBe("schema.json");
        expect(fs.existsSync(result.schema!)).toBe(true);
        expect(JSON.parse(fs.readFileSync(result.schema!, "utf8")).system).toBe("sohl");
    });

    // A schema is conditional on a repository having adopted the artifact, the
    // same as the metadata index is conditional on there being content — its
    // absence is not an error.
    it("publishes no schema.json when the stage carries none", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
        });

        const result = await packRelease({ stageDir, outDir, artifact: "system" });

        expect(result.schema).toBeUndefined();
        expect(fs.existsSync(path.join(outDir, "schema.json"))).toBe(false);
    });

    it(
        "publishes icons.zip and images.zip of the staged pictures, each with the asset set",
        async () => {
            const list = JSON.stringify({
                name: "SoHL — shipped art",
                package: "sohl",
                assets: [
                    {
                        address: "sohl-none-icon-a",
                        source: "../icons/a.svg",
                        target: "icons/a.svg",
                        size: 6,
                    },
                ],
            });
            const { stageDir, outDir } = stage({
                "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
                "asset-sets/default.json": list,
                "icons/a.svg": "<svg/>",
                "images/b.webp": "b",
            });

            const result = await packRelease({ stageDir, outDir, artifact: "system", pdf: false });

            expect(result.pictures.map((p: string) => path.basename(p))).toEqual([
                "icons.zip",
                "images.zip",
            ]);
            expect(zipEntries(path.join(outDir, "icons.zip"))).toEqual([
                "asset-sets/default.json",
                "icons/a.svg",
            ]);
            expect(zipEntries(path.join(outDir, "images.zip"))).toEqual([
                "asset-sets/default.json",
                "images/b.webp",
            ]);
        },
        subprocessTimeout(2),
    );

    it(
        "adds to icons.zip each licence text its icons' credits name, with the crediting set",
        async () => {
            const list = JSON.stringify({
                name: "Sample — shipped art",
                package: "sample",
                assets: [
                    {
                        address: "sample-none-icon-anvil",
                        source: "../icons/anvil.svg",
                        target: "icons/anvil.svg",
                        size: 6,
                        credit: {
                            creator: ["Icon Maker"],
                            license: "CC-BY-SA-4.0",
                            source: "https://example.invalid/",
                        },
                    },
                    {
                        address: "sample-none-icon-lorcbolas",
                        source: "../icons/lorcbolas.svg",
                        target: "icons/lorcbolas.svg",
                        size: 6,
                        credit: {
                            creator: ["Lorc"],
                            license: "CC-BY-3.0",
                            source: "http://lorcblog.blogspot.com",
                            notice: "licenses/game-icons.txt",
                        },
                    },
                    {
                        address: "sample-none-image-hall",
                        source: "../images/hall.webp",
                        target: "images/hall.webp",
                        size: 1,
                        credit: { creator: ["Painter"], license: "CC0-1.0", source: "" },
                    },
                ],
            });
            const { stageDir, outDir } = stage({
                "module.json": JSON.stringify({ id: "sample", version: "1.0.0" }),
                "asset-sets/default.json": list,
                "licenses/game-icons.txt": "Icons provided under the Creative Commons 3.0 BY.\n",
                "icons/anvil.svg": "<svg/>",
                "icons/lorcbolas.svg": "<svg/>",
                "images/hall.webp": "h",
            });

            await packRelease({ stageDir, outDir, artifact: "module", pdf: false });

            const icons = path.join(outDir, "icons.zip");
            expect(zipEntries(icons)).toEqual([
                "asset-sets/default.json",
                "icons/anvil.svg",
                "icons/lorcbolas.svg",
                "licenses/game-icons.txt",
            ]);
            expect(zipEntries(path.join(outDir, "images.zip"))).toEqual([
                "asset-sets/default.json",
                "images/hall.webp",
            ]);
            const read = (member: string) =>
                execFileSync("unzip", ["-p", icons, member], { encoding: "utf8" });
            expect(read("licenses/game-icons.txt")).toContain("Creative Commons 3.0 BY");
            const credits = Object.fromEntries(
                JSON.parse(read("asset-sets/default.json")).assets.map((entry: any) => [
                    entry.target,
                    entry.credit,
                ]),
            );
            expect(credits["icons/anvil.svg"]).toEqual({
                creator: ["Icon Maker"],
                license: "CC-BY-SA-4.0",
                source: "https://example.invalid/",
            });
            expect(credits["icons/lorcbolas.svg"]).toMatchObject({
                creator: ["Lorc"],
                license: "CC-BY-3.0",
                source: "http://lorcblog.blogspot.com",
            });
        },
        subprocessTimeout(2),
    );

    it("publishes no picture archives when the stage staged no pictures", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
        });

        const result = await packRelease({ stageDir, outDir, artifact: "system", pdf: false });

        expect(result.pictures).toEqual([]);
        expect(fs.existsSync(path.join(outDir, "icons.zip"))).toBe(false);
    });

    it("skips the book when asked, and says so", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ version: "1.0.0" }),
        });
        const result = await packRelease({ stageDir, outDir, pdf: false });
        expect(result.pdfs).toEqual([]);
        expect(result.pdfFindings).toEqual([]);
        expect(result.pdfSkipped).toMatch(/asked not to build one/);
    });
});

/*
 * The published `.d.mts` is generated from this JSDoc, so a field the function
 * returns and the block omits ships as a type error for every caller reaching
 * it. Read from the source rather than restated here: a copy of the shape would
 * be a third thing to keep in step.
 */
describe("packRelease's documented return shape", () => {
    /** The field names of the `@returns {Promise<{…}>}` shape, and which are optional. */
    function documentedFields(): { required: string[]; optional: string[] } {
        const source = fs.readFileSync(path.join(__dirname, "..", "release.mjs"), "utf8");
        // Its own block, and no other: everything before the declaration.
        const above = source.slice(0, source.indexOf("export async function packRelease"));
        const block = /@returns \{Promise<\{([\s\S]*?)\}>\}/.exec(above);
        if (!block) throw new Error("packRelease's `@returns` shape is not where it was read from");
        const required: string[] = [];
        const optional: string[] = [];
        for (const [, name, mark] of block[1].matchAll(/([A-Za-z][\w]*)(\??):/g)) {
            (mark === "?" ? optional : required).push(name);
        }
        return { required, optional };
    }

    it("documents every field the function returns", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ version: "1.0.0" }),
        });
        const result = await packRelease({ stageDir, outDir, pdf: false });
        const { required, optional } = documentedFields();

        expect(required.length).toBeGreaterThan(0);
        expect(Object.keys(result).sort()).toEqual(
            [...required, ...optional].filter((f) => f in result).sort(),
        );
    });

    it("returns every field the block calls required", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ version: "1.0.0" }),
        });
        const result = await packRelease({ stageDir, outDir, pdf: false });
        for (const field of documentedFields().required) {
            expect(Object.keys(result)).toContain(field);
        }
    });
});

describe("packRelease reproducibility", () => {
    it("writes byte-identical archives for one staged tree despite touched mtimes and a pause", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
            "sohl.js": "console.log(1)",
            "lang/en.json": "{}",
            "b/z.txt": "z",
            "b/a.txt": "a",
            "a/deep/file.txt": "deep",
        });

        const first = await packRelease({ stageDir, outDir, artifact: "system", pdf: false });
        const firstBytes = fs.readFileSync(first.zip);

        await new Promise((resolve) => setTimeout(resolve, 2200));
        const later = new Date(Date.now() + 3_600_000);
        fs.utimesSync(path.join(stageDir, "sohl.js"), later, later);
        fs.utimesSync(path.join(stageDir, "b/a.txt"), later, later);
        fs.chmodSync(path.join(stageDir, "lang/en.json"), 0o600);

        const second = await packRelease({ stageDir, outDir, artifact: "system", pdf: false });
        const secondBytes = fs.readFileSync(second.zip);

        expect(secondBytes.equals(firstBytes)).toBe(true);
        expect(zipEntries(second.zip)).toEqual([
            "a/deep/file.txt",
            "b/a.txt",
            "b/z.txt",
            "lang/en.json",
            "sohl.js",
            "system.json",
        ]);
    });

    it("stamps every entry with SOURCE_DATE_EPOCH when it is set", async () => {
        const { stageDir, outDir } = stage({
            "system.json": JSON.stringify({ id: "sohl", version: "0.8.2" }),
            "sohl.js": "x",
        });
        const previous = process.env.SOURCE_DATE_EPOCH;
        process.env.SOURCE_DATE_EPOCH = "1700000000";
        try {
            const { zip } = await packRelease({ stageDir, outDir, artifact: "system", pdf: false });
            const listing = execFileSync("unzip", ["-Z", "-T", zip], { encoding: "utf8" });
            expect(listing).toContain("20231114.221320");
            expect(listing).not.toMatch(/\b(?!20231114)\d{8}\.\d{6}\b/);
        } finally {
            if (previous === undefined) delete process.env.SOURCE_DATE_EPOCH;
            else process.env.SOURCE_DATE_EPOCH = previous;
        }
    });
});
