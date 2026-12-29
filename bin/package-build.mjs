#!/usr/bin/env node
/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Report the installed version without loading command dependencies. */
import fs from "node:fs";

if (process.argv.length === 3 && process.argv[2] === "--version") {
    const manifest = JSON.parse(
        fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    );
    console.log(manifest.version);
} else {
    await import("./package-build-commands.mjs");
}
