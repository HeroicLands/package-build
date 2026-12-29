/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildIndexRecord, collectContentIndex } from "../engine/content-index.mjs";
import { lintContentTree } from "../engine/content-lint.mjs";
import { decodeIndexAddresses, decodeNoteAddresses } from "../engine/note-addresses.mjs";

describe("content index diagnostic rules", () => {
    it("identifies an authored derived field and its note", () => {
        try {
            buildIndexRecord({
                frontmatter: { type: "place", shortcode: "vale", anchors: [] },
                relPath: "vale.md",
                contentPackage: "world",
            });
            throw new Error("expected refusal");
        } catch (error: any) {
            expect(error.rule).toBe("content.derived-field");
            expect(error.address).toBe("world-note-place-vale");
        }
    });

    it("distinguishes invalid addresses from uppercase shortcodes", () => {
        for (const [value, rule] of [
            ["North", "content.address-shortcode-case"],
            ["bad address", "content.address-invalid"],
        ]) {
            try {
                decodeNoteAddresses(
                    { type: "place", data: { parents: [value] } },
                    { package: "world" },
                );
                throw new Error("expected refusal");
            } catch (error: any) {
                expect(error.rule).toBe(rule);
            }
        }
    });

    it("keeps each address rule and the source note when an index record is refused", () => {
        try {
            buildIndexRecord({
                frontmatter: {
                    type: "place",
                    shortcode: "vale",
                    data: { parents: ["North", "South"] },
                },
                relPath: "vale.md",
                contentPackage: "world",
            });
            throw new Error("expected refusal");
        } catch (error: any) {
            expect(error.findings).toHaveLength(2);
            expect(error.findings.map((finding: any) => [finding.rule, finding.address])).toEqual([
                ["content.address-shortcode-case", "world-note-place-vale"],
                ["content.address-shortcode-case", "world-note-place-vale"],
            ]);
        }
    });

    it("preserves each refused address and note through index collection", () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "index-rules-"));
        try {
            fs.writeFileSync(
                path.join(dir, "vale.md"),
                "---\ntype: place\nshortcode: vale\nname: {full: Vale}\ndata:\n  parents: [North, South]\n---\nA vale.\n",
            );
            const problems: any[] = [];
            collectContentIndex(dir, { contentPackage: "world", skipDirectories: [], problems });
            expect(problems.map(({ rule, address }) => ({ rule, address }))).toEqual([
                { rule: "content.address-shortcode-case", address: "world-note-place-vale" },
                { rule: "content.address-shortcode-case", address: "world-note-place-vale" },
            ]);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it("does not attribute an invalid shortcode to a different note or relabel a parent error", () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "invalid-index-rules-"));
        try {
            fs.writeFileSync(
                path.join(dir, "vale.md"),
                "---\ntype: place\nshortcode: Vale\nname: {full: Vale}\ndata:\n  parents: [bad address]\n---\nA vale.\n",
            );
            const problems: any[] = [];
            collectContentIndex(dir, { contentPackage: "world", skipDirectories: [], problems });
            expect(problems.map(({ rule, address }) => ({ rule, address }))).toEqual([
                { rule: "content.note-shortcode", address: undefined },
                { rule: "content.address-invalid", address: undefined },
            ]);
            expect(problems[0].message).toContain('shortcode "Vale"');
            expect(problems[0].identity).toEqual({ type: "place", shortcode: "Vale" });
            expect(problems[1].message).toContain("bad address");
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it("retains malformed note identity without reporting its derived address twice", () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "invalid-identity-"));
        try {
            fs.writeFileSync(
                path.join(dir, "bad.md"),
                "---\ntype: place\nshortcode: notalphanumeric!\nname: {full: Bad}\n---\nA place.\n",
            );
            const problems: any[] = [];
            collectContentIndex(dir, { contentPackage: "world", skipDirectories: [], problems });
            expect(problems).toHaveLength(1);
            expect(problems[0]).toMatchObject({
                rule: "content.note-shortcode",
                identity: { type: "place", shortcode: "notalphanumeric!" },
            });
            const lintProblems: any[] = [];
            const lint = lintContentTree(dir, { skipDirectories: [], problems: lintProblems });
            expect(lint.notes).toBe(1);
            expect(lint.findings.some((finding: any) => /alphanumeric/.test(finding.message))).toBe(
                true,
            );
            expect(lintProblems).toEqual([]);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it("identifies an unreadable dependency record without claiming a local note", () => {
        try {
            decodeIndexAddresses(
                { type: "place", shortcode: "vale", documentation: "place-vale" },
                { package: "world" },
                { package: "other", file: "cache/index.jsonl", line: 3 },
            );
            throw new Error("expected refusal");
        } catch (error: any) {
            expect(error.rule).toBe("content.dependency-index-record");
            expect(error.address).toBeUndefined();
            expect(error.message).toContain("[content.dependency-index-record]");
        }
    });
});
