/* Copyright (c) 2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later */

/**
 * The note-page render hands its resolved configuration to the page it
 * builds, so a weapon rendered on its own carries the knowledgebase category
 * its `weaponCategory` gives, as it does in the site build.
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
        "sohl:",
        "  kbcat: sword",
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
    return made.page.fm.sohl;
}

it("carries the kbcat a weapon's category gives", async () => {
    expect(await renderedBlock("Gear/weapongear-brsw.md")).toEqual({
        kbcat: "sword",
        system: { weaponCategory: "sword" },
    });
}, 60_000);

it("leaves a written kbcat naming the same category as written", async () => {
    expect(await renderedBlock("Gear/weapongear-lngsw.md")).toEqual({
        kbcat: "sword",
        system: { weaponCategory: "sword" },
    });
}, 60_000);
