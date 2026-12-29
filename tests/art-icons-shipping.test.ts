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
import { masterCredits, stagePackageBuildAssets } from "../engine/build-assets.mjs";
import { assetsManifest } from "../engine/asset-shipping.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { noteTree } from "../engine/note-cache.mjs";
import { note } from "./content-session-fixture.js";
import { removeTreeSync, serveArchive, stopServingArchives } from "./helpers/art-archive-server.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures/game-icons/vendor");
const vendor = (name: string) => fs.readFileSync(path.join(fixture, name));
const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

const roots: string[] = [];
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    stopServingArchives();
    for (const root of roots.splice(0)) removeTreeSync(root);
});

/** An icon master as the `art` repository draws one, with its XMP in `<metadata>`. */
function artIcon(
    title: string,
    { ai = "False", alternative }: { ai?: string; alternative?: string } = {},
) {
    return Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <metadata id="hl-provenance">
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:hl="https://heroiclands.org/ns/1.0/">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>Icon Maker</rdf:li></rdf:Seq></dc:creator>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">CC-BY-SA 4.0</rdf:li></rdf:Alt></dc:rights>
   <hl:license>CC-BY-SA-4.0</hl:license>
   <hl:ai>${ai}</hl:ai>
   <hl:name>${title}</hl:name>
   <hl:kind>icon</hl:kind>
   <hl:subject>graphic</hl:subject>${
       alternative ? `\n   <hl:nonAiAlternative>${alternative}</hl:nonAiAlternative>` : ""
   }
   <dc:source>https://example.invalid/${title.toLowerCase()}</dc:source>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
</metadata>
  <path fill="#000000" d="M10 10H90V90H10Z"/>
</svg>
`,
    );
}

/** An `art` release: four icon masters and the vendored Game-Icons collection. */
function release(extra: Record<string, Buffer> = {}): Record<string, Buffer> {
    const dir = "assets/vendor/game-icons";
    return {
        "assets/masters/non-ai/icons/anvil.svg": artIcon("Anvil"),
        "assets/masters/non-ai/icons/bobcat.svg": artIcon("Bobcat"),
        "assets/masters/non-ai/icons/acting.svg": artIcon("Acting"),
        "assets/masters/non-ai/icons/tools/cart.svg": artIcon("Cart"),
        [`${dir}/license.txt`]: vendor("license.txt"),
        [`${dir}/lorc/bolas.svg`]: vendor("lorc/bolas.svg"),
        [`${dir}/lorc/quick-slash.svg`]: vendor("lorc/quick-slash.svg"),
        [`${dir}/delapouite/stairs.svg`]: vendor("delapouite/stairs.svg"),
        [`${dir}/lucasms/belt.svg`]: vendor("lucasms/belt.svg"),
        [`${dir}/zeromancer/heart-minus.svg`]: vendor("zeromancer/heart-minus.svg"),
        ...extra,
    };
}

/**
 * The notes name two icon masters and three Game-Icons icons: by `data.icon`,
 * by a body embed, and by a complete address in the body.
 */
const NOTES: Record<string, { icon: string; body: string }> = {
    smith: { icon: "icon-anvil", body: "![[icon-lorcbolas|Bolas]]" },
    hunter: {
        icon: "icon-delapouitestairs",
        body: "![[icon-bobcat|A bobcat]] wears ![[sample-none-icon-lucasmsbelt|a belt]].",
    },
};

const NAMED_MASTERS = ["anvil", "bobcat"];
const NAMED_GAME_ICONS = ["delapouitestairs", "lorcbolas", "lucasmsbelt"];

function archivePackage({
    members = release(),
    notes = NOTES,
    art = {},
}: {
    members?: Record<string, Buffer>;
    notes?: Record<string, { icon: string; body: string }>;
    art?: Record<string, unknown>;
} = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "art-icons-shipping-"));
    roots.push(root);
    vi.stubEnv("XDG_CACHE_HOME", path.join(root, "user-cache"));
    fs.mkdirSync(path.join(root, "assets/content"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    for (const [shortcode, { icon, body }] of Object.entries(notes))
        fs.writeFileSync(
            path.join(root, `assets/content/${shortcode}.md`),
            note({ type: "being", shortcode, name: { full: shortcode }, data: { icon } }, body),
        );
    const zip = Buffer.from(zipSync(members, { level: 0 }));
    const digest = sha256(zip);
    const url = serveArchive(`https://127.0.0.1:1/art-${digest.slice(0, 12)}.zip`, zip);
    const config = configFromData(
        {
            contentPackage: "sample",
            packageKind: "modules",
            stats: { lastModifiedBy: "samplebuilder000" },
            compatibility: { minimum: "14", verified: "14" },
            packs: [],
            art: { archives: [{ url, sha256: digest }], ...art },
        },
        path.join(root, "package-build.config.yaml"),
    );
    return { root, config };
}

/** The icon shortcodes a session indexes. */
const iconNames = (session: any) =>
    session.records
        .filter((row: any) => row.type === "icon")
        .map((row: any) => row.shortcode)
        .sort();

/** Stage a package's pictures, returning its asset set. */
async function stage(root: string, config: any, session: any) {
    await stagePackageBuildAssets({
        config: {
            rootDir: root,
            assets: [],
            stageDir: "build/stage",
            baseStyles: false,
        } as any,
        packConfig: config,
        session,
    });
    return JSON.parse(
        fs.readFileSync(path.join(root, "build/stage/asset-sets/default.json"), "utf8"),
    );
}

describe("a package declaring an artwork archive", () => {
    it("ships exactly the icon masters and Game-Icons icons its notes name", async () => {
        const f = archivePackage();
        expect(f.config.art.icons).toEqual({ ship: "named" });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            const expected = [...NAMED_MASTERS, ...NAMED_GAME_ICONS].sort();
            expect(iconNames(session)).toEqual(expected);
            const set = await stage(f.root, f.config, session);
            expect(set.assets.map((entry: any) => entry.target)).toEqual(
                expected.map((name) => `icons/${name}.svg`),
            );
            const icons = fs.readdirSync(path.join(f.root, "build/stage/icons")).sort();
            expect(icons).toEqual(expected.map((name) => `${name}.svg`));
        } finally {
            await session.dispose();
        }
    });

    it("ships the same icons under `ship: named` as by default", async () => {
        const f = archivePackage({ art: { icons: { ship: "named" } } });
        const session = await createContentSession({ config: f.config });
        try {
            expect(iconNames(session)).toEqual([...NAMED_MASTERS, ...NAMED_GAME_ICONS].sort());
        } finally {
            await session.dispose();
        }
    });

    it("ships every icon master under `ship: all`, and only the named Game-Icons", async () => {
        const f = archivePackage({ art: { icons: { ship: "all" } } });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(iconNames(session)).toEqual(
                ["acting", "anvil", "bobcat", "cart", ...NAMED_GAME_ICONS].sort(),
            );
            const set = await stage(f.root, f.config, session);
            expect(set.assets.map((entry: any) => entry.target)).toContain("icons/acting.svg");
        } finally {
            await session.dispose();
        }
    });

    it("ships an icon master `include` lists, which no note names", async () => {
        const f = archivePackage({ art: { icons: { include: ["cart"] } } });
        expect(f.config.art.icons).toEqual({ ship: "named", include: ["cart"] });
        expect(Object.isFrozen(f.config.art.icons.include)).toBe(true);
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(iconNames(session)).toEqual(
                [...NAMED_MASTERS, "cart", ...NAMED_GAME_ICONS].sort(),
            );
        } finally {
            await session.dispose();
        }
    });

    it("ships the non-AI alternative of a shipped AI icon", async () => {
        const f = archivePackage({
            members: release({
                "assets/masters/ai/icons/drawn.svg": artIcon("Drawn", {
                    ai: "True",
                    alternative: "assets/masters/non-ai/icons/acting.svg",
                }),
            }),
            notes: { smith: { icon: "icon-drawn", body: "A smith." } },
        });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(iconNames(session)).toEqual(["acting", "drawn"]);
            const drawn = session.records.find((row: any) => row.shortcode === "drawn");
            expect(drawn.asset.nonAiAlternative).toMatchObject({
                type: "icon",
                shortcode: "acting",
            });
        } finally {
            await session.dispose();
        }
    });

    it("counts a note type's default image as naming its icon", async () => {
        const f = archivePackage({ notes: {} });
        // A code configuration's item registry pairs each type with its default image.
        const config = {
            ...f.config,
            itemArt: Object.freeze({ gear: "sample/assets/icons/cart.svg" }),
        };
        const session = await createContentSession({ config });
        try {
            expect(session.problems).toEqual([]);
            expect(iconNames(session)).toEqual(["cart"]);
        } finally {
            await session.dispose();
        }
    });

    it("ships the master a bare art-slot value names", async () => {
        const f = archivePackage({ notes: { smith: { icon: "anvil", body: "A smith." } } });
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(iconNames(session)).toEqual(["anvil"]);
        } finally {
            await session.dispose();
        }
    });

    it("ships no master of its own for another package's icon address", async () => {
        const f = archivePackage({
            members: release({ "assets/masters/non-ai/icons/armor.svg": artIcon("Armor") }),
            notes: {
                smith: {
                    icon: "icon-anvil",
                    body: "Wears ![[sohl-none-icon-armor|armor]] and sohl-none-icon-bobcat.",
                },
            },
        });
        const session = await createContentSession({ config: f.config });
        try {
            expect(iconNames(session)).toEqual(["anvil"]);
        } finally {
            await session.dispose();
        }
    });

    it("locates an included icon the artwork inputs lack at its list entry", async () => {
        const f = archivePackage({ art: { icons: { include: ["cart", "wagon"] } } });
        const file = path.join(f.root, "package-build.config.yaml");
        fs.writeFileSync(file, "art:\n  icons:\n    include:\n      - cart\n      - wagon\n");
        await expect(createContentSession({ config: f.config })).rejects.toMatchObject({
            file,
            line: 5,
            field: "art.icons.include[1]",
            message: expect.stringContaining("wagon"),
            rule: "config.art-icons-include",
        });
    });

    it("refuses an unknown shipping value or key, and malformed or contradictory lists", () => {
        expect(() => archivePackage({ art: { icons: { ship: "some" } } })).toThrow(
            /art\.icons\.ship/,
        );
        expect(() => archivePackage({ art: { icons: { all: true } } })).toThrow(/art\.icons\.all/);
        expect(() => archivePackage({ art: { icons: "all" } })).toThrow(/art\.icons/);
        for (const include of [null, "cart", {}])
            expect(() => archivePackage({ art: { icons: { include } } })).toThrow(
                /art\.icons\.include/,
            );
        for (const name of [null, 123, "", "Cart", "icon-cart"])
            expect(() => archivePackage({ art: { icons: { include: [name] } } })).toThrow(
                /art\.icons\.include\[0\]/,
            );
        expect(() => archivePackage({ art: { icons: { include: ["cart", "cart"] } } })).toThrow(
            /include\[1\].*cart.*more than once/,
        );
        expect(() => archivePackage({ art: { icons: { ship: "all", include: [] } } })).toThrow(
            /art\.icons\.include.*all/,
        );
        const bare = fs.mkdtempSync(path.join(os.tmpdir(), "art-icons-bare-"));
        roots.push(bare);
        fs.writeFileSync(
            path.join(bare, "package.json"),
            JSON.stringify({ name: "sample", version: "1.0.0" }),
        );
        expect(() =>
            configFromData(
                {
                    contentPackage: "sample",
                    packageKind: "modules",
                    stats: { lastModifiedBy: "samplebuilder000" },
                    compatibility: { minimum: "14", verified: "14" },
                    packs: [],
                    art: { icons: { include: ["cart"] } },
                },
                path.join(bare, "package-build.config.yaml"),
            ),
        ).toThrow(/art\.icons\.include.*art\.archives.*art\.masterRoots/);
    });
});

describe("the credits of shipped icons", () => {
    it("credits each icon's creator, licence and source, and carries the Game-Icons licence", async () => {
        const f = archivePackage();
        const session = await createContentSession({ config: f.config });
        try {
            const set = await stage(f.root, f.config, session);
            const credit = (target: string) =>
                set.assets.find((entry: any) => entry.target === target).credit;
            expect(credit("icons/anvil.svg")).toEqual({
                creator: ["Icon Maker"],
                license: "CC-BY-SA-4.0",
                source: "https://example.invalid/anvil",
            });
            expect(credit("icons/lorcbolas.svg")).toEqual({
                creator: ["Lorc"],
                license: "CC-BY-3.0",
                source: "http://lorcblog.blogspot.com",
                notice: "licenses/game-icons.txt",
            });
            expect(credit("icons/delapouitestairs.svg")).toMatchObject({
                creator: ["Delapouite"],
                notice: "licenses/game-icons.txt",
            });
            expect(
                fs.readFileSync(path.join(f.root, "build/stage/licenses/game-icons.txt"), "utf8"),
            ).toBe(vendor("license.txt").toString("utf8"));
        } finally {
            await session.dispose();
        }
    });

    it("carries no Game-Icons licence when the package ships none of its icons", async () => {
        const f = archivePackage({
            notes: { smith: { icon: "icon-anvil", body: "A smith." } },
        });
        const session = await createContentSession({ config: f.config });
        try {
            const set = await stage(f.root, f.config, session);
            expect(set.assets.map((entry: any) => entry.target)).toEqual(["icons/anvil.svg"]);
            expect(set.assets[0].credit.notice).toBeUndefined();
            expect(fs.existsSync(path.join(f.root, "build/stage/licenses"))).toBe(false);
        } finally {
            await session.dispose();
        }
    });
});

/** A package whose icon masters sit in a local master root, `private/`. */
function localPackage(notes: Record<string, { icon: string; body: string }>) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "art-icons-local-"));
    roots.push(root);
    fs.mkdirSync(path.join(root, "assets/content"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    for (const name of ["anvil", "bobcat", "armor"]) {
        const file = path.join(root, `private/assets/masters/non-ai/icons/${name}.svg`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, artIcon(name[0].toUpperCase() + name.slice(1)));
    }
    for (const [shortcode, { icon, body }] of Object.entries(notes))
        fs.writeFileSync(
            path.join(root, `assets/content/${shortcode}.md`),
            note({ type: "being", shortcode, name: { full: shortcode }, data: { icon } }, body),
        );
    const config = configFromData(
        {
            contentPackage: "sample",
            packageKind: "modules",
            stats: { lastModifiedBy: "samplebuilder000" },
            compatibility: { minimum: "14", verified: "14" },
            packs: [],
            art: { masterRoots: ["private"] },
        },
        path.join(root, "package-build.config.yaml"),
    );
    return { root, config };
}

/** The icon shortcodes among a list of index records. */
const recordIcons = (records: any[]) =>
    records
        .filter((row: any) => row.asset && row.type === "icon")
        .map((row: any) => row.shortcode)
        .sort();

describe("a package reading icon masters from a local master root", () => {
    const NAMES = {
        smith: { icon: "anvil", body: "Wears ![[sohl-none-icon-armor|armor]]." },
    };

    it("indexes only the named icon masters without a content session", () => {
        const f = localPackage(NAMES);
        const problems: any[] = [];
        expect(recordIcons(indexRecordsFor({ config: f.config, problems }))).toEqual(["anvil"]);
        expect(problems).toEqual([]);
    });

    it("reads only the named icon masters into the note tree", async () => {
        const f = localPackage(NAMES);
        const tree = await noteTree(f.config, { cache: false });
        expect(recordIcons(tree.records)).toEqual(["anvil"]);
    });

    it("indexes the same icons in a content session", async () => {
        const f = localPackage(NAMES);
        const session = await createContentSession({ config: f.config });
        try {
            expect(session.problems).toEqual([]);
            expect(iconNames(session)).toEqual(["anvil"]);
        } finally {
            await session.dispose();
        }
    });
});

describe("the credit source of a master whose provenance names none", () => {
    it("falls back to the master reference, or to the Address of an addressed master", () => {
        const identity = { path: "assets/masters/non-ai/icons/anvil.svg", sha256: "a".repeat(64) };
        const credits = masterCredits(
            new Map<string, any>([
                ["sample-none-icon-anvil", { record: { creator: ["Icon Maker"] }, identity }],
                ["sample-none-icon-seal", { record: { creator: ["Icon Maker"] } }],
                [
                    "sample-none-icon-bolas",
                    { record: { source: "https://example.invalid/bolas" }, identity },
                ],
            ]),
        );
        expect(credits.get("sample-none-icon-anvil")).toEqual({
            reference: `${identity.path}#sha256:${identity.sha256}`,
        });
        expect(credits.get("sample-none-icon-seal")).toEqual({
            reference: "sample-none-icon-seal",
        });
        expect(credits.get("sample-none-icon-bolas")?.source).toBe("https://example.invalid/bolas");
        const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "art-icons-credit-"));
        roots.push(stageDir);
        fs.mkdirSync(path.join(stageDir, "icons"));
        fs.writeFileSync(path.join(stageDir, "icons/seal.svg"), "<svg/>");
        const [entry] = assetsManifest(
            [
                {
                    type: "icon",
                    shortcode: "seal",
                    package: "sample",
                    address: { canonical: "sample-none-icon-seal" },
                    asset: {
                        path: "icons/seal.svg",
                        attribution: ["Icon Maker"],
                        license: "CC0-1.0",
                        source: "",
                    },
                },
            ],
            stageDir,
            [],
            credits,
        );
        expect(entry.credit).toEqual({
            creator: ["Icon Maker"],
            license: "CC0-1.0",
            source: "sample-none-icon-seal",
        });
    });
});
