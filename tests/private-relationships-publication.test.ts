/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { publishedIndexRecords, serializeContentIndex } from "../engine/content-index.mjs";
import { noteInfobox, systemRowsSection } from "../engine/infobox.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { readFieldEntry } from "../engine/field-spec.mjs";
import { createNotesDatabaseScope, openNotesDatabase } from "../engine/sql-tables.mjs";
import {
    populationJournalPlan,
    populationJournalMarkdown,
    privateRelationshipFacts,
} from "../engine/population-journals.mjs";
import { createPackRouter } from "../engine/pack-router.mjs";
import { makeId } from "../engine/ids.mjs";
import { settlementMarkdown } from "../engine/settlement-tables.mjs";
import { derivedSections } from "../engine/derived-sections.mjs";
import { readCanonicalKey } from "../engine/address.mjs";

const place = {
    package: "demo",
    type: "place",
    subType: "region",
    shortcode: "vale",
    name: { full: "Vale" },
    address: { canonical: "demo-note-place-vale", slug: "place-vale" },
    data: {
        government: { ref: "demo-sohl-affiliation-council", secret: true },
        population: { actual: 20 },
    },
};
const council = {
    package: "demo",
    type: "affiliation",
    subType: "polity",
    shortcode: "council",
    tags: ["gm"],
    name: { full: "Hidden Council" },
    address: { canonical: "demo-sohl-affiliation-council" },
    data: {
        seat: { ref: "demo-note-place-vale", secret: true },
        territorial_population: { actual: 1 },
    },
};
const companion = {
    package: "demo",
    type: "affiliation",
    shortcode: "council",
    name: council.name,
    address: { canonical: "demo-note-affiliation-council" },
    documents: "demo-sohl-affiliation-council",
};

it("keeps relationship slots off documentation records in the SQL input", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relationship-sql-"));
    const db = await openNotesDatabase([place, council, companion], { dir });
    try {
        const records = fs
            .readFileSync(path.join(dir, "notes.jsonl"), "utf8")
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line).record);
        expect(records.find((record) => record.documents)).not.toHaveProperty("data");
        expect(
            records.find((record) => !record.documents && record.shortcode === "council").data.seat,
        ).toBe("demo-note-place-vale");
    } finally {
        await db.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

it("reads actual seat links in a standalone full-view system section", () => {
    const field = ITEM_FIELDS.affiliation.find((entry) => entry.name === "data.seat");
    const section = systemRowsSection(council, [field], {
        block: "sohl",
        resolveField: readFieldEntry,
        audience: "all",
    });
    expect(section[0].rows[0].kind).toBe("link");
    expect(JSON.stringify(section)).toContain("vale");
    expect(JSON.stringify(section)).not.toContain("[object Object]");
    expect(
        systemRowsSection(council, [field], { block: "sohl", resolveField: readFieldEntry }),
    ).toEqual([]);
});

it.each([true, false])(
    "publishes a GM source and its companion while withholding secret relationships (%s)",
    (made) => {
        const records = [
            place,
            { ...companion, address: made ? companion.address : null },
            council,
        ];
        const before = structuredClone(records);
        const published = publishedIndexRecords(records, "demo");
        expect(published).toEqual(records);
        const text = serializeContentIndex(published);
        expect(text).toContain("Hidden Council");
        expect(text).toContain('"documents"');
        expect(text).not.toContain('"secret":true');
        expect(JSON.parse(text.split("\n")[0]).data.population).toEqual({
            actual: 20,
            apparent: 20,
        });
        expect(records).toEqual(before);
        expect(publishedIndexRecords([{ ...council, tags: [] }, companion], "demo")).toHaveLength(
            2,
        );
    },
);

it("shows spoiler references as one linked field and omits both spoiler-free directions", () => {
    for (const [record, label, target] of [
        [place, "Government", "council"],
        [council, "Seat", "vale"],
    ] as const) {
        expect(JSON.stringify(noteInfobox(record))).not.toContain(`\"label\":\"${label}\"`);
        const rendered = JSON.stringify(noteInfobox(record, { audience: "all" }));
        expect(rendered).toContain(`\"label\":\"${label}\"`);
        expect(rendered).toContain(target);
        expect(rendered).not.toMatch(/\"label\":\"(?:Ref|Secret)\"|\[object Object\]/);
    }
    expect(JSON.stringify(noteInfobox({ ...place, data: { government: null } }))).toContain(
        "Complete anarchy",
    );
});

it.each([false, true])(
    "omits hidden citations from metadata and SQL without losing private resolution (typed: %s)",
    async (typed) => {
        const citations = [
            "demo-note-place-vale",
            "demo-note-affiliation-council",
            "demo-note-lore-missing",
        ];
        const language = {
            package: "demo",
            type: "skill",
            subType: "language",
            shortcode: "tongue",
            name: { full: "Tongue" },
            address: { canonical: "demo-note-skill-tongue" },
            data: { words: [{ form: "word", class: "n", gloss: "A visible definition." }] },
            citations: [
                { form: "word", notes: typed ? citations.map(readCanonicalKey) : citations },
            ],
        };
        const records = [place, council, companion, language];
        const before = structuredClone(records);
        const text = serializeContentIndex(publishedIndexRecords(records, "demo"));
        expect(text).toContain("council");
        expect(text).toContain("demo-note-lore-missing");
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "private-citations-"));
        try {
            for (const audience of ["public", "all"] as const) {
                const databaseDir = path.join(dir, audience);
                const db = await openNotesDatabase(records, { audience, dir: databaseDir });
                try {
                    const rows = await db.query("SELECT attested FROM words WHERE form = 'word'");
                    expect(rows.rows[0].attested).toEqual(
                        audience === "all" ? citations : [citations[0], citations[2]],
                    );
                    const backing = fs.readFileSync(path.join(databaseDir, "notes.jsonl"), "utf8");
                    expect(backing.includes("council")).toBe(audience === "all");
                } finally {
                    await db.close();
                }
            }
            expect(records).toEqual(before);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
);

it.each([true, false])(
    "keeps SQL scalar references and removes GM companions from public backing records (private first: %s)",
    async (privateFirst) => {
        const ordinary = {
            ...place,
            shortcode: "ordinary",
            data: { government: "demo-sohl-affiliation-public" },
        };
        const records = [place, council, companion, ordinary];
        const before = structuredClone(records);
        const scope = createNotesDatabaseScope(records);
        try {
            for (const audience of privateFirst ?
                (["all", "public"] as const)
            :   (["public", "all"] as const)) {
                const db = await scope.database(audience);
                const result = await db.query(
                    "SELECT shortcode, data.government AS government FROM entries ORDER BY shortcode",
                );
                expect(result.rows.filter((row) => row.shortcode === "council")).toHaveLength(
                    audience === "all" ? 1 : 0,
                );
                expect(result.rows.find((row) => row.shortcode === "vale").government).toBe(
                    audience === "all" ? "demo-sohl-affiliation-council" : null,
                );
                expect(result.rows.find((row) => row.shortcode === "ordinary").government).toBe(
                    "demo-sohl-affiliation-public",
                );
                if (audience === "public") {
                    const backing = await db.query(
                        "SELECT record.shortcode AS shortcode FROM memory.__sql_base.source0",
                    );
                    expect(backing.rows.some((row) => row.shortcode === "council")).toBe(false);
                }
            }
            expect(records).toEqual(before);
        } finally {
            scope.dispose();
        }
    },
);

it("delivers relationship-only facts with stable full-view IDs and no population table", () => {
    const packs = [
        { name: "journals", type: "JournalEntry", default: true },
        { name: "private", type: "JournalEntry", private: true },
    ];
    const plan = populationJournalPlan([place], {
        config: { contentPackage: "demo", packs },
        router: createPackRouter(packs),
    });
    expect(plan.subjects).toHaveLength(1);
    expect(plan.subjects[0].id).toBe(makeId("population-supplement", place.address.canonical));
    const text = populationJournalMarkdown(plan.subjects[0], (address) =>
        address.includes("council") ?
            { uuid: "Compendium.demo.private.Item.council", name: "Hidden Council" }
        :   undefined,
    );
    expect(text).toContain("Government");
    expect(text).toContain("@UUID[Compendium.demo.private.Item.council]");
    expect(text).not.toContain("| Population | Actual | Apparent |");
});

it("uses actual relationships for spoiler settlement and holdings lists while spoiler-free lists omit them", () => {
    const realm = {
        ...council,
        tags: [],
        data: {
            ...council.data,
            population: { actual: 20 },
            territorial_population: { actual: 20 },
        },
    };
    const village = {
        ...place,
        subType: "settlement",
        data: { ...place.data, type: "village", market: "local", notes: "A riverside village." },
    };
    const records = [realm, village];
    expect(settlementMarkdown(realm, records)).toBe("");
    expect(settlementMarkdown(realm, records, { audience: "all" })).toContain("place-vale");
    const options = {
        fileOf: (record) => `${record.type}-${record.shortcode}.md`,
        config: { contentPackage: "demo" },
    };
    const visible = derivedSections(records, options);
    expect(visible.get("place-vale.md")?.has("governedby")).not.toBe(true);
    expect(visible.get("affiliation-council.md")?.has("governedplaces")).not.toBe(true);
    const complete = derivedSections(records, { ...options, audience: "all" });
    expect(complete.get("place-vale.md")?.get("governedby")).toContain("council");
    expect(complete.get("affiliation-council.md")?.get("governedplaces")).toContain("vale");
});

it("omits spoiler home and settlement locations from spoiler-free projection and index", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const { infoboxesToHtml } = await import("../engine/infobox-render.mjs");
    const person = {
        package: "demo",
        type: "being",
        shortcode: "hero",
        name: { full: "Hero" },
        data: { homes: ["place-village", { ref: "place-hiddenhome", secret: true }] },
    };
    const polity = {
        package: "demo",
        type: "affiliation",
        shortcode: "crown",
        data: {
            settlements: [
                { settlement: "Village", location: "place-village", population: { actual: 100 } },
                {
                    settlement: "Other",
                    location: { ref: "place-hiddenhold", secret: true },
                    population: { actual: 20 },
                },
            ],
        },
    };
    const before = structuredClone([person, polity]);
    const projected = projectPopulationFrontmatter(person);
    const html = infoboxesToHtml([
        noteInfobox(projected, {
            contentPackage: "demo",
            resolve: (ref) => ({ name: String(ref), url: `/notes/${ref}` }),
        }),
    ]);
    expect(html).toContain("place-village");
    expect(html).not.toContain("hiddenhome");
    const text = serializeContentIndex(publishedIndexRecords([person, polity], "demo"));
    expect(text).not.toContain("hiddenhome");
    expect(text).not.toContain("hiddenhold");
    expect(text).toContain("place-village");
    expect(projectPopulationFrontmatter(polity, "all").data.settlements[1].location).toEqual({
        ref: "place-hiddenhold",
        secret: true,
    });
    expect([person, polity]).toEqual(before);
});

it("omits decoded spoiler location references without changing full data", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const secret = { ref: readCanonicalKey("demo-note-place-hidden"), secret: true };
    const fm = {
        type: "being",
        data: { homes: [secret, "place-village"], settlements: [{ location: secret }] },
    };
    expect(projectPopulationFrontmatter(fm).data).toEqual({
        homes: ["place-village"],
        settlements: [{}],
    });
    expect(projectPopulationFrontmatter(fm, "all").data.homes[0]).toEqual(secret);
});

it("includes GM children on the website while omitting spoiler relationships", () => {
    const child = {
        ...place,
        shortcode: "hiddenchild",
        name: { full: "Hidden Child" },
        tags: ["gm"],
        address: { canonical: "demo-note-place-hiddenchild", slug: "place-hiddenchild" },
        data: { parents: ["demo-note-place-vale"] },
    };
    const sections = derivedSections([place, child, council], {
        fileOf: (record) => `${record.shortcode}.md`,
        config: { contentPackage: "demo" },
        audience: "public",
        includeGm: true,
    });
    expect(sections.get("vale.md")?.get("within")).toContain("hiddenchild");
    expect(sections.get("vale.md")?.has("governedby")).not.toBe(true);
});

it("omits spoiler skill references in spoiler-free index and preserves spoiler and ordinary skills", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const secret = { ref: "demo-sohl-skill-hidden", secret: true };
    const publicItem = { model: "demo-sohl-skill-public", key: "public" };
    const hiddenItem = { model: secret, key: "hidden" };
    const record = {
        package: "demo",
        type: "being",
        shortcode: "hero",
        data: { items: [hiddenItem, publicItem] },
        authoredItems: [hiddenItem, publicItem],
        sohl: {
            items: [
                hiddenItem,
                publicItem,
                {
                    key: "guild",
                    type: "affiliation",
                    name: "Guild",
                    system: { commonSkills: [secret, "demo-sohl-skill-public"] },
                },
            ],
            system: { commonSkills: [secret, "demo-sohl-skill-public"] },
        },
    };
    const before = structuredClone(record);
    const published = serializeContentIndex(publishedIndexRecords([record], "demo"));
    expect(published).not.toContain("hidden");
    expect(published).toContain("demo-sohl-skill-public");
    expect(JSON.stringify(projectPopulationFrontmatter(record, "all"))).toContain("hidden");
    expect(
        privateRelationshipFacts(record).some(
            (fact) => fact.path?.join(".") === "sohl.items.2.system.commonSkills.0.ref",
        ),
    ).toBe(true);
    const { pageFrontmatter } = await import("../engine/site-page.mjs");
    expect(
        JSON.stringify(
            pageFrontmatter({ pkg: "demo", slug: "hero", name: "Hero", fm: record }, {}),
        ),
    ).not.toContain("hidden");
    expect(record).toEqual(before);
});

it("renders spoiler homes as links to the full audience", async () => {
    const { infoboxesToHtml } = await import("../engine/infobox-render.mjs");
    const fm = {
        type: "being",
        name: { full: "Hero" },
        data: { homes: ["place-public", { ref: "place-hidden", secret: true }] },
    };
    const options = {
        contentPackage: "demo",
        resolve: (ref: unknown) => ({ name: String(ref), url: `/notes/${ref}` }),
    };
    const publicHtml = infoboxesToHtml([noteInfobox(fm, options)]);
    const privateHtml = infoboxesToHtml([noteInfobox(fm, { ...options, audience: "all" })]);
    expect(publicHtml).toContain("place-public");
    expect(publicHtml).not.toContain("place-hidden");
    expect(privateHtml).toContain('href="/notes/place-hidden"');
    expect(privateHtml).not.toContain("[object Object]");
});

it("does not list a spoiler home through site frontmatter or geographic search", async () => {
    const { pageFrontmatter } = await import("../engine/site-page.mjs");
    const { searchMetadata } = await import("../engine/site-search.mjs");
    const page = {
        pkg: "demo",
        slug: "hero",
        name: "Hero",
        fm: {
            type: "being",
            data: { homes: ["place-public", { ref: "place-hidden", secret: true }] },
        },
    };
    const data = pageFrontmatter(page, {});
    const places: string[] = [];
    searchMetadata(data, {
        geography: (values) => {
            places.push(...values);
            return { continents: [], regions: [] };
        },
    });
    expect(JSON.stringify(data)).not.toContain("place-hidden");
    expect(places).toEqual(["public"]);
});

it("keeps spoiler homes out of direct geographic metadata reads", async () => {
    const { notePlaces } = await import("../engine/site-search.mjs");
    expect(
        notePlaces({
            type: "being",
            data: { homes: ["place-public", { ref: "place-hidden", secret: true }] },
        }),
    ).toEqual(["public"]);
});

it("removes decoded spoiler skill models before publishing the index", () => {
    const secret = { ref: readCanonicalKey("demo-sohl-skill-hidden"), secret: true };
    const record = {
        package: "demo",
        type: "being",
        shortcode: "hero",
        sohl: {
            items: [
                { model: secret, system: { masteryLevelBase: 62 } },
                { model: "demo-sohl-skill-public" },
            ],
        },
    };
    const text = serializeContentIndex(publishedIndexRecords([record], "demo"));
    expect(text).not.toContain("hidden");
    expect(text).not.toContain("62");
    expect(text).toContain("demo-sohl-skill-public");
});

it("does not report a spoiler home as a resolved site link or backlink", async () => {
    const { renderSitePage } = await import("../engine/site-page.mjs");
    const { relatedPages } = await import("../engine/related-pages.mjs");
    const page = {
        file: "hero.md",
        body: "An ordinary account.",
        bodyLine: 1,
        slug: "hero",
        pkg: "demo",
        name: "Hero",
        url: "/hero/",
        fm: {
            type: "being",
            name: { full: "Hero" },
            data: { homes: [{ ref: "place-hidden", secret: true }] },
        },
    };
    const result = renderSitePage(page, {
        index: {},
        foreign: { index: new Map() },
        config: { contentPackage: "demo" },
    });
    expect(JSON.stringify(result.data)).not.toContain("place-hidden");
    expect(JSON.stringify(result.resolved)).not.toContain("place-hidden");
    const entries = new Map([
        ["/hero/", { url: "/hero/", title: "Hero" }],
        ["/hidden/", { url: "/hidden/", title: "Hidden" }],
    ]);
    const edges = result.resolved
        .filter((hit) => hit.url)
        .map((hit) => [page.url, hit.url] as const);
    expect(relatedPages(edges, entries).get("/hidden/")?.backlinks ?? []).toEqual([]);
});

it.each(["public", "all"])(
    "projects private home and settlement references into %s SQL safely",
    async (audience) => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "private-reference-sql-"));
        const records = [
            {
                package: "demo",
                type: "being",
                shortcode: "hero",
                data: { homes: [{ ref: "demo-note-place-hiddenhome", secret: true }] },
                sohl: {
                    items: [
                        {
                            key: "guild",
                            type: "affiliation",
                            name: "Guild",
                            system: {
                                commonSkills: [
                                    { ref: "demo-sohl-skill-hidden", secret: true },
                                    "demo-sohl-skill-public",
                                ],
                            },
                        },
                    ],
                },
            },
            {
                package: "demo",
                type: "affiliation",
                shortcode: "crown",
                data: {
                    settlements: [
                        {
                            settlement: "Hold",
                            location: { ref: "demo-note-place-hiddenhold", secret: true },
                        },
                    ],
                },
            },
        ];
        const db = await openNotesDatabase(records, { audience, dir });
        try {
            const source = fs.readFileSync(path.join(dir, "notes.jsonl"), "utf8");
            const rows = source
                .trim()
                .split("\n")
                .map((line) => JSON.parse(line).record);
            const hero = rows.find((row) => row.shortcode === "hero");
            const crown = rows.find((row) => row.shortcode === "crown");
            expect(hero.data.homes).toEqual(
                audience === "all" ? ["demo-note-place-hiddenhome"] : [],
            );
            expect(crown.data.settlements[0].location).toBe(
                audience === "all" ? "demo-note-place-hiddenhold" : undefined,
            );
            expect(JSON.stringify(hero.sohl.items[0].system.commonSkills)).toContain(
                "skill-public",
            );
            if (audience === "public") expect(source).not.toContain("hidden");
            else expect(source).toContain("skill-hidden");
        } finally {
            await db.close();
            fs.rmSync(dir, { recursive: true, force: true });
        }
    },
);

it("omits keyed system overrides of spoiler neutral items", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const fm = {
        type: "being",
        data: {
            items: [
                { key: "hidden", model: { ref: "skill-hidden", secret: true } },
                { key: "public", model: "skill-public" },
            ],
        },
        sohl: {
            items: [
                {
                    key: "hidden",
                    type: "skill",
                    name: "Hidden skill",
                    system: { masteryLevelBase: 62 },
                },
                { key: "public", type: "skill" },
            ],
        },
    };
    const publicData = projectPopulationFrontmatter(fm);
    expect(publicData.data.items.map((item) => item.key)).toEqual(["public"]);
    expect(publicData.sohl.items.map((item) => item.key)).toEqual(["public"]);
    expect(JSON.stringify(publicData)).not.toContain("Hidden skill");
    expect(projectPopulationFrontmatter(fm, "all").sohl.items).toHaveLength(2);
    const inverse = {
        type: "being",
        data: { items: [{ key: "hidden", model: "skill-hidden" }] },
        sohl: { items: [{ key: "hidden", model: { ref: "skill-hidden", secret: true } }] },
    };
    const inversePublic = projectPopulationFrontmatter(inverse);
    expect(inversePublic.data.items).toEqual([]);
    expect(inversePublic.sohl.items).toEqual([]);
});

it("keeps an independent spoiler-free system item in the serialized index without the spoiler override", () => {
    const neutralModel = readCanonicalKey("demo-note-weapongear-blade");
    const secretModel = readCanonicalKey("demo-sohl-skill-hidden");
    const fm = {
        package: "demo",
        type: "being",
        shortcode: "hero",
        data: { items: [{ key: "trained", model: neutralModel, name: "Public blade" }] },
        sohl: {
            items: [
                {
                    key: "trained",
                    model: { ref: secretModel, secret: true },
                    system: { masteryLevelBase: 62 },
                },
            ],
        },
        hm3: { items: [{ key: "trained", type: "weapongear", system: { weight: 3 } }] },
    };
    const text = serializeContentIndex(publishedIndexRecords([fm], "demo"));
    expect(text).toContain("weapongear-blade");
    expect(text).toContain("Public blade");
    expect(text).toContain('"hm3"');
    expect(text).not.toContain("skill-hidden");
    expect(text).not.toContain("62");
});

it("omits a spoiler-free neutral spelling of the same spoiler skill when its package is unknown", async () => {
    const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
    const fm = {
        type: "being",
        data: { items: [{ key: "trained", model: "skill-hidden" }] },
        sohl: {
            items: [{ key: "trained", model: { ref: "demo-sohl-skill-hidden", secret: true } }],
        },
    };
    expect(JSON.stringify(projectPopulationFrontmatter(fm))).not.toContain("skill-hidden");
});

it.each(["inline", "modeled"])(
    "retains a public %s neutral item and its HM3 override in the published index",
    (kind) => {
        const neutral =
            kind === "inline" ?
                { key: "trained", type: "weapongear", name: "Public blade" }
            :   {
                    key: "trained",
                    model: readCanonicalKey("demo-note-weapongear-blade"),
                    name: "Public blade",
                };
        const fm = {
            package: "demo",
            type: "being",
            shortcode: "hero",
            data: { items: [neutral] },
            sohl: {
                items: [
                    {
                        key: "trained",
                        model: { ref: readCanonicalKey("demo-sohl-skill-hidden"), secret: true },
                        system: { masteryLevelBase: 62 },
                    },
                ],
            },
            hm3: { items: [{ key: "trained", type: "weapongear", system: { weight: 3 } }] },
        };
        const text = serializeContentIndex(publishedIndexRecords([fm], "demo"));
        const record = JSON.parse(text);
        expect(record.data.items).toHaveLength(1);
        expect(record.data.items[0]).toMatchObject({ key: "trained", name: "Public blade" });
        expect(record.hm3.items).toMatchObject([{ key: "trained", type: "weapongear" }]);
        expect(text).not.toContain("skill-hidden");
        expect(text).not.toContain("masteryLevelBase");
    },
);

it.each([
    ["canonical", { model: "demo-hm3-weapongear-blade", type: "weapongear", name: "Public blade" }],
    ["short", { model: "weapongear-blade", type: "weapongear", name: "Public blade" }],
    ["inline", { type: "weapongear", name: "Public blade" }],
])(
    "retains an independent %s HM3 override when its neutral key is private",
    (_variant, override) => {
        const fm = {
            package: "demo",
            type: "being",
            shortcode: "hero",
            data: {
                items: [
                    {
                        key: "trained",
                        model: "demo-note-skill-hidden",
                        system: { masteryLevelBase: 62 },
                    },
                ],
            },
            sohl: {
                items: [
                    {
                        key: "trained",
                        model: { ref: "demo-sohl-skill-hidden", secret: true },
                        system: { masteryLevelBase: 62 },
                    },
                ],
            },
            hm3: { items: [{ key: "trained", ...override }] },
        };
        const text = serializeContentIndex(publishedIndexRecords([fm], "demo"));
        const record = JSON.parse(text);
        expect(record.data.items).toEqual([]);
        expect(record.hm3.items).toMatchObject([{ key: "trained", ...override }]);
        expect(text).not.toContain("skill-hidden");
        expect(text).not.toContain("masteryLevelBase");
    },
);

it("omits a same-key system override that names the spoiler skill", () => {
    const fm = {
        package: "demo",
        type: "being",
        shortcode: "hero",
        data: {
            items: [{ key: "trained", model: { ref: "demo-note-skill-hidden", secret: true } }],
        },
        hm3: { items: [{ key: "trained", model: "demo-hm3-skill-hidden", type: "skill" }] },
    };
    const text = serializeContentIndex(publishedIndexRecords([fm], "demo"));
    expect(text).not.toContain("skill-hidden");
});

it.each([false, true])(
    "withholds secret social ties in projected HTML and index (typed: %s)",
    async (typed) => {
        const { decodeNoteAddresses } = await import("../engine/note-addresses.mjs");
        const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
        const { infoboxesToHtml } = await import("../engine/infobox-render.mjs");
        const fm = {
            package: "demo",
            type: "being",
            shortcode: "hero",
            name: { full: "Hero" },
            data: {
                affiliations: {
                    "affiliation-council": { secret: true },
                    "affiliation-public": { rank: 1 },
                },
                socialTies: {
                    "demo-note-affiliation-council": "friend",
                    "affiliation-public": "patron",
                    "being-ally": "friend",
                },
            },
        };
        const source =
            typed ?
                decodeNoteAddresses(fm, {
                    package: "demo",
                    types: new Set(["being", "affiliation"]),
                })
            :   fm;
        const before = JSON.stringify(source);
        const projected = projectPopulationFrontmatter(source, "public");
        const html = infoboxesToHtml([
            noteInfobox(projected, {
                contentPackage: "demo",
                resolve: (target) => ({
                    name: typeof target === "string" ? target : target.shortcode,
                    url: `/notes/${typeof target === "string" ? target : target.shortcode}`,
                }),
            }),
        ]);
        expect(html).not.toContain("council");
        expect(html).toContain("public");
        expect(html).toContain("ally");
        const index = serializeContentIndex(publishedIndexRecords([source], "demo"));
        expect(index).not.toContain("council");
        expect(index).toContain("public");
        expect(index).toContain("ally");
        expect(JSON.stringify(projectPopulationFrontmatter(source, "all"))).toContain("council");
        expect(JSON.stringify(source)).toBe(before);
    },
);

it.each([false, true])(
    "keeps a foreign tie with the same shortcode as a secret local membership (typed: %s)",
    async (typed) => {
        const { decodeNoteAddresses } = await import("../engine/note-addresses.mjs");
        const { projectPopulationFrontmatter } = await import("../engine/population-values.mjs");
        const { noteInfoboxes } = await import("../engine/infobox-registry.mjs");
        const fm = {
            type: "being",
            name: { full: "Hero" },
            data: {
                affiliations: { guild: { secret: true } },
                socialTies: {
                    "affiliation-guild": "friend",
                    "other-note-affiliation-guild": "patron",
                },
            },
        };
        const input =
            typed ?
                decodeNoteAddresses(fm, {
                    package: "demo",
                    types: new Set(["being", "affiliation"]),
                    packages: new Set(["demo", "other"]),
                })
            :   fm;
        const resolve = (target: unknown) => ({
            name: typeof target === "string" ? target : `${target.package}-${target.shortcode}`,
            url: "/target",
        });
        for (const boxes of [
            [noteInfobox(input, { contentPackage: "demo", resolve })],
            noteInfoboxes(input, { contentPackage: "demo", resolve }),
        ]) {
            const text = JSON.stringify(boxes);
            expect(text).toContain(typed ? "other-guild" : "other-note-affiliation-guild");
            expect(text).not.toContain('"label":"Friend"');
        }
        const allExplicit = {
            ...fm,
            data: {
                affiliations: { "demo-note-affiliation-guild": { secret: true } },
                socialTies: {
                    "demo-note-affiliation-guild": "friend",
                    "other-note-affiliation-guild": "patron",
                },
            },
        };
        const withoutContext = projectPopulationFrontmatter(allExplicit);
        expect(withoutContext.data.socialTies).toEqual({
            "other-note-affiliation-guild": "patron",
        });
    },
);
