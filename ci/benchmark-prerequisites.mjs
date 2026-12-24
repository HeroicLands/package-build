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
import { spawnSync } from "node:child_process";
import { stepsIn } from "./ci-steps.mjs";

// Read the candidate's own Build & Test prerequisites, not a second copy.
const names = [
    "Typst, for the book tests",
    "GraphViz, for the map tests",
    "Texinfo and TeX, for the manual tests",
];
const { run } = stepsIn(path.join(process.cwd(), ".gitea/workflows/build.yml"));
for (const name of names) {
    const matches = run.filter((step) => step.name === name);
    if (matches.length !== 1) throw new Error(`Expected exactly one prerequisite step: ${name}`);
    console.log(`Benchmark prerequisite: ${name}`);
    const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", matches[0].run], {
        stdio: "inherit",
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
}
