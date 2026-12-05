/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { isValidShortcode, lintContentTree } from "../engine/content-lint.mjs";
import { collectContentIndex, indexRecordsFor } from "../engine/content-index.mjs";

/** A throwaway content tree, described as `{ relPath: contents }`. */
function tree(files: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-lint-"));
    for (const [rel, body] of Object.entries(files)) {
        const abs = path.join(root, ...rel.split("/"));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, body, "utf8");
    }
    return root;
}

/** A well-formed note, with any field overridden. */
function note({
    type = "affliction",
    shortcode = "aconite",
    name = "Aconite",
}: Partial<{
    type: string;
    shortcode: string | null;
    name: string;
}> = {}): string {
    return [
        "---",
        `name:`,
        `  full: ${name}`,
        `type: ${type}`,
        ...(shortcode == null ? [] : [`shortcode: ${shortcode}`]),
        "---",
        "",
        "Body prose.",
        "",
    ].join("\n");
}

/**
 * The package homepage: an ordinary addressed note, conventionally
 * `homepage-root`.
 */
function homepage(title = "Hârn Adventures", shortcode = "root"): string {
    return [
        "---",
        "type: homepage",
        `shortcode: ${shortcode}`,
        `title: ${title}`,
        "---",
        "",
        "Prose.",
        "",
    ].join("\n");
}

/** Lint a tree, skipping nothing, and return its findings. */
const lint = (files: Record<string, string>) =>
    lintContentTree(tree(files), { skipDirectories: [] });

describe("isValidShortcode", () => {
    it("accepts lowercase ASCII alphanumerics", () => {
        expect(isValidShortcode("aconite")).toBe(true);
        expect(isValidShortcode("bcfl")).toBe(true);
        expect(isValidShortcode("weapon2")).toBe(true);
    });

    it("rejects a capital", () => {
        // `Dgr` beside `dgr` is a distinction nobody can say out loud, and the
        // two collapsed silently onto one address, one `_id` and one URL.
        expect(isValidShortcode("BCFl")).toBe(false);
        expect(isValidShortcode("Dgr")).toBe(false);
    });

    // The separator in a `type-shortcode` address must be the only hyphen, so
    // punctuation is what the rule is really about.
    it("rejects punctuation, spaces and emptiness", () => {
        expect(isValidShortcode("self-pro")).toBe(false);
        expect(isValidShortcode("B&CFl")).toBe(false);
        expect(isValidShortcode("two words")).toBe(false);
        expect(isValidShortcode("")).toBe(false);
        expect(isValidShortcode(undefined)).toBe(false);
    });
});

describe("lintContentTree", () => {
    it("identifies each duplicate by its actual canonical note address", () => {
        const root = tree({ "A.md": note(), "B.md": note({ name: "Other" }) });
        const records = collectContentIndex(root, { contentPackage: "world", skipDirectories: [] });
        const result = lintContentTree(root, { records, contentPackage: "world" });
        const duplicates = result.findings.filter(
            (finding: any) => finding.rule === "content.duplicate-address",
        );
        expect(duplicates).toHaveLength(2);
        expect(duplicates.map((finding: any) => finding.address)).toEqual([
            "world-sohl-affliction-aconite",
            "world-sohl-affliction-aconite",
        ]);
    });

    it("codes a malformed shortcode without assigning an invented address", () => {
        const root = tree({ "A.md": note({ shortcode: "Aconite" }) });
        const problems: any[] = [];
        const result = lintContentTree(root, { skipDirectories: [], problems });
        const finding: any = result.findings.find((entry) =>
            entry.message.includes("alphanumeric"),
        );
        expect(finding.rule).toBe("content.note-shortcode");
        expect(finding.address).toBeUndefined();
    });

    it("codes unsupported content types and addresses a valid note", () => {
        const root = tree({ "A.md": note() });
        const records = collectContentIndex(root, { contentPackage: "world", skipDirectories: [] });
        const result = lintContentTree(root, {
            records,
            contentPackage: "world",
            config: { packageKind: "documentation" },
        });
        const finding: any = result.findings.find((entry) =>
            entry.message.includes("compiles to a Foundry document"),
        );
        expect(finding).toMatchObject({
            rule: "content.package-type",
            address: "world-sohl-affliction-aconite",
        });
    });

    it("marks a missing content tree without inventing a note address", () => {
        const result = lintContentTree(tree({}), { skipDirectories: [] });
        expect(result.findings[0]).toMatchObject({ rule: "content.empty-tree" });
        expect((result.findings[0] as any).address).toBeUndefined();
    });
    it("reports nothing for a clean tree, and says what it inspected", () => {
        const r = lintContentTree(
            tree({
                "homepage.md": homepage(),
                "Afflictions/Aconite.md": note(),
                "Afflictions/Belladonna.md": note({
                    shortcode: "bella",
                    name: "Belladonna",
                }),
            }),
            { skipDirectories: [] },
        );
        expect(r.findings).toEqual([]);
        // Three notes, three keys: the homepage is addressed like any other
        // note, at `homepage-root`.
        expect(r.notes).toBe(3);
        expect(r.keys).toBe(3);
    });

    it("ignores files with no frontmatter type", () => {
        const r = lint({
            "homepage.md": homepage(),
            "Afflictions/Aconite.md": note(),
            "README.md": "# Just a readme\n",
            "CLAUDE.md": "---\nfoo: bar\n---\n\nScaffolding.\n",
        });
        expect(r.findings).toEqual([]);
        expect(r.notes).toBe(2);
    });

    it("reports a malformed shortcode at its own line", () => {
        const r = lint({
            "Afflictions/Aconite.md": note({ shortcode: "self-pro" }),
        });
        const shape = r.findings.filter((f) => f.message.includes("alphanumeric"));
        expect(shape).toHaveLength(1);
        expect(shape[0].file).toContain("Aconite.md");
        expect(shape[0].line).toBe(5);
    });

    // Each note is a place an author has to go and edit, so both are named.
    it("reports a duplicate address once per offending note", () => {
        const r = lint({
            "A/One.md": note(),
            "B/Two.md": note({ name: "Aconite Copy" }),
        });
        const dupes = r.findings.filter((f) => f.message.includes("duplicate address"));
        expect(dupes).toHaveLength(2);
        expect(dupes[0].message).toContain("affliction:aconite");
        // Each finding names the *other* file, so neither is a dead end.
        expect(dupes[0].message).toContain("Two.md");
        expect(dupes[1].message).toContain("One.md");
    });

    // A note may declare `pack:`, so two same-address notes can be
    // routed to different packs — which does not make them distinct, because a
    // document is addressed across every pack of its document type.
    it("still reports a duplicate when the two notes route to different packs", () => {
        const withPack = (pack: string, name: string) =>
            note({ name }).replace("type: affliction", `pack: ${pack}\ntype: affliction`);
        const r = lint({
            "A/One.md": withPack("items", "One"),
            "B/Two.md": withPack("relics", "Two"),
        });
        expect(r.findings.filter((f) => f.message.includes("duplicate address"))).toHaveLength(2);
    });

    // The rule requiring every note to repeat its own `type-shortcode` in
    // `aliases:` is retired, and so is the field. A note carrying
    // neither is correct, and this lint says nothing about it either way.
    it("does not require a note to repeat its own address", () => {
        expect(
            lint({
                "homepage.md": homepage(),
                "Afflictions/Aconite.md": note(),
            }).findings,
        ).toEqual([]);
    });

    // "Every one of nothing is unique" is a vacuous pass, and it is what a tree
    // that failed to check out produces — the one state the lint most needs to
    // catch.
    it("fails an empty tree rather than passing it vacuously", () => {
        const r = lint({});
        expect(r.findings).toHaveLength(1);
        expect(r.findings[0].message).toContain("vacuous");
        expect(r.keys).toBe(0);
        expect(r.notes).toBe(0);
    });

    it("fails a tree of untyped scaffolding for the same reason", () => {
        const r = lint({ "README.md": "# Nothing addressable\n" });
        expect(r.findings).toHaveLength(1);
        expect(r.findings[0].message).toContain("vacuous");
        expect(r.notes).toBe(0);
    });

    // Not a tree at all: the path names nothing, which is what a mistyped root
    // or a missing checkout looks like from here.
    it("fails a path that is not a content tree", () => {
        const r = lintContentTree(path.join(tree({}), "does", "not", "exist"), {
            skipDirectories: [],
        });
        expect(r.findings).toHaveLength(1);
        expect(r.findings[0].message).toContain("vacuous");
        expect(r.notes).toBe(0);
    });

    // A tree holding only the homepage is populated, so the vacuous guard
    // does not fire.
    it("passes a tree whose only note is the package homepage", () => {
        const r = lint({ "homepage.md": homepage() });
        expect(r.findings).toEqual([]);
        expect(r.notes).toBe(1);
        expect(r.keys).toBe(1);
    });

    // Two homepages are two front pages whichever shortcodes they carry, and
    // the cardinality rule is what says so — the address rule catches only the
    // pair that also collide.
    it("reports two homepages sharing one address under both rules", () => {
        const r = lint({
            "homepage.md": homepage(),
            "Landing.md": homepage("Second"),
        });
        expect(r.findings.filter((f) => f.message.includes("duplicate address"))).toHaveLength(2);
        expect(
            r.findings.filter((f) => f.message.includes("duplicate `type: homepage`")),
        ).toHaveLength(2);
    });

    it("still lints a homepage alongside keyed notes", () => {
        const r = lint({
            "homepage.md": homepage(),
            "Afflictions/Aconite.md": note(),
            "Afflictions/Belladonna.md": note({
                shortcode: "bella",
                name: "Belladonna",
            }),
        });
        expect(r.findings).toEqual([]);
        expect(r.notes).toBe(3);
        expect(r.keys).toBe(3);

        // The keyed notes are still held to both rules with a homepage present.
        const dupes = lint({
            "homepage.md": homepage(),
            "A/One.md": note(),
            "B/Two.md": note({ name: "Aconite Copy" }),
        });
        expect(dupes.findings.filter((f) => f.message.includes("duplicate address"))).toHaveLength(
            2,
        );
    });

    it("honours the skip list", () => {
        const r = lintContentTree(
            tree({
                "homepage.md": homepage(),
                "Afflictions/Aconite.md": note(),
                "Templates/Affliction.md": note({
                    shortcode: "aconite",
                    name: "Template",
                }),
            }),
            { skipDirectories: ["Templates"] },
        );
        // Without the skip, the template would duplicate the real note.
        expect(r.findings).toEqual([]);
        expect(r.notes).toBe(2);
    });
});

describe("the address lint is read from the content index", () => {
    it("lints the records it is handed, not the tree", () => {
        const root = tree({
            "A.md": note({ shortcode: "dup" }),
            "B.md": note({ shortcode: "dup" }),
        });
        // Both notes present, the duplicate address is reported …
        const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
        expect(lintContentTree(root, { records }).notes).toBe(2);

        // … and withheld from the records, the second note is not linted at
        // all, so the pair no longer collides.
        const partial = records.filter((r: any) => r.file.path !== "B.md");
        const scoped = lintContentTree(root, { records: partial });
        expect(scoped.notes).toBe(1);
        expect(scoped.findings.filter((f: any) => /more than one note/i.test(f.message))).toEqual(
            [],
        );
    });

    it("reports a note the index cannot record, and lints the rest", () => {
        const root = tree({
            "Good.md": note({ shortcode: "notalphanumeric!" }),
            "Legacy.md": note({ shortcode: "leg" }).replace("---\n\n", "package: sohl\n---\n\n"),
        });
        const problems: any[] = [];
        const r = lintContentTree(root, { skipDirectories: [], problems });

        expect(problems).toHaveLength(1);
        expect(problems[0].message).toMatch(/not a frontmatter field/);
        // The other note is still linted — the whole reason a problem is
        // collected rather than thrown.
        expect(r.notes).toBe(1);
        expect(r.findings.some((f: any) => /alphanumeric/.test(f.message))).toBe(true);
    });

    it("refuses a scope the caller did not state, like every other corpus read", () => {
        expect(() => lintContentTree(tree({ "A.md": note() }))).toThrow(
            /requires `skipDirectories`/,
        );
    });
});
