/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Ink texture and seals** for composed image recipes.
 *
 * Both effects are built from seeded noise. {@link noiseField} draws one byte
 * of noise per pixel from a small integer generator, blurs it with the image
 * library and stretches it to span 0 to 1. The same seed, size and blur give
 * the same field on the same image library build.
 *
 * - **Ink texture** lowers the opacity of a text layer's glyphs by a fine
 *   grain field and a coarse mottling field ({@link textureInk}).
 * - **Seals** are vector shapes with their glyphs cut out of the paste
 *   (intaglio) or raised in it (relief). A seeded mask breaks up the edges as
 *   paste breaks on a worn stone, and a seeded field mottles the paste's
 *   opacity ({@link sealPaste}).
 *
 * Noise is drawn at the rendered pixel size, so a render at another
 * resolution has a different pattern of the same character.
 *
 * @module
 */

import sharp from "sharp";

/** The smallest blur the image library accepts. */
const MIN_SIGMA = 0.3;

/** The fraction of a seal's width that its relief rim and cartouche rule take. */
const RIM = 0.1;

/**
 * A small seeded integer generator (mulberry32).
 *
 * @param {number} seed - An unsigned 32-bit integer.
 * @returns {() => number} A function that returns the next byte, 0 to 255.
 */
export function byteGenerator(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) & 255;
    };
}

/**
 * A field of seeded noise, blurred and stretched to span 0 to 1.
 *
 * @param {number} width - Width in pixels.
 * @param {number} height - Height in pixels.
 * @param {number} seed - The seed, an unsigned 32-bit integer.
 * @param {number} stream - Which field of that seed: another stream gives other noise.
 * @param {number} sigma - The blur in pixels; at least 0.3 is used.
 * @returns {Promise<Float32Array>} One value per pixel.
 */
export async function noiseField(width, height, seed, stream, sigma) {
    const next = byteGenerator((seed + Math.imul(stream + 1, 0x9e3779b9)) >>> 0);
    const raw = Buffer.alloc(width * height);
    for (let i = 0; i < raw.length; i++) raw[i] = next();
    const blurred = await sharp(raw, { raw: { width, height, channels: 1 } })
        .blur(Math.max(MIN_SIGMA, sigma))
        .toColourspace("b-w")
        .raw()
        .toBuffer();
    let low = 255;
    let high = 0;
    for (const value of blurred) {
        if (value < low) low = value;
        if (value > high) high = value;
    }
    const span = Math.max(1, high - low);
    const field = new Float32Array(blurred.length);
    for (let i = 0; i < blurred.length; i++) field[i] = (blurred[i] - low) / span;
    return field;
}

/**
 * The alpha channel an SVG renders to.
 *
 * @param {string} svg - An SVG whose width and height are in pixels.
 * @returns {Promise<{alpha: Uint8Array, width: number, height: number}>} The coverage.
 */
export async function svgAlpha(svg) {
    const { data, info } = await sharp(Buffer.from(svg))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const alpha = new Uint8Array(info.width * info.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return { alpha, width: info.width, height: info.height };
}

/**
 * A `#rrggbb` colour as bytes.
 *
 * @param {string} color - The colour.
 * @returns {[number, number, number]} Red, green and blue.
 */
function rgb(color) {
    return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
}

/**
 * Pair one colour with an alpha channel as raw RGBA bytes.
 *
 * @param {string} color - `#rrggbb`.
 * @param {Uint8Array} alpha - One byte per pixel.
 * @returns {Buffer} The pixels, four bytes each.
 */
function withColor(color, alpha) {
    const [r, g, b] = rgb(color);
    const out = Buffer.alloc(alpha.length * 4);
    for (let i = 0; i < alpha.length; i++) {
        out[i * 4] = r;
        out[i * 4 + 1] = g;
        out[i * 4 + 2] = b;
        out[i * 4 + 3] = alpha[i];
    }
    return out;
}

/**
 * Give a text layer's glyphs their ink texture.
 *
 * @param {string} svg - The layer's SVG, at the rendered size.
 * @param {string} color - The ink colour, `#rrggbb`.
 * @param {import("./image-recipes.mjs").InkTexture|undefined} texture - The texture.
 * @param {number} scale - Rendered pixels per design pixel.
 * @returns {Promise<{input: Buffer, raw?: {width: number, height: number, channels: 4}}>}
 *   The layer as a composite input: the SVG itself without a texture, raw
 *   RGBA pixels with one.
 */
export async function textureInk(svg, color, texture, scale) {
    if (!texture) return { input: Buffer.from(svg) };
    const { alpha, width, height } = await svgAlpha(svg);
    const fine = await noiseField(width, height, texture.seed, 0, texture.grain * scale);
    const coarse = await noiseField(width, height, texture.seed, 1, texture.mottle * scale);
    for (let i = 0; i < alpha.length; i++) {
        const factor =
            (1 - texture.depth * (1 - fine[i])) * (1 - texture.mottleDepth * (1 - coarse[i]));
        alpha[i] = Math.round(alpha[i] * factor);
    }
    return { input: withColor(color, alpha), raw: { width, height, channels: 4 } };
}

/**
 * The SVG of a seal's outline, at pixel size and in design units.
 *
 * @param {import("./image-recipes.mjs").Seal} seal - The seal.
 * @param {{width: number, height: number}} pixels - The seal's size in pixels.
 * @param {string} inside - SVG elements drawn in white in design units.
 * @returns {string} The SVG.
 */
function sealSvg(seal, pixels, inside) {
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels.width}" height="${pixels.height}" ` +
        `viewBox="0 0 ${seal.width} ${seal.height}" preserveAspectRatio="none">` +
        `<g fill="#fff">${inside}</g></svg>`
    );
}

/**
 * The element of a seal's outline, inset on every side.
 *
 * @param {import("./image-recipes.mjs").Seal} seal - The seal.
 * @param {number} inset - The inset in design pixels.
 * @param {string} [extra] - Extra attributes.
 * @returns {string} The element.
 */
function outline(seal, inset, extra = "") {
    const w = seal.width - 2 * inset;
    const h = seal.height - 2 * inset;
    if (seal.shape === "round" || seal.shape === "oval")
        return `<ellipse cx="${seal.width / 2}" cy="${seal.height / 2}" rx="${w / 2}" ry="${h / 2}" ${extra}/>`;
    const radius = seal.shape === "cartouche" ? seal.width / 10 : seal.width / 7;
    return `<rect x="${inset}" y="${inset}" width="${w}" height="${h}" rx="${Math.max(0, radius - inset)}" ${extra}/>`;
}

/**
 * Blur a one-byte mask.
 *
 * @param {Uint8Array} mask - The mask.
 * @param {number} width - Its width.
 * @param {number} height - Its height.
 * @param {number} sigma - The blur in pixels.
 * @returns {Promise<Uint8Array>} The blurred mask.
 */
async function blurred(mask, width, height, sigma) {
    const out = await sharp(Buffer.from(mask), { raw: { width, height, channels: 1 } })
        .blur(Math.max(MIN_SIGMA, sigma))
        .toColourspace("b-w")
        .raw()
        .toBuffer();
    return new Uint8Array(out);
}

/**
 * Draw one seal's paste as pixels.
 *
 * The face of the stone is the outline with the glyphs reversed out (intaglio),
 * or a raised rim with the glyphs in ink (relief). A cartouche cut as
 * intaglio also has an inner rule reversed out. The face is softened, mixed
 * with seeded noise in proportion to `wear`, and cut at a threshold, so
 * worn edges break up while the solid middle stays whole. A second seeded
 * field mottles the paste's opacity between 65 and 100 percent of `opacity`.
 *
 * @param {import("./image-recipes.mjs").Seal} seal - The seal.
 * @param {string} glyphSvg - The glyphs in white at the seal's pixel size.
 * @param {{width: number, height: number}} pixels - The seal's size in pixels.
 * @param {number} scale - Rendered pixels per design pixel.
 * @returns {Promise<Buffer>} Raw RGBA pixels of the seal's size.
 */
export async function sealPaste(seal, glyphSvg, pixels, scale) {
    const { width, height } = pixels;
    const shape = (await svgAlpha(sealSvg(seal, pixels, outline(seal, 0)))).alpha;
    const glyphs = (await svgAlpha(glyphSvg)).alpha;
    const rim = seal.width * RIM;
    const face = new Uint8Array(width * height);
    if (seal.cut === "relief") {
        const ring = (
            await svgAlpha(
                sealSvg(seal, pixels, `<path fill-rule="evenodd" d="${ringPath(seal, rim)}"/>`),
            )
        ).alpha;
        for (let i = 0; i < face.length; i++)
            face[i] = Math.max(ring[i], Math.min(glyphs[i], shape[i]));
    } else {
        let rule = null;
        if (seal.shape === "cartouche")
            rule = (
                await svgAlpha(
                    sealSvg(
                        seal,
                        pixels,
                        outline(
                            seal,
                            rim,
                            `fill="none" stroke="#fff" stroke-width="${seal.width / 30}"`,
                        ),
                    ),
                )
            ).alpha;
        for (let i = 0; i < face.length; i++)
            face[i] = Math.max(0, shape[i] - glyphs[i] - (rule ? rule[i] : 0));
    }
    const soft = await blurred(face, width, height, 0.53 * scale);
    const noise = await noiseField(width, height, seal.seed, 0, 0.5 * scale);
    const paste = await noiseField(width, height, seal.seed, 1, 1.2 * scale);
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < alpha.length; i++) {
        const mixed = soft[i] * (1 - seal.wear) + noise[i] * 255 * seal.wear;
        const edge = Math.min(1, Math.max(0, (mixed - 96) / 32));
        alpha[i] = Math.round(edge * 255 * seal.opacity * (0.65 + 0.35 * paste[i]));
    }
    return withColor(seal.color, alpha);
}

/**
 * The path data of a seal's relief rim: the outline and the inset outline,
 * filled by the even-odd rule so the middle is left open.
 *
 * @param {import("./image-recipes.mjs").Seal} seal - The seal.
 * @param {number} rim - The rim's width in design pixels.
 * @returns {string} Path data.
 */
function ringPath(seal, rim) {
    return `${shapePath(seal, 0)} ${shapePath(seal, rim)}`;
}

/**
 * A closed path for a seal's outline, inset on every side.
 *
 * @param {import("./image-recipes.mjs").Seal} seal - The seal.
 * @param {number} inset - The inset in design pixels.
 * @returns {string} Path data.
 */
function shapePath(seal, inset) {
    const w = seal.width - 2 * inset;
    const h = seal.height - 2 * inset;
    if (seal.shape === "round" || seal.shape === "oval") {
        const rx = w / 2;
        const ry = h / 2;
        const cx = seal.width / 2;
        const cy = seal.height / 2;
        return `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
    }
    const r = Math.min(
        Math.max(0, (seal.shape === "cartouche" ? seal.width / 10 : seal.width / 7) - inset),
        w / 2,
        h / 2,
    );
    return (
        `M${inset + r} ${inset} h${w - 2 * r} a${r} ${r} 0 0 1 ${r} ${r} v${h - 2 * r} ` +
        `a${r} ${r} 0 0 1 ${-r} ${r} h${-(w - 2 * r)} a${r} ${r} 0 0 1 ${-r} ${-r} ` +
        `v${-(h - 2 * r)} a${r} ${r} 0 0 1 ${r} ${-r} Z`
    );
}
