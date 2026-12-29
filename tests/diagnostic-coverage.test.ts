/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { inspectDiagnosticSource, checkReportedFindings } from "../ci/diagnostic-coverage.mjs";
import { renderDiagnosticRules } from "../ci/diagnostic-rules-reference.mjs";
import { reportFindings } from "../bin/report.mjs";
import { createDiagnosticRuleRegistry } from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { formatGenerated } from "../engine/format-generated.mjs";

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

    it("reports a package module that prints its own diagnostic line", () => {
        const source =
            "console.error(`${file}:${line}: error: ${message}`);\n" +
            "console.error(locatedError(file, message).message);\n" +
            'process.stderr.write("warning: " + message);\n' +
            "console.error(`failure ${message}`);\n";
        const sites = (file: string) =>
            inspectDiagnosticSource(source, file, rules).map((site) => [site.line, site.kind]);
        expect(sites("bin/example.mjs")).toEqual([
            [1, "missing-rule"],
            [2, "missing-rule"],
            [3, "missing-rule"],
            [4, "unclassified"],
        ]);
        expect(sites("engine/example.mjs")).toEqual(sites("bin/example.mjs"));
        expect(sites("ci/example.mjs").map(([, kind]) => kind)).toEqual([
            "unclassified",
            "unclassified",
            "unclassified",
            "unclassified",
        ]);
    });

    it("does not call ordinary console output a diagnostic", () => {
        expect(inspectDiagnosticSource('console.log("building");', "example.mjs", rules)).toEqual(
            [],
        );
    });

    it("flags spreads whose rule may be supplied or overwritten", () => {
        const source = `
            emitDiagnostic({...finding, file: "note.md"});
            emitDiagnostic({severity: "error", rule: "sample.bad", ...finding});
            emitDiagnostic({...finding, severity: "error", message: "bad"});
            emitDiagnostic({message: "bad"});
        `;
        expect(
            inspectDiagnosticSource(source, "example.mjs", rules).map((site) => site.kind),
        ).toEqual(["unclassified", "unclassified", "unclassified", "unclassified"]);
    });

    it("reports a located finding whose spreads supply only a position", () => {
        const source = `
            const a = {file, ...positionOfFrontmatterPath(raw, ["data"]), severity: "error", message: "bad"};
            const b = {line: 1, column: 2, message: "bad"};
            const c = {...lineColumn(src, at), message: "bad"};
            const d = {...(file ? { file } : {}), offset: 3, message: "bad"};
            const e = {file, ...positionOfFrontmatterPath(raw, ["data"]), severity: "error", rule: "sample.bad", message: "bad"};
            const f = {...finding, line: 1, message: "bad"};
            const g = {line: 1, column: 2, rule: "sample.bad", message: "bad"};
            const h = {file, ...positionOfFrontmatterPath(raw, ["data"]), severity: "error"};
            const i = {...(rule ? { rule } : {}), line: 1, message: "bad"};
        `;
        expect(
            inspectDiagnosticSource(source, "example.mjs", rules).map((site) => [
                site.line,
                site.kind,
            ]),
        ).toEqual([
            [2, "missing-rule"],
            [3, "missing-rule"],
            [4, "missing-rule"],
            [5, "missing-rule"],
            [6, "unclassified"],
            [9, "unclassified"],
        ]);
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
        expect(renderDiagnosticRules(rules)).toContain(
            "| `sample.bad` |  | yes | note | A bad sample. |",
        );
        expect(
            renderDiagnosticRules(
                createDiagnosticRuleRegistry([
                    { code: "sample.secret", description: "A secret sample.", waivable: false },
                ]),
            ),
        ).toContain("| `sample.secret` |  | no |  | A secret sample. |");
        expect(
            renderDiagnosticRules(
                createDiagnosticRuleRegistry([
                    {
                        code: "sample.owned",
                        description: "An owned sample.",
                        stages: ["lint", "sql"],
                    },
                ]),
            ),
        ).toContain("| `sample.owned` | `lint`, `sql` | yes | note | An owned sample. |");
        expect(
            renderDiagnosticRules(
                createDiagnosticRuleRegistry([
                    {
                        code: "sample.script",
                        description: "A script sample.",
                        stages: ["docs-commands"],
                        subject: "script",
                    },
                ]),
            ),
        ).toContain("| `sample.script` | `docs-commands` | yes | npm script | A script sample. |");
    });

    it("keeps rule codes through the real reporter and emitter", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            const findings = [
                { rule: "sample.bad", file: "note.md", line: 5, severity: "error", message: "Bad" },
                {
                    rule: "sample.bad",
                    file: "note.md",
                    line: 6,
                    severity: "warning",
                    message: "Caution",
                },
            ];
            expect(reportFindings(findings, {})).toBe(1);
            const lines = [error.mock.calls[0][0], warning.mock.calls[0][0]];
            expect(checkReportedFindings(findings, lines, rules)).toEqual([]);
            expect(lines).toEqual([
                "note.md:5: error: Bad [sample.bad]",
                "note.md:6: warning: Caution [sample.bad]",
            ]);
        } finally {
            error.mockRestore();
            warning.mockRestore();
        }
    });

    it("keeps the committed reference in sync with the registry", async () => {
        const destination = fileURLToPath(
            new URL("../docs/reference/diagnostic-rules.md", import.meta.url),
        );
        const expected = await formatGenerated(
            renderDiagnosticRules(createPackageDiagnosticRuleRegistry()),
            destination,
        );
        expect(fs.readFileSync(destination, "utf8")).toBe(expected);
    });
});
