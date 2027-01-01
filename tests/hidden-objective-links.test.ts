/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A link to a GM-only objective never prints that objective's name.** An
 * adventure without the `gm` tag is published to players, and its hidden
 * objectives are left out of what they read. A wikilink that names such an
 * objective's `id` is read in every form an author can write: bare, with an
 * empty label, with a label, on the adventure's own page and from another
 * note. The website, the Foundry journals, the book and the SQL rows are each
 * read for the hidden name.
 *
 * A wikilink label never comes from a note's `entry` anchors. A link to an
 * objective's `id` is not a published section, so it is reported and shows
 * its authored label, the note's name, or the address as written.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { defineConfig } from "../index.mjs";
import { buildSite, collectContentPages } from "../engine/site-build.mjs";
import { buildSiteIndex, wikiContext } from "../engine/site-index.mjs";
import { resolveWebWikilinks } from "../engine/wikilinks.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { openNotesDatabase, prepareTreeSqlTables } from "../engine/sql-tables.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { builtPages } from "./helpers/built-pages";

const PKG_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** The start of the hidden objective's name, which no player output may print. */
const GM = "GMMARK";

const GATE = `---
type: scenario
subType: adventure
shortcode: gate
name:
    full: The Gate
description: A gate.
data:
    scenes:
        - id: SX
          role: adventure
          objectives:
              - id: O1
                name: Bring the count to the gate
                visibility: [player]
              - id: O2
                name: ${GM} hidden objective
---

Own page, empty label [[#O2|]], bare [[#O2]], labelled [[#O2|a secret]].

\`\`\`sql
SELECT CAST(anchors AS VARCHAR) AS Anchors FROM notes WHERE shortcode = 'gate'
\`\`\`
`;

const CHRONICLE = `---
type: lore
subType: history
shortcode: chronicle
name:
    full: The Chronicle
---

Bare [[scenario-gate#O2]], empty [[scenario-gate#O2|]], labelled [[scenario-gate#O2|a lead]].
`;

let root: string;
let site: Record<string, string>;
let wikiErrors: Array<{ link: string; reason: string }>;
let packs: { status: number | null; output: string; journals: Record<string, string> };
let book: Record<string, string>;
let sql: string;
let record: string;

/** Every compiled journal's pages, by journal name. */
function journals(): Record<string, string> {
    const dir = path.join(root, "build", "packs-json", "journals");
    const out: Record<string, string> = {};
    if (!fs.existsSync(dir)) return out;
    for (const file of fs.readdirSync(dir)) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        out[doc.name] = JSON.stringify(doc.pages ?? []);
    }
    return out;
}

/** The Foundry packs, compiled in a child process as the build runs them. */
function compilePacks() {
    const script = `
        const log = (await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "node_modules/loglevel/lib/loglevel.js")).href)})).default;
        log.setLevel("error");
        const { generatePacksJson } = await import(${JSON.stringify(
            pathToFileURL(path.join(PKG_ROOT, "engine/generate.mjs")).href,
        )});
        process.exitCode = 0;
        console.log("ERRORS=" + (await generatePacksJson()));
    `;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: root,
        env: { ...process.env, PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml") },
        encoding: "utf8",
    });
    return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** Each note's body with its links resolved for the book, then set as Typst. */
function bookBodies(content: string): Record<string, string> {
    const { pages } = collectContentPages(content, {
        packages: new Set(["demo"]),
        contentPackage: "demo",
        skipDirectories: [],
        base: "/demo/",
        mount: "/demo/kb/",
        scheme: { prefix: "kb/" },
    });
    const built = buildSiteIndex(pages, { package: "demo" });
    const out: Record<string, string> = {};
    for (const page of pages) {
        const linked = resolveWebWikilinks(page.body, {
            ...wikiContext(built, { src: page.rel, type: page.fm.type, errors: [] }),
            output: "book",
        });
        out[page.fm.shortcode] = markdownToTypst(linked);
    }
    return out;
}

beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "hidden-objective-links-"));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "demo", version: "1.0.0", homepage: "https://example.org/demo/" }),
    );
    fs.mkdirSync(path.join(root, "build/cache/metadata"), { recursive: true });
    const notes: Record<string, string> = {
        "Adventures/Gate.md": GATE,
        "Lore/Chronicle.md": CHRONICLE,
        "homepage.md": "---\ntype: homepage\nshortcode: root\nname:\n  full: Demo\n---\n\nHome.\n",
    };
    for (const [rel, text] of Object.entries(notes)) {
        const file = path.join(root, "assets/content", rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
    }
    fs.writeFileSync(
        path.join(root, "package-build.config.yaml"),
        [
            "contentPackage: demo",
            "packageKind: modules",
            "compatibility:",
            '    minimum: "14.359"',
            '    verified: "14.359"',
            "stats:",
            "    lastModifiedBy: demobuilder0000",
            "packs:",
            "    - { name: journals, label: Journals, type: JournalEntry, default: true }",
        ].join("\n") + "\n",
    );
    const config = defineConfig({
        rootDir: root,
        contentPackage: "demo",
        foundryPackage: "demo",
        packageKind: "modules",
        compatibility: { minimum: "14.359" },
        stats: { lastModifiedBy: "demobuilder0000" },
        packs: [{ name: "journals", type: "JournalEntry", default: true }],
    });
    const built = buildSite({
        config,
        sqlTables: await prepareTreeSqlTables(config.paths.content, {
            skipDirectories: config.skipDirectories,
            config,
            audience: "public",
        }),
    });
    site = builtPages(built);
    wikiErrors = (built.wikiErrors ?? []).map((error: any) => ({
        link: error.link,
        reason: error.reason,
    }));
    packs = { ...compilePacks(), journals: journals() };
    book = bookBodies(config.paths.content);
    const records = indexRecordsFor({ config });
    record = JSON.stringify(records.find((one: any) => one.shortcode === "gate"));
    const db = await openNotesDatabase(records, { audience: "public" });
    try {
        sql = JSON.stringify(
            (
                await db.query(
                    `SELECT CAST(data AS VARCHAR) AS row_data, CAST(anchors AS VARCHAR) AS row_anchors
                        FROM notes WHERE shortcode = 'gate'`,
                )
            ).rows,
        );
    } finally {
        await db.close();
    }
}, 120_000);

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("a wikilink to a hidden objective of an adventure without the gm tag", () => {
    it("is reported in every form, as an unlabelled link or a section not published", () => {
        expect(wikiErrors).toEqual([
            { link: "[[#O2|]]", reason: "unknown-anchor" },
            { link: "[[#O2]]", reason: "unlabelled" },
            { link: "[[#O2|a secret]]", reason: "unknown-anchor" },
            { link: "[[scenario-gate#O2]]", reason: "unlabelled" },
            { link: "[[scenario-gate#O2|]]", reason: "unknown-anchor" },
            { link: "[[scenario-gate#O2|a lead]]", reason: "unknown-anchor" },
        ]);
    });

    it("prints no hidden name on the website, in the page or its front matter", () => {
        expect(Object.keys(site)).toEqual(
            expect.arrayContaining(["scenario-gate.md", "lore-chronicle.md"]),
        );
        for (const [page, text] of Object.entries(site)) expect(text, page).not.toContain(GM);
        // The query's table is on the page, so the SQL rows were read there.
        expect(site["scenario-gate.md"]).toContain("Bring the count to the gate");
        expect(site["lore-chronicle.md"]).toContain("a lead");
        expect(site["lore-chronicle.md"]).toContain("The Gate");
    });

    it("prints no hidden name in the Foundry journals", () => {
        expect(packs.output).toContain("ERRORS=0");
        expect(Object.keys(packs.journals)).toEqual(
            expect.arrayContaining(["The Gate", "The Chronicle"]),
        );
        for (const [journal, text] of Object.entries(packs.journals))
            expect(text, journal).not.toContain(GM);
        expect(packs.journals["The Chronicle"]).toContain("a lead");
    });

    it("prints no hidden name in the book", () => {
        expect(Object.keys(book)).toEqual(expect.arrayContaining(["gate", "chronicle"]));
        for (const [entry, text] of Object.entries(book)) expect(text, entry).not.toContain(GM);
        expect(book.chronicle).toContain("a lead");
        expect(book.gate).toContain("a secret");
    });

    it("prints no hidden name in the SQL rows", () => {
        // The content index holds the hidden name, so each output above had it to print.
        expect(record).toContain(`${GM} hidden objective`);
        expect(sql).toContain("Bring the count to the gate");
        expect(sql).not.toContain(GM);
    });
});
