/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { indexRecordsFor, serializeContentIndex } from "../engine/content-index.mjs";
import { openNotesDatabase, runSqlQuery } from "../engine/sql-tables.mjs";
import { loadForeignIndexes, metadataFileName } from "../engine/metadata-index.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";
import { collectContentPages, pageFrontmatter } from "../engine/site-build.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { fixture, note, write } from "./content-session-fixture.js";
import { derivedSections } from "../engine/derived-sections.mjs";
import {
    assertSiteRecords,
    checkSiteTables,
    mergeSitePopulations,
    siteMarkdown,
} from "../engine/site-tables.mjs";
import { projectPopulationFrontmatter } from "../engine/population-values.mjs";
import { checkDataKeys } from "../engine/data-keys.mjs";
import { SITES_FIELD } from "../engine/site-terms.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { DATA_KEY_RULES } from "../engine/rules-data-keys.mjs";
import { SETTLEMENT_RULES } from "../engine/settlement-rules.mjs";
import {
    assertSettlementRecords,
    settlementExceptionTracker,
} from "../engine/settlement-tables.mjs";
import { createExceptionRun, createExceptionRunId } from "../engine/exception-run.mjs";

const owner = () => ({
    package: "sample",
    type: "place",
    subType: "region",
    shortcode: "valley",
    name: { full: "Valley" },
    data: {
        population: { actual: 100 },
        sites: [
            {
                site: "Old tower",
                location: "place-valley",
                type: "ruin",
                condition: "ruined",
                population: { actual: 20, apparent: 10 },
            },
        ],
    },
});
const noted = () => ({
    package: "sample",
    type: "place",
    subType: "site",
    shortcode: "tower",
    name: { full: "Old tower" },
    data: {
        parents: ["place-valley"],
        type: "ruin",
        condition: "ruined",
        population: { actual: 20, apparent: 10 },
    },
});
const envelope = (fm: any) => ({ fm, file: `${fm.shortcode}.md`, raw: "" });
const index = (...notes: any[]) => ({ contentPackage: "sample", notes: notes.map(envelope) });

describe("site tables", () => {
    it("merges a listed and noted site, keeping audience population distinct", () => {
        const place = owner();
        const site = noted();
        expect(checkSiteTables(envelope(place), { index: index(place, site) })).toEqual([]);
        expect(siteMarkdown(place, [place, site])).toContain("[[sample-note-place-tower\\|]]");
        expect(siteMarkdown(place, [place, site])).toContain("| 10 |");
        expect(siteMarkdown(place, [place, site], { audience: "all" })).toContain("| 20 |");
        expect(
            projectPopulationFrontmatter(place, "public").data.sites[0].population.actual,
        ).toBeNull();
        expect(
            projectPopulationFrontmatter(place, "public").data.sites[0].population.apparent,
        ).toBe(10);
    });
    it("generates a site table from the real content index", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-table-"));
        const place = owner();
        const site = noted();
        site.data.population = { actual: 20 } as typeof site.data.population;
        const hidden = {
            ...noted(),
            shortcode: "hidden",
            name: { full: "Secret nest" },
            tags: ["#gm"],
            data: { ...noted().data, type: "nest", parents: ["place-valley"] },
        };
        delete (hidden as any).package;
        delete (place as any).package;
        delete (site as any).package;
        try {
            for (const fm of [place, site, hidden])
                fs.writeFileSync(
                    path.join(root, `${fm.shortcode}.md`),
                    `---\n${YAML.stringify(fm)}---\nA place.\n`,
                );
            const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const sections = derivedSections(records, {
                fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                config: { packageBuild: {} },
            });
            const table = sections.get(path.join(root, "valley.md"))?.get("sites");
            expect(table).toContain("# Sites {#sites}");
            expect(table).toContain("place-tower");
            expect(table).toContain("| 10 |");
            expect(table).not.toContain("| 20 |");
            const foreignSecret = {
                ...noted(),
                package: "foreign",
                shortcode: "secretforeign",
                gm: true,
                name: { full: "Hidden foreign nest" },
                data: { ...noted().data, parents: ["sohl-note-place-valley"] },
            };
            const mixed = derivedSections(records, {
                fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                config: { packageBuild: {} },
                audience: "public",
                includeGm: true,
                foreignIndex: new Map([["foreign-note-place-secretforeign", foreignSecret]]),
            });
            const publicSections = [
                ...(mixed.get(path.join(root, "valley.md"))?.values() ?? []),
            ].join("\n");
            expect(publicSections).not.toContain("Secret nest");
            expect(publicSections).not.toContain("place-hidden");
            expect(publicSections).not.toContain("Hidden foreign nest");
            expect(publicSections).not.toContain("secretforeign");
            const privateSections = derivedSections(records, {
                fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                config: { packageBuild: {} },
                audience: "all",
                includeGm: true,
                foreignIndex: new Map([["foreign-note-place-secretforeign", foreignSecret]]),
            });
            const privateText = [
                ...(privateSections.get(path.join(root, "valley.md"))?.values() ?? []),
            ].join("\n");
            expect(privateText).toContain("place-hidden");
            expect(privateText).toContain("secretforeign");
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("reads dependency site facts from an actual serialized stub", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-dependency-"));
        try {
            const site = {
                ...noted(),
                package: "remote",
                address: null,
                data: { ...noted().data, parents: ["sample-note-place-valley"] },
            };
            const secret = {
                package: "remote",
                type: "lore",
                subType: "bestiary",
                shortcode: "hiddenbeast",
                name: { full: "Hidden beast" },
                tags: ["#gm"],
                address: null,
                data: {},
            };
            const serialized = serializeContentIndex([site, secret]);
            const dir = path.join(root, "remote@1.0.0");
            fs.mkdirSync(dir);
            fs.writeFileSync(path.join(dir, metadataFileName("remote")), serialized);
            fs.writeFileSync(
                path.join(dir, ".complete"),
                JSON.stringify({ file: metadataFileName("remote"), sha256: null }),
            );
            const config = {
                ...loadPackConfig(),
                contentPackage: "sample",
                paths: { metadataCache: root },
                relationships: {
                    requires: [
                        {
                            id: "remote",
                            manifest:
                                "https://github.com/HeroicLands/sohl/releases/latest/download/system.json",
                        },
                    ],
                },
            };
            const foreign = loadForeignIndexes(config as never, ["sample"], {});
            const place = owner();
            const records = [place, ...foreign.stubs.values()];
            expect(
                foreign.stubs.get("remote-note-place-tower")?.settlementRecord?.data.parents,
            ).toHaveLength(1);
            expect(() => assertSiteRecords([place], { foreignIndex: foreign.stubs })).not.toThrow();
            const output = siteMarkdown(place, records);
            expect(output).toContain("Old tower");
            expect(output).not.toContain("[[remote-note-place-tower");
            expect(foreign.stubs.get("remote-note-lore-hiddenbeast")?.gm).toBe(true);
            (place.data.sites[0] as any).occupants = "remote-note-lore-hiddenbeast";
            const refs = new Map(
                [...foreign.stubs].map(([key, value]) => [key, { ...value, address: null }]),
            );
            expect(siteMarkdown(place, records, { references: refs })).not.toContain(
                "Hidden beast",
            );
            delete (place.data.sites[0] as any).occupants;
            const local = path.join(root, "local");
            fs.mkdirSync(local);
            const source = { ...place } as any;
            delete source.package;
            const file = path.join(local, "valley.md");
            fs.writeFileSync(file, `---\n${YAML.stringify(source)}---\nA place.\n`);
            const sessionConfig = {
                ...config,
                paths: { ...config.paths, content: local, assets: local, metadataCache: root },
            };
            const session = await createContentSession({ config: sessionConfig as never });
            try {
                const tables = await session.sqlTables("public");
                const rendered = ((tables?.get(file) as any)?.declared ?? [])
                    .map((entry: any) => entry.markdown)
                    .join("\n");
                expect(rendered).toContain("Old tower");
                expect(rendered).not.toContain("[[remote-note-place-tower");
                await session.compileCorpus();
            } finally {
                await session.dispose();
            }
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("hides secret parent and occupant references in a public site table", () => {
        const place = owner();
        place.data.sites = [];
        const site = noted();
        site.data.parents = ["place-secret", "place-valley"];
        (site.data as any).occupants = "affiliation-secret";
        const secret = {
            ...place,
            shortcode: "secret",
            name: { full: "Secret place" },
            tags: ["#gm"],
        };
        const faction = {
            package: "sample",
            type: "affiliation",
            shortcode: "secret",
            name: { full: "Secret faction" },
            tags: ["#gm"],
        };
        const output = siteMarkdown(place, [place, site, secret, faction]);
        expect(output).not.toContain("place-secret");
        expect(output).not.toContain("affiliation-secret");
        expect(output).toContain("sample-note-place-valley");
    });
    it("never lets a GM site turn a public row into a link", () => {
        const place = owner();
        const hidden = { ...noted(), tags: ["gm"] };
        const output = siteMarkdown(place, [place, hidden]);
        expect(output).toContain("Old tower");
        expect(output).not.toContain("sample-note-place-tower");
        expect(checkSiteTables(envelope(place), { index: index(place, hidden) })).toEqual([]);
    });
    it("keeps dependency GM records out of public matching", () => {
        const place = owner();
        const hidden = {
            ...noted(),
            package: "foreign",
            gm: true,
            data: { ...noted().data, parents: ["sample-note-place-valley"] },
        };
        expect(siteMarkdown(place, [place, hidden])).not.toContain("foreign-note-place-tower");
        expect(checkSiteTables(envelope(place), { index: index(place, hidden) })).toEqual([]);
    });
    it("keeps GM visibility on a dependency wrapper with a settlement record", () => {
        const place = owner();
        const site = {
            ...noted(),
            package: "foreign",
            data: { ...noted().data, parents: ["sample-note-place-valley"] },
        };
        const foreign = { ...site, gm: true, settlementRecord: site };
        expect(siteMarkdown(place, [place, foreign])).not.toContain("foreign-note-place-tower");
        expect(checkSiteTables(envelope(place), { index: index(place, foreign) })).toEqual([]);
    });
    it("merges a missing apparent figure without rejecting a matching actual figure", () => {
        const place = owner();
        const site = noted();
        site.data.population = { actual: 20 } as typeof site.data.population;
        expect(checkSiteTables(envelope(place), { index: index(place, site) })).toEqual([]);
        expect(siteMarkdown(place, [place, site])).toContain("| 10 |");
    });
    it("matches descendant sites at their location and keeps same-name sites separate", () => {
        const place = owner();
        place.data.sites[0].location = "place-east";
        const east = {
            package: "sample",
            type: "place",
            subType: "district",
            shortcode: "east",
            name: { full: "East" },
            data: { parents: ["place-valley"] },
        };
        const west = { ...east, shortcode: "west", name: { full: "West" } };
        const site = noted();
        site.data.parents = ["place-east"];
        const other = {
            ...noted(),
            shortcode: "othertower",
            data: { ...noted().data, parents: ["place-west"], condition: "intact" },
        };
        const corpus = [place, east, west, site, other];
        expect(checkSiteTables(envelope(place), { index: index(...corpus) })).toEqual([]);
        const table = siteMarkdown(place, corpus);
        expect(table).toContain("sample-note-place-tower");
        expect(table).toContain("sample-note-place-othertower");
        expect(table.match(/sample-note-place-tower/g)).toHaveLength(1);
    });
    it("requires a private supplement for actual site-row populations", () => {
        const place = owner();
        expect(projectPopulationFrontmatter(place, "public").data.sites[0].population).toEqual({
            actual: null,
            apparent: 10,
        });
    });
    it("checks the population ceiling without requiring sites to account for the entire population", () => {
        const place = owner();
        place.data.sites[0].population.actual = 500;
        expect(
            checkSiteTables(envelope(place), { index: index(place) }).some((f: any) =>
                f.message.includes("population policy"),
            ),
        ).toBe(true);
        place.data.sites = [];
        expect(
            checkSiteTables(envelope(place), {
                index: index(place),
                settlementPopulation: { mode: "complete" },
            }).some((f: any) => f.message.includes("population policy")),
        ).toBe(false);
        place.data.population.actual = null as any;
        expect(checkSiteTables(envelope(place), { index: index(place) })).toEqual([]);
    });
    it("fills unknown local actual population from the row without exposing a concealed apparent value", () => {
        const place = owner();
        const site = noted();
        site.data.population = { actual: null, apparent: null } as any;
        place.data.sites[0].population.apparent = null as any;
        expect(checkSiteTables(envelope(place), { index: index(place, site) })).toEqual([]);
        const merged = mergeSitePopulations([place, site]);
        expect(merged[1].data.population).toEqual({ actual: 20, apparent: null });
        expect(siteMarkdown(place, [place, site], { audience: "all" })).toContain("| 20 |");
        expect(siteMarkdown(place, [place, site])).not.toContain("| 20 |");
        place.data.sites[0].population.actual = 0;
        expect(mergeSitePopulations([place, site])[1].data.population.actual).toBe(0);
    });
    it("rejects hidden row locations and occupants while accepting a visible ancestor path", () => {
        const place = owner();
        const hidden = {
            ...owner(),
            shortcode: "hidden",
            tags: ["#gm"],
            data: { parents: ["place-valley"] },
        };
        const visible = {
            ...hidden,
            shortcode: "visible",
            tags: [],
            data: { parents: ["place-hidden", "place-valley"] },
        };
        const faction = {
            package: "sample",
            type: "affiliation",
            shortcode: "secret",
            tags: ["#gm"],
        };
        const records = [place, hidden, visible, faction];
        const lookup = new Map(
            records.map((record) => [`sample-note-${record.type}-${record.shortcode}`, record]),
        );
        const context = { ...index(...records), resolve: (value: any) => lookup.get(value) };
        place.data.sites[0].location = "sample-note-place-hidden";
        (place.data.sites[0] as any).occupants = "sample-note-affiliation-secret";
        const findings = checkSiteTables(envelope(place), { index: context });
        expect(findings.some((f: any) => f.message.includes("location must"))).toBe(true);
        expect(findings.some((f: any) => f.message.includes("occupants must"))).toBe(true);
        place.data.sites[0].location = "sample-note-place-visible";
        delete (place.data.sites[0] as any).occupants;
        expect(checkSiteTables(envelope(place), { index: context })).toEqual([]);
    });
    it("adds secret sites for the GM without matching them to public rows", () => {
        const place = owner();
        const hidden = { ...noted(), tags: ["#gm"] };
        const publicTable = siteMarkdown(place, [place, hidden]);
        expect(publicTable).not.toContain("sample-note-place-tower");
        const gmTable = siteMarkdown(place, [place, hidden], { audience: "all" });
        expect(gmTable).toContain("sample-note-place-tower");
        expect(gmTable.match(/Old tower/g)).toHaveLength(1);
    });
    it("leaves legacy places without a site list unchanged", () => {
        const place = owner();
        delete (place.data as any).sites;
        expect(siteMarkdown(place, [place, noted()])).toBe("");
    });
    it("requires site facts only when the enclosing place opts into site tables", () => {
        const site = noted();
        delete (site.data as any).type;
        delete (site.data as any).condition;
        expect(checkSiteTables(envelope(site), { index: index(site) })).toEqual([]);
        const place = owner();
        place.data.sites = [];
        const findings = checkSiteTables(envelope(place), { index: index(place, site) });
        expect(findings.some((f: any) => f.message.includes("needs type"))).toBe(true);
        expect(findings.some((f: any) => f.message.includes("needs condition"))).toBe(true);
        place.data.sites = owner().data.sites;
        expect(checkSiteTables(envelope(place), { index: index(place, site) })).toEqual([]);
    });
    it("accepts a listed location in a dependency using addressHit", () => {
        const place = owner();
        place.data.sites[0].location = "foreign-note-place-east";
        const district = {
            package: "foreign",
            type: "place",
            subType: "district",
            shortcode: "east",
            data: { parents: ["sample-note-place-valley"] },
        };
        const corpus = index(place, district);
        (corpus as any).resolve = () => undefined;
        (corpus as any).addressHit = (key: string) =>
            key === "foreign-note-place-east" ? district
            : key === "sample-note-place-valley" ? place
            : undefined;
        expect(checkSiteTables(envelope(place), { index: corpus })).toEqual([]);
    });
    it("resolves dependency index keys without a note-shaped record and rejects non-species lore", () => {
        const place = owner();
        (place.data.sites[0] as any).occupants = "foreign-note-lore-dragon";
        const dragon = { type: "lore", subType: "bestiary" };
        const foreignIndex = new Map([["foreign-note-lore-dragon", dragon]]);
        expect(() =>
            assertSiteRecords([place], { fileOf: () => "valley.md", foreignIndex }),
        ).not.toThrow();
        foreignIndex.set("foreign-note-lore-dragon", { type: "lore", subType: "flora" });
        expect(() =>
            assertSiteRecords([place], { fileOf: () => "valley.md", foreignIndex }),
        ).toThrow(/species or affiliation/);
        foreignIndex.set("foreign-note-lore-dragon", { type: "lore", subType: "calendar" });
        expect(() =>
            assertSiteRecords([place], { fileOf: () => "valley.md", foreignIndex }),
        ).toThrow(/species or affiliation/);
    });
    it("rejects unresolved locations at the shared publication boundary", () => {
        const place = owner();
        place.data.sites[0].location = "place-missing";
        expect(() => assertSiteRecords([place], { fileOf: () => "valley.md" })).toThrow(/location/);
    });
    it("allows site lists on each kind of place", () => {
        for (const subType of [
            "world",
            "region",
            "district",
            "settlement",
            "site",
            "structure",
            "feature",
            "route",
            "celestial",
        ]) {
            const place = { ...owner(), subType };
            expect(
                checkSiteTables(envelope(place), { index: index(place) }).some((f: any) =>
                    f.message.includes("only an enclosing place"),
                ),
            ).toBe(false);
        }
    });
    it("rejects authored Sites tables on an opted-in place", () => {
        const place = owner();
        const note = {
            ...envelope(place),
            raw: "### Sites {#sites}\n\n| Site |\n| --- |\n| Nest |\n",
        };
        expect(
            checkSiteTables(note, { index: index(place) }).some((f: any) =>
                f.message.includes("frontmatter"),
            ),
        ).toBe(true);
    });
    it("merges population figures before either declaration is projected", () => {
        for (const estimateOnSite of [false, true]) {
            const place = owner();
            const site = noted();
            if (estimateOnSite) delete (place.data.sites[0].population as any).apparent;
            else delete (site.data.population as any).apparent;
            const [mergedPlace, mergedSite] = mergeSitePopulations([place, site]);
            expect(
                projectPopulationFrontmatter(mergedPlace).data.sites[0].population.apparent,
            ).toBe(10);
            expect(projectPopulationFrontmatter(mergedSite).data.population.apparent).toBe(10);
        }
    });
    it("keeps actual site figures private in the index and SQL", async () => {
        for (const estimateOnSite of [false, true]) {
            const place = owner();
            const site = noted();
            if (estimateOnSite) delete (place.data.sites[0].population as any).apparent;
            else delete (site.data.population as any).apparent;
            const records = [place, site];
            const published = serializeContentIndex(records).trim().split("\n").map(JSON.parse);
            expect(published.find((r: any) => r.shortcode === "tower").data.population).toEqual({
                actual: null,
                apparent: 10,
            });
            expect(
                published.find((r: any) => r.shortcode === "valley").data.sites[0].population,
            ).toEqual({ actual: null, apparent: 10 });
            for (const record of records)
                (record as any).address = {
                    canonical: `sample-note-place-${record.shortcode}`,
                    slug: `place-${record.shortcode}`,
                };
            const db = await openNotesDatabase(records, { audience: "public" });
            try {
                const { rows } = await runSqlQuery(
                    db,
                    "SELECT data.population.actual AS actual, data.population.apparent AS apparent FROM notes WHERE shortcode = 'tower'",
                );
                expect(rows[0].actual).toBeNull();
                expect(Number(rows[0].apparent)).toBe(10);
                const listed = await runSqlQuery(
                    db,
                    "SELECT data.sites[1].population.actual AS actual, data.sites[1].population.apparent AS apparent FROM notes WHERE shortcode = 'valley'",
                );
                expect(listed.rows[0].actual).toBeNull();
                expect(Number(listed.rows[0].apparent)).toBe(10);
            } finally {
                await db.close();
            }
        }
    });
    it("merges a dependency estimate into local index and SQL rows", async () => {
        const place = owner();
        delete (place.data.sites[0].population as any).apparent;
        const site = {
            ...noted(),
            package: "remote",
            data: {
                ...noted().data,
                parents: ["sample-note-place-valley"],
                population: { actual: null, apparent: 10 },
            },
        };
        const foreign = {
            index: new Map([["remote-note-place-tower", { settlementRecord: site }]]),
            stubs: new Map(),
        };
        const published = JSON.parse(serializeContentIndex([place], foreign));
        expect(published.data.sites[0].population).toEqual({ actual: null, apparent: 10 });
        (place as any).address = { canonical: "sample-note-place-valley", slug: "place-valley" };
        const db = await openNotesDatabase([place], { audience: "public", foreign });
        try {
            const result = await runSqlQuery(
                db,
                "SELECT data.sites[1].population.actual AS actual, data.sites[1].population.apparent AS apparent FROM notes WHERE shortcode = 'valley'",
            );
            expect(result.rows[0].actual).toBeNull();
            expect(Number(result.rows[0].apparent)).toBe(10);
        } finally {
            await db.close();
        }
    });
    it("preserves a dependency's unknown actual figure for an unlisted population", async () => {
        const place = owner();
        delete (place.data.sites[0] as any).population;
        const site = {
            ...noted(),
            package: "remote",
            data: {
                ...noted().data,
                parents: ["sample-note-place-valley"],
                population: { actual: null, apparent: 10 },
            },
        };
        const foreign = {
            index: new Map([["remote-note-place-tower", { settlementRecord: site }]]),
            stubs: new Map(),
        };
        const published = JSON.parse(serializeContentIndex([place], foreign));
        expect(published.data.sites[0].population).toEqual({ actual: null, apparent: 10 });
        (place as any).address = { canonical: "sample-note-place-valley", slug: "place-valley" };
        const db = await openNotesDatabase([place], { audience: "public", foreign });
        try {
            const result = await runSqlQuery(
                db,
                "SELECT data.sites[1].population.actual AS actual, data.sites[1].population.apparent AS apparent FROM notes WHERE shortcode = 'valley'",
            );
            expect(result.rows[0].actual).toBeNull();
            expect(Number(result.rows[0].apparent)).toBe(10);
        } finally {
            await db.close();
        }
    });
    it("renders a foreign species destination by its canonical map key", () => {
        const place = owner();
        (place.data.sites[0] as any).occupants = "remote-note-lore-dragons";
        const refs = new Map([
            ["remote-note-lore-dragons", { type: "lore", subType: "bestiary", name: "Dragons" }],
        ]);
        expect(siteMarkdown(place, [place], { references: refs })).toContain(
            "[[remote-note-lore-dragons\\|]]",
        );
    });
    it("supplies the same effective population to website and book page models", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-page-population-"));
        try {
            const place = owner();
            const site = noted();
            site.data.population = { actual: 20 } as typeof site.data.population;
            for (const fm of [place, site]) {
                delete (fm as any).package;
                fs.writeFileSync(
                    path.join(root, `${fm.shortcode}.md`),
                    `---\n${YAML.stringify(fm)}---\nA place.\n`,
                );
            }
            const { pages } = collectContentPages(root, {
                packages: new Set(["sample"]),
                contentPackage: "sample",
                skipDirectories: [],
                base: "/sample/",
                mount: "/sample/kb/",
                scheme: { prefix: "kb/" },
            });
            const page = pages.find((value: any) => value.fm.shortcode === "tower");
            expect(page.fm.data.population).toEqual({ actual: 20, apparent: 10 });
            expect(pageFrontmatter(page, {}).data.population).toEqual({
                actual: null,
                apparent: 10,
            });
            expect(projectPopulationFrontmatter(page.fm).data.population).toEqual({
                actual: null,
                apparent: 10,
            });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("reads live ordinary place populations when page records are captured", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-live-population-"));
        try {
            const place = owner();
            delete (place as any).package;
            delete (place.data as any).sites;
            const file = path.join(root, "valley.md");
            const write = () =>
                fs.writeFileSync(file, `---\n${YAML.stringify(place)}---\nA place.\n`);
            write();
            const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const ctx = {
                packages: new Set(["sample"]),
                contentPackage: "sample",
                skipDirectories: [],
                base: "/sample/",
                mount: "/sample/kb/",
                scheme: { prefix: "kb/" },
                records,
            };
            place.data.population.actual = 200;
            write();
            const page = collectContentPages(root, ctx).pages[0];
            expect(page.fm.data.population.actual).toBe(200);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("checks every duplicate row and counts a later population", () => {
        for (const reverse of [false, true]) {
            const place = owner();
            const site = noted();
            delete (site.data as any).population;
            site.data.parents = ["place-east"];
            const east = {
                ...place,
                shortcode: "east",
                subType: "district",
                data: { parents: ["place-valley"] },
            };
            const first = {
                ...place.data.sites[0],
                population: undefined,
                occupants: "affiliation-one",
            };
            const second = {
                ...first,
                location: "place-east",
                population: { actual: 500 },
                occupants: "affiliation-two",
            };
            place.data.sites = (reverse ? [second, first] : [first, second]) as any;
            const findings = checkSiteTables(envelope(place), { index: index(place, east, site) });
            expect(
                findings.some(
                    (f: any) => f.message.includes("conflict") && f.message.includes("occupants"),
                ),
            ).toBe(true);
            expect(findings.some((f: any) => f.message.includes("population policy"))).toBe(true);
        }
    });
    it("checks complete totals after combining duplicate rows in either order", () => {
        for (const reverse of [false, true]) {
            const place = owner();
            place.data.population.actual = 10;
            const site = noted();
            delete (site.data as any).population;
            site.data.parents = ["place-east"];
            const east = {
                ...place,
                shortcode: "east",
                subType: "district",
                data: { parents: ["place-valley"] },
            };
            const first = { ...place.data.sites[0], population: undefined };
            const second = { ...first, location: "place-east", population: { actual: 20 } };
            place.data.sites = (reverse ? [second, first] : [first, second]) as any;
            const findings = checkSiteTables(envelope(place), {
                index: index(place, east, site),
                settlementPopulation: { mode: "complete" },
            });
            expect(findings.some((f: any) => f.message.includes("population policy"))).toBe(true);
        }
    });
    it("uses the merged estimate in a second place's note-only inventory", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "site-two-inventories-"));
        try {
            const place = owner();
            const district = {
                ...owner(),
                shortcode: "east",
                subType: "district",
                name: { full: "East" },
                data: { population: { actual: 100 }, parents: ["place-valley"], sites: [] },
            };
            const site = noted();
            site.data.parents = ["place-east"];
            site.data.population = { actual: 20 } as typeof site.data.population;
            for (const fm of [place, district, site]) {
                delete (fm as any).package;
                fs.writeFileSync(
                    path.join(root, `${fm.shortcode}.md`),
                    `---\n${YAML.stringify(fm)}---\nA place.\n`,
                );
            }
            const records = indexRecordsFor({ contentBase: root, skipDirectories: [] });
            const sections = derivedSections(records, {
                fileOf: (record: any) => path.join(root, `${record.shortcode}.md`),
                config: { packageBuild: {} },
            });
            const districtTable = sections.get(path.join(root, "east.md"))?.get("sites");
            expect(districtTable).toContain("| 10 |");
            expect(districtTable).not.toContain("| 20 |");
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
    it("uses merged population in public prepared heading expressions", async () => {
        const input = fixture(0, "sample");
        try {
            const place = owner();
            const site = noted();
            site.data.population = { actual: 20 } as typeof site.data.population;
            delete (place as any).package;
            delete (site as any).package;
            write(path.join(input.config.paths.content, "valley.md"), note(place));
            const file = path.join(input.config.paths.content, "tower.md");
            write(file, note(site, "## Population {{data.population.apparent}} {#count}\n"));
            const session = await createContentSession({ config: input.config });
            try {
                const bodies = await session.publicationBodies();
                expect(bodies.expandedBodies.get(file).markdown).toContain("Population 10");
                expect(bodies.expandedBodies.get(file).markdown).not.toContain("Population 20");
                expect(bodies.foundryBodies.get(file).publicAnchors.has("count")).toBe(true);
            } finally {
                session.dispose();
            }
        } finally {
            fs.rmSync(input.root, { recursive: true, force: true });
        }
    });
    it("checks every inventory against populations supplied by another owner", () => {
        const region = owner();
        region.data.population.actual = 1000;
        region.data.sites[0].population = { actual: 500, apparent: 500 };
        const district = {
            ...owner(),
            shortcode: "east",
            subType: "district",
            name: { full: "East" },
            data: { population: { actual: 100 }, parents: ["place-valley"], sites: [] },
        };
        const site = noted();
        site.data.parents = ["place-east"];
        delete (site.data as any).population;
        expect(() => assertSiteRecords([region, district, site])).toThrow(
            /site populations do not satisfy/,
        );
    });
    it("compares numeric population strings and numbers by value", () => {
        const region = owner();
        const site = noted();
        site.data.parents = ["place-east"];
        site.data.population = { actual: "20", apparent: "10" } as any;
        const district = {
            ...owner(),
            shortcode: "east",
            subType: "district",
            data: { parents: ["place-valley"] },
        };
        region.data.sites.push({
            ...region.data.sites[0],
            location: "place-east",
            population: { actual: "20", apparent: "10" },
        } as any);
        expect(checkSiteTables(envelope(region), { index: index(region, district, site) })).toEqual(
            [],
        );
    });
    it("locates population conflicts between inventories and names the earlier declaration", () => {
        const region = owner();
        region.data.population.actual = 1000;
        region.data.sites[0].population = { actual: 500, apparent: 500 };
        const district = {
            ...owner(),
            shortcode: "east",
            subType: "district",
            name: { full: "East" },
            data: {
                population: { actual: 1000 },
                parents: ["place-valley"],
                sites: [
                    {
                        ...owner().data.sites[0],
                        location: "place-east",
                        population: { actual: 200, apparent: 500 },
                    },
                ],
            },
        };
        const site = noted();
        site.data.parents = ["place-east"];
        delete (site.data as any).population;
        let caught: any;
        try {
            assertSiteRecords([region, district, site], {
                fileOf: (record: any) => `${record.shortcode}.md`,
                rawOf: () => "",
            });
        } catch (error) {
            caught = error;
        }
        expect(caught?.findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    file: "east.md",
                    message: expect.stringMatching(/population\.actual.*Old tower.*valley\.md/),
                }),
            ]),
        );
    });
    it("reports public and GM inventory conflicts only on the GM declaration", () => {
        for (const reverse of [false, true]) {
            const region = owner();
            const district = {
                ...owner(),
                shortcode: "east",
                subType: "district",
                tags: ["#gm"],
                data: {
                    population: { actual: 100 },
                    parents: ["place-valley"],
                    sites: [
                        {
                            ...owner().data.sites[0],
                            location: "place-east",
                            population: { actual: 40, apparent: 10 },
                        },
                    ],
                },
            };
            const site = noted();
            site.data.parents = ["place-valley", "place-east"];
            delete (site.data as any).population;
            let caught: any;
            try {
                assertSiteRecords(reverse ? [district, region, site] : [region, district, site], {
                    fileOf: (record: any) => `${record.shortcode}.md`,
                    rawOf: () => "",
                });
            } catch (error) {
                caught = error;
            }
            expect(caught?.findings).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        file: "east.md",
                        message: expect.stringMatching(/population\.actual.*Old tower.*valley\.md/),
                    }),
                ]),
            );
            expect(caught?.findings.some((finding: any) => finding.file === "valley.md")).toBe(
                false,
            );
        }
    });
    it("rejects a noted site with invalid condition and non-species occupants", () => {
        const site = noted();
        (site.data as any).condition = "new";
        (site.data as any).occupants = "lore-calendar";
        const corpus = index(site);
        (corpus as any).addressHit = () => ({ type: "lore", subType: "calendar" });
        const findings = checkSiteTables(envelope(site), { index: corpus });
        expect(findings.some((f: any) => f.message.includes("condition"))).toBe(true);
        expect(findings.some((f: any) => f.message.includes("species"))).toBe(true);
    });
    it("rejects flora as the occupants of a noted site", () => {
        const site = noted();
        (site.data as any).occupants = "lore-reed";
        const corpus = index(site);
        (corpus as any).addressHit = () => ({ type: "lore", subType: "flora" });
        const findings = checkSiteTables(envelope(site), { index: corpus });
        expect(findings.some((f: any) => f.message.includes("species"))).toBe(true);
    });
    it("rejects malformed site lists and invalid site-note figures", () => {
        const place = owner();
        (place.data as any).sites = [null];
        expect(
            checkSiteTables(envelope(place), { index: index(place) }).some((f: any) =>
                f.message.includes("map"),
            ),
        ).toBe(true);
        (place.data as any).sites = "nest";
        expect(
            checkSiteTables(envelope(place), { index: index(place) }).some((f: any) =>
                f.message.includes("list"),
            ),
        ).toBe(true);
        const site = noted();
        site.data.population.actual = 123;
        expect(
            checkSiteTables(envelope(site), { index: index(site) }).some((f: any) =>
                f.message.includes("significant digits"),
            ),
        ).toBe(true);
    });
    it("prints a site stub as text and accepts projected foreign population", () => {
        const place = owner();
        const foreign = {
            ...noted(),
            package: "foreign",
            address: null,
            data: {
                ...noted().data,
                parents: ["sample-note-place-valley"],
                population: { actual: null, apparent: 10 },
            },
        };
        expect(checkSiteTables(envelope(place), { index: index(place, foreign) })).toEqual([]);
        expect(siteMarkdown(place, [place, foreign])).not.toContain("[[foreign-note-place-tower");
    });
    it("reports conflicting values and duplicate site names in one place", () => {
        const place = owner();
        const site = noted();
        site.data.condition = "intact";
        expect(
            checkSiteTables(envelope(place), { index: index(place, site) }).some((f: any) =>
                f.message.includes("conflicts"),
            ),
        ).toBe(true);
        place.data.sites.push({ ...place.data.sites[0] });
        expect(
            checkSiteTables(envelope(place), { index: index(place, site) }).some((f: any) =>
                f.message.includes("more than once"),
            ),
        ).toBe(true);
    });
    it("allows namesakes in different places", () => {
        const place = owner();
        const site = noted();
        site.data.parents = ["place-other"];
        expect(siteMarkdown(place, [place, site])).not.toContain("sample-note-place-tower");
    });
    it("rejects unknown row fields, invalid enum values, other without notes and overly precise figures", () => {
        const place = owner();
        const row: any = place.data.sites[0];
        row.surprise = "x";
        row.condition = "new";
        row.type = "other";
        row.population.actual = 123;
        expect(
            checkDataKeys(envelope(place), [SITES_FIELD]).some((f: any) =>
                f.message.includes("surprise"),
            ),
        ).toBe(true);
        expect(
            checkDataKeys(envelope(place), [SITES_FIELD]).some((f: any) =>
                f.message.includes("condition"),
            ),
        ).toBe(true);
        const findings = checkSiteTables(envelope(place), { index: index(place) });
        expect(findings.some((f: any) => f.message.includes("requires notes"))).toBe(true);
        expect(findings.some((f: any) => f.message.includes("significant digits"))).toBe(true);
    });
});

describe("site data exceptions", () => {
    const invalid = () => {
        const record = owner();
        (record as any).address = { canonical: "sample-note-place-valley" };
        (record.data.sites[0] as any).extra = "value";
        return record;
    };
    const tracker = () =>
        createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...DATA_KEY_RULES]),
            contentPackage: "sample",
            entries: [
                {
                    rule: "data-key.unknown",
                    address: "sample-note-place-valley",
                    reason: "Example.",
                },
            ],
        });
    it("honors only a verified source and keeps unrelated invalid findings", () => {
        const record = invalid();
        const t = tracker();
        expect(() =>
            assertSiteRecords([record], { fileOf: () => "valley.md", exceptionTracker: t }),
        ).not.toThrow();
        expect(t.counts()).toEqual([1]);
        (record as any).address.canonical = "sample-note-place-other";
        expect(() =>
            assertSiteRecords([record], { fileOf: () => "valley.md", exceptionTracker: t }),
        ).toThrow(/extra/);
        (record as any).address.canonical = "sample-note-place-valley";
        (record.data.sites[0] as any).site = "";
        expect(() =>
            assertSiteRecords([record], { fileOf: () => "valley.md", exceptionTracker: t }),
        ).toThrow(/site/);
    });
    it("shares usage through settlement and derived site validation without recounting", () => {
        const record = invalid();
        const t = tracker();
        const options = {
            fileOf: () => "valley.md",
            config: { contentPackage: "sample" },
            exceptionTracker: t,
        };
        expect(() => derivedSections([record], options)).not.toThrow();
        expect(() => derivedSections([record], options)).not.toThrow();
        expect(t.counts()).toEqual([1]);
    });
});

describe("site and settlement validation accounting", () => {
    it("counts a settlement waiver in the sql stage and audits it only when every owner finished", () => {
        const record: any = {
            package: "sample",
            type: "place",
            subType: "village",
            shortcode: "town",
            name: { full: "Town" },
            address: { canonical: "sample-note-place-town" },
            data: { population: { actual: 10, extra: 1 } },
        };
        const raw =
            "---\ntype: place\nshortcode: town\ndata:\n  population:\n    actual: 10\n    extra: 1\n---\n";
        const entries = [
            {
                rule: "settlement.population-extra-key",
                address: "place-town",
                reason: "Example.",
            },
            { rule: "settlement.notes", address: "place-town", reason: "Example." },
        ];
        const audit = (finished: string[]) => {
            const run = createExceptionRun({
                runId: createExceptionRunId(),
                contentPackage: "sample",
                stages: ["index", "sql", "lint", "compile"],
                entries,
            });
            run.stage("index").registerNotes(["sample-note-place-town"]);
            const sql = run.stage("sql");
            for (const audience of ["public", "all"] as const)
                expect(() =>
                    derivedSections([record], {
                        fileOf: () => "town.md",
                        rawOf: () => raw,
                        config: { contentPackage: "sample" },
                        exceptionTracker: sql,
                        audience,
                    }),
                ).not.toThrow();
            for (const name of finished) run.stage(name).finish();
            return run.finalize();
        };
        expect(audit(["sql"])).toEqual({ counts: [1, 0], findings: [] });
        expect(audit(["index", "sql", "lint", "compile"])).toEqual({
            counts: [1, 0],
            findings: [{ index: 1, kind: "unused-exception" }],
        });
    });
    it("counts the same settlement waiver once across derived audience passes", () => {
        const record: any = {
            package: "sample",
            type: "place",
            subType: "village",
            shortcode: "town",
            name: { full: "Town" },
            address: { canonical: "sample-note-place-town" },
            data: { population: { actual: 10, extra: 1 } },
        };
        const raw =
            "---\ntype: place\nshortcode: town\ndata:\n  population:\n    actual: 10\n    extra: 1\n---\n";
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...SETTLEMENT_RULES]),
            contentPackage: "sample",
            entries: [
                {
                    rule: "settlement.population-extra-key",
                    address: "sample-note-place-town",
                    reason: "Example.",
                },
            ],
        });
        const options = {
            fileOf: () => "town.md",
            rawOf: () => raw,
            config: { contentPackage: "sample" },
            exceptionTracker: tracker,
        };
        expect(() => assertSettlementRecords([record], options)).not.toThrow();
        expect(() => derivedSections([record], { ...options, audience: "public" })).not.toThrow();
        expect(() => derivedSections([record], { ...options, audience: "all" })).not.toThrow();
        expect(tracker.counts()).toEqual([1]);
        const run = createExceptionRun({
            runId: createExceptionRunId(),
            contentPackage: "sample",
            stages: ["index", "compile"],
            entries: [
                {
                    rule: "settlement.population-extra-key",
                    address: "sample-note-place-town",
                    reason: "Example.",
                },
            ],
        });
        const indexStage = run.stage("index");
        const compileStage = run.stage("compile");
        expect(() =>
            assertSettlementRecords([record], { ...options, exceptionTracker: indexStage }),
        ).not.toThrow();
        expect(() =>
            derivedSections([record], {
                ...options,
                exceptionTracker: indexStage,
                audience: "public",
            }),
        ).not.toThrow();
        expect(() =>
            derivedSections([record], {
                ...options,
                exceptionTracker: indexStage,
                audience: "all",
            }),
        ).not.toThrow();
        expect(() =>
            assertSettlementRecords([record], { ...options, exceptionTracker: compileStage }),
        ).not.toThrow();
        indexStage.finish();
        compileStage.finish();
        expect(run.finalize()).toEqual({ counts: [2], findings: [] });
    });
});

describe("line-only settlement accounting", () => {
    it("counts each occurrence once across repeated audience passes", () => {
        const shared = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...SETTLEMENT_RULES]),
            contentPackage: "sample",
            entries: [
                {
                    rule: "settlement.body-table",
                    address: "sample-note-place-town",
                    reason: "Example.",
                },
            ],
        });
        const note = {
            file: "town.md",
            fm: { type: "place", shortcode: "town" },
            address: "sample-note-place-town",
        };
        const findings = [1, 2].map(() => ({
            file: "town.md",
            line: 10,
            severity: "error",
            rule: "settlement.body-table",
            message: "Duplicate table.",
        }));
        expect(
            settlementExceptionTracker([], "sample", { tracker: shared }).filter(note, findings),
        ).toEqual([]);
        expect(
            settlementExceptionTracker([], "sample", { tracker: shared }).filter(note, findings),
        ).toEqual([]);
        expect(shared.counts()).toEqual([2]);
    });
});
