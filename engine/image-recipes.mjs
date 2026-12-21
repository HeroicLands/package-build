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
 * - `composed`: a master image, an optional crop, a resize, and text set in a
 *   font through an encoding;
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
import { MAX_LONG_EDGE } from "./image-sizes.mjs";

/** The extensions a recipe file may have. */
const RECIPE_EXTENSIONS = new Set([".yaml", ".yml", ".json"]);

/** The interpreters a drawn recipe may name, and the command each runs. */
export const SCRIPT_INTERPRETERS = Object.freeze({ python3: "python3", node: "node" });

/** The output formats a recipe may name. */
export const RECIPE_FORMATS = Object.freeze(["webp", "png"]);

/** The blend modes a text layer may name. */
export const TEXT_BLENDS = Object.freeze(["over", "multiply"]);

/** The default `quality` of a `webp` output. */
export const DEFAULT_QUALITY = 85;

const COMMON_KEYS = ["kind", "address", "format", "quality", "profiles", "size"];
const COMPOSED_KEYS = [...COMMON_KEYS, "master", "crop", "text"];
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
];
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
 * @property {{interpreter: string, file: string, args: string[]}} [script] - A
 *   drawn recipe's script, its file relative to the package root.
 * @property {string} [requirements] - The requirements file the script
 *   declares, relative to the package root.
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

    /** @type {Record<string, any>} */
    const recipe = { file, kind, address: value.address, name, format, quality, profiles, size };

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
                        Array.isArray(line.codes) &&
                        line.codes.length > 0 &&
                        line.codes.every(
                            (code) => typeof code === "string" && /^[0-9A-Fa-f]{4,6}$/u.test(code),
                        )
                    )
                        lines.push({
                            codes: line.codes.map((code) => Number.parseInt(code, 16)),
                        });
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
        return findings.length === before ? /** @type {TextLayer} */ (text) : undefined;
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
