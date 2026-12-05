/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { assertBeingRatio, classifyBeingMasters } from "../engine/art-being-ratio.mjs";

describe("being image identification", () => {
    it("uses the artwork collection's declared kinds without any note relationship", () => {
        const masters = new Map<string, any>([
            ["thalorna-none-image-person", { record: { kind: "portrait" } }],
            [
                "artthalorna-none-image-animal",
                { dependency: true, indexed: {}, record: { kind: "creature-landscape" } },
            ],
            [
                "artthalorna-none-image-photo",
                { dependency: true, indexed: {}, record: { kind: "portrait", ai: false } },
            ],
            ["other-none-image-person", { record: { kind: "portrait" } }],
            ["thalorna-none-icon-person", { record: { kind: "portrait" } }],
            ["thalorna-none-image-map", { record: { kind: "portrait", role: "map" } }],
            ["thalorna-none-image-banner", { record: { kind: "portrait", role: "banner" } }],
            ["thalorna-none-image-emblem", { record: { kind: "portrait", role: "emblem" } }],
            ["thalorna-none-image-poem", { record: { kind: "poem-landscape" } }],
            [
                "artthalorna-none-image-unverified",
                { dependency: true, record: { kind: "portrait" } },
            ],
        ]);
        expect([...classifyBeingMasters(masters)].sort()).toEqual(
            [
                "thalorna-none-image-person",
                "artthalorna-none-image-animal",
                "artthalorna-none-image-photo",
            ].sort(),
        );
    });

    it("classifies each verified alternative by its own kind, even without notes", () => {
        const source = "artthalorna-none-image-source";
        const alternate = "artthalorna-none-image-alternative";
        const masters = new Map<string, any>([
            [
                source,
                {
                    dependency: true,
                    indexed: { nonAiAlternative: alternate },
                    record: { kind: "portrait" },
                },
            ],
            [alternate, { dependency: true, indexed: { ai: false }, record: { kind: "portrait" } }],
        ]);
        expect([...classifyBeingMasters(masters)].sort()).toEqual([source, alternate].sort());
        masters.get(alternate)!.record.kind = "poem-landscape";
        expect([...classifyBeingMasters(masters)]).toEqual([source]);
    });
});

describe("being derivative proportions", () => {
    const raster = (width: number, height: number) =>
        sharp({ create: { width, height, channels: 3, background: "white" } })
            .png()
            .toBuffer();

    it("accepts portrait and landscape derivatives with one pixel of rounding", async () => {
        await expect(
            assertBeingRatio(await raster(70, 90), await raster(35, 46), "picture.png"),
        ).resolves.toBeUndefined();
        await expect(
            assertBeingRatio(await raster(90, 70), await raster(45, 35), "picture.png"),
        ).resolves.toBeUndefined();
    });

    it("rejects a distorted derivative with a located, identity-free error", async () => {
        const source = await raster(70, 90);
        const output = await raster(35, 55);
        await expect(assertBeingRatio(source, output, "pictures/master.png")).rejects.toThrow(
            "pictures/master.png: error: being picture derivative: is 35x55; expected 35x45 within one pixel to keep master 70x90",
        );
    });

    it("uses the original width for the one-pixel height rounding tolerance", async () => {
        const source = await raster(70, 90);
        await expect(
            assertBeingRatio(source, await raster(36, 46), "picture.png"),
        ).resolves.toBeUndefined();
        await expect(assertBeingRatio(source, await raster(36, 45), "picture.png")).rejects.toThrow(
            "picture.png: error: being picture derivative: is 36x45; expected 36x46.285714 within one pixel to keep master 70x90",
        );
    });

    it("locates an unreadable output at its source file", async () => {
        await expect(
            assertBeingRatio(await raster(70, 90), Buffer.from("invalid"), "picture.png"),
        ).rejects.toThrow(
            "picture.png: error: being picture derivative: cannot read output dimensions",
        );
    });

    it("names the edition, output and exact cache entry in a distorted derivative diagnostic", async () => {
        await expect(
            assertBeingRatio(await raster(90, 70), await raster(40, 40), "picture.png", {
                output: "print book output images/portrait.jpg",
                cacheEntry: "/cache/entry123",
            }),
        ).rejects.toThrow(
            "picture.png: error: being picture print book output images/portrait.jpg: is 40x40; expected 40x31.111111 within one pixel to keep master 90x70; cache entry: /cache/entry123",
        );
    });

    it("names the cache entry when an output has unreadable dimensions", async () => {
        await expect(
            assertBeingRatio(await raster(70, 90), Buffer.from("bad"), "picture.png", {
                output: "site/Foundry output image.webp",
                cacheEntry: "/cache/entry123",
            }),
        ).rejects.toThrow(
            "site/Foundry output image.webp: cannot read output dimensions; cache entry: /cache/entry123",
        );
    });

    it("compares fractional SVG dimensions without rounding them before raster output", async () => {
        const source = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="8.4" height="10.8"><rect width="8.4" height="10.8"/></svg>',
        );
        await expect(
            assertBeingRatio(source, await raster(700, 900), "picture.svg"),
        ).resolves.toBeUndefined();
        await expect(
            assertBeingRatio(source, await raster(700, 902), "picture.svg"),
        ).rejects.toThrow(
            "picture.svg: error: being picture derivative: is 700x902; expected 700x900 within one pixel to keep master 8.4x10.8",
        );
    });

    it("compares fractional viewBoxes and absolute SVG units", async () => {
        const source = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8.4 10.8"/>',
        );
        const same = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="0.0875in" height="0.1125in"/>',
        );
        const distorted = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="8.4" height="11.8"/>',
        );
        await expect(assertBeingRatio(source, same, "picture.svg")).resolves.toBeUndefined();
        await expect(assertBeingRatio(source, distorted, "picture.svg")).rejects.toThrow(
            "picture.svg: error: being picture derivative: is 8.4x11.8; expected 8.4x10.8 at the same ratio to keep master 8.4x10.8",
        );
    });

    it("compares large vector canvases without rasterizing them", async () => {
        const source = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21000 27000"/>',
        );
        await expect(assertBeingRatio(source, source, "large.svg")).resolves.toBeUndefined();
    });

    it("compares tiny vector canvases by relative proportions", async () => {
        const source = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7e-9 9e-9"/>',
        );
        const same = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14e-9 18e-9"/>',
        );
        const distorted = Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7e-9 18e-9"/>',
        );
        await expect(assertBeingRatio(source, same, "tiny.svg")).resolves.toBeUndefined();
        await expect(assertBeingRatio(source, distorted, "tiny.svg")).rejects.toThrow(
            "tiny.svg: error: being picture derivative: is 7e-9x1.8e-8; expected 7e-9x9e-9 at the same ratio to keep master 7e-9x9e-9",
        );
    });

    it.each([
        '<svg xmlns="http://www.w3.org/2000/svg" width="50%" height="10"/>',
        '<svg xmlns="http://www.w3.org/2000/svg" width="8.4"/>',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 0 10"/>',
        '<svg xmlns="http://www.w3.org/2000/svg" width="8.4" height="10.8">',
    ])("locates an SVG without a valid absolute size", async (badSvg) => {
        await expect(
            assertBeingRatio(Buffer.from(badSvg), await raster(700, 900), "picture.svg"),
        ).rejects.toThrow(
            "picture.svg: error: being picture derivative: cannot read master dimensions",
        );
    });
});
