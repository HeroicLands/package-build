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

import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { deriveRecord, provenancePacket } from "./art-provenance-core.mjs";
import { writeDerivativeProvenance } from "./art-provenance.mjs";
import { assertPrivateArtRoots } from "./art-masters.mjs";
import { artRendererIdentity, cachedArtRender } from "./art-render-cache.mjs";
import { assertBeingRatio } from "./art-being-ratio.mjs";

/** The resolution and compression of each book edition. */
export const PDF_EDITIONS = Object.freeze({
    screen: Object.freeze({ dpi: 150, quality: 76 }),
    print: Object.freeze({ dpi: 300, quality: 82 }),
});

/** Select the public metadata for a book image. */
function pdfMasterRecord(master, notePublic) {
    const repeat = ["derivedFrom", "license", ...(notePublic ? ["name", "primaryNote"] : [])];
    return deriveRecord({ ...master, derivedFrom: master.address }, { repeat, notePublic });
}

/**
 * Render a master as a JPEG for its largest book placement.
 * @param {Buffer|Uint8Array} bytes Master PNG or SVG bytes.
 * @param {import("./art-provenance-core.mjs").ProvenanceRecord} master Master provenance.
 * @param {Array<{width: number, height: number}>} uses Placements in inches.
 * @param {"screen"|"print"} edition Edition profile.
 * @param {boolean} notePublic Whether the indexed primary note is public.
 * @returns {Promise<Buffer>} JPEG with selected public provenance.
 */
export async function renderPdfMaster(bytes, master, uses, edition, notePublic) {
    const profile = PDF_EDITIONS[edition];
    if (!profile) throw new Error(`unknown PDF edition ${edition}`);
    const raster = Buffer.from(bytes)
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const input = raster ? bytes : writeDerivativeProvenance(bytes, master).bytes;
    const metadata = await sharp(input).metadata();
    if (!metadata.width || !metadata.height) throw new Error("master has no image dimensions");
    const ratio = metadata.width / metadata.height;
    const width = Math.max(
        1,
        Math.round(
            Math.max(...uses.map(({ width, height }) => Math.min(width, height * ratio))) *
                profile.dpi,
        ),
    );
    const record = pdfMasterRecord(master, notePublic);
    return sharp(input, raster ? {} : { density: Math.max(1, (72 * width) / metadata.width) })
        .resize({ width, withoutEnlargement: raster })
        .flatten({ background: "#ffffff" })
        .toColourspace("srgb")
        .jpeg({ quality: profile.quality })
        .withXmp(provenancePacket(record))
        .toBuffer();
}

/** Print geometry in inches; Typst's default column gutter is 4% of the text width. */
export const PDF_PAGE = Object.freeze({
    width: 8.5,
    height: 11,
    margin: 1.9 / 2.54,
    dpi: 300,
    quality: 82,
});

/** Named image widths in inches, matching the book renderer's Typst sizes. */
export const PDF_IMAGE_INCHES = Object.freeze({
    small: 1.6 / 2.54,
    medium: 3.2 / 2.54,
    large: 5.6 / 2.54,
    xlarge: 8 / 2.54,
});

/** Usable width of a portrait page in inches. */
export const pdfTextWidth = PDF_PAGE.width - 2 * PDF_PAGE.margin;
/** Usable height of a portrait page in inches. */
export const pdfTextHeight = PDF_PAGE.height - 2 * PDF_PAGE.margin;
/** Width of a portrait page's text column in inches. */
export const pdfColumnWidth = (columns = 2) =>
    (pdfTextWidth * (1 - 0.04 * (columns - 1))) / columns;

/**
 * The fraction of the page's one-column measure a picture's role may fill at
 * most — one table, read by {@link bookImageWidthIn}, so a policy change here
 * is the one line it costs rather than an edit to every note drawing a role.
 *
 * A `portrait` or an `emblem` names a subject or a mark, which sits beside
 * prose rather than replacing a page of it; a `banner`, a `plate` and a `map`
 * are each meant to be looked at in full. The measure is the page's own text
 * width, {@link pdfTextWidth}, so a role's slot does not shrink when a page
 * happens to be set in two columns — it is what the picture is *for* that
 * sets the slot, not the layout it lands in.
 *
 * @type {Readonly<Record<string, number>>}
 */
export const BOOK_ROLE_SLOTS = Object.freeze({
    portrait: 0.5,
    emblem: 0.5,
    banner: 1,
    plate: 1,
    map: 1,
});

/**
 * The book's nominal width for an icon-type picture, in inches, whatever its
 * file holds — almost every icon is an SVG with no pixel count to measure.
 *
 * @type {number}
 */
export const BOOK_ICON_WIDTH_IN = 1;

/**
 * The width the book draws one picture at, in inches, when nothing authored
 * narrows it to a named `size=`.
 *
 * > drawn width = min(the role's slot, natural pixels ÷ the print floor)
 *
 * **Every size here is a maximum, never a target**: a picture is never drawn
 * larger than it was made. The print floor is {@link PDF_PAGE.dpi}, the same
 * constant the page geometry above is set against, so a role's slot and the
 * page it is drawn on cannot disagree about what a pixel is worth.
 *
 * An icon-type address takes the nominal icon width whatever role it might
 * otherwise carry — `role` never reaches one, since the asset record refuses
 * it there. A vector carries no pixel count, so nothing narrows its role's
 * slot. A picture declaring no role answers `undefined`: the medium's
 * ordinary size, decided elsewhere by a named `size=` or by its own natural
 * pixels within whatever it is set in.
 *
 * @param {object} [asset] - What {@link module:engine/art-fields.assetImageInfoByPathname}
 *   records for the picture's address.
 * @param {string} [asset.type] - The asset's type — `icon` or `image`.
 * @param {string} [asset.role] - The picture's declared role.
 * @param {number|""} [asset.width] - The file's own pixel width; blank for a vector.
 * @returns {number|undefined} The drawn width, in inches.
 */
export function bookImageWidthIn({ type, role, width } = {}) {
    if (type === "icon") return BOOK_ICON_WIDTH_IN;
    const fraction = role ? BOOK_ROLE_SLOTS[role] : undefined;
    if (!fraction) return undefined;
    const slot = fraction * pdfTextWidth;
    if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return slot;
    return Math.min(slot, width / PDF_PAGE.dpi);
}

/**
 * Optimize staged raster images without changing their authored files.
 *
 * @param {Map<string, {from: string, to: string, relative: string, file: string,
 *   uses: Array<{width: number, height: number}>}>} candidates
 * @param {string} outDir - PDF staging directory.
 * @param {"screen"|"print"} edition - Image profile.
 * @param {string} cacheDir - Absolute disposable build cache directory.
 * @returns {Promise<object[]>} Image reports with the authored file location.
 */
export async function resamplePdfImages(candidates, outDir, edition, cacheDir) {
    const profile = PDF_EDITIONS[edition];
    if (!profile) throw new Error(`unknown PDF edition ${edition}`);
    if (typeof cacheDir !== "string" || !path.isAbsolute(cacheDir))
        throw new Error("an absolute cache directory is required");
    const reports = [];
    assertPrivateArtRoots(
        [...candidates.values()]
            .filter((candidate) => candidate.master)
            .map((candidate) => candidate.master.file),
        [outDir, cacheDir],
    );
    for (const candidate of candidates.values()) {
        if (candidate.screen) continue;
        if (candidate.master) {
            const source = await fs.readFile(candidate.master.file);
            let cacheEntry;
            const output = await cachedArtRender(
                source,
                {
                    renderer: artRendererIdentity(import.meta.url),
                    codec: sharp.versions,
                    format: "jpeg",
                    profile: PDF_EDITIONS[edition],
                    edition,
                    uses: candidate.uses,
                    metadata: pdfMasterRecord(candidate.master.record, candidate.master.notePublic),
                },
                cacheDir,
                () =>
                    renderPdfMaster(
                        source,
                        candidate.master.record,
                        candidate.uses,
                        edition,
                        candidate.master.notePublic,
                    ),
                {
                    onEntry: (file) => {
                        cacheEntry = file;
                    },
                },
            );
            if (candidate.master.being)
                await assertBeingRatio(source, output, candidate.master.file, {
                    output: `${edition} book output ${candidate.to}`,
                    cacheEntry,
                });
            const destination = path.join(outDir, candidate.to);
            await fs.mkdir(path.dirname(destination), { recursive: true });
            await fs.writeFile(destination, output);
            continue;
        }
        const extension = path.extname(candidate.to).toLowerCase();
        if (![".jpg", ".jpeg", ".png", ".webp", ".avif"].includes(extension)) continue;
        const relative = candidate.relative.replaceAll(path.sep, "/");
        const destination = path.join(outDir, candidate.to);
        const original = await fs.readFile(destination);
        const metadata = await sharp(original).metadata();
        if (!metadata.width || !metadata.height) continue;
        const ratio = metadata.width / metadata.height;
        const target = Math.round(
            Math.max(
                ...candidate.uses.map(({ width, height }) => Math.min(width, height * ratio)),
            ) * profile.dpi,
        );
        if (metadata.width <= target) continue;
        let pipeline = sharp(original).resize({ width: target, withoutEnlargement: true });
        if (extension === ".jpg" || extension === ".jpeg")
            pipeline = pipeline.jpeg({ quality: profile.quality });
        if (extension === ".webp") pipeline = pipeline.webp({ quality: profile.quality });
        if (extension === ".avif") pipeline = pipeline.avif({ quality: profile.quality });
        if (extension === ".png") pipeline = pipeline.png();
        const output = await pipeline.toBuffer();
        await fs.writeFile(destination, output);
        reports.push({
            file: candidate.file,
            message: `book image ${relative}: ${metadata.width}×${metadata.height} → ${target} px wide; ${original.length} → ${output.length} bytes`,
        });
    }
    return reports;
}
