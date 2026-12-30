/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Rendering image recipes.** A composed recipe cuts and resizes a master and
 * sets text from a pinned face; a drawn recipe runs a script. Each renders
 * once per image profile, at the profile's resolution, and an AI master is an
 * error under a profile that refuses AI images. A python3 script with a
 * requirements file runs in a fresh environment of exact pins, here installed
 * by a stand-in interpreter so no test reaches the network. The masters here are small
 * synthetic images, and the face is the small fixture face the other tests
 * use.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { encodingsFromRecords } from "../engine/encoding-notes.mjs";
import { renderRecipeSet } from "../engine/image-recipe-build.mjs";
import { pinnedFontsDir } from "../engine/fonts-pin.mjs";
import { renderImageRecipe, renderImageRecipes } from "../engine/image-recipe-render.mjs";
import { validateImageRecipe } from "../engine/image-recipes.mjs";
import { parseRequirements, prepareRecipeEnvironment } from "../engine/recipe-environment.mjs";
import { resolveScriptFonts } from "../engine/script-fonts.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, "fixtures", "script-fonts", "fonts");
const PIN_SHA = "b".repeat(64);
const PIN_URL = "https://example.test/fonts/releases/download/v2.2.0/fonts-2.2.0.zip";

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

let root: string;
beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "image-recipe-render-")));
    roots.push(root);
});

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** A white 400 by 500 master with a red left half and a blue right half. */
async function writeMaster(name: string, ai: boolean | undefined) {
    const half = (colour: [number, number, number]) =>
        sharp({
            create: {
                width: 200,
                height: 500,
                channels: 3,
                background: { r: colour[0], g: colour[1], b: colour[2] },
            },
        })
            .png()
            .toBuffer();
    const bytes = await sharp({
        create: { width: 400, height: 500, channels: 3, background: "#ffffff" },
    })
        .composite([
            { input: await half([255, 0, 0]), left: 0, top: 0 },
            { input: await half([0, 0, 255]), left: 200, top: 0 },
        ])
        .png()
        .toBuffer();
    const file = path.join(root, `${name}.png`);
    fs.writeFileSync(file, bytes);
    const repoPath = `assets/masters/${ai ? "ai" : "non-ai"}/${name}.png`;
    const master = {
        file,
        identity: { path: repoPath, sha256: sha(bytes) },
        record: ai === undefined ? {} : { ai },
    };
    return { master, reference: `${repoPath}#sha256:${master.identity.sha256}` };
}

/** The extracted pin of the fixture fonts, as `deps fetch` leaves it. */
function pinFonts() {
    const cache = path.join(root, "cache");
    const config = {
        rootDir: root,
        contentPackage: "demo",
        paths: { metadataCache: cache },
        fonts: { url: PIN_URL, sha256: PIN_SHA },
        images: { sizes: { screen: { longEdge: 250 }, book: { longEdge: 500 } } },
    };
    const dir = pinnedFontsDir(config);
    fs.cpSync(FIXTURE, dir, { recursive: true });
    fs.writeFileSync(
        path.join(dir, ".complete"),
        JSON.stringify({ url: PIN_URL, sha256: PIN_SHA }),
    );
    return config;
}

const unpinned = () => ({
    rootDir: root,
    contentPackage: "demo",
    paths: { metadataCache: path.join(root, "cache") },
    fonts: null,
    images: { sizes: { screen: { longEdge: 250 }, book: { longEdge: 500 } } },
});

/** The encoding `ab` writes with the fixture face's TENG and TAN glyphs. */
function compileEncodings(config: ReturnType<typeof pinFonts>) {
    const fonts = resolveScriptFonts(root, config as never);
    const record = {
        type: "doc",
        shortcode: "tengenc",
        name: "Teng spelling",
        package: "demo",
        file: { path: "Docs/Teng.md" },
        data: {
            language: "test",
            font: "teng-chou",
            mappings: { a: "TENG", b: "TAN" },
            rules: { normalization: "NFC", matching: "longest-first", roundTrip: "none" },
        },
    };
    const result = encodingsFromRecords(
        [record],
        { contentPackage: "demo", languages: { test: { tag: "art-x-test" } } },
        fonts as never,
    );
    expect(result.findings).toEqual([]);
    return result.encodings;
}

const recipeOf = (value: object, rootDir = root) => {
    const { recipe, findings } = validateImageRecipe(value, {
        file: "door.yaml",
        contentPackage: "demo",
        rootDir,
    });
    expect(findings).toEqual([]);
    return recipe as NonNullable<typeof recipe>;
};

const base = (reference: string, extra: object = {}) => ({
    kind: "composed",
    address: "demo-none-image-door",
    format: "png",
    size: { width: 200, height: 250 },
    master: reference,
    ...extra,
});

const lettering = (extra: object = {}) => ({
    font: "teng-chou",
    encoding: "demo-note-doc-tengenc",
    lines: ["ab"],
    direction: "vertical",
    x: 100,
    y: 30,
    size: 80,
    pitch: 90,
    color: "#000000",
    ...extra,
});

async function pixel(file: string, x: number, y: number) {
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    const at = (y * info.width + x) * info.channels;
    return [data[at], data[at + 1], data[at + 2]];
}

describe("a composed recipe", () => {
    it("renders each profile at its resolution class", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const config = unpinned();
        const recipe = recipeOf(base(reference));
        const outputs = {} as Record<string, any>;
        for (const profile of ["foundry", "website", "book"]) {
            const result = await renderImageRecipe(recipe, profile, {
                rootDir: root,
                config,
                masters: new Map([[reference, master]]),
                outDir: path.join(root, "out", profile),
            });
            expect(result.findings).toEqual([]);
            outputs[profile] = result.output;
        }
        expect(outputs.foundry).toMatchObject({ width: 200, height: 250, profile: "foundry" });
        expect(outputs.website).toMatchObject({ width: 200, height: 250 });
        expect(outputs.book).toMatchObject({ width: 400, height: 500, master: reference });
        expect(outputs.foundry.file).toBe(path.join(root, "out", "foundry", "door.png"));
        const meta = await sharp(outputs.book.file).metadata();
        expect([meta.width, meta.height, meta.format]).toEqual([400, 500, "png"]);
        expect(sha(fs.readFileSync(outputs.book.file))).toBe(outputs.book.sha256);
        expect(await pixel(outputs.foundry.file, 20, 20)).toEqual([255, 0, 0]);
        expect(await pixel(outputs.foundry.file, 180, 20)).toEqual([0, 0, 255]);
    });

    it("writes webp when the recipe says so", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const result = await renderImageRecipe(
            recipeOf(base(reference, { format: "webp", quality: 70 })),
            "website",
            { rootDir: root, config: unpinned(), masters: [master], outDir: path.join(root, "o") },
        );
        expect(result.output?.file).toMatch(/door\.webp$/u);
        expect((await sharp(result.output!.file).metadata()).format).toBe("webp");
    });

    it("crops the master before it resizes", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const recipe = recipeOf(
            base(reference, { crop: { left: 200, top: 0, width: 200, height: 250 } }),
        );
        const result = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: [master],
            outDir: path.join(root, "o"),
        });
        expect(result.findings).toEqual([]);
        expect(await pixel(result.output!.file, 10, 10)).toEqual([0, 0, 255]);
        expect(await pixel(result.output!.file, 190, 240)).toEqual([0, 0, 255]);
    });

    it("finds a crop outside the master and a crop of the wrong aspect", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const context = {
            rootDir: root,
            config: unpinned(),
            masters: [master],
            outDir: path.join(root, "o"),
        };
        const outside = recipeOf(
            base(reference, { crop: { left: 300, top: 0, width: 200, height: 250 } }),
        );
        expect((await renderImageRecipe(outside, "foundry", context)).findings[0]).toMatchObject({
            rule: "image-recipe.crop-outside",
        });
        const squat = recipeOf(
            base(reference, { crop: { left: 0, top: 0, width: 200, height: 100 } }),
        );
        const aspect = await renderImageRecipe(squat, "foundry", context);
        expect(aspect.findings[0]).toMatchObject({ rule: "image-recipe.crop-aspect" });
        expect(aspect.output).toBeUndefined();
    });

    it("sets text from the pinned face and blends it into the picture", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const config = pinFonts();
        const encodings = compileEncodings(config);
        const plain = recipeOf(base(reference));
        const lettered = recipeOf(base(reference, { text: [lettering({ blend: "multiply" })] }));
        const context = (name: string) => ({
            rootDir: root,
            config,
            masters: [master],
            encodings,
            outDir: path.join(root, name),
        });
        const without = await renderImageRecipe(plain, "foundry", context("plain"));
        const withText = await renderImageRecipe(lettered, "foundry", context("lettered"));
        expect(withText.findings).toEqual([]);
        expect(withText.output?.sha256).not.toBe(without.output?.sha256);
        const a = await sharp(without.output!.file).raw().toBuffer();
        const b = await sharp(withText.output!.file).raw().toBuffer();
        let darker = 0;
        let brighter = 0;
        for (let at = 0; at < a.length; at += 1) {
            if (b[at] < a[at]) darker += 1;
            if (b[at] > a[at]) brighter += 1;
        }
        expect(darker).toBeGreaterThan(500);
        expect(brighter).toBe(0);
    });

    it("scales the lettering with the resolution class", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const config = pinFonts();
        const recipe = recipeOf(base(reference, { text: [lettering()] }));
        const context = (name: string) => ({
            rootDir: root,
            config,
            masters: [master],
            encodings: compileEncodings(config),
            outDir: path.join(root, name),
        });
        const screen = await renderImageRecipe(recipe, "website", context("s"));
        const book = await renderImageRecipe(recipe, "book", context("b"));
        const ink = async (file: string) => {
            const { data } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
            let count = 0;
            for (let at = 0; at < data.length; at += 3) if (data[at + 1] < 40) count += 1;
            return count;
        };
        const small = await ink(screen.output!.file);
        const large = await ink(book.output!.file);
        expect(small).toBeGreaterThan(500);
        expect(large / small).toBeGreaterThan(3.4);
        expect(large / small).toBeLessThan(4.6);
    });

    it("sets lines of explicit code points, and horizontal lines", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const config = pinFonts();
        const recipe = recipeOf(
            base(reference, {
                text: [
                    lettering({
                        encoding: undefined,
                        direction: "horizontal",
                        x: 10,
                        y: 40,
                        size: 40,
                        lines: [{ codes: ["F1013", "F1014"] }, "\u{F101F}\u{F102A}"],
                    }),
                ],
            }),
        );
        const result = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config,
            masters: [master],
            outDir: path.join(root, "o"),
        });
        expect(result.findings).toEqual([]);
        expect(result.output?.bytes).toBeGreaterThan(0);
    });

    it("gives the same bytes for the same inputs", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const config = pinFonts();
        const recipe = recipeOf(
            base(reference, { format: "webp", text: [lettering({ opacity: 0.8 })] }),
        );
        const hashes = [];
        for (const name of ["one", "two"]) {
            const result = await renderImageRecipe(recipe, "book", {
                rootDir: root,
                config,
                masters: [master],
                encodings: compileEncodings(config),
                outDir: path.join(root, name),
            });
            expect(result.findings).toEqual([]);
            hashes.push(result.output?.sha256);
        }
        expect(hashes[0]).toBe(hashes[1]);
    });

    it("finds an unknown master path", async () => {
        const { master } = await writeMaster("oak-door", false);
        const missing = `assets/masters/non-ai/elm-door.png#sha256:${"c".repeat(64)}`;
        const result = await renderImageRecipe(recipeOf(base(missing)), "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: [master],
            outDir: path.join(root, "o"),
        });
        expect(result.output).toBeUndefined();
        expect(result.findings).toEqual([
            expect.objectContaining({
                rule: "image-recipe.master-path-unknown",
                severity: "warning",
                address: "demo-none-image-door",
            }),
        ]);
    });

    it("finds a master whose bytes are not the pinned checksum", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const stale = reference.replace(/sha256:.*/u, `sha256:${"d".repeat(64)}`);
        const result = await renderImageRecipe(recipeOf(base(stale)), "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: [master],
            outDir: path.join(root, "o"),
        });
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.master-checksum-mismatch" });
        expect(result.findings[0].message).toContain(master.identity.sha256);
        // The file changed after collection: the bytes no longer match the identity.
        const changed = await writeMaster("oak-door", false);
        fs.writeFileSync(changed.master.file, Buffer.from("changed"));
        const again = await renderImageRecipe(recipeOf(base(changed.reference)), "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: [changed.master],
            outDir: path.join(root, "o"),
        });
        expect(again.findings[0]).toMatchObject({ rule: "image-recipe.master-checksum-mismatch" });
    });

    it("refuses an AI master under the foundry profile and names the recipe", async () => {
        const { master, reference } = await writeMaster("oak-door", true);
        const recipe = recipeOf(base(reference));
        const context = (name: string) => ({
            rootDir: root,
            config: unpinned(),
            masters: [master],
            outDir: path.join(root, name),
        });
        const foundry = await renderImageRecipe(recipe, "foundry", context("f"));
        expect(foundry.output).toBeUndefined();
        expect(foundry.findings).toEqual([
            expect.objectContaining({
                rule: "image-recipe.master-ai-refused",
                message: expect.stringContaining("demo-none-image-door (foundry)"),
            }),
        ]);
        for (const profile of ["website", "book"]) {
            const result = await renderImageRecipe(recipe, profile, context(profile));
            expect(result.findings).toEqual([]);
            expect(result.output).toBeDefined();
        }
    });

    it("takes a master with no stated AI status as non-AI", async () => {
        const { master, reference } = await writeMaster("oak-door", undefined);
        const result = await renderImageRecipe(recipeOf(base(reference)), "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: [master],
            outDir: path.join(root, "o"),
        });
        expect(result.findings).toEqual([]);
    });

    it("reads an AI status the index states over the master's own record", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const indexed = { ...master, indexed: { ai: true } };
        const result = await renderImageRecipe(recipeOf(base(reference)), "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: [indexed],
            outDir: path.join(root, "o"),
        });
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.master-ai-refused" });
    });

    it("skips a profile the recipe leaves out", async () => {
        const { master, reference } = await writeMaster("oak-door", false);
        const result = await renderImageRecipe(
            recipeOf(base(reference, { profiles: ["website"] })),
            "foundry",
            { rootDir: root, config: unpinned(), masters: [master], outDir: path.join(root, "o") },
        );
        expect(result).toEqual({ findings: [], skipped: true });
        expect(fs.existsSync(path.join(root, "o"))).toBe(false);
    });
});

describe("text findings", () => {
    const render = async (text: object, config: any, encodings?: Map<string, any>) => {
        const { master, reference } = await writeMaster("oak-door", false);
        return renderImageRecipe(recipeOf(base(reference, { text: [text] })), "foundry", {
            rootDir: root,
            config,
            masters: [master],
            encodings,
            outDir: path.join(root, "o"),
        });
    };

    it("finds a configuration with no fonts pin", async () => {
        const result = await render(lettering(), unpinned());
        expect(result.output).toBeUndefined();
        expect(result.findings).toEqual([
            expect.objectContaining({ rule: "image-recipe.fonts-pin-missing" }),
        ]);
        expect(result.findings[0].message).toContain("never used");
    });

    it("finds a pin whose zip has not been fetched", async () => {
        const config = { ...unpinned(), fonts: { url: PIN_URL, sha256: PIN_SHA } };
        const result = await render(lettering(), config);
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.fonts-unfetched" });
        expect(result.findings[0].message).toContain("deps fetch");
    });

    it("finds a face the zip does not list", async () => {
        const config = pinFonts();
        const result = await render(lettering({ font: "no-such-face" }), config);
        expect(result.findings[0]).toMatchObject({
            rule: "image-recipe.font-unknown",
            severity: "warning",
        });
    });

    it("refuses a listed face whose TrueType file is missing or invalid", async () => {
        const config = pinFonts();
        const fonts = resolveScriptFonts(root, config as never)!;
        const fontFile = fonts.faces.get("teng-chou")!.file!;
        fs.unlinkSync(fontFile);
        const missing = await render(lettering(), config);
        expect(missing.findings[0]).toMatchObject({
            rule: "image-recipe.font-unreadable",
            severity: "warning",
        });
        fs.writeFileSync(fontFile, "not a font");
        const invalid = await render(lettering(), config);
        expect(invalid.findings[0]).toMatchObject({
            rule: "image-recipe.font-unreadable",
            severity: "warning",
        });
    });

    it("finds an encoding the build has not compiled", async () => {
        const config = pinFonts();
        const result = await render(
            lettering({ encoding: "demo-note-doc-absent" }),
            config,
            compileEncodings(config),
        );
        expect(result.findings).toEqual([
            expect.objectContaining({
                rule: "image-recipe.encoding-unknown",
                severity: "warning",
                message: expect.stringContaining("demo-note-doc-absent"),
            }),
        ]);
    });

    it.each(["tengenc", "doc-tengenc", "note-doc-tengenc", "doc/tengenc"])(
        "renders an encoding named by %s",
        async (encoding) => {
            const config = pinFonts();
            const result = await render(lettering({ encoding }), config, compileEncodings(config));
            expect(result.findings).toEqual([]);
            expect(result.output).toBeDefined();
        },
    );

    it.each(["tengenc", "doc-tengenc", "note-doc-tengenc", "demo-note-doc-tengenc"])(
        "keeps the definition error for %s",
        async (encoding) => {
            const config = { ...pinFonts(), languages: { test: { tag: "art-x-test" } } };
            const { master, reference } = await writeMaster("oak-door", false);
            const recipe = recipeOf(base(reference, { text: [lettering({ encoding })] }));
            const result = await renderRecipeSet("foundry", {
                config,
                recipes: [recipe],
                identified: [master],
                outDir: path.join(root, "o"),
                records: [
                    {
                        type: "doc",
                        shortcode: "tengenc",
                        package: "demo",
                        file: "spelling.md",
                        data: {
                            language: "test",
                            font: "teng-chou",
                            mappings: { a: "NO_SUCH_CODE" },
                            rules: {
                                normalization: "NFC",
                                matching: "longest-first",
                                roundTrip: "none",
                            },
                        },
                    },
                ],
            });
            expect(result.files.size).toBe(0);
            expect(result.findings).toEqual([
                expect.objectContaining({
                    severity: "error",
                    rule: "encoding.definition-invalid",
                    file: "spelling.md",
                }),
            ]);
        },
    );

    it("propagates an unexpected error while reading the encoding records", async () => {
        const config = pinFonts();
        const { master, reference } = await writeMaster("oak-door", false);
        const recipe = recipeOf(base(reference, { text: [lettering()] }));
        const broken = {
            type: "doc",
            shortcode: "tengenc",
            package: "demo",
            data: { mappings: {} },
            get file() {
                throw new Error("encoding file lookup failed");
            },
        };
        await expect(
            renderRecipeSet("foundry", {
                config,
                recipes: [recipe],
                identified: [master],
                records: [broken],
                outDir: path.join(root, "o"),
            }),
        ).rejects.toThrow("encoding file lookup failed");
    });

    it("finds text the encoding does not accept", async () => {
        const config = pinFonts();
        const result = await render(lettering({ lines: ["az"] }), config, compileEncodings(config));
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.encoding-failed" });
        expect(result.output).toBeUndefined();
    });

    it("finds a character the face does not draw", async () => {
        const config = pinFonts();
        const result = await render(
            lettering({ encoding: undefined, lines: [{ codes: ["F1013", "E000"] }] }),
            config,
        );
        expect(result.findings).toEqual([
            expect.objectContaining({
                rule: "image-recipe.glyph-missing",
                message: expect.stringContaining("U+E000"),
            }),
        ]);
        expect(result.output).toBeUndefined();
    });
});

describe("a drawn recipe", () => {
    /** A script that writes a solid PNG of the requested size in the colour its input names. */
    const SCRIPT = `
import fs from "node:fs";
import zlib from "node:zlib";
const [, , colourFile, width, height, out] = process.argv;
const { r, g, b } = JSON.parse(fs.readFileSync(colourFile, "utf8"));
const w = Number(width) + Number(process.argv[6] ?? 0);
const h = Number(height);
const raw = Buffer.alloc((w * 3 + 1) * h);
for (let y = 0; y < h; y += 1) {
    const o = y * (w * 3 + 1);
    for (let x = 0; x < w; x += 1) {
        raw[o + 1 + x * 3] = r;
        raw[o + 2 + x * 3] = g;
        raw[o + 3 + x * 3] = b;
    }
}
const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, crc]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(w, 0);
header.writeUInt32BE(h, 4);
header[8] = 8;
header[9] = 2;
fs.writeFileSync(out, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
]));
`;

    function setup(script = SCRIPT) {
        fs.mkdirSync(path.join(root, "utils"), { recursive: true });
        fs.writeFileSync(path.join(root, "utils", "draw.mjs"), script);
        fs.writeFileSync(
            path.join(root, "utils", "colour.json"),
            JSON.stringify({ r: 10, g: 200, b: 30 }),
        );
    }

    const drawn = (extra: object = {}) => ({
        kind: "drawn",
        address: "demo-none-image-banner",
        format: "png",
        size: { width: 200, height: 100 },
        script: {
            interpreter: "node",
            file: "utils/draw.mjs",
            args: ["{input:colour}", "{width}", "{height}", "{output}"],
        },
        inputs: { colour: "utils/colour.json" },
        ...extra,
    });

    it("runs the script at each profile's size and re-encodes its image", async () => {
        setup();
        const recipe = recipeOf(drawn());
        const config = unpinned();
        for (const [profile, size] of [
            ["foundry", [250, 125]],
            ["book", [500, 250]],
        ] as const) {
            const result = await renderImageRecipe(recipe, profile, {
                rootDir: root,
                config,
                outDir: path.join(root, profile),
            });
            expect(result.findings).toEqual([]);
            expect(result.output).toMatchObject({ width: size[0], height: size[1] });
            expect(await pixel(result.output!.file, 5, 5)).toEqual([10, 200, 30]);
            // Nothing is left beside the output but the output.
            expect(fs.readdirSync(path.join(root, profile))).toEqual(["banner.png"]);
        }
    });

    it("gives a script the pinned face's file", async () => {
        setup(`
import fs from "node:fs";
const [, , face, seed, out] = process.argv;
if (!fs.existsSync(face) || !face.endsWith("TengChou-Regular.ttf")) process.exit(4);
fs.copyFileSync(seed, out);
`);
        fs.writeFileSync(
            path.join(root, "utils", "seed.png"),
            await sharp({ create: { width: 250, height: 125, channels: 3, background: "#123456" } })
                .png()
                .toBuffer(),
        );
        const config = pinFonts();
        const recipe = recipeOf(
            drawn({
                fonts: ["teng-chou"],
                script: {
                    interpreter: "node",
                    file: "utils/draw.mjs",
                    args: ["{font:teng-chou}", "{input:seed}", "{output}"],
                },
                inputs: { seed: "utils/seed.png" },
            }),
        );
        const unfetched = { ...config, fonts: null };
        const missing = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config: unfetched,
            outDir: path.join(root, "m"),
        });
        expect(missing.findings[0]).toMatchObject({ rule: "image-recipe.fonts-pin-missing" });
        const result = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config,
            outDir: path.join(root, "o"),
        });
        expect(result.findings).toEqual([]);
        expect(await pixel(result.output!.file, 3, 3)).toEqual([0x12, 0x34, 0x56]);
    });

    it("finds a script that exits with an error, and shows its message", async () => {
        setup(`process.stderr.write("the sign list is empty"); process.exit(3);`);
        const result = await renderImageRecipe(recipeOf(drawn()), "foundry", {
            rootDir: root,
            config: unpinned(),
            outDir: path.join(root, "o"),
        });
        expect(result.output).toBeUndefined();
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.script-failed" });
        expect(result.findings[0].message).toContain("the sign list is empty");
        expect(fs.readdirSync(path.join(root, "o"))).toEqual([]);
    });

    it("finds an interpreter that cannot run the script", async () => {
        setup();
        const recipe = recipeOf(
            drawn({
                script: {
                    interpreter: "python3",
                    file: "utils/draw.mjs",
                    args: ["{output}"],
                },
            }),
        );
        const result = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config: unpinned(),
            outDir: path.join(root, "o"),
        });
        // The script is JavaScript, so Python fails on it, or is absent; either way the render stops.
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.script-failed" });
    });

    it("finds output of the wrong size and a script that writes nothing", async () => {
        setup();
        const narrow = recipeOf(
            drawn({
                script: {
                    interpreter: "node",
                    file: "utils/draw.mjs",
                    args: ["{input:colour}", "{width}", "{height}", "{output}", "-243"],
                },
            }),
        );
        const wrong = await renderImageRecipe(narrow, "foundry", {
            rootDir: root,
            config: unpinned(),
            outDir: path.join(root, "o"),
        });
        expect(wrong.findings[0]).toMatchObject({ rule: "image-recipe.script-output-invalid" });
        expect(wrong.findings[0].message).toContain("7 by 125");
        setup("");
        const none = await renderImageRecipe(recipeOf(drawn()), "foundry", {
            rootDir: root,
            config: unpinned(),
            outDir: path.join(root, "o"),
        });
        expect(none.findings[0]).toMatchObject({ rule: "image-recipe.script-output-invalid" });
    });
});

describe("a requirements file", () => {
    const HASH = `--hash=sha256:${"a".repeat(64)}`;

    it("reads exact pins, comments and continued lines", () => {
        const parsed = parseRequirements(
            [
                "# The banner's tools.",
                "fonttools==4.69.1",
                "Pillow==13.0.0  # images",
                "",
                "skia_pathops==0.9.2",
            ].join("\n"),
            "utils/requirements.txt",
        );
        expect(parsed.problems).toEqual([]);
        expect(parsed.hashed).toBe(false);
        expect(parsed.pins.map((pin) => [pin.key, pin.version, pin.line])).toEqual([
            ["fonttools", "4.69.1", 2],
            ["pillow", "13.0.0", 3],
            ["skia-pathops", "0.9.2", 5],
        ]);
        const hashed = parseRequirements(
            `numpy==2.5.5 \\\n    ${HASH}\nscipy==1.18.1 ${HASH}\n`,
            "r",
        );
        expect(hashed.problems).toEqual([]);
        expect(hashed.hashed).toBe(true);
        expect(hashed.pins[0].hashes).toEqual([HASH]);
    });

    it("refuses every line that is not an exact pin, and names its line", () => {
        const parsed = parseRequirements(
            [
                "numpy>=2.0",
                "pillow[avif]==13.0.0",
                'scipy==1.18.1; python_version >= "3.12"',
                "--index-url https://example.test/simple",
                "-r other.txt",
                "fonttools @ https://example.test/fonttools.whl",
                "uharfbuzz==0.*",
            ].join("\n"),
            "r.txt",
        );
        expect(parsed.problems.map((problem) => problem.rule)).toEqual(
            Array(7).fill("image-recipe.requirements-invalid"),
        );
        expect(parsed.problems[0].message).toBe(
            "r.txt line 1 is not an exact pin `<name>==<version>`: numpy>=2.0",
        );
        expect(parsed.problems[3].message).toContain("line 4 ");
    });

    it("refuses a repeated pin, a missing hash among hashes, and an empty file", () => {
        expect(parseRequirements("Pillow==13.0.0\npillow==13.0.0\n", "r.txt").problems).toEqual([
            {
                rule: "image-recipe.requirements-invalid",
                message: "r.txt line 2 pins pillow again",
            },
        ]);
        expect(
            parseRequirements(`numpy==2.5.5 ${HASH}\nscipy==1.18.1\n`, "r.txt").problems,
        ).toEqual([
            {
                rule: "image-recipe.requirements-invalid",
                message: "r.txt line 2 has no `--hash`, and the file's other pins have one",
            },
        ]);
        expect(parseRequirements("# nothing\n", "r.txt").problems).toEqual([
            { rule: "image-recipe.requirements-invalid", message: "r.txt pins no packages" },
        ]);
    });

    it("applies only to a python3 script", () => {
        fs.writeFileSync(path.join(root, "draw.mjs"), "");
        fs.writeFileSync(path.join(root, "requirements.txt"), "numpy==2.5.5\n");
        const { findings } = validateImageRecipe(
            {
                kind: "drawn",
                address: "demo-none-image-banner",
                format: "png",
                size: { width: 200, height: 100 },
                script: { interpreter: "node", file: "draw.mjs", args: ["{output}"] },
                requirements: "requirements.txt",
            },
            { file: "banner.yaml", contentPackage: "demo", rootDir: root },
        );
        expect(findings).toMatchObject([
            {
                rule: "image-recipe.value-invalid",
                message:
                    "demo-none-image-banner: `requirements` applies only to a script whose interpreter is `python3`",
            },
        ]);
    });
});

describe("preparing a recipe environment", () => {
    type Call = { command: string; args: string[]; env?: Record<string, string> };

    /** A runner that records each command and answers the version listing with `installed`. */
    function fakeRunner(installed: [string, string][], fail: Record<string, object> = {}) {
        const calls: Call[] = [];
        const runner = async (
            command: string,
            args: string[],
            options: { env?: Record<string, string> } = {},
        ) => {
            calls.push({ command, args, env: options.env });
            const step =
                args.includes("venv") ? "venv"
                : args.includes("pip") ? "pip"
                : "list";
            if (fail[step]) throw Object.assign(new Error("failed"), fail[step]);
            return { stdout: step === "list" ? JSON.stringify(installed) : "", stderr: "" };
        };
        return { calls, runner };
    }

    const write = (text: string) => {
        const file = path.join(root, "requirements.txt");
        fs.writeFileSync(file, text);
        return file;
    };
    const prepare = (file: string, runner: unknown) =>
        prepareRecipeEnvironment(file, {
            label: "requirements.txt",
            env: { PATH: "/usr/bin" },
            run: runner as never,
            tmpDir: root,
        });
    const leftovers = () =>
        fs.readdirSync(root).filter((name) => name.startsWith("package-build-"));

    it("creates the environment, installs the pins without dependencies and checks them", async () => {
        const file = write("Pillow==13.0.0\nskia-pathops==0.9.2\n");
        const { calls, runner } = fakeRunner([
            ["pillow", "13.0.0"],
            ["skia_pathops", "0.9.2"],
            ["pip", "25.0"],
        ]);
        const { environment, problems } = await prepare(file, runner);
        expect(problems).toEqual([]);
        const venv = path.join(environment!.directory, "venv");
        expect(calls[0]).toMatchObject({ command: "python3", args: ["-m", "venv", venv] });
        expect(calls[1].command).toBe(environment!.python);
        expect(calls[1].args).toEqual([
            "-m",
            "pip",
            "install",
            "--isolated",
            "--no-input",
            "--disable-pip-version-check",
            "--only-binary=:all:",
            "--no-deps",
            "--requirement",
            file,
        ]);
        expect(calls[2].args.slice(0, 2)).toEqual(["-I", "-c"]);
        expect(environment!.env.VIRTUAL_ENV).toBe(venv);
        expect(environment!.env.PATH.endsWith(`${path.delimiter}/usr/bin`)).toBe(true);
        expect(fs.existsSync(environment!.directory)).toBe(true);
    });

    it("installs a hashed file with --require-hashes", async () => {
        const file = write(`numpy==2.5.5 --hash=sha256:${"b".repeat(64)}\n`);
        const { calls, runner } = fakeRunner([["numpy", "2.5.5"]]);
        const { problems } = await prepare(file, runner);
        expect(problems).toEqual([]);
        expect(calls[1].args).toContain("--require-hashes");
        expect(calls[1].args).not.toContain("--no-deps");
    });

    it("finds a version that differs from its pin, and a pin that is not installed", async () => {
        const file = write("numpy==2.5.5\nscipy==1.18.1\n");
        const { runner } = fakeRunner([["numpy", "2.5.4"]]);
        const { environment, problems } = await prepare(file, runner);
        expect(environment).toBeUndefined();
        expect(problems).toEqual([
            {
                rule: "image-recipe.environment-mismatch",
                message: "numpy is installed at 2.5.4, not the 2.5.5 that requirements.txt pins",
            },
            {
                rule: "image-recipe.environment-mismatch",
                message: "scipy is pinned at 1.18.1 in requirements.txt and is not installed",
            },
        ]);
        expect(leftovers()).toEqual([]);
    });

    it("finds a failed install, a missing interpreter and a step that runs too long", async () => {
        const file = write("numpy==2.5.5\n");
        const pip = fakeRunner([], {
            pip: { code: 1, stderr: "No matching distribution found for numpy==2.5.5\n" },
        });
        expect((await prepare(file, pip.runner)).problems).toEqual([
            {
                rule: "image-recipe.environment-failed",
                message:
                    "pip could not install requirements.txt: No matching distribution found for numpy==2.5.5",
            },
        ]);
        const missing = fakeRunner([], { venv: { code: "ENOENT" } });
        expect((await prepare(file, missing.runner)).problems[0].message).toBe(
            "the interpreter `python3` is not on the search path",
        );
        expect(missing.calls).toHaveLength(1);
        const venv = fakeRunner([], { venv: { code: 1, stderr: "ensurepip is not available" } });
        expect((await prepare(file, venv.runner)).problems[0].message).toBe(
            "`python3 -m venv` could not create the environment: ensurepip is not available",
        );
        const slow = fakeRunner([], { pip: { killed: true } });
        expect((await prepare(file, slow.runner)).problems[0].message).toBe(
            "preparing the environment for requirements.txt ran past 600 seconds",
        );
        const unreadable = fakeRunner([], { list: { code: 1, stderr: "no module" } });
        expect((await prepare(file, unreadable.runner)).problems[0].message).toBe(
            "the environment's installed versions could not be read: no module",
        );
        expect(leftovers()).toEqual([]);
    });

    it("gives every command no pip configuration, and keeps the network variables", async () => {
        const file = write("numpy==2.5.5\n");
        const saved = { ...process.env };
        process.env.HTTPS_PROXY = "http://proxy.test:3128";
        process.env.SSL_CERT_FILE = "/etc/ssl/runner.pem";
        process.env.PIP_INDEX_URL = "https://index.test/simple";
        process.env.PIP_CONFIG_FILE = "/etc/runner-pip.conf";
        try {
            const { calls, runner } = fakeRunner([["numpy", "2.5.5"]]);
            const { problems } = await prepareRecipeEnvironment(file, {
                label: "requirements.txt",
                env: {
                    PATH: "/usr/bin",
                    PIP_EXTRA_INDEX_URL: "https://extra.test/simple",
                    pip_no_deps: "0",
                    PIP_CONFIG_FILE: "/home/runner/pip.conf",
                },
                run: runner as never,
                tmpDir: root,
            });
            expect(problems).toEqual([]);
            expect(calls).toHaveLength(3);
            const devnull = process.platform === "win32" ? "nul" : "/dev/null";
            for (const call of calls) {
                const pipKeys = Object.keys(call.env!).filter((name) =>
                    name.toUpperCase().startsWith("PIP_"),
                );
                expect(pipKeys).toEqual(["PIP_CONFIG_FILE"]);
                expect(call.env!.PIP_CONFIG_FILE).toBe(devnull);
                expect(call.env!.PATH).toBe("/usr/bin");
                expect(call.env!.HTTPS_PROXY).toBe("http://proxy.test:3128");
                expect(call.env!.SSL_CERT_FILE).toBe("/etc/ssl/runner.pem");
            }
            expect(calls[1].args).toContain("--isolated");
        } finally {
            for (const name of Object.keys(process.env))
                if (!(name in saved)) delete process.env[name];
            Object.assign(process.env, saved);
        }
    });

    it("finds a temporary directory that cannot be created, and runs nothing", async () => {
        const file = write("numpy==2.5.5\n");
        const { calls, runner } = fakeRunner([["numpy", "2.5.5"]]);
        const { environment, problems } = await prepareRecipeEnvironment(file, {
            label: "requirements.txt",
            env: { PATH: "/usr/bin" },
            run: runner as never,
            tmpDir: path.join(root, "absent"),
        });
        expect(environment).toBeUndefined();
        expect(problems).toHaveLength(1);
        expect(problems[0].rule).toBe("image-recipe.environment-failed");
        expect(problems[0].message).toMatch(
            /^the environment's temporary directory cannot be created: /u,
        );
        expect(calls).toEqual([]);
    });

    it("runs nothing for a file that is not all exact pins", async () => {
        const file = write("numpy>=2\n");
        const { calls, runner } = fakeRunner([]);
        const { problems } = await prepare(file, runner);
        expect(problems[0].rule).toBe("image-recipe.requirements-invalid");
        expect(calls).toEqual([]);
        expect(leftovers()).toEqual([]);
    });
});

describe.skipIf(process.platform === "win32")("a drawn recipe with requirements", () => {
    /**
     * A stand-in for `python3`, written in JavaScript. `-m venv <dir>` copies
     * it into the environment; `-m pip install` records the file's pins as
     * installed, with `drifting` at another version and `unavailable` failing;
     * `-I -c` prints what is installed; anything else runs the named script.
     */
    const FAKE_PYTHON = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const args = process.argv.slice(2);
const venv = path.dirname(path.dirname(process.argv[1]));
if (args[0] === "-m" && args[1] === "venv") {
    fs.mkdirSync(path.join(args[2], "bin"), { recursive: true });
    const python = path.join(args[2], "bin", "python");
    fs.copyFileSync(process.argv[1], python);
    fs.chmodSync(python, 0o755);
} else if (args[0] === "-m" && args[1] === "pip") {
    const file = args[args.indexOf("--requirement") + 1];
    const pins = fs.readFileSync(file, "utf8").split("\\n").filter(Boolean).map((line) => line.split("=="));
    if (pins.some(([name]) => name === "unavailable")) {
        process.stderr.write("No matching distribution found for unavailable==1.0");
        process.exit(1);
    }
    const installed = pins.map(([name, version]) => [name, name === "drifting" ? "9.9.9" : version]);
    fs.writeFileSync(path.join(venv, "installed.json"), JSON.stringify(installed));
} else if (args[0] === "-I") {
    process.stdout.write(fs.readFileSync(path.join(venv, "installed.json"), "utf8"));
} else {
    process.argv = [process.argv[0], ...args];
    import(pathToFileURL(args[0]).href);
}
`;

    /** A script that records its environment and copies a seed PNG to the output. */
    const SCRIPT = `
import fs from "node:fs";
const [, , seed, record, out] = process.argv;
if (!process.env.VIRTUAL_ENV) process.exit(5);
fs.writeFileSync(record, process.env.VIRTUAL_ENV);
fs.copyFileSync(seed, out);
`;

    let savedPath: string | undefined;
    let savedTmp: string | undefined;
    beforeEach(() => {
        savedPath = process.env.PATH;
        savedTmp = process.env.TMPDIR;
        const bin = path.join(root, "fake-bin");
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "python3"), FAKE_PYTHON, { mode: 0o755 });
        process.env.PATH = `${bin}${path.delimiter}${savedPath ?? ""}`;
        fs.mkdirSync(path.join(root, "tmp"));
        process.env.TMPDIR = path.join(root, "tmp");
    });
    afterEach(() => {
        process.env.PATH = savedPath;
        if (savedTmp === undefined) delete process.env.TMPDIR;
        else process.env.TMPDIR = savedTmp;
    });

    async function recipeWith(requirements: string) {
        fs.mkdirSync(path.join(root, "utils"), { recursive: true });
        fs.writeFileSync(path.join(root, "utils", "draw.mjs"), SCRIPT);
        fs.writeFileSync(path.join(root, "utils", "requirements.txt"), requirements);
        fs.writeFileSync(
            path.join(root, "utils", "seed.png"),
            await sharp({ create: { width: 250, height: 125, channels: 3, background: "#204060" } })
                .png()
                .toBuffer(),
        );
        return recipeOf({
            kind: "drawn",
            address: "demo-none-image-banner",
            format: "png",
            size: { width: 200, height: 100 },
            script: {
                interpreter: "python3",
                file: "utils/draw.mjs",
                args: ["{input:seed}", path.join(root, "venv-used.txt"), "{output}"],
            },
            inputs: { seed: "utils/seed.png" },
            requirements: "utils/requirements.txt",
        });
    }

    it("runs the script in a fresh environment and removes it afterwards", async () => {
        const recipe = await recipeWith("numpy==2.5.5\nPillow==13.0.0\n");
        const result = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config: unpinned(),
            outDir: path.join(root, "o"),
        });
        expect(result.findings).toEqual([]);
        expect(await pixel(result.output!.file, 2, 2)).toEqual([0x20, 0x40, 0x60]);
        const used = fs.readFileSync(path.join(root, "venv-used.txt"), "utf8");
        expect(path.basename(used)).toBe("venv");
        expect(fs.existsSync(used)).toBe(false);
    });

    it("finds an output directory that cannot be created, and removes the environment", async () => {
        const recipe = await recipeWith("numpy==2.5.5\n");
        fs.writeFileSync(path.join(root, "blocked"), "");
        const result = await renderImageRecipe(recipe, "foundry", {
            rootDir: root,
            config: unpinned(),
            outDir: path.join(root, "blocked", "o"),
        });
        expect(result.output).toBeUndefined();
        expect(result.findings).toHaveLength(1);
        expect(result.findings[0]).toMatchObject({ rule: "image-recipe.environment-failed" });
        expect(result.findings[0].message).toContain(
            "demo-none-image-banner (foundry): the output directory cannot be created: ",
        );
        expect(fs.existsSync(path.join(root, "venv-used.txt"))).toBe(false);
        expect(fs.readdirSync(path.join(root, "tmp"))).toEqual([]);
    });

    it.skipIf(process.getuid?.() === 0)(
        "finds a scratch directory that cannot be created, and removes the environment",
        async () => {
            const recipe = await recipeWith("numpy==2.5.5\n");
            const out = path.join(root, "o");
            fs.mkdirSync(out, { mode: 0o555 });
            fs.chmodSync(out, 0o555);
            try {
                const result = await renderImageRecipe(recipe, "foundry", {
                    rootDir: root,
                    config: unpinned(),
                    outDir: out,
                });
                expect(result.output).toBeUndefined();
                expect(result.findings).toHaveLength(1);
                expect(result.findings[0]).toMatchObject({
                    rule: "image-recipe.environment-failed",
                });
                expect(result.findings[0].message).toContain(
                    "demo-none-image-banner (foundry): the script's scratch directory cannot be created: ",
                );
                expect(fs.readdirSync(out)).toEqual([]);
                expect(fs.readdirSync(path.join(root, "tmp"))).toEqual([]);
            } finally {
                fs.chmodSync(out, 0o755);
            }
        },
    );

    it("stops before the script when a version differs or the install fails", async () => {
        for (const [requirements, rule, text] of [
            [
                "drifting==1.0\n",
                "image-recipe.environment-mismatch",
                "drifting is installed at 9.9.9",
            ],
            [
                "unavailable==1.0\n",
                "image-recipe.environment-failed",
                "pip could not install utils/requirements.txt: No matching distribution",
            ],
        ]) {
            const result = await renderImageRecipe(await recipeWith(requirements), "foundry", {
                rootDir: root,
                config: unpinned(),
                outDir: path.join(root, "o"),
            });
            expect(result.output).toBeUndefined();
            expect(result.findings).toHaveLength(1);
            expect(result.findings[0]).toMatchObject({ rule });
            expect(result.findings[0].message).toContain(
                `demo-none-image-banner (foundry): ${text}`,
            );
            expect(fs.existsSync(path.join(root, "venv-used.txt"))).toBe(false);
        }
    });
});

describe("rendering a set of recipes", () => {
    it("renders the rest when one recipe has a finding", async () => {
        const { master, reference } = await writeMaster("oak-door", true);
        const plain = await writeMaster("elm-door", false);
        const refused = recipeOf(base(reference, { address: "demo-none-image-oak" }));
        const fine = recipeOf(base(plain.reference, { address: "demo-none-image-elm" }));
        const { outputs, findings } = await renderImageRecipes([refused, fine], "foundry", {
            rootDir: root,
            config: unpinned(),
            masters: new Map([
                [reference, master],
                [plain.reference, plain.master],
            ]),
            outDir: path.join(root, "o"),
        });
        expect(outputs.map((output) => output.address)).toEqual(["demo-none-image-elm"]);
        expect(findings.map((finding) => finding.rule)).toEqual(["image-recipe.master-ai-refused"]);
    });
});

describe("ink texture and seals", () => {
    const render = async (extra: object, out: string, profile = "foundry", config?: any) => {
        const { master, reference } = await writeMaster("oak-door", false);
        const pinned = config ?? pinFonts();
        return renderImageRecipe(recipeOf(base(reference, extra)), profile, {
            rootDir: root,
            config: pinned,
            masters: [master],
            encodings: config ? undefined : compileEncodings(pinned),
            outDir: path.join(root, out),
        });
    };
    const raw = async (file: string) => (await sharp(file).raw().toBuffer()) as Buffer;
    const changed = (a: Buffer, b: Buffer) => {
        let count = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) count++;
        return count;
    };
    const sum = (a: Buffer) => a.reduce((total, value) => total + value, 0);
    const glyphLayer = (extra: object = {}) =>
        lettering({ lines: [{ codes: ["F1013"] }], encoding: undefined, ...extra });
    const texture = (extra: object = {}) => ({ seed: 7, depth: 0.5, mottleDepth: 0.3, ...extra });
    const seal = (extra: object = {}) => ({
        font: "teng-chou",
        codes: ["F1013"],
        x: 100,
        y: 125,
        width: 90,
        height: 110,
        size: 70,
        color: "#b03e2c",
        seed: 3,
        ...extra,
    });

    it("textures the ink so it lightens in places, the same way each run", async () => {
        const plain = await render({ text: [glyphLayer()] }, "plain");
        const textured = (out: string, seed = 7) =>
            render({ text: [glyphLayer({ texture: texture({ seed }) })] }, out);
        const first = await textured("a");
        const second = await textured("b");
        const other = await textured("c", 8);
        expect(first.findings).toEqual([]);
        expect(first.output!.sha256).toBe(second.output!.sha256);
        expect(first.output!.sha256).not.toBe(plain.output!.sha256);
        expect(first.output!.sha256).not.toBe(other.output!.sha256);
        expect(sum(await raw(first.output!.file))).toBeGreaterThan(
            sum(await raw(plain.output!.file)),
        );
    });

    it("leaves ink with a depth of zero as untextured ink", async () => {
        const without = await render({ text: [glyphLayer()] }, "a");
        const zero = await render(
            { text: [glyphLayer({ texture: { seed: 1, depth: 0, mottleDepth: 0 } })] },
            "b",
        );
        expect(changed(await raw(without.output!.file), await raw(zero.output!.file))).toBe(0);
    });

    it("stamps a seal only inside its box", async () => {
        const none = await render({}, "none");
        const sealed = await render({ seals: [seal()] }, "sealed");
        expect(sealed.findings).toEqual([]);
        expect(
            changed(await raw(none.output!.file), await raw(sealed.output!.file)),
        ).toBeGreaterThan(500);
        expect(await pixel(sealed.output!.file, 5, 5)).toEqual(
            await pixel(none.output!.file, 5, 5),
        );
        expect(await pixel(sealed.output!.file, 195, 245)).toEqual([0, 0, 255]);
        const [r, g, b] = await pixel(sealed.output!.file, 100, 85);
        expect(r).toBeGreaterThan(g);
        expect(r).toBeGreaterThan(b);
    });

    it("differs between an intaglio seal and a relief seal", async () => {
        const intaglio = await render({ seals: [seal({ cut: "intaglio", wear: 0 })] }, "i");
        const relief = await render({ seals: [seal({ cut: "relief", wear: 0 })] }, "r");
        expect(
            changed(await raw(intaglio.output!.file), await raw(relief.output!.file)),
        ).toBeGreaterThan(500);
        // The right edge of the box is paste in both cuts, over the blue ground.
        const ground = await render({}, "n");
        const edge = await pixel(ground.output!.file, 138, 125);
        expect(await pixel(intaglio.output!.file, 138, 125)).not.toEqual(edge);
        expect(await pixel(relief.output!.file, 138, 125)).not.toEqual(edge);
    });

    it("gives every seal shape its own outline, and wears edges by seed", async () => {
        const hashes = new Set<string>();
        for (const shape of ["square", "round", "oval", "cartouche"]) {
            const box = shape === "round" ? { height: 90 } : {};
            const result = await render({ seals: [seal({ shape, ...box })] }, `s-${shape}`);
            expect(result.findings).toEqual([]);
            hashes.add(result.output!.sha256);
        }
        expect(hashes.size).toBe(4);
        const worn = (seed: number, wear: number, out: string) =>
            render({ seals: [seal({ seed, wear })] }, out);
        const a = await worn(1, 0.5, "w1");
        const b = await worn(1, 0.5, "w2");
        const c = await worn(2, 0.5, "w3");
        const d = await worn(1, 0, "w4");
        expect(a.output!.sha256).toBe(b.output!.sha256);
        expect(a.output!.sha256).not.toBe(c.output!.sha256);
        expect(a.output!.sha256).not.toBe(d.output!.sha256);
    });

    it("sets seal text through an encoding, and renders the same bytes twice", async () => {
        const make = (out: string) =>
            render(
                {
                    text: [glyphLayer({ texture: texture() })],
                    seals: [
                        seal({ codes: undefined, text: "ab", encoding: "demo-note-doc-tengenc" }),
                    ],
                },
                out,
                "book",
            );
        const first = await make("one");
        const second = await make("two");
        expect(first.findings).toEqual([]);
        expect(first.output).toMatchObject({ width: 400, height: 500 });
        expect(first.output!.sha256).toBe(second.output!.sha256);
        expect(
            fs.readFileSync(first.output!.file).equals(fs.readFileSync(second.output!.file)),
        ).toBe(true);
    });

    it("reports one unresolved encoding across text layers and seals", async () => {
        const result = await render(
            {
                text: [lettering({ encoding: "absent" }), lettering({ encoding: "doc-absent" })],
                seals: [seal({ codes: undefined, text: "ab", encoding: "demo-note-doc-absent" })],
            },
            "missing",
        );
        expect(result.output).toBeUndefined();
        expect(result.findings).toEqual([
            expect.objectContaining({
                rule: "image-recipe.encoding-unknown",
                severity: "warning",
                message: expect.stringContaining("absent"),
            }),
        ]);
    });

    it("finds a seal with no fonts pin, an unknown face, an unknown encoding and a missing glyph", async () => {
        const noPin = await render({ seals: [seal()] }, "a", "foundry", unpinned());
        expect(noPin.findings[0]).toMatchObject({ rule: "image-recipe.fonts-pin-missing" });
        const face = await render({ seals: [seal({ font: "no-such-face" })] }, "b");
        expect(face.findings[0]).toMatchObject({ rule: "image-recipe.font-unknown" });
        expect(face.findings[0].message).toContain("seals[0].font");
        const encoding = await render(
            { seals: [seal({ codes: undefined, text: "ab", encoding: "demo-note-doc-absent" })] },
            "c",
        );
        expect(encoding.findings[0]).toMatchObject({ rule: "image-recipe.encoding-unknown" });
        const failing = await render(
            { seals: [seal({ codes: undefined, text: "az", encoding: "demo-note-doc-tengenc" })] },
            "d",
        );
        expect(failing.findings[0]).toMatchObject({ rule: "image-recipe.encoding-failed" });
        const glyph = await render({ seals: [seal({ codes: ["E000"] })] }, "e");
        expect(glyph.findings[0]).toMatchObject({ rule: "image-recipe.glyph-missing" });
        expect(glyph.output).toBeUndefined();
    });
});

describe("lettering effects", () => {
    const render = async (extra: object, out: string, profile = "foundry") => {
        const { master, reference } = await writeMaster("oak-door", false);
        const pinned = pinFonts();
        return renderImageRecipe(recipeOf(base(reference, extra)), profile, {
            rootDir: root,
            config: pinned,
            masters: [master],
            encodings: compileEncodings(pinned),
            outDir: path.join(root, out),
        });
    };
    const raw = async (file: string) => (await sharp(file).raw().toBuffer()) as Buffer;
    const changed = (a: Buffer, b: Buffer) => {
        let count = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) count++;
        return count;
    };
    /** The box of near-black pixels, and how many there are. */
    const inkBox = async (file: string) => {
        const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
        let left = info.width;
        let right = -1;
        let top = info.height;
        let bottom = -1;
        let count = 0;
        for (let y = 0; y < info.height; y++)
            for (let x = 0; x < info.width; x++) {
                const at = (y * info.width + x) * info.channels;
                if (data[at] < 100 && data[at + 1] < 100 && data[at + 2] < 100) {
                    count++;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
            }
        return { left, right, top, bottom, count };
    };
    const glyphs = (extra: object = {}) =>
        lettering({
            lines: [{ codes: ["F1013", "F1013"] }],
            encoding: undefined,
            size: 40,
            step: 50,
            x: 60,
            y: 125,
            direction: "horizontal",
            pitch: 60,
            ...extra,
        });
    const jitter = (extra: object = {}) => ({
        seed: 5,
        size: 0.2,
        rotation: 10,
        density: [0.6, 1],
        offsetX: 3,
        offsetY: 3,
        ...extra,
    });
    const chip = (extra: object = {}) => ({ seed: 9, depth: 0.8, wander: 1, ...extra });
    const warp = (extra: object = {}) => ({
        quad: [
            [30, 60],
            [30, 110],
            [170, 150],
            [170, 90],
        ],
        width: 140,
        height: 50,
        ...extra,
    });
    const warped = (extra: object = {}) =>
        glyphs({ x: 20, y: 25, size: 40, step: 50, warp: warp(), ...extra });
    const inkOf = async (extra: object, out: string) =>
        inkBox((await render({ text: [glyphs(extra)] }, out)).output!.file);

    it("jitters each glyph the same way in each run, and by seed", async () => {
        const plain = await render({ text: [glyphs()] }, "plain");
        const make = (out: string, seed = 5) =>
            render({ text: [glyphs({ jitter: jitter({ seed }) })] }, out);
        const first = await make("a");
        const second = await make("b");
        const other = await make("c", 6);
        expect(first.findings).toEqual([]);
        expect(first.output!.sha256).toBe(second.output!.sha256);
        expect(first.output!.sha256).not.toBe(plain.output!.sha256);
        expect(first.output!.sha256).not.toBe(other.output!.sha256);
        expect(
            changed(await raw(first.output!.file), await raw(plain.output!.file)),
        ).toBeGreaterThan(0);
    });

    it("moves a glyph no farther than its offset", async () => {
        const still = await inkOf({}, "still");
        const moved = await inkOf({ jitter: { seed: 2, offsetX: 4, offsetY: 4 } }, "moved");
        expect(Math.abs(moved.left - still.left)).toBeLessThanOrEqual(5);
        expect(Math.abs(moved.top - still.top)).toBeLessThanOrEqual(5);
        expect(moved.count).toBeGreaterThan(0);
    });

    it("blurs a brush glyph and lifts its density with gain", async () => {
        const sharpInk = (await inkOf({ jitter: { seed: 1 } }, "sharp")).count;
        const blurry = (await inkOf({ jitter: { seed: 1, blur: 2 } }, "blur")).count;
        const boosted = (await inkOf({ jitter: { seed: 1, blur: 2, gain: 1.6 } }, "gain")).count;
        expect(blurry).toBeLessThan(sharpInk);
        expect(boosted).toBeGreaterThan(blurry);
    });

    it("thickens strokes by the weight", async () => {
        const none = (await inkOf({ weight: 0 }, "w0")).count;
        const some = (await inkOf({ weight: 1 }, "w1")).count;
        const more = (await inkOf({ weight: 2.5 }, "w2")).count;
        expect(some).toBeGreaterThan(none);
        expect(more).toBeGreaterThan(some);
    });

    it("warps a layer onto a quad and leaves the rest of the picture alone", async () => {
        const none = await render({}, "none");
        const make = (out: string) => render({ text: [warped()] }, out);
        const first = await make("a");
        const second = await make("b");
        expect(first.findings).toEqual([]);
        expect(first.output!.sha256).toBe(second.output!.sha256);
        const before = await sharp(none.output!.file).raw().toBuffer({ resolveWithObject: true });
        const after = await sharp(first.output!.file).raw().toBuffer({ resolveWithObject: true });
        let inside = 0;
        let outside = 0;
        for (let y = 0; y < before.info.height; y++)
            for (let x = 0; x < before.info.width; x++) {
                const at = (y * before.info.width + x) * before.info.channels;
                if (before.data[at] === after.data[at]) continue;
                if (x >= 29 && x <= 171 && y >= 59 && y <= 151) inside++;
                else outside++;
            }
        expect(outside).toBe(0);
        expect(inside).toBeGreaterThan(0);
    });

    it("slants the lettering with the quad", async () => {
        const levelQuad = [
            [30, 80],
            [30, 130],
            [170, 130],
            [170, 80],
        ];
        const level = await inkBox(
            (await render({ text: [warped({ warp: warp({ quad: levelQuad }) })] }, "level")).output!
                .file,
        );
        const slanted = await inkBox((await render({ text: [warped()] }, "slant")).output!.file);
        expect(level.bottom - level.top).toBeLessThan(slanted.bottom - slanted.top);
    });

    it("carves chipped edges and a lip, the same way each run", async () => {
        const plain = await render({ text: [glyphs()] }, "plain");
        const make = (out: string, extra: object = {}) =>
            render({ text: [glyphs({ chip: chip(extra) })] }, out);
        const first = await make("a");
        const second = await make("b");
        const other = await make("c", { seed: 10 });
        const lipped = await make("d", { lip: { color: "#00ff00", offset: 2, opacity: 1 } });
        expect(first.findings).toEqual([]);
        expect(first.output!.sha256).toBe(second.output!.sha256);
        expect(first.output!.sha256).not.toBe(plain.output!.sha256);
        expect(first.output!.sha256).not.toBe(other.output!.sha256);
        const eaten =
            (await inkBox(plain.output!.file)).count - (await inkBox(first.output!.file)).count;
        expect(eaten).toBeGreaterThan(0);
        const { data, info } = await sharp(lipped.output!.file)
            .raw()
            .toBuffer({ resolveWithObject: true });
        let green = 0;
        for (let i = 0; i < data.length; i += info.channels)
            if (data[i + 1] > 200 && data[i] < 100 && data[i + 2] < 100) green++;
        expect(green).toBeGreaterThan(0);
    });

    it("carves a warped layer with a lip, jitter and texture, the same way each run", async () => {
        const make = (out: string) =>
            render(
                {
                    text: [
                        warped({
                            chip: chip({ lip: { color: "#e8e4da" } }),
                            jitter: jitter(),
                            texture: { seed: 3 },
                        }),
                    ],
                },
                out,
            );
        const first = await make("a");
        const second = await make("b");
        expect(first.findings).toEqual([]);
        expect(first.output!.sha256).toBe(second.output!.sha256);
    });

    it("centres each glyph's ink box in its cell when asked", async () => {
        const column = { direction: "vertical", x: 100, y: 30 };
        const ink = await inkOf({ ...column, centering: "ink" }, "i");
        expect(ink.count).toBeGreaterThan(0);
        expect(Math.abs((ink.left + ink.right) / 2 - 100)).toBeLessThanOrEqual(1.5);
        const row = await inkOf({ centering: "ink", lines: [{ codes: ["F1013"] }] }, "r");
        expect(Math.abs((row.left + row.right) / 2 - 85)).toBeLessThanOrEqual(1.5);
        expect(Math.abs((row.top + row.bottom) / 2 - 125)).toBeLessThanOrEqual(1.5);
    });

    it("spaces a line by advance width across its span", async () => {
        const stepped = await inkOf({}, "step");
        const spread = await inkOf({ spacing: "advance", span: 120 }, "adv");
        expect(spread.left).toBeGreaterThanOrEqual(58);
        expect(spread.right).toBeLessThanOrEqual(182);
        expect(`${spread.left},${spread.right}`).not.toBe(`${stepped.left},${stepped.right}`);
    });
});

describe("lettering effect schema", () => {
    const check = (extra: object) =>
        validateImageRecipe(
            {
                kind: "composed",
                address: "demo-none-image-door",
                size: { width: 200, height: 250 },
                master: `assets/masters/non-ai/oak-door.png#sha256:${"a".repeat(64)}`,
                text: [lettering(extra)],
            },
            { file: "door.yaml", contentPackage: "demo" },
        );
    const rules = (extra: object) => check(extra).findings.map((found) => found.rule);

    it("accepts every effect and fills its defaults", () => {
        const { recipe, findings } = check({
            weight: 1.5,
            centering: "ink",
            direction: "horizontal",
            spacing: "advance",
            span: 120,
            jitter: { seed: 1, rotation: 2, density: [0.8, 1] },
            chip: { seed: 2, lip: { color: "#E8E4DA" } },
            warp: {
                quad: [
                    [10, 10],
                    [10, 50],
                    [90, 60],
                    [90, 20],
                ],
                width: 80,
                height: 40,
            },
        });
        expect(findings).toEqual([]);
        const layer = recipe!.text![0];
        expect(layer).toMatchObject({ weight: 1.5, centering: "ink", spacing: "advance" });
        expect(layer.jitter).toMatchObject({ size: 0, blur: 0, gain: 1, density: [0.8, 1] });
        expect(layer.chip).toMatchObject({ depth: 0.5, bite: [0.6, 1] });
        expect(layer.chip!.lip).toEqual({ color: "#e8e4da", opacity: 0.6, offset: 1 });
    });

    it("defaults a layer to the face's metrics, step spacing and no effects", () => {
        const { recipe } = check({});
        expect(recipe!.text![0]).toMatchObject({
            weight: 0,
            centering: "metrics",
            spacing: "step",
        });
        expect(recipe!.text![0].jitter).toBeUndefined();
    });

    it("finds values outside their ranges and unknown keys", () => {
        expect(rules({ weight: -1 })).toEqual(["image-recipe.value-invalid"]);
        expect(rules({ centering: "middle" })).toEqual(["image-recipe.value-invalid"]);
        expect(rules({ jitter: { size: 0.1 } })).toEqual(["image-recipe.key-required"]);
        expect(rules({ jitter: { seed: 1, rotation: 90 } })).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules({ jitter: { seed: 1, density: [0.9, 0.5] } })).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules({ jitter: { seed: 1, blurr: 1 } })).toEqual(["image-recipe.key-unknown"]);
        expect(rules({ chip: { seed: 1, depth: 2 } })).toEqual(["image-recipe.value-invalid"]);
        expect(rules({ chip: { seed: 1, bite: [0.9, 0.2] } })).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules({ chip: { seed: 1, lip: {} } })).toEqual(["image-recipe.key-required"]);
    });

    it("finds spacing and span that do not go together", () => {
        expect(rules({ spacing: "advance", span: 100 })).toEqual(["image-recipe.value-invalid"]);
        expect(rules({ direction: "horizontal", spacing: "advance" })).toEqual([
            "image-recipe.key-required",
        ]);
        expect(rules({ span: 100 })).toEqual(["image-recipe.value-invalid"]);
    });

    it("finds a warp quad that is malformed, bent, flat or outside the size", () => {
        const quad = (corners: number[][]) => ({ warp: { quad: corners, width: 10, height: 10 } });
        expect(rules(quad([[0, 0]]))).toEqual(["image-recipe.value-invalid"]);
        expect(
            rules(
                quad([
                    [0, 0],
                    [0, 50],
                    [50, 50],
                    [50, 0],
                ]),
            ),
        ).toEqual([]);
        expect(
            rules(
                quad([
                    [0, 0],
                    [0, 50],
                    [50, 0],
                    [50, 50],
                ]),
            ),
        ).toEqual(["image-recipe.value-invalid"]);
        expect(
            rules(
                quad([
                    [0, 0],
                    [0, 0],
                    [0, 0],
                    [0, 0],
                ]),
            ),
        ).toEqual(["image-recipe.value-invalid"]);
        expect(
            rules(
                quad([
                    [0, 0],
                    [0, 50],
                    [250, 50],
                    [250, 0],
                ]),
            ),
        ).toEqual(["image-recipe.warp-outside"]);
        expect(rules({ warp: { width: 10 } })).toEqual([
            "image-recipe.key-required",
            "image-recipe.key-required",
        ]);
    });
});
