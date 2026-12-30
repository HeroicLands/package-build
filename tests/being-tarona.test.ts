/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import YAML from "yaml";
import { describe, expect, it } from "vitest";

import { buildIndexRecord, serializeContentIndex } from "../engine/content-index.mjs";
import { loadContentFormat } from "../engine/content-format.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

/**
 * A being's `data.tarona`: its station among the Vedyari, one word from a
 * closed list. The lint accepts each word and refuses anything else at the
 * value, and the content index keeps the word on the note's record.
 */

const STATIONS = [
    "Outcaste",
    "Bonded",
    "Karmija",
    "Danhija",
    "Sentija",
    "Ritrija",
    "Patuta",
    "Lordly",
    "Royal",
];

const file = "assets/content/Beings/Someone.md";

/** A being note whose `data.tarona` is written as `value`. */
function being(value: string) {
    const raw = [
        "---",
        "shortcode: someone",
        'name: { full: "Someone" }',
        "type: being",
        "subType: npc",
        "data:",
        `    tarona: ${value}`,
        "---",
        "",
        "Someone keeps the ledgers of the river toll and answers to the house steward.",
        "",
    ].join("\n");
    const fm = YAML.parse(raw.split("---\n")[1]);
    return { file, raw, type: "being", fm };
}

/** The lint's findings that concern `data.tarona`. */
function findings(value: string) {
    return (
        lintNote(being(value), {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
        } as any) as Array<{ rule?: string; message: string; line?: number }>
    ).filter((f) => f.rule === "frontmatter.data-key" || f.message.includes("data.tarona"));
}

describe("a being's tarona", () => {
    it("is declared on beings as a string closed to the stations", () => {
        const field: any = (dataFields("being") ?? []).find((f: any) => f.name === "tarona");
        expect(field).toBeDefined();
        expect(field.kind).toBe("string");
        expect([...field.allowed]).toEqual(STATIONS);
    });

    it("is listed among the being's fields in the content format", () => {
        const contract = loadContentFormat();
        expect(contract.types.get("being")!.dataKeys.has("tarona")).toBe(true);
    });

    it("is not declared on any other note type", () => {
        for (const type of Object.keys(NOTE_VOCABULARY)) {
            if (type === "being") continue;
            const names = (dataFields(type) ?? []).map((f: any) => f.name);
            expect(names, `${type} declares tarona`).not.toContain("tarona");
        }
    });

    it.each(STATIONS)("accepts %s", (station) => {
        expect(findings(station)).toEqual([]);
    });

    it("refuses a word outside the list as data-key.allowed, at the value", () => {
        const found = findings("Priest");
        expect(found).toHaveLength(1);
        expect(found[0].rule).toBe("data-key.allowed");
        expect(found[0].message).toContain("`data.tarona`");
        expect(found[0].message).toContain('"Priest"');
        expect(found[0].line).toBe(7);
    });

    it("refuses a station spelled in lowercase", () => {
        const found = findings("karmija");
        expect(found).toHaveLength(1);
        expect(found[0].rule).toBe("data-key.allowed");
        expect(found[0].message).toContain('Did you mean "Karmija"?');
    });

    it("is kept on the being's content-index record", () => {
        const record = buildIndexRecord({
            frontmatter: being("Sentija").fm,
            relPath: "Beings/Someone.md",
            contentPackage: "thalorna",
            body: "Someone keeps the ledgers of the river toll.",
        });
        expect(record.data.tarona).toBe("Sentija");
        const indexed = JSON.parse(serializeContentIndex([record], undefined as any));
        expect(indexed.data.tarona).toBe("Sentija");
    });
});
