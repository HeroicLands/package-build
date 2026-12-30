/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadPackageBuildConfig } from "../config.mjs";
import { loadPackConfig, packConfigPath } from "./pack-config.mjs";
import { checkForeignAssetBindings } from "./asset-bindings.mjs";
import { emitDiagnostic, formatDiagnostic, positionOfYamlPath } from "./diagnostics.mjs";
import { stageAssets } from "../stage.mjs";
import {
    DEPLOYED_ASSET_TYPES,
    deployedAssetPath,
    rowsStagingPictureRoots,
    stagePackageAssets,
} from "./asset-shipping.mjs";
import { baseStyleStageEntry } from "./base-styles.mjs";
import { phoneticAssetEntries } from "./phonetic-fonts.mjs";
import { checkScriptFonts, copyScriptFonts, STAGED_FONTS_DIR } from "./script-font-delivery.mjs";
import { createContentSession } from "./content-session.mjs";
import { privateArtRoots } from "./art-inputs.mjs";
import {
    assertPrivateArtRoots,
    assertSeparateArtRoots,
    shippingAssetRecords,
} from "./art-masters.mjs";
import { masterReference } from "./art-master-identity.mjs";
import { renderArtMasters } from "./art-master-render.mjs";
import { artPackageNames } from "./art-packages.mjs";
import { isErrorFinding } from "./reference-warnings.mjs";
import { hasImageRecipes, recipesFor, renderRecipeSet } from "./image-recipe-build.mjs";

/**
 * A finding for each `packageBuild.assets` row that would stage a picture root
 * itself, located at the row's `from` when the configuration is YAML.
 *
 * @param {readonly {from: string, to: string}[]} rows - The configured rows.
 * @param {{rootDir: string, assetsBase: string}} opts - Where they resolve.
 * @returns {object[]} The findings.
 */
function pictureRootRowFindings(rows, { rootDir, assetsBase }) {
    const offending = rowsStagingPictureRoots(rows, { rootDir, assetsBase });
    if (!offending.length) return [];
    const file = packConfigPath();
    const text =
        file.endsWith(".yaml") || file.endsWith(".yml") ? fs.readFileSync(file, "utf8") : "";
    return offending.map(({ index, from, root }) => ({
        file,
        ...(text ? positionOfYamlPath(text, ["packageBuild", "assets", index, "from"]) : {}),
        severity: "error",
        rule: "config.asset-row-picture-root",
        message:
            `\`packageBuild.assets[${index}]\` copies \`${from}\`, which reaches ${root}/ — ` +
            "the stage copies the icon and image roots itself, flat and filtered by " +
            "each file's provenance, so a row copying them would ship every file " +
            "unfiltered. Remove the row",
    }));
}

/**
 * The repository's `packageBuild.assetTransform`, loaded.
 *
 * One loader for every command that writes a picture, so the stage and the CDN
 * hold the same bytes for the same file.
 *
 * @param {object} config - The resolved package-build configuration.
 * @returns {Promise<((sourcePath: string) => string|null|undefined)|undefined>}
 *   The transform, or `undefined` when the repository names none.
 */
export async function loadAssetTransform(config) {
    if (!config.assetTransform) return undefined;
    const module = await import(pathToFileURL(config.assetTransform).href).catch((err) => {
        throw new Error(
            `cannot load \`packageBuild.assetTransform\` (${config.assetTransform}): ${err.message}`,
        );
    });
    const transform = module.transform;
    if (typeof transform !== "function") {
        throw new Error(
            `\`packageBuild.assetTransform\` ` +
                `(${config.assetTransform}) exports no \`transform\` ` +
                `function. It must export ` +
                `\`transform(sourcePath) -> string | null\`.`,
        );
    }
    return transform;
}

/**
 * What each collected master adds to its asset record's credit: the source its
 * provenance states, the master reference that stands in when it states none,
 * and the licence text it carries.
 *
 * The master reference is `<repository path>#sha256:<hex>` for a master named
 * by its identity, and its Address for a master that carries its own.
 *
 * @param {ReadonlyMap<string, {record: Record<string, any>, identity?: {path: string, sha256: string}, notice?: {path: string, text: string}}>} masters - Collected masters by address.
 * @returns {Map<string, import("./asset-shipping.mjs").MasterCredit>} By address.
 */
export function masterCredits(masters) {
    const credits = new Map();
    for (const [address, master] of masters) {
        const source = typeof master.record?.source === "string" ? master.record.source : "";
        credits.set(address, {
            ...(source ? { source } : {}),
            reference: master.identity ? masterReference(master.identity) : address,
            ...(master.notice ? { notice: master.notice } : {}),
        });
    }
    return credits;
}

/** True for a path under a directory, including the directory itself. */
function containsPath(parent, target) {
    const relative = path.relative(parent, target);
    return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** A file's identity is independent of the spelling of its path. */
function fileId(stat) {
    return stat && `${stat.dev}:${stat.ino}`;
}

/** Include picture directories reached through links below the asset root. */
function sourceIdentities(sources, assetsBase) {
    const inputs = [
        ...sources,
        ...DEPLOYED_ASSET_TYPES.map(({ root }) => path.join(assetsBase, root)),
    ];
    return new Set(
        inputs
            .map((file) => fileId(fs.statSync(file, { bigint: true, throwIfNoEntry: false })))
            .filter(Boolean),
    );
}

/** Only walk the output tree under the project, stopping before any link. */
function assertRecipeOutput(root, target, inputs = new Set()) {
    const relative = path.relative(root, target);
    if (!relative || !containsPath(root, target))
        throw new Error(`Recipe stage must be inside ${root}: ${target}`);
    let current = root;
    for (const segment of relative.split(path.sep)) {
        current = path.join(current, segment);
        const stat = fs.lstatSync(current, { bigint: true, throwIfNoEntry: false });
        if (!stat) return undefined;
        if (stat.isSymbolicLink()) throw new Error(`Recipe stage refuses a symlink at ${current}`);
        if (inputs.has(fileId(stat)))
            throw new Error(`Recipe stage overlaps an asset source: ${current}`);
        if (current === target) return stat;
    }
}

/**
 * Stage static files, provenance-filtered pictures, base styles and fonts.
 * @param {object} [options]
 * @param {ReturnType<typeof loadPackageBuildConfig>} [options.config]
 * @param {import("../content-config.mjs").ContentBuildConfig} [options.packConfig]
 * @param {import("./content-session.mjs").ContentSession} [options.session]
 */
export async function stagePackageBuildAssets({
    config = loadPackageBuildConfig(),
    packConfig = loadPackConfig(),
    session,
} = {}) {
    const assetsBase = packConfig.paths.assets;
    const hasRecipes = hasImageRecipes(packConfig);
    const stageDir = path.resolve(config.rootDir, config.stageDir);
    const outDir = path.join(config.rootDir, "build", "recipes", "foundry");
    const roots = privateArtRoots(packConfig);
    const sources = [
        assetsBase,
        ...config.assets.map(({ from }) => path.resolve(config.rootDir, from)),
    ];
    const images = path.join(stageDir, "images");
    const checkOutputs = (cleanup = "") => {
        const inputs = sourceIdentities(sources, assetsBase);
        assertRecipeOutput(config.rootDir, stageDir, inputs);
        assertRecipeOutput(config.rootDir, images, inputs);
        assertRecipeOutput(config.rootDir, outDir, inputs);
        assertSeparateArtRoots([stageDir, outDir], sources, "Recipe stage", {
            role: "input",
            inspectChildren: Boolean(cleanup && fs.existsSync(cleanup)),
        });
        if (cleanup) assertRecipeOutput(config.rootDir, cleanup, inputs);
        return inputs;
    };
    if (hasRecipes) checkOutputs();
    assertPrivateArtRoots(roots, sources, { role: "input" });
    assertPrivateArtRoots(roots, [
        path.join(config.rootDir, "build", "art"),
        path.join(config.rootDir, "build", ".cache", "art"),
        path.resolve(config.rootDir, config.stageDir),
        ...config.assets.map(({ to }) =>
            path.resolve(config.rootDir, path.join(config.stageDir, to)),
        ),
    ]);
    const findings = [
        ...pictureRootRowFindings(config.assets, {
            rootDir: config.rootDir,
            assetsBase,
        }),
        ...checkForeignAssetBindings(packConfig, { assets: config.assets }),
    ];
    if (findings.length) {
        const error = new Error(findings.map(formatDiagnostic).join("\n"));
        error.located = true;
        throw error;
    }

    const transform = await loadAssetTransform(config);
    let artSession = session;
    let preparedMasters;
    try {
        const hasMasters = Boolean(
            packConfig.art?.masterRoots?.length || packConfig.art?.archives?.length,
        );
        if (hasMasters || hasRecipes) {
            artSession ??= await createContentSession({ config: packConfig });
            artSession.assertContext({ config: packConfig });
            if (artSession.problems.length) {
                const error = new Error(artSession.problems.map(formatDiagnostic).join("\n"));
                error.located = true;
                throw error;
            }
        }
        if (hasMasters) {
            preparedMasters = await renderArtMasters(
                artSession.masters,
                artSession.records,
                path.join(config.rootDir, "build", "art"),
                path.join(config.rootDir, "build", ".cache", "art"),
            );
        }
        // The pictures the image recipes derive, under the Foundry profile,
        // join the masters' derivatives in the prepared set.
        let recipeAddresses = new Set();
        const reserved = new Set();
        let destinationKey = (file) => file;
        const picturePackages = artPackageNames(packConfig);
        if (hasRecipes) {
            const recipeSet = recipesFor(packConfig, {
                identified: artSession.identified,
                assetsBase,
            });
            assertPrivateArtRoots(roots, [outDir]);
            checkOutputs(outDir);
            fs.rmSync(outDir, { recursive: true, force: true });
            const rendered = await renderRecipeSet("foundry", {
                config: packConfig,
                recipes: recipeSet.recipes,
                identified: artSession.identified,
                records: artSession.records,
                outDir,
            });
            const errors = rendered.findings.filter(isErrorFinding);
            for (const warning of rendered.findings.filter((finding) => !isErrorFinding(finding)))
                emitDiagnostic(warning);
            if (errors.length) {
                const error = new Error(errors.map(formatDiagnostic).join("\n"));
                error.located = true;
                throw error;
            }
            preparedMasters = new Map([...(preparedMasters ?? []), ...rendered.files]);
            recipeAddresses = new Set(recipeSet.recipes.map((recipe) => recipe.address));
            const unavailable = new Set(rendered.findings.map((finding) => finding.address));
            // An unavailable recipe owns its destination even if a static row
            // copies a directory that contains another file by the same name.
            if (unavailable.size) {
                const inputs = checkOutputs(images);
                // Look up both spellings on this volume. A distinct file on a
                // case-sensitive volume remains available to the copy rows.
                fs.mkdirSync(images, { recursive: true });
                const upper = fs.lstatSync(path.join(stageDir, "IMAGES"), {
                    bigint: true,
                    throwIfNoEntry: false,
                });
                if (fileId(upper) === fileId(fs.lstatSync(images, { bigint: true })))
                    destinationKey = (file) => file.toLowerCase();
                for (const record of recipeSet.records) {
                    if (!unavailable.has(record.address?.canonical)) continue;
                    const relative = deployedAssetPath(record, picturePackages);
                    if (!relative) continue;
                    const target = path.resolve(stageDir, relative);
                    if (!containsPath(images, target) || images === target)
                        throw new Error(`Recipe output leaves the stage: ${target}`);
                    reserved.add(destinationKey(target));
                    const authored = fs.statSync(path.join(assetsBase, record.asset.path), {
                        bigint: true,
                        throwIfNoEntry: false,
                    });
                    const existing = assertRecipeOutput(config.rootDir, target, inputs);
                    if (!existing) continue;
                    if (fileId(existing) === fileId(authored))
                        throw new Error(`Recipe stage overlaps an asset source: ${target}`);
                    if (!existing.isFile() || existing.nlink !== 1n)
                        throw new Error(
                            `Recipe stage refuses a linked or irregular file at ${target}`,
                        );
                    fs.unlinkSync(target);
                }
            }
        }

        // `to:` is relative to the staged package root, so a
        // repository's table reads `lang`, not `build/stage/lang`.
        const entries = config.assets.map(({ from, to }) => [from, path.join(config.stageDir, to)]);
        let { entries: count, files } = stageAssets(entries, {
            cwd: config.rootDir,
            transform,
            includeDestination:
                reserved.size ?
                    (destination) => {
                        if (!containsPath(stageDir, destination))
                            throw new Error(
                                `Asset destination leaves the recipe stage: ${destination}`,
                            );
                        assertRecipeOutput(config.rootDir, destination);
                        return !reserved.has(destinationKey(destination));
                    }
                :   undefined,
        });

        // The picture roots, staged by the toolchain rather than by a row:
        // flat, filtered by each file's provenance, and listed in the
        // package's asset set.
        const includePicture = (record) => {
            const address = record.address.canonical;
            if (recipeAddresses.has(address) && !preparedMasters.has(address)) return false;
            if (!reserved.size) return true;
            const relative = deployedAssetPath(record, picturePackages);
            return !relative || !reserved.has(destinationKey(path.resolve(stageDir, relative)));
        };
        const pictures = stagePackageAssets({
            assetsBase,
            contentPackage: packConfig.contentPackage,
            stageDir,
            // The manifest's title names the set; a package with none is
            // named by its content package.
            title:
                typeof config.manifest?.title === "string" && config.manifest.title.trim() ?
                    config.manifest.title
                :   packConfig.contentPackage,
            transform,
            shippingLicenses: config.shippingLicenses,
            preparedMasters,
            records:
                preparedMasters && artSession ?
                    shippingAssetRecords(artSession.records).filter(includePicture)
                :   undefined,
            picturePackages,
            credits: artSession && masterCredits(artSession.masters),
        });
        if (pictures.findings.length) {
            const error = new Error(pictures.findings.map(formatDiagnostic).join("\n"));
            error.located = true;
            throw error;
        }
        files += pictures.staged.length;
        if (pictures.staged.length || pictures.excluded.length) {
            console.log(
                `Pictures: ${pictures.staged.length} staged, ` +
                    `${pictures.excluded.length} left out by provenance.`,
            );
        }

        // Staged in its own pass, without the repository's transform: the
        // sheet is this toolchain's file rather than one of the
        // repository's assets, and a `transform` written to retheme a
        // package's own SVGs has no business being handed it.
        if (config.baseStyles) {
            const staged = stageAssets(
                [baseStyleStageEntry(config.stageDir), ...phoneticAssetEntries(config.stageDir)],
                {
                    cwd: config.rootDir,
                },
            );
            count += staged.entries;
            files += staged.files;
        }

        // The package's fonts, pinned under `fonts` or installed, when either
        // a note sets text in one of their faces, or the fonts register the
        // Rómandon face and the Foundry
        // renderer selects a Rómandon run, which a declared form, a cited
        // word or a non-English language always counts as (see
        // `romandonSelected`): the stylesheet, the WOFF2 files and the
        // licences, which the manifest's `styles` names.
        const fontFindings = checkScriptFonts(packConfig, session);
        if (fontFindings.length) {
            const error = new Error(fontFindings.map(formatDiagnostic).join("\n"));
            error.located = true;
            throw error;
        }
        const fonts = copyScriptFonts(
            packConfig,
            path.resolve(config.rootDir, config.stageDir, STAGED_FONTS_DIR),
            ["woff2"],
            session,
        );
        if (fonts) {
            count += 1;
            files += fonts;
        }
        console.log(`✅ Static assets staged (${count} entries, ${files} files).`);
    } finally {
        if (!session) await artSession?.dispose();
    }
}
