/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The Build & Test steps that install a tool do so only on Linux.
 *
 * `package-build ci --native` replays the workflow's `run:` steps on the host.
 * On a Mac, a step that downloads a Linux binary into `/usr/local/bin` or calls
 * `apt-get` fails, so each install step takes the tool from `PATH` off Linux
 * and refuses, naming the tool, when it is absent.
 *
 * The steps are read out of the workflow and run under a stub `PATH`: `uname`
 * answers `Darwin`, and `curl`, `tar`, `apt-get` and `sudo` record that they
 * were called. Which steps are install steps is derived from what they write,
 * so a new one is held to the same rule the day it is added.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stepsIn } from "../ci/ci-steps.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOW = path.join(ROOT, ".gitea", "workflows", "build.yml");
const BASH = ["/bin/bash", "/usr/bin/bash"].find((p) => fs.existsSync(p)) ?? "bash";

/** The tool each install step provides, keyed by what its `--version` probe calls. */
const TOOLS = [
    "typst",
    "dot",
    "makeinfo",
    "install-info",
    "texi2any",
    "texi2pdf",
    "pdftex",
    "kpsewhich",
];

const installSteps = stepsIn(WORKFLOW).run.filter((step: { run: string }) =>
    /\/usr\/local\/bin|apt-get|ci\/install-apt-tools\.mjs/.test(step.run),
);

let stubs: string;
let calls: string;

/** Write an executable stub. */
function stub(name: string, body: string): void {
    const file = path.join(stubs, name);
    fs.writeFileSync(file, `#!${BASH}\n${body}\n`);
    fs.chmodSync(file, 0o755);
}

/** Run one step's script under the stub `PATH`. */
function runStep(script: string) {
    return spawnSync(BASH, ["-e", "-o", "pipefail", "-c", script], {
        encoding: "utf8",
        env: { PATH: stubs, HOME: stubs, RUNNER_TEMP: stubs },
    });
}

/** The commands a step tried to install with. */
function installAttempts(): string[] {
    return fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").trim().split("\n") : [];
}

beforeEach(() => {
    stubs = fs.mkdtempSync(path.join(os.tmpdir(), "ci-install-off-linux-"));
    calls = path.join(stubs, "calls.log");
    fs.mkdirSync(path.join(stubs, "sohl-info-proof"));
    for (const name of ["sed", "tee"]) {
        const program = ["/usr/bin", "/bin"]
            .map((dir) => path.join(dir, name))
            .find((file) => fs.existsSync(file));
        if (!program) throw new Error(`${name} is required to run the install-step fixture`);
        stub(name, `exec "${program}" "$@"`);
    }
    stub("uname", 'if [ "$1" = "-m" ]; then echo arm64; else echo Darwin; fi');
    for (const name of ["curl", "tar", "apt-get", "sudo", "node"]) {
        stub(name, `echo ${name} >> "${calls}"; exit 99`);
    }
});

afterEach(() => {
    fs.rmSync(stubs, { recursive: true, force: true });
});

describe("Build & Test install steps off Linux", () => {
    it("are found at all, so the cases below are not vacuous", () => {
        expect(installSteps.length).toBeGreaterThanOrEqual(2);
    });

    it.each(installSteps.map((step: { name: string; run: string }) => [step.name, step.run]))(
        "%s uses the tool already on PATH",
        (_name, script) => {
            for (const tool of TOOLS) stub(tool, `echo "${tool} stub"`);
            stub("makeinfo", 'echo "makeinfo (GNU texinfo) 7.3"');
            const result = runStep(script as string);
            expect(result.status, result.stderr).toBe(0);
            expect(installAttempts()).toEqual([]);
        },
    );

    it.each(installSteps.map((step: { name: string; run: string }) => [step.name, step.run]))(
        "%s refuses, naming the tool, when it is absent",
        (_name, script) => {
            const result = runStep(script as string);
            expect(result.status).not.toBe(0);
            expect(installAttempts()).toEqual([]);
            expect(result.stdout + result.stderr).toMatch(/not on PATH/);
        },
    );
});

describe("Typst archive download", () => {
    it("retries into a private file and extracts only after curl succeeds", () => {
        const step = installSteps.find(
            (item: { name: string }) => item.name === "Typst, for the book tests",
        );
        expect(step).toBeDefined();
        expect(step.run).toMatch(/archive=\$\(mktemp\)/);
        expect(step.run).toMatch(/trap .*\$archive.* EXIT/);
        expect(step.run).toMatch(/curl .*--retry \d+.*-o "\$archive"/);
        expect(step.run).toMatch(/tar -xJf "\$archive"/);
        expect(step.run).not.toMatch(/curl[^\n]*\|\s*tar/);
    });
});

describe("Typst installation on Linux", () => {
    const step = installSteps.find(
        (item: { name: string }) => item.name === "Typst, for the book tests",
    );

    beforeEach(() => {
        stub("uname", "echo Linux");
        stub("mktemp", `: > "${stubs}/archive"; echo "${stubs}/archive"`);
        stub("rm", '/bin/rm "$@"');
        stub("curl", `printf '%s\n' "$@" > "${stubs}/curl-args"; echo curl >> "${calls}"; exit 22`);
        stub("tar", `echo tar >> "${calls}"; exit 0`);
    });

    it.each(["typst 0.15.1", "typst 0.15.1 (unknown commit)", "typst 0.15.1 (abc123)"])(
        "uses the pinned version already on PATH: %s",
        (output) => {
            stub("typst", `echo "${output}"`);
            const result = runStep(step.run);
            expect(result.status, result.stderr).toBe(0);
            expect(installAttempts()).toEqual([]);
        },
    );

    it.each(["missing", "wrong", "adjacent"])(
        "downloads when the version is %s and never extracts a failed download",
        (version) => {
            if (version === "wrong") stub("typst", 'echo "typst 0.15.0"');
            if (version === "adjacent") stub("typst", 'echo "typst 0.15.10"');
            const result = runStep(step.run);
            expect(result.status).not.toBe(0);
            expect(installAttempts()).toEqual(["curl"]);
            const args = fs.readFileSync(path.join(stubs, "curl-args"), "utf8").split("\n");
            expect(args).toEqual(
                expect.arrayContaining([
                    "--retry",
                    "3",
                    "--retry-delay",
                    "1",
                    "--max-time",
                    "60",
                    "-o",
                    path.join(stubs, "archive"),
                ]),
            );
            expect(fs.existsSync(path.join(stubs, "archive"))).toBe(false);
        },
    );

    it("rejects a wrong version even if the fallback extraction succeeds", () => {
        stub("typst", 'echo "typst 0.14.0"');
        stub("curl", `echo curl >> "${calls}"`);
        const result = runStep(step.run);
        expect(result.status).not.toBe(0);
        expect(installAttempts()).toEqual(["curl", "tar"]);
        expect(result.stderr).toContain("typst 0.15.1 is required");
    });
});

describe("APT prerequisite helper wiring", () => {
    for (const [name, group] of [
        ["GraphViz, for the map tests", "graphviz"],
        ["Texinfo and TeX, for the manual tests", "texinfo"],
    ]) {
        it(`${name} reaches the shared helper when its Linux tool is missing`, () => {
            const step = installSteps.find((item: { name: string }) => item.name === name);
            expect(step).toBeDefined();
            stub("uname", "echo Linux");
            stub("node", `printf '%s\\n' "$*" >> "${calls}"; exit 99`);
            const result = runStep(step.run);
            expect(result.status).not.toBe(0);
            expect(installAttempts()).toEqual([`ci/install-apt-tools.mjs ${group}`]);
        });
    }
});
