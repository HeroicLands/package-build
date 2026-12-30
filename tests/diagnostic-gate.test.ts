/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { reportFindings, toDiagnostics } from "../bin/report.mjs";
import {
    emitDiagnostic,
    MISSING_RULE_CODE,
    requireRule,
    ruleLessDiagnosticCount,
} from "../engine/diagnostics.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { isReviewedSite, REVIEWED_SITE_CATEGORIES } from "../ci/diagnostic-coverage.mjs";

describe("diagnostic coverage gate", () => {
    it("passes the source screen with no missing or unknown rule", () => {
        const script = fileURLToPath(new URL("../ci/diagnostic-coverage.mjs", import.meta.url));
        const run = spawnSync(process.execPath, [script], { encoding: "utf8" });
        expect(run.stdout).toBe("");
        expect(run.status, run.stderr).toBe(0);
    });

    it("reviews only the documented site categories", () => {
        for (const category of REVIEWED_SITE_CATEGORIES) expect(category.reason).toMatch(/\.$/);
        expect(
            isReviewedSite({ kind: "missing-rule", detail: "finding with severity has no rule" }),
        ).toBe(false);
        expect(isReviewedSite({ kind: "unclassified", detail: "parse failed: bad" })).toBe(false);
        expect(
            isReviewedSite({
                kind: "unclassified",
                detail: "spread may add or override a finding rule",
            }),
        ).toBe(true);
    });

    it("registers the code that reports a missing rule", () => {
        expect(createPackageDiagnosticRuleRegistry().has(MISSING_RULE_CODE)).toBe(true);
    });

    it("turns a finding with no rule into a located error", () => {
        const before = ruleLessDiagnosticCount();
        const result = requireRule({
            file: "a.md",
            line: 3,
            column: 2,
            severity: "warning",
            message: "odd",
        });
        expect(result).toEqual({
            file: "a.md",
            line: 3,
            column: 2,
            severity: "error",
            message: "a warning carries no rule: odd",
            rule: MISSING_RULE_CODE,
        });
        expect(ruleLessDiagnosticCount()).toBe(before + 1);
        const kept = { severity: "warning", message: "fine", rule: "link.unresolved" };
        expect(requireRule(kept)).toBe(kept);
    });

    it("prints a ruleless diagnostic as an error with the missing-rule code", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        emitDiagnostic({ file: "a.md", severity: "warning", message: "odd" });
        expect(warn).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledWith(
            `a.md: error: a warning carries no rule: odd [${MISSING_RULE_CODE}]`,
        );
        error.mockRestore();
        warn.mockRestore();
    });

    it("counts a ruleless finding among the errors reportFindings returns", () => {
        const emit = vi.fn();
        const errors = reportFindings([{ file: "a.md", severity: "warning", message: "odd" }], {
            emit,
        });
        expect(errors).toBe(1);
        expect(emit.mock.calls[0][0].rule).toBe(MISSING_RULE_CODE);
        expect(
            toDiagnostics([{ severity: "error", message: "m", rule: "link.unresolved" }], {
                file: "b.md",
            })[0].rule,
        ).toBe("link.unresolved");
    });
});
