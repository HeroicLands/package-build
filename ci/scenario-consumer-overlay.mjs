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
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { flattenPublishedAddresses } from "@heroiclands/package-build/engine/address-values";

const proof = path.join(process.env.RUNNER_TEMP, "consumer-proof");
const evidence = path.join(proof, "scenario-evidence");
const file = "assets/content/Scenario_Consumer_Proof.md";
const address = "thalorna-note-scenario-scenarioproof";
const cultures = ["thalorna-note-lore-khelathiclt", "thalorna-note-lore-senaliclt"];
const note = `---
shortcode: scenarioproof
name: {full: The Supply Crossing}
type: scenario
subType: adventure
description: A caravan seeks a safe crossing between two communities.
tags: [gm]
data:
  cultures: [khelathiclt, senaliclt]
---

A caravan approaches a crossing where two communities dispute the route.
The party can negotiate passage, find another way across, or help settle the
dispute before the supplies run out. Each choice carries a cost for the caravan.
`;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

if (process.argv[2] === "prepare") {
    for (const name of ["CANDIDATE_SHA", "CONSUMER_SHA"])
        assert.match(
            process.env[name] ?? "",
            /^[0-9a-f]{40}$/,
            `${name} must be a full commit SHA`,
        );
    fs.writeFileSync(file, note, { flag: "wx" });
    fs.writeFileSync(
        path.join(evidence, "input.json"),
        JSON.stringify({
            candidateSha: process.env.CANDIDATE_SHA,
            consumerSha: process.env.CONSUMER_SHA,
            candidateArchiveSha256: hash(fs.readFileSync(path.join(proof, "candidate.tgz"))),
            consumerArchiveSha256: hash(fs.readFileSync(path.join(proof, "consumer-source.tar"))),
            overlaySha256: hash(note),
            cultures,
        }) + "\n",
    );
} else if (process.argv[2] === "verify") {
    assert.equal(fs.readFileSync(file, "utf8"), note, "scenario source changed during compile");
    const records = fs
        .readFileSync("build/content-index/thalorna-metadata.jsonl", "utf8")
        .trim()
        .split("\n")
        .map((line) => flattenPublishedAddresses(JSON.parse(line)));
    const find = (key) => records.filter((record) => record.address?.canonical === key);
    for (const culture of cultures) {
        const matches = find(culture);
        assert.equal(matches.length, 1, `${culture}: expected one record`);
        assert.equal(matches[0].type, "lore");
        assert.equal(matches[0].subType, "culture");
    }
    const matches = find(address);
    assert.equal(matches.length, 1, "scenario must have one index record");
    assert.equal(matches[0].type, "scenario");
    assert.equal(matches[0].subType, "adventure");
    assert.deepEqual(matches[0].data.cultures, cultures);
    fs.writeFileSync(
        path.join(evidence, "result.json"),
        JSON.stringify({
            candidateSha: process.env.CANDIDATE_SHA,
            consumerSha: process.env.CONSUMER_SHA,
            address,
            cultures: matches[0].data.cultures,
        }) + "\n",
    );
    console.log(`Verified ${address} with both culture addresses.`);
} else {
    throw new Error("Expected prepare or verify");
}
