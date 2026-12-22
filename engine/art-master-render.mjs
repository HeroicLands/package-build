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

/** Render public derivatives of private image masters. */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { readCanonicalKey, renderAddress } from "./address.mjs";
import { writeDerivativeProvenance } from "./art-provenance.mjs";
import { isNoteRecord } from "./index-records.mjs";
import { assertPrivateArtRoots, masterAssetRecords } from "./art-masters.mjs";
import { deriveRecord, provenancePacket } from "./art-provenance-core.mjs";
import { artRendererIdentity, cachedArtRender } from "./art-render-cache.mjs";
import { assertBeingRatio, classifyBeingMasters } from "./art-being-ratio.mjs";

/**
 * Render private masters under the build directory.
 *
 * Each master's derivative carries its public provenance, except a vendored
 * Game-Icons icon, which is written as it was collected.
 *
 * @param {ReturnType<import("./art-masters.mjs").collectArtMasters>["masters"]} masters Parsed masters.
 * @param {readonly Record<string, any>[]} records Indexed records.
 * @param {string} outDir Build output directory.
 * @param {string} cacheDir Absolute disposable build cache directory.
 * @returns {Promise<Map<string, string>>} Rendered paths by Address.
 */
export async function renderArtMasters(masters, records, outDir, cacheDir) {
    if (typeof cacheDir !== "string" || !path.isAbsolute(cacheDir))
        throw new Error("an absolute cache directory is required");
    assertPrivateArtRoots(
        [...masters.values()].map((master) => master.file),
        [outDir, cacheDir],
    );
    const notes = new Map();
    const beingMasters = classifyBeingMasters(masters);
    for (const record of records) {
        if (!isNoteRecord(record)) continue;
        const tuple = readCanonicalKey(record.address?.canonical);
        if (tuple) notes.set(renderAddress(tuple), record);
    }
    const files = new Map();
    for (const [address, master] of masters) {
        if (master.publication === "component") continue;
        const bytes = fs.readFileSync(master.file);
        // A vendored Game-Icons icon is published as the package's own copy
        // of the file would be: the redrawn bytes, with no provenance packet.
        if (master.gameIcon) {
            const target = masterAssetRecords(new Map([[address, master]]))[0].asset.path;
            const output = path.join(outDir, ...target.split("/"));
            fs.mkdirSync(path.dirname(output), { recursive: true });
            fs.writeFileSync(output, bytes);
            files.set(address, output);
            continue;
        }
        const note = notes.get(master.record.primaryNote);
        const publicMaster = { ...master.record, derivedFrom: address };
        if (note) {
            publicMaster.name = note.name?.full;
            publicMaster.primaryNote = master.record.primaryNote;
        }
        const repeat = ["derivedFrom", ...(note ? ["name", "primaryNote"] : [])];
        const options = { repeat, notePublic: Boolean(note) };
        const target = masterAssetRecords(new Map([[address, master]]))[0].asset.path;
        const format = path.extname(target) === ".jpg" ? "jpeg" : path.extname(target).slice(1);
        let cacheEntry;
        const rendered = await cachedArtRender(
            bytes,
            {
                renderer: artRendererIdentity(import.meta.url),
                codec: sharp.versions,
                format,
                metadata: deriveRecord(publicMaster, options),
            },
            cacheDir,
            async () => {
                if (format === "jpeg") {
                    return sharp(bytes)
                        .jpeg()
                        .keepIccProfile()
                        .withXmp(provenancePacket(deriveRecord(publicMaster, options)))
                        .toBuffer();
                }
                const input = format === "webp" ? await sharp(bytes).webp().toBuffer() : bytes;
                return writeDerivativeProvenance(input, publicMaster, options).bytes;
            },
            {
                onEntry: (file) => {
                    cacheEntry = file;
                },
            },
        );
        if (beingMasters.has(address))
            await assertBeingRatio(bytes, rendered, master.file, {
                output: `site/Foundry output ${target}`,
                cacheEntry,
            });
        const file = path.join(outDir, ...target.split("/"));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, rendered);
        files.set(address, file);
    }
    return files;
}
