// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * The book stages the pictures its package ships and reports, at the line and
 * column that wrote them, those it cannot carry.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, it, expect, afterEach } from "vitest";

import { buildPdf, stagedImagePath } from "../engine/pdf-build.mjs";
import { configFromData } from "../engine/pack-config.mjs";

/** A minimal config `stagedImagePath` can resolve a pathname against. */
function unitConfig(overrides = {}) {
    return {
        rootDir: "/repo",
        contentPackage: "sohl",
        packageKind: "modules",
        foundryPackage: "sohl",
        relationships: {
            requires: [{ id: "otherpkg", contentPackage: "otherpkg" }],
        },
        paths: { foreignCache: "/repo/build/cache/foreign" },
        ...overrides,
    };
}

describe("stagedImagePath", () => {
    it("stages a file this package ships", () => {
        const staged = stagedImagePath("images/beings/thorn.webp", unitConfig());
        expect(staged).toEqual({
            from: "/repo/assets/images/beings/thorn.webp",
            to: "assets/images/beings/thorn.webp",
        });
    });

    it("declines a foreign address, which names a file this package does not ship", () => {
        const staged = stagedImagePath("otherpkg/assets/icons/anvil.svg", unitConfig());
        expect(staged).toBeNull();
    });
});

/**
 * A fixture repository, configured and cached enough for `buildPdf` to run
 * against it directly — the cheaper half of what `tests/pdf-book.test.ts`
 * builds through the CLI.
 */
function makeFixture() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-build-"));
    fs.writeFileSync(
        path.join(dir, "package.json"),
        JSON.stringify({
            name: "bookpkg",
            version: "1.0.0",
            homepage: "https://www.heroiclands.org/sohl/",
        }),
    );
    fs.mkdirSync(path.join(dir, "assets", "content", "Gear"), { recursive: true });
    fs.mkdirSync(path.join(dir, "assets", "content", "Places"), { recursive: true });
    fs.writeFileSync(
        path.join(dir, "assets", "content", "homepage.md"),
        "---\ntype: homepage\nshortcode: root\nname:\n  full: Book Package\n---\n\nFront.\n",
    );
    fs.writeFileSync(
        path.join(dir, "assets", "content", "Gear", "dagger.md"),
        "---\n" +
            "type: weapongear\n" +
            "shortcode: dagger\n" +
            "name:\n  full: Dagger\n" +
            "---\n\nA blade.\n\n" +
            "![[otherpkg-none-icon-anvil|An anvil]]\n",
    );
    fs.writeFileSync(
        path.join(dir, "assets", "content", "Places", "realm.md"),
        "---\n" +
            "type: map\n" +
            "subType: regionalmap\n" +
            "shortcode: realm\n" +
            "name:\n  full: Realm Map\n" +
            "data:\n" +
            "  fixup:\n" +
            "    - { path: '.levels[0].background.src', type: address, value: otherpkg-none-icon-anvil }\n" +
            "  scene:\n" +
            "    name: Realm Map\n" +
            "    levels:\n" +
            "      - { _id: level0000000000, background: { src: modules/realm/anvil.svg } }\n" +
            "---\n\nA map.\n",
    );
    fs.writeFileSync(
        path.join(dir, "book.yaml"),
        [
            "contents:",
            "  - sectionName: Gear",
            "    contents:",
            "      - filter: \"type = 'weapongear'\"",
            "  - sectionName: Places",
            "    contents:",
            "      - filter: \"type = 'map'\"",
        ].join("\n") + "\n",
    );
    // A real, valid configuration on disk: resolving the content tree's
    // addresses falls through, elsewhere in the engine, to a configuration
    // discovered from the working directory — this is what that discovery
    // reads.
    fs.writeFileSync(
        path.join(dir, "package-build.config.yaml"),
        [
            "contentPackage: sohl",
            "packageKind: modules",
            "compatibility:",
            '    minimum: "14.359"',
            '    verified: "14.359"',
            "stats:",
            "    lastModifiedBy: sohlbuilder00000",
            "packs:",
            "    - name: items",
            "      type: Item",
            "pdf:",
            "    unprinted: \"type = 'homepage'\"",
            "    books:",
            "        - id: core",
            "          title: The Test Volume",
            "          document: book.yaml",
            "    fonts:",
            "        serif: Libertinus Serif",
        ].join("\n") + "\n",
    );
    return dir;
}

/**
 * The resolved configuration `buildPdf` compiles against, with `otherpkg`
 * declared as a dependency.
 */
function resolveFixtureConfig(dir, { books } = {}) {
    const base = configFromData(
        {
            contentPackage: "sohl",
            packageKind: "modules",
            compatibility: { minimum: "14.359", verified: "14.359" },
            stats: { lastModifiedBy: "sohlbuilder00000" },
            packs: [{ name: "items", type: "Item" }],
            pdf: {
                unprinted: "type = 'homepage'",
                books: books ?? [{ id: "core", title: "The Test Volume", document: "book.yaml" }],
                fonts: { serif: "Libertinus Serif" },
            },
        },
        path.join(dir, "package-build.config.yaml"),
    );
    return {
        ...base,
        relationships: {
            requires: [{ id: "otherpkg", contentPackage: "otherpkg" }],
        },
    };
}

/** Fetch `otherpkg`'s content index into the fixture's cache. */
function cacheDependency(config) {
    const metaDir = path.join(config.paths.metadataCache, "otherpkg@1.0.0");
    fs.mkdirSync(metaDir, { recursive: true });
    fs.writeFileSync(
        path.join(metaDir, "index.jsonl"),
        `${JSON.stringify({
            package: "otherpkg",
            type: "icon",
            shortcode: "anvil",
            address: { canonical: "otherpkg-none-icon-anvil" },
            asset: { path: "icons/anvil.svg" },
        })}\n`,
    );
    fs.writeFileSync(
        path.join(metaDir, ".complete"),
        JSON.stringify({ file: "index.jsonl", sha256: null }),
    );
}

describe("buildPdf image findings", () => {
    const dirs: string[] = [];
    const savedConfigEnv = process.env.PACKAGE_BUILD_CONFIG;

    afterEach(() => {
        for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
        if (savedConfigEnv === undefined) delete process.env.PACKAGE_BUILD_CONFIG;
        else process.env.PACKAGE_BUILD_CONFIG = savedConfigEnv;
    });

    it("writes public population estimates into book source without hidden actual counts", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir);
        cacheDependency(config);
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Places", "vale.md"),
            [
                "---",
                "type: place",
                "subType: region",
                "shortcode: vale",
                "name: {full: The Vale}",
                "data:",
                "  population: {actual: 2300, apparent: 800}",
                "---",
                "",
                "Actual: {{data.population.actual}}; apparent: {{data.population.apparent}}.",
                "",
                "```sql",
                "SELECT data.population.actual AS Actual, data.population.apparent AS Apparent FROM notes WHERE shortcode = 'vale'",
                "```",
                "",
            ].join("\n"),
        );
        fs.writeFileSync(
            path.join(dir, "book.yaml"),
            `contents:\n  - sectionName: Places\n    contents:\n      - filter: "type = 'place'"\n`,
        );
        const result = await buildPdf({ config, compile: false });
        expect(
            result.built,
            JSON.stringify({
                reason: "reason" in result ? result.reason : undefined,
                findings: result.findings,
            }),
        ).toBe(true);
        expect(result.books).toHaveLength(1);
        expect(result.books[0].pdf).toBeNull();
        const source = fs.readFileSync(result.books[0].typ, "utf8");
        expect(source).toContain("800");
        expect(source).not.toMatch(/2300|2,300/);
    });

    it("uses GM population values for companion expressions, tables and infoboxes", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir, {
            books: [
                { id: "core", title: "The Test Volume", document: "book.yaml", gmCompanion: true },
            ],
        });
        cacheDependency(config);
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Places", "public.md"),
            "---\ntype: place\nsubType: region\nshortcode: public\nname: {full: Public Place}\n---\n\nPublic prose.\n",
        );
        fs.writeFileSync(
            path.join(dir, "assets", "content", "Places", "hidden.md"),
            [
                "---",
                "type: place",
                "subType: region",
                "shortcode: hidden",
                "name: {full: Hidden Place}",
                "tags: [gm]",
                "data:",
                "  population: {actual: 2300, apparent: 800}",
                "---",
                "",
                "Actual: {{data.population.actual}}.",
                "",
                "```sql",
                "SELECT data.population.actual AS Actual FROM notes WHERE shortcode = 'hidden'",
                "```",
                "",
            ].join("\n"),
        );
        fs.writeFileSync(
            path.join(dir, "book.yaml"),
            `contents:\n  - sectionName: Places\n    contents:\n      - filter: "type = 'place'"\n`,
        );
        const result = await buildPdf({ config, compile: false });
        expect(result.findings.filter((finding) => finding.severity === "error")).toEqual([]);
        const gm = result.books.find((book) => book.id === "core_gm");
        expect(gm).toBeDefined();
        const source = fs.readFileSync(gm.typ, "utf8");
        expect(source.match(/2300|2,300/g)?.length).toBeGreaterThanOrEqual(2);
    });

    it("keeps a foreign GM event summary out of the player book", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir, {
            books: [
                { id: "core", title: "The Test Volume", document: "book.yaml", gmCompanion: true },
            ],
        });
        cacheDependency(config);
        const metadata = path.join(config.paths.metadataCache, "otherpkg@1.0.0", "index.jsonl");
        fs.appendFileSync(
            metadata,
            `${JSON.stringify({
                package: "otherpkg",
                type: "place",
                shortcode: "hidden",
                name: { full: "Hidden Place" },
                address: { canonical: "otherpkg-note-place-hidden", slug: "place-hidden" },
                tags: ["gm"],
                anchors: [{ slug: "origin", kind: "event" }],
                data: {
                    events: [
                        {
                            id: "origin",
                            when: 100,
                            kind: "creation",
                            summary: "The foreign secret is the crown.",
                        },
                    ],
                },
            })}\n`,
        );
        const places = path.join(dir, "assets", "content", "Places");
        fs.writeFileSync(
            path.join(places, "public.md"),
            '---\ntype: place\nsubType: region\nshortcode: public\nname: {full: Public Place}\n---\n\n{{ref "otherpkg-note-place-hidden#origin" field="summary"}}\n',
        );
        fs.writeFileSync(
            path.join(places, "gm.md"),
            '---\ntype: place\nsubType: region\nshortcode: gm\nname: {full: GM Place}\ntags: [gm]\n---\n\n{{ref "otherpkg-note-place-hidden#origin" field="summary"}}\n',
        );
        fs.writeFileSync(
            path.join(dir, "book.yaml"),
            `contents:\n  - sectionName: Places\n    contents:\n      - filter: "type = 'place'"\n`,
        );
        const result = await buildPdf({ config, compile: false });
        const main = result.books.find((book) => book.id === "core");
        expect(main?.typ).toBeTruthy();
        expect(fs.existsSync(main.typ)).toBe(true);
        expect(fs.readFileSync(main.typ, "utf8")).not.toContain("The foreign secret is the crown");
        expect(JSON.stringify(result.findings)).not.toContain("The foreign secret is the crown");
        const gm = result.books.find((book) => book.id === "core_gm");
        expect(gm?.typ).toBeTruthy();
        expect(fs.readFileSync(gm.typ, "utf8")).toContain("The foreign secret is the crown");
    });

    it("resolves generated section links across book audiences without exposing their bodies", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir, {
            books: [
                { id: "core", title: "The Test Volume", document: "book.yaml", gmCompanion: true },
            ],
        });
        cacheDependency(config);
        const places = path.join(dir, "assets", "content", "Places");
        fs.writeFileSync(
            path.join(places, "vale.md"),
            "---\ntype: place\nsubType: region\nshortcode: vale\nname: {full: The Vale}\n---\n\nA region.\n",
        );
        const polity = (shortcode: string, gm: boolean) =>
            [
                "---",
                "type: affiliation",
                "subType: polity",
                `shortcode: ${shortcode}`,
                `name: {full: ${gm ? "Hidden Crown" : "Open Crown"}}`,
                ...(gm ? ["tags: [gm]"] : []),
                "data:",
                "  territorial_population: {actual: 100}",
                "  settlements:",
                `    - settlement: ${gm ? "Hidden Farm" : "Open Farm"}`,
                `      polity: affiliation-${shortcode}`,
                "      location: place-vale",
                "      type: homestead",
                `      holder: ${gm ? "Hidden Crown" : "Open Crown"}`,
                "      population: {actual: 100}",
                "      market: subsistence",
                "      notes: A farm.",
                "---",
                "",
                gm ?
                    "Secret body. See [[affiliation-open#settlements|public settlements]]."
                :   "Public body. See [[affiliation-hidden#settlements|private settlements]].",
                "",
            ].join("\n");
        const open = path.join(places, "open.md");
        fs.writeFileSync(open, polity("open", false));
        fs.writeFileSync(path.join(places, "hidden.md"), polity("hidden", true));
        fs.writeFileSync(
            path.join(dir, "book.yaml"),
            `contents:\n  - sectionName: Realms\n    contents:\n      - filter: "type IN ('place', 'affiliation')"\n`,
        );
        const result = await buildPdf({ config, compile: false });
        expect(result.findings.filter((finding) => finding.severity === "error")).toEqual([]);
        const main = fs.readFileSync(result.books.find((book) => book.id === "core").typ, "utf8");
        const gm = fs.readFileSync(result.books.find((book) => book.id === "core_gm").typ, "utf8");
        expect(main).toContain("private settlements");
        expect(main).toContain("Open Farm");
        expect(main).not.toContain("Secret body");
        expect(main).not.toContain("Hidden Farm");
        expect(main).not.toContain('#link("https://www.heroiclands.org/sohl/affiliation-hidden/');
        expect(gm).toContain("public settlements");
        expect(gm).toContain("Hidden Farm");
        expect(gm).toContain("Secret body");
        expect(gm).not.toContain("Public body");
        expect(gm).not.toContain('#link("https://www.heroiclands.org/sohl/affiliation-open/');

        const measuredBase = resolveFixtureConfig(dir, {
            books: [
                {
                    id: "first",
                    title: "First",
                    contents: [{ sectionName: "Places", contents: [{ filter: "type = 'place'" }] }],
                },
                {
                    id: "second",
                    title: "Second",
                    gmCompanion: true,
                    contents: [
                        { sectionName: "Realms", contents: [{ filter: "type = 'affiliation'" }] },
                    ],
                },
            ],
        });
        const measuredConfig = {
            ...measuredBase,
            pdf: { ...measuredBase.pdf, binary: path.join(dir, "fake-typst") },
        };
        fs.writeFileSync(
            path.join(places, "hidden.md"),
            polity("hidden", true).replace(
                "Secret body.",
                "[[weapongear-missing|unrelated defect]]",
            ),
        );
        const compiler = path.join(dir, "fake-typst");
        fs.writeFileSync(compiler, '#!/bin/sh\nfor last do :; done\n: > "$last"\n', {
            mode: 0o755,
        });
        const measured = await buildPdf({
            config: measuredConfig,
            book: "first",
            compile: true,
            readPages: () => ({ ok: true, pages: new Map() }),
        });
        expect(measured.findings.filter((finding) => finding.severity === "error")).toEqual([]);
        const measuredSibling = fs.readFileSync(
            path.join(dir, "build", "dist", "sohl-second.typ"),
            "utf8",
        );
        expect(measuredSibling).toContain("private settlements");
        expect(measuredSibling).not.toContain("unresolved link");
        expect(measuredSibling).not.toContain("unrelated defect");

        fs.writeFileSync(
            open,
            polity("open", false).replace(
                "affiliation-hidden#settlements|private",
                "affiliation-hidden#missing|private",
            ),
        );
        const invalid = await buildPdf({ config, compile: false });
        expect(
            invalid.findings.some(
                (finding) =>
                    finding.severity === "warning" &&
                    finding.message.includes('no section "#missing"'),
            ),
        ).toBe(true);
    });

    it("declines a foreign address, in a body image and a map background", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir);
        cacheDependency(config);

        const result = await buildPdf({ config, compile: false });

        expect(result.findings).toEqual([
            expect.objectContaining({
                severity: "warning",
                message: expect.stringContaining("names a file this package does not ship"),
            }),
            expect.objectContaining({
                severity: "warning",
                message: expect.stringContaining(
                    'the map background "otherpkg-none-icon-anvil" cannot be resolved',
                ),
            }),
        ]);
    });

    it("locates the missing-image warning at the picture's line and column in the note", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir);
        cacheDependency(config);
        const note = path.join(dir, "assets", "content", "Gear", "dagger.md");
        const lines = [
            "---",
            "type: weapongear",
            "shortcode: dagger",
            "name:",
            "  full: Dagger",
            "---",
            "",
            "A blade.",
            "",
            "![One](https://cdn.example.org/images/one.webp) and ![Again](https://cdn.example.org/images/one.webp)",
            "",
            "Text  ![Two](https://cdn.example.org/images/two.webp)",
            "",
        ];
        fs.writeFileSync(note, lines.join("\n"));

        const result = await buildPdf({ config, compile: false });

        const missing = result.findings.filter((f) =>
            f.message.includes("names a file this package does not ship"),
        );
        // A repeated address is reported once, at its first occurrence.
        expect(missing.map((f) => [f.line, f.column, f.message.split("`")[1]])).toEqual([
            [10, lines[9].indexOf("https://") + 1, "https://cdn.example.org/images/one.webp"],
            [12, lines[11].indexOf("https://") + 1, "https://cdn.example.org/images/two.webp"],
        ]);
    });

    it("locates the map-background warning at the fixup key that supplied the value", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir);
        cacheDependency(config);

        const result = await buildPdf({ config, compile: false });

        const note = path.join(dir, "assets", "content", "Places", "realm.md");
        const lines = fs.readFileSync(note, "utf8").split("\n");
        const at = lines.findIndex((l) => l.includes("value: otherpkg-none-icon-anvil"));
        const found = result.findings.filter((f) => f.message.includes("map background"));
        expect(found.map((f) => [f.file, f.line, f.column])).toEqual([
            [note, at + 1, lines[at].indexOf("otherpkg-none-icon-anvil") + 1],
        ]);
    });

    it("locates a banner finding at the `banner:` key of the section that declared it", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir);
        cacheDependency(config);
        const book = [
            "contents:",
            "  - sectionName: Gear",
            "    page:",
            "      banner: ../outside.webp",
            "    contents:",
            "      - filter: \"type = 'weapongear'\"",
            "      - sectionName: Blades",
            "        contents:",
            "          - filter: \"type = 'weapongear'\"",
            "  - sectionName: Places",
            "    contents:",
            "      - filter: \"type = 'map'\"",
        ];
        fs.writeFileSync(path.join(dir, "book.yaml"), book.join("\n") + "\n");

        const result = await buildPdf({ config, compile: false });

        // One finding for the declared value, at the key that wrote it, though
        // the nested section inherits it.
        const found = result.findings.filter((f) => f.message.includes("is outside this package"));
        expect(found.map((f) => [f.file, f.line, f.column])).toEqual([
            [path.join(dir, "book.yaml"), 4, book[3].indexOf("banner") + 1],
        ]);
    });

    it("locates a banner finding in the tree file of the book whose section declared it", async () => {
        const dir = makeFixture();
        dirs.push(dir);
        process.env.PACKAGE_BUILD_CONFIG = path.join(dir, "package-build.config.yaml");
        const config = resolveFixtureConfig(dir, {
            books: [
                { id: "core", title: "The Test Volume", document: "book.yaml" },
                { id: "second", title: "The Second Volume", document: "second.yaml" },
            ],
        });
        cacheDependency(config);
        const plain = ["contents:", "  - sectionName: Gear", "    contents:"];
        const second = [
            "# a leading comment",
            "contents:",
            "  - sectionName: Gear",
            "    page:",
            "      banner: ../outside.webp",
            "    contents:",
            "      - filter: \"type = 'weapongear'\"",
        ];
        fs.writeFileSync(
            path.join(dir, "book.yaml"),
            [...plain, "      - filter: \"type = 'weapongear'\""].join("\n") + "\n",
        );
        fs.writeFileSync(path.join(dir, "second.yaml"), second.join("\n") + "\n");

        const result = await buildPdf({ config, compile: false });

        const found = result.findings.filter((f) => f.message.includes("is outside this package"));
        expect(found.map((f) => [f.file, f.line, f.column])).toEqual([
            [path.join(dir, "second.yaml"), 5, second[4].indexOf("banner") + 1],
        ]);
    });
});
