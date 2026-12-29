// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { compileTestsEnabled } from "./helpers/compile-tests.js";

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import sharp from "sharp";

import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";
import { BOOK_ROLE_SLOTS, PDF_PAGE, pdfTextWidth } from "../engine/pdf-images.mjs";
import { writeProvenance, readJpegProvenance } from "../engine/art-provenance.mjs";

/** Inches as Typst writes them, to the precision the renderer emits. */
const typstIn = (inches: number) => `${Math.round(inches * 1000) / 1000}in`;
const ROOT = path.resolve(__dirname, "..");

/** Whether compiler-dependent cases are enabled and Typst is available. */
const HAS_TYPST = compileTestsEnabled();

let root = "";

/**
 * A repository with a small content tree and a document tree over it.
 *
 * @param mode - Whether the tree contains only a homepage or also content pages.
 * @param withPdf - Whether a `pdf:` block is configured.
 * @param withTree - Whether the content tree exists at all.
 */
function makeRepo(mode: "homepage" | "content", withPdf = true, withTree = true): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-book-"));
    fs.writeFileSync(
        path.join(dir, "package.json"),
        JSON.stringify({
            name: "bookpkg",
            version: "2.0.0",
            // The address the book resolves every page link against, and the one
            // the site reads its `baseURL` from. A package publishing either
            // declares it, so a fixture without one is not a package.
            homepage: "https://www.heroiclands.org/sohl/",
        }),
    );

    if (withTree) {
        const content = path.join(dir, "assets", "content", "Gear");
        fs.mkdirSync(content, { recursive: true });
        const note = (file: string, fm: string, body: string) =>
            fs.writeFileSync(path.join(content, file), `---\n${fm}\n---\n\n${body}\n`);
        if (mode === "content") {
            note(
                "dagger.md",
                "type: weapongear\nshortcode: dagger\nname:\n  full: Dagger\ndata:\n  seeAlso:\n    - { address: weapongear-sword, gloss: A longer blade }\n    - { address: weapongear-shield }\n    - { address: thalorna-note-lore-routes, gloss: Beyond the bay }",
                [
                    "## Description {#description}",
                    "",
                    "A short blade of Saṃgha. See [[weapongear-sword|the sword]].",
                    "",
                    "| Attribute | Value |",
                    "| --------- | ----: |",
                    "| Weight    |     1 |",
                ].join("\n"),
            );
            note(
                "sword.md",
                "type: weapongear\nshortcode: sword\nname:\n  full: Sword",
                "A blade.",
            );
            // A body opening with an H1 repeating the note's own title is the
            // repeated title case: the entry heading already carries the name, so
            // the body's H1 must stay unbookmarked or the sidebar shows "Shield"
            // twice for one page.
            note(
                "shield.md",
                "type: weapongear\nshortcode: shield\nname:\n  full: Shield",
                ["# Shield", "", "A round shield."].join("\n"),
            );
        }
        fs.writeFileSync(
            path.join(dir, "assets", "content", "homepage.md"),
            "---\ntype: homepage\nshortcode: root\nname:\n  full: Book Package\n---\n\nFront.\n",
        );
    }

    // Every picture a case adds is covered by a record at its root, as every
    // asset must be.
    for (const root of ["icons", "images"]) {
        fs.mkdirSync(path.join(dir, "assets", root), { recursive: true });
        fs.writeFileSync(
            path.join(dir, "assets", root, "provenance.yaml"),
            "attribution: Tom Rodriguez\nlicense: CC-BY-SA-4.0\nai: false\nsubject: graphic\n",
        );
    }

    fs.writeFileSync(
        path.join(dir, "book.yaml"),
        [
            "contents:",
            "  - sectionName: Gear",
            "    contents:",
            "      - filter: \"type = 'weapongear'\"",
        ].join("\n") + "\n",
    );

    fs.mkdirSync(path.join(dir, "build/cache/metadata/thalorna@1.0.0"), { recursive: true });
    fs.writeFileSync(
        path.join(dir, "build/cache/metadata/thalorna@1.0.0/.complete"),
        JSON.stringify({ file: "thalorna-metadata.jsonl", sha256: null }),
    );
    fs.writeFileSync(
        path.join(dir, "build/cache/metadata/thalorna@1.0.0/thalorna-metadata.jsonl"),
        JSON.stringify({
            package: "thalorna",
            type: "lore",
            shortcode: "routes",
            name: { full: "Sea Routes" },
            address: { slug: "lore-routes", canonical: "thalorna-note-lore-routes" },
        }) + "\n",
    );
    const config = [
        "relationships:",
        "    requires:",
        "        - { id: thalorna, manifest: 'https://example.org/thalorna.json' }",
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
    ];
    if (withPdf) {
        config.push(
            "pdf:",
            "    unprinted: \"type = 'homepage'\"",
            "    books:",
            "        - id: core",
            "          title: The Test Volume",
            "          document: book.yaml",
            "    fonts:",
            "        serif: Libertinus Serif",
        );
    }
    fs.writeFileSync(path.join(dir, "package-build.config.yaml"), config.join("\n") + "\n");
    return dir;
}

/** Run `package-build pdf` against a fixture repository. */
function build(dir: string, ...args: string[]) {
    const r = spawnSync(
        process.execPath,
        [path.join(ROOT, "bin", "package-build.mjs"), "pdf", ...args],
        {
            cwd: dir,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: path.join(dir, "package-build.config.yaml"),
            },
            encoding: "utf8",
        },
    );
    return { out: `${r.stdout ?? ""}${r.stderr ?? ""}`, stdout: r.stdout ?? "", status: r.status };
}

afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
});

it(
    "lists PDF assets as JSON when exceptions are configured",
    () => {
        const dir = makeRepo("content");
        try {
            fs.appendFileSync(
                path.join(dir, "package-build.config.yaml"),
                "\nexceptions:\n  - rule: content.page-break-placement\n    address: weapongear-dagger\n    reason: Known\n",
            );
            const result = build(dir, "--list-assets");
            expect(result.status, result.out).toBe(0);
            expect(JSON.parse(result.stdout)).toEqual([
                {
                    id: "core",
                    title: "The Test Volume",
                    file: path.join("build", "dist", "sohl-core.pdf"),
                },
            ]);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "filters a PDF page-break exception only on its authored note",
    () => {
        const dir = makeRepo("content");
        try {
            for (const name of ["dagger", "sword"])
                fs.appendFileSync(
                    path.join(dir, "assets/content/Gear", `${name}.md`),
                    "\nText.\n--- {.page-break}\n",
                );
            fs.appendFileSync(
                path.join(dir, "package-build.config.yaml"),
                "\nexceptions:\n  - rule: content.page-break-placement\n    address: weapongear-dagger\n    reason: Known\n",
            );
            const result = build(dir, "--no-compile");
            expect(result.status).not.toBe(0);
            const errors = result.out
                .split("\n")
                .filter((line) => line.includes("[content.page-break-placement]"));
            expect(errors).toHaveLength(1);
            expect(errors[0]).toContain("sword.md");
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "leaves a failed table out of the GM companion without treating missing stats as a crash",
    () => {
        const dir = makeRepo("content");
        try {
            const config = path.join(dir, "package-build.config.yaml");
            fs.writeFileSync(
                config,
                fs
                    .readFileSync(config, "utf8")
                    .replace(
                        "          document: book.yaml",
                        "          document: book.yaml\n          gmCompanion: true",
                    ),
            );
            fs.writeFileSync(
                path.join(dir, "assets/content/Gear/hidden.md"),
                "---\ntype: weapongear\nshortcode: hidden\nname: { full: Hidden }\ntags: [gm]\n---\n\n```sql\nSELECT FROM\n```\n",
            );
            const result = build(dir, "--no-compile");
            // A query the database refuses is a warning, and the table is left out.
            expect(result.status, result.out).toBe(0);
            expect(result.out).toMatch(
                /hidden\.md:\d+:\d+: warning: .*\[table\.sql-query-failed\]/,
            );
            expect(result.out).not.toContain("[content.table-incomplete]");
            expect(result.out).not.toContain("core_gm: book was not written");
            expect(result.out).not.toContain("Cannot read properties of null");
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "refuses private master output directories and descendant symlinks before writing",
    async () => {
        const dir = makeRepo("content");
        try {
            const privateRoot = path.join(dir, "private-masters");
            fs.mkdirSync(privateRoot);
            const original = writeProvenance(
                await sharp({ create: { width: 10, height: 10, channels: 3, background: "white" } })
                    .png()
                    .toBuffer(),
                {
                    address: "sohl-none-image-picture",
                    subject: "graphic",
                    creator: ["Artist"],
                    rights: "Rights",
                    digitalSourceType: "digitalCreation",
                },
            ).bytes;
            const master = path.join(privateRoot, "picture.png");
            fs.writeFileSync(master, original);
            fs.appendFileSync(
                path.join(dir, "package-build.config.yaml"),
                "art:\n    masterRoots: [private-masters]\n",
            );
            const overlap = build(dir, "--no-compile", "--out", "private-masters");
            expect(overlap.status, overlap.out).not.toBe(0);
            expect(overlap.out).toContain("overlaps output");
            expect(fs.readdirSync(privateRoot)).toEqual(["picture.png"]);
            const cacheParent = path.join(dir, "build", ".cache");
            fs.mkdirSync(cacheParent, { recursive: true });
            fs.symlinkSync(privateRoot, path.join(cacheParent, "art"));
            const cacheOverlap = build(dir, "--no-compile", "--out", "exports");
            expect(cacheOverlap.status, cacheOverlap.out).toBe(0);
            expect(fs.readFileSync(master)).toEqual(original);
            fs.unlinkSync(path.join(cacheParent, "art"));
            const output = path.join(dir, "build/dist");
            fs.mkdirSync(output, { recursive: true });
            fs.symlinkSync(master, path.join(output, "sohl-core.typ"));
            const linked = build(dir, "--no-compile");
            expect(linked.status, linked.out).not.toBe(0);
            expect(linked.out).toContain("overlaps output");
            expect(fs.readFileSync(master)).toEqual(original);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    subprocessTimeout(3),
);

it(
    "stages book images from the addressed master without a public derivative",
    async () => {
        const dir = makeRepo("content");
        try {
            const masters = path.join(dir, "private-masters");
            fs.mkdirSync(masters);
            const png = await sharp({
                create: { width: 600, height: 400, channels: 3, background: "#ff0000" },
            })
                .png()
                .toBuffer();
            const source = writeProvenance(png, {
                address: "sohl-none-image-portrait",
                subject: "graphic",
                creator: ["Artist"],
                rights: "Rights",
                ai: true,
                nonAiAlternative: "sohl-none-image-drawing",
            }).bytes;
            fs.writeFileSync(path.join(masters, "unrelated.png"), source);
            fs.writeFileSync(
                path.join(masters, "drawing.png"),
                writeProvenance(png, {
                    address: "sohl-none-image-drawing",
                    subject: "graphic",
                    creator: ["Artist"],
                    rights: "Rights",
                    license: "CC0-1.0",
                    digitalSourceType: "digitalCreation",
                }).bytes,
            );
            fs.appendFileSync(
                path.join(dir, "package-build.config.yaml"),
                "art:\n    masterRoots: [private-masters]\n",
            );
            const configFile = path.join(dir, "package-build.config.yaml");
            fs.writeFileSync(
                configFile,
                fs
                    .readFileSync(configFile, "utf8")
                    .replace(
                        "          document: book.yaml",
                        "          document: book.yaml\n          coverImage: assets/images/portrait.jpg",
                    ),
            );
            const treeFile = path.join(dir, "book.yaml");
            fs.writeFileSync(
                treeFile,
                fs
                    .readFileSync(treeFile, "utf8")
                    .replace(
                        "    contents:",
                        "    page:\n      banner: assets/images/portrait.jpg\n    contents:",
                    ),
            );
            fs.appendFileSync(
                path.join(dir, "assets/content/Gear/dagger.md"),
                "\n![Portrait](images/portrait.jpg){size=medium}\n",
            );
            const built = build(dir, "--no-compile");
            expect(built.status, built.out).toBe(0);
            const dist = path.join(dir, "build/dist");
            const typ = fs.readFileSync(path.join(dist, "sohl-core.typ"), "utf8");
            expect(typ.includes("assets/images/portrait.jpg"), built.out).toBe(true);
            expect(typ).toContain("cover/portrait.jpg");
            expect(typ).toContain("plates/assets/images/portrait.jpg");
            const jpeg = fs.readFileSync(path.join(dist, "sohl-core/assets/images/portrait.jpg"));
            expect(readJpegProvenance(jpeg).record.derivedFrom).toBe("sohl-none-image-portrait");
            expect((await sharp(jpeg).metadata()).width).toBe(Math.round((3.2 / 2.54) * 150));
            expect(fs.existsSync(path.join(dir, "build/art/images/portrait.jpg"))).toBe(false);
            const printed = build(dir, "--no-compile", "--edition", "print");
            expect(printed.status, printed.out).toBe(0);
            expect(fs.readFileSync(path.join(dist, "sohl-core-print.typ"), "utf8")).toContain(
                "sohl-core-print/assets/images/portrait.jpg",
            );
            expect(
                (
                    await sharp(
                        path.join(dist, "sohl-core-print/assets/images/portrait.jpg"),
                    ).metadata()
                ).width,
            ).toBe(Math.round((3.2 / 2.54) * 300));
            expect(build(dir, "--list-assets", "--edition", "print").out).toContain(
                "sohl-core-print.pdf",
            );
            expect(build(dir, "--no-compile", "--edition", "invalid").status).not.toBe(0);
            expect(fs.readFileSync(path.join(masters, "unrelated.png"))).toEqual(source);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    subprocessTimeout(4),
);

it.skipIf(!HAS_TYPST)(
    "reduces a book's embedded raster image while keeping authored art",
    async () => {
        const dir = makeRepo("content");
        const oldTmp = process.env.TMPDIR;
        try {
            const imageDir = path.join(dir, "assets", "images");
            fs.mkdirSync(imageDir, { recursive: true });
            const image = path.join(imageDir, "portrait.webp");
            const source = await sharp(randomBytes(900 * 600 * 3), {
                raw: { width: 900, height: 600, channels: 3 },
            })
                .webp({ quality: 95 })
                .toBuffer();
            fs.writeFileSync(image, source);
            fs.appendFileSync(
                path.join(dir, "assets/content/Gear/dagger.md"),
                "\n![Portrait](images/portrait.webp){size=medium}\n",
            );

            const dist = path.join(dir, "build", "dist");
            const preserved = path.join(dist, "sohl-core", "keep.txt");
            fs.mkdirSync(path.dirname(preserved), { recursive: true });
            fs.writeFileSync(preserved, "keep");
            const scratch = path.join(dir, "scratch");
            fs.mkdirSync(scratch);
            process.env.TMPDIR = scratch;
            const built = build(dir);
            expect(built.status, built.out).toBe(0);
            expect(
                fs.readdirSync(scratch).filter((name) => name.startsWith("content-pdf-")),
            ).toEqual([]);
            expect(fs.readFileSync(preserved, "utf8")).toBe("keep");
            const fakeBin = path.join(dir, "fake-bin");
            fs.mkdirSync(fakeBin);
            const fakeTypst = path.join(fakeBin, "typst");
            const receipt = path.join(dir, "typst-args.txt");
            fs.writeFileSync(
                fakeTypst,
                '#!/bin/sh\nprintf "%s\\n" "$@" > "$SCENARIO_PDF_RECEIPT"\nexit 1\n',
                { mode: 0o755 },
            );
            const oldPath = process.env.PATH;
            const oldReceipt = process.env.SCENARIO_PDF_RECEIPT;
            process.env.SCENARIO_PDF_RECEIPT = receipt;
            try {
                process.env.PATH = `${fakeBin}${path.delimiter}${oldPath ?? ""}`;
                const failed = build(dir);
                expect(failed.status).not.toBe(0);
                expect(failed.out).toContain("build/dist/sohl-core.typ: error:");
                expect(failed.out).not.toContain(path.join(scratch, "content-pdf-"));
                expect(fs.readFileSync(receipt, "utf8")).toContain(
                    path.join(scratch, "content-pdf-"),
                );
                expect(
                    fs.readdirSync(scratch).filter((name) => name.startsWith("content-pdf-")),
                ).toEqual([]);
                expect(fs.readFileSync(preserved, "utf8")).toBe("keep");
                expect(
                    fs.existsSync(path.join(dist, "sohl-core/assets/images/portrait.webp")),
                ).toBe(false);
            } finally {
                process.env.PATH = oldPath;
                if (oldReceipt === undefined) delete process.env.SCENARIO_PDF_RECEIPT;
                else process.env.SCENARIO_PDF_RECEIPT = oldReceipt;
            }
            const pdf = path.join(
                dist,
                fs.readdirSync(dist).find((file) => file.endsWith(".pdf"))!,
            );
            expect(fs.statSync(pdf).size).toBeGreaterThan(0);
            expect(fs.existsSync(path.join(dist, "sohl-core/assets/images/portrait.webp"))).toBe(
                false,
            );
            expect(fs.existsSync(path.join(dir, "build/.cache/art"))).toBe(false);
            expect(fs.readFileSync(image).equals(source)).toBe(true);
            expect(built.out).toContain("book image assets/images/portrait.webp");
        } finally {
            if (oldTmp === undefined) delete process.env.TMPDIR;
            else process.env.TMPDIR = oldTmp;
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

describe("book publication follows the authored tree", () => {
    it(
        "builds no book from a homepage-only tree, and says why",
        () => {
            const dir = makeRepo("homepage");
            const { out, status } = build(dir);

            expect(out).toMatch(/contains only a homepage/);
            expect(out).not.toMatch(/Book:/);
            // A homepage-only tree is a successful build with no book.
            expect(status).toBe(0);
            fs.rmSync(dir, { recursive: true, force: true });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "writes no file for a homepage-only tree",
        () => {
            const dir = makeRepo("homepage");
            build(dir);

            expect(fs.existsSync(path.join(dir, "build", "dist"))).toBe(false);
            fs.rmSync(dir, { recursive: true, force: true });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "builds a book from a tree with content pages",
        () => {
            const dir = makeRepo("content");
            const { out } = build(dir, "--no-compile");

            expect(out).toMatch(/Typst source:/);
            fs.rmSync(dir, { recursive: true, force: true });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

it(
    "renders draft and unresolved links as book text",
    () => {
        const dir = makeRepo("content");
        try {
            const shield = path.join(dir, "assets/content/Gear/shield.md");
            fs.writeFileSync(
                shield,
                fs
                    .readFileSync(shield, "utf8")
                    .replace("  full: Shield\n---", "  full: Shield\ntags: [draft]\n---"),
            );
            const dagger = path.join(dir, "assets/content/Gear/dagger.md");
            fs.appendFileSync(
                dagger,
                "A [[weapongear-shield|Shield]] rests beside [[weapongear-missing|missing gear]].\n",
            );

            const built = build(dir, "--no-compile");
            expect(built.out).toMatch(/Typst source:/);
            const sourceFile = fs
                .readdirSync(path.join(dir, "build/dist"))
                .find((file) => file.endsWith(".typ"))!;
            const source = fs.readFileSync(path.join(dir, "build/dist", sourceFile), "utf8");
            expect(source).toContain("Shield");
            expect(source).toContain("draft");
            expect(source).toContain("missing gear (unresolved link)");
            expect(source).not.toContain("sohl-draft-link");
            expect(source).not.toContain("sohl-unresolved-link");
            // A warning, as the same address is from the pack build and the site
            // build. The source is written, the compiler runs, and the run
            // succeeds.
            expect(built.status, built.out).toBe(0);
            expect(built.out).toMatch(
                /dagger\.md:\d+:\d+: warning: address \[\[weapongear-missing\]\] resolves to no note/,
            );
            // A draft link is not a defect: the note exists and renders marked.
            expect(built.out).not.toMatch(/weapongear-shield.*error/);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "keeps an HTML comment in a front-matter file off the typeset page",
    () => {
        const dir = makeRepo("content");
        try {
            // The pair a verbatim legal notice needs: the notice carries bare URLs
            // that MD034 would otherwise reject and that may not be rewritten as
            // links, so the rule is suppressed rather than the wording changed.
            fs.writeFileSync(
                path.join(dir, "book-front.md"),
                [
                    "<!-- markdownlint-disable MD034 -->",
                    "",
                    "This is unofficial fan material (https://example.com/).",
                    "",
                    "<!-- markdownlint-enable MD034 -->",
                ].join("\n") + "\n",
            );
            const configPath = path.join(dir, "package-build.config.yaml");
            fs.writeFileSync(
                configPath,
                fs
                    .readFileSync(configPath, "utf8")
                    .replace(
                        "          document: book.yaml\n",
                        "          document: book.yaml\n          front:\n              - book-front.md\n",
                    ),
            );

            const built = build(dir, "--no-compile");
            expect(built.status, built.out).toBe(0);
            const dist = path.join(dir, "build/dist");
            const source = fs.readFileSync(
                path.join(
                    dist,
                    fs.readdirSync(dist).find((file) => file.endsWith(".typ"))!,
                ),
                "utf8",
            );
            expect(source).toContain("This is unofficial fan material");
            expect(source).not.toContain("markdownlint");
            expect(source).not.toContain("<!--");
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "sets every page link in the book as an address a reader can follow",
    () => {
        const dir = makeRepo("content");
        try {
            // One entry printed, so the dagger's link to the sword addresses a page
            // the reader does not have in their hand — which is the case that is set
            // as a URL rather than as a cross-reference.
            fs.writeFileSync(
                path.join(dir, "book.yaml"),
                [
                    "contents:",
                    "  - sectionName: Gear",
                    "    contents:",
                    "      - filter: \"shortcode = 'dagger'\"",
                ].join("\n") + "\n",
            );

            const built = build(dir, "--no-compile");
            expect(built.status, built.out).toBe(0);
            const dist = path.join(dir, "build/dist");
            const source = fs.readFileSync(
                path.join(
                    dist,
                    fs.readdirSync(dist).find((file) => file.endsWith(".typ"))!,
                ),
                "utf8",
            );
            expect(source).toContain('#link("https://www.heroiclands.org/sohl/weapongear-sword/")');
            // Not one link in the book is a path: a PDF viewer has no document to
            // resolve one against.
            expect(source).not.toMatch(/#link\("\//);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "places infoboxes after authored content and before the next entry",
    () => {
        const dir = makeRepo("content");
        try {
            const built = build(dir, "--no-compile");
            expect(built.status).toBe(0);
            const dist = path.join(dir, "build/dist");
            const source = fs.readFileSync(
                path.join(
                    dist,
                    fs.readdirSync(dist).find((file) => file.endsWith(".typ"))!,
                ),
                "utf8",
            );
            const prose = source.indexOf("A short blade");
            const panel = source.indexOf("#infobox-panel[", prose);
            const nextProse = source.indexOf("A round shield.");
            expect(prose).toBeGreaterThan(0);
            expect(panel).toBeGreaterThan(prose);
            expect(panel).toBeLessThan(nextProse);
            const entryStart = source.lastIndexOf("#entry", prose);
            expect(source.slice(entryStart, prose)).not.toContain("#infobox-panel[");
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

describe("--book-version", () => {
    // `--version` collides with yargs' own reserved top-level option, so the
    // CLI accepts the stamp under this name instead; this is what proves the
    // renamed flag still reaches `buildPdf` and lands in the emitted document.
    it(
        "stamps the file name and the title page",
        () => {
            const dir = makeRepo("content");
            const { out } = build(dir, "--no-compile", "--book-version", "3.1.4");

            const typMatch = out.match(/Typst source: (.+\.typ)/);
            expect(typMatch).not.toBeNull();
            const typPath = typMatch![1].trim();

            expect(path.basename(typPath)).toContain("3.1.4");
            const source = fs.readFileSync(typPath, "utf8");
            expect(source).toContain("3.1.4");
            fs.rmSync(dir, { recursive: true, force: true });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("a package with nothing to print", () => {
    it(
        "is a no-op when no `pdf:` block is configured",
        () => {
            const dir = makeRepo("content", false);
            const { out, status } = build(dir);

            expect(out).toMatch(/publishes no book/);
            expect(status).toBe(0);
            fs.rmSync(dir, { recursive: true, force: true });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "is a no-op when there is no content tree",
        () => {
            const dir = makeRepo("content", true, false);
            const { out, status } = build(dir);

            expect(out).toMatch(/no content tree/);
            expect(status).toBe(0);
            fs.rmSync(dir, { recursive: true, force: true });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("the emitted document", () => {
    let source = "";

    beforeAll(() => {
        root = makeRepo("content");
        build(root, "--no-compile");
        const dist = path.join(root, "build", "dist");
        const typ = fs.readdirSync(dist).find((f) => f.endsWith(".typ"))!;
        source = fs.readFileSync(path.join(dist, typ), "utf8");
    }, SUBPROCESS_TEST_TIMEOUT);

    it("appends ordered see-also links and glosses only to the note that states them", () => {
        expect(source.match(/\[See also\]/g)).toHaveLength(1);
        const section = source.slice(source.indexOf("[See also]"));
        expect(section).toContain("A longer blade");
        expect(section).toContain("Beyond the bay");
        expect(section).toContain("/thalorna/lore-routes/");
        expect(section.indexOf("weapongear-sword")).toBeLessThan(
            section.indexOf("weapongear-shield"),
        );
    });

    it("gives every section and entry its own heading, which is the bookmarks panel", () => {
        // Typst builds the PDF bookmark outline from every heading regardless of
        // `outlined`, so a heading per entry *is* the navigational interface a
        // 2,500-entry roster needs.
        expect(source).toContain(
            "#heading(level: 1, outlined: true, bookmarked: true)[Gear] <gear>",
        );
        expect(source).toContain(
            "#heading(level: 2, outlined: false, bookmarked: true)[Dagger] <weapongear-dagger>",
        );
        expect(source).toContain(
            "#heading(level: 2, outlined: false, bookmarked: true)[Sword] <weapongear-sword>",
        );
    });

    it("gives a note opening with an H1 repeating its title no duplicate on either surface", () => {
        // The entry heading already carries "Shield" as the bookmarked node;
        // the body's own `# Shield` must stay a plain link target so the
        // sidebar does not show the same page twice.
        expect(source).toContain(
            "#heading(level: 2, outlined: false, bookmarked: true)[Shield] <weapongear-shield>",
        );
        expect(source).toContain(
            "#heading(level: 2, outlined: false, bookmarked: false)[Shield] " +
                "<weapongear-shield--shield>",
        );
        const bookmarkedShield = source.match(/#heading\([^)]*bookmarked: true\)\[Shield\]/g);
        expect(bookmarkedShield).toHaveLength(1);
    });

    it("marks a note body's own heading as neither printed nor bookmarked", () => {
        // Description is a heading inside the dagger's body, not a section the
        // document tree declared and not the note's own leaf heading — it must
        // stay a real, labelled heading (a link target) without surfacing on
        // either the printed contents or the bookmarks panel.
        expect(source).toContain(
            "#heading(level: 3, outlined: false, bookmarked: false)[Description] " +
                "<weapongear-dagger--description>",
        );
    });

    it("opens on a table of contents with no depth limit", () => {
        expect(source).toContain("#outline(title: [Contents])");
        expect(source).not.toMatch(/#outline\([^)]*depth/);
    });

    it("orders entries by name rather than by the order notes were walked", () => {
        expect(source.indexOf("[Dagger]")).toBeLessThan(source.indexOf("[Sword]"));
    });

    it("resolves a wikilink between two notes of the book to an internal destination", () => {
        expect(source).toContain("#link(<weapongear-sword>)[the sword]");
        expect(source).not.toMatch(/#link\("[^"]*weapongear-sword/);
    });

    it("strips a heading's anchor markup and namespaces the label", () => {
        expect(source).toContain("<weapongear-dagger--description>");
        expect(source).not.toContain("{#description}");
    });

    it("keeps the table's header as a repeating header", () => {
        expect(source).toContain("table.header([Attribute], [Value])");
    });

    it("carries the corpus's diacritics through unescaped", () => {
        expect(source).toContain("Saṃgha");
    });
});

describe.runIf(HAS_TYPST)("the compiled PDF", () => {
    let pdf = Buffer.alloc(0);

    beforeAll(() => {
        const dir = makeRepo("content");
        build(dir);
        const dist = path.join(dir, "build", "dist");
        const file = fs.readdirSync(dist).find((f) => f.endsWith(".pdf"));
        if (file) pdf = fs.readFileSync(path.join(dist, file));
        fs.rmSync(dir, { recursive: true, force: true });
    }, 2 * SUBPROCESS_TEST_TIMEOUT);

    it("is produced at all", () => {
        expect(pdf.length).toBeGreaterThan(0);
        expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    });

    it("carries a bookmark outline", () => {
        // `/Outlines` is the PDF object a viewer's sidebar reads. Without it the
        // reader of a thousand-page roster has no way in.
        expect(pdf.toString("latin1")).toContain("/Outlines");
    });

    it("is searchable, because every embedded font maps back to Unicode", () => {
        // `/ToUnicode` is precisely what makes text extraction, search and
        // copy-paste work on a subsetted font. A book of names that cannot be
        // searched for a name is the failure that matters most here.
        expect(pdf.toString("latin1")).toContain("/ToUnicode");
    });

    it("names the document, so a viewer's title bar is not the file name", () => {
        expect(pdf.toString("latin1")).toMatch(/Title/);
    });

    it("sets its headings in the sans, on a machine carrying no copy of it", () => {
        // The embedded subsets are the only evidence that survives a compile:
        // a heading rule naming a family the compiler cannot resolve falls back
        // to the serif silently, and the source looks identical either way.
        // The fixture configures a serif and leaves the other two roles to
        // their defaults, so this is the shipped face being found.
        expect(pdf.toString("latin1")).toMatch(/\+LibertinusSans/);
    });
});

describe("place maps and map notes", () => {
    it(
        "sets a related place's itinerary in its From here section, and every map's exported Scene background on a page of its own",
        () => {
            const dir = makeRepo("content");
            const placeDir = path.join(dir, "assets", "content", "Places");
            fs.mkdirSync(placeDir, { recursive: true });
            const place = (name: string, relation: string) =>
                fs.writeFileSync(
                    path.join(placeDir, `${name}.md`),
                    `---\nshortcode: ${name}\nname: { full: ${name} }\ntype: place\nsubType: settlement\ndata:\n  notes: A settlement.\n${relation.replace(/^data:\n/, "")}---\n\nA place.\n`,
                );
            place(
                "alpha",
                "data:\n  routes:\n    - { to: beta, bearing: E, mode: land, days: 1 }\n",
            );
            place(
                "beta",
                "data:\n  routes:\n    - { to: alpha, bearing: W, mode: land, days: 1 }\n",
            );
            place("gamma", "");
            const artDir = path.join(dir, "assets", "images");
            fs.mkdirSync(artDir, { recursive: true });
            fs.writeFileSync(
                path.join(artDir, "regional.svg"),
                '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><text x="10" y="30">Regional Chart</text></svg>',
            );
            fs.writeFileSync(
                path.join(artDir, "tavern.svg"),
                '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><text x="10" y="30">Tavern</text></svg>',
            );
            // Each map's picture is its exported Scene's level background, on
            // every subtype, with `data.fixup` applied.
            const exportedMap = (shortcode: string, name: string, subType: string, art: string) =>
                [
                    "---",
                    `shortcode: ${shortcode}`,
                    `name: { full: ${name} }`,
                    "type: map",
                    `subType: ${subType}`,
                    "data:",
                    "  fixup:",
                    `    - { path: '.levels[0].background.src', type: address, value: ${art} }`,
                    "  scene:",
                    `    name: ${name}`,
                    "    levels:",
                    `      - { _id: level0000000000, background: { src: modules/maps/${art}.webp } }`,
                    "---",
                    "",
                    "A chart.",
                    "",
                ].join("\n");
            fs.writeFileSync(
                path.join(placeDir, "Regional_Chart.md"),
                exportedMap("regionalchart", "Regional Chart", "regionalmap", "regional"),
            );
            fs.writeFileSync(
                path.join(placeDir, "Tavern_Scene.md"),
                exportedMap("tavernscene", "Tavern Scene", "totm", "tavern"),
            );
            fs.writeFileSync(
                path.join(dir, "book.yaml"),
                "contents:\n  - sectionName: Places\n    contents:\n      - filter: \"type = 'place'\"\n      - filter: \"type = 'map'\"\n",
            );

            const { out, status } = build(dir, "--no-compile");
            expect(status, out).toBe(0);
            const dist = path.join(dir, "build", "dist");
            const typ = fs.readdirSync(dist).find((f) => f.endsWith(".typ"))!;
            const source = fs.readFileSync(path.join(dist, typ), "utf8");
            for (const name of ["alpha", "beta"]) {
                const entry = source.slice(source.indexOf(`)[${name}]`));
                const section = entry.slice(entry.indexOf("From here"));
                expect(section, name).toMatch(
                    new RegExp(`^From here[\\s\\S]*?"sohl-core/maps/from-${name}\\.svg"`),
                );
                expect(source.match(new RegExp(`maps/from-${name}\\.svg`, "g")), name).toHaveLength(
                    1,
                );
            }
            expect(source).not.toContain("[From here: alpha]");
            expect(
                fs.readFileSync(path.join(dist, "sohl-core", "maps", "from-alpha.svg"), "utf8"),
            ).toContain("<svg");
            expect(source).not.toContain("maps/from-gamma.svg");
            expect(source).toContain(
                '#book-place-map([Regional Chart], "sohl-core/assets/images/regional.svg")',
            );
            expect(source).toContain(
                '#book-place-map([Tavern Scene], "sohl-core/assets/images/tavern.svg")',
            );
            expect(source).toContain("page(columns: 1, flipped: true)");

            if (HAS_TYPST) {
                const compiled = build(dir);
                expect(compiled.status, compiled.out).toBe(0);
                const pdf = fs.readdirSync(dist).find((f) => f.endsWith(".pdf"));
                expect(pdf).toBeDefined();
                if (spawnSync("pdftotext", ["-v"]).status === 0) {
                    const pages = spawnSync("pdftotext", ["-layout", path.join(dist, pdf!), "-"], {
                        encoding: "utf8",
                    })
                        .stdout.split("\f")
                        .filter((page: string) => page.trim());
                    // Each related place's map sits in its own entry, under
                    // its From here section, and on no page of its own.
                    expect(pages.filter((page: string) => page.includes("From here"))).toHaveLength(
                        2,
                    );
                    expect(pages.some((page: string) => page.includes("From here:"))).toBe(false);
                    expect(pages.some((page: string) => page.includes("Regional Chart"))).toBe(
                        true,
                    );
                }
            }
            fs.rmSync(dir, { recursive: true, force: true });
        },
        subprocessTimeout(4),
    );
});

// A 3200×900 raster Scene background, encoded twice and laid out on a full
// Typst page: real work well past the generic subprocess budget, already
// around 4.6s unloaded.
//
// The budget below is not that 4.6s padded by a guess. This test calls
// `build()` up to twice — once unconditionally, again when `HAS_TYPST` runs
// the real compile — and each call is its own subprocess paying its own
// startup, import graph and this case's heavy raster work. `SUBPROCESS_TEST_TIMEOUT`
// is already the stated answer to "how much contention must one such call
// tolerate"; stacking two of them is the honest budget for two calls, rather
// than a single constant tuned against one observed run. If this still times
// out, the next thing to measure is whether a *third* subprocess has entered
// the call graph, not whether the number is big enough.
it(
    "renders a Scene background on a landscape page at its screen resolution",
    async () => {
        const dir = makeRepo("content");
        try {
            const imageDir = path.join(dir, "assets", "images");
            fs.mkdirSync(imageDir, { recursive: true });
            const image = path.join(imageDir, "battle.webp");
            const original = await sharp(randomBytes(3200 * 900 * 3), {
                raw: { width: 3200, height: 900, channels: 3 },
            })
                .webp({ quality: 95 })
                .toBuffer();
            fs.writeFileSync(image, original);
            fs.writeFileSync(
                path.join(dir, "assets/content/Gear/Battle_Map.md"),
                [
                    "---",
                    "shortcode: battle",
                    "name: { full: Battle Map }",
                    "type: map",
                    "subType: battlemap",
                    "data:",
                    "  fixup:",
                    "    - { path: '.levels[level0000000000].background.src', type: address, value: battle }",
                    "  scene:",
                    "    name: Battle Map",
                    "    width: 3200",
                    "    height: 900",
                    "    levels:",
                    "      - { _id: level0000000000, name: Ground, background: { src: modules/maps/battle.webp } }",
                    "---",
                    "",
                    "A map.",
                    "",
                ].join("\n"),
            );
            fs.writeFileSync(
                path.join(dir, "book.yaml"),
                "contents:\n  - sectionName: Maps\n    contents:\n      - filter: \"type = 'map'\"\n",
            );

            const built = build(dir, "--no-compile");
            expect(built.status, built.out).toBe(0);
            const dist = path.join(dir, "build", "dist");
            const staged = path.join(dist, "sohl-core/assets/images/battle.webp");
            expect((await sharp(staged).metadata()).width).toBe(
                Math.round((11 - (2 * 1.9) / 2.54) * 150),
            );
            expect(fs.readFileSync(image).equals(original)).toBe(true);
            const typ = fs.readFileSync(
                path.join(
                    dist,
                    fs.readdirSync(dist).find((file) => file.endsWith(".typ"))!,
                ),
                "utf8",
            );
            expect(typ).toContain(
                '#book-place-map([Battle Map: Ground], "sohl-core/assets/images/battle.webp")',
            );
            expect(typ).toContain("page(columns: 1, flipped: true)");
            if (HAS_TYPST) expect(build(dir).status).toBe(0);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
    2 * SUBPROCESS_TEST_TIMEOUT,
);

describe("a picture's declared role sizes it in the book", () => {
    it(
        "draws a body image written in the bare, own-package form at its role's slot",
        async () => {
            // The address names no package — `images/portrait.webp`, not
            // `sohl/assets/images/portrait.webp` — which is the form most authored
            // body images take, and the one a lookup keyed by canonical pathname
            // alone would miss.
            const dir = makeRepo("content");
            try {
                const imageDir = path.join(dir, "assets", "images");
                fs.mkdirSync(imageDir, { recursive: true });
                fs.writeFileSync(
                    path.join(imageDir, "provenance.yaml"),
                    [
                        "attribution: Tom Rodriguez",
                        "license: CC-BY-SA-4.0",
                        "ai: false",
                        "subject: graphic",
                        "role: portrait",
                    ].join("\n"),
                );
                const slot = BOOK_ROLE_SLOTS.portrait * pdfTextWidth;
                const pixels = Math.ceil(slot * PDF_PAGE.dpi) + 600;
                const source = await sharp(randomBytes(pixels * Math.round(pixels * 1.5) * 3), {
                    raw: { width: pixels, height: Math.round(pixels * 1.5), channels: 3 },
                })
                    .webp({ quality: 95 })
                    .toBuffer();
                fs.writeFileSync(path.join(imageDir, "portrait.webp"), source);
                fs.appendFileSync(
                    path.join(dir, "assets/content/Gear/dagger.md"),
                    "\n![A portrait](images/portrait.webp)\n",
                );

                const built = build(dir, "--no-compile");
                expect(built.status, built.out).toBe(0);
                const dist = path.join(dir, "build", "dist");
                const typ = fs.readFileSync(
                    path.join(
                        dist,
                        fs.readdirSync(dist).find((file) => file.endsWith(".typ"))!,
                    ),
                    "utf8",
                );
                expect(typ).toContain(`requested: ${typstIn(slot)}`);
            } finally {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "draws an icon-type body image at the medium's nominal icon size",
        async () => {
            const dir = makeRepo("content");
            try {
                const iconDir = path.join(dir, "assets", "icons");
                fs.mkdirSync(iconDir, { recursive: true });
                fs.writeFileSync(path.join(iconDir, "anvil.svg"), "<svg/>");
                fs.appendFileSync(
                    path.join(dir, "assets/content/Gear/dagger.md"),
                    "\n![[icon-anvil|An anvil]]\n",
                );

                const built = build(dir, "--no-compile");
                expect(built.status, built.out).toBe(0);
                const dist = path.join(dir, "build", "dist");
                const typ = fs.readFileSync(
                    path.join(
                        dist,
                        fs.readdirSync(dist).find((file) => file.endsWith(".typ"))!,
                    ),
                    "utf8",
                );
                expect(typ).toContain("requested: 1in");
            } finally {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
