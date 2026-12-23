/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A `sql` content table, through a real compile.
 *
 * The unit tests drive the query and the renderer directly. This one asserts the
 * part only a compile can show: that the directive is answered before the walk
 * begins, spliced in at its own position, and that the wikilinks the table emits
 * are resolved by the same pass that resolves an authored one.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { indexRecordsFor } from "../engine/content-index.mjs";

const PKG_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const gear = (name: string, code: string, cat: string, weight: number, value: number) => `---
shortcode: ${code}
name: { full: ${name} }
type: miscgear
description: A ${name.toLowerCase()}.
data:
  id: ${code.padEnd(16, "x")}
  category: ${cat}
sohl:
  templatePriority: 0
  quality: 0
  durability: 2
  value: ${value}
  weight: ${weight}
---

Prose for ${name}.
`;

const GUIDE = `---
shortcode: gearrules
name: { full: Gear }
type: doc
subType: settingguide
data:
  id: gearrulespage00
---

Gear of the Reed Flats.

\`\`\`sql
SELECT address.slug AS _ref,
       data.category   AS _section,
       name.full    AS "Name",
       sohl.weight  AS "Weight"
FROM notes
WHERE type = 'miscgear'
ORDER BY data.category, name.full
\`\`\`

After the table.

:::secret
The traders keep a hidden path through the reeds.
:::
`;

/** A throwaway repository with one SoHL item pack and a journals pack. */
function repo(notes: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pb-sql-tree-"));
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
    lastModifiedBy: sqltestbuild000000
systems:
    sohl:
        compatibility: { verified: "0.9.0" }
itemBuilders: [sohl]
packs:
    - { name: items, label: Items, type: Item, system: sohl, default: true }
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
function compile(root: string): {
    errors: number;
    output: string;
    work: Record<string, { reads: number; parses: number }>;
} {
    const script = `
        const fs = (await import("node:fs")).default;
        const path = (await import("node:path")).default;
        const yaml = (await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "node_modules/yaml/dist/index.js")).href)})).default;
        const work = {};
        const sourceFiles = new Map();
        const read = fs.readFileSync;
        fs.readFileSync = function(file, ...args) {
            const result = read.call(this, file, ...args);
            if (String(file).startsWith(path.join(process.cwd(), "assets", "content") + path.sep) && String(file).endsWith(".md")) {
                const key = path.relative(process.cwd(), String(file));
                (work[key] ??= { reads: 0, parses: 0 }).reads++;
                const frontmatter = String(result).split("---\\n")[1];
                if (frontmatter) sourceFiles.set(frontmatter, key);
            }
            return result;
        };
        const parse = yaml.parse;
        yaml.parse = function(text, ...args) {
            const key = sourceFiles.get(text.endsWith("\\n") ? text : text + "\\n");
            if (key) work[key].parses++;
            return parse.call(this, text, ...args);
        };
        const log = (await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "node_modules/loglevel/lib/loglevel.js")).href)})).default;
        log.setLevel("error");
        const { generatePacksJson } = await import(${JSON.stringify(
            pathToFileURL(path.join(PKG_ROOT, "engine/generate.mjs")).href,
        )});
        process.exitCode = 0;
        console.log("ERRORS=" + (await generatePacksJson()));
        console.log("WORK=" + JSON.stringify(work));
    `;
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: root,
        env: { ...process.env, PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml") },
        encoding: "utf8",
    });
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    const matched = output.match(/ERRORS=(\d+)/);
    return {
        errors: matched ? Number(matched[1]) : Number.NaN,
        output,
        work: JSON.parse(output.match(/WORK=(.+)/)?.[1] ?? "{}"),
    };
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

const roots: string[] = [];
let root: string;
let result: ReturnType<typeof compile>;
let page: string;

beforeAll(() => {
    root = repo({
        "Misc_Gear/Bowl.md": gear("Bowl", "bowlcer", "cooking", 3, 6),
        "Misc_Gear/Cauldron.md": gear("Cauldron", "cauldron", "cooking", 8, 10),
        "Misc_Gear/Pence.md": gear("Pence", "pence", "cash", 1, 1),
        "Guides/Gear.md": GUIDE,
        "Misc_Gear/Folder.md":
            "---\nshortcode: gearfolder\nname: { full: Gear folder }\ntype: folder\n---\n\nFolder prose.\n",
        "Lore/Culture.md":
            "---\nshortcode: probeculture\nname: { full: Probe culture }\ntype: lore\nsubType: culture\n---\n\nCulture prose.\n",
    });
    roots.push(root);
    result = compile(root);
    const journal = packDocs(root, "journals").Gear;
    page = (journal?.pages ?? []).map((p: any) => p?.text?.content ?? "").join("\n");
}, 120_000);

afterAll(() => {
    for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true });
});

describe("a `sql` content table, compiled", () => {
    it("reads and parses each source once across index, SQL and every compiler", () => {
        const files = fs
            .readdirSync(path.join(root, "assets", "content"), { recursive: true })
            .map(String)
            .filter((file) => file.endsWith(".md"));
        expect(Object.keys(result.work)).toHaveLength(files.length);
        for (const file of files)
            expect(result.work[path.join("assets", "content", file)], file).toEqual({
                reads: 1,
                parses: 1,
            });
    });
    it("compiles without error", () => {
        expect(result.output.replace(/ERRORS=\d+/, "")).not.toMatch(/error/i);
        expect(result.errors).toBe(0);
    });

    it("replaces the directive with a table", () => {
        expect(page).not.toContain("SELECT");
        expect(page).toContain("<table>");
        expect(page).toContain("Cauldron");
    });

    it("keeps the prose on either side of it", () => {
        expect(page).toContain("Gear of the Reed Flats.");
        expect(page).toContain("After the table.");
    });

    it("compiles the guide's GM passage into a Foundry secret section", () => {
        expect(page).toContain('<section class="secret"');
        expect(page).toContain("hidden path through the reeds");
        expect(page).not.toContain(":::secret");
    });

    it("emits one heading per `_section`, in the query's order", () => {
        expect(page.indexOf("cash")).toBeLessThan(page.indexOf("cooking"));
    });

    it("resolves the links it emits, like an authored one", () => {
        // The table is expanded before wikilinks are converted, so a cell it
        // emits is resolved by the same pass — not shipped as raw `[[…]]`.
        //
        // A `_ref` cell writes the bare address, and a generated link sits in
        // prose like any other, so it resolves the way prose does: to
        // the row's *page*, not its Item. That is what a reader clicking a row
        // of a gear table wants.
        expect(page).not.toContain("[[");
        expect(page).toMatch(/Compendium\.sohl\.journals\.JournalEntry\./);
    });

    it("does not render the underscore-prefixed aliases as columns", () => {
        expect(page).not.toContain("_ref");
        expect(page).not.toContain("_section");
    });
});

describe("flora lore through compilation", () => {
    it("selects flora and preserves incoming links when a bestiary note changes subtype", () => {
        const floraNote = (subType: string) => `---
shortcode: marshreed
name: { full: Marsh Reed }
type: lore
subType: ${subType}
description: A cultivated reed.
---

A crop.
`;
        const survey = `---
shortcode: marshflora
name: { full: Marsh Flora }
type: lore
subType: flora
description: Plants of the marsh.
---

A regional survey.
`;
        const guide = `---
shortcode: plantsguide
name: { full: Plants Guide }
type: doc
subType: settingguide
---

See [[lore-marshreed|Marsh Reed]].

\`\`\`sql
SELECT address.slug AS _ref, name.full AS Name
FROM notes
WHERE type = 'lore' AND subType = 'flora'
ORDER BY name.full
\`\`\`
`;
        const pages: string[] = [];
        for (const subtype of ["bestiary", "flora"]) {
            const tree = repo({
                "Lore/Reed.md": floraNote(subtype),
                "Lore/Survey.md": survey,
                "Guides/Plants.md": guide,
                "Misc_Gear/Bowl.md": gear("Bowl", "bowlcer", "cooking", 3, 6),
            });
            roots.push(tree);
            const records = indexRecordsFor({
                contentBase: path.join(tree, "assets", "content"),
                skipDirectories: [],
            });
            expect(records.find((record: any) => record.shortcode === "marshreed")?.subType).toBe(
                subtype,
            );
            expect(records.find((record: any) => record.shortcode === "marshflora")?.subType).toBe(
                "flora",
            );
            const compiled = compile(tree);
            expect(compiled.errors, compiled.output).toBe(0);
            const docs = packDocs(tree, "journals");
            expect(docs["Marsh Reed"]).toBeDefined();
            expect(docs["Marsh Flora"]).toBeDefined();
            pages.push(
                (docs["Plants Guide"]?.pages ?? [])
                    .map((p: any) => p?.text?.content ?? "")
                    .join("\n"),
            );
        }
        expect(pages[0]).toContain("Marsh Flora");
        expect(pages[1]).toContain("Marsh Flora");
        expect(pages[1].match(/Marsh Reed/g)?.length).toBeGreaterThan(
            pages[0].match(/Marsh Reed/g)?.length ?? 0,
        );
        const link = /@UUID\[([^\]]+)\]\{Marsh Reed\}/;
        expect(pages[0].match(link)?.[1]).toBeDefined();
        expect(pages[1].match(link)?.[1]).toBe(pages[0].match(link)?.[1]);
    }, 120_000);
});
