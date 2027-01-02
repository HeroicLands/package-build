/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import { decodeNoteAddresses, encodeAddresses } from "../engine/note-addresses.mjs";
import { projectPopulationFrontmatter } from "../engine/population-values.mjs";
import { normalizeSpoilerFrontmatter } from "../engine/spoiler-aliases.mjs";
import { serializeContentIndex, publishedIndexRecords } from "../engine/content-index.mjs";
import { noteInfobox } from "../engine/infobox.mjs";
import { infoboxesToHtml } from "../engine/infobox-render.mjs";
import {
    privateRelationshipFacts,
    populationJournalMarkdown,
} from "../engine/population-journals.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";

const context = {
    package: "demo",
    system: "note",
    types: new Set(["being", "place", "affiliation", "skill"]),
    packages: new Set(["demo"]),
    systemBlocks: { sohl: { fields: { affiliation: ITEM_FIELDS.affiliation } } },
};

it("carries spoiler homes, settlement locations and skills through a consumer", () => {
    const hero = decodeNoteAddresses(
        {
            package: "demo",
            type: "being",
            shortcode: "hero",
            name: { full: "Hero" },
            data: { homes: ["place-public", { ref: "place-hiddenhome", secret: true }] },
            sohl: {
                items: [
                    {
                        model: { ref: "skill-hidden", secret: true },
                        system: { masteryLevelBase: 62 },
                    },
                ],
            },
        },
        context,
    );
    const polity = decodeNoteAddresses(
        {
            package: "demo",
            type: "affiliation",
            shortcode: "crown",
            subType: "polity",
            data: {
                settlements: [
                    {
                        settlement: "Hold",
                        location: { ref: "place-hiddenhold", secret: true },
                        population: { actual: 20 },
                    },
                ],
            },
            sohl: {
                system: { commonSkills: [{ ref: "skill-hidden", secret: true }, "skill-public"] },
            },
        },
        context,
    );
    expect(encodeAddresses(hero).data.homes[1]).toEqual({
        ref: "demo-note-place-hiddenhome",
        spoiler: true,
    });
    expect(encodeAddresses(polity).data.settlements[0].location).toEqual({
        ref: "demo-note-place-hiddenhold",
        spoiler: true,
    });
    expect(encodeAddresses(hero).sohl.items[0].model).toEqual({
        ref: "demo-sohl-skill-hidden",
        spoiler: true,
    });
    expect(encodeAddresses(polity).sohl.system.commonSkills[0]).toEqual({
        ref: "demo-sohl-skill-hidden",
        spoiler: true,
    });
    const publicRecords = publishedIndexRecords([hero, polity], "demo");
    const index = serializeContentIndex(publicRecords);
    for (const secret of ["hiddenhome", "hiddenhold", "skill-hidden", "62"])
        expect(index).not.toContain(secret);
    expect(index).toContain("skill-public");
    const publicBox = infoboxesToHtml([
        noteInfobox(projectPopulationFrontmatter(hero), {
            contentPackage: "demo",
            resolve: (ref) => ({ name: String(ref), url: `/notes/${ref}` }),
        }),
    ]);
    expect(publicBox).not.toContain("hiddenhome");
    const facts = [...privateRelationshipFacts(hero), ...privateRelationshipFacts(polity)];
    const privateText = populationJournalMarkdown({
        name: "Private facts",
        facts: [],
        relationships: facts,
    });
    for (const expected of ["hiddenhome", "hiddenhold", "skill-hidden", "mastery 62"])
        expect(privateText).toContain(expected);
});

it("refuses malformed and wrong-type spoiler models without narrowing ordinary models", () => {
    const being = (model: unknown) => ({ type: "being", sohl: { items: [{ model }] } });
    expect(() =>
        decodeNoteAddresses(being({ ref: "skill-hidden", secret: false }), context),
    ).toThrow(/must be true/);
    expect(() =>
        decodeNoteAddresses(being({ ref: "place-hidden", secret: true }), context),
    ).toThrow(/must name a skill Address/);
    expect(() =>
        decodeNoteAddresses(being({ ref: "skill-hidden", secret: true, extra: true }), context),
    ).toThrow(/key of a spoiler reference; use ref and spoiler/);
    expect(() => decodeNoteAddresses(being("place-public"), context)).not.toThrow();
});

it("names the flag key the author wrote when the flag is not true", () => {
    const being = (model: unknown) =>
        normalizeSpoilerFrontmatter({ type: "being", sohl: { items: [{ model }] } });
    expect(() =>
        decodeNoteAddresses(being({ ref: "skill-hidden", spoiler: false }), context),
    ).toThrow(/`sohl\.items\.0\.model\.spoiler` must be true/);
    expect(() =>
        decodeNoteAddresses(being({ ref: "skill-hidden", secret: false }), context),
    ).toThrow(/`sohl\.items\.0\.model\.secret` must be true/);
    expect(() => decodeNoteAddresses(being({ ref: "skill-hidden" }), context)).toThrow(
        /`sohl\.items\.0\.model\.spoiler` must be true/,
    );
});

it("checks spoiler home and settlement wrapper shapes", async () => {
    const { lintNote } = await import("../engine/frontmatter-lint.mjs");
    const { NOTE_VOCABULARY } = await import("../engine/note-vocabulary.mjs");
    const { NOTE_SCHEMAS } = await import("../sohl/note-schemas.mjs");
    const options = { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY };
    const hero = {
        file: "hero.md",
        raw: "---\ntype: being\ndata:\n  homes:\n    - ref: place-hidden\n      secret: false\n---\n",
        fm: { type: "being", data: { homes: [{ ref: "place-hidden", secret: false }] } },
    };
    expect(lintNote(hero, options).some((finding) => finding.message.includes("secret"))).toBe(
        true,
    );
    const polity = {
        file: "crown.md",
        raw: "---\ntype: affiliation\ndata:\n  settlements:\n    - settlement: Hold\n      location: {ref: place-hidden, secret: false}\n---\n",
        fm: {
            type: "affiliation",
            data: {
                settlements: [
                    { settlement: "Hold", location: { ref: "place-hidden", secret: false } },
                ],
            },
        },
    };
    expect(lintNote(polity, options).some((finding) => finding.message.includes("secret"))).toBe(
        true,
    );
});

it("emits a spoiler common skill's native UUID for the full audience", async () => {
    const { reduceAddressFields } = await import("../engine/address-fields.mjs");
    const field = ITEM_FIELDS.affiliation.find((entry) => entry.name === "commonSkills");
    const source = decodeNoteAddresses(
        {
            type: "affiliation",
            sohl: { system: { commonSkills: [{ ref: "skill-hidden", secret: true }] } },
        },
        context,
    );
    const full = projectPopulationFrontmatter(source, "all");
    const emitted = { commonSkills: field.read(full.sohl.system.commonSkills) };
    const uuid = "Compendium.demo.skills.Item.abcdefghijklmnop";
    const findings = reduceAddressFields(emitted, [field], {
        package: "demo",
        types: context.types,
        packages: context.packages,
        referenceTargets: new Map([["demo-sohl-skill-hidden", { uuid }]]),
    });
    expect(findings).toEqual([]);
    expect(emitted.commonSkills).toEqual([uuid]);
    expect(projectPopulationFrontmatter(source).sohl.system.commonSkills).toEqual([]);
});

it("reads spoiler references from a consumer content tree before publication", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { collectContentIndex } = await import("../engine/content-index.mjs");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "private-reference-consumer-"));
    try {
        fs.writeFileSync(
            path.join(dir, "hero.md"),
            `---\ntype: being\nshortcode: hero\nname: {full: Hero}\ndata:\n  homes:\n    - {ref: place-hiddenhome, secret: true}\nsohl:\n  items:\n    - model: {ref: skill-hidden, secret: true}\n      system: {masteryLevelBase: 62}\n---\nA hero.\n`,
        );
        fs.writeFileSync(
            path.join(dir, "crown.md"),
            `---\ntype: affiliation\nsubType: polity\nshortcode: crown\nname: {full: Crown}\ndata:\n  settlements:\n    - settlement: Hold\n      location: {ref: place-hiddenhold, secret: true}\n      population: {actual: 20}\nsohl:\n  system:\n    commonSkills:\n      - {ref: skill-hidden, secret: true}\n---\nA crown.\n`,
        );
        const records = collectContentIndex(dir, {
            contentPackage: "demo",
            skipDirectories: [],
            addressContext: context,
        });
        const publicIndex = serializeContentIndex(publishedIndexRecords(records, "demo"));
        for (const secret of ["hiddenhome", "hiddenhold", "skill-hidden", "62"])
            expect(publicIndex).not.toContain(secret);
        const full = records.map((record) => privateRelationshipFacts(record)).flat();
        expect(full.map((fact) => fact.address).join(" ")).toContain("hiddenhome");
        expect(full.map((fact) => fact.address).join(" ")).toContain("hiddenhold");
        expect(full.map((fact) => fact.address).join(" ")).toContain("skill-hidden");
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

it("decodes nested system references on a spoiler skill model", () => {
    const skillField = {
        name: "specialty",
        to: "specialty",
        address: { type: "skill", accepts: ["skill"] },
    };
    const extended = { ...context, systemBlocks: { sohl: { fields: { skill: [skillField] } } } };
    const being = {
        type: "being",
        sohl: {
            items: [
                {
                    model: { ref: "skill-hidden", secret: true },
                    system: { specialty: "skill-detail" },
                },
            ],
        },
    };
    const decoded = decodeNoteAddresses(being, extended);
    expect(encodeAddresses(decoded).sohl.items[0].system.specialty).toBe("demo-sohl-skill-detail");
});

it("rejects singular spoiler values at list positions and accepts skill shortcodes", () => {
    const hero = { type: "being", data: { homes: { ref: "place-hidden", secret: true } } };
    expect(() => decodeNoteAddresses(hero, context)).toThrow(/must be a list/);
    const crown = {
        type: "affiliation",
        sohl: { system: { commonSkills: { ref: "skill-hidden", secret: true } } },
    };
    expect(() => decodeNoteAddresses(crown, context)).toThrow(/must be a list/);
    for (const written of ["hidden", "skill-hidden", "demo-sohl-skill-hidden"]) {
        const note = {
            type: "being",
            sohl: { items: [{ model: { ref: written, secret: true } }] },
        };
        expect(encodeAddresses(decodeNoteAddresses(note, context)).sohl.items[0].model.ref).toBe(
            "demo-sohl-skill-hidden",
        );
    }
});

it("fails closed on malformed spoiler fields in spoiler-free projection", () => {
    const fm = {
        type: "being",
        data: {
            homes: { ref: "place-hidden", secret: true },
            settlements: { location: { ref: "place-hidden", secret: true } },
            items: { model: { ref: "skill-hidden", secret: true } },
        },
        sohl: {
            items: { model: { ref: "skill-hidden", secret: true } },
            system: { commonSkills: { ref: "skill-hidden", secret: true } },
        },
    };
    expect(JSON.stringify(projectPopulationFrontmatter(fm))).not.toContain("hidden");
    const malformed = {
        type: "being",
        data: {
            homes: [{ ref: "place-hidden", secret: true, extra: true }],
            settlements: [{ location: { ref: "place-hidden", secret: false } }],
        },
        sohl: {
            items: [{ model: { ref: "skill-hidden", secret: true, extra: true } }],
            system: { commonSkills: [{ ref: "skill-hidden", secret: false }] },
        },
    };
    expect(JSON.stringify(projectPopulationFrontmatter(malformed))).not.toContain("hidden");
    const missingFlag = {
        type: "being",
        data: { homes: [{ ref: "place-hidden" }] },
        sohl: { system: { commonSkills: [{ ref: "skill-hidden" }] } },
    };
    expect(JSON.stringify(projectPopulationFrontmatter(missingFlag))).not.toContain("hidden");
});

it("documents all supported spoiler reference forms in the authoring guide", async () => {
    const fs = await import("node:fs");
    const guide = fs.readFileSync(
        new URL("../docs/authoring/frontmatter.md", import.meta.url),
        "utf8",
    );
    for (const text of [
        "government: {ref: affiliation-council, spoiler: true}",
        "seat: {ref: place-vale, spoiler: true}",
        "homes: [{ref: place-vale, spoiler: true}]",
        "location: {ref: place-vale, spoiler: true}",
        "model: {ref: skill-language, spoiler: true}",
        "sohl.system.commonSkills",
    ])
        expect(guide).toContain(text);
    expect(guide).not.toContain("parents and homes, do not accept");
});
