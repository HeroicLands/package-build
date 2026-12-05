/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it, vi } from "vitest";
import { scanSpans, renderSpans } from "../engine/content-spans.mjs";
import { CONTENT_SPAN_RULES } from "../engine/rules-content-spans.mjs";
import { BasePackCompiler } from "../engine/base-compiler.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { renderSitePage, pageDiagnostics } from "../engine/site-page.mjs";

describe("span diagnostic rules", () => {
    it("codes an unterminated attribute list at the span", () => {
        const findings = scanSpans("Intro\n\n[Name]{.name").errors;
        expect(findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    line: 3,
                    column: 1,
                    rule: "content.span-attributes-unclosed",
                }),
            ]),
        );
        expect(renderSpans("[Name]{.name").errors[0].rule).toBe("content.span-attributes-unclosed");
    });

    it("codes a malformed inline verse at its attribute block", () => {
        const findings = scanSpans("Intro\n\n[broken]]{.verse}").errors;
        expect(findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ line: 3, rule: "content.span-verse-brackets" }),
            ]),
        );
    });

    it("does not report broken brackets for a balanced span with unclosed verse attributes", () => {
        expect(scanSpans("[Words]{.verse").errors).toEqual([
            expect.objectContaining({
                line: 1,
                column: 1,
                rule: "content.span-attributes-unclosed",
            }),
        ]);
        expect(scanSpans("[Words]]{.verse}").errors).toEqual([
            expect.objectContaining({
                line: 1,
                column: 9,
                rule: "content.span-verse-brackets",
            }),
        ]);
    });

    it("declares each locally emitted code exactly once", () => {
        const rules = CONTENT_SPAN_RULES.map((rule) => rule.code);
        expect(rules).toEqual(
            expect.arrayContaining([
                "content.span-attributes-unclosed",
                "content.span-verse-brackets",
            ]),
        );
        expect(new Set(rules).size).toBe(rules.length);
    });

    it("preserves span rules through the Foundry, site and book finding adapters", () => {
        const body = "[broken]]{.verse}";
        const expected = { rule: "content.span-verse-brackets", file: "note.md" };
        const compiler: any = Object.create(BasePackCompiler.prototype);
        compiler.constructor = { convertsWikilinks: false };
        compiler.currentNote = { absPath: "note.md", bodyLine: 1, bodyColumn: 1 };
        compiler.corpus = {};
        let collected: any[] = [];
        compiler.reportConvertBodyFindings = (findings: any[]) => {
            collected = findings;
        };
        compiler.convertBody({}, body);
        expect(collected).toEqual(
            expect.arrayContaining([expect.objectContaining({ rule: expected.rule })]),
        );
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            expect(() =>
                BasePackCompiler.prototype.reportConvertBodyFindings.call(compiler, collected),
            ).toThrow();
            expect(log).toHaveBeenCalledWith(expect.stringContaining(`[${expected.rule}]`));
        } finally {
            log.mockRestore();
        }

        const page = {
            file: "note.md",
            body,
            bodyLine: 1,
            fm: { type: "lore", name: { full: "Source" } },
            slug: "source",
            base: "note.md",
            url: "/source/",
        };
        const result = renderSitePage(page, {
            index: {},
            foreign: { index: new Map() },
            config: { contentPackage: "demo" },
            runs: {},
        });
        expect(pageDiagnostics(result, () => body)).toEqual(
            expect.arrayContaining([expect.objectContaining(expected)]),
        );

        const findings: any[] = [];
        markdownToTypst(body, { file: "note.md", findings });
        expect(findings).toEqual(expect.arrayContaining([expect.objectContaining(expected)]));
    });
});
