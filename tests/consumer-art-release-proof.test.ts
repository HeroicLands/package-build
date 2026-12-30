/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
    archivePrefix,
    artworkMembers,
    assertDerivativeRights,
    assertMasterCredit,
    assertPartsList,
    clearOutputs,
    isolatedCacheEnv,
    releaseArchives,
    releaseArt,
    releaseDigest,
    releaseMasters,
    releaseParts,
    releasePrefix,
} from "../ci/consumer-art-release-proof.mjs";
import { archiveFetch } from "../ci/consumer-art-release-network.mjs";

const tag = "v1.2.3";
const root = "https://github.com/HeroicLands/art/releases";
const release = {
    id: 17,
    tag_name: tag,
    draft: false,
    published_at: "2026-01-01T00:00:00Z",
    html_url: `${root}/tag/${tag}`,
};
const asset = (name: string, id: number, size: number) => ({
    id,
    name,
    state: "uploaded",
    size,
    digest: `sha256:${String(id).padStart(64, "0")}`,
    browser_download_url: `${root}/download/${tag}/${name}`,
});
const listName = (prefix = "art") => `${prefix}-originals-1.2.3-parts.json`;
function assets(parts = 1, prefix = "art", list = parts > 1) {
    const archives = Array.from({ length: parts }, (_, i) => {
        const name = `${prefix}-originals-1.2.3${parts === 1 ? "" : `-part${i + 1}of${parts}`}.zip`;
        return [asset(name, i * 2 + 1, 2048), asset(`${name}.sha256`, i * 2 + 2, 100)];
    }).flat();
    return list ? [...archives, asset(listName(prefix), 900, 512)] : archives;
}

it("pins every native digest in the complete single and multipart release sets", () => {
    expect(releaseArchives(release, assets(), tag)[0]).toMatchObject({
        name: "art-originals-1.2.3.zip",
        sha256: "1".padStart(64, "0"),
        checksum: { sha256: "2".padStart(64, "0") },
    });
    expect(releaseArchives(release, assets(3).reverse(), tag).map((a: any) => a.name)).toEqual(
        [1, 2, 3].map((n) => `art-originals-1.2.3-part${n}of3.zip`),
    );
});

it.each([
    ["draft", { draft: true }],
    ["unpublished", { published_at: null }],
    ["wrong tag", { tag_name: "v1.2.4" }],
    ["other repository", { html_url: "https://github.com/Other/art/releases/tag/v1.2.3" }],
])("refuses a %s release", (_, patch) => {
    expect(() => releaseArchives({ ...release, ...(patch as object) }, assets(), tag)).toThrow();
});

it.each([
    ["absent digest", { digest: null }],
    ["malformed digest", { digest: `sha512:${"a".repeat(64)}` }],
    ["incomplete upload", { state: "new" }],
    ["oversized ZIP", { size: 2_000_000_001 }],
    [
        "signed URL",
        {
            browser_download_url: `${root}/download/${tag}/art-originals-1.2.3.zip?token=private`,
        },
    ],
    ["other tag URL", { browser_download_url: `${root}/download/v1.2.4/art-originals-1.2.3.zip` }],
])("refuses %s instead of deriving replacement release facts", (_, patch) => {
    const list = assets();
    Object.assign(list[0], patch);
    expect(() => releaseArchives(release, list, tag)).toThrow();
});

it("refuses incomplete, duplicate, nonsequential and mixed attachment sets", () => {
    const list = assets(2);
    for (const wrong of [
        list.slice(1),
        [list[0], list[0], ...list.slice(2)],
        [...assets(), ...list],
        [list[2], list[3], list[4]],
        assets(2, "art", false),
        assets(1, "art", true),
    ])
        expect(() => releaseArchives(release, wrong, tag)).toThrow();
    const repeatedId = assets();
    repeatedId[1].id = repeatedId[0].id;
    expect(() => releaseArchives(release, repeatedId, tag)).toThrow();
    const hugeSidecar = assets();
    hugeSidecar[1].size = 1025;
    expect(() => releaseArchives(release, hugeSidecar, tag)).toThrow();
});

it("pins a split release's parts list beside its archives and a single ZIP's as null", () => {
    expect(releaseArchives(release, assets(2), tag)).toHaveLength(2);
    expect(releaseParts(release, assets(2), tag)).toEqual({
        id: 900,
        name: listName(),
        url: `${root}/download/${tag}/${listName()}`,
        sha256: "900".padStart(64, "0"),
        bytes: 512,
    });
    expect(releaseParts(release, assets(), tag)).toBeNull();
});

it.each([
    [
        "a split release without its parts list",
        () => assets(2, "art", false),
        /requires its parts list/,
    ],
    ["a single ZIP with a parts list", () => assets(1, "art", true), /has no parts list/],
    [
        "a metadata index",
        () => [...assets(), asset("art-metadata.jsonl", 100, 4096)],
        /^art-metadata\.jsonl: release asset is not a ZIP, a ZIP checksum or the parts list/,
    ],
    [
        "a parts list for another version",
        () => [...assets(2, "art", false), asset("art-originals-1.2.4-parts.json", 100, 512)],
        /^art-originals-1\.2\.4-parts\.json: release asset is not a ZIP/,
    ],
    [
        "an oversized parts list",
        () => {
            const list = assets(2);
            list[4].size = 1024 ** 2 + 1;
            return list;
        },
        /parts list exceeds its limit/,
    ],
    [
        "parts numbered without their count",
        () =>
            assets(2).map((entry: any) => {
                const name = entry.name.replace(/of2\.zip/, ".zip");
                return { ...entry, name, browser_download_url: `${root}/download/${tag}/${name}` };
            }),
        /release part is mixed or nonsequential/,
    ],
    [
        "an extra ZIP checksum",
        () => [...assets(), asset("extra.zip.sha256", 200, 100)],
        /^extra\.zip\.sha256: checksum has no ZIP/,
    ],
    [
        "another extra asset",
        () => [...assets(), asset("notes.txt", 200, 100)],
        /^notes\.txt: release asset is not a ZIP/,
    ],
])("refuses %s", (_, build, message) => {
    expect(() => releaseArchives(release, build(), tag)).toThrow(message);
});

it("keeps the 32-pair archive limit with the parts list", () => {
    expect(releaseArchives(release, assets(32), tag)).toHaveLength(32);
    expect(() => releaseArchives(release, assets(33), tag)).toThrow();
    expect(() => releaseArchives(release, assets(33, "art", false), tag)).toThrow(
        /exceeds 32 ZIP\/checksum pairs/,
    );
});

it("checks a split release's parts list against its archives", () => {
    const archives = releaseArchives(release, assets(2), tag);
    const list = {
        version: "1.2.3",
        parts: archives.map((archive: any) => ({ file: archive.name, sha256: archive.sha256 })),
    };
    expect(() => assertPartsList(list, archives, tag)).not.toThrow();
    expect(() => assertPartsList({ ...list, version: "1.2.4" }, archives, tag)).toThrow(
        /another version/,
    );
    expect(() => assertPartsList({ ...list, parts: list.parts.slice(1) }, archives, tag)).toThrow(
        /does not list every part/,
    );
    expect(() =>
        assertPartsList({ ...list, parts: [...list.parts].reverse() }, archives, tag),
    ).toThrow(/names art-originals-1\.2\.3-part2of2\.zip where the release has/);
    expect(() =>
        assertPartsList(
            { ...list, parts: [list.parts[0], { ...list.parts[1], sha256: "f".repeat(64) }] },
            archives,
            tag,
        ),
    ).toThrow(/part2of2\.zip: the parts list states another SHA-256/);
});

it("checks derivative rights against the released master for each address", () => {
    const rights = new Map([
        ["thalorna-none-image-first", "First rights statement"],
        ["thalorna-none-image-second", "Second rights statement"],
        ["thalorna-none-image-unspecified", undefined],
    ]);
    expect(() =>
        assertDerivativeRights(rights, "thalorna-none-image-first", "First rights statement"),
    ).not.toThrow();
    expect(() =>
        assertDerivativeRights(rights, "thalorna-none-image-unspecified", undefined),
    ).not.toThrow();
    expect(() => assertDerivativeRights(rights, "thalorna-none-image-first", undefined)).toThrow(
        /rights/,
    );
    expect(() =>
        assertDerivativeRights(rights, "thalorna-none-image-first", "Second rights statement"),
    ).toThrow(/rights/);
    expect(() => assertDerivativeRights(rights, "thalorna-none-image-absent", undefined)).toThrow(
        /master/,
    );
});

it("observes the real cold fetch and refuses warm archive requests before delegating", async () => {
    const url = assets()[0].browser_download_url;
    const fetch = vi.fn(async () => "real transport result");
    const record = vi.fn();
    const options = { redirect: "manual" };
    expect(await archiveFetch(fetch, [url], "cold", record)(url, options)).toBe(
        "real transport result",
    );
    expect(fetch).toHaveBeenCalledExactlyOnceWith(url, options);
    expect(record).toHaveBeenCalledExactlyOnceWith(url);
    fetch.mockClear();
    record.mockClear();
    await expect(archiveFetch(fetch, [url], "warm", record)(new URL(url), options)).rejects.toThrow(
        "warm artwork cache",
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledExactlyOnceWith(url);
    await expect(
        archiveFetch(fetch, [url], "warm", record)("https://example.invalid/dependency", options),
    ).resolves.toBe("real transport result");
});

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
it("removes all generated and derivative caches while retaining materialized dependencies", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "release-proof-"));
    roots.push(root);
    for (const relative of [
        "build/stage/image.jpg",
        "build/content-index/metadata.jsonl",
        "build/.cache/art/image.jpg",
        "build/cache/note-page/value",
        "build/cache/foreign/input",
        "build/cache/metadata/input",
        "build/cache/navigation/input",
        "assets/source.png",
    ]) {
        const file = path.join(root, relative);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, "original bytes");
    }
    clearOutputs(root);
    expect(fs.readdirSync(path.join(root, "build"))).toEqual(["cache"]);
    expect(fs.readdirSync(path.join(root, "build/cache")).sort()).toEqual([
        "foreign",
        "metadata",
        "navigation",
    ]);
    expect(fs.readFileSync(path.join(root, "assets/source.png"), "utf8")).toBe("original bytes");
});

it("wires exact real-release inputs and retains its receipt without publishing consumer content", () => {
    const workflow = fs.readFileSync(
        new URL("../.gitea/workflows/consumer-proof.yml", import.meta.url),
        "utf8",
    );
    expect(workflow).toContain("thalorna-art-release");
    expect(workflow).toContain("ART_RELEASE_TAG: ${{ github.event.inputs.art_release_tag }}");
    expect(workflow).toContain("CONSUMER_SHA: ${{ github.event.inputs.consumer_sha }}");
    expect(workflow).toContain("path: ${{ runner.temp }}/consumer-proof/art-release-evidence/");
    const shell = fs.readFileSync(new URL("../ci/consumer-proof.sh", import.meta.url), "utf8");
    expect(shell).toContain('node "$root/ci/consumer-art-release-proof.mjs"');
    expect(shell).toContain('guard="$PWD/ci/consumer-lock-guard.mjs"');
});

it("pins native release identity and bytes independently of a movable tag", () => {
    const selected = releaseArchives(release, assets(), tag);
    const digest = releaseDigest(release, selected);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(releaseDigest({ ...release, id: 18 }, selected)).not.toBe(digest);
    expect(
        releaseDigest(
            release,
            selected.map((part) => ({ ...part, sha256: "f".repeat(64) })),
        ),
    ).not.toBe(digest);
    expect(releaseDigest(release, releaseArchives(release, assets().reverse(), tag))).toBe(digest);
    expect(releaseDigest(release, selected, null)).toBe(digest);
    const split = releaseArchives(release, assets(2), tag);
    const parts = releaseParts(release, assets(2), tag);
    const listed = releaseDigest(release, split, parts);
    expect(listed).not.toBe(releaseDigest(release, split));
    expect(releaseDigest(release, split, { ...parts, sha256: "f".repeat(64) })).not.toBe(listed);
});

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const member = (name: string, text = name) => ({ name, bytes: text.length, sha256: sha(text) });

it("sorts a part's members into the catalog, masters and vendored icons", () => {
    const inventory = [
        member("CATALOG.md"),
        member("assets/masters/non-ai/paintings/landscape.png"),
        member("assets/masters/ai/icons/Arcane/zemor-hodhis/eye.svg"),
        member("assets/vendor/game-icons/lorc/bolas.svg"),
        member("assets/vendor/game-icons/license.txt"),
    ];
    const sorted = artworkMembers("part1", inventory);
    expect(sorted.catalogs).toBe(1);
    expect(sorted.masters.map((entry) => entry.name)).toEqual([
        "assets/masters/non-ai/paintings/landscape.png",
        "assets/masters/ai/icons/Arcane/zemor-hodhis/eye.svg",
    ]);
});

it.each([
    "README.md",
    "artwork/portrait.svg",
    "art-metadata.jsonl",
    "assets/masters/portrait.svg",
    "assets/masters/non-ai/portrait.webp",
    "assets/masters/non-ai/../portrait.svg",
    "assets/vendor/game-icons/../escape.svg",
    "other/portrait.svg",
])("refuses the archive member %s", (name) => {
    expect(() => artworkMembers("part1", [member("CATALOG.md"), member(name)])).toThrow(
        /^part1: .* is not CATALOG\.md, a master under assets\/masters\/ or a vendored icon file/,
    );
});

it("requires one catalog and a master across the parts of a release", () => {
    const masterOne = member("assets/masters/non-ai/icons/one.svg");
    const vendored = member("assets/vendor/game-icons/lorc/bolas.svg");
    expect(
        releaseMasters([
            { name: "p1", inventory: [member("CATALOG.md"), masterOne] },
            { name: "p2", inventory: [vendored] },
        ]),
    ).toEqual([{ archive: "p1", ...masterOne }]);
    expect(() => releaseMasters([{ name: "p1", inventory: [masterOne] }])).toThrow(
        /one CATALOG\.md/,
    );
    expect(() =>
        releaseMasters([
            { name: "p1", inventory: [member("CATALOG.md"), masterOne] },
            { name: "p2", inventory: [member("CATALOG.md")] },
        ]),
    ).toThrow(/one CATALOG\.md/);
    expect(() =>
        releaseMasters([{ name: "p1", inventory: [member("CATALOG.md"), vendored] }]),
    ).toThrow(/holds no master/);
});

it("takes the archive prefix from the archive names, whatever the consumer", () => {
    expect(releasePrefix(release, assets(), tag)).toBe("art");
    const named = assets(1, "artthalorna");
    expect(releasePrefix(release, named, tag)).toBe("artthalorna");
    expect(releaseArchives(release, named, tag)[0].name).toBe("artthalorna-originals-1.2.3.zip");
    expect(archivePrefix("art-originals-1.2.3-part1of2.zip")).toBe("art");
});

it("pins a different digest for a release under another prefix", () => {
    const one = releaseArchives(release, assets(), tag);
    const two = releaseArchives(release, assets(1, "artthalorna"), tag);
    expect(releaseDigest(release, one)).not.toBe(releaseDigest(release, two));
});

it.each(["Art", "art-thalorna", "art.thalorna", "art_thalorna", ""])(
    "refuses the archive prefix %j",
    (prefix) => {
        const list = assets().map((entry: any) => {
            const name = entry.name.replace(/^art/, prefix);
            return { ...entry, name, browser_download_url: `${root}/download/${tag}/${name}` };
        });
        expect(() => releasePrefix(release, list, tag)).toThrow(/an archive is named/);
    },
);

it("overlays only the release's archives", () => {
    const art = releaseArt({ archives: releaseArchives(release, assets(2), tag) });
    expect(Object.keys(art)).toEqual(["archives"]);
    expect(art.archives).toEqual(
        [1, 2].map((n) => ({
            url: `${root}/download/${tag}/art-originals-1.2.3-part${n}of2.zip`,
            sha256: String(n * 2 - 1).padStart(64, "0"),
        })),
    );
    expect(
        releaseArt(
            { archives: releaseArchives(release, assets(), tag) },
            (url: string) => `https://127.0.0.1:1${new URL(url).pathname}`,
        ).archives[0].url,
    ).toBe(`https://127.0.0.1:1/HeroicLands/art/releases/download/${tag}/art-originals-1.2.3.zip`);
});

const credit = {
    attribution: ["Painter"],
    ai: false,
    license: "CC0-1.0",
    nonAiAlternative: null,
};

it("requires an icon's indexed credit, licence, AI status and alternative to be its master's", () => {
    const address = "thalorna-none-icon-acting";
    expect(() => assertMasterCredit(address, credit, credit, "icon")).not.toThrow();
    for (const [patch, message] of [
        [{ attribution: ["Someone else"] }, /indexed attribution differs from its master/],
        [{ license: "CC-BY-4.0" }, /indexed license differs from its master/],
        [{ ai: true }, /indexed ai differs from its master/],
        [{ nonAiAlternative: "thalorna-none-icon-other" }, /indexed alternative differs/],
    ] as const)
        expect(() => assertMasterCredit(address, { ...credit, ...patch }, credit, "icon")).toThrow(
            message,
        );
});

it("requires a recipe picture to list its master's creators and carry its AI status", () => {
    const address = "thalorna-none-image-characterbnr";
    const master = { attribution: ["Painter"], ai: true };
    const indexed = { attribution: ["Painter", "Package rights holder"], ai: true, license: "x" };
    expect(() => assertMasterCredit(address, indexed, master, "recipe")).not.toThrow();
    expect(() =>
        assertMasterCredit(
            address,
            { ...indexed, attribution: ["Package rights holder"] },
            master,
            "recipe",
        ),
    ).toThrow(/indexed attribution omits the master's creator Painter/);
    expect(() => assertMasterCredit(address, { ...indexed, ai: false }, master, "recipe")).toThrow(
        /indexed ai differs from its master/,
    );
});

it("keeps the proof cache out of an inherited shared cache directory", () => {
    const scratch = path.join(os.tmpdir(), "proof-scratch-cache");
    const env = isolatedCacheEnv(
        { PACKAGE_BUILD_CACHE_DIR: "/shared/cache", XDG_CACHE_HOME: "/user/cache", KEEP: "1" },
        scratch,
    );
    expect(env.XDG_CACHE_HOME).toBe(scratch);
    expect(env).not.toHaveProperty("PACKAGE_BUILD_CACHE_DIR");
    expect(env.KEEP).toBe("1");
});
