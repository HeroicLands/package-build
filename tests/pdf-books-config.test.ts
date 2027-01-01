// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * `pdf:` declares its books in a `books:` list, and the configuration's
 * authors are one top-level list.
 *
 * Every refusal is asserted twice: once through the validator, for the dotted
 * `field` it names, and once through a real YAML file and `locateConfigError`,
 * for the `file:line:column: error:` prefix and for the line actually holding
 * the key. A position that is merely present is not enough — the line it names
 * is read back out of the file.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import YAML from "yaml";
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";

import { AUTHOR_ROLES, defineConfig } from "../content-config.mjs";
import { resolvePackageBuildConfig } from "../config.mjs";
import { configFromData, locateConfigError } from "../engine/pack-config.mjs";
import { buildManifest } from "../manifest.mjs";
import { buildPdf, listBookAssets } from "../engine/pdf-build.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { createExceptionRun, createExceptionRunId } from "../engine/exception-run.mjs";

let root = "";

beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-books-config-"));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
            name: "bookpkg",
            version: "2.0.0",
            homepage: "https://www.heroiclands.org/sohl/",
            repository: { type: "git", url: "https://github.com/HeroicLands/bookpkg" },
        }),
    );
    fs.writeFileSync(
        path.join(root, "book.yaml"),
        "contents:\n  - sectionName: Gear\n    contents:\n      - filter: \"type = 'weapongear'\"\n",
    );
    fs.mkdirSync(path.join(root, "covers"));
    // A one-pixel PNG: the build stages and resamples a cover, so it must decode.
    fs.writeFileSync(
        path.join(root, "covers", "core.webp"),
        Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            "base64",
        ),
    );
    const content = path.join(root, "assets", "content", "Gear");
    fs.mkdirSync(content, { recursive: true });
    for (const [shortcode, full] of [
        ["dagger", "Dagger"],
        ["sword", "Sword"],
    ]) {
        fs.writeFileSync(
            path.join(content, `${shortcode}.md`),
            `---\ntype: weapongear\nshortcode: ${shortcode}\nname:\n  full: ${full}\n---\n\nA blade.\n`,
        );
    }
    fs.writeFileSync(
        path.join(root, "assets", "content", "homepage.md"),
        "---\ntype: homepage\nshortcode: root\nname:\n  full: Book Package\n---\n\nFront.\n",
    );
});

afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
});

/** The rest of a configuration that resolves, as a YAML configuration states it. */
function data(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        contentPackage: "sohl",
        packageKind: "modules",
        compatibility: { minimum: "14.359", verified: "14.359" },
        stats: { lastModifiedBy: "sohlbuilder00000" },
        packs: [{ name: "items", type: "Item" }],
        ...overrides,
    };
}

/** One book declaring its tree by file. */
const CORE = { id: "core", title: "The Core Volume", document: "book.yaml" };

/** A tree written inline. */
const INLINE = [{ sectionName: "Gear", contents: [{ filter: "type = 'weapongear'" }] }];

/** Resolve a configuration as the YAML loader does, from `root`. */
function load(input: Record<string, unknown>) {
    return configFromData(structuredClone(input), path.join(root, "package-build.config.yaml"));
}

/**
 * The refusal a configuration earns, read three ways: the `field` it names
 * through `configFromData`, the same through `defineConfig` (the `.mjs`
 * form), and the located message through a real YAML file.
 */
function refusal(input: Record<string, unknown>) {
    const dir = fs.mkdtempSync(path.join(root, "refusal-"));
    fs.copyFileSync(path.join(root, "package.json"), path.join(dir, "package.json"));
    const file = path.join(dir, "package-build.config.yaml");
    const text = YAML.stringify(input, { indent: 4 });
    fs.writeFileSync(file, text);
    let thrown: (Error & { field?: string }) | undefined;
    try {
        configFromData(YAML.parse(text), file);
    } catch (err) {
        thrown = err as Error & { field?: string };
    }
    if (!thrown) throw new Error(`expected a refusal of:\n${text}`);
    const field = thrown.field;
    const located = (locateConfigError(thrown, file) as Error).message;
    const at = /^(.+?):(\d+):(\d+): error: /.exec(located);
    const line = at ? text.split("\n")[Number(at[2]) - 1] : "";
    return { field, located, at, file, line, text };
}

/** The `.mjs` form: `defineConfig` directly, for the field alone. */
function definedField(input: Record<string, unknown>) {
    try {
        defineConfig({ rootDir: root, foundryPackage: "bookpkg", ...structuredClone(input) });
    } catch (err) {
        return (err as Error & { field?: string }).field;
    }
    throw new Error("expected defineConfig to refuse");
}

describe("pdf.books — accepted", () => {
    it("one book, by document", () => {
        const config = load(data({ pdf: { out: "build/pdf", books: [CORE] } }));
        expect(config.pdf.books).toHaveLength(1);
        const [book] = config.pdf.books;
        expect(book.id).toBe("core");
        expect(book.title).toBe("The Core Volume");
        expect(book.subtitle).toBe("");
        expect(book.document).toBe(path.join(root, "book.yaml"));
        expect(book.contents).toBeNull();
        expect(book.out).toBe("sohl-core");
        expect(book.coverImage).toBe("");
        expect(book.gmCompanion).toBe(false);
        expect(config.pdf.out).toBe("build/pdf");
    });

    it("allows an opt-in GM companion", () => {
        const config = load(data({ pdf: { books: [{ ...CORE, gmCompanion: true }] } }));
        expect(config.pdf.books[0].gmCompanion).toBe(true);
    });

    it("an abbreviation is optional, and kept as written", () => {
        const config = load(
            data({
                pdf: {
                    books: [
                        { ...CORE, abbreviation: "Core." },
                        { ...CORE, id: "more", out: "other" },
                    ],
                },
            }),
        );
        expect(config.pdf.books[0].abbreviation).toBe("Core.");
        expect(config.pdf.books[1].abbreviation).toBe("");
    });

    it("two books, one inline, each with its own stem, front and cover", () => {
        const config = load(
            data({
                pdf: {
                    books: [
                        { ...CORE, out: "sohl", coverImage: "covers/core.webp" },
                        {
                            id: "gear-guide",
                            title: "Gear",
                            subtitle: "A Guide",
                            front: ["front.md"],
                            contents: INLINE,
                        },
                    ],
                },
            }),
        );
        const [core, gear] = config.pdf.books;
        expect(core.out).toBe("sohl");
        expect(core.coverImage).toBe(path.join(root, "covers", "core.webp"));
        expect(gear.out).toBe("sohl-gear-guide");
        expect(gear.document).toBe("");
        expect(gear.contents).toEqual(INLINE);
        expect(gear.front).toEqual([path.join(root, "front.md")]);
        expect(gear.subtitle).toBe("A Guide");
    });

    it("the shared keys: unprinted, coverage, copyright and a licence of several lines", () => {
        const config = load(
            data({
                pdf: {
                    unprinted: "type IN ('folder','homepage')",
                    coverage: "error",
                    copyright: "© 2026 Tom Rodriguez",
                    license: "Licensed CC BY-SA 4.0.\nSee LICENSE.md.",
                    books: [CORE],
                },
            }),
        );
        expect(config.pdf.unprinted).toBe("type IN ('folder','homepage')");
        expect(config.pdf.coverage).toBe("error");
        expect(config.pdf.copyright).toBe("© 2026 Tom Rodriguez");
        expect(config.pdf.license).toBe("Licensed CC BY-SA 4.0.\nSee LICENSE.md.");
    });

    it("indexHeads lists the leading words the index inverts, and defaults to none", () => {
        const config = load(
            data({ pdf: { indexHeads: ["Kingdom of ", "Ritual:"], books: [CORE] } }),
        );
        expect(config.pdf.indexHeads).toEqual(["Kingdom of ", "Ritual:"]);
        expect(load(data({ pdf: { books: [CORE] } })).pdf.indexHeads).toEqual([]);
    });

    it("coverage defaults to warning, and the statements to empty", () => {
        const config = load(data({ pdf: { books: [CORE] } }));
        expect(config.pdf.coverage).toBe("warning");
        expect(config.pdf.unprinted).toBe("");
        expect(config.pdf.copyright).toBe("");
        expect(config.pdf.license).toBe("");
    });

    it("a missing cover or document is not a configuration error", () => {
        const config = load(
            data({
                pdf: {
                    books: [{ ...CORE, document: "absent.yaml", coverImage: "covers/absent.webp" }],
                },
            }),
        );
        expect(config.pdf.books[0].coverImage).toBe(path.join(root, "covers", "absent.webp"));
    });
});

describe("pdf.books — refused, each at its key", () => {
    const cases: Array<{
        name: string;
        input: Record<string, unknown>;
        field: string;
        line: RegExp;
        message?: RegExp;
    }> = [
        {
            name: "a companion that overwrites a declared book",
            input: data({
                pdf: {
                    books: [
                        { ...CORE, out: "guide", gmCompanion: true },
                        { ...CORE, id: "other", out: "guide_gm" },
                    ],
                },
            }),
            field: "pdf.books[0].gmCompanion",
            line: /^\s+gmCompanion:/,
        },
        {
            name: "a companion that overwrites a declared book with different case",
            input: data({
                pdf: {
                    books: [
                        { ...CORE, out: "guide", gmCompanion: true },
                        { ...CORE, id: "other", out: "GUIDE_GM" },
                    ],
                },
            }),
            field: "pdf.books[0].gmCompanion",
            line: /^\s+gmCompanion:/,
        },
        {
            name: "a non-boolean GM companion setting",
            input: data({ pdf: { books: [{ ...CORE, gmCompanion: "yes" }] } }),
            field: "pdf.books[0].gmCompanion",
            line: /^\s+gmCompanion:/,
        },
        {
            name: "a top-level pdf.title",
            input: data({ pdf: { title: "Old", books: [CORE] } }),
            field: "pdf.title",
            line: /^\s+title: Old/,
            message: /not a recognized option.*books/,
        },
        {
            name: "a top-level pdf.document",
            input: data({ pdf: { document: "book.yaml", books: [CORE] } }),
            field: "pdf.document",
            line: /^\s+document: book\.yaml/,
        },
        {
            name: "books missing",
            input: data({ pdf: { out: "build/pdf" } }),
            field: "pdf.books",
            line: /^pdf:/,
            message: /required/,
        },
        {
            name: "books empty",
            input: data({ pdf: { books: [] } }),
            field: "pdf.books",
            line: /^\s+books:/,
        },
        {
            name: "a duplicate id",
            input: data({
                pdf: { books: [CORE, { ...CORE, title: "Second", out: "other" }] },
            }),
            field: "pdf.books[1].id",
            line: /^\s+- id: core/,
            message: /`core`.*more than once/,
        },
        {
            name: "an empty abbreviation",
            input: data({ pdf: { books: [{ ...CORE, abbreviation: "" }] } }),
            field: "pdf.books[0].abbreviation",
            line: /abbreviation:/,
        },
        {
            name: "an abbreviation two books share",
            input: data({
                pdf: {
                    books: [
                        { ...CORE, abbreviation: "Core." },
                        { ...CORE, id: "more", out: "other", abbreviation: "Core." },
                    ],
                },
            }),
            field: "pdf.books[1].abbreviation",
            line: /abbreviation: Core\./,
            message: /`Core\.`.*`core` and `more`/,
        },
        {
            name: "an id outside the charset",
            input: data({ pdf: { books: [{ ...CORE, id: "Core Book" }] } }),
            field: "pdf.books[0].id",
            line: /id: Core Book/,
        },
        {
            name: "title missing",
            input: data({ pdf: { books: [{ id: "core", document: "book.yaml" }] } }),
            field: "pdf.books[0].title",
            line: /- id: core/,
        },
        {
            name: "both contents and document",
            input: data({ pdf: { books: [{ ...CORE, contents: INLINE }] } }),
            field: "pdf.books[0]",
            line: /- id: core/,
            message: /exactly one of `contents` and `document`/,
        },
        {
            name: "neither contents nor document",
            input: data({ pdf: { books: [{ id: "core", title: "T" }] } }),
            field: "pdf.books[0]",
            line: /- id: core/,
            message: /exactly one of `contents` and `document`/,
        },
        {
            name: "an out that is a path",
            input: data({ pdf: { books: [{ ...CORE, out: "dist/core" }] } }),
            field: "pdf.books[0].out",
            line: /out: dist\/core/,
        },
        {
            name: "two books with one stem",
            input: data({
                pdf: {
                    books: [
                        { ...CORE, out: "same" },
                        { id: "other", title: "Other", document: "book.yaml", out: "same" },
                    ],
                },
            }),
            field: "pdf.books[1].out",
            line: /out: same/,
            message: /`same`/,
        },
        {
            name: "a default stem colliding with a declared one",
            input: data({
                pdf: {
                    books: [
                        { ...CORE, out: "sohl-other" },
                        { id: "other", title: "Other", document: "book.yaml" },
                    ],
                },
            }),
            field: "pdf.books[1].id",
            line: /- id: other/,
            message: /`sohl-other`/,
        },
        {
            name: "an unknown book key",
            input: data({ pdf: { books: [{ ...CORE, cover: "covers/core.webp" }] } }),
            field: "pdf.books[0].cover",
            line: /cover: covers/,
            message: /coverImage/,
        },
        {
            name: "coverage outside its list",
            input: data({ pdf: { coverage: "maybe", books: [CORE] } }),
            field: "pdf.coverage",
            line: /coverage: maybe/,
            message: /warning, error, off/,
        },
        {
            name: "an unprinted clause that is not a string",
            input: data({ pdf: { unprinted: 3, books: [CORE] } }),
            field: "pdf.unprinted",
            line: /unprinted: 3/,
        },
        {
            name: "a copyright that is not a string",
            input: data({ pdf: { copyright: 2026, books: [CORE] } }),
            field: "pdf.copyright",
            line: /copyright: 2026/,
        },
        {
            name: "a copyright of two lines",
            input: data({ pdf: { copyright: "© 2026\nTom", books: [CORE] } }),
            field: "pdf.copyright",
            line: /copyright:/,
            message: /one line/,
        },
        {
            name: "indexHeads that is not a list",
            input: data({ pdf: { indexHeads: "Kingdom of", books: [CORE] } }),
            field: "pdf.indexHeads",
            line: /indexHeads: Kingdom of/,
        },
        {
            name: "an index head that is blank",
            input: data({ pdf: { indexHeads: ["Faith of", "  "], books: [CORE] } }),
            field: "pdf.indexHeads[1]",
            line: /- " {2}"/,
        },
        {
            name: "a licence that is not a string",
            input: data({ pdf: { license: ["CC BY-SA"], books: [CORE] } }),
            field: "pdf.license",
            line: /license:/,
        },
    ];

    for (const { name, input, field, line, message } of cases) {
        it(name, () => {
            const found = refusal(input);
            expect(found.field, found.located).toBe(field);
            expect(found.at, found.located).not.toBeNull();
            expect(found.at![1]).toBe(found.file);
            expect(found.line, `${found.located}\n---\n${found.text}`).toMatch(line);
            if (message) expect(found.located).toMatch(message);
            expect(definedField(input)).toBe(field);
        });
    }
});

describe("authors", () => {
    it("are listed with and without roles, and the byline is the first", () => {
        const config = load(
            data({
                authors: [
                    {
                        name: "Tom Rodriguez",
                        email: "toasty@heroiclands.org",
                        url: "https://heroiclands.org",
                        discord: "toasty",
                        role: "author",
                    },
                    { name: "A. Painter", role: "artist" },
                    { name: "Plain Name" },
                ],
            }),
        );
        expect(config.authors).toEqual([
            {
                name: "Tom Rodriguez",
                email: "toasty@heroiclands.org",
                url: "https://heroiclands.org",
                discord: "toasty",
                role: "author",
            },
            { name: "A. Painter", role: "artist" },
            { name: "Plain Name" },
        ]);
        expect(config.author).toEqual({
            name: "Tom Rodriguez",
            email: "toasty@heroiclands.org",
            url: "https://heroiclands.org",
        });
    });

    it("are empty, with no byline, when none are declared", () => {
        const config = load(data());
        expect(config.authors).toEqual([]);
        expect(config.author).toBeNull();
    });

    it("take every role in the closed list", () => {
        expect(AUTHOR_ROLES.length).toBeGreaterThan(1);
        const config = load(
            data({ authors: AUTHOR_ROLES.map((role: string) => ({ name: `N ${role}`, role })) }),
        );
        expect(config.authors.map((a: { role: string }) => a.role)).toEqual([...AUTHOR_ROLES]);
    });

    const refused: Array<{
        name: string;
        input: Record<string, unknown>;
        field: string;
        line: RegExp;
    }> = [
        {
            name: "a role outside the list",
            input: data({ authors: [{ name: "T", role: "wizard" }] }),
            field: "authors[0].role",
            line: /role: wizard/,
        },
        {
            name: "an entry with no name",
            input: data({ authors: [{ email: "t@example.org" }] }),
            field: "authors[0].name",
            line: /email: t@example\.org/,
        },
        {
            name: "an unknown entry key",
            input: data({ authors: [{ name: "T", handle: "@t" }] }),
            field: "authors[0].handle",
            line: /handle: "?@t/,
        },
        {
            name: "authors that are not a list",
            input: data({ authors: "Tom" }),
            field: "authors",
            line: /^authors: Tom/,
        },
        {
            name: "a top-level author",
            input: data({ author: "Tom" }),
            field: "author",
            line: /^author: Tom/,
        },
    ];
    for (const { name, input, field, line } of refused) {
        it(`refuse ${name}, at its key`, () => {
            const found = refusal(input);
            expect(found.field, found.located).toBe(field);
            expect(found.at, found.located).not.toBeNull();
            expect(found.line, `${found.located}\n---\n${found.text}`).toMatch(line);
            expect(definedField(input)).toBe(field);
        });
    }

    it("the role refusal names the closed list", () => {
        const found = refusal(data({ authors: [{ name: "T", role: "wizard" }] }));
        expect(found.located).toContain(AUTHOR_ROLES.join(", "));
    });

    it("refuse packageBuild.manifest.authors, naming where authors are declared", () => {
        let err: (Error & { field?: string }) | undefined;
        try {
            resolvePackageBuildConfig({
                rootDir: root,
                packageKind: "modules",
                foundryPackage: "bookpkg",
                packageBuild: { manifest: { title: "T", authors: [{ name: "Tom" }] } },
            });
        } catch (e) {
            err = e as Error & { field?: string };
        }
        expect(err?.field).toBe("packageBuild.manifest.authors");
        expect(err?.message).toMatch(/`authors`/);

        const dir = fs.mkdtempSync(path.join(root, "manifest-"));
        const file = path.join(dir, "package-build.config.yaml");
        const text = YAML.stringify(
            data({ packageBuild: { manifest: { title: "T", authors: [{ name: "Tom" }] } } }),
            { indent: 4 },
        );
        fs.writeFileSync(file, text);
        const located = (locateConfigError(err, file) as Error).message;
        const at = /^(.+?):(\d+):(\d+): error: /.exec(located);
        expect(at, located).not.toBeNull();
        expect(text.split("\n")[Number(at![2]) - 1]).toMatch(/^\s+authors:/);
    });

    it("reach the generated manifest without their roles", () => {
        const config = load(
            data({
                authors: [
                    { name: "Tom Rodriguez", email: "t@example.org", role: "author" },
                    { name: "A. Painter", discord: "painter", role: "artist" },
                    { name: "Plain Name" },
                ],
                packageBuild: { manifest: { title: "Book" } },
            }),
        );
        const manifest = buildManifest({
            config,
            packageJson: JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")),
            artifact: "module",
        });
        expect(manifest.authors).toEqual([
            { name: "Tom Rodriguez", email: "t@example.org" },
            { name: "A. Painter", discord: "painter" },
            { name: "Plain Name" },
        ]);
        for (const author of manifest.authors) expect(author).not.toHaveProperty("role");
    });

    it("leave the manifest without authors when none are declared", () => {
        const config = load(data({ packageBuild: { manifest: { title: "Book" } } }));
        const manifest = buildManifest({
            config,
            packageJson: JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")),
            artifact: "module",
        });
        expect(manifest).not.toHaveProperty("authors");
    });
});

describe("buildPdf over several books", () => {
    const saved = process.env.PACKAGE_BUILD_CONFIG;
    afterEach(() => {
        if (saved === undefined) delete process.env.PACKAGE_BUILD_CONFIG;
        else process.env.PACKAGE_BUILD_CONFIG = saved;
    });

    /** Write `input` as the package's configuration and resolve it. */
    function packageWith(input: Record<string, unknown>) {
        const dir = fs.mkdtempSync(path.join(root, "build-"));
        for (const file of ["package.json", "book.yaml"]) {
            fs.copyFileSync(path.join(root, file), path.join(dir, file));
        }
        fs.cpSync(path.join(root, "assets"), path.join(dir, "assets"), { recursive: true });
        fs.cpSync(path.join(root, "covers"), path.join(dir, "covers"), { recursive: true });
        const configPath = path.join(dir, "package-build.config.yaml");
        const text = YAML.stringify(input, { indent: 4 });
        fs.writeFileSync(configPath, text);
        process.env.PACKAGE_BUILD_CONFIG = configPath;
        const config = configFromData(YAML.parse(text), configPath);
        return { dir, config, configPath, text };
    }

    const TWO = data({
        pdf: {
            out: "build/pdf",
            books: [
                { id: "core", title: "Core", contents: INLINE },
                { id: "gear", title: "Gear", out: "gear-book", contents: INLINE },
            ],
        },
    });

    it("writes an opted-in companion with only GM notes in their sections", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] },
            }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            "---\ntype: weapongear\nshortcode: hidden\nname:\n  full: Hidden Blade\ntags: [gm]\n---\n\nA private blade.\n",
        );
        const base = configFromData(data({ pdf: { out: "build/pdf", books: [CORE] } }), configPath);
        await buildPdf({ config: base, configPath, compile: false });
        const baseline = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core.typ"), "utf8");
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.findings.filter((f: { severity: string }) => f.severity === "error")).toEqual(
            [],
        );
        const main = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core.typ"), "utf8");
        const gm = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core_gm.typ"), "utf8");
        expect(main).toContain("Dagger");
        expect(main).toBe(baseline);
        expect(main).not.toContain("Hidden Blade");
        expect(gm).toContain("Hidden Blade");
        expect(gm).toContain("A private blade.");
        expect(gm).not.toContain("Dagger");
        expect(gm).not.toContain(
            "This note contains spoilers. Players who want to be surprised may skip it.",
        );
    });

    it("renders links across a companion as text in both directions", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] },
            }),
        );
        const gear = path.join(dir, "assets", "content", "Gear");
        fs.writeFileSync(
            path.join(gear, "dagger.md"),
            "---\ntype: weapongear\nshortcode: dagger\nname:\n  full: Dagger\n---\n\nSee [[weapongear-hidden|secret]] and [outside](https://other.example/weapongear-hidden/).\n",
        );
        fs.writeFileSync(
            path.join(gear, "hidden.md"),
            "---\ntype: weapongear\nshortcode: hidden\nname:\n  full: Hidden Blade\ntags: [gm]\n---\n\nSee [[weapongear-dagger|dagger]].\n",
        );
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.findings.filter((f: { severity: string }) => f.severity === "error")).toEqual(
            [],
        );
        const main = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core.typ"), "utf8");
        const gm = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core_gm.typ"), "utf8");
        expect(main).toContain("secret");
        expect(main).not.toContain('#link("https://www.heroiclands.org/sohl/weapongear-hidden/');
        expect(main).toContain('#link("https://other.example/weapongear-hidden/")');
        expect(gm).toContain("dagger");
        expect(gm).not.toContain('#link("https://www.heroiclands.org/sohl/weapongear-dagger/');
    });

    it.each([false, true])(
        "links GM pages outside the companion to the website (companion: %s)",
        async (gmCompanion) => {
            const { dir, config, configPath } = packageWith(
                data({ pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion }] } }),
            );
            const gear = path.join(dir, "assets", "content", "Gear");
            fs.writeFileSync(
                path.join(gear, "dagger.md"),
                "---\ntype: weapongear\nshortcode: dagger\nname:\n  full: Dagger\ndata:\n  seeAlso:\n    - { address: place-hidden, gloss: Hidden destination }\n---\n\nSee [[place-hidden|the hidden place]].\n",
            );
            fs.writeFileSync(
                path.join(gear, "hidden.md"),
                "---\ntype: place\nshortcode: hidden\nname:\n  full: Hidden Place\ntags: [gm]\n---\n\nUnprinted secret text.\n",
            );
            if (gmCompanion) {
                fs.writeFileSync(
                    path.join(gear, "gm-blade.md"),
                    "---\ntype: weapongear\nshortcode: gmblade\nname:\n  full: GM Blade\ntags: [gm]\n---\n\nA blade for the companion.\n",
                );
            }
            let withoutCompanion: string | undefined;
            if (gmCompanion) {
                const base = configFromData(
                    data({ pdf: { out: "build/pdf", books: [CORE] } }),
                    configPath,
                );
                await buildPdf({ config: base, configPath, compile: false });
                withoutCompanion = fs.readFileSync(
                    path.join(dir, "build", "pdf", "sohl-core.typ"),
                    "utf8",
                );
            }
            const result = await buildPdf({ config, configPath, compile: false });
            expect(
                result.findings.filter((f: { severity: string }) => f.severity === "error"),
            ).toEqual([]);
            const main = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core.typ"), "utf8");
            expect(main).toContain('#link("https://www.heroiclands.org/sohl/place-hidden/');
            expect(
                main.match(/#link\("https:\/\/www\.heroiclands\.org\/sohl\/place-hidden\//g)
                    ?.length,
            ).toBeGreaterThanOrEqual(2);
            expect(main).not.toContain("Unprinted secret text");
            if (gmCompanion) {
                expect(main).toBe(withoutCompanion);
                const gm = fs.readFileSync(
                    path.join(dir, "build", "pdf", "sohl-core_gm.typ"),
                    "utf8",
                );
                expect(gm).toContain("A blade for the companion");
                expect(gm).not.toContain("Unprinted secret text");
            }
        },
    );

    it("keeps an existing companion PDF when only its source is regenerated", async () => {
        const { dir, config, configPath } = packageWith(
            data({ pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] } }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            "---\ntype: weapongear\nshortcode: hidden\nname:\n  full: Hidden Blade\ntags: [gm]\n---\n\nGM text.\n",
        );
        const out = path.join(dir, "build", "pdf");
        fs.mkdirSync(out, { recursive: true });
        const pdf = path.join(out, "sohl-core_gm.pdf");
        fs.writeFileSync(pdf, "previous compiled companion");
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.built).toBe(true);
        expect(fs.readFileSync(pdf, "utf8")).toBe("previous compiled companion");
        expect(fs.existsSync(path.join(out, "sohl-core_gm.typ"))).toBe(true);
    });

    it.each([true, false])(
        "retains published source locations when Typst succeeds: %s",
        async (success) => {
            const compiler = path.join(root, `fake-diagnostic-typst-${success}`);
            fs.writeFileSync(
                compiler,
                `#!/bin/sh
for arg do previous=$last; last=$arg; done
${success ? "printf 'warning: example diagnostic\\n  ┌─ %s:12:7\\n'" : "printf 'error: example diagnostic %s:12:7\\n'"} "$previous" >&2
${success ? ': > "$last"' : "exit 1"}
`,
                { mode: 0o755 },
            );
            const { dir, config, configPath } = packageWith(
                data({ pdf: { out: "build/pdf", binary: compiler, books: [CORE] } }),
            );
            const result = await buildPdf({
                config,
                configPath,
                compile: true,
                readPages: () => ({ ok: true, pages: new Map() }),
            });
            const source = path.join(dir, "build", "pdf", "sohl-core.typ");
            const finding = result.findings.find(
                (entry: { rule: string }) =>
                    entry.rule === (success ? "pdf.typst-warning" : "pdf.typst-failed"),
            );
            expect(finding).toBeDefined();
            expect(finding.file).toBe(source);
            expect(fs.existsSync(finding.file)).toBe(true);
            if (success) {
                expect(finding.line).toBe(12);
                expect(finding.column).toBe(7);
                expect(finding.message).toBe("example diagnostic");
            } else {
                expect(finding.message).toContain(`${source}:12:7`);
                expect(finding.message).not.toContain("/books/sohl-core.typ");
            }
        },
    );

    it("retains companion source when the compiler cannot run", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: {
                    out: "build/pdf",
                    binary: "/no-such-typst-binary",
                    books: [{ ...CORE, gmCompanion: true }],
                },
            }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            "---\ntype: weapongear\nshortcode: hidden\nname:\n  full: Hidden Blade\ntags: [gm]\n---\n\nGM text.\n",
        );
        const out = path.join(dir, "build", "pdf");
        fs.mkdirSync(out, { recursive: true });
        const pdf = path.join(out, "sohl-core_gm.pdf");
        fs.writeFileSync(pdf, "stale PDF");
        const result = await buildPdf({
            config,
            configPath,
            compile: true,
            readPages: () => ({ ok: true, pages: new Map() }),
        });
        const companion = result.books.find((book: { id: string }) => book.id === "core_gm");
        expect(companion?.built).toBe(false);
        expect(companion?.typ).toBe(path.join(out, "sohl-core_gm.typ"));
        expect(fs.existsSync(companion.typ)).toBe(true);
        expect(fs.readFileSync(companion.typ, "utf8")).toContain("GM text");
        expect(fs.existsSync(pdf)).toBe(false);
    });

    it("does not report a removed companion source after a source error", async () => {
        const { dir, config, configPath } = packageWith(
            data({ pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] } }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            "---\ntype: weapongear\nshortcode: hidden\nname:\n  full: Hidden Blade\ntags: [gm]\n---\n\n[[weapongear-Dagger|broken link]]\n",
        );
        const result = await buildPdf({ config, configPath, compile: false });
        const companion = result.books.find((book: { id: string }) => book.id === "core_gm");
        expect(companion?.built).toBe(false);
        expect(companion?.typ).toBeNull();
        expect(fs.existsSync(path.join(dir, "build", "pdf", "sohl-core_gm.typ"))).toBe(false);
        expect(result.findings.some((f: { severity: string }) => f.severity === "error")).toBe(
            true,
        );
    });

    it("clears an existing companion when the book opts out", async () => {
        const { dir, config, configPath } = packageWith(
            data({ pdf: { out: "build/pdf", books: [CORE] } }),
        );
        const out = path.join(dir, "build", "pdf");
        fs.mkdirSync(out, { recursive: true });
        const pdf = path.join(out, "sohl-core_gm.pdf");
        fs.writeFileSync(pdf, "old companion");
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.built).toBe(true);
        expect(fs.existsSync(pdf)).toBe(false);
    });

    it.each(["guide_gm", "GUIDE_GM"])(
        "keeps the declared book %s when a companion is disabled",
        async (stem) => {
            const { dir, config, configPath } = packageWith(
                data({
                    pdf: {
                        out: "build/pdf",
                        books: [
                            { ...CORE, out: "guide" },
                            {
                                id: "other",
                                title: "Other Book",
                                out: stem,
                                document: "book.yaml",
                            },
                        ],
                    },
                }),
            );
            const out = path.join(dir, "build", "pdf");
            fs.mkdirSync(out, { recursive: true });
            const otherPdf = path.join(out, `${stem}.pdf`);
            const otherTyp = path.join(out, `${stem}.typ`);
            fs.writeFileSync(otherPdf, "other book PDF");
            fs.writeFileSync(otherTyp, "other book source");
            const result = await buildPdf({ config, configPath, book: "core", compile: false });
            expect(result.built).toBe(true);
            expect(fs.readFileSync(otherPdf, "utf8")).toBe("other book PDF");
            expect(fs.readFileSync(otherTyp, "utf8")).toBe("other book source");
        },
    );

    it("explains when the tree selects only GM notes", async () => {
        const { dir, config, configPath } = packageWith(
            data({ pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] } }),
        );
        const gear = path.join(dir, "assets", "content", "Gear");
        for (const name of ["dagger", "sword"]) {
            fs.writeFileSync(
                path.join(gear, `${name}.md`),
                `---\ntype: weapongear\nshortcode: ${name}\nname:\n  full: ${name}\ntags: [gm]\n---\n\nGM text.\n`,
            );
        }
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.built).toBe(false);
        expect(
            result.findings.some((f: { message: string }) =>
                f.message.includes("selects only GM notes"),
            ),
        ).toBe(true);
        expect(fs.existsSync(path.join(dir, "build", "pdf", "sohl-core_gm.typ"))).toBe(true);
    });

    it("shares event warnings and exception counts between the index and the book", async () => {
        const { dir, config, configPath } = packageWith(
            data({ pdf: { out: "build/pdf", books: [CORE] } }),
        );
        const rule = "expression.event-target-note";
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "sohl",
            stages: ["index", "pdf"],
            entries: [{ rule, address: "weapongear-sword", reason: "The date is unknown." }],
        });
        for (const code of ["dagger", "sword"]) {
            const file = path.join(dir, "assets", "content", "Gear", `${code}.md`);
            fs.appendFileSync(file, '\nDate: {{ref "lore-absent#first" field="when"}}.\n');
        }
        const index = run.stage("index");
        const pdf = run.stage("pdf");
        const session = await createContentSession({ config, indexExceptionStage: index });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            await session.publication();
            const result = await buildPdf({
                config,
                configPath,
                compile: false,
                session,
                exceptionTracker: pdf,
            });
            expect(result.built).toBe(true);
            expect(warn.mock.calls.map(String).filter((line) => line.includes(rule))).toEqual([
                expect.stringMatching(/dagger\.md:\d+:7: warning: .*lore-absent#first/),
            ]);
            expect(result.findings.filter((finding) => finding.rule === rule)).toEqual([]);
            index.finish();
            pdf.finish();
            expect(run.finalize().counts).toEqual([1]);
        } finally {
            warn.mockRestore();
            await session.dispose();
        }
    }, 30_000);

    it("does not resolve a GM event summary into the player book", async () => {
        const { dir, config, configPath } = packageWith(
            data({ pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] } }),
        );
        const gear = path.join(dir, "assets", "content", "Gear");
        fs.writeFileSync(
            path.join(gear, "dagger.md"),
            '---\ntype: weapongear\nshortcode: dagger\nname:\n  full: Dagger\n---\n\n{{ref "weapongear-hidden#origin" field="summary"}}\n',
        );
        fs.writeFileSync(
            path.join(gear, "hidden.md"),
            '---\ntype: weapongear\nshortcode: hidden\nname:\n  full: Hidden Blade\ntags: [gm]\ndata:\n  events:\n    - id: origin\n      when: 100\n      kind: creation\n      summary: The secret maker is the king.\n---\n\n{{ref "weapongear-hidden#origin" field="summary"}}\n',
        );
        const result = await buildPdf({ config, configPath, compile: false });
        const main = result.books.find((book: { id: string }) => book.id === "core");
        expect(main?.typ).toBeTruthy();
        expect(fs.existsSync(main.typ)).toBe(true);
        expect(fs.readFileSync(main.typ, "utf8")).not.toMatch(
            /The secret maker is the king|weapongear-hidden|#origin/,
        );
        expect(JSON.stringify(result.findings)).not.toContain("The secret maker is the king");
        const gm = result.books.find((book: { id: string }) => book.id === "core_gm");
        expect(gm).toBeDefined();
        expect(fs.readFileSync(gm.typ, "utf8")).toContain("The secret maker is the king");
    });

    it("omits an empty companion", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: { out: "build/pdf", books: [{ ...CORE, gmCompanion: true }] },
            }),
        );
        const out = path.join(dir, "build", "pdf");
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(path.join(out, "sohl-core_gm.pdf"), "stale");
        fs.writeFileSync(path.join(out, "sohl-core_gm.typ"), "stale");
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.built).toBe(true);
        expect(fs.existsSync(path.join(dir, "build", "pdf", "sohl-core_gm.typ"))).toBe(false);
        expect(fs.existsSync(path.join(out, "sohl-core_gm.pdf"))).toBe(false);
        expect(listBookAssets({ config }).map((asset: { id: string }) => asset.id)).toEqual([
            "core",
        ]);
    });

    it("does not let GM-only page diagnostics block a main-only book", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: { out: "build/pdf", books: [CORE] },
            }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            '---\ntype: weapongear\nshortcode: hidden\nname:\n  full: "[[weapongear-dagger]]"\ntags: [gm]\n---\n\nGM prose.\n',
        );
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.findings.filter((f: { severity: string }) => f.severity === "error")).toEqual(
            [],
        );
        expect(result.built).toBe(true);
    });

    it("does not validate another book's GM companion when one book is requested", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: {
                    out: "build/pdf",
                    books: [
                        {
                            id: "first",
                            title: "First",
                            contents: [
                                {
                                    sectionName: "First",
                                    contents: [{ filter: "shortcode = 'dagger'" }],
                                },
                            ],
                        },
                        {
                            id: "second",
                            title: "Second",
                            gmCompanion: true,
                            contents: [
                                {
                                    sectionName: "Second",
                                    contents: [{ filter: "shortcode IN ('sword', 'hidden')" }],
                                },
                            ],
                        },
                    ],
                },
            }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            '---\ntype: weapongear\nshortcode: hidden\nname:\n  full: "[[weapongear-dagger]]"\ntags: [gm]\n---\n\nGM prose.\n',
        );
        const result = await buildPdf({ config, configPath, book: "first", compile: false });
        expect(result.findings.filter((f: { severity: string }) => f.severity === "error")).toEqual(
            [],
        );
        expect(result.books.map((entry: { id: string }) => entry.id)).toEqual(["first"]);
    });

    it("keeps a measured companion selector error with the book that requests it", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: {
                    out: "build/pdf",
                    binary: path.join(root, "fake-typst"),
                    books: [
                        {
                            id: "first",
                            title: "First",
                            contents: [
                                {
                                    sectionName: "First",
                                    contents: [{ filter: "shortcode = 'dagger'" }],
                                },
                            ],
                        },
                        {
                            id: "second",
                            title: "Second",
                            gmCompanion: true,
                            contents: [
                                {
                                    sectionName: "Second",
                                    contents: [
                                        {
                                            filter: "shortcode IN ('sword', 'hidden')",
                                        },
                                        {
                                            filter: "CASE WHEN shortcode = 'hidden' THEN CAST(shortcode AS INTEGER) ELSE 1 END = 1",
                                        },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            }),
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "hidden.md"),
            "---\ntype: weapongear\nshortcode: hidden\nname: {full: Hidden Blade}\ntags: [gm]\n---\n\nGM prose.\n",
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Gear", "sword.md"),
            "---\ntype: weapongear\nshortcode: sword\nname: {full: Sword}\n---\n\nSee [[weapongear-hidden#secret|private details]].\n",
        );
        const compiler = path.join(root, "fake-typst");
        fs.writeFileSync(compiler, '#!/bin/sh\nfor last do :; done\n: > "$last"\n', {
            mode: 0o755,
        });
        const measured = await buildPdf({
            config,
            configPath,
            book: "first",
            compile: true,
            readPages: () => ({ ok: true, pages: new Map() }),
        });
        expect(
            measured.findings.filter((f: { severity: string }) => f.severity === "error"),
        ).toEqual([]);
        const sibling = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-second.typ"), "utf8");
        expect(sibling).toContain("private details");
        expect(sibling).not.toContain("unresolved link");
        const requested = await buildPdf({ config, configPath, book: "second", compile: false });
        expect(
            requested.findings.some(
                (f: { severity: string; message: string }) =>
                    f.severity === "error" && f.message.includes("the filter did not run"),
            ),
        ).toBe(true);
    });

    it("retains nested GM sections in order and omits public-only and prose-only sections", async () => {
        const { dir, config, configPath } = packageWith(
            data({
                pdf: {
                    out: "build/pdf",
                    books: [
                        {
                            id: "core",
                            title: "Core",
                            gmCompanion: true,
                            contents: [
                                {
                                    sectionName: "Part One",
                                    contents: [
                                        {
                                            sectionName: "Public Chapter",
                                            contents: [{ filter: "shortcode = 'dagger'" }],
                                        },
                                        {
                                            sectionName: "First GM Chapter",
                                            contents: [{ filter: "shortcode = 'hidden'" }],
                                        },
                                        {
                                            sectionName: "Prose Chapter",
                                            contents: [{ file: "front.md" }],
                                        },
                                        {
                                            sectionName: "Second GM Chapter",
                                            contents: [{ filter: "shortcode = 'secret'" }],
                                        },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            }),
        );
        fs.writeFileSync(path.join(dir, "front.md"), "Public prose.\n");
        const gear = path.join(dir, "assets", "content", "Gear");
        for (const [shortcode, name] of [
            ["hidden", "Hidden Blade"],
            ["secret", "Secret Blade"],
        ]) {
            fs.writeFileSync(
                path.join(gear, `${shortcode}.md`),
                `---\ntype: weapongear\nshortcode: ${shortcode}\nname: {full: ${name}}\ntags: [gm]\n---\n\nThe ${name} is kept here.\n`,
            );
        }
        const result = await buildPdf({ config, configPath, compile: false });
        expect(result.findings.filter((f: { severity: string }) => f.severity === "error")).toEqual(
            [],
        );
        const gm = fs.readFileSync(path.join(dir, "build", "pdf", "sohl-core_gm.typ"), "utf8");
        expect(gm).toContain("Part One");
        expect(gm).toContain("The Hidden Blade is kept here.");
        expect(gm).toContain("The Secret Blade is kept here.");
        expect(gm.indexOf("First GM Chapter")).toBeLessThan(gm.indexOf("Second GM Chapter"));
        expect(gm).not.toContain("Public Chapter");
        expect(gm).not.toContain("Prose Chapter");
        expect(gm).not.toContain("Public prose.");
    });

    it("writes one source per book, named by its stem", async () => {
        const { dir, config, configPath } = packageWith(TWO);
        const result = await buildPdf({ config, configPath, compile: false, version: "2.0.0" });
        expect(result.findings.filter((f: { severity: string }) => f.severity === "error")).toEqual(
            [],
        );
        expect(result.built).toBe(true);
        expect(result.books.map((b: { id: string }) => b.id)).toEqual(["core", "gear"]);
        expect(result.books.map((b: { typ: string }) => path.basename(b.typ))).toEqual([
            "sohl-core-2.0.0.typ",
            "gear-book-2.0.0.typ",
        ]);
        for (const book of result.books) {
            expect(fs.existsSync(book.typ)).toBe(true);
            expect(path.dirname(book.typ)).toBe(path.join(dir, "build", "pdf"));
            expect(book.stats.notes).toBe(2);
        }
        expect(fs.readFileSync(result.books[1].typ, "utf8")).toContain("Gear");
    });

    it("builds the one book --book names", async () => {
        const { config, configPath } = packageWith(TWO);
        const result = await buildPdf({ config, configPath, book: "gear", compile: false });
        expect(result.books.map((b: { id: string }) => b.id)).toEqual(["gear"]);
        expect(path.basename(result.books[0].typ)).toBe("gear-book.typ");
    });

    it("reports an unknown --book at pdf.books, listing the declared ids", async () => {
        const { config, configPath, text } = packageWith(TWO);
        const result = await buildPdf({ config, configPath, book: "nope", compile: false });
        expect(result.built).toBe(false);
        expect(result.books).toEqual([]);
        const errors = result.findings.filter((f: { severity: string }) => f.severity === "error");
        expect(errors).toHaveLength(1);
        expect(errors[0].file).toBe(configPath);
        expect(errors[0].message).toBe(
            "--book `nope` names no declared book; declared: core, gear",
        );
        expect(text.split("\n")[errors[0].line - 1]).toMatch(/^\s+books:/);
    });

    it("locates a finding in an inline tree in the configuration", async () => {
        const { config, configPath, text } = packageWith(
            data({
                pdf: {
                    books: [
                        {
                            id: "core",
                            title: "Core",
                            contents: [{ sectionName: "Gear", bogus: 1, contents: [] }],
                        },
                    ],
                },
            }),
        );
        const result = await buildPdf({ config, configPath, compile: false });
        const bogus = result.findings.find((f: { message: string }) => f.message.includes("bogus"));
        expect(bogus?.file).toBe(configPath);
        expect(text.split("\n")[bogus.line - 1]).toMatch(/bogus: 1/);
    });

    it("reports a missing cover image at its key, and builds nothing for that book", async () => {
        const { config, configPath, text } = packageWith(
            data({
                pdf: {
                    books: [
                        {
                            id: "core",
                            title: "Core",
                            contents: INLINE,
                            coverImage: "covers/absent.webp",
                        },
                        {
                            id: "gear",
                            title: "Gear",
                            contents: INLINE,
                            coverImage: "covers/core.webp",
                        },
                    ],
                },
            }),
        );
        const result = await buildPdf({ config, configPath, compile: false });
        const errors = result.findings.filter((f: { severity: string }) => f.severity === "error");
        expect(errors).toHaveLength(1);
        expect(errors[0].file).toBe(configPath);
        expect(errors[0].message).toMatch(/covers\/absent\.webp/);
        expect(text.split("\n")[errors[0].line - 1]).toMatch(/coverImage: covers\/absent\.webp/);
        expect(result.books.map((b: { id: string }) => b.id)).toEqual(["gear"]);
        expect(result.built).toBe(false);
    });

    it("reports a missing document and a missing front file at their keys", async () => {
        const { config, configPath, text } = packageWith(
            data({
                pdf: {
                    books: [
                        { id: "core", title: "Core", document: "absent.yaml" },
                        { id: "gear", title: "Gear", contents: INLINE, front: ["absent.md"] },
                    ],
                },
            }),
        );
        const result = await buildPdf({ config, configPath, compile: false });
        const errors = result.findings.filter((f: { severity: string }) => f.severity === "error");
        expect(errors.map((e: { line: number }) => text.split("\n")[e.line - 1].trim())).toEqual([
            "document: absent.yaml",
            "- absent.md",
        ]);
        for (const error of errors) expect(error.file).toBe(configPath);
    });
});

describe("listBookAssets", () => {
    const TWO = [CORE, { id: "gazetteer", title: "A Gazetteer", contents: INLINE, out: "gaz" }];
    const at = (...parts: string[]) => path.relative(process.cwd(), path.join(root, ...parts));

    it("lists an opted-in companion only after its PDF exists", () => {
        const out = path.join(root, "asset-list");
        fs.mkdirSync(out, { recursive: true });
        const config = load(
            data({ pdf: { out: "asset-list", books: [{ ...CORE, gmCompanion: true }] } }),
        );
        expect(listBookAssets({ config, version: "1.4.0" }).map((item) => item.id)).toEqual([
            "core",
        ]);
        fs.writeFileSync(path.join(out, "sohl-core-1.4.0_gm.pdf"), "pdf");
        expect(listBookAssets({ config, version: "1.4.0" })).toEqual([
            { id: "core", title: "The Core Volume", file: at("asset-list", "sohl-core-1.4.0.pdf") },
            {
                id: "core_gm",
                title: "The Core Volume — Game Master",
                file: at("asset-list", "sohl-core-1.4.0_gm.pdf"),
            },
        ]);
        expect(listBookAssets({ config, version: "2.0.0" }).map((item) => item.id)).toEqual([
            "core",
        ]);
    });

    it("names each book's path in configuration order, as the build writes it", () => {
        const config = load(data({ pdf: { out: "build/pdf", books: TWO } }));
        expect(listBookAssets({ config, version: "1.4.0" })).toEqual([
            {
                id: "core",
                title: "The Core Volume",
                file: at("build", "pdf", "sohl-core-1.4.0.pdf"),
            },
            { id: "gazetteer", title: "A Gazetteer", file: at("build", "pdf", "gaz-1.4.0.pdf") },
        ]);
    });

    it("defaults to build/dist and drops the version suffix when none is given", () => {
        const config = load(data({ pdf: { books: TWO } }));
        expect(listBookAssets({ config }).map((entry) => entry.file)).toEqual([
            at("build", "dist", "sohl-core.pdf"),
            at("build", "dist", "gaz.pdf"),
        ]);
    });

    it("honours an explicit output directory over pdf.out", () => {
        const config = load(data({ pdf: { out: "build/pdf", books: TWO } }));
        expect(listBookAssets({ config, out: "elsewhere" })[0].file).toBe(
            at("elsewhere", "sohl-core.pdf"),
        );
    });

    it("lists nothing for a package with no pdf block", () => {
        expect(listBookAssets({ config: load(data()), version: "1.0.0" })).toEqual([]);
    });
});
