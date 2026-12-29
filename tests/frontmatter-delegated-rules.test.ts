/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import {
    documentationMetadataProblems,
    readDocumentationCommands,
} from "../engine/documentation-commands.mjs";
import { checkSystemItemKeys } from "../engine/item-entries.mjs";
import { FRONTMATTER_DELEGATED_DIAGNOSTIC_RULES } from "../engine/rules-frontmatter-delegated.mjs";

it("assigns independent identities to documentation metadata conditions", () => {
    const findings = documentationMetadataProblems({
        texinfo: { parent: null, before: 1, after: 2 },
        commands: [{ name: "ok", script: "", file: "../escape" }],
    });
    expect(findings.map((finding) => finding.rule)).toEqual([
        "frontmatter.texinfo-before",
        "frontmatter.texinfo-after",
        "frontmatter.command-source",
        "frontmatter.command-script",
        "frontmatter.command-file",
    ]);
    const known = new Set(FRONTMATTER_DELEGATED_DIAGNOSTIC_RULES.map(({ code }) => code));
    expect(findings.every(({ rule }) => known.has(rule))).toBe(true);
    expect(known.size).toBe(FRONTMATTER_DELEGATED_DIAGNOSTIC_RULES.length);
});

it("keeps metadata rules in the documentation reader's located findings", () => {
    const { findings } = readDocumentationCommands({
        source: "---\ncommands: not-a-list\n---\n",
        file: "doc.md",
        packageJson: {},
        exists: () => false,
    });
    expect(findings).toMatchObject([
        {
            file: "doc.md",
            line: 2,
            rule: "frontmatter.commands-list",
            message: "commands must be a list",
        },
    ]);
});

it("identifies duplicate system keys without changing their location or message", () => {
    const note = {
        file: "note.md",
        raw: "---\nsohl:\n  items:\n    - key: sword\n    - key: sword\n---\n",
        fm: { sohl: { items: [{ key: "sword" }, { key: "sword" }] } },
    };
    const findings = checkSystemItemKeys(note, "sohl");
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
        file: "note.md",
        line: 5,
        rule: "frontmatter.system-item-key-duplicate",
    });
    expect(findings[0].message).toContain("already the key");
});
