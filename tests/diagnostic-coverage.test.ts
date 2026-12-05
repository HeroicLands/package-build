/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { inspectDiagnosticSource, checkReportedFindings } from "../ci/diagnostic-coverage.mjs";
import { renderDiagnosticRules } from "../ci/diagnostic-rules-reference.mjs";
import { createDiagnosticRuleRegistry } from "../engine/diagnostic-rules.mjs";

const rules = createDiagnosticRuleRegistry([{ code: "sample.bad", description: "A bad sample." }]);

describe("diagnostic coverage", () => {
    it("detects missing, computed, dynamic and unknown rule identities", () => {
        const source = `
            const a = {severity: "error", message: "bad"};
            const b = {["severity"]: severity, rule: "missing.rule", message: "bad"};
            const c = {severity: "warning", rule: code, message: "bad"};
            const d = {severity: "error", rule: "sample.bad", message: "bad"};
        `;
        const findings = inspectDiagnosticSource(source, "example.mjs", rules);
        expect(findings.map((f) => f.kind)).toEqual([
            "missing-rule",
            "unknown-rule",
            "unclassified",
        ]);
        expect(findings.map((f) => f.line)).toEqual([2, 3, 4]);
    });

    it("exposes wrappers, stderr, possible findings and thrown values for review", () => {
        const source =
            `
            const issue = {file: "note.md", message: "bad"};
            reportProblem(issue);
            emitDiagnostic(issue);
            console.error(` +
            "`failure ${issue.message}`" +
            `);
            throw new Error("bad");
        `;
        const sites = inspectDiagnosticSource(source, "example.mjs", rules);
        expect(sites).toHaveLength(5);
        expect(sites.every((site) => site.kind === "unclassified")).toBe(true);
    });

    it("does not call ordinary console output a diagnostic", () => {
        expect(inspectDiagnosticSource('console.log("building");', "example.mjs", rules)).toEqual(
            [],
        );
    });

    it("checks the emitted rule against the structured finding", () => {
        const valid = { rule: "sample.bad", severity: "error", message: "bad" };
        expect(checkReportedFindings([valid], ["note.md: error: bad [sample.bad]"], rules)).toEqual(
            [],
        );
        expect(checkReportedFindings([valid], ["note.md: error: bad"], rules)).toContain(
            "diagnostic 1 lost its rule when reported",
        );
        expect(
            checkReportedFindings([{ severity: "error" }], ["note.md: error: bad"], rules),
        ).toContain("diagnostic 1 has a missing or unknown rule");
        expect(
            checkReportedFindings(
                [{ rule: "wrong.rule" }],
                ["note.md: error: bad [wrong.rule]"],
                rules,
            ),
        ).toContain("diagnostic 1 has a missing or unknown rule");
    });

    it("rejects duplicate definitions and generates the reference from the registry", () => {
        expect(() =>
            createDiagnosticRuleRegistry([
                { code: "sample.bad", description: "first" },
                { code: "sample.bad", description: "second" },
            ]),
        ).toThrow(/duplicate/);
        expect(renderDiagnosticRules(rules)).toContain("| `sample.bad` | A bad sample. |");
    });
});
