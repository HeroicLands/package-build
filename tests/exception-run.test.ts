/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { registerExceptionNotes } from "../engine/content-session.mjs";
import {
    createExceptionRun,
    createExceptionRunId,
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
    it("enforces guard ownership at capture and requires every external rule owner before audit", () => {
        const entries = [
            { rule: "settlement.urban-share", address: "place-town", reason: "Town." },
            { rule: "coverage.homed-being", address: "place-town", reason: "No resident." },
        ];
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            entries,
            stages: ["index", "lint", "compile", "outline"],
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
        outline.finish();
        expect(() => run.finalize()).toThrow(/requires guard coverage/);
    });

    it("rejects snapshots whose roster omits the owner of a configured guard rule", () => {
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
        run.stage("outline").registerNotes(["demo-note-place-town"]);
        run.stage("outline").finish();
        expect(() =>
            mergeExceptionRunSnapshots({
                runId,
                contentPackage: "demo",
                entries,
                stages: ["outline"],
                snapshots: [{ stage: "outline", snapshot: run.snapshot("outline") }],
            }),
        ).toThrow(/requires guard coverage/);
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
            stages: ["index"],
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
        stage.finish();
        expect(run.finalize().findings).toEqual([
            { index: 0, kind: "unmatched-address" },
            { index: 1, kind: "unmatched-address" },
            { index: 2, kind: "unused-exception" },
        ]);
    });
    it("waits for all stages and counts uses across lint, build and an external guard", () => {
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "demo",
            externalRules: [
                { code: "coverage.blacksmith", description: "Smith coverage.", owner: "coverage" },
            ],
            entries: [
                { rule: "art.slot-size", address: "place-*", reason: "Small image." },
                { rule: "coverage.blacksmith", address: "place-town", reason: "No smith." },
                { rule: "content.note-shortcode", address: "place-town", reason: "Unused." },
                { rule: "art.slot-size", address: "place-absent", reason: "Missing." },
            ],
            stages: ["lint", "build", "coverage"],
        });
        const lint = run.stage("lint");
        lint.registerNotes(["demo-note-place-town"]);
        expect(lint.suppress({ rule: "content.note-shortcode" })).toBe(false);
        lint.finish();
        expect(() => run.finalize()).toThrow(/build.*coverage/);

        const build = run.stage("build");
        expect(build.suppress({ rule: "art.slot-size", address: "demo-note-place-town" })).toBe(
            true,
        );
        build.finish();
        const coverage = run.stage("coverage");
        expect(
            coverage.suppress({ rule: "coverage.blacksmith", address: "demo-note-place-town" }),
        ).toBe(true);
        coverage.finish();
        expect(run.finalize()).toEqual({
            counts: [1, 1, 0, 0],
            findings: [
                { index: 2, kind: "unused-exception" },
                { index: 3, kind: "unmatched-address" },
            ],
        });
        expect(() =>
            build.suppress({ rule: "art.slot-size", address: "demo-note-place-town" }),
        ).toThrow(/finished/);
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
            stages: ["lint", "build"],
        });
        const lint = run.stage("lint");
        lint.registerNotes(["demo-note-place-one"]);
        lint.finish();
        const build = run.stage("build");
        expect(build.suppress({ rule: "art.slot-size", address: "demo-note-place-one" })).toBe(
            true,
        );
        build.finish();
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
        const lint = createExceptionRun({ ...options, stages: ["lint"] });
        lint.stage("lint").registerNotes(["demo-note-place-town"]);
        lint.stage("lint").finish();
        const build = createExceptionRun({ ...options, stages: ["build", "coverage"] });
        expect(
            build
                .stage("build")
                .suppress({ rule: "art.slot-size", address: "demo-note-place-town" }),
        ).toBe(true);
        build.stage("build").finish();
        expect(
            build
                .stage("coverage")
                .suppress({ rule: "coverage.blacksmith", address: "demo-note-place-town" }),
        ).toBe(true);
        build.stage("coverage").finish();
        const snapshots = JSON.parse(
            JSON.stringify([
                { stage: "lint", snapshot: lint.snapshot("lint") },
                { stage: "build", snapshot: build.snapshot("build") },
                { stage: "coverage", snapshot: build.snapshot("coverage") },
            ]),
        );
        expect(
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["lint", "build", "coverage"],
                snapshots,
            }),
        ).toEqual({
            counts: [1, 1, 0],
            findings: [{ index: 2, kind: "unmatched-address" }],
        });
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["lint", "build", "coverage"],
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
                stages: ["build"],
                snapshots: [{ stage: "build", snapshot: lint.snapshot("lint") }],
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
        expect(() => run.finalize()).toThrow(/unfinished/);
    });
});
