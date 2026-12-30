/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry, EXCEPTION_RULES } from "../engine/rule-registry.mjs";
import { EXCEPTION_STAGES, UNCONSULTED_STAGES } from "../engine/diagnostic-rules.mjs";
import { EXTERNAL_GUARD_RULE_OWNERS } from "../engine/rules-external-guards.mjs";
import { configuredGuardRules } from "../engine/exception-run.mjs";

describe("package diagnostic rule registry", () => {
    it("includes every rule declared by a shipped rule module", async () => {
        const directory = fileURLToPath(new URL("../engine/", import.meta.url));
        const names = (await readdir(directory)).filter(
            (name) => /^rules-.*\.mjs$/.test(name) || name === "settlement-rules.mjs",
        );
        const registry = createPackageDiagnosticRuleRegistry();
        const seen = new Map<string, string>();
        for (const name of names) {
            const module = await import(pathToFileURL(join(directory, name)).href);
            let ruleLists = 0;
            for (const [key, value] of Object.entries(module)) {
                if (!key.endsWith("_RULES") || !Array.isArray(value)) continue;
                ruleLists++;
                for (const definition of value) {
                    const code = definition.code as string;
                    expect(seen.has(code), `${code} is declared by multiple rule modules`).toBe(
                        false,
                    );
                    seen.set(code, name);
                    expect(registry.has(code), `${code} from ${name} is not registered`).toBe(true);
                }
            }
            expect(ruleLists, `${name} must export a rule list`).toBeGreaterThan(0);
        }
        expect(seen.size).toBeGreaterThan(0);
        const expected = new Set([...seen.keys(), ...EXCEPTION_RULES.map((rule) => rule.code)]);
        expect(new Set(registry.list().map((rule) => rule.code))).toEqual(expected);
        for (const code of [
            "table.sql-empty",
            "content.table-sql-fence-unclosed",
            "content.table-incomplete",
        ])
            expect(registry.has(code)).toBe(true);
        for (const code of ["content.table-sql-empty", "content.page-list-empty"])
            expect(registry.has(code)).toBe(false);
    });

    it("gives every rule owner stages, and each guard rule its guard alone", () => {
        const guards = new Set(Object.values(EXTERNAL_GUARD_RULE_OWNERS));
        const known = new Set([...EXCEPTION_STAGES, ...UNCONSULTED_STAGES, ...guards]);
        const problems: string[] = [];
        for (const { code, stages = [] } of createPackageDiagnosticRuleRegistry().list()) {
            const owner =
                EXTERNAL_GUARD_RULE_OWNERS[code as keyof typeof EXTERNAL_GUARD_RULE_OWNERS];
            if (stages.length === 0) problems.push(`${code}: has no owner stage`);
            for (const stage of stages)
                if (!known.has(stage)) problems.push(`${code}: names unknown stage ${stage}`);
            if (owner && (stages.length !== 1 || stages[0] !== owner))
                problems.push(`${code}: is not owned by its guard ${owner} alone`);
            if (!owner && stages.some((stage) => guards.has(stage)))
                problems.push(`${code}: names a guard it does not belong to`);
        }
        expect(problems).toEqual([]);
    });

    it("owns each rule a configuration's guards section declares by that guard", () => {
        const rules = configuredGuardRules({
            guards: {
                spelling: [{ code: "spelling.unknown-word", description: "A known word." }],
            },
        });
        const registry = createPackageDiagnosticRuleRegistry(rules);
        expect(registry.owners("spelling.unknown-word")).toEqual(["spelling"]);
        expect(
            createPackageDiagnosticRuleRegistry([
                { code: "smithy.present", description: "A smithy.", owner: "smithy" },
            ]).owners("smithy.present"),
        ).toEqual(["smithy"]);
    });

    it("describes every rule in a full sentence", () => {
        const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");
        const problems: string[] = [];
        for (const { code, description } of createPackageDiagnosticRuleRegistry().list()) {
            const words = description.trim().split(/\s+/);
            const title = letters(code.split(".").slice(1).join("."));
            if (!/^[A-Z`]/.test(description)) problems.push(`${code}: starts with no capital`);
            else if (!/[.?!]$/.test(description)) problems.push(`${code}: ends with no full stop`);
            else if (words.length < 4) problems.push(`${code}: is shorter than four words`);
            else if (letters(description) === title || letters(description) === letters(code))
                problems.push(`${code}: only restates its code`);
        }
        expect(problems).toEqual([]);
    });
});
