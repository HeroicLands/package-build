/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The website image ZIP: written reproducibly, read back strictly, and planned
 * for the CDN without a build.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";

import {
    planCdnFromWebsite,
    readWebsiteZip,
    verifyWebsiteChecksum,
    websiteZipName,
    writeWebsiteZip,
} from "../engine/website-images.mjs";

const member = (target: string, text: string, shipped: boolean) => ({
    address: `tpkg-none-${target.startsWith("icons") ? "icon" : "image"}-${path.basename(target, path.extname(target))}`,
    target,
    source: target,
    body: Buffer.from(text),
    shipped,
});

const MEMBERS = [
    member("images/b.png", "bee", false),
    member("icons/a.svg", "ay", true),
    member("images/c.png", "sea", true),
];

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "website-images-"));

describe("writeWebsiteZip", () => {
    it("names the ZIP by package and version and writes a filename-bound checksum", async () => {
        const dir = scratch();
        const written = await writeWebsiteZip({
            contentPackage: "tpkg",
            version: "2.3.4",
            members: MEMBERS,
            outDir: dir,
        });
        expect(path.basename(written.zip)).toBe(websiteZipName("tpkg", "2.3.4"));
        expect(path.basename(written.zip)).toBe("tpkg-website-2.3.4.zip");
        const bytes = fs.readFileSync(written.zip);
        expect(written.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
        expect(fs.readFileSync(written.sha256File, "utf8")).toBe(
            `${written.sha256}  tpkg-website-2.3.4.zip\n`,
        );
    });

    it("gives the same bytes whatever the order of the members or the directory", async () => {
        const one = await writeWebsiteZip({
            contentPackage: "tpkg",
            version: "1.0.0",
            members: MEMBERS,
            outDir: scratch(),
        });
        const two = await writeWebsiteZip({
            contentPackage: "tpkg",
            version: "1.0.0",
            members: [...MEMBERS].reverse(),
            outDir: scratch(),
        });
        expect(one.sha256).toBe(two.sha256);
    });

    it("stamps every entry with 1980-01-01 and lists members in path order", async () => {
        const { zip } = await writeWebsiteZip({
            contentPackage: "tpkg",
            version: "1.0.0",
            members: MEMBERS,
            outDir: scratch(),
        });
        const { unzipSync } = await import("fflate");
        const entries = unzipSync(new Uint8Array(fs.readFileSync(zip)));
        expect(Object.keys(entries)).toEqual([
            "website-images.json",
            "icons/a.svg",
            "images/b.png",
            "images/c.png",
        ]);
        const bytes = fs.readFileSync(zip);
        // The first local file header: DOS time at offset 10, DOS date at offset 12.
        expect(bytes.readUInt16LE(10)).toBe(0);
        expect(bytes.readUInt16LE(12)).toBe((0 << 9) | (1 << 5) | 1);
    });

    it("refuses a member outside the picture roots", async () => {
        await expect(
            writeWebsiteZip({
                contentPackage: "tpkg",
                version: "1.0.0",
                members: [member("../evil.png", "x", true)],
                outDir: scratch(),
            }),
        ).rejects.toThrow("is not a picture path");
    });
});

describe("readWebsiteZip", () => {
    const written = async () => {
        const { zip } = await writeWebsiteZip({
            contentPackage: "tpkg",
            version: "1.0.0",
            members: MEMBERS,
            outDir: scratch(),
        });
        return fs.readFileSync(zip);
    };

    it("returns the members in path order", async () => {
        const { version, members } = readWebsiteZip(await written(), "tpkg");
        expect(version).toBe("1.0.0");
        expect(members.map((m) => m.target)).toEqual([
            "icons/a.svg",
            "images/b.png",
            "images/c.png",
        ]);
        expect(members.map((m) => m.shipped)).toEqual([true, false, true]);
        expect(members[1].body.toString()).toBe("bee");
    });

    it("refuses another package", async () => {
        expect(() =>
            readWebsiteZip(Buffer.from(zipSync({ a: new Uint8Array([1]) })), "tpkg"),
        ).toThrow("has no website-images.json");
        const bytes = await written();
        expect(() => readWebsiteZip(bytes, "other")).toThrow("is for package `tpkg`");
    });

    it("refuses bytes that are not a ZIP", () => {
        expect(() => readWebsiteZip(Buffer.from("not a zip"), "tpkg")).toThrow("cannot be read");
    });

    it("refuses a member the manifest does not list", async () => {
        const { unzipSync } = await import("fflate");
        const entries = unzipSync(new Uint8Array(await written()));
        entries["images/extra.png"] = new Uint8Array([1]);
        expect(() => readWebsiteZip(Buffer.from(zipSync(entries)), "tpkg")).toThrow(
            "does not list",
        );
    });

    it("refuses a member whose bytes differ from the manifest", async () => {
        const { unzipSync } = await import("fflate");
        const entries = unzipSync(new Uint8Array(await written()));
        entries["images/b.png"] = new Uint8Array([9, 9, 9]);
        expect(() => readWebsiteZip(Buffer.from(zipSync(entries)), "tpkg")).toThrow(
            "differs from what it lists",
        );
    });

    it("refuses a listed member that is missing", async () => {
        const { unzipSync } = await import("fflate");
        const entries = unzipSync(new Uint8Array(await written()));
        delete entries["images/c.png"];
        expect(() => readWebsiteZip(Buffer.from(zipSync(entries)), "tpkg")).toThrow(
            "is missing `images/c.png`",
        );
    });
});

describe("verifyWebsiteChecksum", () => {
    const bytes = Buffer.from("zip bytes");
    const digest = createHash("sha256").update(bytes).digest("hex");

    it("accepts the digest of the file it names", () => {
        expect(() => verifyWebsiteChecksum(bytes, `${digest}  a.zip\n`, "a.zip")).not.toThrow();
    });

    it("refuses another digest, another name and a malformed file", () => {
        expect(() => verifyWebsiteChecksum(bytes, `${"0".repeat(64)}  a.zip\n`, "a.zip")).toThrow(
            "does not match",
        );
        expect(() => verifyWebsiteChecksum(bytes, `${digest}  b.zip\n`, "a.zip")).toThrow(
            "names `b.zip`",
        );
        expect(() => verifyWebsiteChecksum(bytes, "nonsense", "a.zip")).toThrow("is not");
    });
});

describe("planCdnFromWebsite", () => {
    it("uploads every member under the package and lists only the left-out ones", () => {
        const plan = planCdnFromWebsite({
            members: MEMBERS,
            contentPackage: "tpkg",
            host: "https://cdn.example.test/",
            setFile: "art.json",
            setName: "Art",
        });
        expect(plan.findings).toEqual([]);
        expect(plan.uploads.map((u) => u.key)).toEqual([
            "tpkg/icons/a.svg",
            "tpkg/images/b.png",
            "tpkg/images/c.png",
        ]);
        expect(plan.uploads[1].contentType).toBe("image/png");
        expect(plan.set?.set).toEqual({
            name: "Art",
            package: "tpkg",
            assets: [
                {
                    address: "tpkg-none-image-b",
                    source: "https://cdn.example.test/tpkg/images/b.png",
                    target: "images/b.png",
                    size: 3,
                },
            ],
        });
        expect(plan.cdnRoot).toBe("https://cdn.example.test/tpkg/");
    });
});
