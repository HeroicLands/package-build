// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildExportedScene } from "../engine/exported-scene.mjs";
import { journalPageId, splitPages } from "../engine/journals.mjs";
import { Scenes } from "../engine/scenes.mjs";

const SCENE_ID = "AAAAAAAAAAAAAAAA";
const ENTRY_ID = "JJJJJJJJJJJJJJJJ";

function mapNote() {
    return {
        id: SCENE_ID,
        subType: "battlemap",
        name: { full: "The Wolf's Den" },
        data: {
            scene: {
                _id: "OLDOLDOLDOLDOLD1",
                name: "Wolf Den Scene",
                width: 1900,
                height: 2600,
                grid: { type: 1, size: 100, distance: 5, units: "ft" },
                environment: { cycle: true, darknessLevel: 0.3 },
                flags: { tagger: { tags: ["den"] } },
                initialLevel: "defaultLevel0000",
                levels: [{ _id: "defaultLevel0000", background: { src: "other/maps/den.webp" } }],
                walls: [{ _id: "WWWWWWWWWWWWWWWW", c: [1, 2, 3, 4], flags: { module: true } }],
                tiles: [{ _id: "TTTTTTTTTTTTTTTT", x: 50, flags: { animation: true } }],
                regions: [
                    {
                        _id: "RRRRRRRRRRRRRRRR",
                        behaviors: [{ _id: "BBBBBBBBBBBBBBBB", type: "teleportToken" }],
                    },
                ],
                notes: [
                    {
                        _id: "NNNNNNNNNNNNNNNN",
                        text: "#myanchor1",
                        entryId: "old-entry",
                        pageId: "old-page",
                        x: 950,
                        y: 2350,
                        texture: { src: "icons/svg/book.svg" },
                    },
                    { _id: "LLLLLLLLLLLLLLLL", text: "Watch for wolves", x: 100, y: 200 },
                ],
            },
        },
    };
}

describe("exported Foundry Scene", () => {
    it("preserves exported fields and binds marked pins to generated journal pages", () => {
        const fm = mapNote();
        const markdown = "# Big Bad Wolf {#myanchor1}\n\nThe wolf waits here.";
        const scene = buildExportedScene(fm, markdown, {
            journalEntryId: ENTRY_ID,
            stats: { coreVersion: "14.364" },
        }) as any;
        const page = splitPages(markdown, fm.name.full)[0];
        expect(scene._id).toBe(SCENE_ID);
        expect(scene._key).toBe(`!scenes!${SCENE_ID}`);
        expect(scene.name).toBe("Wolf Den Scene");
        expect(scene.grid).toEqual(fm.data.scene.grid);
        expect(scene.environment).toEqual(fm.data.scene.environment);
        expect(scene.flags).toEqual(fm.data.scene.flags);
        expect(scene.levels[0].background.src).toBe("other/maps/den.webp");
        expect(scene.walls[0].c).toEqual([1, 2, 3, 4]);
        expect(scene.tiles[0].flags.animation).toBe(true);
        expect(scene.regions[0].behaviors[0]._key).toBe(
            `!scenes.regions.behaviors!${SCENE_ID}.RRRRRRRRRRRRRRRR.BBBBBBBBBBBBBBBB`,
        );
        expect(scene.notes[0]).toMatchObject({
            _id: "NNNNNNNNNNNNNNNN",
            x: 950,
            y: 2350,
            text: "Big Bad Wolf",
            entryId: ENTRY_ID,
            pageId: journalPageId(ENTRY_ID, page),
            texture: { src: "icons/svg/book.svg" },
        });
        expect(scene.notes[1].text).toBe("Watch for wolves");
        expect(fm.data.scene.notes[0].text).toBe("#myanchor1");
        for (const collection of ["levels", "walls", "tiles", "regions", "notes"]) {
            expect(scene[collection][0]._key).toMatch(new RegExp(`^!scenes\\.${collection}!`));
        }
    });

    it("refuses an anchor that has no heading", () => {
        expect(() =>
            buildExportedScene(mapNote(), "# Another heading", {
                journalEntryId: ENTRY_ID,
            }),
        ).toThrow(/#myanchor1.*no heading anchor/);
    });

    it("applies address fixups by array index or stable embedded ID", () => {
        const fm = mapNote() as any;
        fm.data.fixup = [
            { path: ".levels[0].background.src", type: "address", value: "demo-none-image-den" },
            {
                path: ".notes[NNNNNNNNNNNNNNNN].texture.src",
                type: "address",
                value: "demo-none-icon-book",
            },
        ];
        const scene = buildExportedScene(fm, "# Big Bad Wolf {#myanchor1}", {
            journalEntryId: ENTRY_ID,
            resolveAddress: (address: string) => `modules/demo/assets/${address}.webp`,
        }) as any;
        expect(scene.levels[0].background.src).toBe("modules/demo/assets/demo-none-image-den.webp");
        expect(scene.notes[0].texture.src).toBe("modules/demo/assets/demo-none-icon-book.webp");
        expect(fm.data.scene.levels[0].background.src).toBe("other/maps/den.webp");
        expect(fm.data.scene.notes[0].texture.src).toBe("icons/svg/book.svg");
    });

    it("rejects missing paths and unresolved fixup addresses", () => {
        const fm = mapNote() as any;
        fm.data.fixup = [
            { path: ".notes[3].texture.src", type: "address", value: "demo-none-icon-book" },
        ];
        expect(() =>
            buildExportedScene(fm, "", {
                resolveAddress: () => "icons/svg/book.svg",
            }),
        ).toThrow(/no array index 3/);
        fm.data.fixup[0].path = ".notes[ZZZZZZZZZZZZZZZZ].texture.src";
        expect(() =>
            buildExportedScene(fm, "", {
                resolveAddress: () => "icons/svg/book.svg",
            }),
        ).toThrow(/matches 0 documents/);
        fm.data.fixup[0].path = ".notes[0].texture.src";
        expect(() =>
            buildExportedScene(fm, "", {
                resolveAddress: () => null,
            }),
        ).toThrow(/does not resolve to an asset/);
    });

    it("passes an embedded document without an _id through unkeyed", () => {
        const fm = mapNote() as any;
        delete fm.data.scene.walls[0]._id;
        fm.data.scene.walls.push(fm.data.scene.walls[0]);
        fm.data.scene.initialLevel = "missing";
        const scene = buildExportedScene(fm, "# Big Bad Wolf {#myanchor1}", {
            journalEntryId: ENTRY_ID,
        }) as any;
        expect(scene.walls).toHaveLength(2);
        expect(scene.walls[0]._key).toBeUndefined();
        expect(scene.initialLevel).toBe("missing");
    });

    it("compiles an exported Scene on a regional map", () => {
        const fm = { ...mapNote(), subType: "regionalmap" };
        const scene = buildExportedScene(fm, "# Big Bad Wolf {#myanchor1}", {
            journalEntryId: ENTRY_ID,
        }) as any;
        expect(scene.name).toBe("Wolf Den Scene");
    });

    it("compiles an exported Scene from a map note without rewriting its canvas", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "exported-scene-"));
        try {
            const contentBase = path.join(root, "content");
            const assetsBase = path.join(root, "assets");
            const sceneDir = path.join(root, "scenes");
            const adventureDir = path.join(root, "adventures");
            fs.mkdirSync(contentBase);
            fs.mkdirSync(path.join(assetsBase, "images"), { recursive: true });
            fs.writeFileSync(path.join(assetsBase, "images", "parchment.webp"), "webp");
            fs.writeFileSync(
                path.join(assetsBase, "images", "provenance.yaml"),
                "attribution: A\nlicense: CC0-1.0\nai: false\nsubject: graphic\n",
            );
            fs.mkdirSync(sceneDir);
            fs.mkdirSync(adventureDir);
            fs.writeFileSync(
                path.join(contentBase, "Wolf.md"),
                `---
shortcode: wolfden
name: { full: The Wolf's Den }
type: map
subType: battlemap
data:
  fixup:
    - { path: '.levels[0].background.src', type: address, value: parchment }
  scene:
    name: Wolf Den Scene
    width: 1900
    height: 2600
    grid: { type: 1, size: 100, distance: 5, units: ft }
    initialLevel: defaultLevel0000
    levels:
      - { _id: defaultLevel0000, background: { src: other/maps/den.webp } }
    walls:
      - { _id: WWWWWWWWWWWWWWWW, c: [1, 2, 3, 4] }
    notes:
      - { _id: NNNNNNNNNNNNNNNN, text: '#myanchor1', x: 950, y: 2350 }
---

# Big Bad Wolf {#myanchor1}

The wolf waits here.
`,
            );
            const pack = new Scenes({
                skipDirectories: [],
                contentBase,
                assetsBase,
                dest: sceneDir,
                companionDests: { adventures: adventureDir },
            });
            await pack.compile();
            expect(pack.errorCount).toBe(0);
            const files = fs.readdirSync(sceneDir).filter((file) => file.endsWith(".json"));
            expect(files).toHaveLength(1);
            const scene = JSON.parse(fs.readFileSync(path.join(sceneDir, files[0]), "utf8"));
            expect(scene.name).toBe("Wolf Den Scene");
            expect(scene.grid).toEqual({ type: 1, size: 100, distance: 5, units: "ft" });
            expect(scene.levels[0].background.src).toMatch(/(^|\/)images\/parchment\.webp$/);
            expect(scene.notes[0].text).toBe("Big Bad Wolf");
            expect(scene.notes[0].entryId).toMatch(/^[A-Za-z0-9]{16}$/);
            expect(scene.notes[0].pageId).toMatch(/^[A-Za-z0-9]{16}$/);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});
