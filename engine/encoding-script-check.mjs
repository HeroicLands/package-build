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

import { parseAddress, renderAddress, isAddressTuple } from "./address.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";

/**
 * Check that an encoding's optional script names a script skill.
 * @param {{file:string, raw?:string, fm?:Record<string, any>}} note - Encoding note.
 * @param {{index?:any, addressContext?:any}} [context] - Reference lookup and defaults.
 * @returns {object[]} Located findings.
 */
export function checkEncodingScript(note, { index, addressContext } = {}) {
    const value = note.fm?.data?.script;
    if (value == null || !index?.addressHit) return [];
    const address = parseAddress(value, { ...addressContext, type: "skill" }, { declared: true });
    if (!isAddressTuple(address) || address.type !== "skill") return [];
    const hit = index.addressHit(renderAddress(address));
    if (!hit) return [];
    const target = hit.fm ?? hit;
    if (target.type === "skill" && target.subType === "script") return [];
    return [
        {
            rule: "encoding.script-not-skill",
            file: note.file,
            ...positionOfFrontmatterPath(note.raw ?? "", ["data", "script"]),
            severity: "error",
            message: `\`data.script\` names ${renderAddress(address)}, which is not a script skill`,
        },
    ];
}
