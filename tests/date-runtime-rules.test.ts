// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { normalizeCurrentDate } from "../engine/current-date.mjs";
import { dateFromCalendar, dateToCalendar } from "../engine/date-conversion.mjs";
import { renderMarkdownExpressions } from "../engine/markdown-expressions.mjs";
import { parseNoteDate, calendarEras, eraCovering } from "../engine/note-dates.mjs";
import { canonicalDayOffset, eraYear } from "../engine/calendars.mjs";
import { resolveReckoningMarkers } from "../engine/reckoning-markers.mjs";
import { DATE_RUNTIME_RULES } from "../engine/rules-date-runtime.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";

describe("date runtime diagnostic rules", () => {
    it("distinguishes date errors and warnings without assigning a guessed note", () => {
        expect(parseNoteDate(667.13, { daysPerYear: 365 }).findings[0]).toMatchObject({
            rule: "date.ambiguous-numeric-day",
        });
        expect(parseNoteDate("0", {}).findings[0]).toMatchObject({ rule: "date.year-zero" });
        expect(parseNoteDate("1//2", {}).findings[0]).toMatchObject({
            rule: "date.day-without-month",
        });
        expect(parseNoteDate("~1/1/1", {}).findings[0]).toMatchObject({
            rule: "date.approximate-day",
            severity: "warning",
        });
        expect(parseNoteDate("1 BAD", {}).findings[0]).toMatchObject({
            rule: "date.era-qualifier-required",
        });
        expect(parseNoteDate("0", {}).findings[0]).not.toHaveProperty("address");
    });
    it("preserves the coded cause of a named calendar failure", () => {
        const parsed = parseNoteDate("datefrom missing 1 January 1", {
            file: "event.md",
            eras: new Map(),
            daysPerYear: 365,
        });
        expect(parsed.findings).toEqual([
            expect.objectContaining({ file: "event.md", rule: "calendar.reference-missing" }),
        ]);
    });
    it("distinguishes canonical day, time, and shape for exact and approximate dates", () => {
        for (const prefix of ["", "~"]) {
            expect(parseNoteDate(`${prefix}1.366`, { daysPerYear: 365 }).findings[0]).toMatchObject(
                { rule: "date.canonical-day-range" },
            );
            expect(
                parseNoteDate(`${prefix}1.1:246000`, { daysPerYear: 365 }).findings[0],
            ).toMatchObject({ rule: "date.canonical-time-range" });
            expect(
                parseNoteDate(`${prefix}1.1:2460`, { daysPerYear: 365 }).findings[0],
            ).toMatchObject({ rule: "date.canonical-syntax" });
        }
    });
    it("retains date parser rules through current date and named-date conversion", () => {
        expect(() => normalizeCurrentDate("0")).toThrowError(
            expect.objectContaining({ rule: "date.year-zero" }),
        );
        const record = {
            package: "demo",
            fm: {
                type: "lore",
                subType: "calendar",
                shortcode: "cal",
                data: {
                    epoch: "1.1",
                    months: [{ name: "First", days: 30 }],
                    eras: [
                        { shortcode: "before", start: null, abbreviation: "BC" },
                        { shortcode: "era", start: 1, abbreviation: "CE" },
                    ],
                },
            },
        };
        const context = { ...resolveReckoningMarkers({ notes: [record] }, 365), daysPerYear: 365 };
        expect(() => dateFromCalendar("cal", "31 First 1 CE", context)).toThrowError(
            expect.objectContaining({ rule: "date.day-range" }),
        );
    });
    it("retains the first authored date failure in the two-argument expression", () => {
        const findings = renderMarkdownExpressions('A {{dateformat "0" "std"}}', {
            file: "note.md",
            bodyLine: 7,
        }).findings;
        expect(findings).toEqual([
            expect.objectContaining({
                rule: "date.year-zero",
                file: "note.md",
                line: 7,
                column: 3,
            }),
        ]);
    });
    it("preserves precise date refusals from canonical-to-calendar conversion", () => {
        const record = {
            package: "demo",
            fm: {
                type: "lore",
                subType: "calendar",
                shortcode: "cal",
                data: {
                    epoch: "1.1",
                    months: [{ name: "First", days: 365 }],
                    eras: [
                        { shortcode: "before", start: null, abbreviation: "BC" },
                        { shortcode: "era", start: 1, abbreviation: "CE" },
                    ],
                },
            },
        };
        const context = { ...resolveReckoningMarkers({ notes: [record] }, 365), daysPerYear: 365 };
        for (const [value, rule] of [
            ["0.1", "date.year-zero"],
            ["1.366", "date.canonical-day-range"],
            ["1.1:246000", "date.canonical-time-range"],
        ]) {
            expect(() => dateToCalendar("cal", value, context)).toThrowError(
                expect.objectContaining({ rule }),
            );
        }
        for (const value of ["1/1/1", "datefrom missing 1 January 1", "1"]) {
            expect(() => dateToCalendar("cal", value, context)).toThrowError(
                expect.objectContaining({ rule: "date.canonical-required" }),
            );
        }
        expect(() =>
            dateToCalendar("missing", "datefrom missing 1 January 1", context),
        ).toThrowError(expect.objectContaining({ rule: "date.canonical-required" }));
        const later = {
            ...context.eras.get("cal.era"),
            era: "cal.later",
            qualifier: "demo-note-lore-cal.later",
            startOffset: 365,
            firstEra: false,
        };
        context.eras.set("cal.later", later);
        expect(() => dateToCalendar("cal.later", "1.1", context)).toThrowError(
            expect.objectContaining({ rule: "calendar.date-outside-era" }),
        );
        expect(() => dateToCalendar("missing", "1.1", context)).toThrowError(
            expect.objectContaining({ rule: "calendar.reference-missing" }),
        );
        const futureOnly = { ...context, eras: new Map([["cal.later", later]]) };
        expect(() => dateToCalendar("cal", "1.1", futureOnly)).toThrowError(
            expect.objectContaining({ rule: "calendar.date-outside" }),
        );
        const unprintable = { ...context.eras.get("cal.era"), calendar: {} };
        const noMonths = { ...context, eras: new Map([["cal.era", unprintable]]) };
        expect(() => dateToCalendar("cal.era", "1.1", noMonths)).toThrowError(
            expect.objectContaining({ rule: "calendar.date-unprintable" }),
        );
        expect(dateToCalendar("cal", "1.1", context)).toContain("1");
        expect(dateToCalendar("cal.era", 675.281, context)).toBe(
            dateToCalendar("cal.era", "675.281", context),
        );
        expect(() => dateToCalendar("cal", 667.13, context)).toThrowError(
            expect.objectContaining({ rule: "date.ambiguous-numeric-day" }),
        );
        expect(() => dateToCalendar("cal", { value: "675.281" }, context)).toThrowError(
            expect.objectContaining({ rule: "date.canonical-required" }),
        );
    });
    it("keeps recognized invalid date arguments while preserving calendar-first precedence", () => {
        for (const [date, rule] of [
            ["unknown", "date.unknown-disallowed"],
            ["1 absent.era", "date.era-unknown"],
        ]) {
            const findings = renderMarkdownExpressions(`A {{dateformat "${date}" "std"}}`, {
                file: "note.md",
                bodyLine: 7,
                dates: { eras: new Map(), daysPerYear: 365 },
            }).findings;
            expect(findings).toEqual([
                expect.objectContaining({ rule, file: "note.md", line: 7, column: 3 }),
            ]);
        }
        const record = {
            package: "demo",
            fm: {
                type: "lore",
                subType: "calendar",
                shortcode: "cal",
                data: {
                    epoch: "1.1",
                    months: [{ name: "First", days: 365 }],
                    eras: [
                        { shortcode: "before", start: null, abbreviation: "BC" },
                        { shortcode: "era", start: 1, abbreviation: "CE" },
                    ],
                },
            },
        };
        const context = { ...resolveReckoningMarkers({ notes: [record] }, 365), daysPerYear: 365 };
        const result = renderMarkdownExpressions('{{dateformat "cal" "1.1"}}', { dates: context });
        expect(result.findings).toEqual([]);
    });
    it("waives one date rule without hiding a different date fault", () => {
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(DATE_RUNTIME_RULES),
            contentPackage: "demo",
            entries: [{ rule: "date.year-zero", address: "place-town", reason: "A special date." }],
        });
        tracker.registerNotes(["demo-note-place-town"]);
        const year = parseNoteDate("0", { file: "town.md" }).findings[0];
        const syntax = parseNoteDate("not a date", { file: "town.md" }).findings[0];
        expect(tracker.suppress({ rule: year.rule, address: "demo-note-place-town" })).toBe(true);
        expect(tracker.suppress({ rule: syntax.rule, address: "demo-note-place-town" })).toBe(
            false,
        );
        expect(tracker.counts()).toEqual([1]);
    });
    it("retains semantic codes through thrown calendar resolution and arithmetic", () => {
        expect(() => calendarEras("missing", { eras: new Map() })).toThrowError(
            expect.objectContaining({ rule: "calendar.reference-missing" }),
        );
        expect(() => canonicalDayOffset(1, 0, 1, 365)).toThrowError(
            expect.objectContaining({ rule: "date.canonical-parts-invalid" }),
        );
        expect(() => eraYear(0.1)).toThrowError(
            expect.objectContaining({ rule: "date.era-conversion-invalid" }),
        );
        expect(() =>
            eraCovering(
                { known: true, canonicalYear: 1, spanDays: 1 },
                [
                    { era: "a", startOffset: 0 },
                    { era: "b", startOffset: 0 },
                ],
                365,
            ),
        ).toThrowError(expect.objectContaining({ rule: "calendar.eras-overlap" }));
    });
    it("gives independent marker violations distinct registered rules", () => {
        const index = {
            contentPackage: "demo",
            notes: [
                {
                    file: "calendar.md",
                    fm: {
                        type: "lore",
                        subType: "calendar",
                        shortcode: "test",
                        data: {
                            epoch: "1.1",
                            eras: [
                                { shortcode: "a", start: null, marker: "bad" },
                                { shortcode: "b", start: 1, marker: "DUP" },
                                { shortcode: "c", start: 2, marker: "DUP", end: 3 },
                            ],
                        },
                    },
                },
            ],
        };
        const findings = resolveReckoningMarkers(index, 365).findings;
        expect(findings.map((f) => f.rule)).toEqual(
            expect.arrayContaining([
                "calendar.marker-invalid",
                "calendar.marker-duplicate",
                "calendar.era-end-explicit",
            ]),
        );
        expect(new Set(DATE_RUNTIME_RULES.map((r) => r.code)).size).toBe(DATE_RUNTIME_RULES.length);
        for (const finding of findings)
            expect(DATE_RUNTIME_RULES.some((r) => r.code === finding.rule)).toBe(true);
    });
});
