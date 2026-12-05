/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolvePackageBuildConfig, checkHomepage } from "../config.mjs";
import { readPackConfig } from "../engine/pack-config.mjs";
import { CONFIG_DIAGNOSTIC_RULES } from "../engine/rules-config.mjs";

function failure(run: () => unknown): Error & { rule?: string; line?: number; column?: number } {
    try {
        run();
    } catch (error) {
        return error as Error & { rule?: string; line?: number; column?: number };
    }
    throw new Error("Expected a configuration error");
}

const shared = (packageBuild: Record<string, unknown>) => ({
    rootDir: "/repo",
    packageKind: "systems",
    foundryPackage: "sohl",
    packageBuild,
});

describe("package configuration rule codes", () => {
    it("distinguishes unknown keys and invalid value shapes at their producers", () => {
        const unknown = failure(() =>
            resolvePackageBuildConfig(shared({ bundle: { entrypoint: "x" } })),
        );
        const mapping = failure(() => resolvePackageBuildConfig(shared({ bundle: "x" })));
        const boolean = failure(() =>
            resolvePackageBuildConfig(
                shared({ e2e: { build: { web: { script: "x", recreate: 2 } } } }),
            ),
        );
        expect([unknown.rule, mapping.rule, boolean.rule]).toEqual([
            "config.unknown-key",
            "config.mapping",
            "config.boolean",
        ]);
        expect(unknown.message).toContain("entrypoint");
    });

    it("uses distinct homepage conditions", () => {
        expect(failure(() => checkHomepage(null, "demo")).rule).toBe("config.homepage-required");
        expect(failure(() => checkHomepage("not a url", "demo")).rule).toBe("config.homepage-url");
        expect(failure(() => checkHomepage("https://example.com/other/", "demo")).rule).toBe(
            "config.homepage-package-path",
        );
    });

    it("locates malformed YAML and preserves its syntax rule", () => {
        const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "config-rule-")));
        const file = path.join(root, "package-build.config.yaml");
        fs.writeFileSync(file, "contentPackage: [unfinished\n");
        const error = failure(() => readPackConfig(file));
        expect(error.rule).toBe("config.yaml-syntax");
        expect(error.message).toMatch(/package-build\.config\.yaml:\d+:\d+: error: /);
        expect(error.message).toContain("[config.yaml-syntax]");
        expect(error.line).toBeGreaterThan(0);
        expect(error.column).toBeGreaterThan(0);
    });

    it("declares every code used in this packet once", () => {
        const declarations = CONFIG_DIAGNOSTIC_RULES.map(({ code }) => code);
        expect(new Set(declarations).size).toBe(declarations.length);
        const source = ["config.mjs", "engine/pack-config.mjs"]
            .map((file) => fs.readFileSync(file, "utf8"))
            .join("\n");
        for (const [literal] of source.matchAll(/"config\.[a-z0-9-]+"/g)) {
            expect(declarations).toContain(JSON.parse(literal));
        }
    });
});
