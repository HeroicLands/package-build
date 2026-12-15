/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The single-note preview titles a note that leaves `name.full` out by the
 * name the content index derives, as the site does.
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

const NOTE = "Lore/lore-andara.md";

let root: string;

beforeAll(() => {
    root = copyFixture();
    const file = path.join(root, "assets", "content", NOTE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
        file,
        [
            "---",
            "shortcode: andara",
            "name: {vyl: [Andara, Andar]}",
            "type: lore",
            "subType: history",
            "---",
            "",
            "A river named only in its own language.",
            "",
        ].join("\n"),
    );
});

afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
});

it("titles the page and fills its name by the derived name", async () => {
    vi.mocked(contentPage).mockClear();
    const rendered = await renderNoteFile(path.join("assets", "content", NOTE), {
        root,
        cache: false,
    });
    expect(rendered.findings).toEqual([]);
    const made = vi
        .mocked(contentPage)
        .mock.results.map((result) => result.value)
        .find((value) => value?.page?.file?.endsWith(NOTE));
    expect(made?.page?.name).toBe("Andara");
    expect(made.page.fm.name).toEqual({ full: "Andara", vyl: ["Andara", "Andar"] });
    expect(fs.readFileSync(path.join(root, "assets", "content", NOTE), "utf8")).not.toMatch(/full/);
}, 60_000);
