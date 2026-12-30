/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { BasePackCompiler } from "../engine/base-compiler.mjs";
import { renderSitePage, pageDiagnostics } from "../engine/site-page.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { CONTENT_LINK_RULES } from "../engine/rules-content-links.mjs";
import { collectContentPages } from "../engine/site-build.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { buildContentLinkIndex } from "../engine/helpers.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const body = "[[skill-missing|Missing]] and [[NoLabel]]";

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
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-link-owner-"));
        const fileA = path.join(root, "a.md");
        const fileB = path.join(root, "b.md");
        fs.writeFileSync(
            fileA,
            `---\ntype: skill\nshortcode: clmb\nname:\n  full: Climbing\n---\n\n${body}\n`,
        );
        fs.writeFileSync(
            fileB,
            `---\ntype: skill\nshortcode: jmp\nname:\n  full: Jumping\n---\n\n${body}\n`,
        );
        try {
            const records: any[] = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const makeIndex = (entries: any[]) =>
                buildContentLinkIndex(root, { resolveOrNull: () => null }, { records: entries });
            const actualIndex: any = makeIndex(records);
            expect(actualIndex.sourceAddresses.get(fileA)).toBe("sohl-sohl-skill-clmb");
            expect(actualIndex.sourceAddresses.get(fileB)).toBe("sohl-sohl-skill-jmp");
            const compiler: any = Object.create(BasePackCompiler.prototype);
            compiler.constructor = { convertsWikilinks: true };
            compiler.currentNote = { absPath: fileA, bodyLine: 1, bodyColumn: 1 };
            compiler.populationAudience = "public";
            compiler.linkIndex = actualIndex;
            compiler.corpus = {};
            compiler.eventNotes = () => [];
            const findings: any[] = [];
            compiler.errorCount = 0;
            compiler.noteError = (message: string, position: any) => {
                findings.push({ message, ...position });
            };
            compiler.noteWarn = (message: string, position: any) => {
                findings.push({ message, ...position, severity: "warning" });
            };
            // Both findings are warnings, so the note converts.
            expect(
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    body,
                ),
            ).toContain("sohl-unresolved-link");
            check(findings, "sohl-sohl-skill-clmb");
            expect(findings.every((f) => f.severity === "warning")).toBe(true);
            expect(compiler.errorCount).toBe(0);
            compiler.currentNote.absPath = fileB;
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Jumping" } },
                    body,
                ),
            ).not.toThrow();
            check(findings, "sohl-sohl-skill-jmp");
            const embeds =
                "![[image-missing|Missing]]\n![Banner](packagebuild/assets/images/banners/afflictionbnr.webp)\n![Foreign](unknownpkg/assets/thing.webp)";
            compiler.currentNote.absPath = fileA;
            compiler.currentNote.bodyLine = 7;
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    embeds,
                ),
            ).toThrow();
            expect(findings).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        rule: "link.unresolved",
                        address: "sohl-sohl-skill-clmb",
                        line: 7,
                        column: 1,
                    }),
                    expect.objectContaining({
                        rule: "link.embed-packagebuild",
                        address: "sohl-sohl-skill-clmb",
                        line: 8,
                        column: 1,
                    }),
                    expect.objectContaining({
                        rule: "link.embed-missing-relationship",
                        address: "sohl-sohl-skill-clmb",
                        line: 9,
                        column: 1,
                    }),
                ]),
            );
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    "![Map](systems/sohl/assets/map.webp)",
                ),
            ).toThrow();
            expect(findings).toHaveLength(1);
            expect(findings[0]).toMatchObject({
                rule: "link.pathname-foundry-root",
                address: "sohl-sohl-skill-clmb",
                line: 7,
                column: 1,
            });
            const imageTracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
                entries: [
                    {
                        rule: "link.pathname-foundry-root",
                        address: "sohl-sohl-skill-clmb",
                        reason: "Known path",
                    },
                ],
                contentPackage: "sohl",
            });
            imageTracker.registerNotes(["sohl-sohl-skill-clmb"]);
            expect(imageTracker.suppress(findings[0])).toBe(true);
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    "![Map]()",
                ),
            ).toThrow();
            expect(findings).toHaveLength(1);
            expect(findings[0]).toMatchObject({
                rule: "link.pathname-empty",
                address: "sohl-sohl-skill-clmb",
                line: 7,
                column: 1,
            });
            const emptyTracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
                entries: [
                    {
                        rule: "link.pathname-empty",
                        address: "sohl-sohl-skill-clmb",
                        reason: "Known gap",
                    },
                ],
                contentPackage: "sohl",
            });
            emptyTracker.registerNotes(["sohl-sohl-skill-clmb"]);
            expect(emptyTracker.suppress(findings[0])).toBe(true);
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    "Before ![Map]() after",
                ),
            ).toThrow();
            expect(findings.filter((f) => f.rule === "link.pathname-empty")).toHaveLength(1);
            expect(findings.some((f) => f.message.includes("shares its paragraph"))).toBe(true);
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    "[[skill-clmb|Climb]]{.a .a .b .b}",
                ),
            ).toThrow();
            expect(
                findings.filter((f) => f.rule === "content.attribute-class-duplicate"),
            ).toHaveLength(2);
            const sqlTables = new Map();
            sqlTables.set(fileA, [
                {
                    markdown: "| [[skill-missing|Missing]] | [[skill-lost|Lost]] |\n| --- | --- |",
                    rows: 1,
                },
            ]);
            compiler.sqlTables = sqlTables;
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    "```sql\nSELECT name FROM notes\n```",
                ),
            ).not.toThrow();
            const generatedFindings = findings.filter((f) => f.rule === "link.unresolved");
            expect(generatedFindings).toHaveLength(2);
            expect(generatedFindings.every((f) => f.line === 7 && f.column === undefined)).toBe(
                true,
            );
            expect(generatedFindings.every((f) => f.address === "sohl-sohl-skill-clmb")).toBe(true);
            compiler.sqlTables = undefined;
            actualIndex.assets.set("sohl-none-image-sample", {
                package: "sohl",
                asset: { path: "images/a-very-long-picture-filename.webp" },
            });
            const firstEmbed = "![[image-sample|Sample]]";
            const secondEmbed = "![[image-sample|Other]]";
            const colocated = `${firstEmbed} [[Missing]] ${secondEmbed} [[Another]]`;
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    colocated,
                ),
            ).toThrow();
            const unresolved = findings.filter((f) => f.rule === "link.unlabelled");
            expect(unresolved.map((f) => f.column)).toEqual([
                colocated.indexOf("[[Missing]]") + 1,
                colocated.indexOf("[[Another]]") + 1,
            ]);
            expect(findings.some((f) => f.message.includes("shares its paragraph"))).toBe(true);
            expect(unresolved).toHaveLength(2);
            const multiline = `Before\n${firstEmbed} [[Missing]]\n${secondEmbed} [[Another]]`;
            findings.length = 0;
            expect(() =>
                compiler.convertBody(
                    { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                    multiline,
                ),
            ).toThrow();
            expect(
                findings.filter((f) => f.rule === "link.unlabelled").map((f) => [f.line, f.column]),
            ).toEqual([
                [8, firstEmbed.length + 2],
                [9, secondEmbed.length + 2],
            ]);
            compiler.currentNote.bodyLine = 1;
            const original: any = records.find(
                (r) => r.type === "skill" && r.shortcode === "clmb" && !r.documents,
            );
            for (const address of [
                null,
                ...[
                    "sohl-sohl-skill-other",
                    "foreign-sohl-skill-clmb",
                    "sohl-note-skill-clmb",
                    "sohl-sohl-doc-clmb",
                ].map((canonical) => ({ ...original.address, canonical })),
            ]) {
                const changed = records.map((r) => (r === original ? { ...r, address } : r));
                compiler.linkIndex = makeIndex(changed);
                expect(compiler.linkIndex.sourceAddresses.has(fileA)).toBe(false);
                compiler.currentNote.absPath = fileA;
                findings.length = 0;
                expect(() =>
                    compiler.convertBody(
                        { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                        body,
                    ),
                ).not.toThrow();
                expect(findings).toHaveLength(2);
                expect(findings.every((f) => !f.address)).toBe(true);
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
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
