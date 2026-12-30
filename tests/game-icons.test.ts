/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configFromData } from "../engine/pack-config.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { openArtArchive } from "../engine/art-archive.mjs";
import { collectArtMasters } from "../engine/art-masters.mjs";
import {
    collectGameIcons,
    gameIconShortcode,
    readGameIconsCredits,
    referencedIconShortcodes,
    transparentGameIcon,
} from "../engine/game-icons.mjs";
import { stagePackageBuildAssets } from "../engine/build-assets.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { note } from "./content-session-fixture.js";
import { removeTreeSync, serveArchive, stopServingArchives } from "./helpers/art-archive-server.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures/game-icons");
const svgTheme = path.join(here, "../engine/svg-theme.mjs");
const vendor = (name: string) => fs.readFileSync(path.join(fixture, "vendor", name));
const license = vendor("license.txt").toString("utf8");
const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

const roots: string[] = [];
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    stopServingArchives();
    for (const root of roots.splice(0)) removeTreeSync(root);
});
function temporary(prefix: string) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    roots.push(root);
    return root;
}

/** The vendored directory as an `art` release holds it, with the files beside it. */
function vendoredMembers(extra: Record<string, Buffer> = {}): Record<string, Buffer> {
    const dir = "assets/vendor/game-icons";
    return {
        [`${dir}/license.txt`]: vendor("license.txt"),
        [`${dir}/README.md`]: Buffer.from("# Icons\n"),
        [`${dir}/.gitignore`]: Buffer.from("_out\n"),
        [`${dir}/check-svgs.sh`]: Buffer.from("#!/bin/sh\nexit 0\n"),
        [`${dir}/lorc/bolas.svg`]: vendor("lorc/bolas.svg"),
        [`${dir}/lorc/quick-slash.svg`]: vendor("lorc/quick-slash.svg"),
        [`${dir}/delapouite/stairs.svg`]: vendor("delapouite/stairs.svg"),
        [`${dir}/lucasms/belt.svg`]: vendor("lucasms/belt.svg"),
        [`${dir}/zeromancer/heart-minus.svg`]: vendor("zeromancer/heart-minus.svg"),
        "assets/vendor/game-icons.yaml": Buffer.from(
            "source: https://github.com/game-icons/icons\n",
        ),
        "assets/vendor/game-icons.manifest.sha256": Buffer.from(
            `${sha256(vendor("lorc/bolas.svg"))}  lorc/bolas.svg\n`,
        ),
        ...extra,
    };
}

/** An icon master as the `art` repository draws one, with its XMP in `<metadata>`. */
function artIcon(title: string) {
    return Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <metadata id="hl-provenance">
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:hl="https://heroiclands.org/ns/1.0/">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>Icon Maker</rdf:li></rdf:Seq></dc:creator>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">CC0</rdf:li></rdf:Alt></dc:rights>
   <hl:license>CC0-1.0</hl:license>
   <hl:ai>False</hl:ai>
   <hl:name>${title}</hl:name>
   <hl:kind>icon</hl:kind>
   <hl:subject>graphic</hl:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
</metadata>
  <path d="M10 10H90V90H10Z"/>
</svg>
`,
    );
}

/** Serve a ZIP to the build, returning its pin. */
function servedZip(index: number, members: Record<string, Buffer>) {
    const zip = Buffer.from(zipSync(members, { level: 0 }));
    const digest = sha256(zip);
    const url = serveArchive(`https://127.0.0.1:1/icons-${index}-${digest.slice(0, 12)}.zip`, zip);
    return { url, sha256: digest };
}

describe("the vendored Game-Icons collection", () => {
    it("names an icon by its contributor directory and file stem", () => {
        expect(gameIconShortcode("lorc/bolas.svg")).toBe("lorcbolas");
        expect(gameIconShortcode("delapouite/anvil.svg")).toBe("delapouiteanvil");
        expect(gameIconShortcode("various-artists/foo-bar.svg")).toBe("variousartistsfoobar");
        expect(gameIconShortcode("aussiesim/card-10-clubs.svg")).toBe("aussiesimcard10clubs");
    });

    it("credits each contributor directory from license.txt", () => {
        const credit = readGameIconsCredits(license);
        expect(credit("lorc")).toEqual({
            creator: "Lorc",
            license: "CC-BY-3.0",
            source: "http://lorcblog.blogspot.com",
        });
        expect(credit("heavenly-dog").creator).toBe("HeavenlyDog");
        expect(credit("lucasms").creator).toBe("Lucas");
        expect(credit("viscious-speed")).toMatchObject({
            creator: "Viscious Speed",
            license: "CC0-1.0",
        });
        expect(credit("zeromancer")).toEqual({
            creator: "Zeromancer",
            license: "CC0-1.0",
            source: "https://game-icons.net",
        });
        expect(credit("various-artists")).toEqual({
            creator: "Various Artists",
            license: "CC-BY-3.0",
            source: "https://game-icons.net",
        });
    });

    it("refuses a licence notice without its terms or with an unreadable contributor", () => {
        expect(() => readGameIconsCredits("- Lorc\n")).toThrow(/licence of its icons is unknown/u);
        expect(() => readGameIconsCredits(`${license}\n- Someone, a, b\n`)).toThrow(
            /names a contributor/u,
        );
    });

    it("redraws an icon as the black-on-transparent file a package holds", () => {
        const local = fs.readFileSync(path.join(fixture, "local/lorc/bolas.svg"), "utf8");
        expect(transparentGameIcon(vendor("lorc/bolas.svg").toString("utf8"))).toBe(local);
        expect(
            transparentGameIcon(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><circle cx="1" r="2"/><path d="MZ" /></svg>\n',
            ),
        ).toBe(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><circle cx="1" r="2" fill="#000"/><path d="MZ" fill="#000"/></svg>',
        );
        expect(transparentGameIcon('<svg><g><path d="M0 0"/></g></svg>')).toBeNull();
    });

    it("finds the icons a source names by address or by deployed path", () => {
        expect(
            [
                ...referencedIconShortcodes(
                    {
                        notes: [
                            "---\ndata:\n  icon: icon-lorcbolas\n---\n",
                            "![[icon-delapouitestairs|Stairs]] and sample-none-icon-lucasmsbelt",
                        ],
                        texts: [
                            "img: sample/assets/icons/zeromancerheartminus.svg; lexicon-word is not one",
                        ],
                    },
                    { contentPackage: "sample" },
                ),
            ].sort(),
        ).toEqual(["delapouitestairs", "lorcbolas", "lucasmsbelt", "zeromancerheartminus"]);
    });

    it("reads a bare art-slot value as the package's own icon", () => {
        expect(
            [
                ...referencedIconShortcodes(
                    {
                        notes: [
                            "---\ntype: being\ndata:\n  icon: anvil\n  tokenIcon: bobcat\n---\nA smith.\n",
                        ],
                    },
                    { contentPackage: "sample" },
                ),
            ].sort(),
        ).toEqual(["anvil", "bobcat"]);
    });

    it("reads an art slot in every YAML form the frontmatter may take", () => {
        const named = (note: string) => [
            ...referencedIconShortcodes({ notes: [note] }, { contentPackage: "sample" }),
        ];
        expect(named("---\ndata: {icon: anvil}\n---\n")).toEqual(["anvil"]);
        expect(named('---\ndata:\n  "icon": anvil\n---\n')).toEqual(["anvil"]);
        expect(named("---\ndata:\n  'tokenIcon': bobcat\n---\n")).toEqual(["bobcat"]);
        expect(named('---\ndata:\n  icon: "anvil"\n---\n')).toEqual(["anvil"]);
        expect(named('---\n"data": {"\\x69con": anvil}\n---\n')).toEqual(["anvil"]);
        expect(named("---\ndata:\n  icon:\n    anvil\n---\n")).toEqual(["anvil"]);
        expect(named("---\ndata:\n  icon: anvil\n---\n")).toEqual(["anvil"]);
    });

    it("reads the art an entry of data.items sets", () => {
        expect(
            [
                ...referencedIconShortcodes(
                    {
                        notes: [
                            "---\ntype: being\ndata:\n  items: [{name: Hammer, sohl: {img: anvil}}, {name: Cap, data: {icon: helmet}}]\n---\n",
                            '---\ndata:\n  items:\n    - name: Rope\n      hm3:\n        img: "coil"\n---\n',
                        ],
                    },
                    { contentPackage: "sample" },
                ),
            ].sort(),
        ).toEqual(["anvil", "coil", "helmet"]);
    });

    it("reads the bare icon-<shortcode> form wherever a reference starts", () => {
        const named = (sources: { notes?: string[]; texts?: string[] }) =>
            [...referencedIconShortcodes(sources, { contentPackage: "sample" })].sort();
        expect(named({ texts: ["itemTypes:\n  gear:\n    img: icon-cart\n"] })).toEqual(["cart"]);
        expect(named({ texts: ['{"defaultImage":"icon-cart"}'] })).toEqual(["cart"]);
        expect(named({ texts: ["icon-cart"] })).toEqual(["cart"]);
        expect(
            named({
                texts: ["a=icon-anvil, (icon-bobcat) [icon-coil] 'icon-helmet' x:icon-rope"],
            }),
        ).toEqual(["anvil", "bobcat", "coil", "helmet", "rope"]);
        expect(
            named({ notes: ["---\nsummary: drawn as icon-cart\n---\nSee icon-anvil.\n"] }),
        ).toEqual(["anvil", "cart"]);
        expect(
            named({ texts: ["lexicon-word, sohl-none-icon-cart, assets/icon-cart.svg"] }),
        ).toEqual([]);
    });

    it("selects nothing for another package's icon address or pathname", () => {
        expect([
            ...referencedIconShortcodes(
                {
                    notes: [
                        "---\ndata:\n  icon: sohl-none-icon-armor\n---\n![[sohl-none-icon-shield]]\n",
                    ],
                    texts: ["sohl/assets/icons/sword.svg", "sohl-none-icon-helm", "icons/axe.svg"],
                },
                { contentPackage: "sample" },
            ),
        ]).toEqual(["axe"]);
    });
});

describe("an artwork archive holding the vendored collection", () => {
    it("extracts the icons and license.txt and checks every other vendored member", async () => {
        const cacheDir = temporary("game-icons-cache-");
        const zip = Buffer.from(zipSync(vendoredMembers(), { level: 0 }));
        const opened = await openArtArchive("https://127.0.0.1:1/a.zip", sha256(zip), {
            cacheDir,
            fetch: async () => new Response(zip),
        });
        try {
            const vendored = path.join(opened.root, "assets/vendor/game-icons");
            expect(fs.readFileSync(path.join(vendored, "lorc/bolas.svg"))).toEqual(
                vendor("lorc/bolas.svg"),
            );
            expect(fs.existsSync(path.join(vendored, "license.txt"))).toBe(true);
            for (const discarded of ["README.md", ".gitignore", "check-svgs.sh"])
                expect(fs.existsSync(path.join(vendored, discarded))).toBe(false);
            expect(fs.existsSync(path.join(opened.root, "assets/vendor/game-icons.yaml"))).toBe(
                false,
            );
            expect(fs.readdirSync(opened.scratch)).toEqual([]);
        } finally {
            await opened.dispose();
        }
    });

    it("writes the redrawn icons into the scratch directory with the shared cache modes", async () => {
        const cacheDir = temporary("game-icons-cache-");
        const zip = Buffer.from(zipSync(vendoredMembers(), { level: 0 }));
        const opened = await openArtArchive("https://127.0.0.1:1/a.zip", sha256(zip), {
            cacheDir,
            fetch: async () => new Response(zip),
        });
        try {
            const directory = path.join(opened.root, "assets/vendor/game-icons");
            const source = { root: opened.root, directory, scratch: opened.scratch };
            const { masters, findings } = collectGameIcons([source], "sample", "all");
            expect(findings).toEqual([]);
            const prepared = [...masters.values()].map((master) => master.file);
            expect(prepared.length).toBeGreaterThan(0);
            for (const file of prepared) {
                expect(fs.statSync(file).mode & 0o7777).toBe(0o664);
                for (let dir = path.dirname(file); dir !== opened.scratch; dir = path.dirname(dir))
                    expect(fs.statSync(dir).mode & 0o7777).toBe(0o2775);
            }
        } finally {
            await opened.dispose();
        }
    });

    it("still refuses unsupported content outside the vendored directory", async () => {
        for (const name of [
            "assets/vendor/other/run.sh",
            "assets/vendor/game-icons-extra.txt",
            "game-icons/lorc/notes.txt",
        ]) {
            const cacheDir = temporary("game-icons-cache-");
            const zip = Buffer.from(
                zipSync(vendoredMembers({ [name]: Buffer.from("x\n") }), { level: 0 }),
            );
            await expect(
                openArtArchive("https://127.0.0.1:1/a.zip", sha256(zip), {
                    cacheDir,
                    fetch: async () => new Response(zip),
                }),
            ).rejects.toThrow("unsupported artwork archive content");
        }
    });
});

/** A package declaring archives, with notes naming icons. */
function archivePackage({
    archives = [vendoredMembers()],
    notes = { smith: "![[icon-delapouitestairs|Stairs]]" } as Record<string, string>,
    icon = "icon-lorcbolas",
    local = {} as Record<string, Buffer | string>,
    gameIcons = undefined as unknown,
} = {}) {
    const root = temporary("game-icons-package-");
    const cacheHome = path.join(root, "user-cache");
    vi.stubEnv("XDG_CACHE_HOME", cacheHome);
    fs.mkdirSync(path.join(root, "assets/content"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    for (const [shortcode, body] of Object.entries(notes))
        fs.writeFileSync(
            path.join(root, `assets/content/${shortcode}.md`),
            note({ type: "being", shortcode, name: { full: shortcode }, data: { icon } }, body),
        );
    for (const [name, bytes] of Object.entries(local)) {
        const file = path.join(root, "assets", name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, bytes);
    }
    const config = configFromData(
        {
            contentPackage: "sample",
            packageKind: "modules",
            stats: { lastModifiedBy: "samplebuilder000" },
            compatibility: { minimum: "14", verified: "14" },
            packs: [],
            art: {
                archives: archives.map((members, index) => servedZip(index, members)),
                ...(gameIcons === undefined ? {} : { gameIcons }),
            },
        },
        path.join(root, "package-build.config.yaml"),
    );
    return { root, config };
}

/** Stage a package's pictures through the toolchain's SVG theme. */
async function stage(root: string, config: any, session?: any) {
    await stagePackageBuildAssets({
        config: {
            rootDir: root,
            assets: [],
            stageDir: "build/stage",
            baseStyles: false,
            assetTransform: svgTheme,
        } as any,
        packConfig: config,
        session,
    });
    const set = JSON.parse(
        fs.readFileSync(path.join(root, "build/stage/asset-sets/default.json"), "utf8"),
    );
    return new Map<string, Buffer>(
        set.assets.map((entry: any) => [
            entry.target,
            fs.readFileSync(path.join(root, "build/stage", entry.target)),
        ]),
    );
}

describe("a package declaring an archive with the vendored collection", () => {
    it("indexes and stages only the icons its notes name, credited per contributor", async () => {
        const f = archivePackage();
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            const icons = session.records.filter((row: any) => row.type === "icon");
            expect(icons.map((row: any) => row.shortcode).sort()).toEqual([
                "delapouitestairs",
                "lorcbolas",
            ]);
            expect(icons.find((row: any) => row.shortcode === "lorcbolas").asset).toMatchObject({
                path: "icons/lorcbolas.svg",
                attribution: ["Lorc"],
                license: "CC-BY-3.0",
                ai: false,
                subject: "graphic",
                nonAiAlternative: null,
                source: `assets/vendor/game-icons/lorc/bolas.svg#sha256:${sha256(vendor("lorc/bolas.svg"))}`,
            });
            expect(
                icons.find((row: any) => row.shortcode === "delapouitestairs").asset.attribution,
            ).toEqual(["Delapouite"]);
            const staged = await stage(f.root, f.config, session);
            expect([...staged.keys()]).toEqual([
                "icons/delapouitestairs.svg",
                "icons/lorcbolas.svg",
            ]);
        } finally {
            await session.dispose();
        }
    });

    it("stages the same bytes as the package's own copy of the icon", async () => {
        const archived = archivePackage();
        const session = await createContentSession({ config: archived.config });
        let fromArchive: Buffer;
        try {
            fromArchive = (await stage(archived.root, archived.config, session)).get(
                "icons/lorcbolas.svg",
            )!;
        } finally {
            await session.dispose();
        }
        const own = archivePackage({
            archives: [],
            local: {
                "icons/game-icons/lorc/bolas.svg": fs.readFileSync(
                    path.join(fixture, "local/lorc/bolas.svg"),
                ),
                "icons/game-icons/lorc/provenance.yaml":
                    "attribution: Lorc\nai: false\nsubject: graphic\nlicense: CC-BY-3.0\n",
            },
        });
        const fromOwnCopy = [...(await stage(own.root, own.config)).values()];
        expect(fromOwnCopy).toHaveLength(1);
        expect(fromArchive.toString("utf8")).toContain("prefers-color-scheme");
        expect(fromArchive).toEqual(fromOwnCopy[0]);
    });

    it("replaces the package's own icon of the same shortcode with a warning", async () => {
        const f = archivePackage({
            local: {
                "icons/lorcbolas.svg": fs.readFileSync(path.join(fixture, "local/lorc/bolas.svg")),
                "icons/provenance.yaml":
                    "attribution: Someone\nai: false\nsubject: graphic\nlicense: CC0-1.0\n",
            },
        });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(session.warnings).toContainEqual(
                expect.objectContaining({
                    rule: "asset.public-superseded-by-master",
                    file: path.join(f.root, "assets/icons/lorcbolas.svg"),
                }),
            );
            const row = session.records.find((entry: any) => entry.shortcode === "lorcbolas");
            expect(row.asset.attribution).toEqual(["Lorc"]);
        } finally {
            await session.dispose();
        }
    });

    it("reports an icon the collection lacks at the note naming it", async () => {
        const f = archivePackage({ icon: "icon-lorcnothing" });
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
                    file: path.join(f.config.paths.content, "smith.md"),
                    rule: "frontmatter.address-unresolved",
                }),
            ]);
            expect(findings[0].message).toContain("sample-none-icon-lorcnothing");
        } finally {
            await session.dispose();
        }
    });

    it("refuses two icons with one shortcode, naming both files", async () => {
        const f = archivePackage({
            archives: [
                vendoredMembers({
                    "assets/vendor/game-icons/lorc/bo-las.svg": vendor("lorc/bolas.svg"),
                }),
            ],
        });
        const session = await createContentSession({ config: f.config });
        try {
            const duplicates = session.problems.filter(
                (finding: any) => finding.rule === "art.master-address-duplicate",
            );
            expect(duplicates).toHaveLength(1);
            expect(duplicates[0].message).toContain("assets/vendor/game-icons/lorc/bolas.svg");
            expect(duplicates[0].message).toContain("assets/vendor/game-icons/lorc/bo-las.svg");
        } finally {
            await session.dispose();
        }
    });

    it("refuses a vendored icon whose address an icon master has", async () => {
        const f = archivePackage({
            archives: [
                vendoredMembers({
                    "assets/masters/non-ai/icons/lorcbolas.svg": artIcon("Bolas"),
                }),
            ],
        });
        const session = await createContentSession({ config: f.config });
        try {
            expect(
                session.problems.filter(
                    (finding: any) =>
                        finding.rule === "art.master-address-duplicate" &&
                        finding.message.includes("assets/vendor/game-icons/lorc/bolas.svg"),
                ),
            ).toHaveLength(1);
        } finally {
            await session.dispose();
        }
    });

    it("reads a collection split across the archives of one release", async () => {
        const members = vendoredMembers();
        const first: Record<string, Buffer> = {};
        const second: Record<string, Buffer> = {};
        for (const [name, bytes] of Object.entries(members))
            (name.includes("/lorc/") ? second : first)[name] = bytes;
        const f = archivePackage({ archives: [first, second] });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(
                session.records.find((row: any) => row.shortcode === "lorcbolas").asset.attribution,
            ).toEqual(["Lorc"]);
        } finally {
            await session.dispose();
        }
    });

    it("needs license.txt to credit an icon", async () => {
        const members = vendoredMembers();
        delete members["assets/vendor/game-icons/license.txt"];
        const f = archivePackage({ archives: [members] });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([
                expect.objectContaining({ rule: "art.game-icons-license" }),
            ]);
        } finally {
            await session.dispose();
        }
    });

    it("reads the collection only from an artwork archive", () => {
        const root = temporary("game-icons-root-");
        const file = path.join(root, "assets/vendor/game-icons/lorc/bolas.svg");
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, vendor("lorc/bolas.svg"));
        const collected = collectArtMasters([root], "sample");
        expect(collected.findings).toEqual([
            expect.objectContaining({
                file: path.join(root, "assets/vendor/game-icons"),
                rule: "art.game-icons-outside-archive",
            }),
        ]);
        expect(collected.masters.size).toBe(0);
    });
});

describe("extra vendored icons for other packages", () => {
    it("indexes and stages the union of named and included icons across archives", async () => {
        const first = vendoredMembers();
        const extra = "assets/vendor/game-icons/lorc/quick-slash.svg";
        const second = { [extra]: first[extra] };
        delete first[extra];
        const f = archivePackage({
            archives: [first, second],
            gameIcons: { include: ["lorcquickslash", "lorcbolas"] },
        });
        expect(f.config.art.gameIcons.ship).toBe("named");
        expect(Object.isFrozen(f.config.art.gameIcons.include)).toBe(true);
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            const icons = session.records.filter((row: any) => row.type === "icon");
            const expected = ["delapouitestairs", "lorcbolas", "lorcquickslash"];
            expect(icons.map((row: any) => row.shortcode).sort()).toEqual(expected);
            expect(
                icons.find((row: any) => row.shortcode === "lorcquickslash").asset,
            ).toMatchObject({
                attribution: ["Lorc"],
                source: `${extra}#sha256:${sha256(second[extra])}`,
            });
            const staged = await stage(f.root, f.config, session);
            expect([...staged.keys()].sort()).toEqual(expected.map((code) => `icons/${code}.svg`));
        } finally {
            await session.dispose();
        }
    });

    it("locates a missing vendored icon at its list entry even when an art master matches", async () => {
        const f = archivePackage({
            archives: [
                vendoredMembers({
                    "assets/masters/non-ai/icons/lorcnothing.svg": artIcon("Nothing"),
                }),
            ],
            gameIcons: { ship: "named", include: ["lorcbolas", "lorcnothing"] },
        });
        const file = path.join(f.root, "package-build.config.yaml");
        fs.writeFileSync(
            file,
            "art:\n  gameIcons:\n    include:\n      - lorcbolas\n      - lorcnothing\n",
        );
        await expect(createContentSession({ config: f.config })).rejects.toMatchObject({
            file,
            line: 5,
            field: "art.gameIcons.include[1]",
            message: expect.stringContaining("lorcnothing"),
            rule: "config.art-game-icons-include",
        });
    });

    it("refuses malformed lists, invalid shortcodes and repeated entries", () => {
        for (const include of [null, "lorcbolas", {}])
            expect(() => archivePackage({ gameIcons: { include } })).toThrow(
                /art\.gameIcons\.include/,
            );
        for (const code of [null, 123, "", "Lorc", "icon-lorcbolas", "two words"])
            expect(() => archivePackage({ gameIcons: { include: [code] } })).toThrow(
                /art\.gameIcons\.include\[0\]/,
            );
        expect(() =>
            archivePackage({ gameIcons: { include: ["lorcbolas", "lorcbolas"] } }),
        ).toThrow(/include\[1\].*lorcbolas.*more than once/);
    });

    it("refuses include with all and requires an archive for listed icons", () => {
        for (const include of [[], ["lorcbolas"]])
            expect(() => archivePackage({ gameIcons: { ship: "all", include } })).toThrow(
                /art\.gameIcons\.include.*all/,
            );
        expect(() =>
            archivePackage({ archives: [], gameIcons: { include: ["lorcbolas"] } }),
        ).toThrow(/art\.gameIcons\.include.*art\.archives/);
    });
});

describe("a package shipping the whole vendored collection", () => {
    const everyIcon = [
        "delapouitestairs",
        "lorcbolas",
        "lorcquickslash",
        "lucasmsbelt",
        "zeromancerheartminus",
    ];

    it("ships only the named icons by default and when the option is `named`", async () => {
        for (const gameIcons of [undefined, { ship: "named" }, {}]) {
            const f = archivePackage({ gameIcons });
            expect(f.config.art.gameIcons).toEqual({ ship: "named" });
            const session = await createContentSession({ config: f.config });
            try {
                const icons = session.records.filter((row: any) => row.type === "icon");
                expect(icons.map((row: any) => row.shortcode).sort()).toEqual([
                    "delapouitestairs",
                    "lorcbolas",
                ]);
                expect(icons.some((row: any) => row.shortcode === "lucasmsbelt")).toBe(false);
            } finally {
                await session.dispose();
            }
        }
    });

    it("ships every icon of the archive, credited and sourced like a named icon", async () => {
        const f = archivePackage({ gameIcons: { ship: "all" } });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            const icons = session.records.filter((row: any) => row.type === "icon");
            expect(icons.map((row: any) => row.shortcode).sort()).toEqual(everyIcon);
            expect(icons.find((row: any) => row.shortcode === "lucasmsbelt").asset).toMatchObject({
                path: "icons/lucasmsbelt.svg",
                attribution: ["Lucas"],
                license: "CC-BY-3.0",
                ai: false,
                subject: "graphic",
                source: `assets/vendor/game-icons/lucasms/belt.svg#sha256:${sha256(vendor("lucasms/belt.svg"))}`,
            });
            const staged = await stage(f.root, f.config, session);
            expect([...staged.keys()].sort()).toEqual(
                everyIcon.map((shortcode) => `icons/${shortcode}.svg`),
            );
            expect(staged.get("icons/lorcbolas.svg")!.toString("utf8")).toContain(
                "prefers-color-scheme",
            );
        } finally {
            await session.dispose();
        }
    });

    it("replaces a local icon of the same shortcode with a warning", async () => {
        const f = archivePackage({
            gameIcons: { ship: "all" },
            notes: {},
            local: {
                "icons/lucasmsbelt.svg": fs.readFileSync(
                    path.join(fixture, "local/lorc/bolas.svg"),
                ),
                "icons/provenance.yaml":
                    "attribution: Someone\nai: false\nsubject: graphic\nlicense: CC0-1.0\n",
            },
        });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(session.warnings).toContainEqual(
                expect.objectContaining({
                    rule: "asset.public-superseded-by-master",
                    file: path.join(f.root, "assets/icons/lucasmsbelt.svg"),
                }),
            );
            const row = session.records.find((entry: any) => entry.shortcode === "lucasmsbelt");
            expect(row.asset.attribution).toEqual(["Lucas"]);
        } finally {
            await session.dispose();
        }
    });

    it("refuses an unknown value, an unknown key and `all` without an archive", () => {
        expect(() => archivePackage({ gameIcons: { ship: "some" } })).toThrow(
            /art\.gameIcons\.ship/,
        );
        expect(() => archivePackage({ gameIcons: { ship: true } })).toThrow(/art\.gameIcons\.ship/);
        expect(() => archivePackage({ gameIcons: { all: true } })).toThrow(/art\.gameIcons\.all/);
        expect(() => archivePackage({ gameIcons: "all" })).toThrow(/art\.gameIcons/);
        expect(() => archivePackage({ archives: [], gameIcons: { ship: "all" } })).toThrow(
            /art\.gameIcons\.ship/,
        );
    });
});
