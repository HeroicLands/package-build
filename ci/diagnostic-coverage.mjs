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
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";

/**
 * The syntax screen cannot follow a value through an alias, a spread or a
 * caller, so it reports those sites as `unclassified` rather than guessing.
 * Each category below is accepted for the reason beside it. A site that matches
 * no category is unreviewed and fails the gate, as does every `missing-rule`
 * and `unknown-rule` site.
 *
 * A spread that can supply only a position — a call to a position helper such
 * as `positionOfFrontmatterPath`, or an object literal without a `rule` — adds
 * no rule, so the object is screened as though written out: a message with a
 * severity, a `line`, a `column` or an `offset` and no rule is a
 * `missing-rule` site.
 *
 * In `bin/`, `engine/` and the root modules, a write to `console.error`,
 * `console.warn` or `process.stderr` that assembles its own diagnostic line —
 * text in the `<file>: error: <message>` shape, or the `message` of an error
 * built in the same expression — is a `missing-rule` site: the line reaches
 * output without passing `emitDiagnostic`, which prints the rule. A line built
 * elsewhere and passed in a variable is not seen.
 *
 * `emitDiagnostic` and `reportFindings` hold the runtime half of the guarantee:
 * a finding that reaches either without a rule becomes a located
 * `diagnostic.missing-rule` error and fails the process.
 */
export const REVIEWED_SITE_CATEGORIES = Object.freeze([
    {
        pattern: /^spread may add or override a finding rule$/,
        reason: "A finding built from a spread inherits a rule from its source, and a source with none is refused at runtime.",
    },
    {
        pattern:
            /^(?:emitDiagnostic|formatDiagnostic) receives a (?:nonliteral|spread|incomplete) finding$/,
        reason: "The finding is built where the call cannot see, and a missing rule is refused when the sink receives it.",
    },
    {
        pattern: /^dynamic rule requires data-flow review$/,
        reason: "The rule is a variable or expression whose value is a registered code, and a missing value is refused at runtime.",
    },
    {
        pattern: /^possible finding requires review$/,
        reason: "The object holds a message and a location but is not a finding until it reaches a sink, where a missing rule is refused.",
    },
    {
        pattern: /^thrown value may reach a diagnostic reporter$/,
        reason: "A throw is a failure signal; the command that catches it reports it through a coded finding or a coded configuration error.",
    },
    {
        pattern: /^[\w.]+ may wrap a diagnostic reporter$/,
        reason: "A call whose name begins with report, diagnostic or finding forwards to a sink, which refuses a missing rule.",
    },
    {
        pattern:
            /^(?:console\.error|console\.warn|process\.stderr\.write) may report a finding or ordinary output$/,
        reason: "A direct write to a stream is progress or usage text, or forwards a line a sink already formatted.",
    },
]);

/**
 * Whether a screened site is covered by a reviewed category.
 * @param {{kind: string, detail: string}} site - The screen's report.
 * @returns {boolean} True when the site is `unclassified` and reviewed.
 */
export function isReviewedSite(site) {
    return (
        site.kind === "unclassified" &&
        REVIEWED_SITE_CATEGORIES.some((category) => category.pattern.test(site.detail))
    );
}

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
const calleeName = (node) =>
    node?.type === "Identifier" ? node.name
    : node?.type === "MemberExpression" && !node.computed ? node.property.name
    : undefined;

/** A helper that answers only where something is, and so never adds a rule. */
const POSITION_HELPER =
    /^(?:position\w*|lineColumn|locate\w*|codePointPosition|offsetPosition|linePosition|inFile|sourcePosition)$/;

/** Keys that place a finding in a file. */
const LOCATION_KEYS = ["line", "column", "offset"];

/**
 * Whether a spread argument can add no `rule`: a call to a position helper, an
 * object literal without one, or a choice between such values.
 * @param {object} node - The spread's argument.
 * @returns {boolean} True when the spread supplies no rule.
 */
function addsNoRule(node) {
    switch (node?.type) {
        case "CallExpression":
            return POSITION_HELPER.test(calleeName(node.callee) ?? "");
        case "ObjectExpression":
            return node.properties.every((property) =>
                property.type === "SpreadElement" ?
                    addsNoRule(property.argument)
                :   propertyName(property) !== "rule",
            );
        case "ConditionalExpression":
            return addsNoRule(node.consequent) && addsNoRule(node.alternate);
        case "LogicalExpression":
            return addsNoRule(node.left) && addsNoRule(node.right);
        default:
            return false;
    }
}

/** The package's own modules: `bin/`, `engine/` and the root `.mjs` files. */
const PACKAGE_SOURCE = /^(?:bin|engine)\/|^[^/]+\.mjs$/;

/** The text of a literal, template or concatenation, its expressions dropped. */
const staticText = (node) => {
    switch (node?.type) {
        case "Literal":
            return typeof node.value === "string" ? node.value : "";
        case "TemplateLiteral":
            return node.quasis.map((quasi) => quasi.value.cooked ?? "").join("\u0000");
        case "BinaryExpression":
            return `${staticText(node.left)}\u0000${staticText(node.right)}`;
        default:
            return "";
    }
};

/**
 * Whether a stream write prints a diagnostic line it assembles itself: text in
 * the `<file>: error: <message>` shape, or the `message` of an error built in
 * the same expression.
 * @param {object} node - The write's first argument.
 * @returns {boolean} True when the line bypasses `emitDiagnostic`.
 */
function writesDiagnosticLine(node) {
    if (/(?:^|: )(?:error|warning): /.test(staticText(node))) return true;
    return (
        node?.type === "MemberExpression" &&
        !node.computed &&
        node.property.name === "message" &&
        ["CallExpression", "NewExpression"].includes(node.object.type)
    );
}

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
            const spreads = node.properties.filter((p) => p.type === "SpreadElement");
            const spread = spreads.length > 0;
            const positionOnly = spreads.every((p) => addsNoRule(p.argument));
            const located =
                LOCATION_KEYS.some((key) => fields.has(key)) ||
                spreads.some(
                    (p) =>
                        p.argument.type === "CallExpression" &&
                        POSITION_HELPER.test(calleeName(p.argument.callee) ?? ""),
                );
            if (fields.has("severity")) {
                const rule = fields.get("rule");
                if (spread && !rule && positionOnly && fields.has("message"))
                    add(node, "missing-rule", "finding with severity has no rule");
                else if (spread)
                    add(node, "unclassified", "spread may add or override a finding rule");
                else if (!rule) add(node, "missing-rule", "finding with severity has no rule");
                else if (rule.value.type === "Literal" && typeof rule.value.value === "string") {
                    if (!rules.has(rule.value.value))
                        add(node, "unknown-rule", `unknown rule ${rule.value.value}`);
                } else add(node, "unclassified", "dynamic rule requires data-flow review");
            } else if (fields.has("message") && !fields.has("rule") && located && positionOnly) {
                add(node, "missing-rule", "located finding has no rule");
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
            if (
                output.has(name) &&
                PACKAGE_SOURCE.test(file) &&
                writesDiagnosticLine(node.arguments[0])
            )
                add(
                    node,
                    "missing-rule",
                    `${name} prints a diagnostic line outside emitDiagnostic`,
                );
            else if (output.has(name))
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
    const review = process.argv.includes("--review");
    let findings = 0;
    let reviewed = 0;
    let unreviewed = 0;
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
            if (isReviewedSite(site)) {
                reviewed++;
                if (!review) continue;
            } else if (site.kind === "unclassified") unreviewed++;
            else findings++;
            process.stdout.write(
                `${site.file}:${site.line}:${site.column}: ${site.kind}: ${site.detail}\n`,
            );
        }
    }
    process.stderr.write(
        `Diagnostic source screen: ${findings} coded-rule problems, ${unreviewed} unreviewed sites, ${reviewed} reviewed sites (--review lists them). Runtime data flow is not proven.\n`,
    );
    process.exitCode = findings + unreviewed > 0 ? 1 : 0;
}
