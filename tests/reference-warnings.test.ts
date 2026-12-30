/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import { BasePackCompiler } from "../engine/base-compiler.mjs";
import { siteBuildFailed } from "../engine/site-build.mjs";
import { pageDiagnostics } from "../engine/site-page.mjs";
import {
    isErrorFinding,
    referenceSeverity,
    REFERENCE_WARNING_RULES,
} from "../engine/reference-warnings.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { unresolvedFootnoteReferences } from "../engine/content-footnotes.mjs";

const RULES = createPackageDiagnosticRuleRegistry();

describe("the warning rules", () => {
    it("are each a registered rule", () => {
        expect([...REFERENCE_WARNING_RULES].filter((code) => !RULES.has(code))).toEqual([]);
    });

    it("decide a finding's severity by its rule", () => {
        expect(referenceSeverity("link.unresolved")).toBe("warning");
        expect(referenceSeverity("content.run-word-unknown")).toBe("warning");
        expect(referenceSeverity("content.duplicate-address")).toBe("error");
        expect(isErrorFinding({ rule: "link.unlabelled", severity: "error" })).toBe(false);
        expect(isErrorFinding({ rule: "link.invalid-address" })).toBe(true);
        expect(isErrorFinding({ rule: "link.invalid-address", severity: "warning" })).toBe(false);
    });
});

describe("a build carries on past a warning", () => {
    /** A compiler reduced to the body-findings reporter. */
    function compiler() {
        const pass: any = Object.create(BasePackCompiler.prototype);
        pass.currentNote = { absPath: "/tree/note.md" };
        pass.errorCount = 0;
        pass.corpus = {};
        return pass;
    }

    it.each([
        "link.unresolved",
        "link.unlabelled",
        "content.footnote-undefined",
        "content.footnote-unused",
        "content.run-word-unknown",
        "content.run-language-unknown",
        "table.sql-query-failed",
    ])("compiles a note whose only body finding is %s", (rule) => {
        const pass = compiler();
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            expect(() =>
                pass.reportConvertBodyFindings([
                    { file: "/tree/note.md", line: 3, column: 1, rule, message: "a finding" },
                ]),
            ).not.toThrow();
            expect(pass.errorCount).toBe(0);
            expect(pass.currentNote.firstFailure).toBeUndefined();
            expect(warn).toHaveBeenCalledTimes(1);
            expect(String(warn.mock.calls[0][0])).toContain(`warning: a finding [${rule}]`);
            expect(error).not.toHaveBeenCalled();
        } finally {
            warn.mockRestore();
            error.mockRestore();
        }
    });

    it("still declines a note whose body holds an error beside a warning", () => {
        const pass = compiler();
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            expect(() =>
                pass.reportConvertBodyFindings([
                    { line: 3, column: 1, rule: "link.unresolved", message: "unresolved" },
                    { line: 4, column: 1, rule: "link.invalid-address", message: "malformed" },
                ]),
            ).toThrow();
            expect(pass.errorCount).toBe(1);
            expect(warn).toHaveBeenCalledTimes(1);
        } finally {
            warn.mockRestore();
            error.mockRestore();
        }
    });

    it("writes the site when every page finding is a warning", () => {
        const empty = {
            gates: {
                homepages: [],
                frontmatterLinks: [],
                addressErrors: [],
                staleManifests: [],
                unaddressable: [],
            },
            tableErrors: [
                {
                    source: "/tree/note.md",
                    line: 4,
                    column: 1,
                    rule: "table.sql-query-failed",
                    severity: "warning",
                    reason: "SQL query failed, so the table is left out: Binder Error",
                },
            ],
            expressionErrors: [],
            secretErrors: [
                { file: "/tree/note.md", line: 2, column: 5, rule: "content.run-word-unknown" },
            ],
            captionErrors: [],
            headingErrors: [],
            footnoteErrors: unresolvedFootnoteReferences("Body.[^z]").map((finding) => ({
                ...finding,
                file: "/tree/note.md",
            })),
            wikiErrors: [
                {
                    file: "/tree/note.md",
                    link: "[[place-nowhere|Nowhere]]",
                    occurrence: 1,
                    reason: "unresolved",
                    target: "place-nowhere",
                    rule: "link.unresolved",
                },
            ],
            imageErrors: [],
            embedErrors: [],
        };
        expect(siteBuildFailed(empty)).toBe(false);
        const diagnostics = pageDiagnostics(empty, () => "[[place-nowhere|Nowhere]]");
        expect(diagnostics.map((d: any) => d.severity)).toEqual([
            "warning",
            "warning",
            "warning",
            "warning",
        ]);
        expect(
            siteBuildFailed({
                ...empty,
                wikiErrors: [{ ...empty.wikiErrors[0], rule: "link.invalid-address" }],
            }),
        ).toBe(true);
    });
});
