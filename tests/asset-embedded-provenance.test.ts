/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A picture under the icon and image roots may carry its credit in its own
 * embedded metadata, as a master does.
 *
 * A sidecar or `provenance.yaml` record wins when present; the embedded record
 * answers only for a file neither covers, and is held to the keys a record
 * states. The file is staged with its bytes unchanged.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

import { collectAssetRecords } from "../engine/asset-index.mjs";
import { provenancePacket, writeSvgProvenance } from "../engine/art-provenance-core.mjs";
import { stagePackageAssets } from "../engine/asset-shipping.mjs";

const FIELDS = {
    creator: ["Embedded Artist"],
    license: "CC-BY-4.0",
    ai: false,
    subject: "graphic",
};

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

/** One-pixel pictures of each raster format, carrying the fields as XMP. */
async function picture(format: "png" | "webp" | "jpeg" | "svg", given: object = FIELDS) {
    const fields = { address: "tpkg-none-image-a", ...given };
    if (format === "svg") return Buffer.from(writeSvgProvenance(SVG, fields).bytes);
    const packet = provenancePacket(fields);
    const base = sharp({
        create: { width: 1, height: 1, channels: 3, background: "#808080" },
    }).withXmp(packet);
    return base[format]().toBuffer();
}

const NAMES = { png: "a.png", webp: "a.webp", jpeg: "a.jpg", svg: "a.svg" } as const;

function tree(files: Record<string, Buffer | string>): string {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "cb-embedded-"));
    for (const [rel, body] of Object.entries(files)) {
        const full = path.join(base, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, body);
    }
    return base;
}

function collect(base: string) {
    const problems: Record<string, any>[] = [];
    const records = collectAssetRecords(base, { contentPackage: "tpkg", problems });
    return { records, problems };
}

describe("embedded credit under the image and icon roots", () => {
    for (const format of ["png", "webp", "jpeg", "svg"] as const) {
        it(`reads the credit from a ${format} file's own metadata`, async () => {
            const base = tree({ [`images/${NAMES[format]}`]: await picture(format) });
            const { records, problems } = collect(base);
            expect(problems).toEqual([]);
            expect(records).toHaveLength(1);
            expect(records[0].asset).toMatchObject({
                attribution: ["Embedded Artist"],
                license: "CC-BY-4.0",
                ai: false,
                subject: "graphic",
            });
        });
    }

    it("reads an icon's credit the same way", async () => {
        const base = tree({ "icons/anvil.svg": await picture("svg") });
        const { records, problems } = collect(base);
        expect(problems).toEqual([]);
        expect(records[0].asset.attribution).toEqual(["Embedded Artist"]);
    });

    it("lets a sidecar win over the embedded record", async () => {
        const base = tree({
            "images/a.png": await picture("png"),
            "images/a.png.yaml":
                "attribution: Sidecar\nlicense: CC0-1.0\nai: false\nsubject: scenery\n",
        });
        const { records, problems } = collect(base);
        expect(problems).toEqual([]);
        expect(records[0].asset).toMatchObject({ attribution: ["Sidecar"], license: "CC0-1.0" });
    });

    it("lets a provenance.yaml win over the embedded record", async () => {
        const base = tree({
            "images/a.webp": await picture("webp"),
            "images/provenance.yaml":
                "attribution: Folder\nlicense: CC0-1.0\nai: false\nsubject: scenery\n",
        });
        const { records, problems } = collect(base);
        expect(problems).toEqual([]);
        expect(records[0].asset.attribution).toEqual(["Folder"]);
    });

    it("keeps a file with neither record nor metadata uncovered", async () => {
        const plain = await sharp({
            create: { width: 1, height: 1, channels: 3, background: "#000" },
        })
            .png()
            .toBuffer();
        const base = tree({ "images/a.png": plain });
        const { records, problems } = collect(base);
        expect(records).toEqual([]);
        expect(problems.map((p) => p.rule)).toEqual(["asset.provenance-uncovered"]);
    });

    it("reports each required key the embedded record leaves out, at the file", async () => {
        const base = tree({
            "images/a.png": await picture("png", { creator: ["A"], subject: "graphic" }),
        });
        const { problems } = collect(base);
        const file = path.join(base, "images/a.png");
        expect(problems.map((p) => [p.rule, p.file])).toEqual([
            ["asset.provenance-key-missing", file],
            ["asset.provenance-key-missing", file],
        ]);
        expect(problems.map((p) => p.message).join("\n")).toMatch(/`license`/);
    });

    it("reports only the boolean error when hl:ai is not a boolean", async () => {
        const good = (await picture("svg")).toString("utf8");
        const bad = good.replace(/(hl:ai(?:>|="))(?:false|False)/, "$1maybe");
        expect(bad).not.toBe(good);
        const base = tree({ "images/a.svg": bad });
        const { problems } = collect(base);
        expect(problems.map((p) => [p.rule, p.file])).toEqual([
            ["asset.provenance-boolean-invalid", path.join(base, "images/a.svg")],
        ]);
    });

    it("requires a subject, and a description when it is other", async () => {
        const complete = { creator: ["A"], license: "MIT", ai: false };
        const withoutSubject = (await picture("svg", { ...complete, subject: "graphic" }))
            .toString()
            .replace(/\s*<hl:subject>.*<\/hl:subject>/, "");
        const noSubject = tree({ "images/a.svg": withoutSubject });
        expect(collect(noSubject).problems.map((p) => p.rule)).toEqual([
            "asset.provenance-subject-invalid",
        ]);
        const withoutDescription = (
            await picture("svg", { ...complete, subject: "other", description: "d" })
        )
            .toString()
            .replace(/\s*<hl:description>.*<\/hl:description>/, "");
        const other = tree({ "icons/a.svg": withoutDescription });
        const found = collect(other).problems;
        expect(found.map((p) => p.rule)).toEqual(["asset.provenance-subject-invalid"]);
        expect(found[0].file).toBe(path.join(other, "icons/a.svg"));
        expect(found[0].message).toMatch(/description/);
    });

    it("stages the file with its metadata untouched", async () => {
        const bytes = await picture("jpeg");
        const base = tree({ "images/a.jpg": bytes });
        const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "cb-embedded-stage-"));
        const out = stagePackageAssets({
            assetsBase: base,
            contentPackage: "tpkg",
            stageDir,
            title: "Test",
        });
        expect(out.findings).toEqual([]);
        expect(out.staged).toHaveLength(1);
        const staged = path.join(stageDir, "images", "a.jpg");
        expect(fs.readFileSync(staged).equals(bytes)).toBe(true);
    });
});
