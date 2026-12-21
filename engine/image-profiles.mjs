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
 * The **image profiles**: the three sets of pictures a build makes from its
 * masters.
 *
 * A profile fixes three things: whether machine-generated (AI) masters are
 * allowed, the resolution class of the derivatives, and where the derivatives
 * go.
 *
 * | Profile   | AI masters | Resolution | Output                                        |
 * | --------- | ---------- | ---------- | --------------------------------------------- |
 * | `foundry` | refused    | `screen`   | inside the system ZIP                         |
 * | `website` | allowed    | `screen`   | a ZIP with a `.sha256`, read by `cdn publish` |
 * | `book`    | allowed    | `book`     | made during the PDF build and thrown away     |
 *
 * **Unknown AI status counts as non-AI.** A master whose record states no AI
 * status, and whose source type does not state one, is a non-AI master in
 * every profile. {@link isAiMaster} is the one place that decides it, so no
 * caller reads an unstated status in its own way.
 *
 * @module
 */

import { provenanceAi } from "./art-provenance-core.mjs";

/**
 * One image profile.
 *
 * @typedef {object} ImageProfile
 * @property {"foundry"|"website"|"book"} name - The profile's name.
 * @property {boolean} allowAi - Whether machine-generated masters may appear.
 * @property {"screen"|"book"} resolution - The resolution class of its derivatives.
 * @property {"system-zip"|"website-zip"|"discarded"} output - Where its derivatives go:
 *   inside the system ZIP, in a website ZIP beside a `.sha256`, or nowhere,
 *   because they are removed after the PDF is built.
 */

/**
 * The profiles, by name.
 *
 * @type {Readonly<{foundry: Readonly<ImageProfile>, website: Readonly<ImageProfile>, book: Readonly<ImageProfile>}>}
 */
export const IMAGE_PROFILES = Object.freeze({
    foundry: Object.freeze({
        name: "foundry",
        allowAi: false,
        resolution: "screen",
        output: "system-zip",
    }),
    website: Object.freeze({
        name: "website",
        allowAi: true,
        resolution: "screen",
        output: "website-zip",
    }),
    book: Object.freeze({
        name: "book",
        allowAi: true,
        resolution: "book",
        output: "discarded",
    }),
});

/**
 * The profile names, in declaration order.
 *
 * @type {readonly string[]}
 */
export const IMAGE_PROFILE_NAMES = Object.freeze(Object.keys(IMAGE_PROFILES));

/**
 * A profile by name.
 *
 * @param {string} name - `foundry`, `website` or `book`.
 * @returns {Readonly<ImageProfile>} The profile.
 * @throws {Error} For any other name.
 */
export function imageProfile(name) {
    if (!Object.hasOwn(IMAGE_PROFILES, name))
        throw new Error(
            `unknown image profile \`${name}\`; the profiles are ${IMAGE_PROFILE_NAMES.join(", ")}`,
        );
    return IMAGE_PROFILES[name];
}

/**
 * Whether a master is machine-generated.
 *
 * Only an explicit `true` is AI. An unstated status (`null` or `undefined`) is
 * non-AI.
 *
 * @param {unknown} ai - The master's AI status as its record states it.
 * @returns {boolean} True only when the status is `true`.
 */
export function isAiMaster(ai) {
    return ai === true;
}

/**
 * Whether a profile admits a master with the given AI status.
 *
 * @param {Readonly<ImageProfile>} profile - The profile.
 * @param {unknown} ai - The master's AI status as its record states it.
 * @returns {boolean} True when the master is non-AI, or the profile allows AI.
 */
export function profileAdmits(profile, ai) {
    return profile.allowAi || !isAiMaster(ai);
}

/**
 * Select the entries one profile admits.
 *
 * @template T
 * @param {Iterable<T>} entries - Masters, or asset records.
 * @param {Readonly<ImageProfile>|string} profile - The profile, or its name.
 * @param {(entry: T) => unknown} aiOf - Reads one entry's AI status.
 * @returns {T[]} The admitted entries, in their given order.
 */
export function selectForProfile(entries, profile, aiOf) {
    const chosen = typeof profile === "string" ? imageProfile(profile) : profile;
    return [...entries].filter((entry) => profileAdmits(chosen, aiOf(entry)));
}

/**
 * Select the masters one profile admits.
 *
 * A master bound to a pinned index takes its AI status from the index row; any
 * other master takes it from its own embedded record.
 *
 * @param {Map<string, {record: object, indexed?: {ai?: unknown}}>} masters -
 *   Collected masters, by key.
 * @param {Readonly<ImageProfile>|string} profile - The profile, or its name.
 * @returns {Map<string, object>} The admitted masters, in their given order.
 */
export function selectMastersForProfile(masters, profile) {
    const chosen = typeof profile === "string" ? imageProfile(profile) : profile;
    return new Map(
        [...masters].filter(([, master]) =>
            profileAdmits(chosen, master.indexed ? master.indexed.ai : provenanceAi(master.record)),
        ),
    );
}
