/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { decodeNoteAddresses } from "../engine/note-addresses.mjs";
import { collectContentIndex, resolveCultures } from "../engine/content-index.mjs";
import { projectPopulationRecord } from "../engine/population-values.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";

const trees: string[] = [];
afterEach(() =>
    trees.splice(0).forEach((tree) => fs.rmSync(tree, { recursive: true, force: true })),
);

function cultureFixture(route: string, override?: string, extraOptions = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "private-culture-"));
    trees.push(root);
    const write = (shortcode, fields) =>
        fs.writeFileSync(
            path.join(root, `${shortcode}.md`),
            `---\n${YAML.stringify({ shortcode, name: { full: shortcode }, ...fields })}---\nAn account.\n`,
        );
    write("hidden", { type: "lore", subType: "culture", tags: ["gm"] });
    write("public", { type: "lore", subType: "culture" });
    write("source", {
        type: route === "parents" ? "affiliation" : "place",
        subType: route === "parents" ? "guild" : "site",
        ...(route === "parents" ? {} : { tags: ["gm"] }),
        data: {
            culture: "lore-hidden",
            ...(route === "governed" ?
                { government: { ref: "affiliation-reader", secret: true } }
            :   {}),
        },
    });
    write("reader", {
        type: "affiliation",
        subType: "polity",
        data: {
            ...(route === "seat" ? { seat: { ref: "place-source", secret: true } } : {}),
            ...(route === "parents" ? { parents: ["affiliation-source"] } : {}),
            ...(override ? { culture: `lore-${override}` } : {}),
        },
    });
    const records = collectContentIndex(root, {
        contentPackage: "demo",
        skipDirectories: [],
        problems: [],
    });
    resolveCultures(records, { contentPackage: "demo", ...extraOptions });
    const config = {
        ...loadPackConfig(),
        contentPackage: "demo",
        relationships: { requires: [] },
    };
    const index = buildLinkIndex(root, { config, records, skipDirectories: [] });
    const note = index.notes.find((entry) => entry.fm.shortcode === "reader");
    const findings = lintNote(note, {
        index,
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    }).filter((finding) => finding.message.includes("GM-only"));
    return { root, records, note, findings };
}

it.each(["seat", "governed"])(
    "does not switch %s to the public pass for an unknown option",
    (route) => {
        const { records } = cultureFixture(route, undefined, { publicPass: true });
        const reader = records.find((record) => record.shortcode === "reader");
        expect(reader.data.culture.shortcode).toBe("hidden");
        expect(projectPopulationRecord(reader, "public").data.culture).toBeUndefined();
    },
);

it.each(["seat", "parents", "governed"])("accepts a GM culture derived through %s", (route) => {
    const { records, note, findings } = cultureFixture(route);
    expect(note.fm.data.culture.shortcode).toBe("hidden");
    expect(note.raw).not.toContain("culture:");
    expect(findings).toEqual([]);
    expect(JSON.stringify(records)).not.toContain("cultureSource");
});

it.each(["seat", "parents", "governed"])(
    "accepts an explicit public culture over the %s derivation",
    (route) => {
        const { note, findings } = cultureFixture(route, "public");
        expect(note.fm.data.culture.shortcode).toBe("public");
        expect(findings).toEqual([]);
    },
);

it("accepts an explicit GM culture", () => {
    const { note, findings } = cultureFixture("seat", "hidden");
    expect(note.cultureSource).toBeUndefined();
    expect(findings).toEqual([]);
});

const cases = [
    {
        type: "place",
        subType: "site",
        data: { government: "affiliation-hidden" },
        target: "affiliation",
        path: "data.government",
        secret: true,
    },
    {
        type: "affiliation",
        subType: "guild",
        data: { seat: "place-hidden" },
        target: "place",
        path: "data.seat",
        secret: true,
    },
    {
        type: "affiliation",
        subType: "guild",
        data: { parents: ["affiliation-hidden"] },
        target: "affiliation",
        path: "data.parents.0",
        secret: false,
    },
    {
        type: "being",
        subType: "character",
        data: { homes: ["place-hidden"] },
        target: "place",
        path: "data.homes.0",
        secret: false,
    },
    {
        type: "being",
        subType: "character",
        data: { affiliations: { "affiliation-hidden": { rank: 1 } } },
        target: "affiliation",
        path: "data.affiliations.affiliation-hidden",
        secret: false,
    },
];

function check(
    input,
    { privateSource = false, privateTarget = true, decoded = false, foreign = false } = {},
) {
    const { target: targetType, path: _path, secret: _secret, ...fields } = input;
    const fm = {
        shortcode: "reader",
        name: { full: "Reader" },
        ...fields,
        ...(privateSource ? { tags: ["gm"] } : {}),
    };
    const raw = `---\n${YAML.stringify(fm)}---\nA body link [[affiliation-hidden]].\n`;
    const target = {
        type: targetType ?? "affiliation",
        shortcode: "hidden",
        tags: privateTarget ? ["gm"] : [],
    };
    const source = decoded ? decodeNoteAddresses(fm, { package: "demo" }) : fm;
    const findings = lintNote(
        { fm: source, raw, file: "/notes/Reader.md" },
        {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            systems: { sohl: { fields: ITEM_FIELDS, fieldVocabulary: true } },
            index: {
                contentPackage: foreign ? "elsewhere" : "demo",
                types: new Set(Object.keys(NOTE_VOCABULARY)),
                notes: [{ fm: target }],
                addressHit: () => ({ fm: target }),
                shortcodeHit: () => target,
            },
            addressContext: { package: "demo" },
        },
    );
    return { raw, findings: findings.filter((finding) => finding.message.includes("GM-only")) };
}

it.each(cases)("accepts a public $path reference to a GM source", (input) => {
    expect(check(input).findings).toEqual([]);
});

it.each(cases)("keeps actual and ordinary references for $path", (input) => {
    expect(check(input, { privateSource: true }).findings).toEqual([]);
    expect(check(input, { privateTarget: false }).findings).toEqual([]);
    expect(check(input, { foreign: true }).findings).toEqual([]);
    expect(check(input, { decoded: true }).findings).toEqual([]);
});

it("permits supported secret forms, null and body links without changing the source", () => {
    for (const input of cases.slice(0, 2)) {
        const key = input.type === "place" ? "government" : "seat";
        for (const value of [{ ref: input.data[key], secret: true }, null])
            expect(check({ ...input, data: { [key]: value } }).findings).toEqual([]);
    }
    expect(
        check({
            type: "being",
            subType: "character",
            data: { affiliations: { "affiliation-hidden": { rank: 1, secret: true } } },
        }).findings,
    ).toEqual([]);
    expect(check({ type: "place", subType: "site", data: {} }).findings).toEqual([]);
});

it("accepts typed system and list addresses to GM notes", () => {
    const system = check({
        type: "affiliation",
        subType: "guild",
        target: "place",
        sohl: { system: { seat: "place-hidden" } },
    });
    expect(system.findings).toEqual([]);
    const list = check({
        type: "place",
        subType: "site",
        target: "place",
        data: { parents: [null, "place-hidden"] },
    });
    expect(list.findings).toEqual([]);
});
