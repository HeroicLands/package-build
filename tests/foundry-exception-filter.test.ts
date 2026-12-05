/* SPDX-License-Identifier: GPL-3.0-or-later */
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
            source("clmb", "Climbing", "[[skill-missing|Missing]]"),
        );
        fs.writeFileSync(
            path.join(content, "b.md"),
            source("jmp", "Jumping", "[[skill-missing|Missing]] and [[NoLabel]]"),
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
                expect(pass.compiledCount).toBe(1);
                expect(pass.errorCount).toBe(2);
                expect(tracker.counts()).toEqual([1]);
                const entries = fs
                    .readdirSync(dest)
                    .map((name) => JSON.parse(fs.readFileSync(path.join(dest, name), "utf8")));
                expect(entries).toHaveLength(1);
                expect(entries[0].name).toBe("Climbing");
                expect(entries[0].body).toContain("Missing");
                expect(entries[0].body).toContain('class="sohl-unresolved-link"');
                expect(entries[0].body).not.toContain("[[skill-missing");
                expect(errors.mock.calls.map((call) => String(call[0])).join("\n")).toContain(
                    "link.unlabelled",
                );
            } finally {
                errors.mockRestore();
            }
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
            const errors = vi.spyOn(console, "error").mockImplementation(() => {});
            try {
                expect(() =>
                    pass.convertBody(
                        { type: "skill", id: "aaaaaaaaaaaaaaa1", name: { full: "Climbing" } },
                        "[[skill-missing|Missing]]",
                    ),
                ).toThrow();
                expect(pass.errorCount).toBe(1);
                expect(tracker.counts()).toEqual([0]);
            } finally {
                errors.mockRestore();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});
