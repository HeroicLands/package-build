// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { renderMarkdownExpressions } from "../engine/markdown-expressions.mjs";
import { EXPRESSION_RULES } from "../engine/rules-expressions.mjs";
import { prepareInlineSqlExpressions } from "../engine/sql-tables.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";

const options = { file: "Note.md", address: "demo-note-place-town", bodyLine: 8 };

describe("expression diagnostics", () => {
    it.each([
        ["{{words 1.5}}", "expression.words-integer"],
        ['{{digits "not a number"}}', "expression.digits-number"],
        ['{{gt "one" 2}}', "expression.comparison-operands"],
        ['{{sql ""}}', "expression.sql-query"],
        ['{{sql "SELECT 1"}}', "expression.sql-unprepared"],
        ["{{dateformat}}", "expression.date-arguments"],
        ['{{ref "#missing"}}', "expression.ref-own-figure"],
        ['{{ref "#missing" form=full}}', "expression.ref-form-quoted"],
        ['{{ref "place-nowhere#thing"}}', "expression.ref-target-note"],
        ['{{ref "#x" field="invalid"}}', "expression.event-field"],
        ['{{ref "#x" field=when}}', "expression.ref-field-quoted"],
        ['{{ref "#x" field="when" form="full"}}', "expression.ref-form-and-field"],
        ["{{words (}}", "expression.syntax"],
    ])("carries %s as %s", (source, rule) => {
        const result = renderMarkdownExpressions(source, options);
        expect(result.findings).toHaveLength(1);
        expect(result.findings[0]).toMatchObject({
            file: options.file,
            address: options.address,
            line: 8,
            column: 1,
            severity: "error",
            rule,
        });
        expect(EXPRESSION_RULES.some((definition) => definition.code === rule)).toBe(true);
    });

    it("does not invent an address when one is not supplied", () => {
        const result = renderMarkdownExpressions("{{words 1.5}}", { file: "Note.md" });
        expect(result.findings[0]).not.toHaveProperty("address");
    });

    it("declares each rule once", () => {
        const codes = EXPRESSION_RULES.map(({ code }) => code);
        expect(new Set(codes).size).toBe(codes.length);
    });

    it.each([
        [{ columnNames: ["n"], rows: [{ n: null }] }, "expression.sql-result-empty"],
        [{ columnNames: ["n"], rows: [] }, "expression.sql-result-shape"],
        [{ columnNames: ["n"], rows: [{ n: {} }] }, "expression.sql-result-type"],
        [null, "expression.sql-query-failed"],
    ])("distinguishes prepared SQL errors", async (response, rule) => {
        const source = '{{sql "SELECT x"}}';
        const db = {
            query: async () => {
                if (!response) throw new Error("query denied");
                return response;
            },
        };
        const prepared = await prepareInlineSqlExpressions(db, [
            { source: options.file, markdown: source, frontmatter: {} },
        ]);
        const result = renderMarkdownExpressions(source, {
            ...options,
            sqlResults: prepared.get(options.file),
        });
        expect(result.findings).toHaveLength(1);
        expect(result.findings[0]).toMatchObject({ rule, address: options.address });
        if (rule === "expression.sql-result-empty")
            expect(prepared.get(options.file).get("SELECT x").empty).toBe(true);
    });

    it("keeps independent nested reference errors and permits only one to be exempted", () => {
        const source = '{{and (ref "#missing") (ref "place-absent#figure")}}';
        const result = renderMarkdownExpressions(source, {
            ...options,
            figures: { get: () => undefined, note: () => undefined },
        });
        expect(result.findings.map((finding) => finding.rule)).toEqual([
            "expression.ref-own-figure",
            "expression.ref-target-note",
        ]);
        const rules = createDiagnosticRuleRegistry(EXPRESSION_RULES);
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                {
                    rule: "expression.ref-own-figure",
                    address: "place-town",
                    reason: "A deliberate omission.",
                },
            ],
        });
        tracker.registerNotes([options.address]);
        expect(result.findings.map((finding) => tracker.suppress(finding))).toEqual([true, false]);
    });

    it("defers a dynamic reference only when the expression has no SQL call", () => {
        const context = {
            ...options,
            fm: { data: { target: "#missing" } },
            figures: { get: () => undefined },
            sqlResults: new Map([["SELECT 1", { value: 1 }]]),
        };
        const literal = renderMarkdownExpressions('{{ref "#missing"}}', context);
        const dynamic = renderMarkdownExpressions("{{ref data.target}}", context);
        const mixed = renderMarkdownExpressions(
            '{{and (sql "SELECT 1") (ref data.target)}}',
            context,
        );
        for (const result of [literal, dynamic]) {
            expect(result.findings[0]).toMatchObject({ rule: "expression.ref-own-figure" });
            expect(result.findings[0].code).toBe("reference");
        }
        expect(mixed.findings[0]).toMatchObject({ rule: "expression.ref-own-figure" });
        expect(mixed.findings[0].code).toBeUndefined();
    });
});
