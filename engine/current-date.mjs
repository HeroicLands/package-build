/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Setting-wide neutral current date, independent of configuration loading. */
import { parseNoteDate } from "./note-dates.mjs";

/** Default day on the neutral setting timeline. */
export const DEFAULT_CURRENT_DATE = "720.1";

/**
 * Validate a quoted neutral date and preserve its authored day digits.
 * @param {unknown} [value] - Explicit configuration or adapter override.
 * @returns {string} Validated neutral date; undefined selects the default.
 * @throws {TypeError} An explicit value is not a valid neutral date string.
 */
export function normalizeCurrentDate(value = undefined) {
    if (value === undefined) return DEFAULT_CURRENT_DATE;
    if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?(?::\d{6})?$/.test(value.trim()))
        throw new TypeError('currentDate must be a quoted neutral date: "<year>[.<day>[:HHMMSS]]"');
    const text = value.trim();
    const parsed = parseNoteDate(text, { allowUnknown: false });
    if (!parsed.date || parsed.findings.some((finding) => finding.severity === "error")) {
        const finding = parsed.findings[0];
        throw Object.assign(
            new TypeError(`currentDate: ${finding?.message ?? "invalid neutral date"}`),
            finding?.rule ? { rule: finding.rule } : {},
            finding?.file ? { file: finding.file } : {},
            finding?.line === undefined ? {} : { line: finding.line },
            finding?.column === undefined ? {} : { column: finding.column },
        );
    }
    return text;
}
