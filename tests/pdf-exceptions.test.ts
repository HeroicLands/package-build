/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPdfFindingFilter, pdfTableFindings } from "../engine/pdf-exceptions.mjs";
import {
    createExceptionTracker,
    createDiagnosticRuleRegistry,
} from "../engine/diagnostic-rules.mjs";
import { CONTENT_BLOCK_RULES } from "../engine/rules-content-blocks.mjs";
import { TABLE_FIGURE_RULES } from "../engine/rules-table-figure.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { createExceptionRun, createExceptionRunId } from "../engine/exception-run.mjs";

describe("PDF note exceptions", () => {
    it("preserves caption rules in renderer findings", () => {
        const findings: any[] = [];
        markdownToTypst(": Caption\n\n---", { file: "/note.md", findings });
        expect(findings).toContainEqual(
            expect.objectContaining({ file: "/note.md", rule: "content.caption-item-unsupported" }),
        );
    });
    it("keeps coded table findings and unwaivable incomplete output at their source", () => {
        const result = pdfTableFindings(
            { file: "/note.md", bodyLine: 9 },
            {
                tables: [{ line: 2, column: 3, rule: "table.sql-empty", reason: "No rows" }],
                unsafeTables: [{ line: 4, column: 1 }],
            },
        );
        expect(result).toEqual([
            {
                file: "/note.md",
                line: 11,
                column: 3,
                severity: "error",
                rule: "table.sql-empty",
                message: "No rows",
            },
            {
                file: "/note.md",
                line: 13,
                column: 1,
                severity: "error",
                rule: "content.table-incomplete",
                message: "content table has no safe prepared output",
            },
        ]);
    });
    it("matches only verified owners, preserves unsafe output and counts once across passes", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-exceptions-"));
        const first = path.join(root, "first.md"),
            second = path.join(root, "second.md");
        const body = "Text.\n--- {.page-break}";
        for (const [file, shortcode] of [
            [first, "clmb"],
            [second, "jmp"],
        ])
            fs.writeFileSync(
                file,
                `---\ntype: skill\nshortcode: ${shortcode}\nname: { full: ${shortcode} }\n---\n\n${body}\n`,
            );
        try {
            const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([
                    ...CONTENT_BLOCK_RULES,
                    ...TABLE_FIGURE_RULES,
                ]),
                contentPackage: "sohl",
                entries: [
                    {
                        rule: "content.page-break-placement",
                        address: "skill-clmb",
                        reason: "Known",
                    },
                    { rule: "content.table-incomplete", address: "skill-clmb", reason: "Known" },
                ],
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb", "sohl-sohl-skill-jmp"]);
            const filter = createPdfFindingFilter({
                records,
                contentBase: root,
                contentPackage: "sohl",
                exceptionTracker: tracker,
            });
            const firstFindings: any[] = [],
                secondFindings: any[] = [];
            markdownToTypst(body, { findings: firstFindings, file: first });
            markdownToTypst(body, { findings: secondFindings, file: second });
            const unsafe = {
                file: first,
                rule: "content.table-incomplete",
                message: "no safe output",
                severity: "error",
            };
            const mismatched = { ...firstFindings[0], address: "sohl-sohl-skill-jmp" };
            expect(filter([...firstFindings, ...secondFindings, unsafe, mismatched])).toEqual([
                ...secondFindings,
                unsafe,
                mismatched,
            ]);
            expect(filter(firstFindings)).toEqual([]);
            expect(tracker.counts()).toEqual([1, 0]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("counts suppressions in the pdf stage and audits the pdf's own rules once it finished", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-exception-stage-"));
        const file = path.join(root, "first.md");
        const body = "Text.\n--- {.page-break}";
        fs.writeFileSync(
            file,
            `---\ntype: skill\nshortcode: clmb\nname: { full: clmb }\n---\n\n${body}\n`,
        );
        try {
            const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const audit = (finish: boolean) => {
                const run = createExceptionRun({
                    runId: createExceptionRunId(),
                    contentPackage: "sohl",
                    stages: ["pdf"],
                    entries: [
                        {
                            rule: "content.page-break-placement",
                            address: "skill-clmb",
                            reason: "Known",
                        },
                        { rule: "pdf.page-unread", address: "skill-clmb", reason: "Unused" },
                    ],
                });
                const stage = run.stage("pdf");
                stage.registerNotes(["sohl-sohl-skill-clmb"]);
                const filter = createPdfFindingFilter({
                    records,
                    contentBase: root,
                    contentPackage: "sohl",
                    exceptionTracker: stage,
                });
                const findings: any[] = [];
                markdownToTypst(body, { findings, file });
                expect(findings.length).toBeGreaterThan(0);
                expect(filter(findings)).toEqual([]);
                if (finish) stage.finish();
                return run.finalize();
            };
            // The page-break rule is owned by the content pipeline, so the pdf
            // audits only its own rule.
            expect(audit(true)).toEqual({
                counts: [1, 0],
                findings: [{ index: 1, kind: "unused-exception" }],
            });
            expect(audit(false)).toEqual({ counts: [1, 0], findings: [] });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});
