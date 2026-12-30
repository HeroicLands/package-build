/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";

/** The dispatched proof requires these inputs; other runs may opt in. */
export function proofEnabled(env) {
    return env.SOHL_INFO_REQUIRED === "1" || Boolean(env.SOHL_INFO_SOURCE || env.SOHL_INFO_RECEIPT);
}

/** Validate the inputs and tool check before invoking the packed consumer. */
export function requireProofInputs(env, toolProblem) {
    if (!env.SOHL_INFO_SOURCE)
        throw new Error("SOHL_INFO_SOURCE is required for the SoHL Info proof");
    if (!env.SOHL_INFO_RECEIPT)
        throw new Error("SOHL_INFO_RECEIPT is required for the SoHL Info proof");
    if (toolProblem) throw new Error(`SoHL Info proof needs GNU Texinfo: ${toolProblem}`);
}

/** Reject absent, incomplete or unsuccessful proof evidence. */
export function requirePassedReceipt(file) {
    const receipt = JSON.parse(fs.readFileSync(file, "utf8"));
    if (
        receipt.status !== "passed" ||
        !receipt.source ||
        !receipt.producer ||
        !receipt.sourcePage ||
        !receipt.sourceProgram ||
        !receipt.overlay ||
        !receipt.consumerConfiguration ||
        !receipt.inputs?.page ||
        !receipt.inputs?.program ||
        !receipt.inputs?.package ||
        receipt.positive?.status !== 0 ||
        receipt.negative?.status !== 0 ||
        !(receipt.outputs?.infoBytes > 0) ||
        !(receipt.outputs?.dirBytes > 0) ||
        !receipt.outputs?.infoSha256 ||
        !receipt.outputs?.dirSha256
    )
        throw new Error("SoHL Info proof receipt is incomplete or unsuccessful");
}
