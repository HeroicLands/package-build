/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { collectArtMasters, masterAssetRecords } from "../engine/art-masters.mjs";
import { collectPackageArtMasters } from "../engine/art-collection.mjs";
import { writeSvgProvenance } from "../engine/art-provenance.mjs";
import { deployedAssetPath, deployedSuffix } from "../engine/asset-shipping.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { resolvePathname } from "../engine/pathnames.mjs";
import { assertStagedInside, stagedImagePath } from "../engine/pdf-build.mjs";

const root = path.resolve("build/art-flat-paths-test");
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';

/** A master SVG carrying the given address. */
function master(address: string) {
    return writeSvgProvenance(SVG, {
        address,
        subject: "graphic",
        ai: false,
        creator: ["Artist"],
        license: "CC-BY-SA-4.0",
    }).bytes;
}

/** The configuration of package `sample`, written to disk so diagnostics are located. */
function sample(art: Record<string, unknown> = { masterRoots: ["private"] }) {
    fs.mkdirSync(path.join(root, "private"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    const data = {
        contentPackage: "sample",
        packageKind: "modules",
        stats: { lastModifiedBy: "samplebuilder000" },
        compatibility: { minimum: "14", verified: "14" },
        packs: [],
        art,
        site: { assets: "https://cdn.example.test" },
    };
    const file = path.join(root, "package-build.config.yaml");
    fs.writeFileSync(file, YAML.stringify(data));
    return configFromData(data, file);
}

it("refuses `art.packages` with an error that names `art.archives`", () => {
    let thrown: any;
    try {
        sample({
            packages: [
                {
                    package: "artsample",
                    url: "https://example.test/artsample-metadata.jsonl",
                    sha256: "a".repeat(64),
                },
            ],
        });
    } catch (error) {
        thrown = error;
    }
    expect(thrown?.message).toMatch(/`art\.packages` is removed; .*`art\.archives`/);
    expect(thrown?.rule).toBe("config.art-packages-removed");
    expect(thrown?.field).toBe("art.packages");
});

it("ships every master flat under its picture root", () => {
    const config = sample();
    const deep = path.join(root, "private", "deep", "er");
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(deep, "own.svg"), master("sample-none-image-own"));
    fs.writeFileSync(path.join(root, "private", "seal.svg"), master("sample-none-icon-seal"));
    const collected = collectPackageArtMasters(config.art.masterRoots, config);
    expect(collected.findings).toEqual([]);
    const records = masterAssetRecords(collected.masters);
    expect(records.map((record: any) => record.asset.path).sort()).toEqual([
        "icons/seal.svg",
        "images/own.svg",
    ]);
    expect(records.map((record: any) => deployedAssetPath(record)).sort()).toEqual([
        "icons/seal.svg",
        "images/own.svg",
    ]);
});

it("flattens a nested source path to its picture root and basename", () => {
    expect(deployedSuffix("images/artsample/thorn.webp")).toBe("images/thorn.webp");
    expect(deployedSuffix("icons/tools/deep/hammer.svg")).toBe("icons/hammer.svg");
    expect(deployedSuffix("audio/theme.ogg")).toBe("audio/theme.ogg");
});

it("resolves a nested picture to flat Foundry and website paths", () => {
    const config = sample();
    const forms = resolvePathname("sample/assets/images/artsample/thorn.webp", config);
    expect(forms).toMatchObject({
        package: "sample",
        own: true,
        foundry: "modules/sample/images/thorn.webp",
        web: "https://cdn.example.test/sample/images/thorn.webp",
        local: "assets/images/artsample/thorn.webp",
        pdf: "assets/images/artsample/thorn.webp",
    });
    expect(forms).not.toHaveProperty("served");
    expect(stagedImagePath("sample/assets/images/artsample/thorn.webp", config)).toEqual({
        from: path.join(root, "assets/images/artsample/thorn.webp"),
        to: "assets/images/artsample/thorn.webp",
    });
});

it("refuses a master addressed in another package", () => {
    const config = sample();
    const file = path.join(root, "private", "stray.svg");
    fs.writeFileSync(file, master("artsample-none-image-stray"));
    const collected = collectArtMasters(config.art.masterRoots, "sample");
    expect(collected.masters.size).toBe(0);
    expect(collected.findings).toEqual([
        expect.objectContaining({
            file,
            severity: "error",
            rule: "art.master-address-invalid",
        }),
    ]);
});

it("keeps the book's copies inside the package and its output", () => {
    const outDir = path.join(root, "book");
    const inside = { from: path.join(root, "assets/images/portrait.svg") };
    expect(() =>
        assertStagedInside(inside, path.join(outDir, "assets/images/portrait.svg"), root, outDir),
    ).not.toThrow();
    expect(() =>
        assertStagedInside(
            { from: path.join(root, "..", "elsewhere.svg") },
            path.join(outDir, "elsewhere.svg"),
            root,
            outDir,
        ),
    ).toThrow("resolves outside the package or the book's output directory");
    expect(() =>
        assertStagedInside(inside, path.join(outDir, "..", "escaped.svg"), root, outDir),
    ).toThrow("resolves outside the package or the book's output directory");
});
