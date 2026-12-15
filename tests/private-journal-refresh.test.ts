/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The content index derives a private journal's Foundry block again only where
 * a derived name changes one of its labels: a journal linking only notes whose
 * names the first pass already knew keeps its first-pass block.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../engine/note-name-full.mjs", async (importOriginal) => {
    const original = await importOriginal<typeof import("../engine/note-name-full.mjs")>();
    return { ...original, relabelsLinks: vi.fn(original.relabelsLinks) };
});

import { buildCompileCorpus } from "../engine/compile-corpus.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { foundryIdentities } from "../engine/foundry-entries.mjs";
import { relabelsLinks } from "../engine/note-name-full.mjs";
import { configFromData } from "../engine/pack-config.mjs";

let root: string;

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "journal-refresh-"));
    vi.mocked(relabelsLinks).mockClear();
});

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

function write(rel: string, fm: Record<string, unknown>, body = "Written prose.") {
    const file = path.join(root, "assets", "content", rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `---\n${YAML.stringify(fm)}---\n\n${body}\n`);
}

function config() {
    const data = {
        contentPackage: "refresh",
        packageKind: "modules",
        compatibility: { minimum: "14", verified: "14.367" },
        stats: { lastModifiedBy: "refreshproof0000" },
        skipDirectories: [],
        languages: { vyl: { tag: "art-x-vyl" }, tar: { tag: "art-x-tar" } },
        packs: [
            { name: "journals", type: "JournalEntry", default: true },
            { name: "gm-journals", type: "JournalEntry", private: true },
        ],
        publish: {},
    };
    const file = path.join(root, "package-build.config.yaml");
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "refresh" }));
    fs.writeFileSync(file, YAML.stringify(data));
    return configFromData(data, file);
}

/** The bodies the selection was asked about, with its answer for each. */
function asked(): Array<[string, boolean]> {
    return vi
        .mocked(relabelsLinks)
        .mock.calls.map((call, i) => [
            String(call[0]),
            Boolean(vi.mocked(relabelsLinks).mock.results[i].value),
        ]);
}

describe("the private-journal refresh", () => {
    it("asks only private journals, and rebuilds only the one a derived name relabels", () => {
        write("Realm.md", {
            type: "lore",
            shortcode: "realm",
            name: { full: "Realm" },
            data: { lang: "vyl" },
        });
        write("Town.md", {
            type: "lore",
            shortcode: "town",
            name: { vyl: ["Tora"], tar: ["Kesh"] },
            data: { parents: ["lore-realm"] },
        });
        const gm = (shortcode: string) => ({
            type: "doc",
            shortcode,
            name: { full: shortcode },
            tags: ["gm"],
            data: { pack: "gm-journals" },
        });
        write("Changed.md", gm("changed"), "# Visiting [[lore-town|]]\n\nText.");
        write("Unchanged.md", gm("unchanged"), "# Visiting [[lore-realm|]]\n\nText.");
        write(
            "Public.md",
            { type: "doc", shortcode: "public", name: { full: "Public" } },
            "See [[lore-town|]].",
        );
        const problems: object[] = [];
        indexRecordsFor({ config: config(), problems });
        expect(problems).toEqual([]);
        const answers = asked();
        expect(answers.find(([body]) => body.includes("lore-town"))?.[1]).toBe(true);
        expect(answers.find(([body]) => body.includes("lore-realm"))?.[1]).toBe(false);
        // The public note is never asked: its pages are seeded without labels.
        expect(answers.some(([body]) => body.includes("See [[lore-town|]]"))).toBe(false);
    });

    it("rebuilds a private note whose own derived name changed, without asking about its links", async () => {
        write("Realm.md", {
            type: "lore",
            shortcode: "realm",
            name: { full: "Realm" },
            data: { lang: "vyl" },
        });
        write(
            "Town.md",
            {
                type: "lore",
                shortcode: "town",
                name: { vyl: ["Tora"], tar: ["Kesh"] },
                tags: ["gm"],
                data: { parents: ["lore-realm"], pack: "gm-journals" },
            },
            "An opening about [[|]] itself.\n\n# Roads\n\nRead [the stamp]{#town-stamp} here.",
        );
        const resolved = config();
        const corpus = await buildCompileCorpus({
            config: resolved,
            contentBase: resolved.paths.content,
            skipDirectories: [],
            router: foundryIdentities(resolved).packRouter,
        });
        expect(corpus.problems).toEqual([]);
        const town = corpus.records.find(
            (record: any) => record.shortcode === "town" && !record.documents,
        );
        expect(town.name.full).toBe("Tora");
        // Rebuilt for its own name: its links are never weighed.
        expect(asked().some(([body]) => body.includes("[[|]]"))).toBe(false);
        const compiled = corpus.audiences.all.linkIndex.byShortcode.get("lore/town").anchorUuids;
        expect(compiled.$lead).toBeTruthy();
        expect(town.foundry.note.anchors).toEqual(compiled);
    });

    it("asks nothing where no derived name differs from the first pass", () => {
        write("River.md", { type: "lore", shortcode: "river", name: { vyl: ["Andara"] } });
        write(
            "Guide.md",
            {
                type: "doc",
                shortcode: "guide",
                name: { full: "Guide" },
                tags: ["gm"],
                data: { pack: "gm-journals" },
            },
            "# Visiting [[lore-river|]]\n\nText.",
        );
        const problems: object[] = [];
        indexRecordsFor({ config: config(), problems });
        expect(problems).toEqual([]);
        expect(vi.mocked(relabelsLinks)).not.toHaveBeenCalled();
    });
});
