/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A note answers to the Address of each system document it makes.** A being
 * with `sohl` and `hm3` blocks is reached as `<package>-sohl-being-<shortcode>`
 * and as `<package>-hm3-being-<shortcode>`, and a link to either opens that
 * system's Actor.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { afterAll, describe, expect, it } from "vitest";

import { systemDocumentAddresses } from "../engine/address.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { buildWikilinkIndex, convertWikilinks } from "../engine/wikilinks.mjs";

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "system-addresses-")));
afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const hero = {
    type: "being",
    subType: "creature",
    shortcode: "hero",
    name: { full: "Hero" },
    sohl: {},
    hm3: { type: "creature" },
};

describe("the system Addresses of a note", () => {
    it("names every system whose block the note carries, an empty block included", () => {
        expect(systemDocumentAddresses("demo", "being", "hero", hero)).toEqual([
            "demo-sohl-being-hero",
            "demo-hm3-being-hero",
        ]);
    });

    it("names no system whose block is absent or null", () => {
        expect(systemDocumentAddresses("demo", "being", "hero", { ...hero, hm3: null })).toEqual([
            "demo-sohl-being-hero",
        ]);
        expect(systemDocumentAddresses("demo", "place", "town", { sohl: {} })).toEqual([]);
    });
});

describe("the link index", () => {
    it("files a being under its HM3 Address as well as its SoHL Address", () => {
        fs.writeFileSync(
            path.join(ROOT, "package.json"),
            JSON.stringify({ name: "demo", version: "1.0.0" }),
        );
        const config = configFromData(
            {
                contentPackage: "demo",
                packageKind: "modules",
                compatibility: { minimum: "14", verified: "14.367" },
                stats: { lastModifiedBy: "sysaddresses0000" },
                packs: [{ name: "journals", type: "JournalEntry", default: true }],
            },
            path.join(ROOT, "package-build.config.yaml"),
        );
        const content = path.join(ROOT, "content");
        fs.mkdirSync(content, { recursive: true });
        fs.writeFileSync(
            path.join(content, "hero.md"),
            `---\n${YAML.stringify(hero)}---\n\nA hero of the realm.\n`,
        );
        const parsed = new Map();
        const records = indexRecordsFor({ contentBase: content, config, parsed });
        const index = buildLinkIndex(content, { config, records, parsed });
        for (const address of [
            "demo-note-being-hero",
            "demo-sohl-being-hero",
            "demo-hm3-being-hero",
        ])
            expect(index.addressHit(address)?.fm?.shortcode).toBe("hero");
    });
});

describe("a link in a compiled pack", () => {
    const index = buildWikilinkIndex(
        [
            {
                type: "being",
                id: "hero000000000000",
                shortcode: "hero",
                name: "Hero",
                pack: "actors-sohl",
                systemPacks: { sohl: "actors-sohl", hm3: "actors-hm3" },
            },
            {
                type: "being",
                id: "lone000000000000",
                shortcode: "lone",
                name: "Lone",
                pack: "actors-sohl",
                systemPacks: { sohl: "actors-sohl" },
            },
        ],
        "demo",
    );
    const convert = (source: string) =>
        convertWikilinks(source, { type: "doc", id: "page000000000000", index });

    it("opens the SoHL Actor for a SoHL Address", () => {
        expect(convert("[[demo-sohl-being-hero|Hero]]").markdown).toBe(
            "@UUID[Compendium.demo.actors-sohl.Actor.hero000000000000]{Hero}",
        );
    });

    it("opens the HM3 Actor for an HM3 Address", () => {
        expect(convert("[[demo-hm3-being-hero|Hero]]").markdown).toBe(
            "@UUID[Compendium.demo.actors-hm3.Actor.hero000000000000]{Hero}",
        );
    });

    it("opens no document for a system whose block the note does not carry", () => {
        expect(convert("[[demo-hm3-being-lone|Lone]]").markdown).not.toContain("@UUID");
    });
});
