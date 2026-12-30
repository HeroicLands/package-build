/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { siteBuildConfig } from "../content-config.mjs";
import { cacheNavigation, fixtureConfig, PACKAGE_ROOT } from "./helpers/parity";

const state = vi.hoisted(() => ({
    result: { infoFiles: [] as string[], findings: [] as object[], dir: "" },
}));
vi.mock("../engine/info-build.mjs", () => ({ buildInfo: () => state.result }));
import { buildPackageSite } from "../engine/site-render.mjs";
const roots: string[] = [];
afterEach(() =>
    roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);
it("copies generated manuals after replacing site output and reports them", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-info-"));
    roots.push(root);
    fs.cpSync(path.join(PACKAGE_ROOT, "tests/fixtures/root-site"), root, { recursive: true });
    cacheNavigation(fixtureConfig(root));
    const info = path.join(root, "manual.info");
    const dir = path.join(root, "dir");
    fs.writeFileSync(info, "manual");
    fs.writeFileSync(dir, "directory");
    state.result = { infoFiles: [info], dir, findings: [] };
    const out = path.join(root, "build/site");
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "old"), "old");
    const config = siteBuildConfig(fixtureConfig(root), { root: "internal.heroiclands.org" });
    const result = await buildPackageSite({ config, out });
    expect(fs.existsSync(path.join(out, "old"))).toBe(false);
    expect(fs.readFileSync(path.join(out, "manual.info"), "utf8")).toBe("manual");
    expect(fs.readFileSync(path.join(out, "dir"), "utf8")).toBe("directory");
    expect(result.written.files).toContain(path.join(out, "manual.info"));
});

it("rejects a site section that collides with the Info directory", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-info-collision-"));
    roots.push(root);
    fs.cpSync(path.join(PACKAGE_ROOT, "tests/fixtures/root-site"), root, { recursive: true });
    const configFile = path.join(root, "package-build.config.yaml");
    fs.writeFileSync(
        configFile,
        fs.readFileSync(configFile, "utf8").replace("projects: doc-projects", "dir: doc-projects"),
    );
    cacheNavigation(fixtureConfig(root));
    const dir = path.join(root, "dir");
    fs.writeFileSync(dir, "directory");
    state.result = { infoFiles: [], dir, findings: [] };
    const config = siteBuildConfig(fixtureConfig(root), { root: "internal.heroiclands.org" });
    await expect(buildPackageSite({ config, out: path.join(root, "build/site") })).rejects.toThrow(
        /site page .* collides with an Info artifact/,
    );
});
