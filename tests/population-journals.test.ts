/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import path from "node:path";
import { createPackRouter } from "../engine/pack-router.mjs";
import {
    populationJournalPlan,
    populationJournalMarkdown,
    privatePopulationFacts,
} from "../engine/population-journals.mjs";
import { buildJournalEntry, Journals } from "../engine/journals.mjs";
import { projectPopulationFrontmatter } from "../engine/population-values.mjs";
import { siteMarkdown } from "../engine/site-tables.mjs";

const packs = [
    { name: "journals", type: "JournalEntry", default: true },
    { name: "private", type: "JournalEntry", private: true },
];
const config = { contentPackage: "demo", packs, docEntryTypes: new Set(["affiliation"]) };
const record = {
    package: "demo",
    type: "affiliation",
    subType: "polity",
    shortcode: "hidden",
    name: { full: "Hidden Realm" },
    file: { path: "hidden.md" },
    address: { canonical: "demo-note-affiliation-hidden", slug: "affiliation-hidden" },
    data: {
        population: { actual: 230, apparent: 0 },
        territorial_population: { actual: 47000, apparent: null },
        settlements: [{ settlement: "East Farm", population: { actual: 2300, apparent: 800 } }],
    },
};
function plan(records = [record], packList = packs, extra = {}) {
    return populationJournalPlan(records, {
        config: { ...config, packs: packList },
        router: createPackRouter(packList),
        ...extra,
    });
}

it("gives a spoiler-free subject one stable full-view entry with membership, territory and inline truth", () => {
    const before = structuredClone(record);
    const output = plan();
    expect(output.pack).toBe("private");
    expect(output.subjects).toHaveLength(1);
    expect(output.subjects[0].facts).toEqual([
        { label: "Membership", actual: 230, apparent: 0 },
        { label: "Territorial population", actual: 47000, apparent: null },
        { label: "East Farm", actual: 2300, apparent: 800 },
    ]);
    const markdown = populationJournalMarkdown(output.subjects[0], () => ({
        uuid: "Compendium.demo.journals.JournalEntry.abcdef1234567890",
    }));
    expect(markdown).toContain("@UUID[Compendium.demo.journals.JournalEntry.abcdef1234567890]");
    expect(markdown).toContain("| Membership | 230 | 0 |");
    expect(markdown).toContain("| Territorial population | 47,000 | Unknown |");
    expect(markdown).toContain("| East Farm | 2,300 | 800 |");
    const document = buildJournalEntry({
        id: output.subjects[0].id,
        name: "Hidden Realm — Population",
        markdown,
        stats: {},
    });
    expect(document.ownership).toEqual({ default: 0 });
    expect(document.pages).toHaveLength(1);
    expect(document.pages[0].text.content).toContain("47,000");
    expect(plan().subjects[0].id).toBe(output.subjects[0].id);
    expect(record).toEqual(before);
});

it("does not make a broken subject link for a stub, and writes its supplement through the full-view pass", async () => {
    const output = plan();
    expect(populationJournalMarkdown(output.subjects[0])).not.toContain("@UUID");
    const written: any[] = [];
    const stats = { compiled: 0 };
    await Journals.prototype.finish.call(
        {
            populationPlan: output,
            packName: "private",
            stats: {},
            linkIndex: undefined,
            writeEntry: (doc) => written.push(doc),
        },
        stats,
    );
    expect(written).toHaveLength(1);
    expect(stats.compiled).toBe(1);
    const publicWritten: any[] = [];
    await Journals.prototype.finish.call(
        {
            populationPlan: output,
            packName: "journals",
            writeEntry: (doc) => publicWritten.push(doc),
        },
        { compiled: 0 },
    );
    expect(publicWritten).toEqual([]);
});

it("requires an unambiguous system-neutral destination only for differing facts", () => {
    expect(plan([record], packs.slice(0, 1))).toMatchObject({
        pack: "journals",
        secretSections: true,
    });
    expect(() =>
        plan([record], [{ name: "private", type: "JournalEntry", private: true, prebuilt: true }]),
    ).toThrow(/JournalEntry destination/);
    const ambiguous = [...packs, { name: "other", type: "JournalEntry", private: true }];
    expect(() => plan([record], ambiguous)).toThrow(/unique/);
    expect(() =>
        plan(
            [record],
            [{ name: "systemprivate", type: "JournalEntry", system: "sohl", private: true }],
        ),
    ).toThrow(/system-neutral/);
    const defaults = [
        { name: "private", type: "JournalEntry", private: true, default: true },
        { name: "other", type: "JournalEntry", private: true },
    ];
    expect(plan([record], defaults).pack).toBe("private");
    expect(
        privatePopulationFacts({
            data: {
                population: { actual: 230 },
                territorial_population: { actual: 470, apparent: 470 },
            },
        }),
    ).toEqual([]);
    expect(
        plan([{ ...record, data: { population: { actual: 230 } } } as typeof record], []).subjects,
    ).toEqual([]);
});

it("uses an existing full-view page's population panel but retains empty-body delivery", () => {
    const privateRecord = {
        ...record,
        type: "place",
        tags: ["gm"],
        data: { pack: "private", population: { actual: 230, apparent: 0 } },
    };
    const contentBase = path.resolve("population-fixture");
    const parsed = new Map([[path.join(contentBase, "hidden.md"), { body: "A private account." }]]);
    expect(plan([privateRecord as typeof record], packs, { contentBase, parsed }).subjects).toEqual(
        [],
    );
    parsed.set(path.join(contentBase, "hidden.md"), { body: "" });
    expect(
        plan([privateRecord as typeof record], packs, { contentBase, parsed }).subjects,
    ).toHaveLength(1);
});

it("normalizes accepted numeric representations before deciding whether a supplement is needed", () => {
    expect(
        privatePopulationFacts({ data: { population: { actual: "1200", apparent: 1200 } } }),
    ).toEqual([]);
    expect(
        privatePopulationFacts({ data: { population: { actual: "1200", apparent: "0" } } }),
    ).toEqual([{ label: "Population", actual: 1200, apparent: 0 }]);
});

it("uses a full polity's generated inline section without a duplicate supplement", () => {
    const privateRecord = { ...record, tags: ["gm"], data: { ...record.data, pack: "private" } };
    const contentBase = path.resolve("population-fixture");
    const file = path.join(contentBase, "hidden.md");
    const parsed = new Map([[file, { body: "A private account." }]]);
    const section = [] as any;
    section.declared = [
        { slug: "settlements", heading: "Settlements", markdown: "Generated table." },
    ];
    const privateTables = new Map([[file, section]]);
    expect(plan([privateRecord], packs, { contentBase, parsed, privateTables }).subjects).toEqual(
        [],
    );
    section.declared = [];
    expect(
        plan([privateRecord], packs, { contentBase, parsed, privateTables }).subjects,
    ).toHaveLength(1);
    parsed.set(file, { body: "" });
    section.declared = [{ slug: "settlements" }];
    expect(
        plan([privateRecord], packs, { contentBase, parsed, privateTables }).subjects,
    ).toHaveLength(1);
});

it("delivers spoiler homes and settlement locations as spoiler relationship facts", async () => {
    const { privateRelationshipFacts } = await import("../engine/population-journals.mjs");
    const relationships = privateRelationshipFacts({
        data: {
            homes: ["place-public", { ref: "demo-note-place-hiddenhome", secret: true }],
            settlements: [
                {
                    settlement: "Hidden Hold",
                    location: { ref: "demo-note-place-hiddenhold", secret: true },
                },
            ],
        },
    });
    expect(relationships).toEqual([
        {
            label: "Home",
            supplement: true,
            address: "demo-note-place-hiddenhome",
            path: ["data", "homes", 1, "ref"],
        },
        {
            label: "Location of Hidden Hold",
            supplement: true,
            address: "demo-note-place-hiddenhold",
            path: ["data", "settlements", 0, "location", "ref"],
        },
    ]);
    const markdown = populationJournalMarkdown({ relationships, facts: [] }, (address) => ({
        name: address,
        uuid: `Compendium.${address}`,
    }));
    expect(markdown).toContain("@UUID[Compendium.demo-note-place-hiddenhome]");
    expect(markdown).toContain("@UUID[Compendium.demo-note-place-hiddenhold]");
    expect(markdown).not.toContain("place-public");
});

it("delivers differing listed site populations privately", () => {
    const place = {
        ...record,
        type: "place",
        subType: "region",
        address: { canonical: "demo-note-place-hidden", slug: "place-hidden" },
        data: {
            sites: [
                {
                    site: "High nest",
                    location: "place-hidden",
                    population: { actual: 20, apparent: 10 },
                },
            ],
        },
    };
    const result = plan([place as any]);
    expect(result.subjects).toHaveLength(1);
    expect(result.subjects[0].facts).toEqual([
        { label: "High nest (place-hidden)", actual: 20, apparent: 10 },
    ]);
    expect(populationJournalMarkdown(result.subjects[0])).toContain(
        "| High nest (place-hidden) | 20 | 10 |",
    );
});

it("requires each full-view inline population section to be emitted", () => {
    const place = {
        ...record,
        type: "place",
        subType: "region",
        tags: ["gm"],
        data: {
            pack: "private",
            sites: [{ site: "Nest", population: { actual: 20, apparent: 10 } }],
        },
    };
    const contentBase = path.resolve("population-fixture");
    const file = path.join(contentBase, "hidden.md");
    const parsed = new Map([[file, { body: "A private account." }]]);
    const section = [] as any;
    const privateTables = new Map([[file, section]]);
    section.declared = [{ slug: "settlements" }];
    expect(
        plan([place as any], packs, { contentBase, parsed, privateTables }).subjects,
    ).toHaveLength(1);
    section.declared = [{ slug: "sites" }];
    expect(plan([place as any], packs, { contentBase, parsed, privateTables }).subjects).toEqual(
        [],
    );
});

it("keeps site actual population out of a spoiler-free journal and in its full-view supplement", () => {
    const place = {
        ...record,
        type: "place",
        subType: "region",
        shortcode: "hidden",
        address: { canonical: "demo-note-place-hidden", slug: "place-hidden" },
        data: {
            sites: [
                {
                    site: "Nest",
                    location: "place-hidden",
                    type: "nest",
                    condition: "intact",
                    population: { actual: 20, apparent: 10 },
                },
            ],
        },
    };
    const publicPlace = projectPopulationFrontmatter(place, "public");
    const markdown = siteMarkdown(publicPlace, [publicPlace]);
    const publicDocument = buildJournalEntry({
        id: "0123456789abcdef",
        name: "Place",
        markdown,
        stats: {},
    });
    expect(publicDocument.pages[0].text.content).toContain("10");
    expect(markdown).not.toContain("| 20 |");
    const privatePlan = plan([place as any]);
    expect(populationJournalMarkdown(privatePlan.subjects[0])).toContain(
        "| Nest (place-hidden) | 20 | 10 |",
    );
});

it("renders spoiler location references inside the ordinary journal's spoiler section", async () => {
    const subject = {
        ...record,
        data: {
            homes: [{ ref: "demo-note-place-hiddenhome", secret: true }],
            settlements: [
                {
                    settlement: "Hidden Hold",
                    location: { ref: "demo-note-place-hiddenhold", secret: true },
                    population: { actual: 20 },
                },
            ],
        },
    };
    const output = plan([subject], packs.slice(0, 1));
    expect(output).toMatchObject({ pack: "journals", secretSections: true });
    const written: any[] = [];
    await Journals.prototype.finish.call(
        {
            populationPlan: output,
            packName: "journals",
            stats: {},
            writeEntry: (doc) => written.push(doc),
        },
        { compiled: 0 },
    );
    expect(written).toHaveLength(1);
    const html = written[0].pages[0].text.content;
    expect(html).toContain('class="spoiler secret"');
    expect(html).toContain("demo-note-place-hiddenhome");
    expect(html).toContain("demo-note-place-hiddenhold");
});

it("delivers spoiler skill and item references as spoiler relationships", async () => {
    const { privateRelationshipFacts } = await import("../engine/population-journals.mjs");
    const ref = { ref: "demo-sohl-skill-hidden", secret: true };
    const facts = privateRelationshipFacts({
        data: {
            items: [
                {
                    key: "trained",
                    model: "demo-note-skill-hidden",
                    sohl: { system: { masteryLevelBase: 62 } },
                },
            ],
        },
        sohl: {
            system: { commonSkills: [ref, "demo-sohl-skill-public"] },
            items: [{ key: "trained", model: ref }],
        },
    });
    expect(facts.map(({ label, address }) => ({ label, address }))).toEqual([
        { label: "Skill", address: "demo-sohl-skill-hidden" },
        { label: "Item", address: "demo-sohl-skill-hidden" },
    ]);
    expect(facts.every(({ path }) => path.at(-1) === "ref")).toBe(true);
    expect(populationJournalMarkdown({ facts: [], relationships: facts, name: "Hero" })).toContain(
        "mastery 62",
    );
});

it.each([true, false])(
    "keeps effective skill mastery in the secret journal when fields are split (%s)",
    async (secretOnOverride) => {
        const ref = { ref: "demo-sohl-skill-hidden", secret: true };
        const privateSubject = {
            ...record,
            data: {
                items: [
                    {
                        key: "trained",
                        ...(secretOnOverride ?
                            {
                                model: "demo-note-skill-hidden",
                                sohl: { system: { masteryLevelBase: 62 } },
                            }
                        :   { model: "demo-note-skill-hidden" }),
                    },
                ],
            },
            sohl: {
                items: [
                    {
                        key: "trained",
                        ...(secretOnOverride ?
                            { model: ref }
                        :   { model: ref, system: { masteryLevelBase: 62 } }),
                    },
                ],
            },
        };
        const output = plan([privateSubject], packs.slice(0, 1));
        const written: any[] = [];
        await Journals.prototype.finish.call(
            {
                populationPlan: output,
                packName: "journals",
                stats: {},
                writeEntry: (doc) => written.push(doc),
            },
            { compiled: 0 },
        );
        expect(written).toHaveLength(1);
        const html = written[0].pages[0].text.content;
        expect(html).toContain('class="spoiler secret"');
        expect(html).toContain("mastery 62");
        expect(html).toContain("demo-sohl-skill-hidden");
    },
);

it("delivers a spoiler settlement location even when its full-view journal has ordinary prose", async () => {
    const privateRecord = {
        ...record,
        tags: ["gm"],
        data: {
            pack: "private",
            settlements: [
                {
                    settlement: "Hold",
                    location: { ref: "demo-note-place-hidden", secret: true },
                    population: { actual: 20 },
                },
            ],
        },
    };
    const contentBase = path.resolve("population-fixture");
    const file = path.join(contentBase, "hidden.md");
    const parsed = new Map([[file, { body: "An ordinary account." }]]);
    const output = plan([privateRecord], packs, { contentBase, parsed });
    expect(output.subjects).toHaveLength(1);
    const written: any[] = [];
    await Journals.prototype.finish.call(
        {
            populationPlan: output,
            packName: "private",
            stats: {},
            writeEntry: (doc) => written.push(doc),
        },
        { compiled: 0 },
    );
    expect(written).toHaveLength(1);
    expect(written[0].pages[0].text.content).toContain("demo-note-place-hidden");
});
