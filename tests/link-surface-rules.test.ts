/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { buildWikilinkIndex } from "../engine/wikilinks.mjs";
import { BasePackCompiler } from "../engine/base-compiler.mjs";
import { renderSitePage, pageDiagnostics } from "../engine/site-page.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { CONTENT_LINK_RULES } from "../engine/rules-content-links.mjs";
import { collectContentPages } from "../engine/site-build.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const body = "[[skill-missing|Missing]] and [[NoLabel]]";
const index = buildWikilinkIndex(
    [{ type: "skill", id: "aaaaaaaaaaaaaaa1", shortcode: "clmb", name: "Climbing" }],
    "sohl",
);

function check(findings: any[], owner: string) {
    expect(findings.map((f) => f.rule)).toEqual(["link.unresolved", "link.unlabelled"]);
    expect(findings.every((f) => f.address === owner)).toBe(true);
    const tracker = createExceptionTracker({
        rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
        entries: [{ rule: "link.unresolved", address: owner, reason: "Known gap" }],
        contentPackage: "sohl",
    });
    tracker.registerNotes([owner]);
    expect(findings.map((f) => tracker.suppress(f))).toEqual([true, false]);
}

describe("link surface findings", () => {
    it("takes the web owner from the actual index record and refuses mismatched records", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "link-owner-"));
        try {
            fs.writeFileSync(
                path.join(root, "a.md"),
                `---\ntype: skill\nshortcode: clmb\nname:\n  full: Climbing\n---\n\n${body}\n`,
            );
            const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const record: any = records.find(
                (r: any) => r.type === "skill" && r.file?.path && !r.documents,
            );
            const ctx: any = {
                packages: new Set(["sohl"]),
                contentPackage: "sohl",
                skipDirectories: [],
                base: "/sohl/",
                records,
            };
            expect(collectContentPages(root, ctx).pages[0].ownerAddress).toBe(
                "sohl-sohl-skill-clmb",
            );
            const bad = {
                ...record,
                address: { ...record.address, canonical: "sohl-sohl-skill-other" },
            };
            expect(
                collectContentPages(root, { ...ctx, records: [bad] }).pages[0].ownerAddress,
            ).toBeUndefined();
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("reports each Foundry failure with its verified indexed owner", () => {
        const compiler: any = Object.create(BasePackCompiler.prototype);
        compiler.constructor = { convertsWikilinks: true };
        compiler.currentNote = { absPath: "a.md", bodyLine: 1, bodyColumn: 1 };
        compiler.populationAudience = "public";
        compiler.linkIndex = {
            ...index,
            notes: [{ file: "a.md", address: "sohl-sohl-skill-clmb" }],
        };
        compiler.corpus = {};
        compiler.eventNotes = () => [];
        const findings: any[] = [];
        compiler.errorCount = 0;
        compiler.noteError = (message: string, position: any) => {
            findings.push({ message, ...position });
        };
        expect(() =>
            compiler.convertBody(
                { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                body,
            ),
        ).toThrow();
        check(findings, "sohl-sohl-skill-clmb");
        compiler.currentNote.absPath = "b.md";
        compiler.linkIndex.notes = [{ file: "b.md", address: "sohl-sohl-skill-jmp" }];
        findings.length = 0;
        expect(() =>
            compiler.convertBody(
                { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Jumping" } },
                body,
            ),
        ).toThrow();
        check(findings, "sohl-sohl-skill-jmp");
    });

    it("reports distinct web failures with their verified page owner", () => {
        const page: any = {
            file: "a.md",
            body,
            bodyLine: 1,
            fm: { type: "skill", shortcode: "clmb", name: { full: "Climbing" } },
            pkg: "sohl",
            ownerAddress: "sohl-sohl-skill-clmb",
            slug: "clmb",
            base: "a.md",
            url: "/clmb/",
        };
        const webIndex: any = {
            index: new Map(),
            ambiguous: new Set(),
            contentTypes: new Set(["skill"]),
            contentPackage: "sohl",
            packages: new Set(["sohl"]),
        };
        const result = renderSitePage(page, {
            index: webIndex,
            foreign: { index: new Map() },
            config: { contentPackage: "sohl" },
            runs: {},
        });
        check(
            pageDiagnostics(result, () => body),
            page.ownerAddress,
        );
        const invalid = renderSitePage(
            { ...page, ownerAddress: "sohl-sohl-skill-other" },
            {
                index: webIndex,
                foreign: { index: new Map() },
                config: { contentPackage: "sohl" },
                runs: {},
            },
        );
        expect(pageDiagnostics(invalid, () => body).every((f) => !f.address)).toBe(true);
    });
});
