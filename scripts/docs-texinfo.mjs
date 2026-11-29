#!/usr/bin/env node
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

import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildInfo } from "../engine/info-build.mjs";
import { findConfigFile, readPackConfig } from "../engine/pack-config.mjs";
import { formatFinding } from "../engine/docs-texinfo.mjs";

const USAGE =
    "usage: node scripts/docs-texinfo.mjs [--root <dir>] [--out <dir>] [--check] [--help]";
let values;
try {
    ({ values } = parseArgs({
        options: {
            root: { type: "string" },
            help: { type: "boolean", default: false },
            out: { type: "string" },
            check: { type: "boolean", default: false },
        },
        strict: true,
    }));
    if (values.help) {
        console.log(`${USAGE}

Build the manuals declared by packageBuild.texinfo. The default root is this
repository. Generated Texinfo is under build/texinfo and Info under build/info.

Options:
  --root <dir>  Read this repository's configuration and documentation.
  --out <dir>   Write Texinfo beneath this build/ directory (default build/texinfo).
  --check       Validate without writing or invoking Texinfo tools.
  --help        Print this help and exit.

Info generation requires makeinfo and install-info from GNU Texinfo 7.0 or later.
Exit status: 0 for success or help; 1 for an invalid option or build error.`);
    } else {
        const root = path.resolve(values.root ?? fileURLToPath(new URL("..", import.meta.url)));
        const configPath = findConfigFile(root);
        if (!configPath) throw new Error("no package-build configuration found");
        const config = readPackConfig(configPath);
        const result = buildInfo({
            config,
            check: values.check,
            out: values.out,
            texinfoOnly: true,
        });
        for (const finding of result.findings)
            console.error(
                formatFinding({
                    ...finding,
                    file: path.relative(process.cwd(), path.resolve(config.rootDir, finding.file)),
                }),
            );
        if (!result.manuals.length && !result.findings.length)
            throw new Error(
                `${path.relative(process.cwd(), configPath)}: error: packageBuild.texinfo declares no manual`,
            );
        if (result.findings.some((finding) => finding.severity === "error")) process.exitCode = 1;
        else for (const file of result.files) console.log(path.relative(process.cwd(), file));
    }
} catch (error) {
    console.error(
        /: (?:error|warning): /.test(error.message) ?
            error.message
        :   `scripts/docs-texinfo.mjs: error: ${error.message}`,
    );
    console.error(USAGE);
    process.exitCode = 1;
}
