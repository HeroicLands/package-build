/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BasePackCompiler } from "../engine/base-compiler.mjs";
import { buildContentLinkIndex } from "../engine/helpers.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { SPAN_HELPER_RULES } from "../engine/rules-span-helpers.mjs";
import { CONTENT_BLOCK_RULES } from "../engine/rules-content-blocks.mjs";
import { CONTENT_LINK_RULES } from "../engine/rules-content-links.mjs";

class SkillPass extends BasePackCompiler {
    static id = "skills";
    static label = "skill";
    async prepare() {}
    selects(fm: any) {
        return fm.type === "skill";
    }
    buildEntry(fm: any, markdown: string) {
        return { name: fm.name.full, _id: fm.id, body: markdown };
    }
}

describe("Foundry exception filtering", () => {
    it("fails an event-to-prose collision on the unexcepted source note", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-event-anchor-"));
        const content = path.join(root, "content"),
            dest = path.join(root, "out");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        for (const [code, name] of [
            ["clmb", "Climbing"],
            ["jmp", "Jumping"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: skill\nshortcode: ${code}\nname:\n  full: ${name}\ndata:\n  events:\n    - id: same\n      summary: An event\n      when: "1"\n---\n\n# Heading {#same}\n\nText.\n`,
            );
        try {
            const records = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_BLOCK_RULES),
                contentPackage: "sohl",
                entries: [
                    {
                        rule: "content.event-anchor-duplicate",
                        address: "skill-clmb",
                        reason: "Known",
                    },
                ],
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb", "sohl-sohl-skill-jmp"]);
            const pass: any = new SkillPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: { public: { linkIndex: index }, all: { linkIndex: index } },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                await pass.compile();
                expect(pass.compiledCount).toBe(1);
                expect(pass.errorCount).toBe(1);
                expect(tracker.counts()).toEqual([1]);
                expect(errors.mock.calls.map((args) => String(args[0])).join("\n")).toContain(
                    "[content.event-anchor-duplicate]",
                );
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("waives a markup anchor collision only on the selected note", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-anchors-"));
        const content = path.join(root, "content"),
            dest = path.join(root, "out");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        for (const [code, name] of [
            ["clmb", "Climbing"],
            ["jmp", "Jumping"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: skill\nshortcode: ${code}\nname:\n  full: ${name}\n---\n\n[One]{#same} and [Two]{#same}.\n`,
            );
        try {
            const records = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_BLOCK_RULES),
                contentPackage: "sohl",
                entries: [
                    {
                        rule: "content.markup-anchor-duplicate",
                        address: "skill-clmb",
                        reason: "Known",
                    },
                ],
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb", "sohl-sohl-skill-jmp"]);
            const pass: any = new SkillPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: { public: { linkIndex: index }, all: { linkIndex: index } },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                await pass.compile();
                expect(pass.compiledCount).toBe(1);
                expect(pass.errorCount).toBe(1);
                expect(tracker.counts()).toEqual([1]);
                expect(errors.mock.calls.map((args) => String(args[0])).join("\n")).toContain(
                    "[content.markup-anchor-duplicate]",
                );
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("waives a page-break finding on one indexed note while a sibling fails", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-break-"));
        const content = path.join(root, "content"),
            dest = path.join(root, "out");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        for (const [code, name] of [
            ["clmb", "Climbing"],
            ["jmp", "Jumping"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: skill\nshortcode: ${code}\nname:\n  full: ${name}\n---\n\nText.\n--- {.page-break}\n`,
            );
        try {
            const records = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_BLOCK_RULES),
                entries: [
                    {
                        rule: "content.page-break-placement",
                        address: "skill-clmb",
                        reason: "Known",
                    },
                ],
                contentPackage: "sohl",
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb", "sohl-sohl-skill-jmp"]);
            const pass: any = new SkillPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: { public: { linkIndex: index }, all: { linkIndex: index } },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                await pass.compile();
                expect(pass.compiledCount).toBe(1);
                expect(pass.errorCount).toBe(1);
                expect(tracker.counts()).toEqual([1]);
                expect(errors.mock.calls.map((args) => String(args[0])).join("\n")).toContain(
                    "[content.page-break-placement]",
                );
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("waives one alert attribute on its verified note while a sibling still fails", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-alert-"));
        const content = path.join(root, "content"),
            dest = path.join(root, "out");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        for (const [code, name] of [
            ["clmb", "Climbing"],
            ["jmp", "Jumping"],
        ])
            fs.writeFileSync(
                path.join(content, `${code}.md`),
                `---\ntype: skill\nshortcode: ${code}\nname:\n  full: ${name}\n---\n\n> [!TIP] {.bad!}\n> Body.\n`,
            );
        try {
            const records = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([...SPAN_HELPER_RULES, ...CONTENT_BLOCK_RULES]),
                entries: [
                    {
                        rule: "content.attribute-class-invalid",
                        address: "skill-clmb",
                        reason: "Known",
                    },
                ],
                contentPackage: "sohl",
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb", "sohl-sohl-skill-jmp"]);
            const pass: any = new SkillPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: { public: { linkIndex: index }, all: { linkIndex: index } },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                await pass.compile();
                expect(pass.compiledCount).toBe(1);
                expect(pass.errorCount).toBe(1);
                expect(tracker.counts()).toEqual([1]);
                expect(errors.mock.calls.map((args) => String(args[0])).join("\n")).toContain(
                    "[content.attribute-class-invalid]",
                );
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("writes a waived note and retains a different note's independent failures", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-exception-"));
        const dest = path.join(root, "out");
        const content = path.join(root, "content");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        const source = (shortcode: string, title: string, body: string) =>
            `---\ntype: skill\nshortcode: ${shortcode}\nname:\n  full: ${title}\n---\n\n${body}\n`;
        fs.writeFileSync(
            path.join(content, "a.md"),
            source(
                "clmb",
                "Climbing",
                "[[skill-missing|Missing]]\n\n![[nosuchthing|Missing picture]]",
            ),
        );
        fs.writeFileSync(
            path.join(content, "b.md"),
            source("jmp", "Jumping", "[[skill-missing|Missing]] and [[skill-Bad|Bad]]"),
        );
        try {
            const records: any[] = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index: any = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
                entries: [
                    { rule: "link.unresolved", address: "sohl-sohl-skill-clmb", reason: "Known" },
                ],
                contentPackage: "sohl",
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb", "sohl-sohl-skill-jmp"]);
            const pass: any = new SkillPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: { public: { linkIndex: index }, all: { linkIndex: index } },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                await pass.compile();
                expect(pass.compiledCount, JSON.stringify(errors.mock.calls)).toBe(1);
                expect(pass.errorCount).toBe(1);
                expect(tracker.counts()).toEqual([2]);
                const entries = fs
                    .readdirSync(dest)
                    .map((name) => JSON.parse(fs.readFileSync(path.join(dest, name), "utf8")));
                expect(entries).toHaveLength(1);
                expect(entries[0].name).toBe("Climbing");
                expect(entries[0].body).toContain("Missing");
                expect(entries[0].body).toContain('class="sohl-unresolved-link"');
                expect(entries[0].body).not.toContain("[[skill-missing");
                expect(entries[0].body).toContain("Missing picture");
                expect(entries[0].body).not.toContain("![[nosuchthing");
                expect(errors.mock.calls.map((call) => String(call[0])).join("\n")).toContain(
                    "link.shortcode-case",
                );
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("blocks unsafe secret output even when exceptions match", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-secret-"));
        const content = path.join(root, "content"),
            dest = path.join(root, "out");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        const source = (shortcode: string, body: string) =>
            `---\ntype: skill\nshortcode: ${shortcode}\nname:\n  full: ${shortcode}\n---\n\n${body}\n`;
        fs.writeFileSync(path.join(content, "a.md"), source("aaa", ":::secret\nHidden text"));
        fs.writeFileSync(
            path.join(content, "b.md"),
            source("bbb", "::: {.wrapper}\n:::secret\nNested hidden text"),
        );
        fs.writeFileSync(path.join(content, "c.md"), source("ccc", "::: {.ordinary}\nSafe text"));
        fs.writeFileSync(
            path.join(content, "d.md"),
            source("ddd", '::: {class="secret"}\nPrivate one\n:::'),
        );
        fs.writeFileSync(
            path.join(content, "e.md"),
            source("eee", '::: {.wrapper}\n::: {CLASS=" other  secret \"}\nPrivate two\n:::\n:::'),
        );
        fs.writeFileSync(
            path.join(content, "f.md"),
            source("fff", '::: {class="ordinary" class="secret"}\nPrivate three\n:::'),
        );
        fs.writeFileSync(
            path.join(content, "g.md"),
            source("ggg", ":::unknown {.secret}\nPrivate four\n:::"),
        );
        try {
            const records: any[] = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index: any = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry([...CONTENT_BLOCK_RULES, ...SPAN_HELPER_RULES]),
                entries: [
                    { rule: "content.block-unclosed", address: "*", reason: "Known" },
                    { rule: "content.block-unknown", address: "*", reason: "Known" },
                    { rule: "content.foundry-incomplete", address: "*", reason: "Known" },
                    { rule: "content.attribute-owned", address: "*", reason: "Known" },
                    { rule: "content.attribute-key-duplicate", address: "*", reason: "Known" },
                ],
                contentPackage: "sohl",
            });
            tracker.registerNotes([
                "sohl-sohl-skill-aaa",
                "sohl-sohl-skill-bbb",
                "sohl-sohl-skill-ccc",
                "sohl-sohl-skill-ddd",
                "sohl-sohl-skill-eee",
                "sohl-sohl-skill-fff",
                "sohl-sohl-skill-ggg",
            ]);
            const pass: any = new SkillPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: { public: { linkIndex: index }, all: { linkIndex: index } },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                await pass.compile();
                const entries = fs
                    .readdirSync(dest)
                    .map((name) => JSON.parse(fs.readFileSync(path.join(dest, name), "utf8")));
                expect(entries.map((entry) => entry.name)).toEqual(["ccc"]);
                expect(JSON.stringify(entries)).not.toContain("hidden text");
                expect(pass.errorCount).toBe(6);
                expect(tracker.counts()[2]).toBe(0);
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("counts a private documentation rendering of the same finding once", async () => {
        class DocumentationPass extends SkillPass {
            buildEntry(fm: any, markdown: string) {
                return {
                    ...super.buildEntry(fm, markdown),
                    privateBody: this.documentationBody(fm, markdown),
                };
            }
        }
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-doc-"));
        const content = path.join(root, "content"),
            dest = path.join(root, "out");
        fs.mkdirSync(content);
        fs.mkdirSync(dest);
        fs.writeFileSync(
            path.join(content, "a.md"),
            `---\ntype: skill\nshortcode: clmb\nname:\n  full: Climbing\n---\n\n\`\`\`sql\nSELECT name FROM notes\n\`\`\`\n`,
        );
        try {
            const records: any[] = indexRecordsFor({ contentBase: content, skipDirectories: [] });
            const index: any = buildContentLinkIndex(
                content,
                { resolveOrNull: () => null },
                { records },
            );
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
                entries: [
                    { rule: "link.unresolved", address: "sohl-sohl-skill-clmb", reason: "Known" },
                ],
                contentPackage: "sohl",
            });
            tracker.registerNotes(["sohl-sohl-skill-clmb"]);
            const pass: any = new DocumentationPass({
                contentBase: content,
                dest,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            const sqlTables = new Map([
                [
                    path.join(content, "a.md"),
                    [
                        {
                            markdown:
                                "| Name |\n| --- |\n| [[skill-missing|Missing]] |\n| [[skill-missing|Missing]] |",
                            rows: 2,
                            allowEmpty: false,
                            stubsExcluded: 0,
                        },
                    ],
                ],
            ]);
            const allTables = new Map([
                [
                    path.join(content, "a.md"),
                    [
                        {
                            markdown:
                                "| Name | Value |\n| --- | --- |\n| Private | 3 |\n| [[skill-missing|Missing]] | 9 |\n| [[skill-missing|Missing]] | 8 |",
                            rows: 3,
                            allowEmpty: false,
                            stubsExcluded: 0,
                        },
                    ],
                ],
            ]);
            pass.corpus = {
                records,
                parsed: new Map(),
                foreign: {},
                audiences: {
                    public: { linkIndex: index, sqlTables },
                    all: { linkIndex: index, sqlTables: allTables },
                },
            };
            pass.linkIndex = index;
            pass.eventNotes = () => [];
            pass.currentDate = "1";
            pass.populationAudience = "public";
            pass.journalRouter = { resolveOrNull: () => "private", privateOf: () => true };
            await pass.compile();
            const entries = fs
                .readdirSync(dest)
                .map((name) => JSON.parse(fs.readFileSync(path.join(dest, name), "utf8")));
            expect(entries).toHaveLength(1);
            expect(entries[0].privateBody).toContain("Missing");
            expect(tracker.counts()).toEqual([2]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("keeps findings when the source identity is absent or mismatched", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-unverified-owner-"));
        const file = path.join(root, "a.md");
        fs.writeFileSync(
            file,
            `---\ntype: skill\nshortcode: clmb\nname:\n  full: Climbing\n---\n\n[[skill-missing|Missing]]\n`,
        );
        try {
            const records: any[] = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const source: any = records.find(
                (record) => record.type === "skill" && !record.documents,
            );
            const mismatched = {
                ...source,
                address: { ...source.address, canonical: "sohl-sohl-skill-other" },
            };
            const index: any = buildContentLinkIndex(
                root,
                { resolveOrNull: () => null },
                { records: [mismatched] },
            );
            expect(index.sourceAddresses.has(file)).toBe(false);
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
                entries: [
                    { rule: "link.unresolved", address: "sohl-sohl-skill-clmb", reason: "Known" },
                ],
                contentPackage: "sohl",
            });
            const pass: any = new SkillPass({
                contentBase: root,
                dest: root,
                skipDirectories: [],
                exceptionTracker: tracker,
            } as any);
            pass.corpus = {};
            pass.linkIndex = index;
            pass.currentNote = { absPath: file, bodyLine: 7, bodyColumn: 1 };
            pass.eventNotes = () => [];
            pass.errorCount = 0;
            const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
            try {
                expect(() =>
                    pass.convertBody(
                        { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                        "[[skill-missing|Missing]]",
                    ),
                ).not.toThrow();
                expect(pass.errorCount).toBe(0);
                expect(warnings.mock.calls.map(String).join("\n")).toContain("link.unresolved");
                expect(tracker.counts()).toEqual([0]);
            } finally {
                warnings.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});
