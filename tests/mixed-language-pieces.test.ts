/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { collectContentIndex } from "../engine/content-index.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { registerRows } from "../engine/language-rows.mjs";
import { wordRows } from "../engine/word-rows.mjs";
import { openNotesDatabase, runSqlQuery } from "../engine/sql-tables.mjs";
import { renderDictionary } from "../engine/dictionary-layout.mjs";
import { writingsOf } from "../engine/language-writings.mjs";
import { decodeNoteAddresses } from "../engine/note-addresses.mjs";
import { encodeAddresses } from "../engine/address-values.mjs";
import { configFromData } from "../engine/pack-config.mjs";

const roots: string[] = [];
afterAll(() => {
    for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

const language = (shortcode: string, data: string[]) =>
    [
        "---",
        `shortcode: ${shortcode}`,
        `name: {full: ${shortcode}}`,
        "type: skill",
        "subType: language",
        "data:",
        ...data.map((line) => `  ${line}`),
        "---",
        "A tongue.",
        "",
    ].join("\n");

function fixture(
    built = "[shared, {form: shared, language: skill-borrowlng}, {form: old-, language: skill-borrowlng}]",
    declareTranslation = false,
) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mixed-pieces-"));
    roots.push(root);
    fs.writeFileSync(path.join(root, "package.json"), '{"name":"demo","version":"1.0.0"}\n');
    const config = configFromData(
        {
            contentPackage: "demo",
            packageKind: "modules",
            compatibility: { minimum: "14", verified: "14.367" },
            stats: { lastModifiedBy: "mixedlanguage" },
            packs: [{ name: "journals", type: "JournalEntry", default: true }],
        },
        path.join(root, "package-build.config.yaml"),
    );
    const tree = {
        "Local.md": language("locallng", [
            "family: skill-parentlng",
            "fields: [{name: Words, holds: The words.}]",
            "tongues:",
            "  - {tag: borrowed, meaning: a borrowed name, language: skill-borrowlng}",
            "  - {tag: local, meaning: a local name}",
            ...(declareTranslation ?
                ["  - {tag: translation, meaning: a translated name, language: skill-borrowlng}"]
            :   []),
            "  - {tag: 'other:<tongue>', meaning: a foreign name}",
            "words:",
            "  - {form: shared, class: n, field: Words, gloss: local word}",
            "  - {form: home, class: n, field: Words, gloss: local only}",
            `  - {form: compound, class: n, field: Words, gloss: a mixed word, built: ${built}}`,
            "register:",
            `  - {name: Mixed, kind: place, tongue: borrowed, built: ${built}}`,
            "  - {name: Local, kind: place, built: [shared, old-, unknown]}",
            "  - {name: Tagged, tongue: local, built: [shared]}",
            "  - {name: Translation, tongue: translation, built: [shared, old-, {form: shared, language: skill-borrowlng}, {form: old-, language: skill-borrowlng}, {form: home, language: skill-borrowlng}]}",
            "  - {name: Foreign, tongue: 'other:borrowed', built: [shared]}",
            "  - {name: Empty, kind: place}",
        ]),
        "Parent.md": language("parentlng", [
            "elements:",
            "  - {form: old-, sense: local ancestor}",
        ]),
        "Borrowed.md": language("borrowlng", [
            "family: skill-ancestorlng",
            "fields: [{name: Words, holds: The words.}]",
            "words:",
            "  - {form: shared, class: n, field: Words, gloss: borrowed word}",
            "  - {form: old, class: n, field: Words, gloss: loose borrowed word}",
            "tongues: [{tag: borrowed, meaning: a borrowed name, language: skill-borrowlng}]",
            "register: [{name: Foreign, tongue: borrowed}]",
            "elements:",
            "  - {form: shared, sense: hidden element}",
            "affixes:",
            "  - {form: -end, front: -front, gloss: borrowed ending}",
        ]),
        "Ancestor.md": language("ancestorlng", [
            "elements:",
            "  - {form: old-, variants: [OLD-], sense: exact borrowed ancestor}",
        ]),
        "Other.md":
            "---\nshortcode: other\nname: {full: Other}\ntype: lore\nsubType: history\n---\nA history.\n",
    };
    for (const [file, text] of Object.entries(tree)) fs.writeFileSync(path.join(root, file), text);
    const problems: any[] = [];
    const records = collectContentIndex(root, {
        contentPackage: "demo",
        skipDirectories: [],
        problems,
    });
    const index = buildLinkIndex(root, {
        config,
        records,
        skipDirectories: [],
    });
    return {
        root,
        records: encodeAddresses(records),
        findings: [
            ...problems,
            ...lintFrontmatter(index, {
                schemas: NOTE_SCHEMAS,
                vocabulary: NOTE_VOCABULARY,
            }).findings,
        ],
    };
}

describe("mixed-language built pieces", () => {
    it("decodes piece languages and resolves register defaults without changing string columns", () => {
        const { records, findings } = fixture();
        expect(findings.filter((f: any) => /built|matches no word/.test(f.message))).toEqual([]);
        const local = records.find((r: any) => r.shortcode === "locallng" && !r.documents)!;
        expect(local.data.words[2].built[1].language).toBe("demo-note-skill-borrowlng");
        const rows = registerRows(records);
        const mixed = rows.find((row: any) => row.name === "Mixed")!;
        expect(mixed.built).toEqual(["shared", "shared", "old-"]);
        expect(mixed.built_text).toBe("shared + shared + old-");
        expect(mixed.built_parts).toEqual([
            { form: "shared", language: "demo-note-skill-borrowlng", gloss: "borrowed word" },
            { form: "shared", language: "demo-note-skill-borrowlng", gloss: "borrowed word" },
            {
                form: "old-",
                language: "demo-note-skill-borrowlng",
                gloss: "exact borrowed ancestor",
            },
        ]);
        expect(rows.find((row: any) => row.name === "Local")!.built_parts).toEqual([
            { form: "shared", language: "demo-note-skill-locallng", gloss: "local word" },
            { form: "old-", language: "demo-note-skill-locallng", gloss: "local ancestor" },
            { form: "unknown", language: "demo-note-skill-locallng", gloss: null },
        ]);
        for (const name of ["Tagged", "Translation"])
            expect(rows.find((row: any) => row.name === name)!.built_parts[0].gloss).toBe(
                "local word",
            );
        const foreign = rows.filter((row: any) => row.name === "Foreign");
        expect(foreign).toHaveLength(2);
        expect(
            foreign.find((row: any) => row.language === "demo-note-skill-locallng")!.built_parts[0]
                .gloss,
        ).toBe("borrowed word");
        expect(
            foreign.find((row: any) => row.language === "demo-note-skill-borrowlng")!.built_parts,
        ).toBeNull();
        expect(rows.find((row: any) => row.name === "Empty")!.built_parts).toBeNull();
    });

    it.each([false, true])(
        "keeps translation defaults and explicit sources (tag declared: %s)",
        (declareTranslation) => {
            const { records, findings } = fixture(undefined, declareTranslation);
            expect(findings.filter((f: any) => /built|tongues/.test(f.message))).toEqual([]);
            const row = registerRows(records).find((entry: any) => entry.name === "Translation")!;
            expect(row.built).toEqual(["shared", "old-", "shared", "old-", "home"]);
            expect(row.built_parts).toEqual([
                { form: "shared", language: "demo-note-skill-locallng", gloss: "local word" },
                { form: "old-", language: "demo-note-skill-locallng", gloss: "local ancestor" },
                { form: "shared", language: "demo-note-skill-borrowlng", gloss: "borrowed word" },
                {
                    form: "old-",
                    language: "demo-note-skill-borrowlng",
                    gloss: "exact borrowed ancestor",
                },
                { form: "home", language: "demo-note-skill-borrowlng", gloss: null },
            ]);
        },
    );

    it("lets a piece override the row tongue and uses the selected lineage's affixes and variants", () => {
        const { records } = fixture("[{form: shared, language: skill-locallng}, -front, OLD-]");
        const mixed = registerRows(records).find((row: any) => row.name === "Mixed")!;
        expect(mixed.built_parts.map((part: any) => part.gloss)).toEqual([
            "local word",
            "borrowed ending",
            "exact borrowed ancestor",
        ]);
    });

    it("keeps word queries and dictionary etymologies printable, and exposes register pieces to SQL", async () => {
        const { records } = fixture();
        const db = await openNotesDatabase(records);
        try {
            const words = await runSqlQuery(
                db,
                "SELECT built, built_text, built_parts FROM words WHERE form = 'compound'",
            );
            expect(words.rows).toEqual([
                {
                    built: ["shared", "shared", "old-"],
                    built_text: "shared + shared + old-",
                    built_parts: [
                        { form: "shared", gloss: "local word" },
                        { form: "shared", gloss: "borrowed word" },
                        { form: "old-", gloss: "exact borrowed ancestor" },
                    ],
                },
            ]);
            const dictionary = await runSqlQuery(
                db,
                "SELECT * FROM dictionary WHERE name = 'compound' AND depth = 0",
            );
            expect(dictionary.rows[0].etymology.parts).toEqual(words.rows[0].built_parts);
            const rendered = renderDictionary(dictionary);
            expect(rendered).toContain("borrowed word");
            expect(rendered).toContain("exact borrowed ancestor");
            expect(rendered).not.toContain("[object Object]");
            const register = await runSqlQuery(
                db,
                "SELECT unnest(built) AS form FROM register WHERE name = 'Mixed'",
            );
            expect(register.rows).toEqual([
                { form: "shared" },
                { form: "shared" },
                { form: "old-" },
            ]);
            const pieces = await runSqlQuery(
                db,
                "SELECT piece.form, piece.language, piece.gloss FROM (SELECT unnest(built_parts) AS piece FROM register WHERE name = 'Mixed')",
            );
            expect(pieces.rows).toEqual(
                registerRows(records).find((row: any) => row.name === "Mixed")!.built_parts,
            );
        } finally {
            await db.close();
        }
    });

    it("resolves pieces through languages outside the visible audience", () => {
        const { records } = fixture();
        const visible = records.filter((r: any) => r.shortcode === "locallng");
        expect(
            registerRows(visible, records).find((row: any) => row.name === "Mixed")!.built_parts[0]
                .gloss,
        ).toBe("borrowed word");
        expect(
            wordRows(visible, records).find((row: any) => row.form === "compound")!.built_parts[1]
                .gloss,
        ).toBe("borrowed word");
    });

    it("does not fall back to the containing language when an explicit source has no match", () => {
        const { records, findings } = fixture(
            "[{form: old-, language: skill-locallng}, {form: home, language: skill-borrowlng}]",
        );
        const warnings = findings.filter((f: any) => /matches no word/.test(f.message));
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toMatchObject({ severity: "warning" });
        expect(warnings[0].message).toContain("home");
        expect(warnings[0].message).toContain("its named language");
        expect(
            registerRows(records).find((row: any) => row.name === "Mixed")!.built_parts[1].gloss,
        ).toBeNull();
    });

    it("keeps the register piece type when no row has pieces", async () => {
        const records = [
            {
                package: "demo",
                type: "skill",
                subType: "language",
                shortcode: "emptylng",
                data: { register: [{ name: "Empty", kind: "place" }] },
            },
        ];
        for (const rows of [[], records]) {
            const db = await openNotesDatabase(rows);
            try {
                const result = await runSqlQuery(
                    db,
                    "SELECT piece.form, piece.language, piece.gloss FROM (SELECT unnest(built_parts) AS piece FROM register)",
                );
                expect(result.rows).toEqual([]);
            } finally {
                await db.close();
            }
        }
    });

    it("stops selected lineages at a cycle and preserves case and accents", () => {
        const records = [
            {
                package: "demo",
                type: "skill",
                subType: "language",
                shortcode: "locallng",
                data: {
                    family: "demo-note-skill-parentlng",
                    elements: [{ form: "él", variants: ["Él"], sense: "star" }],
                    register: [
                        {
                            name: "Mixed",
                            kind: "place",
                            built: ["él", "Él-", "EL", "El", "unknown"],
                        },
                    ],
                },
            },
            {
                package: "demo",
                type: "skill",
                subType: "language",
                shortcode: "parentlng",
                data: { family: "demo-note-skill-locallng" },
            },
        ];
        expect(registerRows(records)[0].built_parts.map((part: any) => part.gloss)).toEqual([
            "star",
            "star",
            null,
            null,
            null,
        ]);
    });

    it("keeps closing endings separate from link elements in a selected language", () => {
        const records = [
            {
                package: "demo",
                type: "skill",
                subType: "language",
                shortcode: "locallng",
                data: {
                    tongues: [{ tag: "borrowed", language: "demo-note-skill-borrowlng" }],
                    register: [
                        {
                            name: "Mixed",
                            tongue: "borrowed",
                            built: [
                                "-a",
                                "-a-",
                                "-en",
                                { form: "-a", language: "demo-note-skill-borrowlng" },
                            ],
                        },
                    ],
                },
            },
            {
                package: "demo",
                type: "skill",
                subType: "language",
                shortcode: "borrowlng",
                data: {
                    family: "demo-note-skill-parentlng",
                    elements: [
                        { form: "-a-", position: "link", sense: "linking vowel" },
                        { form: "-en-", position: "link", sense: "linking syllable" },
                    ],
                },
            },
            {
                package: "demo",
                type: "skill",
                subType: "language",
                shortcode: "parentlng",
                data: { affixes: [{ form: "en", gloss: "ancestor ending" }] },
            },
        ];
        expect(registerRows(records)[0].built_parts.map((part: any) => part.gloss)).toEqual([
            null,
            "linking vowel",
            "ancestor ending",
            null,
        ]);
    });

    it.each(["words", "register"])(
        "refuses a document Address as a %s piece's language",
        (list) => {
            const fm = {
                type: "skill",
                data: {
                    [list]: [
                        { built: [{ form: "shared", language: "demo-sohl-skill-borrowlng" }] },
                    ],
                },
            };
            expect(() => decodeNoteAddresses(fm, { package: "demo" })).toThrow(
                /names a language note/,
            );
        },
    );

    it.each([
        ["[{form: shared, language: skill-missing}]", /does not resolve/],
        ["[{form: shared, language: lore-other}]", /not a skill whose subType is language/],
        ["[{form: shared, language: 'not an address'}]", /not an Address/],
        ["[{form: shared}]", /must state `language`/],
        ["[{language: skill-borrowlng}]", /must state `form`/],
        ["[{form: '', language: skill-borrowlng}]", /must state `form`/],
        ["[{form: shared, language: skill-borrowlng, extra: true}]", /not a key/],
        ["[17]", /should be/],
        ["[null]", /nonempty string/],
        ["['']", /nonempty string/],
    ])("rejects malformed pieces at their authored location: %s", (built, message) => {
        const { findings } = fixture(built as string);
        for (const list of ["words", "register"]) {
            const found = findings.find(
                (f: any) =>
                    f.severity === "error" &&
                    f.message.includes(`data.${list}[`) &&
                    f.message.includes("built") &&
                    (message as RegExp).test(f.message),
            );
            expect(found).toBeDefined();
            expect(found.line).toBeGreaterThan(0);
            expect(found.column).toBeGreaterThan(0);
        }
    });

    it("does not assemble a native spelling from only the string pieces of a mixed word", () => {
        const data = {
            words: [
                { form: "shared", native: [{ enc: "test", text: "S" }] },
                {
                    form: "compound",
                    built: ["shared", { form: "old-", language: "demo-note-skill-borrowlng" }],
                },
            ],
        };
        expect(writingsOf(data, "test", undefined).word("compound")).toEqual({ missing: true });
    });
});

it("renders translation register pieces from roots and exact ancestor forms", () => {
    const records = [
        {
            package: "demo",
            type: "skill",
            subType: "language",
            shortcode: "childlng",
            data: {
                family: "demo-note-skill-parentlng",
                roots: [{ root: "r-m-k", sense: "stone root" }],
                elements: [{ form: "star-", sense: "local loose element" }],
                register: [
                    { name: "Stone Star", tongue: "translation", built: ["r-m-k-", "star"] },
                ],
            },
        },
        {
            package: "demo",
            type: "skill",
            subType: "language",
            shortcode: "parentlng",
            data: { words: [{ form: "star", class: "n", gloss: "ancestor star" }] },
        },
    ];
    const row = registerRows(records).find((entry: any) => entry.name === "Stone Star");
    expect(row.built_text).toBe("r-m-k- + star");
    expect(row.built_parts).toEqual([
        { form: "r-m-k-", language: "demo-note-skill-childlng", gloss: "stone root" },
        { form: "star", language: "demo-note-skill-childlng", gloss: "ancestor star" },
    ]);
});
