/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { parseAddress } from "../engine/address.mjs";
import {
    checkChargen,
    checkOccupations,
    normalizeChargen,
    normalizeOccupations,
} from "../engine/chargen.mjs";

function note(type: string, subType: string, shortcode: string, data: any = {}) {
    const fm = { type, subType, shortcode, name: { full: shortcode }, tags: [] as string[], data };
    return { file: `${shortcode}.md`, fm, raw: `---\n${stringify(fm)}---\n` };
}

function fixture() {
    const culture = note("lore", "culture", "khelathiclt", {
        occupations: [
            { key: "porter", name: "Grain porter", description: "Moves sacks to the granary." },
            {
                key: "tallyclerk",
                name: "Granary tally clerk",
                description: "Records the grain received.",
            },
        ],
    });
    const other = note("lore", "culture", "otherclt", {
        occupations: [{ key: "sailor", name: "Sailor", description: "Works aboard a ship." }],
    });
    const place = note("place", "region", "granaries");
    const guide = note("doc", "settingguide", "guide", { culture: "khelathiclt" });
    const template = note("being", "npc", "porter");
    const skill = note("skill", "physical", "lifting");
    const affiliation = note("affiliation", "guild", "porters");
    const chargen = note("doc", "chargen", "chargen", {
        culture: "khelathiclt",
        guide: "guide",
        origins: [{ key: "granaries", place: "granaries", name: "Granary district" }],
        tables: [
            { key: "home", kind: "origin", rows: [{ ref: "granaries" }] },
            {
                key: "household",
                kind: "household",
                purpose: "population",
                die: 100,
                when: { origin: "granaries" },
                rows: [
                    { ref: "porter", weight: 80 },
                    { ref: "tallyclerk", weight: 20 },
                ],
            },
            {
                key: "trade",
                kind: "occupation",
                purpose: "adventurer",
                die: 20,
                when: { origin: "granaries" },
                rows: [
                    { ref: "porter", weight: 12 },
                    { ref: "tallyclerk", weight: 8 },
                ],
            },
        ],
    });
    const records = [culture, other, place, guide, template, skill, affiliation, chargen];
    const index = {
        contentPackage: "thalorna",
        types: new Set(["lore", "doc", "place", "being", "skill", "affiliation"]),
        addressHit: (key: string) =>
            records.find((n) => key === `thalorna-note-${n.fm.type}-${n.fm.shortcode}`),
    };
    return {
        culture,
        other,
        place,
        guide,
        template,
        skill,
        affiliation,
        chargen,
        records,
        options: { index },
    };
}

describe("chargen catalogs and tables", () => {
    it("joins shared occupations while preserving independent weights and exact ranges", () => {
        const { chargen, options } = fixture();
        const result = normalizeChargen(chargen, options);
        expect(result.findings).toEqual([]);
        expect(result.tables.map((table: any) => table.key)).toEqual([
            "home",
            "household",
            "trade",
        ]);
        expect(result.rows.filter((row: any) => row.tableKey === "trade")).toMatchObject([
            {
                ordinal: 1,
                ref: "porter",
                name: "Grain porter",
                weight: 12,
                rangeStart: 1,
                rangeEnd: 12,
            },
            {
                ordinal: 2,
                ref: "tallyclerk",
                name: "Granary tally clerk",
                weight: 8,
                rangeStart: 13,
                rangeEnd: 20,
            },
        ]);
        for (const [tableKey, die] of [
            ["household", 100],
            ["trade", 20],
        ] as const) {
            const rows = result.rows.filter((row: any) => row.tableKey === tableKey);
            expect(rows[0].rangeStart).toBe(1);
            expect(rows[1].rangeStart).toBe(rows[0].rangeEnd + 1);
            expect(rows[1].rangeEnd).toBe(die);
        }
        expect(result.rows[0]).toMatchObject({
            sourceAddress: "thalorna-note-place-granaries",
            rangeStart: null,
            rangeEnd: null,
            name: "Granary district",
        });
        expect(result.rows[1]).toMatchObject({
            sourceAddress: "thalorna-note-lore-khelathiclt",
            description: "Moves sacks to the granary.",
        });
    });

    it("keeps identities when a label changes and leaves source data untouched", () => {
        const { chargen, culture, options } = fixture();
        const original = structuredClone(chargen);
        const before = normalizeChargen(chargen, options);
        culture.fm.data.occupations[0].name = "Quay porter";
        const after = normalizeChargen(chargen, options);
        expect(after.rows[1].ref).toBe(before.rows[1].ref);
        expect(after.rows[1].cultureAddress).toBe(before.rows[1].cultureAddress);
        expect(after.rows[1].name).toBe("Quay porter");
        expect(chargen).toEqual(original);
    });

    it("accepts a catalog-free culture and a prose-only companion", () => {
        const { culture, chargen, options } = fixture();
        culture.fm.data = {};
        chargen.fm.data = { culture: "khelathiclt" };
        expect(normalizeOccupations(culture, options).findings).toEqual([]);
        expect(normalizeChargen(chargen, options)).toMatchObject({
            findings: [],
            occupations: [],
            origins: [],
            tables: [],
            rows: [],
        });
    });

    it("resolves typed links and decoded addresses without treating local keys as addresses", () => {
        const { culture, chargen, options } = fixture();
        Object.assign(culture.fm.data.occupations[0], {
            occupationNote: "porter",
            skills: ["lifting"],
            affiliations: ["porters"],
        });
        chargen.fm.data.culture = parseAddress("khelathiclt", {
            package: "thalorna",
            system: "note",
            type: "lore",
            types: options.index.types,
        });
        expect(normalizeChargen(chargen, options).rows[1]).toMatchObject({
            ref: "porter",
            occupationNote: "thalorna-note-being-porter",
            skills: ["thalorna-note-skill-lifting"],
            affiliations: ["thalorna-note-affiliation-porters"],
        });
    });

    it.each([
        [
            "non-list origins",
            (f: any) => {
                f.chargen.fm.data.origins = {};
            },
            "chargen.shape",
        ],
        [
            "non-map row",
            (f: any) => {
                f.chargen.fm.data.tables[0].rows[0] = "granaries";
            },
            "chargen.shape",
        ],
        [
            "missing key",
            (f: any) => {
                delete f.chargen.fm.data.tables[0].key;
            },
            "chargen.key",
        ],
        [
            "padded key",
            (f: any) => {
                f.chargen.fm.data.origins[0].key = " granaries ";
            },
            "chargen.key",
        ],
        [
            "empty occupation name",
            (f: any) => {
                f.culture.fm.data.occupations[0].name = "";
            },
            "chargen.text",
        ],
        [
            "empty occupation description",
            (f: any) => {
                f.culture.fm.data.occupations[0].description = " ";
            },
            "chargen.text",
        ],
        [
            "unknown table kind",
            (f: any) => {
                f.chargen.fm.data.tables[0].kind = "rank";
            },
            "chargen.kind",
        ],
        [
            "missing source identity",
            (f: any) => {
                delete f.chargen.fm.shortcode;
            },
            "chargen.identity",
        ],
        [
            "missing culture",
            (f: any) => {
                delete f.chargen.fm.data.culture;
            },
            "chargen.culture",
        ],
        [
            "wrong culture",
            (f: any) => {
                f.culture.fm.subType = "law";
            },
            "chargen.target",
        ],
        [
            "mismatched guide",
            (f: any) => {
                f.guide.fm.data.culture = "otherclt";
            },
            "chargen.guide-culture",
        ],
        [
            "unknown occupation",
            (f: any) => {
                f.chargen.fm.data.tables[2].rows[0].ref = "sailor";
            },
            "chargen.row-ref",
        ],
        [
            "qualified local key",
            (f: any) => {
                f.chargen.fm.data.tables[2].rows[0].ref = "otherclt:sailor";
            },
            "chargen.row-ref",
        ],
        [
            "duplicate occupations",
            (f: any) => {
                f.culture.fm.data.occupations[1].key = "porter";
            },
            "chargen.duplicate-key",
        ],
        [
            "duplicate origins",
            (f: any) => {
                f.chargen.fm.data.origins.push({ ...f.chargen.fm.data.origins[0] });
            },
            "chargen.duplicate-key",
        ],
        [
            "duplicate tables",
            (f: any) => {
                f.chargen.fm.data.tables[2].key = "home";
            },
            "chargen.duplicate-key",
        ],
        [
            "unknown origin condition",
            (f: any) => {
                f.chargen.fm.data.tables[2].when.origin = "missing";
            },
            "chargen.origin-ref",
        ],
        [
            "unknown origin row",
            (f: any) => {
                f.chargen.fm.data.tables[0].rows[0].ref = "missing";
            },
            "chargen.row-ref",
        ],
        [
            "empty table",
            (f: any) => {
                f.chargen.fm.data.tables[0].rows = [];
            },
            "chargen.rows",
        ],
        [
            "wrong sum",
            (f: any) => {
                f.chargen.fm.data.tables[2].rows[0].weight = 11;
            },
            "chargen.weight-total",
        ],
        [
            "zero weight",
            (f: any) => {
                f.chargen.fm.data.tables[2].rows[0].weight = 0;
            },
            "chargen.weight",
        ],
        [
            "fractional die",
            (f: any) => {
                f.chargen.fm.data.tables[2].die = 20.5;
            },
            "chargen.die",
        ],
        [
            "missing purpose",
            (f: any) => {
                delete f.chargen.fm.data.tables[2].purpose;
            },
            "chargen.purpose",
        ],
        [
            "choice weight",
            (f: any) => {
                f.chargen.fm.data.tables[0].rows[0].weight = 1;
            },
            "chargen.weight",
        ],
        [
            "wrong template",
            (f: any) => {
                f.culture.fm.data.occupations[0].occupationNote = "porter";
                f.template.fm.subType = "creature";
            },
            "being.occupation-note-type",
        ],
        [
            "wrong skill",
            (f: any) => {
                f.culture.fm.data.occupations[0].skills = ["place-granaries"];
            },
            "chargen.target",
        ],
    ])("reports %s without publishing partial tables", (_label, change, rule) => {
        const f = fixture();
        (change as Function)(f);
        const result = normalizeChargen(f.chargen, f.options);
        expect(result.findings.map((finding: any) => finding.rule)).toContain(rule);
        expect(result.rows).toEqual([]);
        expect(result.tables).toEqual([]);
    });

    it("omits weighted and conditional tables that depend on an unavailable origin", () => {
        const f = fixture();
        f.chargen.fm.data.origins[0].place = "missing";
        f.chargen.fm.data.tables[0].die = 20;
        f.chargen.fm.data.tables[0].purpose = "population";
        f.chargen.fm.data.tables[0].rows[0].weight = 20;
        const result = normalizeChargen(f.chargen, f.options);
        expect(result.findings.map((finding: any) => finding.rule)).toEqual(["chargen.unresolved"]);
        expect(result.origins).toEqual([]);
        expect(result.tables).toEqual([]);
        expect(result.rows).toEqual([]);
    });

    it("withholds malformed output even when another reference is unavailable", () => {
        const f = fixture();
        f.chargen.fm.data.guide = "missing";
        f.chargen.fm.data.tables[2].rows[0].weight = -1;
        const result = normalizeChargen(f.chargen, f.options);
        expect(result.findings.map((finding: any) => finding.rule)).toContain("chargen.unresolved");
        expect(result.findings.map((finding: any) => finding.rule)).toContain("chargen.weight");
        expect(result.tables).toEqual([]);
        expect(result.rows).toEqual([]);
    });

    it("locates bad weights at the authored field", () => {
        const { chargen, options } = fixture();
        chargen.fm.data.tables[2].rows[0].weight = -1;
        chargen.raw = `---\n${stringify(chargen.fm)}---\n`;
        const finding = checkChargen(chargen, options).find(
            (value: any) => value.rule === "chargen.weight",
        );
        expect(finding?.keyPath).toEqual(["data", "tables", 2, "rows", 0, "weight"]);
        expect(finding?.line).toBeGreaterThan(1);
        expect(chargen.raw.split("\n")[(finding?.line ?? 0) - 1]).toContain("weight:");
    });

    it("locates the shared occupation-template rule on the catalog entry", () => {
        const { culture, template, options } = fixture();
        culture.fm.data.occupations[0].occupationNote = "porter";
        template.fm.subType = "creature";
        culture.raw = `---\n${stringify(culture.fm)}---\n`;
        const findings = checkOccupations(culture, options);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            rule: "being.occupation-note-type",
            keyPath: ["data", "occupations", 0, "occupationNote"],
        });
        expect(culture.raw.split("\n")[(findings[0].line ?? 0) - 1]).toContain("occupationNote:");
    });

    it("normalizes flattened records and reports their source paths", () => {
        const f = fixture();
        const records = f.records.map((n) => ({
            ...n.fm,
            package: "thalorna",
            file: { path: n.file },
        }));
        const options = {
            index: {
                ...f.options.index,
                addressHit: (key: string) =>
                    records.find((n) => key === `thalorna-note-${n.type}-${n.shortcode}`),
            },
        };
        const chargen = records.find((n) => n.subType === "chargen")!;
        expect(normalizeChargen(chargen, options).rows).toHaveLength(5);
        chargen.data.tables[2].die = -1;
        expect(
            checkChargen(chargen, options).find((n: any) => n.rule === "chargen.die")?.file,
        ).toBe("chargen.md");
    });

    it("resolves a foreign culture's short links in that culture's own package", () => {
        const f = fixture();
        f.chargen.fm.data.culture = "other-note-lore-otherclt";
        delete f.chargen.fm.data.guide;
        f.chargen.fm.data.tables = [
            { key: "trade", kind: "occupation", rows: [{ ref: "sailor" }] },
        ];
        f.other.fm.data.occupations[0].skills = ["lifting"];
        const options = {
            addressContext: {
                package: "thalorna",
                types: f.options.index.types,
                packages: new Set(["thalorna", "other"]),
                hit: (key: string) =>
                    key === "other-note-lore-otherclt" ? f.other
                    : key === "other-note-skill-lifting" ? f.skill
                    : f.options.index.addressHit(key),
            },
        };
        const result = normalizeChargen(f.chargen, options);
        expect(result.findings).toEqual([]);
        expect(result.occupations[0].cultureAddress).toBe("other-note-lore-otherclt");
        expect(result.rows[0].skills).toEqual(["other-note-skill-lifting"]);
    });

    it.each(["gm", "draft"])("refuses a %s guide even in the complete index", (tag) => {
        const f = fixture();
        f.guide.fm.tags = [tag];
        expect(
            checkChargen(f.chargen, f.options).some((n: any) => n.rule === "chargen.visibility"),
        ).toBe(true);
    });

    it("accepts a racial guide as its guide", () => {
        const f = fixture();
        f.guide.fm.subType = "racialguide";
        expect(checkChargen(f.chargen, f.options)).toEqual([]);
    });

    it("refuses a guide that is neither a setting guide nor a racial guide", () => {
        const f = fixture();
        f.guide.fm.subType = "concept";
        const findings = checkChargen(f.chargen, f.options);
        expect(findings.map((n: any) => n.rule)).toEqual(["chargen.target"]);
        expect(findings[0].message).toContain("doc/settingguide or doc/racialguide");
    });

    it("requires a resolver before publishing joined data", () => {
        const { chargen } = fixture();
        expect(normalizeChargen(chargen).rows).toEqual([]);
        expect(
            normalizeChargen(chargen).findings.some((n: any) => n.rule === "chargen.index"),
        ).toBe(true);
    });

    it("limits fields to their owning subtypes and validates without an index", () => {
        const { culture, chargen } = fixture();
        culture.fm.subType = "law";
        chargen.fm.subType = "settingguide";
        expect(checkOccupations(culture).map((f: any) => f.rule)).toContain("chargen.scope");
        expect(checkChargen(chargen).map((f: any) => f.rule)).toContain("chargen.scope");
        expect(checkChargen(note("doc", "chargen", "empty", {})).map((f: any) => f.rule)).toContain(
            "chargen.culture",
        );
        expect(checkChargen(note("doc", "chargen", "prose", { culture: "khelathiclt" }))).toEqual(
            [],
        );
    });

    it.each(["gm", "draft"])(
        "withholds %s owners and rejects hidden sources without reweighting",
        (tag) => {
            const f = fixture();
            const options = {
                ...f.options,
                isPublic: (n: any) =>
                    !(n.fm ?? n).tags?.some((t: string) => ["gm", "draft"].includes(t)),
            };
            f.chargen.fm.tags = [tag];
            expect(normalizeChargen(f.chargen, options)).toMatchObject({
                hidden: true,
                findings: [],
                rows: [],
            });
            f.chargen.fm.tags = [];
            f.culture.fm.tags = [tag];
            expect(normalizeOccupations(f.culture, options)).toMatchObject({
                hidden: true,
                occupations: [],
            });
            expect(normalizeChargen(f.chargen, options)).toMatchObject({ rows: [], tables: [] });
            expect(
                checkChargen(f.chargen, options).some((v: any) => v.rule === "chargen.visibility"),
            ).toBe(true);
            f.culture.fm.tags = [];
            f.place.fm.tags = [tag];
            expect(
                checkChargen(f.chargen, options).some((v: any) => v.rule === "chargen.visibility"),
            ).toBe(true);
        },
    );
});
