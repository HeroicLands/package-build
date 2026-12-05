/* SPDX-License-Identifier: GPL-3.0-or-later */

import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";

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
            for (const [key, value] of Object.entries(module)) {
                if (!key.endsWith("_RULES") || !Array.isArray(value)) continue;
                for (const definition of value) {
                    const code = definition.code as string;
                    expect(seen.has(code), `${code} is declared by multiple rule modules`).toBe(
                        false,
                    );
                    seen.set(code, name);
                    expect(registry.has(code), `${code} from ${name} is not registered`).toBe(true);
                }
            }
        }
        expect(seen.size).toBeGreaterThan(0);
    });
});
