/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { indexRecordsFor } from "../engine/content-index.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
    UNCONSULTED_STAGES,
} from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { createExceptionRun, createExceptionRunId } from "../engine/exception-run.mjs";
import { normalizeDiagnosticExceptions } from "../content-config.mjs";
import { createPdfFindingFilter } from "../engine/pdf-exceptions.mjs";
import { BasePackCompiler } from "../engine/base-compiler.mjs";

const UNWAIVABLE = [
    "affiliation.office-holder-spoiler",
    "art.derivative-composition-private",
    "art.derivative-note-private",
    "cohort.roster-invalid",
    "compile.document-incomplete",
    "compile.pack-routing-incomplete",
    "config.exception-address",
    "config.exception-reason",
    "config.exception-rule",
    "config.exception-shape",
    "config.exception-unknown-rule",
    "config.exception-unmatched",
    "config.exception-unused",
    "config.exception-unwaivable",
    "config.exception-urban-share-complete",
    "content.block-nested-spoiler",
    "content.foundry-incomplete",
    "content.index-incomplete",
    "content.spoiler-heading-no-page",
    "content.spoiler-membership-mention",
    "content.table-incomplete",
    "frontmatter.social-tie-spoiler-membership",
    "population.spoiler-journal-destination",
    "population.spoiler-relation-unresolved",
    "see-also.address-spoiler",
];

/** A participant that suppresses every finding it is asked about. */
function permissiveTracker() {
    return {
        supportsRule: () => true,
        registerNotes: () => {},
        matches: () => true,
        suppress: vi.fn(() => true),
    };
}

describe("unwaivable rules", () => {
    const registry = createPackageDiagnosticRuleRegistry();

    it("marks exactly the rules no exception waives", () => {
        const unconsulted = registry
            .list()
            .filter((rule) => rule.stages?.every((stage) => UNCONSULTED_STAGES.includes(stage)))
            .map((rule) => rule.code);
        expect(
            registry
                .list()
                .filter((rule) => rule.waivable === false)
                .map((rule) => rule.code)
                .sort(),
        ).toEqual([...new Set([...UNWAIVABLE, ...unconsulted])].sort());
        for (const code of UNWAIVABLE) expect(registry.waivable(code)).toBe(false);
        expect(registry.waivable("config.list")).toBe(false);
        expect(registry.waivable("link.unresolved")).toBe(true);
        expect(registry.waivable("absent.rule")).toBe(false);
    });

    it("marks a rule owned only by stages that consult no exception", () => {
        const local = createDiagnosticRuleRegistry([
            { code: "demo.config", description: "A rule.", stages: ["configuration"] },
            { code: "demo.tool", description: "A rule.", stages: ["configuration", "tooling"] },
            { code: "demo.mixed", description: "A rule.", stages: ["configuration", "lint"] },
            { code: "demo.free", description: "A rule." },
        ]);
        expect(local.waivable("demo.config")).toBe(false);
        expect(local.waivable("demo.tool")).toBe(false);
        expect(local.waivable("demo.mixed")).toBe(true);
        expect(local.waivable("demo.free")).toBe(true);
    });

    it("never suppresses a finding of an undeclared rule and does not throw for it", () => {
        const tracker = createExceptionTracker({
            rules: registry,
            contentPackage: "sohl",
            entries: [{ rule: "link.unresolved", address: "*", reason: "Known" }],
        });
        tracker.registerNotes(["sohl-sohl-skill-clmb"]);
        const finding = { rule: "settlement.undeclared-dynamic", address: "sohl-sohl-skill-clmb" };
        expect(tracker.supportsRule(finding.rule)).toBe(false);
        expect(tracker.matches(finding)).toBe(false);
        expect(tracker.suppress(finding)).toBe(false);
        expect(tracker.counts()).toEqual([0]);
    });

    it("accepts waivable only as false and keeps the mark when extended", () => {
        expect(() =>
            createDiagnosticRuleRegistry([
                { code: "demo.rule", description: "A rule.", waivable: true },
            ]),
        ).toThrow(/waivable only to false/);
        const extended = createDiagnosticRuleRegistry([
            { code: "demo.secret", description: "A rule.", waivable: false },
        ]).extend([{ code: "demo.other", description: "Another rule." }]);
        expect(extended.waivable("demo.secret")).toBe(false);
        expect(extended.waivable("demo.other")).toBe(true);
    });

    it.each(UNWAIVABLE)("refuses an exception for %s at load", (rule) => {
        let failure: any;
        try {
            normalizeDiagnosticExceptions([
                { rule: "link.unresolved", address: "skill-clmb", reason: "Known" },
                { rule, address: "skill-clmb", reason: "Known" },
            ]);
        } catch (error) {
            failure = error;
        }
        expect(failure).toBeInstanceOf(TypeError);
        expect(failure.rule).toBe("config.exception-unwaivable");
        expect(failure.field).toBe("exceptions[1].rule");
        expect(failure.message).toBe(
            `package-build config: \`exceptions[1].rule\` names ${rule}, which no exception can waive.`,
        );
    });

    it("never suppresses a finding of an unwaivable rule through a tracker holding an entry for it", () => {
        const tracker = createExceptionTracker({
            rules: registry,
            contentPackage: "sohl",
            entries: UNWAIVABLE.map((rule) => ({ rule, address: "*", reason: "Known" })),
        });
        tracker.registerNotes(["sohl-sohl-skill-clmb"]);
        for (const rule of UNWAIVABLE) {
            const finding = { rule, address: "sohl-sohl-skill-clmb" };
            expect(tracker.matches(finding)).toBe(false);
            expect(tracker.suppress(finding)).toBe(false);
        }
        expect(tracker.counts()).toEqual(UNWAIVABLE.map(() => 0));
        expect(tracker.audit()).toEqual(
            UNWAIVABLE.map((_, index) => ({ index, kind: "unused-exception" })),
        );
    });

    it("never suppresses a finding of an unwaivable rule through an exception run stage", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "sohl",
            stages: ["index", "compile"],
            entries: UNWAIVABLE.map((rule) => ({ rule, address: "*", reason: "Known" })),
        });
        for (const name of ["index", "compile"]) {
            const stage = run.stage(name);
            stage.registerNotes(["sohl-sohl-skill-clmb"]);
            for (const rule of UNWAIVABLE)
                expect(stage.suppress({ rule, address: "sohl-sohl-skill-clmb" })).toBe(false);
            stage.finish();
        }
        expect(run.finalize().counts).toEqual(UNWAIVABLE.map(() => 0));
    });

    it("keeps unwaivable findings in the PDF filter even when the participant would suppress them", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "unwaivable-pdf-"));
        const file = path.join(root, "clmb.md");
        fs.writeFileSync(
            file,
            "---\ntype: skill\nshortcode: clmb\nname: { full: clmb }\n---\n\nText.\n",
        );
        try {
            const tracker = permissiveTracker();
            const filter = createPdfFindingFilter({
                records: indexRecordsFor({ contentBase: root, skipDirectories: [] }),
                contentBase: root,
                contentPackage: "sohl",
                exceptionTracker: tracker,
            });
            const findings = UNWAIVABLE.map((rule, line) => ({
                file,
                line: line + 1,
                column: 1,
                severity: "error",
                rule,
                message: "kept",
            }));
            const waived = { ...findings[0], rule: "link.unresolved" };
            expect(filter([...findings, waived])).toEqual(findings);
            expect(tracker.suppress).toHaveBeenCalledTimes(1);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("reports unwaivable body findings even when the participant would suppress them", () => {
        const tracker = permissiveTracker();
        const file = "/content/clmb.md";
        const noteError = vi.fn();
        const noteWarn = vi.fn();
        const compiler: any = {
            exceptionTracker: tracker,
            linkIndex: { sourceAddresses: new Map([[file, "sohl-sohl-skill-clmb"]]) },
            currentNote: { absPath: file },
            errorCount: 0,
            noteError,
            noteWarn,
        };
        const findings = [
            ...UNWAIVABLE.map((rule, line) => ({
                file,
                line: line + 1,
                column: 1,
                rule,
                message: rule,
            })),
            { file, line: 99, column: 1, rule: "link.unresolved", message: "waived" },
        ];
        expect(() =>
            BasePackCompiler.prototype.reportConvertBodyFindings.call(compiler, findings),
        ).toThrow(/finding\(s\) in the note body/);
        expect(noteError.mock.calls.map(([message]) => message)).toEqual(
            UNWAIVABLE.filter((rule) => rule !== "population.spoiler-relation-unresolved"),
        );
        expect(noteWarn.mock.calls.map(([message]) => message)).toEqual([
            "population.spoiler-relation-unresolved",
        ]);
        expect(tracker.suppress).toHaveBeenCalledTimes(1);
        expect(tracker.suppress).toHaveBeenCalledWith({
            rule: "link.unresolved",
            address: "sohl-sohl-skill-clmb",
        });
    });
});
