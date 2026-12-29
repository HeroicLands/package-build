/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { encodingsFromRecords } from "../engine/encoding-notes.mjs";
import { resolveScriptFonts } from "../engine/script-fonts.mjs";
import { pinFontsFixture } from "./helpers/pinned-fonts";

it("compiles an encoding using the pinned font's published glyph codes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pinned-font-encoding-"));
    const metadataCache = path.join(root, "cache");
    const fonts = resolveScriptFonts(root, {
        paths: { metadataCache },
        fonts: pinFontsFixture(metadataCache),
    } as never);
    fs.rmSync(root, { recursive: true, force: true });
    expect(fonts).toBeDefined();
    const result = encodingsFromRecords(
        [
            {
                type: "doc",
                shortcode: "testenc",
                package: "demo",
                file: { path: "Test.md" },
                data: {
                    language: "test",
                    font: "semaron-kuriale",
                    mappings: { a: "ANKRON_MIN" },
                    rules: { normalization: "NFC", matching: "longest-first", roundTrip: "none" },
                },
            },
        ],
        { contentPackage: "demo", languages: { test: { tag: "art-x-test" } } },
        fonts,
    );
    expect(result.findings).toEqual([]);
    expect(result.encodings.get("testenc")).toBeDefined();
});
