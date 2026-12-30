/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Image recipes in the builds.** A recipe is a picture the build derives, so
 * it has an address notes name, a provenance record the recipe supplies, a
 * render under the Foundry profile in the system package, a render under the
 * website profile in the ZIP and a render under the book profile in a scratch
 * directory. The fixtures are small synthetic packages.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import YAML from "yaml";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeSvgProvenance } from "../engine/art-provenance.mjs";
import { stagePackageBuildAssets } from "../engine/build-assets.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { collectArtMasters } from "../engine/art-masters.mjs";
import {
    hasImageRecipes,
    recipeAssetRecords,
    recipeHeader,
    recipesFor,
    renderRecipeSet,
} from "../engine/image-recipe-build.mjs";
import { loadConfiguredImageRecipes } from "../engine/image-recipes.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { shippingAssetRecords } from "../engine/art-masters.mjs";
import { planWebsiteImages, readWebsiteZip, writeWebsiteZip } from "../engine/website-images.mjs";
import { buildPdf } from "../engine/pdf-build.mjs";
import { pinnedFontsDir } from "../engine/fonts-pin.mjs";
import { artPathname, assetAddressIndex } from "../engine/art-fields.mjs";
import { note } from "./content-session-fixture";

const roots: string[] = [];
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const HEADER = [
    "# SPDX-License-Identifier: CC-BY-SA-4.0",
    "#",
    "# The Oak Door, with a line of verse. It is set in two columns.",
    "# Work: the verse.",
    "# Rights: CC-BY-SA-4.0.",
    "",
].join("\n");

/** A 400 by 500 SVG master with a creator, a licence and an AI status, and no address. */
async function master(ai: boolean, creator = ["Painter"], license = "CC0-1.0") {
    const drawing = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><title>Door</title><rect width="400" height="500" fill="#884422"/></svg>',
    );
    const text = Buffer.from(
        writeSvgProvenance(drawing, {
            address: "sample-none-image-placeholder",
            subject: "graphic",
            creator,
            rights: "Public domain",
            license,
            ai,
            ...(ai ? { nonAiAlternative: "assets/masters/non-ai/oak-door.svg" } : {}),
        }).bytes,
    ).toString("utf8");
    // The `art` repository's masters carry no address; the writer insists on one.
    return Buffer.from(
        text
            .replace(/\s*<hl:address>[^<]*<\/hl:address>/u, "")
            .replace(/\s*<dc:identifier>[^<]*<\/dc:identifier>/u, ""),
    );
}

/** The solid-PNG script a drawn recipe runs: width, height and output come from the build. */
const SCRIPT = `
import fs from "node:fs";
import zlib from "node:zlib";
const [, , width, height, out] = process.argv;
const w = Number(width);
const h = Number(height);
const raw = Buffer.alloc((w * 3 + 1) * h);
for (let y = 0; y < h; y += 1) {
    const o = y * (w * 3 + 1);
    for (let x = 0; x < w; x += 1) {
        raw[o + 1 + x * 3] = 10;
        raw[o + 2 + x * 3] = 200;
        raw[o + 3 + x * 3] = 30;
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

interface Options {
    ai?: boolean;
    rights?: boolean;
    packageRights?: boolean;
    recipeExtra?: object;
    fonts?: boolean;
}

/** A package with a master root, a composed recipe, a drawn recipe and a note that uses both. */
async function makePackage(options: Options = {}) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "image-recipe-build-")));
    roots.push(root);
    const file = (relative: string, text: string | Buffer) => {
        const target = path.join(root, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, text);
        return target;
    };
    file(
        "package.json",
        JSON.stringify({
            name: "sample",
            version: "1.0.0",
            homepage: "https://www.heroiclands.org/sample/",
        }),
    );
    const masterBytes = await master(options.ai ?? false);
    file("art/assets/masters/non-ai/oak-door.svg", await master(false));
    if (options.ai) file("art/assets/masters/ai/oak-gate.svg", masterBytes);
    const source = options.ai ? "ai/oak-gate" : "non-ai/oak-door";
    const bytes = fs.readFileSync(path.join(root, "art/assets/masters", `${source}.svg`));
    const reference = `assets/masters/${source}.svg#sha256:${createHash("sha256").update(bytes).digest("hex")}`;
    if (options.packageRights !== false)
        file(
            "assets/images/provenance.yaml",
            YAML.stringify({
                attribution: "Tom Rodriguez",
                ai: false,
                license: "CC-BY-SA-4.0",
                subject: "graphic",
            }),
        );
    file(
        "assets/image-recipes/door.yaml",
        `${options.rights === false ? "# SPDX-License-Identifier: CC-BY-SA-4.0\n#\n# The Oak Door.\n\n" : HEADER}${YAML.stringify(
            {
                kind: "composed",
                address: "sample-none-image-door",
                format: "webp",
                size: { width: 200, height: 250 },
                master: reference,
                ...(options.fonts ?
                    {
                        text: [
                            {
                                font: "teng-chou",
                                lines: [{ codes: ["F1013"] }],
                                direction: "vertical",
                                x: 100,
                                y: 30,
                                size: 80,
                                pitch: 90,
                                color: "#000000",
                            },
                        ],
                    }
                :   {}),
                ...options.recipeExtra,
            },
        )}`,
    );
    file("utils/draw.mjs", SCRIPT);
    file(
        "assets/image-recipes/mark.yaml",
        `# SPDX-License-Identifier: CC-BY-SA-4.0\n#\n# A flat mark drawn by a script.\n\n${YAML.stringify(
            {
                kind: "drawn",
                address: "sample-none-image-mark",
                format: "png",
                size: { width: 200, height: 100 },
                script: {
                    interpreter: "node",
                    file: "utils/draw.mjs",
                    args: ["{width}", "{height}", "{output}"],
                },
            },
        )}`,
    );
    file(
        "assets/content/subject.md",
        note(
            { type: "being", shortcode: "subject", name: { full: "Subject" } },
            "![Door](images/door.webp)\n\n![Mark](images/mark.png)",
        ),
    );
    const data: any = {
        contentPackage: "sample",
        currentDate: "721.1",
        packageKind: "modules",
        stats: { lastModifiedBy: "samplebuilder000" },
        compatibility: { minimum: "14", verified: "14" },
        packs: [],
        art: { masterRoots: [path.join(root, "art")] },
        images: { sizes: { screen: { longEdge: 250 }, book: { longEdge: 500 } } },
    };
    const configFile = path.join(root, "package-build.config.yaml");
    file("package-build.config.yaml", YAML.stringify(data));
    return { root, reference, config: configFromData(data, configFile), file };
}

describe("a recipe's header", () => {
    it("states the title and the rights", () => {
        const root = fs.realpathSync(
            fs.mkdtempSync(path.join(os.tmpdir(), "image-recipe-header-")),
        );
        roots.push(root);
        const withRights = path.join(root, "a.yaml");
        fs.writeFileSync(withRights, `${HEADER}kind: composed\n`);
        expect(recipeHeader(withRights)).toEqual({
            title: "The Oak Door, with a line of verse.",
            rights: "CC-BY-SA-4.0",
        });
        const bare = path.join(root, "b.yaml");
        fs.writeFileSync(bare, "kind: drawn\n");
        expect(recipeHeader(bare)).toEqual({ title: "", rights: "" });
        expect(recipeHeader(path.join(root, "missing.yaml"))).toEqual({ title: "", rights: "" });
    });
});

describe("the records that stand for recipes", () => {
    it("derive the title, credit, licence and AI status from the recipe and its master", async () => {
        const { config } = await makePackage();
        const session = await createContentSession({ config });
        try {
            expect(session.problems).toEqual([]);
            const door = session.records.find((row: any) => row.shortcode === "door");
            expect(door).toMatchObject({
                package: "sample",
                type: "image",
                address: {
                    canonical: {
                        package: "sample",
                        system: "none",
                        type: "image",
                        shortcode: "door",
                    },
                },
                asset: {
                    path: "images/door.webp",
                    attribution: ["Painter", "Tom Rodriguez"],
                    license: "CC-BY-SA-4.0",
                    ai: false,
                    subject: "graphic",
                    width: 200,
                    height: 250,
                },
            });
            expect(door.asset.notes).toContain("The Oak Door, with a line of verse.");
            expect(door.asset.notes).toContain("assets/masters/non-ai/oak-door.svg");
            const mark = session.records.find((row: any) => row.shortcode === "mark");
            expect(mark.asset).toMatchObject({
                path: "images/mark.png",
                attribution: ["Tom Rodriguez"],
                license: "CC-BY-SA-4.0",
                ai: false,
                subject: "graphic",
                width: 250,
                height: 125,
            });
        } finally {
            await session.dispose();
        }
    });

    it("resolve as image addresses, as a committed picture does, with no sidecar", async () => {
        const { config } = await makePackage();
        const session = await createContentSession({ config });
        try {
            const index = assetAddressIndex(session.records, { config });
            const door = artPathname(index, "sample-none-image-door", "image", ["image"]);
            expect(door).toMatchObject({ resolved: true });
            expect(door.pathname).toContain("images/door.webp");
            expect(artPathname(index, "sample-none-image-mark", "image", ["image"])).toMatchObject({
                resolved: true,
            });
            expect(
                artPathname(index, "sample-none-image-nothing", "image", ["image"]).resolved,
            ).toBe(false);
            expect(session.problems.map((finding: any) => finding.rule)).not.toContain(
                "asset.provenance-uncovered",
            );
        } finally {
            await session.dispose();
        }
    });

    it("take the master's AI status", async () => {
        const { config } = await makePackage({ ai: true });
        const session = await createContentSession({ config });
        try {
            const door = session.records.find((row: any) => row.shortcode === "door");
            expect(door.asset.ai).toBe(true);
        } finally {
            await session.dispose();
        }
    });

    it("are a finding, and no record, when no licence is stated", async () => {
        const { config } = await makePackage({ rights: false, packageRights: false });
        const session = await createContentSession({ config });
        try {
            expect(session.problems.map((finding: any) => finding.rule)).toContain(
                "image-recipe.provenance-missing",
            );
            expect(session.records.some((row: any) => row.shortcode === "door")).toBe(false);
        } finally {
            await session.dispose();
        }
    });

    it("fall back to the package's image licence when the header has no rights line", async () => {
        const { config } = await makePackage({ rights: false });
        const session = await createContentSession({ config });
        try {
            expect(session.problems).toEqual([]);
            const door = session.records.find((row: any) => row.shortcode === "door");
            expect(door.asset.license).toBe("CC-BY-SA-4.0");
        } finally {
            await session.dispose();
        }
    });

    it("are a finding when the master is not held or has other bytes", async () => {
        const { config, root, reference } = await makePackage();
        const found = collectArtMasters([path.join(root, "art")], "sample");
        const recipes = loadConfiguredImageRecipes(config).recipes;
        const unknown = recipeAssetRecords(
            recipes.filter((recipe: any) => recipe.kind === "composed"),
            { identified: new Map(), assetsBase: config.paths.assets },
        );
        expect(unknown.findings[0]).toMatchObject({
            rule: "image-recipe.master-path-unknown",
            severity: "warning",
        });
        const available = recipesFor(config, { identified: new Map() });
        expect(available.recipes.every((recipe: any) => recipe.kind !== "composed")).toBe(true);
        expect(available.records.some((record: any) => record.shortcode === "door")).toBe(false);
        const rendered = await renderRecipeSet("foundry", {
            config,
            recipes: available.recipes,
            identified: new Map(),
            outDir: path.join(root, "out"),
        });
        expect(rendered.findings).toEqual([]);
        expect([...rendered.files.keys()]).toEqual(["sample-none-image-mark"]);
        const changed = new Map(
            [...found.identified].map(([key, entry]: [string, any]) => [
                key,
                { ...entry, identity: { ...entry.identity, sha256: "0".repeat(64) } },
            ]),
        );
        const mismatch = recipeAssetRecords(
            recipes.filter((recipe: any) => recipe.kind === "composed"),
            { identified: changed, assetsBase: config.paths.assets },
        );
        expect(mismatch.findings[0]).toMatchObject({
            rule: "image-recipe.master-checksum-mismatch",
            severity: "error",
        });
        expect(reference).toContain("#sha256:");
    });

    it("exist for no package that has no recipe directory", () => {
        const none = {
            images: { recipes: "/no/such/directory" },
            rootDir: "/",
            contentPackage: "x",
        };
        expect(hasImageRecipes(none)).toBe(false);
        expect(recipesFor(none)).toEqual({ recipes: [], records: [], findings: [] });
        expect(hasImageRecipes({})).toBe(false);
    });
});

async function missingPicture(font: string, encoding: string) {
    const { root, file } = await makePackage({
        recipeExtra: {
            text: [
                {
                    font,
                    encoding,
                    lines: ["a", "b"],
                    direction: "vertical",
                    x: 100,
                    y: 30,
                    size: 80,
                    pitch: 90,
                    color: "#000000",
                },
            ],
        },
    });
    const configFile = path.join(root, "package-build.config.yaml");
    const data = YAML.parse(fs.readFileSync(configFile, "utf8"));
    data.fonts = {
        url: "https://example.test/fonts/releases/download/v2.2.0/fonts-2.2.0.zip",
        sha256: "b".repeat(64),
    };
    file("package-build.config.yaml", YAML.stringify(data));
    const config = configFromData(data, configFile);
    const dir = pinnedFontsDir(config);
    fs.cpSync(
        path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures/script-fonts/fonts"),
        dir,
        { recursive: true },
    );
    fs.writeFileSync(path.join(dir, ".complete"), JSON.stringify(config.fonts));
    file("assets/images/door.webp", "stale original");
    return { root, file, config, data, configFile };
}

describe("the Foundry stage", () => {
    it.each([
        ["no-such-face", "default", "image-recipe.font-unknown"],
        ["teng-chou", "sample-note-doc-absent", "image-recipe.encoding-unknown"],
    ])("retains other art when %s or %s is unresolved", async (font, encoding, rule) => {
        const { root, file, config: pinned } = await missingPicture(font, encoding);
        file("static/door.webp", "stale copy");
        file("static/other.txt", "keep");
        file("build/stage/images/door.webp", "stale stage");
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        await stagePackageBuildAssets({
            config: {
                rootDir: root,
                assets: [
                    { from: "static", to: "images/./" },
                    { from: "static/door.webp", to: "images/sub/../door.webp" },
                ],
                stageDir: "build/stage",
                baseStyles: false,
            } as any,
            packConfig: pinned,
        });
        expect(fs.existsSync(path.join(root, "build/stage/images/door.webp"))).toBe(false);
        expect(fs.existsSync(path.join(root, "build/stage/images/mark.png"))).toBe(true);
        expect(fs.readFileSync(path.join(root, "build/stage/images/other.txt"), "utf8")).toBe(
            "keep",
        );
        expect(fs.readFileSync(path.join(root, "assets/images/door.webp"), "utf8")).toBe(
            "stale original",
        );
        expect(error.mock.calls).toEqual([]);
        const lines = warning.mock.calls
            .map((args) => args.join(" "))
            .filter((line) => line.includes("[image-recipe."));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain(rule);
        expect(lines[0]).toContain("assets/image-recipes/door.yaml:");
        expect(lines[0]).toContain("warning:");
    });

    it.each(["build/stage/images", "build/recipes/foundry"])(
        "preserves an authored image directory linked into %s",
        async (relative) => {
            const { root, config } = await missingPicture("no-such-face", "default");
            const source = path.join(root, "assets/images");
            const target = path.join(root, relative);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.renameSync(source, target);
            fs.symlinkSync(target, source, "dir");
            await expect(
                stagePackageBuildAssets({
                    config: {
                        rootDir: root,
                        assets: [],
                        stageDir: "build/stage",
                        baseStyles: false,
                    } as any,
                    packConfig: config,
                }),
            ).rejects.toThrow(/overlaps/iu);
            expect(fs.readFileSync(path.join(source, "door.webp"), "utf8")).toBe("stale original");
            expect(fs.existsSync(path.join(source, "mark.png"))).toBe(false);
        },
    );

    it("refuses a staged file that shares the authored picture's identity", async () => {
        const { root, config } = await missingPicture("no-such-face", "default");
        const target = path.join(root, "build/stage/images/door.webp");
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.linkSync(path.join(root, "assets/images/door.webp"), target);
        await expect(
            stagePackageBuildAssets({
                config: {
                    rootDir: root,
                    assets: [],
                    stageDir: "build/stage",
                    baseStyles: false,
                } as any,
                packConfig: config,
            }),
        ).rejects.toThrow(/overlaps|linked/iu);
        expect(fs.readFileSync(target, "utf8")).toBe("stale original");
        expect(fs.statSync(target).nlink).toBe(2);
    });

    it("reserves only names that refer to the same file on this volume", async () => {
        const { root, config, file } = await missingPicture("no-such-face", "default");
        file("static/door.webp", "independent copy");
        const target = path.join(root, "build/stage/images/door.webp");
        const upper = path.join(root, "build/stage/images/DOOR.webp");
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const insensitive = fs.existsSync(path.join(root, "build/stage/IMAGES"));
        await stagePackageBuildAssets({
            config: {
                rootDir: root,
                assets: [{ from: "static/door.webp", to: "images/DOOR.webp" }],
                stageDir: "build/stage",
                baseStyles: false,
            } as any,
            packConfig: config,
        });
        expect(fs.existsSync(target)).toBe(false);
        if (insensitive) expect(fs.existsSync(upper)).toBe(false);
        else expect(fs.readFileSync(upper, "utf8")).toBe("independent copy");
    });

    it("protects an asset root reached by another spelling of its name", async () => {
        const { root, config } = await missingPicture("no-such-face", "default");
        const stage = path.join(root, "Assets");
        const aliases = fs.existsSync(stage);
        const staging = stagePackageBuildAssets({
            config: { rootDir: root, assets: [], stageDir: "Assets", baseStyles: false } as any,
            packConfig: config,
        });
        if (aliases) await expect(staging).rejects.toThrow(/overlaps/iu);
        else {
            await staging;
            expect(fs.existsSync(path.join(stage, "images/door.webp"))).toBe(false);
            expect(fs.existsSync(path.join(stage, "images/mark.png"))).toBe(true);
        }
        expect(fs.readFileSync(path.join(root, "assets/images/door.webp"), "utf8")).toBe(
            "stale original",
        );
    });

    it.each(["build", "build/stage", "build/stage/images"])(
        "refuses a symlink at %s before changing any output there",
        async (link) => {
            const { root, file, config } = await makePackage();
            const external = path.join(root, "outside");
            const target = file(
                path.join("outside", path.relative(link, "build/stage/images/door.webp")),
                "protected",
            );
            fs.mkdirSync(path.dirname(path.join(root, link)), { recursive: true });
            fs.symlinkSync(external, path.join(root, link), "dir");
            await expect(
                stagePackageBuildAssets({
                    config: {
                        rootDir: root,
                        assets: [],
                        stageDir: "build/stage",
                        baseStyles: false,
                    } as any,
                    packConfig: config,
                }),
            ).rejects.toThrow(/symlink/iu);
            expect(fs.readFileSync(target, "utf8")).toBe("protected");
        },
    );

    it("refuses a linked recipe destination and preserves the linked file", async () => {
        const { root, file, config } = await missingPicture("no-such-face", "default");
        const target = file("outside/door.webp", "protected");
        const linked = path.join(root, "build/stage/images/door.webp");
        fs.mkdirSync(path.dirname(linked), { recursive: true });
        fs.symlinkSync(target, linked);
        await expect(
            stagePackageBuildAssets({
                config: {
                    rootDir: root,
                    assets: [],
                    stageDir: "build/stage",
                    baseStyles: false,
                } as any,
                packConfig: config,
            }),
        ).rejects.toThrow(/symlink/iu);
        expect(fs.lstatSync(linked).isSymbolicLink()).toBe(true);
        expect(fs.readFileSync(target, "utf8")).toBe("protected");
    });

    it.each([".", "assets", "../outside"])(
        "refuses an unsafe recipe stage at %s",
        async (stageDir) => {
            const { root, config } = await missingPicture("no-such-face", "default");
            await expect(
                stagePackageBuildAssets({
                    config: { rootDir: root, assets: [], stageDir, baseStyles: false } as any,
                    packConfig: config,
                }),
            ).rejects.toThrow(/stage/iu);
            expect(fs.readFileSync(path.join(root, "assets/images/door.webp"), "utf8")).toBe(
                "stale original",
            );
        },
    );

    it("renders every recipe into the system package's images", async () => {
        const { config, root } = await makePackage();
        await stagePackageBuildAssets({
            config: {
                rootDir: root,
                assets: [],
                stageDir: "build/stage",
                baseStyles: false,
            } as any,
            packConfig: config,
        });
        const door = path.join(root, "build/stage/images/door.webp");
        const mark = path.join(root, "build/stage/images/mark.png");
        expect(await sharp(door).metadata()).toMatchObject({
            format: "webp",
            width: 200,
            height: 250,
        });
        expect(await sharp(mark).metadata()).toMatchObject({
            format: "png",
            width: 250,
            height: 125,
        });
        const set = JSON.parse(
            fs.readFileSync(path.join(root, "build/stage/asset-sets/default.json"), "utf8"),
        );
        expect(set.assets.map((entry: any) => entry.address)).toEqual([
            "sample-none-image-door",
            "sample-none-image-mark",
        ]);
    });

    it("leaves out a recipe that does not render under the foundry profile", async () => {
        const { config, root } = await makePackage({ recipeExtra: { profiles: ["website"] } });
        await stagePackageBuildAssets({
            config: {
                rootDir: root,
                assets: [],
                stageDir: "build/stage",
                baseStyles: false,
            } as any,
            packConfig: config,
        });
        expect(fs.existsSync(path.join(root, "build/stage/images/door.webp"))).toBe(false);
        expect(fs.existsSync(path.join(root, "build/stage/images/mark.png"))).toBe(true);
    });

    it("stops with a finding when the master is AI, and writes nothing", async () => {
        const { config, root } = await makePackage({ ai: true });
        await expect(
            stagePackageBuildAssets({
                config: {
                    rootDir: root,
                    assets: [],
                    stageDir: "build/stage",
                    baseStyles: false,
                } as any,
                packConfig: config,
            }),
        ).rejects.toThrow(/image-recipe\.master-ai-refused/u);
        expect(fs.existsSync(path.join(root, "build/stage/images/door.webp"))).toBe(false);
    });

    it("reports a missing fonts pin at the recipe and renders the others", async () => {
        const { config, root } = await makePackage({ fonts: true });
        const session = await createContentSession({ config });
        try {
            const recipes = recipesFor(config, { identified: session.identified });
            const result = await renderRecipeSet("foundry", {
                config,
                recipes: recipes.recipes,
                identified: session.identified,
                records: session.records,
                outDir: path.join(root, "out"),
            });
            expect(result.findings.map((finding: any) => finding.rule)).toEqual([
                "image-recipe.fonts-pin-missing",
            ]);
            expect(result.findings[0].address).toBe("sample-none-image-door");
            expect([...result.files.keys()]).toEqual(["sample-none-image-mark"]);
        } finally {
            await session.dispose();
        }
    });

    it("reports a fonts pin whose zip is not fetched at the recipe", async () => {
        const { config, root } = await makePackage({ fonts: true });
        const pinned = {
            ...config,
            fonts: {
                url: "https://example.test/fonts/releases/download/v2.2.0/fonts-2.2.0.zip",
                sha256: "b".repeat(64),
            },
        };
        const session = await createContentSession({ config });
        try {
            const recipes = recipesFor(pinned, { identified: session.identified });
            const result = await renderRecipeSet("foundry", {
                config: pinned,
                recipes: recipes.recipes,
                identified: session.identified,
                records: session.records,
                outDir: path.join(root, "out"),
            });
            expect(result.findings.map((finding: any) => finding.rule)).toEqual([
                "image-recipe.fonts-unfetched",
            ]);
        } finally {
            await session.dispose();
        }
    });
});

describe("the website set", () => {
    it.each([
        ["no-such-face", "default", "image-recipe.font-unknown"],
        ["teng-chou", "sample-note-doc-absent", "image-recipe.encoding-unknown"],
    ])("reports %s or %s once during release", async (font, encoding, rule) => {
        const { root, file, data, configFile } = await missingPicture(font, encoding);
        file(
            "assets/content/homepage.md",
            note({ type: "homepage", shortcode: "root", name: { full: "Sample" } }, "Front."),
        );
        file(
            "book.yaml",
            YAML.stringify({
                contents: [{ sectionName: "People", contents: [{ filter: "type = 'being'" }] }],
            }),
        );
        data.pdf = {
            unprinted: "type = 'homepage'",
            books: [{ id: "core", title: "Book", document: "book.yaml" }],
            fonts: { serif: "Libertinus Serif" },
        };
        file("package-build.config.yaml", YAML.stringify(data));
        file("build/stage/module.json", JSON.stringify({ id: "sample", version: "1.0.0" }));
        const cli = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
        const result = spawnSync(process.execPath, [cli, "release"], {
            cwd: root,
            encoding: "utf8",
            env: { ...process.env, PACKAGE_BUILD_CONFIG: configFile },
        });
        expect(result.status, result.stderr).toBe(0);
        const lines = result.stderr.split("\n").filter((line) => line.includes(`[${rule}]`));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain("image-recipes/door.yaml:");
        expect(lines[0]).toContain("warning:");
        expect(lines[0]).toContain("(book):");
        expect(fs.existsSync(path.join(root, "build/dist/module.zip"))).toBe(true);
        const zip = fs
            .readdirSync(path.join(root, "build/dist"))
            .find((name) => name.endsWith(".zip") && name !== "module.zip")!;
        const read = readWebsiteZip(fs.readFileSync(path.join(root, "build/dist", zip)), "sample");
        expect(read.members.map((member: any) => member.address)).toEqual([
            "sample-none-image-mark",
        ]);
    });

    it.each([
        ["no-such-face", "default", "image-recipe.font-unknown"],
        ["teng-chou", "sample-note-doc-absent", "image-recipe.encoding-unknown"],
    ])("publishes other pictures when %s or %s is unresolved", async (font, encoding, rule) => {
        const { root, configFile } = await missingPicture(font, encoding);
        const cli = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
        const result = spawnSync(process.execPath, [cli, "website-images", "--out", "build/dist"], {
            cwd: root,
            encoding: "utf8",
            env: { ...process.env, PACKAGE_BUILD_CONFIG: configFile },
        });
        expect(result.status, result.stderr).toBe(0);
        expect(result.stderr).not.toContain(": error:");
        const lines = result.stderr.split("\n").filter((line) => line.includes("[image-recipe."));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain(rule);
        expect(lines[0]).toContain("image-recipes/door.yaml:");
        expect(lines[0]).toContain("warning:");
        const zip = fs
            .readdirSync(path.join(root, "build/dist"))
            .find((name) => name.endsWith(".zip"))!;
        const read = readWebsiteZip(fs.readFileSync(path.join(root, "build/dist", zip)), "sample");
        expect(read.members.map((member: any) => member.address)).toEqual([
            "sample-none-image-mark",
        ]);
    });
    async function plan(options: Options = {}) {
        const { config, root } = await makePackage(options);
        const session = await createContentSession({ config });
        try {
            const recipes = recipesFor(config, { identified: session.identified }).recipes;
            const rendered = await renderRecipeSet("website", {
                config,
                recipes,
                identified: session.identified,
                records: session.records,
                outDir: path.join(root, "build/recipes/website"),
            });
            expect(rendered.findings).toEqual([]);
            return {
                root,
                recipes,
                result: planWebsiteImages({
                    assetsBase: config.paths.assets,
                    contentPackage: "sample",
                    records: shippingAssetRecords(session.records),
                    preparedMasters: rendered.files,
                    recipes,
                }),
            };
        } finally {
            await session.dispose();
        }
    }

    it("holds the recipe pictures, and the manifest says each is recipe-built", async () => {
        const { root, result } = await plan();
        expect(result.findings).toEqual([]);
        expect(result.members.map((member: any) => member.target)).toEqual([
            "images/door.webp",
            "images/mark.png",
        ]);
        const door = result.members[0];
        expect(door.recipe).toEqual({
            address: "sample-none-image-door",
            master: expect.stringMatching(
                /^assets\/masters\/non-ai\/oak-door\.svg#sha256:[0-9a-f]{64}$/u,
            ),
        });
        expect(result.members[1].recipe).toEqual({
            address: "sample-none-image-mark",
            master: null,
        });
        const written = await writeWebsiteZip({
            contentPackage: "sample",
            version: "1.0.0",
            members: result.members,
            outDir: path.join(root, "build/dist"),
        });
        const read = readWebsiteZip(fs.readFileSync(written.zip), "sample");
        expect(read.members.map((member: any) => member.recipe)).toEqual(
            result.members.map((member: any) => member.recipe),
        );
        const manifest = JSON.parse(
            Buffer.from(
                (await import("fflate")).unzipSync(new Uint8Array(fs.readFileSync(written.zip)))[
                    "website-images.json"
                ],
            ).toString("utf8"),
        );
        expect(manifest.assets[0].recipe.address).toBe("sample-none-image-door");
    });

    it("renders a recipe at the website profile's resolution and ships it in Foundry only by profile", async () => {
        const { result } = await plan({ recipeExtra: { profiles: ["website", "book"] } });
        const door = result.members.find((member: any) => member.address.endsWith("door"));
        expect(door.shipped).toBe(false);
        const mark = result.members.find((member: any) => member.address.endsWith("mark"));
        expect(mark.shipped).toBe(true);
    });

    it("keeps an AI master's picture, which the website allows", async () => {
        const { result } = await plan({ ai: true });
        expect(result.findings).toEqual([]);
        const door = result.members.find((member: any) => member.address.endsWith("door"));
        expect(door.shipped).toBe(false);
        expect(door.recipe.master).toContain("assets/masters/ai/oak-gate.svg");
    });

    it("refuses recipes with no records to stand for them", () => {
        expect(() =>
            planWebsiteImages({
                assetsBase: "/x",
                contentPackage: "sample",
                recipes: [{ address: "sample-none-image-door", profiles: ["website"] } as any],
            }),
        ).toThrow(/records/u);
    });
});

describe("the book", () => {
    const dirs: string[] = [];
    afterEach(() => {
        for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
    });

    it.each([
        ["no-such-face", "default", "image-recipe.font-unknown"],
        ["teng-chou", "sample-note-doc-absent", "image-recipe.encoding-unknown"],
    ])("omits stale recipe art from the book for %s and %s", async (font, encoding, rule) => {
        const { root, file, data, configFile } = await missingPicture(font, encoding);
        file(
            "assets/content/homepage.md",
            note({ type: "homepage", shortcode: "root", name: { full: "Sample" } }, "Front."),
        );
        file(
            "assets/content/subject.md",
            note(
                { type: "being", shortcode: "subject", name: { full: "Subject" } },
                [
                    "![Door caption](images/door.webp)",
                    "![Dot caption](./images/door.webp)",
                    "![Slash caption](images//./door.webp)",
                    "![Owned caption](sample/assets/images/./door.webp)",
                    "![Foreign caption](foreign/assets/images/door.webp)",
                    "![Mark](images/mark.png)",
                ].join("\n\n"),
            ),
        );
        file(
            "assets/content/map.md",
            note(
                {
                    type: "map",
                    subType: "regionalmap",
                    shortcode: "realm",
                    name: { full: "Realm Map" },
                    data: {
                        scene: {
                            name: "Realm",
                            levels: [
                                {
                                    _id: "level00000000001",
                                    background: { src: "sample-none-image-door" },
                                },
                                {
                                    _id: "level00000000002",
                                    background: { src: "foreign/assets/images/door.webp" },
                                },
                            ],
                        },
                    },
                },
                "A map.",
            ),
        );
        file(
            "book.yaml",
            YAML.stringify({
                contents: [
                    {
                        sectionName: "People",
                        contents: [{ filter: "type = 'being'" }, { filter: "type = 'map'" }],
                    },
                ],
            }),
        );
        data.pdf = {
            unprinted: "type = 'homepage'",
            books: [
                {
                    id: "core",
                    title: "Book",
                    document: "book.yaml",
                    coverImage: "assets/images/door.webp",
                },
            ],
            fonts: { serif: "Libertinus Serif" },
        };
        file("package-build.config.yaml", YAML.stringify(data));
        vi.stubEnv("PACKAGE_BUILD_CONFIG", configFile);
        const config = configFromData(data, configFile);
        const result = await buildPdf({ config, compile: false });
        expect(result.built, JSON.stringify(result.findings)).toBe(true);
        expect(result.findings.filter((finding: any) => finding.severity === "error")).toEqual([]);
        for (const code of ["pdf.image-unshipped", "pdf.map-background-unresolved"]) {
            expect(result.findings.filter((finding: any) => finding.rule === code)).toEqual([
                expect.objectContaining({
                    severity: "warning",
                    message: expect.stringContaining("foreign/assets/images/door.webp"),
                }),
            ]);
        }
        expect(
            result.findings.filter((finding: any) => finding.rule === "pdf.image-unreadable"),
        ).toEqual([]);
        expect(
            result.findings.filter((finding: any) => finding.rule?.startsWith("image-recipe.")),
        ).toEqual([
            expect.objectContaining({
                rule,
                file: expect.stringContaining("assets/image-recipes/door.yaml"),
                severity: "warning",
            }),
        ]);
        const contents = (current: string): string[] =>
            fs.readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
                const full = path.join(current, entry.name);
                return entry.isDirectory() ? contents(full) : [full];
            });
        const output = contents(path.join(root, "build"));
        const source = output
            .filter((name) => name.endsWith(".typ"))
            .map((name) => fs.readFileSync(name, "utf8"))
            .join("\n");
        for (const caption of ["Door caption", "Dot caption", "Slash caption", "Owned caption"])
            expect(source).toContain(caption);
        expect(output.some((name) => name.endsWith("door.webp"))).toBe(false);
        expect(output.some((name) => name.endsWith("mark.png"))).toBe(true);
    });

    it("renders recipes at book resolution into a scratch directory it removes", async () => {
        const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "image-recipe-book-")));
        dirs.push(dir);
        const scratch = path.join(dir, "scratch");
        fs.mkdirSync(scratch);
        vi.spyOn(os, "tmpdir").mockReturnValue(scratch);
        const write = (relative: string, text: string) => {
            const target = path.join(dir, relative);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.writeFileSync(target, text);
        };
        write(
            "package.json",
            JSON.stringify({
                name: "bookpkg",
                version: "1.0.0",
                homepage: "https://www.heroiclands.org/sohl/",
            }),
        );
        write(
            "assets/content/homepage.md",
            "---\ntype: homepage\nshortcode: root\nname:\n  full: Book Package\n---\n\nFront.\n",
        );
        write(
            "assets/content/Gear/dagger.md",
            "---\ntype: weapongear\nshortcode: dagger\nname:\n  full: Dagger\n---\n\nA blade.\n\n![[sohl-none-image-mark|A mark]]\n",
        );
        write(
            "assets/images/provenance.yaml",
            "attribution: Tom\nai: false\nlicense: CC-BY-SA-4.0\nsubject: graphic\n",
        );
        write("utils/draw.mjs", SCRIPT);
        write(
            "assets/image-recipes/mark.yaml",
            `# SPDX-License-Identifier: CC-BY-SA-4.0\n#\n# A mark.\n\n${YAML.stringify({
                kind: "drawn",
                address: "sohl-none-image-mark",
                format: "png",
                size: { width: 200, height: 100 },
                script: {
                    interpreter: "node",
                    file: "utils/draw.mjs",
                    args: ["{width}", "{height}", "{output}"],
                },
            })}`,
        );
        write(
            "book.yaml",
            "contents:\n  - sectionName: Gear\n    contents:\n      - filter: \"type = 'weapongear'\"\n",
        );
        const data = {
            contentPackage: "sohl",
            packageKind: "modules",
            compatibility: { minimum: "14.359", verified: "14.359" },
            stats: { lastModifiedBy: "sohlbuilder00000" },
            packs: [{ name: "items", type: "Item" }],
            images: { sizes: { book: { longEdge: 400 } } },
            pdf: {
                unprinted: "type = 'homepage'",
                books: [{ id: "core", title: "The Test Volume", document: "book.yaml" }],
                fonts: { serif: "Libertinus Serif" },
            },
        };
        const configFile = path.join(dir, "package-build.config.yaml");
        write("package-build.config.yaml", YAML.stringify(data));
        vi.stubEnv("PACKAGE_BUILD_CONFIG", configFile);
        const config = configFromData(data, configFile);
        const result = await buildPdf({ config, compile: false });
        vi.unstubAllEnvs();
        expect(
            result.built,
            JSON.stringify({ reason: (result as any).reason, findings: result.findings }),
        ).toBe(true);
        expect(result.findings.filter((finding: any) => finding.severity === "error")).toEqual([]);
        const staged = [] as string[];
        const walk = (current: string) => {
            for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
                const full = path.join(current, entry.name);
                if (entry.isDirectory()) walk(full);
                else if (entry.name === "mark.png") staged.push(full);
            }
        };
        walk(path.join(dir, "build"));
        expect(staged.length).toBeGreaterThan(0);
        const meta = await sharp(staged[0]).metadata();
        expect([meta.width, meta.height]).toEqual([400, 200]);
        expect(fs.readdirSync(scratch)).toEqual([]);
    });
});
