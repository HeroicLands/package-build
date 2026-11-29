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
import assert from "node:assert/strict";

/** The exact consumer source commit compiled by the proof. */
export const CONSUMER_SHA = "d76d45d2868cc859f72b4f9094174b50d8d19974";
/** The retained annotated tag naming the consumer source. */
export const CONSUMER_REF = "refs/tags/consumer-proof-source/722-d76d45d2";
/** The required annotated tag object before peeling to its commit. */
export const CONSUMER_TAG_OBJECT = "47b5b976dbe558a0ab4e1317df8e7b428961d892";
/** The required integrity of the installed font package. */
export const FONT_INTEGRITY =
    "sha512-q78umo5+P35zGinnK8RRp+mB49v8txV0/sq6qcK/FN23ySlUbA3/WKMHzrYz5ZKpkRk9fo+dtZNGFrQVSB3z6g==";
/** The assertions required in a successful proof receipt. */
export const ASSERTIONS = [
    "source-provenance",
    "installed-candidate",
    "font-provenance",
    "core-guard",
    "duplicate-guard",
    "conservation-guard",
    "full-compile",
    "dictionary",
    "conversion",
    "check-roman",
    "serialization",
    "display",
    "metre",
    "source-mapping",
    "literal-roundtrip",
    "unchanged-content",
    "compiled-passage",
];

/** The retained annotated tag, peeled commit and checkout identify the same fixed source. */
export function requireRetainedSource(source) {
    assert.deepEqual(
        source,
        {
            ref: CONSUMER_REF,
            tagObject: CONSUMER_TAG_OBJECT,
            commit: CONSUMER_SHA,
            head: CONSUMER_SHA,
        },
        "The lexical sense proof requires its exact retained source tag and commit",
    );
    return source;
}

/** A required consumer proof has a complete successful receipt for this exact candidate. */
export function requireReceipt(receipt, candidate) {
    assert.match(candidate ?? "", /^[0-9a-f]{40}$/);
    assert.equal(receipt.status, "passed");
    assert.equal(receipt.candidate, candidate);
    assert.equal(receipt.consumer, CONSUMER_SHA);
    requireRetainedSource(receipt.retainedSource);
    assert.equal(receipt.fonts.version, "2.0.0");
    assert.equal(receipt.fonts.integrity, FONT_INTEGRITY);
    assert.match(receipt.archiveSha256, /^[0-9a-f]{64}$/);
    for (const name of ASSERTIONS) assert.equal(receipt.assertions[name], true, name);
    for (const name of ["inputs", "outputs"]) {
        assert.ok(Object.keys(receipt[name]).length > 0, `${name}: no retained hashes`);
        for (const hash of Object.values(receipt[name])) assert.match(hash, /^[0-9a-f]{64}$/);
    }
    for (const command of [
        "npm run build:db",
        "Jurthati guards",
        "unmarked duplicate",
        "changed sense",
    ])
        assert.ok(
            receipt.commands.some((item) => item.label === command && item.accepted === true),
            command,
        );
    assert.ok(receipt.overlay?.original && receipt.overlay?.entries?.length === 2);
    assert.ok(receipt.overlay.guard && receipt.overlay.encoding);
    assert.ok(receipt.protectedFiles > 0);
    return receipt;
}
