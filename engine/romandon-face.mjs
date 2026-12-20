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
 * **The face Rómandon text is set in.** The `romandon` section of the
 * configuration names a family; the face is applied when the consumer's
 * fonts register that family under `textFaces` in their `fonts.json`. Then the
 * site and the Foundry module carry its files and a `.rmn` rule in the staged
 * fonts stylesheet, and the book's `book-romandon`
 * hook sets the family, each at the size factor the section states against
 * that target's body face.
 *
 * The default face is optional: where the package's fonts do not register it,
 * no face is applied and `rmn` runs stay in the body face. Any other face the
 * section names is refused with `config.romandon-face-unregistered` unless the
 * package's fonts register it. The fonts are the zip pinned under `fonts`, or
 * else an installed `@heroiclands/fonts` (see {@link module:engine/script-fonts}).
 *
 * @module
 */

import path from "node:path";

import { DEFAULT_ROMANDON_FACE } from "../content-config.mjs";
import { romandonSizeFactor } from "./romandon.mjs";
import { FONTS_MANIFEST, FONTS_PACKAGE, resolveScriptFonts } from "./script-fonts.mjs";

/** The rule a face the package's fonts do not register is refused with. */
export const ROMANDON_FACE_RULE = "config.romandon-face-unregistered";

/**
 * The body face of the site theme, which `--font-body` in its stylesheet names
 * first; the site's `.rmn` rule takes the size factor stated for it.
 *
 * @type {string}
 */
export const SITE_BODY_FAMILY = "Lora";

/**
 * One style of a text face, as `fonts.json` lists it.
 *
 * @typedef {object} TextFaceStyle
 * @property {number} weight - Its CSS weight.
 * @property {string} style - `normal` or `italic`.
 * @property {Record<string, string>} files - Its font files by format, relative
 *   to the fonts package's root.
 */

/**
 * One entry of `textFaces` in `fonts.json`.
 *
 * @typedef {object} TextFace
 * @property {string} family - The CSS and Typst font family.
 * @property {string} licence - Its licence file, relative to the package root.
 * @property {TextFaceStyle[]} styles - Every style it ships.
 */

/**
 * The part of a resolved configuration the face reads.
 *
 * @typedef {object} FaceConfig
 * @property {string} [rootDir] - The consuming package's root.
 * @property {{face: string, sizes: Readonly<Record<string, number>>}} [romandon] -
 *   The resolved `romandon` section; without it no face is applied.
 */

/** A family name as fonts compare: case and surrounding space do not matter. */
const familyKey = (family) =>
    String(family ?? "")
        .trim()
        .toLowerCase();

/**
 * The text face the package's fonts register under a family.
 *
 * @param {import("./script-fonts.mjs").ScriptFonts|undefined} installed - The
 *   fonts package.
 * @param {string} family - The family asked for.
 * @returns {TextFace|undefined} The registered entry, or `undefined` when the
 *   package, its manifest or the entry is absent.
 */
export function registeredTextFace(installed, family) {
    const faces = installed?.manifest?.textFaces;
    if (!Array.isArray(faces)) return undefined;
    const key = familyKey(family);
    return faces.find((face) => familyKey(face?.family) === key && Array.isArray(face.styles));
}

/**
 * The face this package's Rómandon text is set in, when it can be applied.
 *
 * @param {FaceConfig} config - The resolved configuration.
 * @param {import("./script-fonts.mjs").ScriptFonts} [installed] - The fonts
 *   package, already resolved; resolved from `config.rootDir` when omitted.
 * @returns {TextFace|undefined} The registered face, or `undefined` without a
 *   `romandon` section, a root, fonts or a registration.
 */
export function romandonFace(config, installed) {
    if (!config?.romandon || !config.rootDir) return undefined;
    const fonts = installed ?? resolveScriptFonts(config.rootDir, config);
    return registeredTextFace(fonts, config.romandon.face);
}

/**
 * The refusal of a named face the package's fonts do not register.
 *
 * Nothing is refused without a `romandon` section or a root, or for the
 * default face, which is applied only where it is registered.
 *
 * @param {FaceConfig} config - The resolved configuration.
 * @param {import("./script-fonts.mjs").ScriptFonts} [installed] - The fonts
 *   package, already resolved; resolved from `config.rootDir` when omitted.
 * @returns {{rule: string, file: string, severity: "error", message: string}[]}
 *   The one refusal, or none.
 */
export function romandonFaceFindings(config, installed) {
    if (!config?.romandon || !config.rootDir) return [];
    const { face } = config.romandon;
    if (familyKey(face) === familyKey(DEFAULT_ROMANDON_FACE)) return [];
    const fonts = installed ?? resolveScriptFonts(config.rootDir, config);
    if (!fonts) {
        return [
            {
                rule: ROMANDON_FACE_RULE,
                file: path.join(config.rootDir, "package.json"),
                severity: /** @type {const} */ ("error"),
                message:
                    `\`romandon.face\` names \`${face}\`, and the package pins no fonts under ` +
                    `\`fonts\` and installs no ${FONTS_PACKAGE} to register it; pin the fonts ` +
                    "release zip under `fonts`, or name a face it registers",
            },
        ];
    }
    if (registeredTextFace(fonts, face)) return [];
    const registered = (fonts.manifest?.textFaces ?? [])
        .map((entry) => entry?.family)
        .filter((family) => typeof family === "string");
    return [
        {
            rule: ROMANDON_FACE_RULE,
            file: path.join(fonts.root, FONTS_MANIFEST),
            severity: /** @type {const} */ ("error"),
            message:
                `\`romandon.face\` names \`${face}\`, which ${fonts.source} ` +
                `does not register as a text face (it registers ` +
                `${registered.length ? registered.map((family) => `\`${family}\``).join(", ") : "none"})`,
        },
    ];
}

/**
 * The files a target receives for a face, relative to the fonts package's
 * root: its licence and each style's file in every format the target uses.
 *
 * @param {TextFace} face - The registered face.
 * @param {string[]} formats - The font formats the target uses: `woff2`, `ttf`.
 * @returns {string[]} The files, licence first.
 */
export function romandonFaceFiles(face, formats) {
    const fonts = face.styles.flatMap((style) =>
        formats.map((format) => style.files?.[format]).filter((file) => typeof file === "string"),
    );
    return [...(typeof face.licence === "string" ? [face.licence] : []), ...fonts];
}

/** A CSS string's text, quoted. */
const cssString = (value) => `"${String(value).replace(/["\\]/g, "\\$&")}"`;

/**
 * The `.rmn` rule a stylesheet sets Rómandon text with: the face, the body
 * face after it for anything the face does not draw, the size factor, and a
 * line height of 1, so a run never raises its line. The weight and the style
 * are the surrounding text's, so a run inside bold text is set in the face's
 * bold.
 *
 * @param {string} family - The face's family.
 * @param {number} factor - The size factor; a factor of 1 states no size.
 * @returns {string} The rule, with a trailing newline.
 */
export function romandonStylesheet(family, factor) {
    const lines = [
        ".rmn {",
        `    font-family: ${cssString(family)}, var(--font-body, serif);`,
        ...(factor === 1 ? [] : [`    font-size: ${factor}em;`]),
        "    line-height: 1;",
        "}",
    ];
    return `${lines.join("\n")}\n`;
}

/**
 * The `.rmn` rule a target's staged fonts stylesheet ends with.
 *
 * The site's body face is {@link SITE_BODY_FAMILY}. A Foundry journal is set
 * in the world's own body face, which is not the package's to know, so the
 * Foundry rule takes a factor of 1.
 *
 * @param {FaceConfig} config - The resolved configuration.
 * @param {"site"|"foundry"} target - The target the stylesheet is staged for.
 * @param {import("./script-fonts.mjs").ScriptFonts} [installed] - The fonts
 *   package, already resolved.
 * @returns {string} The rule, or `""` when no face is applied.
 */
export function romandonTargetStylesheet(config, target, installed) {
    const face = romandonFace(config, installed);
    if (!face || !config.romandon) return "";
    const body = target === "site" ? SITE_BODY_FAMILY : undefined;
    return romandonStylesheet(face.family, romandonSizeFactor(config.romandon, body));
}

/**
 * The face a book sets its Rómandon text in, for {@link module:engine/pdf-render.renderBook}.
 *
 * @param {FaceConfig} config - The resolved configuration.
 * @returns {{family: string, sizes: Readonly<Record<string, number>>}|undefined}
 *   The registered family and the section's sizes, or `undefined` when no face
 *   is applied.
 */
export function bookRomandonFace(config) {
    const face = romandonFace(config);
    return face && config.romandon ?
            { family: face.family, sizes: config.romandon.sizes }
        :   undefined;
}
