/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The image recipe executor.**
 *
 * {@link renderImageRecipe} renders one validated recipe for one image
 * profile and writes one file. A `composed` recipe cuts and resizes its
 * master, sets each text layer in a face of the pinned fonts zip, with an
 * optional ink texture, jitter, weight, carving and perspective warp, and stamps its seals. A
 * `drawn` recipe runs its declared script and re-encodes what the script
 * writes. A `python3` script that declares a requirements file runs in a fresh
 * virtual environment built from the file's exact pins, which is removed after
 * the run (see {@link module:engine/recipe-environment}).
 *
 * - **Profiles.** The profile fixes the resolution class, so the same recipe
 *   renders larger for `book` than for `foundry`, and fixes the AI rule: a
 *   recipe whose master is AI is an error under a profile that refuses AI
 *   images, never a silent skip.
 * - **Fonts.** Text is drawn from the TrueType outlines of the pinned fonts
 *   zip, as SVG paths, so no font on the machine takes part. A configuration
 *   with no `fonts` pin cannot render a recipe that needs a face.
 * - **Determinism.** A composed recipe gives the same bytes for the same
 *   master, fonts, recipe, sizes and image library build: the crop, the
 *   Lanczos resize, the glyph paths, the blend and the encoders have no random
 *   or time-dependent step, and the noise of an ink texture or a seal comes
 *   from the seeds the recipe gives. Another build of the image library (libvips, and
 *   the SVG and WebP code inside it) may round differently. A drawn recipe is
 *   as deterministic as its script.
 *
 * Failures are findings, never throws, so one pass reports every recipe.
 *
 * @module
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { encodeText } from "./encoding.mjs";
import { glyphJitter, inkInputs, sealPaste, WARP_OVERSAMPLE } from "./image-recipe-effects.mjs";
import { cachedPinnedFontsDir } from "./fonts-pin.mjs";
import { masterChecksum } from "./art-master-identity.mjs";
import { referenceSeverity } from "./reference-warnings.mjs";
import { provenanceAi } from "./art-provenance-core.mjs";
import { fontOutlines } from "./font-outlines.mjs";
import { imageProfile, profileAdmits } from "./image-profiles.mjs";
import { renderedSize } from "./image-sizes.mjs";
import { prepareRecipeEnvironment } from "./recipe-environment.mjs";
import { resolveScriptFonts } from "./script-fonts.mjs";

const run = promisify(execFile);

/** How long a drawn recipe's script may run, in milliseconds. */
export const SCRIPT_TIMEOUT_MS = 300_000;

/** The most output a script may write to its standard streams, in bytes. */
const SCRIPT_MAX_BUFFER = 8 * 1024 * 1024;

/**
 * What a render needs from the build.
 *
 * @typedef {object} RenderContext
 * @property {string} rootDir - The consuming package's root, against which a
 *   drawn recipe's files are read.
 * @property {{fonts?: object|null, paths?: object, images?: {sizes?: object}}} config -
 *   The resolved build configuration: its `fonts` pin, `paths.metadataCache`
 *   and `images.sizes`.
 * @property {Map<string, object>|Iterable<object>} [masters] - The
 *   `identified` map of `collectArtMasters`, or its masters.
 * @property {Map<string, ReturnType<typeof import("./encoding.mjs").compileEncoding>>} [encodings] -
 *   The compiled encodings by address, as `encodingsFromRecords` returns them.
 * @property {(fonts: import("./script-fonts.mjs").ScriptFonts) => ReturnType<typeof import("./encoding-notes.mjs").encodingsFromRecords>} [compileEncodings] -
 *   Compile the index once with the verified pin.
 * @property {string} outDir - The directory the render writes its file into.
 */

/**
 * One rendered file.
 *
 * @typedef {object} RecipeOutput
 * @property {string} address - The recipe's image address.
 * @property {string} profile - The profile it was rendered for.
 * @property {string} file - The absolute path written.
 * @property {number} width - Its width in pixels.
 * @property {number} height - Its height in pixels.
 * @property {number} bytes - Its size in bytes.
 * @property {string} sha256 - The lowercase SHA-256 of its bytes.
 * @property {string} [master] - The master reference a composed render used.
 */

/**
 * The result of rendering one recipe for one profile.
 *
 * @typedef {object} RenderResult
 * @property {RecipeOutput} [output] - The file, absent when a finding stopped the render or the recipe does not render for the profile.
 * @property {import("./image-recipes.mjs").RecipeFinding[]} findings - Every problem found.
 * @property {boolean} skipped - True when the recipe's `profiles` leave this profile out.
 */

/**
 * A finding for a recipe.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {string} profile - The profile name.
 * @param {string} rule - The rule code.
 * @param {string} message - What is wrong.
 * @returns {import("./image-recipes.mjs").RecipeFinding} The finding.
 */
function finding(recipe, profile, rule, message) {
    return {
        file: recipe.file,
        severity: referenceSeverity(rule),
        rule,
        message: `${recipe.address} (${profile}): ${message}`,
        address: recipe.address,
    };
}

/**
 * The pinned fonts the recipe needs, or the finding that says why not.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {string} profile - The profile name.
 * @param {RenderContext} context - The render context.
 * @returns {{fonts?: import("./script-fonts.mjs").ScriptFonts, finding?: object}} The fonts or a finding.
 */
function pinnedFonts(recipe, profile, context) {
    if (!context.config.fonts)
        return {
            finding: finding(
                recipe,
                profile,
                "image-recipe.fonts-pin-missing",
                "the recipe needs a font, and the configuration has no `fonts` entry that pins the fonts zip. " +
                    "Pin the zip under `fonts`; a font installed on the machine is never used",
            ),
        };
    try {
        cachedPinnedFontsDir(context.config);
        const fonts = resolveScriptFonts(context.rootDir, context.config);
        if (fonts) return { fonts };
    } catch (error) {
        return {
            finding: finding(
                recipe,
                profile,
                "image-recipe.fonts-unfetched",
                /** @type {Error} */ (error).message,
            ),
        };
    }
    return {
        finding: finding(
            recipe,
            profile,
            "image-recipe.fonts-unfetched",
            "the pinned fonts zip could not be read",
        ),
    };
}

/**
 * The TrueType file of a face, or a finding.
 *
 * @param {import("./script-fonts.mjs").ScriptFonts} fonts - The pinned fonts.
 * @param {string} slug - The face's slug.
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {string} profile - The profile name.
 * @param {string} where - Where the recipe names the face.
 * @returns {{file?: string, finding?: object}} The file or a finding.
 */
function faceFile(fonts, slug, recipe, profile, where) {
    const face = fonts.faces.get(slug);
    if (!face)
        return {
            finding: finding(
                recipe,
                profile,
                "image-recipe.font-unknown",
                `${where} names the face \`${slug}\`, which ${fonts.source} does not list with a TrueType file`,
            ),
        };
    try {
        if (!face.file) throw new Error("the face has no font file");
        fontOutlines(face.file);
        return { file: face.file };
    } catch (error) {
        return {
            finding: finding(
                recipe,
                profile,
                "image-recipe.font-unreadable",
                `${where} names the face \`${slug}\`, whose TrueType file cannot be read: ${error.message}`,
            ),
        };
    }
}

/**
 * A number as SVG writes it.
 *
 * @param {number} value - A number.
 * @returns {string} At most three decimals.
 */
const num = (value) => String(Math.round(value * 1000) / 1000);

/**
 * The SVG of one text layer: every glyph as a path, placed by transform.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {string} profile - The profile name.
 * @param {import("./image-recipes.mjs").TextLayer} layer - The layer.
 * @param {string} where - The layer's place in the recipe.
 * @param {string} fontFile - The face's TrueType file.
 * @param {RenderContext} context - The render context.
 * @param {{width: number, height: number}} pixels - The rendered size.
 * @param {import("./image-recipes.mjs").RecipeFinding[]} findings - Receives findings.
 * @param {{width: number, height: number}} [view] - The design box the SVG
 *   covers; the recipe's size by default.
 * @param {boolean} [fit] - True to space the cells of a vertical line evenly
 *   down `view.height`, as a seal does, instead of by `layer.step`.
 * @returns {string} The SVG, at the rendered size and in design coordinates.
 */
function textLayerSvg(
    recipe,
    profile,
    layer,
    where,
    fontFile,
    context,
    pixels,
    findings,
    view = recipe.size,
    fit = false,
) {
    const outlines = fontOutlines(fontFile);
    const scale = layer.size / outlines.unitsPerEm;
    const encoding =
        layer.encoding === "default" ? undefined : context.encodings?.get(layer.encoding);
    const marks = [];
    const weight = layer.weight ?? 0;
    const jitter = layer.jitter;
    const draw = jitter ? glyphJitter(jitter.seed) : undefined;
    const ink = layer.centering === "ink";
    layer.lines.forEach((line, lineIndex) => {
        let characters;
        if ("codes" in line) characters = line.codes.map((point) => String.fromCodePoint(point));
        else if (layer.encoding === "default") characters = [...line.text];
        else {
            try {
                characters = [...encodeText(encoding, line.text, { font: layer.font })];
            } catch (error) {
                findings.push(
                    finding(
                        recipe,
                        profile,
                        "image-recipe.encoding-failed",
                        `${where}.lines[${lineIndex}] is not accepted by the encoding \`${layer.encoding}\`: ${/** @type {Error} */ (error).message}`,
                    ),
                );
                return;
            }
        }
        const step = fit ? view.height / characters.length : layer.step;
        const advancing = layer.spacing === "advance";
        /** @type {{glyph: import("./font-outlines.mjs").Glyph, cell: number}[]} */
        const run = [];
        characters.forEach((character, cell) => {
            if (/\s/u.test(character)) return;
            const point = /** @type {number} */ (character.codePointAt(0));
            const glyph = outlines.glyph(point);
            if (!glyph) {
                findings.push(
                    finding(
                        recipe,
                        profile,
                        "image-recipe.glyph-missing",
                        `${where}.lines[${lineIndex}]: the face \`${layer.font}\` draws no glyph for U+${point.toString(16).toUpperCase().padStart(4, "0")}`,
                    ),
                );
                return;
            }
            run.push({ glyph, cell });
        });
        let gap = 0;
        if (advancing) {
            const total = run.reduce((sum, item) => sum + item.glyph.advance * scale, 0);
            gap = run.length > 1 ? (layer.span - total) / (run.length - 1) : 0;
        }
        const inked = run.filter((item) => item.glyph.ink);
        const lineMid =
            inked.length ?
                (Math.min(...inked.map((item) => item.glyph.ink.top)) +
                    Math.max(...inked.map((item) => item.glyph.ink.bottom))) /
                2
            :   0;
        let along = 0;
        for (const { glyph, cell } of run) {
            const cellStart = advancing ? layer.x + along : layer.x + cell * step;
            const cellLength = advancing ? glyph.advance * scale : step;
            along += glyph.advance * scale + gap;
            if (!glyph.d) continue;
            const mid = glyph.ink ? (glyph.ink.left + glyph.ink.right) / 2 : 0;
            const midY = glyph.ink ? (glyph.ink.top + glyph.ink.bottom) / 2 : 0;
            let originX;
            let baseline;
            if (layer.direction === "vertical") {
                const centre =
                    layer.x + (layer.progression === "rtl" ? -1 : 1) * lineIndex * layer.pitch;
                const top = layer.y + cell * step + (step - layer.size) / 2;
                if (ink) {
                    originX = centre - mid * scale;
                    baseline = layer.y + cell * step + step / 2 - midY * scale;
                } else {
                    originX = centre - (glyph.advance * scale) / 2;
                    baseline = top + glyph.top * scale;
                }
            } else {
                const centre = layer.y + lineIndex * layer.pitch;
                if (ink) {
                    originX = cellStart + cellLength / 2 - mid * scale;
                    baseline = centre - lineMid * scale;
                } else {
                    originX = cellStart + (cellLength - glyph.advance * scale) / 2;
                    baseline = centre - layer.size / 2 + glyph.top * scale;
                }
            }
            let transform = `translate(${num(originX)} ${num(baseline)}) scale(${num(scale)})`;
            let extra = "";
            let factor = 1;
            if (draw && jitter) {
                const draws = draw();
                factor = 1 + jitter.size * draws.size;
                const density =
                    jitter.density[0] + (jitter.density[1] - jitter.density[0]) * draws.density;
                const cx = originX + mid * scale + jitter.offsetX * draws.x;
                const cy = baseline + midY * scale + jitter.offsetY * draws.y;
                transform =
                    `translate(${num(cx)} ${num(cy)}) rotate(${num(jitter.rotation * draws.rotation)}) ` +
                    `scale(${num(scale * factor)}) translate(${num(-mid)} ${num(-midY)})`;
                extra = ` opacity="${num(density)}"`;
            }
            if (weight > 0)
                extra += ` stroke="${layer.color}" stroke-width="${num((2 * weight) / (scale * factor))}" stroke-linejoin="round"`;
            marks.push(`<path transform="${transform}"${extra} d="${glyph.d}"/>`);
        }
    });
    const opacity =
        weight > 0 || jitter ?
            `opacity="${num(layer.opacity)}"`
        :   `fill-opacity="${num(layer.opacity)}"`;
    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels.width}" height="${pixels.height}" ` +
        `viewBox="0 0 ${view.width} ${view.height}" preserveAspectRatio="none">` +
        `<g fill="${layer.color}" ${opacity}>${marks.join("")}</g></svg>`
    );
}

/**
 * Find the master a recipe names among the collected masters.
 *
 * A master at the recipe's path with the pinned checksum is preferred, so a
 * path held at two release checksums still finds the pinned one.
 *
 * @param {Map<string, object>|Iterable<object>|undefined} masters - The collected masters.
 * @param {{path: string, sha256: string}} wanted - The recipe's master.
 * @returns {any} The master at the path, or `undefined` when there is none.
 */
function findMaster(masters, wanted) {
    const list = [...(masters instanceof Map ? masters.values() : (masters ?? []))].filter(
        (master) => master.identity?.path === wanted.path,
    );
    return list.find((master) => master.identity.sha256 === wanted.sha256) ?? list[0];
}

/**
 * Encode rendered pixels in the recipe's format.
 *
 * @param {import("sharp").Sharp} image - The finished image.
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @returns {Promise<Buffer>} The file's bytes.
 */
function encode(image, recipe) {
    return recipe.format === "png" ?
            image.png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer()
        :   image.webp({ quality: recipe.quality, effort: 4 }).toBuffer();
}

/**
 * Write a render's bytes and describe them.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {string} profile - The profile name.
 * @param {string} outDir - The directory to write into.
 * @param {Buffer} bytes - The file's bytes.
 * @param {{width: number, height: number}} pixels - The rendered size.
 * @returns {RecipeOutput} The output record.
 */
function writeOutput(recipe, profile, outDir, bytes, pixels) {
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `${recipe.name}.${recipe.format}`);
    fs.writeFileSync(file, bytes);
    return {
        address: recipe.address,
        profile,
        file,
        width: pixels.width,
        height: pixels.height,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
    };
}

/**
 * Where a seal lies in the rendered image.
 *
 * @param {import("./image-recipes.mjs").Seal} seal - The seal.
 * @param {{width: number, height: number}} pixels - The rendered size.
 * @param {number} scale - Rendered pixels per design pixel.
 * @returns {{left: number, top: number, width: number, height: number}} The box in pixels,
 *   kept inside the image.
 */
function sealBox(seal, pixels, scale) {
    const width = Math.min(pixels.width, Math.max(1, Math.round(seal.width * scale)));
    const height = Math.min(pixels.height, Math.max(1, Math.round(seal.height * scale)));
    const left = Math.round((seal.x - seal.width / 2) * scale);
    const top = Math.round((seal.y - seal.height / 2) * scale);
    return {
        left: Math.min(Math.max(0, left), pixels.width - width),
        top: Math.min(Math.max(0, top), pixels.height - height),
        width,
        height,
    };
}

/**
 * Render a composed recipe.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {Readonly<import("./image-profiles.mjs").ImageProfile>} profile - The profile.
 * @param {RenderContext} context - The render context.
 * @returns {Promise<RenderResult>} The result.
 */
async function renderComposed(recipe, profile, context) {
    /** @type {import("./image-recipes.mjs").RecipeFinding[]} */
    const findings = [];
    const stop = () => ({ findings, skipped: false });
    const master = /** @type {{path: string, sha256: string, reference: string}} */ (recipe.master);

    const record = findMaster(context.masters, master);
    if (!record) {
        findings.push(
            finding(
                recipe,
                profile.name,
                "image-recipe.master-path-unknown",
                `no master at ${master.path} among the collected masters`,
            ),
        );
        return stop();
    }
    const ai = record.indexed ? record.indexed.ai : provenanceAi(record.record ?? {});
    if (!profileAdmits(profile, ai)) {
        findings.push(
            finding(
                recipe,
                profile.name,
                "image-recipe.master-ai-refused",
                `the master ${master.path} is AI, and the ${profile.name} profile refuses AI images. ` +
                    "Remove the `foundry` profile from the recipe's `profiles`, or name a non-AI master",
            ),
        );
        return stop();
    }
    const bytes = fs.readFileSync(record.file);
    const actual = masterChecksum(bytes);
    if (actual !== master.sha256 || record.identity.sha256 !== master.sha256) {
        findings.push(
            finding(
                recipe,
                profile.name,
                "image-recipe.master-checksum-mismatch",
                `the master ${master.path} has checksum ${actual}, not the pinned ${master.sha256}`,
            ),
        );
        return stop();
    }

    const layers = recipe.text ?? [];
    const seals = recipe.seals ?? [];
    /** @type {Map<string, string>} */
    const faces = new Map();
    if (layers.length || seals.length) {
        const { fonts, finding: missing } = pinnedFonts(recipe, profile.name, context);
        if (!fonts) {
            findings.push(/** @type {any} */ (missing));
            return stop();
        }
        const needed = [
            ...layers.map((layer, index) => [layer.font, `text[${index}].font`]),
            ...seals.map((seal, index) => [seal.font, `seals[${index}].font`]),
        ];
        const checked = new Set();
        for (const [slug, where] of needed) {
            if (checked.has(slug)) continue;
            checked.add(slug);
            const face = faceFile(fonts, slug, recipe, profile.name, where);
            if (face.file) faces.set(slug, face.file);
            else findings.push(/** @type {any} */ (face.finding));
        }
        const neededEncodings = new Map();
        for (const [index, layer] of layers.entries()) {
            if (layer.encoding !== "default" && layer.lines.some((line) => "text" in line))
                neededEncodings.set(layer.encoding, `text[${index}]`);
        }
        for (const [index, seal] of seals.entries()) {
            if (seal.encoding !== "default" && "text" in seal.line)
                neededEncodings.set(seal.encoding, `seals[${index}]`);
        }
        if (neededEncodings.size) {
            const compiled = context.compileEncodings?.(fonts);
            if (compiled) context = { ...context, encodings: compiled.encodings };
            for (const [key, where] of neededEncodings) {
                const invalid = compiled?.invalid.get(key);
                if (invalid) findings.push({ ...invalid, address: recipe.address });
                else if (!context.encodings?.has(key))
                    findings.push(
                        finding(
                            recipe,
                            profile.name,
                            "image-recipe.encoding-unknown",
                            `${where} names the encoding \`${key}\`, which the build cannot find`,
                        ),
                    );
            }
        }
        if (findings.length) return stop();
    }

    const { default: sharp } = await import("sharp");
    const pixels = renderedSize(
        recipe.size,
        profile.resolution,
        context.config.images?.sizes,
        recipe.longEdge,
    );
    try {
        const source = sharp(bytes);
        const metadata = await source.metadata();
        const box = recipe.crop ?? {
            left: 0,
            top: 0,
            width: /** @type {number} */ (metadata.width),
            height: /** @type {number} */ (metadata.height),
        };
        if (
            box.left + box.width > /** @type {number} */ (metadata.width) ||
            box.top + box.height > /** @type {number} */ (metadata.height)
        ) {
            findings.push(
                finding(
                    recipe,
                    profile.name,
                    "image-recipe.crop-outside",
                    `the crop box lies outside the ${metadata.width} by ${metadata.height} master ${master.path}`,
                ),
            );
            return stop();
        }
        const expectedHeight = Math.round((recipe.size.width * box.height) / box.width);
        if (Math.abs(expectedHeight - recipe.size.height) > 1) {
            findings.push(
                finding(
                    recipe,
                    profile.name,
                    "image-recipe.crop-aspect",
                    `the ${box.width} by ${box.height} crop does not have the aspect of the ${recipe.size.width} by ${recipe.size.height} size`,
                ),
            );
            return stop();
        }
        const ground = await source
            .extract(box)
            .resize(pixels.width, pixels.height, { kernel: "lanczos3", fit: "fill" })
            .toColourspace("srgb")
            .png({ compressionLevel: 0 })
            .toBuffer();
        const inputs = [];
        const scale = pixels.width / recipe.size.width;
        for (const [index, layer] of layers.entries()) {
            const oversample = layer.warp ? WARP_OVERSAMPLE : 1;
            const view = layer.warp ?? recipe.size;
            const drawn =
                layer.warp ?
                    {
                        width: Math.max(1, Math.round(view.width * scale * oversample)),
                        height: Math.max(1, Math.round(view.height * scale * oversample)),
                    }
                :   pixels;
            const svg = textLayerSvg(
                recipe,
                profile.name,
                layer,
                `text[${index}]`,
                /** @type {string} */ (faces.get(layer.font)),
                context,
                drawn,
                findings,
                { width: view.width, height: view.height },
            );
            if (findings.length) continue;
            inputs.push(...(await inkInputs(svg, layer, { scale, oversample, pixels })));
        }
        for (const [index, seal] of seals.entries()) {
            const box = sealBox(seal, pixels, scale);
            const glyphs = textLayerSvg(
                recipe,
                profile.name,
                {
                    font: seal.font,
                    encoding: seal.encoding,
                    lines: [seal.line],
                    direction: "vertical",
                    progression: "rtl",
                    x: seal.width / 2,
                    y: 0,
                    size: seal.size,
                    step: seal.size,
                    pitch: seal.size,
                    color: "#ffffff",
                    opacity: 1,
                    blend: "over",
                },
                `seals[${index}]`,
                /** @type {string} */ (faces.get(seal.font)),
                context,
                box,
                findings,
                seal,
                true,
            );
            if (findings.length) continue;
            inputs.push({
                input: await sealPaste(seal, glyphs, box, scale),
                raw: { width: box.width, height: box.height, channels: 4 },
                blend: "over",
                left: box.left,
                top: box.top,
            });
        }
        if (findings.length) return stop();
        const composed = sharp(ground);
        if (inputs.length) composed.composite(inputs);
        const encoded = await encode(composed, recipe);
        return {
            findings,
            skipped: false,
            output: {
                ...writeOutput(recipe, profile.name, context.outDir, encoded, pixels),
                master: master.reference,
            },
        };
    } catch (error) {
        findings.push(
            finding(
                recipe,
                profile.name,
                "image-recipe.render-failed",
                /** @type {Error} */ (error).message,
            ),
        );
        return stop();
    }
}

/**
 * The environment a script runs in: the search path and the settings that make
 * Python, dates and locales repeatable.
 *
 * @returns {Record<string, string>} The environment.
 */
function scriptEnvironment() {
    return {
        PATH: process.env.PATH ?? "",
        LC_ALL: "C.UTF-8",
        TZ: "UTC",
        SOURCE_DATE_EPOCH: "0",
        PYTHONHASHSEED: "0",
        PYTHONDONTWRITEBYTECODE: "1",
        ...(process.env.HOME ? { HOME: process.env.HOME } : {}),
    };
}

/**
 * Render a drawn recipe.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @param {Readonly<import("./image-profiles.mjs").ImageProfile>} profile - The profile.
 * @param {RenderContext} context - The render context.
 * @returns {Promise<RenderResult>} The result.
 */
async function renderDrawn(recipe, profile, context) {
    /** @type {import("./image-recipes.mjs").RecipeFinding[]} */
    const findings = [];
    const stop = () => ({ findings, skipped: false });
    const script = /** @type {{interpreter: string, file: string, args: string[]}} */ (
        recipe.script
    );
    /** @type {Map<string, string>} */
    const faces = new Map();
    if (recipe.fonts?.length) {
        const { fonts, finding: missing } = pinnedFonts(recipe, profile.name, context);
        if (!fonts) {
            findings.push(/** @type {any} */ (missing));
            return stop();
        }
        for (const slug of recipe.fonts) {
            const face = faceFile(fonts, slug, recipe, profile.name, "`fonts`");
            if (face.file) faces.set(slug, face.file);
            else findings.push(/** @type {any} */ (face.finding));
        }
        if (findings.length) return stop();
    }
    const pixels = renderedSize(
        recipe.size,
        profile.resolution,
        context.config.images?.sizes,
        recipe.longEdge,
    );
    const baseEnvironment = scriptEnvironment();
    /** @type {import("./recipe-environment.mjs").RecipeEnvironment|undefined} */
    let environment;
    if (recipe.requirements) {
        const prepared = await prepareRecipeEnvironment(
            path.resolve(context.rootDir, recipe.requirements),
            { label: recipe.requirements, env: baseEnvironment },
        );
        for (const problem of prepared.problems)
            findings.push(finding(recipe, profile.name, problem.rule, problem.message));
        if (!prepared.environment) return stop();
        environment = prepared.environment;
    }
    /** @type {string|undefined} */
    let scratch;
    try {
        try {
            fs.mkdirSync(context.outDir, { recursive: true });
        } catch (error) {
            findings.push(
                finding(
                    recipe,
                    profile.name,
                    "image-recipe.environment-failed",
                    `the output directory cannot be created: ${/** @type {Error} */ (error).message}`,
                ),
            );
            return stop();
        }
        try {
            scratch = fs.mkdtempSync(path.join(context.outDir, `.${recipe.name}-`));
        } catch (error) {
            findings.push(
                finding(
                    recipe,
                    profile.name,
                    "image-recipe.environment-failed",
                    `the script's scratch directory cannot be created: ${/** @type {Error} */ (error).message}`,
                ),
            );
            return stop();
        }
        const written = path.join(scratch, "drawn.png");
        const args = script.args.map((arg) =>
            arg.replace(/\{([a-z]+)(?::([^{}]*))?\}/gu, (_whole, kind, name) => {
                switch (kind) {
                    case "output":
                        return written;
                    case "width":
                        return String(pixels.width);
                    case "height":
                        return String(pixels.height);
                    case "profile":
                        return profile.name;
                    case "resolution":
                        return profile.resolution;
                    case "input":
                        return path.resolve(
                            context.rootDir,
                            /** @type {string} */ (recipe.inputs)[name],
                        );
                    default:
                        return /** @type {string} */ (faces.get(name));
                }
            }),
        );
        try {
            await run(
                environment?.python ?? script.interpreter,
                [path.resolve(context.rootDir, script.file), ...args],
                {
                    cwd: context.rootDir,
                    env: { ...baseEnvironment, ...environment?.env },
                    timeout: SCRIPT_TIMEOUT_MS,
                    maxBuffer: SCRIPT_MAX_BUFFER,
                },
            );
        } catch (error) {
            const failure =
                /** @type {{code?: string|number, stderr?: string, killed?: boolean, message: string}} */ (
                    error
                );
            const reason =
                failure.code === "ENOENT" ?
                    `the interpreter \`${script.interpreter}\` is not on the search path`
                : failure.killed ? `the script ran past ${SCRIPT_TIMEOUT_MS / 1000} seconds`
                : `the script exited with ${failure.code}: ${(failure.stderr ?? failure.message).trim().slice(-2000)}`;
            findings.push(finding(recipe, profile.name, "image-recipe.script-failed", reason));
            return stop();
        }
        if (!fs.existsSync(written)) {
            findings.push(
                finding(
                    recipe,
                    profile.name,
                    "image-recipe.script-output-invalid",
                    "the script wrote no PNG at the `{output}` path",
                ),
            );
            return stop();
        }
        const { default: sharp } = await import("sharp");
        try {
            const drawn = sharp(fs.readFileSync(written));
            const metadata = await drawn.metadata();
            if (metadata.width !== pixels.width || metadata.height !== pixels.height) {
                findings.push(
                    finding(
                        recipe,
                        profile.name,
                        "image-recipe.script-output-invalid",
                        `the script wrote ${metadata.width} by ${metadata.height} pixels, not the requested ${pixels.width} by ${pixels.height}`,
                    ),
                );
                return stop();
            }
            const encoded = await encode(drawn.toColourspace("srgb"), recipe);
            return {
                findings,
                skipped: false,
                output: writeOutput(recipe, profile.name, context.outDir, encoded, pixels),
            };
        } catch (error) {
            findings.push(
                finding(
                    recipe,
                    profile.name,
                    "image-recipe.script-output-invalid",
                    `the script's output is not a readable image: ${/** @type {Error} */ (error).message}`,
                ),
            );
            return stop();
        }
    } finally {
        if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
        if (environment) fs.rmSync(environment.directory, { recursive: true, force: true });
    }
}

/**
 * Render one recipe for one image profile and write the file.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - A validated recipe.
 * @param {string} profileName - `foundry`, `website` or `book`.
 * @param {RenderContext} context - The render context.
 * @returns {Promise<RenderResult>} The output, or the findings that stopped it.
 */
export async function renderImageRecipe(recipe, profileName, context) {
    const profile = imageProfile(profileName);
    if (!recipe.profiles.includes(profile.name)) return { findings: [], skipped: true };
    return recipe.kind === "composed" ?
            renderComposed(recipe, profile, context)
        :   renderDrawn(recipe, profile, context);
}

/**
 * Render every recipe for one profile, in the order given.
 *
 * A recipe that raises a finding renders nothing and the rest still render.
 *
 * @param {readonly import("./image-recipes.mjs").ImageRecipe[]} recipes - Validated recipes.
 * @param {string} profileName - `foundry`, `website` or `book`.
 * @param {RenderContext} context - The render context.
 * @returns {Promise<{outputs: RecipeOutput[], findings: import("./image-recipes.mjs").RecipeFinding[]}>}
 *   The files written and every finding.
 */
export async function renderImageRecipes(recipes, profileName, context) {
    /** @type {RecipeOutput[]} */
    const outputs = [];
    /** @type {import("./image-recipes.mjs").RecipeFinding[]} */
    const findings = [];
    for (const recipe of recipes) {
        const result = await renderImageRecipe(recipe, profileName, context);
        findings.push(...result.findings);
        if (result.output) outputs.push(result.output);
    }
    return { outputs, findings };
}
