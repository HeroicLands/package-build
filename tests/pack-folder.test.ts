/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * `packFolder:` — naming a compendium folder by a folder note's **address**.
 *
 * It was a path for one release (`Possessions/Cooking`). A path encoded the
 * hierarchy in the value, so reparenting a folder made every note naming it
 * wrong; an address is stable under reparenting. The path form is removed
 * rather than deprecated, because it had no authors to migrate — which is the
 * whole reason the change was cheap enough to make.
 *
 * The compile cases below are also where the emptiness rule is evidenced: a
 * folder
 * materialises in **every pack holding a document that references it**, so the
 * mirroring defect the path form could only *report* is now unrepresentable.
 *
 * The `folder:` Foundry-id spelling it replaced is retired; what is
 * left of it is asserted in `retired-folder-field.test.ts`.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";

import { describe, it, expect, afterAll } from "vitest";

import { folderField } from "../engine/helpers.mjs";
import { UNIVERSAL_KEYS } from "../engine/frontmatter-lint.mjs";
import { folderAddress } from "../engine/folder-notes.mjs";
import { makeId } from "../engine/ids.mjs";

import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";
const PKG_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

describe("reading the field", () => {
    it("reads `packFolder`, and says it is an address", () => {
        expect(folderField({ data: { packFolder: "folder-cooking" } })).toEqual({
            value: "folder-cooking",
            isAddress: true,
        });
    });

    it("reads from the `sohl:` block, as every other field is read", () => {
        expect(folderField({ sohl: { packFolder: "cooking" } }).value).toBe("cooking");
        expect(
            folderField({ data: { packFolder: "shared" }, sohl: { packFolder: "cooking" } }).value,
        ).toBe("cooking");
    });

    it("reads the shared folder from data", () => {
        expect(folderField({ data: { packFolder: "folder-cooking" } }).value).toBe(
            "folder-cooking",
        );
    });

    it("treats a blank `packFolder` as naming no folder", () => {
        // A key cleared in an editor means the note names no folder.
        expect(folderField({ data: { packFolder: "" } })).toEqual({
            value: null,
            isAddress: true,
        });
    });

    it("reports nothing for a note that names no folder", () => {
        expect(folderField({})).toEqual({ value: null, isAddress: true });
    });

    it("is a key every note type may write", () => {
        expect(UNIVERSAL_KEYS.has("packFolder")).toBe(true);
    });
});

/* ---------------------------------------------------------------------- */
/*  Through a real compile                                                 */
/* ---------------------------------------------------------------------- */

const gear = (name: string, code: string, folderKey: string, folderValue: string) => `---
name:
  full: ${name}
description: A ${name.toLowerCase()}.
shortcode: ${code}
type: miscgear
data:
  id: ${code.padEnd(16, "x")}
  category: cooking
${folderKey === "folder" ? `folder: ${folderValue}` : `  ${folderKey}: ${folderValue}`}
sohl:
  templatePriority: 0
  quality: 0
  durability: 2
  value: 6
  weight: 3
---

Prose for ${name}.
`;

/** A folder note, as a tree authors one after its sweep. */
const folderNote = (shortcode: string, name: string, parent?: string, color?: string) => `---
name:
  full: ${name}
shortcode: ${shortcode}
type: folder
data:
${parent ? `  parent: ${parent}\n` : ""}${color ? `  color: "${color}"\n` : ""}---
`;

/** A folder note whose parent differs per pack. */
const perPackFolderNote = (
    shortcode: string,
    name: string,
    parents: Record<string, string | null>,
) => `---
name:
  full: ${name}
shortcode: ${shortcode}
type: folder
data:
  parent:
${Object.entries(parents)
    .map(([pack, value]) => `    ${pack}: ${value ?? "~"}`)
    .join("\n")}
---
`;

/**
 * A throwaway repository with an item pack and a journals pack.
 *
 * No folder YAML is written for either, because there is no longer any such
 * file to write. Each pack materialises the folders it needs from what
 * its documents reference, so there is no second file left to mirror.
 */
function folderRepo(notes: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-folder-tree-"));
    fs.mkdirSync(path.join(root, "assets", "content"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sohl", version: "1.0.0" }),
    );
    fs.writeFileSync(
        path.join(root, "package-build.config.yaml"),
        `contentPackage: sohl
packageKind: systems
compatibility:
    minimum: "14"
    verified: "14.367"
stats:
    lastModifiedBy: folderbuild0000000
systems:
    sohl:
        compatibility: { verified: "0.9.0" }
itemBuilders: [sohl]
packs:
    - name: items
      label: Items
      type: Item
      system: sohl
      default: true
    - name: journals
      label: Journals
      type: JournalEntry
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
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        out[doc.name] = doc;
    }
    return out;
}

/**
 * The folder notes the compile cases file things in.
 *
 * Named distinctly from the YAML folders above on purpose: both spellings are
 * live, so a fixture reusing a name would be asserting against
 * whichever of the two happened to be read back, not against the folder note.
 */
const TREE_NOTES = {
    "folders/Gear.md": folderNote("gear", "Gear"),
    "folders/Cookware.md": folderNote("cookware", "Cookware", "gear", "#7a4b2a"),
};

describe("compiling a note that names its folder by address", () => {
    const roots: string[] = [];
    afterAll(() => {
        for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true });
    });

    it(
        "files it in the folder note's derived id",
        () => {
            const root = folderRepo({
                ...TREE_NOTES,
                "ByAddress.md": gear("Bowl By Address", "bowladdr", "packFolder", "cookware"),
            });
            roots.push(root);
            const result = compile(root);
            const items = packDocs(root, "items");

            expect(result.errors, result.output).toBe(0);
            expect(items["Bowl By Address"].folder).toBe(
                makeId("folder", folderAddress("sohl", "cookware")),
            );
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "materialises the folder, and its ancestors, in the pack that references it",
        () => {
            // A `Folder` whose parent is absent is an orphan Foundry renders at the
            // root, so the chain comes with it or the tree breaks at the top.
            const root = folderRepo({
                ...TREE_NOTES,
                "ByAddress.md": gear("Bowl By Address", "bowladdr", "packFolder", "cookware"),
            });
            roots.push(root);
            const result = compile(root);
            expect(result.errors, result.output).toBe(0);
            const items = packDocs(root, "items");

            expect(items["Cookware"]).toMatchObject({ type: "Item", color: "#7a4b2a" });
            expect(items["Gear"]).toMatchObject({ type: "Item", folder: null });
            expect(items["Cookware"].folder).toBe(items["Gear"]._id);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "names a folder note that leaves full out by the name in its language",
        () => {
            const root = folderRepo({
                "folders/Gear.md": folderNote("gear", "Gear"),
                "folders/Cookware.md": `---
name:
  en: [Pots]
  vyl: [Kochwar]
shortcode: cookware
type: folder
data:
  parent: gear
---
`,
                "ByAddress.md": gear("Bowl By Address", "bowladdr", "packFolder", "cookware"),
            });
            roots.push(root);
            const config = path.join(root, "package-build.config.yaml");
            fs.appendFileSync(config, "languages:\n    vyl: { tag: art-x-vyl }\n");
            const result = compile(root);
            const items = packDocs(root, "items");

            expect(result.errors, result.output).toBe(0);
            expect(items["Kochwar"]).toMatchObject({ type: "Item" });
            expect(items["Cookware"]).toBeUndefined();
            expect(items["Bowl By Address"].folder).toBe(items["Kochwar"]._id);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "files the documentation journal in the same folder, in the journals pack",
        () => {
            // The defect this removes. Under the path form this fails unless a
            // second folder file mirrored the first — `sohl-thalorna` was missing
            // 57 such folders and `sohl-kethira-basic` had no journal folder file
            // at all. There is no journal folder file here either, and it compiles:
            // the journals pack materialises the folder its own document points at.
            const root = folderRepo({
                ...TREE_NOTES,
                "ByAddress.md": gear("Bowl By Address", "bowladdr", "packFolder", "cookware"),
            });
            roots.push(root);
            const result = compile(root);
            const items = packDocs(root, "items");
            const journals = packDocs(root, "journals");

            expect(result.errors, result.output).toBe(0);
            expect(journals["Cookware"]).toMatchObject({ type: "JournalEntry" });
            // The same id in both packs: a documentation journal filed *beside* its
            // item, not in a folder that merely looks alike.
            expect(journals["Cookware"]._id).toBe(items["Cookware"]._id);
            expect(journals["Bowl By Address"].folder).toBe(journals["Cookware"]._id);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "does not materialise a folder nothing references",
        () => {
            // A folder with nothing in it materialises nowhere — the answer the
            // rule
            // left open, settled the way it expected.
            const root = folderRepo({
                ...TREE_NOTES,
                "folders/Unused.md": folderNote("unused", "Unused", "gear"),
                "ByAddress.md": gear("Bowl By Address", "bowladdr", "packFolder", "cookware"),
            });
            roots.push(root);
            const result = compile(root);
            expect(result.errors, result.output).toBe(0);

            expect(packDocs(root, "items")["Unused"]).toBeUndefined();
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "files a note whose address no folder note answers to at the pack root, with one warning",
        () => {
            const root = folderRepo({
                ...TREE_NOTES,
                "Bad.md": gear("Bowl Nowhere", "bowlbad", "packFolder", "nowhere"),
            });
            roots.push(root);
            const result = compile(root);

            expect(result.errors, result.output).toBe(0);
            expect(packDocs(root, "items")["Bowl Nowhere"].folder).toBeNull();
            expect(packDocs(root, "journals")["Bowl Nowhere"].folder).toBeNull();
            // The items pass and the journals pass both resolve the address,
            // and the build still says so once.
            const warnings = result.output.match(
                /^.*warning.*no folder note is addressed "sohl-none-folder-nowhere".*$/gm,
            );
            expect(warnings, result.output).toHaveLength(1);
            expect(warnings?.[0]).toContain("Bad.md");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "warns once for each missing address one note names, in the same build",
        () => {
            // The system block names one missing folder for the item and
            // another for its documentation journal.
            const root = folderRepo({
                ...TREE_NOTES,
                "Split.md": gear("Bowl Split", "bowlsplit", "lang", "en").replace(
                    /^sohl:$/m,
                    "sohl:\n  packFolder:\n    items: nowhere\n    journals: elsewhere",
                ),
            });
            roots.push(root);
            const result = compile(root);

            expect(result.errors, result.output).toBe(0);
            expect(packDocs(root, "items")["Bowl Split"].folder).toBeNull();
            expect(packDocs(root, "journals")["Bowl Split"].folder).toBeNull();
            for (const shortcode of ["nowhere", "elsewhere"]) {
                const warnings = result.output.match(
                    new RegExp(
                        `^.*warning.*no folder note is addressed "sohl-none-folder-${shortcode}".*$`,
                        "gm",
                    ),
                );
                expect(warnings, result.output).toHaveLength(1);
                expect(warnings?.[0]).toContain("Split.md");
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "files a note by the entry its pack-keyed map holds for each pack",
        () => {
            const root = folderRepo({
                ...TREE_NOTES,
                "Keyed.md": gear("Bowl Keyed", "bowlkeyed", "lang", "en").replace(
                    /^sohl:$/m,
                    "sohl:\n  packFolder:\n    items: cookware",
                ),
                "Defaulted.md": gear("Bowl Defaulted", "bowldefault", "lang", "en").replace(
                    /^sohl:$/m,
                    "sohl:\n  packFolder:\n    default: gear\n    items: cookware",
                ),
            });
            roots.push(root);
            const result = compile(root);
            const items = packDocs(root, "items");
            const journals = packDocs(root, "journals");

            expect(result.errors, result.output).toBe(0);
            expect(result.output).not.toMatch(/packFolder:/);
            // Each pack takes its own entry.
            expect(items["Bowl Keyed"].folder).toBe(items["Cookware"]._id);
            expect(items["Bowl Defaulted"].folder).toBe(items["Cookware"]._id);
            // A pack the map does not name takes `default`, and with no
            // `default` the document sits at the root.
            expect(journals["Bowl Defaulted"].folder).toBe(journals["Gear"]._id);
            expect(journals["Bowl Keyed"].folder).toBeNull();
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "gives one folder a different parent in each pack it materialises in",
        () => {
            // The arrangement both large trees rely on: an item root sits at the
            // root of the items compendium and one level deeper in the journals
            // one, beside the other rules chapters. Same folder, same id, two
            // hierarchies.
            const root = folderRepo({
                "folders/Rules.md": folderNote("rules", "Rules"),
                "folders/Descriptions.md": folderNote("descriptions", "Descriptions", "rules"),
                "folders/Gear.md": perPackFolderNote("gear", "Gear", {
                    default: null,
                    journals: "descriptions",
                }),
                "ByAddress.md": gear("Bowl By Address", "bowladdr", "packFolder", "gear"),
            });
            roots.push(root);
            const result = compile(root);
            const items = packDocs(root, "items");
            const journals = packDocs(root, "journals");

            expect(result.errors, result.output).toBe(0);
            // Same folder document id in both packs...
            expect(journals["Gear"]._id).toBe(items["Gear"]._id);
            // ...filed at the root of one and under Rules/Descriptions in the other.
            expect(items["Gear"].folder).toBeNull();
            expect(journals["Gear"].folder).toBe(journals["Descriptions"]._id);
            expect(journals["Descriptions"].folder).toBe(journals["Rules"]._id);
            // The journals-only chain does not leak into the items pack.
            expect(items["Descriptions"]).toBeUndefined();
            expect(items["Rules"]).toBeUndefined();
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "leaves a note that names no folder at the pack root",
        () => {
            const root = folderRepo({
                ...TREE_NOTES,
                "None.md": gear("Bowl Loose", "bowlloose", "shortcode", "bowlloose").replace(
                    /^shortcode: bowlloose$/m,
                    "",
                ),
            });
            roots.push(root);
            const result = compile(root);
            expect(result.errors, result.output).toBe(0);

            expect(packDocs(root, "items")["Bowl Loose"].folder).toBeNull();
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
