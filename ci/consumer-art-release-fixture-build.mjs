/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { spawnSync } from "node:child_process";
import {
    readSvgProvenance,
    writeSvgProvenance,
} from "@heroiclands/package-build/engine/art-provenance";

assert.ok(process.env.GITHUB_ACTIONS === "true" || process.env.GITEA_ACTIONS === "true");
const { phase, urls } = JSON.parse(fs.readFileSync(process.env.ART_RELEASE_PROOF_NETWORK, "utf8"));
for (const directory of ["build/.cache/art", "build/cache/note-page"])
    assert.ok(
        !fs.existsSync(path.join(directory, "fixture-sentinel")),
        "generated cache survives a phase reset",
    );
if (process.env.FIXTURE_FAULT === "cold-extra-fetch" && phase === "cold") {
    const response = await fetch(urls[0]);
    await response.arrayBuffer();
}
if (process.env.FIXTURE_FAULT === "warm-fetch" && phase === "warm") await fetch(urls[0]);
for (const args of [["content-index"], ["assets"], ["package", "compile"]]) {
    const result = spawnSync(
        process.execPath,
        ["node_modules/@heroiclands/package-build/bin/package-build.mjs", ...args],
        { stdio: "inherit", env: process.env },
    );
    assert.equal(result.status, 0, "fixture consumer compilation failed");
}
const fault = process.env.FIXTURE_FAULT;
const index = "build/content-index/thalorna-metadata.jsonl";
const rows = fs.readFileSync(index, "utf8").trim().split("\n").map(JSON.parse);
const art = rows.find((row) => row.asset?.ai === false);
const ai = rows.find((row) => row.asset?.ai === true);
assert.ok(art && ai, "fixture requires both original statuses");
if (fault === "unused-release") art.asset.source = ai.asset.source = "";
if (fault === "unreleased-source")
    art.asset.source = `assets/masters/non-ai/icons/other.svg#sha256:${"0".repeat(64)}`;
if (fault === "private-index") art.asset.prompt = "private fixture sentinel";
if (fault === "license") art.asset.license = "CC-BY-SA-4.0";
if (fault === "credits") art.asset.attribution = ["Wrong credit"];
if (fault === "alternative") ai.asset.nonAiAlternative = null;
fs.writeFileSync(index, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
const image = path.join("build/stage", art.asset.path);
const mutateDerivative = (fields) => {
    const bytes = fs.readFileSync(image);
    const address = readSvgProvenance(bytes).record.address;
    return writeSvgProvenance(bytes, { address, ...fields }).bytes;
};
if (fault === "rights") fs.writeFileSync(image, mutateDerivative({ rights: "Wrong terms" }));
if (fault === "private-derivative")
    fs.writeFileSync(image, mutateDerivative({ prompt: "private fixture sentinel" }));
if (fault === "ai-stage") {
    const target = path.join("build/stage", ai.asset.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(image, target);
}
if (fault === "warm-output" && phase === "warm") {
    const before = fs.readFileSync(image, "utf8");
    const after = before.replace('fill="red"', 'fill="blue"');
    assert.notEqual(before, after, "fixture changes a drawing value");
    fs.writeFileSync(image, after);
}
if (fault === "source") fs.appendFileSync("assets/content/fixture.md", "\nChanged source.\n");
if (fault === "pack") fs.writeFileSync("build/stage/packs/macros/CURRENT", "invalid\n");
if (fault === "reference") {
    const visit = (value) => {
        if (typeof value === "string")
            return value.startsWith("modules/thalorna/") ? "unreferenced" : value;
        if (Array.isArray(value)) return value.map(visit);
        if (value && typeof value === "object")
            return Object.fromEntries(
                Object.entries(value).map(([key, item]) => [key, visit(item)]),
            );
        return value;
    };
    const walk = (directory) => {
        for (const name of fs.readdirSync(directory)) {
            const file = path.join(directory, name);
            if (fs.statSync(file).isDirectory()) walk(file);
            else if (name.endsWith(".json"))
                fs.writeFileSync(
                    file,
                    JSON.stringify(visit(JSON.parse(fs.readFileSync(file, "utf8")))),
                );
        }
    };
    walk("build/packs-json");
}
if (fault === "cached-bytes") {
    const config = YAML.parse(fs.readFileSync(process.env.PACKAGE_BUILD_CONFIG, "utf8"));
    const downloads = path.join(process.env.XDG_CACHE_HOME, "heroiclands/downloads");
    const expanded = fs
        .readdirSync(downloads)
        .find((name) => name.endsWith(`-${config.art.archives[0].sha256}`));
    const marker = path.join(downloads, expanded, "complete.json");
    const record = JSON.parse(fs.readFileSync(marker, "utf8"));
    fs.chmodSync(marker, 0o644);
    fs.writeFileSync(marker, JSON.stringify({ ...record, sha256: "0".repeat(64) }));
}
if (fault === "cleanup")
    fs.mkdirSync(path.join(process.env.XDG_CACHE_HOME, "heroiclands/downloads/.art-expand-leak"));
for (const directory of ["build/.cache/art", "build/cache/note-page"]) {
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "fixture-sentinel"), "must be removed");
}
