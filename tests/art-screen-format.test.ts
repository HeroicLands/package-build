/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { screenRasterFormat } from "../engine/art-masters.mjs";

function png(colorType: 2 | 6, alpha: number): Buffer {
    const image = new PNG({ width: 2, height: 2 });
    image.data.fill(200);
    for (let offset = 3; offset < image.data.length; offset += 4) image.data[offset] = alpha;
    return PNG.sync.write(image, { colorType, inputColorType: 6, inputHasAlpha: true });
}

describe("screenRasterFormat", () => {
    it("chooses jpeg for an RGB image without reading its samples", () => {
        expect(screenRasterFormat(png(2, 255))).toBe("jpeg");
    });
    it("chooses jpeg for an RGBA image that is fully opaque", () => {
        expect(screenRasterFormat(png(6, 255))).toBe("jpeg");
    });
    it("chooses webp for an RGBA image with a transparent pixel", () => {
        expect(screenRasterFormat(png(6, 100))).toBe("webp");
    });
});
