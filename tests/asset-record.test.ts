/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The `asset` record is complete, and says what it claims to say.
 *
 * **Completeness is derived, not listed.** `ASSET_RECORD_FIELDS` is the
 * emitter's own declaration — it builds every record by iterating it — and the
 * cases below read that same declaration rather than a hand-copied second list.
 * So a field removed from the emitter is a field removed from what the
 * specification's table is checked against, and the disagreement fails here
 * instead of shipping an index whose records quietly stopped carrying a licence.
 *
 * **A guard proves every field is named, never that a claim about one is
 * true**, so the cases after it sample: a record's `path` is walked back to a
 * file that exists, a sidecar replaces an inherited record rather than merging
 * over it, the ancestor walk stops at the type root, a nearer record replaces
 * rather than extends the one above it, and a record that states no rights
 * holder or no terms is a finding.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, it, expect } from "vitest";

import {
    ASSET_RECORD_FIELDS,
    PROVENANCE_FILE,
    PROVENANCE_KEYS,
    collectAssetRecords,
} from "../engine/asset-index.mjs";
import { ASSET_TYPES } from "../engine/asset-types.mjs";
import { assetImageInfoByPathname } from "../engine/art-fields.mjs";
import { ASSETS_SEGMENT } from "../engine/pathnames.mjs";

const SPEC = fs.readFileSync(
    path.resolve(__dirname, "../docs/reference/format-details.md"),
    "utf8",
);

/**
 * The fields the specification's asset-record table names.
 *
 * The narrow parse the other agreement guards use: a table whose first header
 * cell is `` `asset` field `` is that table, and a specification that grows a
 * differently-shaped one fails here rather than being read wrongly.
 */
function documentedAssetFields(): string[] {
    const table = SPEC.match(/^\|\s*`asset` field.*?\n\|[-\s|]+\n((?:\|.*\n)+)/m);
    return (table?.[1] ?? "")
        .trim()
        .split("\n")
        .map((row) => row.trim().replace(/^\|/, "").split("|")[0].trim().replace(/`/g, ""))
        .filter(Boolean);
}

/** A throwaway asset tree: `<root>/<dir>/<file>` plus whatever provenance. */
function assetTree(files: Record<string, string>): string {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "cb-assets-"));
    for (const [rel, body] of Object.entries(files)) {
        const full = path.join(base, ...rel.split("/"));
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, body, "utf8");
    }
    return base;
}

/** A complete provenance record, as YAML text. */
const COMPLETE = [
    "attribution: Tom Rodriguez",
    "license: CC-BY-SA-4.0",
    "ai: false",
    "subject: graphic",
].join("\n");

/**
 * A throwaway asset tree in which every root carries a complete record, for a
 * case about something other than provenance.
 */
function coveredTree(files: Record<string, string>): string {
    const roots = Object.fromEntries(
        ASSET_TYPES.map((entry) => [`${entry.root}/${PROVENANCE_FILE}`, COMPLETE]),
    );
    return assetTree({ ...roots, ...files });
}

/** The record for one canonical address, or `undefined`. */
function recordFor(records: Record<string, any>[], canonical: string) {
    return records.find((r) => r.address?.canonical === canonical);
}

describe("the asset record names every field the emitter declares", () => {
    it("declares fields to check, so the comparison is not vacuous", () => {
        expect(ASSET_RECORD_FIELDS.length).toBeGreaterThan(1);
        expect(ASSET_RECORD_FIELDS.map((f) => f.name)).toContain("path");
    });

    it("emits exactly the declared fields on every record", () => {
        const base = coveredTree({
            "icons/lorc/anvil.svg": "<svg/>",
            "images/beings/thorn.webp": "webp",
            "audio/swoosh.ogg": "ogg",
        });
        const records = collectAssetRecords(base, { contentPackage: "thalorna" });
        expect(records).toHaveLength(3);
        const declared = ASSET_RECORD_FIELDS.map((f) => f.name).sort();
        for (const record of records) {
            expect(Object.keys(record.asset).sort(), record.address.canonical).toEqual(declared);
        }
    });

    it("documents exactly the fields it emits", () => {
        // The half a derived list cannot cover on its own: the emitter and the
        // specification are two statements of one record, and either is free to
        // move without the other.
        expect(documentedAssetFields()).toEqual(ASSET_RECORD_FIELDS.map((f) => f.name));
    });

    it("admits exactly the provenance fields as provenance keys", () => {
        expect([...PROVENANCE_KEYS].sort()).toEqual(
            [
                ...ASSET_RECORD_FIELDS.filter((f) => f.from === "provenance").map((f) => f.name),
                "description",
            ].sort(),
        );
    });
});

describe("an address is derived from the file, and from nothing above it", () => {
    it("takes the type from the root and the shortcode from the filename", () => {
        const base = coveredTree({
            "icons/game-icons/lorc/anvil.svg": "<svg/>",
            "images/beings/creatures/drake.webp": "webp",
            "audio/effects/swoosh1.ogg": "ogg",
        });
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(records.map((r) => r.address.canonical).sort()).toEqual([
            "sohl-none-audio-swoosh1",
            "sohl-none-icon-anvil",
            "sohl-none-image-drake",
        ]);
    });

    it("records a path that walks back to the file, root included", () => {
        const base = coveredTree({ "icons/game-icons/lorc/anvil.svg": "<svg/>" });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.path).toBe("icons/game-icons/lorc/anvil.svg");
        expect(fs.existsSync(path.join(base, ...record.asset.path.split("/")))).toBe(true);
    });

    it("publishes no page, so the address carries no slug", () => {
        const base = coveredTree({ "icons/anvil.svg": "<svg/>" });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.address.slug).toBeUndefined();
    });

    it("takes only the extensions its root declares", () => {
        // The filter that keeps a `provenance.yaml` from being read as an asset,
        // and a `NOTICE.md` or a `.DS_Store` from becoming an address.
        const base = assetTree({
            "icons/anvil.svg": "<svg/>",
            "icons/NOTICE.md": "notice",
            "icons/game-icons-codepoints.json": "{}",
            "icons/save.af": "af",
            [`icons/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "license: CC-BY-SA-4.0",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
        });
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(records.map((r) => r.address.canonical)).toEqual(["sohl-none-icon-anvil"]);
    });

    it("indexes nothing for a directory that is not a root", () => {
        const base = coveredTree({ "ui/logo.webp": "webp", "fonts/plex.woff2": "font" });
        expect(collectAssetRecords(base, { contentPackage: "sohl" })).toEqual([]);
    });

    it("indexes nothing when the package ships no assets at all", () => {
        const base = path.join(os.tmpdir(), "cb-assets-absent", String(Date.now()));
        expect(collectAssetRecords(base, { contentPackage: "sohl" })).toEqual([]);
    });
});

describe("two files under one root cannot claim one address", () => {
    it("fails the build, naming both", () => {
        const base = coveredTree({
            "icons/lorc/anvil.svg": "<svg/>",
            "icons/delapouite/anvil.svg": "<svg/>",
        });
        expect(() => collectAssetRecords(base, { contentPackage: "sohl" })).toThrow(/anvil/);
    });

    it("reports it rather than throwing when a reader supplies `problems`", () => {
        const base = coveredTree({
            "icons/lorc/anvil.svg": "<svg/>",
            "icons/delapouite/anvil.svg": "<svg/>",
        });
        const problems: any[] = [];
        const records = collectAssetRecords(base, { contentPackage: "sohl", problems });
        expect(records).toHaveLength(1);
        expect(problems).toHaveLength(1);
        expect(problems[0].severity).toBe("error");
        expect(problems[0].message).toMatch(/anvil/);
    });

    it("lets one basename sit in two roots, which are two namespaces", () => {
        const base = coveredTree({ "icons/anvil.svg": "<svg/>", "images/anvil.webp": "webp" });
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(records.map((r) => r.address.canonical).sort()).toEqual([
            "sohl-none-icon-anvil",
            "sohl-none-image-anvil",
        ]);
    });

    it("refuses a filename that is not a shortcode", () => {
        const base = coveredTree({ "images/ibm-plex-mono-v20.webp": "webp" });
        expect(() => collectAssetRecords(base, { contentPackage: "sohl" })).toThrow(/shortcode/);
    });
});

describe("provenance resolves per address", () => {
    it("inherits the nearest `provenance.yaml` from an ancestor", () => {
        const base = assetTree({
            [`icons/noun/${PROVENANCE_FILE}`]: [
                "attribution: The Noun Project",
                "source: https://thenounproject.com/",
                "license: LicenseRef-NounProject-Pro",
                "notes: Obtained under a subscription.",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
            "icons/noun/deep/anvil.svg": "<svg/>",
        });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.attribution).toEqual(["The Noun Project"]);
        expect(record.asset.license).toBe("LicenseRef-NounProject-Pro");
    });

    it("stops the walk at the type root", () => {
        // A record above the root would speak for trees it says nothing about,
        // so `assets/provenance.yaml` reaches no address.
        const base = assetTree({
            [PROVENANCE_FILE]: [
                "attribution: Nobody",
                "license: CC0",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
            "icons/anvil.svg": "<svg/>",
        });
        const problems: any[] = [];
        // An uncovered file is left out of the index, with a warning.
        expect(collectAssetRecords(base, { contentPackage: "sohl", problems })).toEqual([]);
        expect(problems.map((p) => p.severity)).toEqual(["warning"]);
        expect(problems.map((p) => p.message)).toEqual([
            expect.stringMatching(/no provenance record covers this file/),
        ]);
    });

    // The nearest record is the whole answer, so a deeper one that states less
    // carries less — nothing is filled in from the record above it.
    it("does not merge a nearer record with the one above it", () => {
        const base = assetTree({
            [`icons/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "license: CC-BY-SA-4.0",
                "notes: everything in this tree",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
            [`icons/game-icons/${PROVENANCE_FILE}`]: [
                "attribution: Lorc",
                "license: CC-BY-3.0",
                "source: https://game-icons.net",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
            "icons/game-icons/anvil.svg": "<svg/>",
        });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.attribution).toEqual(["Lorc"]);
        expect(record.asset.source).toBe("https://game-icons.net");
        expect(record.asset.notes).toBe("");
    });

    it("lets a sidecar replace an inherited record wholesale", () => {
        const base = assetTree({
            [`icons/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "license: CC-BY-SA-4.0",
                "notes: everything in this tree",
                "ai: true",
                "subject: graphic",
            ].join("\n"),
            "icons/anvil.svg": "<svg/>",
            "icons/anvil.svg.yaml": [
                "attribution: Lorc",
                "license: CC-BY-3.0",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
        });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.attribution).toEqual(["Lorc"]);
        expect(record.asset.license).toBe("CC-BY-3.0");
        expect(record.asset.ai).toBe(false);
        // Replaced, not merged: the inherited note does not survive, which is
        // the whole reason a sidecar is written rather than a nearer directory.
        expect(record.asset.notes).toBe("");
    });

    it("states every field, blank where nothing records one", () => {
        const base = assetTree({
            "images/thorn.webp": "webp",
            "images/thorn.webp.yaml": [
                "attribution: ",
                "license: CC0-1.0",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
        });
        const problems: any[] = [];
        const [record] = collectAssetRecords(base, { contentPackage: "harnensemble", problems });
        for (const field of ASSET_RECORD_FIELDS) {
            if (field.from === "master") {
                expect(record.asset[field.name]).toBeNull();
                continue;
            }
            if (field.type === "strings") {
                expect(Array.isArray(record.asset[field.name]), field.name).toBe(true);
                continue;
            }
            const expected = field.type === "boolean" ? "boolean" : "string";
            expect(typeof record.asset[field.name], field.name).toBe(expected);
        }
        expect(record.asset.attribution).toEqual([]);
        expect(record.asset.ai).toBe(false);
    });

    it("states `ai` as the boolean the file declares, false and true alike", () => {
        const base = assetTree({
            [`icons/noun/${PROVENANCE_FILE}`]: [
                "attribution: Someone",
                "license: CC0",
                "ai: false",
                "subject: graphic",
            ].join("\n"),
            "icons/noun/anvil.svg": "<svg/>",
            [`images/drawn/${PROVENANCE_FILE}`]: [
                "attribution: Someone Else",
                "license: CC0",
                "ai: true",
                "subject: graphic",
            ].join("\n"),
            "images/drawn/thorn.webp": "webp",
        });
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        const anvil = recordFor(records, "sohl-none-icon-anvil");
        const thorn = recordFor(records, "sohl-none-image-thorn");
        expect(anvil?.asset.ai).toBe(false);
        expect(thorn?.asset.ai).toBe(true);
    });

    it("accepts a case-variant spelling the YAML parser itself resolves to a boolean", () => {
        // `TRUE` is not a string here — the YAML 1.2 core schema this parser
        // reads resolves it to the native boolean `true` before this code ever
        // sees a value, so there is nothing for the strict check to refuse.
        const base = assetTree({
            [`icons/${PROVENANCE_FILE}`]: [
                "attribution: Someone",
                "license: CC0",
                "ai: TRUE",
                "subject: graphic",
            ].join("\n"),
            "icons/anvil.svg": "<svg/>",
        });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.ai).toBe(true);
    });

    it.each(["yes", "1", "maybe"])(
        "refuses a non-boolean `ai: %s` with a located finding distinct from the unknown-key one",
        (malformed) => {
            const base = assetTree({
                [`icons/${PROVENANCE_FILE}`]: [
                    "attribution: Someone",
                    "license: CC0",
                    `ai: ${malformed}`,
                ].join("\n"),
                "icons/anvil.svg": "<svg/>",
            });
            const problems: any[] = [];
            const records = collectAssetRecords(base, { contentPackage: "sohl", problems });

            // Accepted and stringified is exactly what this must not do: the
            // record carries no `ai` at all rather than a value that would read
            // as truthy either way.
            expect(records).toHaveLength(1);
            expect(records[0].asset.ai).toBe(false);

            const finding = problems.find((p) => /`ai`/.test(p.message));
            expect(finding).toBeDefined();
            expect(finding.severity).toBe("error");
            expect(finding.line).toBeTypeOf("number");
            expect(finding.message).not.toMatch(/is not a provenance key/);
            expect(finding.message).toMatch(/boolean/);
        },
    );

    it.each(["[Ann Artist, Bo Producer]", "42", "true", "{name: Artist}", "null"])(
        "refuses non-text attribution %s with a located finding",
        (value) => {
            const base = assetTree({
                [`icons/${PROVENANCE_FILE}`]: [
                    `attribution: ${value}`,
                    "license: CC0",
                    "ai: false",
                    "subject: graphic",
                ].join("\n"),
                "icons/anvil.svg": "<svg/>",
            });
            const problems: any[] = [];
            const [record] = collectAssetRecords(base, { contentPackage: "sohl", problems });
            expect(record.asset.attribution).toEqual([]);
            expect(problems).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        severity: "error",
                        line: 1,
                        message: expect.stringMatching(/attribution.*single text string/),
                    }),
                ]),
            );
        },
    );

    it("keeps the present string parsing for every other provenance key", () => {
        const base = assetTree({
            [`icons/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "source: https://example.test/",
                "ai: false",
                "subject: graphic",
                "license: CC-BY-SA-4.0",
                "notes: a note",
            ].join("\n"),
            "icons/anvil.svg": "<svg/>",
        });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.attribution).toEqual(["Tom Rodriguez"]);
        expect(record.asset.source).toBe("https://example.test/");
        expect(record.asset.license).toBe("CC-BY-SA-4.0");
        expect(record.asset.notes).toBe("a note");
        expect(Array.isArray(record.asset.attribution)).toBe(true);
        expect(typeof record.asset.source).toBe("string");
        expect(typeof record.asset.license).toBe("string");
        expect(typeof record.asset.notes).toBe("string");
    });

    it("reports an unknown key rather than dropping it", () => {
        // `licence` beside `license` is otherwise an attribution record that
        // looks complete and carries nothing.
        const base = assetTree({
            [`icons/${PROVENANCE_FILE}`]: "licence: CC-BY-SA-4.0",
            "icons/anvil.svg": "<svg/>",
        });
        const problems: any[] = [];
        const records = collectAssetRecords(base, { contentPackage: "sohl", problems });
        expect(records).toHaveLength(1);

        const unknown = problems.find((p) => /`licence` is not a provenance key/.test(p.message));
        expect(unknown).toBeDefined();
        expect(unknown.file).toContain(PROVENANCE_FILE);

        // And the record is short a licence because of it, which is the finding
        // that makes the typo impossible to ship rather than merely reported.
        expect(problems.some((p) => /states `license`/.test(p.message))).toBe(true);
        expect(problems[0].line).toBe(1);
    });
});

describe("the roots are a closed list", () => {
    it("declares one root per type, and each root one type", () => {
        const roots = ASSET_TYPES.map((entry) => entry.root);
        const types = ASSET_TYPES.map((entry) => entry.type);
        expect(new Set(roots).size).toBe(roots.length);
        expect(new Set(types).size).toBe(types.length);
    });

    it("declares no font root, because a font has no address", () => {
        expect(ASSET_TYPES.map((entry) => entry.root)).not.toContain("fonts");
        expect(ASSET_TYPES.map((entry) => entry.type)).not.toContain("font");
    });
});

/** A minimal PNG whose header states the given pixel size, nothing else. */
function pngBytes(width: number, height: number): Buffer {
    const signature = Buffer.from("89504e470d0a1a0a", "hex");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(13, 0);
    const type = Buffer.from("IHDR", "ascii");
    const w = Buffer.alloc(4);
    w.writeUInt32BE(width, 0);
    const h = Buffer.alloc(4);
    h.writeUInt32BE(height, 0);
    return Buffer.concat([signature, length, type, w, h]);
}

describe("`role` names what a picture is for, and is closed to the `image` type", () => {
    it.each(["portrait", "emblem", "banner", "plate", "map"])(
        "accepts the declared role %s on an image address",
        (role) => {
            const base = assetTree({
                [`images/${PROVENANCE_FILE}`]: [
                    "attribution: Tom Rodriguez",
                    "license: CC-BY-SA-4.0",
                    "ai: false",
                    "subject: graphic",
                    `role: ${role}`,
                ].join("\n"),
                "images/thorn.webp": "webp",
            });
            const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
            expect(record.asset.role).toBe(role);
        },
    );

    it("refuses a value outside the closed set, with its position", () => {
        const base = assetTree({
            [`images/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "license: CC-BY-SA-4.0",
                "role: cover",
            ].join("\n"),
            "images/thorn.webp": "webp",
        });
        const problems: any[] = [];
        const records = collectAssetRecords(base, { contentPackage: "sohl", problems });
        expect(records[0].asset.role).toBe("");

        const finding = problems.find((p) => /`role`/.test(p.message));
        expect(finding).toBeDefined();
        expect(finding.severity).toBe("error");
        expect(finding.line).toBeTypeOf("number");
        expect(finding.message).toMatch(/portrait/);
        expect(finding.message).toMatch(/cover/);
    });

    it("refuses a role declared on an icon address", () => {
        const base = assetTree({
            [`icons/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "license: CC-BY-SA-4.0",
                "role: portrait",
            ].join("\n"),
            "icons/anvil.svg": "<svg/>",
        });
        const problems: any[] = [];
        const records = collectAssetRecords(base, { contentPackage: "sohl", problems });
        expect(records[0].asset.role).toBe("");

        const finding = problems.find((p) => /`role`/.test(p.message));
        expect(finding).toBeDefined();
        expect(finding.severity).toBe("error");
        expect(finding.message).toMatch(/icon/);
        expect(finding.message).toMatch(/image/);
    });
});

describe("`width` and `height` come from the walk, not from provenance", () => {
    it("measures a raster file's own pixel dimensions", () => {
        const base = coveredTree({});
        fs.mkdirSync(path.join(base, "images"), { recursive: true });
        fs.writeFileSync(path.join(base, "images", "thorn.png"), pngBytes(640, 480));
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.width).toBe(640);
        expect(record.asset.height).toBe(480);
    });

    it("leaves an SVG's dimensions blank, rather than guessing from a viewBox", () => {
        const base = coveredTree({
            "images/thorn.svg": '<svg viewBox="0 0 640 480"></svg>',
        });
        const [record] = collectAssetRecords(base, { contentPackage: "sohl" });
        expect(record.asset.width).toBe("");
        expect(record.asset.height).toBe("");
    });
});

describe("a renderer sizes a picture by the pathname it resolved to", () => {
    it("keys an image's role and pixels by the same pathname `readAssetAddress` resolves", () => {
        const base = assetTree({
            [`images/${PROVENANCE_FILE}`]: [
                "attribution: Tom Rodriguez",
                "license: CC-BY-SA-4.0",
                "ai: false",
                "subject: graphic",
                "role: portrait",
            ].join("\n"),
        });
        fs.writeFileSync(path.join(base, "images", "thorn.png"), pngBytes(640, 480));
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        const info = assetImageInfoByPathname(records);
        const key = `sohl/${ASSETS_SEGMENT}/images/thorn.png`;
        expect(info.get(key)).toEqual({
            type: "image",
            role: "portrait",
            width: 640,
            height: 480,
        });
    });

    it("carries a vector's blank width and height through rather than dropping them", () => {
        const base = coveredTree({
            "icons/anvil.svg": "<svg/>",
        });
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        const info = assetImageInfoByPathname(records);
        const key = `sohl/${ASSETS_SEGMENT}/icons/anvil.svg`;
        expect(info.get(key)).toEqual({ type: "icon", role: undefined, width: "", height: "" });
    });

    it("omits a role an asset never declared, rather than a blank one", () => {
        const base = coveredTree({
            "images/map.webp": "webp",
        });
        const records = collectAssetRecords(base, { contentPackage: "sohl" });
        const info = assetImageInfoByPathname(records);
        const key = `sohl/${ASSETS_SEGMENT}/images/map.webp`;
        expect(info.get(key)?.role).toBeUndefined();
    });
});

it("refuses the master-only alternative in a provenance sidecar", () => {
    const base = assetTree({
        "images/example.svg": "<svg/>",
        "images/example.svg.yaml": `${COMPLETE}\nnonAiAlternative: sample-none-icon-drawing\n`,
    });
    const problems: any[] = [];
    const [record] = collectAssetRecords(base, { contentPackage: "sample", problems });
    expect(record.asset.nonAiAlternative).toBeNull();
    expect(
        problems.some((finding) => /nonAiAlternative.*not a provenance key/.test(finding.message)),
    ).toBe(true);
});
