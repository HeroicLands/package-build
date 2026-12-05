/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { formatGenerated } from "../engine/format-generated.mjs";
import { formatDiagnostic } from "../engine/diagnostics.mjs";

export function renderDiagnosticRules(registry) {
    const rows = registry
        .list()
        .sort((a, b) => a.code.localeCompare(b.code))
        .map(
            ({ code, description }) =>
                `| \`${code}\` | ${description.replaceAll("|", "\\|").replaceAll("\n", " ")} |`,
        );
    return [
        "---",
        "shortcode: referencediagnosticrules",
        'name: { full: "Diagnostic rules" }',
        "type: doc",
        "subType: reference",
        "texinfo:",
        "  parent: homepage-root",
        "---",
        "",
        "# Diagnostic rules",
        "",
        "The rule code identifies a diagnostic independently of its wording.",
        "",
        "| Rule | Meaning |",
        "| --- | --- |",
        ...rows,
        "",
    ].join("\n");
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const destination = path.join(root, "docs/reference/diagnostic-rules.md");
    const expected = await formatGenerated(
        renderDiagnosticRules(createPackageDiagnosticRuleRegistry()),
        destination,
    );
    if (process.argv.slice(2).some((arg) => arg !== "--check"))
        throw new Error("usage: diagnostic-rules-reference.mjs [--check]");
    if (process.argv.includes("--check")) {
        if (!fs.existsSync(destination) || fs.readFileSync(destination, "utf8") !== expected) {
            process.stderr.write(
                `${formatDiagnostic({ file: "docs/reference/diagnostic-rules.md", severity: "error", rule: "config.rule-reference", message: "diagnostic rule reference differs from the registry" })}\n`,
            );
            process.exitCode = 1;
        }
    } else fs.writeFileSync(destination, expected);
}
