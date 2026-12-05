/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { loadPackConfig } from "../engine/pack-config.mjs";
import { readMatter, writeMatter } from "../engine/note-matter.mjs";
import { matchesKind } from "../engine/frontmatter-lint.mjs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
    DERIVED_KEYS,
    noteFile,
    sortKeysDeep,
    noteAddress,
    asciiName,
    asciiForms,
    collectAnchors,
    buildIndexRecord,
    collectContentIndex,
    serializeContentIndex,
    emitContentIndex,
} from "../engine/content-index.mjs";
import { addressSlug, canonicalKey } from "../engine/content-address.mjs";
import { flattenPublishedAddresses } from "../engine/address-values.mjs";
import { systemOf } from "../engine/document-subtypes.mjs";
import { KNOWN_DOCUMENT_SUBTYPE_MAPS } from "../engine/note-claims.mjs";
import { splitPages } from "../engine/journals.mjs";
import { collectFolderNotes, folderDocument } from "../engine/folder-notes.mjs";
import { decodeIndexAddresses } from "../engine/note-addresses.mjs";
import { isNoteRecord } from "../engine/index-records.mjs";
import { itemDocEntryId } from "../engine/item-docs.mjs";

let tmp: string;

/** Write a note with the given frontmatter, and a one-line body. */
function note(rel: string, frontmatter: string): void {
    const full = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, `---\n${frontmatter}\n---\n\nBody.\n`);
}

/**
 * Read the emitted file back as parsed records, each published Address as the
 * string it names — what these cases assert. The published object form is
 * asserted on its own, in `address-anchors.test.ts`.
 */
function readIndex(file: string): Array<Record<string, any>> {
    const text = fs.readFileSync(file, "utf8");
    return text
        .split("\n")
        .filter((l) => l !== "")
        .map((l) => flattenPublishedAddresses(JSON.parse(l)));
}

beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "content-index-"));
});

afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(`${tmp}-out`, { recursive: true, force: true });
});

describe("sortKeysDeep", () => {
    it("orders an object's keys at every depth", () => {
        const sorted = sortKeysDeep({ b: 1, a: { d: 2, c: 3 } });
        expect(Object.keys(sorted as object)).toEqual(["a", "b"]);
        expect(Object.keys((sorted as any).a)).toEqual(["c", "d"]);
    });

    it("keeps array order, which is authored, but sorts objects inside", () => {
        const sorted = sortKeysDeep({ list: [{ z: 1, y: 2 }, "b", "a"] }) as any;
        expect(sorted.list[1]).toBe("b");
        expect(sorted.list[2]).toBe("a");
        expect(Object.keys(sorted.list[0])).toEqual(["y", "z"]);
    });

    it("passes non-plain objects through rather than rebuilding them", () => {
        const date = new Date(0);
        expect(sortKeysDeep({ when: date } as any)).toMatchObject({ when: date });
    });

    it("leaves primitives and null alone", () => {
        expect(sortKeysDeep(null)).toBeNull();
        expect(sortKeysDeep(4)).toBe(4);
        expect(sortKeysDeep("x")).toBe("x");
    });
});

describe("noteAddress", () => {
    it("states both the local wikilink target and the canonical key", () => {
        expect(noteAddress({ type: "being", shortcode: "aurochs" }, "sohl")).toEqual({
            slug: "being-aurochs",
            canonical: "sohl-sohl-being-aurochs",
        });
    });

    it("derives through the same functions the manifest and site build use", () => {
        // Not a reimplementation: an index that disagreed with either about
        // where a note lives would be worse than no index.
        const fm = { type: "weapongear", shortcode: "Dgr" };
        const address = noteAddress(fm, "sohl");
        expect(address?.slug).toBe(addressSlug(fm));
        // The system segment is derived, not passed in: `systemOf` answers it
        // from the type, so the index and the manifest agree about which
        // system's document a note addresses without either being told.
        expect(address?.canonical).toBe(
            canonicalKey(
                "sohl",
                systemOf(fm.type, KNOWN_DOCUMENT_SUBTYPE_MAPS),
                fm.type,
                fm.shortcode,
            ),
        );
    });

    it("lowercases, so a lookup does not depend on how a shortcode was cased", () => {
        expect(noteAddress({ type: "weapongear", shortcode: "BstdSwd" }, "sohl")).toEqual({
            slug: "weapongear-bstdswd",
            canonical: "sohl-sohl-weapongear-bstdswd",
        });
    });

    it("carries the package, so two packages' addresses stay distinct", () => {
        const sohl = noteAddress({ type: "being", shortcode: "aurochs" }, "sohl");
        const thalorna = noteAddress({ type: "being", shortcode: "aurochs" }, "thalorna");
        expect(sohl?.slug).toBe(thalorna?.slug);
        expect(sohl?.canonical).not.toBe(thalorna?.canonical);
    });

    it.each([
        ["no type", { shortcode: "aurochs" }],
        ["no shortcode", { type: "being" }],
        ["a blank shortcode", { type: "being", shortcode: "  " }],
    ])("is null for a note with %s", (_label, fm) => {
        // Unaddressable is ordinary; the record says so rather than leaving
        // every reader to rediscover the rule.
        expect(noteAddress(fm as any, "sohl")).toBeNull();
    });
});

describe("asciiName", () => {
    it("folds diacritics without losing the letter", () => {
        expect(asciiName("Kûrbúl Helm")).toBe("Kurbul Helm");
        expect(asciiName("Kèthîra")).toBe("Kethira");
        expect(asciiName("Hârn")).toBe("Harn");
    });

    it("expands ligatures rather than dropping them", () => {
        expect(asciiName("Ærling")).toBe("AErling");
        expect(asciiName("Œuvre")).toBe("OEuvre");
        expect(asciiName("Straße")).toBe("Strasse");
    });

    it("spells out thorn and eth", () => {
        expect(asciiName("Þorn")).toBe("Thorn");
        expect(asciiName("þorn")).toBe("thorn");
        expect(asciiName("Ðunhold")).toBe("Dunhold");
        expect(asciiName("ðunhold")).toBe("dunhold");
    });

    it("transliterates rather than strips, so a name stays readable", () => {
        // Deleting the marks instead would leave "Krbl", which is worse than
        // the original for anyone trying to recognise it.
        expect(asciiName("Kûrbúl ¾-Helm")).toBe("Kurbul 3/4-Helm");
        expect(asciiName("Ivinia—North")).toBe("Ivinia--North");
        expect(asciiName("Jarin’s")).toBe("Jarin's");
    });

    it("emits every character inside printable 7-bit ASCII", () => {
        const out = asciiName("Ærling’s Kûrbúl ¾-Helm — Ðunhold");
        expect(out).toMatch(/^[\x20-\x7E]+$/);
    });

    it("returns an already-ASCII name unchanged", () => {
        // Emitted even when it equals the name, so a consumer matching on this
        // field never has to branch on whether the name happened to be ASCII.
        expect(asciiName("Composite Bow 100")).toBe("Composite Bow 100");
    });

    it("replaces anything unprintable with a space, and collapses runs", () => {
        // A space rather than nothing, so a character that transliterates away
        // cannot weld two words together.
        expect(asciiName("A\u0001B")).toBe("A B");
        expect(asciiName("  Spaced   Out  ")).toBe("Spaced Out");
    });

    it("is null when there is no name, or nothing printable survives", () => {
        expect(asciiName(undefined as any)).toBeNull();
        expect(asciiName(42 as any)).toBeNull();
        expect(asciiName("   ")).toBeNull();
    });
});

describe("asciiForms", () => {
    it("folds every listed form by language, keeping the authored order", () => {
        expect(
            asciiForms({ full: "Orca", en: ["Killer Whale", "Ærling"], vyl: ["Kèthîra"] }),
        ).toEqual({ en: ["Killer Whale", "AErling"], vyl: ["Kethira"] });
    });

    it("is an empty map when the name lists no form", () => {
        // Never null: a note with no forms has an empty map of them, and a
        // consumer iterating should not have to check first.
        expect(asciiForms(undefined)).toEqual({});
        expect(asciiForms(null)).toEqual({});
        expect(asciiForms({ full: "X", sort: "X", en: [] })).toEqual({});
    });

    it("drops an entry that is not a name, rather than leaving a hole", () => {
        expect(asciiForms({ en: ["Ice Bear", "", null, 42, "   "] } as any)).toEqual({
            en: ["Ice Bear"],
        });
    });

    it("is not confused by a string where a list belongs", () => {
        expect(asciiForms({ en: "Killer Whale" } as any)).toEqual({});
    });
});

describe("collectAnchors", () => {
    const body = [
        "# Aurochs", // an H1 starts a page but declares no slug
        "",
        "Prose.",
        "",
        "## Habitat {#habitat}",
        "",
        "More prose.",
        "",
        "```markdown",
        "### Fenced {#not-an-anchor}", // inside a fence
        "```",
        "",
        "#### Diet {#diet}",
    ].join("\n");

    it("finds every heading that declares an anchor, in document order", () => {
        expect(collectAnchors(body).map((a) => a.slug)).toEqual(["habitat", "diet"]);
    });

    it("records each anchor's name and heading level", () => {
        expect(collectAnchors(body)[0]).toMatchObject({
            slug: "habitat",
            name: "Habitat",
            level: 2,
        });
        expect(collectAnchors(body)[1]).toMatchObject({ name: "Diet", level: 4 });
    });

    it("ignores an anchor inside a fenced block", () => {
        expect(collectAnchors(body).map((a) => a.slug)).not.toContain("not-an-anchor");
    });

    it("numbers a line within the body when told nothing else", () => {
        // 1-based: "## Habitat {#habitat}" is the fifth line.
        expect(collectAnchors(body)[0].line).toBe(5);
    });

    it("reports the line in the file, so an editor can jump to it", () => {
        // A note with six lines of frontmatter puts the body at file line 8.
        expect(collectAnchors(body, 8)[0].line).toBe(12);
    });

    it("agrees with splitPages about what an anchor is", () => {
        // The journal compiler decides which sections become addressable pages.
        // An index naming an anchor it does not produce would advertise a link
        // that resolves nowhere, so drift fails here rather than shipping.
        const fromPages = splitPages(body)
            .map((p: any) => p.anchorSlug)
            .filter(Boolean);
        expect(collectAnchors(body).map((a) => a.slug)).toEqual(fromPages);
    });

    it("finds nothing in an empty or absent body", () => {
        expect(collectAnchors("")).toEqual([]);
        expect(collectAnchors(undefined as any)).toEqual([]);
    });
});

describe("buildIndexRecord", () => {
    it.each([{ data: null }, { data: Object.freeze([]) }])(
        "normalizes an accepted empty data container without changing its source: $data",
        ({ data }) => {
            const frontmatter = { type: "folder", shortcode: "gear", data };
            const record = buildIndexRecord({
                frontmatter,
                relPath: "Gear.md",
                contentPackage: "demo",
            });
            expect(record.data).toEqual({});
            expect(record.data).not.toBe(data);
            expect(frontmatter.data).toBe(data);
            expect(frontmatter.data).toEqual(data === null ? null : []);
        },
    );

    it.each([{ data: 3 }, { data: "bad" }, { data: [1] }])(
        "preserves invalid data for validation: $data",
        ({ data }) => {
            const record = buildIndexRecord({
                frontmatter: { type: "folder", shortcode: "gear", data },
                relPath: "Gear.md",
                contentPackage: "demo",
            });
            expect(record.data).toEqual(data);
        },
    );

    it("carries the whole frontmatter through unflattened", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "being", sohl: { system: { body: { weight: { base: 1500 } } } } },
            relPath: path.join("Bestiary", "Animal", "Aurochs.md"),
            contentPackage: "sohl",
        });
        expect(record.type).toBe("being");
        // The nested path survives as written — a reader addresses what the
        // note says, which is what a dataview query writes.
        expect(record.sohl.system.body.weight.base).toBe(1500);
    });

    it("retains map values through the editor's cleared form and the index", () => {
        for (const [yaml, expected] of [
            ["{}", {}],
            ["[]", []],
            ["{ height: {} }", { height: {} }],
            [
                "{ facial_hair: { full_beard: 1 }, facial_hair_genders: [male] }",
                { facial_hair: { full_beard: 1 }, facial_hair_genders: ["male"] },
            ],
            [
                "{ facial_hair: { none: 1 }, facial_hair_genders: [] }",
                { facial_hair: { none: 1 }, facial_hair_genders: [] },
            ],
            ["[{ height: {} }]", [{ height: {} }]],
        ] as const) {
            const source = `---\ntype: lore\nsubType: culture\nshortcode: example\ndata:\n  appearanceProfile: ${yaml}\n---\nBody.\n`;
            const first = readMatter(source);
            const saved = writeMatter(first.content, first.data as Record<string, unknown>);
            const frontmatter = readMatter(saved).data as Record<string, any>;
            expect(frontmatter.data.appearanceProfile).toEqual(expected);
            expect(matchesKind(frontmatter.data.appearanceProfile, "map")).toBe(
                !yaml.startsWith("[{"),
            );
            const record = buildIndexRecord({
                frontmatter,
                relPath: "example.md",
                contentPackage: "sohl",
                body: "Body.",
            });
            expect(record.data.appearanceProfile).toEqual(expected);
            const indexed = JSON.parse(serializeContentIndex([record]));
            expect(indexed.data.appearanceProfile).toEqual(expected);
        }
    });

    it("namespaces the note's place in the tree under `file`", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "being" },
            relPath: path.join("Bestiary", "Animal", "Aurochs.md"),
            contentPackage: "sohl",
        });
        expect(record.file).toEqual({
            path: "Bestiary/Animal/Aurochs.md",
            folder: "Bestiary/Animal",
            name: "Aurochs",
        });
    });

    it("carries the note's address, so a lookup is a field read", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "being", shortcode: "aurochs" },
            relPath: path.join("Bestiary", "Animal", "Aurochs.md"),
            contentPackage: "sohl",
            body: "A great wild ox.",
        });
        expect(record.address).toEqual({
            slug: "being-aurochs",
            canonical: { package: "sohl", system: "sohl", type: "being", shortcode: "aurochs" },
        });
    });

    it("withholds it from a note with no body, which publishes no page", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "being", shortcode: "aurochs" },
            relPath: path.join("Bestiary", "Animal", "Aurochs.md"),
            contentPackage: "sohl",
            body: "",
        });
        expect(record.address).toBeNull();
        // A caller that states no body is stating an empty one.
        expect(
            buildIndexRecord({
                frontmatter: { type: "being", shortcode: "aurochs" },
                relPath: "A.md",
                contentPackage: "sohl",
            }).address,
        ).toBeNull();
    });

    it("carries an ASCII form of the note's name", () => {
        const record = buildIndexRecord({
            frontmatter: {
                type: "armorgear",
                shortcode: "kbh",
                name: { full: "Kûrbúl Helm" },
            },
            relPath: "A.md",
            contentPackage: "sohl",
        });
        expect(record.nameAscii).toBe("Kurbul Helm");
        // The authored name is untouched beside it.
        expect(record.name.full).toBe("Kûrbúl Helm");
    });

    it("carries ASCII forms of the note's listed forms", () => {
        const record = buildIndexRecord({
            frontmatter: {
                type: "being",
                shortcode: "orca",
                name: { full: "Orca", en: ["Killer Whale", "Ærling"] },
            },
            relPath: "A.md",
            contentPackage: "sohl",
        });
        expect(record.formsAscii).toEqual({ en: ["Killer Whale", "AErling"] });
        // The authored forms are untouched beside them.
        expect(record.name.en).toEqual(["Killer Whale", "Ærling"]);
    });

    it("states an empty form map rather than omitting it", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "being", shortcode: "x", name: { full: "X" } },
            relPath: "A.md",
            contentPackage: "sohl",
        });
        expect(record.formsAscii).toEqual({});
    });

    it("keeps the path relative, never absolute", () => {
        // An absolute path is a fact about the machine that built the index:
        // it would break byte-stability between checkouts and publish someone's
        // home directory.
        const record = buildIndexRecord({
            frontmatter: { type: "being", shortcode: "aurochs" },
            relPath: path.join("Bestiary", "Aurochs.md"),
            contentPackage: "sohl",
        });
        expect(path.isAbsolute(record.file.path)).toBe(false);
        expect(JSON.stringify(record)).not.toContain(os.homedir());
    });

    it("states an empty folder for a note at the tree root", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "doc" },
            relPath: "README.md",
            contentPackage: "sohl",
        });
        expect(record.file.folder).toBe("");
        expect(record.file.path).toBe("README.md");
    });

    it("stamps the configured package, matching what the expander reads", () => {
        const record = buildIndexRecord({
            frontmatter: { type: "being" },
            relPath: "A.md",
            contentPackage: "thalorna",
        });
        expect(record.package).toBe("thalorna");
    });

    it("does not confuse a note's own `folder` field with its location", () => {
        // `folder` is real frontmatter on most notes, which is exactly why the
        // location lives under `file` instead of beside it.
        const record = buildIndexRecord({
            frontmatter: { type: "being", folder: "Beasts" },
            relPath: path.join("Bestiary", "Aurochs.md"),
            contentPackage: "sohl",
        });
        expect(record.folder).toBe("Beasts");
        expect(record.file.folder).toBe("Bestiary");
    });

    it.each(DERIVED_KEYS.filter((k) => k !== "package"))(
        "refuses a note that authors the derived `%s` key",
        (key) => {
            expect(() =>
                buildIndexRecord({
                    frontmatter: { type: "being", [key]: "whatever" },
                    relPath: "A.md",
                    contentPackage: "sohl",
                }),
            ).toThrow(new RegExp(`\`${key}:\` is derived`));
        },
    );

    /*
     * `package` is on the derived list, but it is not a name collision — it is
     * a **retired field**, and the correction is to delete it rather than
     * to rename it. `assertNoDeclaredPackage` has always said so and, until
     * Without this caller it had nobody to say it to. Two messages
     * contradicting each other about the fix is worse than one.
     */
    it("tells a note authoring `package:` to delete it, not to rename it", () => {
        expect(() =>
            buildIndexRecord({
                frontmatter: { type: "being", package: "whatever" },
                relPath: "A.md",
                contentPackage: "sohl",
            }),
        ).toThrow(/not a frontmatter field — delete it/);
    });

    it("sorts every key, so a record serializes identically however authored", () => {
        const a = buildIndexRecord({
            frontmatter: { type: "being", id: "x", sohl: { b: 1, a: 2 } },
            relPath: "A.md",
            contentPackage: "sohl",
        });
        const b = buildIndexRecord({
            frontmatter: { sohl: { a: 2, b: 1 }, id: "x", type: "being" },
            relPath: "A.md",
            contentPackage: "sohl",
        });
        expect(serializeContentIndex([a])).toBe(serializeContentIndex([b]));
    });
});

/**
 * The question is whether the index should record a position for every frontmatter
 * key. It should not, and these are the terms the answer rests on: the index
 * says what a note *is*, and the file says where anything in it sits. So the
 * one thing a reader needs from a record in order to open the note — the
 * absolute path — is composed in exactly one place.
 */
describe("noteFile", () => {
    it("composes the absolute path the record records relatively", () => {
        expect(noteFile(path.join("/tmp", "tree"), { file: { path: "Bestiary/Aurochs.md" } })).toBe(
            path.join("/tmp", "tree", "Bestiary", "Aurochs.md"),
        );
    });

    /*
     * The recorded path is always POSIX — that is what makes the index
     * identical on every platform — so it is split on "/" and rejoined with the
     * host separator, never used as a path fragment directly.
     */
    it("rejoins with the host separator, so a nested path is not one segment", () => {
        const file = noteFile("/tmp/tree", { file: { path: "a/b/c.md" } });
        expect(file.split(path.sep).slice(-3)).toEqual(["a", "b", "c.md"]);
    });

    it("survives a record with no file block rather than throwing", () => {
        expect(noteFile("/tmp/tree", {} as any)).toBe(path.join("/tmp", "tree"));
    });

    it("round-trips a record the index actually produced", () => {
        note("Bestiary/Aurochs.md", "type: being\nid: a\nshortcode: aurochs");
        const [record] = collectContentIndex(tmp, { contentPackage: "sohl", skipDirectories: [] });
        expect(fs.existsSync(noteFile(tmp, record))).toBe(true);
    });
});

describe("collectContentIndex", () => {
    it("orders records by content path, not by directory-read order", () => {
        note("Zebra.md", "type: being\nid: z\nshortcode: zebra");
        note(path.join("Alpha", "Ant.md"), "type: being\nid: a\nshortcode: ant");
        note("Mule.md", "type: being\nid: m\nshortcode: mule");

        const records = collectContentIndex(tmp, {
            skipDirectories: [],
            contentPackage: "sohl",
            skipDirectories: [],
        });
        expect(records.map((r) => r.file.path)).toEqual(["Alpha/Ant.md", "Mule.md", "Zebra.md"]);
    });

    it("skips the directories the configuration names", () => {
        note("Keep.md", "type: being\nid: k\nshortcode: keep");
        note(path.join("Templates", "Skip.md"), "type: being\nid: s\nshortcode: skip");

        const records = collectContentIndex(tmp, {
            skipDirectories: [],
            contentPackage: "sohl",
            skipDirectories: ["Templates"],
        });
        expect(records.map((r) => r.file.name)).toEqual(["Keep"]);
    });

    it("returns nothing for a tree that does not exist", () => {
        const records = collectContentIndex(path.join(tmp, "absent"), {
            skipDirectories: [],
            contentPackage: "sohl",
            skipDirectories: [],
        });
        expect(records).toEqual([]);
    });

    /*
     * A note the index cannot record used to abort whichever pass was building
     * it. That was the whole story while the only such pass was the emitter;
     * the link check and the address diff build one too, and there
     * an abort reports *nothing* about the tree — one malformed note takes every
     * other finding with it, and the reader is handed a stack rather than a
     * line to open.
     */
    describe("a note the index cannot record", () => {
        it("is collected as a located diagnostic, and the rest of the tree is read", () => {
            note("Good.md", "type: being\nid: g\nshortcode: good");
            note("Legacy.md", "type: being\nid: l\nshortcode: leg\npackage: sohl");

            const problems: any[] = [];
            const records = collectContentIndex(tmp, {
                contentPackage: "sohl",
                skipDirectories: [],
                problems,
            });

            // The good note is still read — that is the point.
            expect(records.map((r) => r.file.path)).toEqual(["Good.md"]);
            expect(problems).toHaveLength(1);
            expect(problems[0]).toMatchObject({
                file: path.join(tmp, "Legacy.md"),
                severity: "error",
            });
            // Located, so the diagnostic opens on the line to delete rather
            // than at the top of the file.
            expect(problems[0].line).toBeGreaterThan(0);
            expect(problems[0].column).toBeGreaterThan(0);
        });

        it("still aborts when no collector is offered, which is the emitter's contract", () => {
            note("Legacy.md", "type: being\nid: l\nshortcode: leg\npackage: sohl");
            expect(() =>
                collectContentIndex(tmp, { contentPackage: "sohl", skipDirectories: [] }),
            ).toThrow(/not a frontmatter field/);
        });
    });
});

describe("serializeContentIndex", () => {
    it("writes one compact JSON object per line, newline-terminated", () => {
        const text = serializeContentIndex([{ a: 1 } as any, { b: 2 } as any]);
        expect(text).toBe('{"a":1}\n{"b":2}\n');
    });

    it("serializes an empty set as the empty string, not a lone newline", () => {
        expect(serializeContentIndex([])).toBe("");
    });
});

describe("emitContentIndex", () => {
    const config = (root: string) => ({
        ...loadPackConfig(),
        paths: { content: root, contentIndex: `${root}-out` },
        contentPackage: "sohl",
        skipDirectories: [],
        packs: [{ name: "items", type: "Item" }],
    });

    it("preserves language writing and samples through the published index", () => {
        note(
            "Language.md",
            `type: skill
shortcode: language
name: {full: Language}
subType: language
data:
  writing:
    paradigms: [{verb: speak, I: speak, thou: speak, heSheIt: speaks, plural: speak}]
    examples: [first, second]
    worked: [{meaning: greeting, text: hello}]
    conversation: [hello, goodbye]
  samples:
    prose: [one, two]
    verse: [{work: song, lines: [line one, line two]}]`,
        );
        const file = emitContentIndex({ config: config(tmp) as any }).file;
        const published = fs
            .readFileSync(file, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
        const language = published.find(
            (record) =>
                isNoteRecord(record) && record.type === "skill" && record.shortcode === "language",
        );
        expect(language).toBeDefined();
        const decoded = decodeIndexAddresses(language, { package: "sohl" });
        expect({ writing: decoded.data.writing, samples: decoded.data.samples }).toEqual({
            writing: {
                paradigms: [
                    {
                        verb: "speak",
                        I: "speak",
                        thou: "speak",
                        heSheIt: "speaks",
                        plural: "speak",
                    },
                ],
                examples: ["first", "second"],
                worked: [{ meaning: "greeting", text: "hello" }],
                conversation: ["hello", "goodbye"],
            },
            samples: {
                prose: ["one", "two"],
                verse: [{ work: "song", lines: ["line one", "line two"] }],
            },
        });
    });

    it("writes <package>-metadata.jsonl and reports what it holds", () => {
        note("Aurochs.md", "type: being\nid: a1\nshortcode: aurochs");
        note("Baboon.md", "type: being\nid: b1\nshortcode: baboon");

        const result = emitContentIndex({ config: config(tmp) as any });

        expect(path.basename(result.file)).toBe("sohl-metadata.jsonl");
        expect(result.notes).toBe(2);
        expect(result.bytes).toBeGreaterThan(0);
        // Two notes, four records: a being publishes documentation
        // like every other system-bearing note, so it has an address for the
        // Actor *and* one for the page — the same pair an item has always had,
        // and what lets a prose link name a being at all.
        expect(readIndex(result.file).map((r) => r.address.canonical)).toEqual([
            "sohl-note-being-aurochs",
            "sohl-sohl-being-aurochs",
            "sohl-note-being-baboon",
            "sohl-sohl-being-baboon",
        ]);
        expect(readIndex(result.file).map((r) => r.shortcode)).toEqual([
            "aurochs",
            "aurochs",
            "baboon",
            "baboon",
        ]);
    });

    it("is byte-stable across runs over an unchanged tree", () => {
        note("Aurochs.md", "type: being\nid: a1\nshortcode: aurochs");
        note(path.join("Deep", "Nested", "Boar.md"), "type: being\nid: b1\nshortcode: boar");

        const first = emitContentIndex({ config: config(tmp) as any });
        const before = fs.readFileSync(first.file, "utf8");
        const second = emitContentIndex({ config: config(tmp) as any });
        const after = fs.readFileSync(second.file, "utf8");

        // Rebuilding is the expected way to use this, so a regeneration that
        // reordered lines would make every rebuild look like a change.
        expect(after).toBe(before);
    });

    it("honours an explicit tree and output directory", () => {
        note(path.join("tree", "A.md"), "type: being\nid: a\nshortcode: a");
        const out = path.join(tmp, "elsewhere");

        const result = emitContentIndex({
            contentBase: path.join(tmp, "tree"),
            outDir: out,
            config: config(tmp) as any,
        });

        expect(result.file).toBe(path.join(out, "sohl-metadata.jsonl"));
        expect(fs.existsSync(result.file)).toBe(true);
    });

    it("refuses a content tree that is not there", () => {
        expect(() =>
            emitContentIndex({
                contentBase: path.join(tmp, "absent"),
                config: config(tmp) as any,
            }),
        ).toThrow(/no content tree at/);
    });

    // A package that declares no packs ships assets and nothing else, so it has
    // no tree to point at and an absent one is not a misconfiguration.
    it("indexes a package that declares no packs and has no tree", () => {
        const assets = path.join(tmp, "assets");
        fs.mkdirSync(path.join(assets, "icons"), { recursive: true });
        fs.writeFileSync(path.join(assets, "icons", "anvil.svg"), "<svg/>");
        fs.writeFileSync(
            path.join(assets, "icons", "provenance.yaml"),
            "attribution: Tom Rodriguez\nlicense: CC-BY-SA-4.0\nai: false\nsubject: graphic\n",
        );

        const result = emitContentIndex({
            contentBase: path.join(tmp, "absent"),
            config: {
                ...config(tmp),
                packs: [],
                paths: { ...config(tmp).paths, assets },
            } as any,
        });

        expect(result.notes).toBe(0);
        const lines = fs.readFileSync(result.file, "utf8").trim().split("\n");
        expect(lines).toHaveLength(1);
        expect(JSON.parse(lines[0]).address.canonical).toEqual({
            address: "sohl-none-icon-anvil",
            anchor: null,
            anchorKind: null,
        });
    });

    it("refuses to state that a package has no content", () => {
        // An empty index and a mis-pointed tree are indistinguishable to a
        // reader, who takes the file as authoritative.
        fs.mkdirSync(path.join(tmp, "empty"), { recursive: true });
        expect(() =>
            emitContentIndex({
                contentBase: path.join(tmp, "empty"),
                config: config(tmp) as any,
            }),
        ).toThrow(/yielded no notes/);
    });
});

/**
 * The other open question — "not everything is a note" — as it actually
 * stands, which is not where the issue left it. `item-folders.yaml` is retired
 * and a folder is a note, so folders *are* recorded; a bundle is a
 * note too. What is genuinely absent from those records is a
 * Foundry **address**, and in both cases that absence is the right answer
 * rather than a gap:
 *
 * - a **homepage** compiles into no document at all (`NEVER_PACKED_TYPES`);
 * - a **folder** materialises in *every* pack holding a document that
 *   references it (`DERIVED_PACKED_TYPES`), so no one UUID identifies it,
 *   and emitting one would publish an `Item` UUID for a `Folder` at an id no
 *   document carries.
 *
 * Pinned here, at the record, because that is the level a pass driven by the
 * index reads — the membership of the two sets is asserted elsewhere, but that
 * a folder record carries an address and an id and *no* `foundry` block is the
 * fact such a pass would be built on.
 */
describe("a note that is in no one pack, or in none", () => {
    const packedConfig = (root: string) =>
        ({
            paths: { content: root, contentIndex: `${root}-out` },
            contentPackage: "sohl",
            foundryPackage: "sohl",
            skipDirectories: [],
            docEntryTypes: new Set<string>(),
        }) as any;

    it("records a folder with an address and an id, and no Foundry address", () => {
        note("Folders/Actors_actors.md", "type: folder\nshortcode: actors");
        const [record] = readIndex(emitContentIndex({ config: packedConfig(tmp) }).file);

        expect(record.type).toBe("folder");
        // Addressed and identified — it is a note like any other …
        expect(record.address.canonical).toBe("sohl-none-folder-actors");
        expect(record.id).toBeTruthy();
        // … but it belongs to no single pack, so it publishes no UUID.
        expect(record.foundry).toBeNull();
    });

    /*
     * "Truthy" was the whole of the assertion above, and a wrong id is truthy.
     * The value a consumer reads has to be the one the packs address,
     * so it is asserted against the emitted `Folder` document rather than
     * against a second derivation written out here — which is exactly the
     * mistake being fixed.
     */
    it("publishes the id the emitted Folder document carries", () => {
        note("Folders/Cookware_cookware.md", "type: folder\nshortcode: cookware");
        const [record] = readIndex(emitContentIndex({ config: packedConfig(tmp) }).file);

        const [folder] = collectFolderNotes(
            [{ frontmatter: { type: "folder", shortcode: "cookware" }, absPath: "/x.md" }],
            "sohl",
        );
        expect(record.id).toBe(folderDocument(folder, null, "Item", {})._id);
    });

    it("publishes a pinned folder id unchanged", () => {
        note("Folders/Actors_actors.md", "type: folder\nshortcode: actors\nid: ONXsqZAIZr2qzxTb");
        const [record] = readIndex(emitContentIndex({ config: packedConfig(tmp) }).file);

        expect(record.id).toBe("ONXsqZAIZr2qzxTb");
    });

    it("records a homepage the same way, for the opposite reason", () => {
        note("homepage.md", "type: homepage\nshortcode: home");
        const [record] = readIndex(emitContentIndex({ config: packedConfig(tmp) }).file);

        expect(record.type).toBe("homepage");
        expect(record.address).toBeTruthy();
        expect(record.foundry).toBeNull();
    });

    /*
     * The positive control, and the reason the two cases above read as
     * decisions rather than as accidents: a note type that *does* name one
     * document gets its UUID. A bundle is the other half of what was called
     * "not everything is a note" — it was configuration when the issue was
     * written and is a note — and it is addressed like
     * anything else, as an `Adventure`.
     */
    it("records a bundle with the Adventure it compiles into", () => {
        note("Vale.md", "name:\n  full: The Vale\ntype: bundle\nshortcode: vale");
        const [record] = readIndex(
            emitContentIndex({
                config: {
                    ...packedConfig(tmp),
                    packs: [
                        { name: "adventures", label: "A", type: "Adventure", default: true },
                        { name: "items", label: "I", type: "Item", system: "sohl", default: true },
                    ],
                },
            }).file,
        );

        expect(record.type).toBe("bundle");
        expect(record.foundry.none.uuid).toMatch(/^Compendium\.sohl\.adventures\.Adventure\./);
    });
});

describe("an item note is two records: the item, and its documentation", () => {
    /** A config whose Foundry identities let a UUID be derived. */
    const foundryConfig = (root: string) =>
        ({
            paths: { content: root, contentIndex: `${root}-out` },
            contentPackage: "sohl",
            foundryPackage: "sohl",
            skipDirectories: [],
            // The types whose prose compiles into a JournalEntry of its own;
            // `defineConfig` composes this once and every reader takes it from
            // there.
            docEntryTypes: new Set(["affliction"]),
        }) as any;

    /**
     * The two records a `Black_Death.md` compiles into, named rather than
     * unpacked positionally.
     *
     * The file is ordered by canonical address, and the scheme decides which of the two
     * sorts first: the item is now keyed under `sohl` and its documentation
     * under `none`, so `none` sorts ahead of `sohl` and the journal leads. The
     * order is asserted deliberately in its own case below; every other case
     * is about what each record *says*, so it asks for the record it means.
     */
    const pair = (file: string) => {
        const records = readIndex(file);
        expect(records).toHaveLength(2);
        return {
            item: records.find((r: any) => r.address?.canonical.includes("-sohl-")),
            doc: records.find((r: any) => r.address?.canonical.includes("-note-")),
        };
    };

    it("emits a second record for the documentation journal", () => {
        note("Black_Death.md", "type: affliction\nid: bd1\nshortcode: blkdth\nsohl: {}");

        const result = emitContentIndex({ config: foundryConfig(tmp) });
        const records = readIndex(result.file);

        // Ordered by canonical address, which is the only key the two records
        // do not share — and the journal's `none` sorts ahead of the
        // item's `sohl`. The order is arbitrary but it must be *stable*, which
        // is what the determinism case below is really about.
        expect(records.map((r) => r.type)).toEqual(["affliction", "affliction"]);
        // The counts are different numbers and are reported as such: an item
        // note is one note and two records.
        expect(result.notes).toBe(1);
        expect(result.records).toBe(2);
    });

    it("addresses the journal in its own right, sharing the page", () => {
        note("Black_Death.md", "type: affliction\nid: bd1\nshortcode: blkdth\nsohl: {}");
        const { item, doc } = pair(emitContentIndex({ config: foundryConfig(tmp) }).file);

        // The item is the `sohl` system's document; the journal is nobody's,
        // so it is keyed `none` — and stays `none` however many system blocks
        // the note grows, because there is only ever one of it.
        expect(item.address.canonical).toBe("sohl-sohl-affliction-blkdth");
        expect(doc.address.canonical).toBe("sohl-note-affliction-blkdth");
        // On the web the note renders as one page which *is* its documentation.
        expect(doc.address.slug).toBe(item.address.slug);
    });

    it("links the two records in both directions", () => {
        note("Black_Death.md", "type: affliction\nid: bd1\nshortcode: blkdth\nsohl: {}");
        const { item, doc } = pair(emitContentIndex({ config: foundryConfig(tmp) }).file);

        expect(item.documentation).toBe(doc.address.canonical);
        expect(doc.documents).toBe(item.address.canonical);
    });

    it("gives each record its own Foundry address", () => {
        note("Black_Death.md", "type: affliction\nid: bd1\nshortcode: blkdth\nsohl: {}");
        const { item, doc } = pair(emitContentIndex({ config: foundryConfig(tmp) }).file);

        // The item is a *system's* document, so its address is keyed by the
        // system that compiles it — a note may declare more than one. The
        // documentation journal belongs to the note format, not to a system,
        // so it carries no system key.
        expect(item.foundry.sohl.uuid).toContain(".Item.");
        expect(doc.foundry.note.uuid).toContain(".JournalEntry.");
        expect(item.foundry.sohl.uuid).not.toBe(doc.foundry.note.uuid);
        expect(doc.foundry.sohl).toBeUndefined();
    });

    /*
     * The rule in general: **for every entry the index gives an
     * identity to, it publishes both the `id` and the `uuid`.** The
     * documentation journal is a document with an id of its own — hashed from
     * the item's by `itemDocEntryId`, which is what the journals pass files it
     * under — and the record carried its UUID while saying nothing about the id
     * that UUID ends in. A consumer holding the record could read the id back
     * out of the UUID's last segment, which is a string operation on a value
     * whose shape is not the index's contract to keep.
     */
    it("publishes the journal's own id beside its UUID", () => {
        note("Black_Death.md", "type: affliction\nid: bd1\nshortcode: blkdth\nsohl: {}");
        const { item, doc } = pair(emitContentIndex({ config: foundryConfig(tmp) }).file);

        expect(doc.id).toBe(itemDocEntryId(item.id));
        // The identity the UUID names, so the two agree by construction.
        expect(doc.foundry.note.uuid.endsWith(`.${doc.id}`)).toBe(true);
        // Two documents, two ids: the journal is not the item.
        expect(doc.id).not.toBe(item.id);
    });

    it("does not copy the item's frontmatter onto the journal", () => {
        // The `sohl:` block describes the item; asserting it of the journal
        // would be false, and doubles the file to do it.
        note(
            "Black_Death.md",
            "type: affliction\nid: bd1\nshortcode: blkdth\nsohl:\n  contagion: 5",
        );
        const { item, doc } = pair(emitContentIndex({ config: foundryConfig(tmp) }).file);

        expect(item.sohl).toEqual({ contagion: 5 });
        expect(doc.sohl).toBeUndefined();
    });

    it("leaves a note that compiles to one document as one record", () => {
        note(
            "Guide.md",
            "shortcode: guide\nname: { full: Guide }\ntype: doc\nsubType: settingguide\ndata:\n  id: g1",
        );
        const records = readIndex(emitContentIndex({ config: foundryConfig(tmp) }).file);

        expect(records).toHaveLength(1);
        expect(records[0].documentation).toBeNull();
        expect(records[0]).toMatchObject({
            subType: "settingguide",
            address: { slug: "doc-guide" },
        });
    });

    it("orders an item's two records deterministically", () => {
        // They share a file and an id, so the canonical address is the only
        // key left to sort on — without it the order is a fact about the walk.
        note("Black_Death.md", "type: affliction\nid: bd1\nshortcode: blkdth\nsohl: {}");
        const a = fs.readFileSync(emitContentIndex({ config: foundryConfig(tmp) }).file, "utf8");
        const b = fs.readFileSync(emitContentIndex({ config: foundryConfig(tmp) }).file, "utf8");
        expect(a).toBe(b);
    });

    it("refuses a note that authors over a derived key", () => {
        note("Odd.md", "type: affliction\nid: o1\nshortcode: odd\ndocumentation: mine");
        expect(() => emitContentIndex({ config: foundryConfig(tmp) })).toThrow(/derived/);
    });
});

describe("configured Actor targets", () => {
    it("indexes each system's emitted pack for a dual-system being", () => {
        note("Actor.md", "type: being\nshortcode: actor\nname: { full: Actor }\nsohl: {}\nhm3: {}");
        const config = {
            paths: { content: tmp, contentIndex: `${tmp}-out` },
            contentPackage: "ensemble",
            foundryPackage: "harn-ensemble",
            skipDirectories: [],
            docEntryTypes: new Set(),
            packs: [
                { name: "actors-sohl", type: "Actor", system: "sohl" },
                { name: "actors-hm3", type: "Actor", system: "hm3" },
            ],
        } as any;
        const records = readIndex(emitContentIndex({ config }).file);
        const actor = records.find((record) => record.type === "being");
        expect(actor.foundry.sohl.uuid).toMatch(/^Compendium\.harn-ensemble\.actors-sohl\.Actor\./);
        expect(actor.foundry.hm3.uuid).toMatch(/^Compendium\.harn-ensemble\.actors-hm3\.Actor\./);
    });
});

describe("a note may declare more than one system", () => {
    const cfg = (root: string) =>
        ({
            paths: { content: root, contentIndex: `${root}-out` },
            contentPackage: "sohl",
            foundryPackage: "sohl",
            skipDirectories: [],
            docEntryTypes: new Set(["affliction"]),
        }) as any;

    it("keys a system's document by the system that compiles it", () => {
        // `harn-ensemble` carries 2,497 notes with both a `sohl:` and an `hm3:`
        // block, and each compiles into its own document of that system's type.
        // One `uuid` on the record cannot name two, so the address is keyed.
        note("Plague.md", "type: affliction\nid: p1\nshortcode: plague\nsohl: {}");
        // Asked for by type, not by position: an item note is two records and
        // the file is ordered by canonical address, where the journal's `none`
        // now sorts ahead of the item's `sohl`.
        const item = readIndex(emitContentIndex({ config: cfg(tmp) }).file).find((r: any) =>
            r.address?.canonical.includes("-sohl-"),
        )!;
        expect(Object.keys(item.foundry)).toEqual(["sohl"]);
        expect(item.foundry.sohl.uuid).toContain(".Item.");
    });

    it("keys a format document `none`, the word the specification uses", () => {
        // A macro, a journal or a scene is the note format's own document, and
        // the format calls that `none` — the address says so too.
        note("Roll.md", "type: macro\nid: m1\nshortcode: roll");
        const [macro] = readIndex(emitContentIndex({ config: cfg(tmp) }).file);
        // `none` is the specification's word for it — the same value the
        // canonical address carries in its `<system>` segment — so "belongs to
        // no system" and "nobody filled this in" are not the same shape.
        expect(macro.foundry.none.uuid).toContain(".Macro.");
        expect(macro.foundry.sohl).toBeUndefined();
    });
});

describe("published place government", () => {
    it("retains omitted, explicit null and canonical affiliation addresses in JSONL", () => {
        note(
            "Omitted.md",
            "type: place\nsubType: site\nshortcode: omitted\nname: {full: Omitted}\ndata: {}",
        );
        note(
            "Anarchy.md",
            "type: place\nsubType: site\nshortcode: anarchy\nname: {full: Anarchy}\ndata: {government: null}",
        );
        note(
            "Governed.md",
            "type: place\nsubType: site\nshortcode: governed\nname: {full: Governed}\ndata: {government: council}",
        );
        const records = collectContentIndex(tmp, { contentPackage: "demo", skipDirectories: [] });
        const published = serializeContentIndex(records)
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
        expect(published.find((record) => record.shortcode === "omitted").data).not.toHaveProperty(
            "government",
        );
        expect(
            published.find((record) => record.shortcode === "anarchy").data.government,
        ).toBeNull();
        expect(published.find((record) => record.shortcode === "governed").data.government).toEqual(
            { address: "demo-note-affiliation-council", anchor: null, anchorKind: null },
        );
    });
});
