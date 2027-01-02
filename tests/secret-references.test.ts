/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import YAML from "yaml";
import {
    isSpoilerReference,
    hasPrivateMarker,
    hasSpoilerMarker,
    referenceValue,
} from "../engine/secret-references.mjs";
import * as spoilerReferences from "../engine/spoiler-references.mjs";

import { decodeNoteAddresses, encodeAddresses } from "../engine/note-addresses.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { projectPopulationFrontmatter } from "../engine/population-values.mjs";
import {
    checkGovernment,
    holdingsNode,
    holdingsPages,
    inheritDistrictGovernments,
} from "../engine/holdings.mjs";
import { reduceAddressFields } from "../engine/address-fields.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { readField } from "../engine/field-spec.mjs";

it("keeps the legacy reference helper names as aliases", () => {
    expect(hasSpoilerMarker).toBe(hasPrivateMarker);
    expect(spoilerReferences.isSpoilerReference).toBe(isSpoilerReference);
    expect(spoilerReferences.hasSpoilerMarker).toBe(hasPrivateMarker);
    expect(isSpoilerReference({ ref: "place-hold", spoiler: true })).toBe(true);
    expect(isSpoilerReference({ ref: "place-hold", secret: true })).toBe(true);
    expect(isSpoilerReference({ ref: "place-hold", spoiler: true, extra: 1 })).toBe(false);
});

const context = { package: "world", system: "note", types: new Set(Object.keys(NOTE_VOCABULARY)) };
const subjects = [
    { type: "place", subType: "site", key: "government", ref: "affiliation-council" },
    { type: "affiliation", subType: "guild", key: "seat", ref: "place-village" },
];
function source(subject: (typeof subjects)[number], value: unknown) {
    const fm = {
        type: subject.type,
        subType: subject.subType,
        shortcode: "subject",
        name: { full: "Subject" },
        data: { [subject.key]: value },
    };
    const raw = `---\n${YAML.stringify(fm)}---\n`;
    return { fm, raw, file: "/notes/Subject.md" };
}
function findings(subject: (typeof subjects)[number], value: unknown, resolves = true) {
    const note = source(subject, value);
    return lintNote(note, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        index: {
            contentPackage: "world",
            types: context.types,
            notes: [],
            addressHit: () => (resolves ? {} : undefined),
        },
    }).filter((entry: any) => entry.message.includes(`data.${subject.key}`));
}

describe.each(subjects)("$type.$key secret reference", (subject) => {
    it("decodes the inner Address without changing the secrecy marker", () => {
        const fm = source(subject, { ref: subject.ref, secret: true }).fm;
        decodeNoteAddresses(fm, context);
        expect(isSpoilerReference(fm.data[subject.key])).toBe(true);
        expect(encodeAddresses(referenceValue(fm.data[subject.key]))).toBe(
            `world-note-${subject.ref}`,
        );
        expect(encodeAddresses(fm).data[subject.key]).toEqual({
            ref: `world-note-${subject.ref}`,
            spoiler: true,
        });
        expect(findings(subject, { ref: subject.ref, secret: true })).toEqual([]);
    });
    it("keeps ordinary Address and null values distinct from omission", () => {
        expect(findings(subject, subject.ref)).toEqual([]);
        expect(findings(subject, null)).toEqual([]);
        for (const value of [subject.ref, null]) {
            const fm = source(subject, value).fm;
            decodeNoteAddresses(fm, context);
            expect(referenceValue(fm.data[subject.key])).toBe(fm.data[subject.key]);
            expect(projectPopulationFrontmatter(fm).data).toHaveProperty(
                subject.key,
                fm.data[subject.key],
            );
        }
        const absent: any = { type: subject.type, data: {} };
        decodeNoteAddresses(absent, context);
        expect(absent.data).not.toHaveProperty(subject.key);
    });
    it.each(
        [
            {},
            { ref: "place-village" },
            { secret: true },
            { ref: null, secret: true },
            { ref: 7, secret: true },
            { ref: { shortcode: "village" }, secret: true },
            [],
            ["place-village"],
            { ref: "", secret: true },
            { ref: "   ", secret: true },
            { ref: "place-village", secret: false },
            { ref: "place-village", secret: "true" },
            { ref: "place-village", secret: true, extra: 1 },
        ].map((value) => [value]),
    )("refuses a malformed wrapper %j", (value) => {
        expect(findings(subject, value).length).toBeGreaterThan(0);
        expect(() => decodeNoteAddresses(source(subject, value).fm, context)).toThrow();
    });
    it.each([
        ["spoiler", { ref: subject.ref, spoiler: false }],
        ["extra", { ref: subject.ref, secret: true, extra: 1 }],
    ])("locates an invalid %s key", (key, value) => {
        const note = source(subject, value);
        const result = findings(subject, value);
        expect(
            result.some(
                (entry: any) =>
                    entry.line ===
                        note.raw.split("\n").findIndex((line) => line.includes(`${key}:`)) + 1 &&
                    entry.column > 0,
            ),
        ).toBe(true);
    });
    it("locates an unresolved target at the nested reference", () => {
        const note = source(subject, { ref: subject.ref, secret: true });
        const result = findings(subject, { ref: subject.ref, secret: true }, false);
        const hit = result.find((entry: any) => entry.message.includes("does not resolve"));
        expect(hit).toMatchObject({
            file: note.file,
            severity: "warning",
            line: note.raw.split("\n").findIndex((line) => line.includes("ref:")) + 1,
        });
        expect(hit?.column).toBeGreaterThan(0);
        expect(hit?.message).toContain(`data.${subject.key}.ref`);
    });
    it("rejects the wrong target type and locates the decoder failure", () => {
        const wrong = { ref: "being-person", secret: true };
        expect(
            findings(subject, wrong).some((entry: any) => entry.message.includes("not being")),
        ).toBe(true);
        try {
            decodeNoteAddresses(source(subject, wrong).fm, context);
            expect.unreachable("a being cannot be the government or seat");
        } catch (error: any) {
            expect(error.keyPath).toEqual(["data", subject.key, "ref"]);
        }
    });
    it("retains source facts and prevents a public projection from recovering the edge", () => {
        const fm = source(subject, { ref: subject.ref, secret: true }).fm;
        decodeNoteAddresses(fm, context);
        const complete = projectPopulationFrontmatter(fm, "all");
        expect(complete.data[subject.key]).toEqual(fm.data[subject.key]);
        expect(projectPopulationFrontmatter(complete).data).not.toHaveProperty(subject.key);
        expect(
            projectPopulationFrontmatter(projectPopulationFrontmatter(fm)).data,
        ).not.toHaveProperty(subject.key);
        expect(isSpoilerReference(fm.data[subject.key])).toBe(true);
    });
});

it("keeps secret wrappers out of other Address fields", () => {
    expect(() =>
        decodeNoteAddresses(
            { type: "place", data: { culture: { ref: "lore-culture", secret: true } } },
            context,
        ),
    ).toThrow();
});

it("preserves a secret government through district inheritance and actual holdings", () => {
    const records: any[] = [
        {
            package: "world",
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "Council" },
        },
        {
            package: "world",
            type: "place",
            subType: "region",
            shortcode: "region",
            name: { full: "Region" },
            data: { government: { ref: "affiliation-council", secret: true } },
        },
        {
            package: "world",
            type: "place",
            subType: "district",
            shortcode: "district",
            name: { full: "District" },
            data: { parents: ["place-region"], population: { actual: 20 } },
        },
    ].map((fm) => decodeNoteAddresses(fm, context));
    inheritDistrictGovernments(records);
    expect(records[2].data.government).toEqual(records[1].data.government);
    expect(isSpoilerReference(records[2].data.government)).toBe(true);
    expect(checkGovernment({ fm: records[2] })).toEqual([]);
    const nodes = (sourceRecords: any[]) =>
        sourceRecords.map((fm) =>
            holdingsNode(fm, { title: fm.name.full, url: `/${fm.shortcode}/`, package: "world" }),
        );
    expect(holdingsPages(nodes(records)).get("/district/")?.governed_by?.[0].title).toBe("Council");
    expect(
        holdingsPages(nodes(records.map((fm) => projectPopulationFrontmatter(fm)))).get(
            "/district/",
        )?.governed_by,
    ).toBeUndefined();
});

it("reduces a private affiliation seat to its actual native shortcode", () => {
    const field = ITEM_FIELDS.affiliation.find((entry: any) => entry.name === "data.seat")!;
    const fm: any = decodeNoteAddresses(
        { type: "affiliation", data: { seat: { ref: "place-village", secret: true } } },
        context,
    );
    const emitted: any = { seat: readField(field, fm) };
    expect(reduceAddressFields(emitted, [field], context)).toEqual([]);
    expect(emitted.seat).toBe("village");
    expect(isSpoilerReference(fm.data.seat)).toBe(true);
});

it("decodes secret list references at a declared system address position", async () => {
    const { decodeNoteAddresses } = await import("../engine/note-addresses.mjs");
    const context = {
        package: "demo",
        types: new Set(["being", "skill"]),
        systemBlocks: {
            sohl: {
                fields: {
                    being: [
                        {
                            name: "skills",
                            to: "skills",
                            address: {
                                type: "skill",
                                accepts: ["skill"],
                                holds: "items",
                                secretReference: true,
                            },
                        },
                    ],
                },
            },
        },
    };
    const fm = {
        type: "being",
        sohl: { system: { skills: ["skill-public", { ref: "skill-hidden", secret: true }] } },
    };
    const decoded = decodeNoteAddresses(fm, context);
    expect(decoded.sohl.system.skills[0]).toMatchObject({
        package: "demo",
        type: "skill",
        shortcode: "public",
    });
    expect(decoded.sohl.system.skills[1]).toMatchObject({
        spoiler: true,
        ref: { package: "demo", type: "skill", shortcode: "hidden" },
    });
    expect(() =>
        decodeNoteAddresses(
            {
                type: "being",
                sohl: { system: { skills: [{ ref: "skill-hidden", secret: false }] } },
            },
            context,
        ),
    ).toThrow(/must be true/);
});

it("locates unresolved secret system list references at their ref", async () => {
    const { systemAddressFindings } = await import("../engine/frontmatter-lint.mjs");
    const systems = {
        sohl: {
            fields: {
                being: [
                    {
                        name: "skills",
                        to: "skills",
                        address: {
                            type: "skill",
                            accepts: ["skill"],
                            holds: "items",
                            secretReference: true,
                        },
                    },
                ],
            },
        },
    };
    const note = {
        file: "hero.md",
        raw: "---\nsohl:\n  system:\n    skills:\n      - ref: skill-missing\n        secret: true\n---\n",
        fm: {
            type: "being",
            sohl: { system: { skills: [{ ref: "skill-missing", secret: true }] } },
        },
    };
    const index = {
        contentPackage: "demo",
        types: new Set(["skill", "being"]),
        addressHit: () => false,
    };
    const findings = systemAddressFindings(note, { index, systems });
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
        file: "hero.md",
        line: 5,
        message: expect.stringContaining("sohl-skill-missing"),
    });
});

it("applies the private-reference target restriction without narrowing ordinary entries", async () => {
    const { decodeNoteAddresses } = await import("../engine/note-addresses.mjs");
    const context = {
        package: "demo",
        types: new Set(["being", "skill", "weapongear"]),
        systemBlocks: {
            sohl: {
                fields: {
                    being: [
                        {
                            name: "choices",
                            to: "choices",
                            address: {
                                type: "skill",
                                accepts: ["skill", "weapongear"],
                                holds: "items",
                                secretReference: true,
                                secretAccepts: ["skill"],
                            },
                        },
                    ],
                },
            },
        },
    };
    const fm = {
        type: "being",
        sohl: { system: { choices: ["weapongear-sword", { ref: "skill-hidden", secret: true }] } },
    };
    expect(() => decodeNoteAddresses(fm, context)).not.toThrow();
    expect(() =>
        decodeNoteAddresses(
            {
                type: "being",
                sohl: { system: { choices: [{ ref: "weapongear-sword", secret: true }] } },
            },
            context,
        ),
    ).toThrow(/must name a skill Address/);
});

it("checks declared private home targets at their nested source value", async () => {
    const { SPOILER_REFERENCE_FIELDS } = await import("../engine/spoiler-reference-terms.mjs");
    const home = {
        name: "homes",
        kind: "list",
        shape: "list of Addresses",
        entryKind: "address",
        ref: "place",
        accepts: ["place"],
        secretReference: true,
        entries: {
            kind: "address",
            shape: "an Address",
            secretReference: true,
            fields: SPOILER_REFERENCE_FIELDS,
        },
    };
    const vocabulary = {
        ...NOTE_VOCABULARY,
        being: {
            ...NOTE_VOCABULARY.being,
            data: NOTE_VOCABULARY.being.data.map((field) =>
                field.name === "homes" ? home : field,
            ),
        },
    };
    const note = {
        file: "hero.md",
        raw: "---\ntype: being\ndata:\n  homes:\n    - ref: place-missing\n      secret: true\n---\n",
        fm: { type: "being", data: { homes: [{ ref: "place-missing", secret: true }] } },
    };
    const result = lintNote(note, {
        schemas: NOTE_SCHEMAS,
        vocabulary,
        index: {
            contentPackage: "world",
            types: context.types,
            notes: [],
            addressHit: () => undefined,
        },
    });
    expect(result).toContainEqual(
        expect.objectContaining({ line: 5, message: expect.stringContaining("does not resolve") }),
    );
    const wrong = {
        ...note,
        fm: { type: "being", data: { homes: [{ ref: "affiliation-guild", secret: true }] } },
    };
    expect(
        lintNote(wrong, {
            schemas: NOTE_SCHEMAS,
            vocabulary,
            index: {
                contentPackage: "world",
                types: context.types,
                notes: [],
                addressHit: () => ({}),
            },
        }).some((finding) => finding.message.includes("accepts place")),
    ).toBe(true);
});
