/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The masters and components a package collects from its artwork inputs, with
 * the icon masters and vendored icons it ships.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import { canonicalKey } from "./address.mjs";
import { collectArtMasters } from "./art-masters.mjs";
import { isErrorFinding } from "./reference-warnings.mjs";
import { captureContentSources } from "./content-sources.mjs";
import { referencedIconShortcodes } from "./game-icons.mjs";
import { configSourcePath, locateConfigError } from "./pack-config.mjs";

/**
 * The icon shortcodes a package names: in its notes and other captured
 * sources, in its configuration file, and in the default image of each item
 * type.
 *
 * @param {object} config - The resolved build configuration.
 * @param {ReadonlyMap<string, {raw: string}>} sources - Captured sources by file.
 * @returns {Set<string>} The shortcodes.
 */
function packageIconNames(config, sources) {
    const notes = [];
    const texts = [];
    for (const [file, source] of sources)
        (/\.(?:md|markdown)$/iu.test(file) ? notes : texts).push(source.raw);
    const file = configSourcePath(config);
    if (file && fs.existsSync(file)) texts.push(fs.readFileSync(file, "utf8"));
    texts.push(...Object.values(config.itemArt ?? {}));
    for (const table of Object.values(config.itemArtBySystem ?? {}))
        texts.push(...Object.values(table));
    return referencedIconShortcodes({ notes, texts }, config);
}

/**
 * Select the icons one shipping option ships.
 *
 * @param {{ship?: "named"|"all", include?: readonly string[]} | undefined} option - `art.icons` or `art.gameIcons`.
 * @param {ReadonlySet<string>} named - The icon shortcodes the package names.
 * @returns {Set<string> | "all"} The shortcodes to ship, or every icon.
 */
function shippedIcons(option, named) {
    if (option?.ship === "all") return "all";
    return new Set([...named, ...(option?.include ?? [])]);
}

/**
 * Refuse an `include` entry that names no icon the collection holds.
 *
 * @param {object} config - The resolved build configuration.
 * @param {Map<string, Record<string, any>>} masters - The collected masters by address.
 * @param {"icons"|"gameIcons"} key - The shipping option.
 * @throws {TypeError} Located at the entry, with the option's include rule.
 */
function assertIncludedIcons(config, masters, key) {
    const [mark, holder, rule] =
        key === "icons" ?
            ["artIcon", "the icon masters of the artwork inputs", "config.art-icons-include"]
        :   ["gameIcon", "the vendored icons in `art.archives`", "config.art-game-icons-include"];
    for (const [index, name] of (config.art?.[key]?.include ?? []).entries()) {
        const address = canonicalKey(config.contentPackage, "none", "icon", name);
        if (masters.get(address)?.[mark]) continue;
        const field = `art.${key}.include[${index}]`;
        const error = Object.assign(
            new TypeError(
                `package-build config: \`${field}\` names \`${name}\`, which is absent from ${holder}.`,
            ),
            { field, rule },
        );
        throw locateConfigError(error, configSourcePath(config));
    }
}

/**
 * Collect a package's masters and components.
 *
 * Every caller that reads master roots collects them here, so the index, the
 * note tree and the Foundry build publish the same icons. The icon masters
 * and vendored icons that ship are chosen by `art.icons` and `art.gameIcons`
 * from the shortcodes the package names, as
 * {@link module:engine/game-icons.referencedIconShortcodes} reads them. When
 * the caller passes no captured sources, the content tree is read for them.
 * An `include` entry naming no collected icon is a located configuration
 * error, raised once collection reports no finding. `art.gameIcons.include`
 * is checked only when the caller collects the archives' vendored icons.
 *
 * @param {readonly string[]} roots - Private master roots or extracted archives.
 * @param {object} config - The resolved build configuration.
 * @param {{componentRoots?: readonly string[], sources?: ReadonlyMap<string, {raw: string}>, contentBase?: string, assetsBase?: string, skipDirectories?: readonly string[], gameIcons?: {scratch: ReadonlyMap<string, string>}}} [options] -
 *   Component roots; the captured sources, or the content root, assets root
 *   and directory scope to capture them from; and the private directory of
 *   each archive root, as `collectArtMasters` takes it.
 * @returns {ReturnType<typeof collectArtMasters>} Masters, components,
 *   findings and input paths.
 * @throws {TypeError} When an `include` entry names no collected icon.
 */
export function collectPackageArtMasters(
    roots,
    config,
    {
        componentRoots = [],
        sources,
        contentBase = config.paths?.content,
        assetsBase = config.paths?.assets,
        skipDirectories = config.skipDirectories ?? [],
        gameIcons,
    } = {},
) {
    let named = new Set();
    if (roots.length || componentRoots.length) {
        const captured =
            sources ??
            (contentBase ?
                captureContentSources(
                    path.resolve(contentBase),
                    path.resolve(assetsBase ?? contentBase),
                    skipDirectories,
                ).sources
            :   new Map());
        named = packageIconNames(config, captured);
    }
    const collected = collectArtMasters(roots, config.contentPackage, {
        componentRoots,
        icons: { referenced: shippedIcons(config.art?.icons, named) },
        gameIcons: gameIcons && {
            scratch: gameIcons.scratch,
            referenced: shippedIcons(config.art?.gameIcons, named),
        },
    });
    // A broken archive can prevent collection of a listed icon. Report the archive error first.
    if (!collected.findings.some(isErrorFinding)) {
        if (roots.length || componentRoots.length)
            assertIncludedIcons(config, collected.masters, "icons");
        if (gameIcons) assertIncludedIcons(config, collected.masters, "gameIcons");
    }
    return collected;
}
