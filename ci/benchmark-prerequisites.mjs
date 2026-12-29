/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
