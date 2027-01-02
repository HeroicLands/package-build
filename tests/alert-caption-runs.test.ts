/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { createRenderer } from "../engine/content-render.mjs";
import { compileTestEncoding } from "./helpers/encoding.js";
import { renderRuns, scanRuns } from "../engine/content-scripts.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";

const alert = '> [!NOTE] {lang=en font=serif title="A label"}\n> Marked body.\n';
const caption = ': Caption text {lang=en font=serif title="A label"}\n\nAn ordinary paragraph.\n';

describe("alert and caption runs", () => {
    for (const [name, source] of [
        ["alert", alert],
        ["caption", caption],
    ]) {
        it(`${name} reaches HTML and book font rendering`, () => {
            for (const target of ["web", "foundry"] as const) {
                const output = createRenderer(target).render(source, { runs: {} });
                expect(output).toContain("A label");
                expect(output).toContain("serif");
            }
            expect(markdownToTypst(source, { runs: {} })).toContain("book-script-text");
        });
        it(`${name} checks its encoding selection`, () => {
            expect(
                scanRuns(source.replace("font=serif", "enc=missing"), {}).errors.length,
            ).toBeGreaterThan(0);
        });
    }
});

it("encodes alert and caption text without changing quote markers or the captioned item", () => {
    const glyph = "\u{F0200}";
    const runs = {
        languages: { vyl: { tag: "art-x-vyl" } },
        faces: new Map([
            [
                "script",
                {
                    slug: "script",
                    family: "Script",
                    class: "hl-script",
                    direction: "ltr",
                    features: [],
                    draws: new Set([glyph.codePointAt(0)]),
                },
            ],
        ]),
        encodings: new Map([
            [
                "letters",
                compileTestEncoding({
                    name: "letters",
                    rows: [["Marendas", glyph]],
                    fonts: ["script"],
                }),
            ],
        ]),
    };
    const source =
        "> [!NOTE] {lang=vyl enc=letters}\n> Marendas\n\n: Marendas {lang=vyl enc=letters}\n\nAn unchanged paragraph.";
    const result = renderRuns(source, runs);
    expect(result.errors).toEqual([]);
    expect(result.markdown).toContain(`> ${glyph}`);
    expect(result.markdown).toContain(`: ${glyph}`);
    expect(result.markdown).toContain("An unchanged paragraph.");
});
