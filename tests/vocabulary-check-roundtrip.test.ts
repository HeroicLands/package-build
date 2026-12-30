/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { decodeNoteAddresses } from "../engine/note-addresses.mjs";
import { isAddressTuple } from "../engine/address.mjs";
import { portraitFromData, resolvePortraitItems } from "../engine/portrait-prompt.mjs";
import { checkChargen, checkOccupations } from "../engine/chargen.mjs";

/**
 * Every `data.` field, across every note type, that declares both a `kind`
 * and a `check`.
 *
 * A `kind` normalises the authored value before anything else sees it — a
 * map keyed by Address becomes an `AddressEntries` wrapper, a single Address
 * becomes a parsed tuple — and a `check` runs after that normalisation, on
 * whatever shape it left behind. A check written against the authored shape
 * and a `kind` that rewrites the field are a standing trap: `socialTies` fell
 * into it, and nothing short of exercising the normalised form on every such
 * field answers whether anything else did too.
 *
 * Derived from {@link NOTE_VOCABULARY} rather than copied by hand, so a field
 * that starts declaring both tomorrow is a name this list grows on its own —
 * the fixture table below is what has to grow to meet it.
 */
function kindAndCheckFields() {
    const found: Array<{ type: string; name: string }> = [];
    for (const type of Object.keys(NOTE_VOCABULARY)) {
        for (const field of dataFields(type) ?? []) {
            if (field.kind && typeof field.check === "function") {
                found.push({ type, name: field.name });
            }
        }
    }
    return found;
}

/**
 * A fixture note for one type, carrying a documented, valid value for every
 * field this suite checks on it, decoded exactly as the note boundary decodes
 * every note before a lint sees it.
 *
 * One note per type rather than one per field: an author writes a `being` or
 * a `place` whole, and the fields that need an index to resolve against share
 * one small fetched corpus rather than each inventing its own.
 */
const HITS: Record<string, unknown> = {
    "thalorna-note-lore-cultureone": {
        type: "lore",
        subType: "culture",
        shortcode: "cultureone",
        data: {
            units: [
                { term: "sack", kind: "weight", metric: 50 },
                { term: "acre", kind: "area", metric: 0.4 },
                { term: "mu", kind: "area", metric: 0.5 },
                { term: "dan", kind: "weight", metric: 60 },
            ],
            occupations: [{ key: "porter", name: "Porter", description: "Carries goods." }],
        },
    },
    "thalorna-note-lore-calendarone": { subType: "calendar" },
    "thalorna-note-skill-languageone": { type: "skill", subType: "language" },
    "thalorna-note-skill-languagetwo": { type: "skill", subType: "language" },
    "thalorna-note-skill-semaronscrpt": { type: "skill", subType: "script" },
    "thalorna-note-being-ally": true,
    "thalorna-note-being-porter": { type: "being", subType: "npc" },
    "thalorna-note-weapongear-sword": { data: { kind: "weapon", name: "sword" } },
    "thalorna-note-place-korrath": { type: "place", borders: [{ to: "vylar", bearing: "S" }] },
    "thalorna-note-place-tolvern": {
        type: "place",
        routes: [{ to: "vylar", bearing: "S", mode: "land", days: 5 }],
    },
    "thalorna-note-lore-vylrncrncy": {
        type: "lore",
        data: {
            currency: [
                { name: "Ardin", par: 1, symbol: "α", textMarker: "a" },
                { name: "Bit", par: 0.125, symbol: "β", textMarker: "b" },
            ],
        },
    },
    "thalorna-note-affiliation-vrystwldtrbs": {
        fm: {
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Kinless", description: "Cast out of the tribes." },
                        { level: 1, title: "Tribesman", description: "Belongs to a tribe." },
                        { level: 5, title: "Elder", description: "Speaks in the moot." },
                    ],
                },
            },
        },
    },
};

const index = {
    contentPackage: "thalorna",
    types: new Set(Object.keys(NOTE_VOCABULARY)),
    packages: new Set(["thalorna"]),
    notes: [] as unknown[],
    addressHit: (address: string) => HITS[address] ?? false,
};

/**
 * The fields each fixture covers, kept beside the fixture that answers for it.
 * Keyed by type, or by `<type>:<subType>` where a field belongs to one subType
 * and the type's main fixture is another.
 */
const FIXTURES: Record<string, { fm: () => any; covers: string[] }> = {
    being: {
        covers: [
            "culture",
            "occupationNote",
            "affiliations",
            "socialTies",
            "born",
            "died",
            "height",
            "weight",
            "appearance.extra_features",
            "appearance.gill_slits",
            "portrait.prompt",
            "items",
        ],
        fm: () => ({
            type: "being",
            shortcode: "subject",
            data: {
                culture: "cultureone",
                occupationNote: "porter",
                calendar: "calendarone",
                affiliations: { vrystwldtrbs: { rank: 5 } },
                socialTies: { "being-ally": "patron" },
                born: "unknown",
                died: "unknown",
                height: "1.91m",
                weight: "85kg",
                appearance: {
                    complexion: ["weathered"],
                    gill_slits: 3,
                    extra_features: ["a burn scar on the left forearm"],
                },
                portrait: { prompt: "A weathered woman with braided dark hair." },
                items: [{ key: "blade", model: "weapongear-sword", system: { quantity: 1 } }],
            },
        }),
    },
    vehicle: {
        covers: ["items"],
        fm: () => ({
            type: "vehicle",
            shortcode: "subject",
            data: {
                items: [{ key: "blade", model: "weapongear-sword", system: { quantity: 1 } }],
            },
        }),
    },
    place: {
        covers: [
            "events",
            "purpose",
            "culture",
            "population",
            "market",
            "borders",
            "routes",
            "english",
            "location.lat",
            "location.long",
        ],
        fm: () => ({
            type: "place",
            subType: "settlement",
            shortcode: "vylar",
            tags: ["market"],
            data: {
                events: [
                    {
                        kind: "founding",
                        when: "412.1",
                        summary: "The town is founded.",
                        where: { locus: ["place-korrath"] },
                        who: [{ ref: "affiliation-vrystwldtrbs", role: "founder" }],
                    },
                ],
                calendar: "calendarone",
                purpose: "market",
                culture: "cultureone",
                population: { actual: 1200 },
                market: "local",
                english: { reading: "vy-LAIR-ee-un" },
                borders: [{ to: "korrath", bearing: "N" }],
                routes: [{ to: "tolvern", bearing: "N", mode: "land", days: 5 }],
                location: { lat: 10.5, long: -20.25 },
            },
        }),
    },
    "place:region": {
        covers: ["yield", "features"],
        fm: () => ({
            type: "place",
            subType: "region",
            shortcode: "vylarplain",
            data: {
                culture: "cultureone",
                features: [
                    { kind: "volcano", name: { en: "Shouleth" }, shortcode: "korrath" },
                    { kind: "salt-lake", name: { en: ["The Brine"] }, description: "A pan." },
                ],
                yield: [
                    { crop: "wheat", value: 12, unit: "dan", per: "mu" },
                    { crop: "grain", value: 4, unit: "sack", per: "acre", units: "cultureone" },
                ],
            },
        }),
    },
    affiliation: {
        covers: ["events", "governance.ranks", "governance.offices", "range", "culture"],
        fm: () => ({
            type: "affiliation",
            shortcode: "someaffiliation",
            data: {
                events: [
                    {
                        kind: "founding",
                        when: "412.1",
                        summary: "The town is founded.",
                        where: { locus: ["place-korrath"] },
                        who: [{ ref: "affiliation-vrystwldtrbs", role: "founder" }],
                    },
                ],
                governance: {
                    ranks: [
                        { level: 0, title: "Outcast", description: "Barred from the body." },
                        { level: 1, title: "Member", description: "An ordinary member." },
                    ],
                    offices: {
                        Steward: "Keeps the accounts.",
                        Chancellor: { description: "Keeps the seal.", holders: [] },
                    },
                },
                culture: "cultureone",
                range: ["place-korrath"],
            },
        }),
    },
    "affiliation:polity": {
        covers: ["english", "currency"],
        fm: () => ({
            type: "affiliation",
            subType: "polity",
            shortcode: "somepolity",
            data: {
                english: { reading: "vy-LAIR-ee-un" },
                currency: [{ address: "vylrncrncy", code: "VL", par: { Ardin: 0.9 } }],
            },
        }),
    },
    "lore:economy": {
        covers: ["currency"],
        fm: () => ({
            type: "lore",
            subType: "economy",
            shortcode: "vylrncrncy",
            data: {
                currency: [
                    { name: "Solden", par: 160, symbol: "$", textMarker: "s", comments: "Gold." },
                    { name: "Ardin", par: 1, symbol: "α", textMarker: "a" },
                ],
            },
        }),
    },
    lore: {
        covers: ["culture", "events"],
        fm: () => ({
            type: "lore",
            subType: "literature",
            shortcode: "foundingsaga",
            data: {
                culture: "cultureone",
                events: [
                    {
                        when: "412.1",
                        until: "612.1",
                        recurs: { every: 1 },
                        summary: "The saga is recited every year.",
                    },
                ],
            },
        }),
    },
    "lore:culture": {
        covers: [
            "appearanceProfile",
            "vehicleAppearanceProfile",
            "parents",
            "items",
            "householdSize",
            "english",
            "units",
            "stereotype",
        ],
        fm: () => ({
            type: "lore",
            subType: "culture",
            shortcode: "cultureone",
            data: {
                parents: [],
                stereotype: "Outsiders picture them as stubborn river traders.",
                householdSize: 4.5,
                units: [
                    { term: "sack", kind: "weight", metric: 50 },
                    { term: "mu", kind: "area", metric: 0.5, plural: "mus" },
                ],
                english: { reading: "NORD-mun" },
                items: [{ model: "miscgear-rope", chance: 40 }],
                vehicleAppearanceProfile: [
                    {
                        locomotion: "floating",
                        fields: {
                            form: { round_hull: 1 },
                            material: { wood: 1 },
                        },
                    },
                ],
                appearanceProfile: {
                    frame: { light: 1, medium: 2 },
                    eye_color: { brown: 1 },
                    hair_color: { black: 1 },
                    skin_color: { olive: 1 },
                    complexion: { clear: 1 },
                    height: {
                        female: { min: "1.5m", max: "1.7m" },
                        male: { min: "1.6m", max: "1.85m" },
                    },
                },
            },
        }),
    },
    "skill:language": {
        covers: ["names"],
        fm: () => ({
            type: "skill",
            subType: "language",
            shortcode: "languageone",
            data: {
                names: {
                    pattern: "{given} {clan}",
                    given: { female: ["Agosi"], male: ["Aguri"] },
                    clan: ["Zekar"],
                },
            },
        }),
    },
    "skill:daughter": {
        covers: ["family", "abbreviation", "core"],
        fm: () => ({
            type: "skill",
            subType: "language",
            shortcode: "daughterlng",
            data: { family: "languageone", abbreviation: "Dau.", core: true },
        }),
    },
    "skill:script": {
        covers: ["script"],
        fm: () => ({
            type: "skill",
            subType: "script",
            shortcode: "semaronscrpt",
            data: { script: { fonts: ["semaron-kuriale"], emphasis: "rubric" } },
        }),
    },
    "skill:emphasis": {
        covers: ["emphasis"],
        fm: () => ({
            type: "skill",
            subType: "language",
            shortcode: "vylarilng",
            data: { emphasis: "words" },
        }),
    },
    scenario: {
        covers: ["cultures"],
        fm: () => ({
            type: "scenario",
            subType: "adventure",
            shortcode: "journey",
            data: { cultures: ["cultureone"] },
        }),
    },
    doc: {
        covers: ["culture", "theme", "prologue", "topothesia"],
        fm: () => ({
            type: "doc",
            subType: "settingguide",
            shortcode: "someguide",
            data: {
                culture: "cultureone",
                theme: "A people who measure worth by the river.",
                prologue: {
                    type: "bargain",
                    synopsis: "Two traders settle a price at the ford.",
                    question: "Will the deal hold?",
                },
                topothesia: {
                    synopsis: "The town rises above the river mist.",
                    viewpoint: "arrival",
                    timeOfDay: "dawn",
                    vantage: "water",
                    primarySense: "smell",
                },
            },
        }),
    },
    "doc:concepts": {
        covers: ["concepts", "core"],
        fm: () => ({
            type: "doc",
            subType: "reference",
            shortcode: "coreconcepts",
            data: {
                concepts: [{ id: "see-verb", gloss: "to see", group: "senses" }],
                core: false,
            },
        }),
    },
    "doc:script": {
        covers: ["script"],
        fm: () => ({
            type: "doc",
            subType: "reference",
            shortcode: "encodingone",
            data: { script: "skill-semaronscrpt" },
        }),
    },
    "doc:sounds": {
        covers: ["sounds"],
        fm: () => ({
            type: "doc",
            subType: "reference",
            shortcode: "pronouncing",
            data: {
                sounds: {
                    letters: [
                        { letters: ["sh"], kind: "consonant", like: "ship", ipa: "ʃ" },
                        { letters: ["ui"], kind: "vowel pair", tongue: ["skill-languagetwo"] },
                    ],
                    marks: [{ mark: "acute", letters: ["á"], kind: "stress", limit: "one" }],
                },
            },
        }),
    },
    "doc:metres": {
        covers: ["metres"],
        fm: () => ({
            type: "doc",
            subType: "reference",
            shortcode: "metres",
            data: { metres: [{ name: "hexameter", beats: 6, kind: "accentual" }] },
        }),
    },
};

for (const type of Object.keys(NOTE_VOCABULARY).filter((one) =>
    (dataFields(one) ?? []).some((field: any) => field.name === "unique"),
)) {
    FIXTURES[`${type}:unique`] = {
        covers: ["unique"],
        fm: () => ({
            type,
            shortcode: "subject",
            data: { unique: true, lost: "place-ironfells#sack" },
        }),
    };
}

for (const type of Object.keys(NOTE_VOCABULARY)) {
    FIXTURES[`${type}:seeAlso`] = {
        covers: ["seeAlso"],
        fm: () => ({
            type,
            shortcode: "subject",
            data: {
                seeAlso: [
                    { address: "being-ally", gloss: "The patron" },
                    { address: "lore-cultureone" },
                ],
            },
        }),
    };
}

for (const type of Object.keys(NOTE_VOCABULARY)) {
    FIXTURES[`${type}:calendar`] = {
        covers: ["calendar"],
        fm: () => ({ type, shortcode: "subject", data: { calendar: "calendarone" } }),
    };
}

/** The fixture that covers one field of a type. */
function fixtureFor(type: string, name: string) {
    return Object.entries(FIXTURES).find(
        ([key, fixture]) => key.split(":")[0] === type && fixture.covers.includes(name),
    )?.[1];
}

/** A decoded note for one field of a type, built once per test from its fixture. */
function decodedNote(type: string, name: string) {
    const fixture = fixtureFor(type, name);
    if (!fixture) throw new Error(`${type}.${name} has no fixture`);
    const fm = decodeNoteAddresses(fixture.fm(), { package: "thalorna", system: "note" });
    if (type === "being" && name === "portrait.prompt") {
        fm.data.portraitSettings = { model: "flux-dev", seed: "sample", ageBand: "adult" };
        fm.data.portrait = {
            prompt: portraitFromData(fm.data, resolvePortraitItems(fm.data, index)).positive,
        };
    }
    return { fm, file: `${type}.md`, raw: "" };
}

describe("every field declaring both a kind and a check", () => {
    const fields = kindAndCheckFields();

    it("is covered by this suite's fixtures — the guard itself", () => {
        // Proves the list is read from the vocabulary rather than restated:
        // a field added to NOTE_VOCABULARY with both a `kind` and a `check`
        // and no matching fixture entry fails here, naming itself, rather
        // than silently going untested.
        expect(fields.length).toBeGreaterThan(0);
        for (const { type, name } of fields) {
            const covers = fixtureFor(type, name)?.covers ?? [];
            expect(covers, `${type}.${name} needs a fixture covering it`).toContain(name);
        }
        const coveredCount = Object.values(FIXTURES).reduce((n, f) => n + f.covers.length, 0);
        expect(coveredCount).toBe(fields.length);
    });

    it("checks the decoded occupation Address against its target subtype", () => {
        const note = decodedNote("being", "occupationNote");
        expect(isAddressTuple(note.fm.data.occupationNote)).toBe(true);
        const field = (dataFields("being") ?? []).find((f: any) => f.name === "occupationNote");
        const wrongTarget = {
            ...index,
            addressHit: () => ({ type: "being", subType: "character" }),
        };
        expect(field.check(note, { index: wrongTarget })).toHaveLength(1);
    });

    it("checks decoded scenario cultures against their target subtype", () => {
        const note = decodedNote("scenario", "cultures");
        expect(isAddressTuple(note.fm.data.cultures[0])).toBe(true);
        const field = (dataFields("scenario") ?? []).find((f: any) => f.name === "cultures");
        expect(field.check(note, { index })).toEqual([]);
        const wrongTarget = { ...index, addressHit: () => ({ type: "lore", subType: "calendar" }) };
        expect(field.check(note, { index: wrongTarget })).toHaveLength(1);
    });

    it("checks chargen nested links after decoding while preserving local keys", () => {
        const culture = decodeNoteAddresses(
            {
                type: "lore",
                subType: "culture",
                shortcode: "cultureone",
                data: {
                    occupations: [
                        {
                            key: "porter",
                            name: "Porter",
                            description: "Carries goods.",
                            occupationNote: "porter",
                            skills: ["languageone"],
                        },
                    ],
                },
            },
            { package: "thalorna", system: "note" },
        );
        expect(isAddressTuple(culture.data.occupations[0].occupationNote)).toBe(true);
        expect(isAddressTuple(culture.data.occupations[0].skills[0])).toBe(true);
        expect(checkOccupations({ fm: culture }, { index })).toEqual([]);
        const companion = decodeNoteAddresses(
            {
                type: "doc",
                subType: "chargen",
                shortcode: "creating",
                data: {
                    culture: "cultureone",
                    origins: [{ key: "border", place: "korrath" }],
                    tables: [
                        { key: "home", kind: "origin", rows: [{ ref: "border" }] },
                        { key: "work", kind: "occupation", rows: [{ ref: "porter" }] },
                    ],
                },
            },
            { package: "thalorna", system: "note" },
        );
        expect(isAddressTuple(companion.data.origins[0].place)).toBe(true);
        expect(companion.data.tables[0].rows[0].ref).toBe("border");
        expect(companion.data.tables[1].rows[0].ref).toBe("porter");
        expect(checkChargen({ fm: companion }, { index })).toEqual([]);
    });

    it("accepts its own documented form once the note boundary has decoded it", () => {
        for (const { type, name } of fields) {
            const note = decodedNote(type, name);
            const field = (dataFields(type) ?? []).find((f: any) => f.name === name);
            const findings = field.check(note, { index });
            expect(findings, `${type}.${name}`).toEqual([]);
        }
    });
});
