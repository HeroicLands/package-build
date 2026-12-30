/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A recipe's `longEdge` fixes the longer side of its pixels in every profile.
 * A banner recipe with `size: 1792x768` and `longEdge: 1792` renders at the
 * banner slot's size under foundry, website and book, its asset record states
 * that size, and the slot-size check accepts it.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

import sharp from "sharp";
import YAML from "yaml";
import { afterEach, describe, expect, it } from "vitest";

import { writeSvgProvenance } from "../engine/art-provenance.mjs";
import { checkArtSlotSizes } from "../engine/art-fields.mjs";
import { ART_SLOTS } from "../engine/art-slots.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { recipesFor, renderRecipeSet } from "../engine/image-recipe-build.mjs";
import { validateImageRecipe } from "../engine/image-recipes.mjs";
import { configFromData } from "../engine/pack-config.mjs";

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const BANNER = ART_SLOTS.find((slot) => slot.key === "banner")!.size!;

function masterSvg(): Buffer {
    const drawing = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1792" height="768"><title>Hall</title><rect width="1792" height="768" fill="#446688"/></svg>',
    );
    const text = Buffer.from(
        writeSvgProvenance(drawing, {
            address: "sample-none-image-placeholder",
            subject: "graphic",
            creator: ["Painter"],
            rights: "Public domain",
            license: "CC0-1.0",
            ai: false,
        }).bytes,
    ).toString("utf8");
    return Buffer.from(
        text
            .replace(/\s*<hl:address>[^<]*<\/hl:address>/u, "")
            .replace(/\s*<dc:identifier>[^<]*<\/dc:identifier>/u, ""),
    );
}

function makePackage() {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "image-recipe-edge-")));
    roots.push(root);
    const file = (relative: string, text: string | Buffer) => {
        const target = path.join(root, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, text);
    };
    const bytes = masterSvg();
    file("package.json", JSON.stringify({ name: "sample", version: "1.0.0" }));
    file("art/assets/masters/non-ai/hall.svg", bytes);
    file(
        "assets/images/provenance.yaml",
        YAML.stringify({
            attribution: "Tom Rodriguez",
            ai: false,
            license: "CC-BY-SA-4.0",
            subject: "graphic",
        }),
    );
    const sha = createHash("sha256").update(bytes).digest("hex");
    file(
        "assets/image-recipes/hall.yaml",
        [
            "# SPDX-License-Identifier: CC-BY-SA-4.0",
            "#",
            "# The Hall banner.",
            "# Rights: CC-BY-SA-4.0.",
            "",
            YAML.stringify({
                kind: "composed",
                address: "sample-none-image-hall",
                format: "png",
                size: { width: BANNER.width, height: BANNER.height },
                longEdge: BANNER.width,
                master: `assets/masters/non-ai/hall.svg#sha256:${sha}`,
            }),
        ].join("\n"),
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
    file("package-build.config.yaml", YAML.stringify(data));
    return {
        root,
        config: configFromData(data, path.join(root, "package-build.config.yaml")),
    };
}

describe("a recipe's longEdge", () => {
    it("renders a banner at the banner slot's size in every profile", async () => {
        const { root, config } = makePackage();
        const session = await createContentSession({ config });
        try {
            expect(session.problems).toEqual([]);
            const recipes = recipesFor(config, { identified: session.identified }).recipes;
            expect(recipes[0].longEdge).toBe(BANNER.width);
            for (const profile of ["foundry", "website", "book"]) {
                const outDir = path.join(root, "build", profile);
                const rendered = await renderRecipeSet(profile, {
                    config,
                    recipes,
                    identified: session.identified,
                    records: session.records,
                    outDir,
                });
                expect(rendered.findings).toEqual([]);
                const metadata = await sharp(path.join(outDir, "hall.png")).metadata();
                expect([profile, metadata.width, metadata.height]).toEqual([
                    profile,
                    BANNER.width,
                    BANNER.height,
                ]);
            }

            const record = session.records.find((row: any) => row.shortcode === "hall");
            expect(record.asset).toMatchObject({ width: BANNER.width, height: BANNER.height });

            const findings = checkArtSlotSizes(
                [{ type: "place", data: { banner: "sample-none-image-hall" } }, ...session.records],
                { config },
            );
            expect(findings).toEqual([]);
        } finally {
            await session.dispose();
        }
    });

    it("accepts an integer from 16 to 16384 and refuses anything else", () => {
        const base = {
            kind: "drawn",
            address: "sample-none-image-hall",
            size: { width: 1792, height: 768 },
            script: { interpreter: "node", file: "utils/draw.mjs" },
        };
        const rules = (longEdge: unknown) =>
            validateImageRecipe(
                { ...base, longEdge },
                { file: "hall.yaml", contentPackage: "sample", rootDir: undefined },
            ).findings.map((finding: any) => finding.rule);
        expect(rules(1792)).toEqual([]);
        expect(rules(16)).toEqual([]);
        expect(rules(15)).toEqual(["image-recipe.value-invalid"]);
        expect(rules(16385)).toEqual(["image-recipe.value-invalid"]);
        expect(rules(1792.5)).toEqual(["image-recipe.value-invalid"]);
        expect(rules("1792")).toEqual(["image-recipe.value-invalid"]);
    });
});
