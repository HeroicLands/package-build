/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("..", import.meta.url));
const HEADER_LINES = 5;

/** The first five lines, after a leading shebang line when there is one. */
const headerOf = (text: string): string =>
    text
        .replace(/^#!.*\n/, "")
        .split("\n")
        .slice(0, HEADER_LINES)
        .join("\n");

/** The copyright line of the standard header, with the year part captured. */
const COPYRIGHT_LINE = /^ \* Copyright \(c\) (\d+-)?(\d+) Tom Rodriguez /;
const YEAR = "2027";

/** The header with its copyright year replaced by a fixed token, or null when the year breaks the rule. */
const normalizedHeader = (header: string): string | null => {
    const lines = header.split("\n");
    const match = COPYRIGHT_LINE.exec(lines[2] ?? "");
    if (match === null || match[2] !== YEAR) return null;
    lines[2] = lines[2].replace(COPYRIGHT_LINE, " * Copyright (c) YEAR Tom Rodriguez ");
    return lines.join("\n");
};

/**
 * A header passes when its text is the standard header and its copyright year is a
 * single 2027 or a range of any numeric start that ends in 2027.
 */
const matchesStandard = (header: string, reference: string): boolean => {
    const normal = normalizedHeader(header);
    return normal !== null && normal === normalizedHeader(reference);
};

describe("every shipped module carries the full GPL-3.0 header", () => {
    const reference = headerOf(fs.readFileSync(path.join(root, "engine/address.mjs"), "utf8"));

    const ls = spawnSync("git", ["ls-files", "*.mjs"], {
        cwd: root,
        encoding: "utf8",
    });

    const shipped = ls.stdout.split("\n").filter((f) => f !== "" && !f.startsWith("tests/"));

    it("reads the reference header from engine/address.mjs", () => {
        expect(ls.status).toBe(0);
        expect(reference.split("\n")).toHaveLength(HEADER_LINES);
        expect(reference).toMatch(/^\/\*\n/);
        expect(reference).toMatch(/SPDX-License-Identifier: GPL-3\.0-or-later\n \*\/$/);
    });

    it("lists the shipped modules outside tests/", () => {
        expect(shipped.length).toBeGreaterThan(0);
        expect(shipped).toContain("engine/address.mjs");
    });

    it("opens every shipped module with the full header", () => {
        const missing = shipped.filter(
            (f) =>
                !matchesStandard(headerOf(fs.readFileSync(path.join(root, f), "utf8")), reference),
        );
        expect(missing).toEqual([]);
    });

    it("skips a leading shebang line when comparing", () => {
        expect(headerOf(`#!/usr/bin/env node\n${reference}\n\ncode();\n`)).toBe(reference);
        expect(headerOf(`${reference}\n\ncode();\n`)).toBe(reference);
        expect(
            headerOf(`#!/usr/bin/env node\n/* SPDX-License-Identifier: GPL-3.0-or-later */\n`),
        ).not.toBe(reference);
    });

    describe("the copyright year", () => {
        const withYear = (year: string): string =>
            reference.replace(/\(c\) [^ ]+ Tom/, `(c) ${year} Tom`);

        it.each(["2027", "2024-2027", "2026-2027", "1-2027"])("accepts %s", (year) => {
            expect(matchesStandard(withYear(year), reference)).toBe(true);
        });

        it.each(["2026", "2024-2026", "2024-2028", "abc-2027", "2027-abc"])(
            "rejects %s",
            (year) => {
                expect(matchesStandard(withYear(year), reference)).toBe(false);
            },
        );

        it("rejects a header with no copyright line", () => {
            const lines = reference.split("\n");
            lines.splice(2, 1);
            expect(matchesStandard(lines.join("\n"), reference)).toBe(false);
        });

        it("rejects any other change to the header text", () => {
            expect(matchesStandard(reference.replace("Tom Rodriguez", "Someone"), reference)).toBe(
                false,
            );
            expect(matchesStandard(reference.replace("GPL-3.0-or-later", "MIT"), reference)).toBe(
                false,
            );
        });
    });
});
