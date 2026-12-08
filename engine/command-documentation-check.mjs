/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { resolvePackageBuildConfig } from "../config.mjs";
import { configSourcePath, locateConfigError } from "./pack-config.mjs";
import { parse } from "acorn";
import { formatDiagnostic } from "./diagnostics.mjs";
import { createRepositoryExceptionStage } from "./exception-run.mjs";
import { readDocumentationCommands } from "./documentation-commands.mjs";
import { checkRunnableDocumentation, isTest } from "./runnable-documentation.mjs";

/**
 * Check declared commands and runnable sources without executing them.
 *
 * The check is the `docs-commands` exception stage: it consults the
 * configuration's `exceptions`, and audits the entries for the rules it owns.
 * The returned findings include those audit diagnostics.
 *
 * @param {object} options
 * @param {object} options.config - The resolved content configuration.
 * @param {(lines: string[]) => void} [options.summary] - Receives the run
 *   summary of exception use, no lines when the configuration declares no
 *   exceptions.
 * @returns {Array<{file?: string, line?: number, column?: number, severity: string, rule: string, message: string}>}
 *   The sorted findings.
 */
export function checkCommandDocumentation({ config, summary = () => {} }) {
    const root = config.rootDir;
    const configFile = configSourcePath(config);
    const file = configFile ?? path.join(root, "package-build.config.yaml");
    const moduleText =
        /\.mjs$/i.test(file) && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    let moduleTree;
    try {
        if (moduleText)
            moduleTree = parse(moduleText, {
                ecmaVersion: "latest",
                sourceType: "module",
                locations: true,
            });
    } catch {
        /* The normal loader reports invalid modules. */
    }
    function modulePosition(keys) {
        function visit(node, index) {
            if (!node || typeof node !== "object") return null;
            if (
                node.type === "Property" &&
                !node.computed &&
                (node.key.name ?? node.key.value) === keys[index]
            ) {
                if (index === keys.length - 1) return node.key.loc.start;
                const nested = visit(node.value, index + 1);
                if (nested) return nested;
            }
            for (const value of Object.values(node)) {
                if (Array.isArray(value)) {
                    for (const item of value) {
                        const found = visit(item, index);
                        if (found) return found;
                    }
                } else if (value && typeof value === "object" && value.type) {
                    const found = visit(value, index);
                    if (found) return found;
                }
            }
            return null;
        }
        const at = visit(moduleTree, 0);
        return at ? { line: at.line, column: at.column + 1 } : {};
    }
    try {
        resolvePackageBuildConfig(config);
    } catch (error) {
        if (moduleText && typeof error.field === "string") {
            const parts = error.field.split(".");
            const keys =
                error.keyPath ??
                (parts.length > 4 ? [...parts.slice(0, 3), parts.slice(3).join(".")] : parts);
            const at = modulePosition(keys);
            if (at.line !== undefined) {
                Object.assign(error, { file, ...at, located: true });
                error.message = formatDiagnostic({
                    file,
                    ...at,
                    severity: "error",
                    rule: error.rule,
                    message: error.message,
                });
            }
        }
        throw locateConfigError(error, configFile);
    }
    const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    const commands = [];
    const findings = [];
    const ignored = new Set([
        "node_modules",
        ".git",
        ".claude",
        ".codex",
        ".cache",
        "build",
        "dist",
        "coverage",
        "tests",
        "test",
        "fixtures",
        "fixture",
        "vendor",
        "types",
        "nogit",
    ]);
    function walk(dir) {
        for (const entry of fs
            .readdirSync(dir, { withFileTypes: true })
            .sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)))) {
            if (entry.isSymbolicLink()) continue;
            const file = path.join(dir, entry.name);
            if (isTest(path.relative(root, file).split(path.sep).join("/"))) continue;
            if (entry.isDirectory()) {
                if (!ignored.has(entry.name)) walk(file);
            } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
                const source = fs.readFileSync(file, "utf8");
                const result = readDocumentationCommands({
                    source,
                    file,
                    packageJson,
                    exists: (name) =>
                        fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile() ??
                        false,
                });
                commands.push(...result.commands);
                findings.push(...result.findings);
            }
        }
    }
    walk(root);
    const exceptions = createRepositoryExceptionStage({ name: "docs-commands", config });
    findings.push(
        ...checkRunnableDocumentation({
            root,
            packageJson,
            commands,
            exceptions: exceptions.stage,
        }),
    );
    const report = exceptions.report();
    summary(report.summary);
    findings.push(...report.findings);
    findings.sort(
        (a, b) =>
            Buffer.compare(Buffer.from(a.file ?? ""), Buffer.from(b.file ?? "")) ||
            (a.line ?? 0) - (b.line ?? 0) ||
            (a.column ?? 0) - (b.column ?? 0) ||
            Buffer.compare(Buffer.from(a.message), Buffer.from(b.message)),
    );
    return findings;
}
