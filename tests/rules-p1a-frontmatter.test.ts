/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inspectDiagnosticSource } from "../ci/diagnostic-coverage.mjs";
import { NON_PHYSICAL_FEATURES } from "../engine/appearance-features.mjs";
import { checkMarket } from "../engine/market-class.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { P1A_FRONTMATTER_RULES } from "../engine/rules-p1a-frontmatter.mjs";

const engine = fileURLToPath(new URL("../engine/", import.meta.url));
const families =
    /^(frontmatter-|note-|culture-|place-|being-|population|appearance-|portrait-|names|occupation|holdings|item|market|social|standings|unique|english-names|measures|geo-coordinates|chargen|scenario-)/;

describe("frontmatter, note, culture, place and being rule codes", () => {
    const registry = createPackageDiagnosticRuleRegistry();

    it("registers every code with a one-sentence description", () => {
        expect(P1A_FRONTMATTER_RULES.length).toBeGreaterThan(0);
        for (const { code, description } of P1A_FRONTMATTER_RULES) {
            expect(registry.has(code), `${code} is not registered`).toBe(true);
            expect(description, code).toMatch(/^[A-Z].*\.$/);
            expect(description.split(". ").length, `${code} is one sentence`).toBe(1);
        }
    });

    it("emits each code from the source of its family", () => {
        const sources = fs
            .readdirSync(engine)
            .filter((name) => families.test(name) && name.endsWith(".mjs"))
            .map((name) => fs.readFileSync(`${engine}${name}`, "utf8"))
            .join("\n");
        const templated = (code: string) =>
            code.startsWith("appearance.feature-") ||
            ["population.over-full-region", "population.oversized-settlement"].includes(code);
        for (const { code } of P1A_FRONTMATTER_RULES)
            if (!templated(code))
                expect(sources, `${code} is never emitted`).toContain(`"${code}"`);
    });

    it("codes every extra-feature problem rule", () => {
        const names = [
            "hair-colour",
            "eye-colour",
            "skin-colour",
            "complexion",
            "punctuation",
            ...NON_PHYSICAL_FEATURES.map((entry: { rule: string }) => entry.rule),
        ];
        for (const name of names)
            expect(registry.has(`appearance.feature-${name}`), name).toBe(true);
    });

    it("codes each population finding the module names", () => {
        for (const name of ["over-full-region", "oversized-settlement", "disputed-figure"])
            expect(registry.has(`population.${name}`), name).toBe(true);
    });

    it("attaches a registered rule to a market finding", () => {
        const market = checkMarket({
            file: "n.md",
            raw: "---\ndata:\n  market: bogus\n---\n",
            fm: { data: { market: "bogus" } },
        });
        expect(market).toHaveLength(1);
        expect(market[0].rule).toBe("place.market-class");
    });

    it("leaves no finding object without a rule in these families", () => {
        for (const name of fs.readdirSync(engine)) {
            if (!families.test(name) || !name.endsWith(".mjs")) continue;
            const sites = inspectDiagnosticSource(
                fs.readFileSync(`${engine}${name}`, "utf8"),
                name,
                registry,
            );
            const missing = sites.filter((site: { kind: string }) => site.kind === "missing-rule");
            expect(missing, name).toEqual([]);
        }
    });
});
