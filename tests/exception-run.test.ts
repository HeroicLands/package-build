/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { createExceptionRun, mergeExceptionRunSnapshots } from "../engine/exception-run.mjs";

describe("package diagnostic registry", () => {
    it("includes production rules and refuses colliding external definitions", () => {
        const registry = createPackageDiagnosticRuleRegistry([
            { code: "coverage.blacksmith", description: "A settlement has a smith." },
        ]);
        expect(registry.has("art.slot-size")).toBe(true);
        expect(registry.has("art.subject-xmp-duplicate")).toBe(true);
        expect(registry.has("content.note-shortcode")).toBe(true);
        expect(registry.has("content.empty-tree")).toBe(true);
        expect(registry.has("coverage.blacksmith")).toBe(true);
        expect(() =>
            createPackageDiagnosticRuleRegistry([
                { code: "art.slot-size", description: "Duplicate." },
            ]),
        ).toThrow(/duplicate/);
    });
});

describe("exception run", () => {
    it("waits for all stages and counts uses across lint, build and an external guard", () => {
        const run = createExceptionRun({
            contentPackage: "demo",
            externalRules: [{ code: "coverage.blacksmith", description: "Smith coverage." }],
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
        const base = { contentPackage: "demo", entries: [], stages: ["lint"] };
        expect(() =>
            createExceptionRun({
                ...base,
                entries: [{ rule: "content.unknown", address: "*", reason: "Typo." }],
            }),
        ).toThrow(/unknown rule/);
        expect(() => createExceptionRun({ ...base, stages: ["lint", "lint"] })).toThrow(
            /duplicate/,
        );
        expect(() => createExceptionRun(base).stage("build")).toThrow(/unknown stage/);
    });

    it("attributes overlapping entries to the first match across stages", () => {
        const run = createExceptionRun({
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
        const externalRules = [{ code: "coverage.blacksmith", description: "Smith coverage." }];
        const options = { contentPackage: "demo", entries, externalRules };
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
        const snapshots = JSON.parse(JSON.stringify([lint.snapshot(), build.snapshot()]));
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
                snapshots: [lint.snapshot()],
            }),
        ).toThrow(/unfinished/);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                stages: ["lint"],
                snapshots: [lint.snapshot(), lint.snapshot()],
            }),
        ).toThrow(/duplicate/);
        expect(() =>
            mergeExceptionRunSnapshots({
                ...options,
                entries: [],
                stages: ["lint"],
                snapshots: [lint.snapshot()],
            }),
        ).toThrow(/configuration/);
    });
});
