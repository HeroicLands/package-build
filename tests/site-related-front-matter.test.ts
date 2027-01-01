/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A note's Related card lists the notes its front matter names.
 *
 * Each Address a note declares in its front matter is a link, beside the
 * wikilinks in its body. A generated section that already lists a pair keeps
 * it out of the card on that page. Whatever the page's public front matter
 * withholds names nothing: a private reference, a secret membership and the
 * social ties to it, a secret item model, a scenario entry players do not see,
 * and a note tagged `gm`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { defineConfig } from "../index.mjs";
import { buildSite, gatesFailed } from "../engine/site-build.mjs";
import { prepareTreeSqlTables } from "../engine/sql-tables.mjs";
import { readMatter } from "../engine/note-matter.mjs";
import { builtPages } from "./helpers/built-pages";

let root: string;

function note(rel: string, frontmatter: string, body = "Prose.\n") {
    const file = path.join(root, "assets/content", rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `---\n${frontmatter.trim()}\n---\n\n${body}`);
}

const entry = (title: string, slug: string, type: string) => ({
    title,
    url: `/demo/${slug}/`,
    type,
});

let pages: Record<string, string> = {};

function related(slug: string): any {
    return readMatter(pages[`${slug}.md`]).data.related;
}

beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "cb-related-fm-"));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sandbox", version: "1.0.0" }),
    );

    note("homepage.md", "type: homepage\nshortcode: root\nname: { full: The Demo }", "Welcome.\n");

    // A work naming a place as its subject: the place's page lists the work
    // under "In song and story", so only the work's own card names the place.
    note("Places/Ford.md", "type: place\nshortcode: ford\nname: { full: Ford }");
    note(
        "Lore/Lay.md",
        "type: lore\nsubType: literature\nshortcode: lay\nname: { full: Lay of the Ford }\ndata:\n  form: epic\n  subjects: [place-ford]",
    );

    // A place naming its parent: the parent's "Within" section lists it.
    note("Places/Vale.md", "type: place\nshortcode: vale\nname: { full: Vale }");
    note(
        "Places/Hill.md",
        "type: place\nshortcode: hill\nname: { full: Hill }\ndata:\n  parents: [place-vale]",
    );

    // A field with no generated section: the species and the homes of a
    // being. The species is also linked in the prose, and one home is private.
    note("Lore/Elves.md", "type: lore\nshortcode: elves\nname: { full: Elves }");
    note("Places/Glade.md", "type: place\nshortcode: glade\nname: { full: Glade }");
    note("Places/Vault.md", "type: place\nshortcode: vault\nname: { full: Vault }");
    note(
        "Beings/Ash.md",
        "type: being\nshortcode: ash\nname: { full: Ash }\ndata:\n  species: lore-elves\n  homes:\n    - place-glade\n    - { ref: place-vault, secret: true }",
        "An elf of the [[lore-elves|elves]].\n",
    );
    note(
        "Beings/Birch.md",
        "type: being\nshortcode: birch\nname: { full: Birch }\ndata:\n  species: lore-elves",
    );
    note("Lore/Silence.md", "type: lore\nshortcode: silence\nname: { full: Silence }");

    // A secret membership, and a social tie to a body the being secretly
    // belongs to. The public page withholds both.
    note("Groups/Cabal.md", "type: affiliation\nshortcode: cabal\nname: { full: The Cabal }");
    note("Groups/Lodge.md", "type: affiliation\nshortcode: lodge\nname: { full: The Lodge }");
    note(
        "Beings/Mole.md",
        "type: being\nshortcode: mole\nname: { full: Mole }\ndata:\n  affiliations:\n    affiliation-cabal: { secret: true }",
    );
    note(
        "Beings/Spy.md",
        "type: being\nshortcode: spy\nname: { full: Spy }\ndata:\n  affiliations:\n    affiliation-lodge: { secret: true }\n  socialTies:\n    affiliation-lodge: friend",
    );

    // A secret item model: the system block's entry with the same key is
    // withheld with it.
    note(
        "Skills/Stealth.md",
        "type: skill\nsubType: physical\nshortcode: stealth\nname: { full: Stealth }",
    );
    note(
        "Beings/Thief.md",
        "type: being\nshortcode: thief\nname: { full: Thief }\ndata:\n  items:\n    - { key: stealth, model: { ref: skill-stealth, secret: true } }\nsohl:\n  items:\n    - { key: stealth, model: skill-stealth }",
    );

    // A scenario without the gm tag: players do not see its twist, so the
    // twist's cast is withheld.
    note("Beings/Traitor.md", "type: being\nshortcode: traitor\nname: { full: Traitor }");
    note(
        "Scenarios/Ambush.md",
        "type: scenario\nsubType: adventure\nshortcode: ambush\nname: { full: The Ambush }\ndata:\n  scenes:\n    - id: S1\n      role: adventure\n      obstacles:\n        - { id: T1, kind: twist, cast: [being-traitor] }",
    );

    // A note tagged gm, named by a public being.
    note("Lore/Plot.md", "type: lore\nshortcode: plot\nname: { full: Plot }\ntags: [gm]");
    note(
        "Beings/Oak.md",
        "type: being\nshortcode: oak\nname: { full: Oak }\ndata:\n  species: lore-plot",
    );

    const config = defineConfig({
        rootDir: root,
        contentPackage: "demo",
        foundryPackage: "demo",
        packageKind: "modules",
        compatibility: { minimum: "14.359" },
        stats: { lastModifiedBy: "demobuilder0000" },
        packs: [
            { name: "items", type: "Item" },
            { name: "journals", type: "JournalEntry" },
        ],
        publish: { address: { prefix: "kb/" } },
    });
    const result = buildSite({
        config,
        sqlTables: await prepareTreeSqlTables(config.paths.content, {
            skipDirectories: config.skipDirectories,
            config,
            audience: "all",
            populationAudience: "public",
        }),
    });
    pages = Object.fromEntries(
        Object.entries(builtPages(result)).map(([name, text]) => [name.replace(/^kb\//, ""), text]),
    );
    expect(gatesFailed(result.gates)).toBe(false);
});

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("front-matter references in the Related card", () => {
    const lay = entry("Lay of the Ford", "lore-lay", "lore");
    const ford = entry("Ford", "place-ford", "place");

    it("lists a subject on the work's page", () => {
        expect(related("lore-lay").mentions).toEqual([ford]);
    });

    it("leaves a work off its subject's card, which the generated section lists", () => {
        expect(pages["place-ford.md"]).toContain("In song and story");
        expect(related("place-ford")).toBeUndefined();
        expect(lay.title).toBe("Lay of the Ford");
    });

    it("lists a field reference on the naming note and as a backlink on the target", () => {
        expect(related("being-birch").mentions).toEqual([entry("Elves", "lore-elves", "lore")]);
        expect(related("lore-elves").backlinks).toEqual([
            entry("Ash", "being-ash", "being"),
            entry("Birch", "being-birch", "being"),
        ]);
        expect(related("place-glade").backlinks).toEqual([entry("Ash", "being-ash", "being")]);
    });

    it("lists a destination once when the prose also links it", () => {
        expect(related("being-ash").mentions).toEqual([
            entry("Elves", "lore-elves", "lore"),
            entry("Glade", "place-glade", "place"),
        ]);
    });

    it("keeps a child off its parent's card where the parent's Within section lists it", () => {
        expect(pages["place-vale.md"]).toContain("Within");
        expect(related("place-hill").mentions).toEqual([entry("Vale", "place-vale", "place")]);
        expect(related("place-vale")).toBeUndefined();
    });

    it("adds no edge for a private reference", () => {
        expect(related("place-vault")).toBeUndefined();
        expect(related("being-ash").mentions).not.toContainEqual(
            entry("Vault", "place-vault", "place"),
        );
    });

    it("adds no edge for a secret membership, on either page", () => {
        expect(related("being-mole")).toBeUndefined();
        expect(related("affiliation-cabal")).toBeUndefined();
    });

    it("adds no edge for a social tie the public page withholds", () => {
        expect(related("being-spy")).toBeUndefined();
        expect(related("affiliation-lodge")).toBeUndefined();
    });

    it("adds no edge for a secret item model or its system entry", () => {
        expect(related("being-thief")).toBeUndefined();
        expect(related("skill-stealth")).toBeUndefined();
    });

    it("adds no edge for the cast of a twist in a scenario without the gm tag", () => {
        expect(related("scenario-ambush")).toBeUndefined();
        expect(related("being-traitor")).toBeUndefined();
    });

    it("adds no edge to a note tagged gm", () => {
        expect(related("being-oak")).toBeUndefined();
        const plot = pages["lore-plot.md"];
        if (plot !== undefined) expect(readMatter(plot).data.related).toBeUndefined();
    });

    it("writes nothing on a note nothing connects", () => {
        expect(related("lore-silence")).toBeUndefined();
    });
});
