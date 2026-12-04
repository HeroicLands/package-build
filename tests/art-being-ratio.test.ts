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
