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

import {
    anchorsOf,
    auditLinks,
    buildLinkIndex,
    walkReachability,
} from "../engine/content-links.mjs";
import { collectAnchors, DERIVED_KEYS, indexRecordsFor } from "../engine/content-index.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { CONTENT_LINK_RULES } from "../engine/rules-content-links.mjs";

/** A throwaway content tree, described as `{ relPath: contents }`. */
function tree(files: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-links-"));
    for (const [rel, body] of Object.entries(files)) {
        const abs = path.join(root, ...rel.split("/"));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, body, "utf8");
    }
    return root;
}

/**
 * A note with frontmatter and a body.
 *
 * The body defaults to a sentence rather than to nothing, because a note with
 * an empty body is a stub: it publishes no page and nothing may link to it, so
 * a fixture meaning "an ordinary note" has to say something.
 */
function note(fm: Record<string, unknown>, body = "Prose."): string {
    const lines = ["---"];
    for (const [k, v] of Object.entries(fm)) {
        if (v && typeof v === "object" && !Array.isArray(v)) {
            lines.push(`${k}:`);
            for (const [k2, v2] of Object.entries(v as object)) {
                lines.push(`  ${k2}: ${v2}`);
            }
        } else if (Array.isArray(v)) {
            lines.push(`${k}:`);
            for (const item of v) lines.push(`  - ${item}`);
        } else {
            lines.push(`${k}: ${v}`);
        }
    }
    lines.push("---", "", body, "");
    return lines.join("\n");
}

/** Build and audit a tree in one step. */
const audit = (files: Record<string, string>) => {
    const index = buildLinkIndex(tree(files), { skipDirectories: [] });
    return { index, ...auditLinks(index) };
};

describe("anchorsOf", () => {
    it("finds an anchor declared on a heading", () => {
        expect([...anchorsOf("# Title\n\n## Crafting {#crafting}\n\ntext")]).toEqual(["crafting"]);
    });

    it("finds nothing where no heading declares one", () => {
        expect([...anchorsOf("## Crafting\n\ntext")]).toEqual([]);
        expect([...anchorsOf(undefined as never)]).toEqual([]);
    });
});

describe("link diagnostic rules", () => {
    it("identifies each fault and its verified owning note", () => {
        const result = audit({
            "Rules/Source.md": note(
                { type: "doc", shortcode: "source" },
                "[[doc-missing|Missing]] and [[#absent|Absent]].",
            ),
        });
        const owner = result.index.notes.find((n: any) => n.fm.shortcode === "source");
        expect(owner.address).toBeTruthy();
        expect(result.deadAddresses).toMatchObject([
            { rule: "link.unresolved", address: owner.address },
        ]);
        expect(result.deadAnchors).toMatchObject([
            { rule: "link.unknown-anchor", address: owner.address },
        ]);
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
            entries: [{ rule: "link.unresolved", address: owner.address, reason: "A known gap" }],
            contentPackage: result.index.contentPackage,
        });
        tracker.registerNotes([owner.address]);
        expect(tracker.suppress(result.deadAddresses[0])).toBe(true);
        expect(tracker.suppress(result.deadAnchors[0])).toBe(false);
    });

    it("does not invent an owner for an explicitly unaddressable note", () => {
        const root = tree({
            "Rules/Source.md": note({ type: "doc", shortcode: "source" }, "[[doc-missing|X]]"),
        });
        const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
        const record = records.find((one: any) => one.type === "doc" && !one.documents)!;
        const index = buildLinkIndex(root, {
            records: [{ ...record, address: null }],
            skipDirectories: [],
        });
        const [finding] = auditLinks(index).deadAddresses;
        expect(finding.rule).toBe("link.unresolved");
        expect(finding.address).toBeUndefined();
    });

    it("separates attribute syntax, duplicate keys and forbidden link ref", () => {
        const result = audit({
            "Rules/Source.md": note(
                { type: "doc", shortcode: "source" },
                "[[doc-source|Self]]{bad key=one key=two ref=doc-source}",
            ),
        });
        const rules = result.deadAddresses.map((finding: any) => finding.rule);
        expect(rules).toEqual([
            "content.attribute-assignment-invalid",
            "content.attribute-key-duplicate",
            "link.ref-attribute",
        ]);
        const owner = result.index.notes.find((n: any) => n.fm.shortcode === "source");
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([
                ...CONTENT_LINK_RULES,
                ...rules.slice(0, 2).map((code: string) => ({ code, description: code })),
            ]),
            entries: [
                {
                    rule: "content.attribute-key-duplicate",
                    address: owner.address,
                    reason: "A reason",
                },
            ],
            contentPackage: result.index.contentPackage,
        });
        tracker.registerNotes([owner.address]);
        expect(result.deadAddresses.map((finding: any) => tracker.suppress(finding))).toEqual([
            false,
            true,
            false,
        ]);
    });
});

describe("buildLinkIndex", () => {
    it("allows player-facing and GM links to valid private notes", () => {
        const result = audit({
            "Lore/Secret.md": note({ type: "lore", shortcode: "secret", tags: ["gm"] }),
            "Lore/Another.md": note(
                { type: "lore", shortcode: "another", tags: ["gm"] },
                "[[lore-secret|Secret]]",
            ),
            "Lore/Public.md": note({ type: "lore", shortcode: "public" }, "[[lore-secret|Secret]]"),
        });
        expect(result.deadAddresses).toEqual([]);
    });

    it("loads only notes carrying a type", () => {
        const { index } = audit({
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "README.md": "# Not a note\n",
        });
        expect(index.notes).toHaveLength(1);
        expect(index.notes[0].type).toBe("skill");
    });

    it("resolves a qualified address", () => {
        const { index } = audit({
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "Rules/Moving.md": note({ type: "doc", shortcode: "moving" }),
        });
        expect(index.resolve("skill-clmb")?.fm.shortcode).toBe("clmb");
    });

    // An address is the only namespace, so it resolves the same wherever it is
    // cited — and a note's *name* is not one.
    it("resolves an address from any note, and a name from none", () => {
        const { index } = audit({
            "Skills/Climbing.md": note({
                type: "skill",
                shortcode: "clmb",
                name: { full: "Climbing" },
            }),
            "Skills/Jumping.md": note({ type: "skill", shortcode: "jmp" }),
            "Rules/Moving.md": note({ type: "doc", shortcode: "moving" }),
        });
        expect(index.resolve("skill-clmb")?.fm.shortcode).toBe("clmb");
        expect(index.resolve("Climbing")).toBeUndefined();
    });

    it("reads a wikilink with the shared syntax", () => {
        const { index } = audit({
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "See [[skill-clmb|Climbing]] and [[#here|here]].",
            ),
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
        });
        const src = index.notes.find((n) => n.type === "doc");
        expect(index.linksOf(src).map((l) => [l.target, l.anchor])).toEqual([
            [{ package: "sohl", system: "note", type: "skill", shortcode: "clmb" }, ""],
            ["", "here"],
        ]);
    });

    // A laxer copy of the pattern in the checker means it
    // "checked" links the compilers would never make.
    it("does not read an unclosed bracket as a link", () => {
        const { index } = audit({
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "Prose with [[ an unclosed bracket\n\nand [[skill-clmb]] after.",
            ),
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
        });
        const src = index.notes.find((n) => n.type === "doc");
        expect(index.linksOf(src).map((l) => l.target)).toEqual([
            { package: "sohl", system: "note", type: "skill", shortcode: "clmb" },
        ]);
    });

    it("does not read a link inside code", () => {
        const { index } = audit({
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "```js\nconst x = [[1,2]];\n```\n\nAnd `[[skill-nope]]` inline.",
            ),
        });
        expect(index.linksOf(index.notes[0])).toEqual([]);
    });
});

describe("auditLinks", () => {
    it("parses trailing attributes and reports refused ones through the shared finding", () => {
        const r = audit({
            "Lore/Secret.md": note({ type: "lore", shortcode: "secret", tags: ["gm"] }),
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "[[lore-secret|Secret]]{.show onclick=run}",
            ),
        });
        expect(r.deadAddresses).toMatchObject([
            {
                reason: "invalid-attributes",
                problems: ["onclick is an event handler and is not written"],
            },
        ]);
    });

    it("reports nothing for a clean tree", () => {
        const r = audit({
            "Skills/Climbing.md": note(
                { type: "skill", shortcode: "clmb" },
                "## Crafting {#crafting}\n",
            ),
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[skill-clmb#crafting|]]."),
        });
        expect(r.deadAnchors).toEqual([]);
        expect(r.deadAddresses).toEqual([]);
        expect(r.frontmatterLinks).toEqual([]);
    });

    it("reports an anchor no heading declares", () => {
        const r = audit({
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[skill-clmb#nosuch|]]."),
        });
        expect(r.deadAnchors).toHaveLength(1);
        expect(r.deadAnchors[0].link).toBe("skill-clmb#nosuch");
    });

    it("reports an anchor naming one of the target's events as an event, not a section", () => {
        const r = audit({
            "Lore/Crown.md": [
                "---",
                "type: lore",
                "shortcode: crown",
                "subType: history",
                "data:",
                "  events:",
                "    - id: founding",
                '      when: "1"',
                "      summary: The crown is founded.",
                "---",
                "",
                "Prose.",
                "",
            ].join("\n"),
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[lore-crown#founding|]]."),
        });
        expect(r.deadAnchors).toHaveLength(1);
        expect(r.deadAnchors[0].reason).toBe("event-anchor");
    });

    it("reports a same-page anchor no heading declares", () => {
        const r = audit({
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[#gone|there]]."),
        });
        expect(r.deadAnchors).toHaveLength(1);
    });

    it("reports a qualified address that resolves to nothing", () => {
        const r = audit({
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[skill-nosuch|]]."),
        });
        expect(r.deadAddresses).toHaveLength(1);
        expect(r.deadAddresses[0].target).toBe("skill-nosuch");
    });

    // A bare name that finds nothing is a worldbuilding placeholder, not a typo.
    it("leaves an unresolved bare name alone", () => {
        const r = audit({
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "The [[Sunless Vault]] is not written yet.",
            ),
        });
        expect(r.deadAddresses).toEqual([]);
    });

    // Both builds copy frontmatter through verbatim, so a link there publishes
    // as literal `[[…]]` text.
    it("reports a wikilink authored in frontmatter", () => {
        const r = audit({
            "Rules/A.md": note({
                type: "doc",
                shortcode: "a",
                description: "See [[skill-clmb]] for more",
            }),
        });
        expect(r.frontmatterLinks).toHaveLength(1);
    });

    // Two identical links must be tellable apart, or both report at the first.
    it("numbers repeated links so each can be located", () => {
        const r = audit({
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "One [[skill-clmb#nope|]] and another [[skill-clmb#nope|]].",
            ),
        });
        expect(r.deadAnchors.map((d) => d.occurrence)).toEqual([1, 2]);
    });

    it("resolves an item's documentation address to the same note", () => {
        const r = audit({
            "Skills/Climbing.md": note(
                { type: "skill", shortcode: "clmb" },
                "## Crafting {#crafting}\n",
            ),
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[docskill-clmb#crafting|]]."),
        });
        expect(r.deadAnchors).toEqual([]);
        expect(r.deadAddresses).toEqual([]);
    });
});

describe("a wikilink into a package declared `contentIndex: false`", () => {
    // A module that `requires` thalorna so Foundry installs the base module,
    // and its content tree links nowhere. There is no cache directory for
    // such a relationship — `metadataRelationships` excludes it — so building
    // the index must not demand one.
    const config = (over: Record<string, unknown> = {}) =>
        ({
            ...loadPackConfig(),
            contentPackage: "modpkg",
            paths: { metadataCache: "/does/not/exist" },
            relationships: {
                requires: [
                    {
                        id: "thalorna",
                        contentPackage: "thalorna",
                        manifest: "https://example.invalid/module.json",
                        contentIndex: false,
                    },
                ],
            },
            ...over,
        }) as never;

    it("builds the index without a fetched cache for it", () => {
        const root = tree({
            "Home.md": note(
                { type: "doc", shortcode: "home" },
                "See [[thalorna-none-doc-homepage|Thalorna]].",
            ),
        });
        expect(() => buildLinkIndex(root, { skipDirectories: [], config: config() })).not.toThrow();
    });

    it("reports the link naming `no-content-index`, not a cold-cache error", () => {
        const root = tree({
            "Home.md": note(
                { type: "doc", shortcode: "home" },
                "See [[thalorna-none-doc-homepage|Thalorna]].",
            ),
        });
        const index = buildLinkIndex(root, { skipDirectories: [], config: config() });
        const { deadAddresses } = auditLinks(index);
        expect(deadAddresses).toHaveLength(1);
        expect(deadAddresses[0]).toMatchObject({
            target: "thalorna-none-doc-homepage",
            reason: "no-content-index",
        });
    });

    it("leaves a link into a package with no such declaration unaffected", () => {
        const root = tree({
            "Home.md": note({ type: "doc", shortcode: "home" }, "See [[skill-clmb|Climbing]]."),
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
        });
        const index = buildLinkIndex(root, { skipDirectories: [], config: config() });
        const { deadAddresses } = auditLinks(index);
        expect(deadAddresses).toEqual([]);
    });
});

describe("walkReachability", () => {
    /** A corpus of `doc` notes under `Guide/`, linked as described. */
    const guide = (files: Record<string, string>) =>
        buildLinkIndex(tree(files), { skipDirectories: [] });

    const scope = (n: any) => n.rel.startsWith("Guide/");

    it("reaches every page linked from the root, transitively", () => {
        const index = guide({
            "Guide/README.md": note({ type: "doc", shortcode: "root" }, "See [[doc-one|]]."),
            "Guide/One.md": note({ type: "doc", shortcode: "one" }, "Then [[doc-two|]]."),
            "Guide/Two.md": note({ type: "doc", shortcode: "two" }),
        });
        const r = walkReachability(index, { root: "Guide/README.md", scope });
        expect(r.orphans).toEqual([]);
        expect(r.reached.size).toBe(3);
    });

    // The defect this exists to catch: a page that compiles and publishes but
    // cannot be arrived at by reading.
    it("reports a page nothing links to", () => {
        const index = guide({
            "Guide/README.md": note({ type: "doc", shortcode: "root" }, "See [[doc-one|]]."),
            "Guide/One.md": note({ type: "doc", shortcode: "one" }),
            "Guide/Orphan.md": note({ type: "doc", shortcode: "orphan" }),
        });
        const r = walkReachability(index, { root: "Guide/README.md", scope });
        expect(r.orphans.map((o: any) => o.rel)).toEqual(["Guide/Orphan.md"]);
    });

    // A link out of the corpus is a real link; it is simply not a page of it.
    it("does not follow a link out of the corpus", () => {
        const index = guide({
            "Guide/README.md": note({ type: "doc", shortcode: "root" }, "See [[skill-clmb|]]."),
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
        });
        const r = walkReachability(index, { root: "Guide/README.md", scope });
        expect(r.orphans).toEqual([]);
        expect(r.reached.size).toBe(1);
    });

    // An index links to nearly everything, so walking through one would make
    // the check vacuous.
    it("walks to a stopAt page but not through it", () => {
        const index = guide({
            "Guide/README.md": note({ type: "doc", shortcode: "root" }, "See [[doc-glossary|]]."),
            "Guide/Glossary.md": note(
                { type: "doc", shortcode: "glossary" },
                "Everything: [[doc-buried|]].",
            ),
            "Guide/Buried.md": note({ type: "doc", shortcode: "buried" }),
        });
        const r = walkReachability(index, {
            root: "Guide/README.md",
            scope,
            stopAt: (n: any) => n.fm.shortcode === "glossary",
        });
        // The glossary itself is reached; what only it links to is not.
        expect(r.orphans.map((o: any) => o.rel)).toEqual(["Guide/Buried.md"]);
    });

    it("survives a cycle", () => {
        const index = guide({
            "Guide/README.md": note({ type: "doc", shortcode: "root" }, "See [[doc-one|]]."),
            "Guide/One.md": note({ type: "doc", shortcode: "one" }, "Back to [[doc-root|]]."),
        });
        const r = walkReachability(index, { root: "Guide/README.md", scope });
        expect(r.orphans).toEqual([]);
    });

    // Reporting every page as an orphan would bury the actual mistake.
    it("refuses a corpus with no page one", () => {
        const index = guide({
            "Guide/One.md": note({ type: "doc", shortcode: "one" }),
        });
        expect(() => walkReachability(index, { root: "Guide/README.md", scope })).toThrow(
            /no note at Guide\/README\.md/,
        );
    });
});

describe("one anchor reader, not two", () => {
    it("reads an anchor the narrower pattern could not see", () => {
        // `{#CalendarFormat}` is a heading anchor in `sohl`'s own content. This
        // module matched `{#([a-z0-9-]+)}` and so did not see it, while the
        // content index and the compilers did — an anchor that existed for the
        // build and not for the check of the build.
        expect([...anchorsOf("# Calendar JSON Format {#CalendarFormat}\n")]).toEqual([
            "CalendarFormat",
        ]);
    });

    it("agrees with the index's reader, which is now the only one", () => {
        const body = [
            "# Lower {#lower-case}",
            "## Mixed {#MixedCase}",
            "### Digits {#a1b2}",
            "```",
            "# Fenced {#not-an-anchor}",
            "```",
            "Plain paragraph {#not-a-heading}",
        ].join("\n");
        expect([...anchorsOf(body)].sort()).toEqual(
            collectAnchors(body)
                .map((a) => a.slug)
                .sort(),
        );
        // And the fenced and non-heading cases stay excluded by both.
        expect([...anchorsOf(body)].sort()).toEqual(["MixedCase", "a1b2", "lower-case"]);
    });
});

/**
 * The link check no longer answers "which files are the content?" for itself.
 *
 * It reads the content index, which is the same derivation the published
 * artifact, the `sql` tables and the compilers run on — so the corpus, the
 * addresses and the anchors it resolves against are one answer rather than
 * N that agree only by inspection.
 */
describe("the link index is read from the content index", () => {
    it("preserves an explicit null canonical identity separately from an absent address", () => {
        const root = tree({ "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }) });
        const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
        const record = records.find(
            (one: any) => one.type === "skill" && one.file?.path && !one.documents,
        )!;
        for (const address of [null, { ...record.address, canonical: null }]) {
            const index = buildLinkIndex(root, {
                records: [{ ...record, address }],
                skipDirectories: [],
            });
            expect(index.notes[0].address).toBeNull();
        }
        const { address: _address, ...withoutAddress } = record;
        const index = buildLinkIndex(root, { records: [withoutAddress], skipDirectories: [] });
        expect(index.notes[0].address).toBeUndefined();
    });
    it("marks a record with a mismatched explicit canonical address as unaddressable", () => {
        const root = tree({ "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }) });
        const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
        const record = records.find(
            (one: any) => one.type === "skill" && one.file?.path && !one.documents,
        )!;
        const wrong = {
            ...record,
            address: { ...record.address, canonical: `${record.package}-sohl-skill-other` },
        };
        const index = buildLinkIndex(root, { records: [wrong], skipDirectories: [] });
        expect(index.notes[0].address).toBeNull();
    });
    it("enumerates the corpus from the records it is handed, not from the tree", () => {
        const root = tree({
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "Skills/Jumping.md": note({ type: "skill", shortcode: "jmp" }),
        });
        const records = indexRecordsFor({ contentBase: root, skipDirectories: [] }).filter(
            (record: any) => record.file.path !== "Skills/Jumping.md",
        );
        const index = buildLinkIndex(root, { records, skipDirectories: [] });

        expect(index.notes.map((n: any) => n.rel)).toEqual(["Skills/Climbing.md"]);
        // And the withheld note is not resolvable either, so the records are
        // the corpus rather than a hint about it.
        expect(index.resolve("skill-jmp")).toBeUndefined();
    });

    it("exposes the frontmatter the note authored, not the record's derived keys", () => {
        const { index } = audit({
            "Skills/Climbing.md": note(
                { type: "skill", shortcode: "clmb", name: { full: "Climbing" } },
                "## Bit {#bit}\n",
            ),
        });
        const { fm } = index.notes[0];
        // What the author wrote survives …
        expect(fm.type).toBe("skill");
        expect(fm.shortcode).toBe("clmb");
        // … and what the index derives does not, or the frontmatter linter
        // would report `address:` and `anchors:` as keys nobody may write.
        for (const derived of DERIVED_KEYS) {
            expect(fm).not.toHaveProperty(derived);
        }
    });

    it("resolves an anchor from the index's record rather than a second reading", () => {
        const { index } = audit({
            "Rules/A.md": note({ type: "doc", shortcode: "a" }, "See [[skill-clmb#bit|the bit]]."),
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }, "## Bit {#bit}\n"),
        });
        const climbing = index.notes.find((n: any) => n.fm.shortcode === "clmb");
        expect([...index.anchors.get(climbing)]).toEqual(["bit"]);
    });

    it("honours the scope it was handed rather than the configuration's", () => {
        const files = {
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
            "Templates/Skeleton.md": note({ type: "skill", shortcode: "skel" }),
        };
        // The suite's configuration skips `Templates`; a caller stating an
        // empty scope reads it, and one stating the same directory does not.
        const open = buildLinkIndex(tree(files), { skipDirectories: [] });
        expect(open.notes.map((n: any) => n.rel).sort()).toEqual([
            "Skills/Climbing.md",
            "Templates/Skeleton.md",
        ]);
        const scoped = buildLinkIndex(tree(files), { skipDirectories: ["Templates"] });
        expect(scoped.notes.map((n: any) => n.rel)).toEqual(["Skills/Climbing.md"]);
    });

    // The package a local address carries does not come from `contentPackage()`,
    // which reads whichever configuration the working directory resolves —
    // not the one the caller passed. The two are the same object in an ordinary
    // build and different ones under `PACKAGE_BUILD_CONFIG`, in a worktree, or
    // in a test, which is exactly where a link check runs.
    it("builds local addresses from the configuration it was handed", () => {
        const config = { ...loadPackConfig(), contentPackage: "elsewhere" };
        const root = tree({
            "Rules/A.md": note(
                { type: "doc", shortcode: "a" },
                "See [[elsewhere-sohl-skill-clmb|Climbing]].",
            ),
            "Skills/Climbing.md": note({ type: "skill", shortcode: "clmb" }),
        });
        const index = buildLinkIndex(root, { config, skipDirectories: [] });

        expect(index.contentPackage).toBe("elsewhere");
        expect(index.resolve("elsewhere-sohl-skill-clmb")?.fm.shortcode).toBe("clmb");
        expect(auditLinks(index).deadAddresses).toEqual([]);
    });
});

/*
 * A note the index cannot record must not silence the check. Without a shared
 * index the
 * link check walked the tree itself, so such a note was simply an ordinary note
 * to it; after the conversion it aborted the whole pass, losing every finding
 * in the tree to one malformed file.
 */
describe("a note the content index cannot record", () => {
    it("is reported, and every other note is still checked", () => {
        const root = tree({
            "Skills/Climbing.md": note(
                { type: "skill", shortcode: "clmb" },
                "See [[skill-nosuch|missing]].",
            ),
            "Skills/Legacy.md": note({ type: "skill", shortcode: "leg", package: "sohl" }),
        });
        const problems: any[] = [];
        const index = buildLinkIndex(root, { skipDirectories: [], problems });

        expect(problems).toHaveLength(1);
        expect(problems[0].message).toMatch(/not a frontmatter field/);
        expect(problems[0].file).toBe(path.join(root, "Skills", "Legacy.md"));

        // The dead link in the *other* note is still found, which is the whole
        // reason the problem is collected rather than thrown.
        const { deadAddresses } = auditLinks(index);
        expect(deadAddresses).toHaveLength(1);
        expect(index.notes.map((n: any) => n.rel)).toEqual(["Skills/Climbing.md"]);
    });

    it("throws when the caller offers no collector, so nothing is skipped in silence", () => {
        const root = tree({
            "Skills/Legacy.md": note({ type: "skill", shortcode: "leg", package: "sohl" }),
        });
        expect(() => buildLinkIndex(root, { skipDirectories: [] })).toThrow(
            /not a frontmatter field/,
        );
    });
});
