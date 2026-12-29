/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The `hm3/` half of the toolchain**.
 *
 * `sohl/` was the only system half this package had, so no note could compile
 * an HM3 document however its frontmatter was written. These tests hold the
 * second half: its note-type → document-subtype map, its item vocabulary and
 * builders, its two compilers, and — the point of the exercise — the fact that
 * one note carrying both blocks becomes two documents, each shaped and stamped
 * for its own system.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import log from "loglevel";

import { defineConfig } from "../content-config.mjs";
import { configFromData, loadPackConfig } from "../engine/pack-config.mjs";
import { itemArt } from "../engine/item-registry.mjs";
import { documentSubtype, mapsNoteType, noteTypesFor } from "../engine/document-subtypes.mjs";
import { KNOWN_DOCUMENT_SUBTYPE_MAPS } from "../engine/note-claims.mjs";
import { compilerFor } from "../engine/generate.mjs";
import { Bundles } from "../engine/bundles.mjs";
import { HM3_DOCUMENT_SUBTYPES } from "../hm3/document-subtypes.mjs";
import { HM3_ITEM_BUILDERS } from "../hm3/item-builders.mjs";
import { HM3_DEFAULT_ITEM_ART } from "../hm3/default-item-art.mjs";
import { HM3_ITEM_FIELDS } from "../hm3/item-fields.mjs";
import { Hm3Items } from "../hm3/items.mjs";
import { Hm3Actors } from "../hm3/actors.mjs";
import { SOHL_DOCUMENT_SUBTYPES } from "../sohl/document-subtypes.mjs";
import { ITEM_BUILDERS } from "../sohl/item-builders.mjs";
import { Items } from "../sohl/items.mjs";
import { Actors } from "../sohl/actors.mjs";
import { resolveSchemaArtifact } from "../engine/schema-check.mjs";
import { contentPackage } from "../engine/content-package.mjs";
import { loadItemsMap } from "../engine/actor-compiler.mjs";
import { fetchCatalogFromPath } from "../engine/foreign-catalog.mjs";

import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";
/* ---------------------------------------------------------------------- */
/*  The map                                                                */
/* ---------------------------------------------------------------------- */

describe("HM3_DOCUMENT_SUBTYPES — the second declaration", () => {
    it("is declared for the `hm3` system and reads the `hm3:` block", () => {
        expect(HM3_DOCUMENT_SUBTYPES.system).toBe("hm3");
        expect(HM3_DOCUMENT_SUBTYPES.block).toBe("hm3");
    });

    it("joins the maps this toolchain ships, beside SoHL's", () => {
        expect(KNOWN_DOCUMENT_SUBTYPE_MAPS).toContain(HM3_DOCUMENT_SUBTYPES);
        expect(KNOWN_DOCUMENT_SUBTYPE_MAPS).toContain(SOHL_DOCUMENT_SUBTYPES);
    });

    it("declares `being` and `vehicle` as its Actor rows", () => {
        expect(noteTypesFor(HM3_DOCUMENT_SUBTYPES, "Actor").sort()).toEqual(["being", "vehicle"]);
    });

    it("maps a note type SoHL sends nowhere — `armorlocation` is HM3-only", () => {
        expect(mapsNoteType(HM3_DOCUMENT_SUBTYPES, "armorlocation", "Item")).toBe(true);
        expect(mapsNoteType(SOHL_DOCUMENT_SUBTYPES, "armorlocation")).toBe(false);
    });

    it("maps nothing for the types HM3 has no form of", () => {
        for (const type of [
            "affiliation",
            "affliction",
            "attribute",
            "concoctiongear",
            "mystery",
        ]) {
            expect(mapsNoteType(HM3_DOCUMENT_SUBTYPES, type)).toBe(false);
            expect(mapsNoteType(SOHL_DOCUMENT_SUBTYPES, type, "Item")).toBe(true);
        }
    });

    it("declares one row per item type it builds, plus the Actor row", () => {
        expect(Object.keys(HM3_DOCUMENT_SUBTYPES.types).sort()).toEqual(
            [...Object.keys(HM3_ITEM_BUILDERS), "being", "vehicle"].sort(),
        );
    });

    it("renames `projectilegear` to HM3's `missilegear` — a non-identity row", () => {
        expect(documentSubtype(HM3_DOCUMENT_SUBTYPES, "projectilegear", {})).toBe("missilegear");
    });
});

/* ---------------------------------------------------------------------- */
/*  The four one-to-many rows                                              */
/* ---------------------------------------------------------------------- */

describe("the five one-to-many rows are authored, never inferred", () => {
    const ROWS: Record<string, string[]> = {
        mysticalability: ["psionic", "spell", "invocation"],
        trauma: ["injury", "trait"],
        weapongear: ["weapongear", "missilegear"],
        being: ["character", "creature"],
        vehicle: ["container"],
    };

    it("declares exactly these five, and no more", () => {
        const oneToMany = Object.entries(HM3_DOCUMENT_SUBTYPES.types)
            .filter(([, row]) => (row as any).discriminator)
            .map(([type]) => type);
        expect(oneToMany.sort()).toEqual(Object.keys(ROWS).sort());
    });

    for (const [noteType, subTypes] of Object.entries(ROWS)) {
        it(`\`${noteType}\` permits exactly ${subTypes.join("/")}`, () => {
            const row = HM3_DOCUMENT_SUBTYPES.types[noteType] as any;
            expect(row.discriminator).toBe("type");
            expect([...row.subTypes]).toEqual(subTypes);
        });

        it(`\`${noteType}\` reads its discriminator from the note's hm3: block`, () => {
            for (const subType of subTypes) {
                expect(
                    documentSubtype(HM3_DOCUMENT_SUBTYPES, noteType, { hm3: { type: subType } }),
                ).toBe(subType);
            }
        });

        it(`\`${noteType}\` is an error when the note says nothing — never a default`, () => {
            expect(() => documentSubtype(HM3_DOCUMENT_SUBTYPES, noteType, {})).toThrow(/hm3\.type/);
        });

        it(`\`${noteType}\` refuses a value the row does not permit`, () => {
            expect(() =>
                documentSubtype(HM3_DOCUMENT_SUBTYPES, noteType, { hm3: { type: "nonsense" } }),
            ).toThrow(/nonsense/);
        });

        it(`\`${noteType}\` never takes the answer from another system's block`, () => {
            expect(() =>
                documentSubtype(HM3_DOCUMENT_SUBTYPES, noteType, {
                    sohl: { type: subTypes[0] },
                    type: subTypes[0],
                }),
            ).toThrow(/hm3\.type/);
        });
    }
});

/* ---------------------------------------------------------------------- */
/*  The five shared names                                                  */
/* ---------------------------------------------------------------------- */

/** The type names both systems declare, with different data models behind them. */
const SHARED_NAMES = ["skill", "weapongear", "armorgear", "containergear", "miscgear"] as const;

describe("the five shared type names resolve through each system's own half", () => {
    it("both registries declare all five", () => {
        for (const type of SHARED_NAMES) {
            expect(Object.keys(ITEM_BUILDERS)).toContain(type);
            expect(Object.keys(HM3_ITEM_BUILDERS)).toContain(type);
        }
    });

    it("each system's builder emits its own system's field paths", () => {
        // One authored fact, two documents: both halves draw `weight` from the
        // same shared source and send it somewhere different.
        const fm = { data: { weight: 7, value: 300, quality: 2, durability: 5 } };
        for (const type of ["armorgear", "containergear", "miscgear"] as const) {
            const sohl = ITEM_BUILDERS[type].system(fm);
            const hm3 = HM3_ITEM_BUILDERS[type].system(fm);
            // SoHL stores a base value that modifiers act on; HM3 stores the
            // number itself. Same authored fact, two different field names.
            expect(sohl).toHaveProperty("weightBase", 7);
            expect(hm3).toHaveProperty("weight", 7);
            expect(hm3).not.toHaveProperty("weightBase");
            expect(sohl).not.toHaveProperty("weight");
        }
    });

    it("a skill's mastery level lands at each system's own path", () => {
        const fm = { subType: "physical", masteryLevelBase: 42, data: { masteryLevel: 42 } };
        expect(ITEM_BUILDERS.skill.system(fm)).toHaveProperty("masteryLevelBase", 42);
        expect(HM3_ITEM_BUILDERS.skill.system(fm)).toHaveProperty("masteryLevel", 42);
    });

    it("emits no field the receiving system's schema does not declare", () => {
        // The whole point of the criterion: a coincidence of names must not
        // produce a document shaped for the other system. Read against each
        // system's *own* published field paths.
        for (const type of SHARED_NAMES) {
            const hm3Paths = new Set(HM3_ITEM_FIELDS[type].map((f: any) => f.to).filter(Boolean));
            const sohlPaths = new Set(
                (ITEM_BUILDERS[type].fields ?? []).map((f: any) => f.to).filter(Boolean),
            );
            // `weight`/`value`/`quantity` are HM3's spellings and are not SoHL's;
            // `weightBase` and friends are SoHL's and are not HM3's.
            for (const p of hm3Paths) {
                if (p === "quantity") continue; // the one path both declare
                expect(sohlPaths.has(p)).toBe(false);
            }
        }
    });
});

/* ---------------------------------------------------------------------- */
/*  The registry and the compilers are reachable by name                   */
/* ---------------------------------------------------------------------- */

describe("a data configuration can name the hm3 registry", () => {
    function configWith(itemBuilders: unknown) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-hm3-cfg-"));
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "harnensemble", version: "1.2.3" }),
        );
        const cfg = configFromData(
            {
                contentPackage: "harnensemble",
                packageKind: "modules",
                compatibility: { minimum: "14", verified: "14.367" },
                stats: { lastModifiedBy: "hm3testbuild00000" },
                itemBuilders,
                packs: [{ name: "items", type: "Item" }],
            },
            path.join(root, "package-build.config.yaml"),
        );
        fs.rmSync(root, { recursive: true, force: true });
        return cfg;
    }

    it("resolves `hm3` on its own", () => {
        const config = configWith("hm3") as any;
        expect(Object.keys(config.itemBuilders)).toContain("armorlocation");
    });

    it("resolves both halves, keeping each system's table apart", () => {
        const config = configWith(["sohl", "hm3"]) as any;
        expect(Object.keys(config.itemBuildersBySystem).sort()).toEqual(["hm3", "sohl"]);
        for (const type of SHARED_NAMES) {
            expect(config.itemTypesBySeveralSystems.has(type)).toBe(true);
            expect(config.itemBuildersBySystem.sohl[type]).not.toBe(
                config.itemBuildersBySystem.hm3[type],
            );
        }
    });
});

describe("compilerFor — the pass a pack of one system gets", () => {
    it("gives a SoHL pack SoHL's compilers", () => {
        expect(compilerFor("Item", "sohl")).toBe(Items);
        expect(compilerFor("Actor", "sohl")).toBe(Actors);
    });

    it("gives an HM3 pack HM3's compilers", () => {
        expect(compilerFor("Item", "hm3")).toBe(Hm3Items);
        expect(compilerFor("Actor", "hm3")).toBe(Hm3Actors);
    });

    it("keeps SoHL's compilers as the answer for a system-neutral pack", () => {
        expect(compilerFor("Item", null)).toBe(Items);
        expect(compilerFor("JournalEntry", "hm3")).toBe(compilerFor("JournalEntry", null));
    });

    it("gives an Adventure pack the bundles pass, whichever system it declares", () => {
        // An `Adventure` has no `system` field, so a bundle is not a system's
        // data and there is nothing for a per-system compiler to differ about:
        // a bundle spanning two systems is two documents, and the pack each is
        // written to is what carries the system.
        expect(compilerFor("Adventure", "hm3")).toBe(Bundles);
        expect(compilerFor("Adventure", null)).toBe(Bundles);
    });

    it("has no compiler for a document type nothing compiles", () => {
        expect(compilerFor("Cards", "hm3")).toBeUndefined();
        expect(compilerFor("RollTable", null)).toBeUndefined();
    });
});

/* ---------------------------------------------------------------------- */
/*  Per-system schema resolution                                           */
/* ---------------------------------------------------------------------- */

describe("resolveSchemaArtifact — whose schema a pack is checked against", () => {
    function repoWithSchemas() {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-hm3-schema-"));
        for (const [system, version, sub, field] of [
            ["sohl", "0.9.0", "skill", "masteryLevelBase"],
            ["hm3", "1.6.3", "skill", "masteryLevel"],
        ] as const) {
            const dir = path.join(root, "build", "deps", `${system}@${version}`);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(
                path.join(dir, "schema.json"),
                JSON.stringify({
                    version: 1,
                    system,
                    systemVersion: version,
                    documents: { Item: { [sub]: { own: [field], inherited: [] } } },
                }),
            );
        }
        return root;
    }

    it("reads each declared system's own artifact", () => {
        const root = repoWithSchemas();
        const config = {
            rootDir: root,
            packageKind: "modules",
            foundryPackage: "harnensemble",
            paths: { foreignCache: path.join(root, "build", "deps") },
            stats: { systemId: null, systemVersion: null },
            systems: {
                sohl: { compatibility: { verified: "0.9.0" } },
                hm3: { compatibility: { verified: "1.6.3" } },
            },
        } as never;

        expect(resolveSchemaArtifact(config, "sohl")?.artifact.system).toBe("sohl");
        expect(resolveSchemaArtifact(config, "hm3")?.artifact.system).toBe("hm3");
        // And the fields really are different, which is the point.
        expect(resolveSchemaArtifact(config, "hm3")?.artifact.documents.Item.skill.own).toEqual([
            "masteryLevel",
        ]);
        fs.rmSync(root, { recursive: true, force: true });
    });
});

/* ---------------------------------------------------------------------- */
/*  One note, two documents                                                */
/* ---------------------------------------------------------------------- */

/**
 * The dual-system cases run the compile in a **child process**, against a
 * configuration on disk.
 *
 * Not for isolation: the item registry, the pack router and the `_stats` stamp
 * are read through `loadPackConfig()`, which resolves the *one* configuration a
 * process was started with. Handing `generatePacksJson` a constructed config
 * moves the paths and nothing else — the builders and the `systems:` block
 * still come from the ambient one — so a two-registry build compiled in this
 * process would silently use the fixture repository's single `sohl` registry,
 * which is exactly the wrong-system emission these cases exist to disprove.
 * `PACKAGE_BUILD_CONFIG` names the configuration, so a child process is how a
 * second one is posed.
 */

const PKG_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/**
 * Focused schema artifacts in the format `package-build deps fetch` caches.
 * SoHL includes the gear crafting contract; HM3 has its own field set.
 *
 * Deliberately small and deliberately *different*: each declares only what its
 * own compiler emits for a `containergear`, so a path belonging to the other
 * system is undeclared here exactly as it is undeclared in the real thing.
 */
const SCHEMAS: Record<string, { version: string; own: string[] }> = {
    sohl: {
        version: "0.9.0",
        own: [
            "shortcode",
            "templatePriority",
            "actionDefs",
            "notes",
            "docHtml",
            "quantity",
            "craftCost",
            "craftTime",
            "craftSkillCode",
            "craftSecondarySkillCodes",
            "weightBase",
            "valueBase",
            "qualityBase",
            "durabilityBase",
            "sharedWithCohortIds",
            "containerId",
            "isCarried",
            "maxCapacityBase",
        ],
    },
    hm3: {
        version: "1.6.3",
        own: ["description", "notes", "quantity", "value", "weight", "capacity", "capacity.max"],
    },
};

/** A throwaway repository: a dual-system configuration and a content tree. */
function dualRepo(notes: Record<string, string>, { schemas = false } = {}): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-hm3-tree-"));
    fs.mkdirSync(path.join(root, "assets", "content"), { recursive: true });
    if (schemas) {
        for (const [system, { version, own }] of Object.entries(SCHEMAS)) {
            const dir = path.join(root, "build", "cache", "foreign", `${system}@${version}`);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(
                path.join(dir, "schema.json"),
                JSON.stringify({
                    version: 1,
                    system,
                    systemVersion: version,
                    documents: { Item: { containergear: { own, inherited: [] } } },
                }),
            );
        }
    }
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "harnensemble", version: "1.0.0" }),
    );
    fs.writeFileSync(
        path.join(root, "package-build.config.yaml"),
        `contentPackage: harnensemble
packageKind: modules
compatibility:
    minimum: "14"
    verified: "14.367"
stats:
    lastModifiedBy: hm3testbuild00000
systems:
    sohl:
        compatibility: { verified: "0.9.0" }
    hm3:
        compatibility: { verified: "1.6.3" }
itemBuilders: [sohl, hm3]
packs:
    - { name: items-sohl, label: SoHL Items, type: Item, system: sohl, default: true }
    - { name: items-hm3, label: HM3 Items, type: Item, system: hm3 }
    - { name: actors-sohl, label: SoHL Actors, type: Actor, system: sohl, default: true }
    - { name: actors-hm3, label: HM3 Actors, type: Actor, system: hm3 }
    - { name: journals, label: Journals, type: JournalEntry }
`,
    );
    for (const [file, text] of Object.entries(notes)) {
        const full = path.join(root, "assets", "content", file);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, text);
    }
    return root;
}

/** Compile a fixture repository, and report the error count and what it said. */
function compile(root: string): { errors: number; output: string } {
    const script = `
        const log = (await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "node_modules/loglevel/lib/loglevel.js")).href)})).default;
        log.setLevel("error");
        const { generatePacksJson } = await import(${JSON.stringify(
            pathToFileURL(path.join(PKG_ROOT, "engine/generate.mjs")).href,
        )});
        process.exitCode = 0;
        console.log("ERRORS=" + (await generatePacksJson()));
    `;
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: root,
        env: { ...process.env, PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml") },
        encoding: "utf8",
    });
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    const matched = output.match(/ERRORS=(\d+)/);
    return { errors: matched ? Number(matched[1]) : Number.NaN, output };
}

/** Every compiled document in a pack's JSON directory, by name. */
function packDocs(root: string, pack: string): Record<string, any> {
    const dir = path.join(root, "build", "packs-json", pack);
    const out: Record<string, any> = {};
    if (!fs.existsSync(dir)) return out;
    for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith(".json") || file.startsWith("folder_")) continue;
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        out[doc.name] = doc;
    }
    return out;
}

const SWORD = `---
name:
  full: Broadsword
id: AAAAAAAAAAAAAAAA
shortcode: broadsword
type: weapongear
data:
  weight: 5
  value: 400
sohl:
  pack: items-sohl
  templatePriority: null
hm3:
  pack: items-hm3
  type: weapongear
---

# History

A soldier's blade.

# Description {#description}

The blade is broad and well balanced.
`;

const CREATURE = `---
name:
  full: White Hart
id: EEEEEEEEEEEEEEEE
shortcode: whitehart
type: being
hm3:
  pack: actors-hm3
  type: creature
---

# Appearance {#appearance}

A white hart.

# Dossier {#dossier}

The stag has no fear of the forest.
`;

const KNIGHT = `---
name:
  full: Sir Aldric
id: BBBBBBBBBBBBBBBB
shortcode: aldric
type: being
data:
  species: human
  gender: male
  occupation: Knight
sohl:
  pack: actors-sohl
  templatePriority: null
hm3:
  pack: actors-hm3
  type: character
  system:
    sunsign: ulandus
---

# Appearance {#appearance}

Tall and scarred.
`;

/**
 * A note that *is* a starting template, stating the priority at the specified
 * home. Both systems record the same statement — SoHL in `system`, HM3 in flags
 * — so one note proves the whole row.
 */
const TEMPLATE_SWORD = `---
name:
  full: Training Sword
id: CCCCCCCCCCCCCCCC
shortcode: trainingsword
type: weapongear
data:
  weight: 4
  value: 20
  templatePriority: 0
sohl:
  pack: items-sohl
hm3:
  pack: items-hm3
  type: weapongear
---

A blunted blade.
`;

const roots: string[] = [];
beforeAll(() => log.setLevel("silent"));
afterAll(() => {
    for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
    log.setLevel("warn");
});

it(
    "compiles an HM3 actor against a locally built module catalogue",
    async () => {
        const producer = dualRepo({ "Broadsword.md": SWORD });
        const consumer = dualRepo({
            "Aldric.md": KNIGHT.replace(
                "  type: character\n  system:",
                "  type: character\n  items:\n    - model: commons-hm3-weapongear-broadsword\n  system:",
            ),
        });
        roots.push(producer, consumer);
        fs.writeFileSync(
            path.join(producer, "package.json"),
            JSON.stringify({ name: "hl-commons", version: "1.0.0" }),
        );
        const producerConfig = path.join(producer, "package-build.config.yaml");
        fs.writeFileSync(
            producerConfig,
            fs
                .readFileSync(producerConfig, "utf8")
                .replace("contentPackage: harnensemble", "contentPackage: commons"),
        );
        const consumerConfig = path.join(consumer, "package-build.config.yaml");
        fs.writeFileSync(
            consumerConfig,
            fs
                .readFileSync(consumerConfig, "utf8")
                .replace(/^    - \{ name: items-(?:sohl|hm3),.*\n/gm, ""),
        );
        fs.appendFileSync(
            consumerConfig,
            `relationships:
    requires:
        - id: hl-commons
          contentPackage: commons
          manifest: https://example.com/module.json
          itemCatalog: true
`,
        );
        const run = (root: string, pack: string) => {
            const result = spawnSync(
                process.execPath,
                [path.join(PKG_ROOT, "bin/package-build.mjs"), "package", "compile", pack],
                {
                    cwd: root,
                    env: {
                        ...process.env,
                        PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
                    },
                    encoding: "utf8",
                },
            );
            expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
        };
        run(producer, "items-hm3");
        const stage = path.join(producer, "build/stage");
        fs.writeFileSync(
            path.join(stage, "module.json"),
            JSON.stringify({
                id: "hl-commons",
                version: "1.0.0",
                packs: [
                    { name: "items-hm3", type: "Item", system: "hm3", path: "packs/items-hm3" },
                ],
            }),
        );
        await fetchCatalogFromPath(
            { paths: { foreignCache: path.join(consumer, "build/cache/foreign") } },
            { id: "hl-commons" },
            stage,
        );
        const metadata = path.join(consumer, "build/cache/metadata/hl-commons@1.0.0");
        fs.mkdirSync(metadata, { recursive: true });
        fs.writeFileSync(path.join(metadata, "hl-commons-metadata.jsonl"), "");
        fs.writeFileSync(
            path.join(metadata, ".complete"),
            JSON.stringify({ file: "hl-commons-metadata.jsonl", sha256: null }),
        );
        run(consumer, "actors-hm3");
        const actor = packDocs(consumer, "actors-hm3")["Sir Aldric"];
        expect(actor.items).toHaveLength(1);
        expect(actor.items[0]).toMatchObject({
            name: "Broadsword",
            type: "weapongear",
            system: { weight: 5, value: 400 },
        });
        expect(actor.items[0]).not.toHaveProperty("model");
        expect(fs.existsSync(path.join(consumer, "build/stage/packs/actors-hm3"))).toBe(true);
    },
    subprocessTimeout(2),
);

describe("one note carrying both blocks compiles a document in each system", () => {
    let root: string;
    let result: { errors: number; output: string };

    beforeAll(() => {
        root = dualRepo({
            "Broadsword.md": SWORD,
            "Aldric.md": KNIGHT,
            "Training_Sword.md": TEMPLATE_SWORD,
            "White_Hart.md": CREATURE,
        });
        roots.push(root);
        result = compile(root);
    });

    it("compiles without error", () => {
        expect(result.output.replace(/ERRORS=\d+/, "")).not.toMatch(/error/i);
        expect(result.errors).toBe(0);
    });

    it("puts a SoHL weapongear in the SoHL pack and an HM3 one in HM3's", () => {
        expect(packDocs(root, "items-sohl").Broadsword.type).toBe("weapongear");
        expect(packDocs(root, "items-hm3").Broadsword.type).toBe("weapongear");
    });

    it("writes the HM3 catalogue shortcode on a compiled item", () => {
        expect(packDocs(root, "items-hm3").Broadsword.flags.hm3.shortcode).toBe("broadsword");
    });

    it("shapes each item for its own system's data model", () => {
        const sohl = packDocs(root, "items-sohl").Broadsword.system;
        const hm3 = packDocs(root, "items-hm3").Broadsword.system;
        expect(sohl.weightBase).toBe(5);
        expect(hm3.weight).toBe(5);
        expect(hm3.weightBase).toBeUndefined();
        expect(sohl.weight).toBeUndefined();
        // And the keys only one system's compiler writes stay on its side.
        expect(sohl.docHtml).toContain("@UUID[");
        expect(hm3.description).toBe(sohl.docHtml);
        const journal = packDocs(root, "journals").Broadsword;
        const descriptionPage = journal.pages.find((page: any) => page.name === "Description");
        expect(descriptionPage).toBeDefined();
        expect(hm3.description).toContain(`JournalEntryPage.${descriptionPage._id}`);
        expect(hm3.docHtml).toBeUndefined();
        expect(hm3.strikeModes).toBeUndefined();
    });

    it("gives each item its own system's default art", () => {
        expect(packDocs(root, "items-sohl").Broadsword.img).toMatch(/^systems\/sohl\//);
        expect(packDocs(root, "items-hm3").Broadsword.img).toBe("systems/hm3/icons/sword.svg");
    });

    it("stamps each document for its own system", () => {
        expect(packDocs(root, "items-sohl").Broadsword._stats).toMatchObject({
            systemId: "sohl",
            systemVersion: "0.9.0",
        });
        expect(packDocs(root, "items-hm3").Broadsword._stats).toMatchObject({
            systemId: "hm3",
            systemVersion: "1.6.3",
        });
    });

    it("compiles the being into a SoHL `being` and an HM3 `character`", () => {
        expect(packDocs(root, "actors-sohl")["Sir Aldric"].type).toBe("being");
        expect(packDocs(root, "actors-hm3")["Sir Aldric"].type).toBe("character");
    });

    it("uses HM3's character and creature defaults in compiled actor documents", () => {
        const actors = packDocs(root, "actors-hm3");
        expect(actors["Sir Aldric"].img).toBe("systems/hm3/images/knightsilhouette.svg");
        expect(actors["White Hart"].img).toBe("systems/hm3/images/monstersilhouette.svg");
    });

    it("writes each actor's shared facts at its own system's paths", () => {
        const hm3 = packDocs(root, "actors-hm3")["Sir Aldric"].system;
        expect(hm3.species).toBe("");
        expect(hm3.gender).toBe("male");
        expect(hm3.occupation).toBe("Knight");
        // `{#appearance}` is HM3's `description`, and SoHL's `appearance`.
        expect(hm3.description).toContain("Tall and scarred");
        expect(packDocs(root, "actors-sohl")["Sir Aldric"].system.appearance).toContain(
            "Tall and scarred",
        );
        // And what the note authored under `hm3.system` passes straight through.
        expect(hm3.sunsign).toBe("ulandus");
    });

    /**
     * The row the shared-mappings table states for every type:
     * `data.templatePriority` → `system.templatePriority` in SoHL and
     * `flags.hm3.templatePriority` here. The HM3 *item* pass did not make it,
     * so an item note declaring the priority compiled into a SoHL template and
     * an HM3 non-template, with nothing said.
     */
    it("records an item's template priority in both systems", () => {
        expect(packDocs(root, "items-sohl")["Training Sword"].system.templatePriority).toBe(0);
        expect(packDocs(root, "items-hm3")["Training Sword"].flags).toEqual({
            hm3: { shortcode: "trainingsword", templatePriority: 0 },
        });
    });

    it("writes no template flag on an item that is not a template", () => {
        expect(packDocs(root, "items-sohl").Broadsword.system.templatePriority).toBeNull();
        expect(packDocs(root, "items-hm3").Broadsword.flags).toEqual({
            hm3: { shortcode: "broadsword" },
        });
    });

    it("compiles every note's prose into the one JournalEntry pack", () => {
        // One journals pack however many systems a note declares, and since
        // A being is in it too: an actor publishes documentation like
        // every other system-bearing note, so its prose has a `none` address a
        // reader can arrive at.
        //
        // The being *also* keeps its prose inline — `{#appearance}` and
        // `{#dossier}` are still actor fields. That duplication is deliberate:
        // an item's `@UUID` pointer is a compendium-bloat measure, paid because
        // one item is embedded across hundreds of beings, and an actor is
        // singular so the indirection would buy nothing.
        expect(Object.keys(packDocs(root, "journals")).sort()).toEqual([
            "Broadsword",
            "Sir Aldric",
            "Training Sword",
            "White Hart",
        ]);
    });
});

it(
    "locates the second description anchor when an Item repeats it",
    () => {
        const note = `${SWORD}\n# Other description {#description}\n`;
        const root = dualRepo({ "Broadsword.md": note });
        roots.push(root);
        const result = compile(root);
        const line = note.slice(0, note.lastIndexOf("{#description}")).split("\n").length;
        expect(result.errors).toBeGreaterThan(0);
        expect(result.output).toContain(
            `Broadsword.md:${line}:21: error: weapongear failed to compile: note "Broadsword" declares the anchor {#description}`,
        );
        expect(result.output).toContain(
            `Broadsword.md:${line}:21: error: journal failed to compile: note "Broadsword" declares the anchor {#description}`,
        );
    },
    SUBPROCESS_TEST_TIMEOUT,
);

describe("a note carrying only one block compiles only that system's document", () => {
    it(
        "is passed over by the other system's pass rather than failed",
        () => {
            const root = dualRepo({
                "Bag.md": `---
name:
  full: Belt Pouch
id: CCCCCCCCCCCCCCCC
shortcode: beltpouch
type: containergear
data:
  weight: 1
  capacity: 10
hm3:
  pack: items-hm3
---

A small pouch.
`,
                // Each pack must compile something, so the dual notes come along.
                "Sword.md": SWORD,
                "Aldric.md": KNIGHT,
            });
            roots.push(root);
            const result = compile(root);
            expect(result.output.replace(/ERRORS=\d+/, "")).not.toMatch(/error/i);
            expect(result.errors).toBe(0);
            expect(Object.keys(packDocs(root, "items-hm3")).sort()).toEqual([
                "Belt Pouch",
                "Broadsword",
            ]);
            expect(Object.keys(packDocs(root, "items-sohl"))).toEqual(["Broadsword"]);
            expect(packDocs(root, "items-hm3")["Belt Pouch"].system.capacity.max).toBe(10);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("an item note selects a native type in each system", () => {
    it(
        "compiles with an explicit native type",
        () => {
            const root = dualRepo({
                "Sword.md": SWORD,
                "Aldric.md": KNIGHT,
                "Mystery.md": `---
name:
  full: Second Sight
id: DDDDDDDDDDDDDDDD
shortcode: secondsight
type: mysticalability
sohl:
  pack: items-sohl
  templatePriority: null
  subType: arcanetalent
hm3:
  pack: items-hm3
  type: psionic
---

Seeing what is not there.
`,
            });
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBe(0);
            expect(packDocs(root, "items-hm3")["Second Sight"].type).toBe("psionic");
            expect(Object.keys(packDocs(root, "items-sohl")).sort()).toEqual([
                "Broadsword",
                "Second Sight",
            ]);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("HM3 catalogue models", () => {
    it(
        "embeds a local compiled catalogue item",
        () => {
            const root = dualRepo({
                "Broadsword.md": SWORD,
                "Aldric.md": KNIGHT.replace(
                    "  type: character\n",
                    "  type: character\n  items: [{model: weapongear-broadsword}]\n",
                ),
            });
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBe(0);
            const actor = packDocs(root, "actors-hm3")["Sir Aldric"];
            expect(actor.items).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        name: "Broadsword",
                        type: "weapongear",
                        system: expect.objectContaining({ weight: 5 }),
                    }),
                ]),
            );
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it("preserves authored flags and template priority alongside the shortcode", () => {
        const flags = Hm3Items.prototype.commonFlags.call(Object.create(Hm3Items.prototype), {
            shortcode: "blade",
            data: { templatePriority: 2 },
            hm3: { flags: { hm3: { custom: true }, other: { mark: true } } },
        });
        expect(flags).toEqual({
            hm3: { custom: true, shortcode: "blade", templatePriority: 2 },
            other: { mark: true },
        });
    });

    it("embeds a foreign HM3 catalogue entry by its public model", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "hm3-foreign-model-"));
        try {
            fs.writeFileSync(
                path.join(root, "sword.json"),
                JSON.stringify({
                    _id: "AAAAAAAAAAAAAAAA",
                    type: "weapongear",
                    name: "Foreign Blade",
                    flags: { hm3: { shortcode: "blade" } },
                    system: { weight: 7 },
                }),
            );
            const foreignSourceDirs = [{ dir: root, package: "hm3" }];
            const catalogue = loadItemsMap([], foreignSourceDirs, "hm3");
            const compiler = new Hm3Actors({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
                foreignSourceDirs,
            });
            const items = compiler.buildEmbeddedItems(
                catalogue,
                "actor0000000000",
                {
                    hm3: { items: [{ model: "hm3-hm3-weapongear-blade" }] },
                },
                "test",
            );
            expect(compiler.errorCount).toBe(0);
            expect(items).toHaveLength(1);
            expect(items[0]).toMatchObject({
                name: "Foreign Blade",
                type: "weapongear",
                system: { weight: 7 },
            });
            expect(items[0]).not.toHaveProperty("model");
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("rejects a model and type on a keyed override", () => {
        const compiler = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        const report = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
        compiler.buildEmbeddedItems(
            new Map(),
            "actor0000000000",
            {
                data: { items: [{ key: "blade", kind: "weapon", name: "Blade" }] },
                hm3: { items: [{ key: "blade", model: "weapongear-blade", type: "weapongear" }] },
            },
            "test",
        );
        expect(report).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ rule: "actor.item-model-type-conflict" }),
        );
        expect(compiler.errorCount).toBe(1);
    });

    it.each([
        [null, "actor.item-entry-invalid"],
        [{ name: "Missing" }, "actor.item-type-required"],
        [{ model: "weapongear-blade", type: "weapongear" }, "actor.item-model-type-conflict"],
        [
            { model: "weapongear-blade", type: "weapongear", name: "Blade", system: {} },
            "actor.item-model-type-conflict",
        ],
    ])("reports a registered rule for invalid HM3 entries", (entry, rule) => {
        const compiler = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        const report = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
        compiler.buildEmbeddedItems(
            new Map(),
            "actor0000000000",
            { hm3: { items: [entry] } },
            "test",
        );
        expect(compiler.errorCount).toBe(1);
        expect(report).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ rule }));
    });
});

describe("HM3's default art uses its current asset layout", () => {
    it("pairs every item builder with the icon path HM3 ships", () => {
        expect(HM3_DEFAULT_ITEM_ART).toEqual({
            armorgear: "hm3/assets/icons/armor.svg",
            armorlocation: "hm3/assets/icons/anatomy.svg",
            containergear: "hm3/assets/icons/sack.svg",
            miscgear: "hm3/assets/icons/miscgear.svg",
            mysticalability: "hm3/assets/icons/psionics.svg",
            projectilegear: "hm3/assets/icons/arrow.svg",
            skill: "hm3/assets/icons/skills.svg",
            trauma: "hm3/assets/icons/injury.svg",
            weapongear: "hm3/assets/icons/sword.svg",
        });
        for (const [type, builder] of Object.entries(HM3_ITEM_BUILDERS)) {
            expect(builder.img, type).toBe(HM3_DEFAULT_ITEM_ART[type]);
        }
    });
});

describe("an embedded reference naming a mysticalability subtype carries default art", () => {
    /** A fresh HM3 Actor pass. Nothing here walks a tree or reads a pack. */
    function hm3Actors() {
        const config = loadPackConfig();
        return new Hm3Actors({
            skipDirectories: [],
            contentBase: path.join(PKG_ROOT, "tests/fixtures"),
            dest: config.paths.packJson,
        });
    }

    // `spell`, `invocation` and `psionic` are HM3's document subtypes, never a
    // note's own `type` — only `mysticalability` is, discriminated by its own
    // `hm3.type`. So the note-type-keyed table `itemArt` reads has no row for
    // any of the three, which is the defect: a reference naming one directly,
    // with no shortcode template and no `data.icon` of its own, had nowhere
    // left to take a default from.
    it("has no note-type entry for any of the three, which is exactly the gap", () => {
        for (const subType of ["spell", "invocation", "psionic"]) {
            expect(() => itemArt(subType, "hm3")).toThrow(/No default art for item type/);
        }
    });

    it("keeps an explicit actor icon ahead of the subtype default", () => {
        const pack = hm3Actors();
        vi.spyOn(pack, "artPath").mockReturnValue("resolved-explicit-icon.svg");
        expect(pack.actorArt({ data: { icon: "valid-icon-address" } }, "fallback.svg")).toEqual({
            img: "resolved-explicit-icon.svg",
            token: "resolved-explicit-icon.svg",
        });
    });

    it.each([
        ["spell", "systems/hm3/icons/pentacle.svg"],
        ["invocation", "systems/hm3/icons/circle.svg"],
        ["psionic", "systems/hm3/icons/psionics.svg"],
    ])("gives a standalone %s entry its subtype's own default art", (subType, expected) => {
        const pack = hm3Actors();
        const doc = pack.resolveEmbedded(
            new Map(),
            "AAAAAAAAAAAAAAAA",
            subType,
            null,
            { name: `Test ${subType}`, system: {} },
            "items:0",
            'actor "Test Being"',
        );
        expect(pack.errorCount).toBe(0);
        expect(doc).not.toBeNull();
        expect(doc!.img).toBe(expected);
    });

    it("refuses a subtype no registry declares, and ships no document", () => {
        // The override answers for exactly `spell`, `invocation` and `psionic`;
        // a type nothing declares is refused before any art is asked for.
        const pack = hm3Actors();
        const embedded = pack.resolveEmbedded(
            new Map(),
            "AAAAAAAAAAAAAAAA",
            "no-such-subtype",
            null,
            { name: "Nothing", system: {} },
            "items:0",
            'actor "Test Being"',
        );
        expect(embedded).toBeNull();
        expect(pack.errorCount).toBe(1);
    });
});

describe("each system's documents are field-checked against its own schema", () => {
    /**
     * The fourth acceptance criterion, and the one a coincidence of
     * names hides in: `containergear` exists in both systems with different
     * data models, so the only thing that can tell a right emission from a
     * wrong one is *whose* schema it is read against.
     */
    function pouch(sohlSystem: string, hm3System: string): string {
        return `---
name:
  full: Belt Pouch
id: EEEEEEEEEEEEEEEE
shortcode: beltpouch
type: containergear
data:
  weight: 1
  capacity: 10
maxCapacity: 10
sohl:
  pack: items-sohl
  templatePriority: null
${sohlSystem}
hm3:
  pack: items-hm3
${hm3System}
---

A small pouch.
`;
    }

    it(
        "passes when each block authors its own system's paths",
        () => {
            const root = dualRepo(
                { "Bag.md": pouch("", ""), "Aldric.md": KNIGHT },
                { schemas: true },
            );
            roots.push(root);
            const result = compile(root);
            expect(result.output.replace(/ERRORS=\d+/, "")).not.toMatch(/error/i);
            expect(result.errors).toBe(0);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "reports a SoHL path authored in the `hm3:` block",
        () => {
            const root = dualRepo(
                { "Bag.md": pouch("", "  system:\n    weightBase: 1"), "Aldric.md": KNIGHT },
                { schemas: true },
            );
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBeGreaterThan(0);
            expect(result.output).toMatch(/hm3\.system\.weightBase/);
            expect(result.output).toMatch(/1\.6\.3/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "carries SoHL crafting inputs without adding them to HM3 items",
        () => {
            const root = dualRepo(
                {
                    "Bag.md": pouch("", "").replace(
                        "  capacity: 10",
                        "  capacity: 10\n  craft: {skill: wpnc, secondary: [mtlc, mnrl, mtlc], cost: 0, time: 0.5}",
                    ),
                    "Aldric.md": KNIGHT,
                    "Weaponcraft.md":
                        "---\ntype: skill\nsubType: craft\nshortcode: wpnc\nname: {full: Weaponcraft}\nsohl: {pack: items-sohl, templatePriority: null}\n---\nA craft skill.\n",
                },
                { schemas: true },
            );
            roots.push(root);
            const result = compile(root);
            expect(result.output.replace(/ERRORS=\d+/, "")).not.toMatch(/error/i);
            expect(result.errors).toBe(0);
            expect(packDocs(root, "items-sohl")["Belt Pouch"].system).toMatchObject({
                craftCost: 0,
                craftTime: 0.5,
                craftSkillCode: "wpnc",
                craftSecondarySkillCodes: ["mtlc", "mnrl", "mtlc"],
            });
            const hm3 = packDocs(root, "items-hm3")["Belt Pouch"].system;
            for (const field of [
                "craftCost",
                "craftTime",
                "craftSkillCode",
                "craftSecondarySkillCodes",
            ])
                expect(hm3).not.toHaveProperty(field);
            expect(hm3).toMatchObject({ weight: 1, capacity: { max: 10 } });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "refuses a crafting field authored in the HM3 system block",
        () => {
            const root = dualRepo(
                { "Bag.md": pouch("", "  system:\n    craftCost: 1"), "Aldric.md": KNIGHT },
                { schemas: true },
            );
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBeGreaterThan(0);
            expect(result.output).toMatch(/hm3\.system\.craftCost/);
            expect(result.output).toMatch(/1\.6\.3/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "reports an HM3 path authored in the `sohl:` block",
        () => {
            const root = dualRepo(
                { "Bag.md": pouch("  system:\n    weight: 1", ""), "Aldric.md": KNIGHT },
                { schemas: true },
            );
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBeGreaterThan(0);
            expect(result.output).toMatch(/sohl\.system\.weight/);
            expect(result.output).toMatch(/0\.9\.0/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

/* ---------------------------------------------------------------------- */
/*  Content-package hygiene                                                */
/* ---------------------------------------------------------------------- */

describe("the hm3 half stays a half", () => {
    it("never imports out of `sohl/`", () => {
        const dir = path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname)), "hm3");
        for (const file of fs.readdirSync(dir)) {
            if (!file.endsWith(".mjs")) continue;
            const text = fs.readFileSync(path.join(dir, file), "utf8");
            expect(text, `${file} imports from sohl/`).not.toMatch(/from\s+["']\.\.\/sohl\//);
        }
    });

    it("is exported under its own subpath, as `sohl/` is", () => {
        const pkg = JSON.parse(
            fs.readFileSync(
                path.join(
                    path.dirname(path.dirname(new URL(import.meta.url).pathname)),
                    "package.json",
                ),
                "utf8",
            ),
        );
        expect(pkg.exports["./hm3"]).toBeTruthy();
        expect(pkg.exports["./hm3/*"]).toBeTruthy();
        expect(pkg.files).toContain("hm3");
    });

    it("keeps `contentPackage()` untouched", () => {
        expect(typeof contentPackage()).toBe("string");
    });
});

/**
 * The template priority is a *shared* statement — one note-level fact both
 * systems record, SoHL as `system.templatePriority` and HM3 as
 * `flags.hm3.templatePriority`.
 *
 * It is resolved through one shared resolver rather than as an ordinary
 * declared field, whose shared source is a single position: a note authoring
 * it at the *specified* home (`data:`) writes the flag, as does the block and
 * the top level. HM3 omits the flag for a note that is not a template, making
 * "lost" and "not a template" the same output, so every position is held here.
 */
describe.each([
    [
        "Actor",
        // `actorFlags` reads only its arguments, so it is exercised off the
        // prototype rather than through a constructed compiler, which would
        // want a content tree on disk to say nothing about this.
        (fm: Record<string, unknown>) =>
            Hm3Actors.prototype.actorFlags.call({}, fm, "hm3") as Record<string, any>,
    ],
    [
        "Item",
        // Same, except that an Item pass reads its block off its own map rather
        // than being handed it, so the receiver is a bare instance.
        (fm: Record<string, unknown>) =>
            Hm3Items.prototype.commonFlags.call(Object.create(Hm3Items.prototype), fm) as Record<
                string,
                any
            >,
    ],
] as const)(
    "the HM3 %s template flag reads every position the priority is stated at",
    (_pass, flagsFor) => {
        it.each([
            ["the specified home, `data:`", { data: { templatePriority: 3 } }, 3],
            ["the top level", { templatePriority: 4 }, 4],
            ["this system's own block", { hm3: { templatePriority: 5 } }, 5],
            ["the retiring spelling, top level", { templatePriority: 7 }, 7],
            ["the retiring spelling, in block", { hm3: { templatePriority: 8 } }, 8],
            ["a priority of 0, which is a real one", { data: { templatePriority: 0 } }, 0],
        ])("writes the flag from %s", (_where, fm, expected) => {
            expect(flagsFor(fm as Record<string, unknown>).hm3.templatePriority).toBe(expected);
        });

        it.each([
            ["states nothing", {}],
            ["states null — it is not a template", { data: { templatePriority: null } }],
        ])("writes no flag when the note %s", (_case, fm) => {
            expect(flagsFor(fm as Record<string, unknown>).hm3).toBeUndefined();
        });

        it("keeps the flags the note itself authored", () => {
            const flags = flagsFor({
                data: { templatePriority: 1 },
                hm3: { flags: { core: { x: 1 } } },
            });
            expect(flags.core).toEqual({ x: 1 });
            expect(flags.hm3.templatePriority).toBe(1);
        });

        /**
         * Deliberate: a note that states the priority only in the `sohl:` block
         * gets its HM3 flag from `data:`, not by this pass reaching into another
         * system's block.
         */
        it("does not read the other system's block", () => {
            expect(flagsFor({ sohl: { templatePriority: 1 } }).hm3).toBeUndefined();
            expect(flagsFor({ sohl: { templatePriority: 1 } }).hm3).toBeUndefined();
        });
    },
);

describe("a vehicle note becomes HM3's container Actor", () => {
    const VEHICLE_FM = {
        name: { full: "River Barge" },
        id: "VVVVVVVVVVVVVVVV",
        shortcode: "riverbarge",
        type: "vehicle",
        data: { capacity: 2 },
    };

    function actors() {
        return new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    }

    it("builds an Actor of subtype container when hm3.type is container", () => {
        const doc = actors().buildActor(
            new Map(),
            { ...VEHICLE_FM, hm3: { type: "container" } },
            "# Hull {#appearance}\n\nBroad and flat.\n",
        );
        expect(doc.type).toBe("container");
        expect(doc._key).toBe("!actors!VVVVVVVVVVVVVVVV");
        expect(doc.img).toBe("systems/hm3/icons/chest.svg");
        expect(doc.system.capacity).toEqual({ max: 560 });
        expect(doc.system.description).toContain("Broad and flat.");
        expect(Object.keys(doc.system).sort()).toEqual(["capacity", "description"]);
    });

    it("selects the vehicle note type as an Actor", () => {
        expect(actors().selects({ type: "vehicle" })).toBe(true);
        expect(
            new Hm3Items({ contentBase: ".", dest: ".", skipDirectories: [] }).selects({
                type: "vehicle",
            }),
        ).toBe(false);
    });

    it("refuses an Item type, naming the system, the type and the allowed types", () => {
        expect(() =>
            actors().buildActor(new Map(), { ...VEHICLE_FM, hm3: { type: "miscgear" } }, ""),
        ).toThrow(
            /`hm3\.type: miscgear` is not a hm3 Actor subtype a "vehicle" note may compile into.*container/,
        );
    });

    it("warns when the vehicle has no hm3 block, and builds no document", () => {
        const compiler = actors();
        const warn = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
        expect(compiler.eligibleFor(VEHICLE_FM)).toBe(false);
        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining("hm3.type: container"),
            expect.objectContaining({ rule: "actor.hm3-vehicle-block-missing" }),
        );
    });

    it("stays quiet for a vehicle with an hm3 block and for other notes without one", () => {
        const compiler = actors();
        const warn = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
        expect(compiler.eligibleFor({ ...VEHICLE_FM, hm3: { type: "container" } })).toBe(true);
        expect(compiler.eligibleFor({ type: "being" })).toBe(false);
        expect(warn).not.toHaveBeenCalled();
    });
});

describe("native species is independent of shared species lore", () => {
    it.each(["human", "lore-human", "sohl-none-lore-human"])(
        "does not copy shared %s into native species",
        (species) => {
            const root = dualRepo({
                "Aldric.md": KNIGHT.replace("species: human", `species: ${species}`),
                "Broadsword.md": SWORD,
            });
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBe(0);
            expect(packDocs(root, "actors-hm3")["Sir Aldric"].system.species).toBe("");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "gives explicit native system text precedence over native shorthand",
        () => {
            const note = KNIGHT.replace(
                "  type: character\n",
                "  type: character\n  species: Human\n",
            ).replace("    sunsign: ulandus", "    species: Elf\n    sunsign: ulandus");
            const root = dualRepo({ "Aldric.md": note, "Broadsword.md": SWORD });
            roots.push(root);
            const result = compile(root);
            expect(result.errors).toBe(0);
            expect(packDocs(root, "actors-hm3")["Sir Aldric"].system.species).toBe("Elf");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
