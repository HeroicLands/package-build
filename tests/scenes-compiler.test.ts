/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Build-time pack compiler (plain ESM, no Foundry). Imported by relative path
// because the pack-build scripts live outside the `@src` alias tree.
import { Scenes } from "../engine/scenes.mjs";
import * as packConfig from "../engine/pack-config.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";
import { resolvePathname } from "../engine/pathnames.mjs";

vi.mock("../engine/pack-config.mjs", async (importOriginal) => {
    const original = await importOriginal<typeof import("../engine/pack-config.mjs")>();
    return { ...original, loadPackConfig: vi.fn(original.loadPackConfig) };
});

/** Two exported Scenes of one place, with one pin bound to Markdown. */
const GROUND = `---
name:
  full: Test Ground Floor
id: AAAAAAAAAAAAAAAA
shortcode: testground
type: map
subType: battlemap
data:
  place: place-testplace
  scene:
    name: Test Ground Floor
    width: 512
    height: 512
    grid: { type: 1, size: 64, distance: 5, units: ft }
    initialLevel: defaultLevel0000
    levels:
      - { _id: defaultLevel0000, background: { src: maps/parchment.webp } }
    walls:
      - { _id: WWWWWWWWWWWWWWWW, c: [64, 64, 448, 64] }
    notes:
      - { _id: NNNNNNNNNNNNNNNN, text: '#common-room', x: 256, y: 256 }
    regions:
      - _id: RRRRRRRRRRRRRRRR
        name: Stair Foot
        behaviors:
          - _id: CCCCCCCCCCCCCCCC
            type: teleportToken
            system:
              destinations: [Scene.BBBBBBBBBBBBBBBB.Region.SSSSSSSSSSSSSSSS]
---

Prose before the first heading becomes the map's own page.

# Common Room {#common-room}

A room.
`;

const LOFT = `---
name:
  full: Test Loft
id: BBBBBBBBBBBBBBBB
shortcode: testloft
type: map
subType: battlemap
data:
  place: place-testplace
  scene:
    name: Test Loft
    width: 512
    height: 512
    grid: { type: 1, size: 64, distance: 5, units: ft }
    initialLevel: defaultLevel0000
    levels:
      - { _id: defaultLevel0000, background: { src: maps/parchment.webp } }
    regions:
      - { _id: SSSSSSSSSSSSSSSS, name: Stair Head, behaviors: [] }
---

The loft.
`;

let tmp: string;
let sceneDir: string;
let adventureDir: string;

/** Every emitted document in a directory, by name. */
function read(dir: string): Record<string, any> {
    const out: Record<string, any> = {};
    for (const file of fs.readdirSync(dir)) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        out[doc.name] = doc;
    }
    return out;
}

beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sohl-scenes-"));
    const content = path.join(tmp, "content");
    fs.mkdirSync(content, { recursive: true });
    fs.writeFileSync(path.join(content, "Ground.md"), GROUND);
    fs.writeFileSync(path.join(content, "Loft.md"), LOFT);

    sceneDir = path.join(tmp, "scenes");
    adventureDir = path.join(tmp, "adventures");
    fs.mkdirSync(sceneDir);
    fs.mkdirSync(adventureDir);

    const pack = new Scenes({
        skipDirectories: [],
        contentBase: content,
        assetsBase: path.join(tmp, "assets"),
        dest: sceneDir,
        companionDests: { adventures: adventureDir },
    });
    await pack.compile();
    expect(pack.errorCount).toBe(0);
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the scenes pass", () => {
    it("writes one Scene per map note, each embedded document keyed", () => {
        const scenes = read(sceneDir);
        const ground = scenes["Test Ground Floor"];
        expect(ground._key).toBe("!scenes!AAAAAAAAAAAAAAAA");
        expect(ground.levels[0]._key).toBe("!scenes.levels!AAAAAAAAAAAAAAAA.defaultLevel0000");
        // A missing `_key` fails the compendium compile with "Key cannot be
        // null or undefined", so every embedded document carries one.
        for (const collection of ["walls", "notes", "regions"]) {
            for (const doc of ground[collection]) {
                expect(doc._key, `${collection} key`).toMatch(
                    new RegExp(`^!scenes\\.${collection}!AAAAAAAAAAAAAAAA\\.`),
                );
            }
        }
        for (const region of ground.regions) {
            for (const behavior of region.behaviors) {
                expect(behavior._key).toBe(
                    `!scenes.regions.behaviors!AAAAAAAAAAAAAAAA.${region._id}.${behavior._id}`,
                );
            }
        }
    });

    it("stamps a core version the Level survives being read back at", () => {
        // Foundry's `migrateLevels` rewrites any Scene stamped older than
        // 14.353, discarding an authored Level and its map image without a
        // word. The stamp comes from the manifest's supported floor.
        const ground = read(sceneDir)["Test Ground Floor"];
        const [major, build = 0] = ground._stats.coreVersion.split(".").map(Number);
        expect(major).toBe(14);
        expect(build).toBeGreaterThanOrEqual(353);
    });

    it("preserves a cross-map teleport from the exported Scene", () => {
        const scenes = read(sceneDir);
        const loft = scenes["Test Loft"];
        const stairHead = loft.regions.find((r: any) => r.name === "Stair Head");
        const teleport = scenes["Test Ground Floor"].regions
            .find((r: any) => r.name === "Stair Foot")
            .behaviors.find((b: any) => b.type === "teleportToken");
        expect(teleport.system.destinations).toEqual([
            `Scene.BBBBBBBBBBBBBBBB.Region.${stairHead._id}`,
        ]);
    });

    it("bundles the place's scenes and journals into one Adventure, named for its first map", () => {
        const adventures = read(adventureDir);
        const adventure = adventures["Test Ground Floor"];
        expect(adventure._key).toMatch(/^!adventures!/);
        expect(adventure.scenes.map((s: any) => s._id).sort()).toEqual([
            "AAAAAAAAAAAAAAAA",
            "BBBBBBBBBBBBBBBB",
        ]);
        expect(adventure.journal).toHaveLength(2);
        // Inline members are source data in a SetField, not sublevel documents.
        expect(JSON.stringify(adventure.scenes)).not.toContain("_key");
        expect(JSON.stringify(adventure.journal)).not.toContain("_key");
    });

    it("points each pin at a page the bundled journal actually holds", () => {
        const ground = read(sceneDir)["Test Ground Floor"];
        const adventure = read(adventureDir)["Test Ground Floor"];
        const entry = adventure.journal.find((j: any) => j._id === ground.notes[0].entryId);
        const pageIds = entry.pages.map((p: any) => p._id);
        expect(ground.notes).toHaveLength(1);
        expect(pageIds).toContain(ground.notes[0].pageId);
        expect(entry.pages.find((p: any) => p._id === ground.notes[0].pageId).name).toBe(
            "Common Room",
        );
    });
});

describe("a Scene's folder", () => {
    /** Compile one map note whose exported Scene carries an old-world folder id. */
    async function compileOne(packFolder: string | null) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sohl-scene-folder-"));
        try {
            const content = path.join(dir, "content");
            fs.mkdirSync(content, { recursive: true });
            const folderLine = packFolder ? `  packFolder: ${packFolder}\n` : "";
            fs.writeFileSync(
                path.join(content, "Keep.md"),
                `---
name:
  full: Keep Scene
id: CCCCCCCCCCCCCCCC
shortcode: keepscene
type: map
subType: battlemap
data:
${folderLine}  scene:
    name: Keep Scene
    folder: OLDWORLDFOLDER00
    width: 512
    height: 512
    grid: { type: 1, size: 64, distance: 5, units: ft }
---

The keep.
`,
            );
            const out = path.join(dir, "scenes");
            const adventures = path.join(dir, "adventures");
            fs.mkdirSync(out);
            fs.mkdirSync(adventures);
            const pack = new Scenes({
                skipDirectories: [],
                contentBase: content,
                assetsBase: path.join(dir, "assets"),
                dest: out,
                companionDests: { adventures },
                folderResolver: (address: string | null) => {
                    return address ? "FOLDERID00000000" : null;
                },
            });
            await pack.compile();
            expect(pack.errorCount).toBe(0);
            return { scene: read(out)["Keep Scene"] };
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }

    it("is the id of the folder the note's packFolder names", async () => {
        const { scene } = await compileOne("folder-keepscenes");
        expect(scene.folder).toBe("FOLDERID00000000");
    });

    it("is the pack root, not the exported id, when the note has no packFolder", async () => {
        const { scene } = await compileOne(null);
        expect(scene.folder).toBeNull();
    });
});

describe("asset replacement findings in Scene and Adventure output", () => {
    it.each(["stand-in", "alternative"])(
        "keeps the documents when the %s is unavailable",
        async (kind) => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scene-assets-"));
            const original = loadPackConfig();
            const pkg = original.contentPackage;
            const config = {
                ...original,
                packageKind: "modules",
                foundryPackage: pkg,
                assetRoot: `modules/${pkg}/assets`,
            };
            const configSpy = vi.spyOn(packConfig, "loadPackConfig").mockReturnValue(config);
            const address = `${pkg}-none-image-excluded`;
            const url = resolvePathname(`${pkg}/assets/images/excluded.webp`, config)!.foundry;
            const record = {
                package: pkg,
                type: "image",
                shortcode: "excluded",
                address: { canonical: address },
                asset: {
                    path: "images/excluded.webp",
                    license: "CC0-1.0",
                    ai: true,
                    ...(kind === "alternative" ?
                        { nonAiAlternative: `${pkg}-none-image-absent` }
                    :   {}),
                },
            };
            class AssetScenes extends Scenes {
                override async prepare() {
                    await super.prepare();
                    this.linkIndex = { ...this.linkIndex, assets: new Map([[address, record]]) };
                }
            }
            const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
            try {
                const content = path.join(dir, "content");
                const scenes = path.join(dir, "scenes");
                const adventures = path.join(dir, "adventures");
                for (const folder of [content, scenes, adventures]) fs.mkdirSync(folder);
                fs.writeFileSync(
                    path.join(content, "Ground.md"),
                    GROUND.replace(
                        "    width: 512",
                        `    background: { src: ${url}, offsetX: 7 }\n    foreground: { src: ${url} }\n    tokens: [{ _id: TTTTTTTTTTTTTTTT, name: Kept Token, texture: { src: ${url}, scaleX: 2 } }]\n    tiles: [{ _id: IIIIIIIIIIIIIIII, texture: { src: ${url} } }]\n    width: 512`,
                    )
                        .replace("maps/parchment.webp", url)
                        .replace(
                            "text: '#common-room', x: 256",
                            `text: '#common-room', texture: { src: ${url}, scaleX: 3 }, x: 256`,
                        )
                        .replace("A room.", `A room. <img src="${url}">`),
                );
                fs.writeFileSync(path.join(content, "ZLoft.md"), LOFT);
                const pack = new AssetScenes({
                    skipDirectories: [],
                    contentBase: content,
                    assetsBase: path.join(dir, "assets"),
                    dest: scenes,
                    companionDests: { adventures },
                });
                await pack.compile();
                expect(pack.errorCount).toBe(0);
                const scene = read(scenes)["Test Ground Floor"];
                const adventure = read(adventures)["Test Ground Floor"];
                expect(scene).toBeDefined();
                expect(adventure).toBeDefined();
                expect(JSON.stringify(scene)).not.toContain(url);
                expect(JSON.stringify(adventure)).not.toContain(url);
                for (const emitted of [scene, adventure.scenes[0]]) {
                    expect(emitted.background.offsetX).toBe(7);
                    expect(emitted.background.src).toBeUndefined();
                    expect(emitted.foreground.src).toBeUndefined();
                    expect(emitted.levels[0].background.src).toBeUndefined();
                    expect(emitted.tokens[0].name).toBe("Kept Token");
                    expect(emitted.tokens[0].texture.scaleX).toBe(2);
                    expect(emitted.tokens[0].texture.src).toBeUndefined();
                    expect(emitted.tiles[0].texture.src).toBeUndefined();
                    expect(emitted.notes[0].texture.src).toBeUndefined();
                    expect(emitted.notes[0].texture.scaleX).toBe(3);
                    expect(emitted.notes[0].x).toBe(256);
                    expect(emitted.notes[0].entryId).toBeTruthy();
                }
                expect(JSON.stringify(adventure.journal)).toContain("A room.");
                expect(adventure.scenes[0].notes).toHaveLength(1);
                const rule =
                    kind === "alternative" ?
                        "compile.asset-alternative-unshipped"
                    :   "compile.asset-stand-in-missing";
                const findings = spy.mock.calls
                    .map((call) => String(call[0]))
                    .filter((line) => line.includes(rule));
                expect(findings).toHaveLength(1);
                expect(findings[0]).toContain("Ground.md: warning:");
                expect(findings[0]).toContain(address);
            } finally {
                spy.mockRestore();
                configSpy.mockRestore();
                fs.rmSync(dir, { recursive: true, force: true });
            }
        },
    );
});
