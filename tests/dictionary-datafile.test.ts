/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The `dictionary` and `terms` relations are each a datafile of JSON Lines**,
 * written beside the content index: sorted, keys sorted at every depth, and
 * byte-identical between two builds of an unchanged tree.
 */

import { loadPackConfig } from "../engine/pack-config.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
    collectContentIndex,
    emitContentIndex,
    prepareContentIndex,
} from "../engine/content-index.mjs";
import { openNotesDatabase, runSqlQuery } from "../engine/sql-tables.mjs";
import { DICTIONARY_LANGUAGES } from "./helpers/dictionary-languages";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TREE = path.join(HERE, "fixtures", "dictionary", "tree");

let dir: string;
const config = () =>
    ({
        ...loadPackConfig(),
        paths: { content: TREE, contentIndex: path.join(dir, "out") },
        contentPackage: "demo",
        skipDirectories: [],
        languages: DICTIONARY_LANGUAGES,
        packs: [{ name: "items", type: "Item" }],
    }) as any;

beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dictionary-datafile-"));
});

afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

/**
 * The index and its datafiles, written as a build writes them. The tree's
 * bodies hold office holders, so its publication is prepared first.
 */
async function emit() {
    const input = config();
    return emitContentIndex({
        config: input,
        publication: await prepareContentIndex({ config: input }),
    });
}

/** Every key of a value, at every depth, in the order the text holds them. */
function keyOrders(value: unknown, out: string[][] = []): string[][] {
    if (Array.isArray(value)) value.forEach((item) => keyOrders(item, out));
    else if (value && typeof value === "object") {
        out.push(Object.keys(value));
        Object.values(value).forEach((item) => keyOrders(item, out));
    }
    return out;
}

/** Rows of a datafile, and the key each one is sorted by. */
function read(file: string, key: (row: any) => string[]) {
    const rows = fs
        .readFileSync(file, "utf8")
        .trimEnd()
        .split("\n")
        .map((line) => JSON.parse(line));
    return { rows, order: rows.map(key) };
}

const lexical = (a: string[], b: string[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
};

const FILES = [
    {
        relation: "dictionary",
        name: "demo-dictionary.jsonl",
        key: (row: any) => [row.language ?? "", row.name_sort, row.name],
    },
    {
        relation: "terms",
        name: "demo-terms.jsonl",
        key: (row: any) => [row.owner, row.name_sort, row.name],
    },
] as const;

describe("the datafiles", () => {
    it("omits GM-owned lexical rows while retaining the complete local resolution corpus", async () => {
        const input = config();
        const tree = path.join(dir, "private-tree");
        fs.cpSync(TREE, tree, { recursive: true });
        const kingdom = path.join(tree, "Affiliations", "Kingdom.md");
        fs.writeFileSync(
            kingdom,
            fs
                .readFileSync(kingdom, "utf8")
                .replace("type: affiliation", "tags: [gm]\ntype: affiliation"),
        );
        const language = path.join(tree, "Skills", "Provenzal.md");
        fs.writeFileSync(
            language,
            fs.readFileSync(language, "utf8").replace("type: skill", "tags: [gm]\ntype: skill"),
        );
        input.paths = {
            ...input.paths,
            content: tree,
            contentIndex: path.join(dir, "private-out"),
        };
        const publication = await prepareContentIndex({ config: input });
        const result = emitContentIndex({ config: input, publication });
        expect(publication.records.some((record) => record.shortcode === "kingdom")).toBe(true);
        for (const relation of ["dictionary", "terms"]) {
            const bytes = fs.readFileSync(result[relation].file, "utf8");
            expect(bytes).not.toMatch(/demo-(?:sohl|note)-affiliation-kingdom|secretsong/);
            expect(result[relation].rows).toBeGreaterThan(0);
        }
        expect(
            read(result.dictionary.file, (row) => [row.language]).rows.some(
                (row) => row.language === "demo-note-skill-provnzlng",
            ),
        ).toBe(false);
        const db = await openNotesDatabase(publication.records, {
            audience: "all",
            dir: path.join(dir, "private-db"),
        });
        try {
            const result = await runSqlQuery(
                db,
                "SELECT owner FROM terms WHERE owner = 'demo-note-affiliation-kingdom'",
            );
            expect(result.rows.length).toBeGreaterThan(0);
            expect(
                (
                    await runSqlQuery(
                        db,
                        "SELECT language FROM dictionary WHERE language = 'demo-note-skill-provnzlng'",
                    )
                ).rows.length,
            ).toBeGreaterThan(0);
        } finally {
            await db.close();
        }
    });
    it("are written beside the index, one per relation", async () => {
        const result = await emit();
        for (const { relation, name } of FILES) {
            const written = (result as any)[relation];
            expect(written.file).toBe(path.join(dir, "out", name));
            expect(fs.existsSync(written.file)).toBe(true);
            expect(written.rows).toBeGreaterThan(0);
        }
    });

    it("are byte-identical over two builds", async () => {
        const first = await emit();
        const before = FILES.map(({ relation }) =>
            fs.readFileSync((first as any)[relation].file, "utf8"),
        );
        const second = await emit();
        const after = FILES.map(({ relation }) =>
            fs.readFileSync((second as any)[relation].file, "utf8"),
        );
        expect(after).toEqual(before);
        for (const text of before) expect(text.endsWith("\n")).toBe(true);
    });

    it("hold each relation's rows, sorted, with every key sorted", async () => {
        const result = await emit();
        const db = await openNotesDatabase(
            collectContentIndex(TREE, {
                contentPackage: "demo",
                skipDirectories: [],
                languages: DICTIONARY_LANGUAGES,
            }),
            { dir: path.join(dir, "db"), audience: "public" },
        );
        try {
            for (const { relation, key } of FILES) {
                const { rows, order } = read((result as any)[relation].file, key);
                expect(rows).toHaveLength((result as any)[relation].rows);
                expect(order).toEqual([...order].sort(lexical));
                for (const keys of rows.flatMap((row) => keyOrders(row)))
                    expect(keys).toEqual([...keys].sort());
                const counted = await runSqlQuery(db, `SELECT count(*) AS n FROM ${relation}`);
                expect(Number(counted.rows[0].n), relation).toBe(rows.length);
            }
        } finally {
            await db.close();
        }
    });
});
