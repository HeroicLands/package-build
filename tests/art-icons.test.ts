/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configFromData } from "../engine/pack-config.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { collectArtMasters, masterAssetRecords } from "../engine/art-masters.mjs";
import {
    isMasterPath,
    masterIconName,
    resolveMasterReference,
} from "../engine/art-master-identity.mjs";
import { renderArtMasters } from "../engine/art-master-render.mjs";
import { readSvgProvenance } from "../engine/art-provenance-core.mjs";
import { stagePackageBuildAssets } from "../engine/build-assets.mjs";
import { planWebsiteImages } from "../engine/website-images.mjs";
import { shippingAssetRecords } from "../engine/art-masters.mjs";
import { bookMasterPaths } from "../engine/pdf-build.mjs";
import { recipesFor, renderRecipeSet } from "../engine/image-recipe-build.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { note } from "./content-session-fixture.js";
import { removeTreeSync, serveArchive, stopServingArchives } from "./helpers/art-archive-server.js";

const roots: string[] = [];
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    stopServingArchives();
    for (const root of roots.splice(0)) removeTreeSync(root);
});

const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

/** An icon master laid out as the `art` repository draws one: XMP in `<metadata>`, a black path. */
function artIcon(
    title: string,
    { ai = "False", alternative }: { ai?: string; alternative?: string } = {},
) {
    const slug = title.toLowerCase();
    return Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-labelledby="${slug}-title">
  <title id="${slug}-title">${title}</title>
  <metadata id="hl-provenance">
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:hl="https://heroiclands.org/ns/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>Icon Maker</rdf:li></rdf:Seq></dc:creator>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© 2026 Icon Maker. CC-BY-SA 4.0</rdf:li></rdf:Alt></dc:rights>
   <hl:license>CC-BY-SA-4.0</hl:license>
   <hl:ai>${ai}</hl:ai>
   <hl:name>${title}</hl:name>
   <hl:kind>icon</hl:kind>
   <hl:subject>graphic</hl:subject>
   <hl:description>A plain mark for ${slug}.</hl:description>${
       alternative ? `\n   <hl:nonAiAlternative>${alternative}</hl:nonAiAlternative>` : ""
   }
   <dc:source>https://example.invalid/</dc:source>
   <hl:processing>Drawn by hand for a test.</hl:processing>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
</metadata>
  <path fill="#000000" d="M10 10H90V90H10Z"/>
</svg>
`,
    );
}

function writeTree(files: Record<string, Buffer>) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "art-icons-"));
    roots.push(root);
    for (const [name, bytes] of Object.entries(files)) {
        const file = path.join(root, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, bytes);
    }
    return root;
}

describe("an icon master of the art repository layout", () => {
    it("recognises grouped master paths and names an icon by its file stem", () => {
        expect(isMasterPath("assets/masters/non-ai/icons/anvil.svg")).toBe(true);
        expect(isMasterPath("assets/masters/ai/being/characters/ada.png")).toBe(true);
        expect(isMasterPath("assets/masters/non-ai/icons/Arcane/order/emblem.svg")).toBe(true);
        expect(isMasterPath("assets/masters/non-ai/icons/../anvil.svg")).toBe(false);
        expect(isMasterPath("assets/masters/non-ai//anvil.svg")).toBe(false);
        expect(masterIconName("assets/masters/non-ai/icons/anvil.svg")).toBe("anvil");
        expect(masterIconName("assets/masters/ai/icons/Arcane/order/emblem.png")).toBe("emblem");
        expect(masterIconName("assets/masters/non-ai/icons/kentra-emblem.svg")).toBeNull();
        expect(masterIconName("assets/masters/non-ai/banner/anvil.svg")).toBeNull();
        expect(masterIconName("icons/anvil.svg")).toBeNull();
    });

    it("is an icon of the consuming package with its own provenance and master reference", () => {
        const anvil = artIcon("Anvil");
        const root = writeTree({
            "assets/masters/non-ai/icons/anvil.svg": anvil,
            "assets/masters/non-ai/icons/Arcane/order/emblem.svg": artIcon("Emblem"),
            "assets/masters/non-ai/icons/kentra-emblem.svg": artIcon("Kentra"),
            "assets/masters/non-ai/banner/hall.svg": artIcon("Hall"),
        });
        const collected = collectArtMasters([root], "sample");
        expect(collected.findings).toEqual([]);
        expect([...collected.masters.keys()].sort()).toEqual([
            "sample-none-icon-anvil",
            "sample-none-icon-emblem",
        ]);
        expect(collected.identified.size).toBe(4);
        const reference = `assets/masters/non-ai/icons/anvil.svg#sha256:${sha256(anvil)}`;
        expect(resolveMasterReference(collected.identified, reference).file).toBe(
            path.join(root, "assets/masters/non-ai/icons/anvil.svg"),
        );
        const record = masterAssetRecords(collected.masters).find(
            (row) => row.shortcode === "anvil",
        )!;
        expect(record).toMatchObject({
            package: "sample",
            type: "icon",
            shortcode: "anvil",
            address: { canonical: "sample-none-icon-anvil" },
            asset: {
                path: "icons/anvil.svg",
                attribution: ["Icon Maker"],
                license: "CC-BY-SA-4.0",
                ai: false,
                subject: "graphic",
                kind: "icon",
                source: reference,
                nonAiAlternative: null,
            },
        });
    });

    it("refuses two icon masters with one name", () => {
        const root = writeTree({
            "assets/masters/non-ai/icons/anvil.svg": artIcon("Anvil"),
            "assets/masters/non-ai/icons/smithing/anvil.svg": artIcon("Anvil"),
        });
        const collected = collectArtMasters([root], "sample");
        expect(collected.findings.map((finding: any) => finding.rule)).toEqual([
            "art.master-address-duplicate",
            "art.master-address-duplicate",
        ]);
    });

    it("refuses an icon master that does not state its creator, licence and AI status", () => {
        const without = (title: string, ...elements: string[]) =>
            Buffer.from(
                elements.reduce(
                    (text, element) =>
                        text.replace(new RegExp(`\\s*<${element}>.*?</${element}>`, "su"), ""),
                    artIcon(title).toString("utf8"),
                ),
            );
        const root = writeTree({
            "assets/masters/non-ai/icons/anvil.svg": without("Anvil", "dc:creator"),
            "assets/masters/non-ai/icons/bell.svg": without("Bell", "hl:license"),
            "assets/masters/non-ai/icons/cart.svg": without("Cart", "hl:ai"),
            "assets/masters/non-ai/icons/drum.svg": without(
                "Drum",
                "dc:creator",
                "hl:license",
                "hl:ai",
            ),
            "assets/masters/non-ai/icons/kentra-emblem.svg": without("Kentra", "hl:license"),
            "assets/masters/non-ai/icons/oar.svg": artIcon("Oar"),
        });
        const collected = collectArtMasters([root], "sample");
        const icon = (name: string) => path.join(root, `assets/masters/non-ai/icons/${name}.svg`);
        expect(
            collected.findings.map(({ file, rule, message }: any) => ({ file, rule, message })),
        ).toEqual([
            {
                file: icon("anvil"),
                rule: "art.icon-provenance-missing",
                message:
                    "icon master states no dc:creator; an icon master states its creator in dc:creator, its license in hl:license and its AI status in hl:ai",
            },
            {
                file: icon("bell"),
                rule: "art.icon-provenance-missing",
                message:
                    "icon master states no hl:license; an icon master states its creator in dc:creator, its license in hl:license and its AI status in hl:ai",
            },
            {
                file: icon("cart"),
                rule: "art.icon-provenance-missing",
                message:
                    "icon master states no hl:ai; an icon master states its creator in dc:creator, its license in hl:license and its AI status in hl:ai",
            },
            {
                file: icon("drum"),
                rule: "art.icon-provenance-missing",
                message:
                    "icon master states no dc:creator, hl:license or hl:ai; an icon master states its creator in dc:creator, its license in hl:license and its AI status in hl:ai",
            },
        ]);
        expect([...collected.masters.keys()]).toEqual(["sample-none-icon-oar"]);
        expect(collected.identified.size).toBe(2);
    });

    it("refuses an addressed icon master that does not state its creator, licence and AI status", () => {
        const addressed = (text: string) =>
            Buffer.from(
                text.replace(
                    "<hl:kind>icon</hl:kind>",
                    "<hl:kind>icon</hl:kind>\n   <hl:address>sample-none-icon-anvil</hl:address>",
                ),
            );
        const stripped = artIcon("Anvil")
            .toString("utf8")
            .replace(/\s*<dc:creator>.*?<\/dc:creator>/su, "");
        const root = writeTree({
            "assets/masters/non-ai/icons/anvil.svg": addressed(stripped),
        });
        const collected = collectArtMasters([root], "sample");
        expect(collected.findings.map(({ rule }: any) => rule)).toEqual([
            "art.icon-provenance-missing",
        ]);
        expect(collected.masters.size).toBe(0);
    });

    it("addresses an AI icon's alternative as an icon, and refuses one that is not an icon", () => {
        const root = writeTree({
            "assets/masters/ai/icons/drawn.svg": artIcon("Drawn", {
                ai: "True",
                alternative: "assets/masters/non-ai/icons/anvil.svg",
            }),
            "assets/masters/ai/icons/stray.svg": artIcon("Stray", {
                ai: "True",
                alternative: "assets/masters/non-ai/banner/hall.svg",
            }),
            "assets/masters/non-ai/icons/anvil.svg": artIcon("Anvil"),
            "assets/masters/non-ai/banner/hall.svg": artIcon("Hall"),
        });
        const collected = collectArtMasters([root], "sample");
        expect(collected.findings).toEqual([
            expect.objectContaining({
                file: path.join(root, "assets/masters/ai/icons/stray.svg"),
                rule: "art.icon-alternative-not-icon",
            }),
        ]);
        const records = masterAssetRecords(collected.masters);
        expect(records.find((row) => row.shortcode === "drawn")!.asset).toMatchObject({
            ai: true,
            nonAiAlternative: "sample-none-icon-anvil",
        });
    });

    it("resolves a deeply grouped icon alternative and publishes its address", () => {
        const root = writeTree({
            "assets/masters/ai/icons/figures/drawn.svg": artIcon("Drawn", {
                ai: "True",
                alternative: "assets/masters/non-ai/icons/figures/animals/cheetah.svg",
            }),
            "assets/masters/non-ai/icons/figures/animals/cheetah.svg": artIcon("Cheetah"),
        });
        const collected = collectArtMasters([root], "sample");
        expect(collected.findings).toEqual([]);
        expect(
            masterAssetRecords(collected.masters).find((row) => row.shortcode === "drawn")!.asset
                .nonAiAlternative,
        ).toBe("sample-none-icon-cheetah");
    });
});

describe("an icon from an artwork archive", () => {
    /**
     * A package declaring an archive shaped like an `art` release: icon
     * masters, and AI masters in grouping directories that name no non-AI
     * alternative and that the package does not publish.
     */
    function setup({
        extra = {},
        recipe = false,
    }: { extra?: Record<string, Buffer>; recipe?: boolean } = {}) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "art-icon-archive-"));
        roots.push(root);
        const cacheHome = path.join(root, "user-cache");
        vi.stubEnv("XDG_CACHE_HOME", cacheHome);
        fs.mkdirSync(path.join(root, "assets/content"), { recursive: true });
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "sample", version: "1.0.0" }),
        );
        const anvil = artIcon("Anvil");
        const hall = artIcon("Hall", { ai: "True" });
        const zip = Buffer.from(
            zipSync(
                {
                    "README.md": Buffer.from("Icons.\n"),
                    "assets/masters/non-ai/icons/anvil.svg": anvil,
                    "assets/masters/non-ai/icons/bobcat.svg": artIcon("Bobcat"),
                    "CATALOG.md": Buffer.from("Masters.\n"),
                    "assets/masters/ai/being/tanzir/ada-portrait.svg": hall,
                    "assets/masters/ai/banner/hall.svg": hall,
                    ...extra,
                },
                { level: 0 },
            ),
        );
        const digest = sha256(zip);
        const url = serveArchive(`https://127.0.0.1:1/icons-${digest.slice(0, 12)}.zip`, zip);
        fs.writeFileSync(
            path.join(root, "assets/content/smith.md"),
            note(
                {
                    type: "being",
                    shortcode: "smith",
                    name: { full: "Smith" },
                    data: { icon: "icon-anvil" },
                },
                "![[icon-bobcat|A bobcat]]",
            ),
        );
        fs.mkdirSync(path.join(root, "utils"));
        fs.writeFileSync(
            path.join(root, "utils/theme.mjs"),
            'import fs from "node:fs";\n' +
                "export function transform(file) {\n" +
                '    if (!file.endsWith(".svg")) return null;\n' +
                '    return fs.readFileSync(file, "utf8").replace(/<svg\\b[^>]*>/, (open) => `${open}<style>/*themed*/</style>`);\n' +
                "}\n",
        );
        if (recipe) {
            fs.mkdirSync(path.join(root, "assets/image-recipes"));
            fs.writeFileSync(
                path.join(root, "assets/image-recipes/hall.yaml"),
                [
                    "# SPDX-License-Identifier: CC-BY-SA-4.0",
                    "#",
                    "# Work: the hall banner",
                    "# Rights: CC-BY-SA-4.0.",
                    "",
                    "kind: composed",
                    "address: sample-none-image-hallbnr",
                    "format: webp",
                    "size: { width: 100, height: 100 }",
                    `master: assets/masters/ai/banner/hall.svg#sha256:${sha256(hall)}`,
                    "profiles: [website, book]",
                    "",
                ].join("\n"),
            );
        }
        const config = configFromData(
            {
                contentPackage: "sample",
                packageKind: "modules",
                stats: { lastModifiedBy: "samplebuilder000" },
                compatibility: { minimum: "14", verified: "14" },
                packs: [],
                art: { archives: [{ url, sha256: digest }] },
            },
            path.join(root, "package-build.config.yaml"),
        );
        return { root, config, anvil };
    }

    it("is indexed, rendered, themed and staged like a local icon", async () => {
        const f = setup();
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            const anvil = session.records.find(
                (row: any) => row.type === "icon" && row.shortcode === "anvil",
            );
            expect(anvil.asset).toMatchObject({
                path: "icons/anvil.svg",
                attribution: ["Icon Maker"],
                license: "CC-BY-SA-4.0",
                ai: false,
                source: `assets/masters/non-ai/icons/anvil.svg#sha256:${sha256(f.anvil)}`,
            });
            const rendered = await renderArtMasters(
                session.masters,
                session.records,
                path.join(f.root, "build/art"),
                path.join(f.root, "build/.cache/art"),
            );
            const derivative = fs.readFileSync(rendered.get("sample-none-icon-anvil")!);
            const provenance = readSvgProvenance(derivative).record;
            expect(provenance).toMatchObject({
                address: "sample-none-icon-anvil",
                creator: ["Icon Maker"],
                ai: false,
            });
            expect(derivative.toString("utf8")).not.toContain("Drawn by hand");

            await stagePackageBuildAssets({
                config: {
                    rootDir: f.root,
                    assets: [],
                    stageDir: "build/stage",
                    baseStyles: false,
                    assetTransform: path.join(f.root, "utils/theme.mjs"),
                } as any,
                packConfig: f.config,
                session,
            });
            const staged = fs.readFileSync(
                path.join(f.root, "build/stage/icons/anvil.svg"),
                "utf8",
            );
            expect(staged).toContain("<style>/*themed*/</style>");
            expect(staged).toContain('fill="#000000"');
            const set = JSON.parse(
                fs.readFileSync(path.join(f.root, "build/stage/asset-sets/default.json"), "utf8"),
            );
            expect(set.assets.map((entry: any) => entry.target)).toEqual([
                "icons/anvil.svg",
                "icons/bobcat.svg",
            ]);

            const website = planWebsiteImages({
                assetsBase: f.config.paths.assets,
                contentPackage: "sample",
                transform: (file: string) =>
                    file.endsWith(".svg") ? `${fs.readFileSync(file, "utf8")}<!--site-->` : null,
                records: shippingAssetRecords(session.records),
                preparedMasters: rendered,
                picturePackages: [],
            } as any);
            expect(website.findings).toEqual([]);
            const member = website.members.find((entry: any) => entry.target === "icons/anvil.svg");
            expect(Buffer.from(member.body).toString("utf8")).toContain("<!--site-->");

            const book = bookMasterPaths(session.records, session.masters);
            expect(book.get("sample/assets/icons/anvil.svg")?.file).toBe(
                session.masters.get("sample-none-icon-anvil")!.file,
            );
        } finally {
            await session.dispose();
        }
    });

    it("resolves a note's icon by its name, and an icon no master answers is a warning at the note", async () => {
        const f = setup();
        fs.writeFileSync(
            path.join(f.root, "assets/content/hunter.md"),
            note(
                {
                    type: "being",
                    shortcode: "hunter",
                    name: { full: "Hunter" },
                    data: { icon: "icon-blowgun" },
                },
                "A hunter.",
            ),
        );
        const session = await createContentSession({ config: f.config });
        try {
            const index = buildLinkIndex(f.config.paths.content, {
                config: f.config,
                skipDirectories: [],
                records: session.records,
                parsed: session.parsed,
            });
            const findings = lintFrontmatter(index, {
                schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
                vocabulary: NOTE_VOCABULARY,
            }).findings.filter((finding: any) => finding.message.includes("data.icon"));
            expect(findings).toEqual([
                expect.objectContaining({
                    file: path.join(f.config.paths.content, "hunter.md"),
                    severity: "warning",
                    rule: "frontmatter.address-unresolved",
                }),
            ]);
            expect(findings[0].message).toContain("sample-none-icon-blowgun");
            expect(findings[0].message).toContain('"icon-blowgun"');
        } finally {
            await session.dispose();
        }
    });

    it("requires the alternative of an AI icon, which the package publishes", async () => {
        const f = setup({
            extra: { "assets/masters/ai/icons/drawn.svg": artIcon("Drawn", { ai: "True" }) },
        });
        fs.writeFileSync(
            path.join(f.root, "assets/content/drawn.md"),
            note(
                {
                    type: "being",
                    shortcode: "drawn",
                    name: { full: "Drawn" },
                    data: { icon: "icon-drawn" },
                },
                "Drawn.",
            ),
        );
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([
                expect.objectContaining({
                    rule: "art.alternative-required",
                    file: expect.stringMatching(/assets\/masters\/ai\/icons\/drawn\.svg$/u),
                }),
            ]);
        } finally {
            await session.dispose();
        }
    });

    it("neither publishes nor checks an AI icon no note names", async () => {
        const f = setup({
            extra: { "assets/masters/ai/icons/drawn.svg": artIcon("Drawn", { ai: "True" }) },
        });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(session.masters.has("sample-none-icon-drawn")).toBe(false);
        } finally {
            await session.dispose();
        }
    });

    it("builds an image recipe from a grouped AI master that names no alternative", async () => {
        const f = setup({ recipe: true });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            const recipes = recipesFor(f.config, {
                identified: session.identified,
                assetsBase: f.config.paths.assets,
            });
            expect(recipes.findings).toEqual([]);
            const banner = session.records.find((row: any) => row.shortcode === "hallbnr");
            expect(banner.asset).toMatchObject({ ai: true, nonAiAlternative: null });
            const rendered = await renderRecipeSet("website", {
                config: f.config,
                recipes: recipes.recipes,
                identified: session.identified,
                records: session.records,
                outDir: path.join(f.root, "build/recipes/website"),
            });
            expect(rendered.findings).toEqual([]);
            expect(fs.existsSync(rendered.files.get("sample-none-image-hallbnr")!)).toBe(true);
        } finally {
            await session.dispose();
        }
    });
});
