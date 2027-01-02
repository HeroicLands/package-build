/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * `content migrate spoiler` rewrites each `secret` spelling of a spoiler mark
 * at a position an engine reader reports, leaves prose, code, titles, ids,
 * shortcodes and paths alone, runs to a fixed point, and proves each
 * rewrite. The `gm` tag and SQL are never rewritten.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import {
    migrateSpoilerFiles,
    migrateSpoilerSource,
    proveSpoilerMigration,
} from "../engine/spoiler-migrate.mjs";
import { formatNoteFrontmatter } from "../engine/note-format.mjs";
import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** The rule each problem the rewrite cannot place carries. */
const UNPLACED = "migrate.spoiler-unplaced";

const note = (front: string, body: string) => `---\n${front}\n---\n${body}`;
const nearWidthNote = () => {
    const flow = (ref: string) => `data: {government: {ref: ${ref}, secret: true}}`;
    const line = flow("x".repeat(99 - flow("").length));
    return { line, source: note(`shortcode: example\ntype: place\n${line}`, "\nBody.\n") };
};

/** The source after the rewrite, with the edits and problems it reported. */
function migrate(source: string) {
    const result = migrateSpoilerSource(source);
    return { ...result, kinds: result.edits.map((edit) => edit.kind) };
}

describe("the mark rewrites", () => {
    it("rewrites a bare and a titled block opener", () => {
        const source = note(
            "type: place",
            ':::secret\nBare.\n:::\n\n:::secret {title="A secret door"}\nTitled.\n:::\n',
        );
        const { text, kinds } = migrate(source);
        expect(text).toBe(
            note(
                "type: place",
                ':::spoiler\nBare.\n:::\n\n:::spoiler {title="A secret door"}\nTitled.\n:::\n',
            ),
        );
        expect(kinds).toEqual(["block", "block"]);
    });

    it("rewrites a block nested in a div and a div's class", () => {
        const source = "::: {.note}\n:::secret\nInside.\n:::\n:::\n\n::: {.secret}\nDiv.\n:::\n";
        const { text, kinds } = migrate(source);
        expect(text).toBe(
            "::: {.note}\n:::spoiler\nInside.\n:::\n:::\n\n::: {.spoiler}\nDiv.\n:::\n",
        );
        expect(kinds.sort()).toEqual(["block", "block-class"]);
    });

    it("rewrites a heading's class and keeps an id that holds the word", () => {
        const { text, kinds } = migrate("## The Harbor {#harbor-secret .secret}\n\nText.\n");
        expect(text).toBe("## The Harbor {#harbor-secret .spoiler}\n\nText.\n");
        expect(kinds).toEqual(["heading-class"]);
    });

    it("rewrites a span's class beside another class", () => {
        const { text, kinds } = migrate("The [old king]{.name .secret} sleeps.\n");
        expect(text).toBe("The [old king]{.name .spoiler} sleeps.\n");
        expect(kinds).toEqual(["span-class"]);
    });

    it("rewrites a wikilink's class", () => {
        const { text, kinds } = migrate("See [[example-note-place-harbor|the harbor]]{.secret}.\n");
        expect(text).toBe("See [[example-note-place-harbor|the harbor]]{.spoiler}.\n");
        expect(kinds).toEqual(["link-class"]);
    });

    it("rewrites a flag key at a flag position, bare and quoted", () => {
        const source = note(
            [
                "type: place",
                "data:",
                "  government: {ref: example-note-place-x, secret: true}",
                "  homes:",
                "    - ref: example-note-place-y",
                '      "secret": true',
            ].join("\n"),
            "Body.\n",
        );
        const { text, kinds } = migrate(source);
        expect(text).toContain("government: {ref: example-note-place-x, spoiler: true}");
        expect(text).toContain('"spoiler": true');
        expect(kinds).toEqual(["flag", "flag"]);
    });

    it("keeps a `secret` key outside the flag positions", () => {
        const source = note("type: place\ndata:\n  notes:\n    secret: true", "Body.\n");
        expect(migrate(source).edits).toEqual([]);
    });
});

describe("the traps", () => {
    it("leaves prose, titles and quoted values alone", () => {
        const source =
            "The secret is kept. A GM knows it.\n\n" +
            ':::secret {title="The secret: gm only" data-x="a .secret b"}\nText.\n:::\n';
        const { text } = migrate(source);
        expect(text).toBe(
            "The secret is kept. A GM knows it.\n\n" +
                ':::spoiler {title="The secret: gm only" data-x="a .secret b"}\nText.\n:::\n',
        );
    });

    it("leaves a block opener inside a fenced code example", () => {
        const source = "```markdown\n:::secret\nExample.\n:::\n```\n\n~~~\n# X {.secret}\n~~~\n";
        expect(migrate(source).text).toBe(source);
    });

    it("leaves inline code, shortcodes and paths that hold gm or secret", () => {
        const source =
            "Write `:::secret` and `{.secret}`. {{< harbor-gm >}} " +
            "![map](assets/gm/secret-map.webp)\n";
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([]);
    });

    it("leaves the gm tag and SQL, and reports neither", () => {
        const source = note(
            "type: place\ntags: [place, gm]",
            "```sql\nSELECT name FROM notes WHERE NOT list_contains(coalesce(n.tags, []), 'gm')\n" +
                "AND role = 'gm'\n```\n\n" +
                "There are {{sql \"SELECT COUNT(*) FROM notes WHERE list_contains(tags, 'gm')\"}} of them.\n",
        );
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([]);
    });

    it("reports a secret spelling no reader places", () => {
        // An unclosed block is no block, so the block reader reports no opener.
        const { problems } = migrate("Intro.\n\n:::secret\nNever closed.\n");
        expect(problems).toEqual([
            {
                line: 3,
                column: 1,
                rule: UNPLACED,
                message: "a `secret` spelling remains that no reader placed",
            },
        ]);
    });

    it("leaves an embed's class and reports it where it stands", () => {
        const source = "See ![[example-note-place-harbor]]{.secret}.\n";
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([
            {
                line: 1,
                column: 36,
                rule: UNPLACED,
                message: "a `secret` spelling remains that no reader placed",
            },
        ]);
    });

    it("leaves the words inside front matter strings and other keys", () => {
        const source = note(
            [
                "type: place",
                "title: The secret of gm",
                'summary: "secret: true"',
                "roles: [gm, player]",
                "data:",
                "  government: {ref: example-note-place-x, note: secret gm}",
            ].join("\n"),
            "Body.\n",
        );
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([]);
    });

    it("leaves a `secret` key whose value is a map, and reports it", () => {
        const source = note(
            "type: place\ndata:\n  government:\n    ref: example-note-place-x\n    secret: {level: 2}",
            "Body.\n",
        );
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([
            expect.objectContaining({
                line: 6,
                message: "a `secret` key whose value is not a scalar is no flag, so it stays",
            }),
        ]);
    });

    it("rewrites only the class beside a title that names `.secret`", () => {
        const source =
            '::: {.secret title="Why .secret matters"}\nDiv.\n:::\n\n' +
            '[x]{title="a .secret here" .secret}\n';
        const { text, kinds } = migrate(source);
        expect(text).toBe(
            '::: {.spoiler title="Why .secret matters"}\nDiv.\n:::\n\n' +
                '[x]{title="a .secret here" .spoiler}\n',
        );
        expect(kinds.sort()).toEqual(["block-class", "span-class"]);
    });

    it("leaves a heading id that holds `secret` when there is no class", () => {
        const source = "## The Vault {#vault-secret}\n\n[x]{#old-secret}\n";
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([]);
    });

    it("reports front matter that does not parse, and changes nothing", () => {
        const source = note("tags: [gm\nx: : y", ":::secret\nA.\n:::\n");
        const result = migrate(source);
        expect(result.error).toMatch(/front matter does not parse/);
        expect(result.text).toBe(source);
    });
});

describe("line endings", () => {
    it("rewrites a note with CRLF line endings", () => {
        const source =
            "---\r\ntags: [gm]\r\ndata:\r\n  seat: {ref: example-note-place-x, secret: true}\r\n---\r\n" +
            "# H {.secret}\r\n\r\n:::secret\r\nA.\r\n:::\r\n";
        const result = migrate(source);
        expect(result.text).toBe(
            "---\r\ntags: [gm]\r\ndata:\r\n  seat: {ref: example-note-place-x, spoiler: true}\r\n---\r\n" +
                "# H {.spoiler}\r\n\r\n:::spoiler\r\nA.\r\n:::\r\n",
        );
        expect(result.kinds.sort()).toEqual(["block", "flag", "heading-class"]);
        expect(proveSpoilerMigration(source, result.text, result.edits)).toEqual([]);
    });

    it("rewrites a note with no final newline", () => {
        const source = note("type: place", "Text.\n\n:::secret\nA.\n:::");
        const result = migrate(source);
        expect(result.text).toBe(note("type: place", "Text.\n\n:::spoiler\nA.\n:::"));
        expect(proveSpoilerMigration(source, result.text, result.edits)).toEqual([]);
    });
});

describe("a note that already holds both spellings", () => {
    it("rewrites only the `secret` blocks in a mixed note", () => {
        const source = ":::spoiler\nA.\n:::\n\n:::secret\nB.\n:::\n";
        const { text, kinds } = migrate(source);
        expect(text).toBe(":::spoiler\nA.\n:::\n\n:::spoiler\nB.\n:::\n");
        expect(kinds).toEqual(["block"]);
    });

    it("reports a flag map that states both keys, and changes nothing", () => {
        const source = note(
            "type: place\ndata:\n  seat: {ref: example-note-place-x, secret: true, spoiler: true}",
            "Body.\n",
        );
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems.map((problem) => problem.message)).toEqual([
            "`data.seat` states both `secret` and `spoiler`",
        ]);
    });

    it("reports an attribute list that writes both classes, and changes nothing", () => {
        const source = "# H {.secret .spoiler}\n\n[a]{.secret .spoiler}\n";
        const result = migrate(source);
        expect(result.text).toBe(source);
        expect(result.problems).toEqual([
            {
                line: 1,
                column: 6,
                rule: UNPLACED,
                message: "a `secret` spelling remains that no reader placed",
            },
            {
                line: 3,
                column: 1,
                rule: UNPLACED,
                message: "a span's attribute list does not parse",
            },
        ]);
    });
});

describe("idempotence", () => {
    const everything = note(
        "type: place\ntags: [gm]\ndata:\n  seat: {ref: example-note-place-x, secret: true}",
        "# Title {#x .secret}\n\n:::secret\n[a]{.secret} [[b|c]]{.secret}\n:::\n\n" +
            "```sql\nSELECT 1 WHERE list_contains(tags, 'gm')\n```\n",
    );

    it("finds nothing on a second run", () => {
        const first = migrate(everything);
        expect(first.problems).toEqual([]);
        const second = migrate(first.text);
        expect(second.edits).toEqual([]);
        expect(second.problems).toEqual([]);
        expect(second.text).toBe(first.text);
    });
});

describe("the proof", () => {
    const source = note(
        "type: place\ntags: [gm]\ndata:\n  government: {ref: example-note-place-x, secret: true}",
        "## H {.secret}\n\n:::secret\nBody [x]{.secret}.\n:::\n\n" +
            "```sql\nSELECT 1 WHERE list_contains(tags, 'gm')\n```\n",
    );

    it("holds for the rewrite", () => {
        const { text, edits } = migrate(source);
        expect(proveSpoilerMigration(source, text, edits)).toEqual([]);
    });

    it("fails when the text changes outside the reported edits", () => {
        const { text, edits } = migrate(source);
        const tampered = text.replace("Body", "Bodx");
        expect(proveSpoilerMigration(source, tampered, edits)).toEqual([
            expect.stringMatching(/differs/),
        ]);
    });

    it("fails when an edit is not reported", () => {
        const { text, edits } = migrate(source);
        expect(
            proveSpoilerMigration(
                source,
                text,
                edits.filter((edit) => edit.kind !== "flag"),
            ).length,
        ).toBeGreaterThan(0);
    });

    it("fails when an edit lands in SQL", () => {
        const before = "```sql\nSELECT 'secret' AS word\n```\n";
        const at = before.indexOf("secret");
        const edits = [{ kind: "block", start: at, end: at + 6, from: "secret", to: "spoiler" }];
        const after = before.slice(0, at) + "spoiler" + before.slice(at + 6);
        expect(proveSpoilerMigration(before, after, edits)).toEqual([
            "the SQL reads differently after the rewrite",
            "the engine counts 0 fewer `secret` spellings, not 1",
        ]);
    });

    it("fails when a substitution changes what a reader parses", () => {
        const before = "[[a|b]]{.secret}\n";
        const after = "[[a|b]]{.spoilex}\n";
        const edits = [{ kind: "link-class", start: 9, end: 15, from: "secret", to: "spoilex" }];
        expect(proveSpoilerMigration(before, after, edits)).toContain(
            "an edit substitutes `spoilex` for `secret`",
        );
    });
});

describe("migrateSpoilerFiles", () => {
    let root: string;
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it("reports a flow map that crosses the formatting width in check and write modes", () => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
        const file = path.join(root, "near-width.md");
        const { line, source } = nearWidthNote();
        expect(line).toHaveLength(99);
        expect(formatNoteFrontmatter(source)).toBe(source);
        fs.writeFileSync(file, source);
        const check = migrateSpoilerFiles([file], { check: true });
        expect(check.findings).toMatchObject([
            { file, severity: "warning", rule: "migrate.spoiler-format" },
        ]);
        expect(fs.readFileSync(file, "utf8")).toBe(source);
        const written = migrateSpoilerFiles([file]);
        expect(written.findings).toMatchObject([
            { file, severity: "warning", rule: "migrate.spoiler-format" },
        ]);
        expect(fs.readFileSync(file, "utf8")).toBe(source.replace("secret: true", "spoiler: true"));
        expect(migrateSpoilerFiles([file]).changed).toEqual([]);
    });

    it("counts without writing under --check, then writes", () => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
        const file = path.join(root, "notes", "a.md");
        fs.mkdirSync(path.dirname(file));
        const source = note("tags: [gm]", ":::secret\nA.\n:::\n");
        fs.writeFileSync(file, source);
        fs.writeFileSync(path.join(root, "notes", "b.txt"), ":::secret\n");

        const checked = migrateSpoilerFiles([root], { check: true });
        expect(checked.files).toBe(1);
        expect(checked.changed).toEqual([file]);
        expect(checked.counts).toEqual({
            block: 1,
            "block-class": 0,
            "heading-class": 0,
            "span-class": 0,
            "link-class": 0,
            flag: 0,
        });
        expect(fs.readFileSync(file, "utf8")).toBe(source);

        const written = migrateSpoilerFiles([root], {});
        expect(written.findings).toEqual([]);
        expect(fs.readFileSync(file, "utf8")).toBe(note("tags: [gm]", ":::spoiler\nA.\n:::\n"));
        expect(migrateSpoilerFiles([root], {}).changed).toEqual([]);
    });

    it("reports a failed proof as an error and leaves the file unwritten", () => {
        // A span inside a heading's text changes the heading text the heading
        // reader reports, so the proof refuses the rewrite.
        root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
        const file = path.join(root, "heading.md");
        const source = "## A [x]{.secret} b\n\nText.\n";
        fs.writeFileSync(file, source);
        const { findings, changed, counts } = migrateSpoilerFiles([file], {});
        expect(changed).toEqual([]);
        expect(counts["span-class"]).toBe(0);
        expect(findings).toEqual([
            {
                file,
                severity: "error",
                rule: "migrate.spoiler-proof",
                message: "the headings parse differently after the rewrite",
            },
        ]);
        expect(fs.readFileSync(file, "utf8")).toBe(source);
    });

    it("reports an unreadable note as an error and leaves it", () => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
        const file = path.join(root, "bad.md");
        fs.writeFileSync(file, note("a: [b", ":::secret\nA.\n:::\n"));
        const { findings, changed } = migrateSpoilerFiles([file], {});
        expect(changed).toEqual([]);
        expect(findings.map((finding) => finding.rule)).toEqual(["migrate.spoiler-unreadable"]);
    });
});

describe("the command", () => {
    let root: string;
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    /** Run the command on a directory. */
    const run = (...args: string[]) =>
        spawnSync(
            process.execPath,
            [path.join(ROOT, "bin/package-build.mjs"), "content", "migrate", "spoiler", ...args],
            { cwd: ROOT, encoding: "utf8" },
        );

    it(
        "reports a formatting warning in check and write modes without failing",
        () => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
            const file = path.join(root, "a.md");
            const { source } = nearWidthNote();
            fs.writeFileSync(file, source);
            for (const args of [[file, "--check"], [file]]) {
                const result = run(...args);
                expect(result.status).toBe(0);
                expect(result.stderr).toContain("[migrate.spoiler-format]");
            }
            expect(fs.readFileSync(file, "utf8")).toBe(
                source.replace("secret: true", "spoiler: true"),
            );
            expect(run(file).stderr).not.toContain("[migrate.spoiler-format]");
        },
        subprocessTimeout(3),
    );

    it(
        "reports body formatting in both check and write modes",
        () => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
            const file = path.join(root, "body.md");
            const source = note("type: lore", "#   Heading\n\n:::secret\nHidden.\n:::\n");
            fs.writeFileSync(file, source);
            expect(formatNoteFrontmatter(source)).toBe(source);
            for (const args of [[file, "--check"], [file]]) {
                const result = run(...args);
                expect(result.status).toBe(0);
                expect(result.stderr).toContain("[migrate.spoiler-format]");
            }
            expect(fs.readFileSync(file, "utf8")).toBe(source.replace(":::secret", ":::spoiler"));
        },
        subprocessTimeout(2),
    );

    it(
        "exits 0 and prints the counts when every note is proved",
        () => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
            fs.writeFileSync(path.join(root, "a.md"), note("tags: [gm]", ":::secret\nA.\n:::\n"));
            const checked = run(root, "--check");
            expect(checked.status).toBe(0);
            expect(checked.stdout + checked.stderr).toContain("Would rewrite 1 of 1 file(s).");
            expect(checked.stdout + checked.stderr).toContain(
                "Marks: block 1, block-class 0, heading-class 0, span-class 0, link-class 0, flag 0.",
            );
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "refuses a --tags option",
        () => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
            expect(run(root, "--tags").status).toBe(1);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "exits 1 when a proof fails",
        () => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-migrate-"));
            fs.writeFileSync(path.join(root, "a.md"), "## A [x]{.secret} b\n");
            const failed = run(root);
            expect(failed.status).toBe(1);
            expect(failed.stderr).toContain("[migrate.spoiler-proof]");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
