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

/** Prerequisite installation for this repository's disposable CI containers. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const packages = {
    graphviz: ["graphviz"],
    info: ["texinfo", "install-info"],
    texinfo: [
        "texinfo",
        "install-info",
        "texlive-binaries",
        "texlive-base",
        "texlive-plain-generic",
        "texlive-fonts-recommended",
    ],
};
const acquisition = [
    "-o",
    "Acquire::Retries=1",
    "-o",
    "Acquire::http::Timeout=20",
    "-o",
    "Acquire::https::Timeout=20",
];
// Ubuntu documents Princeton's HTTPS mirror as an alternate archive for stalled default endpoints.
const mirror = "https://mirror.math.princeton.edu/pub/ubuntu";

/** Replace only default Ubuntu source URI tokens; keep every other byte. */
export function mirrorSource(bytes, deb822) {
    let inUris = false;
    const text = bytes
        .toString("latin1")
        .split(/(\r\n|\r|\n)/)
        .map((line, index) => {
            if (index % 2) return line;
            if (/^[ \t]*#/.test(line)) return line;
            if (!deb822) {
                return line.replace(
                    /^([ \t]*deb(?:-src)?[ \t]+(?:\[[^\]\r\n]*\][ \t]+)?)https?:\/\/(?:archive|security)\.ubuntu\.com\/ubuntu(?=\/?(?:[ \t]|$))/,
                    `$1${mirror}`,
                );
            }
            if (/^URIs:/i.test(line)) inUris = true;
            else if (!/^[ \t]+\S/.test(line)) inUris = false;
            if (!inUris) return line;
            return line.replace(
                /(^|[ \t])https?:\/\/(?:archive|security)\.ubuntu\.com\/ubuntu(?=\/?(?:[ \t]|$))/g,
                `$1${mirror}`,
            );
        })
        .join("");
    return Buffer.from(text, "latin1");
}

/** Dependencies are injectable for isolated CI fixtures; the entry point takes only a tool group. */
export function installAptTools(
    kind,
    {
        files = fs,
        run = spawnSync,
        env = process.env,
        platform = process.platform,
        uid = process.getuid?.(),
    } = {},
) {
    if (!Object.hasOwn(packages, kind))
        throw new Error("expected the graphviz, info or texinfo tool group");
    const ciContext = env.GITEA_ACTIONS === "true" || env.HEROICLANDS_CI_REPLAY === "1";
    if (platform !== "linux" || !ciContext || !files.existsSync("/.dockerenv")) {
        throw new Error(
            "APT prerequisite installation requires a disposable Gitea Docker job or CI replay; install the tools before host execution",
        );
    }
    const scratch = files.mkdtempSync(path.join(os.tmpdir(), "package-build-apt-"));
    try {
        const parts = path.join(scratch, "sources.list.d");
        files.mkdirSync(parts);
        let changed = false;
        const copy = (source, destination, deb822) => {
            const original = files.readFileSync(source);
            const replacement = mirrorSource(original, deb822);
            changed ||= !original.equals(replacement);
            files.writeFileSync(destination, replacement);
        };
        const list = path.join(scratch, "sources.list");
        if (files.existsSync("/etc/apt/sources.list")) copy("/etc/apt/sources.list", list, false);
        else files.writeFileSync(list, "");
        if (files.existsSync("/etc/apt/sources.list.d")) {
            for (const name of files.readdirSync("/etc/apt/sources.list.d")) {
                if (!/^[a-zA-Z0-9_.-]+\.(list|sources)$/.test(name)) continue;
                copy(
                    `/etc/apt/sources.list.d/${name}`,
                    path.join(parts, name),
                    name.endsWith(".sources"),
                );
            }
        }
        const apt = (sources, action, ...args) => {
            const command = [
                "timeout",
                "--signal=TERM",
                "--kill-after=5s",
                action === "update" ? "120s" : "600s",
                "apt-get",
                ...acquisition,
                ...sources,
                action,
                ...args,
            ];
            if (uid !== 0) command.unshift("sudo", "-n");
            const result = run(command[0], command.slice(1), { stdio: "inherit", env });
            if (result.error) throw result.error;
            return result.status === 0;
        };
        const sources =
            changed ?
                ["-o", `Dir::Etc::sourcelist=${list}`, "-o", `Dir::Etc::sourceparts=${parts}`]
            :   [];
        const attempt = (sourceOptions) => {
            if (!apt(sourceOptions, "update", "-q", "--error-on=any")) return "update";
            if (
                !apt(
                    sourceOptions,
                    "install",
                    "-y",
                    "-q",
                    ...(kind === "info" ? ["--no-install-recommends"] : []),
                    ...packages[kind],
                )
            )
                return "installation";
            return null;
        };
        let failure = attempt(sources);
        if (failure && changed) {
            console.error(
                `Mirror ${failure} failed; retrying the untouched original APT sources once.`,
            );
            failure = attempt([]);
        }
        if (failure === "update") throw new Error("APT update with original sources failed");
        if (failure) throw new Error(`APT ${kind} installation failed`);
    } finally {
        files.rmSync(scratch, { recursive: true, force: true });
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        if (process.argv.length !== 3)
            throw new Error("expected one tool group: graphviz, info or texinfo");
        installAptTools(process.argv[2]);
    } catch (error) {
        console.error(`ci/install-apt-tools.mjs: error: ${error.message}`);
        process.exitCode = 1;
    }
}
