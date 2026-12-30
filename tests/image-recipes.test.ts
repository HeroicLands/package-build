/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Image recipes: shape and configuration.** A recipe is a YAML or JSON
 * mapping that names the image it makes and says how to derive it. Validation
 * reports findings with registered rule codes, and the `images` configuration
 * states where recipes live and how large each resolution class renders.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { defineConfig } from "../content-config.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { DEFAULT_IMAGE_SIZES, renderedSize } from "../engine/image-sizes.mjs";
import { minimal as sample } from "./helpers/configuration-surface";
import { loadImageRecipes, validateImageRecipe } from "../engine/image-recipes.mjs";

const SHA = "a".repeat(64);
const MASTER = `assets/masters/non-ai/oak-door.png#sha256:${SHA}`;

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function scratch(): string {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "image-recipes-")));
    roots.push(root);
    return root;
}

const composed = (extra: object = {}) => ({
    kind: "composed",
    address: "demo-none-image-door",
    size: { width: 100, height: 125 },
    master: MASTER,
    ...extra,
});

const layer = (extra: object = {}) => ({
    font: "teng-chou",
    lines: ["ab"],
    direction: "vertical",
    x: 50,
    y: 10,
    size: 20,
    pitch: 24,
    color: "#102030",
    ...extra,
});

const check = (value: unknown, rootDir?: string) =>
    validateImageRecipe(value, { file: "door.yaml", contentPackage: "demo", rootDir });

const rules = (value: unknown, rootDir?: string) =>
    check(value, rootDir).findings.map((finding) => finding.rule);

describe("a composed recipe", () => {
    it("is read with its defaults filled in", () => {
        const { recipe, findings } = check(
            composed({ crop: { left: 1, top: 2, width: 80, height: 100 }, text: [layer()] }),
        );
        expect(findings).toEqual([]);
        expect(recipe).toMatchObject({
            kind: "composed",
            address: "demo-none-image-door",
            name: "door",
            format: "webp",
            quality: 85,
            profiles: ["foundry", "website", "book"],
            size: { width: 100, height: 125 },
            master: { path: "assets/masters/non-ai/oak-door.png", sha256: SHA },
            crop: { left: 1, top: 2, width: 80, height: 100 },
        });
        expect(recipe?.text?.[0]).toMatchObject({
            encoding: "default",
            progression: "rtl",
            step: 20,
            opacity: 1,
            blend: "over",
            color: "#102030",
            lines: [{ text: "ab" }],
        });
    });

    it("reads explicit code points as a line", () => {
        const { recipe, findings } = check(
            composed({ text: [layer({ lines: [{ codes: ["F1013", "f1014"] }] })] }),
        );
        expect(findings).toEqual([]);
        expect(recipe?.text?.[0].lines).toEqual([{ codes: [0xf1013, 0xf1014] }]);
    });

    it("refuses a master that is not a path and a checksum", () => {
        expect(rules(composed({ master: "assets/masters/non-ai/oak-door.png" }))).toEqual([
            "image-recipe.master-reference-invalid",
        ]);
        expect(rules(composed({ master: `images/oak.png#sha256:${SHA}` }))).toEqual([
            "image-recipe.master-reference-invalid",
        ]);
    });

    it("refuses an address that is not the building package's image address", () => {
        for (const address of [
            "other-none-image-door",
            "demo-none-icon-door",
            "demo-sohl-image-door",
            "door",
        ])
            expect(rules(composed({ address }))).toEqual(["image-recipe.address-invalid"]);
    });

    it("names every missing key, unknown key and bad value", () => {
        expect(rules({ kind: "composed" })).toEqual([
            "image-recipe.key-required",
            "image-recipe.key-required",
            "image-recipe.key-required",
        ]);
        expect(rules(composed({ colour: 1 }))).toEqual(["image-recipe.key-unknown"]);
        expect(rules(composed({ format: "jpeg" }))).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ format: "png", quality: 80 }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules(composed({ quality: 101 }))).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ profiles: ["print"] }))).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ profiles: ["book", "book"] }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules(composed({ size: { width: 0, height: 5 } }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules(composed({ size: [1, 2] }))).toEqual(["image-recipe.object-invalid"]);
        expect(rules(composed({ crop: { left: 0, top: 0, width: 5 } }))).toEqual([
            "image-recipe.key-required",
        ]);
        expect(rules(composed({ text: "ab" }))).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ text: ["ab"] }))).toEqual(["image-recipe.object-invalid"]);
        expect(rules(composed({ text: [layer({ color: "red" })] }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules(composed({ text: [layer({ blend: "screen" })] }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules(composed({ text: [layer({ opacity: 0 })] }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(
            rules(composed({ text: [layer({ direction: "horizontal", progression: "ltr" })] })),
        ).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ text: [layer({ lines: [{ codes: ["xyz"] }] })] }))).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(rules(composed({ text: [layer({ font: undefined })] }))).toEqual([
            "image-recipe.key-required",
        ]);
    });

    it("names the kind it cannot read", () => {
        expect(rules({ address: "demo-none-image-door" })).toEqual(["image-recipe.key-required"]);
        expect(rules({ kind: "painted" })).toEqual(["image-recipe.kind-unknown"]);
        expect(rules("door")).toEqual(["image-recipe.object-invalid"]);
    });

    it("puts the recipe's address in each message", () => {
        const [problem] = check(composed({ format: "gif" })).findings;
        expect(problem.message).toMatch(/^demo-none-image-door: /u);
        expect(problem).toMatchObject({ file: "door.yaml", severity: "error" });
    });
});

const seal = (extra: object = {}) => ({
    font: "teng-chou",
    text: "ab",
    x: 50,
    y: 60,
    width: 30,
    height: 50,
    size: 20,
    color: "#B03E2C",
    ...extra,
});

describe("an ink texture", () => {
    it("is read with its defaults filled in", () => {
        const { recipe, findings } = check(
            composed({ text: [layer({ texture: { seed: 4213, depth: 0.4 } })] }),
        );
        expect(findings).toEqual([]);
        expect(recipe!.text![0].texture).toEqual({
            seed: 4213,
            grain: 1,
            depth: 0.4,
            mottle: 12,
            mottleDepth: 0.15,
        });
        expect(check(composed({ text: [layer()] })).recipe!.text![0].texture).toBeUndefined();
    });

    it("names a missing seed, an unknown key and a bad value", () => {
        const texturing = (texture: unknown) => rules(composed({ text: [layer({ texture })] }));
        expect(texturing({})).toEqual(["image-recipe.key-required"]);
        expect(texturing({ seed: 1, speckle: 1 })).toEqual(["image-recipe.key-unknown"]);
        expect(texturing({ seed: 1.5 })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing({ seed: -1 })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing({ seed: 2 ** 32 })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing({ seed: 1, depth: 1.5 })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing({ seed: 1, mottleDepth: -0.1 })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing({ seed: 1, grain: 0 })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing({ seed: 1, mottle: "wide" })).toEqual(["image-recipe.value-invalid"]);
        expect(texturing("rough")).toEqual(["image-recipe.object-invalid"]);
    });
});

describe("a seal", () => {
    it.each(["bad address", "demo-none-image-door", "demo-note-doc-", 123, null])(
        "rejects malformed encoding %s on seals and text",
        (encoding) => {
            const { recipe, findings } = check(
                composed({ text: [layer({ encoding })], seals: [seal({ encoding })] }),
            );
            expect(recipe).toBeNull();
            expect(findings).toEqual([
                expect.objectContaining({
                    rule: "image-recipe.value-invalid",
                    severity: "error",
                    message: expect.stringContaining("text[0].encoding"),
                }),
                expect.objectContaining({
                    rule: "image-recipe.value-invalid",
                    severity: "error",
                    message: expect.stringContaining("seals[0].encoding"),
                }),
            ]);
        },
    );

    it("is read with its defaults filled in", () => {
        const { recipe, findings } = check(composed({ seals: [seal()] }));
        expect(findings).toEqual([]);
        expect(recipe!.seals).toEqual([
            {
                font: "teng-chou",
                encoding: "default",
                line: { text: "ab" },
                x: 50,
                y: 60,
                width: 30,
                height: 50,
                shape: "square",
                cut: "intaglio",
                size: 20,
                color: "#b03e2c",
                opacity: 0.9,
                wear: 0.3,
                seed: 0,
            },
        ]);
    });

    it("reads explicit code points, and every shape and cut", () => {
        const { recipe, findings } = check(
            composed({
                seals: [
                    seal({ text: undefined, codes: ["F1013", "F1014"], shape: "cartouche" }),
                    seal({ shape: "round", height: 30, cut: "relief", wear: 0, seed: 9 }),
                    seal({ shape: "oval" }),
                ],
            }),
        );
        expect(findings).toEqual([]);
        expect(recipe!.seals![0].line).toEqual({ codes: [0xf1013, 0xf1014] });
        expect(recipe!.seals!.map((entry) => entry.shape)).toEqual(["cartouche", "round", "oval"]);
        expect(recipe!.seals![1]).toMatchObject({ cut: "relief", wear: 0, seed: 9 });
    });

    it("names every missing key, unknown key and bad value", () => {
        const sealing = (extra: object) => rules(composed({ seals: [seal(extra)] }));
        expect(sealing({ font: undefined })).toEqual(["image-recipe.key-required"]);
        expect(sealing({ text: undefined })).toEqual(["image-recipe.key-required"]);
        expect(sealing({ codes: ["F1013"] })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ text: "" })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ text: undefined, codes: ["xyz"] })).toEqual([
            "image-recipe.value-invalid",
        ]);
        expect(sealing({ glow: 1 })).toEqual(["image-recipe.key-unknown"]);
        expect(sealing({ shape: "star" })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ shape: "round" })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ cut: "embossed" })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ color: "red" })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ opacity: 0 })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ wear: 2 })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ seed: 0.5 })).toEqual(["image-recipe.value-invalid"]);
        expect(sealing({ width: 0 })).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ seals: "stamp" }))).toEqual(["image-recipe.value-invalid"]);
        expect(rules(composed({ seals: ["stamp"] }))).toEqual(["image-recipe.object-invalid"]);
    });

    it("must lie inside the recipe's size", () => {
        const sealing = (extra: object) => rules(composed({ seals: [seal(extra)] }));
        expect(sealing({ x: 10 })).toEqual(["image-recipe.seal-outside"]);
        expect(sealing({ y: 120 })).toEqual(["image-recipe.seal-outside"]);
        expect(sealing({ x: 85, y: 100 })).toEqual([]);
    });

    it("belongs to a composed recipe", () => {
        const drawn = {
            kind: "drawn",
            address: "demo-none-image-door",
            size: { width: 10, height: 10 },
            script: { interpreter: "node", file: "x.mjs" },
            seals: [],
        };
        expect(rules(drawn)).toContain("image-recipe.key-unknown");
    });
});

describe("a drawn recipe", () => {
    const drawn = (extra: object = {}) => ({
        kind: "drawn",
        address: "demo-none-image-banner",
        size: { width: 200, height: 100 },
        script: {
            interpreter: "node",
            file: "utils/draw.mjs",
            args: ["{input:seed}", "{width}", "{height}", "{output}", "{font:teng-chou}"],
        },
        inputs: { seed: "utils/seed.json" },
        fonts: ["teng-chou"],
        ...extra,
    });

    function packageRoot(): string {
        const root = scratch();
        fs.mkdirSync(path.join(root, "utils"));
        fs.writeFileSync(path.join(root, "utils", "draw.mjs"), "");
        fs.writeFileSync(path.join(root, "utils", "draw.py"), "");
        fs.writeFileSync(path.join(root, "utils", "seed.json"), "{}");
        fs.writeFileSync(path.join(root, "utils", "requirements.txt"), "");
        return root;
    }

    it("is read with its script, inputs and fonts", () => {
        const root = packageRoot();
        const python = { ...drawn().script, interpreter: "python3", file: "utils/draw.py" };
        const { recipe, findings } = check(
            drawn({ script: python, requirements: "utils/requirements.txt" }),
            root,
        );
        expect(findings).toEqual([]);
        expect(recipe).toMatchObject({
            kind: "drawn",
            name: "banner",
            script: { interpreter: "python3", file: "utils/draw.py" },
            requirements: "utils/requirements.txt",
            inputs: { seed: "utils/seed.json" },
            fonts: ["teng-chou"],
        });
    });

    it("refuses an interpreter outside the closed set", () => {
        const root = packageRoot();
        const script = { interpreter: "bash", file: "utils/draw.mjs" };
        expect(rules(drawn({ script }), root)).toEqual(["image-recipe.value-invalid"]);
    });

    it("refuses a path that leaves the package root, and a file that is not there", () => {
        const root = packageRoot();
        const script = { interpreter: "node", file: "../draw.mjs" };
        expect(rules(drawn({ script }), root)).toEqual(["image-recipe.script-path-invalid"]);
        expect(rules(drawn({ inputs: { seed: "/etc/passwd" } }), root)).toContain(
            "image-recipe.script-path-invalid",
        );
        const absent = { interpreter: "node", file: "utils/none.mjs" };
        expect(rules(drawn({ script: absent }), root)).toEqual(["image-recipe.input-missing"]);
        const missing = validateImageRecipe(drawn({ script: absent }), {
            file: "recipe.yaml",
            rootDir: root,
        });
        expect(missing.recipe).toBeNull();
        expect(missing.findings).toEqual([
            expect.objectContaining({ rule: "image-recipe.input-missing", severity: "warning" }),
        ]);
        const python = { ...drawn().script, interpreter: "python3", file: "utils/draw.py" };
        expect(rules(drawn({ script: python, requirements: "utils/none.txt" }), root)).toEqual([
            "image-recipe.input-missing",
        ]);
    });

    it("warns once when a declared input used by the script is missing", () => {
        const root = packageRoot();
        const script = { interpreter: "node", file: "utils/draw.mjs", args: ["{input:seed}"] };
        const result = validateImageRecipe(
            drawn({ script, inputs: { seed: "utils/missing.dat" } }),
            {
                file: "recipe.yaml",
                rootDir: root,
            },
        );
        expect(result.recipe).toBeNull();
        expect(result.findings).toEqual([
            expect.objectContaining({ rule: "image-recipe.input-missing", severity: "warning" }),
        ]);
    });

    it("refuses a placeholder the recipe does not declare", () => {
        const root = packageRoot();
        const script = { interpreter: "node", file: "utils/draw.mjs", args: ["{input:other}"] };
        expect(rules(drawn({ script }), root)).toEqual(["image-recipe.script-placeholder-unknown"]);
        const colour = { interpreter: "node", file: "utils/draw.mjs", args: ["{colour}"] };
        expect(rules(drawn({ script: colour }), root)).toEqual([
            "image-recipe.script-placeholder-unknown",
        ]);
        const face = { interpreter: "node", file: "utils/draw.mjs", args: ["{font:serif}"] };
        expect(rules(drawn({ script: face }), root)).toEqual([
            "image-recipe.script-placeholder-unknown",
        ]);
    });

    it("refuses master and text keys, which belong to a composed recipe", () => {
        const root = packageRoot();
        expect(rules(drawn({ master: MASTER }), root)).toEqual(["image-recipe.key-unknown"]);
    });
});

describe("loading recipe files", () => {
    it("reads YAML and JSON in path order, and reports a repeated address", () => {
        const root = scratch();
        const dir = path.join(root, "recipes");
        fs.mkdirSync(dir);
        const yaml = (name: string, address: string) =>
            fs.writeFileSync(
                path.join(dir, name),
                `kind: composed\naddress: ${address}\nsize: { width: 10, height: 10 }\nmaster: ${MASTER}\n`,
            );
        yaml("a.yaml", "demo-none-image-one");
        yaml("b.yml", "demo-none-image-two");
        fs.writeFileSync(
            path.join(dir, "c.json"),
            JSON.stringify(composed({ address: "demo-none-image-three" })),
        );
        yaml("d.yaml", "demo-none-image-two");
        fs.writeFileSync(path.join(dir, "notes.txt"), "not a recipe");
        const { recipes, findings } = loadImageRecipes(dir, { contentPackage: "demo" });
        expect(recipes.map((recipe) => recipe.name)).toEqual(["one", "three"]);
        expect(findings.map((finding) => [path.basename(finding.file), finding.rule])).toEqual([
            ["b.yml", "image-recipe.address-duplicate"],
            ["d.yaml", "image-recipe.address-duplicate"],
        ]);
    });

    it("reports a file that is not a mapping or cannot be parsed", () => {
        const root = scratch();
        fs.writeFileSync(path.join(root, "bad.yaml"), "kind: [unclosed\n");
        fs.writeFileSync(path.join(root, "list.yaml"), "- a\n- b\n");
        const { recipes, findings } = loadImageRecipes(root);
        expect(recipes).toEqual([]);
        expect(findings.map((finding) => finding.rule).sort()).toEqual([
            "image-recipe.file-unreadable",
            "image-recipe.object-invalid",
        ]);
    });

    it("finds no recipes in a directory that does not exist", () => {
        expect(loadImageRecipes(path.join(scratch(), "absent"))).toEqual({
            recipes: [],
            findings: [],
        });
    });
});

describe("the rule codes", () => {
    it("are registered, owned by tooling, and not waivable", () => {
        const registry = createPackageDiagnosticRuleRegistry();
        const codes = [
            "image-recipe.file-unreadable",
            "image-recipe.object-invalid",
            "image-recipe.key-unknown",
            "image-recipe.key-required",
            "image-recipe.value-invalid",
            "image-recipe.kind-unknown",
            "image-recipe.address-invalid",
            "image-recipe.address-duplicate",
            "image-recipe.script-path-invalid",
            "image-recipe.script-placeholder-unknown",
            "image-recipe.input-missing",
            "image-recipe.master-reference-invalid",
            "image-recipe.master-path-unknown",
            "image-recipe.master-checksum-mismatch",
            "image-recipe.master-ai-refused",
            "image-recipe.crop-outside",
            "image-recipe.crop-aspect",
            "image-recipe.seal-outside",
            "image-recipe.fonts-pin-missing",
            "image-recipe.fonts-unfetched",
            "image-recipe.font-unknown",
            "image-recipe.font-unreadable",
            "image-recipe.encoding-unknown",
            "image-recipe.encoding-failed",
            "image-recipe.glyph-missing",
            "image-recipe.requirements-invalid",
            "image-recipe.environment-failed",
            "image-recipe.environment-mismatch",
            "image-recipe.script-failed",
            "image-recipe.script-output-invalid",
            "image-recipe.render-failed",
        ];
        for (const code of codes) {
            expect(registry.has(code), code).toBe(true);
            expect(registry.owners(code)).toEqual(["tooling"]);
            expect(registry.waivable(code)).toBe(false);
        }
        expect(registry.has("config.images-long-edge-range")).toBe(true);
    });
});

describe("the `images` configuration", () => {
    const minimal = (images?: unknown) =>
        defineConfig(
            sample({ rootDir: scratch(), ...(images === undefined ? {} : { images }) }) as never,
        );

    it("defaults the recipes directory and the two resolution sizes", () => {
        const config = minimal();
        expect(config.images.recipes).toBe(path.join(config.rootDir, "assets/image-recipes"));
        expect(config.images.sizes).toEqual({
            screen: { longEdge: 1152 },
            book: { longEdge: 2304 },
        });
        expect(config.images.sizes).toEqual(DEFAULT_IMAGE_SIZES);
    });

    it("takes a recipes directory and a size for either class", () => {
        const config = minimal({ recipes: "art/recipes", sizes: { book: { longEdge: 3000 } } });
        expect(config.images.recipes).toBe(path.join(config.rootDir, "art/recipes"));
        expect(config.images.sizes).toEqual({
            screen: { longEdge: 1152 },
            book: { longEdge: 3000 },
        });
    });

    it("refuses an unknown key, an absolute directory and a size out of range", () => {
        const refused = (images: unknown) => {
            try {
                minimal(images);
            } catch (error) {
                return error as { rule?: string; field?: string };
            }
            return {};
        };
        expect(refused({ colour: 1 })).toMatchObject({ rule: "config.unknown-key" });
        expect(refused({ sizes: { print: {} } })).toMatchObject({ rule: "config.unknown-key" });
        expect(refused({ recipes: "/abs" })).toMatchObject({ rule: "config.path-relative" });
        expect(refused({ sizes: { screen: { longEdge: 1.5 } } })).toMatchObject({
            rule: "config.positive-integer",
        });
        expect(refused({ sizes: { screen: { longEdge: 8 } } })).toMatchObject({
            rule: "config.images-long-edge-range",
            field: "images.sizes.screen.longEdge",
        });
        expect(refused({ sizes: { book: { longEdge: 99999 } } })).toMatchObject({
            rule: "config.images-long-edge-range",
        });
        expect(refused("art")).toMatchObject({ rule: "config.mapping" });
    });

    it("sizes an image from its long edge and keeps its aspect", () => {
        expect(renderedSize({ width: 896, height: 1152 }, "screen")).toMatchObject({
            width: 896,
            height: 1152,
        });
        expect(renderedSize({ width: 1152, height: 896 }, "book")).toMatchObject({
            width: 2304,
            height: 1792,
        });
        expect(
            renderedSize({ width: 100, height: 40 }, "screen", { screen: { longEdge: 50 } }),
        ).toMatchObject({ width: 50, height: 20, scale: 0.5 });
    });
});
