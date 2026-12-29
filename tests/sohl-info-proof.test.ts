/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import YAML from "yaml";
import {
    proofEnabled,
    requirePassedReceipt,
    requireProofInputs,
} from "./helpers/sohl-info-proof.mjs";

const roots: string[] = [];
afterEach(() =>
    roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);
describe("SoHL Info proof prerequisites", () => {
    it.each<[string, string, boolean, boolean, boolean]>([
        ["7.3", "7.3", false, false, true],
        ["missing", "7.3", false, true, true],
        ["6.8", "7.3", false, true, true],
        ["7.3", "missing", false, true, true],
        ["7.3", "6.8", false, true, true],
        ["missing", "7.3", true, true, false],
    ])(
        "checks Info tools before acquisition (%s, %s)",
        (makeVersion, installVersion, failInstall, acquires, succeeds) => {
            const workflow = YAML.parse(
                fs.readFileSync(
                    new URL("../.gitea/workflows/consumer-proof.yml", import.meta.url),
                    "utf8",
                ),
            );
            const step = workflow.jobs["sohl-info"].steps.find(
                (item) => item.name === "Install Texinfo",
            );
            const root = fs.mkdtempSync(path.join(os.tmpdir(), "sohl-info-tools-"));
            roots.push(root);
            const bin = path.join(root, "bin");
            fs.mkdirSync(bin);
            for (const [name, variable] of [
                ["makeinfo", "MAKE_VERSION"],
                ["install-info", "INSTALL_VERSION"],
            ]) {
                fs.writeFileSync(
                    path.join(bin, name),
                    `#!/bin/sh
version="$${variable}"
if [ -f "$INSTALLED" ]; then version=7.3; fi
[ "$version" = missing ] && exit 127
printf '%s (GNU texinfo) %s\n' '${name}' "$version"
`,
                    { mode: 0o755 },
                );
            }
            fs.writeFileSync(
                path.join(bin, "node"),
                `#!/bin/sh
printf '%s\n' "$*" >> "$ACQUISITIONS"
[ "$FAIL_INSTALL" = 1 ] && exit 1
: > "$INSTALLED"
`,
                { mode: 0o755 },
            );
            const receipt = path.join(root, "receipt");
            fs.mkdirSync(receipt);
            const acquired = path.join(root, "acquisitions");
            const result = spawnSync("bash", ["-c", step.run], {
                env: {
                    ...process.env,
                    PATH: `${bin}:/usr/bin:/bin`,
                    SOHL_INFO_RECEIPT: receipt,
                    MAKE_VERSION: makeVersion,
                    INSTALL_VERSION: installVersion,
                    INSTALLED: path.join(root, "installed"),
                    ACQUISITIONS: acquired,
                    FAIL_INSTALL: failInstall ? "1" : "0",
                },
                encoding: "utf8",
            });
            expect(result.status === 0, result.stderr).toBe(succeeds);
            expect(fs.existsSync(acquired)).toBe(acquires);
            if (acquires)
                expect(fs.readFileSync(acquired, "utf8").trim()).toBe(
                    "ci/install-apt-tools.mjs info",
                );
        },
    );
    it("runs the exact candidate proof only in the dispatched consumer workflow", () => {
        const proof = fs.readFileSync(
            new URL("../.gitea/workflows/consumer-proof.yml", import.meta.url),
            "utf8",
        );
        const ordinary = fs.readFileSync(
            new URL("../.gitea/workflows/build.yml", import.meta.url),
            "utf8",
        );
        expect(proof).toContain("github.event.inputs.consumer == 'sohl-info'");
        expect(proof).toContain("ref: ${{ github.event.inputs.candidate_sha }}");
        expect(proof).toContain("requirePassedReceipt");
        expect(proof).toContain("receipt candidate does not match");
        expect(ordinary).not.toContain("SOHL_INFO_REQUIRED");
        expect(ordinary).not.toContain("sohl-info-source");
    });
    it("requires the configured CI proof while allowing an unconfigured local run", () => {
        expect(proofEnabled({})).toBe(false);
        expect(proofEnabled({ SOHL_INFO_REQUIRED: "1" })).toBe(true);
        expect(proofEnabled({ SOHL_INFO_SOURCE: "/source" })).toBe(true);
        expect(() => requireProofInputs({ SOHL_INFO_REQUIRED: "1" }, undefined)).toThrow(
            /SOHL_INFO_SOURCE/,
        );
        expect(() => requireProofInputs({ SOHL_INFO_SOURCE: "/source" }, undefined)).toThrow(
            /SOHL_INFO_RECEIPT/,
        );
        const env = { SOHL_INFO_SOURCE: "/source", SOHL_INFO_RECEIPT: "/receipt" };
        expect(() => requireProofInputs(env, "makeinfo is missing")).toThrow(/makeinfo is missing/);
        expect(() => requireProofInputs(env, undefined)).not.toThrow();
    });
    it("requires a complete successful receipt with both generated outputs", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "sohl-receipt-"));
        roots.push(root);
        const file = path.join(root, "receipt.json");
        expect(() => requirePassedReceipt(file)).toThrow();
        fs.writeFileSync(file, "");
        expect(() => requirePassedReceipt(file)).toThrow();
        fs.writeFileSync(file, JSON.stringify({ status: "incomplete" }));
        expect(() => requirePassedReceipt(file)).toThrow(/incomplete/);
        const receipt = {
            status: "passed",
            source: "source",
            producer: "producer",
            sourcePage: "page",
            sourceProgram: "program",
            overlay: "overlay",
            consumerConfiguration: {},
            inputs: { page: "hash", program: "hash", package: "hash" },
            positive: { status: 0 },
            negative: { status: 0 },
            outputs: { infoBytes: 1, dirBytes: 1, infoSha256: "hash", dirSha256: "hash" },
        };
        fs.writeFileSync(file, JSON.stringify(receipt));
        expect(() => requirePassedReceipt(file)).not.toThrow();
        fs.writeFileSync(
            file,
            JSON.stringify({ ...receipt, outputs: { infoBytes: 1, dirBytes: 0 } }),
        );
        expect(() => requirePassedReceipt(file)).toThrow(/incomplete/);
        fs.writeFileSync(file, JSON.stringify({ ...receipt, negative: { status: 1 } }));
        expect(() => requirePassedReceipt(file)).toThrow(/unsuccessful/);
    });
});
