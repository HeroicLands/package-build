// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from "vitest";
import { collectAnchors, markupAnchorFindings, noteAnchorFindings } from "../engine/anchors.mjs";
import { renderFoundryMarkdown } from "../engine/helpers.mjs";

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
