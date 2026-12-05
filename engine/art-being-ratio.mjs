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

import path from "node:path";
import sharp from "sharp";
import { readCanonicalKey } from "./address.mjs";
import { decodeSvg, locateSvg, sniffFormat } from "./art-provenance-core.mjs";

// Both package names identify the same artwork collection during its address transition.
const ART_PACKAGES = new Set(["thalorna", "artthalorna"]);
const BEING_KINDS = new Set(["portrait", "creature-landscape"]);
const OTHER_ROLES = new Set([
    "banner",
    "icon",
    "icon-source",
    "emblem",
    "map",
    "background",
    "media",
]);
const SVG_LENGTH = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|in|cm|mm|q)?\s*$/i;
const CSS_PIXELS = Object.freeze({
    "": 1,
    px: 1,
    pt: 4 / 3,
    pc: 16,
    in: 96,
    cm: 96 / 2.54,
    mm: 96 / 25.4,
    q: 96 / 101.6,
});

/** Read a vector's absolute root dimensions without raster rounding. */
function svgDimensions(bytes) {
    const { attrs } = locateSvg(decodeSvg(bytes)).root;
    const width = attrs.width;
    const height = attrs.height;
    if (width !== undefined || height !== undefined) {
        if (width === undefined || height === undefined) throw new Error("incomplete SVG size");
        const lengths = [width, height].map((value) => {
            const match = SVG_LENGTH.exec(value);
            const result =
                match ? Number(match[1]) * CSS_PIXELS[(match[2] ?? "").toLowerCase()] : 0;
            if (!Number.isFinite(result) || result <= 0) throw new Error("invalid SVG size");
            return result;
        });
        return { width: lengths[0], height: lengths[1], vector: true };
    }
    const box = (attrs.viewBox ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
    if (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0)
        throw new Error("invalid SVG viewBox");
    return { width: box[2], height: box[3], vector: true };
}

/** Read raster pixel dimensions or an SVG's unrounded root dimensions. */
async function dimensions(bytes) {
    if (sniffFormat(bytes) === "svg") return svgDimensions(bytes);
    const metadata = await sharp(bytes).metadata();
    return { width: metadata.width, height: metadata.height, vector: false };
}

/**
 * Identify being masters from their artwork provenance, not from notes.
 * The artwork collection's own kind describes each master and alternative.
 * @param {Map<string, any>} masters Private master records by image Address.
 * @returns {Set<string>} Being image Addresses.
 */
export function classifyBeingMasters(masters) {
    const addresses = new Set();
    for (const [address, master] of masters) {
        const tuple = readCanonicalKey(address);
        if (
            !tuple ||
            tuple.system !== "none" ||
            tuple.type !== "image" ||
            !ART_PACKAGES.has(tuple.package) ||
            (master.dependency && !master.indexed) ||
            !BEING_KINDS.has(master.record.kind) ||
            OTHER_ROLES.has(
                String(master.record.role ?? "")
                    .trim()
                    .toLowerCase(),
            )
        )
            continue;
        addresses.add(address);
    }
    return addresses;
}

/**
 * Refuse a being derivative that differs from its own master's proportions.
 * One output pixel of height rounding is allowed for width-driven resizes.
 * @param {Buffer|Uint8Array} source Master bytes.
 * @param {Buffer|Uint8Array} output Derived bytes, including cached bytes.
 * @param {string} file Source file for the diagnostic.
 * @param {{output?: string, cacheEntry?: string}} [context] Output and cache identifiers.
 * @returns {Promise<void>} Resolves when proportions match.
 */
export async function assertBeingRatio(source, output, file, context = {}) {
    const relative = path.relative(process.cwd(), file) || file;
    const target = context.output ?? "derivative";
    const failure = (message, includeCache = false) => {
        const cache =
            includeCache && context.cacheEntry ? `; cache entry: ${context.cacheEntry}` : "";
        const error = new Error(`${relative}: error: being picture ${target}: ${message}${cache}`);
        error.located = true;
        return error;
    };
    const readSize = async (bytes, label) => {
        let size;
        try {
            size = await dimensions(bytes);
        } catch {
            throw failure(`cannot read ${label} dimensions`, label === "output");
        }
        if (
            !Number.isFinite(size.width) ||
            !Number.isFinite(size.height) ||
            size.width <= 0 ||
            size.height <= 0
        )
            throw failure(`cannot read ${label} dimensions`, label === "output");
        return size;
    };
    const original = await readSize(source, "master");
    const derived = await readSize(output, "output");
    const { width: sw, height: sh } = original;
    const { width: dw, height: dh } = derived;
    const sourceRatio = sh / sw;
    const outputRatio = dh / dw;
    if (!Number.isFinite(sourceRatio) || !sourceRatio)
        throw failure("cannot read master dimensions");
    if (!Number.isFinite(outputRatio) || !outputRatio)
        throw failure("cannot read output dimensions", true);
    const expectedHeight = dw * sourceRatio;
    if (!Number.isFinite(expectedHeight))
        throw failure("cannot calculate expected output dimensions", true);
    const tolerance =
        derived.vector ?
            Number.EPSILON * Math.max(sourceRatio, outputRatio) * 16
        :   1 + Number.EPSILON * Math.max(expectedHeight, dh) * 16;
    const mismatch =
        derived.vector ?
            Math.abs(sourceRatio - outputRatio) > tolerance
        :   Math.abs(expectedHeight - dh) > tolerance;
    if (mismatch) {
        const expected = Number(expectedHeight.toPrecision(8));
        const allowance = derived.vector ? "at the same ratio" : "within one pixel";
        throw failure(
            `is ${dw}x${dh}; expected ${dw}x${expected} ${allowance} to keep master ${sw}x${sh}`,
            true,
        );
    }
}
