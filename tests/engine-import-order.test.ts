/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The shape check and the vocabulary import each other through a cycle. Each
 * must load when it is the first module a process imports, so a constant both
 * read at load time lives in a module outside the cycle.
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("a module of the shape-check cycle loads first in a fresh process", () => {
    for (const module of [
        "engine/data-keys.mjs",
        "engine/note-vocabulary.mjs",
        "engine/anchors.mjs",
        "engine/scenario-scenes.mjs",
    ])
        it(`imports ${module} on its own`, () => {
            const url = pathToFileURL(path.join(root, module)).href;
            const out = execFileSync(
                process.execPath,
                [
                    "--input-type=module",
                    "-e",
                    `await import(${JSON.stringify(url)}); console.log("ok");`,
                ],
                { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
            );
            expect(out.trim()).toBe("ok");
        });
});
