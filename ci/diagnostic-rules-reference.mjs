/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { EXCEPTION_SUBJECTS } from "../engine/diagnostic-rules.mjs";
import { formatGenerated } from "../engine/format-generated.mjs";
import { formatDiagnostic } from "../engine/diagnostics.mjs";
import { REFERENCE_WARNING_RULES } from "../engine/reference-warnings.mjs";

/** Renders the diagnostic rule registry as the generated reference page. */
export function renderDiagnosticRules(registry) {
    const rows = registry
        .list()
        .sort((a, b) => a.code.localeCompare(b.code))
        .map(
            ({ code, description, stages = [], waivable, subject = "note" }) =>
                `| \`${code}\` | ${stages.map((stage) => `\`${stage}\``).join(", ")} | ${waivable === false ? "no" : "yes"} | ${waivable === false ? "" : EXCEPTION_SUBJECTS[subject]} | ${description.replaceAll("|", "\\|").replaceAll("\n", " ")} |`,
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
        "The rule code identifies a diagnostic independently of its wording. To waive a",
        "rule for particular notes, see [Declare diagnostic exceptions](../guides/diagnostic-exceptions.md).",
        "",
        "A rule's owner stages are the stages whose complete runs together raise every",
        "finding of the rule that an exception can suppress. A command audits an",
        "exception only when every owner stage of its rule ran; see",
        "[Auditing and the run summary](../configuration.md#auditing-and-the-run-summary).",
        "",
        "A rule marked `no` under Waivable guards publication safety or the exceptions",
        "themselves, or is owned only by `configuration` or `tooling`, which consult no",
        "exception. The configuration refuses an exception that names it with",
        "`config.exception-unwaivable`, and no exception suppresses its findings.",
        "",
        "The Address column names what an exception's `address` selects for a",
        "waivable rule: a note for the content rules, and an npm script, a",
        "repository file, a localization key or template text for the rules of the",
        "repository checks; see",
        "[Choose the address](../guides/diagnostic-exceptions.md#choose-the-address).",
        "",
        "Adventure rules and adventure exception audits report warnings in the",
        "adventures report. The rules in the following list also report warnings;",
        "other rules report errors unless their command says otherwise. A warning",
        "rule may name a reference that is missing,",
        "unlabelled, unused or unresolved, a figure across notes that does not add",
        "up, or a content table whose query fails. A warning never fails a build,",
        "and the output leaves out only the part that needs the missing target. A",
        "whole-corpus run, such as a nightly build, reports these warnings for an",
        "author to review.",
        "`settlement.tribute-to` warns when a target is unresolved and errors when its value is invalid.",
        "",
        "Every spoiler mark has two spellings, and both are accepted.",
        "`:::spoiler` and `:::secret` open the same block.",
        "`.spoiler` and `.secret` are the same class on a heading, a span, a div or a link.",
        "`spoiler: true` and `secret: true` are the same flag.",
        "The tag `gm` marks a GM note; `spoiler` is a spelling of the marks on blocks, classes and flags only.",
        "A note renders the same output on every surface whichever spelling it uses.",
        "The warning `content.deprecated-spoiler-spelling` counts the marks a note",
        "writes in the `secret` spelling, once per note. The error",
        "`frontmatter.spoiler-key-conflict` reports a map that states `secret` and",
        "`spoiler` with different values.",
        "`package-build content migrate spoiler` rewrites the blocks, classes and flags",
        "to the `spoiler` spelling.",
        "",
        ...[...REFERENCE_WARNING_RULES].sort().map((code) => `- \`${code}\``),
        "",
        "| Rule | Owner stages | Waivable | Address | Meaning |",
        "| --- | --- | --- | --- | --- |",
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
