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
 * **The faces a consumer uses.** The HeroicLands fonts own the facts about
 * their faces in their `fonts.json`: family, class, direction, features and
 * the code points each one draws. This module reads them for the **consuming
 * package**.
 *
 * The fonts come from one of two places. A package that pins the fonts
 * release zip under `fonts` reads the directory `package-build deps fetch`
 * extracted it to (see {@link module:engine/fonts-pin}). A package with no pin
 * reads an installed `@heroiclands/fonts`, resolved from the consumer's root:
 * package-build declares no runtime dependency on it, so the consumer adds it
 * as a devDependency of its own. Resolving from this module's own location
 * would find whatever happens to sit above package-build's install, or
 * nothing. The pin wins when both are present.
 *
 * @module
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { cachedPinnedFontsDir, pinnedFontsName, pinnedFontsVersion } from "./fonts-pin.mjs";

/** The npm name of the fonts package. */
export const FONTS_PACKAGE = "@heroiclands/fonts";

/** The manifest the fonts publish at their root. */
export const FONTS_MANIFEST = "fonts.json";

/**
 * The end of a message about a face the package cannot use because it has no
 * fonts.
 */
export const FONTS_ABSENT =
    "which this package neither pins under `fonts` nor installs as " + FONTS_PACKAGE;

/**
 * One code point a face draws, as `fonts.json` lists it.
 *
 * @typedef {object} FaceCodepoint
 * @property {string} codepoint - `U+` and the hexadecimal code point.
 * @property {string} glyph - The glyph's name in the face.
 * @property {string} [code] - The font's case-sensitive glyph code.
 * @property {string} kind - What it is: `letter`, `numeral`, `mark` and so on.
 */

/**
 * One entry of `fonts.json`.
 *
 * @typedef {object} FontEntry
 * @property {string} [name] - Its unique key; `family` when absent.
 * @property {string} family - The CSS and Typst font family.
 * @property {string} class - The class that sets text in it, `hl-<slug>`.
 * @property {Record<string, string>} files - Its font files, by format.
 * @property {string} direction - `ltr` or `rtl`.
 * @property {string[]} features - OpenType features it turns on.
 * @property {number} [lineHeight] - Unitless baseline spacing relative to the font size.
 * @property {FaceCodepoint[]} [codepoints] - Every code point it draws.
 */

/**
 * A face as a run reads it.
 *
 * @typedef {object} Face
 * @property {string} slug - What `font=` names it by: its class without `hl-`.
 * @property {string} family - The CSS and Typst font family.
 * @property {string} class - The class that sets text in it.
 * @property {string} direction - `ltr` or `rtl`.
 * @property {string[]} features - OpenType features it turns on.
 * @property {number} [lineHeight] - Unitless baseline spacing relative to the font size.
 * @property {ReadonlySet<number>} draws - Every code point it draws.
 * @property {string|undefined} file - The absolute path of its TrueType file,
 *   which the book draws a `scroll` fence's outlines from; `undefined` when the
 *   manifest lists none.
 */

/**
 * The fonts, as a consumer sees them.
 *
 * @typedef {object} ScriptFonts
 * @property {string} root - The fonts' directory: the extracted pinned zip, or
 *   the installed package's directory.
 * @property {string} version - The pinned zip's version (see
 *   {@link module:engine/fonts-pin.pinnedFontsVersion}), or the installed
 *   package's `package.json` version.
 * @property {string} source - Where the fonts come from, as a message names
 *   them: `the fonts zip <name> pinned under \`fonts\``, or
 *   `@heroiclands/fonts <version>`.
 * @property {{families: FontEntry[]}|undefined} manifest - Its `fonts.json`,
 *   `undefined` when the installed version ships none.
 * @property {Map<string, Face>} faces - Each face by its slug, in manifest
 *   order; empty without a manifest.
 */

/**
 * The slug `font=` names a face by: its class without the `hl-` prefix.
 *
 * @param {FontEntry} entry - A `fonts.json` entry.
 * @returns {string|undefined} The slug, or `undefined` for an entry with no class.
 */
export function faceSlug(entry) {
    const name = typeof entry?.class === "string" ? entry.class : "";
    return name ? name.replace(/^hl-/, "") : undefined;
}

/**
 * The code point a `U+XXXX` string names.
 *
 * @param {unknown} value - The listed code point.
 * @returns {number|undefined} The code point, or `undefined` when it names none.
 */
function codepointOf(value) {
    const match = /^U\+([0-9A-Fa-f]{4,6})$/.exec(String(value ?? ""));
    return match ? Number.parseInt(match[1], 16) : undefined;
}

/**
 * Where the consumer's fonts are: the extracted pinned zip when the
 * configuration pins one, otherwise the installed package.
 *
 * @param {string} rootDir - The consuming package's root.
 * @param {{fonts?: {url: string, sha256: string}|null}} [config] - The
 *   resolved build configuration.
 * @returns {{root: string, version: string, source: string}|undefined} The
 *   fonts' directory, version and name, or `undefined` with neither a pin nor
 *   an install.
 * @throws {Error} Located at the `fonts` entry, when the pin has not been
 *   fetched.
 */
function locateScriptFonts(rootDir, config) {
    if (config?.fonts) {
        return {
            root: cachedPinnedFontsDir(config),
            version: pinnedFontsVersion(config.fonts),
            source: `the fonts zip ${pinnedFontsName(config.fonts)} pinned under \`fonts\``,
        };
    }
    const require = createRequire(path.join(rootDir, "package.json"));
    let packageJson;
    try {
        packageJson = require.resolve(`${FONTS_PACKAGE}/package.json`);
    } catch (err) {
        if (/** @type {{code?: string}} */ (err)?.code === "MODULE_NOT_FOUND") return undefined;
        throw err;
    }
    const { version } = JSON.parse(fs.readFileSync(packageJson, "utf8"));
    return { root: path.dirname(packageJson), version, source: `${FONTS_PACKAGE} ${version}` };
}

/**
 * The fonts the consumer at `rootDir` uses: the zip its configuration pins
 * under `fonts`, or else the `@heroiclands/fonts` it installed.
 *
 * @param {string} rootDir - The consuming package's root, holding its
 *   `package.json`.
 * @param {{fonts?: {url: string, sha256: string}|null}} [config] - The
 *   resolved build configuration, whose `fonts` pin is read when present.
 * @returns {ScriptFonts|undefined} The fonts, or `undefined` when the consumer
 *   neither pins nor installs them.
 * @throws {Error} Located at the `fonts` entry, when the pin has not been
 *   fetched; or when `fonts.json` is not readable JSON, or holds no `families`
 *   list.
 */
export function resolveScriptFonts(rootDir, config) {
    const located = locateScriptFonts(rootDir, config);
    if (!located) return undefined;
    const { root, version, source } = located;

    const manifestFile = path.join(root, FONTS_MANIFEST);
    let manifest;
    if (fs.existsSync(manifestFile)) {
        try {
            manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
        } catch (err) {
            throw new Error(
                `${manifestFile}: error: ${source} ships a ` +
                    `${FONTS_MANIFEST} that is not readable JSON: ${/** @type {Error} */ (err).message}`,
                { cause: err },
            );
        }
        if (!Array.isArray(manifest?.families)) {
            throw new Error(
                `${manifestFile}: error: ${source} ships a ` +
                    `${FONTS_MANIFEST} with no \`families\` list`,
            );
        }
    }

    const faces = new Map();
    for (const entry of manifest?.families ?? []) {
        if (
            entry.lineHeight !== undefined &&
            (typeof entry.lineHeight !== "number" ||
                !Number.isFinite(entry.lineHeight) ||
                entry.lineHeight <= 0)
        )
            throw new Error(
                `${manifestFile}: error: ${source}: ${entry.class ?? entry.family ?? "font"} lineHeight must be a positive finite number`,
            );
        const slug = faceSlug(entry);
        if (!slug || faces.has(slug)) continue;
        const draws = new Set();
        for (const listed of entry.codepoints ?? []) {
            const point = codepointOf(listed?.codepoint);
            if (point !== undefined) draws.add(point);
        }
        faces.set(
            slug,
            Object.freeze({
                slug,
                family: entry.family,
                class: entry.class,
                direction: entry.direction === "rtl" ? "rtl" : "ltr",
                features: Object.freeze([...(entry.features ?? [])]),
                ...(entry.lineHeight === undefined ? {} : { lineHeight: entry.lineHeight }),
                draws,
                file:
                    typeof entry.files?.ttf === "string" ?
                        path.join(root, entry.files.ttf)
                    :   undefined,
            }),
        );
    }

    return { root, version, source, manifest, faces };
}
