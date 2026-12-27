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

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
    metadataFileName,
    metadataRelationships,
    metadataCacheDir,
    cachedMetadataFiles,
    loadForeignIndexes,
    newestVersionDir,
    noContentIndexPackages,
} from "../engine/metadata-index.mjs";
import { collectContentIndex, serializeContentIndex } from "../engine/content-index.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { settlementMarkdown } from "../engine/settlement-tables.mjs";
import { PACKAGEBUILD_PACKAGE } from "../engine/packages.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";
import { checkCohortData } from "../engine/cohort-data.mjs";
import { craftSkillExpense } from "../sohl/craft-expense.mjs";
import { normalizeChargen } from "../engine/chargen.mjs";
import { isGmNote, isDraftNote } from "../engine/note-vocabulary.mjs";

const LATEST = "https://github.com/HeroicLands/sohl/releases/latest/download/system.json";

describe("naming the published index", () => {
    it("is the content package's name, suffixed", () => {
        expect(metadataFileName("sohl")).toBe("sohl-metadata.jsonl");
        expect(metadataFileName("thalorna")).toBe("thalorna-metadata.jsonl");
    });
});

describe("which dependencies an index is fetched for", () => {
    const withRelationships = (relationships: unknown) => ({ relationships }) as never;

    // The whole point of the dependency set: `itemCatalog` says a dependency
    // supplies *items*, which is a different edge from citing its *addresses*.
    // `harn-ensemble` cites no address and references 324,016 items; a package
    // can equally cite addresses and need no items. Gating the index on the
    // catalogue flag would serve neither.
    it("takes every declared dependency, flagged or not", () => {
        const config = withRelationships({
            systems: [
                { id: "sohl", manifest: LATEST, itemCatalog: true },
                { id: "hm3", manifest: LATEST },
            ],
        });
        expect(metadataRelationships(config).map((r) => r.id)).toEqual(["sohl", "hm3"]);
    });

    it("covers modules as well as systems", () => {
        const config = withRelationships({
            systems: [{ id: "sohl", manifest: LATEST }],
            requires: [{ id: "thalorna", manifest: LATEST }],
        });
        expect(
            metadataRelationships(config)
                .map((r) => r.id)
                .sort(),
        ).toEqual(["sohl", "thalorna"]);
    });

    // You may cite what you depend on. `recommends` and `conflicts` are not
    // dependencies — a build that resolved through them would emit a link into
    // a package it does not require, which is a defect in the citing note.
    it("ignores kinds that are not dependencies", () => {
        const config = withRelationships({
            systems: [{ id: "sohl", manifest: LATEST }],
            recommends: [{ id: "nice-to-have", manifest: LATEST }],
            conflicts: [{ id: "rival", manifest: LATEST }],
        });
        expect(metadataRelationships(config).map((r) => r.id)).toEqual(["sohl"]);
    });

    it("carries the verified version through, so the fetch can pin", () => {
        const config = withRelationships({
            systems: [{ id: "sohl", manifest: LATEST, compatibility: { verified: "0.8.2" } }],
        });
        expect(metadataRelationships(config)[0].verified).toBe("0.8.2");
    });

    it("asks for nothing when a package depends on nothing", () => {
        // `sohl` is the base: a system depending on a module is backwards.
        expect(metadataRelationships({ relationships: {} } as never)).toEqual([]);
        expect(metadataRelationships({} as never)).toEqual([]);
    });

    // A module that `requires` thalorna so Foundry installs the base module,
    // and its content tree links nowhere — the dependency is for the Foundry
    // manifest only, and there is nothing here for `deps fetch` to fill.
    it("excludes a relationship declared `contentIndex: false`", () => {
        const config = withRelationships({
            requires: [
                { id: "thalorna", manifest: LATEST, contentIndex: false },
                { id: "kethira", manifest: LATEST },
            ],
        });
        expect(metadataRelationships(config).map((r) => r.id)).toEqual(["kethira"]);
    });
});

describe("which packages have no fetched content index", () => {
    const withRelationships = (relationships: unknown) => ({ relationships }) as never;

    it("is empty when nothing opts out", () => {
        const config = withRelationships({ requires: [{ id: "sohl", manifest: LATEST }] });
        expect(noContentIndexPackages(config)).toEqual(new Set());
    });

    it("names the package a `contentIndex: false` relationship declares", () => {
        const config = withRelationships({
            requires: [{ id: "thalorna", manifest: LATEST, contentIndex: false }],
        });
        expect(noContentIndexPackages(config)).toEqual(new Set(["thalorna"]));
    });

    it("keys by `contentPackage`, not the Foundry id, where they differ", () => {
        const config = withRelationships({
            requires: [
                {
                    id: "sohl-thalorna",
                    contentPackage: "thalorna",
                    manifest: LATEST,
                    contentIndex: false,
                },
            ],
        });
        expect(noContentIndexPackages(config)).toEqual(new Set(["thalorna"]));
    });

    it("walks every relationship kind, not only the citable ones", () => {
        const config = withRelationships({
            systems: [{ id: "a", contentIndex: false }],
            recommends: [{ id: "b", contentIndex: false }],
        });
        expect(noContentIndexPackages(config)).toEqual(new Set(["a", "b"]));
    });

    it("is empty for a package declaring no relationships", () => {
        expect(noContentIndexPackages({ relationships: {} } as never)).toEqual(new Set());
        expect(noContentIndexPackages({} as never)).toEqual(new Set());
    });
});

describe("reading the metadata cache", () => {
    let root: string;

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "cb-metadata-"));
    });
    afterEach(() => {
        fs.rmSync(root, { recursive: true, force: true });
    });

    const config = (cache: string) =>
        ({
            paths: { metadataCache: cache },
            relationships: { systems: [{ id: "sohl", manifest: LATEST }] },
        }) as never;

    /** A cached dependency, complete unless told otherwise. */
    function cache(id: string, version: string, body: string, { complete = true } = {}) {
        const dir = path.join(root, `${id}@${version}`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, metadataFileName(id)), body);
        if (complete)
            fs.writeFileSync(
                path.join(dir, ".complete"),
                JSON.stringify({ file: metadataFileName(id), sha256: null }),
            );
        return dir;
    }

    it("fails on a cold cache, naming the command that fills it", () => {
        // A compile must never reach the network: a build that downloads
        // silently is not reproducible and fails strangely offline.
        expect(() => cachedMetadataFiles(config(root))).toThrow(/package-build deps fetch/);
    });

    it("ignores a half-finished fetch", () => {
        // No stamp: a partial index resolves some addresses and fails others
        // for no visible reason, which is worse than resolving none.
        cache("sohl", "0.8.2", "{}\n", { complete: false });
        expect(() => cachedMetadataFiles(config(root))).toThrow(/package-build deps fetch/);
    });

    it("returns the cached index of a complete fetch", () => {
        cache("sohl", "0.8.2", '{"address":{"canonical":"sohl-none-doc-gear"}}\n');
        const files = cachedMetadataFiles(config(root));
        expect(files).toHaveLength(1);
        expect(path.basename(files[0])).toBe("sohl-metadata.jsonl");
    });

    it("uses the newest cached version when several are present", () => {
        cache("sohl", "0.8.2", "old\n");
        cache("sohl", "0.8.10", "new\n");
        const files = cachedMetadataFiles(config(root));
        expect(files).toHaveLength(1);
        expect(fs.readFileSync(files[0], "utf8")).toBe("new\n");
    });

    it("asks for nothing when a package depends on nothing", () => {
        expect(
            cachedMetadataFiles({ paths: { metadataCache: root }, relationships: {} } as never),
        ).toEqual([]);
    });
});

describe("choosing the newest of several cached versions", () => {
    /*
     * Shared by both version-keyed caches under `build/cache` — the content
     * index here and the item catalogue in `foreign-catalog.mjs`. Written
     * twice it was got wrong once: the catalogue sorted the directory names as
     * strings, which reports nothing, because every cached version is a
     * complete, stamped, valid artifact and the older one resolves fine.
     */
    const dirs = (...versions: string[]) => versions.map((v) => `/repo/build/cache/sohl@${v}`);

    it("compares segments numerically, not as strings", () => {
        // The bug: `"0.8.10" < "0.8.2"` as strings.
        expect(newestVersionDir(dirs("0.8.2", "0.8.10"))).toBe("/repo/build/cache/sohl@0.8.10");
        expect(newestVersionDir(dirs("0.8.10", "0.8.2"))).toBe("/repo/build/cache/sohl@0.8.10");
    });

    it("compares every segment that way, not only the last", () => {
        expect(newestVersionDir(dirs("0.9.0", "0.10.0"))).toBe("/repo/build/cache/sohl@0.10.0");
        expect(newestVersionDir(dirs("2.0.0", "10.0.0"))).toBe("/repo/build/cache/sohl@10.0.0");
    });

    it("orders more than two, whatever order they are listed in", () => {
        expect(newestVersionDir(dirs("0.8.10", "0.8.9", "0.8.2", "0.8.11"))).toBe(
            "/repo/build/cache/sohl@0.8.11",
        );
    });

    it("returns the only one when a single version is cached", () => {
        expect(newestVersionDir(dirs("0.8.2"))).toBe("/repo/build/cache/sohl@0.8.2");
    });
});

describe("where a dependency's index is cached", () => {
    it("is keyed by version, so a bump is a miss rather than an overwrite", () => {
        const config = { paths: { metadataCache: "/repo/build/cache/metadata" } } as never;
        expect(metadataCacheDir(config, "sohl", "0.8.2")).toBe(
            path.join("/repo/build/cache/metadata", "sohl@0.8.2"),
        );
    });
});

describe("resolving foreign addresses from cached indexes", () => {
    let root: string;

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "cb-foreign-idx-"));
    });
    afterEach(() => {
        fs.rmSync(root, { recursive: true, force: true });
    });

    /** One record per line, as the emitted index is. */
    function cacheIndex(id: string, version: string, records: unknown[]) {
        const dir = path.join(root, `${id}@${version}`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
            path.join(dir, metadataFileName(id)),
            records.map((r) => JSON.stringify(r)).join("\n") + "\n",
        );
        fs.writeFileSync(
            path.join(dir, ".complete"),
            JSON.stringify({ file: metadataFileName(id), sha256: null }),
        );
    }

    const config = () =>
        ({
            ...loadPackConfig(),
            paths: { metadataCache: root },
            relationships: { systems: [{ id: "thalorna", manifest: LATEST }] },
        }) as never;

    const record = (over: Record<string, unknown> = {}) => ({
        package: "thalorna",
        type: "affiliation",
        shortcode: "aerarimmpr",
        name: { full: "The Aerarium Imperii" },
        address: {
            slug: "affiliation-aerarimmpr",
            canonical: "thalorna-note-affiliation-aerarimmpr",
        },
        anchors: [],
        foundry: null,
        documentation: null,
        ...over,
    });

    /**
     * The entries a *fetched* index contributed.
     *
     * The toolchain's own files join every load unconditionally — they are an
     * npm dependency of every consumer, with nothing to declare and nothing to
     * fetch — so a case about what a cache contributed reads past them.
     */
    const fetched = (index: Map<string, { package?: string }>) =>
        [...index].filter(([, entry]) => entry.package !== PACKAGEBUILD_PACKAGE);

    it.each(["public", "gm", "draft"])(
        "preserves fetched character creation sources and visibility %s",
        (tag) => {
            const authoredTags = tag === "public" ? [] : [tag];
            const source = (type: string, shortcode: string, more: any = {}) =>
                record({
                    type,
                    shortcode,
                    address: {
                        canonical: `thalorna-note-${type}-${shortcode}`,
                        slug: `${type}-${shortcode}`,
                    },
                    ...more,
                });
            cacheIndex("thalorna", "0.1.0", [
                source("lore", "folk", {
                    subType: "culture",
                    tags: authoredTags,
                    data: {
                        occupations: [
                            {
                                key: "porter",
                                name: "Grain porter",
                                description: "Carries grain.",
                                occupationNote: {
                                    address: "thalorna-note-being-porter",
                                    anchor: null,
                                    anchorKind: null,
                                },
                                skills: [
                                    {
                                        address: "thalorna-note-skill-lifting",
                                        anchor: null,
                                        anchorKind: null,
                                    },
                                ],
                            },
                        ],
                    },
                }),
                source("doc", "guide", {
                    subType: "settingguide",
                    data: {
                        culture: {
                            address: "thalorna-note-lore-folk",
                            anchor: null,
                            anchorKind: null,
                        },
                    },
                }),
                source("place", "town", { name: { full: "Granary town" } }),
                source("being", "porter", { subType: "npc" }),
                source("skill", "lifting", { subType: "physical" }),
            ]);
            const foreign = loadForeignIndexes(config(), ["local"]).index;
            const culture = foreign.get("thalorna-note-lore-folk") as any;
            expect(culture).toMatchObject({
                shortcode: "folk",
                tags: authoredTags,
                gm: authoredTags.includes("gm"),
                draft: authoredTags.includes("draft"),
            });
            const note = {
                fm: {
                    type: "doc",
                    subType: "chargen",
                    shortcode: "creating",
                    data: {
                        culture: "thalorna-note-lore-folk",
                        guide: "thalorna-note-doc-guide",
                        origins: [{ key: "home", place: "thalorna-note-place-town" }],
                        tables: [{ key: "work", kind: "occupation", rows: [{ ref: "porter" }] }],
                    },
                },
            };
            const result = normalizeChargen(note, {
                index: {
                    contentPackage: "local",
                    types: new Set(Object.keys(NOTE_VOCABULARY)),
                    packages: new Set(["local", "thalorna"]),
                    addressHit: (key: string) => foreign.get(key),
                },
                isPublic: (entry: any) =>
                    !isGmNote(entry.fm ?? entry) && !isDraftNote(entry.fm ?? entry),
            });
            if (authoredTags.length) {
                expect(result.rows).toEqual([]);
                expect(
                    result.findings.some((finding: any) => finding.rule === "chargen.visibility"),
                ).toBe(true);
            } else {
                expect(result.findings).toEqual([]);
                expect(result.origins[0].name).toBe("Granary town");
                expect(result.rows[0]).toMatchObject({
                    name: "Grain porter",
                    occupationNote: "thalorna-note-being-porter",
                    skills: ["thalorna-note-skill-lifting"],
                });
            }
        },
    );

    it("retains craft skill expense rates from a declared dependency index", () => {
        const expense = { valuePerDay: 6, costPerDay: 2.5, hoursPerDay: 10 };
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "skill",
                subType: "craft",
                shortcode: "glas",
                address: { canonical: "thalorna-sohl-skill-glas", slug: "skill-glas" },
                sohl: { craft: { expense } },
            }),
        ]);
        const index = loadForeignIndexes(config(), ["sohl"]).index;
        expect(craftSkillExpense([], index, "glas")).toEqual(expense);
    });

    it("loads published entries without reference targets when only the index is needed", () => {
        cacheIndex("thalorna", "0.1.0", [record()]);
        const { docEntryTypes: _docEntryTypes, ...partial } = config() as Record<string, unknown>;
        const result = loadForeignIndexes(partial, ["sohl"], undefined, { references: false });
        expect(result.index.get("thalorna-note-affiliation-aerarimmpr")).toMatchObject({
            name: "The Aerarium Imperii",
        });
        expect(result.references.size).toBe(0);
        expect(result.stubs.size).toBe(0);
    });

    it("retains a dependency's declared English names", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "lore",
                subType: "culture",
                shortcode: "people",
                address: { canonical: "thalorna-note-lore-people", slug: "lore-people" },
                data: { english: { reading: "dun" } },
            }),
        ]);
        expect(
            loadForeignIndexes(config(), ["sohl"]).index.get("thalorna-note-lore-people"),
        ).toMatchObject({ english: { reading: "dun" } });
    });

    it("retains a dependency's demonyms, the note's own and each language's", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "lore",
                subType: "culture",
                shortcode: "people",
                name: {
                    full: "Viléria",
                    demonym: "Vilérian",
                    vyl: { full: "Vileira", demonym: "Vileiran" },
                },
                address: { canonical: "thalorna-note-lore-people", slug: "lore-people" },
            }),
        ]);
        expect(
            loadForeignIndexes(config(), ["sohl"]).index.get("thalorna-note-lore-people"),
        ).toMatchObject({
            name: "Viléria",
            demonym: "Vilérian",
            demonyms: { vyl: "Vileiran" },
            forms: { vyl: ["Vileira"] },
        });
    });

    it("retains published being movement profiles in dependency metadata", () => {
        const being = record({
            type: "being",
            subType: "creature",
            shortcode: "horse",
            name: { full: "Horse" },
            address: { canonical: "thalorna-note-being-horse", slug: "being-horse" },
            data: { movementProfiles: [{ medium: "terrestrial", feetPerRound: 30 }] },
        });
        cacheIndex("thalorna", "0.1.0", [being]);
        expect(
            loadForeignIndexes(config(), ["sohl"]).index.get("thalorna-note-being-horse"),
        ).toMatchObject({
            data: { movementProfiles: [{ medium: "terrestrial", feetPerRound: 30 }] },
        });
    });

    it("retains both culture appearance profiles in dependency metadata", () => {
        const vehicleAppearanceProfile = [
            {
                locomotion: "floating",
                fields: {
                    form: { round_hull: 1 },
                    material: { wood: 1 },
                },
            },
        ];
        const appearanceProfile = { frame: { light: 1 } };
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "lore",
                subType: "culture",
                address: { canonical: "thalorna-note-lore-culture", slug: "lore-culture" },
                data: { appearanceProfile, vehicleAppearanceProfile },
            }),
        ]);
        expect(
            loadForeignIndexes(config(), ["sohl"]).index.get("thalorna-note-lore-culture"),
        ).toMatchObject({ data: { appearanceProfile, vehicleAppearanceProfile } });
    });

    it("includes fetched settlement facts in polity tables", () => {
        const crown = record({ subType: "polity", data: {} });
        const place = record({
            type: "place",
            subType: "settlement",
            shortcode: "vale",
            name: { full: "Vale" },
            address: { canonical: "thalorna-note-place-vale", slug: "place-vale" },
            data: {
                government: "thalorna-note-affiliation-aerarimmpr",
                population: { actual: 100 },
                type: "village",
                market: "local",
                notes: "A village.",
            },
        });
        cacheIndex("thalorna", "0.1.0", [crown, place]);
        const local = {
            package: "sohl",
            type: "affiliation",
            subType: "polity",
            shortcode: "crown",
            data: {},
        };
        const child = { ...crown, data: { parents: ["sohl-note-affiliation-crown"] } };
        cacheIndex("thalorna", "0.1.0", [child, place]);
        const foreign = loadForeignIndexes(config(), ["sohl"]).index;
        expect(
            settlementMarkdown(local, [local, ...foreign.values()], { recursive: true }),
        ).toContain("place-vale");
    });

    it("retains vehicle facts and nested references from a dependency", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "vehicle",
                shortcode: "cart",
                name: { full: "Cart" },
                address: { canonical: "thalorna-note-vehicle-cart", slug: "vehicle-cart" },
                data: {
                    family: "Cart",
                    size: 1,
                    capacity: 0.5,
                    occupants: [{ address: "thalorna-note-being-horse", role: "draft_animal" }],
                    movementProperties: [
                        {
                            medium: "terrestrial",
                            label: "oar",
                            crew: 12,
                            rates: [{ prob: 1, distance: 0, distUnit: "feet", timeUnit: "hour" }],
                        },
                    ],
                },
            }),
        ]);
        const entry = loadForeignIndexes(config(), ["sohl"]).index.get(
            "thalorna-note-vehicle-cart",
        )!;
        expect(entry.data).toMatchObject({
            family: "Cart",
            size: 1,
            capacity: 0.5,
            movementProperties: [
                {
                    medium: "terrestrial",
                    label: "oar",
                    crew: 12,
                    rates: [{ prob: 1, distance: 0, distUnit: "feet", timeUnit: "hour" }],
                },
            ],
            occupants: [
                {
                    address: { type: "being", shortcode: "horse" },
                    role: "draft_animal",
                },
            ],
        });
    });

    it("keys every record by its canonical address", () => {
        cacheIndex("thalorna", "0.1.0", [record()]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        expect(fetched(index).map(([key]) => key)).toEqual([
            "thalorna-note-affiliation-aerarimmpr",
        ]);
    });

    it("carries a foreign language skill's name lists and every skill's data whole", () => {
        const names = {
            pattern: "{given} {clan}",
            given: { female: ["Ara"], male: ["Oren"] },
            clan: ["Vale"],
        };
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "skill",
                subType: "language",
                shortcode: "tongue",
                address: { canonical: "thalorna-note-skill-tongue", slug: "skill-tongue" },
                data: { names },
            }),
            record({
                type: "skill",
                subType: "physical",
                shortcode: "other",
                address: { canonical: "thalorna-note-skill-other", slug: "skill-other" },
                data: { templatePriority: null },
            }),
        ]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        expect(index.get("thalorna-note-skill-tongue")?.data).toEqual({ names });
        expect(index.get("thalorna-note-skill-other")?.data).toEqual({ templatePriority: null });
    });

    // The bug that killed the vendored manifest: SoHL's committed copy held
    // 2,101 entries whose address was the old name-derived form, so every link
    // it rendered resolved at build time and 404'd for the reader. A URL
    // derived from the fetched address cannot drift from what the producer
    // publishes.
    it("derives the page URL from the address and the package base", () => {
        cacheIndex("thalorna", "0.1.0", [record()]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        expect(index.get("thalorna-note-affiliation-aerarimmpr")!.url).toBe(
            "/thalorna/affiliation-aerarimmpr/",
        );
    });

    it("carries the name and the type a consumer renders with", () => {
        cacheIndex("thalorna", "0.1.0", [record()]);
        const entry = loadForeignIndexes(config(), ["sohl"]).index.get(
            "thalorna-note-affiliation-aerarimmpr",
        )!;
        expect(entry.name).toBe("The Aerarium Imperii");
        expect(entry.type).toBe("affiliation");
        expect(entry.package).toBe("thalorna");
    });

    it("carries an authored population and leaves older indexes without a figure", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({ data: { population: { actual: 1200 } } }),
            record({
                shortcode: "unfigured",
                address: {
                    slug: "affiliation-unfigured",
                    canonical: "thalorna-note-affiliation-unfigured",
                },
            }),
        ]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        expect(index.get("thalorna-note-affiliation-aerarimmpr")?.population).toEqual({
            actual: 1200,
        });
        expect(index.get("thalorna-note-affiliation-unfigured")?.population).toBeUndefined();
    });

    it("defaults indexed item blocks to the note type and keeps system overrides", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "weapongear",
                shortcode: "blade",
                address: { slug: "weapongear-blade", canonical: "thalorna-note-weapongear-blade" },
                sohl: { system: { weight: 3 } },
                hm3: { type: "missilegear", system: { weight: 4 } },
            }),
        ]);
        const entry = loadForeignIndexes(config(), ["sohl", "hm3"]).index.get(
            "thalorna-note-weapongear-blade",
        )!;
        expect(entry.sohl).toEqual({ type: "weapongear", system: { weight: 3 } });
        expect(entry.hm3).toEqual({ type: "missilegear", system: { weight: 4 } });
        expect(entry.itemRecord.sohl).not.toHaveProperty("type");
    });

    it("preserves malformed cached item blocks and values for located validation", () => {
        for (const [shortcode, hm3] of [
            ["badblock", "missilegear"],
            ["badtype", { type: ["missilegear"] }],
        ] as const) {
            cacheIndex("thalorna", "0.1.0", [
                record({
                    type: "weapongear",
                    shortcode,
                    address: {
                        slug: `weapongear-${shortcode}`,
                        canonical: `thalorna-note-weapongear-${shortcode}`,
                    },
                    hm3,
                }),
            ]);
            const entry = loadForeignIndexes(config(), ["hm3"]).index.get(
                `thalorna-note-weapongear-${shortcode}`,
            )!;
            expect(entry.hm3).toEqual(hm3);
            expect(entry.itemRecord.hm3).toEqual(hm3);
        }
    });

    it("preserves an explicitly unknown settlement population", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "place",
                subType: "settlement",
                address: { slug: "place-aerarimmpr", canonical: "thalorna-note-place-aerarimmpr" },
                data: { population: { actual: null } },
            }),
        ]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        const entry = [...index.values()].find((item: any) => item.type === "place");
        expect(entry?.population).toEqual({ actual: null });
    });

    // A note compiling into two systems' documents holds a block per system,
    // and the key's own system segment says which one this address names.
    it("resolves an existing foreign page's none-system identity without a Foundry journal", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "skill",
                shortcode: "sword",
                address: { slug: "skill-sword", canonical: "thalorna-sohl-skill-sword" },
                foundry: { sohl: { uuid: "Compendium.thalorna.items.Item.sword" } },
            }),
        ]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        expect(index.get("thalorna-note-skill-sword")).toMatchObject({
            url: "/thalorna/skill-sword/",
            type: "skill",
        });
        expect(index.get("thalorna-note-skill-sword").uuid).toBeUndefined();
        expect(index.get("thalorna-sohl-skill-sword").uuid).toBe(
            "Compendium.thalorna.items.Item.sword",
        );
    });

    it("reads a cached documentation record with a doc-prefixed type", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "docskill",
                shortcode: "sword",
                address: { slug: "skill-sword", canonical: "thalorna-none-docskill-sword" },
                documents: "thalorna-sohl-skill-sword",
                foundry: {
                    none: { uuid: "Compendium.thalorna.journals.JournalEntry.sword" },
                },
            }),
        ]);
        const { index } = loadForeignIndexes(config(), ["sohl"]);
        expect(index.get("thalorna-note-skill-sword")).toMatchObject({
            type: "skill",
            url: "/thalorna/skill-sword/",
            uuid: "Compendium.thalorna.journals.JournalEntry.sword",
        });
    });

    it("resolves cohort members by the runtime shortcode in a fetched actor record", () => {
        const actor = (shortcode: string) =>
            record({
                type: "being",
                shortcode,
                address: {
                    slug: `being-${shortcode}`,
                    canonical: `thalorna-sohl-being-${shortcode}`,
                },
                sohl: { system: { shortcode: "scout" } },
                foundry: { sohl: { uuid: `Compendium.thalorna.actors.Actor.${shortcode}` } },
            });
        const cohort = (shortcode: string) => ({
            type: "cohort",
            shortcode: "party",
            sohl: {},
            data: { members: [{ shortcode, role: "member" }] },
        });
        cacheIndex("thalorna", "0.1.0", [actor("guide")]);
        const foreign = loadForeignIndexes(config(), ["sohl"]);
        for (const index of [
            { foreign },
            { foreign: foreign.index, foreignReferences: foreign.references },
        ]) {
            expect(checkCohortData(cohort("scout"), { index })).toEqual([]);
            expect(checkCohortData(cohort("guide"), { index })[0].message).toContain(
                "does not resolve",
            );
        }
        cacheIndex("thalorna", "0.1.0", [actor("guide"), actor("guard")]);
        const collision = loadForeignIndexes(config(), ["sohl"]);
        expect(
            checkCohortData(cohort("scout"), { index: { foreign: collision } })[0].message,
        ).toContain("ambiguous");
    });

    it("takes the uuid of the system the address names", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({
                type: "being",
                shortcode: "grod",
                address: { slug: "being-grod", canonical: "thalorna-sohl-being-grod" },
                foundry: {
                    sohl: { uuid: "Compendium.thalorna.actors-sohl.Actor.aaa" },
                    hm3: { uuid: "Compendium.thalorna.actors-hm3.Actor.bbb" },
                },
            }),
        ]);
        const entry = loadForeignIndexes(config(), ["sohl"]).index.get("thalorna-sohl-being-grod")!;
        expect(entry.uuid).toBe("Compendium.thalorna.actors-sohl.Actor.aaa");
        expect(
            loadForeignIndexes(config(), ["sohl"]).index.get("thalorna-hm3-being-grod")?.uuid,
        ).toBe("Compendium.thalorna.actors-hm3.Actor.bbb");
    });

    // A package is authoritative in its own addresses and never resolves them
    // through a fetched index — which is also what stops a cycle forming.
    it("ignores a cached index for a package this build publishes", () => {
        cacheIndex("thalorna", "0.1.0", [record()]);
        const { index, packages } = loadForeignIndexes(config(), ["thalorna"]);
        expect(fetched(index)).toEqual([]);
        expect(packages.has("thalorna")).toBe(false);
    });

    it("reports an unreadable line rather than failing the load", () => {
        const dir = path.join(root, "thalorna@0.1.0");
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, metadataFileName("thalorna")), "{ not json\n");
        fs.writeFileSync(
            path.join(dir, ".complete"),
            JSON.stringify({ file: metadataFileName("thalorna"), sha256: null }),
        );
        const { index, stale } = loadForeignIndexes(config(), ["sohl"]);
        expect(fetched(index)).toEqual([]);
        expect(stale[0].package).toBe("thalorna");
    });

    // A pack-only dependency — Foundry addresses and no site, which `kethira`
    // is by licensing — has no base and must stay citable by UUID. Demanding
    // one would make its documents unaddressable from anywhere, which is worse
    // than rendering the prose unlinked.
    it("still resolves a package it has no base for, without a URL", () => {
        cacheIndex("thalorna", "0.1.0", [
            record({ foundry: { sohl: { uuid: "Compendium.x.items.Item.aaa" } } }),
        ]);
        const { index, stale } = loadForeignIndexes(config(), ["sohl"], {});
        const entry = index.get("thalorna-note-affiliation-aerarimmpr")!;
        expect(stale).toEqual([]);
        expect(entry.url).toBeUndefined();
        expect(index.get("thalorna-sohl-affiliation-aerarimmpr")?.uuid).toBe(
            "Compendium.x.items.Item.aaa",
        );
    });

    it("retains a dependency stub as a typed reference without a destination", () => {
        const tree = path.join(root, "remote-tree");
        const local = path.join(root, "local-tree");
        fs.mkdirSync(tree);
        fs.mkdirSync(local);
        const note = (code: string, body: string) =>
            `---\ntype: being\nsubType: creature\nshortcode: ${code}\nname:\n  full: ${code}\ndata: {}\n---\n${body}`;
        fs.writeFileSync(path.join(tree, "stub.md"), note("stub", ""));
        fs.writeFileSync(
            path.join(tree, "full.md"),
            note("full", "\nA creature.\n").replace(
                "data: {}",
                "data:\n  movementProfiles:\n    - medium: aerial\n      leaguesPerWatch: 1.5",
            ),
        );
        fs.writeFileSync(path.join(local, "stub.md"), note("localstub", ""));
        const serialized = serializeContentIndex(
            collectContentIndex(tree, { contentPackage: "remote", skipDirectories: [] }),
        );
        const records = serialized
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
        expect(records.find((record) => record.shortcode === "stub")).toMatchObject({
            package: "remote",
            type: "being",
            subType: "creature",
            address: null,
        });
        const dir = path.join(root, "remote@1.0.0");
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, metadataFileName("remote")), serialized);
        fs.writeFileSync(
            path.join(dir, ".complete"),
            JSON.stringify({ file: metadataFileName("remote"), sha256: null }),
        );
        const resolved = {
            ...loadPackConfig(),
            contentPackage: "local",
            paths: { metadataCache: root },
            relationships: { requires: [{ id: "remote", manifest: LATEST }] },
        } as never;
        const foreign = loadForeignIndexes(resolved, ["local"], {});
        const index = buildLinkIndex(local, { config: resolved, skipDirectories: [], foreign });
        expect(index.addressHit("local-note-being-localstub")).toBeDefined();
        expect(index.addressHit("remote-sohl-being-full")).toBeDefined();
        expect(index.addressHit("remote-note-being-stub")).toMatchObject({
            type: "being",
            subType: "creature",
        });
        foreign.stubs.set("remote-sohl-being-full", { type: "being", name: "Stub" });
        expect(index.addressHit("remote-sohl-being-full")).toBe(
            foreign.index.get("remote-sohl-being-full"),
        );
        expect(index.addressHit("remote-note-lore-stub")).toBeUndefined();
        expect(index.addressHit("remote-note-being-missing")).toBeUndefined();
        expect(index.addressHit("undeclared-note-being-stub")).toBeUndefined();
        expect(index.shortcodeHit("being", "stub")).toBeNull();
        expect(index.resolveAddress("remote-note-being-stub")).toBeUndefined();
        const cast = [
            "local-note-being-localstub",
            "remote-sohl-being-full",
            "remote-note-being-stub",
            "remote-note-lore-stub",
            "remote-note-being-missing",
            "undeclared-note-being-stub",
            "remote-note-being-stub#section",
        ];
        const findings = lintNote(
            { file: "scenario.md", raw: "", fm: { type: "scenario", data: { cast } } },
            {
                schemas: { scenario: [] },
                vocabulary: NOTE_VOCABULARY,
                index,
            },
        ).filter((finding) => finding.message.includes("data.cast"));
        expect(findings).toHaveLength(4);
        expect(findings.map((finding) => finding.message).join("\n")).toContain(
            "remote-note-being-missing",
        );
        expect(findings.map((finding) => finding.message).join("\n")).toContain(
            "remote-note-lore-stub",
        );
        expect(foreign.references.get("remote-note-being-stub")).toMatchObject({
            subType: "creature",
        });
        expect(foreign.references.get("remote-note-being-full")).toMatchObject({
            subType: "creature",
        });
        expect(records.find((record) => record.shortcode === "full")).toMatchObject({
            data: { movementProfiles: [{ medium: "aerial", leaguesPerWatch: 1.5 }] },
        });
        expect(foreign.references.has("remote-note-being-missing")).toBe(false);
        expect(foreign.references.has("remote-note-lore-stub")).toBe(false);
        expect(foreign.index.has("remote-note-being-stub")).toBe(false);
        expect(foreign.index.has("remote-sohl-being-full")).toBe(true);
        expect(foreign.index.get("remote-sohl-being-full")?.url).toBeUndefined();
        expect(foreign.references.get("remote-note-being-stub")).not.toHaveProperty("uuid");
        expect(foreign.references.get("remote-note-being-stub")).not.toHaveProperty("url");
    });

    it("excludes a record with no address from destinations", () => {
        cacheIndex("thalorna", "0.1.0", [record({ address: null })]);
        expect(fetched(loadForeignIndexes(config(), ["sohl"]).index)).toEqual([]);
    });

    // package-build is an npm dependency of every consumer rather than a
    // Foundry package, so there is no release archive to fetch and nothing to
    // declare. The special case is the acquisition alone: the records join the
    // index like any other package's, and every lookup stays one path.
    it("folds the toolchain's own files in, with nothing declared and no cache", () => {
        // A configuration declaring no dependency at all, and a cache that was
        // never filled: neither is a failure mode for this one package.
        const bare = {
            ...loadPackConfig(),
            paths: { metadataCache: root },
            relationships: {},
        } as never;
        const { index, packages, stale } = loadForeignIndexes(bare, ["sohl"]);
        expect(stale).toEqual([]);
        expect(packages.has(PACKAGEBUILD_PACKAGE)).toBe(true);
        const entry = index.get("packagebuild-none-image-skillbnr")!;
        expect(entry.package).toBe(PACKAGEBUILD_PACKAGE);
        expect(entry.asset.path).toBe("images/banners/skillbnr.webp");
    });

    it("gives those entries no page URL and no uuid, having neither", () => {
        const bare = {
            ...loadPackConfig(),
            paths: { metadataCache: root },
            relationships: {},
        } as never;
        const entry = loadForeignIndexes(bare, ["sohl"]).index.get(
            "packagebuild-none-image-skillbnr",
        )!;
        expect(entry.url).toBeUndefined();
        expect(entry.uuid).toBeUndefined();
    });
});
