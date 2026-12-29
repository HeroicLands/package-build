/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import {
    calendarFormatSyntaxFinding,
    readableCalendarFormatFinding,
    parseCalendarPattern,
} from "../engine/calendar-format.mjs";
import { checkCalendarDateFormats } from "../engine/calendar-notes.mjs";
import { CALENDAR_FORMAT_RULES } from "../engine/rules-calendar-format.mjs";

describe("calendar format diagnostics", () => {
    it.each([
        ["[abc", "calendar.format-unclosed", "calendar format has an unclosed ["],
        ["{}", "calendar.format-empty-group", "calendar format has an empty bracket or brace"],
        ["]", "calendar.format-unmatched", "calendar format has an unmatched ]"],
    ])("classifies syntax %s", (pattern, rule, message) => {
        expect(calendarFormatSyntaxFinding(pattern)).toEqual({ rule, message });
    });
    it.each([
        ["YY-MM-DD", "calendar.format-unsupported-token"],
        ["YMD", "calendar.format-adjacent-numeric"],
        ["MM-DD", "calendar.format-year-required"],
        ["[yearInEra] MM-DD", "calendar.format-era-required"],
        ["YYYY-MM", "calendar.format-day-required"],
    ])("classifies readability %s", (pattern, rule) => {
        expect(readableCalendarFormatFinding(pattern)?.rule).toBe(rule);
        expect(() => parseCalendarPattern(pattern, "", {})).toThrow();
        try {
            parseCalendarPattern(pattern, "", {});
        } catch (error) {
            expect((error as Error & { rule: string }).rule).toBe(rule);
        }
    });
    it("propagates each exact code and message to a calendar note", () => {
        const note = {
            file: "calendar.md",
            raw: "",
            fm: { data: { formats: { std: "YMD", display: "[" } } },
        };
        const findings = checkCalendarDateFormats(note);
        expect(findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    rule: "calendar.format-unclosed",
                    message: "calendar format has an unclosed [",
                }),
                expect.objectContaining({ rule: "calendar.format-adjacent-numeric" }),
            ]),
        );
        expect(new Set(CALENDAR_FORMAT_RULES.map((entry) => entry.code)).size).toBe(8);
    });
});
