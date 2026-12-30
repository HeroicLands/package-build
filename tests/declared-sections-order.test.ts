/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";

import { insertDeclaredSections } from "../engine/declared-sections.mjs";

describe("insertDeclaredSections", () => {
    const sections = [
        { slug: "settlements", heading: "Settlements", markdown: "first table" },
        { slug: "settlementindex", heading: "Settlement index", markdown: "second table" },
    ];

    it("keeps declared order when no section is authored", () => {
        const { markdown } = insertDeclaredSections("Intro", sections);
        const lines = markdown.split("\n");
        expect(lines.indexOf("# Settlements {#settlements}")).toBeGreaterThan(-1);
        expect(lines.indexOf("# Settlements {#settlements}")).toBeLessThan(
            lines.indexOf("# Settlement index {#settlementindex}"),
        );
    });

    it("keeps declared order ahead of the generated boundary", () => {
        const { markdown } = insertDeclaredSections("Intro\n# Within", sections, {
            generatedFrom: 1,
        });
        const lines = markdown.split("\n");
        const settlements = lines.indexOf("# Settlements {#settlements}");
        expect(settlements).toBeGreaterThan(0);
        expect(settlements).toBeLessThan(lines.indexOf("# Settlement index {#settlementindex}"));
        expect(lines.indexOf("# Settlement index {#settlementindex}")).toBeLessThan(
            lines.indexOf("# Within"),
        );
    });
});
