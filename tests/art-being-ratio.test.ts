/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { assertBeingRatio, classifyBeingMasters } from "../engine/art-being-ratio.mjs";

const asset = "sample-none-image-person";
const alternate = "sample-none-image-personphoto";
const being = "sample-note-being-privateperson";
const affiliation = "sample-note-affiliation-house";

describe("being image identification", () => {
    it("uses indexed note relationships and the validated alternative relationship", () => {
        const masters = new Map([
            [asset, { record: { primaryNote: being, nonAiAlternative: alternate } }],
            [alternate, { record: { primaryNote: being } }],
            ["sample-none-image-house", { record: { primaryNote: affiliation } }],
            ["sample-none-image-unrelated", { record: { primaryNote: being } }],
        ]);
        const records = [
            { type: "being", address: { canonical: being }, namedImages: [asset], tags: ["gm"] },
            {
                type: "affiliation",
                address: { canonical: affiliation },
                namedImages: ["sample-none-image-house"],
            },
        ];
        expect([...classifyBeingMasters(masters, records)].sort()).toEqual(
            [asset, alternate].sort(),
        );
        masters.get(alternate)!.record.primaryNote = affiliation;
        expect([...classifyBeingMasters(masters, records)]).toEqual([asset]);
    });

    it("uses the indexed note when an embedded primary note claims a different type", () => {
        const masters = new Map([
            [asset, { record: { primaryNote: being } }],
            [alternate, { record: { primaryNote: being } }],
        ]);
        const records = [
            { type: "affiliation", address: { canonical: affiliation }, namedImages: [asset] },
        ];
        expect([...classifyBeingMasters(masters, records)]).toEqual([]);
    });

    it("uses a pinned dependency's alternative without publishing its hidden note", () => {
        const masters = new Map([
            [asset, { record: { primaryNote: being }, indexed: { nonAiAlternative: alternate } }],
            [alternate, { record: { primaryNote: being } }],
        ]);
        const records = [
            { type: "being", address: { canonical: being }, namedImages: [asset], tags: ["gm"] },
        ];
        const result = classifyBeingMasters(masters, records);
        expect(result.has(asset)).toBe(true);
        expect(result.has(alternate)).toBe(true);
        expect(JSON.stringify([...result])).not.toContain(being);
    });

    it("honors a pinned index that explicitly has no alternative", () => {
        const masters = new Map([
            [
                asset,
                {
                    record: { primaryNote: being, nonAiAlternative: alternate },
                    indexed: { nonAiAlternative: null },
                },
            ],
            [alternate, { record: { primaryNote: being } }],
        ]);
        const records = [{ type: "being", address: { canonical: being }, namedImages: [asset] }];
        expect([...classifyBeingMasters(masters, records)]).toEqual([asset]);
    });

    it("retains an approved alternative mentioned by a place without assigning it that place", () => {
        const masters = new Map([
            [asset, { record: { primaryNote: being, nonAiAlternative: alternate } }],
            [alternate, { record: { primaryNote: being } }],
        ]);
        const records = [
            { type: "being", address: { canonical: being }, namedImages: [asset] },
            {
                type: "place",
                address: { canonical: "sample-note-place-harbor" },
                namedImages: [alternate],
            },
        ];
        expect([...classifyBeingMasters(masters, records)].sort()).toEqual(
            [asset, alternate].sort(),
        );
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
            "pictures/master.png: error: being picture derivative proportions differ from its master",
        );
    });

    it("uses the original width for the one-pixel height rounding tolerance", async () => {
        const source = await raster(70, 90);
        await expect(
            assertBeingRatio(source, await raster(36, 46), "picture.png"),
        ).resolves.toBeUndefined();
        await expect(assertBeingRatio(source, await raster(36, 45), "picture.png")).rejects.toThrow(
            "picture.png: error: being picture derivative proportions differ from its master",
        );
    });

    it("locates an unreadable output at its source file", async () => {
        await expect(
            assertBeingRatio(await raster(70, 90), Buffer.from("invalid"), "picture.png"),
        ).rejects.toThrow(
            "picture.png: error: being picture derivative proportions differ from its master",
        );
    });
});
