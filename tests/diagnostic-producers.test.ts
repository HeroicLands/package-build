/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { scanRuns } from "../engine/content-scripts.mjs";
import { markupFindings } from "../engine/markup-validation.mjs";
import { footnoteFindings } from "../engine/content-footnotes.mjs";
import { scanHeadingAttributes } from "../engine/heading-attributes.mjs";
import { checkImages } from "../engine/content-images.mjs";
import { checkHtml } from "../engine/content-html.mjs";
import { checkTaskLists } from "../engine/content-tasklists.mjs";
import { romanTextProblems } from "../engine/roman-characters.mjs";
import { checkPostFields } from "../engine/post-fields.mjs";
import { checkConceptList, checkCoreFlag } from "../engine/core-vocabulary.mjs";
import { checkLanguageEmphasis } from "../engine/script-emphasis.mjs";
import { checkMetresField } from "../engine/metre-declaration.mjs";

const registry = createPackageDiagnosticRuleRegistry();

type Finding = { rule?: unknown; message?: unknown };

/** Assert a producer found something, and that every finding carries a registered rule. */
function expectCoded(findings: Finding[]) {
    expect(findings.length).toBeGreaterThan(0);
    expect(
        findings
            .filter((finding) => typeof finding.rule !== "string" || !registry.has(finding.rule))
            .map((finding) => finding.message),
    ).toEqual([]);
}

describe("every finding a body scanner makes carries a registered rule", () => {
    it("codes the language-run scan", () => {
        const source = [
            "[name]{lang=not_a_tag}",
            "[name]{.nativefont}",
            "[one]{.emph .strong}",
            "[name]{font=nofont}",
            "[name]{enc=missing}",
        ].join("\n\n");
        const { errors, warnings } = scanRuns(source);
        expectCoded([...errors, ...warnings]);
        expect(errors.map((error: Finding) => error.rule)).toContain(
            "content.run-language-unknown",
        );
    });

    it("codes the verse metre check", () => {
        const source = ["::: {.verse scan=nope lang=vyl}", "zaros", ":::"].join("\n");
        expectCoded(scanRuns(source).errors);
    });

    it("codes the markup findings the lint reports", () => {
        const source = 'A sign {{< glyph slug="ra" >}}\n\n[name]{lang=not_a_tag}\n';
        expectCoded(markupFindings(source, "note.md", undefined, {}));
    });

    it("codes footnote placement", () => {
        const source = "Body.[^z]\n\n- [^bad]: Misplaced.\n\n[^orphan]: Nobody points here.\n";
        expectCoded(footnoteFindings(source));
    });

    it("codes a heading's attribute block", () => {
        const source = "# Harbor {a, b}\n\n# Quay {}\n\n# Pier {#one #two}\n";
        expectCoded(scanHeadingAttributes(source).errors);
    });

    it("codes images, raw HTML and task lists", () => {
        const body =
            '![alt](pic.png "A title")\n\nText ![a](b.png) more.\n\n![c](d.png){size=huge}\n';
        expectCoded(checkImages(body, "note.md"));
        expectCoded(checkHtml("Text <b>bold</b>.", "note.md"));
        expectCoded(checkTaskLists("- [ ] An item\n", "note.md"));
    });

    it("codes Roman text", () => {
        expectCoded(romanTextProblems("a;b «c", { language: "x", characters: new Set("abc") }));
    });
});

describe("every finding a note field check makes carries a registered rule", () => {
    it("codes the post, concept, emphasis and metre checks", () => {
        expectCoded([
            ...checkPostFields({
                file: "post.md",
                raw: "---\ntype: doc\nsubType: post\n---\n",
                type: "doc",
                fm: { type: "doc", subType: "post", data: {} },
            }),
            ...checkCoreFlag({
                file: "s.md",
                raw: "",
                fm: { subType: "craft", data: { core: true } },
            }),
            ...checkLanguageEmphasis({
                file: "s.md",
                raw: "",
                fm: { subType: "craft", data: { emphasis: "words" } },
            }),
            ...checkConceptList({
                file: "c.md",
                raw: "",
                fm: { data: { concepts: [{ id: "Bad Id" }] } },
            }),
            ...checkMetresField({
                file: "m.md",
                raw: "",
                fm: { data: { metres: [{ name: "Bad Name", beats: 0 }] } },
            }),
        ]);
    });
});
