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
 * The stamp a check build leaves on its output.
 *
 * `package-build content check` runs the whole content build with SQL answered
 * only for explicitly selected notes. Its index and packs hold placeholders
 * for unanswered tables. It writes {@link CHECK_BUILD_MARKER} into the package's `build/`
 * directory and into the content index directory. `release` and `deploy` read
 * that output, so each calls {@link assertNotCheckBuild} first and refuses a
 * stamped tree. A complete `content build` removes both stamps.
 *
 * @module engine/check-build
 */

import fs from "node:fs";
import path from "node:path";

/** The file name of the stamp. */
export const CHECK_BUILD_MARKER = "CHECK-BUILD";

/**
 * The text of the stamp.
 * @param {string} contentPackage - The package the check build belongs to.
 * @returns {string} The stamp's contents.
 */
export function checkBuildMarkerText(contentPackage) {
    return (
        `${contentPackage}: check build. SQL coverage is limited to selected notes, so this ` +
        `output is not valid for release.\n`
    );
}

/**
 * The stamp in a directory.
 * @param {string} dir - A build output directory.
 * @returns {string} The absolute path of its stamp.
 */
export function checkBuildMarker(dir) {
    return path.resolve(dir, CHECK_BUILD_MARKER);
}

/**
 * Stamp a directory as check-build output.
 * @param {string} dir - The output directory, created when absent.
 * @param {string} contentPackage - The package the check build belongs to.
 * @returns {string} The stamp written.
 */
export function writeCheckBuildMarker(dir, contentPackage) {
    fs.mkdirSync(dir, { recursive: true });
    const file = checkBuildMarker(dir);
    fs.writeFileSync(file, checkBuildMarkerText(contentPackage));
    return file;
}

/**
 * Remove a directory's stamp, where it has one.
 * @param {string} dir - The output directory.
 * @returns {void}
 */
export function clearCheckBuildMarker(dir) {
    fs.rmSync(checkBuildMarker(dir), { force: true });
}

/**
 * The directories a check build stamps: the package's `build/` directory and
 * the content index directory.
 * @param {{rootDir?: string, paths?: {contentIndex?: string}}} [config] - A resolved content configuration.
 * @returns {string[]} The absolute directories, without repeats.
 */
export function checkBuildDirectories(config) {
    return [
        ...new Set(
            [
                config?.rootDir ? path.join(config.rootDir, "build") : undefined,
                config?.paths?.contentIndex,
            ]
                .filter((dir) => typeof dir === "string" && dir)
                .map((dir) => path.resolve(dir)),
        ),
    ];
}

/**
 * The stamps present among some directories.
 * @param {readonly (string|undefined)[]} dirs - The directories to look in.
 * @returns {string[]} The absolute paths of the stamps found.
 */
export function checkBuildMarkers(dirs) {
    return [...new Set(dirs.filter(Boolean).map((dir) => checkBuildMarker(String(dir))))].filter(
        (file) => fs.existsSync(file),
    );
}

/**
 * Refuse to release or deploy check-build output.
 * @param {string} action - What the caller would do, such as `release`.
 * @param {readonly (string|undefined)[]} dirs - The directories whose output the caller reads.
 * @returns {void}
 * @throws {Error} When any of them carries the stamp.
 */
export function assertNotCheckBuild(action, dirs) {
    const found = checkBuildMarkers(dirs);
    if (!found.length) return;
    throw new Error(
        `${action} refused: ${found.map((file) => path.relative(process.cwd(), file) || file).join(", ")} ` +
            `marks this output as a check build, which has limited SQL coverage and is not valid ` +
            `for release. Run \`package-build content build\` first.`,
    );
}
