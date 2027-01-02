/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import { subprocessTimeout } from "./subprocess-timeout.js";
import {
    migratePlayerBlocksSource,
    planHandoutFolds,
    applyHandoutFolds,
} from "../engine/player-blocks-migrate.mjs";

const note = (body: string) => `---\ntype: scenario\nsubType: adventure\n---\n\n${body}`;

it("converts explicitly cued prose and reaches a fixed point", () => {
    const input = note("Read or paraphrase:\n\n> A stone door opens.\n");
    const result = migratePlayerBlocksSource(input);
    expect(result.text).toContain("::: {.readaloud}\nA stone door opens.\n:::");
    expect(result.review).toEqual([]);
    expect(migratePlayerBlocksSource(result.text).text).toBe(result.text);
});

it("lists uncued quotations and leaves letters, alerts, code and spoiler blocks alone", () => {
    const input = note(
        "Read aloud:\n\n> Dear friend,\n> Come home.\n\n> Uncertain quotation.\n\n> [!NOTE]\n> A note.\n\n```md\n> Example.\n```\n\n:::secret\n> Hidden.\n\n:::\n",
    );
    const result = migratePlayerBlocksSource(input);
    expect(result.text).toContain("> Uncertain quotation.");
    const optedIn = migratePlayerBlocksSource(note("> Uncertain quotation.\n\n> Dear friend,\n"), {
        includeUncued: true,
    });
    expect(optedIn.text).toContain("::: {.readaloud}\nUncertain quotation.");
    expect(optedIn.text).toContain("> Dear friend,");
    expect(result.text).toContain("> Dear friend,");
    expect(result.review).toHaveLength(2);
});

it("leaves other note types unchanged", () => {
    const input = "---\ntype: lore\n---\n\nRead aloud:\n\n> Words.\n";
    expect(migratePlayerBlocksSource(input).text).toBe(input);
});

it(
    "checks without writing and writes a review list when migrating",
    async () => {
        const fs = await import("node:fs");
        const os = await import("node:os");
        const path = await import("node:path");
        const { spawnSync } = await import("node:child_process");
        const { fileURLToPath } = await import("node:url");
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "player-blocks-migrate-"));
        const file = path.join(root, "adventure.md");
        const review = path.join(root, "review.json");
        const cli = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
        const input = note("Read aloud:\n\n> A door opens.\n\n> Uncertain words.\n");
        try {
            fs.writeFileSync(file, input);
            const checked = spawnSync(
                process.execPath,
                [
                    cli,
                    "content",
                    "migrate",
                    "player-blocks",
                    file,
                    "--check",
                    "--review-list",
                    review,
                ],
                { encoding: "utf8" },
            );
            expect(checked.status, checked.stderr).toBe(0);
            expect(fs.readFileSync(file, "utf8")).toBe(input);
            expect(fs.existsSync(review)).toBe(false);
            const migrated = spawnSync(
                process.execPath,
                [cli, "content", "migrate", "player-blocks", file, "--review-list", review],
                { encoding: "utf8" },
            );
            expect(migrated.status, migrated.stderr).toBe(0);
            expect(fs.readFileSync(file, "utf8")).toContain("::: {.readaloud}");
            expect(JSON.parse(fs.readFileSync(review, "utf8"))).toHaveLength(1);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    },
    subprocessTimeout(2),
);

it("lists standalone handouts for ownership and reference review without changing them", () => {
    const raw =
        "---\ntype: lore\nsubType: handout\nshortcode: letter\nname: {full: Letter}\n---\n\nDear friend.\n";
    const result = migratePlayerBlocksSource(raw);
    expect(result.text).toBe(raw);
    expect(result.review).toMatchObject([
        { reason: "standalone handout requires ownership and reference review" },
    ]);
});

it("plans and applies a proved single-owner fold while leaving ambiguous notes alone", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "handout-fold-"));
    const adventure = path.join(root, "adventure.md");
    const handout = path.join(root, "handout.md");
    try {
        fs.writeFileSync(adventure, note("## Handouts\n\n[[lore-xyzzy|The note]]\n"));
        fs.writeFileSync(
            handout,
            "---\ntype: lore\nsubType: handout\nshortcode: xyzzy\nname: {full: A note}\ntags: [printable]\ndata: {packFolder: handouts}\n---\n\nA message.\n",
        );
        const planned = planHandoutFolds(root);
        expect(planned.plans).toHaveLength(1);
        expect(fs.existsSync(handout)).toBe(true);
        applyHandoutFolds(planned.plans);
        const output = fs.readFileSync(adventure, "utf8");
        expect(output).toContain('::: {.handout #xyzzy title="A note"}');
        expect(output).toContain("[[#xyzzy|The note]]");
        expect(output).toContain("A message.");
        expect(fs.existsSync(handout)).toBe(false);
        expect(fs.readdirSync(root).filter((name) => name.endsWith(".stage"))).toEqual([]);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("leaves a handout with multiple owners for review", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "handout-shared-"));
    try {
        fs.writeFileSync(path.join(root, "one.md"), note("## Handouts\n\n[[lore-xyzzy|First]]\n"));
        fs.writeFileSync(path.join(root, "two.md"), note("## Handouts\n\n[[lore-xyzzy|Second]]\n"));
        fs.writeFileSync(
            path.join(root, "handout.md"),
            "---\ntype: lore\nsubType: handout\nshortcode: xyzzy\nname: {full: Note}\n---\n\nA message.\n",
        );
        const planned = planHandoutFolds(root);
        expect(planned.plans).toEqual([]);
        expect(planned.review).toHaveLength(1);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("rejects a stale fold before changing either source", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "handout-stale-"));
    const owner = path.join(root, "owner.md");
    const handout = path.join(root, "handout.md");
    try {
        fs.writeFileSync(owner, note("## Handouts\n\n[[lore-xyzzy|A note]]\n"));
        fs.writeFileSync(
            handout,
            "---\ntype: lore\nsubType: handout\nshortcode: xyzzy\nname: {full: A note}\n---\n\nMessage.\n",
        );
        const plan = planHandoutFolds(root);
        expect(plan.plans).toHaveLength(1);
        fs.appendFileSync(handout, "Changed.\n");
        const before = fs.readFileSync(owner, "utf8");
        expect(() => applyHandoutFolds(plan.plans)).toThrow(/changed after planning/);
        expect(fs.readFileSync(owner, "utf8")).toBe(before);
        expect(fs.existsSync(handout)).toBe(true);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("folds multiple handouts with lore and reward edits in one owner replacement", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "handout-multiple-"));
    const owner = path.join(root, "owner.md");
    try {
        fs.writeFileSync(
            owner,
            `---
type: scenario
subType: adventure
data:
  lore: [xyzfirst, xyzsecond, other]
  scenes:
    - rewards:
        - {ref: lore-xyzfirst, text: ""}
        - {ref: lore-xyzsecond, text: Existing}
---
## Handouts

[[lore-xyzfirst|First]] and [[lore-xyzsecond\\|Second]].
`,
        );
        fs.writeFileSync(
            path.join(root, "first.md"),
            `---
type: lore
subType: handout
shortcode: xyzfirst
name: {full: First}
description: A description.
---

First message.
`,
        );
        fs.writeFileSync(
            path.join(root, "second.md"),
            `---
type: lore
subType: handout
shortcode: xyzsecond
name: {full: Second}
---

Second message.
`,
        );
        const result = planHandoutFolds(root);
        expect(result.review).toEqual([]);
        expect(result.plans).toHaveLength(1);
        expect(result.plans[0].handouts).toHaveLength(2);
        applyHandoutFolds(result.plans);
        const output = fs.readFileSync(owner, "utf8");
        expect(output).toContain('ref: "#xyzfirst"');
        expect(output).toContain('ref: "#xyzsecond"');
        expect(output).toContain("A description.");
        expect(output).toContain("Existing");
        expect(output).toContain("[[#xyzfirst|First]]");
        expect(output).toContain("[[#xyzsecond\\|Second]]");
        expect(output).toContain("other");
        expect(fs.existsSync(path.join(root, "first.md"))).toBe(false);
        expect(fs.existsSync(path.join(root, "second.md"))).toBe(false);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("lists a handout when an unsupported reference remains", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "handout-unsupported-"));
    try {
        fs.writeFileSync(
            path.join(root, "owner.md"),
            note("## Handouts\n\n[[lore-xyzzy|Note]] and `lore-xyzzy`\n"),
        );
        fs.writeFileSync(
            path.join(root, "handout.md"),
            "---\ntype: lore\nsubType: handout\nshortcode: xyzzy\nname: {full: Note}\n---\n\nMessage.\n",
        );
        const result = planHandoutFolds(root);
        expect(result.plans).toEqual([]);
        expect(result.review[0].reason).toMatch(/references/);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("leaves list-contained quotes in place", () => {
    const input = note("- Read aloud:\n\n  > A door opens.\n");
    expect(migratePlayerBlocksSource(input).text).toBe(input);
});

it("rejects a review-list alias before changing the input", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { spawnSync } = await import("node:child_process");
    const { fileURLToPath } = await import("node:url");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-alias-"));
    try {
        const input = path.join(root, "adventure.md");
        const alias = path.join(root, "alias.json");
        const original = note("Read aloud:\n\n> Words.\n");
        fs.writeFileSync(input, original);
        fs.symlinkSync(input, alias);
        const cli = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
        const result = spawnSync(
            process.execPath,
            [cli, "content", "migrate", "player-blocks", input, "--review-list", alias],
            { encoding: "utf8" },
        );
        expect(result.status).not.toBe(0);
        expect(fs.readFileSync(input, "utf8")).toBe(original);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("rejects implicit heading collisions and creates a missing Handouts section", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "handout-heading-"));
    const owner = path.join(root, "owner.md");
    try {
        fs.writeFileSync(
            path.join(root, "handout.md"),
            "---\ntype: lore\nsubType: handout\nshortcode: xyzzy\nname: {full: Note}\n---\n\nMessage.\n",
        );
        fs.writeFileSync(owner, note("## Xyzzy\n\n[[lore-xyzzy|Note]]\n"));
        expect(planHandoutFolds(root).plans).toEqual([]);
        fs.writeFileSync(owner, note("## Introduction\n\n[[lore-xyzzy|Note]]\n"));
        const result = planHandoutFolds(root);
        expect(result.plans).toHaveLength(1);
        expect(result.plans[0].after).toContain("## Handouts");
        expect(result.plans[0].after).toContain('::: {.handout #xyzzy title="Note"}');
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
