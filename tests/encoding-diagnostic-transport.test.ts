/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import { reportEncodingFindings } from "../bin/encoding-commands.mjs";

describe("encoding diagnostics", () => {
    it("preserves the rule, actual source location and severity for every finding", () => {
        const lines = vi.spyOn(console, "error").mockImplementation(() => {});
        const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            reportEncodingFindings(
                [
                    {
                        line: 2,
                        column: 8,
                        message: "unknown character",
                        rule: "encoding.unknown-character",
                    },
                    {
                        file: "notes/Language.md",
                        line: 5,
                        message: "ambiguous",
                        rule: "encoding.ambiguous",
                        severity: "warning",
                    },
                ],
                "input.txt",
            );
            expect(lines).toHaveBeenCalledWith(
                "input.txt:2:8: error: unknown character [encoding.unknown-character]",
            );
            expect(warnings).toHaveBeenCalledWith(
                "notes/Language.md:5: warning: ambiguous [encoding.ambiguous]",
            );
        } finally {
            vi.restoreAllMocks();
        }
    });
});
