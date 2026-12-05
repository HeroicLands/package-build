// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { scanFigures } from "../engine/content-figures.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { TABLE_FIGURE_RULES } from "../engine/rules-table-figure.mjs";

describe("table and caption diagnostics", () => {
    it.each([
        [":", "content.caption-text-required"],
        [": Caption\nitem", "content.caption-blank-lines"],
        [": Caption {#missing\n\nbody", "content.caption-attributes-malformed"],
        [": Caption {type=wrong}\n\nbody", "content.caption-type-unsupported"],
        [": Caption\n", "content.caption-item-required"],
        [": Caption\n\n:::\ntext", "content.caption-div-unclosed"],
        [": Caption\n\n::: secret\nsecret\n:::", "content.caption-fence-unsupported"],
        [": Caption\n\n---", "content.caption-item-unsupported"],
        [": Caption\n\n<script>bad</script>", "content.caption-block-unsupported"],
        [": One {#same}\n\ntext\n\n: Two {#same}\n\ntext", "content.caption-id-duplicate"],
        [": One {#same}\n\ntext\n\n# Heading {#same}", "content.caption-heading-anchor-duplicate"],
    ])("reports a specific caption rule for %s", (source, rule) => {
        expect(scanFigures(source).errors.map((finding) => finding.rule)).toContain(rule);
    });

    it("preserves the distinct shared attribute rules", () => {
        const errors = scanFigures(": Caption {.same .same onclick=bad}\n\ntext").errors;
        expect(errors.map((finding) => finding.rule)).toEqual(
            expect.arrayContaining([
                "content.attribute-class-duplicate",
                "content.attribute-event-handler",
            ]),
        );
    });

    it("distinguishes its own table errors and carries upstream rules", () => {
        const source = "```dataview\nx\n```\n```sql\nselect 1\n```";
        expect(expandContentTables(source).errors.map((finding) => finding.rule)).toEqual([
            "content.table-language-unsupported",
            "content.table-sql-unprepared",
        ]);
        const sql = "```sql\nselect 1\n```";
        expect(
            expandContentTables(sql, { sqlTables: [{ rows: 0, allowEmpty: false }] }).errors[0]
                .rule,
        ).toBe("content.table-sql-empty");
        expect(
            expandContentTables(sql, {
                sqlTables: [{ reason: "bad query", rule: "expression.sql-query-failed", rows: 0 }],
            }).errors[0].rule,
        ).toBe("expression.sql-query-failed");
        expect(
            expandContentTables(sql, { sqlTables: [{ markdown: "x", rows: 1, stubsExcluded: 1 }] })
                .warnings[0].rule,
        ).toBe("content.table-sql-stubs-excluded");
    });

    it("declares each local code once", () => {
        const codes = TABLE_FIGURE_RULES.map(({ code }) => code);
        expect(new Set(codes).size).toBe(codes.length);
    });

    it("distinguishes missing and empty page lists and preserves prepared rules", () => {
        const source = "```pagelist\ntag=harbor\n```";
        expect(expandContentTables(source).errors[0].rule).toBe("content.page-list-unprepared");
        expect(
            expandContentTables(source, {
                pageLists: [{ pages: 0, empty: "no matching pages", allowEmpty: false }],
            }).errors[0].rule,
        ).toBe("content.page-list-empty");
        expect(
            expandContentTables(source, {
                pageLists: [
                    {
                        reason: "invalid selection",
                        rule: "content.page-list-selector",
                        allowEmpty: false,
                    },
                ],
            }).errors[0].rule,
        ).toBe("content.page-list-selector");
        const positioned = expandContentTables(source, {
            pageLists: [
                {
                    reason: "invalid selector",
                    rule: "content.page-list-selector",
                    line: 12,
                    column: 7,
                },
            ],
        }).errors[0];
        expect(positioned).toMatchObject({
            rule: "content.page-list-selector",
            line: 12,
            column: 7,
        });
    });
});
