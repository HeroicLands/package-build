/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty")
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "../index.mjs";
import { buildSite, siteBuildFailed } from "../engine/site-build.mjs";
import { renderSitePage } from "../engine/site-page.mjs";
import { createExceptionTracker } from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-exception-"));
    roots.push(root);
    const content = path.join(root, "assets/content");
    fs.mkdirSync(content, { recursive: true });
    fs.writeFileSync(path.join(root, "package.json"), '{"name":"demo","version":"1.0.0"}');
    fs.writeFileSync(
        path.join(content, "home.md"),
        "---\ntype: homepage\nshortcode: root\n---\nHome.\n",
    );
    for (const name of ["first", "second"]) {
        fs.writeFileSync(
            path.join(content, `${name}.md`),
            `---\ntype: doc\nsubType: rules\nshortcode: ${name}\nname: { full: ${name} }\n---\nSee [[doc-absent|missing]].\n[Words]{.verse\n`,
        );
    }
    const config = defineConfig({
        rootDir: root,
        contentPackage: "demo",
        foundryPackage: "demo",
        packageKind: "modules",
        compatibility: { minimum: "14.359" },
        stats: { lastModifiedBy: "demobuilder0000" },
        packs: [{ name: "journals", type: "JournalEntry" }],
        publish: { address: { prefix: "kb/" } },
        site: {},
    });
    return { root, config };
}

describe("site exceptions", () => {
    it("filters only the selected rule and note while retaining all rendered pages", () => {
        const { config } = fixture();
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                {
                    rule: "link.unresolved",
                    address: "doc-first",
                    reason: "A deliberate broken link",
                },
                {
                    rule: "content.span-attributes-unclosed",
                    address: "doc-second",
                    reason: "A deliberate malformed span",
                },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(result.site?.pages).toHaveLength(2);
        expect(result.wikiErrors.map((e) => e.address)).toEqual(["demo-note-doc-second"]);
        expect(result.secretErrors.map((e) => e.address)).toEqual(["demo-note-doc-first"]);
        expect(tracker.counts()).toEqual([1, 1]);
        expect(siteBuildFailed(result)).toBe(true);
        const first = result.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!;
        expect(result.site!.renderNote(first.page.file)).not.toBeNull();
        expect(tracker.counts()).toEqual([1, 1]);
    });

    it("retains the findings without a tracker", () => {
        const { config } = fixture();
        const result = buildSite({ config });
        expect(result.wikiErrors).toHaveLength(2);
        expect(result.secretErrors).toHaveLength(2);
        expect(siteBuildFailed(result)).toBe(true);
    });

    it("keeps each rendered page when all of its findings are excepted", () => {
        const { config } = fixture();
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "link.unresolved", address: "doc-*", reason: "A deliberate broken link" },
                {
                    rule: "content.span-attributes-unclosed",
                    address: "doc-*",
                    reason: "A deliberate malformed span",
                },
            ],
        });
        const result = buildSite({ config, exceptionTracker: tracker });
        expect(siteBuildFailed(result)).toBe(false);
        expect(result.site?.pages).toHaveLength(2);
        expect(result.site?.pages.every((entry) => entry.markdown.includes("Words"))).toBe(true);
        expect(tracker.counts()).toEqual([2, 2]);
    });

    it("does not use a mismatched or absent owner to suppress a finding", () => {
        const { config } = fixture();
        const result = buildSite({ config });
        const page = result.site!.pages.find((entry) => entry.page.fm.shortcode === "first")!.page;
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                {
                    rule: "link.unresolved",
                    address: "doc-first",
                    reason: "A deliberate broken link",
                },
            ],
        });
        for (const ownerAddress of ["demo-note-doc-second", undefined]) {
            const rendered = renderSitePage(
                { ...page, ownerAddress },
                {
                    index: result.site!.index,
                    foreign: result.site!.foreign,
                    config,
                    exceptionTracker: tracker,
                },
            );
            expect(rendered.wikiErrors).toHaveLength(1);
        }
        expect(tracker.counts()).toEqual([0]);
    });
});
