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
 * **The fonts release a package pins.** The `fonts` entry of the configuration
 * names the release zip of the HeroicLands fonts by its HTTPS URL and SHA-256.
 * `package-build deps fetch` downloads the zip through the shared download
 * cache, which refuses bytes whose SHA-256 is not the pinned one, and extracts
 * it under `paths.metadataCache`, in a directory named for the digest. The
 * `mirrors` of the entry are further URLs of the same zip: the fetch tries
 * `url` and then each mirror in order, and takes the first download whose
 * SHA-256 is the pinned one, so a mirror can serve only the pinned bytes. A
 * second fetch of the same pin downloads nothing, and changing the pin is a
 * different directory rather than an overwrite.
 *
 * Builds read the extracted directory only and never reach the network. A pin
 * that has not been fetched is an error located at the `fonts` entry, naming
 * the command that fills the cache.
 *
 * The extracted directory has the layout of a fonts package root: `fonts.json`
 * at its top, the font files under `fonts/`, and `fonts.css`, `LICENSE`,
 * `README.md` and `charts/` beside them.
 *
 * @module
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { configSourcePath, locateConfigError } from "./pack-config.mjs";
import { isPathToken } from "./path-token.mjs";

/** The configuration key that pins the fonts. */
export const FONTS_FIELD = "fonts";

/** The members a fonts zip must hold at its top level. */
export const FONTS_ZIP_MEMBERS = Object.freeze(["fonts.json"]);

/** The largest fonts zip a fetch accepts, in bytes. */
export const MAX_FONTS_ZIP_BYTES = 256 * 1024 * 1024;

/** The marker a complete extraction carries, written last. */
const STAMP = ".complete";

/**
 * The pinned fonts zip of a configuration.
 *
 * @typedef {object} FontsPin
 * @property {string} url - The HTTPS URL of the release zip.
 * @property {string} sha256 - Its lowercase SHA-256.
 * @property {readonly string[]} [mirrors] - Further HTTPS URLs of the same
 *   zip, tried in order after `url`.
 */

/**
 * The file name a pin's URL ends in.
 *
 * @param {FontsPin} pin - The pin.
 * @returns {string} The last segment of the URL's path.
 */
export function pinnedFontsName(pin) {
    return path.posix.basename(new URL(pin.url).pathname);
}

/**
 * The version a pin names: the `<version>` of a zip named
 * `fonts-<version>.zip`, or the first twelve digits of its SHA-256 when the
 * name has no such version. The value is one plain path token, because the site
 * serves the fonts under a directory named for it.
 *
 * @param {FontsPin} pin - The pin.
 * @returns {string} The version.
 */
export function pinnedFontsVersion(pin) {
    const match = /^fonts-(.+)\.zip$/u.exec(pinnedFontsName(pin));
    return match && isPathToken(match[1]) ? match[1] : pin.sha256.slice(0, 12);
}

/**
 * Where a configuration's pinned fonts are extracted: keyed by the digest, so
 * changing the pin is a different directory.
 *
 * @param {{paths: {metadataCache: string}, fonts: FontsPin}} config - The
 *   resolved build configuration, with a `fonts` pin.
 * @returns {string} The directory, whether or not it exists.
 */
export function pinnedFontsDir(config) {
    return path.join(config.paths.metadataCache, ".fonts", config.fonts.sha256);
}

/**
 * An error located at the `fonts` entry of the configuration file.
 *
 * @param {object} config - The resolved build configuration.
 * @param {string} message - What is wrong, and the remedy.
 * @returns {Error} The error, located when the configuration has a file.
 */
export function fontsPinError(config, message) {
    return locateConfigError(
        Object.assign(new Error(`${FONTS_FIELD}: ${message}`), { field: FONTS_FIELD }),
        configSourcePath(config),
    );
}

/**
 * The URL a message may show: its origin and path, without the query or
 * fragment that can carry signed credentials.
 *
 * @param {string} url - A pinned URL.
 * @returns {string} The URL without its query or fragment.
 */
function displayedUrl(url) {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
}

/**
 * Download the pinned zip from the first source that serves the pinned bytes.
 *
 * The download cache is keyed by the digest, so bytes already cached are
 * returned for the first source without a request to any URL.
 *
 * @param {object} config - The resolved build configuration, with a `fonts`
 *   pin.
 * @param {{fetch?: typeof globalThis.fetch, cacheDir?: string}} options - The
 *   fetch implementation and the shared download cache directory.
 * @returns {Promise<{file: string, url: string}>} The verified cached file
 *   and the URL that supplied it.
 * @throws {Error} Located at the `fonts` entry, when every source fails. A pin
 *   with no mirrors reports the one failure; a pin with mirrors names every
 *   URL tried and why each failed, in order.
 */
async function downloadFromSources(config, { fetch, cacheDir }) {
    const pin = config.fonts;
    const { downloadCached } = await import("./download-cache.mjs");
    const { retryMetadata } = await import("./foreign-catalog.mjs");
    const sources = [pin.url, ...(pin.mirrors ?? [])];
    const failures = [];
    for (const url of sources) {
        try {
            const file = await retryMetadata((signal) =>
                downloadCached(url, pin.sha256, {
                    fetch,
                    cacheDir,
                    signal,
                    maxBytes: MAX_FONTS_ZIP_BYTES,
                }),
            );
            return { file, url };
        } catch (cause) {
            failures.push({ url, message: cause.message });
        }
    }
    if (failures.length === 1) throw fontsPinError(config, failures[0].message);
    const tried = failures.map(({ url, message }, index) => {
        const shown = displayedUrl(url);
        return `${index + 1}. ${shown}: ${message.replace(`: ${shown}`, "")}`;
    });
    throw fontsPinError(
        config,
        `none of the ${failures.length} sources supplied the fonts zip. ${tried.join("; ")}`,
    );
}

/**
 * Whether a directory holds a complete extraction of the zip with this digest.
 *
 * @param {string} dir - The extraction directory.
 * @param {string} sha256 - The pinned digest.
 * @returns {boolean} True when the extraction finished and every required
 *   member is a file.
 */
function isExtracted(dir, sha256) {
    try {
        const marker = JSON.parse(fs.readFileSync(path.join(dir, STAMP), "utf8"));
        return (
            marker?.sha256 === sha256 &&
            FONTS_ZIP_MEMBERS.every((member) => fs.statSync(path.join(dir, member)).isFile())
        );
    } catch {
        return false;
    }
}

/**
 * The directory the pinned fonts were extracted to.
 *
 * Reads the cache only, as the picture-package indexes are read.
 *
 * @param {object} config - The resolved build configuration, with a `fonts`
 *   pin.
 * @returns {string} The extracted directory, laid out as a fonts package root.
 * @throws {Error} Located at the `fonts` entry, when the pin has not been
 *   fetched.
 */
export function cachedPinnedFontsDir(config) {
    const dir = pinnedFontsDir(config);
    if (!isExtracted(dir, config.fonts.sha256))
        throw fontsPinError(
            config,
            `the fonts zip pinned at ${config.fonts.url} has not been fetched. ` +
                "Run `package-build deps fetch` first.",
        );
    return dir;
}

/**
 * Fetch and extract the fonts zip the configuration pins.
 *
 * An extraction already complete for the pinned digest is kept and nothing is
 * downloaded. Otherwise the zip is downloaded through the shared download
 * cache from `url` or, when that fails, from each mirror in turn, verified
 * against the pin, and extracted into a temporary directory
 * that takes the extraction directory's name only once every required member
 * is present. Every failure is located at the `fonts` entry: an unreachable
 * URL, bytes whose SHA-256 is not the pinned one, a file that is not a zip, an
 * entry whose path leaves the extraction directory, or a missing member.
 *
 * @param {object} config - The resolved build configuration.
 * @param {{fetch?: typeof globalThis.fetch, cacheDir?: string}} [options] -
 *   The fetch implementation and the shared download cache directory.
 * @returns {Promise<boolean>} Whether the configuration pins fonts.
 */
export async function fetchPinnedFonts(config, { fetch, cacheDir } = {}) {
    const pin = config?.fonts;
    if (!pin) return false;
    const dir = pinnedFontsDir(config);
    if (isExtracted(dir, pin.sha256)) return true;
    // Loaded here, so reading the cache loads neither the downloader nor the
    // zip reader.
    const { writeZipEntries } = await import("./foreign-catalog.mjs");
    const { unzipSync } = await import("fflate");
    const { file: downloaded, url: source } = await downloadFromSources(config, {
        fetch,
        cacheDir,
    });
    const refuse = (problem) =>
        fontsPinError(config, `the fonts zip pinned at ${pin.url} ${problem}`);
    const parent = path.dirname(dir);
    fs.mkdirSync(parent, { recursive: true });
    const temporary = fs.mkdtempSync(path.join(parent, ".fetch-"));
    try {
        const bytes = fs.readFileSync(downloaded);
        if (createHash("sha256").update(bytes).digest("hex") !== pin.sha256)
            throw refuse("failed verification after download");
        let entries;
        try {
            entries = unzipSync(new Uint8Array(bytes));
        } catch (cause) {
            throw refuse(`is not a readable zip: ${cause.message}`);
        }
        try {
            writeZipEntries(entries, temporary);
        } catch (cause) {
            throw refuse(`cannot be extracted: ${cause.message}`);
        }
        for (const member of FONTS_ZIP_MEMBERS) {
            const file = path.join(temporary, member);
            if (!fs.existsSync(file) || !fs.statSync(file).isFile())
                throw refuse(`holds no \`${member}\` at its top level`);
        }
        fs.writeFileSync(
            path.join(temporary, STAMP),
            JSON.stringify({ url: source, sha256: pin.sha256 }),
        );
        fs.rmSync(dir, { recursive: true, force: true });
        try {
            fs.renameSync(temporary, dir);
        } catch (cause) {
            // Another fetch of the same pin finished first.
            if (!isExtracted(dir, pin.sha256)) throw cause;
        }
    } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
    }
    return true;
}
