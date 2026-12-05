/* SPDX-License-Identifier: GPL-3.0-or-later */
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
    it("declares unique rule codes", () => {
        expect(new Set(CALENDAR_RULES.map((rule) => rule.code)).size).toBe(CALENDAR_RULES.length);
    });
});
