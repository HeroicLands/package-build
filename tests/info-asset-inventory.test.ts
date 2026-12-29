/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listInfoAssets } from "../engine/info-build.mjs";

const roots: string[] = [];
afterEach(() =>
    roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);
function fixture(manuals: object[], name = "@example/toolkit") {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "info-inventory-"));
    roots.push(rootDir);
    const content = JSON.stringify({ name, version: "1.0.0" });
    fs.writeFileSync(path.join(rootDir, "package.json"), content);
    return { rootDir, packageKind: "documentation", packageBuild: { texinfo: manuals }, content };
}
describe("Info release inventory", () => {
    it("uses explicit, page-stem and unscoped package names without outputs or manual pages", () => {
        const config = fixture([
            { page: "index.md" },
            { page: "guide/usage.md" },
            { page: "other.md", out: "reference" },
        ]);
        const before = fs.readdirSync(config.rootDir);
        expect(listInfoAssets({ config })).toEqual([
            "toolkit.info",
            "usage.info",
            "reference.info",
            "dir",
        ]);
        expect(fs.readdirSync(config.rootDir)).toEqual(before);
        expect(fs.readFileSync(path.join(config.rootDir, "package.json"), "utf8")).toBe(
            config.content,
        );
        expect(fs.existsSync(path.join(config.rootDir, "build"))).toBe(false);
    });
    it("returns an empty list without reading package.json when no manual is declared", () => {
        const config = fixture([]);
        fs.unlinkSync(path.join(config.rootDir, "package.json"));
        expect(listInfoAssets({ config })).toEqual([]);
        expect(fs.readdirSync(config.rootDir)).toEqual([]);
    });
    it("refuses colliding resolved names", () => {
        const config = fixture([{ page: "index.md" }, { page: "other.md", out: "toolkit" }]);
        expect(() => listInfoAssets({ config })).toThrow(/duplicate manual output name/);
    });
    it.each(["bad name", "guideé", "guide:part", ".", ".."])(
        "refuses unsafe asset name %s",
        (name) => {
            const config = fixture([{ page: "index.md" }], name);
            expect(() => listInfoAssets({ config })).toThrow(/invalid manual output name/);
        },
    );
});
