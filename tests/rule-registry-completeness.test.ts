/* SPDX-License-Identifier: GPL-3.0-or-later */

import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry, EXCEPTION_RULES } from "../engine/rule-registry.mjs";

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
});
