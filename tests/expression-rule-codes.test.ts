// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { renderMarkdownExpressions } from "../engine/markdown-expressions.mjs";
import { EXPRESSION_RULES } from "../engine/rules-expressions.mjs";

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
});
