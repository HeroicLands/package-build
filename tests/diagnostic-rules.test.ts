/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
    SPOILER_RULE_ALIASES,
} from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";

const definitions = [
    { code: "settlement.urban-share", description: "Checks the share of urban population." },
    { code: "coverage.blacksmith", description: "Checks blacksmith coverage." },
    { code: "coverage.innkeeper", description: "Checks innkeeper coverage." },
];

describe("diagnostic rule registry", () => {
    it("accepts every legacy spoiler rule as an alias with the same owners", () => {
        const rules = createPackageDiagnosticRuleRegistry();
        for (const [legacy, canonical] of Object.entries(SPOILER_RULE_ALIASES)) {
            expect(rules.has(legacy)).toBe(true);
            expect(rules.owners(legacy)).toEqual(rules.owners(canonical));
            expect(rules.waivable(legacy)).toBe(rules.waivable(canonical));
        }
    });
    it("rejects duplicate, malformed and undocumented codes", () => {
        expect(() => createDiagnosticRuleRegistry([...definitions, definitions[0]])).toThrow(
            /duplicate/i,
        );
        expect(() =>
            createDiagnosticRuleRegistry([{ code: "bad code", description: "A rule." }]),
        ).toThrow();
        expect(() =>
            createDiagnosticRuleRegistry([{ code: "missing.description", description: " " }]),
        ).toThrow();
    });

    it("merges external guard rules while preserving distinct identities", () => {
        const rules = createDiagnosticRuleRegistry(definitions.slice(0, 1)).extend(
            definitions.slice(1),
        );
        expect(rules.has("coverage.blacksmith")).toBe(true);
        expect(rules.has("coverage.innkeeper")).toBe(true);
        expect(() => rules.extend([definitions[0]])).toThrow(/duplicate/i);
    });
});

describe("exception tracker", () => {
    it("honors a legacy secret rule waiver for the canonical spoiler finding", () => {
        const rules = createPackageDiagnosticRuleRegistry();
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                {
                    rule: "content.secret-reference-key",
                    address: "place-arden",
                    reason: "Known exception",
                },
            ],
        });
        tracker.registerNotes(["demo-note-place-arden"]);
        expect(
            tracker.suppress({
                rule: "content.spoiler-reference-key",
                address: "demo-note-place-arden",
            }),
        ).toBe(true);
        expect(tracker.audit()).toEqual([]);
    });
    const rules = createDiagnosticRuleRegistry(definitions);
    it("checks the same matches without consuming or changing the audit", () => {
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [{ rule: "settlement.urban-share", address: "place-*", reason: "One rule." }],
        });
        tracker.registerNotes(["demo-note-place-town"]);
        expect(
            tracker.matches({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        expect(
            tracker.matches({ rule: "settlement.urban-share", address: "other-note-place-town" }),
        ).toBe(false);
        expect(
            tracker.matches({ rule: "coverage.blacksmith", address: "demo-note-place-town" }),
        ).toBe(false);
        expect(tracker.matches({ rule: "missing.rule", address: "demo-note-place-town" })).toBe(
            false,
        );
        expect(tracker.suppress({ rule: "missing.rule", address: "demo-note-place-town" })).toBe(
            false,
        );
        expect(tracker.counts()).toEqual([0]);
        expect(tracker.audit()).toEqual([{ index: 0, kind: "unused-exception" }]);
        expect(
            tracker.suppress({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        expect(
            tracker.matches({ rule: "settlement.urban-share", address: "demo-note-place-town" }),
        ).toBe(true);
        expect(tracker.counts()).toEqual([1]);
    });
    it("refuses missing fields, unknown codes and unrecognized fields", () => {
        for (const entries of [
            [{ rule: "settlement.urban-share", address: "*" }],
            [{ rule: "absent.rule", address: "*", reason: "Does not apply." }],
            [{ rule: "settlement.urban-share", address: "", reason: "Does not apply." }],
            [{ rule: "settlement.urban-share", address: "*", reason: " ", scope: "all" }],
        ])
            expect(() =>
                createExceptionTracker({ rules, entries, contentPackage: "demo" }),
            ).toThrow();
    });

    it("aggregates across callers, checks address and rule, and distinguishes stale entries", () => {
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                { rule: "settlement.urban-share", address: "place-*rgn", reason: "No cities." },
                { rule: "coverage.blacksmith", address: "*", reason: "No smiths." },
                { rule: "coverage.innkeeper", address: "place-missing", reason: "No inns." },
                { rule: "coverage.innkeeper", address: "place-moonrgn", reason: "Rural." },
            ],
        });
        tracker.registerNotes(["demo-note-place-moonrgn", "demo-note-place-other"]);
        expect(
            tracker.suppress({
                rule: "settlement.urban-share",
                address: "demo-note-place-moonrgn",
            }),
        ).toBe(true);
        expect(
            tracker.suppress({ rule: "coverage.blacksmith", address: "demo-note-place-other" }),
        ).toBe(true);
        expect(
            tracker.suppress({ rule: "coverage.innkeeper", address: "demo-note-place-other" }),
        ).toBe(false);
        expect(tracker.suppress({ rule: "coverage.blacksmith" })).toBe(false);
        expect(
            tracker.suppress({ rule: "coverage.blacksmith", address: "other-note-place-moonrgn" }),
        ).toBe(false);
        expect(tracker.counts()).toEqual([1, 1, 0, 0]);
        expect(tracker.audit()).toEqual([
            { index: 2, kind: "unmatched-address" },
            { index: 3, kind: "unused-exception" },
        ]);
    });

    it("credits the first matching exception and reports redundant overlapping entries", () => {
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                { rule: "coverage.blacksmith", address: "*", reason: "First." },
                { rule: "coverage.blacksmith", address: "place-*", reason: "Second." },
            ],
        });
        tracker.registerNotes(["demo-note-place-one"]);
        expect(
            tracker.suppress({ rule: "coverage.blacksmith", address: "demo-note-place-one" }),
        ).toBe(true);
        expect(tracker.counts()).toEqual([1, 0]);
        expect(tracker.audit()).toEqual([{ index: 1, kind: "unused-exception" }]);
    });

    it("accepts local canonical addresses with the note's native system", () => {
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                { rule: "coverage.blacksmith", address: "affiliation-realm", reason: "Remote." },
            ],
        });
        tracker.registerNotes(["demo-sohl-affiliation-realm"]);
        expect(
            tracker.suppress({
                rule: "coverage.blacksmith",
                address: "demo-sohl-affiliation-realm",
            }),
        ).toBe(true);
        expect(tracker.audit()).toEqual([]);
    });

    it("matches fully qualified patterns against the complete canonical address", () => {
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "demo",
            entries: [
                {
                    rule: "coverage.blacksmith",
                    address: "demo-note-affiliation-realm",
                    reason: "One system.",
                },
                {
                    rule: "coverage.innkeeper",
                    address: "demo-bogus-place-one",
                    reason: "Wrong system.",
                },
                {
                    rule: "coverage.blacksmith",
                    address: "demo-sohl-affiliation-*",
                    reason: "Native system.",
                },
            ],
        });
        tracker.registerNotes(["demo-sohl-affiliation-realm", "demo-note-place-one"]);
        expect(
            tracker.suppress({
                rule: "coverage.blacksmith",
                address: "demo-sohl-affiliation-realm",
            }),
        ).toBe(true);
        expect(
            tracker.suppress({ rule: "coverage.innkeeper", address: "demo-note-place-one" }),
        ).toBe(false);
        expect(tracker.counts()).toEqual([0, 0, 1]);
        expect(tracker.audit()).toEqual([
            { index: 0, kind: "unmatched-address" },
            { index: 1, kind: "unmatched-address" },
        ]);
    });

    it("parses wildcard addresses by segment count when the package and type coincide", () => {
        const tracker = createExceptionTracker({
            rules,
            contentPackage: "place",
            entries: [
                { rule: "coverage.blacksmith", address: "place-*rgn", reason: "Typed pattern." },
                {
                    rule: "coverage.innkeeper",
                    address: "*-note-place-moonrgn",
                    reason: "Any package.",
                },
                {
                    rule: "settlement.urban-share",
                    address: "note-place-moonrgn",
                    reason: "System suffix.",
                },
            ],
        });
        tracker.registerNotes(["place-note-place-moonrgn", "other-note-place-moonrgn"]);
        expect(
            tracker.suppress({ rule: "coverage.blacksmith", address: "place-note-place-moonrgn" }),
        ).toBe(true);
        expect(
            tracker.suppress({ rule: "coverage.innkeeper", address: "place-note-place-moonrgn" }),
        ).toBe(true);
        expect(
            tracker.suppress({
                rule: "settlement.urban-share",
                address: "place-note-place-moonrgn",
            }),
        ).toBe(true);
        expect(
            tracker.suppress({ rule: "coverage.innkeeper", address: "other-note-place-moonrgn" }),
        ).toBe(false);
        expect(tracker.audit()).toEqual([]);
    });

    it("rejects too many or empty address segments instead of guessing at hyphens", () => {
        for (const address of ["demo-note-place-my-village", "place--village"]) {
            expect(() =>
                createExceptionTracker({
                    rules,
                    contentPackage: "demo",
                    entries: [{ rule: "coverage.blacksmith", address, reason: "Invalid." }],
                }),
            ).toThrow();
        }
    });
});
