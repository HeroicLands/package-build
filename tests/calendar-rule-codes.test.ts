/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import {
    checkCalendarDateFormats,
    checkCalendarNote,
    checkWorldFacts,
} from "../engine/calendar-notes.mjs";
import { CALENDAR_RULES } from "../engine/rules-calendar.mjs";

describe("calendar diagnostic rules", () => {
    it("gives independently exemptible format failures their own rules", () => {
        const note = {
            file: "calendar.md",
            raw: "",
            fm: { data: { formats: { "bad-name": "D", std: "[" } } },
        };
        const findings = checkCalendarDateFormats(note);
        expect(findings.map((finding) => finding.rule)).toContain("calendar.format-name");
    });
    it("names missing calendar requirements separately", () => {
        const findings = checkCalendarNote({
            file: "calendar.md",
            raw: "",
            fm: { type: "lore", subType: "calendar", data: {} },
        });
        expect(findings.map((finding) => finding.rule)).toEqual(
            expect.arrayContaining([
                "calendar.months-required",
                "calendar.epoch-required",
                "calendar.eras-required",
            ]),
        );
    });
    it("distinguishes duplicated years and moons", () => {
        const a = {
            file: "a.md",
            fm: {
                type: "place",
                subType: "world",
                data: { year: { days: 365 }, moon: { days: 28 } },
            },
        };
        const b = {
            file: "b.md",
            fm: {
                type: "place",
                subType: "world",
                data: { year: { days: 365 }, moon: { days: 28 } },
            },
        };
        const rules = checkWorldFacts(a, { index: { notes: [a, b] } }).map(
            (finding) => finding.rule,
        );
        expect(rules).toContain("calendar.year-duplicate");
        expect(rules).toContain("calendar.moon-duplicate");
    });
    it("reports ordering, range, and duplicate defects independently when they overlap", () => {
        const world = { fm: { type: "place", subType: "world", data: { year: { days: 365 } } } };
        const note = {
            file: "calendar.md",
            raw: "",
            fm: {
                type: "lore",
                subType: "calendar",
                data: {
                    months: [{ name: "Year", days: 365 }],
                    epoch: "1.1",
                    eras: [],
                    seasons: [{ start: 400 }, { start: 400 }],
                    namedDays: [{ day: 400 }, { day: 400 }],
                },
            },
        };
        const rules = checkCalendarNote(note, { index: { notes: [world, note] } }).map(
            (finding) => finding.rule,
        );
        expect(rules.filter((rule) => rule === "calendar.season-order")).toHaveLength(1);
        expect(rules.filter((rule) => rule === "calendar.season-range")).toHaveLength(2);
        expect(rules.filter((rule) => rule === "calendar.named-day-range")).toHaveLength(2);
        expect(rules.filter((rule) => rule === "calendar.named-day-duplicate")).toHaveLength(1);
    });
    it("reports each out-of-range season start without inventing an order failure", () => {
        const world = { fm: { type: "place", subType: "world", data: { year: { days: 365 } } } };
        const note = {
            file: "calendar.md",
            raw: "",
            fm: {
                type: "lore",
                subType: "calendar",
                data: {
                    months: [{ days: 365 }],
                    epoch: "1.1",
                    eras: [],
                    seasons: [] as Array<{ start: number }>,
                },
            },
        };
        for (const starts of [[0], [-2, -1], [366]]) {
            note.fm.data.seasons = starts.map((start) => ({ start }));
            const rules = checkCalendarNote(note, { index: { notes: [world, note] } })
                .map((finding) => finding.rule)
                .filter(
                    (rule) => rule === "calendar.season-order" || rule === "calendar.season-range",
                );
            expect(rules).toEqual(starts.map(() => "calendar.season-range"));
        }
    });
    it("declares unique rule codes", () => {
        expect(new Set(CALENDAR_RULES.map((rule) => rule.code)).size).toBe(CALENDAR_RULES.length);
    });
});
