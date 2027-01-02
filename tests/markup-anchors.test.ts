// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, it } from "vitest";
import { collectAnchors, markupAnchorFindings, noteAnchorFindings } from "../engine/anchors.mjs";
import { renderFoundryMarkdown } from "../engine/helpers.mjs";
import { markupFindings } from "../engine/markup-validation.mjs";
import { runMarkdownlint } from "../engine/markdownlint-run.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { secretDestination } from "../engine/wikilink-syntax.mjs";

it("publishes spoiler anchors with the legacy field and reads either field", () => {
    const anchor = collectAnchors(":::spoiler\n[Hidden]{#clue}\n:::")[0];
    expect(anchor).toMatchObject({ slug: "clue", spoiler: true, secret: true });
    for (const key of ["spoiler", "secret"])
        expect(secretDestination({ noteAnchors: [{ slug: "clue", [key]: true }] }, "clue")).toBe(
            true,
        );
});

it("indexes div, span and verse anchors without indexing literal code examples", () => {
    const source = [
        "::: {#outer}",
        "[a *word*]{#inner .accent}",
        "::: {#nested}",
        "Nested prose.",
        ":::",
        ":::",
        "",
        "::: {.verse #verse}",
        "A verse.",
        ":::",
        "",
        "```text",
        "[literal]{#hidden}",
        "::: {#alsohidden}",
        "```",
    ].join("\n");
    expect(collectAnchors(source).map((anchor) => anchor.slug)).toEqual([
        "outer",
        "inner",
        "nested",
        "verse",
    ]);
    const html = renderFoundryMarkdown(source);
    expect(html).toContain('id="outer"');
    expect(html).toContain('<span id="inner" class="accent">a <em>word</em></span>');
    expect(html).toContain('id="verse"');
});

it("rejects markup identifier collisions across constructs", () => {
    expect(markupAnchorFindings("::: {#same}\n[Word]{#same}\n:::")).toMatchObject([
        {
            line: 2,
            rule: "content.markup-anchor-duplicate",
            message: 'duplicate markup anchor "same"',
        },
    ]);
    expect(markupAnchorFindings(":@ Caption {#same}\n\n::: {#same}\nText.\n:::")).toHaveLength(1);
});

it("keeps semantic anchor checks in note lint and outside generic formatting checks", () => {
    const source = "[One]{#same} and [Two]{#same}.";
    expect(markupFindings(source, "note.md")).toEqual([]);
    expect(
        markupFindings(source, "note.md", undefined, undefined, { includeAnchors: true }),
    ).toMatchObject([{ file: "note.md", rule: "content.markup-anchor-duplicate" }]);
});

it("allows markdownlint to fix a note with duplicate anchors", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "anchor-format-"));
    const file = path.join(root, "note.md");
    try {
        fs.writeFileSync(file, "[One]{#same} and [Two]{#same}.   \n");
        const result = await runMarkdownlint({
            directory: root,
            globs: ["*.md"],
            defaults: { config: { default: false, MD009: true }, gitignore: false },
            fix: true,
        });
        expect(result.markup).toEqual([]);
        expect(fs.readFileSync(file, "utf8")).toBe("[One]{#same} and [Two]{#same}.\n");
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("distinguishes event and markup anchor collisions", () => {
    const raw =
        "---\ntype: lore\nshortcode: test\ndata:\n  events:\n    - id: same\n---\n\n# Heading {#same}\n";
    const note = {
        file: "note.md",
        raw,
        body: "# Heading {#same}",
        fm: { type: "lore", shortcode: "test", data: { events: [{ id: "same" }] } },
    };
    expect(noteAnchorFindings(note)).toMatchObject([
        { rule: "content.event-anchor-duplicate", line: 6, file: "note.md" },
    ]);
});
