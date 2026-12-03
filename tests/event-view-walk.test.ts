/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The batched event views walk `parents` by equality on each parent**, and
 * reach from every root exactly the places a `list_contains` walk over
 * `entries` reaches: through a place with two parents, around a cycle, past a
 * parent no note holds, and never through a place the audience does not see.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import YAML from "yaml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { collectContentIndex } from "../engine/content-index.mjs";
import {
    EVENT_VIEWS,
    belowEachRoot,
    eventViewSections,
    selfForms,
} from "../engine/event-views.mjs";
import { publicContentRecords } from "../engine/publication-records.mjs";
import { findSqlBlocks, openNotesDatabase } from "../engine/sql-tables.mjs";

const PACKAGE = "walk";

/** A place note's frontmatter. */
const place = (shortcode: string, parents?: string[], extra: object = {}) => ({
    type: "place",
    subType: "region",
    shortcode,
    ...(parents ? { data: { parents } } : {}),
    ...extra,
});

/** The notes of the fixture, by file. */
const NOTES: Record<string, object> = {
    "Top.md": place("top"),
    "Left.md": place("left", ["top"]),
    "Right.md": place("right", ["top"]),
    // Two parents, so two paths reach it from `top`.
    "Fork.md": place("fork", ["left", "right"]),
    // Each is the other's parent.
    "Loopa.md": place("loopa", ["loopb", "top"]),
    "Loopb.md": place("loopb", ["loopa"]),
    // Its only parent is a note nobody wrote.
    "Stray.md": place("stray", ["nowhere"]),
    // Seen only by the GM, with a place everyone sees below it.
    "Vault.md": place("vault", ["top"], {
        tags: ["gm"],
        data: {
            parents: ["top"],
            events: [{ when: 115, summary: "The vault is sealed.", where: { locus: ["vault"] } }],
        },
    }),
    "Under.md": place("under", ["vault"]),
    "Annals.md": {
        type: "lore",
        subType: "history",
        shortcode: "annals",
        data: {
            events: [
                { when: 5, depth: "world", summary: "The world begins." },
                { when: 100, summary: "Fork is raised.", where: { locus: ["fork"] } },
                { when: 110, summary: "Under is dug.", where: { locus: ["under"] } },
                {
                    when: 120,
                    summary: "Bells sound across the loop.",
                    where: { reach: [{ place: "loopb", how: "the bells ring" }] },
                },
                { when: 130, summary: "Stray is settled.", where: { locus: ["stray"] } },
            ],
        },
    },
};

/** Every field a view may read, as a corpus that states them all. */
const SHAPE = {
    parents: true,
    locus: true,
    reach: true,
    who: true,
    accounts: true,
    follows: true,
    depth: true,
} as any;

let dir: string;
let records: any[];

/** A place's `note` Address. */
const address = (shortcode: string) => `${PACKAGE}-note-place-${shortcode}`;

/** The records an audience's preparation gives views to. */
const visibleTo = (audience: "all" | "public") =>
    audience === "public" ? publicContentRecords(records) : records;

/**
 * The roots the walk starts from: every place an audience sees, or every place
 * when none is given, and one no note holds.
 */
const roots = (audience?: "all" | "public") => [
    ...(audience ? visibleTo(audience) : records)
        .filter((record: any) => record.type === "place" && record.address)
        .map((record: any) => selfForms(record)[0]),
    address("nowhere"),
];

/** The `below` pairs of the batched walk, sorted. */
async function walked(db: any, from: string[]) {
    const { rows } = await db.query(
        [
            ...belowEachRoot(from, SHAPE),
            "pairs AS (SELECT root, place FROM below)",
            "SELECT root, place FROM pairs ORDER BY root, place",
        ].join("\n"),
    );
    return rows;
}

/** The `below` pairs of a walk that joins on `list_contains`, sorted. */
async function walkedByContains(db: any, from: string[]) {
    const values = from.map((root) => `('${root.replace(/'/g, "''")}')`).join(", ");
    const { rows } = await db.query(
        [
            "WITH RECURSIVE below(root, place) AS (",
            `    SELECT r, r FROM (VALUES ${values}) AS t(r)`,
            "    UNION",
            "    SELECT b.root, lower(p.package || '-note-place-' || p.shortcode)",
            "    FROM entries p JOIN below b ON list_contains(p.data.parents, b.place)",
            "    WHERE p.type = 'place'",
            ")",
            "SELECT root, place FROM below ORDER BY root, place",
        ].join("\n"),
    );
    return rows;
}

/** The places at or below each root, read from the records an audience sees. */
function closureOf(audience: "all" | "public", from: string[]) {
    const children = new Map<string, string[]>();
    for (const record of visibleTo(audience)) {
        if (record.type !== "place" || !record.address) continue;
        const own = address(String(record.shortcode)).toLowerCase();
        for (const parent of Array.isArray(record.data?.parents) ? record.data.parents : []) {
            const key = (
                typeof parent === "string" ?
                    address(parent)
                :   `${parent.package}-note-${parent.type}-${parent.shortcode}`).toLowerCase();
            if (!children.has(key)) children.set(key, []);
            children.get(key)!.push(own);
        }
    }
    const pairs: Array<{ root: string; place: string }> = [];
    for (const root of from) {
        const seen = new Set([root]);
        const frontier = [root];
        while (frontier.length) {
            for (const child of children.get(frontier.pop()!) ?? []) {
                if (seen.has(child)) continue;
                seen.add(child);
                frontier.push(child);
            }
        }
        for (const one of seen) pairs.push({ root, place: one });
    }
    return pairs.sort((a, b) =>
        a.root === b.root ?
            a.place < b.place ? -1
            : a.place > b.place ? 1
            : 0
        : a.root < b.root ? -1
        : 1,
    );
}

/** The places a walk reaches from one root. */
const reached = (pairs: any[], root: string) =>
    pairs
        .filter((pair) => pair.root === root)
        .map((pair) => String(pair.place))
        .sort();

beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "event-view-walk-"));
    for (const [file, fm] of Object.entries(NOTES)) {
        const name = { full: (fm as any).shortcode };
        fs.writeFileSync(
            path.join(dir, file),
            `---\n${YAML.stringify({ name, ...fm })}---\n\nProse about ${(fm as any).shortcode}.\n`,
        );
    }
    records = collectContentIndex(dir, {
        contentPackage: PACKAGE,
        skipDirectories: [],
        problems: [],
    });
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe.each(["all", "public"] as const)("the place walk in the %s audience", (audience) => {
    let db: any;
    beforeAll(async () => {
        db = await openNotesDatabase(records, { audience });
    }, 60_000);
    afterAll(async () => {
        await db?.close();
    });

    it("reaches from every root the places the list_contains walk reaches", async () => {
        const from = roots();
        const equi = await walked(db, from);
        const contains = await walkedByContains(db, from);
        expect(equi.length).toBeGreaterThan(from.length);
        expect(JSON.stringify(equi)).toBe(JSON.stringify(contains));
        expect(
            equi.map((pair: any) => ({ root: String(pair.root), place: String(pair.place) })),
        ).toEqual(closureOf(audience, from));
    });

    it("follows both parents of a place, goes round a cycle once and leaves an orphan alone", async () => {
        const pairs = await walked(db, roots());
        expect(reached(pairs, address("top"))).toEqual(
            expect.arrayContaining(["fork", "left", "loopa", "loopb", "right"].map(address)),
        );
        expect(
            pairs.filter(
                (pair: any) => pair.root === address("top") && pair.place === address("fork"),
            ),
        ).toHaveLength(1);
        expect(reached(pairs, address("loopb"))).toEqual([address("loopa"), address("loopb")]);
        expect(reached(pairs, address("stray"))).toEqual([address("stray")]);
    });

    it("answers each chronology exactly as running its own fence does", async () => {
        const visible = visibleTo(audience);
        const answers = new Map<string, any>();
        const sections = await eventViewSections(
            db,
            visible,
            (record: any) => `${record.shortcode}.md`,
            undefined,
            answers,
        );
        const fences = [...sections.values()]
            .map((views) => views.get("chronology"))
            .filter(Boolean)
            .flatMap((text) => findSqlBlocks(String(text)).map((block) => block.query));
        expect(fences.length).toBeGreaterThan(0);
        expect([...answers.keys()].sort()).toEqual([...fences].sort());
        for (const fence of fences) {
            const alone = await db.query(fence);
            expect(JSON.stringify(answers.get(fence)), fence).toBe(JSON.stringify(alone));
        }
    });

    it("names the same chronology owners as counting each place's rows alone", async () => {
        const view: any = EVENT_VIEWS.find((one: any) => one.slug === "chronology");
        const selves = visibleTo(audience)
            .filter((record: any) => !record.documents && view.applies(record))
            .map((record: any) => selfForms(record));
        const batched: Set<string> = await view.owners(db, selves, SHAPE);
        const counted = new Set<string>();
        for (const self of selves) {
            const query = view.query(self, SHAPE);
            const { rows } = await db.query(
                `SELECT count(*) AS n FROM (${query.own ?? query.fence})`,
            );
            if (Number(rows[0].n) > 0) counted.add(self[0]);
        }
        expect(counted.size).toBeGreaterThan(0);
        expect([...batched].sort()).toEqual([...counted].sort());
    });
});

describe("a place only the GM sees", () => {
    /** Each chronology's rows, by the place's file, in one audience. */
    async function chronologies(audience: "all" | "public") {
        const db = await openNotesDatabase(records, { audience });
        try {
            const answers = new Map<string, any>();
            const sections = await eventViewSections(
                db,
                visibleTo(audience),
                (record: any) => `${record.shortcode}.md`,
                undefined,
                answers,
            );
            const below = await walked(db, roots(audience));
            const byFile = new Map<string, string>();
            for (const [file, views] of sections) {
                const fence = findSqlBlocks(String(views.get("chronology") ?? ""))[0]?.query;
                if (fence) byFile.set(file, JSON.stringify(answers.get(fence)));
            }
            return { byFile, below };
        } finally {
            await db.close();
        }
    }

    it("is walked through in the complete audience", async () => {
        const { byFile, below } = await chronologies("all");
        expect(reached(below, address("top"))).toEqual(
            expect.arrayContaining([address("vault"), address("under")]),
        );
        expect(byFile.get("top.md")).toContain("Under is dug.");
        expect(byFile.get("top.md")).toContain("The vault is sealed.");
    });

    it("is never walked through, and its rows never shown, in the public audience", async () => {
        const { byFile, below } = await chronologies("public");
        const places = below.map((pair: any) => String(pair.place));
        expect(places).not.toContain(address("vault"));
        expect(reached(below, address("top"))).not.toContain(address("under"));
        expect(byFile.get("top.md")).toContain("Fork is raised.");
        for (const [file, rows] of byFile) {
            expect(rows, file).not.toContain("The vault is sealed.");
            if (file !== "under.md") expect(rows, file).not.toContain("Under is dug.");
        }
        expect(byFile.has("vault.md")).toBe(false);
    });
});
