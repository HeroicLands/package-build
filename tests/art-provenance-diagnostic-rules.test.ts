/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import { createDiagnosticRuleRegistry } from "../engine/diagnostic-rules.mjs";
import { ART_DIAGNOSTIC_RULES } from "../engine/rules-art.mjs";
import { ART_PROVENANCE_DIAGNOSTIC_RULES } from "../engine/rules-art-provenance.mjs";
import { validateArtSubject } from "../engine/art-provenance-core.mjs";

it("declares unique artwork and provenance rules", () => {
    const registry = createDiagnosticRuleRegistry([
        ...ART_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_DIAGNOSTIC_RULES,
    ]);
    expect(registry.has("art.subject-invalid")).toBe(true);
    expect(registry.has("art.subject-other-description")).toBe(true);
    expect(registry.list()).toHaveLength(
        ART_DIAGNOSTIC_RULES.length + ART_PROVENANCE_DIAGNOSTIC_RULES.length,
    );
});

it("identifies distinct invalid subject and missing description failures", () => {
    try {
        validateArtSubject({ subject: "unknown" });
        throw new Error("expected a subject error");
    } catch (error) {
        expect(error).toMatchObject({ rule: "art.subject-invalid" });
    }
    try {
        validateArtSubject({ subject: "other" });
        throw new Error("expected a description error");
    } catch (error) {
        expect(error).toMatchObject({ rule: "art.subject-other-description" });
    }
});

it("registers each rule emitted by provenance source", () => {
    const source = fs.readFileSync(
        new URL("../engine/art-provenance-core.mjs", import.meta.url),
        "utf8",
    );
    const emitted = new Set([...source.matchAll(/"(art\.[a-z-]+)"/g)].map((match) => match[1]));
    const registry = createDiagnosticRuleRegistry(ART_PROVENANCE_DIAGNOSTIC_RULES);
    expect(emitted.size).toBeGreaterThan(0);
    expect([...emitted].filter((code) => !registry.has(code))).toEqual([]);
});
