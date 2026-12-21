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
 * - **Glyph jitter** draws each glyph's size, rotation, ink density and
 *   position from a seeded stream ({@link glyphJitter}); the layer's brush blur
 *   and gain are applied to its pixels ({@link inkInputs}).
 * - **Carved lettering** breaks the letters' edges against coarse noise, thins
 *   them with fine noise and lays a light lip below them ({@link carve}).
 * - **Perspective warp** maps a straight layer onto a quadrilateral
 *   ({@link warpAlpha}).
 *
 * Noise is drawn at the rendered pixel size, so a render at another
 * resolution has a different pattern of the same character. Every effect
 * draws from its own stream of its own seed, so changing one effect leaves the
 * others as they were.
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
 * The generator seed of one stream of a seed.
 *
 * @param {number} seed - The seed, an unsigned 32-bit integer.
 * @param {number} stream - The stream.
 * @returns {number} An unsigned 32-bit integer.
 */
function streamSeed(seed, stream) {
    return (seed + Math.imul(stream + 1, 0x9e3779b9)) >>> 0;
}

/** The stream that draws each glyph's jitter. */
const JITTER_STREAM = 2;

/** The stream of the coarse noise that chips a carved letter's edge. */
const CHIP_STREAM = 3;

/** The stream of the fine noise that thins a carved letter. */
const BITE_STREAM = 4;

/**
 * The draws that jitter a layer's glyphs, one set per glyph in reading order.
 * Every set holds all five draws, so changing one amplitude leaves the draws
 * the other amplitudes scale as they were.
 *
 * @param {number} seed - The layer's jitter seed.
 * @returns {() => {size: number, rotation: number, density: number, x: number, y: number}}
 *   A function that returns the next glyph's draws: `size`, `rotation`, `x`
 *   and `y` from -1 to 1, and `density` from 0 to 1.
 */
export function glyphJitter(seed) {
    const next = byteGenerator(streamSeed(seed, JITTER_STREAM));
    const unit = () => (next() + next() * 256 + next() * 65536 + next() * 16777216) / 4294967296;
    return () => ({
        size: unit() * 2 - 1,
        rotation: unit() * 2 - 1,
        density: unit(),
        x: unit() * 2 - 1,
        y: unit() * 2 - 1,
    });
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
    const next = byteGenerator(streamSeed(seed, stream));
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
    await textureAlpha(alpha, width, height, texture, scale);
    return { input: withColor(color, alpha), raw: { width, height, channels: 4 } };
}

/**
 * Lower an alpha channel by an ink texture, in place.
 *
 * @param {Uint8Array} alpha - The coverage.
 * @param {number} width - Its width.
 * @param {number} height - Its height.
 * @param {import("./image-recipes.mjs").InkTexture} texture - The texture.
 * @param {number} scale - Rendered pixels per design pixel.
 * @returns {Promise<void>}
 */
async function textureAlpha(alpha, width, height, texture, scale) {
    const fine = await noiseField(width, height, texture.seed, 0, texture.grain * scale);
    const coarse = await noiseField(width, height, texture.seed, 1, texture.mottle * scale);
    for (let i = 0; i < alpha.length; i++) {
        const factor =
            (1 - texture.depth * (1 - fine[i])) * (1 - texture.mottleDepth * (1 - coarse[i]));
        alpha[i] = Math.round(alpha[i] * factor);
    }
}

/** The factor by which a warped layer is drawn larger than it is sampled. */
export const WARP_OVERSAMPLE = 2;

/**
 * Carve a layer's letters: break their edges against coarse noise, thin them
 * with fine noise and find the light lip below them.
 *
 * The letters are softened, and each pixel is kept only where the softened
 * coverage exceeds `depth` times a coarse noise field, so an edge recedes
 * where the noise is high and the solid middle of a stroke stays whole. A
 * small blur then smooths the chipped edge. A fine noise field scales what is
 * left between the bite's low and high values. The lip is the carving's
 * coverage shifted down by the lip's offset, less the carving itself.
 *
 * @param {Uint8Array} alpha - The letters' coverage.
 * @param {number} width - Its width.
 * @param {number} height - Its height.
 * @param {import("./image-recipes.mjs").Carving} chip - The carving.
 * @param {number} scale - Pixels of this coverage per design pixel.
 * @returns {Promise<{ink: Uint8Array, lip: Uint8Array|null}>} The carved
 *   coverage and the lip's coverage, `null` without a lip.
 */
export async function carve(alpha, width, height, chip, scale) {
    const soft = await blurred(alpha, width, height, chip.soften * scale);
    const coarse = await noiseField(width, height, chip.seed, CHIP_STREAM, chip.wander * scale);
    const kept = new Uint8Array(alpha.length);
    for (let i = 0; i < kept.length; i++)
        kept[i] = soft[i] > 0 && soft[i] / 255 > chip.depth * coarse[i] ? alpha[i] : 0;
    const edged = await blurred(kept, width, height, chip.edge * scale);
    const fine = await noiseField(width, height, chip.seed, BITE_STREAM, chip.biteGrain * scale);
    const [low, high] = chip.bite;
    const ink = new Uint8Array(alpha.length);
    for (let i = 0; i < ink.length; i++)
        ink[i] = Math.round(edged[i] * (low + (high - low) * fine[i]));
    if (!chip.lip) return { ink, lip: null };
    const drop = Math.max(1, Math.round(chip.lip.offset * scale));
    const lip = new Uint8Array(alpha.length);
    for (let y = drop; y < height; y++)
        for (let x = 0; x < width; x++) {
            const at = y * width + x;
            lip[at] = Math.round(Math.max(0, ink[at - drop * width] - ink[at]) * chip.lip.opacity);
        }
    return { ink, lip };
}

/**
 * Solve a square linear system by Gauss-Jordan elimination.
 *
 * @param {number[][]} matrix - The rows, each with its right-hand side last.
 * @returns {number[]|null} The solution, or `null` for a singular system.
 */
function solve(matrix) {
    const n = matrix.length;
    for (let i = 0; i < n; i++) {
        let pivot = i;
        for (let r = i + 1; r < n; r++)
            if (Math.abs(matrix[r][i]) > Math.abs(matrix[pivot][i])) pivot = r;
        if (Math.abs(matrix[pivot][i]) < 1e-12) return null;
        [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
        for (let r = 0; r < n; r++) {
            if (r === i) continue;
            const factor = matrix[r][i] / matrix[i][i];
            for (let c = i; c <= n; c++) matrix[r][c] -= factor * matrix[i][c];
        }
    }
    return matrix.map((row, i) => row[n] / row[i]);
}

/**
 * Warp a straight layer onto a quadrilateral.
 *
 * Each output pixel is sampled four times. Each sample reads the straight
 * layer through the perspective map from the quad back to the layer's
 * rectangle, with bilinear interpolation.
 *
 * @param {Uint8Array} alpha - The straight layer's coverage.
 * @param {number} width - Its width in pixels.
 * @param {number} height - Its height in pixels.
 * @param {number[][]} quad - The corners in output pixels: upper left, lower
 *   left, lower right, upper right.
 * @param {{width: number, height: number}} pixels - The output image's size.
 * @returns {{alpha: Uint8Array, left: number, top: number, width: number, height: number}|null}
 *   The warped coverage in the box that holds the quad, or `null` for a quad
 *   that spans no area.
 */
export function warpAlpha(alpha, width, height, quad, pixels) {
    const left = Math.max(0, Math.floor(Math.min(...quad.map((p) => p[0]))));
    const top = Math.max(0, Math.floor(Math.min(...quad.map((p) => p[1]))));
    const right = Math.min(pixels.width, Math.ceil(Math.max(...quad.map((p) => p[0]))));
    const bottom = Math.min(pixels.height, Math.ceil(Math.max(...quad.map((p) => p[1]))));
    const boxWidth = right - left;
    const boxHeight = bottom - top;
    if (boxWidth < 1 || boxHeight < 1) return null;
    const local = quad.map(([x, y]) => [x - left, y - top]);
    const source = [
        [0, 0],
        [0, height],
        [width, height],
        [width, 0],
    ];
    const rows = [];
    for (let i = 0; i < 4; i++) {
        const [x, y] = local[i];
        const [u, v] = source[i];
        rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
        rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    const h = solve(rows);
    if (!h) return null;
    const centre = [
        local.reduce((sum, p) => sum + p[0], 0) / 4,
        local.reduce((sum, p) => sum + p[1], 0) / 4,
    ];
    const sign = Math.sign(h[6] * centre[0] + h[7] * centre[1] + 1);
    const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : alpha[y * width + x]);
    const out = new Uint8Array(boxWidth * boxHeight);
    const taps = [0.25, 0.75];
    for (let j = 0; j < boxHeight; j++)
        for (let i = 0; i < boxWidth; i++) {
            let total = 0;
            for (const ty of taps)
                for (const tx of taps) {
                    const x = i + tx;
                    const y = j + ty;
                    const w = h[6] * x + h[7] * y + 1;
                    if (w * sign <= 1e-9) continue;
                    const u = (h[0] * x + h[1] * y + h[2]) / w - 0.5;
                    const v = (h[3] * x + h[4] * y + h[5]) / w - 0.5;
                    const u0 = Math.floor(u);
                    const v0 = Math.floor(v);
                    const fu = u - u0;
                    const fv = v - v0;
                    total +=
                        at(u0, v0) * (1 - fu) * (1 - fv) +
                        at(u0 + 1, v0) * fu * (1 - fv) +
                        at(u0, v0 + 1) * (1 - fu) * fv +
                        at(u0 + 1, v0 + 1) * fu * fv;
                }
            out[j * boxWidth + i] = Math.round(total / 4);
        }
    return { alpha: out, left, top, width: boxWidth, height: boxHeight };
}

/**
 * Turn a text layer's SVG into the composite inputs that draw it.
 *
 * A layer with no raster effect is the SVG itself. Otherwise the layer's
 * coverage is read from the SVG and passes through these steps in order:
 * brush blur and gain, carving, perspective warp, ink texture. A carving with
 * a lip adds a second input for the lip.
 *
 * @param {string} svg - The layer's SVG. It covers the output image, or the
 *   straight rectangle of a warp at `oversample` times the output scale.
 * @param {import("./image-recipes.mjs").TextLayer} layer - The layer.
 * @param {{scale: number, oversample: number, pixels: {width: number, height: number}}} frame -
 *   Rendered pixels per design pixel, the oversampling of a warped layer, and
 *   the output image's size.
 * @returns {Promise<{input: Buffer, raw?: {width: number, height: number, channels: 4}, blend: string, left: number, top: number}[]>}
 *   The inputs, ink first.
 */
export async function inkInputs(svg, layer, { scale, oversample, pixels }) {
    const { jitter, chip, texture, warp } = layer;
    const blur = jitter?.blur ?? 0;
    const gain = jitter?.gain ?? 1;
    if (!chip && !texture && !warp && blur === 0 && gain === 1)
        return [{ input: Buffer.from(svg), blend: layer.blend, left: 0, top: 0 }];
    const drawn = await svgAlpha(svg);
    let alpha = drawn.alpha;
    let { width, height } = drawn;
    const straight = scale * oversample;
    if (blur > 0) alpha = await blurred(alpha, width, height, blur * straight);
    if (gain !== 1)
        for (let i = 0; i < alpha.length; i++)
            alpha[i] = Math.min(255, Math.round(alpha[i] * gain));
    let lip = null;
    if (chip) ({ ink: alpha, lip } = await carve(alpha, width, height, chip, straight));
    let left = 0;
    let top = 0;
    if (warp) {
        const quad = warp.quad.map(([x, y]) => [x * scale, y * scale]);
        const ink = warpAlpha(alpha, width, height, quad, pixels);
        if (!ink) return [];
        if (lip) lip = warpAlpha(lip, width, height, quad, pixels)?.alpha ?? null;
        ({ alpha, left, top, width, height } = ink);
    }
    if (texture) await textureAlpha(alpha, width, height, texture, scale);
    const raw = { width, height, channels: /** @type {4} */ (4) };
    const inputs = [{ input: withColor(layer.color, alpha), raw, blend: layer.blend, left, top }];
    if (lip && chip?.lip)
        inputs.push({ input: withColor(chip.lip.color, lip), raw, blend: "over", left, top });
    return inputs;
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
