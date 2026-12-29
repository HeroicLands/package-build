/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The note-page render hands its resolved configuration to the page it
 * builds and keeps an authored category independently of weaponCategory.
 */

import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

vi.mock("../engine/site-page.mjs", async (importOriginal) => {
    const original = await importOriginal<typeof import("../engine/site-page.mjs")>();
    return { ...original, contentPage: vi.fn(original.contentPage) };
});

import { renderNoteFile } from "../engine/note-page.mjs";
import { contentPage } from "../engine/site-page.mjs";
import { copyFixture } from "./helpers/parity";

const WEAPONS = {
    "Gear/weapongear-brsw.md": [
        "shortcode: brsw",
        "name: {full: Broadsword}",
        "sohl:",
        "  system:",
        "    weaponCategory: sword",
    ],
    "Gear/weapongear-lngsw.md": [
        "shortcode: lngsw",
        "name: {full: Longsword}",
        "data: {category: blades}",
        "sohl:",
        "  system:",
        "    weaponCategory: sword",
    ],
};

let root: string;

beforeAll(() => {
    root = copyFixture();
    const configFile = path.join(root, "package-build.config.yaml");
    fs.appendFileSync(configFile, "itemBuilders: sohl\n");
    for (const [note, lines] of Object.entries(WEAPONS)) {
        const file = path.join(root, "assets", "content", note);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(
            file,
            [
                "---",
                "type: weapongear",
                ...lines,
                "---",
                "",
                "A straight, double-edged blade.",
                "",
            ].join("\n"),
        );
    }
});

afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
});

/** The `sohl` block of the page the render built for `note`. */
async function renderedBlock(note: string) {
    vi.mocked(contentPage).mockClear();
    await renderNoteFile(path.join("assets", "content", note), { root, cache: false });
    const made = vi
        .mocked(contentPage)
        .mock.results.map((result) => result.value)
        .find((value) => value?.page?.file?.endsWith(note));
    expect(made?.page).toBeDefined();
    return made.page.fm;
}

it("does not derive a listing category from weaponCategory", async () => {
    const fm = await renderedBlock("Gear/weapongear-brsw.md");
    expect(fm.data?.category).toBeUndefined();
    expect(fm.sohl.system.weaponCategory).toBe("sword");
}, 60_000);

it("carries an authored category independently of weaponCategory", async () => {
    const fm = await renderedBlock("Gear/weapongear-lngsw.md");
    expect(fm.data.category).toBe("blades");
    expect(fm.sohl.system.weaponCategory).toBe("sword");
}, 60_000);
