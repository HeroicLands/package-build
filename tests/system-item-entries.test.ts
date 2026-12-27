/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { completeAddress } from "../engine/address.mjs";
import { loadItemsMap } from "../engine/actor-compiler.mjs";
import { foreignItemCatalogDirs, itemPackManifest } from "../engine/foreign-catalog.mjs";
import { configFromData, loadPackConfig } from "../engine/pack-config.mjs";
import { checkAuthoredSystemData } from "../engine/schema-check.mjs";
import { Items } from "../sohl/items.mjs";
import { systemItemEntries } from "../engine/system-item-entries.mjs";
/** Install a model record and the normal compiler's foreign index view. */
function setModelIndex(compiler: any, index: any) {
    const hit = index.addressHit?.("demo-note-weapongear-blade");
    const model = hit?.fm ?? hit;
    compiler.corpus = {
        records:
            model ? [{ ...model, package: "demo", type: "weapongear", shortcode: "blade" }] : [],
    };
    compiler.linkIndex = { foreign: index.foreign?.index ?? new Map() };
}

describe("system item entries", () => {
    it("replaces a matching entry in its original position and appends other entries", () => {
        const neutral = [
            { key: "first" },
            { key: "blade", name: "Seed", system: { quantity: 2 } },
            { key: "last" },
        ];
        const declared = [
            { key: "extra" },
            { key: "blade", model: "weapongear-axe" },
            { name: "unkeyed" },
        ];
        expect(systemItemEntries(neutral, declared, "sohl")).toEqual([
            { entry: neutral[0], block: "data", index: 0 },
            { entry: declared[1], block: "sohl", index: 1 },
            { entry: neutral[2], block: "data", index: 2 },
            { entry: declared[0], block: "sohl", index: 0 },
            { entry: declared[2], block: "sohl", index: 2 },
        ]);
    });
});

import { Actors } from "../sohl/actors.mjs";
import { Hm3Actors } from "../hm3/actors.mjs";
import { Hm3Items } from "../hm3/items.mjs";

it("propagates receiving-schema findings from the indexed model compiler", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "item-model-schema-"));
    fs.mkdirSync(path.join(root, "build"));
    fs.writeFileSync(
        path.join(root, "build", "schema.json"),
        JSON.stringify({
            version: 1,
            system: "sohl",
            systemVersion: "1.0.0",
            documents: { Item: { weapongear: { own: ["weight"], inherited: [] } } },
        }),
    );
    const config = {
        rootDir: root,
        packageKind: "systems",
        foundryPackage: "sohl",
        stats: { systemId: "sohl", systemVersion: "1.0.0" },
    };
    const check = vi
        .spyOn(Items.prototype, "reportUndeclaredSystemData")
        .mockImplementation(function (fm, block, documentType, subType) {
            expect(this.packSystem).toBe("sohl");
            const findings = checkAuthoredSystemData(fm, {
                block,
                documentType,
                subType,
                system: this.packSystem,
                config,
            });
            this.errorCount += findings.length;
            return findings.length;
        });
    const emitted = vi
        .spyOn(Items.prototype, "reportEmittedSystemData")
        .mockImplementation(function () {
            this.emittedFindings.set("Item|weapongear|invalid", {
                message: "invalid emitted field",
            });
            return 1;
        });
    try {
        const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        const model = completeAddress({
            package: "demo",
            system: "note",
            type: "weapongear",
            shortcode: "blade",
        });
        setModelIndex(compiler, {
            addressHit: () => ({
                type: "weapongear",
                shortcode: "blade",
                id: "item000000000000",
                name: { full: "Blade" },
                data: { kind: "weapon" },
                sohl: { type: "weapongear", templatePriority: null, system: { invalid: 1 } },
            }),
        } as any);
        const items = compiler.buildEmbeddedItems(
            new Map(),
            "actor0000000000",
            { data: { items: [{ model }] }, sohl: {} },
            "test",
        );
        expect(items).toEqual([]);
        expect(compiler.errorCount).toBe(1);
        expect(compiler.emittedFindings.has("Item|weapongear|invalid")).toBe(true);
    } finally {
        check.mockRestore();
        emitted.mockRestore();
        fs.rmSync(root, { recursive: true, force: true });
    }
});

for (const [system, Compiler] of [
    ["sohl", Actors],
    ["hm3", Hm3Actors],
] as const) {
    describe(`${system} neutral embedded items`, () => {
        it("consumes a system-only entry's matching key before emitting the Item", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const items = compiler.buildEmbeddedItems(
                new Map(),
                "actor0000000000",
                {
                    [system]: {
                        items: [
                            {
                                key: "blade",
                                type: "weapongear",
                                name: "Blade",
                                system: { shortcode: "blade" },
                            },
                        ],
                    },
                },
                "test",
            );
            expect(items).toHaveLength(1);
            expect(items[0]).toMatchObject({ type: "weapongear", name: "Blade" });
            expect(items[0]).not.toHaveProperty("key");
            expect(compiler.errorCount).toBe(0);
        });
        it("resolves native defaults and validates explicit types", () => {
            const compiler = new Compiler.itemCompiler({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
            });
            const projectile = { type: "projectilegear", [system]: {} };
            expect(compiler.itemSubtype(projectile)).toBe(
                system === "hm3" ? "missilegear" : "projectilegear",
            );
            expect(compiler.itemSubtype({ type: "weapongear", [system]: {} })).toBe("weapongear");
            expect(() =>
                compiler.itemSubtype({ type: "weapongear", [system]: { type: "missilgear" } }),
            ).toThrow();
            if (system === "hm3") {
                for (const type of ["mysticalability", "trauma"]) {
                    expect(() => compiler.itemSubtype({ type, hm3: {} })).toThrow();
                }
                expect(
                    compiler.itemSubtype({ type: "mysticalability", hm3: { type: "spell" } }),
                ).toBe("spell");
                expect(
                    compiler.itemSubtype({ type: "weapongear", hm3: { type: "missilegear" } }),
                ).toBe("missilegear");
                expect(
                    compiler.itemSubtype({ type: "projectilegear", hm3: { type: "armorgear" } }),
                ).toBe("armorgear");
                for (const type of ["affliction", "concoctiongear"]) {
                    expect(() => compiler.itemSubtype({ type, hm3: {} })).toThrow(
                        /no default Item type/,
                    );
                    expect(compiler.itemSubtype({ type, hm3: { type: "armorgear" } })).toBe(
                        "armorgear",
                    );
                }
            }
        });
        it("applies a system-block override to the note's own Item", () => {
            const compiler = new Compiler.itemCompiler({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
            });
            const item = compiler.buildEntry(
                {
                    type: "projectilegear",
                    subType: "arrow",
                    id: "item000000000000",
                    shortcode: "arrow",
                    name: { full: "Arrow" },
                    data: { kind: "projectile" },
                    [system]: { type: "armorgear", templatePriority: null, system: {} },
                },
                "",
            );
            expect(item.type).toBe("armorgear");
        });
        it("refuses an ambiguous model and continues with other entries", () => {
            if (system !== "hm3") return;
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "trauma",
                shortcode: "harm",
            });
            compiler.corpus = {
                records: [{ package: "demo", type: "trauma", shortcode: "harm", hm3: {} }],
            };
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ambiguous-item-"));
            const file = path.join(dir, "being.md");
            fs.writeFileSync(
                file,
                "---\ndata:\n  items:\n    - model: demo-note-trauma-harm\n---\n",
            );
            compiler.currentNote = { absPath: file };
            const findings = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
            const items = compiler.buildEmbeddedItems(
                new Map(),
                "actor0000000000",
                {
                    data: { items: [{ key: "harm", model }] },
                    hm3: {
                        items: [
                            { type: "weapongear", name: "Blade", system: { shortcode: "blade" } },
                        ],
                    },
                },
                "test",
            );
            expect(findings).toHaveBeenCalledWith(
                expect.stringContaining("hm3.type"),
                expect.objectContaining({ rule: "actor.item-system-type-required" }),
            );
            expect(compiler.errorCount).toBe(1);
            expect(items).toHaveLength(1);
            expect(items[0].type).toBe("weapongear");
            fs.rmSync(dir, { recursive: true, force: true });
        });
        it("locates invalid item note types on the system field", () => {
            if (system !== "hm3") return;
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "invalid-item-type-"));
            const file = path.join(dir, "item.md");
            const compiler = new Compiler.itemCompiler({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
            });
            compiler.currentNote = { absPath: file };
            for (const [raw, authored] of [
                ["projectilegear", "projectilegear"],
                [["missilegear"], "[missilegear]"],
                [42, "42"],
                [{}, "{}"],
                ["", "''"],
            ] as const) {
                fs.writeFileSync(
                    file,
                    `---\ntype: projectilegear\nhm3:\n  type: ${authored}\n---\n`,
                );
                try {
                    compiler.itemSubtype({ type: "projectilegear", hm3: { type: raw } });
                    throw new Error("expected a finding");
                } catch (error) {
                    const finding = error as Error & {
                        position?: { line: number; column: number };
                    };
                    expect(finding.message).toContain("hm3.type");
                    expect(finding.position).toEqual({ line: 4, column: 3 });
                }
            }
            fs.rmSync(dir, { recursive: true, force: true });
        });
        it("reports malformed indexed models at the exact reference and keeps other entries", () => {
            if (system !== "hm3") return;
            for (const block of ["missilegear", { type: ["missilegear"] }, { type: 42 }]) {
                for (const cached of [false, true]) {
                    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bad-model-"));
                    const file = path.join(dir, "being.md");
                    fs.writeFileSync(
                        file,
                        "---\ndata:\n  items:\n    - key: a\n      model: demo-note-weapongear-blade\n---\n",
                    );
                    const compiler = new Compiler({
                        contentBase: ".",
                        dest: ".",
                        skipDirectories: [],
                    });
                    compiler.currentNote = { absPath: file };
                    const record = {
                        package: "demo",
                        type: "weapongear",
                        shortcode: "blade",
                        hm3: block,
                    };
                    if (cached)
                        compiler.linkIndex = {
                            foreign: new Map([
                                ["demo-sohl-weapongear-blade", { itemRecord: record }],
                            ]),
                        };
                    else compiler.corpus = { records: [record] };
                    const findings = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
                    const model = completeAddress({
                        package: "demo",
                        system: "note",
                        type: "weapongear",
                        shortcode: "blade",
                    });
                    const items = compiler.buildEmbeddedItems(
                        new Map(),
                        "actor0000000000",
                        {
                            data: { items: [{ key: "a", model }] },
                            hm3: {
                                items: [
                                    {
                                        type: "weapongear",
                                        name: "Blade",
                                        system: { shortcode: "blade" },
                                    },
                                ],
                            },
                        },
                        "test",
                    );
                    expect(findings).toHaveBeenCalledTimes(1);
                    expect(findings.mock.calls[0][1]).toEqual({
                        line: 5,
                        column: 14,
                        rule: "actor.item-model-unresolved",
                    });
                    expect(compiler.errorCount).toBe(0);
                    expect(items).toHaveLength(1);
                    fs.rmSync(dir, { recursive: true, force: true });
                }
            }
        });
        it("rejects an unknown same-key reference type at its own field", () => {
            if (system !== "hm3") return;
            for (const type of ["missilgear", "trauma", "being", ["missilegear"]]) {
                const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bad-overlay-"));
                const file = path.join(dir, "being.md");
                fs.writeFileSync(
                    file,
                    `---\nhm3:\n  items:\n    - key: a\n      type: ${typeof type === "string" ? type : "[missilegear]"}\ndata:\n  items:\n    - key: a\n      model: demo-note-weapongear-blade\n---\n`,
                );
                const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
                compiler.currentNote = { absPath: file };
                const model = completeAddress({
                    package: "demo",
                    system: "note",
                    type: "weapongear",
                    shortcode: "blade",
                });
                compiler.corpus = {
                    records: [{ package: "demo", type: "weapongear", shortcode: "blade", hm3: {} }],
                };
                const findings = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
                const catalogue = new Map([
                    ["demo:weapongear:blade", { type: "weapongear", name: "Blade", system: {} }],
                ]);
                const items = compiler.buildEmbeddedItems(
                    catalogue,
                    "actor0000000000",
                    {
                        data: { items: [{ key: "a", model }] },
                        hm3: { items: [{ key: "a", type }] },
                    },
                    "test",
                );
                expect(items).toEqual([]);
                expect(findings).toHaveBeenCalledTimes(1);
                expect(findings.mock.calls[0][1]).toEqual({
                    line: 5,
                    column: 7,
                    rule: "actor.item-type-invalid",
                });
                if (type === "trauma") {
                    expect(findings.mock.calls[0][0]).toContain("injury");
                    expect(findings.mock.calls[0][0]).toContain("trait");
                    expect(findings.mock.calls[0][0]).toContain("one of those subtypes");
                }
                if (type === "being") {
                    expect(findings.mock.calls[0][0]).toContain("write a declared item type");
                    expect(findings.mock.calls[0][0]).not.toContain("one of those subtypes");
                }
                expect(compiler.errorCount).toBe(1);
                fs.rmSync(dir, { recursive: true, force: true });
            }
        });
        it("translates the same system reference type with or without a neutral model", () => {
            if (system !== "hm3") return;
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            compiler.corpus = {
                records: [{ package: "demo", type: "weapongear", shortcode: "blade", hm3: {} }],
            };
            const catalogue = new Map([
                [
                    "demo:weapongear:blade",
                    { type: "weapongear", name: "Blade", img: "blade.webp", system: {} },
                ],
            ]);
            const paired = compiler.buildEmbeddedItems(
                catalogue,
                "actor0000000000",
                {
                    data: { items: [{ key: "a", model }] },
                    hm3: {
                        items: [
                            {
                                key: "a",
                                type: "projectilegear",
                                name: "Arrow",
                                system: { shortcode: "arrow" },
                            },
                        ],
                    },
                },
                "test",
            );
            const inline = compiler.buildEmbeddedItems(
                new Map(),
                "actor0000000001",
                {
                    hm3: {
                        items: [
                            {
                                type: "projectilegear",
                                name: "Arrow",
                                system: { shortcode: "arrow" },
                            },
                        ],
                    },
                },
                "test",
            );
            expect(paired[0].type).toBe("missilegear");
            expect(inline[0].type).toBe("missilegear");
            expect(compiler.errorCount).toBe(0);
        });
        it("keeps a projectile model's resolved system type in the catalogue", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "projectilegear",
                shortcode: "arrow",
            });
            compiler.corpus = {
                records: [
                    {
                        package: "demo",
                        type: "projectilegear",
                        shortcode: "arrow",
                        id: "item000000000000",
                        name: { full: "Arrow" },
                        data: { kind: "projectile" },
                        [system]: { templatePriority: null, system: { subType: "arrow" } },
                    },
                ],
            };
            const nativeType = system === "hm3" ? "missilegear" : "projectilegear";
            const catalogue = new Map([
                [
                    `demo:${nativeType}:arrow`,
                    {
                        type: nativeType,
                        name: "Arrow",
                        system: { shortcode: "arrow", quantity: 1 },
                    },
                ],
            ]);
            const items = compiler.buildEmbeddedItems(
                catalogue,
                "actor0000000000",
                {
                    data: { items: [{ key: "arrow", model }] },
                    [system]: { items: [{ key: "arrow", model, system: { quantity: 2 } }] },
                },
                "test",
            );
            expect(items).toHaveLength(1);
            expect(items[0].type).toBe(nativeType);
            // The shared fixture registers SoHL's item defaults for both compilers.
            expect(items[0].img).toBe("systems/sohl/icons/arrow.svg");
            expect(items[0]).not.toHaveProperty("key");
            expect(items[0]).not.toHaveProperty("kind");
            expect(catalogue.has(`demo:${nativeType}:arrow`)).toBe(true);
            expect(compiler.errorCount).toBe(0);
        });

        it("locates a missing documentation page at the neutral model and gives a remedy", () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "item-model-position-"));
            const file = path.join(dir, "being.md");
            fs.writeFileSync(
                file,
                `---\n${system}:\n  items:\n    - type: weapongear\ndata:\n  items:\n    - model: weapongear-blade\n---\n`,
            );
            try {
                const compiler = new Compiler({ contentBase: dir, dest: dir, skipDirectories: [] });
                compiler.currentNote = { absPath: file };
                const error = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
                const model = completeAddress({
                    package: "demo",
                    system: "note",
                    type: "weapongear",
                    shortcode: "blade",
                });
                setModelIndex(compiler, {
                    addressHit: () => ({
                        type: "weapongear",
                        shortcode: "blade",
                        id: "item000000000000",
                        name: { full: "Blade" },
                        data: { kind: "weapon" },
                        [system]: { type: "weapongear", templatePriority: null },
                    }),
                    foreign: {
                        index: new Map([
                            [
                                "demo-note-weapongear-blade",
                                { uuid: "Compendium.demo.docs.JournalEntry.blade" },
                            ],
                        ]),
                    },
                } as any);
                compiler.buildEmbeddedItems(
                    new Map(),
                    "actor0000000000",
                    { data: { items: [{ model }] }, [system]: {} },
                    "test",
                );
                expect(error).toHaveBeenCalledWith(
                    expect.stringMatching(/publish.*page.*correct.*model/i),
                    expect.objectContaining({ line: 7 }),
                );
                expect(compiler.errorCount).toBe(0);
            } finally {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        });
        it("replaces a model's list with the same-key system list", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            setModelIndex(compiler, {
                addressHit: () => ({ fm: { [system]: { type: "weapongear" } } }),
            } as any);
            const catalogue = new Map([
                [
                    "demo:weapongear:blade",
                    {
                        type: "weapongear",
                        name: "Blade",
                        effects: [{ _id: "effectold0000000" }],
                        system: { shortcode: "blade" },
                    },
                ],
            ]);
            const fm = {
                data: { items: [{ key: "a", model }] },
                [system]: {
                    items: [{ key: "a", model, effects: [{ _id: "effectnew0000000" }] }],
                },
            };
            const items = compiler.buildEmbeddedItems(catalogue, "actor0000000000", fm, "test");
            expect(items).toHaveLength(1);
            expect(items[0].effects.map((effect: any) => effect._id)).toEqual(["effectnew0000000"]);
        });
        it("does not resolve a foreign model's pack folder while embedding", () => {
            const compiler = new Compiler({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
                folderResolver: () => {
                    throw new Error("local folder resolver called");
                },
            });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            setModelIndex(compiler, {
                addressHit: () => ({
                    type: "weapongear",
                    shortcode: "blade",
                    id: "item000000000000",
                    name: { full: "Blade" },
                    data: { kind: "weapon", packFolder: "demo-note-folder-weapons" },
                    [system]: { type: "weapongear", templatePriority: null, system: { weight: 3 } },
                }),
            } as any);
            const items = compiler.buildEmbeddedItems(
                new Map(),
                "actor0000000000",
                { data: { items: [{ model }] }, [system]: {} },
                "test",
            );
            expect(items).toHaveLength(1);
            expect(items[0]).not.toHaveProperty("folder");
            expect(compiler.errorCount).toBe(0);
        });
        it("replaces a model in place and appends an unmatched item", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const address = (code: string) =>
                completeAddress({ package: "demo", system, type: "weapongear", shortcode: code });
            const note = (code: string) =>
                completeAddress({
                    package: "demo",
                    system: "note",
                    type: "weapongear",
                    shortcode: code,
                });
            compiler.corpus = {
                records: ["blade", "spear"].map((shortcode) => ({
                    package: "demo",
                    type: "weapongear",
                    shortcode,
                    [system]: { templatePriority: null },
                })),
            };
            const catalogue = new Map(
                ["blade", "spear", "axe"].map((shortcode) => [
                    `demo:weapongear:${shortcode}`,
                    { type: "weapongear", name: shortcode, system: { shortcode } },
                ]),
            );
            const fm = {
                data: {
                    items: [
                        {
                            key: "primary",
                            model: note("blade"),
                            name: "Old blade",
                            data: { quantity: 2 },
                        },
                        { key: "spear", model: note("spear") },
                    ],
                },
                [system]: {
                    items: [
                        { type: "weapongear", name: "Spare", system: { shortcode: "spare" } },
                        { key: "primary", model: address("axe") },
                    ],
                },
            };
            const items = compiler.buildEmbeddedItems(catalogue, "actor0000000000", fm, "test");
            expect(items.map((item: any) => item.name)).toEqual(["axe", "spear", "Spare"]);
            expect(items[0].system).not.toHaveProperty("quantity");
            expect(compiler.errorCount).toBe(0);
        });
        it("compiles the model named by the replacement using its mapped block type", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            setModelIndex(compiler, {
                addressHit: () => ({
                    type: "weapongear",
                    shortcode: "blade",
                    id: "item000000000000",
                    name: { full: "Blade" },
                    data: { kind: "weapon", system: { quantity: 2 } },
                    [system]: { templatePriority: null, system: { weight: 3 } },
                }),
                foreign: {
                    index: new Map([
                        [
                            "demo-note-weapongear-blade",
                            {
                                anchors: {
                                    $lead: "Compendium.demo.docs.JournalEntry.blade.JournalEntryPage.intro",
                                },
                            },
                        ],
                    ]),
                },
            } as any);
            const fm = {
                data: { items: [{ key: "blade", kind: "weapon", model }] },
                [system]: { items: [{ key: "blade", model, system: { quantity: 4 } }] },
            };
            const items = compiler.buildEmbeddedItems(new Map(), "actor0000000000", fm, "test");
            expect(items).toHaveLength(1);
            expect(items[0]).toMatchObject({
                type: "weapongear",
                name: "Blade",
                system: { quantity: 4, weight: 3 },
            });
            expect(items[0].system[system === "sohl" ? "docHtml" : "description"]).toBe(
                "@UUID[Compendium.demo.docs.JournalEntry.blade.JournalEntryPage.intro]{Blade}",
            );
            expect(items[0]).not.toHaveProperty("key");
            expect(items[0]).not.toHaveProperty("kind");
            expect(compiler.errorCount).toBe(0);
        });
        it("emits an inline item with a type and silently skips absent system blocks", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            setModelIndex(compiler, {
                addressHit: () => ({ fm: { data: { kind: "weapon", name: "Blade" } } }),
            } as any);
            const fm = {
                data: {
                    items: [
                        { key: "blade", model },
                        { key: "a", name: "Inline", type: "weapongear" },
                        { key: "u", name: "Unmapped", type: "armorgear" },
                    ],
                },
                [system]: {
                    items: [
                        {
                            key: "a",
                            type: "weapongear",
                            name: "Inline",
                            system: { shortcode: "inline" },
                        },
                    ],
                },
            };
            const items = compiler.buildEmbeddedItems(new Map(), "actor0000000000", fm, "test");
            expect(items).toHaveLength(1);
            expect(items[0].name).toBe("Inline");
            expect(compiler.errorCount).toBe(0);
        });
        it("reports a missing subclass item compiler", () => {
            class IncompleteCompiler extends Compiler {
                static itemCompiler = undefined;
            }
            const compiler = new IncompleteCompiler({
                contentBase: ".",
                dest: ".",
                skipDirectories: [],
            });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            setModelIndex(compiler, {
                addressHit: () => ({
                    type: "weapongear",
                    shortcode: "blade",
                    [system]: { type: "weapongear" },
                }),
            } as any);
            expect(() =>
                compiler.buildEmbeddedItems(
                    new Map(),
                    "actor0000000000",
                    { data: { items: [{ model }] }, [system]: {} },
                    "test",
                ),
            ).toThrow(/IncompleteCompiler must declare a static itemCompiler/);
        });
        it.each(["elixir", "potion", "simples"])(
            "compiles a model with kind %s without mapping its type",
            (kind) => {
                const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
                const model = completeAddress({
                    package: "demo",
                    system: "note",
                    type: "weapongear",
                    shortcode: "blade",
                });
                const note = {
                    data: { kind, name: "Model name" },
                    [system]: { type: "weapongear", system: { weight: 3 } },
                };
                setModelIndex(compiler, { addressHit: () => ({ fm: note }) } as any);
                const catalogue = new Map([
                    [
                        "demo:weapongear:blade",
                        {
                            type: "weapongear",
                            name: "Compiled",
                            system: { shortcode: "blade", weight: 3 },
                        },
                    ],
                ]);
                const items = compiler.buildEmbeddedItems(
                    catalogue,
                    "actor0000000000",
                    { data: { items: [{ model }] }, [system]: {} },
                    "test",
                );
                expect(items).toHaveLength(1);
                expect(items[0]).toMatchObject({
                    type: "weapongear",
                    name: "Model name",
                    system: { weight: 3 },
                });
                expect(items[0]).not.toHaveProperty("kind");
            },
        );
        it("uses neutral model defaults and applies entry fields", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            const note = {
                data: { kind: "weapon", name: "Model name", weight: 7 },
                [system]: { type: "weapongear", system: { weight: 3 } },
            };
            setModelIndex(compiler, { addressHit: () => ({ fm: note }) } as any);
            const catalogue = new Map([
                [
                    `demo:weapongear:blade`,
                    {
                        type: "weapongear",
                        name: "Compiled",
                        system: { shortcode: "blade", weight: 3 },
                    },
                ],
            ]);
            const fm = {
                data: { items: [{ key: "blade", model, data: { quantity: 4 } }] },
                [system]: {},
            };
            const items = compiler.buildEmbeddedItems(catalogue, "actor0000000000", fm, "test");
            expect(items).toHaveLength(1);
            expect(items[0]).toMatchObject({
                name: "Model name",
                system: { quantity: 4, weight: 3 },
            });
        });
        it("takes the replacement model defaults and the replacement entry fields", () => {
            const compiler = new Compiler({ contentBase: ".", dest: ".", skipDirectories: [] });
            const model = completeAddress({
                package: "demo",
                system: "note",
                type: "weapongear",
                shortcode: "blade",
            });
            const note = { [system]: { type: "weapongear", system: { weight: 3 } } };
            setModelIndex(compiler, { addressHit: () => ({ fm: note }) } as any);
            const catalogue = new Map([
                [
                    `${system}:weapongear:blade`,
                    {
                        type: "weapongear",
                        name: "Blade",
                        system: { shortcode: "blade", weight: 3, quantity: 1 },
                    },
                ],
                [
                    `demo:weapongear:blade`,
                    {
                        type: "weapongear",
                        name: "Blade",
                        system: { shortcode: "blade", weight: 3, quantity: 1 },
                    },
                ],
            ]);
            const fm = {
                data: {
                    items: [
                        {
                            key: "a",
                            model,
                            kind: "weapon",
                            name: "Short blade",
                            system: { quantity: 2 },
                        },
                    ],
                },
                [system]: { items: [{ key: "a", model, system: { weight: 4 } }] },
            };
            const items = compiler.buildEmbeddedItems(catalogue, "actor0000000000", fm, "test");
            expect(items).toHaveLength(1);
            expect(items[0]).toMatchObject({
                name: "Blade",
                system: { quantity: 1, weight: 4 },
            });
            expect(items[0]).not.toHaveProperty("kind");
            expect(items[0]).not.toHaveProperty("key");
        });
    });
}

it("rejects a private wrapper on a neutral item model", async () => {
    const { checkItems } = await import("../engine/item-entries.mjs");
    const { readCanonicalKey } = await import("../engine/address.mjs");
    const note = {
        file: "hero.md",
        raw: "---\ndata:\n  items:\n    - model:\n        ref: demo-note-weapongear-missing\n        secret: true\n---\n",
        fm: {
            data: {
                items: [
                    {
                        model: {
                            ref: readCanonicalKey("demo-note-weapongear-missing"),
                            secret: true,
                        },
                    },
                ],
            },
        },
    };
    const index = {
        contentPackage: "demo",
        config: { contentPackage: "demo" },
        addressHit: () => false,
    };
    const findings = checkItems(note, { index });
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
        line: 5,
        message: expect.stringContaining("not an accepted Address"),
    });
});

it("locates a wrong-system model on the selected system entry", () => {
    const model = "demo-hm3-weapongear-blade";
    const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    compiler.currentNote = {
        raw: `---\ndata:\n  items:\n    - model: ${model}\nsohl:\n  items:\n    - model: ${model}\n---\n`,
    };
    const report = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
    compiler.buildEmbeddedItems(
        new Map(),
        "actor",
        {
            data: { items: [{ model }] },
            sohl: { items: [{ model }] },
        },
        "actor",
    );
    expect(report.mock.calls).toEqual([
        [
            expect.stringContaining("`note` Address"),
            expect.objectContaining({ rule: "actor.item-model-system", line: 4, column: 14 }),
        ],
        [
            expect.any(String),
            expect.objectContaining({ rule: "actor.item-model-system", line: 7, column: 14 }),
        ],
    ]);
});

it.each(["data", "sohl"])(
    "locates the visible %s.items model after a private entry",
    async (block) => {
        const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
        const missing =
            block === "data" ?
                { key: "two", model: "demo-note-skill-missing" }
            :   { model: "demo-sohl-skill-missing" };
        const privateSkill = { key: "one", model: { ref: "demo-sohl-skill-hidden", secret: true } };
        const neutral = { key: "one", model: "demo-note-skill-hidden" };
        const fm = {
            type: "being",
            package: "demo",
            data: { items: block === "data" ? [neutral, missing] : [] },
            sohl: { items: block === "sohl" ? [privateSkill, missing] : [privateSkill] },
        };
        const raw = `---\n${YAML.stringify(fm)}---\n`;
        const lines = raw.split("\n");
        const modelLine = lines.findIndex((line) => line.includes(missing.model));
        const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        compiler.currentNote = { raw };
        const report = vi.spyOn(compiler, "noteWarn").mockImplementation(() => {});
        const projected = projectPopulationFrontmatter(fm, "public", {
            system: "sohl",
            authoredItems: fm.data.items,
        });
        expect(JSON.stringify(projected)).not.toContain("hidden");
        compiler.buildEmbeddedItems(new Map(), "actor", projected, "actor");
        expect(report.mock.calls).toEqual([
            [
                expect.stringContaining("missing"),
                expect.objectContaining({
                    rule:
                        block === "data" ?
                            "actor.item-model-unresolved"
                        :   "actor.item-predefined-missing",
                    line: modelLine + 1,
                    column: lines[modelLine].indexOf(missing.model) + 1,
                }),
            ],
        ]);
        expect(JSON.stringify(report.mock.calls)).not.toContain("hidden");
    },
);

it("reads a private actor skill model with its normal system identity", () => {
    const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    const ref = completeAddress({
        package: "demo",
        system: "sohl",
        type: "skill",
        shortcode: "hidden",
    });
    const parsed = compiler.readModel({ ref, secret: true }, 0, "Hero");
    expect(parsed).toMatchObject({
        package: "demo",
        system: "sohl",
        type: "skill",
        shortcode: "hidden",
    });
});

it("compiles a private skill only for a full-audience actor", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    const ref = completeAddress({
        package: "demo",
        system: "sohl",
        type: "skill",
        shortcode: "hidden",
    });
    const fm = {
        sohl: { items: [{ model: { ref, secret: true }, system: { masteryLevelBase: 62 } }] },
    };
    const catalogue = new Map([
        [
            "demo:skill:hidden",
            {
                type: "skill",
                name: "Hidden",
                system: { shortcode: "hidden", masteryLevelBase: 10 },
            },
        ],
    ]);
    const publicItems = compiler.buildEmbeddedItems(
        catalogue,
        "actor0000000000",
        projectPopulationFrontmatter(fm),
        "test",
    );
    const privateItems = compiler.buildEmbeddedItems(
        catalogue,
        "actor0000000000",
        projectPopulationFrontmatter(fm, "all"),
        "test",
    );
    expect(publicItems).toEqual([]);
    expect(privateItems).toHaveLength(1);
    expect(privateItems[0]).toMatchObject({ name: "Hidden", system: { masteryLevelBase: 62 } });
});

it("retains a public HM3 actor item that shares a key with an independent private SoHL item", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const compiler = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    const fm = {
        sohl: { items: [{ key: "trained", model: { ref: "skill-hidden", secret: true } }] },
        hm3: {
            items: [
                {
                    key: "trained",
                    type: "weapongear",
                    name: "Public blade",
                    system: { shortcode: "blade" },
                },
            ],
        },
    };
    const projected = projectPopulationFrontmatter(fm);
    const items = compiler.buildEmbeddedItems(new Map(), "actor0000000000", projected, "test");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "Public blade", type: "weapongear" });
    expect(JSON.stringify(projected)).not.toContain("skill-hidden");
});

it("projects a private system override only from its own public actor", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const neutralModel = completeAddress({
        package: "demo",
        system: "note",
        type: "weapongear",
        shortcode: "blade",
    });
    const secretModel = completeAddress({
        package: "demo",
        system: "sohl",
        type: "skill",
        shortcode: "hidden",
    });
    const fm = {
        type: "being",
        data: { items: [{ key: "trained", model: neutralModel, name: "Public blade" }] },
        sohl: {
            items: [
                {
                    key: "trained",
                    model: { ref: secretModel, secret: true },
                    system: { masteryLevelBase: 62 },
                },
            ],
        },
        hm3: {
            items: [
                {
                    key: "trained",
                    type: "weapongear",
                    name: "Public blade",
                    system: { shortcode: "blade", weight: 3 },
                },
            ],
        },
    };
    const hm3 = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    setModelIndex(hm3, { addressHit: () => ({ fm: { hm3: { type: "weapongear" } } }) });
    const catalogue = new Map([
        [
            "demo:weapongear:blade",
            { type: "weapongear", name: "Blade", system: { shortcode: "blade" } },
        ],
    ]);
    const publicHm3 = hm3.buildEmbeddedItems(
        catalogue,
        "actor0000000000",
        projectPopulationFrontmatter(fm, "public", { system: "hm3" }),
        "test",
    );
    expect(publicHm3).toHaveLength(1);
    expect(publicHm3[0]).toMatchObject({
        type: "weapongear",
        name: "Public blade",
        system: { weight: 3 },
    });
    const sohl = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    const publicSohl = sohl.buildEmbeddedItems(
        catalogue,
        "actor0000000000",
        projectPopulationFrontmatter(fm, "public", { system: "sohl" }),
        "test",
    );
    expect(publicSohl).toEqual([]);
    setModelIndex(sohl, { addressHit: () => ({ fm: { sohl: { type: "weapongear" } } }) });
    catalogue.set("demo:skill:hidden", {
        type: "skill",
        name: "Hidden skill",
        system: { shortcode: "hidden", masteryLevelBase: 10 },
    });
    const privateSohl = sohl.buildEmbeddedItems(
        catalogue,
        "actor0000000000",
        projectPopulationFrontmatter(fm, "all", { system: "sohl" }),
        "test",
    );
    expect(privateSohl).toHaveLength(1);
    expect(privateSohl[0]).toMatchObject({ type: "skill", system: { masteryLevelBase: 62 } });
    expect(JSON.stringify(projectPopulationFrontmatter(fm))).not.toContain("hidden");
    expect(projectPopulationFrontmatter(fm, "all").sohl.items[0].model).toEqual({
        ref: secretModel,
        secret: true,
    });
});

it.each(["weapon", "same-skill"])(
    "projects a private shared skill before compiling a public HM3 %s",
    async (variant) => {
        const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
        const noteSkill = completeAddress({
            package: "demo",
            system: "note",
            type: "skill",
            shortcode: "hidden",
        });
        const sohlSkill = completeAddress({
            package: "demo",
            system: "sohl",
            type: "skill",
            shortcode: "hidden",
        });
        const hm3Model = completeAddress({
            package: "demo",
            system: "hm3",
            type: variant === "weapon" ? "weapongear" : "skill",
            shortcode: variant === "weapon" ? "blade" : "hidden",
        });
        const fm = {
            package: "demo",
            type: "being",
            data: {
                items: [{ key: "trained", model: noteSkill, system: { masteryLevelBase: 62 } }],
            },
            sohl: { items: [{ key: "trained", model: { ref: sohlSkill, secret: true } }] },
            hm3: {
                items: [
                    {
                        key: "trained",
                        model: hm3Model,
                        name: variant === "weapon" ? "Public blade" : "Hidden skill",
                    },
                ],
            },
        };
        const compiler = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        compiler.corpus = {
            records: [
                { package: "demo", type: "skill", shortcode: "hidden", hm3: { type: "skill" } },
            ],
        };
        compiler.linkIndex = { foreign: new Map() };
        const catalogue = new Map([
            [
                "demo:weapongear:blade",
                { type: "weapongear", name: "Public blade", system: { shortcode: "blade" } },
            ],
            [
                "demo:skill:hidden",
                {
                    type: "skill",
                    name: "Hidden skill",
                    system: { shortcode: "hidden", masteryLevelBase: 10 },
                },
            ],
        ]);
        const publicItems = compiler.buildEmbeddedItems(
            catalogue,
            "actor0000000000",
            projectPopulationFrontmatter(fm, "public", { system: "hm3" }),
            "test",
        );
        if (variant === "weapon") {
            expect(publicItems).toHaveLength(1);
            expect(publicItems[0]).toMatchObject({ name: "Public blade", type: "weapongear" });
            expect(JSON.stringify(publicItems)).not.toContain("62");
            expect(JSON.stringify(publicItems)).not.toContain("hidden");
        } else expect(publicItems).toEqual([]);
        const fullCompiler = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        fullCompiler.corpus = compiler.corpus;
        fullCompiler.linkIndex = compiler.linkIndex;
        const fullItems = fullCompiler.buildEmbeddedItems(
            catalogue,
            "actor0000000000",
            projectPopulationFrontmatter(fm, "all", { system: "hm3" }),
            "test",
        );
        expect(fullItems).toHaveLength(1);
        if (variant === "same-skill") expect(fullItems[0].system.masteryLevelBase).toBe(10);
        else expect(fullItems[0].system).not.toHaveProperty("masteryLevelBase");
        if (variant === "same-skill")
            expect(fullItems[0]).toMatchObject({ type: "skill", name: "Hidden skill" });
    },
);

it("compiles an ordinary HM3 inline item without a model catalog", () => {
    const compiler = new Hm3Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    const fm = {
        hm3: {
            items: [
                {
                    type: "weapongear",
                    name: "Blade",
                    system: { shortcode: "blade" },
                },
            ],
        },
    };
    const items = compiler.buildEmbeddedItems(new Map(), "actor0000000000", fm, "test");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ type: "weapongear", name: "Blade" });
    expect(compiler.errorCount).toBe(0);
});

describe("derived skill parent on embedded items", () => {
    it.each(["local", "foreign"] as const)(
        "checks source ownership for a %s skill at the internal compiler boundary",
        (scope) => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), "skill-model-location-"));
            const actorFile = path.join(root, "actor.md");
            const skillFile = path.join(root, "skill.md");
            const pkg = scope === "local" ? "demo" : "other";
            const model = completeAddress({
                package: pkg,
                system: "note",
                type: "skill",
                shortcode: "spirit",
            });
            fs.writeFileSync(
                actorFile,
                `---\ndata:\n  items:\n    - model: ${pkg}-note-skill-spirit\nsohl:\n  system:\n    parentSkillCode: actor-value\n---\n`,
            );
            fs.writeFileSync(
                skillFile,
                "---\ntype: skill\nsubType: mystical\nsohl:\n  system:\n    parentSkillCode: invalid\ndata:\n  templatePriority: null\n---\n",
            );
            const source = {
                package: pkg,
                type: "skill",
                shortcode: "spirit",
                name: { full: "Spirit" },
                file: { path: "skill.md" },
                subType: "mystical",
                data: { templatePriority: null },
                sohl: { system: { parentSkillCode: "invalid" } },
            };
            const compiler = new Actors({ contentBase: root, dest: root, skipDirectories: [] });
            compiler.currentNote = { absPath: actorFile };
            compiler.corpus = { records: scope === "local" ? [source] : [] };
            // This injected record isolates source-ownership checks inside the compiler.
            compiler.linkIndex = {
                foreign: new Map(
                    scope === "foreign" ?
                        [["other-sohl-skill-spirit", { itemRecord: source }]]
                    :   [],
                ),
            };
            const diagnostic = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
            try {
                const items = compiler.buildEmbeddedItems(
                    new Map(),
                    "actor0000000000",
                    { data: { items: [{ model }] }, sohl: {} },
                    "test",
                );
                if (scope === "local") {
                    expect(items).toEqual([]);
                    expect(diagnostic).toHaveBeenCalledOnce();
                    const [, position] = diagnostic.mock.calls[0];
                    expect(position.rule).toBe("compile.derived-field-authored");
                    expect(position.file).toBe(skillFile);
                    expect(position.line).toBe(6);
                } else {
                    expect(items).toHaveLength(1);
                    expect(items[0]).toMatchObject({
                        type: "skill",
                        name: "Spirit",
                        system: { parentSkillCode: "invalid" },
                    });
                    expect(compiler.errorCount).toBe(0);
                    expect(diagnostic).not.toHaveBeenCalled();
                }
            } finally {
                diagnostic.mockRestore();
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
    );

    it.each([false, true])(
        "resolves a foreign skill through sohl.items with an authored parent overlay: %s",
        (authoredParent) => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), "foreign-skill-catalogue-"));
            const compiler = new Actors({ contentBase: root, dest: root, skipDirectories: [] });
            const diagnostic = vi.spyOn(compiler, "noteError").mockImplementation(() => {});
            try {
                const producer = new Items({ contentBase: root, dest: root, skipDirectories: [] });
                producer.linkIndex = {
                    contentPackage: "other",
                    types: new Set(["skill"]),
                    packages: new Set(["other"]),
                };
                const skill = producer.buildEntry(
                    {
                        id: "skill00000000000",
                        package: "other",
                        type: "skill",
                        subType: "mystical",
                        shortcode: "spirit",
                        name: { full: "Spirit" },
                        data: { templatePriority: null, parent: "other-note-skill-magic" },
                        sohl: {},
                    },
                    "",
                );
                expect(producer.errorCount).toBe(0);
                expect(skill).toMatchObject({
                    type: "skill",
                    name: "Spirit",
                    system: { shortcode: "spirit", subType: "mystical", parentSkillCode: "magic" },
                });
                const cache = path.join(root, "cache");
                const cacheDir = path.join(cache, "other@1.0.0");
                const packDir = path.join(cacheDir, "items", "skills");
                fs.mkdirSync(packDir, { recursive: true });
                fs.writeFileSync(path.join(packDir, "spirit.json"), JSON.stringify(skill));
                fs.writeFileSync(
                    path.join(cacheDir, "item-packs.json"),
                    JSON.stringify(
                        itemPackManifest([{ name: "skills", type: "Item", system: "sohl" }]),
                    ),
                );
                fs.writeFileSync(path.join(cacheDir, ".complete"), "1.0.0\n");
                const config = {
                    ...loadPackConfig(),
                    paths: { foreignCache: cache },
                    relationships: {
                        requires: [
                            {
                                id: "other",
                                manifest: "https://example.com/module.json",
                                itemCatalog: true,
                            },
                        ],
                    },
                };
                const catalogue = loadItemsMap([], foreignItemCatalogDirs(config, "sohl"), "sohl");
                expect(catalogue.get("other:skill:spirit")).toMatchObject({
                    type: skill.type,
                    name: skill.name,
                    system: skill.system,
                });
                compiler.corpus = { records: [] };
                compiler.linkIndex = { foreign: new Map() };
                const items = compiler.buildEmbeddedItems(
                    catalogue,
                    "actor0000000000",
                    {
                        type: "being",
                        sohl: {
                            items: [
                                {
                                    model: completeAddress({
                                        package: "other",
                                        system: "sohl",
                                        type: "skill",
                                        shortcode: "spirit",
                                    }),
                                    system: {
                                        masteryLevelBase: 45,
                                        ...(authoredParent ? { parentSkillCode: "" } : {}),
                                    },
                                },
                            ],
                        },
                    },
                    "test",
                );
                if (authoredParent) {
                    expect(items).toEqual([]);
                    expect(compiler.errorCount).toBe(1);
                    expect(diagnostic).toHaveBeenCalledOnce();
                    expect(diagnostic.mock.calls[0][1].rule).toBe("compile.derived-field-authored");
                } else {
                    expect(items).toHaveLength(1);
                    expect(items[0]).toMatchObject({
                        type: "skill",
                        name: "Spirit",
                        system: {
                            subType: "mystical",
                            parentSkillCode: "magic",
                            masteryLevelBase: 45,
                        },
                    });
                    expect(compiler.errorCount).toBe(0);
                    expect(diagnostic).not.toHaveBeenCalled();
                }
                expect(catalogue.get("other:skill:spirit").system.parentSkillCode).toBe("magic");
            } finally {
                diagnostic.mockRestore();
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
    );

    it("rejects an authored parent code on an indexed skill model", () => {
        const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
        const model = completeAddress({
            package: "demo",
            system: "note",
            type: "skill",
            shortcode: "spirit",
        });
        compiler.corpus = {
            records: [
                {
                    package: "demo",
                    type: "skill",
                    shortcode: "spirit",
                    name: { full: "Spirit" },
                    sohl: { type: "skill", system: { parentSkillCode: "" } },
                },
            ],
        };
        compiler.linkIndex = { foreign: new Map() };
        expect(
            compiler.buildEmbeddedItems(
                new Map(),
                "actor0000000000",
                { data: { items: [{ model }] }, sohl: {} },
                "test",
            ),
        ).toEqual([]);
        expect(compiler.errorCount).toBeGreaterThan(0);
    });

    it("rejects an authored overlay but keeps the compiled model parent", () => {
        const base = { type: "skill", name: "Spirit", system: { parentSkillCode: "magic" } };
        for (const overlay of [{}, { system: { parentSkillCode: "" } }]) {
            const compiler = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
            const item = compiler.resolveEmbedded(
                new Map([["skill:spirit", base]]),
                "actor0000000000",
                "skill",
                "spirit",
                overlay,
                "items[0]",
                "test",
            );
            if ("system" in overlay) {
                expect(item).toBeNull();
                expect(compiler.errorCount).toBeGreaterThan(0);
            } else {
                expect(item.system.parentSkillCode).toBe("magic");
                expect(compiler.errorCount).toBe(0);
            }
        }
    });
});

it("compiles an HM3 actor from a foreign module's compiled catalogue item", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hm3-module-catalogue-"));
    try {
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "hl-commons", version: "1.0.0" }),
        );
        const producerConfig = configFromData(
            {
                contentPackage: "commons",
                packageKind: "modules",
                compatibility: { minimum: "14", verified: "14.367" },
                stats: { lastModifiedBy: "hm3testbuild00000" },
                systems: { hm3: { compatibility: { verified: "1.6.3" } } },
                itemBuilders: "hm3",
                packs: [{ name: "items-hm3", type: "Item", system: "hm3" }],
            },
            path.join(root, "package-build.config.yaml"),
        );
        const producer = new Hm3Items({ contentBase: root, dest: root, skipDirectories: [] });
        producer.corpus = { config: producerConfig };
        const sword = producer.buildEntry(
            {
                id: "sword00000000000",
                package: "commons",
                type: "weapongear",
                shortcode: "brdswd",
                name: { full: "Broadsword" },
                data: { weight: 5, value: 400 },
                hm3: { type: "weapongear" },
            },
            "",
        );
        expect(producer.errorCount).toBe(0);
        expect(sword).toMatchObject({
            type: "weapongear",
            flags: { hm3: { shortcode: "brdswd" } },
            system: { weight: 5, value: 400 },
        });
        const cache = path.join(root, "cache");
        const moduleCache = path.join(cache, "hl-commons@1.0.0");
        const packDir = path.join(moduleCache, "items", "items-hm3");
        fs.mkdirSync(packDir, { recursive: true });
        fs.writeFileSync(path.join(packDir, "sword.json"), JSON.stringify(sword));
        fs.writeFileSync(
            path.join(moduleCache, "item-packs.json"),
            JSON.stringify(itemPackManifest([{ name: "items-hm3", type: "Item", system: "hm3" }])),
        );
        fs.writeFileSync(path.join(moduleCache, ".complete"), "1.0.0\n");
        const config = {
            ...loadPackConfig(),
            paths: { foreignCache: cache },
            relationships: {
                requires: [
                    {
                        id: "hl-commons",
                        contentPackage: "commons",
                        manifest: "https://example.com/module.json",
                        itemCatalog: true,
                    },
                ],
            },
        };
        const foreignSourceDirs = foreignItemCatalogDirs(config, "hm3");
        expect(foreignSourceDirs).toEqual([
            expect.objectContaining({ package: "commons", system: "hm3", dir: packDir }),
        ]);
        const catalogue = loadItemsMap([], foreignSourceDirs, "hm3");
        const compile = (block: "data" | "hm3") => {
            const consumer = new Hm3Actors({
                contentBase: root,
                dest: root,
                skipDirectories: [],
                foreignSourceDirs,
            });
            const items = [{ model: "commons-hm3-weapongear-brdswd" }];
            const actor = consumer.buildActor(
                catalogue,
                {
                    id: "actor0000000000",
                    type: "being",
                    shortcode: "hero",
                    name: { full: "Hero" },
                    data: { items: block === "data" ? items : [] },
                    hm3: { type: "character", items: block === "hm3" ? items : [] },
                },
                "",
            );
            expect(consumer.errorCount).toBe(0);
            return actor.items;
        };
        const items = compile("hm3");
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            name: sword.name,
            type: sword.type,
            flags: { hm3: { shortcode: "brdswd" } },
            system: { weight: 5, value: 400 },
        });
        expect(items[0]).not.toHaveProperty("model");
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
