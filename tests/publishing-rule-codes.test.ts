/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { PUBLISHING_RULES } from "../engine/rules-p1b-publishing.mjs";
import { checkLanguageNames } from "../engine/language-names.mjs";
import { typstWarnings } from "../engine/pdf-build.mjs";

const FAMILY =
    /^(pdf-.*|map-.*|asset-.*|script-font-.*|encoding-.*|language-.*|site-.*|preview.*|generate|base-compiler|actor-compiler)\.mjs$/;

describe("publishing rule codes", () => {
    const registry = createPackageDiagnosticRuleRegistry();

    it("registers every publishing rule with a sentence description", () => {
        expect(PUBLISHING_RULES.length).toBeGreaterThan(0);
        for (const { code, description } of PUBLISHING_RULES) {
            expect(registry.has(code), code).toBe(true);
            expect(code).toMatch(/^[a-z]+(?:-[a-z]+)*\.[a-z0-9]+(?:-[a-z0-9]+)*$/);
            expect(description, code).toMatch(/^[A-Z].*\.$/);
        }
    });

    it("attaches every publishing rule at an emitter in its own families", () => {
        const directory = path.resolve("engine");
        const source = fs
            .readdirSync(directory)
            .filter((name) => FAMILY.test(name))
            .map((name) => fs.readFileSync(path.join(directory, name), "utf8"))
            .join("\n");
        for (const { code } of PUBLISHING_RULES)
            expect(source.includes(`"${code}"`), `${code} is attached by no emitter`).toBe(true);
    });

    it("carries a registered rule on findings built by the emitters", () => {
        const [warning] = typstWarnings("warning: unknown font family\n");
        expect(warning.rule).toBe("pdf.typst-warning");
        const [finding] = checkLanguageNames(
            { file: "note.md", raw: "---\ndata:\n  names: {}\n---\n", fm: { data: { names: {} } } },
            {},
        );
        expect(registry.has(finding.rule)).toBe(true);
        expect(finding.rule).toBe("language.names-subtype");
    });
});
