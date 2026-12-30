/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { TOOLING_DIAGNOSTIC_RULES } from "../engine/rules-p1d-tooling.mjs";
import { checkDocIndex, checkDocLinks } from "../engine/docs-checks.mjs";

const SOURCES = [
    "bundle.mjs",
    "convert.mjs",
    "coverage.mjs",
    "e2e.mjs",
    "lang.mjs",
    "manifest.mjs",
    "release.mjs",
    "templates.mjs",
    "engine/changelog-group.mjs",
    "engine/changelog-lint.mjs",
    "engine/declaration-check.mjs",
    "engine/docs-checks.mjs",
    "engine/docs-texinfo.mjs",
    "engine/prose-lint.mjs",
    "engine/readability-lint.mjs",
    "engine/runnable-documentation.mjs",
    "engine/user-agent.mjs",
    "engine/yaml-lint.mjs",
].map((file) => ({ file, text: fs.readFileSync(file, "utf8") }));

describe("repository tooling rule codes", () => {
    const registry = createPackageDiagnosticRuleRegistry();

    it("registers every tooling code with a sentence description", () => {
        expect(TOOLING_DIAGNOSTIC_RULES.length).toBeGreaterThan(0);
        for (const { code, description } of TOOLING_DIAGNOSTIC_RULES) {
            expect(registry.has(code), code).toBe(true);
            expect(description, code).toMatch(/^[A-Z].*\.$/);
        }
    });

    it("attaches each code at an emitter in the tooling sources", () => {
        for (const { code } of TOOLING_DIAGNOSTIC_RULES) {
            const literal = code.startsWith("texinfo.") ? `"${code.slice(8)}"` : `"${code}"`;
            const found = SOURCES.some(({ text }) => text.includes(literal));
            expect(found, `${code} has no emitter`).toBe(true);
        }
    });

    it("reports a missing documentation root and index with their codes", () => {
        expect(checkDocLinks("/nonexistent-docs-root")[0].rule).toBe("docs.root-missing");
        expect(checkDocIndex("/nonexistent-docs-root")[0].rule).toBe("docs.root-missing");
    });
});
