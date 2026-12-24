/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { collectContentIndex } from "../engine/content-index.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { authoredFrontmatter } from "../engine/index-records.mjs";
import { nameFullOf, synthesizedNameFull, writtenName } from "../engine/name-forms.mjs";
import { formatNoteFrontmatter } from "../engine/note-format.mjs";
import { noteInfobox } from "../engine/infobox.mjs";
import { collectContentPages } from "../engine/site-build.mjs";
import { buildSiteIndex, wikiContext } from "../engine/site-index.mjs";
import { resolveWebWikilinks } from "../engine/wikilinks.mjs";
import { buildReferenceTargets } from "../engine/reference-targets.mjs";
import { relabelsLinks } from "../engine/note-name-full.mjs";

/**
 * A note that leaves `name.full` out prints its one language's standard form,
 * or, naming its subject in several, the form in its own language; with
 * neither, it is an error. The record carries the name, and the file keeps
 * what the author wrote.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_LANGUAGES: Record<string, { tag: string; note?: string }> = YAML.parse(
    fs.readFileSync(path.join(here, "fixtures/parity/package-build.config.yaml"), "utf8"),
).languages;
const [FIRST, SECOND, THIRD] = Object.keys(FIXTURE_LANGUAGES).filter((code) => code !== "en");

const PKG = "names";
let tmp: string;
let content: string;

beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "name-full-"));
    content = path.join(tmp, "content");
    fs.mkdirSync(content);
});

afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
});

/** Write a lore note whose frontmatter is the given lines after its address. */
function note(shortcode: string, ...lines: string[]): string {
    const file = path.join(content, "Lore", `${shortcode}.md`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
        file,
        `---\nshortcode: ${shortcode}\ntype: lore\n${lines.join("\n")}\n---\n\nBody.\n`,
    );
    return file;
}

function collect(problems: any[] = [], warnings: any[] = []) {
    return collectContentIndex(content, {
        contentPackage: PKG,
        skipDirectories: [],
        languages: FIXTURE_LANGUAGES,
        problems,
        warnings,
    });
}

function recordOf(records: any[], shortcode: string): any {
    const record = records.find(
        (r) => r.type === "lore" && r.shortcode === shortcode && !r.documents,
    );
    if (!record) throw new Error(`no lore record for ${shortcode}`);
    return record;
}

const rules = (problems: any[]) => problems.map((problem) => problem.rule);

describe("a note record's name.full", () => {
    it("is the written full name, even where it differs from the language form", () => {
        note(
            "badger",
            "name: {full: Giant Badger, " + FIRST + ": [Brokha]}",
            `data: {lang: ${FIRST}}`,
        );
        const problems: any[] = [];
        expect(recordOf(collect(problems), "badger").name).toEqual({
            full: "Giant Badger",
            [FIRST]: ["Brokha"],
        });
        expect(problems).toEqual([]);
    });

    it("is the one language's standard form, a list's first", () => {
        note("river", `name: {${FIRST}: [Andara, Andar]}`);
        const problems: any[] = [];
        const record = recordOf(collect(problems), "river");
        expect(record.name.full).toBe("Andara");
        expect(record.name[FIRST]).toEqual(["Andara", "Andar"]);
        expect(problems).toEqual([]);
    });

    it("is a language map's full", () => {
        note("folk", `name: {${FIRST}: {full: Vileira, aliases: [Vileir]}}`);
        const problems: any[] = [];
        expect(recordOf(collect(problems), "folk").name.full).toBe("Vileira");
        expect(problems).toEqual([]);
    });

    it("takes the form in the note's own data.lang among several", () => {
        note("hill", `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`, `data: {lang: ${SECOND}}`);
        const problems: any[] = [];
        expect(recordOf(collect(problems), "hill").name.full).toBe("Kesh");
        expect(problems).toEqual([]);
    });

    it("takes the form in a language the note inherits from a parent", () => {
        note("realm", "name: {full: Realm}", `data: {lang: ${FIRST}}`);
        note(
            "town",
            `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`,
            `data: {parents: [lore-realm]}`,
        );
        const problems: any[] = [];
        const records = collect(problems);
        expect(recordOf(records, "town").name.full).toBe("Tora");
        expect(recordOf(records, "town").nameAscii).toBe("Tora");
        expect(problems).toEqual([]);
    });

    it("is an error where several languages name it and the note states no language", () => {
        note("pass", `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`);
        const problems: any[] = [];
        const record = recordOf(collect(problems), "pass");
        expect(record.name).not.toHaveProperty("full");
        expect(problems).toEqual([
            expect.objectContaining({
                severity: "error",
                rule: "frontmatter.name-unresolved",
                line: 4,
                message: expect.stringMatching(
                    /^neither name\.full nor a name in the note's language: .*states no language/,
                ),
            }),
        ]);
    });

    it("is an error where the note's language has no form among several", () => {
        note("ford", `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`, `data: {lang: ${THIRD}}`);
        const problems: any[] = [];
        collect(problems);
        expect(rules(problems)).toEqual(["frontmatter.name-unresolved"]);
        expect(problems[0].message).toContain(`its language is ${THIRD}`);
    });

    it("never takes an en form, which is an alias of full", () => {
        note("moor", `name: {${FIRST}: [Tora], en: [Moor]}`);
        note("heath", `name: {${FIRST}: [Tora], en: {aliases: [Heath]}}`, "data: {lang: en}");
        const problems: any[] = [];
        const records = collect(problems);
        expect(recordOf(records, "moor").name.full).toBe("Tora");
        expect(recordOf(records, "heath").name.full).toBe("Tora");
        expect(problems).toEqual([]);
    });

    it("is an error where only en names the note", () => {
        note("moor", "name: {en: [Moor]}");
        const problems: any[] = [];
        expect(recordOf(collect(problems), "moor").name).not.toHaveProperty("full");
        expect(rules(problems)).toEqual(["frontmatter.name-unresolved"]);
        expect(problems[0].message).toContain("aliases of `name.full`");
    });

    it("is an error for an empty name and an empty en list", () => {
        note("blank", "name: {}");
        note("bare", "name: {en: []}");
        const problems: any[] = [];
        collect(problems);
        expect(rules(problems)).toEqual([
            "frontmatter.name-unresolved",
            "frontmatter.name-unresolved",
        ]);
    });

    it("takes the form in a language the note inherits through its culture", () => {
        note("folk", "subType: culture", "name: {full: Folk}", `data: {lang: ${SECOND}}`);
        note("song", `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`, "data: {culture: lore-folk}");
        const problems: any[] = [];
        expect(recordOf(collect(problems), "song").name.full).toBe("Kesh");
        expect(problems).toEqual([]);
    });

    it("is a map's full beside aliases, and takes no alias as the title", () => {
        note("glen", `name: {${FIRST}: {aliases: [Glenn]}}`);
        note("vale", `name: {${FIRST}: {full: Vale, aliases: [Valle]}}`);
        const problems: any[] = [];
        const records = collect(problems);
        expect(recordOf(records, "vale").name.full).toBe("Vale");
        expect(recordOf(records, "glen").name).not.toHaveProperty("full");
        expect(rules(problems)).toEqual(["frontmatter.name-unresolved"]);
    });

    it("fails an index built without a problems list, rather than guessing", () => {
        note("pass", `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`);
        expect(() =>
            collectContentIndex(content, {
                contentPackage: PKG,
                skipDirectories: [],
                languages: FIXTURE_LANGUAGES,
            }),
        ).toThrow(/neither name\.full nor a name in the note's language/);
    });
});

describe("deprecated non-English name lists", () => {
    it("reports the equivalent map without changing the indexed forms", () => {
        note("folk", `name: {full: Folk, ${FIRST}: [Vileira, Vileir], en: [People]}`);
        note("empty", `name: {full: Empty, ${FIRST}: []}`);
        note(
            "mapped",
            `name: {full: Mapped, ${FIRST}: {full: Map, aliases: [Maps]}, en: {aliases: [Mapped people]}}`,
        );
        const warnings: any[] = [];
        const records = collect([], warnings);
        const deprecated = warnings.filter(
            (finding) => finding.rule === "frontmatter.name-list-deprecated",
        );
        expect(deprecated).toHaveLength(2);
        expect(
            deprecated.every((finding) => finding.severity === "warning" && finding.line === 4),
        ).toBe(true);
        expect(
            deprecated.find((finding) => finding.message.includes("on folk"))?.message,
        ).toContain(`name.${FIRST}: {"full":"Vileira","aliases":["Vileir"]}`);
        expect(
            deprecated.find((finding) => finding.message.includes("on empty"))?.message,
        ).toContain(`name.${FIRST}: {"aliases":[]}`);
        expect(recordOf(records, "folk").name[FIRST]).toEqual(["Vileira", "Vileir"]);
    });
});

describe("a full name that repeats the language form", () => {
    it("is a warning at name.full", () => {
        note("folk", `name: {full: Vileira, ${FIRST}: [Vileira]}`);
        const problems: any[] = [];
        const warnings: any[] = [];
        collect(problems, warnings);
        expect(problems).toEqual([]);
        expect(
            warnings.filter((finding) => finding.rule === "frontmatter.name-full-redundant"),
        ).toEqual([
            expect.objectContaining({
                severity: "warning",
                rule: "frontmatter.name-full-redundant",
                line: 4,
                message: `\`name.full\` repeats the note's name under \`name.${FIRST}\` (Vileira); leave it out`,
            }),
        ]);
    });

    it("is matched as names are, whatever the case", () => {
        note(
            "hill",
            `name: {full: kesh, ${FIRST}: [Tora], ${SECOND}: [Kesh]}`,
            `data: {lang: ${SECOND}}`,
        );
        const warnings: any[] = [];
        collect([], warnings);
        expect(
            rules(warnings).filter((rule) => rule === "frontmatter.name-full-redundant"),
        ).toEqual(["frontmatter.name-full-redundant"]);
    });

    it("is not reported where no single form would be the name", () => {
        note("pass", `name: {full: Pass, ${FIRST}: [Pass], ${SECOND}: [Kesh]}`);
        const problems: any[] = [];
        const warnings: any[] = [];
        collect(problems, warnings);
        expect([
            ...problems,
            ...warnings.filter((finding) => finding.rule !== "frontmatter.name-list-deprecated"),
        ]).toEqual([]);
    });

    it("is not reported where full repeats an en form, which the en rule refuses", () => {
        note("moor", "name: {full: Moor, en: [Moor]}");
        const warnings: any[] = [];
        collect([], warnings);
        expect(warnings).toEqual([]);
    });
});

describe("the website", () => {
    it("titles, labels and boxes a note by its derived name", () => {
        note("river", `name: {${FIRST}: [Andara, Andar]}`);
        note("ford", "name: {full: Ford}");
        fs.appendFileSync(path.join(content, "Lore", "ford.md"), "See [[lore-river|]].\n");
        const { pages } = collectContentPages(content, {
            packages: new Set([PKG]),
            contentPackage: PKG,
            skipDirectories: [],
            base: `/${PKG}/`,
        });
        const river = pages.find((page: any) => page.fm.shortcode === "river");
        expect(river.name).toBe("Andara");
        const ford = pages.find((page: any) => page.fm.shortcode === "ford");
        const errors: object[] = [];
        const out = resolveWebWikilinks(
            ford.body,
            wikiContext(buildSiteIndex(pages, { package: PKG }), {
                src: ford.rel,
                type: "lore",
                errors,
            }),
        );
        expect(errors).toEqual([]);
        expect(out).toContain("[Andara](");
        const rows = noteInfobox(river.fm).sections[0].rows;
        expect(rows.find((row: any) => row.label === "Name")?.value).toBe("Andara");
        expect(rows.find((row: any) => row.label === "Other names")?.value).toEqual(["Andar"]);
    });
});

describe("a reference label read from raw frontmatter", () => {
    it("is the derived name, or nothing where only an inherited language decides it", () => {
        const targets = (name: object, data: object = {}) => [
            ...buildReferenceTargets(
                [{ package: PKG, type: "lore", shortcode: "town", name, data }],
                new Map(),
                {
                    contentPackage: PKG,
                    docEntryTypes: new Set(),
                } as any,
            ).values(),
        ];
        expect(targets({ [FIRST]: ["Tora"] }).map((target: any) => target.name)).toContain("Tora");
        const undecided = targets({ [FIRST]: ["Tora"], [SECOND]: ["Kesh"] });
        expect(undecided.length).toBeGreaterThan(0);
        for (const target of undecided) expect(target.name).toBeUndefined();
    });
});

describe("a body whose links a derived name relabels", () => {
    const before = (target: string) => (target.includes("town") ? undefined : "Same");
    const after = (target: string) => (target.includes("town") ? "Tora" : "Same");

    it("is found through every form an Address is written in", () => {
        for (const link of [
            "[[lore-town|]]",
            "[[lore/town|]]",
            "[[names-note-lore-town|]]",
            "[[docskill-town|]]",
        ])
            expect(relabelsLinks(`# Visiting ${link}`, before, after), link).toBe(true);
    });

    it("is not found where a link carries its own label, sits in code, or names an unchanged note", () => {
        expect(relabelsLinks("# Visiting [[lore-town|Tora]]", before, after)).toBe(false);
        expect(relabelsLinks("`[[lore-town|]]`\n\n```\n[[lore-town|]]\n```", before, after)).toBe(
            false,
        );
        expect(relabelsLinks("# Visiting [[lore-realm|]]", before, after)).toBe(false);
    });
});

describe("writers", () => {
    it("leave every file as written when the index synthesizes a name", () => {
        const files = [
            note("river", `name: {${FIRST}: [Andara]}`),
            note("realm", "name: {full: Realm}", `data: {lang: ${FIRST}}`),
            note(
                "town",
                `name: {${FIRST}: [Tora], ${SECOND}: [Kesh]}`,
                "data: {parents: [lore-realm]}",
            ),
        ];
        const before = files.map((file) => fs.readFileSync(file, "utf8"));
        const problems: any[] = [];
        const records = collect(problems);
        expect(recordOf(records, "town").name.full).toBe("Tora");
        expect(files.map((file) => fs.readFileSync(file, "utf8"))).toEqual(before);
    });

    it("format a note without writing the synthesized name", () => {
        const source = `---\nname:\n  ${FIRST}: [Andara]\nshortcode: river\ntype: lore\n---\n\nBody.\n`;
        const formatted = formatNoteFrontmatter(source);
        expect(formatted).not.toMatch(/full/);
        expect(YAML.parse(formatted.split("---")[1]).name).toEqual({ [FIRST]: ["Andara"] });
    });
});

describe("the frontmatter lint", () => {
    it("leaves a name without full to the index", () => {
        const fm = { type: "lore", shortcode: "river", name: { [FIRST]: ["Andara"] } };
        const findings = lintNote(
            {
                file: "/tree/river.md",
                raw: `---\ntype: lore\nshortcode: river\nname:\n  ${FIRST}: [Andara]\n---\n`,
                fm,
            } as any,
            { schemas: { lore: [] } as any, languages: [FIRST] } as any,
        );
        expect(findings.filter((f: any) => f.rule?.startsWith("frontmatter.name-"))).toEqual([]);
    });
});

describe("a check of what the author wrote", () => {
    it("reads a record's name without the derived full", () => {
        // The English alias spells the same word as the derived title; read
        // with the derived full, the alias would repeat it.
        const file = note("moor", `name: {${FIRST}: [Moor], en: [Moor]}`);
        const problems: any[] = [];
        const record = recordOf(collect(problems), "moor");
        const fm = authoredFrontmatter(record);
        expect(fm.name.full).toBe("Moor");
        expect(record.nameFullDerived).toBe(true);
        expect(writtenName(fm.name, record.nameFullDerived)).toEqual({
            [FIRST]: ["Moor"],
            en: ["Moor"],
        });
        const findings = lintNote(
            { file, raw: fs.readFileSync(file, "utf8"), fm, nameFullDerived: true } as any,
            { schemas: { lore: [] } as any, languages: [FIRST] } as any,
        );
        expect(findings.filter((f: any) => f.rule?.startsWith("frontmatter.name-"))).toEqual([]);
        expect(problems).toEqual([]);
    });

    it("reads a written full name as written", () => {
        const name = { full: "Moor", en: ["The Moor"] };
        expect(writtenName(name, false)).toBe(name);
    });

    it("marks only a record whose full is derived", () => {
        note("realm", "name: {full: Realm}");
        const record = recordOf(collect(), "realm");
        expect(record).not.toHaveProperty("nameFullDerived");
    });
});

describe("the normalizer readers of raw frontmatter ask", () => {
    it("reads the written full name first", () => {
        expect(nameFullOf({ full: "Giant Badger", [FIRST]: ["Brokha"] }, FIRST)).toBe(
            "Giant Badger",
        );
    });

    it("reads the one language's standard form", () => {
        expect(nameFullOf({ [FIRST]: ["Andara", "Andar"] })).toBe("Andara");
        expect(nameFullOf({ [FIRST]: { full: "Vileira", demonym: "Vileiran" } })).toBe("Vileira");
    });

    it("reads the form in the stated language among several, and nothing without one", () => {
        const name = { [FIRST]: ["Tora"], [SECOND]: ["Kesh"] };
        expect(nameFullOf(name, SECOND)).toBe("Kesh");
        expect(nameFullOf(name)).toBeUndefined();
        expect(nameFullOf(name, "en")).toBeUndefined();
        expect(nameFullOf({ en: ["Moor"] })).toBeUndefined();
        expect(nameFullOf({ [FIRST]: ["Tora"], en: ["Moor"] })).toBe("Tora");
    });

    it("passes over a demonym-only map and the single-string keys", () => {
        expect(
            synthesizedNameFull({ sort: "Tora", [FIRST]: { demonym: "Toran" } }),
        ).toBeUndefined();
        expect(nameFullOf(undefined)).toBeUndefined();
        expect(nameFullOf(["Tora"])).toBeUndefined();
    });
});
