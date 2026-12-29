/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Image recipes in the builds.** The executor
 * ({@link module:engine/image-recipe-render}) renders one recipe for one
 * profile. This module joins it to the rest of the toolchain:
 *
 * - {@link recipeAssetRecords} makes one asset record per recipe, so a note
 *   names a recipe image by its address as it names a committed image, and the
 *   provenance rules read a record the recipe supplies instead of a sidecar.
 * - {@link renderRecipeSet} renders every recipe under one profile into a
 *   directory and returns the files by address, in the shape the stage, the
 *   website ZIP and the book already read.
 *
 * **Provenance comes from the recipe and its master.** A recipe holds no rights
 * keys, so the record is built from what the build has:
 *
 * - The credit lists the master's creators, then the package's own rights
 *   holder, which is the `attribution` of the package's `images/provenance.yaml`.
 * - The licence is the one a `# Rights: <licence>.` line in the recipe's header
 *   comment states, else the `license` of `images/provenance.yaml`.
 * - A composed recipe is machine-generated when its master is, so the master's
 *   `ai` status carries over. A drawn recipe is never AI.
 * - The subject and kind are the master's, and `graphic` for a drawn recipe.
 * - The notes give the recipe's title, which is the first sentence of the
 *   header comment, and name the recipe file and the master.
 *
 * A recipe with no licence, or whose master the build does not hold, is a
 * finding and gets no record.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { readCanonicalKey, renderAddress } from "./address.mjs";
import { provenanceAi } from "./art-provenance-core.mjs";
import { encodingsFromRecords } from "./encoding-notes.mjs";
import { renderImageRecipes } from "./image-recipe-render.mjs";
import { loadConfiguredImageRecipes } from "./image-recipes.mjs";
import { renderedSize } from "./image-sizes.mjs";
import { referenceSeverity } from "./reference-warnings.mjs";
import { resolveScriptFonts } from "./script-fonts.mjs";

/** The subject of a picture a drawn recipe makes. */
const DRAWN_SUBJECT = "graphic";

/**
 * The header comment of a recipe file: the comment lines before its first key.
 *
 * @param {string} text - The recipe file's text.
 * @returns {string[]} The comment lines with `#` and one space removed, the
 *   SPDX line left out.
 */
function headerLines(text) {
    const lines = [];
    for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith("#")) {
            if (line.trim() === "" && lines.length === 0) continue;
            break;
        }
        const body = line.replace(/^# ?/, "");
        if (/^SPDX-License-Identifier:/.test(body)) continue;
        lines.push(body);
    }
    return lines;
}

/**
 * What a recipe's header comment says about the image.
 *
 * The title is the first sentence of the first paragraph, and the rights are
 * the SPDX identifier on a `Rights:` line.
 *
 * @param {string} file - The recipe file.
 * @returns {{title: string, rights: string}} Each is `""` when the header does
 *   not state it.
 */
export function recipeHeader(file) {
    let text;
    try {
        text = fs.readFileSync(file, "utf8");
    } catch {
        return { title: "", rights: "" };
    }
    const lines = headerLines(text);
    const paragraph = [];
    for (const line of lines) {
        if (line.trim() === "") {
            if (paragraph.length) break;
            continue;
        }
        paragraph.push(line.trim());
    }
    const first = paragraph.join(" ");
    const sentence = /^.*?[.!?](?=\s|$)/u.exec(first)?.[0] ?? first;
    const rights = lines
        .map((line) => /^Rights:\s*(\S+?)\.?\s*$/u.exec(line)?.[1])
        .find((value) => value);
    return { title: sentence, rights: rights ?? "" };
}

/**
 * The package's own rights for its pictures: the nearest record of the
 * `images/` root.
 *
 * @param {string} assetsBase - The package's asset directory.
 * @returns {{attribution: string[], license: string}} Blank when the package
 *   states none.
 */
function packageImageRights(assetsBase) {
    const file = path.join(assetsBase, "images", "provenance.yaml");
    let record;
    try {
        record = YAML.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return { attribution: [], license: "" };
    }
    const attribution = [record?.attribution]
        .flat()
        .filter((entry) => typeof entry === "string" && entry.trim());
    return {
        attribution,
        license: typeof record?.license === "string" ? record.license.trim() : "",
    };
}

/**
 * The master a composed recipe names, among the identified masters.
 *
 * @param {Map<string, any>|Iterable<any>} identified - The `identified` map of `collectArtMasters`.
 * @param {{path: string, sha256: string}} wanted - The recipe's master.
 * @returns {{master?: any, rule?: string, message?: string}} The master, or why not.
 */
function masterOf(identified, wanted) {
    const list = [...(identified instanceof Map ? identified.values() : (identified ?? []))].filter(
        (master) => master.identity?.path === wanted.path,
    );
    if (!list.length)
        return {
            rule: "image-recipe.master-path-unknown",
            message: `no master at ${wanted.path} among the collected masters`,
        };
    const master = list.find((entry) => entry.identity.sha256 === wanted.sha256);
    if (!master)
        return {
            rule: "image-recipe.master-checksum-mismatch",
            message: `the master at ${wanted.path} has checksum ${list[0].identity.sha256}, not the pinned ${wanted.sha256}`,
        };
    return { master };
}

/**
 * The deployed path of a recipe's picture: `images/<name>.<format>`.
 *
 * @param {import("./image-recipes.mjs").ImageRecipe} recipe - The recipe.
 * @returns {string} The path under the package's asset directory.
 */
export function recipeAssetPath(recipe) {
    return `images/${recipe.name}.${recipe.format}`;
}

/**
 * One asset record for each recipe.
 *
 * The records have the shape of {@link module:engine/art-masters.masterAssetRecords}'s,
 * so the index, the stage, the website set and the book read them as they read
 * any picture. `asset.width` and `asset.height` are the `screen` render's size.
 *
 * @param {readonly import("./image-recipes.mjs").ImageRecipe[]} recipes - Validated recipes.
 * @param {object} options
 * @param {Map<string, any>|Iterable<any>} [options.identified] - The identified masters.
 * @param {string} options.assetsBase - The package's asset directory.
 * @param {{images?: {sizes?: object}}} [options.config] - The configuration whose `images.sizes` fix the screen size.
 * @returns {{records: Record<string, any>[], findings: object[]}} The records and
 *   the findings of the recipes that got none.
 */
export function recipeAssetRecords(recipes, { identified, assetsBase, config = {} }) {
    const records = [];
    const findings = [];
    const rights = packageImageRights(assetsBase);
    for (const recipe of recipes) {
        const tuple = readCanonicalKey(recipe.address);
        const stop = (rule, message) =>
            findings.push({
                file: recipe.file,
                severity: referenceSeverity(rule),
                rule,
                message: `${recipe.address}: ${message}`,
                address: recipe.address,
            });
        const header = recipeHeader(recipe.file);
        const license = header.rights || rights.license;
        if (!license) {
            stop(
                "image-recipe.provenance-missing",
                "the recipe states no licence; add a `# Rights: <licence>.` line to its header or " +
                    "a `license` to `images/provenance.yaml`",
            );
            continue;
        }
        let creators = [];
        let ai = false;
        let subject = DRAWN_SUBJECT;
        let kind = null;
        let source = `the recipe ${path.basename(recipe.file)}`;
        if (recipe.kind === "composed") {
            const found = masterOf(identified, /** @type {any} */ (recipe.master));
            if (!found.master) {
                stop(/** @type {string} */ (found.rule), /** @type {string} */ (found.message));
                continue;
            }
            const record = found.master.record ?? {};
            creators = Array.isArray(record.creator) ? record.creator : [];
            ai = provenanceAi(record) === true;
            subject = record.subject ?? DRAWN_SUBJECT;
            kind = record.kind ?? null;
            const masterLicense = record.license ? `, licensed ${record.license}` : "";
            source += ` and the master ${found.master.identity.path}${masterLicense}`;
        }
        const attribution = [...new Set([...creators, ...rights.attribution])];
        const size = renderedSize(recipe.size, "screen", config.images?.sizes, recipe.longEdge);
        const notes = [header.title, `Built by the build from ${source}.`]
            .filter(Boolean)
            .join(" ");
        records.push({
            package: tuple.package,
            type: tuple.type,
            shortcode: tuple.shortcode,
            address: { canonical: renderAddress(tuple) },
            asset: {
                path: recipeAssetPath(recipe),
                attribution,
                source: "",
                ai,
                subject,
                kind,
                nonAiAlternative: null,
                license,
                notes,
                role: "",
                width: size.width,
                height: size.height,
            },
        });
    }
    return { records, findings };
}

/**
 * Whether the configured recipe directory holds any recipe file, valid or not.
 *
 * A build that has recipes needs the content session, whose index holds the
 * encodings and the records that stand for the recipes.
 *
 * @param {object} config - The resolved configuration.
 * @returns {boolean} True when a file there is read as a recipe.
 */
export function hasImageRecipes(config) {
    if (!config?.images?.recipes) return false;
    const loaded = loadConfiguredImageRecipes(/** @type {any} */ (config));
    return loaded.recipes.length > 0 || loaded.findings.length > 0;
}

/**
 * The recipes of a configuration, with the records that stand for them.
 *
 * @param {object} config - The resolved configuration.
 * @param {object} [options]
 * @param {Map<string, any>|Iterable<any>} [options.identified] - The identified masters.
 * @param {string} [options.assetsBase] - The asset directory; the configured one by default.
 * @returns {{recipes: import("./image-recipes.mjs").ImageRecipe[], records: Record<string, any>[], findings: object[]}}
 *   Nothing when the configuration names no recipe directory or the directory
 *   does not exist.
 */
export function recipesFor(config, { identified, assetsBase } = {}) {
    if (!config?.images?.recipes) return { recipes: [], records: [], findings: [] };
    const loaded = loadConfiguredImageRecipes(/** @type {any} */ (config));
    const made = recipeAssetRecords(loaded.recipes, {
        identified,
        assetsBase: assetsBase ?? config.paths?.assets ?? config.rootDir,
        config,
    });
    return {
        recipes: loaded.recipes.filter(
            (recipe) =>
                !made.findings.some(
                    (finding) =>
                        finding.rule === "image-recipe.master-path-unknown" &&
                        finding.address === recipe.address,
                ),
        ),
        records: made.records,
        findings: [...loaded.findings, ...made.findings],
    };
}

/**
 * The compiled encodings a recipe set needs, or none when the fonts are not
 * available. A recipe that needs a face reports the missing fonts itself.
 *
 * @param {readonly Record<string, any>[]} records - The index records.
 * @param {object} config - The resolved configuration.
 * @returns {Map<string, any>} The encodings by address.
 */
function compiledEncodings(records, config) {
    try {
        const fonts = resolveScriptFonts(config.rootDir, config);
        if (!fonts) return new Map();
        return encodingsFromRecords(records, config, fonts).encodings;
    } catch {
        return new Map();
    }
}

/**
 * Render every recipe under one profile into a directory.
 *
 * @param {string} profile - `foundry`, `website` or `book`.
 * @param {object} options
 * @param {object} options.config - The resolved configuration.
 * @param {readonly import("./image-recipes.mjs").ImageRecipe[]} options.recipes - The recipes.
 * @param {Map<string, any>|Iterable<any>} [options.identified] - The identified masters.
 * @param {readonly Record<string, any>[]} [options.records] - The index records, which hold the encoding notes.
 * @param {string} options.outDir - The directory to write into.
 * @returns {Promise<{files: Map<string, string>, outputs: import("./image-recipe-render.mjs").RecipeOutput[],
 *   findings: object[]}>} The written files by address, the outputs and the findings.
 */
export async function renderRecipeSet(
    profile,
    { config, recipes, identified, records = [], outDir },
) {
    if (!recipes.length) return { files: new Map(), outputs: [], findings: [] };
    const result = await renderImageRecipes(recipes, profile, {
        rootDir: config.rootDir,
        config,
        masters: identified,
        encodings: compiledEncodings(records, config),
        outDir,
    });
    const files = new Map(result.outputs.map((output) => [output.address, output.file]));
    return { files, outputs: result.outputs, findings: result.findings };
}
