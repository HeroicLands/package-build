/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { pinnedFontsDir } from "../../engine/fonts-pin.mjs";

/** The fonts fixture: the layout of an extracted fonts release zip. */
export const FONTS_FIXTURE = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "fixtures",
    "script-fonts",
    "fonts",
);

/** Where a root's metadata cache sits unless its configuration moves it. */
export const defaultMetadataCache = (root: string) => path.join(root, "build/cache/metadata");

/**
 * Pin fonts for a package root as `package-build deps fetch` leaves them: the
 * files `fill` writes are placed in the extraction directory the pin names,
 * with the completion stamp.
 *
 * @param key - Names the fonts; the same key at the same cache is one pin.
 * @param fill - Writes the extracted files into the directory it is given.
 * @returns The `fonts` entry for the configuration.
 */
export function pinFontsDirectory(
    metadataCache: string,
    key: string,
    fill: (dir: string) => void,
): { url: string; sha256: string } {
    const sha256 = createHash("sha256").update(key).digest("hex");
    const pin = { url: `https://example.test/fonts/fonts-${key}.zip`, sha256 };
    const dir = pinnedFontsDir({ paths: { metadataCache }, fonts: pin });
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fill(dir);
    fs.writeFileSync(path.join(dir, ".complete"), JSON.stringify({ url: pin.url, sha256 }));
    return pin;
}

/** Pin a copy of a fonts fixture directory. */
export function pinFontsFixture(
    metadataCache: string,
    fixture = FONTS_FIXTURE,
    key = "2.2.0",
): { url: string; sha256: string } {
    return pinFontsDirectory(metadataCache, key, (dir) =>
        fs.cpSync(fixture, dir, { recursive: true }),
    );
}

/** Pin fonts that hold only a `fonts.json` of the given content. */
export function pinFontsManifest(
    metadataCache: string,
    manifest: unknown,
    key = "manifest",
): { url: string; sha256: string } {
    return pinFontsDirectory(metadataCache, key, (dir) =>
        fs.writeFileSync(path.join(dir, "fonts.json"), JSON.stringify(manifest)),
    );
}
