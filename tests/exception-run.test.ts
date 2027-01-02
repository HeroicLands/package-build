/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { registerExceptionNotes } from "../engine/content-session.mjs";
import { createDiagnosticRuleRegistry, PIPELINE_STAGES } from "../engine/diagnostic-rules.mjs";
import {
    auditsRule,
    createExceptionRun,
    createExceptionRunId,
    createRepositoryExceptionStage,
    exceptionAuditFindings,
    exceptionSummaryLines,
    mergeExceptionRunSnapshots,
} from "../engine/exception-run.mjs";

describe("package diagnostic registry", () => {
    it("includes production rules and refuses colliding external definitions", () => {
        const registry = createPackageDiagnosticRuleRegistry([
            { code: "coverage.blacksmith", description: "A settlement has a smith." },
        ]);
        expect(registry.has("art.slot-size")).toBe(true);
        expect(registry.has("art.subject-xmp-duplicate")).toBe(true);
        expect(registry.has("content.note-shortcode")).toBe(true);
        expect(registry.has("content.empty-tree")).toBe(true);
        expect(registry.has("settlement.urban-share")).toBe(true);
        expect(registry.has("content.span-attributes-unclosed")).toBe(true);
        expect(registry.has("expression.sql-query-failed")).toBe(true);
        expect(registry.has("homepage.required")).toBe(true);
        expect(registry.has("coverage.blacksmith")).toBe(true);
        expect(() =>
            createPackageDiagnosticRuleRegistry([
                { code: "art.slot-size", description: "Duplicate." },
            ]),
        ).toThrow(/duplicate/);
    });
});

describe("exception run", () => {
    it("applies a legacy spoiler waiver during a coordinated run", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries: [
                {
                    rule: "content.secret-reference-key",
                    address: "place-arden",
                    reason: "Known exception",
                },
            ],
            stages: ["lint"],
        });
        const lint = run.stage("lint");
        lint.registerNotes(["demo-note-place-arden"]);
        expect(
            lint.suppress({
                rule: "content.spoiler-reference-key",
                address: "demo-note-place-arden",
            }),
        ).toBe(true);
        lint.finish();
        expect(run.finalize().counts).toEqual([1]);
    });
    it("enforces guard ownership at capture and leaves the entries of an absent guard unaudited", () => {
        const entries = [
            { rule: "settlement.urban-share", address: "place-town", reason: "Town." },
            { rule: "coverage.homed-being", address: "place-absent", reason: "No resident." },
        ];
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries,
            stages: ["index", "sql", "lint", "compile", "outline"],
        });
        const outline = run.stage("outline");
        expect(() =>
            outline.suppress({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toThrow(/does not own/);
        expect(() =>
            outline.suppress({ rule: "coverage.homed-being", address: "demo-note-place-town" }),
        ).toThrow(/does not own/);
        expect(() =>
            outline.matches({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toThrow(/does not own/);
        const index = run.stage("index");
        index.registerNotes(["demo-note-place-town"]);
        expect(
            index.suppress({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        index.finish();
        expect(
            index.matches({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        expect(run.snapshot("index").stages[0].findings).toHaveLength(1);
        const lint = run.stage("lint");
        expect(
            lint.suppress({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        lint.finish();
        const compile = run.stage("compile");
        expect(
            compile.suppress({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        compile.finish();
        run.stage("sql").finish();
        outline.finish();
        expect(run.finalize()).toEqual({ counts: [3, 0], findings: [] });
    });

    it("leaves a guard rule's entry unaudited when its guard is not in the roster", () => {
        const runId = createExceptionRunId();
        const entries = [
            { rule: "coverage.homed-being", address: "place-town", reason: "No resident." },
        ];
        const run = createExceptionRun({
            runId,
            contentPackage: "demo",
            entries,
            stages: ["outline"],
        });
        run.stage("outline").registerNotes(["demo-note-place-other"]);
        run.stage("outline").finish();
        expect(
            mergeExceptionRunSnapshots({
                runId,
                contentPackage: "demo",
                entries,
                stages: ["outline"],
                snapshots: [{ stage: "outline", snapshot: run.snapshot("outline") }],
            }),
        ).toEqual({ counts: [0], findings: [] });
    });

    it("rejects a forged guard snapshot that claims an internal finding", () => {
        const runId = createExceptionRunId();
        const entries = [
            { rule: "settlement.urban-share", address: "place-town", reason: "Town." },
        ];
        const run = createExceptionRun({
            runId,
            contentPackage: "demo",
            entries,
            stages: ["outline"],
        });
        run.stage("outline").registerNotes(["demo-note-place-town"]);
        run.stage("outline").finish();
        const snapshot = run.snapshot("outline");
        snapshot.stages[0].findings.push({
            rule: "settlement.urban-share",
            address: "demo-note-place-town",
        });
        expect(() =>
            mergeExceptionRunSnapshots({
                runId,
                contentPackage: "demo",
                entries,
                stages: ["outline"],
                snapshots: [{ stage: "outline", snapshot }],
            }),
        ).toThrow(/does not own/);
    });

    it("does not count assets or synthetic documents as authored notes", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            stages: [...PIPELINE_STAGES],
            entries: [
                { rule: "art.slot-size", address: "picture-photo", reason: "Asset." },
                { rule: "art.slot-size", address: "doc-generated", reason: "Generated." },
                { rule: "art.slot-size", address: "place-town", reason: "Authored." },
            ],
        });
        const stage = run.stage("index");
        registerExceptionNotes(stage, [
            { asset: {}, address: { canonical: "demo-note-picture-photo" } },
            { documents: {}, address: { canonical: "demo-note-doc-generated" } },
            { address: { canonical: "demo-note-place-town" } },
        ]);
        for (const name of PIPELINE_STAGES) run.stage(name).finish();
        expect(run.finalize().findings).toEqual([
            { index: 0, kind: "unmatched-address" },
            { index: 1, kind: "unmatched-address" },
            { index: 2, kind: "unused-exception" },
        ]);
    });
    it("counts uses across every stage and audits only entries whose owner stages finished", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            externalRules: [
                { code: "coverage.blacksmith", description: "Smith coverage.", owner: "coverage" },
            ],
            entries: [
                { rule: "art.slot-size", address: "place-*", reason: "Small image." },
                { rule: "coverage.blacksmith", address: "place-town", reason: "No smith." },
                { rule: "frontmatter.top-level-key", address: "place-town", reason: "Unused." },
                { rule: "site.table-in-body", address: "place-absent", reason: "Missing." },
            ],
            stages: ["lint", "site", "coverage"],
        });
        const lint = run.stage("lint");
        lint.registerNotes(["demo-note-place-town"]);
        expect(lint.suppress({ rule: "frontmatter.top-level-key" })).toBe(false);
        lint.finish();
        const site = run.stage("site");
        expect(site.suppress({ rule: "art.slot-size", address: "demo-note-place-town" })).toBe(
            true,
        );
        site.finish();
        const coverage = run.stage("coverage");
        expect(
            coverage.suppress({ rule: "coverage.blacksmith", address: "demo-note-place-town" }),
        ).toBe(true);
        coverage.finish();
        // `art.slot-size` is owned by the pipeline stages, which did not run.
        expect(run.finalize()).toEqual({
            counts: [1, 1, 0, 0],
            findings: [
                { index: 2, kind: "unused-exception" },
                { index: 3, kind: "unmatched-address" },
            ],
        });
        expect(() =>
            site.suppress({ rule: "art.slot-size", address: "demo-note-place-town" }),
        ).toThrow(/finished/);
        expect(() => run.finalize()).toThrow(/finished/);
    });

    it("audits nothing for a stage that did not finish", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries: [{ rule: "frontmatter.top-level-key", address: "place-*", reason: "Unused." }],
            stages: ["index", "sql", "lint"],
        });
        run.stage("index").registerNotes(["demo-note-place-town"]);
        run.stage("sql").finish();
        expect(run.finalize()).toEqual({ counts: [0], findings: [] });
    });

    it("audits a rule no stage consults only when the whole pipeline finished", () => {
        const entries = [{ rule: "changelog.code-fence", address: "place-town", reason: "Never." }];
        expect(createPackageDiagnosticRuleRegistry().owners(entries[0].rule)).toEqual(["tooling"]);
        const partial = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries,
            stages: ["sql", "lint"],
        });
        partial.stage("lint").registerNotes(["demo-note-place-town"]);
        partial.stage("sql").finish();
        partial.stage("lint").finish();
        expect(partial.finalize().findings).toEqual([]);
        const complete = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries,
            stages: [...PIPELINE_STAGES],
        });
        complete.stage("index").registerNotes(["demo-note-place-town"]);
        for (const name of PIPELINE_STAGES) complete.stage(name).finish();
        expect(complete.finalize().findings).toEqual([{ index: 0, kind: "unused-exception" }]);
    });

    it("rejects unknown rules, duplicate stages and undeclared participants", () => {
        const base = {
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries: [],
            stages: ["lint"],
        };
        expect(() =>
            createExceptionRun({
                ...base,
                entries: [{ rule: "content.unknown", address: "*", reason: "Typo." }],
            }),
        ).toThrow(/unknown rule/);
        expect(() => createExceptionRun({ ...base, stages: ["lint", "lint"] })).toThrow(
            /duplicate/,
        );
        expect(() => createExceptionRun(base).stage("build")).toThrow(/unknown exception stage/);
    });

    it("attributes overlapping entries to the first match across stages", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries: [
                { rule: "art.slot-size", address: "*", reason: "First." },
                { rule: "art.slot-size", address: "place-*", reason: "Second." },
            ],
            stages: [...PIPELINE_STAGES],
        });
        const lint = run.stage("lint");
        lint.registerNotes(["demo-note-place-one"]);
        const compile = run.stage("compile");
        expect(compile.suppress({ rule: "art.slot-size", address: "demo-note-place-one" })).toBe(
            true,
        );
        for (const name of PIPELINE_STAGES) run.stage(name).finish();
        expect(run.finalize()).toEqual({
            counts: [1, 0],
            findings: [{ index: 1, kind: "unused-exception" }],
        });
    });

    it("merges independent process snapshots before checking unused exceptions", () => {
        const entries = [
            { rule: "art.slot-size", address: "place-*", reason: "Image." },
            { rule: "coverage.blacksmith", address: "place-town", reason: "No smith." },
            { rule: "content.note-shortcode", address: "place-absent", reason: "Missing." },
        ];
        const externalRules = [
            { code: "coverage.blacksmith", description: "Smith coverage.", owner: "coverage" },
        ];
        const options = {
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries,
            externalRules,
        };
        const lint = createExceptionRun({ ...options, stages: ["index", "sql", "lint", "links"] });
        lint.stage("lint").registerNotes(["demo-note-place-town"]);
        for (const name of ["index", "sql", "lint", "links"]) lint.stage(name).finish();
        const build = createExceptionRun({ ...options, stages: ["compile", "coverage"] });
        expect(
            build
                .stage("compile")
                .suppress({ rule: "art.slot-size", address: "demo-note-place-town" }),
        ).toBe(true);
        build.stage("compile").finish();
        expect(
            build
                .stage("coverage")
                .suppress({ rule: "coverage.blacksmith", address: "demo-note-place-town" }),
        ).toBe(true);
        build.stage("coverage").finish();
        const stages = [...PIPELINE_STAGES, "coverage"];
        const snapshots = JSON.parse(
            JSON.stringify([
                ...["index", "sql", "lint", "links"].map((stage) => ({
                    stage,
                    snapshot: lint.snapshot(stage),
                })),
                { stage: "compile", snapshot: build.snapshot("compile") },
                { stage: "coverage", snapshot: build.snapshot("coverage") },
            ]),
        );
        expect(mergeExceptionRunSnapshots({ ...options, stages, snapshots })).toEqual({
            counts: [1, 1, 0],
            findings: [{ index: 2, kind: "unmatched-address" }],
        });
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages,
                snapshots: [{ stage: "lint", snapshot: lint.snapshot("lint") }],
            }),
        ).toThrow(/unfinished/);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["lint"],
                snapshots: [
                    { stage: "lint", snapshot: lint.snapshot("lint") },
                    { stage: "lint", snapshot: lint.snapshot("lint") },
                ],
            }),
        ).toThrow(/duplicate/);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                entries: [],
                stages: ["lint"],
                snapshots: [{ stage: "lint", snapshot: lint.snapshot("lint") }],
            }),
        ).toThrow(/configuration/);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                runId: createExceptionRunId(),
                stages: ["lint"],
                snapshots: [{ stage: "lint", snapshot: lint.snapshot("lint") }],
            }),
        ).toThrow(/invocation/);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["compile"],
                snapshots: [{ stage: "compile", snapshot: lint.snapshot("lint") }],
            }),
        ).toThrow(/participant/);
        const malformed = lint.snapshot("lint");
        malformed.stages[0].notes.push(42 as never);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["lint"],
                snapshots: [{ stage: "lint", snapshot: malformed }],
            }),
        ).toThrow(/note address/);
        const invalidFinding = lint.snapshot("lint");
        invalidFinding.stages[0].findings.push({ rule: "art.slot-size", address: {} as never });
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["lint"],
                snapshots: [{ stage: "lint", snapshot: invalidFinding }],
            }),
        ).toThrow(/finding/);
    });

    it("rejects malformed notes and findings before completing a stage", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries: [],
            stages: ["lint"],
        });
        const lint = run.stage("lint");
        expect(() => lint.registerNotes([42 as never])).toThrow(/note address/);
        expect(() => lint.suppress({ rule: "art.slot-size", address: 12 as never })).toThrow(
            /finding/,
        );
        expect(() => lint.suppress(null as never)).toThrow(/finding/);
        expect(run.finalize()).toEqual({ counts: [], findings: [] });
    });
});

describe("owner stages", () => {
    it("audits a rule only when every one of its owner stages finished", () => {
        expect(auditsRule(["lint"], new Set(["lint", "sql"]))).toBe(true);
        expect(auditsRule(["index", "sql", "lint", "compile"], new Set(["sql", "lint"]))).toBe(
            false,
        );
        expect(auditsRule(["coverage"], new Set(PIPELINE_STAGES))).toBe(false);
        expect(auditsRule(["coverage"], new Set(["coverage"]))).toBe(true);
        expect(auditsRule([], new Set(PIPELINE_STAGES))).toBe(false);
        expect(auditsRule(["configuration"], new Set(["lint"]))).toBe(false);
        expect(auditsRule(["configuration"], new Set(PIPELINE_STAGES))).toBe(true);
    });
});

describe("exception summary", () => {
    it("prints a line per entry in configuration order, then the total", () => {
        expect(
            exceptionSummaryLines(
                [
                    { rule: "settlement.urban-share", address: "affiliation-towncouncil" },
                    { rule: "settlement.notes", address: "place-north*" },
                ],
                [3, 0],
            ),
        ).toEqual([
            "Exception settlement.urban-share at affiliation-towncouncil suppressed 3 finding(s).",
            "Exception settlement.notes at place-north* suppressed 0 finding(s).",
            "Exceptions suppressed 3 finding(s) in total.",
        ]);
        expect(exceptionSummaryLines([], [])).toEqual([]);
    });
});

describe("exceptions whose subject is not a note", () => {
    it("declares a rule's subject and refuses an unknown or explicit note subject", () => {
        const registry = createPackageDiagnosticRuleRegistry();
        expect(registry.subject("commands.script-undeclared")).toBe("script");
        expect(registry.subject("commands.program-unreferenced")).toBe("file");
        expect(registry.subject("coverage.key-unreferenced")).toBe("lang-key");
        expect(registry.subject("lang.hardcoded-text")).toBe("template-text");
        expect(registry.subject("settlement.urban-share")).toBe("note");
        expect(registry.waivable("commands.script-undeclared")).toBe(true);
        expect(registry.waivable("commands.referenced-program-missing")).toBe(false);
        for (const subject of ["note", "page"])
            expect(() =>
                createDiagnosticRuleRegistry([
                    { code: "demo.rule", description: "A rule.", stages: ["lint"], subject },
                ]),
            ).toThrow(/subject other than a note/);
    });

    it("matches the whole subject, registers it per kind and audits it", () => {
        const entries = [
            { rule: "commands.script-undeclared", address: "release:*", reason: "Maintainer." },
            { rule: "commands.program-unreferenced", address: "tools/*.mjs", reason: "Manual." },
            { rule: "commands.program-unreferenced", address: "check.mjs", reason: "Partial." },
            { rule: "commands.script-unresolved", address: "absent", reason: "Gone." },
        ];
        const options = { runId: createExceptionRunId(), contentPackage: "demo", entries };
        const run = createExceptionRun({ ...options, stages: ["docs-commands"] });
        const stage = run.stage("docs-commands");
        stage.registerSubjects("script", ["release:npm", "check"]);
        stage.registerSubjects("file", ["tools/check.mjs", "package.json"]);
        expect(stage.suppress({ rule: "commands.script-undeclared", address: "release:npm" })).toBe(
            true,
        );
        expect(
            stage.suppress({ rule: "commands.program-unreferenced", address: "tools/check.mjs" }),
        ).toBe(true);
        expect(stage.suppress({ rule: "commands.script-undeclared", address: "check" })).toBe(
            false,
        );
        expect(() => stage.registerSubjects("note", ["demo-none-place-town"])).toThrow(
            /unknown exception subject/,
        );
        stage.finish();
        const snapshot = JSON.parse(JSON.stringify(run.snapshot("docs-commands")));
        expect(snapshot.stages[0].subjects).toEqual({
            script: ["release:npm", "check"],
            file: ["tools/check.mjs", "package.json"],
        });
        const audit = run.finalize();
        expect(audit).toEqual({
            counts: [1, 1, 0, 0],
            findings: [
                { index: 2, kind: "unmatched-address" },
                { index: 3, kind: "unmatched-address" },
            ],
        });
        expect(
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["docs-commands"],
                snapshots: [{ stage: "docs-commands", snapshot }],
            }),
        ).toEqual(audit);
        expect(
            exceptionAuditFindings(audit.findings, { exceptions: entries }).map(
                (finding) => finding.message,
            ),
        ).toEqual([
            'exception "check.mjs" matches no repository file',
            'exception "absent" matches no npm script',
        ]);
    });

    it("gives a configuration with no exceptions a participant that reports nothing", () => {
        const { stage, report } = createRepositoryExceptionStage({
            name: "lang-coverage",
            config: { contentPackage: "demo", exceptions: [] },
        });
        expect(stage.suppress({ rule: "coverage.key-unreferenced", address: "SOHL.a" })).toBe(
            false,
        );
        expect(report()).toEqual({ summary: [], findings: [] });
        expect(() =>
            createRepositoryExceptionStage({ name: "spelling", config: { exceptions: [] } }),
        ).toThrow(/unknown exception stage/);
    });
});
