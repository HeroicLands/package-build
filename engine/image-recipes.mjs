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
 * **Image recipes**: the files a consuming package holds to say how the build
 * derives one of its images.
 *
 * A recipe is one YAML or JSON mapping. Its `kind` is one of two:
 *
 * - `composed`: a master image, an optional crop, a resize, text set in a
 *   font through an encoding with an optional ink texture, and seals;
 * - `drawn`: a script the build runs, with declared inputs and fonts, that
 *   writes the image.
 *
 * Either way the recipe names the image it makes by a
 * `<package>-none-image-<shortcode>` address, and the build renders it once
 * for each image profile. The schema is documented in
 * `docs/reference/image-recipes.md`.
 *
 * Validation reports findings and never throws, so one pass names every
 * problem in every recipe.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { isAddressSegment } from "./address-charset.mjs";
import { readCanonicalKey } from "./address.mjs";
import { parseMasterReference } from "./art-master-identity.mjs";
import { IMAGE_PROFILE_NAMES } from "./image-profiles.mjs";
import { MAX_LONG_EDGE, MIN_LONG_EDGE } from "./image-sizes.mjs";

/** The extensions a recipe file may have. */
const RECIPE_EXTENSIONS = new Set([".yaml", ".yml", ".json"]);

/** The interpreters a drawn recipe may name, and the command each runs. */
export const SCRIPT_INTERPRETERS = Object.freeze({ python3: "python3", node: "node" });

/** The output formats a recipe may name. */
export const RECIPE_FORMATS = Object.freeze(["webp", "png"]);

/** The blend modes a text layer may name. */
export const TEXT_BLENDS = Object.freeze(["over", "multiply"]);

/** The shapes a seal may have. */
export const SEAL_SHAPES = Object.freeze(["square", "round", "oval", "cartouche"]);

/** The ways a seal's glyphs are cut: reversed out of the paste, or raised in it. */
export const SEAL_CUTS = Object.freeze(["intaglio", "relief"]);

/** How a text layer spaces the glyphs of a line: by a fixed step, or by advance width. */
export const TEXT_SPACINGS = Object.freeze(["step", "advance"]);

/** How a text layer centres a glyph in its cell: by the face's metrics, or by its ink box. */
export const TEXT_CENTERINGS = Object.freeze(["metrics", "ink"]);

/** The largest rotation a glyph jitter takes, in degrees. */
export const MAX_JITTER_ROTATION = 45;

/** The largest seed a texture or a seal takes: an unsigned 32-bit integer. */
export const MAX_SEED = 0xffffffff;

/** The default `quality` of a `webp` output. */
export const DEFAULT_QUALITY = 85;

const COMMON_KEYS = ["kind", "address", "format", "quality", "profiles", "size", "longEdge"];
const COMPOSED_KEYS = [...COMMON_KEYS, "master", "crop", "text", "seals"];
const DRAWN_KEYS = [...COMMON_KEYS, "script", "requirements", "inputs", "fonts"];
const SCRIPT_KEYS = ["interpreter", "file", "args"];
const CROP_KEYS = ["left", "top", "width", "height"];
const SIZE_KEYS = ["width", "height"];
const TEXT_KEYS = [
    "font",
    "encoding",
    "lines",
    "direction",
    "progression",
    "x",
    "y",
    "size",
    "step",
    "pitch",
    "color",
    "opacity",
    "blend",
    "texture",
    "weight",
    "centering",
    "spacing",
    "span",
    "jitter",
    "chip",
    "warp",
];
const JITTER_KEYS = ["seed", "size", "rotation", "density", "offsetX", "offsetY", "blur", "gain"];
const CHIP_KEYS = ["seed", "depth", "wander", "soften", "edge", "bite", "biteGrain", "lip"];
const LIP_KEYS = ["color", "opacity", "offset"];
const WARP_KEYS = ["quad", "width", "height"];
const TEXTURE_KEYS = ["seed", "grain", "depth", "mottle", "mottleDepth"];
const SEAL_KEYS = [
    "font",
    "encoding",
    "text",
    "codes",
    "x",
    "y",
    "width",
    "height",
    "shape",
    "cut",
    "size",
    "color",
    "opacity",
    "wear",
    "seed",
];
const SEAL_REQUIRED = ["font", "x", "y", "width", "height", "size", "color"];
const TEXT_REQUIRED = ["font", "lines", "direction", "x", "y", "size", "pitch", "color"];

/** A name for an input or a font slug in a placeholder. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/u;

/** A placeholder in a script argument. */
const PLACEHOLDER = /\{([a-z]+)(?::([^{}]*))?\}/gu;

/** The placeholders that take no name. */
const PLAIN_PLACEHOLDERS = Object.freeze(["output", "width", "height", "profile", "resolution"]);

/**
 * One finding of the recipe checks.
 *
 * @typedef {object} RecipeFinding
 * @property {string} file - The recipe file, or the directory read.
 * @property {"error"} severity - Always `error`.
 * @property {string} rule - The `image-recipe.*` rule code.
 * @property {string} message - What is wrong, with the recipe's address when known.
 * @property {string} [address] - The recipe's address, when it has one.
 */

/**
 * One line of text in a layer: encoded text, or explicit code points.
 *
 * @typedef {{text: string}|{codes: number[]}} RecipeLine
 */

/**
 * One text layer of a composed recipe.
 *
 * @typedef {object} TextLayer
 * @property {string} font - The face's slug in the pinned fonts.
 * @property {string} encoding - An encoding document's address, or `default`.
 * @property {RecipeLine[]} lines - The lines, each one a column or a row.
 * @property {"vertical"|"horizontal"} direction - Whether a line runs down a
 *   column or along a row.
 * @property {"rtl"|"ltr"} progression - For vertical lines, the way columns
 *   follow one another.
 * @property {number} x - Design pixels.
 * @property {number} y - Design pixels.
 * @property {number} size - The em size in design pixels.
 * @property {number} step - The distance from one cell of a line to the next.
 * @property {number} pitch - The distance from one line to the next.
 * @property {string} color - `#rrggbb`.
 * @property {number} opacity - From above 0 to 1.
 * @property {"over"|"multiply"} blend - How the text meets the picture.
 * @property {InkTexture} [texture] - How the ink takes on the paper.
 * @property {number} weight - How far each stroke grows on every side, in
 *   design pixels; 0 leaves the face's own weight.
 * @property {"metrics"|"ink"} centering - Whether a glyph is centred in its
 *   cell by the face's metrics or by its ink box.
 * @property {"step"|"advance"} spacing - Whether the cells of a line are
 *   `step` apart, or each is as wide as its glyph's advance and the line is
 *   spread to `span`.
 * @property {number} [span] - With `advance` spacing, the length of a line in
 *   design pixels.
 * @property {GlyphJitter} [jitter] - Seeded variation in each glyph.
 * @property {Carving} [chip] - Carved-letter wear.
 * @property {Warp} [warp] - A perspective warp onto a quadrilateral.
 */

/**
 * Seeded variation in each glyph of a text layer. Every amplitude is a
 * greatest deviation: a glyph's draw lies between minus and plus that
 * amplitude.
 *
 * @typedef {object} GlyphJitter
 * @property {number} seed - An integer from 0 to 4294967295 that fixes the draws.
 * @property {number} size - From 0 to 1: the fraction a glyph's size may vary by.
 * @property {number} rotation - Degrees a glyph may turn, up to 45.
 * @property {[number, number]} density - The least and greatest ink opacity
 *   of a glyph, each above 0 and at most 1.
 * @property {number} offsetX - Design pixels a glyph may move sideways.
 * @property {number} offsetY - Design pixels a glyph may move down or up.
 * @property {number} blur - The brush blur's sigma in design pixels; 0 for none.
 * @property {number} gain - The factor the blurred ink's opacity is multiplied
 *   by, clamped to full opacity; 1 for none.
 */

/**
 * Carved-letter wear on a text layer.
 *
 * @typedef {object} Carving
 * @property {number} seed - An integer from 0 to 4294967295 that fixes the noise.
 * @property {number} depth - From 0 to 1: how far the coarse noise may eat
 *   into the edge of a letter.
 * @property {number} wander - The coarse noise's blur in design pixels: the
 *   size of a chip.
 * @property {number} soften - The blur, in design pixels, that softens a
 *   letter before the noise cuts it.
 * @property {number} edge - The blur, in design pixels, that smooths a chipped edge.
 * @property {[number, number]} bite - The least and greatest fraction of ink
 *   the fine noise leaves, from 0 to 1.
 * @property {number} biteGrain - The fine noise's blur in design pixels.
 * @property {{color: string, opacity: number, offset: number}} [lip] - A light
 *   lip below the letters: its colour, its greatest opacity and the distance
 *   below the cut in design pixels.
 */

/**
 * A perspective warp: the layer is laid out in a straight rectangle and
 * mapped onto a quadrilateral of the picture.
 *
 * @typedef {object} Warp
 * @property {number[][]} quad - The corners in design pixels: upper left,
 *   lower left, lower right, upper right.
 * @property {number} width - The straight rectangle's width in design pixels.
 * @property {number} height - The straight rectangle's height in design pixels.
 */

/**
 * How ink takes on the paper: seeded noise that lowers the ink's opacity. A
 * fine field of blurred noise gives the grain and a coarse one gives the
 * mottling. Each field lowers the opacity by up to its depth.
 *
 * @typedef {object} InkTexture
 * @property {number} seed - An integer from 0 to 4294967295 that fixes the noise.
 * @property {number} grain - The fine field's blur, in design pixels.
 * @property {number} depth - From 0 to 1: how far the grain lowers the opacity.
 * @property {number} mottle - The coarse field's blur, in design pixels.
 * @property {number} mottleDepth - From 0 to 1: how far the mottling lowers the opacity.
 */

/**
 * One seal of a composed recipe: a stamped shape with glyphs cut in it.
 *
 * @typedef {object} Seal
 * @property {string} font - The face's slug in the pinned fonts.
 * @property {string} encoding - An encoding document's address, or `default`.
 * @property {RecipeLine} line - The glyphs, set in one column down the seal.
 * @property {number} x - The seal's centre, in design pixels.
 * @property {number} y - The seal's centre, in design pixels.
 * @property {number} width - The seal's width in design pixels.
 * @property {number} height - The seal's height in design pixels.
 * @property {"square"|"round"|"oval"|"cartouche"} shape - The seal's outline.
 * @property {"intaglio"|"relief"} cut - Whether the glyphs are reversed out of
 *   the paste or raised in it.
 * @property {number} size - The glyphs' em size in design pixels.
 * @property {string} color - The paste colour, `#rrggbb`.
 * @property {number} opacity - The paste's greatest opacity, above 0 and at most 1.
 * @property {number} wear - From 0 to 1: how far the edges break up.
 * @property {number} seed - An integer from 0 to 4294967295 that fixes the wear
 *   and the paste's mottling.
 */

/**
 * A validated recipe.
 *
 * @typedef {object} ImageRecipe
 * @property {string} file - The recipe file.
 * @property {"composed"|"drawn"} kind - The recipe's kind.
 * @property {string} address - The image's address.
 * @property {string} name - The address's shortcode, which names the output file.
 * @property {"webp"|"png"} format - The output format.
 * @property {number} quality - The `webp` quality.
 * @property {readonly string[]} profiles - The profiles the recipe renders for.
 * @property {{width: number, height: number}} size - The design size: the
 *   coordinate space of the layout, and the aspect of every render.
 * @property {{path: string, sha256: string, reference: string}} [master] - A
 *   composed recipe's master.
 * @property {{left: number, top: number, width: number, height: number}} [crop]
 *   - The box cut from the master, in master pixels.
 * @property {TextLayer[]} [text] - A composed recipe's text layers.
 * @property {Seal[]} [seals] - A composed recipe's seals, stamped after the text.
 * @property {{interpreter: string, file: string, args: string[]}} [script] - A
 *   drawn recipe's script, its file relative to the package root.
 * @property {string} [requirements] - The requirements file of exact pins a
 *   `python3` script runs with, relative to the package root.
 * @property {Record<string, string>} [inputs] - The files the script reads, by
 *   name, relative to the package root.
 * @property {string[]} [fonts] - The face slugs the script is given.
 */

/**
 * Whether a value is a plain mapping.
 *
 * @param {unknown} value - A value.
 * @returns {value is Record<string, unknown>} True for a non-array object.
 */
function isMapping(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Whether a path stays inside the package root.
 *
 * @param {unknown} value - A candidate path.
 * @returns {boolean} True for a non-empty relative path with no `..` segment.
 */
function isInsidePath(value) {
    if (typeof value !== "string" || value === "" || value.includes("\\")) return false;
    if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value)) return false;
    return path.posix
        .normalize(value)
        .split("/")
        .every((part) => part !== "..");
}

/**
 * Whether four corners form a convex quadrilateral that spans an area.
 *
 * @param {number[][]} corners - The corners in order around the shape.
 * @returns {boolean} True when every turn goes the same way.
 */
function isConvexQuad(corners) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
        const [ax, ay] = corners[i];
        const [bx, by] = corners[(i + 1) % 4];
        const [cx, cy] = corners[(i + 2) % 4];
        const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
        if (cross === 0) return false;
        if (sign === 0) sign = Math.sign(cross);
        else if (Math.sign(cross) !== sign) return false;
    }
    return true;
}

/**
 * Validate one recipe.
 *
 * @param {unknown} value - The parsed recipe.
 * @param {{file: string, contentPackage?: string, rootDir?: string}} context -
 *   The recipe's file; the building package, which the address must name; and
 *   the package root, against which a drawn recipe's files are checked for
 *   existence.
 * @returns {{recipe: ImageRecipe|null, findings: RecipeFinding[]}} The
 *   normalized recipe, `null` when any finding was raised, and the findings.
 */
export function validateImageRecipe(value, { file, contentPackage, rootDir }) {
    /** @type {RecipeFinding[]} */
    const findings = [];
    let address;
    const add = (rule, message) =>
        findings.push({
            file,
            severity: "error",
            rule,
            message: address ? `${address}: ${message}` : message,
            ...(address ? { address } : {}),
        });
    if (!isMapping(value)) {
        add("image-recipe.object-invalid", "a recipe is a mapping");
        return { recipe: null, findings };
    }
    const mapping = (input, label) => {
        if (isMapping(input)) return input;
        add("image-recipe.object-invalid", `\`${label}\` must be a mapping`);
        return undefined;
    };
    const keys = (input, allowed, label) => {
        for (const key of Object.keys(input))
            if (!allowed.includes(key))
                add(
                    "image-recipe.key-unknown",
                    `\`${label}${key}\` is not a recognized key (expected one of: ${allowed.join(", ")})`,
                );
    };
    const required = (input, names, label) => {
        let complete = true;
        for (const name of names)
            if (input[name] === undefined) {
                add("image-recipe.key-required", `\`${label}${name}\` is required`);
                complete = false;
            }
        return complete;
    };
    const invalid = (label, problem) =>
        add("image-recipe.value-invalid", `\`${label}\` ${problem}`);
    const integer = (input, label, minimum, maximum = Number.MAX_SAFE_INTEGER) => {
        if (!Number.isSafeInteger(input) || input < minimum || input > maximum) {
            invalid(
                label,
                `must be an integer from ${minimum}${maximum === Number.MAX_SAFE_INTEGER ? " up" : ` to ${maximum}`}`,
            );
            return undefined;
        }
        return input;
    };
    const finite = (input, label, { positive = false } = {}) => {
        if (typeof input !== "number" || !Number.isFinite(input) || (positive && input <= 0)) {
            invalid(label, `must be a${positive ? " positive" : ""} finite number`);
            return undefined;
        }
        return input;
    };
    const fraction = (input, label) => {
        if (typeof input !== "number" || !(input >= 0 && input <= 1)) {
            invalid(label, "must be a number from 0 to 1");
            return undefined;
        }
        return input;
    };
    const isCodeList = (input) =>
        Array.isArray(input) &&
        input.length > 0 &&
        input.every((code) => typeof code === "string" && /^[0-9A-Fa-f]{4,6}$/u.test(code));
    const codePoints = (input) => input.map((code) => Number.parseInt(code, 16));
    const dimensions = (input, label) => {
        const box = mapping(input, label);
        if (!box) return undefined;
        keys(box, SIZE_KEYS, `${label}.`);
        if (!required(box, SIZE_KEYS, `${label}.`)) return undefined;
        const width = integer(box.width, `${label}.width`, 1, MAX_LONG_EDGE);
        const height = integer(box.height, `${label}.height`, 1, MAX_LONG_EDGE);
        return width === undefined || height === undefined ? undefined : { width, height };
    };
    const insidePath = (input, label) => {
        if (!isInsidePath(input)) {
            add(
                "image-recipe.script-path-invalid",
                `\`${label}\` must be a path inside the package root, written with \`/\``,
            );
            return undefined;
        }
        if (rootDir && !fs.existsSync(path.resolve(rootDir, input))) {
            add("image-recipe.input-missing", `\`${label}\` names ${input}, which does not exist`);
            return undefined;
        }
        return input;
    };

    if (typeof value.address === "string") address = value.address;
    if (value.kind !== "composed" && value.kind !== "drawn") {
        if (value.kind === undefined)
            add("image-recipe.key-required", "`kind` is required: `composed` or `drawn`");
        else add("image-recipe.kind-unknown", "`kind` must be `composed` or `drawn`");
        return { recipe: null, findings };
    }
    const kind = value.kind;
    keys(value, kind === "composed" ? COMPOSED_KEYS : DRAWN_KEYS, "");
    required(
        value,
        kind === "composed" ? ["address", "size", "master"] : ["address", "size", "script"],
        "",
    );

    let name;
    if (value.address !== undefined) {
        const parsed = typeof value.address === "string" ? readCanonicalKey(value.address) : null;
        const complete =
            parsed &&
            Object.values(parsed).every(isAddressSegment) &&
            parsed.system === "none" &&
            parsed.type === "image" &&
            (contentPackage === undefined || parsed.package === contentPackage);
        if (complete) name = parsed.shortcode;
        else
            add(
                "image-recipe.address-invalid",
                `\`address\` must be a complete \`${contentPackage ?? "<package>"}-none-image-<shortcode>\` address`,
            );
    }

    const format = value.format ?? "webp";
    if (!RECIPE_FORMATS.includes(format))
        invalid("format", `must be one of: ${RECIPE_FORMATS.join(", ")}`);
    let quality = DEFAULT_QUALITY;
    if (value.quality !== undefined) {
        if (format !== "webp") invalid("quality", "applies only to a `webp` output");
        else quality = integer(value.quality, "quality", 1, 100) ?? DEFAULT_QUALITY;
    }
    let profiles = [...IMAGE_PROFILE_NAMES];
    if (value.profiles !== undefined) {
        const listed = value.profiles;
        if (
            !Array.isArray(listed) ||
            listed.length === 0 ||
            !listed.every((entry) => IMAGE_PROFILE_NAMES.includes(entry)) ||
            new Set(listed).size !== listed.length
        )
            invalid(
                "profiles",
                `must list each of ${IMAGE_PROFILE_NAMES.join(", ")} at most once, and at least one`,
            );
        else profiles = [...listed];
    }
    const size = value.size === undefined ? undefined : dimensions(value.size, "size");
    const longEdge =
        value.longEdge === undefined ?
            undefined
        :   integer(value.longEdge, "longEdge", MIN_LONG_EDGE, MAX_LONG_EDGE);

    /** @type {Record<string, any>} */
    const recipe = { file, kind, address: value.address, name, format, quality, profiles, size };
    if (longEdge !== undefined) recipe.longEdge = longEdge;

    if (kind === "composed") {
        if (value.master !== undefined) {
            const identity = parseMasterReference(value.master);
            if (identity)
                recipe.master = { ...identity, reference: /** @type {string} */ (value.master) };
            else
                add(
                    "image-recipe.master-reference-invalid",
                    "`master` must be `<path under assets/masters/>#sha256:<64 lowercase hex digits>`",
                );
        }
        if (value.crop !== undefined) {
            const box = mapping(value.crop, "crop");
            if (box) {
                keys(box, CROP_KEYS, "crop.");
                if (required(box, CROP_KEYS, "crop.")) {
                    const left = integer(box.left, "crop.left", 0);
                    const top = integer(box.top, "crop.top", 0);
                    const width = integer(box.width, "crop.width", 1);
                    const height = integer(box.height, "crop.height", 1);
                    if ([left, top, width, height].every((part) => part !== undefined))
                        recipe.crop = { left, top, width, height };
                }
            }
        }
        if (value.text !== undefined) {
            if (!Array.isArray(value.text)) invalid("text", "must be a list of text layers");
            else
                recipe.text = value.text
                    .map((layer, index) => validateTextLayer(layer, `text[${index}]`))
                    .filter((layer) => layer !== undefined);
        }
        if (value.seals !== undefined) {
            if (!Array.isArray(value.seals)) invalid("seals", "must be a list of seals");
            else
                recipe.seals = value.seals
                    .map((seal, index) => validateSeal(seal, `seals[${index}]`))
                    .filter((seal) => seal !== undefined);
        }
    } else {
        const script = value.script === undefined ? undefined : mapping(value.script, "script");
        const inputs = {};
        const fonts = [];
        if (value.inputs !== undefined) {
            const declared = mapping(value.inputs, "inputs");
            for (const [inputName, file_] of Object.entries(declared ?? {})) {
                if (!NAME.test(inputName)) {
                    invalid(
                        `inputs.${inputName}`,
                        "has a name that is not letters, digits, `_` and `-`",
                    );
                    continue;
                }
                const checked = insidePath(file_, `inputs.${inputName}`);
                if (checked !== undefined) inputs[inputName] = checked;
            }
        }
        if (value.fonts !== undefined) {
            if (
                !Array.isArray(value.fonts) ||
                !value.fonts.every((slug) => typeof slug === "string" && NAME.test(slug)) ||
                new Set(value.fonts).size !== value.fonts.length
            )
                invalid("fonts", "must list each face slug once");
            else fonts.push(...value.fonts);
        }
        if (script) {
            keys(script, SCRIPT_KEYS, "script.");
            if (required(script, ["interpreter", "file"], "script.")) {
                const interpreter = script.interpreter;
                const scriptFile = insidePath(script.file, "script.file");
                if (!Object.hasOwn(SCRIPT_INTERPRETERS, interpreter))
                    invalid(
                        "script.interpreter",
                        `must be one of: ${Object.keys(SCRIPT_INTERPRETERS).join(", ")}`,
                    );
                let args = [];
                if (script.args !== undefined) {
                    if (
                        !Array.isArray(script.args) ||
                        !script.args.every((arg) => typeof arg === "string")
                    )
                        invalid("script.args", "must be a list of strings");
                    else args = script.args;
                }
                for (const arg of args)
                    for (const [, kindName, argument] of arg.matchAll(PLACEHOLDER)) {
                        const known =
                            argument === undefined ? PLAIN_PLACEHOLDERS.includes(kindName)
                            : kindName === "input" ? Object.hasOwn(inputs, argument)
                            : kindName === "font" ? fonts.includes(argument)
                            : false;
                        if (!known)
                            add(
                                "image-recipe.script-placeholder-unknown",
                                `\`script.args\` names \`{${kindName}${argument === undefined ? "" : `:${argument}`}}\`, which the recipe does not declare`,
                            );
                    }
                if (scriptFile !== undefined && Object.hasOwn(SCRIPT_INTERPRETERS, interpreter))
                    recipe.script = { interpreter, file: scriptFile, args: [...args] };
            }
        }
        if (value.requirements !== undefined) {
            const requirements = insidePath(value.requirements, "requirements");
            if (requirements !== undefined) recipe.requirements = requirements;
            if (isMapping(script) && script.interpreter !== "python3")
                invalid("requirements", "applies only to a script whose interpreter is `python3`");
        }
        recipe.inputs = inputs;
        recipe.fonts = fonts;
    }

    /**
     * Validate one text layer.
     *
     * @param {unknown} input - The layer.
     * @param {string} label - Its place in the recipe.
     * @returns {TextLayer|undefined} The layer, or `undefined` when invalid.
     */
    function validateTextLayer(input, label) {
        const layer = mapping(input, label);
        if (!layer) return undefined;
        const before = findings.length;
        keys(layer, TEXT_KEYS, `${label}.`);
        required(layer, TEXT_REQUIRED, `${label}.`);
        const text = /** @type {Record<string, any>} */ ({});
        if (layer.font !== undefined) {
            if (typeof layer.font === "string" && NAME.test(layer.font)) text.font = layer.font;
            else invalid(`${label}.font`, "must be a face slug");
        }
        if (layer.encoding !== undefined && (typeof layer.encoding !== "string" || !layer.encoding))
            invalid(`${label}.encoding`, "must be an encoding document's address, or `default`");
        text.encoding =
            typeof layer.encoding === "string" && layer.encoding ? layer.encoding : "default";
        if (layer.lines !== undefined) {
            const lines = [];
            if (!Array.isArray(layer.lines) || layer.lines.length === 0)
                invalid(`${label}.lines`, "must be a non-empty list");
            else
                layer.lines.forEach((line, index) => {
                    const at = `${label}.lines[${index}]`;
                    if (typeof line === "string" && line !== "") lines.push({ text: line });
                    else if (
                        isMapping(line) &&
                        Object.keys(line).join() === "codes" &&
                        isCodeList(line.codes)
                    )
                        lines.push({ codes: codePoints(line.codes) });
                    else
                        invalid(
                            at,
                            "must be text, or a mapping of `codes`, a list of hexadecimal code points",
                        );
                });
            text.lines = lines;
        }
        if (layer.direction !== undefined) {
            if (layer.direction === "vertical" || layer.direction === "horizontal")
                text.direction = layer.direction;
            else invalid(`${label}.direction`, "must be `vertical` or `horizontal`");
        }
        text.progression = "rtl";
        if (layer.progression !== undefined) {
            if (layer.direction !== "vertical")
                invalid(`${label}.progression`, "applies only to `vertical` lines");
            else if (layer.progression === "rtl" || layer.progression === "ltr")
                text.progression = layer.progression;
            else invalid(`${label}.progression`, "must be `rtl` or `ltr`");
        }
        for (const key of ["x", "y"])
            if (layer[key] !== undefined) text[key] = finite(layer[key], `${label}.${key}`);
        for (const key of ["size", "pitch"])
            if (layer[key] !== undefined)
                text[key] = finite(layer[key], `${label}.${key}`, { positive: true });
        text.step =
            layer.step === undefined ?
                text.size
            :   finite(layer.step, `${label}.step`, { positive: true });
        if (layer.color !== undefined) {
            if (typeof layer.color === "string" && /^#[0-9a-fA-F]{6}$/u.test(layer.color))
                text.color = layer.color.toLowerCase();
            else invalid(`${label}.color`, "must be written `#rrggbb`");
        }
        text.opacity = 1;
        if (layer.opacity !== undefined) {
            if (typeof layer.opacity === "number" && layer.opacity > 0 && layer.opacity <= 1)
                text.opacity = layer.opacity;
            else invalid(`${label}.opacity`, "must be above 0 and at most 1");
        }
        text.blend = "over";
        if (layer.blend !== undefined) {
            if (TEXT_BLENDS.includes(layer.blend)) text.blend = layer.blend;
            else invalid(`${label}.blend`, `must be one of: ${TEXT_BLENDS.join(", ")}`);
        }
        if (layer.texture !== undefined) {
            const texture = validateTexture(layer.texture, `${label}.texture`);
            if (texture) text.texture = texture;
        }
        text.weight = 0;
        if (layer.weight !== undefined) {
            if (typeof layer.weight === "number" && layer.weight >= 0 && layer.weight <= 20)
                text.weight = layer.weight;
            else invalid(`${label}.weight`, "must be a number from 0 to 20");
        }
        text.centering = "metrics";
        if (layer.centering !== undefined) {
            if (TEXT_CENTERINGS.includes(layer.centering)) text.centering = layer.centering;
            else invalid(`${label}.centering`, `must be one of: ${TEXT_CENTERINGS.join(", ")}`);
        }
        text.spacing = "step";
        if (layer.spacing !== undefined) {
            if (!TEXT_SPACINGS.includes(layer.spacing))
                invalid(`${label}.spacing`, `must be one of: ${TEXT_SPACINGS.join(", ")}`);
            else if (layer.spacing === "advance" && layer.direction !== "horizontal")
                invalid(`${label}.spacing`, "`advance` applies only to `horizontal` lines");
            else text.spacing = layer.spacing;
        }
        if (layer.spacing === "advance") {
            if (layer.span === undefined)
                add(
                    "image-recipe.key-required",
                    `\`${label}.span\` is required with \`advance\` spacing`,
                );
            else text.span = finite(layer.span, `${label}.span`, { positive: true });
        } else if (layer.span !== undefined)
            invalid(`${label}.span`, "applies only with `advance` spacing");
        if (layer.jitter !== undefined) {
            const jitter = validateJitter(layer.jitter, `${label}.jitter`);
            if (jitter) text.jitter = jitter;
        }
        if (layer.chip !== undefined) {
            const chip = validateCarving(layer.chip, `${label}.chip`);
            if (chip) text.chip = chip;
        }
        if (layer.warp !== undefined) {
            const warp = validateWarp(layer.warp, `${label}.warp`);
            if (warp) text.warp = warp;
        }
        return findings.length === before ? /** @type {TextLayer} */ (text) : undefined;
    }

    /**
     * Validate an ink texture.
     *
     * @param {unknown} input - The texture.
     * @param {string} label - Its place in the recipe.
     * @returns {InkTexture|undefined} The texture, or `undefined` when invalid.
     */
    function validateTexture(input, label) {
        const box = mapping(input, label);
        if (!box) return undefined;
        const before = findings.length;
        keys(box, TEXTURE_KEYS, `${label}.`);
        required(box, ["seed"], `${label}.`);
        const texture = /** @type {Record<string, any>} */ ({
            grain: 1,
            depth: 0.2,
            mottle: 12,
            mottleDepth: 0.15,
        });
        if (box.seed !== undefined) texture.seed = integer(box.seed, `${label}.seed`, 0, MAX_SEED);
        for (const key of ["grain", "mottle"])
            if (box[key] !== undefined)
                texture[key] = finite(box[key], `${label}.${key}`, { positive: true });
        for (const key of ["depth", "mottleDepth"])
            if (box[key] !== undefined) texture[key] = fraction(box[key], `${label}.${key}`);
        return findings.length === before ? /** @type {InkTexture} */ (texture) : undefined;
    }

    /**
     * Validate a layer's glyph jitter.
     *
     * @param {unknown} input - The jitter.
     * @param {string} label - Its place in the recipe.
     * @returns {GlyphJitter|undefined} The jitter, or `undefined` when invalid.
     */
    function validateJitter(input, label) {
        const box = mapping(input, label);
        if (!box) return undefined;
        const before = findings.length;
        keys(box, JITTER_KEYS, `${label}.`);
        required(box, ["seed"], `${label}.`);
        const jitter = /** @type {Record<string, any>} */ ({
            size: 0,
            rotation: 0,
            density: [1, 1],
            offsetX: 0,
            offsetY: 0,
            blur: 0,
            gain: 1,
        });
        if (box.seed !== undefined) jitter.seed = integer(box.seed, `${label}.seed`, 0, MAX_SEED);
        if (box.size !== undefined) jitter.size = fraction(box.size, `${label}.size`);
        if (box.rotation !== undefined) {
            if (
                typeof box.rotation === "number" &&
                box.rotation >= 0 &&
                box.rotation <= MAX_JITTER_ROTATION
            )
                jitter.rotation = box.rotation;
            else invalid(`${label}.rotation`, `must be a number from 0 to ${MAX_JITTER_ROTATION}`);
        }
        if (box.density !== undefined) {
            const [low, high] = Array.isArray(box.density) ? box.density : [];
            if (
                !Array.isArray(box.density) ||
                box.density.length !== 2 ||
                !(typeof low === "number" && typeof high === "number") ||
                !(low > 0 && low <= high && high <= 1)
            )
                invalid(
                    `${label}.density`,
                    "must list a least and a greatest opacity, above 0 and at most 1",
                );
            else jitter.density = [low, high];
        }
        for (const key of ["offsetX", "offsetY", "blur"])
            if (box[key] !== undefined) {
                if (typeof box[key] === "number" && box[key] >= 0 && Number.isFinite(box[key]))
                    jitter[key] = box[key];
                else invalid(`${label}.${key}`, "must be a number of at least 0");
            }
        if (box.gain !== undefined)
            jitter.gain = finite(box.gain, `${label}.gain`, { positive: true });
        return findings.length === before ? /** @type {GlyphJitter} */ (jitter) : undefined;
    }

    /**
     * Validate a layer's carved-letter wear.
     *
     * @param {unknown} input - The carving.
     * @param {string} label - Its place in the recipe.
     * @returns {Carving|undefined} The carving, or `undefined` when invalid.
     */
    function validateCarving(input, label) {
        const box = mapping(input, label);
        if (!box) return undefined;
        const before = findings.length;
        keys(box, CHIP_KEYS, `${label}.`);
        required(box, ["seed"], `${label}.`);
        const chip = /** @type {Record<string, any>} */ ({
            depth: 0.5,
            wander: 1.5,
            soften: 0.6,
            edge: 0.25,
            bite: [0.6, 1],
            biteGrain: 0.4,
        });
        if (box.seed !== undefined) chip.seed = integer(box.seed, `${label}.seed`, 0, MAX_SEED);
        if (box.depth !== undefined) chip.depth = fraction(box.depth, `${label}.depth`);
        for (const key of ["wander", "soften", "edge", "biteGrain"])
            if (box[key] !== undefined)
                chip[key] = finite(box[key], `${label}.${key}`, { positive: true });
        if (box.bite !== undefined) {
            const [low, high] = Array.isArray(box.bite) ? box.bite : [];
            if (
                !Array.isArray(box.bite) ||
                box.bite.length !== 2 ||
                !(typeof low === "number" && typeof high === "number") ||
                !(low >= 0 && low <= high && high <= 1)
            )
                invalid(`${label}.bite`, "must list a least and a greatest fraction, from 0 to 1");
            else chip.bite = [low, high];
        }
        if (box.lip !== undefined) {
            const lip = mapping(box.lip, `${label}.lip`);
            if (lip) {
                keys(lip, LIP_KEYS, `${label}.lip.`);
                required(lip, ["color"], `${label}.lip.`);
                const made = /** @type {Record<string, any>} */ ({ opacity: 0.6, offset: 1 });
                if (lip.color !== undefined) {
                    if (typeof lip.color === "string" && /^#[0-9a-fA-F]{6}$/u.test(lip.color))
                        made.color = lip.color.toLowerCase();
                    else invalid(`${label}.lip.color`, "must be written `#rrggbb`");
                }
                if (lip.opacity !== undefined) {
                    if (typeof lip.opacity === "number" && lip.opacity > 0 && lip.opacity <= 1)
                        made.opacity = lip.opacity;
                    else invalid(`${label}.lip.opacity`, "must be above 0 and at most 1");
                }
                if (lip.offset !== undefined)
                    made.offset = finite(lip.offset, `${label}.lip.offset`, { positive: true });
                chip.lip = made;
            }
        }
        return findings.length === before ? /** @type {Carving} */ (chip) : undefined;
    }

    /**
     * Validate a layer's perspective warp.
     *
     * @param {unknown} input - The warp.
     * @param {string} label - Its place in the recipe.
     * @returns {Warp|undefined} The warp, or `undefined` when invalid.
     */
    function validateWarp(input, label) {
        const box = mapping(input, label);
        if (!box) return undefined;
        const before = findings.length;
        keys(box, WARP_KEYS, `${label}.`);
        required(box, WARP_KEYS, `${label}.`);
        const warp = /** @type {Record<string, any>} */ ({});
        for (const key of ["width", "height"])
            if (box[key] !== undefined)
                warp[key] = finite(box[key], `${label}.${key}`, { positive: true });
        if (box.quad !== undefined) {
            const corners = box.quad;
            if (
                !Array.isArray(corners) ||
                corners.length !== 4 ||
                !corners.every(
                    (corner) =>
                        Array.isArray(corner) &&
                        corner.length === 2 &&
                        corner.every((part) => typeof part === "number" && Number.isFinite(part)),
                )
            )
                invalid(
                    `${label}.quad`,
                    "must list four `[x, y]` corners: upper left, lower left, lower right, upper right",
                );
            else if (!isConvexQuad(corners))
                invalid(`${label}.quad`, "must be a convex quadrilateral that spans an area");
            else if (
                size &&
                corners.some(([x, y]) => x < 0 || y < 0 || x > size.width || y > size.height)
            )
                add(
                    "image-recipe.warp-outside",
                    `\`${label}.quad\` lies outside the recipe's \`size\``,
                );
            else warp.quad = corners.map(([x, y]) => [x, y]);
        }
        return findings.length === before ? /** @type {Warp} */ (warp) : undefined;
    }

    /**
     * Validate one seal.
     *
     * @param {unknown} input - The seal.
     * @param {string} label - Its place in the recipe.
     * @returns {Seal|undefined} The seal, or `undefined` when invalid.
     */
    function validateSeal(input, label) {
        const box = mapping(input, label);
        if (!box) return undefined;
        const before = findings.length;
        keys(box, SEAL_KEYS, `${label}.`);
        required(box, SEAL_REQUIRED, `${label}.`);
        const seal = /** @type {Record<string, any>} */ ({
            shape: "square",
            cut: "intaglio",
            opacity: 0.9,
            wear: 0.3,
            seed: 0,
        });
        if (box.font !== undefined) {
            if (typeof box.font === "string" && NAME.test(box.font)) seal.font = box.font;
            else invalid(`${label}.font`, "must be a face slug");
        }
        if (box.encoding !== undefined && (typeof box.encoding !== "string" || !box.encoding))
            invalid(`${label}.encoding`, "must be an encoding document's address, or `default`");
        seal.encoding = typeof box.encoding === "string" && box.encoding ? box.encoding : "default";
        if (box.text !== undefined && box.codes !== undefined)
            invalid(label, "takes `text` or `codes`, not both");
        else if (box.text === undefined && box.codes === undefined)
            add("image-recipe.key-required", `\`${label}.text\` or \`${label}.codes\` is required`);
        else if (box.text !== undefined) {
            if (typeof box.text === "string" && box.text !== "") seal.line = { text: box.text };
            else invalid(`${label}.text`, "must be non-empty text");
        } else if (isCodeList(box.codes)) seal.line = { codes: codePoints(box.codes) };
        else invalid(`${label}.codes`, "must be a list of hexadecimal code points");
        for (const key of ["x", "y"])
            if (box[key] !== undefined) seal[key] = finite(box[key], `${label}.${key}`);
        for (const key of ["width", "height", "size"])
            if (box[key] !== undefined)
                seal[key] = finite(box[key], `${label}.${key}`, { positive: true });
        if (box.shape !== undefined) {
            if (SEAL_SHAPES.includes(box.shape)) seal.shape = box.shape;
            else invalid(`${label}.shape`, `must be one of: ${SEAL_SHAPES.join(", ")}`);
        }
        if (seal.shape === "round" && seal.width !== seal.height)
            invalid(`${label}.shape`, "`round` needs a `width` equal to its `height`; use `oval`");
        if (box.cut !== undefined) {
            if (SEAL_CUTS.includes(box.cut)) seal.cut = box.cut;
            else invalid(`${label}.cut`, `must be one of: ${SEAL_CUTS.join(", ")}`);
        }
        if (box.color !== undefined) {
            if (typeof box.color === "string" && /^#[0-9a-fA-F]{6}$/u.test(box.color))
                seal.color = box.color.toLowerCase();
            else invalid(`${label}.color`, "must be written `#rrggbb`");
        }
        if (box.opacity !== undefined) {
            if (typeof box.opacity === "number" && box.opacity > 0 && box.opacity <= 1)
                seal.opacity = box.opacity;
            else invalid(`${label}.opacity`, "must be above 0 and at most 1");
        }
        if (box.wear !== undefined) seal.wear = fraction(box.wear, `${label}.wear`);
        if (box.seed !== undefined) seal.seed = integer(box.seed, `${label}.seed`, 0, MAX_SEED);
        if (
            findings.length === before &&
            (seal.x - seal.width / 2 < 0 ||
                seal.y - seal.height / 2 < 0 ||
                seal.x + seal.width / 2 > size?.width ||
                seal.y + seal.height / 2 > size?.height)
        )
            add("image-recipe.seal-outside", `\`${label}\` lies outside the recipe's \`size\``);
        return findings.length === before ? /** @type {Seal} */ (seal) : undefined;
    }

    if (findings.length) return { recipe: null, findings };
    return { recipe: /** @type {ImageRecipe} */ (recipe), findings };
}

/**
 * Read every recipe file under a directory.
 *
 * A directory that does not exist holds no recipes. Files are read in path
 * order, and two recipes for one address are both reported.
 *
 * @param {string} directory - The recipes directory.
 * @param {{contentPackage?: string, rootDir?: string}} [context] - The
 *   building package and its root, as {@link validateImageRecipe} takes them.
 * @returns {{recipes: ImageRecipe[], findings: RecipeFinding[]}} The valid
 *   recipes and the findings of every file.
 */
export function loadImageRecipes(directory, { contentPackage, rootDir } = {}) {
    /** @type {ImageRecipe[]} */
    const recipes = [];
    /** @type {RecipeFinding[]} */
    const findings = [];
    if (!fs.existsSync(directory)) return { recipes, findings };
    const files = fs
        .readdirSync(directory, { recursive: true, encoding: "utf8" })
        .map((entry) => entry.split(path.sep).join("/"))
        .filter((entry) => RECIPE_EXTENSIONS.has(path.extname(entry)))
        .sort();
    for (const entry of files) {
        const file = path.join(directory, entry);
        if (!fs.statSync(file).isFile()) continue;
        let parsed;
        try {
            const text = fs.readFileSync(file, "utf8");
            parsed = path.extname(file) === ".json" ? JSON.parse(text) : YAML.parse(text);
        } catch (error) {
            findings.push({
                file,
                severity: "error",
                rule: "image-recipe.file-unreadable",
                message: `the recipe cannot be read: ${/** @type {Error} */ (error).message}`,
            });
            continue;
        }
        const result = validateImageRecipe(parsed, { file, contentPackage, rootDir });
        findings.push(...result.findings);
        if (result.recipe) recipes.push(result.recipe);
    }
    /** @type {Map<string, ImageRecipe[]>} */
    const byAddress = new Map();
    for (const recipe of recipes)
        byAddress.set(recipe.address, [...(byAddress.get(recipe.address) ?? []), recipe]);
    const repeated = new Set();
    for (const [address, group] of byAddress) {
        if (group.length < 2) continue;
        repeated.add(address);
        for (const recipe of group)
            findings.push({
                file: recipe.file,
                severity: "error",
                rule: "image-recipe.address-duplicate",
                message: `${address}: ${group.length} recipes make this image`,
                address,
            });
    }
    return { recipes: recipes.filter((recipe) => !repeated.has(recipe.address)), findings };
}

/**
 * Read the recipes a resolved configuration points at: the files under
 * `images.recipes`, checked against the package's own address and root.
 *
 * @param {{images: {recipes: string}, contentPackage: string, rootDir: string}} config -
 *   The resolved build configuration.
 * @returns {{recipes: ImageRecipe[], findings: RecipeFinding[]}} The valid
 *   recipes and every finding.
 */
export function loadConfiguredImageRecipes(config) {
    return loadImageRecipes(config.images.recipes, {
        contentPackage: config.contentPackage,
        rootDir: config.rootDir,
    });
}
