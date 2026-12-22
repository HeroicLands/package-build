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
 * How a build names a master: by **repository path** and **checksum**.
 *
 * The `art` repository holds masters under `assets/masters/ai/` and
 * `assets/masters/non-ai/`, in directories that group them, each named by the
 * slug of its `hl:Name`, and no master carries an address. A consuming build
 * refers to a master by its path in that repository and by the SHA-256 of its
 * bytes at the release it pins:
 *
 * ```text
 * assets/masters/non-ai/doors/oak-door.png#sha256:<64 hex digits>
 * ```
 *
 * The path says which master; the checksum says which bytes. A path whose
 * bytes differ from the pinned checksum is a different master and is refused.
 *
 * A master under the `icons/` directory of either folder is an **icon**. Its
 * name is its file name without the extension, whatever directories sit
 * between, and a build that holds the master addresses it as an icon of the
 * consuming package by that name.
 *
 * @module
 */

import { createHash } from "node:crypto";
import path from "node:path";

import { isAddressSegment } from "./address-charset.mjs";

/**
 * A repository master path: an AI folder, any grouping directories, and a slug
 * file name with a `.png` or `.svg` extension.
 */
const MASTER_PATH =
    /^assets\/masters\/(?:ai|non-ai)\/(?:[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|svg)$/u;

/** A master path under the `icons/` directory of an AI folder, capturing the file stem. */
const ICON_PATH = /^assets\/masters\/(?:ai|non-ai)\/icons\/(?:[^/]+\/)*([^/]+)\.(?:png|svg)$/u;

/** A master reference: a repository path and a lowercase SHA-256. */
const REFERENCE = /^(assets\/masters\/[^#]+)#sha256:([0-9a-f]{64})$/u;

/**
 * Whether a string is the repository path of a master: `assets/masters/ai/` or
 * `assets/masters/non-ai/`, then any directories named by letters, digits and
 * hyphens, then a lowercase slug and a `.png` or `.svg` extension.
 *
 * @param {unknown} value - A candidate path.
 * @returns {boolean} True for a master path.
 */
export function isMasterPath(value) {
    return typeof value === "string" && MASTER_PATH.test(value);
}

/**
 * The icon name of a master path: the file stem of a master under
 * `assets/masters/ai/icons/` or `assets/masters/non-ai/icons/`.
 *
 * A stem that is not lowercase letters and digits cannot be a shortcode, so a
 * master with such a stem has no icon name.
 *
 * @param {unknown} value - A candidate master path.
 * @returns {string|null} The icon name, or `null` for a path that is not an
 *   icon master or whose stem is not a shortcode.
 */
export function masterIconName(value) {
    if (!isMasterPath(value)) return null;
    const stem = ICON_PATH.exec(/** @type {string} */ (value))?.[1];
    return isAddressSegment(stem) ? /** @type {string} */ (stem) : null;
}

/**
 * The repository path of a master file under the root that holds it.
 *
 * @param {string} root - The directory that is the repository root, such as an
 *   extracted release archive.
 * @param {string} file - The master file inside it.
 * @returns {string} The path relative to the root, with `/` separators.
 */
export function masterRepositoryPath(root, file) {
    return path.relative(root, file).split(path.sep).join("/");
}

/**
 * The SHA-256 of a master's bytes.
 *
 * @param {Buffer|Uint8Array} bytes - The master's bytes.
 * @returns {string} Lowercase hex.
 */
export function masterChecksum(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}

/**
 * A master's identity: its repository path and the checksum of its bytes.
 *
 * @typedef {object} MasterIdentity
 * @property {string} path - The repository path, `/`-separated.
 * @property {string} sha256 - The lowercase hex SHA-256 of the master's bytes.
 */

/**
 * The reference string for an identity, `<path>#sha256:<hex>`.
 *
 * @param {MasterIdentity} identity - The identity.
 * @returns {string} The reference.
 */
export function masterReference({ path: repositoryPath, sha256 }) {
    return `${repositoryPath}#sha256:${sha256}`;
}

/**
 * Read a reference string back into an identity.
 *
 * @param {unknown} value - A candidate reference.
 * @returns {MasterIdentity|null} The identity, or `null` when the value is not
 *   a reference to a master path with a SHA-256.
 */
export function parseMasterReference(value) {
    const match = typeof value === "string" ? REFERENCE.exec(value) : null;
    if (!match || !isMasterPath(match[1])) return null;
    return { path: match[1], sha256: match[2] };
}

/**
 * Find the master a reference names among the collected identified masters.
 *
 * The master is the one at the reference's path. Its bytes must hash to the
 * reference's checksum, so a path whose content has changed since the release
 * the reference pins is refused rather than followed.
 *
 * @template {{identity: MasterIdentity}} T
 * @param {Map<string, T>|Iterable<T>} identified - The `identified` map of
 *   `collectArtMasters`, or its masters.
 * @param {string} reference - `<path>#sha256:<hex>`.
 * @returns {T} The master.
 * @throws {Error} When the reference is malformed, no master has its path, or
 *   the master at the path has other bytes.
 */
export function resolveMasterReference(identified, reference) {
    const wanted = parseMasterReference(reference);
    if (!wanted)
        throw new Error(
            `\`${reference}\` is not a master reference; write <path under assets/masters/>#sha256:<64 hex digits>`,
        );
    const masters = identified instanceof Map ? identified.values() : identified;
    for (const master of masters) {
        if (master.identity.path !== wanted.path) continue;
        if (master.identity.sha256 !== wanted.sha256)
            throw new Error(
                `master ${wanted.path} has checksum ${master.identity.sha256}, not the pinned ${wanted.sha256}`,
            );
        return master;
    }
    throw new Error(`no master at ${wanted.path} in the supplied roots`);
}
