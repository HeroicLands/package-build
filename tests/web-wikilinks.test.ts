/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { slugify, resolveWebWikilinks, frontmatterWikilinks } from "../engine/wikilinks.mjs";

/**
 * A stand-in KB index. `index` holds the addresses — `section/slug`,
 * `type/shortcode`, and the canonical `package-type-shortcode`.
 */
function makeCtx(overrides: Record<string, unknown> = {}) {
    const shock = { url: "/rules/sohl-shock/", name: "Shock" };
    const climb = { url: "/skill/climbing/", name: "Climbing" };
    return {
        index: new Map<string, object>([
            ["rules/sohl-shock", shock],
            ["doc/shock", shock], // type/shortcode
            ["skill/climbing", climb],
            ["skill/climb", climb], // type/shortcode
            // In Foundry the item and its documentation are two documents; on
            // the KB the item note *is* its documentation, so the build indexes
            // `doc<type>` as an alias of the same page.
            ["docskill/climb", climb],
            // The canonical addresses the real index carries alongside those,
            // and what a written target expands to before lookup. A
            // `doc` note is `none`; a skill's Item is `sohl` and its page is
            // the `none`-addressed `docskill`.
            ["sohl-note-doc-shock", shock],
            ["sohl-sohl-skill-climb", climb],
            ["sohl-note-skill-climb", climb],
        ]),
        collide: new Set<string>(["doc/coma"]),
        // The build seeds this with the real types *and* the virtual
        // `doc<type>` qualifier of every item type (see build-kb-content.mjs).
        contentTypes: new Set<string>(["doc", "skill", "creature"]),
        // The package a link defaults to when it names none, and the
        // packages a fully qualified one may name — without the latter the
        // four-segment form does not parse as an address at all.
        contentPackage: "sohl",
        packages: new Set<string>(["sohl", "thalorna", "adventure"]),
        type: "doc",
        errors: [] as object[],
        src: "rules/Bleeding.md",
        ...overrides,
    };
}

/**
 * The markup an unresolved link renders as.
 *
 * Mirrors the pack compiler's `unresolvedLink`, deliberately character for
 * character: one authored link must look the same on both surfaces, and a
 * literal here is what makes a divergence show up as a failing test rather
 * than as two builds quietly disagreeing.
 */
const unresolved = (text: string, target: string) =>
    `<span class="sohl-unresolved-link" title="Unresolved link: ${target}">` + `${text}</span>`;

/**
 * A finding's identity, without the fields that only locate it.
 *
 * Every error also carries the authored `link`, its `occurrence` and
 * the page's `src`, so a diagnostic can name a line and column. Those are
 * asserted where they are the subject (`unresolved-address.test.ts`); here what
 * matters is which note, which target, and which class.
 */
const findings = (ctx: { errors: Record<string, unknown>[] }) =>
    ctx.errors.map(({ file, target, reason }) => ({ file, target, reason }));

describe("slugify (KB heading/anchor slug)", () => {
    it("lowercases and hyphenates, trimming stray separators", () => {
        expect(slugify("Shock State Index")).toBe("shock-state-index");
        expect(slugify("Affliction vs. Trauma")).toBe("affliction-vs-trauma");
    });

    it("leaves an already-slugged anchor unchanged", () => {
        expect(slugify("blood-loss-advance-test")).toBe("blood-loss-advance-test");
    });
});

describe("resolveWebWikilinks", () => {
    it("locates each attribute finding at the same authored link", () => {
        const ctx = makeCtx();
        resolveWebWikilinks("[[doc-shock|Shock]]{bad key=one key=two}", ctx);
        expect(ctx.errors).toMatchObject([
            { rule: "content.attribute-assignment-invalid", occurrence: 1 },
            { rule: "content.attribute-key-duplicate", occurrence: 1 },
        ]);
    });
    it("uses readable cues in book Markdown without HTML spans", () => {
        const draft = { url: "/rules/sohl-shock/", name: "Shock", draft: true };
        const ctx = makeCtx({
            output: "book",
            index: new Map([
                ["doc/shock", draft],
                ["sohl-note-doc-shock", draft],
            ]),
        });
        expect(resolveWebWikilinks("[[doc/shock|Shock]]", ctx)).toBe(
            "[Shock](/rules/sohl-shock/) (draft)",
        );
        expect(resolveWebWikilinks("| [[doc/missing|Missing]] |", ctx)).toBe(
            "| Missing (unresolved link) |",
        );
        expect(ctx.errors).toHaveLength(1);
    });

    it("resolves type/shortcode to the target's KB url", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("see [[doc/shock|the rules]]", ctx)).toBe(
            "see [the rules](/rules/sohl-shock/)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("treats `doc<type>` as an alias of the item's own page", () => {
        const ctx = makeCtx();
        // The item and its documentation are one page here, so both qualifiers
        // land on the same URL — the same authored link that addresses two
        // separate documents in Foundry.
        expect(resolveWebWikilinks("[[docskill/climb|Climbing]]", ctx)).toBe(
            "[Climbing](/skill/climbing/)",
        );
        expect(resolveWebWikilinks("[[skill/climb|Climbing]]", ctx)).toBe(
            "[Climbing](/skill/climbing/)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("keeps an anchor on `doc<type>` an ordinary in-page anchor", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[docskill/climb#crafting|how it is made]]", ctx)).toBe(
            "[how it is made](/skill/climbing/#crafting)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("reports an unlabelled link, keeping the author's prose", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("worsens the [[Shock State]]", ctx)).toBe(
            `worsens the ${unresolved("Shock State", "Shock State")}`,
        );
        expect(findings(ctx)).toEqual([
            { file: "rules/Bleeding.md", target: "Shock State", reason: "unlabelled" },
        ]);
    });

    it("appends a section anchor for a cross-page section link", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("the [[doc/shock#shock-state-index|Index]]", ctx)).toBe(
            "the [Index](/rules/sohl-shock/#shock-state-index)",
        );
    });

    it("renders a same-page section link as a bare anchor href", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("see [[#course-test|the Course Test]]", ctx)).toBe(
            "see [the Course Test](#course-test)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("crosses content directories to another KB section", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("a [[skill/climb|Climbing]] test", ctx)).toBe(
            "a [Climbing](/skill/climbing/) test",
        );
    });

    it("accepts a table-escaped pipe", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("| [[doc/shock\\|Shock]] |", ctx)).toBe(
            "| [Shock](/rules/sohl-shock/) |",
        );
    });

    it("falls back to the target's own name for an address with no label", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[doc/shock|]]", ctx)).toBe("[Shock](/rules/sohl-shock/)");
    });

    it("falls back to the name for the hyphen form too", () => {
        // `type-shortcode` is the canonical address, so it is no more
        // display text than `type/shortcode` is.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[doc-shock|]]", ctx)).toBe("[Shock](/rules/sohl-shock/)");
    });

    it("keeps a hyphenated unlabelled target as the prose the author wrote", () => {
        // `Grukar-ahk` is a note *name*, not `type-shortcode`. It resolves
        // nowhere now — there is no name namespace left — but the author's
        // words still stand in the rendered sentence.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("the [[Grukar-ahk]] raid", ctx)).toBe(
            `the ${unresolved("Grukar-ahk", "Grukar-ahk")} raid`,
        );
        expect(findings(ctx)).toEqual([
            { file: "rules/Bleeding.md", target: "Grukar-ahk", reason: "unlabelled" },
        ]);
    });

    it("reports a qualified target whose key does not exist", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[doc/nosuch|X]]", ctx)).toBe(unresolved("X", "doc/nosuch"));
        expect(ctx.errors).toHaveLength(1);
        expect(ctx.errors[0]).toMatchObject({ reason: "unresolved" });
    });

    it("fails an unresolved hyphen-qualified target", () => {
        // Leaving the hyphen form as prose while any linkable package
        // was invisible here: `[[creature-grkrahk]]` is a real note in the
        // `thalorna` package, and nothing in the syntax separated it from a
        // typo. The manifest settles it now, and the other two resolvers never
        // made the allowance — so the address fails, and the message names the
        // missing manifest as one of the two possible corrections.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[creature-grkrahk|the Ahk]]", ctx)).toBe(
            unresolved("the Ahk", "creature-grkrahk"),
        );
        expect(findings(ctx)).toEqual([
            { file: "rules/Bleeding.md", target: "creature-grkrahk", reason: "unresolved" },
        ]);
    });

    // A hyphenated *name* is not an address, and there is no second namespace
    // it could be instead — so it is a finding either way, differing only in
    // which one.
    it("reports a hyphenated *name* written as an address", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[Grukar-ahk|the Grukar]]", ctx)).toBe(
            unresolved("the Grukar", "Grukar-ahk"),
        );
        expect(findings(ctx)).toEqual([
            { file: "rules/Bleeding.md", target: "Grukar-ahk", reason: "not-an-address" },
        ]);
    });

    it("resolves the hyphen form across types, as the packs do", () => {
        // The source note is a `doc` and the target a `skill`: an address
        // crosses types, which is exactly what it is for.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("a [[skill-climb|Climbing]] test", ctx)).toBe(
            "a [Climbing](/skill/climbing/) test",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("resolves the hyphen form of `doc<type>` to the item's own page", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[docskill-climb|Climbing]]", ctx)).toBe(
            "[Climbing](/skill/climbing/)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("carries an anchor through a hyphen-qualified target", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[skill-climb#crafting|how]]", ctx)).toBe(
            "[how](/skill/climbing/#crafting)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("reports a short address two packages both publish", () => {
        // Claimed by two, it names neither, and the author writes the
        // package-qualified form.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("a [[doc-coma|Coma]] state", ctx)).toBe(
            `a ${unresolved("Coma", "doc-coma")} state`,
        );
        expect(ctx.errors[0]).toMatchObject({ reason: "ambiguous" });
    });

    it("reports an unlabelled target rather than treating it as external", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("the [[Empire of Tanvur]] rode", ctx)).toBe(
            `the ${unresolved("Empire of Tanvur", "Empire of Tanvur")} rode`,
        );
        expect(findings(ctx)).toEqual([
            { file: "rules/Bleeding.md", target: "Empire of Tanvur", reason: "unlabelled" },
        ]);
    });

    it("reports the same target differently once a label declares it an address", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("the [[Empire of Tanvur|Tanvurans]] rode", ctx)).toBe(
            `the ${unresolved("Tanvurans", "Empire of Tanvur")} rode`,
        );
        expect(findings(ctx)).toEqual([
            { file: "rules/Bleeding.md", target: "Empire of Tanvur", reason: "not-an-address" },
        ]);
    });

    it("reports an unknown prefix as naming no known type", () => {
        // A vault path is not an address in any package, and there is no other
        // namespace it could name — so it is a finding rather than prose. A
        // slash is unconditionally a qualifier, so the class is `unknown-type`
        // rather than `not-an-address`: the same reading the link checker has
        // always had, which the site build now shares.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[Setting/Creatures/Folk/Grukar|Grukar]]", ctx)).toBe(
            unresolved("Grukar", "Setting/Creatures/Folk/Grukar"),
        );
        expect(findings(ctx)).toEqual([
            {
                file: "rules/Bleeding.md",
                target: "Setting/Creatures/Folk/Grukar",
                reason: "unknown-type",
            },
        ]);
    });
});

/**
 * Cross-package resolution through the link manifest.
 *
 * `creature-grkrahk` is the real case: a Bestiary page addresses a note that
 * lives in the `thalorna` package. Before the manifest nothing in the syntax
 * separated that from a typo, so the address had to be tolerated and lost its
 * href; both halves of that trade are exercised here.
 */
describe("cross-package addresses (link manifest)", () => {
    // Keyed canonically, because reaching another package needs the fully
    // qualified form: a short address names *this* package and never
    // falls through to a vendored manifest.
    const foreign = new Map<string, object>([
        [
            "thalorna-sohl-creature-grkrahk",
            {
                url: "/thalorna/creature/grukar-ahk/",
                name: "Grukar-ahk",
                package: "thalorna",
            },
        ],
        // The same address a local entry also claims, to prove precedence.
        ["thalorna-sohl-skill-climb", { url: "/thalorna/skill/stale/", name: "Stale" }],
        ["skill/climb", { url: "/thalorna/skill/stale/", name: "Stale" }],
    ]);

    it("renders a foreign address as a real link", () => {
        const ctx = makeCtx({ foreign });
        expect(
            resolveWebWikilinks("the [[thalorna-sohl-creature-grkrahk|Grukar-ahk]] spawn", ctx),
        ).toBe("the [Grukar-ahk](/thalorna/creature/grukar-ahk/) spawn");
        expect(ctx.errors).toHaveLength(0);
    });

    it("uses the foreign document's name when the link carries no label", () => {
        const ctx = makeCtx({ foreign });
        expect(resolveWebWikilinks("[[thalorna-sohl-creature-grkrahk|]]", ctx)).toBe(
            "[Grukar-ahk](/thalorna/creature/grukar-ahk/)",
        );
    });

    it("prefers the local index — a live build outranks a vendored manifest", () => {
        const ctx = makeCtx({ foreign, type: null });
        expect(resolveWebWikilinks("[[skill-climb|]]", ctx)).toBe("[Climbing](/skill/climbing/)");
    });

    it("fails an address that resolves nowhere", () => {
        const ctx = makeCtx({ foreign });
        expect(resolveWebWikilinks("[[creature-notreal|Nope]]", ctx)).toBe(
            unresolved("Nope", "creature-notreal"),
        );
        expect(findings(ctx)).toEqual([
            {
                file: "rules/Bleeding.md",
                target: "creature-notreal",
                reason: "unresolved",
            },
        ]);
    });

    it("fails the same address with no manifest vendored at all", () => {
        // Tolerating this would mean: with `thalorna`
        // invisible, a correct cross-package link is indistinguishable from a
        // typo. But the pack compilers and the link checker failed it anyway,
        // so the tolerance only meant one authored link got two verdicts. The
        // missing manifest is named in the message instead.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[creature-notreal|Nope]]", ctx)).toBe(
            unresolved("Nope", "creature-notreal"),
        );
        expect(findings(ctx)).toEqual([
            {
                file: "rules/Bleeding.md",
                target: "creature-notreal",
                reason: "unresolved",
            },
        ]);
    });

    it("renders an address with no page as its name, not a dead href", () => {
        // A pack-only package publishes Foundry addresses and no web pages,
        // so its entries carry no `path`. The address is real — this
        // is not a typo — but there is nothing to link to, so the reader gets
        // the document's name as prose and the build does not fail.
        const packOnly = new Map<string, object>([
            [
                "adventure-sohl-creature-wolf",
                {
                    name: "Dire Wolf",
                    uuid: "Compendium.sohl-adventure.items.Item.abc",
                    package: "adventure",
                },
            ],
        ]);
        const ctx = makeCtx({ foreign: packOnly });
        expect(resolveWebWikilinks("a [[adventure-sohl-creature-wolf|]] howls", ctx)).toBe(
            "a Dire Wolf howls",
        );
        expect(ctx.errors).toHaveLength(0);
    });

    it("keeps the author's label for an address with no page", () => {
        const packOnly = new Map<string, object>([
            ["adventure-sohl-creature-wolf", { name: "Dire Wolf", package: "adventure" }],
        ]);
        const ctx = makeCtx({ foreign: packOnly });
        expect(resolveWebWikilinks("a [[adventure-sohl-creature-wolf|grey wolf]]", ctx)).toBe(
            "a grey wolf",
        );
        expect(ctx.errors).toHaveLength(0);
    });

    it("marks and reports a target that is not an address", () => {
        // A worldbuilding placeholder naming no type. It is *marked*, so the
        // author can see it went nowhere, and reported, because there
        // is no namespace left for a bare name to be in.
        const ctx = makeCtx({ foreign });
        expect(resolveWebWikilinks("[[Some Unwritten Place|there]]", ctx)).toBe(
            unresolved("there", "Some Unwritten Place"),
        );
        expect(findings(ctx)).toEqual([
            {
                file: "rules/Bleeding.md",
                target: "Some Unwritten Place",
                reason: "not-an-address",
            },
        ]);
    });
});

// A dead `#anchor` fails the pack build and `package-build links` already —
// the web resolver is the one surface that joined it onto a URL unchecked.
describe("a `#section` the target does not declare", () => {
    it("reports a cross-page anchor the target's own anchor set does not have", () => {
        // `climb` is shared by every key the default index carries for it, so
        // setting its `anchors` once answers for `skill/climb`,
        // `skill-climb` and every other spelling the same way.
        const ctx = makeCtx();
        (ctx.index.get("skill/climb") as { anchors?: Set<string> }).anchors = new Set(["crafting"]);
        expect(resolveWebWikilinks("[[skill/climb#no-such-section|Text]]", ctx)).toBe(
            unresolved("Text", "skill/climb"),
        );
        expect(ctx.errors[0]).toMatchObject({
            reason: "unknown-anchor",
            anchor: "no-such-section",
        });
    });

    it("resolves a cross-page anchor the target's anchor set does have", () => {
        const ctx = makeCtx();
        (ctx.index.get("skill/climb") as { anchors?: Set<string> }).anchors = new Set(["crafting"]);
        expect(resolveWebWikilinks("[[skill/climb#crafting|how]]", ctx)).toBe(
            "[how](/skill/climbing/#crafting)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("refuses an anchor naming one of the target's events, local or foreign", () => {
        const ctx = makeCtx();
        (ctx.index.get("skill/climb") as { eventAnchors?: Set<string> }).eventAnchors = new Set([
            "founding",
        ]);
        expect(resolveWebWikilinks("[[skill/climb#founding|Text]]", ctx)).toBe(
            unresolved("Text", "skill/climb"),
        );
        expect(ctx.errors[0]).toMatchObject({ reason: "event-anchor", anchor: "founding" });

        const foreign = new Map<string, object>([
            [
                "thalorna-sohl-creature-grkrahk",
                {
                    url: "/thalorna/creature/grukar-ahk/",
                    name: "Grukar-ahk",
                    anchors: {},
                    noteAnchors: [{ slug: "founding", kind: "event" }],
                },
            ],
        ]);
        const other = makeCtx({ foreign });
        resolveWebWikilinks("[[thalorna-sohl-creature-grkrahk#founding|X]]", other);
        expect(other.errors[0]).toMatchObject({ reason: "event-anchor" });
    });

    it("reports a cross-page anchor against a foreign manifest's anchor map", () => {
        // A fetched manifest publishes `{slug: uuid}`, not a `Set` — the same
        // shape the pack build reads to resolve a cross-package `@UUID`.
        const foreign = new Map<string, object>([
            [
                "thalorna-sohl-creature-grkrahk",
                {
                    url: "/thalorna/creature/grukar-ahk/",
                    name: "Grukar-ahk",
                    anchors: { lair: "uuid-1" },
                },
            ],
        ]);
        const ctx = makeCtx({ foreign });
        expect(
            resolveWebWikilinks("[[thalorna-sohl-creature-grkrahk#no-such-section|X]]", ctx),
        ).toBe(unresolved("X", "thalorna-sohl-creature-grkrahk"));
        expect(ctx.errors[0]).toMatchObject({
            reason: "unknown-anchor",
            anchor: "no-such-section",
        });
    });

    it("keeps a pack-only target's present behaviour — no page, so no anchor check", () => {
        // An asset-like target: it resolves and has no body, so there is
        // nothing to check the anchor against, and nothing changes for it.
        const packOnly = new Map<string, object>([
            [
                "adventure-sohl-creature-wolf",
                { name: "Dire Wolf", uuid: "Compendium.sohl-adventure.items.Item.abc" },
            ],
        ]);
        const ctx = makeCtx({ foreign: packOnly });
        expect(resolveWebWikilinks("a [[adventure-sohl-creature-wolf#lair|]] howls", ctx)).toBe(
            "a Dire Wolf howls",
        );
        expect(ctx.errors).toHaveLength(0);
    });

    it("reports a same-page anchor this page's own anchor set does not have", () => {
        const ctx = makeCtx({ anchors: new Set(["course-test"]) });
        expect(resolveWebWikilinks("see [[#no-such-section|the Test]]", ctx)).toBe(
            `see ${unresolved("the Test", "")}`,
        );
        expect(ctx.errors[0]).toMatchObject({
            reason: "unknown-anchor",
            anchor: "no-such-section",
        });
    });

    it("resolves a same-page anchor this page's own anchor set does have", () => {
        const ctx = makeCtx({ anchors: new Set(["course-test"]) });
        expect(resolveWebWikilinks("see [[#course-test|the Course Test]]", ctx)).toBe(
            "see [the Course Test](#course-test)",
        );
        expect(ctx.errors).toEqual([]);
    });

    it("does not check a same-page anchor when the page's own set is unknown", () => {
        // No `ctx.anchors` at all — the caller never computed one — reads as
        // nothing to check against, exactly as before this existed.
        const ctx = makeCtx();
        expect(resolveWebWikilinks("see [[#course-test|the Course Test]]", ctx)).toBe(
            "see [the Course Test](#course-test)",
        );
        expect(ctx.errors).toEqual([]);
    });
});

describe("a package declared `contentIndex: false`", () => {
    // A module that `requires` thalorna so Foundry installs the base module,
    // and its content tree links nowhere — there is no fetched index for the
    // site build to resolve a wikilink into it against.
    it("fails a qualified link into it, naming `no-content-index`", () => {
        const ctx = makeCtx({ noIndexPackages: new Set(["thalorna"]) });
        expect(resolveWebWikilinks("[[thalorna-sohl-creature-grkrahk|Grukar-ahk]]", ctx)).toBe(
            unresolved("Grukar-ahk", "thalorna-sohl-creature-grkrahk"),
        );
        expect(findings(ctx)).toEqual([
            {
                file: "rules/Bleeding.md",
                target: "thalorna-sohl-creature-grkrahk",
                reason: "no-content-index",
            },
        ]);
    });

    it("leaves a link into a different package unaffected", () => {
        const ctx = makeCtx({ noIndexPackages: new Set(["thalorna"]) });
        expect(resolveWebWikilinks("[[skill-climb|Climbing]]", ctx)).toBe(
            "[Climbing](/skill/climbing/)",
        );
        expect(ctx.errors).toHaveLength(0);
    });
});

/**
 * Marking an unresolved link.
 *
 * A link that resolves nowhere keeps the author's text — dropping it would
 * rewrite the sentence — but it is marked, so a reader can tell a link was
 * meant and an author can find it. The pack compiler has always done this for
 * compiled Foundry prose; these cases are the website half of the same rule.
 */
describe("an unresolved link is marked, not silently plain", () => {
    it("escapes the author's text and the target", () => {
        // The span is raw HTML in a markdown document, so anything interpolated
        // into it has to be escaped — an unresolved link is the one path where
        // authored text becomes markup rather than content.
        const ctx = makeCtx();
        expect(resolveWebWikilinks('[[a<b>&"c|x<y>&"z]]', ctx)).toBe(
            '<span class="sohl-unresolved-link" ' +
                'title="Unresolved link: a&lt;b&gt;&amp;&quot;c">' +
                "x&lt;y&gt;&amp;&quot;z</span>",
        );
    });

    it("leaves a resolved link untouched", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("[[doc/shock|Shock]]", ctx)).toBe("[Shock](/rules/sohl-shock/)");
        expect(resolveWebWikilinks("[[doc/shock|Shock]]", ctx)).not.toContain(
            "sohl-unresolved-link",
        );
    });

    it("does not mark a resolved address that merely has no page", () => {
        // The reverse error, and the costlier one: a pack-only package
        // publishes Foundry addresses and no pages, so the address *resolved*
        // and the author did nothing wrong. Marking it would report correct
        // content as a mistake.
        const packOnly = new Map<string, object>([
            ["adventure-sohl-creature-wolf", { name: "Dire Wolf", package: "adventure" }],
        ]);
        const ctx = makeCtx({ foreign: packOnly });
        const out = resolveWebWikilinks("a [[adventure-sohl-creature-wolf|]] howls", ctx);
        expect(out).toBe("a Dire Wolf howls");
        expect(out).not.toContain("sohl-unresolved-link");
    });

    it("marks a link inside a table cell without breaking the row", () => {
        // Inline HTML is legal in a cell; a `|` would not be, so the markup
        // must not introduce one.
        const ctx = makeCtx();
        const out = resolveWebWikilinks("| [[Nowhere At All]] |", ctx);
        expect(out).toBe(`| ${unresolved("Nowhere At All", "Nowhere At All")} |`);
        expect(out.split("|")).toHaveLength(3);
    });
});

describe("a code fence is verbatim", () => {
    it("leaves a nested array literal in a fence alone", () => {
        const ctx = makeCtx();
        const src = [
            "See [[doc/shock|the rules]].",
            "",
            "```js",
            "const first = grid[[0]];",
            "```",
        ].join("\n");
        const out = resolveWebWikilinks(src, ctx);
        expect(out).toContain("const first = grid[[0]];");
        expect(out).toContain("[the rules](/rules/sohl-shock/)");
        expect(ctx.errors).toEqual([]);
    });

    it("leaves an inline code span alone", () => {
        const ctx = makeCtx();
        expect(resolveWebWikilinks("write `grid[[0]]` here", ctx)).toBe("write `grid[[0]]` here");
    });
});

describe("frontmatterWikilinks", () => {
    it("finds a wikilink authored in a nested frontmatter value", () => {
        expect(
            frontmatterWikilinks({
                type: "polity",
                government: {
                    summary:
                        "A warlord protecting the spawn-chamber of a fertile " +
                        "[[thalorna-sohl-creature-grkrahk|Grukar-ahk]]; nominally sovereign.",
                },
            }),
        ).toEqual([
            {
                path: "government.summary",
                link: "[[thalorna-sohl-creature-grkrahk|Grukar-ahk]]",
            },
        ]);
    });

    it("reports a link in a top-level string, a list, and a list of maps", () => {
        expect(
            frontmatterWikilinks({
                description: "See [[doc-shock]].",
                aliases: ["plain", "[[doc-shock|Shock]]"],
                rows: [{ note: "and [[skill-climb]]" }],
            }),
        ).toEqual([
            { path: "description", link: "[[doc-shock]]" },
            { path: "aliases.1", link: "[[doc-shock|Shock]]" },
            { path: "rows.0.note", link: "[[skill-climb]]" },
        ]);
    });

    it("reports every link in one value, in reading order", () => {
        expect(frontmatterWikilinks({ summary: "[[a-one]] then [[b-two|Two]]" })).toEqual([
            { path: "summary", link: "[[a-one]]" },
            { path: "summary", link: "[[b-two|Two]]" },
        ]);
    });

    it("passes clean frontmatter, and non-string values, without complaint", () => {
        expect(
            frontmatterWikilinks({
                type: "polity",
                weight: 12,
                published: true,
                when: new Date("2026-08-20T00:00:00Z"),
                name: { full: "Kingdom of Grukarholm" },
                tags: ["ankaris", "grukarholm"],
                empty: null,
            }),
        ).toEqual([]);
    });

    it("is not fooled by a lone bracket pair or an unclosed link", () => {
        expect(
            frontmatterWikilinks({
                a: "an array literal grid[0] and a [single] bracket",
                b: "an unclosed [[doc-shock",
            }),
        ).toEqual([]);
    });

    it("answers for absent or non-object frontmatter", () => {
        expect(frontmatterWikilinks(undefined)).toEqual([]);
        expect(frontmatterWikilinks(null)).toEqual([]);
        expect(frontmatterWikilinks("not frontmatter")).toEqual([]);
    });
});
