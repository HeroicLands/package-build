/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The declared infobox.
 *
 * The guard that matters most is the first one: **the note box's field set is
 * derived, never written twice.** A second list would drift from the note
 * vocabulary the moment either was edited, and nothing would fail — which is
 * the shape of defect this whole structure exists to remove. So the test
 * derives the expected rows from `NOTE_VOCABULARY` at runtime and compares,
 * rather than stating them.
 *
 * The overlay is checked in both directions. A key it names that the
 * vocabulary does not declare is a label nobody will ever see, and a field the
 * vocabulary declares is required to reach a row unless the overlay says in so
 * many words why it does not.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, it, expect } from "vitest";

import {
    INFOBOX_LAYOUTS,
    INFOBOX_VALUE_KINDS,
    NOTE_BOX_ID,
    NOTE_FIELD_PRESENTATION,
    GEAR_UNITS,
    NOTHING_BEYOND_PROFILE,
    NOT_AVAILABLE,
    UNSET_VALUES,
    applyUnit,
    hasValue,
    isUnsetSentinel,
    assertInfoboxSet,
    buildInfoboxes,
    defineInfobox,
    humanizeFieldName,
    isDeclaredDefault,
    overlayFor,
    noteInfobox,
    presentValue,
    requiredInfoboxIds,
} from "../engine/infobox.mjs";
import {
    SOHL_FIELD_PRESENTATION,
    UNSTATED,
    beingSections,
    decodeItem,
    strikeModes,
} from "../sohl/infobox.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { HM3_FIELD_PRESENTATION } from "../hm3/infobox.mjs";
import { infoboxesToHtml, infoboxesToTypst, sectionHasContent } from "../engine/infobox-render.mjs";
import { compilesSystemDocument, noteInfoboxes } from "../engine/infobox-registry.mjs";
import { createPackRouter } from "../engine/pack-router.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { AFFILIATION_STANDINGS } from "../sohl/affiliation-standings.mjs";
import { KNOWN_DOCUMENT_SUBTYPE_MAPS } from "../engine/subtype-registry.mjs";
import { authoredKey } from "../engine/system-block.mjs";
import { parseAddress } from "../engine/address.mjs";

/**
 * The suffixes a declaration's own key carries into a label.
 *
 * A field is named for the value it carries into a DataModel, so
 * `perceptionPenaltyBase`, `assocSkillCode` and `improveFlag` humanise into the
 * compiler's word rather than a reader's. Deriving the check from the
 * declarations means a field added with such a name fails until an overlay
 * names it or withholds it.
 */
const COMPILER_WORDS = /\b(base|code|flag|mult|desc)$/i;

/**
 * An Address tuple a field's declaration will accept, branded exactly as the
 * content index normalises one — a plain `{package, system, type, shortcode}`
 * object looks the same to the eye but is not what `isAddressTuple` reports
 * true for, and a sample built from one would miss whatever only fires on
 * the branded shape.
 */
function addressSample(field: { ref?: string; accepts?: readonly string[] }): unknown {
    const type = field.accepts?.[0] ?? field.ref ?? "lore";
    return parseAddress(
        "someref",
        { package: "test", system: "note", type, types: new Set([type]) },
        { declared: true },
    );
}

/** A value the vocabulary's declared shape will accept, so every field is filled. */
function sampleFor(field: {
    shape?: string;
    fields?: readonly { name: string }[];
    kind?: string;
    entryKind?: string;
    standings?: boolean;
    roster?: boolean;
    ranks?: boolean;
    ref?: string;
    accepts?: readonly string[];
    values?: { kind?: string };
}): unknown {
    if (field.fields?.some((inner) => inner.name === "actual")) return { actual: 7 };
    if (field.shape?.startsWith("list of `{ to,"))
        return [{ to: "someref", bearing: "NE", mode: "land", days: 2 }];
    if (field.standings) return { "affiliation-someref": { rank: 3, office: "Steward" } };
    if (field.roster) return { Steward: "Keeps the body's accounts." };
    if (field.ranks) return [{ level: 0, title: "Thrall", description: "Bound to serve." }];
    if (field.shape?.startsWith("a map keyed by Address"))
        return { "affiliation-someref": "friend" };
    if (field.kind === "address") return addressSample(field);
    if (field.kind === "list" && field.entryKind === "address") return [addressSample(field)];
    if (field.kind === "number") return 7;
    if (field.kind === "map" && ["integer", "number"].includes(field.values?.kind ?? ""))
        return { stealth: 2 };
    if (field.kind === "list") return ["one", "two"];
    return "something";
}

/** Whether a declaration's value holds maps — a map, or a list or keyed map of them. */
function holdsMaps(spec: any): boolean {
    return (
        ["map", "scalar-or-map"].includes(spec.kind) ||
        Boolean(spec.fields) ||
        Boolean(spec.entries?.fields) ||
        Boolean(spec.values)
    );
}

/** A data map holding one value at a field's dotted path. */
function nested(name: string, value: unknown): Record<string, unknown> {
    const parts = name.split(".");
    const out: Record<string, unknown> = {};
    let cursor = out;
    for (const part of parts.slice(0, -1)) cursor = cursor[part] = {} as Record<string, unknown>;
    cursor[parts[parts.length - 1]] = value;
    return out;
}

/** The key a keyed map's sample is written under, as its declaration says. */
function sampleKey(spec: any): string {
    if (spec.keyKind === "address") return `${spec.accepts?.[0] ?? spec.ref ?? "lore"}-someref`;
    if (spec.keyKind === "shortcode") return "someskill";
    if (spec.keys === "pack") return "default";
    return "Somename";
}

/**
 * A fully stated value built from a declaration, every scalar distinct, so a
 * row labelled with one of them is a value standing where a key belongs.
 */
function sampleOf(spec: any, key: string): unknown {
    if (spec.fields) {
        return Object.fromEntries(
            spec.fields.map((inner: any) => [inner.name, sampleOf(inner, inner.name)]),
        );
    }
    if (spec.kind === "list" || spec.kind === "string-or-list") {
        if (spec.entries) return [sampleOf(spec.entries, key)];
        if (spec.entryKind === "address") return [addressSample(spec)];
        return [`entry-${key}`];
    }
    if (spec.values || spec.kind === "map") {
        const value =
            spec.terms ? spec.terms[0].term
            : spec.keyKind === "address" && spec.values?.kind === "string" ?
                AFFILIATION_STANDINGS[0]
            : spec.values ? sampleOf(spec.values, key)
            : `value-${key}`;
        return { [sampleKey(spec)]: value };
    }
    if (spec.kind === "scalar-or-map") return { [sampleKey(spec)]: addressSample(spec) };
    if (spec.kind === "number") return 7;
    if (spec.kind === "boolean") return true;
    if (spec.kind === "address") return addressSample(spec);
    if (spec.kind === "date") return "720.1";
    return `value-${key}`;
}

/** A value with the shape a declaration describes and nothing stated in it. */
function emptyOf(spec: any): unknown {
    if (spec.fields)
        return Object.fromEntries(
            spec.fields.map((inner: any) => [
                inner.name,
                inner.name === "population" || inner.name === "territorial_population" ?
                    { actual: null }
                : inner.kind === "list" ? []
                : null,
            ]),
        );
    if (spec.kind === "list" || spec.kind === "string-or-list")
        return spec.entries?.fields ? [emptyOf(spec.entries)] : [];
    return {};
}

/** Every scalar a sample holds, at any depth. */
function scalarsOf(value: unknown): Array<string | number> {
    if (typeof value === "string" || typeof value === "number") return [value];
    if (Array.isArray(value)) return value.flatMap(scalarsOf);
    if (value && typeof value === "object" && !("shortcode" in value))
        return Object.values(value).flatMap(scalarsOf);
    return [];
}

/** Every map key a sample holds, at any depth, as a label reads it. */
function sampleKeys(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(sampleKeys);
    if (value && typeof value === "object" && !("shortcode" in value))
        return Object.entries(value).flatMap(([key, inner]) => [
            key,
            humanizeFieldName(key),
            ...sampleKeys(inner),
        ]);
    return [];
}

/** Every inner key a declaration states, at any depth, as a label reads it. */
function declaredKeyLabels(spec: any): string[] {
    const own = (spec.fields ?? []).flatMap((inner: any) => [
        inner.label ?? humanizeFieldName(inner.name),
        ...declaredKeyLabels(inner),
    ]);
    return [
        ...own,
        ...(spec.entries ? declaredKeyLabels(spec.entries) : []),
        ...(spec.values ? declaredKeyLabels(spec.values) : []),
    ];
}

/** Every row label and section label a box draws. */
function drawnLabels(box: any): string[] {
    return box.sections.flatMap((section: any) => [
        ...(section.label ? [section.label] : []),
        ...(section.rows ?? []).map((row: { label: string }) => row.label),
    ]);
}

/** Every value a box draws, as text. */
function drawnValues(box: any): string[] {
    return box.sections.flatMap((section: any) => [
        ...(section.rows ?? []).map((row: any) => JSON.stringify(row.value)),
        ...(section.entries ?? []).map((entry: any) => JSON.stringify(entry)),
    ]);
}

/** A note of `type` with every `data:` key its vocabulary declares filled in. */
function fullyStated(type: string): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    for (const field of NOTE_VOCABULARY[type].data) {
        const parts = String(field.name).split(".");
        let cursor = data;
        for (const part of parts.slice(0, -1)) {
            cursor[part] = cursor[part] ?? {};
            cursor = cursor[part] as Record<string, unknown>;
        }
        cursor[parts[parts.length - 1]] = sampleFor(field);
    }
    return { type, name: { full: "A Note" }, shortcode: "anote", data };
}

describe("the note box's fields are the type's own vocabulary", () => {
    it("shows a settlement's holder by name, linked in every medium, from a shortcode or an Address string", () => {
        const notes: Record<string, { name: string; url: string; uuid: string }> = {
            "affiliation:kingdomofdunmere": {
                name: "Kingdom of Dunmere",
                url: "/kingdom",
                uuid: "JournalEntry.kingdom",
            },
            "being:lordrath": { name: "Lord Rath", url: "/rath", uuid: "JournalEntry.rath" },
        };
        const keyOf = (ref: unknown, hint?: { type?: string }) => {
            const text = String(ref);
            const [type, shortcode] = text.includes("-") ? text.split("-") : [hint?.type, text];
            return `${type}:${shortcode}`;
        };
        const resolve = (ref: unknown, hint?: { type?: string }) => notes[keyOf(ref, hint)];
        const uuidOnly = (ref: unknown, hint?: { type?: string }) => {
            const found = notes[keyOf(ref, hint)];
            return found && { name: found.name, uuid: found.uuid };
        };
        const holderRow = (holder: unknown, resolver: typeof resolve) =>
            noteInfobox(
                { type: "place", name: { full: "Dunmere" }, data: { holder } },
                { resolve: resolver },
            ).sections[0].rows.find((row: { label: string }) => row.label === "Holder");

        expect(holderRow("kingdomofdunmere", resolve)).toEqual({
            label: "Holder",
            kind: "link",
            value: { text: "Kingdom of Dunmere", url: "/kingdom", uuid: "JournalEntry.kingdom" },
        });
        expect(holderRow("being-lordrath", resolve)).toEqual({
            label: "Holder",
            kind: "link",
            value: { text: "Lord Rath", url: "/rath", uuid: "JournalEntry.rath" },
        });
        expect(holderRow("lordrath", uuidOnly)).toEqual({
            label: "Holder",
            kind: "link",
            value: { text: "Lord Rath", uuid: "JournalEntry.rath" },
        });
        expect(holderRow("the Abbot of Hale", resolve)).toEqual({
            label: "Holder",
            kind: "text",
            value: "the Abbot of Hale",
        });
    });

    it("shows structured place links and affiliation relations", () => {
        const resolve = (ref: unknown) => ({ name: `Named ${ref}`, url: `/note/${ref}` });
        const place = noteInfobox(
            {
                type: "place",
                name: { full: "North" },
                data: {
                    borders: [{ to: "south", bearing: "S" }],
                    routes: [{ to: "south", bearing: "S", mode: "land", days: 2 }],
                },
            },
            { resolve },
        );
        expect(place.sections[0].rows).toContainEqual({
            label: "Borders",
            kind: "links",
            value: [{ text: "Named south (Bearing: S)", url: "/note/south" }],
        });
        expect(
            place.sections[0].rows.find((row: { label: string }) => row.label === "Routes").value[0]
                .text,
        ).toContain("Days: 2");

        const affiliation = noteInfobox(
            {
                type: "affiliation",
                name: { full: "Guild" },
                data: {
                    relations: { "affiliation-allies": "aligned", "affiliation-foes": "nemesis" },
                },
            },
            { resolve },
        );
        expect(affiliation.sections[0].rows).toContainEqual({
            label: "Aligned",
            kind: "links",
            value: [{ text: "Named affiliation-allies", url: "/note/affiliation-allies" }],
        });
    });
    it("keeps lore event metadata out of the infobox", () => {
        const box = noteInfobox({
            type: "lore",
            name: { full: "The Founding" },
            data: { events: [{ when: "412.1" }] },
        });
        expect(box.sections[0].rows).toEqual([
            { label: "Name", kind: "text", value: "The Founding" },
        ]);
    });

    it("draws no row from data.events on any type carrying them, recurring or not", () => {
        const carrying = Object.entries(NOTE_VOCABULARY)
            .filter(([, entry]) => entry.data.some((field: any) => field.name === "events"))
            .map(([type]) => type);
        expect(carrying.length).toBeGreaterThan(0);
        for (const type of carrying) {
            const fm = {
                type,
                shortcode: "subject",
                name: { full: "Founders' Day" },
                data: {
                    events: [
                        { when: "412.1", recurs: { every: 10 }, summary: "The day is kept." },
                        { when: "0.5", summary: "The rite is kept." },
                    ],
                },
            };
            const boxes = noteInfoboxes(fm, {
                dates: { daysPerYear: 365, present: "707.1" },
                resolve: () => undefined,
            });
            const rows = boxes.flatMap((box: any) =>
                box.sections.flatMap((section: any) => section.rows ?? []),
            );
            expect(rows, type).toEqual([{ label: "Name", kind: "text", value: "Founders' Day" }]);
        }
    });

    it("gives every declared type a box, and every box a name", () => {
        for (const type of Object.keys(NOTE_VOCABULARY)) {
            const box = noteInfobox({ type, name: { full: "A Note" } });
            expect(box.id).toBe(NOTE_BOX_ID);
            expect(box.sections[0].rows[0]).toEqual({
                label: "Name",
                kind: "text",
                value: "A Note",
            });
        }
    });

    it("keeps a calendar's canonical epoch out of its Profile on every surface", () => {
        for (const epoch of ["-7300.92", "287.1", "-3439.275"]) {
            const box = noteInfobox({
                type: "lore",
                subType: "calendar",
                name: { full: "A Calendar" },
                data: { epoch },
            });
            const rows = box.sections[0].rows;
            expect(rows.some((row: { label: string }) => row.label === "Epoch")).toBe(false);
            expect(rows).toEqual(
                expect.arrayContaining([{ label: "Name", kind: "text", value: "A Calendar" }]),
            );
            for (const output of [infoboxesToHtml([box]), infoboxesToTypst([box])]) {
                expect(output).toContain("A Calendar");
                expect(output).not.toContain(epoch);
            }
        }
        const literature = noteInfobox({
            type: "lore",
            subType: "literature",
            name: { full: "A Story" },
            data: { form: "Saga" },
        });
        expect(literature.sections[0].rows).toEqual(
            expect.arrayContaining([{ label: "Form", kind: "text", value: "Saga" }]),
        );
    });

    it("shows the demonym beside the name, and each language's demonym after the forms", () => {
        const box = noteInfobox({
            type: "lore",
            subType: "culture",
            name: {
                full: "Viléria",
                demonym: "Vilérian",
                vyl: { full: "Vileira", demonym: "Vileiran", aliases: ["Vileir"] },
            },
        });
        expect(box.sections[0].rows.slice(0, 4)).toEqual([
            { label: "Name", kind: "text", value: "Viléria" },
            { label: "Demonym", kind: "text", value: "Vilérian" },
            { label: "Other names", kind: "list", value: ["Vileira", "Vileir"] },
            { label: "Other demonyms", kind: "list", value: ["Vileiran"] },
        ]);
    });

    it("leaves out of Other demonyms a language demonym spelled as the note's own", () => {
        const box = noteInfobox({
            type: "lore",
            subType: "culture",
            name: {
                full: "Viléria",
                demonym: "Vilérian",
                vyl: { demonym: "vilérian" },
                tar: { demonym: "Vilerran" },
            },
        });
        const rows = box.sections[0].rows;
        expect(rows.filter((row: any) => row.label === "Demonym")).toHaveLength(1);
        expect(rows.find((row: any) => row.label === "Other demonyms")).toEqual({
            label: "Other demonyms",
            kind: "list",
            value: ["Vilerran"],
        });
    });

    it("shows every listed form below the full name in authored order on every output", () => {
        for (const type of Object.keys(NOTE_VOCABULARY)) {
            const box = noteInfobox({
                type,
                name: { full: "Ada", en: ["The Swift"], vyl: ["Night Fox"] },
            });
            expect(box.sections[0].rows.slice(0, 2)).toEqual([
                { label: "Name", kind: "text", value: "Ada" },
                { label: "Other names", kind: "list", value: ["The Swift", "Night Fox"] },
            ]);
            const html = infoboxesToHtml([box]);
            const typst = infoboxesToTypst([box]);
            for (const output of [html, typst]) {
                expect(output.indexOf("Ada")).toBeLessThan(output.indexOf("The Swift"));
                expect(output.indexOf("The Swift")).toBeLessThan(output.indexOf("Night Fox"));
            }
        }
    });

    it("shows a being's declared subtype as its profile type", () => {
        const labels = { npc: "NPC", character: "Character", creature: "Creature" };
        const subTypes = NOTE_VOCABULARY.being.subTypes;
        expect(subTypes).not.toBeNull();
        expect([...subTypes!].sort()).toEqual(Object.keys(labels).sort());

        for (const subType of subTypes!) {
            const box = noteInfobox({
                type: "being",
                name: { full: "A Note" },
                subType,
                data: {},
            });
            expect(box.sections[0].rows).toEqual([
                { label: "Name", kind: "text", value: "A Note" },
                { label: "Type", kind: "text", value: labels[subType as keyof typeof labels] },
            ]);
        }

        const categoryTagOnly = noteInfobox({
            type: "being",
            name: { full: "A Person" },
            tags: ["character"],
            data: {},
        });
        expect(categoryTagOnly.sections[0].rows).toEqual([
            { label: "Name", kind: "text", value: "A Person" },
        ]);
    });

    it("carries every field the vocabulary declares, unless the overlay withholds it", () => {
        const missing: Record<string, string[]> = {};
        for (const type of Object.keys(NOTE_VOCABULARY)) {
            const box = noteInfobox(fullyStated(type), { contentPackage: "test" });
            const labels = new Set([
                ...box.sections[0].rows.map((row: { label: string }) => row.label),
                ...box.sections.slice(1).map((section: { label: string }) => section.label),
            ]);
            for (const field of NOTE_VOCABULARY[type].data) {
                const overlay = overlayFor(NOTE_FIELD_PRESENTATION, type, field.name);
                if (overlay.withheld) continue;
                const wanted =
                    overlay.group ? "Appearance"
                    : field.roster ? "Steward"
                    : field.ranks ? "Thrall"
                    : field.shape?.startsWith("a map keyed by Address") ? "Friend"
                    : (overlay.label ?? humanizeFieldName(field.name));
                if (!labels.has(wanted)) (missing[type] ??= []).push(field.name);
            }
        }
        expect(missing).toEqual({});
    });

    /** The rows a scenario draws from the union over its scenes. */
    const UNION_LABELS = ["Locations", "Cultures", "Cast"];

    it("labels a map-valued field's rows from its declared keys, never its values, and draws nothing for an empty one", () => {
        const failures: string[] = [];
        for (const type of Object.keys(NOTE_VOCABULARY)) {
            const baseline = noteInfobox(
                { type, name: { full: "A Note" }, data: {} },
                { contentPackage: "test" },
            );
            for (const field of dataFields(type) ?? []) {
                if (!holdsMaps(field)) continue;
                const where = `${type}.${field.name}`;
                const sample = sampleOf(field, field.name);
                const box = noteInfobox(
                    { type, name: { full: "A Note" }, data: nested(field.name, sample) },
                    { contentPackage: "test" },
                );
                const overlay = overlayFor(NOTE_FIELD_PRESENTATION, type, field.name);
                const drawn = drawnLabels(box);
                const added = drawn.filter((label) => !drawnLabels(baseline).includes(label));
                if (overlay.withheld) {
                    // A scenario's scenes are withheld, and the cast, places and
                    // cultures they name draw in the scenario's union rows.
                    const union = where === "scenario.scenes" ? UNION_LABELS : [];
                    const stray = added.filter((label) => !union.includes(label));
                    if (stray.length) failures.push(`${where}: withheld, yet draws ${stray}`);
                    continue;
                }
                const allowed = new Set([
                    overlay.label ?? humanizeFieldName(field.name),
                    ...declaredKeyLabels(field),
                    ...sampleKeys(sample),
                    ...(field.terms ?? []).map(({ term }: { term: string }) => presentValue(term)),
                    ...(field.ranks ? scalarsOf(sample).map(String) : []),
                    ...(field.keyKind === "address" && !field.terms ?
                        AFFILIATION_STANDINGS.map((term: string) => presentValue(term))
                    :   []),
                ]);
                const forbidden = new Set(
                    field.ranks ?
                        []
                    :   scalarsOf(sample).flatMap((value) => [String(value), presentValue(value)]),
                );
                for (const label of added) {
                    if (forbidden.has(label) && !(field.terms || field.keyKind === "address"))
                        failures.push(
                            `${where}: labels a row with the value ${JSON.stringify(label)}`,
                        );
                    else if (!allowed.has(label))
                        failures.push(`${where}: draws a row labelled ${JSON.stringify(label)}`);
                }
                for (const value of drawnValues(box))
                    if (/\[object Object\]/.test(value))
                        failures.push(`${where}: draws ${JSON.stringify(value)}`);

                const empty = noteInfobox(
                    { type, name: { full: "A Note" }, data: nested(field.name, emptyOf(field)) },
                    { contentPackage: "test" },
                );
                if (JSON.stringify(empty) !== JSON.stringify(baseline))
                    failures.push(
                        `${where}: an empty value draws ${JSON.stringify(empty.sections)}`,
                    );
            }
        }
        expect(failures).toEqual([]);
    });

    it("draws a declared-key map one row per present key, labelled by the key", () => {
        const box = noteInfobox(
            {
                type: "lore",
                name: { full: "The Survey" },
                data: { survey: { realm: "Kaldor", ritual: ["Larani", "Peoni"], empty: [] } },
            },
            {
                vocabulary: {
                    lore: {
                        data: [
                            {
                                name: "survey",
                                kind: "map",
                                shape: "a map",
                                describe: "A fixture field.",
                                fields: [
                                    { name: "realm", kind: "string", shape: "a string" },
                                    {
                                        name: "ritual",
                                        kind: "list",
                                        shape: "list of strings",
                                        entries: { kind: "string", shape: "a string" },
                                    },
                                    { name: "empty", kind: "list", shape: "list of strings" },
                                ],
                            },
                        ],
                    },
                } as any,
            },
        );
        expect(box.sections[0].rows).toEqual([
            { label: "Name", kind: "text", value: "The Survey" },
            { label: "Realm", kind: "text", value: "Kaldor" },
            { label: "Ritual", kind: "list", value: ["Larani", "Peoni"] },
        ]);
        expect(infoboxesToHtml([box])).toContain("<dt>Ritual</dt><dd>Larani, Peoni</dd>");
    });

    it("shows a unit exactly as written", () => {
        for (const unit of ["km", "mi", "ft", "m"]) {
            const box = noteInfobox(
                {
                    type: "lore",
                    name: { full: "The March" },
                    data: { survey: { distance: 5, unit } },
                },
                {
                    vocabulary: {
                        lore: {
                            data: [
                                {
                                    name: "survey",
                                    kind: "map",
                                    shape: "a map",
                                    describe: "A fixture field.",
                                    fields: [
                                        { name: "distance", kind: "number", shape: "a number" },
                                        {
                                            name: "unit",
                                            kind: "string",
                                            verbatim: true,
                                            shape: "a string",
                                        },
                                    ],
                                },
                            ],
                        },
                    },
                } as any,
            );
            expect(box.sections[0].rows, unit).toContainEqual({
                label: "Unit",
                kind: "text",
                value: unit,
            });
        }
    });

    it("draws no row for a declared key holding a map", () => {
        const box = noteInfobox(
            {
                type: "lore",
                name: { full: "The Survey" },
                data: { survey: { realm: "Kaldor", nested: { a: 1 } } },
            },
            {
                vocabulary: {
                    lore: {
                        data: [
                            {
                                name: "survey",
                                kind: "map",
                                shape: "a map",
                                describe: "A fixture field.",
                                fields: [
                                    { name: "realm", kind: "string", shape: "a string" },
                                    { name: "nested", shape: "as authored" },
                                ],
                            },
                        ],
                    },
                } as any,
            },
        );
        expect(box.sections[0].rows).toEqual([
            { label: "Name", kind: "text", value: "The Survey" },
            { label: "Realm", kind: "text", value: "Kaldor" },
        ]);
    });

    it("never shows a being's HârnWorld source details", () => {
        const box = noteInfobox({
            type: "being",
            name: { full: "Aran" },
            data: { harnworld: { realm: "Kaldor", ritual: ["Larani", "Peoni"] } },
        });
        expect(box.sections[0].rows).toEqual([{ label: "Name", kind: "text", value: "Aran" }]);
    });

    it("renders a rank ladder beside its offices, in level order, and a plain address list beside them", () => {
        const address = (type: string, shortcode: string) =>
            parseAddress(
                shortcode,
                { package: "test", system: "note", type, types: new Set([type]) },
                { declared: true },
            );
        const resolve = (ref: unknown) => {
            const shortcode = (ref as { shortcode?: string })?.shortcode ?? String(ref);
            return { name: `Named ${shortcode}`, url: `/x/${shortcode}/` };
        };
        const box = noteInfobox(
            {
                type: "affiliation",
                name: { full: "Kingdom of Nordheim" },
                data: {
                    governance: {
                        ranks: [
                            { level: 1, title: "Thrall", description: "Bound to serve." },
                            { level: 0, title: "Níðing", description: "Cast out and nameless." },
                        ],
                        offices: { Jarl: "Rules a district in the King's name." },
                    },
                    lore: [address("lore", "humanflk")],
                    domains: [address("place", "vrystwald")],
                    economy: [address("lore", "bartercnmy")],
                },
            },
            { resolve },
        );
        const rows = box.sections[0].rows;
        const labels = rows.map((row: { label: string }) => row.label);
        expect(labels).not.toContain("Domains");

        // The ladder reaches the page, ordered by level, ahead of the offices
        // it names alongside — issue 916.
        expect(rows.find((row: { label: string }) => row.label === "Níðing")?.value).toBe(
            "Cast out and nameless.",
        );
        expect(labels.indexOf("Níðing")).toBeLessThan(labels.indexOf("Thrall"));
        expect(labels.indexOf("Thrall")).toBeLessThan(labels.indexOf("Jarl"));
        expect(rows.find((row: { label: string }) => row.label === "Jarl")?.value).toBe(
            "Rules a district in the King's name.",
        );

        // A plain list of addresses reaches its row rather than being
        // silently dropped — issue 928.
        for (const label of ["Lore", "Economy"]) {
            const row = rows.find((r: { label: string }) => r.label === label);
            expect(row?.kind).toBe("links");
            expect(row?.value.length).toBeGreaterThan(0);
        }
    });

    it("keeps the vocabulary's order", () => {
        const box = noteInfobox(fullyStated("affliction"));
        const rows = box.sections[0].rows.map((row: { label: string }) => row.label);
        expect(rows).toEqual([
            "Name",
            "Transmission",
            "Outcome",
            "Healing rate",
            "Contagion index",
            "Outcome traumas",
            "Onset roll",
            "Onset",
            "Healing check roll",
            "Healing check",
            "Resolution roll",
            "Resolution",
        ]);
    });

    it("withholds nothing but machinery, images and a source system's own detail", () => {
        for (const [name, overlay] of Object.entries(NOTE_FIELD_PRESENTATION)) {
            if (!overlay.withheld) continue;
            expect(overlay.withheld, `\`${name}\` withheld for a fourth reason`).toMatch(
                /image|machinery|source detail/,
            );
        }
    });

    it("leaves no declaration's own key on a page", () => {
        const leaked: Record<string, string> = {};
        for (const [type, entry] of Object.entries(NOTE_VOCABULARY)) {
            for (const field of entry.data as { name: string }[]) {
                // An overlay entry is somebody deciding what the row is called,
                // so it is trusted. What this catches is a field nobody has
                // decided about, humanised straight out of the vocabulary.
                const overlay = overlayFor(NOTE_FIELD_PRESENTATION, type, field.name);
                if (overlay.withheld || overlay.label || overlay.group) continue;
                const label = humanizeFieldName(field.name);
                if (COMPILER_WORDS.test(label)) leaked[`${type}.${field.name}`] = label;
            }
        }
        expect(leaked).toEqual({});
    });

    it("names no field the vocabulary does not declare", () => {
        const declared = new Set(
            Object.entries(NOTE_VOCABULARY).flatMap(([type]) =>
                (dataFields(type) ?? []).flatMap((field: { name: string }) => [
                    field.name,
                    `${type}.${field.name}`,
                ]),
            ),
        );
        const stale = Object.keys(NOTE_FIELD_PRESENTATION).filter((name) => !declared.has(name));
        expect(stale).toEqual([]);
    });

    it("drops a field the note left empty rather than printing a placeholder", () => {
        const box = noteInfobox({
            type: "being",
            name: { full: "Abyssdrake" },
            data: { occupation: null, gender: "", homes: [], archetypes: [], age: null },
        });
        expect(box.sections[0].rows).toEqual([
            { label: "Name", kind: "text", value: "Abyssdrake" },
        ]);
    });

    it("uses appearance colour labels while preserving authored features", () => {
        const box = noteInfobox({
            type: "being",
            name: { full: "Someone" },
            data: {
                appearance: {
                    eye_color: "grey",
                    hair_color: "greying_brown",
                    skin_color: "olive",
                    extra_features: ["a grey mark on the hand"],
                },
            },
        });
        const appearance = box.sections[0].rows.find(
            (row: { label: string }) => row.label === "Appearance",
        );
        expect(appearance.value).toEqual([
            "gray eyes",
            "graying brown hair",
            "olive skin",
            "a grey mark on the hand",
        ]);
    });

    it("composes a being's measurements into one clause", () => {
        const box = noteInfobox({
            type: "being",
            name: { full: "Someone" },
            data: { age: 34, height: 1.85, weight: 82, frame: "medium" },
        });
        const appearance = box.sections[0].rows.find(
            (row: { label: string }) => row.label === "Appearance",
        );
        expect(appearance.value).toEqual(["Age 34", "6′ 1″", "181 lbs", "medium frame"]);
    });
});

describe("which boxes a page carries", () => {
    const maps = KNOWN_DOCUMENT_SUBTYPE_MAPS;

    it("is one per system the type maps to, never one per system block authored", () => {
        expect(requiredInfoboxIds({ type: "weapongear" }, { maps })).toEqual([
            "note",
            "sohl",
            "hm3",
        ]);
        expect(requiredInfoboxIds({ type: "affiliation" }, { maps })).toEqual(["note", "sohl"]);
        expect(requiredInfoboxIds({ type: "armorlocation" }, { maps })).toEqual(["note", "hm3"]);
        expect(requiredInfoboxIds({ type: "place" }, { maps })).toEqual(["note"]);
    });

    it("reads _Not available_ for a mapped system the note says nothing about", () => {
        const boxes = noteInfoboxes({ type: "weapongear", name: { full: "Spear" }, sohl: {} });
        const hm3 = boxes.find((box) => box.id === "hm3");
        expect(hm3.available).toBe(false);
        expect(hm3.sections).toEqual([]);
        expect(infoboxesToHtml([hm3])).toContain(NOT_AVAILABLE);
    });

    it("refuses a set that disagrees with the map", () => {
        const boxes = noteInfoboxes({ type: "place", name: { full: "Provènzia" } });
        expect(() =>
            assertInfoboxSet(
                [...boxes, { id: "hm3", kind: "system", system: "hm3", title: "HM3" }],
                { type: "place", name: { full: "Provènzia" } },
                { maps },
            ),
        ).toThrow(/carries `hm3` as well/);
        expect(() => assertInfoboxSet([], { type: "place" }, { maps })).toThrow(
            /is missing `note`/,
        );
    });
});

describe("a declaration", () => {
    it("must name the system it belongs to", () => {
        expect(() => defineInfobox({ title: "X" } as never)).toThrow(/name the `system`/);
    });

    it("must name the box", () => {
        expect(() => defineInfobox({ system: "x" } as never)).toThrow(/declares no `title`/);
    });
});

describe("the rendered box", () => {
    const boxes = [
        {
            id: "note",
            kind: "note",
            title: "Profile",
            sections: [
                {
                    id: "profile",
                    layout: "rows",
                    rows: [
                        { label: "Name", kind: "text", value: "Brànwâal" },
                        {
                            label: "Affiliations",
                            kind: "links",
                            value: [
                                { text: "Silent Talon", url: "/x/", address: "affiliation-st" },
                            ],
                        },
                    ],
                },
            ],
        },
        {
            id: "sohl",
            kind: "system",
            system: "sohl",
            title: "SoHL",
            available: true,
            sections: [
                {
                    id: "attributes",
                    label: "Attributes",
                    layout: "grid",
                    cells: [{ label: "STR", value: 14 }],
                },
                {
                    id: "skills",
                    label: "Skills",
                    layout: "runin",
                    groups: [{ label: "Combat", entries: [{ text: "Melee 75" }] }],
                },
                { id: "empty", label: "Nothing", layout: "list", entries: [] },
            ],
        },
    ];

    it("is a disclosure, open by default, one per box", () => {
        const html = infoboxesToHtml(boxes);
        expect(html.match(/<details /g)).toHaveLength(2);
        expect(html).toContain('<details class="infobox infobox-note" open>');
        expect(html).toContain('<a href="/x/">Silent Talon</a>');
    });

    it("draws no section that holds nothing", () => {
        expect(sectionHasContent({ layout: "list", entries: [] })).toBe(false);
        expect(infoboxesToHtml(boxes)).not.toContain("Nothing");
    });

    it("keeps a stat grid whole and lets a section of rows break between rows", () => {
        const typst = infoboxesToTypst(boxes);
        expect(typst).toContain("#infobox-panel[");
        // A grid is one unbreakable block.
        expect(typst).toMatch(/#block\(breakable: false\)\[\n(?:[^\n]*\n)*?#grid\(/);
        // A section of several rows may break, but never inside a row: every
        // row after the first sits in an unbreakable block of its own, and the
        // first rides with the section's title.
        expect(typst).toContain("#block(breakable: true)[");
        const rows = typst.match(/#infobox-row\[/g) ?? [];
        const wrapped = typst.match(/#block\(breakable: false\)\[#infobox-row\[/g) ?? [];
        expect(rows.length).toBeGreaterThan(1);
        expect(wrapped).toHaveLength(rows.length - 1);
    });

    it("carries a panel's title inside its first section, so a break cannot strand it", () => {
        const typst = infoboxesToTypst(boxes);
        expect(typst).toContain("#block(breakable: false)[\n#infobox-title[Profile]");
        expect(typst).toContain("#block(breakable: false)[\n#infobox-title[SoHL]");
    });

    it("gives a box that states rather than shows a block of its own, title and all", () => {
        const typst = infoboxesToTypst([
            {
                id: "hm3",
                kind: "system",
                system: "hm3",
                title: "HM3",
                available: false,
                sections: [],
                statement: NOT_AVAILABLE,
            },
        ]);
        expect(typst).toContain("#infobox-title[HM3]");
        expect(typst).toContain("#infobox-statement[Not available]");
        expect(typst.match(/#block\(breakable: false\)/g)).toHaveLength(1);
    });

    it("escapes what would otherwise be markup", () => {
        const html = infoboxesToHtml([
            {
                id: "note",
                kind: "note",
                title: "Profile",
                sections: [
                    {
                        id: "profile",
                        layout: "rows",
                        rows: [{ label: "Name", kind: "text", value: "<script>x</script>" }],
                    },
                ],
            },
        ]);
        expect(html).not.toContain("<script>");
        expect(html).toContain("&lt;script&gt;");
    });
});

/**
 * The values a closed vocabulary table in the specification states.
 *
 * Read by the header shape the specification uses for one — `` `<name>` value ``
 * as the first header cell, one value per row in an inline-code span.
 */
function specVocabulary(name: string): string[] {
    const text = readFileSync(
        path.join(
            path.dirname(fileURLToPath(import.meta.url)),
            "..",
            "docs",
            "reference",
            "format-details.md",
        ),
        "utf8",
    );
    const values: string[] = [];
    let inside = false;
    for (const line of text.split("\n")) {
        const cells = line.trim().startsWith("|") ? line.trim().split("|").slice(1, -1) : null;
        if (!cells) {
            inside = false;
            continue;
        }
        if (cells[0].trim() === `\`${name}\` value`) {
            inside = true;
            continue;
        }
        if (!inside) continue;
        const match = /^`([^`]+)`$/.exec(cells[0].trim());
        if (match) values.push(match[1]);
    }
    return values;
}

describe("the closed vocabularies", () => {
    it("states the same four layouts the specification does, in its order", () => {
        const stated = specVocabulary("layout");
        // Guards the guard: were the table's header to change shape, the
        // comparison below would be against an empty list.
        expect(stated.length).toBeGreaterThan(0);
        expect(Object.keys(INFOBOX_LAYOUTS)).toEqual(stated);
    });

    it("states the same five value kinds the specification does, in its order", () => {
        const stated = specVocabulary("kind");
        expect(stated.length).toBeGreaterThan(0);
        expect([...INFOBOX_VALUE_KINDS]).toEqual(stated);
    });

    it("names four layouts, each keyed by the property it carries", () => {
        expect(Object.keys(INFOBOX_LAYOUTS)).toEqual(["rows", "grid", "runin", "list"]);
        expect(Object.values(INFOBOX_LAYOUTS)).toEqual(["rows", "cells", "groups", "entries"]);
    });

    it("names five value kinds", () => {
        expect([...INFOBOX_VALUE_KINDS]).toEqual(["text", "number", "link", "links", "list"]);
    });

    it("capitalises an enumerated value and leaves prose alone", () => {
        expect(presentValue("male")).toBe("Male");
        expect(presentValue("greying_brown")).toBe("Greying Brown");
        expect(presentValue("a dispossessed noble")).toBe("a dispossessed noble");
        expect(presentValue("A well-known café_with rooms.")).toBe("A well-known café_with rooms.");
    });
});

describe("a system box", () => {
    it("reads the fields that system declares, skipping what a default supplied", () => {
        const boxes = buildInfoboxes(
            { type: "skill", name: { full: "Melee" }, sohl: { system: { masteryLevelBase: 40 } } },
            {
                maps: KNOWN_DOCUMENT_SUBTYPE_MAPS,
                providers: [
                    defineInfobox({
                        system: "sohl",
                        title: "SoHL",
                        fields: {
                            skill: [
                                {
                                    name: "masteryLevelBase",
                                    to: "masteryLevelBase",
                                    kind: "number",
                                },
                                {
                                    name: "initSkillMult",
                                    to: "initSkillMult",
                                    kind: "number",
                                    default: 0,
                                },
                            ],
                        },
                    }),
                ],
                compilesDocument: (fm: Record<string, unknown>, map: { block: string }) =>
                    Boolean(fm[map.block]),
                resolveField: (
                    field: { to?: string; default?: unknown },
                    fm: Record<string, Record<string, Record<string, unknown>>>,
                    { block }: { block: string },
                ) => {
                    const own = fm?.[block]?.system?.[field.to as string];
                    return own === undefined ?
                            { value: field.default, from: "default" }
                        :   { value: own, from: "system" };
                },
            },
        );
        const sohl = boxes.find((box) => box.id === "sohl");
        expect(sohl.sections[0].rows).toEqual([
            { label: "Mastery level base", kind: "number", value: "40" },
        ]);
    });
});

describe("a system box is available when that system compiles a document", () => {
    /** A package built for one system: one pack per document class, none declaring a system. */
    const oneSystem = createPackRouter([
        { name: "items", type: "Item" },
        { name: "journals", type: "JournalEntry" },
        { name: "actors", type: "Actor" },
    ]);

    /** A package feeding two systems: one Item pack each, both the default of their own. */
    const twoSystems = createPackRouter([
        { name: "items-sohl", type: "Item", system: "sohl", default: true },
        { name: "items-hm3", type: "Item", system: "hm3", default: true },
    ]);

    const affiliation = {
        type: "affiliation",
        subType: "arcanetradition",
        name: { full: "Hydälis" },
        data: {},
    };

    it("is available where the note carries the block the pack's pass reads", () => {
        // The pack declares no system, so the fallback pass compiles it — and
        // that pass reads one block, which the note has to carry.
        const sohl = noteInfoboxes({ ...affiliation, sohl: {} }, { router: oneSystem }).find(
            (box) => box.id === "sohl",
        );
        expect(sohl.available).toBe(true);
        expect(sohl.statement).not.toBe(NOT_AVAILABLE);
    });

    it("is unavailable where the note carries no system block at all", () => {
        // The whole of this affiliation is in `data:` and it says nothing about
        // any system, so no pack anywhere compiles a document for it — and a
        // box claiming one would point at nothing.
        const sohl = noteInfoboxes(affiliation, { router: oneSystem }).find(
            (box) => box.id === "sohl",
        );
        expect(sohl.available).toBe(false);
        expect(sohl.statement).toBe(NOT_AVAILABLE);
    });

    it("is unavailable for a system no pack compiles for", () => {
        // HM3 maps `weapongear`, and a package whose only Item pack is compiled
        // by the fallback pass ships no HM3 document for it.
        const boxes = noteInfoboxes(
            { type: "weapongear", name: { full: "Spear" }, sohl: { system: { lengthBase: 5 } } },
            { router: oneSystem },
        );
        expect(boxes.find((box) => box.id === "hm3").statement).toBe(NOT_AVAILABLE);
        expect(boxes.find((box) => box.id === "sohl").available).toBe(true);
    });

    it("takes the block where the pack compiling the note declares a system", () => {
        const spear = { type: "weapongear", name: { full: "Spear" }, sohl: { system: {} } };
        const boxes = noteInfoboxes(spear, { router: twoSystems });
        expect(boxes.find((box) => box.id === "sohl").available).toBe(true);
        expect(boxes.find((box) => box.id === "hm3").statement).toBe(NOT_AVAILABLE);
    });

    it("says nothing of a type the system does not map", () => {
        // No row, no document, no box — asked of the predicate directly, since
        // the box set never offers one to answer for.
        const hm3 = KNOWN_DOCUMENT_SUBTYPE_MAPS.find(
            (map: { system: string }) => map.system === "hm3",
        );
        expect(compilesSystemDocument(affiliation, hm3, oneSystem)).toBe(false);
    });

    it("compiles nothing where the note routes nowhere", () => {
        const noItemPack = createPackRouter([{ name: "journals", type: "JournalEntry" }]);
        const sohl = KNOWN_DOCUMENT_SUBTYPE_MAPS.find(
            (map: { system: string }) => map.system === "sohl",
        );
        expect(compilesSystemDocument(affiliation, sohl, noItemPack)).toBe(false);
    });
});

describe("a fact is on exactly one surface", () => {
    const maps = KNOWN_DOCUMENT_SUBTYPE_MAPS;
    const gearTypes = ["weapongear", "armorgear", "miscgear", "containergear", "projectilegear"];

    /** Every label a note's boxes carry, box id → labels. */
    function labelsOf(fm: Record<string, unknown>): Record<string, string[]> {
        const out: Record<string, string[]> = {};
        for (const box of noteInfoboxes(fm)) {
            out[box.id] = (box.sections ?? []).flatMap((section: { rows?: { label: string }[] }) =>
                (section.rows ?? []).map((row) => row.label),
            );
        }
        return out;
    }

    it("puts a gear note's weight, price and durability on a box wherever it is authored", () => {
        for (const type of gearTypes) {
            const atDestination = labelsOf({
                type,
                name: { full: "A Thing" },
                sohl: { system: { weightBase: 1.5, valueBase: 40, durabilityBase: 6 } },
            });
            expect(atDestination.sohl, type).toEqual(
                expect.arrayContaining(["Weight", "Price", "Durability"]),
            );
            expect(atDestination.note, type).not.toEqual(expect.arrayContaining(["Weight"]));

            const shared = labelsOf({
                type,
                name: { full: "A Thing" },
                data: { weight: 1.5, value: 40, durability: 6 },
                sohl: { system: {} },
            });
            expect(shared.note, type).toEqual(
                expect.arrayContaining(["Weight", "Price", "Durability"]),
            );
            expect(shared.sohl, type).not.toEqual(expect.arrayContaining(["Weight", "Price"]));
        }
    });

    it("skips a value the declaration would have supplied anyway, wherever it was written", () => {
        expect(isDeclaredDefault({ name: "improveFlag", default: false }, false)).toBe(true);
        expect(isDeclaredDefault({ name: "improveFlag", default: false }, true)).toBe(false);
        expect(isDeclaredDefault({ name: "parents", default: [] }, [])).toBe(true);
        expect(isDeclaredDefault({ name: "parents", default: [] }, ["x"])).toBe(false);
        // No declared default is nothing to be equal to.
        expect(isDeclaredDefault({ name: "material" }, "")).toBe(false);

        const written = labelsOf({
            type: "skill",
            name: { full: "Ritual" },
            sohl: { system: { improveFlag: false, combatCategory: "none", initSkillMult: 0 } },
        });
        expect(written.sohl).toEqual([]);
        expect(
            labelsOf({
                type: "skill",
                name: { full: "Melee" },
                sohl: { system: { combatCategory: "melee", initSkillMult: 2 } },
            }).sohl,
        ).toEqual(["Combat category", "Init multiplier"]);
    });
});

describe("armour's protection", () => {
    const note = {
        type: "armorgear",
        name: { full: "Buckram Knee Boots" },
        sohl: { system: { protectionBase: { blunt: 4, edged: 8, piercing: 5 } } },
    };

    it("reads the aspects where a note authors them", () => {
        const box = noteInfoboxes(note).find((entry) => entry.id === "sohl");
        const grid = box.sections.find((section: { id: string }) => section.id === "protection");
        expect(grid.cells).toEqual([
            { label: "Blunt", value: 4 },
            { label: "Edged", value: 8 },
            { label: "Piercing", value: 5 },
            // Armour that stops nothing fiery is a fact, not a gap.
            { label: "Fire", value: 0 },
        ]);
    });

    it("shows them there and nowhere else", () => {
        const box = noteInfoboxes(note).find((entry) => entry.id === "sohl");
        const rows = box.sections
            .filter((section: { id: string }) => section.id === "profile")
            .flatMap((section: { rows: { label: string }[] }) => section.rows);
        expect(rows).toEqual([]);
    });
});

describe("a weapon's strike modes", () => {
    /** The same two modes, in the two shapes the corpus writes. */
    const asList = [
        { shortcode: "crush", name: "Crush", attack: { modifier: 0 }, lengthBase: 5 },
        { shortcode: "pommel", name: "Pommel", attack: { modifier: -5 }, lengthBase: 5 },
    ];
    const asMapping = {
        crush: { name: "Crush", attack: { modifier: 0 }, lengthBase: 5 },
        pommel: { name: "Pommel", attack: { modifier: -5 }, lengthBase: 5 },
    };

    /** The Strike Modes section of a weapon authoring `declared`. */
    function section(declared: unknown) {
        const boxes = noteInfoboxes({
            type: "weapongear",
            name: { full: "A Weapon" },
            sohl: { system: { strikeModes: declared } },
        });
        const sohl = boxes.find((box) => box.id === "sohl");
        return sohl.sections.find((entry: { id: string }) => entry.id === "strikemodes");
    }

    it("reads both authored shapes the same way", () => {
        expect(section(asList)).toEqual(section(asMapping));
        expect(section(asList).groups.map((group: { label: string }) => group.label)).toEqual([
            "Crush",
            "Pommel",
        ]);
    });

    it("names a mode by its shortcode when a list states no name", () => {
        expect(strikeModes([{ shortcode: "swung" }])).toEqual([["swung", { shortcode: "swung" }]]);
        expect(strikeModes(undefined)).toEqual([]);
        expect(strikeModes("crush")).toEqual([]);
    });

    it("shows the modes there and nowhere else", () => {
        const boxes = noteInfoboxes({
            type: "weapongear",
            name: { full: "A Weapon" },
            sohl: { system: { strikeModes: asList } },
        });
        const sohl = boxes.find((box) => box.id === "sohl");
        const rows = sohl.sections
            .filter((entry: { id: string }) => entry.id === "profile")
            .flatMap((entry: { rows: { label: string }[] }) => entry.rows);
        expect(rows.map((row: { label: string }) => row.label)).not.toContain("Strike modes");
    });
});

describe("a system box is never an empty panel", () => {
    it("says which silence it is", () => {
        const boxes = noteInfoboxes({
            type: "miscgear",
            name: { full: "A Coin" },
            // A block the note carries, holding nothing but what the compiler
            // would have supplied anyway.
            sohl: { system: { weightBase: 0, valueBase: 0 } },
        });
        const sohl = boxes.find((box) => box.id === "sohl");
        expect(sohl.available).toBe(true);
        expect(sohl.sections).toEqual([]);
        expect(sohl.statement).toBe(NOTHING_BEYOND_PROFILE);
        expect(sohl.statement).not.toBe(NOT_AVAILABLE);

        const hm3 = boxes.find((box) => box.id === "hm3");
        expect(hm3.available).toBe(false);
        expect(hm3.statement).toBe(NOT_AVAILABLE);
    });

    it("draws the statement rather than a heading over nothing", () => {
        const boxes = noteInfoboxes({
            type: "miscgear",
            name: { full: "A Coin" },
            sohl: { system: { weightBase: 0 } },
        });
        expect(infoboxesToHtml(boxes)).toContain(
            `<p class="infobox-statement">${NOTHING_BEYOND_PROFILE}</p>`,
        );
        expect(infoboxesToTypst(boxes)).toContain(`#infobox-statement[${NOTHING_BEYOND_PROFILE}]`);
    });

    it("leaves no system box with neither sections nor a statement", () => {
        const bare = { type: "weapongear", name: { full: "A Weapon" }, sohl: {}, hm3: {} };
        for (const box of noteInfoboxes(bare)) {
            if (box.kind !== "system") continue;
            const holds = (box.sections ?? []).some((section: Record<string, unknown[]>) =>
                Object.values(INFOBOX_LAYOUTS).some(
                    (key) => Array.isArray(section[key]) && section[key].length,
                ),
            );
            expect(holds || Boolean(box.statement), `\`${box.id}\` draws nothing`).toBe(true);
        }
    });
});

describe("a system box's labels are a reader's words", () => {
    it("names no field the declaration does not declare", () => {
        // Compared on the key an author writes, which is how `overlayFor` looks
        // an entry up: a field whose shared source is a path into `data:` is
        // declared `data.weight` and authored as `weight:`, and the overlay says
        // what a reader is shown either way.
        const declared = new Set(
            Object.entries(NOTE_SCHEMAS).flatMap(([type, fields]) =>
                fields
                    .filter((field: { name?: string }) => field.name)
                    .flatMap((field: { name: string }) => [
                        authoredKey(field.name),
                        `${type}.${authoredKey(field.name)}`,
                    ]),
            ),
        );
        const stale = Object.keys(SOHL_FIELD_PRESENTATION).filter((name) => !declared.has(name));
        expect(stale).toEqual([]);
    });

    it("leaves no declaration's own key on a page", () => {
        const leaked: Record<string, string> = {};
        for (const [type, fields] of Object.entries(NOTE_SCHEMAS)) {
            for (const field of fields as { name?: string }[]) {
                if (!field.name) continue;
                // An overlay entry is somebody deciding what the row is called,
                // so it is trusted. What this catches is a field nobody has
                // decided about, humanised straight out of the declaration.
                const overlay = overlayFor(SOHL_FIELD_PRESENTATION, type, field.name);
                if (overlay.withheld || overlay.label) continue;
                const label = humanizeFieldName(field.name);
                if (COMPILER_WORDS.test(label)) leaked[`${type}.${field.name}`] = label;
            }
        }
        expect(leaked).toEqual({});
    });

    it("withholds nothing but machinery and a fact the box shows whole elsewhere", () => {
        for (const [name, overlay] of Object.entries(SOHL_FIELD_PRESENTATION)) {
            if (!overlay.withheld) continue;
            expect(overlay.withheld, `\`${name}\` withheld for a third reason`).toMatch(
                /machinery|shown whole|shown one per line|no summary shape/,
            );
        }
    });
});

describe("a measured quantity carries its unit", () => {
    const gearTypes = ["weapongear", "armorgear", "miscgear", "containergear", "projectilegear"];

    /** Every `label: value` a note's boxes carry, box id → rows. */
    function rowsOf(fm: Record<string, unknown>): Record<string, string[]> {
        const out: Record<string, string[]> = {};
        for (const box of noteInfoboxes(fm)) {
            out[box.id] = (box.sections ?? []).flatMap(
                (section: { rows?: { label: string; value: unknown }[] }) =>
                    (section.rows ?? []).map((row) => `${row.label}: ${row.value}`),
            );
        }
        return out;
    }

    it("puts it on the value, where the quantity is, and not on the label", () => {
        expect(applyUnit("number", 160, "d")).toEqual({ kind: "text", value: "160d" });
        expect(applyUnit("number", 1.1, " lbs")).toEqual({ kind: "text", value: "1.1 lbs" });
        // No unit declared leaves the row exactly as it was built.
        expect(applyUnit("number", 160, undefined)).toEqual({ kind: "number", value: 160 });
        // A link or a list is not a quantity, so nothing is appended to it.
        expect(applyUnit("links", [{ text: "x" }], " lbs")).toEqual({
            kind: "links",
            value: [{ text: "x" }],
        });
    });

    it("shows shared and SoHL prices in the setting's unit without a coin suffix", () => {
        for (const type of gearTypes) {
            expect(
                rowsOf({
                    type,
                    name: { full: "A Thing" },
                    sohl: { system: { weightBase: 1.1, valueBase: 160 } },
                }).sohl,
                type,
            ).toEqual(expect.arrayContaining(["Weight: 1.1 lbs", "Price: 160"]));

            expect(
                rowsOf({
                    type,
                    name: { full: "A Thing" },
                    data: { weight: 1.1, value: 160 },
                    sohl: { system: {} },
                }).note,
                type,
            ).toEqual(expect.arrayContaining(["Weight: 1.1 lbs", "Price: 160"]));
        }
    });

    it("shares gear presentation while giving HM3 its pence unit", () => {
        for (const [name, entry] of Object.entries(GEAR_UNITS)) {
            expect(SOHL_FIELD_PRESENTATION[name], name).toEqual(entry);
            expect(NOTE_FIELD_PRESENTATION[name], name).toEqual(entry);
        }
        expect(HM3_FIELD_PRESENTATION.weight).toEqual(GEAR_UNITS.weight);
        expect(HM3_FIELD_PRESENTATION.value).toEqual({ label: "Price", unit: "d" });
    });
});

describe("a sentinel is an absence, not a value", () => {
    it("reads the words a corpus writes for nothing", () => {
        for (const word of UNSET_VALUES) expect(isUnsetSentinel(word), word).toBe(true);
        expect(isUnsetSentinel("n/a")).toBe(true);
        expect(isUnsetSentinel("N/A")).toBe(true);
        expect(isUnsetSentinel("not applicable")).toBe(true);
        // A word that merely contains one is a value.
        expect(isUnsetSentinel("none of the above")).toBe(false);
        expect(isUnsetSentinel("Nonesuch")).toBe(false);
        expect(isUnsetSentinel(0)).toBe(false);
        expect(hasValue("na")).toBe(false);
        expect(hasValue(0)).toBe(true);
    });

    it("drops the row wherever the sentinel was written", () => {
        // Judged in `hasValue`, so one rule answers for both boxes rather than
        // each one growing its own list of words to ignore.
        const boxes = noteInfoboxes({
            type: "concoctiongear",
            name: { full: "Alkahest" },
            subType: "elixir",
            sohl: { system: { potency: "na", weightBase: 0.25 } },
        });
        const sohl = boxes.find((box) => box.id === "sohl");
        const labels = sohl.sections.flatMap((section: { rows?: { label: string }[] }) =>
            (section.rows ?? []).map((row) => row.label),
        );
        expect(labels).toContain("Weight");
        expect(labels).not.toContain("Potency");

        const trauma = noteInfoboxes({
            type: "trauma",
            name: { full: "Aquaphobia" },
            sohl: { system: { category: "none", healingRateBase: 1 } },
        }).find((box) => box.id === "sohl");
        const traumaLabels = trauma.sections.flatMap((section: { rows?: { label: string }[] }) =>
            (section.rows ?? []).map((row) => row.label),
        );
        expect(traumaLabels).toContain("Healing rate");
        expect(traumaLabels).not.toContain("Category");
    });

    it("reads a die of nought as no die rather than as a roll", () => {
        const modes = (declared: unknown) => {
            const sohl = noteInfoboxes({
                type: "weapongear",
                name: { full: "Net" },
                sohl: { system: { strikeModes: declared } },
            }).find((box) => box.id === "sohl");
            return sohl.sections.find((entry: { id: string }) => entry.id === "strikemodes");
        };

        // A net envelops and does no damage: no die, no modifier, and an aspect
        // on its own is not an impact.
        const nothing = modes([
            {
                shortcode: "envelop",
                name: "Envelop",
                impactBase: { numDice: 1, die: 0, modifier: 0, aspect: "blunt" },
                lengthBase: 5,
            },
        ]);
        expect(nothing.groups[0].entries[1]).toEqual({ text: `Impact ${UNSTATED}` });

        // A flat modifier with no die is still an impact.
        const flat = modes([
            {
                shortcode: "shove",
                name: "Shove",
                impactBase: { numDice: 1, die: 0, modifier: 3, aspect: "blunt" },
            },
        ]);
        expect(flat.groups[0].entries[1]).toEqual({ text: "Impact +3 blunt" });
    });
});

describe("decodeItem — what one `sohl.items` entry names", () => {
    it("shows model-addressed skills and equipment in a being's infobox", () => {
        const sections = beingSections(
            {
                type: "being",
                sohl: {
                    items: [
                        {
                            model: "demo-sohl-skill-melee",
                            system: { masteryLevelBase: 75 },
                        },
                        { model: "demo-sohl-weapongear-dagger" },
                    ],
                },
            },
            {
                block: "sohl",
                resolve: (ref: { type: string }) => ({
                    name: ref.type === "skill" ? "Melee" : "Dagger",
                }),
            },
        );
        expect(sections.find((section: { id: string }) => section.id === "skills")).toMatchObject({
            groups: [{ entries: [{ text: "Melee 75" }] }],
        });
        expect(
            sections.find((section: { id: string }) => section.id === "equipment"),
        ).toBeUndefined();
    });

    it("shows the being's data.items as its inventory, and no system-only entry", () => {
        const sections = beingSections(
            {
                type: "being",
                data: {
                    items: [
                        { key: "dagger", model: "demo-note-weapongear-dagger" },
                        { key: "rope", model: "demo-note-miscgear-rope", data: { quantity: 2 } },
                        { key: "apron", name: "Leather apron", type: "miscgear", hm3: {} },
                    ],
                },
                sohl: { items: [{ model: "demo-sohl-weapongear-sword" }] },
            },
            {
                block: "sohl",
                resolve: (ref: { shortcode?: string }) =>
                    ref.shortcode === "dagger" ? { name: "Dagger" }
                    : ref.shortcode === "rope" ? { name: "Rope" }
                    : ref.shortcode === "sword" ? { name: "Sword" }
                    : undefined,
            },
        );
        expect(sections.find((section: { id: string }) => section.id === "equipment")).toEqual({
            id: "equipment",
            label: "Equipment",
            layout: "runin",
            groups: [
                { label: "Weapons", entries: [expect.objectContaining({ text: "Dagger" })] },
                {
                    label: "Misc",
                    entries: [
                        expect.objectContaining({ text: "Rope (2)" }),
                        expect.objectContaining({ text: "Leather apron" }),
                    ],
                },
            ],
        });
    });

    it("prefers the explicit `type` and `shortcode` over `model`", () => {
        expect(
            decodeItem({
                type: "skill",
                shortcode: "clmb",
                model: "weapongear-dgr",
                name: "Climbing",
            }),
        ).toMatchObject({ type: "skill", shortcode: "clmb" });
    });

    it("reads `model` written as `type-shortcode`, within this package", () => {
        expect(decodeItem({ model: "weapongear-dgr" })).toMatchObject({
            type: "weapongear",
            shortcode: "dgr",
        });
    });

    it("reads `model` written fully qualified, naming another package", () => {
        // The package and system are not part of what this decode answers — a
        // runtime lookup among one actor's embedded items resolves by
        // `(type, shortcode)` alone, where packages do not exist.
        expect(decodeItem({ model: "kethira-sohl-weapongear-dgr" })).toMatchObject({
            type: "weapongear",
            shortcode: "dgr",
        });
    });

    it("names nothing for a `model` naming no known content type", () => {
        expect(decodeItem({ model: "nosuchtype-dgr" })).toBeUndefined();
    });

    it("names nothing for a `model` that is not an address", () => {
        expect(decodeItem({ model: "Shove" })).toBeUndefined();
    });

    it("names nothing for an entry with neither an explicit type nor a `model`", () => {
        expect(decodeItem({ shortcode: "dgr" })).toBeUndefined();
    });
});

describe("a site page carries nothing derived from data.events", () => {
    it("writes a being's resolved dates and no event's", async () => {
        const { sitePageDecorator } = await import("../engine/site-build.mjs");
        const decorate = sitePageDecorator(
            { packs: [] } as any,
            {
                dateContext: { daysPerYear: 365, present: "707.1" },
                contentPackage: "demo",
            } as any,
        );
        const lore: any = {};
        decorate(lore, {
            fm: {
                type: "lore",
                shortcode: "day",
                name: { full: "Founders' Day" },
                data: { events: [{ when: "412.1", recurs: { every: 10 }, summary: "Kept." }] },
            },
        });
        expect(lore).not.toHaveProperty("resolvedDates");
        const being: any = {};
        decorate(being, {
            fm: {
                type: "being",
                shortcode: "aran",
                name: { full: "Aran" },
                data: { born: "680.1" },
            },
        });
        expect(being.resolvedDates).toHaveProperty("born");
    });
});
