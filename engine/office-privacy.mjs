/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isAddressTuple, parseAddress, readCanonicalKey } from "./address.mjs";
import { formatDiagnostic } from "./diagnostics.mjs";
import { secretBodies } from "./standings.mjs";

const identity = (item) =>
    item?.package && item?.type && item?.shortcode ?
        [item.package, item.type, item.shortcode]
            .map((value) => String(value).toLowerCase())
            .join("-")
    :   "";

/** Refuse public publication of an office roster that reveals a secret member. */
export function assertPublicOfficePrivacy(records) {
    const secret = new Set();
    const types = new Set(["being", "affiliation"]);
    const packages = new Set(records.map((record) => record.package).filter(Boolean));
    for (const record of records) {
        if (record.type !== "being") continue;
        const member = identity(record);
        if (!member) continue;
        for (const address of secretBodies(record.data?.affiliations, {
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
                    rule: "affiliation.office-holder-secret",
                    message: `office ${office} names a holder whose membership in this body is secret`,
                };
                throw new Error(formatDiagnostic(finding));
            }
        }
    }
}
