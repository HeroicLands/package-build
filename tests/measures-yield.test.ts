/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { loadPackConfig } from "../engine/pack-config.mjs";
import { collectContentIndex, emitContentIndex } from "../engine/content-index.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { governingCulture, measureLookup } from "../engine/measures.mjs";
import { P1A_FRONTMATTER_RULES } from "../engine/rules-p1a-frontmatter.mjs";

type Fm = Record<string, any>;
const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const mu = { term: "mu", kind: "area", metric: 0.5 };
const shi = { term: "shi", kind: "weight", metric: 60 };
const hu = { term: "hu", kind: "volume", metric: 20 };
const li = { term: "li", kind: "length", metric: 500 };
const TANTSOU = {
    type: "lore",
    subType: "culture",
    shortcode: "tantsou",
    data: { lang: "one", units: [mu, shi, hu, li] },
};
const COMMON = {
    type: "lore",
    subType: "law",
    shortcode: "commonmeasures",
    data: {
        units: [
            { term: "acre", kind: "area", metric: 0.4047 },
            { term: "pound", kind: "weight", metric: 0.4536 },
        ],
    },
};
const region = (data: Fm, shortcode = "plain") => ({
    type: "place",
    subType: "region",
    shortcode,
    data,
});

function lint(fms: Fm[]) {
    const notes = fms.map((fm) => ({
        file: `${fm.shortcode}.md`,
        raw: `---\n${YAML.stringify(fm)}---\nText.\n`,
        type: fm.type,
        fm,
    }));
    const index = {
        contentPackage: "sohl",
        types: new Set(["lore", "place", "affiliation"]),
        packages: new Set(["sohl"]),
        notes,
        addressHit: (key: string) =>
            notes.find((note) => key === `sohl-note-${note.type}-${note.fm.shortcode}`),
    };
    return lintFrontmatter(index, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY }).findings;
}
const rules = (findings: any[]) => findings.map((finding) => finding.rule);

function records(fms: Fm[]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "measures-"));
    roots.push(root);
    for (const fm of fms)
        fs.writeFileSync(
            path.join(root, `${fm.type}-${fm.shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\nText.\n`,
        );
    return collectContentIndex(root, {
        contentPackage: "sohl",
        skipDirectories: [],
        languages: { one: { tag: "art-x-one" } },
    });
}
const recordOf = (entries: any[], shortcode: string) =>
    entries.find((entry) => entry.shortcode === shortcode);

const wheat = { crop: "wheat", value: 12, unit: "shi", per: "mu" };

describe("units on culture notes", () => {
    it("declares units on lore and yield on place", () => {
        expect(dataFields("lore")?.some((field) => field.name === "units")).toBe(true);
        expect(dataFields("place")?.some((field) => field.name === "yield")).toBe(true);
    });
    it("registers the rule codes", () => {
        const codes = P1A_FRONTMATTER_RULES.map((rule: any) => rule.code);
        for (const code of [
            "units.scope",
            "units.kind",
            "units.metric",
            "units.term-duplicate",
            "yield.scope",
            "yield.value",
            "yield.units-address",
            "yield.units-culture",
            "yield.term-unresolved",
            "yield.unit",
            "yield.per",
        ])
            expect(codes).toContain(code);
    });
    it("accepts a well-formed table with plural and gloss", () => {
        const culture = {
            ...TANTSOU,
            data: { units: [{ ...mu, plural: "mu", gloss: "a field measure" }, shi] },
        };
        expect(lint([culture])).toEqual([]);
    });
    it("rejects an unknown kind", () => {
        const culture = { ...TANTSOU, data: { units: [{ ...mu, kind: "time" }] } };
        expect(rules(lint([culture]))).toContain("units.kind");
    });
    it("rejects a zero and a negative metric", () => {
        for (const metric of [0, -1]) {
            const culture = { ...TANTSOU, data: { units: [{ ...mu, metric }] } };
            expect(rules(lint([culture]))).toContain("units.metric");
        }
    });
    it("rejects a metric that is not a number", () => {
        const culture = { ...TANTSOU, data: { units: [{ ...mu, metric: "half" }] } };
        expect(lint([culture]).length).toBeGreaterThan(0);
    });
    it("rejects a missing term and a list that is not a list", () => {
        const noTerm = { ...TANTSOU, data: { units: [{ kind: "area", metric: 1 }] } };
        expect(lint([noTerm]).length).toBeGreaterThan(0);
        const notList = { ...TANTSOU, data: { units: "mu" } };
        expect(lint([notList]).length).toBeGreaterThan(0);
    });
    it("rejects a repeated term", () => {
        const culture = { ...TANTSOU, data: { units: [mu, { ...mu, metric: 1 }] } };
        expect(rules(lint([culture]))).toContain("units.term-duplicate");
    });
    it("accepts units on the common measures note and refuses them on other lore", () => {
        expect(lint([COMMON])).toEqual([]);
        const law = { ...COMMON, shortcode: "other" };
        expect(rules(lint([law]))).toContain("units.scope");
    });
});

describe("yield on region notes", () => {
    it("accepts a yield read from the region's own culture", () => {
        const found = lint([TANTSOU, region({ culture: "tantsou", yield: [wheat] })]);
        expect(found).toEqual([]);
    });
    it("accepts a yield with an explicit units address", () => {
        const found = lint([TANTSOU, region({ yield: [{ ...wheat, units: "lore-tantsou" }] })]);
        expect(found).toEqual([]);
    });
    it("takes the culture of the nearest ancestor through parents", () => {
        const parent = {
            type: "place",
            subType: "region",
            shortcode: "realm",
            data: { culture: "tantsou" },
        };
        const found = lint([TANTSOU, parent, region({ parents: ["realm"], yield: [wheat] })]);
        expect(found).toEqual([]);
    });
    it("falls back to the common measures note", () => {
        const found = lint([
            COMMON,
            region({ yield: [{ crop: "barley", value: 20, unit: "pound", per: "acre" }] }),
        ]);
        expect(found).toEqual([]);
    });
    it("reads a term the culture lacks from the common measures note", () => {
        const found = lint([
            TANTSOU,
            COMMON,
            region({ culture: "tantsou", yield: [{ ...wheat, unit: "pound" }] }),
        ]);
        expect(found).toEqual([]);
    });
    it("reports a term found nowhere", () => {
        const found = lint([
            TANTSOU,
            region({ culture: "tantsou", yield: [{ ...wheat, per: "acre" }] }),
        ]);
        expect(rules(found)).toContain("yield.term-unresolved");
        expect(rules(lint([region({ yield: [wheat] })]))).toContain("yield.term-unresolved");
    });
    it("reports a unit of the wrong kind", () => {
        const found = lint([
            TANTSOU,
            region({ culture: "tantsou", yield: [{ ...wheat, unit: "li" }] }),
        ]);
        expect(rules(found)).toContain("yield.unit");
        const perWeight = lint([
            TANTSOU,
            region({ culture: "tantsou", yield: [{ ...wheat, per: "shi" }] }),
        ]);
        expect(rules(perWeight)).toContain("yield.per");
    });
    it("accepts a volume unit", () => {
        const found = lint([
            TANTSOU,
            region({ culture: "tantsou", yield: [{ ...wheat, unit: "hu" }] }),
        ]);
        expect(found).toEqual([]);
    });
    it("rejects a nonpositive value", () => {
        for (const value of [0, -3]) {
            const found = lint([
                TANTSOU,
                region({ culture: "tantsou", yield: [{ ...wheat, value }] }),
            ]);
            expect(rules(found)).toContain("yield.value");
        }
    });
    it("rejects bad shapes", () => {
        for (const entry of [
            { ...wheat, value: "twelve" },
            { ...wheat, crop: "" },
            { value: 3, unit: "shi", per: "mu" },
            { ...wheat, per: 4 },
        ])
            expect(
                lint([TANTSOU, region({ culture: "tantsou", yield: [entry] })]).length,
            ).toBeGreaterThan(0);
    });
    it("reports a units address that names no culture note", () => {
        const found = lint([TANTSOU, region({ yield: [{ ...wheat, units: "lore-nowhere" }] })]);
        expect(found.length).toBeGreaterThan(0);
        const law = { ...TANTSOU, subType: "law", shortcode: "plainlaw", data: {} };
        const wrong = lint([law, region({ yield: [{ ...wheat, units: "lore-plainlaw" }] })]);
        expect(rules(wrong)).toContain("yield.units-culture");
        const common = lint([
            COMMON,
            law,
            region({
                yield: [
                    {
                        crop: "barley",
                        value: 2,
                        unit: "pound",
                        per: "acre",
                        units: "lore-plainlaw",
                    },
                ],
            }),
        ]);
        expect(rules(common)).toContain("yield.units-culture");
        expect(rules(common)).not.toContain("yield.term-unresolved");
    });
    it("refuses a yield on a place that is not a region", () => {
        const settlement = {
            ...region({ culture: "tantsou", yield: [wheat] }),
            subType: "settlement",
        };
        expect(lint([TANTSOU, settlement]).length).toBeGreaterThan(0);
    });
});

describe("computed yield", () => {
    it("gives wheat at 12 shi per mu, a shi of 60 kg and a mu of half a hectare, 1440 kg per hectare", () => {
        const entries = records([TANTSOU, region({ culture: "tantsou", yield: [wheat] })]);
        expect(recordOf(entries, "plain").yields).toEqual([{ crop: "wheat", yieldKgPerHa: 1440 }]);
    });
    it("reads the region's governing culture through its parents", () => {
        const parent = {
            type: "place",
            subType: "region",
            shortcode: "realm",
            data: { culture: "tantsou" },
        };
        const entries = records([TANTSOU, parent, region({ parents: ["realm"], yield: [wheat] })]);
        expect(recordOf(entries, "plain").yields).toEqual([{ crop: "wheat", yieldKgPerHa: 1440 }]);
    });
    it("reads an explicit units address", () => {
        const entries = records([
            TANTSOU,
            region({ yield: [{ ...wheat, units: "lore-tantsou" }] }),
        ]);
        expect(recordOf(entries, "plain").yields).toEqual([{ crop: "wheat", yieldKgPerHa: 1440 }]);
    });
    it("publishes a local units address as the qualified Address object", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "measures-out-"));
        roots.push(root);
        for (const fm of [TANTSOU, region({ yield: [{ ...wheat, units: "tantsou" }] })])
            fs.writeFileSync(
                path.join(root, `${fm.type}-${fm.shortcode}.md`),
                `---\n${YAML.stringify(fm)}---\nText.\n`,
            );
        const result = emitContentIndex({
            config: {
                ...loadPackConfig(),
                paths: { content: root, contentIndex: path.join(root, "out") },
                contentPackage: "sohl",
                skipDirectories: [],
                languages: { one: { tag: "art-x-one" } },
                packs: [],
            },
        });
        const published = fs
            .readFileSync(result.file, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line))
            .find((entry) => entry.shortcode === "plain");
        expect(published.data.yield[0].units).toEqual({
            address: "sohl-note-lore-tantsou",
            anchor: null,
            anchorKind: null,
        });
        expect(published.yields).toEqual([{ crop: "wheat", yieldKgPerHa: 1440 }]);
    });
    it("reads the common measures note when no culture applies", () => {
        const entries = records([
            COMMON,
            region({ yield: [{ crop: "barley", value: 1000, unit: "pound", per: "acre" }] }),
        ]);
        const [row] = recordOf(entries, "plain").yields;
        expect(row.yieldKgPerHa).toBeCloseTo((1000 * 0.4536) / 0.4047, 6);
    });
    it("skips a volume unit and an unresolved term without a value", () => {
        const entries = records([
            TANTSOU,
            region({
                culture: "tantsou",
                yield: [
                    { ...wheat, unit: "hu" },
                    { ...wheat, crop: "rice", per: "acre" },
                    { ...wheat, crop: "millet" },
                ],
            }),
        ]);
        expect(recordOf(entries, "plain").yields).toEqual([{ crop: "millet", yieldKgPerHa: 1440 }]);
    });
    it("leaves a region with no yield without the key", () => {
        const entries = records([TANTSOU, region({ culture: "tantsou" })]);
        expect(recordOf(entries, "plain").yields).toBeUndefined();
    });
});

describe("governing culture", () => {
    const notes: Record<string, Fm> = {
        "sohl-note-lore-a": { shortcode: "a", data: {} },
        "sohl-note-lore-b": { shortcode: "b", data: {} },
        "sohl-note-affiliation-realm": { data: { culture: ["a", "b"] } },
        "sohl-note-place-near": { data: { parents: ["far"] } },
        "sohl-note-place-far": { data: { culture: "b" } },
        "sohl-note-place-loop": { data: { parents: ["loop"] } },
    };
    const lookup = measureLookup({
        hit: (key: string) => notes[key],
        package: "sohl",
        types: new Set(["lore", "place", "affiliation"]),
    });
    it("uses the first culture of a list", () => {
        expect(governingCulture({ data: { culture: ["a", "b"] } }, lookup)).toBe(
            notes["sohl-note-lore-a"],
        );
    });
    it("walks to the nearest ancestor that states a culture", () => {
        expect(governingCulture({ data: { parents: ["near"] } }, lookup)).toBe(
            notes["sohl-note-lore-b"],
        );
    });
    it("finds nothing when no ancestor states one, and survives a loop", () => {
        expect(governingCulture({ data: { parents: ["loop"] } }, lookup)).toBeUndefined();
        expect(governingCulture({ data: {} }, lookup)).toBeUndefined();
    });
});
