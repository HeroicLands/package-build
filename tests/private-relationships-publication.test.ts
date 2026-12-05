/* SPDX-License-Identifier: GPL-3.0-or-later */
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

it("reads actual seat links in a standalone private system section", () => {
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

it("shows private references as one linked field and omits both public directions", () => {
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
                    audience === "all" ? 2 : 0,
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

it("delivers relationship-only facts with stable private IDs and no population table", () => {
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

it("uses actual relationships for private settlement and holdings lists while public lists omit them", () => {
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

it("includes GM children on the website while withholding secret relationships", () => {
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
