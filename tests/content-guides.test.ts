/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { lintContentCharset } from "../engine/content-charset.mjs";
import { lintContentIcons } from "../engine/content-icons.mjs";
import { lintContentHtml } from "../engine/content-html.mjs";
import { lintContentImages } from "../engine/content-images.mjs";
import { lintContentTaskLists } from "../engine/content-tasklists.mjs";

it("checks notes and data, but skips guides in both source modes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-guides-"));
    try {
        const entries = new Map([
            ["guide.md", "<b>guide</b>\n"],
            ["fence-space.md", "--- \ntype: lore\n---\n<b>guide</b>\n"],
            ["note.md", "\uFEFF\n \n---\ntype: lore\n---\n<b>note</b>\n"],
            ["data.yaml", "value: data\n"],
        ]);
        const sources = new Map<string, { raw: string }>();
        for (const [name, raw] of entries) {
            const file = path.join(root, name);
            fs.writeFileSync(file, raw);
            sources.set(file, { raw });
        }
        for (const options of [{}, { sources }]) {
            for (const lint of [lintContentIcons, lintContentImages, lintContentTaskLists])
                expect(lint(root, options).files).toBe(1);
            expect(lintContentCharset(root, options).files).toBe(2);
            const html = lintContentHtml(root, options);
            expect(html.files).toBe(1);
            expect(html.findings).toHaveLength(2);
            expect(html.findings[0].line).toBe(6);
        }
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("recognizes phonetic declarations after a BOM and blank lines", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-phonetic-"));
    try {
        const file = path.join(root, "language.md");
        const raw =
            "\uFEFF\n \n---\ntype: skill\nsubType: language\ndata:\n  sounds:\n    letters:\n      - ipa: ə\n---\nOutside ə.\n";
        fs.writeFileSync(file, raw);
        for (const options of [{}, { sources: new Map([[file, { raw }]]) }]) {
            const findings = lintContentCharset(root, options).findings.filter((finding) =>
                finding.message.includes("U+0259"),
            );
            expect(findings).toHaveLength(1);
            expect(findings[0].line).toBe(11);
        }
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
