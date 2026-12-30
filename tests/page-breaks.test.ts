/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { createRenderer } from "../engine/content-render.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { renderPreview } from "../engine/site-preview.mjs";
import { scanPageBreaks } from "../engine/page-breaks.mjs";
import { markupFindings } from "../engine/markup-validation.mjs";
import { previewIndexFor, PARITY_FIXTURE } from "./helpers/parity.js";

const marker = "--- {.page-break}";
const passage = `Before.\n\n${marker}\n\nAfter.`;
const placement = "a page break stands between blocks at the top level of a note";

describe("authored page breaks", () => {
    it.each(["foundry", "web", "preview"] as const)("omits the marker on %s", (target) => {
        expect(createRenderer(target).render(passage)).toBe("<p>Before.</p>\n<p>After.</p>\n");
    });

    it("emits one weak book page break without a rule", () => {
        const typst = markdownToTypst(passage);
        expect(typst).toContain("Before.\n\n#pagebreak(weak: true)\n\nAfter.");
        expect(typst.match(/#pagebreak/g)).toHaveLength(1);
        expect(typst).not.toMatch(/#line|page-break/);
        expect(
            createRenderer("book")
                .md.parse(passage, {})
                .map((token: any) => token.type),
        ).toEqual([
            "paragraph_open",
            "inline",
            "paragraph_close",
            "page_break",
            "paragraph_open",
            "inline",
            "paragraph_close",
        ]);
    });

    it.each(["\n", "\r\n"])(
        "preserves positions and supports page-edge markers with %j line endings",
        (newline) => {
            const valid = [marker, "", "Passage.", "", marker].join(newline);
            expect(markdownToTypst(valid).match(/#pagebreak\(weak: true\)/g)).toHaveLength(2);
            const source = ["---", "name: Preview", "---", "", "--- {.page-break #extra}"].join(
                newline,
            );
            expect(markupFindings(source, "note.md")).toEqual([
                {
                    file: "note.md",
                    severity: "error",
                    line: 5,
                    column: 5,
                    rule: "content.page-break-id",
                    message: "a page break does not accept an id",
                },
            ]);
        },
    );

    it("does not turn a page break after a div into part of the div", () => {
        const source = `::: {.wide}\nA boxed passage.\n:::\n\n${marker}\n\nAn ordinary passage.`;
        expect(markdownToTypst(source)).toMatch(
            /\]\s*#pagebreak\(weak: true\)\s*An ordinary passage\./,
        );
    });

    it("preserves an indented code example inside a list", () => {
        const source = `- item\n\n      ${marker}`;
        expect(markupFindings(source, "note.md")).toEqual([]);
        expect(markdownToTypst(source)).not.toContain("#pagebreak");
    });

    it.each(["---", "***", "___"])("keeps plain %s as a rule on every target", (rule) => {
        for (const target of ["foundry", "web", "preview"] as const)
            expect(createRenderer(target).render(`Before.\n\n${rule}\n\nAfter.`)).toContain("<hr>");
        expect(markdownToTypst(`Before.\n\n${rule}\n\nAfter.`)).toContain("#line(");
    });

    it.each(["```text\n", "~~~text\n", "::: {.verse}\n"])(
        "keeps a marker literal inside %j",
        (opening) => {
            const close = opening.startsWith(":::") ? ":::" : opening.slice(0, 3);
            const body = `${opening}${marker}\n${close}`;
            expect(markupFindings(body, "note.md")).toEqual([]);
            for (const target of ["foundry", "web", "preview"] as const)
                expect(createRenderer(target).render(body)).toContain("page-break");
            const typst = markdownToTypst(body);
            expect(typst).toContain("page-break");
            expect(typst).not.toContain("#pagebreak");
        },
    );

    it.each([
        ["--- {.other}", 1, 5, "only .page-break"],
        ["--- {.page-break .other}", 1, 5, "only .page-break"],
        ["--- {.page-break #extra}", 1, 5, "does not accept an id"],
        ["--- {.page-break title=extra}", 1, 5, "does not accept attributes"],
        ["*** {.page-break}", 1, 1, "only ---"],
        ["___ {.page-break}", 1, 1, "only ---"],
        ["- --- {.page-break}", 1, 3, placement],
        ["1. --- {.page-break}", 1, 4, placement],
        ["> --- {.page-break}", 1, 3, placement],
        ["> [!NOTE]\n>\n> --- {.page-break}", 3, 3, placement],
        [":::secret\n\n--- {.page-break}\n\n:::", 3, 1, placement],
        ["::: {.wide}\n\n--- {.page-break}\n\n:::", 3, 1, placement],
        ["- item\n\n  --- {.page-break}", 3, 3, placement],
        ["> quote\n--- {.page-break}", 2, 1, placement],
        ["Before.\n--- {.page-break}\n\nAfter.", 2, 1, placement],
    ] as const)("locates an invalid marker in %j", (body, line, column, message) => {
        const rule = (
            {
                "only .page-break": "content.page-break-class",
                "does not accept an id": "content.page-break-id",
                "does not accept attributes": "content.page-break-attribute",
                "only ---": "content.page-break-marker",
                [placement]: "content.page-break-placement",
            } as Record<string, string>
        )[message];
        const findings = markupFindings(body, "note.md").filter((finding: any) =>
            finding.message.includes(message),
        );
        expect(findings).toEqual([
            {
                file: "note.md",
                severity: "error",
                line,
                column,
                rule,
                message: expect.stringContaining(message),
            },
        ]);
        const bookFindings: any[] = [];
        expect(markdownToTypst(body, { findings: bookFindings })).not.toContain("#pagebreak");
        expect(bookFindings).toContainEqual({
            severity: "error",
            line,
            column,
            rule,
            message: expect.stringContaining(message),
        });
    });

    it.each([undefined, previewIndexFor(PARITY_FIXTURE)])(
        "reports authored positions in either preview",
        (index) => {
            const source = "---\nname: Preview\n---\n\n> --- {.page-break}";
            const preview = renderPreview(source, { index, infobox: false, file: "note.md" });
            expect(preview.ok).toBe(false);
            expect(preview.findings).toContainEqual({
                file: "note.md",
                severity: "error",
                line: 5,
                column: 3,
                rule: "content.page-break-placement",
                message: placement,
            });
            expect(renderPreview(passage, { index, infobox: false }).html).not.toContain(
                "page-break",
            );
        },
    );
});

describe("page-break eligibility before fragment rendering", () => {
    it("keeps simultaneous page-break and shared attribute findings independent", () => {
        const errors = scanPageBreaks(
            'Text\n*** {.page-break .other #extra onclick="bad" .bad!}\nNext',
        ).errors;
        expect(errors.map((error) => error.rule)).toEqual([
            "content.page-break-marker",
            "content.page-break-placement",
            "content.attribute-class-invalid",
            "content.attribute-event-handler",
            "content.page-break-class",
            "content.page-break-id",
            "content.page-break-attribute",
        ]);
    });
    const index = previewIndexFor(PARITY_FIXTURE);
    it.each([
        ["Text.[^a]\n\n[^a]: A note.\n\n    --- {.page-break}\n\n    More note.", 5, 5],
        ["Text.[^a]\n\n[^a]: --- {.page-break}\n\n    More note.", 3, 7],
        ["A.\n\n--- {.page-break}\n::: {.wide}\nX\n:::", 3, 1],
        ["::: {.wide}\nX\n:::\n--- {.page-break}\n\nA.", 4, 1],
    ] as const)("keeps a misplaced marker literal in %j", (source, line, column) => {
        const error = { line, column, rule: "content.page-break-placement", message: placement };
        const crlf = source.replaceAll("\n", "\r\n");
        expect(scanPageBreaks(crlf).errors).toEqual([error]);
        const crlfFindings: any[] = [];
        expect(markdownToTypst(crlf, { findings: crlfFindings })).not.toContain("#pagebreak");
        expect(crlfFindings).toEqual([{ severity: "error", ...error }]);
        expect(scanPageBreaks(source).errors).toEqual([error]);
        expect(markupFindings(source, "note.md")).toEqual([
            { file: "note.md", severity: "error", ...error },
        ]);
        for (const target of ["foundry", "web", "preview"] as const)
            expect(createRenderer(target).render(source)).toContain("page-break");
        for (const previewIndex of [undefined, index]) {
            const preview = renderPreview(source, {
                index: previewIndex,
                infobox: false,
                file: "note.md",
            });
            expect(preview.ok).toBe(false);
            expect(preview.findings).toEqual([{ file: "note.md", severity: "error", ...error }]);
            expect(preview.html).toContain("page-break");
        }
        const findings: any[] = [];
        const typst = markdownToTypst(source, { findings, file: "note.md", bodyLine: 8 });
        expect(typst).toContain("page-break");
        expect(typst).not.toContain("#pagebreak");
        expect(findings).toEqual([
            { file: "note.md", severity: "error", ...error, line: line + 7 },
        ]);
    });

    it.each([
        "Text.[^a]\n\n[^a]: A note.\n\n        --- {.page-break}",
        "Text.[^a]\n\n[^a]: A note.\n\n    ```text\n    --- {.page-break}\n    ```",
        "Text.[^a]\n\n[^a]: A note.\n\n    ::: {.verse}\n    --- {.page-break}\n    :::",
    ])("keeps actual literal blocks inside footnotes exempt in %j", (source) => {
        expect(scanPageBreaks(source).errors).toEqual([]);
        expect(markupFindings(source, "note.md")).toEqual([]);
        const findings: any[] = [];
        expect(markdownToTypst(source, { findings })).not.toContain("#pagebreak");
        expect(findings).toEqual([]);
    });
});
