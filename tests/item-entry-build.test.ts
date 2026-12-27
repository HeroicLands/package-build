/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A `data.items` entry compiles into one embedded Item per system that has a
 * block for it.** The model note's block or the entry's own block makes the
 * item present, an empty block included. The values stack as system defaults,
 * then the note's `data:` and block, then the entry's `data`, then the entry's
 * block.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

/**
 * The configuration the build loads for itself, as a real build reads the
 * consumer's `package-build.config.yaml`. Unset, the toolchain's own applies.
 */
const consumerConfig = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../engine/pack-config.mjs", async (importOriginal) => {
    const actual: any = await importOriginal();
    return {
        ...actual,
        loadPackConfig: () => consumerConfig.current ?? actual.loadPackConfig(),
    };
});

import { configFromData } from "../engine/pack-config.mjs";
import { completeAddress } from "../engine/address.mjs";
import { Actors } from "../sohl/actors.mjs";
import { Hm3Actors } from "../hm3/actors.mjs";
import { Items } from "../sohl/items.mjs";
import { Hm3Items } from "../hm3/items.mjs";
import { loadForeignIndexes, metadataFileName } from "../engine/metadata-index.mjs";
import { compareEmittedSystem } from "../engine/schema-check.mjs";

/** HM3's published schema, as the build reads it for system `hm3`. */
const HM3_SCHEMA = JSON.parse(
    fs.readFileSync(
        path.join(import.meta.dirname, "fixtures", "content-format", "schema-hm3.json"),
        "utf8",
    ),
);

const ACTOR = "actor0000000000";

/** An indexed item note record. */
const record = (type: string, shortcode: string, fields: object) => ({
    package: "demo",
    type,
    shortcode,
    id: `${shortcode}`.padEnd(16, "0").slice(0, 16),
    name: { full: shortcode },
    templatePriority: null,
    ...fields,
});

/** The `note` Address of a record. */
const modelOf = (type: string, shortcode: string) =>
    completeAddress({ package: "demo", system: "note", type, shortcode });

const blade = record("weapongear", "blade", {
    data: { kind: "weapon", weight: 2, value: 40 },
    sohl: { templatePriority: null, system: {} },
    hm3: { templatePriority: null, system: {} },
});
const climb = record("skill", "climb", {
    subType: "physical",
    sohl: {},
    hm3: {},
});
const balm = record("mysticalability", "balm", {
    subType: "divineincantation",
    sohl: {},
    hm3: { type: "spell" },
});
const sohlOnly = record("miscgear", "rope", { data: { kind: "miscgear", weight: 5 }, sohl: {} });
const quiver = record("containergear", "quiver", {
    data: { kind: "container", weight: 1 },
    sohl: {},
    hm3: {},
});
/** A container whose HM3 block writes HM3's own container capacity. */
const backpack = record("containergear", "backpack", {
    data: { kind: "container", weight: 3, value: 8 },
    sohl: { system: { maxCapacityBase: 30 } },
    hm3: { system: { capacity: { max: 30 } } },
});
const harm = record("trauma", "harm", { subType: "injury", sohl: {}, hm3: {} });
const tonic = record("concoctiongear", "tonic", {
    subType: "elixir",
    data: { kind: "elixir" },
    sohl: {},
    hm3: {},
});

const swim = record("skill", "swim", { subType: "physical", sohl: {} });
const strength = record("attribute", "str", { sohl: {}, hm3: {} });
const guild = record("affiliation", "guild", { subType: "guild", sohl: {} });

const RECORDS = [
    blade,
    climb,
    balm,
    sohlOnly,
    quiver,
    backpack,
    harm,
    tonic,
    swim,
    strength,
    guild,
];

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "item-entry-build-")));
fs.writeFileSync(
    path.join(ROOT, "package.json"),
    JSON.stringify({ name: "demo", version: "1.0.0" }),
);
const CONFIG = configFromData(
    {
        contentPackage: "demo",
        itemBuilders: ["sohl", "hm3"],
        packageKind: "modules",
        compatibility: { minimum: "14", verified: "14.367" },
        stats: { lastModifiedBy: "itementrybuild00" },
        packs: [{ name: "journals", type: "JournalEntry", default: true }],
        relationships: {
            systems: ["sohl", "hm3"].map((id) => ({
                id,
                manifest: "https://example.invalid/system.json",
                compatibility: { minimum: "0.8.2", verified: "0.8.2" },
            })),
        },
    },
    path.join(ROOT, "package-build.config.yaml"),
);
afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));

/** An actor compiler of one system, holding the model records. */
function compilerFor(Compiler: any, options: object = {}) {
    const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [], ...options });
    compiler.corpus = { records: RECORDS, config: CONFIG };
    compiler.linkIndex = { foreign: new Map() };
    const errors = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
    const warnings = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
    return { compiler, errors, warnings };
}

/** Build one being's embedded items in one system. */
function build(Compiler: any, items: unknown[]) {
    const { compiler, errors, warnings } = compilerFor(Compiler);
    const built = compiler.buildEmbeddedItems(new Map(), ACTOR, { data: { items } }, "test");
    const rules = (spy: any) => spy.mock.calls.map(([, at]: any) => at?.rule);
    const messages = (spy: any) => spy.mock.calls.map(([message]: any) => message);
    return {
        items: built,
        errorCount: compiler.errorCount,
        errors: rules(errors),
        errorMessages: messages(errors),
        warnings: rules(warnings),
        warningMessages: messages(warnings),
    };
}

describe("a gear entry", () => {
    const entry = {
        key: "blade",
        model: modelOf("weapongear", "blade"),
        data: { weight: 3, quantity: 2 },
    };

    it("gives the SoHL Item the entry's weight and quantity through SoHL's own fields", () => {
        const { items, errorCount } = build(Actors, [entry]);
        expect(errorCount).toBe(0);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            type: "weapongear",
            system: { weightBase: 3, valueBase: 40, quantity: 2 },
        });
    });

    it("gives the HM3 Item the entry's weight and quantity through HM3's own fields", () => {
        const { items, errorCount } = build(Hm3Actors, [entry]);
        expect(errorCount).toBe(0);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            type: "weapongear",
            system: { weight: 3, value: 40, quantity: 2 },
        });
    });

    it("lets the entry's system block win over its neutral data", () => {
        const { items } = build(Actors, [{ ...entry, sohl: { system: { weightBase: 9 } } }]);
        expect(items[0].system.weightBase).toBe(9);
    });

    it("keeps the note's own Item when the entry states nothing", () => {
        const { items } = build(Actors, [{ key: "blade", model: modelOf("weapongear", "blade") }]);
        expect(items[0]).toMatchObject({ type: "weapongear", system: { weightBase: 2 } });
    });
});

describe("a skill entry with per-system values", () => {
    const entry = {
        key: "climb",
        model: modelOf("skill", "climb"),
        hm3: { system: { masteryLevel: 62, skillBase: { value: 14 } } },
        sohl: { system: { masteryLevelBase: 62 } },
    };

    it("puts the SoHL values on the SoHL Item", () => {
        const { items, errorCount } = build(Actors, [entry]);
        expect(errorCount).toBe(0);
        expect(items[0]).toMatchObject({ type: "skill", system: { masteryLevelBase: 62 } });
    });

    it("puts the HM3 values on the HM3 Item", () => {
        const { items, errorCount } = build(Hm3Actors, [entry]);
        expect(errorCount).toBe(0);
        expect(items[0]).toMatchObject({
            type: "skill",
            system: { masteryLevel: 62, skillBase: { value: 14 } },
        });
    });

    it("makes two entries with one model two items, told apart by key", () => {
        const { items, errorCount, errors } = build(Actors, [
            entry,
            { ...entry, key: "climb-ice", sohl: { system: { masteryLevelBase: 30 } } },
        ]);
        expect(errors).toEqual([]);
        expect(errorCount).toBe(0);
        expect(items).toHaveLength(2);
        expect(items[0]._id).not.toBe(items[1]._id);
        expect(items.map((item: any) => item.system.masteryLevelBase)).toEqual([62, 30]);
    });
});

describe("a skill note as a model", () => {
    it("builds both documents from a note with `sohl` and `hm3` blocks", () => {
        for (const Compiler of [Actors, Hm3Actors]) {
            const { items, errorCount } = build(Compiler, [
                { key: "climb", model: modelOf("skill", "climb") },
            ]);
            expect(errorCount).toBe(0);
            expect(items).toHaveLength(1);
            expect(items[0].type).toBe("skill");
        }
    });

    it("builds only the SoHL document from a note with only a `sohl` block", () => {
        const entry = { key: "swim", model: modelOf("skill", "swim") };
        expect(build(Actors, [entry]).items).toHaveLength(1);
        const hm3 = build(Hm3Actors, [entry]);
        expect(hm3.items).toEqual([]);
        expect(hm3.errorCount).toBe(0);
    });
});

describe("a skill and a mystery from a required module", () => {
    /** A skill and a mystery note as a package publishes them in its index. */
    const published = (pkg: string) =>
        [
            ["skill", "forage", "physical"],
            ["mystery", "omen", "grace"],
        ].map(([type, shortcode, subType]) => ({
            package: pkg,
            type,
            shortcode,
            subType,
            name: { full: shortcode },
            address: {
                slug: `${type}-${shortcode}`,
                canonical: `${pkg}-note-${type}-${shortcode}`,
            },
            anchors: [],
            foundry: { sohl: { uuid: `Compendium.${pkg}.items.Item.${shortcode}` } },
            documentation: null,
            data: { templatePriority: null },
            sohl: { system: { subType } },
        }));
    const entries = (pkg: string) => [
        {
            key: "forage",
            model: completeAddress({
                package: pkg,
                system: "note",
                type: "skill",
                shortcode: "forage",
            }),
        },
        {
            key: "omen",
            model: completeAddress({
                package: pkg,
                system: "note",
                type: "mystery",
                shortcode: "omen",
            }),
        },
    ];

    it("embeds both items, read through the module's published index", () => {
        const cache = fs.mkdtempSync(path.join(ROOT, "metadata-"));
        const dir = path.join(cache, "kith@1.0.0");
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
            path.join(dir, metadataFileName("kith")),
            published("kith")
                .map((line) => JSON.stringify(line))
                .join("\n") + "\n",
        );
        fs.writeFileSync(
            path.join(dir, ".complete"),
            JSON.stringify({ file: metadataFileName("kith"), sha256: null }),
        );
        const requires = [{ id: "kith", manifest: "https://example.invalid/module.json" }];
        const config = {
            ...CONFIG,
            paths: { ...CONFIG.paths, metadataCache: cache },
            relationships: { ...CONFIG.relationships, requires },
        };
        const { index } = loadForeignIndexes({ ...config, relationships: { requires } }, ["demo"]);
        const { compiler, errors, warnings } = compilerFor(Actors, {
            foreignSourceDirs: [{ package: "kith", dir: cache }],
        });
        compiler.corpus = { records: [], config };
        compiler.linkIndex = { foreign: index };
        const items = compiler.buildEmbeddedItems(
            new Map(),
            ACTOR,
            { data: { items: entries("kith") } },
            "test",
        );
        expect(errors).not.toHaveBeenCalled();
        expect(warnings).not.toHaveBeenCalled();
        expect(items.map((item: any) => [item.type, item.system.subType])).toEqual([
            ["skill", "physical"],
            ["mystery", "grace"],
        ]);
    });

    it("embeds both items from the package's own notes", () => {
        const { compiler, errors, warnings } = compilerFor(Actors);
        compiler.corpus = { records: published("demo"), config: CONFIG };
        const items = compiler.buildEmbeddedItems(
            new Map(),
            ACTOR,
            { data: { items: entries("demo") } },
            "test",
        );
        expect(errors).not.toHaveBeenCalled();
        expect(warnings).not.toHaveBeenCalled();
        expect(items.map((item: any) => [item.type, item.system.subType])).toEqual([
            ["skill", "physical"],
            ["mystery", "grace"],
        ]);
    });
});

describe("an attribute as a model", () => {
    it("is refused: attributes are system-specific and belong in a system's own list", () => {
        const { items, errors, errorMessages } = build(Actors, [
            { key: "str", model: modelOf("attribute", "str") },
        ]);
        expect(items).toEqual([]);
        expect(errors).toEqual(["actor.item-model-system-specific"]);
        expect(errorMessages[0]).toMatch(/system-specific, so list them in `sohl\.items`/);
    });
});

describe("an affiliation as a model", () => {
    it("is refused: a membership is written in data.affiliations", () => {
        const { items, errors, errorMessages } = build(Actors, [
            { key: "guild", model: modelOf("affiliation", "guild") },
        ]);
        expect(items).toEqual([]);
        expect(errors).toEqual(["actor.item-model-affiliation"]);
        expect(errorMessages[0]).toMatch(/`data\.affiliations`/);
    });
});

describe("a mystical-ability entry", () => {
    const entry = { key: "balm", model: modelOf("mysticalability", "balm") };

    it("builds a SoHL mystical ability", () => {
        const { items, errorCount } = build(Actors, [entry]);
        expect(errorCount).toBe(0);
        expect(items[0]).toMatchObject({ type: "mysticalability" });
    });

    it("builds the HM3 spell the note's `hm3.type` names, with the entry's values", () => {
        const { items, errorCount } = build(Hm3Actors, [
            { ...entry, hm3: { system: { level: 3 } } },
        ]);
        expect(errorCount).toBe(0);
        expect(items[0]).toMatchObject({ type: "spell", system: { level: 3 } });
    });
});

describe("the presence of a system block", () => {
    const apron = {
        key: "apron",
        name: "Leather apron",
        type: "miscgear",
        data: { weight: 1, value: 100, durability: 3 },
        sohl: { system: {} },
    };

    it("builds an inline entry in the system whose block it carries", () => {
        const { items, errorCount } = build(Actors, [apron]);
        expect(errorCount).toBe(0);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            type: "miscgear",
            name: "Leather apron",
            system: { shortcode: "apron", weightBase: 1, valueBase: 100, durabilityBase: 3 },
        });
    });

    it("builds an inline entry carrying a bare `sohl: {}`", () => {
        const { items, errorCount } = build(Actors, [{ ...apron, sohl: {} }]);
        expect(errorCount).toBe(0);
        expect(items).toHaveLength(1);
    });

    it("builds no item for an inline entry in a system it carries no block for", () => {
        const { items, errorCount, warnings } = build(Hm3Actors, [apron]);
        expect(items).toEqual([]);
        expect(errorCount).toBe(0);
        expect(warnings).toEqual([]);
    });

    it("builds no item where the model note and the entry carry no block for the system", () => {
        const { items, errorCount, warnings } = build(Hm3Actors, [
            { key: "rope", model: modelOf("miscgear", "rope") },
        ]);
        expect(items).toEqual([]);
        expect(errorCount).toBe(0);
        expect(warnings).toEqual([]);
    });

    it("builds the item where only the entry carries the block, a bare `hm3: {}` included", () => {
        const { items, errorCount } = build(Hm3Actors, [
            { key: "rope", model: modelOf("miscgear", "rope"), hm3: {} },
        ]);
        expect(errorCount).toBe(0);
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ type: "miscgear", system: { weight: 5 } });
    });

    it("builds the item from a note carrying a bare `sohl: {}`", () => {
        const { items, errorCount } = build(Actors, [
            { key: "rope", model: modelOf("miscgear", "rope") },
        ]);
        expect(errorCount).toBe(0);
        expect(items[0]).toMatchObject({ type: "miscgear", system: { weightBase: 5 } });
    });

    it("treats a null block as absent", () => {
        const { items, errorCount } = build(Hm3Actors, [
            { key: "rope", model: modelOf("miscgear", "rope"), hm3: null },
        ]);
        expect(items).toEqual([]);
        expect(errorCount).toBe(0);
    });
});

describe("the Item type a system makes of an entry", () => {
    it("honours the entry's `hm3.type` over the note's type", () => {
        const { items, errorCount } = build(Hm3Actors, [
            { key: "quiver", model: modelOf("containergear", "quiver"), hm3: { type: "miscgear" } },
        ]);
        expect(errorCount).toBe(0);
        expect(items[0].type).toBe("miscgear");
    });

    it("refuses an Actor type for an Item note, naming the note, the system and the choices", () => {
        const { items, errors, errorMessages } = build(Hm3Actors, [
            {
                key: "quiver",
                model: modelOf("containergear", "quiver"),
                hm3: { type: "container" },
            },
        ]);
        expect(items).toEqual([]);
        expect(errors).toEqual(["actor.item-system-type-invalid"]);
        expect(errorMessages[0]).toMatch(/demo-note-containergear-quiver/);
        expect(errorMessages[0]).toMatch(/hm3\.type: "container"/);
        expect(errorMessages[0]).toMatch(/miscgear/);
    });

    it("is an error where the system has several Item types and none is named", () => {
        const { items, errors, errorMessages } = build(Hm3Actors, [
            { key: "harm", model: modelOf("trauma", "harm") },
        ]);
        expect(items).toEqual([]);
        expect(errors).toEqual(["actor.item-system-type-required"]);
        expect(errorMessages[0]).toMatch(/demo-note-trauma-harm/);
        expect(errorMessages[0]).toMatch(/"injury", "trait"/);
    });

    it("builds the named one of several Item types", () => {
        const { items, errorCount } = build(Hm3Actors, [
            { key: "harm", model: modelOf("trauma", "harm"), hm3: { type: "injury" } },
        ]);
        expect(errorCount).toBe(0);
        expect(items[0].type).toBe("injury");
    });

    it("reports a note type the system has no Item type for, without failing", () => {
        const { items, errorCount, warnings } = build(Hm3Actors, [
            { key: "tonic", model: modelOf("concoctiongear", "tonic") },
        ]);
        expect(items).toEqual([]);
        expect(errorCount).toBe(0);
        expect(warnings).toEqual(["actor.item-system-type-unsupported"]);
    });
});

describe.each([
    ["loaded as the consumer's build configuration", true],
    ["in reach of the actor compiler only", false],
])("the completed embedded item against HM3's schema %s", (_where, loaded) => {
    /** The build configuration with HM3's schema cached where a fetch puts it. */
    function configWithHm3Schema() {
        const version = HM3_SCHEMA.systemVersion;
        const foreignCache = fs.mkdtempSync(path.join(ROOT, "foreign-"));
        fs.mkdirSync(path.join(foreignCache, `hm3@${version}`));
        fs.writeFileSync(
            path.join(foreignCache, `hm3@${version}`, "schema.json"),
            JSON.stringify(HM3_SCHEMA),
        );
        return {
            ...CONFIG,
            systems: { ...CONFIG.systems, hm3: { compatibility: { verified: version } } },
            paths: { ...CONFIG.paths, foreignCache },
        };
    }

    /** Build one being's HM3 items with the schema in reach. */
    function buildChecked(items: unknown[]) {
        const { compiler, errors } = compilerFor(Hm3Actors);
        const config = configWithHm3Schema();
        compiler.corpus = { records: RECORDS, config };
        if (loaded) consumerConfig.current = config;
        let built;
        try {
            built = compiler.buildEmbeddedItems(new Map(), ACTOR, { data: { items } }, "test");
        } finally {
            consumerConfig.current = undefined;
        }
        return {
            items: built,
            rules: errors.mock.calls.map(([, at]: any) => at?.rule),
            messages: errors.mock.calls.map(([message]: any) => message),
        };
    }

    it("reports a field the entry's system block writes that the Item type does not declare", () => {
        const { rules, messages } = buildChecked([
            {
                key: "blade-heirloom",
                model: modelOf("weapongear", "blade"),
                hm3: { system: { notAField: 1 } },
            },
        ]);
        expect(rules).toEqual(["actor.item-system-key-undeclared"]);
        expect(messages[0]).toMatch(/"blade-heirloom"/);
        expect(messages[0]).toMatch(/hm3/);
        expect(messages[0]).toMatch(/notAField/);
    });

    it("reports a field the entry writes once it changes the Item type", () => {
        const { rules, messages } = buildChecked([
            {
                key: "quiver",
                model: modelOf("containergear", "quiver"),
                hm3: { type: "miscgear", system: { capacity: { max: 4 } } },
            },
        ]);
        expect(rules).toEqual(["actor.item-system-key-undeclared"]);
        expect(messages[0]).toMatch(/"quiver"/);
        expect(messages[0]).toMatch(/capacity/);
    });

    it("drops a container field the model note supplies once the entry makes the item miscgear", () => {
        const { items, rules } = buildChecked([
            { key: "pack", model: modelOf("containergear", "backpack"), hm3: { type: "miscgear" } },
        ]);
        expect(rules).toEqual([]);
        expect(items).toHaveLength(1);
        expect(items[0].type).toBe("miscgear");
        expect(items[0].system.capacity).toBeUndefined();
    });

    it("keeps the fields the model note supplies that miscgear declares", () => {
        const { items } = buildChecked([
            { key: "pack", model: modelOf("containergear", "backpack"), hm3: { type: "miscgear" } },
        ]);
        expect(items[0].system).toMatchObject({ weight: 3, value: 8 });
    });

    it("reports the container field the entry itself writes on a miscgear item", () => {
        const { rules, messages } = buildChecked([
            {
                key: "pack",
                model: modelOf("containergear", "backpack"),
                hm3: { type: "miscgear", system: { capacity: { max: 5 } } },
            },
        ]);
        expect(rules).toEqual(["actor.item-system-key-undeclared"]);
        expect(messages[0]).toMatch(/"pack"/);
        expect(messages[0]).toMatch(/hm3/);
        expect(messages[0]).toMatch(/capacity/);
    });

    it("keeps the model note's container capacity where the entry keeps the type", () => {
        const { items, rules } = buildChecked([
            { key: "pack", model: modelOf("containergear", "backpack") },
        ]);
        expect(rules).toEqual([]);
        expect(items[0].type).toBe("containergear");
        expect(items[0].system.capacity).toMatchObject({ max: 30 });

        const sohl = build(Actors, [{ key: "pack", model: modelOf("containergear", "backpack") }]);
        expect(sohl.errorCount).toBe(0);
        expect(sohl.items[0].type).toBe("containergear");
        expect(sohl.items[0].system.maxCapacityBase).toBe(30);
    });

    it("reports nothing for an entry that writes declared fields", () => {
        const { items, rules } = buildChecked([
            {
                key: "blade",
                model: modelOf("weapongear", "blade"),
                hm3: { system: { notes: "x" } },
            },
        ]);
        expect(rules).toEqual([]);
        expect(items).toHaveLength(1);
    });
});

describe("a value the chosen Item type requires", () => {
    it("is a build error when the entry and the note leave it out", () => {
        const { items, errors } = build(Actors, [
            { key: "draught", name: "Draught", type: "concoctiongear", sohl: {} },
        ]);
        expect(items).toEqual([]);
        expect(errors).toEqual(["actor.item-required-value-missing"]);
    });

    it("builds once the entry states it", () => {
        const { items, errorCount } = build(Actors, [
            {
                key: "draught",
                name: "Draught",
                type: "concoctiongear",
                sohl: { system: { subType: "elixir" } },
            },
        ]);
        expect(errorCount).toBe(0);
        expect(items[0]).toMatchObject({ type: "concoctiongear", system: { subType: "elixir" } });
    });
});

describe("a system Address as a `data.items` model", () => {
    it("is refused, naming the note Address to write", () => {
        const { items, errors, errorMessages } = build(Actors, [
            {
                key: "blade",
                model: completeAddress({
                    package: "demo",
                    system: "sohl",
                    type: "weapongear",
                    shortcode: "blade",
                }),
            },
        ]);
        expect(items).toEqual([]);
        expect(errors).toEqual(["actor.item-model-system"]);
        expect(errorMessages[0]).toMatch(/`note` Address/);
    });
});

describe("an item note's own Item", () => {
    it("is made in a system whose block is present, an empty block included, and nowhere else", () => {
        const compiler = new Items({ contentBase: ".", dest: ".", skipDirectories: [] });
        expect(compiler.eligibleFor({ type: "miscgear", sohl: {} })).toBe(true);
        expect(compiler.eligibleFor({ type: "miscgear", hm3: {} })).toBe(false);
        expect(compiler.eligibleFor({ type: "miscgear", sohl: null })).toBe(false);
    });

    for (const [system, Compiler] of [
        ["sohl", Items],
        ["hm3", Hm3Items],
    ] as const) {
        it(`skips a note type ${system} has no Item type for, with information only`, () => {
            const compiler = new (Compiler as any)({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
            });
            const warnings = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
            const fm = { type: "concoctiongear", subType: "elixir", [system]: {} };
            expect(compiler.skipNote(fm)).toBe(system === "hm3");
            expect(warnings.mock.calls.map(([, at]: any) => at?.rule)).toEqual(
                system === "hm3" ? ["compile.item-type-unsupported"] : [],
            );
        });
    }

    it("builds a containergear note whose `hm3.type` is miscgear as an HM3 miscgear Item", () => {
        const compiler = new Hm3Items({ contentBase: ".", dest: ".", skipDirectories: [] });
        expect(compiler.itemSubtype({ type: "containergear", hm3: { type: "miscgear" } })).toBe(
            "miscgear",
        );
    });

    it("builds a containergear note mapped to HM3 miscgear with miscgear's fields only", () => {
        const fm = {
            ...record("containergear", "satchel", {}),
            data: { kind: "container", weight: 2, value: 6, capacity: 20 },
            sohl: { system: { maxCapacityBase: 20 } },
            hm3: { type: "miscgear", system: { notes: "Worn at the hip." } },
        };
        const hm3 = new Hm3Items({ contentBase: ".", dest: ".", skipDirectories: [] });
        hm3.corpus = { records: [], config: CONFIG };
        const doc = hm3.buildEntry(fm, "");
        expect(doc.type).toBe("miscgear");
        expect(doc.system).toMatchObject({ weight: 2, notes: "Worn at the hip." });
        expect(doc.system.capacity).toBeUndefined();
        expect(
            compareEmittedSystem({
                system: doc.system,
                artifact: HM3_SCHEMA,
                documentType: "Item",
                subtype: "miscgear",
                type: "containergear",
            }),
        ).toEqual([]);

        const sohl = new Items({ contentBase: ".", dest: ".", skipDirectories: [] });
        sohl.corpus = { records: [], config: CONFIG };
        const own = sohl.buildEntry(fm, "");
        expect(own.type).toBe("containergear");
        expect(own.system.maxCapacityBase).toBe(20);
    });

    it("builds an entry that maps a container to HM3 miscgear with miscgear's fields only", () => {
        const { items, errorCount } = build(Hm3Actors, [
            {
                key: "quiver",
                model: modelOf("containergear", "quiver"),
                data: { capacity: 12 },
                hm3: { type: "miscgear" },
            },
        ]);
        expect(errorCount).toBe(0);
        expect(items[0].type).toBe("miscgear");
        expect(
            compareEmittedSystem({
                system: items[0].system,
                artifact: HM3_SCHEMA,
                documentType: "Item",
                subtype: "miscgear",
                type: "containergear",
            }),
        ).toEqual([]);
    });

    it("refuses a containergear note whose `hm3.type` is the Actor type container", () => {
        const compiler = new Hm3Items({ contentBase: ".", dest: ".", skipDirectories: [] });
        expect(() =>
            compiler.itemSubtype({ type: "containergear", hm3: { type: "container" } }),
        ).toThrow(/hm3\.type` on a "containergear" note is "container".*Item types/);
    });
});
