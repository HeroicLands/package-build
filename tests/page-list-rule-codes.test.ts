/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findPageListBlocks, preparePageLists } from "../engine/page-lists.mjs";
import { PAGE_LIST_RULES } from "../engine/rules-page-lists.mjs";
import { TABLE_FIGURE_RULES } from "../engine/rules-table-figure.mjs";
import { SQL_TABLE_RULES } from "../engine/rules-sql-tables.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { BasePackCompiler } from "../engine/base-compiler.mjs";
import { buildContentLinkIndex } from "../engine/helpers.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { findSqlBlocks } from "../engine/sql-tables.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";

describe("page list diagnostic rules", () => {
    it("keeps independent header and page-list problems in their original order", () => {
        const markdown = "```pagelist {sort=wrong extra=value descriptions=maybe}\nbody\n```";
        const [block] = findPageListBlocks(markdown);
        expect(block.findings.map((item: { rule: string }) => item.rule)).toEqual([
            "page-list.attribute-unknown",
            "page-list.tag-required",
            "page-list.sort-invalid",
            "page-list.descriptions-boolean",
            "page-list.body-forbidden",
        ]);
        const [prepared] = preparePageLists([], [{ source: "note.md", markdown }]).get("note.md")!;
        expect(prepared.findings).toEqual(block.findings);
        const expanded = expandContentTables(markdown, {
            source: "note.md",
            pageLists: [prepared],
        });
        expect(expanded.errors.map((finding: any) => finding.rule)).toEqual(
            block.findings.map((finding: any) => finding.rule),
        );
        expect(
            expanded.errors.every((finding: any) => finding.line === 0 && finding.column === 1),
        ).toBe(true);
        expect(prepared.reason).toBe(block.problems.join("; "));
        expect(prepared.rule).toBeUndefined();
        expect(
            block.findings.every((item: { rule: string }) =>
                PAGE_LIST_RULES.some((rule) => rule.code === item.rule),
            ),
        ).toBe(true);
    });

    it("preserves shared attribute parser rules without inferring from messages", () => {
        const [block] = findPageListBlocks("```pagelist {tag=x tag=y}\n```");
        expect(block.findings.map((item: { rule: string }) => item.rule)).toContain(
            "content.attribute-key-duplicate",
        );
    });

    it("does not publish an unclosed SQL fence even with a prepared result", () => {
        const result = expandContentTables("```sql\nSELECT private", {
            sqlTables: [{ markdown: "safe", rows: 1 }],
        });
        expect(result.errors[0].rule).toBe("content.table-sql-fence-unclosed");
        expect(result.unsafe).toHaveLength(1);
        expect(result.markdown).not.toContain("SELECT private");
    });

    it("identifies a single preparation failure and an empty result independently", () => {
        const invalid = preparePageLists(
            [],
            [{ source: "bad.md", markdown: "```pagelist {tag=x sort=wrong}\n```" }],
        ).get("bad.md")![0];
        expect(invalid.rule).toBe("page-list.sort-invalid");
        const empty = preparePageLists(
            [],
            [{ source: "empty.md", markdown: "```pagelist {tag=x}\n```" }],
        ).get("empty.md")![0];
        expect(empty.emptyRule).toBe("page-list.empty");
        expect(
            expandContentTables("```pagelist {tag=x}\n```", { pageLists: [empty] }).errors[0].rule,
        ).toBe("page-list.empty");
        expect(
            expandContentTables("```pagelist {tag=x}\n```", {
                pageLists: [{ ...empty, allowEmpty: true }],
            }).errors,
        ).toEqual([]);
    });

    it("reports independently waived table errors and refuses an incomplete output", () => {
        const body = "```pagelist {sort=wrong extra=value}\n```";
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-list-"));
        const file = path.join(root, "note.md");
        fs.writeFileSync(
            file,
            `---\ntype: skill\nshortcode: clmb\nname:\n  full: Climbing\n---\n\n${body}\n`,
        );
        const prepared = preparePageLists([], [{ source: file, markdown: body }]).get(file)!;
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...PAGE_LIST_RULES, ...TABLE_FIGURE_RULES]),
            entries: [
                { rule: "page-list.attribute-unknown", address: "skill-clmb", reason: "Known" },
            ],
            contentPackage: "sohl",
        });
        tracker.registerNotes(["sohl-sohl-skill-clmb"]);
        class Pass extends BasePackCompiler {
            static convertsWikilinks = true;
        }
        const pass: any = new Pass({
            contentBase: process.cwd(),
            dest: process.cwd(),
            skipDirectories: [],
            exceptionTracker: tracker,
        } as any);
        pass.currentNote = { absPath: file, bodyLine: 9, bodyColumn: 1 };
        const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
        pass.linkIndex = buildContentLinkIndex(root, { resolveOrNull: () => null }, { records });
        const tables: any = new Map();
        tables.pageLists = new Map([[file, prepared]]);
        pass.sqlTables = tables;
        pass.eventNotes = () => [];
        pass.errorCount = 0;
        const errors = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            expect(() =>
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, body),
            ).toThrow();
            const output = errors.mock.calls.map((entry) => String(entry[0])).join("\n");
            expect(output).not.toContain("[page-list.attribute-unknown]");
            expect(output).toContain("[page-list.tag-required]");
            expect(output).toContain("[page-list.sort-invalid]");
            expect(output).toContain(":9:1:");
            expect(tracker.counts()).toEqual([1]);
            const all = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([
                    ...PAGE_LIST_RULES,
                    ...TABLE_FIGURE_RULES,
                    ...SQL_TABLE_RULES,
                ]),
                entries: prepared[0].findings!.map(({ rule }: any) => ({
                    rule,
                    address: "skill-clmb",
                    reason: "Known",
                })),
                contentPackage: "sohl",
            });
            all.registerNotes(["sohl-sohl-skill-clmb"]);
            pass.exceptionTracker = all;
            errors.mockClear();
            expect(() =>
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, body),
            ).toThrow();
            expect(errors.mock.calls.map((entry) => String(entry[0])).join("\n")).toContain(
                "[content.table-incomplete]",
            );
            expect(all.counts()).toEqual([1, 1, 1]);
            const emptyBody = "```pagelist {tag=nonexistent}\n```";
            const emptyPrepared = preparePageLists([], [{ source: file, markdown: emptyBody }]).get(
                file,
            )!;
            tables.pageLists.set(file, emptyPrepared);
            const emptyTracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([...PAGE_LIST_RULES, ...TABLE_FIGURE_RULES]),
                entries: [{ rule: "page-list.empty", address: "skill-clmb", reason: "Known" }],
                contentPackage: "sohl",
            });
            emptyTracker.registerNotes(["sohl-sohl-skill-clmb"]);
            pass.exceptionTracker = emptyTracker;
            errors.mockClear();
            expect(
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, emptyBody),
            ).not.toContain("pagelist");
            expect(errors).not.toHaveBeenCalled();
            expect(emptyTracker.counts()).toEqual([1]);
            const code = "```text\nordinary example\n```";
            expect(pass.convertBody({ type: "skill", name: { full: "Climbing" } }, code)).toContain(
                "ordinary example",
            );
            const sql = "```sql\nSELECT private FROM notes\n```";
            const sqlTracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([
                    ...PAGE_LIST_RULES,
                    ...TABLE_FIGURE_RULES,
                    ...SQL_TABLE_RULES,
                ]),
                entries: [
                    "content.table-sql-unprepared",
                    "content.table-incomplete",
                    "table.sql-empty",
                ].map((rule) => ({ rule, address: "skill-clmb", reason: "Known" })),
                contentPackage: "sohl",
            });
            sqlTracker.registerNotes(["sohl-sohl-skill-clmb"]);
            const invalidHeader = "```sql {allow-empty=yes section-level=9}\nSELECT 1\n```";
            const [header] = findSqlBlocks(invalidHeader);
            tables.set(file, [{ reason: header.problems.join("; "), findings: header.findings }]);
            const selective = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([
                    ...PAGE_LIST_RULES,
                    ...TABLE_FIGURE_RULES,
                    ...SQL_TABLE_RULES,
                ]),
                entries: [
                    {
                        rule: "table.sql-allow-empty-boolean",
                        address: "skill-clmb",
                        reason: "Known",
                    },
                ],
                contentPackage: "sohl",
            });
            selective.registerNotes(["sohl-sohl-skill-clmb"]);
            pass.exceptionTracker = selective;
            errors.mockClear();
            expect(() =>
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, invalidHeader),
            ).toThrow();
            const headerOutput = errors.mock.calls.map((entry) => String(entry[0])).join("\n");
            expect(headerOutput).toContain("[table.sql-section-level-invalid]");
            expect(headerOutput).not.toContain("[table.sql-allow-empty-boolean]");
            expect(selective.counts()).toEqual([1]);
            tables.delete(file);
            pass.exceptionTracker = sqlTracker;
            errors.mockClear();
            expect(() =>
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, sql),
            ).toThrow();
            expect(errors.mock.calls.map((entry) => String(entry[0])).join("\n")).toContain(
                "[content.table-incomplete]",
            );
            expect(sqlTracker.counts()).toEqual([1, 0, 0]);
            tables.set(file, [{ reason: "SQL query uses a forbidden file reference" }]);
            errors.mockClear();
            expect(() =>
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, sql),
            ).toThrow();
            const reasonOutput = errors.mock.calls.map((entry) => String(entry[0])).join("\n");
            expect(reasonOutput).toContain("SQL query uses a forbidden file reference");
            expect(reasonOutput).not.toContain("[content.table-sql-unprepared]");
            expect(sqlTracker.counts()).toEqual([1, 0, 0]);
            expect(expandContentTables(sql, { sqlTables: [{ rows: 1 }] }).errors[0].rule).toBe(
                "content.table-sql-unprepared",
            );
            tables.set(file, [{ markdown: "| Name |\n| --- |", rows: 0, allowEmpty: false }]);
            errors.mockClear();
            const result = pass.convertBody({ type: "skill", name: { full: "Climbing" } }, sql);
            expect(result).toContain("Name");
            expect(result).not.toContain("SELECT private");
            expect(errors).not.toHaveBeenCalled();
            expect(sqlTracker.counts()).toEqual([1, 0, 1]);
            tables.set(file, [{ rows: 0, allowEmpty: false }]);
            errors.mockClear();
            expect(() =>
                pass.convertBody({ type: "skill", name: { full: "Climbing" } }, sql),
            ).toThrow();
            expect(errors.mock.calls.map((entry) => String(entry[0])).join("\n")).toContain(
                "[content.table-incomplete]",
            );
            errors.mockClear();
            expect(() =>
                pass.convertBody(
                    { type: "skill", name: { full: "Climbing" } },
                    "```sql\nSELECT private",
                ),
            ).toThrow();
            expect(errors.mock.calls.map((entry) => String(entry[0])).join("\n")).toContain(
                "[content.table-sql-fence-unclosed]",
            );
        } finally {
            errors.mockRestore();
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it.each([
        ["```pagelist tag=x\n```", "content.fence-attributes-braces"],
        ["```pagelist {#bad tag=x}\n```", "content.fence-id-forbidden"],
        ["```pagelist {.bad tag=x}\n```", "content.fence-class-forbidden"],
        ["```pagelist {tag=x type=unknown}\n```", "page-list.type-invalid"],
        ["```pagelist {tag=x allow-empty=maybe}\n```", "page-list.allow-empty-boolean"],
        ["```pagelist {tag=x}\n", "page-list.fence-unclosed"],
    ])("identifies %s as %s", (markdown, rule) => {
        const [block] = findPageListBlocks(markdown);
        expect(block.findings.map((item: { rule: string }) => item.rule)).toContain(rule);
    });
});
