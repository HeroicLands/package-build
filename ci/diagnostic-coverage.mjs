/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";

const sinks = new Set(["emitDiagnostic", "formatDiagnostic"]);
const output = new Set(["console.error", "console.warn", "process.stderr.write"]);

/** Check captured diagnostic objects and their rendered lines. */
export function checkReportedFindings(findings, lines, rules) {
    const problems = [];
    if (findings.length !== lines.length)
        problems.push("diagnostic count differs from rendered line count");
    findings.forEach((finding, index) => {
        if (!finding || typeof finding.rule !== "string" || !rules.has(finding.rule)) {
            problems.push(`diagnostic ${index + 1} has a missing or unknown rule`);
            return;
        }
        if (typeof lines[index] !== "string" || !lines[index].endsWith(` [${finding.rule}]`))
            problems.push(`diagnostic ${index + 1} lost its rule when reported`);
    });
    return problems;
}

const propertyName = (property) => {
    if (property.type !== "Property") return undefined;
    if (!property.computed && property.key.type === "Identifier") return property.key.name;
    if (property.key.type === "Literal" && typeof property.key.value === "string")
        return property.key.value;
    return undefined;
};
const memberName = (node) => {
    if (node?.type === "Identifier") return node.name;
    if (node?.type === "MemberExpression" && !node.computed) {
        const parent = memberName(node.object);
        return parent && `${parent}.${node.property.name}`;
    }
    return undefined;
};

/**
 * Inspect candidate findings and report sites that require human classification.
 * This is a conservative syntax screen, not a proof of JavaScript data flow.
 */
export function inspectDiagnosticSource(source, file, rules) {
    const tree = parse(source, {
        ecmaVersion: "latest",
        sourceType: "module",
        locations: true,
        allowHashBang: true,
    });
    const sites = [];
    const add = (node, kind, detail) =>
        sites.push({
            file,
            line: node.loc.start.line,
            column: node.loc.start.column + 1,
            kind,
            detail,
        });
    function visit(node) {
        if (!node || typeof node !== "object") return;
        if (node.type === "ObjectExpression") {
            const fields = new Map(node.properties.map((p) => [propertyName(p), p]));
            const spread = node.properties.some((p) => p.type === "SpreadElement");
            if (fields.has("severity")) {
                const rule = fields.get("rule");
                if (spread) add(node, "unclassified", "spread may add or override a finding rule");
                else if (!rule) add(node, "missing-rule", "finding with severity has no rule");
                else if (rule.value.type === "Literal" && typeof rule.value.value === "string") {
                    if (!rules.has(rule.value.value))
                        add(node, "unknown-rule", `unknown rule ${rule.value.value}`);
                } else add(node, "unclassified", "dynamic rule requires data-flow review");
            } else if (fields.has("message") && (fields.has("file") || fields.has("address"))) {
                add(node, "unclassified", "possible finding requires review");
            }
        }
        if (node.type === "CallExpression") {
            const name = memberName(node.callee);
            if (sinks.has(name) && node.arguments[0]?.type !== "ObjectExpression")
                add(node, "unclassified", `${name} receives a nonliteral finding`);
            if (
                sinks.has(name) &&
                node.arguments[0]?.type === "ObjectExpression" &&
                node.arguments[0].properties.some((p) => p.type === "SpreadElement") &&
                !node.arguments[0].properties.some((p) => propertyName(p) === "severity")
            )
                add(node, "unclassified", `${name} receives a spread finding`);
            if (sinks.has(name) && node.arguments[0]?.type === "ObjectExpression") {
                const properties = node.arguments[0].properties;
                const keys = new Set(properties.map(propertyName));
                if (
                    !keys.has("severity") &&
                    !properties.some((p) => p.type === "SpreadElement") &&
                    !(keys.has("message") && (keys.has("file") || keys.has("address")))
                )
                    add(node, "unclassified", `${name} receives an incomplete finding`);
            }
            if (output.has(name))
                add(node, "unclassified", `${name} may report a finding or ordinary output`);
            if (name && /^(?:report|diagnostic|finding)/i.test(name) && !sinks.has(name))
                add(node, "unclassified", `${name} may wrap a diagnostic reporter`);
        }
        if (node.type === "ThrowStatement")
            add(node, "unclassified", "thrown value may reach a diagnostic reporter");
        for (const [key, value] of Object.entries(node)) {
            if (["start", "end", "loc"].includes(key)) continue;
            if (Array.isArray(value)) value.forEach(visit);
            else if (value && typeof value === "object") visit(value);
        }
    }
    visit(tree);
    return sites;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const rules = createPackageDiagnosticRuleRegistry();
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split(
        "\0",
    );
    const files = tracked.filter(
        (file) => /\.(?:mjs|js|cjs)$/.test(file) && !/^(?:tests|vendor|node_modules)\//.test(file),
    );
    let findings = 0;
    let incomplete = 0;
    for (const file of files) {
        let sites;
        try {
            sites = inspectDiagnosticSource(
                fs.readFileSync(path.join(root, file), "utf8"),
                file,
                rules,
            );
        } catch (error) {
            sites = [
                {
                    file,
                    line: error.loc?.line ?? 1,
                    column: (error.loc?.column ?? 0) + 1,
                    kind: "unclassified",
                    detail: `parse failed: ${error.message}`,
                },
            ];
        }
        for (const site of sites) {
            if (site.kind === "unclassified") incomplete++;
            else findings++;
            process.stdout.write(
                `${site.file}:${site.line}:${site.column}: ${site.kind}: ${site.detail}\n`,
            );
        }
    }
    process.stderr.write(
        `Diagnostic source screen: ${findings} coded-rule problems; ${incomplete} sites require review. Runtime data flow is not proven.\n`,
    );
    // A syntax screen cannot certify data flowing through aliases or callers.
    process.exitCode = 1;
}
