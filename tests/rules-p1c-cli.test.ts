/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { describe, expect, it } from "vitest";
import { CLI_DIAGNOSTIC_RULES } from "../engine/rules-p1c-cli.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { defineConfig } from "../content-config.mjs";

const registry = createPackageDiagnosticRuleRegistry();
const read = (name: string) =>
    readFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), "utf8");

type Node = { type: string; [key: string]: any };

/** Visit every node of a parsed module. */
function walk(node: unknown, visit: (node: Node) => void): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((child) => walk(child, visit));
    const typed = node as Node;
    if (typeof typed.type === "string") visit(typed);
    for (const value of Object.values(typed)) walk(value, visit);
}

const parseModule = (name: string) =>
    parse(read(name), { ecmaVersion: "latest", sourceType: "module", allowHashBang: true });

describe("command-line and configuration rule codes", () => {
    it("registers every declared code with a sentence description", () => {
        for (const rule of CLI_DIAGNOSTIC_RULES) {
            expect(registry.has(rule.code), rule.code).toBe(true);
            expect(rule.description, rule.code).toMatch(/^[A-Z].*\.$/);
        }
    });

    it.each(["config.mjs", "content-config.mjs"])(
        "gives every fail call in %s a registered rule",
        (name) => {
            const sites: string[] = [];
            walk(parseModule(name), (node) => {
                if (
                    node.type !== "CallExpression" ||
                    node.callee.type !== "Identifier" ||
                    node.callee.name !== "fail"
                )
                    return;
                const rule = node.arguments[2];
                if (!rule) sites.push(`offset ${node.start} has no rule`);
                else if (rule.type === "Literal" && !registry.has(rule.value))
                    sites.push(`${rule.value} is not registered`);
            });
            expect(sites).toEqual([]);
        },
    );

    it.each([
        "bin/content-commands.mjs",
        "bin/settlement-command.mjs",
        "bin/package-build-commands.mjs",
        "bin/encoding-commands.mjs",
        "bin/report.mjs",
    ])("gives every literal finding in %s a registered rule", (name) => {
        const sites: string[] = [];
        walk(parseModule(name), (node) => {
            if (node.type !== "ObjectExpression") return;
            const keys = node.properties.map((p: Node) =>
                p.type === "Property" ? (p.key.name ?? p.key.value) : "...",
            );
            if (keys.includes("severity") && !keys.includes("rule") && !keys.includes("..."))
                sites.push(`offset ${node.start} has no rule`);
            for (const p of node.properties) {
                const key = p.type === "Property" ? (p.key.name ?? p.key.value) : "";
                if (key === "rule" && p.value.type === "Literal" && !registry.has(p.value.value))
                    sites.push(`${p.value.value} is not registered`);
            }
        });
        expect(sites).toEqual([]);
    });

    it("carries the rule on a rejected configuration value", () => {
        let error: any;
        try {
            defineConfig({ rootDir: "relative/path" } as never);
        } catch (err) {
            error = err;
        }
        expect(error?.rule).toBe("config.root-dir-absolute");
    });
});
