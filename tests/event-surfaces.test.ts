/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **What a note says about events reaches every surface the same way.** One
 * fixture repository is built three times — the website, the Foundry packs and
 * the book's Typst source — and each output is read for the same text.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { readMatter } from "../engine/note-matter.mjs";
import { builtPages } from "./helpers/built-pages";

import { defineConfig } from "../index.mjs";
import { buildSite, gatesFailed } from "../engine/site-build.mjs";
import { prepareTreeSqlTables } from "../engine/sql-tables.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { createExceptionRun, createExceptionRunId } from "../engine/exception-run.mjs";
import { generatePacksJson } from "../engine/generate.mjs";
import { fixture, note, write } from "./content-session-fixture.js";

const PKG_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** The sentence the chronicle's references print, on every surface. */
const PRINTED = "The sack began in ~280 and is remembered as The Burning; it was a siege.";

const IRONFELLS = `---
type: place
subType: settlement
shortcode: ironfells
name:
    full: Ironfells
data:
    notes: A settlement.
    seeAlso:
        - { address: lore-chronicle }
    events:
        - id: raising
          when: 120
          kind: raising
          summary: Ironfells is raised.
        - id: sack
          when: "~280"
          until: 281
          kind: siege
          summary: Ironfells is sacked.
          names:
              - { name: The Burning, by: place-ironfells }
          where:
              locus: [ironfells]
---

A town of the fells.
`;

const CHRONICLE = `---
type: lore
subType: history
shortcode: chronicle
name:
    full: The Chronicle
---

The sack began in {{ref "place-ironfells#sack" field="when"}} and is remembered as {{ref "place-ironfells#sack" field="name"}}; it was a {{ref "place-ironfells#sack" field="kind"}}.

The date is {{ref "place-nowhere#arrival" field="when"}}. The account continues.
`;

/** The rendered names of every Foundry journal's pages, by journal name. */
function pageNames(root: string): Record<string, string[]> {
    const dir = path.join(root, "build", "packs-json", "journals");
    const out: Record<string, string[]> = {};
    if (!fs.existsSync(dir)) return out;
    for (const file of fs.readdirSync(dir)) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        out[doc.name] = (doc.pages ?? []).map((p: any) => p?.name);
    }
    return out;
}

/** A repository the three builds share. */
function repo(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "event-surfaces-"));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
            name: "demo",
            version: "1.0.0",
            homepage: "https://www.heroiclands.org/demo/",
        }),
    );
    fs.mkdirSync(path.join(root, "build/cache/metadata"), { recursive: true });
    const notes: Record<string, string> = {
        "Places/Ironfells.md": IRONFELLS,
        "Lore/Chronicle.md": CHRONICLE,
        "homepage.md":
            "---\ntype: homepage\nshortcode: root\nname:\n  full: The Demo\n---\n\nHome.\n",
    };
    for (const [rel, text] of Object.entries(notes)) {
        const file = path.join(root, "assets/content", rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
    }
    fs.writeFileSync(
        path.join(root, "book.yaml"),
        [
            "contents:",
            "  - sectionName: Lore",
            "    contents:",
            "      - filter: \"type = 'lore'\"",
            "  - sectionName: Places",
            "    contents:",
            "      - filter: \"type = 'place'\"",
        ].join("\n") + "\n",
    );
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
            "pdf:",
            "    books:",
            "        - id: core",
            "          title: The Test Volume",
            "          document: book.yaml",
            "    fonts:",
            "        serif: Libertinus Serif",
        ].join("\n") + "\n",
    );
    return root;
}

/** Run a script under the repository, as a build would run. */
function run(root: string, args: string[]) {
    const result = spawnSync(process.execPath, args, {
        cwd: root,
        env: { ...process.env, PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml") },
        encoding: "utf8",
    });
    return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** The Foundry packs, compiled. */
function compilePacks(root: string) {
    const script = `
        const log = (await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "node_modules/loglevel/lib/loglevel.js")).href)})).default;
        log.setLevel("error");
        const { generatePacksJson } = await import(${JSON.stringify(
            pathToFileURL(path.join(PKG_ROOT, "engine/generate.mjs")).href,
        )});
        process.exitCode = 0;
        console.log("ERRORS=" + (await generatePacksJson()));
    `;
    return run(root, ["--input-type=module", "-e", script]);
}

/** Every compiled journal's page text, by journal name. */
function journals(root: string): Record<string, string> {
    const dir = path.join(root, "build", "packs-json", "journals");
    const out: Record<string, string> = {};
    if (!fs.existsSync(dir)) return out;
    for (const file of fs.readdirSync(dir)) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        out[doc.name] = (doc.pages ?? []).map((p: any) => p?.text?.content ?? "").join("\n");
    }
    return out;
}

let root: string;
let site: Record<string, string>;
let foundry: {
    status: number | null;
    output: string;
    journals: Record<string, string>;
    pages: Record<string, string[]>;
};
let book: { status: number | null; output: string; source: string };

beforeAll(async () => {
    root = repo();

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
    expect(gatesFailed(built.gates), JSON.stringify(built.gates)).toBe(false);
    site = builtPages(built);

    const packs = compilePacks(root);
    foundry = { ...packs, journals: journals(root), pages: pageNames(root) };

    const pdf = run(root, [path.join(PKG_ROOT, "bin", "package-build.mjs"), "pdf", "--no-compile"]);
    const dist = path.join(root, "build", "dist");
    const typ =
        fs.existsSync(dist) ? fs.readdirSync(dist).find((f) => f.endsWith(".typ")) : undefined;
    book = { ...pdf, source: typ ? fs.readFileSync(path.join(dist, typ), "utf8") : "" };
}, 120_000);

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("an inline reference to an event's field, on every surface", () => {
    it("prints on the website", () => {
        expect(site["lore-chronicle.md"]).toContain(PRINTED);
    });

    it("prints in the Foundry journal", () => {
        expect(foundry.output).toMatch(/ERRORS=0/);
        expect(foundry.journals["The Chronicle"]).toContain(PRINTED);
    });

    it("compiles the surrounding prose and reports one located warning", () => {
        expect(foundry.status, foundry.output).toBe(0);
        expect(foundry.output).toContain("ERRORS=0");
        const lines = foundry.output.split("\n").filter((line) => line.includes("place-nowhere"));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(
            /Chronicle\.md:11:13: warning: .*place-nowhere#arrival.*\[expression\.event-target-note\]/,
        );
        for (const text of [
            site["lore-chronicle.md"],
            foundry.journals["The Chronicle"],
            book.source.replace(/\\(.)/g, "$1"),
        ]) {
            expect(text).toContain("The date is unknown. The account continues.");
            expect(text).not.toContain("place-nowhere");
        }
    });

    it("reports each authored call once across publication and compilation", async () => {
        const tree = fixture(0, "eventproof");
        const ref = '{{ref "place-nowhere#arrival" field="when"}}';
        const end = '{{ref "lore-record#first" field="until"}}';
        write(
            path.join(tree.config.paths.content, "record.md"),
            note({
                type: "lore",
                subType: "history",
                shortcode: "record",
                name: { full: "Record" },
                data: { events: [{ id: "first", when: 100, summary: "Work begins." }] },
            }),
        );
        for (const shortcode of ["guide", "waived"]) {
            write(
                path.join(tree.config.paths.content, `${shortcode}.md`),
                note(
                    { type: "doc", shortcode, name: { full: shortcode } },
                    (shortcode === "guide" ? `Before ${ref}. After ${ref}.` : `Date: ${ref}.`) +
                        `\n\nEnd: ${end}. The account continues.`,
                ),
            );
        }
        const rule = "expression.event-target-note";
        const fieldRule = "expression.event-field-missing";
        const exceptions = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "eventproof",
            stages: ["index", "compile"],
            entries: [rule, fieldRule].map((code) => ({
                rule: code,
                address: "doc-waived",
                reason: "The date is unknown.",
            })),
        });
        const index = exceptions.stage("index");
        const compile = exceptions.stage("compile");
        const session = await createContentSession({
            config: tree.config,
            indexExceptionStage: index,
            exceptionStage: compile,
        });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            await session.prepare(["index", "compile"]);
            expect(await generatePacksJson({ config: tree.config, session })).toBe(0);
            const output = journals(tree.root);
            expect(output.guide).toContain("Before unknown. After unknown.");
            expect(output.waived).toContain("Date: unknown.");
            for (const text of [output.guide, output.waived]) {
                expect(text).toContain("End: unknown. The account continues.");
                expect(text).not.toContain("lore-record#first");
            }
            expect(warn.mock.calls.map(String).filter((line) => line.includes(fieldRule))).toEqual([
                expect.stringMatching(
                    /guide\.md:\d+:6: warning: .*lore-record#first.*field="until"/,
                ),
            ]);
            const warnings = warn.mock.calls.map(String).filter((line) => line.includes(rule));
            expect(warnings).toHaveLength(2);
            expect(warnings[0]).toMatch(/guide\.md:\d+:8: warning: .*place-nowhere#arrival/);
            expect(warnings[1]).toContain(`:${8 + ref.length + 8}: warning:`);
            index.finish();
            compile.finish();
            expect(exceptions.finalize().counts).toEqual([1, 1]);
        } finally {
            warn.mockRestore();
            await session.dispose();
            fs.rmSync(tree.root, { recursive: true, force: true });
        }
    }, 30_000);

    it("reports a private journal call once when each audience sees a different fault", async () => {
        const tree = fixture(0, "eventproof");
        const config = defineConfig({
            rootDir: tree.root,
            contentPackage: "eventproof",
            foundryPackage: "eventproof",
            packageKind: "modules",
            compatibility: { minimum: "14.359" },
            stats: { lastModifiedBy: "sessionproof0000" },
            skipDirectories: ["Templates"],
            packs: [
                { name: "journals", type: "JournalEntry", default: true },
                { name: "private", type: "JournalEntry", private: true },
            ],
        });
        const file = path.join(config.paths.content, "Guide.md");
        const ref = '{{ref "lore-hidden#absent" field="summary"}}';
        write(
            file,
            note(
                {
                    type: "doc",
                    shortcode: "guide",
                    name: { full: "Guide" },
                    data: { pack: "private" },
                },
                `Before ${ref}. After ${ref}.`,
            ),
        );
        write(
            path.join(config.paths.content, "Hidden.md"),
            note({
                type: "lore",
                subType: "history",
                shortcode: "hidden",
                name: { full: "Hidden" },
                tags: ["gm"],
                data: {
                    events: [
                        { id: "first", when: 100, kind: "founding", summary: "Private account." },
                    ],
                },
            }),
        );
        const session = await createContentSession({ config });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            const bodies = await session.publicationBodies();
            expect(bodies.referenceFindings).toHaveLength(2);
            const publication = await session.publication();
            expect(publication.expandedBodies.get(file)?.markdown).toBe(
                "Before unknown. After unknown.",
            );
            expect(publication.foundryBodies.get(file)?.markdown).toBe(
                "Before unknown. After unknown.",
            );
            const warnings = warn.mock.calls
                .map(String)
                .filter((line) => line.includes("lore-hidden#absent"));
            expect(warnings).toHaveLength(2);
            expect(warnings[0]).toMatch(/Guide\.md:\d+:8: warning:/);
            expect(warnings[1]).toContain(`:${8 + ref.length + 8}: warning:`);
            expect(warnings.join("\n")).not.toMatch(/Private account|event-anchor-missing/);
        } finally {
            warn.mockRestore();
            await session.dispose();
            fs.rmSync(tree.root, { recursive: true, force: true });
        }
    }, 30_000);

    it("prints in the book", () => {
        expect(book.status, book.output).toBe(0);
        const flat = book.source.replace(/\\(.)/g, "$1");
        expect(flat).toContain(PRINTED);
    });
});

describe("a note's event views, on every surface", () => {
    it("are a section of the website page, after the author's text", () => {
        const page = readMatter(site["place-ironfells.md"]);
        expect(page.content).toContain("# Chronology {#chronology}");
        expect(page.content.indexOf("A town of the fells.")).toBeLessThan(
            page.content.indexOf("# Chronology"),
        );
        expect(page.content).toContain("Ironfells is sacked.");
        expect(page.content).not.toContain("```sql");
    });

    it("are a page of the Foundry journal", () => {
        expect(foundry.output).toMatch(/ERRORS=0/);
        expect(foundry.pages.Ironfells).toContain("Chronology");
        expect(foundry.journals.Ironfells).toContain("Ironfells is sacked.");
    });

    it("are a section of the book", () => {
        expect(book.status, book.output).toBe(0);
        const flat = book.source.replace(/\\(.)/g, "$1");
        expect(flat).toContain("Chronology");
        expect(flat).toContain("Ironfells is sacked.");
    });

    it("list the note's own events last, directly above See also", () => {
        expect(foundry.output).toMatch(/ERRORS=0/);
        const pages = foundry.pages.Ironfells;
        const dated = pages.indexOf("Dated events");
        expect(dated).toBeGreaterThanOrEqual(0);
        expect(pages[dated + 1]).toBe("See also");
        const page = readMatter(site["place-ironfells.md"]);
        expect(page.content).toContain("# Dated events {#datedevents}");
        expect(page.content.indexOf("# Chronology")).toBeLessThan(
            page.content.indexOf("# Dated events"),
        );
        expect(page.content.indexOf("# Dated events")).toBeLessThan(
            page.content.indexOf("Ironfells is raised."),
        );
    });

    it("put nothing from events in the infobox", () => {
        const front = JSON.stringify(readMatter(site["place-ironfells.md"]).data.infoboxes);
        expect(front).toContain("Ironfells");
        for (const text of ["sacked", "raised", "The Burning", "siege", "~280"])
            expect(front, text).not.toContain(text);
    });
});
