/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isAddressTuple, parseAddress, readCanonicalKey } from "./address.mjs";
import { formatDiagnostic } from "./diagnostics.mjs";
import { officeBodyKey as identity } from "./office-holders.mjs";
import { spoilerBodies } from "./standings.mjs";

/** Refuse public publication of an office roster that reveals a secret member. */
export function assertPublicOfficePrivacy(records) {
    const secret = new Set();
    const types = new Set(["being", "affiliation"]);
    const packages = new Set(records.map((record) => record.package).filter(Boolean));
    for (const record of records) {
        if (record.type !== "being") continue;
        const member = identity(record);
        if (!member) continue;
        for (const address of spoilerBodies(record.data?.affiliations, {
            package: record.package,
            types,
            packages,
        })) {
            const body = identity(readCanonicalKey(address));
            if (body) secret.add(`${body}|${member}`);
        }
    }
    if (!secret.size) return;
    for (const record of records) {
        if (record.type !== "affiliation") continue;
        const body = identity(record);
        for (const [office, value] of Object.entries(record.data?.governance?.offices ?? {})) {
            if (!Array.isArray(value?.holders)) continue;
            for (const holder of value.holders) {
                const tuple =
                    isAddressTuple(holder?.being) ?
                        holder.being
                    :   parseAddress(holder?.being, {
                            package: record.package,
                            system: "note",
                            type: "being",
                            types,
                            packages,
                        });
                if (!body || !secret.has(`${body}|${identity(tuple)}`)) continue;
                const finding = {
                    file:
                        typeof record.file === "string" ?
                            record.file
                        :   (record.file?.path ?? record.path ?? "content"),
                    severity: "error",
                    rule: "affiliation.office-holder-spoiler",
                    message: `office ${office} names a holder whose membership in this body is marked as a spoiler`,
                };
                throw new Error(formatDiagnostic(finding));
            }
        }
    }
}
