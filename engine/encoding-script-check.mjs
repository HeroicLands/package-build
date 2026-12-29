/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
