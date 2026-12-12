/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";

import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { ITEM_BUILDERS } from "../sohl/item-builders.mjs";
import { DEFAULT_ITEM_ART } from "../sohl/default-item-art.mjs";
import { documentSubtype } from "../engine/document-subtypes.mjs";
import { SOHL_DOCUMENT_SUBTYPES } from "../sohl/document-subtypes.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { renderItemFieldReference } from "../engine/field-reference.mjs";
import { readMatter } from "../engine/note-matter.mjs";
import { authoredFields } from "../engine/field-spec.mjs";
import { compareFields } from "../engine/schema-check.mjs";
import { NOTE_FIELD_PRESENTATION } from "../engine/infobox.mjs";
import { SOHL_FIELD_PRESENTATION } from "../sohl/infobox.mjs";
import {
    BEING_ARCHETYPES,
    BEING_LOOK_VOCABULARY,
    NOTE_VOCABULARY,
} from "../engine/note-vocabulary.mjs";
import { EXPRESSION_HELPERS } from "../engine/markdown-expressions.mjs";
import { PAGE_LIST_ATTRIBUTES } from "../engine/page-lists.mjs";
import { ASSET_RECORD_FIELDS } from "../engine/asset-index.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { decodeNoteAddresses, encodeAddresses } from "../engine/note-addresses.mjs";
import { reduceAddressFields } from "../engine/address-fields.mjs";
import { Items } from "../sohl/items.mjs";
import schema from "./fixtures/content-format/schema-sohl.json";

/** Build one type's `system` block from a bare `sohl:` block. */
const build = (type: string, sohl: object = {}, fm: object = {}) =>
    (ITEM_BUILDERS as any)[type].system({ sohl, ...fm });

describe("ITEM_FIELDS is the one list", () => {
    it("accounts for the SoHL schema fields this issue covers", () => {
        const { unemitted } = compareFields({
            builders: ITEM_FIELDS as never,
            artifact: schema as never,
            subtypeOf: (type: string) =>
                documentSubtype(SOHL_DOCUMENT_SUBTYPES as never, type, {}) ?? type,
        });
        for (const [type, field] of [
            ["affliction", "onsetMacroUuid"],
            ["affliction", "outcomeTraumas"],
            ["armorgear", "isWorn"],
            ["skill", "adoptParentMasteryLevel"],
            ["skill", "strikeMode"],
            ["trauma", "infectable"],
            ["trauma", "permanentImpairmentEligible"],
            ["trauma", "treatmentModifierBase"],
        ]) {
            expect(unemitted, `${type}.${field}`).not.toContainEqual(
                expect.objectContaining({ type, field }),
            );
        }
    });

    it("declares exactly the types the registry and the art map cover", () => {
        const declared = Object.keys(ITEM_FIELDS).sort();
        expect(Object.keys(ITEM_BUILDERS).sort()).toEqual(declared);
        // The art map is keyed by the *document* subtype, which is
        // no longer the note type for three of these — so the comparison runs
        // through SoHL's own map rather than assuming the two vocabularies
        // still spell everything the same.
        expect(Object.keys(DEFAULT_ITEM_ART).sort()).toEqual(
            declared
                .map((type) => documentSubtype(SOHL_DOCUMENT_SUBTYPES as never, type, {}) ?? type)
                .sort(),
        );
    });

    it("hands each registry entry the declaration that built it", () => {
        for (const [type, entry] of Object.entries(ITEM_BUILDERS as any)) {
            expect((entry as any).fields).toBe((ITEM_FIELDS as any)[type]);
            expect(typeof (entry as any).system).toBe("function");
            expect(typeof (entry as any).img).toBe("string");
        }
    });

    // A declaration nobody can read is worth no more than the function body it
    // replaced, so the documentable parts are mandatory rather than optional.
    it("gives every field a target, and every authored field a shape and a description", () => {
        for (const [type, fields] of Object.entries(ITEM_FIELDS as any)) {
            for (const field of fields as any[]) {
                expect(typeof field.to, `${type}.to`).toBe("string");
                expect(field.describe, `${type}.${field.to}`).toBeTruthy();
            }
            for (const field of authoredFields(fields as any)) {
                expect((field as any).shape, `${type}.${(field as any).name}`).toBeTruthy();
            }
        }
    });
});

// The descriptions, shapes and labels render into the generated reference
// pages and the infoboxes, which read in American English. A backticked span is
// a key or an identifier and keeps its own spelling, so it is not checked.
// `metre` alone is verse terminology, the name the `data.metres` field declares,
// and is not flagged; a metre or metres measuring a length — after a number,
// after "in" or "of", or beside feet, yards or inches — is.
describe("the rendered field and rule text uses American spelling", () => {
    const BRITISH_WORDS = new RegExp(
        "\\b(?:" +
            [
                "[a-z]*(?:colour|honour|humour|neighbour|favour|behaviour|armour|labour|flavour|rumour|vigour|harbour|odour|vapour|endeavour|rigour|parlour|savour|splendour|valour|clamour|candour|ardour|fervour|saviour|tumour|succour)[a-z]*",
                "[a-z]*(?:centre|theatre|litre|fibre|calibre|lustre|sabre|spectre|sombre|meagre|sceptre|mitre|manoeuvre|kilometre|centimetre|millimetre)(?:s|d)?",
                "centring",
                "analogues?",
                "(?:un)?(?:level|travel|cancel|label|model|fuel|signal|marshal|channel|counsel|dial|total|quarrel|tunnel|rival|equal|jewel|pencil|shovel|swivel|bevel|panel|parcel|grovel|revel|unravel)l(?:ed|ing|ers?)",
                "[a-z]*(?:anaesth|paediatr|haemo|haema|orthopaed|encyclopaed|oesoph|oestr|foet|diarrhoe|anaem|aetiolog|mediaev|palaeo)[a-z]*",
                "grey(?:s|ed|ing|ish|ness)?",
                "judgements?",
                "defences?",
                "offences?",
                "licences?",
                "programmes?",
                "ageing",
                "whilst",
                "amongst",
                "aluminium",
                "cheques?",
                "tyres?",
                "ploughs?",
                "storeys?",
                "draughts?",
                "sceptic(?:s|al|ism)?",
            ].join("|") +
            ")\\b",
        "gi",
    );

    // Every word with an -ise, -isation or -yse ending. Each is then reduced to
    // its -ise base and kept only when that base is American as well.
    const SUFFIXED = /\b[a-z]+(?:is(?:e|es|ed|ing)|isations?|ys(?:e|ed|ing))\b/gi;

    // Endings no British -ize word shares: an -ise base ending in one of these
    // is American spelling.
    const AMERICAN_ENDINGS = [
        "wise",
        "cise",
        "vise",
        "guise",
        "chise",
        "uise",
        "oise",
        "aise",
        "prise",
    ];

    // American -ise bases whose ending a British -ize word also has (rise and
    // categorise, premise and minimise, expertise and dramatise), so they are
    // listed whole.
    const AMERICAN_BASES = new Set([
        "rise",
        "arise",
        "sunrise",
        "moonrise",
        "uprise",
        "premise",
        "promise",
        "demise",
        "compromise",
        "surmise",
        "chemise",
        "merchandise",
        "paradise",
        "expertise",
        "advertise",
        "chastise",
        "treatise",
        "mortise",
        "despise",
        "anise",
        "valise",
    ]);

    // Words the suffix match catches that are no -ise verb at all: plurals of
    // -is nouns and the noun of improvise.
    const AMERICAN_WORDS = new Set([
        "metropolises",
        "irises",
        "trellises",
        "improvisation",
        "improvisations",
    ]);

    const americanSuffixed = (word: string): boolean => {
        if (AMERICAN_WORDS.has(word)) return true;
        if (/isations?$/.test(word) || /ys(?:e|ed|ing)$/.test(word)) return false;
        const base = word.replace(/is(?:e|es|ed|ing)$/, "ise");
        return (
            AMERICAN_BASES.has(base) ||
            AMERICAN_BASES.has(base.replace(/^un/, "")) ||
            AMERICAN_ENDINGS.some((ending) => base.endsWith(ending))
        );
    };

    // `metre` or `metres` as a length rather than a verse measure.
    const METRIC_LENGTH =
        /(?:\b\d+(?:\.\d+)?\s*|\b(?:in|of|decimal|whole|square|cubic)\s+)metres?\b|\bmetres?\s+(?:or|and)\s+(?:feet|foot|yards?|inches)\b/gi;

    const britishForms = (text: string): string[] => {
        const prose = text.replace(/`[^`]*`/g, " ");
        const found = [...prose.matchAll(BRITISH_WORDS)].map(([word]) => word.toLowerCase());
        for (const [match] of prose.matchAll(METRIC_LENGTH)) {
            found.push((/metres?/i.exec(match) as RegExpExecArray)[0].toLowerCase());
        }
        for (const [match] of prose.matchAll(SUFFIXED)) {
            const word = match.toLowerCase();
            if (!americanSuffixed(word)) found.push(word);
        }
        return found;
    };

    const RENDERED_KEYS = new Set(["describe", "description", "label", "shape", "summary"]);

    /** Every rendered string under `root`, each with the path it sits at. */
    const renderedText = (
        root: unknown,
        where: string,
        out: Array<[string, string]>,
        seen = new WeakSet<object>(),
    ): Array<[string, string]> => {
        if (!root || typeof root !== "object" || seen.has(root)) return out;
        const proto = Object.getPrototypeOf(root);
        if (!Array.isArray(root) && proto !== Object.prototype && proto !== null) return out;
        seen.add(root);
        for (const [key, value] of Object.entries(root)) {
            const at = Array.isArray(root) ? `${where}[${key}]` : `${where}.${key}`;
            if (typeof value === "string") {
                if (RENDERED_KEYS.has(key)) out.push([at, value]);
            } else {
                renderedText(value, at, out, seen);
            }
        }
        return out;
    };

    it("flags British spellings", () => {
        for (const word of [
            "specialises",
            "specialised",
            "specialising",
            "recognise",
            "categorise",
            "memorise",
            "minimise",
            "emphasise",
            "theorised",
            "practise",
            "organisation",
            "analyse",
            "analysed",
            "paralysing",
            "colour",
            "honourable",
            "neighbours",
            "behavioural",
            "favourite",
            "humour",
            "armour",
            "labour",
            "flavour",
            "centre",
            "centred",
            "theatre",
            "litres",
            "fibre",
            "kilometres",
            "analogue",
            "levelled",
            "travelled",
            "travellers",
            "cancelled",
            "unlabelled",
            "modelling",
            "judgement",
            "defence",
            "licence",
            "grey",
            "anaemia",
            "manoeuvre",
        ]) {
            expect(britishForms(`It is ${word} here.`), word).toEqual([word]);
        }
        for (const [text, word] of [
            ["Height in metres or feet and inches.", "metres"],
            ["It needs metres or feet and inches.", "metres"],
            ["It stands 1.91 metres tall.", "metres"],
            ["A wall of 3metres.", "metres"],
            ["Cloth is sold by the metre and yard.", "metre"],
        ]) {
            expect(britishForms(text), text).toEqual([word]);
        }
    });

    it("passes American words that share a British ending", () => {
        for (const word of [
            "raising",
            "rising",
            "arising",
            "promising",
            "uncompromising",
            "surprising",
            "comprising",
            "noise",
            "noises",
            "poised",
            "cruise",
            "analyses",
            "advise",
            "otherwise",
            "exercise",
            "promise",
            "raise",
            "rise",
            "surprise",
            "precise",
            "revise",
            "supervise",
            "enterprise",
            "expertise",
            "franchise",
            "merchandise",
            "premise",
            "treatise",
            "paradise",
            "demise",
            "compromise",
            "disguise",
            "appraises",
            "metropolises",
            "dialogue",
            "catalogue",
            "metres",
            "respelling",
            "installed",
            "color",
            "center",
            "traveled",
            "labeled",
            "gray",
        ]) {
            expect(britishForms(`It is ${word} here.`), word).toEqual([]);
        }
        expect(britishForms("One of `grey`, `colour` or `centre`.")).toEqual([]);
        for (const text of [
            "The metres a verse div's scan names.",
            "What a verse div names the metre by.",
            "A metre of three beats.",
            "Height in meters or feet and inches.",
        ]) {
            expect(britishForms(text), text).toEqual([]);
        }
    });

    it("writes every description, shape and label in American spelling", () => {
        const texts: Array<[string, string]> = [];
        const seen = new WeakSet<object>();
        renderedText(ITEM_FIELDS, "ITEM_FIELDS", texts, seen);
        renderedText(NOTE_SCHEMAS, "NOTE_SCHEMAS", texts, seen);
        renderedText(BEING_LOOK_VOCABULARY, "BEING_LOOK_VOCABULARY", texts, seen);
        renderedText(NOTE_FIELD_PRESENTATION, "NOTE_FIELD_PRESENTATION", texts, seen);
        renderedText(SOHL_FIELD_PRESENTATION, "SOHL_FIELD_PRESENTATION", texts, seen);
        renderedText(EXPRESSION_HELPERS, "EXPRESSION_HELPERS", texts, seen);
        renderedText(PAGE_LIST_ATTRIBUTES, "PAGE_LIST_ATTRIBUTES", texts, seen);
        renderedText(ASSET_RECORD_FIELDS, "ASSET_RECORD_FIELDS", texts, seen);
        for (const [name, meaning] of Object.entries(BEING_ARCHETYPES)) {
            texts.push([`BEING_ARCHETYPES.${name}`, String(meaning)]);
        }
        for (const rule of createPackageDiagnosticRuleRegistry().list() as any[]) {
            texts.push([`rule ${rule.code}`, String(rule.description ?? "")]);
        }
        expect(texts.length).toBeGreaterThan(100);
        const found = texts.flatMap(([where, text]) =>
            britishForms(text).map((word) => `${where}: ${word}`),
        );
        expect(found).toEqual([]);
    });
});

describe("the declarations preserve the vocabulary they replaced", () => {
    it("derives a skill's parent shortcode from its skill address", () => {
        const fields = ITEM_FIELDS.skill;
        for (const parent of ["spirit", "skill-spirit", "world-note-skill-spirit"]) {
            const fm = decodeNoteAddresses(
                { type: "skill", subType: "lore", data: { parent }, sohl: { subType: "lore" } },
                { package: "world" },
            );
            expect(encodeAddresses(fm).data.parent).toBe("world-note-skill-spirit");
            const system = build("skill", {}, fm);
            expect(reduceAddressFields(system, fields, { package: "world" })).toEqual([]);
            expect(system.parentSkillCode).toBe("spirit");
        }
        expect(build("skill", { subType: "lore" }, { type: "skill" }).parentSkillCode).toBe("");
        expect(
            build("skill", { subType: "lore" }, { type: "skill", data: { parent: null } })
                .parentSkillCode,
        ).toBe("");
        const invalid = build(
            "skill",
            { subType: "lore" },
            {
                type: "skill",
                data: { parent: "world-none-folder-spirit" },
            },
        );
        expect(
            reduceAddressFields(invalid, fields, {
                package: "world",
                packages: new Set(["world"]),
                types: new Set(["skill", "folder"]),
            }),
        ).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ rule: "compile.address-field-unaccepted" }),
            ]),
        );
    });

    it("refuses an authored system parent code on a skill", () => {
        const compiler = Object.create(Items.prototype);
        expect(() =>
            compiler.assertAuthorable({
                type: "skill",
                sohl: { system: { parentSkillCode: "spirit" } },
            }),
        ).toThrow(/data\.parent/);
    });

    it("keeps a skill's unset mastery level distinct from zero", () => {
        expect(build("skill", { subType: "craft" }).masteryLevelBase).toBeNull();
        expect(
            build("skill", { subType: "craft", masteryLevelBase: "" }).masteryLevelBase,
        ).toBeNull();
        expect(build("skill", { subType: "craft", masteryLevelBase: 0 }).masteryLevelBase).toBe(0);
    });

    it("requires a strike mode on a combat technique and sets none otherwise", () => {
        expect(build("skill", { subType: "craft" })).not.toHaveProperty("strikeMode");
        expect(
            build("skill", { subType: "craft", strikeMode: { type: "melee", name: "Swing" } }),
        ).not.toHaveProperty("strikeMode");
        expect(() => build("skill", { subType: "combattechnique" })).toThrow(
            /requires sohl\.strikeMode/,
        );
        expect(
            build("skill", {
                subType: "combattechnique",
                strikeMode: { type: "melee", name: "Swing" },
            }).strikeMode,
        ).toEqual({ type: "melee", name: "Swing" });
    });

    it("refuses a subType-bearing type with no subType", () => {
        expect(() => build("affliction")).toThrow(/missing required 'subType'/);
    });

    it("renames contagionIndex onto its Base field", () => {
        expect(
            build("affliction", { subType: "disease" }, { data: { contagionIndex: 7 } })
                .contagionIndexBase,
        ).toBe(7);
    });

    it("carries authored affliction hooks and outcome traumas", () => {
        expect(
            build(
                "affliction",
                { subType: "disease", onsetMacroUuid: "Macro.abc" },
                {
                    data: { outcomeTraumas: "'fever'" },
                },
            ),
        ).toMatchObject({ onsetMacroUuid: "Macro.abc", outcomeTraumas: "'fever'" });
    });

    it("carries skill mastery and trauma treatment choices", () => {
        expect(build("skill", { subType: "craft", adoptParentMasteryLevel: true })).toMatchObject({
            adoptParentMasteryLevel: true,
        });
        expect(
            build("trauma", {
                subType: "injury",
                infectable: true,
                permanentImpairmentEligible: true,
                treatmentModifierBase: -2,
            }),
        ).toMatchObject({
            infectable: true,
            permanentImpairmentEligible: true,
            treatmentModifierBase: -2,
        });
    });

    it("keeps a descriptive trauma's injury fields unset", () => {
        const out = build("trauma", { subType: "physcond" });
        expect(out.levelBase).toBeNull();
        expect(out.aspect).toBeNull();
        expect(out.bodyLocationCode).toBeNull();
        expect(out.healingRateBase).toBe(0);
    });

    it("nests armour protection and locations under their blocks", () => {
        const out = build("armorgear", {
            flexloc: ["torso"],
            protection: { blunt: 3, edged: 5 },
            facing: [{ location: "skull", side: "front" }],
        });
        expect(out.locations).toEqual({
            flexible: ["torso"],
            rigid: [],
            facing: [{ location: "skull", side: "front" }],
        });
        expect(out.protectionBase).toEqual({
            blunt: 3,
            edged: 5,
            piercing: 0,
            fire: 0,
        });
    });

    it("derives a projectile's dice from its declared die", () => {
        const withDie = build("projectilegear", {
            subType: "arrow",
            impact: { die: 6 },
        });
        expect(withDie.impactBase).toEqual({
            numDice: 1,
            die: 6,
            modifier: 0,
            aspect: "piercing",
        });
        const withoutDie = build("projectilegear", { subType: "arrow" });
        expect(withoutDie.impactBase.numDice).toBe(0);
    });

    it("layers the gear constants onto every gear type", () => {
        for (const type of ["miscgear", "weapongear", "armorgear", "containergear"]) {
            const out = build(type, { subType: "x" });
            expect(out.quantity).toBe(1);
            expect(out.isCarried).toBe(true);
            expect(out.containerId).toBeNull();
            expect(out.sharedWithCohortIds).toEqual([]);
        }
    });

    it("rejects a weapon whose strike modes collide", () => {
        expect(() =>
            build("weapongear", {
                strikeModes: [{ shortcode: "s" }, { shortcode: "s" }],
            }),
        ).toThrow(/duplicate strike-mode shortcode/);
        expect(() => build("weapongear", { strikeModes: [{ name: "no code" }] })).toThrow(
            /requires a 'shortcode'/,
        );
    });

    it("validates an affiliation's standings against the closed list", () => {
        expect(() =>
            build(
                "affiliation",
                { subType: "temporal" },
                { data: { relations: { abc: "friendly" } } },
            ),
        ).toThrow(/must be one of/);
    });
});

// The builders are an allow-list: a `sohl:` key no declaration names is
// discarded at compile with no warning and no effect on the exit code. That is
// how 204 kethira mystical abilities shipped with no link to the affiliation
// granting them. These assert the emitted document rather than the
// declaration, because the declaration is exactly what was wrong.
describe("association codes reach the emitted document", () => {
    it("carries a mystical ability's granting affiliation", () => {
        expect(
            build("mysticalability", {
                subType: "arcane",
                assocAffiliationCode: "lyahvi",
            }).assocAffiliationCode,
        ).toBe("lyahvi");
    });

    it("carries a mystery's skill and granting affiliation", () => {
        const system = build("mystery", {
            subType: "divine",
            assocSkillCode: "ritual",
            assocAffiliationCode: "peoni",
        });
        expect(system.assocSkillCode).toBe("ritual");
        expect(system.assocAffiliationCode).toBe("peoni");
    });

    // Both DataModels declare these `nullable: true, blank: false, initial:
    // null`, so "unset" is one value rather than two — a cleared field must
    // not ship as `""`.
    it("ships an unset or cleared code as null on both types", () => {
        for (const type of ["mysticalability", "mystery"]) {
            expect(build(type, { subType: "arcane" }).assocAffiliationCode, type).toBeNull();
            expect(
                build(type, { subType: "arcane", assocAffiliationCode: "" }).assocAffiliationCode,
                type,
            ).toBeNull();
        }
    });
});

// The inverse case is an emitted key no DataModel declares. Foundry discards
// that key when the document is constructed, so the emitted document is the
// assertion that matters.
// Foundry discards an undeclared key when the document is constructed, so every
// compiled ability shipped a value that was thrown away at load.
describe("a compiled mystical ability carries no assocMysteryCode", () => {
    it("omits the key when no note authors it", () => {
        expect(build("mysticalability", { subType: "arcane" })).not.toHaveProperty(
            "assocMysteryCode",
        );
    });

    it("omits the key even when a note still authors one", () => {
        expect(
            build("mysticalability", {
                subType: "arcane",
                assocMysteryCode: "pmagic",
            }),
        ).not.toHaveProperty("assocMysteryCode");
    });

    it("declares no mysteryCode field on any type", () => {
        for (const [type, fields] of Object.entries(ITEM_FIELDS as any)) {
            expect(
                (fields as any[]).map((f) => f.to),
                type,
            ).not.toContain("assocMysteryCode");
        }
    });
});

// The same inverse again, and from the same root cause. `isEquipped` was never
// a rename or a version skew: the worn/equipped concept was deliberately made
// armour-only, which removed
// `system.isEquipped` from the shared gear data model and gave
// `ArmorGearDataModel` its own `isWorn`. That shipped in SoHL 0.8.0, so no
// released system has read the key since — yet `GEAR_COMMON` kept emitting it,
// on every gear item of every consuming package, to be discarded at load.
//
// It is not even authorable: the declaration carried a `to` and a `value` but
// no `name`, so `readField` never consulted the frontmatter and no note could
// set it. There is nothing to migrate — only an emitted constant to stop
// emitting.
describe("a compiled gear item carries no isEquipped", () => {
    const GEAR_TYPES = [
        "armorgear",
        "concoctiongear",
        "containergear",
        "miscgear",
        "projectilegear",
        "weapongear",
    ];

    it("omits the key on every gear type when no note authors it", () => {
        for (const type of GEAR_TYPES) {
            expect(build(type, { subType: "x" }), type).not.toHaveProperty("isEquipped");
        }
    });

    it("omits the key even when a note tries to author one", () => {
        for (const type of GEAR_TYPES) {
            expect(build(type, { subType: "x", isEquipped: true }), type).not.toHaveProperty(
                "isEquipped",
            );
        }
    });

    it("declares no isEquipped field on any type", () => {
        for (const [type, fields] of Object.entries(ITEM_FIELDS as any)) {
            expect(
                (fields as any[]).map((f) => f.to),
                type,
            ).not.toContain("isEquipped");
        }
    });

    it("declares armor worn state as runtime-only", () => {
        const field = (ITEM_FIELDS.armorgear as any[]).find((f) => f.to === "isWorn");
        expect(field.runtimeOnly).toBeTruthy();
        expect(build("armorgear", { subType: "armor" })).not.toHaveProperty("isWorn");
    });
});

// The three possession-state constants that stay. Unlike `isEquipped`, every
// one of these is declared by `GearDataModel` — `isCarried` (`BooleanField`,
// `initial: true`), `containerId` (`DocumentIdField`) and
// `sharedWithCohortIds` (`ArrayField`) — so each survives document
// construction and is read by the system.
describe("the surviving gear possession constants", () => {
    it("layers all three onto every gear type", () => {
        for (const type of [
            "armorgear",
            "concoctiongear",
            "containergear",
            "miscgear",
            "projectilegear",
            "weapongear",
        ]) {
            const out = build(type, { subType: "x" });
            expect(out.isCarried, type).toBe(true);
            expect(out.containerId, type).toBeNull();
            expect(out.sharedWithCohortIds, type).toEqual([]);
        }
    });
});

describe("affiliation references", () => {
    it("emits `system.relations`, not the singular", () => {
        const system = build(
            "affiliation",
            { subType: "guild" },
            { data: { relations: { peoni: "nemesis" } } },
        );
        expect(system.relations).toEqual({ peoni: "nemesis" });
        expect(system).not.toHaveProperty("relation");
    });

    it("ships the empty defaults that mean 'refers to nothing', not 'unset'", () => {
        const system = build("affiliation", { subType: "guild" });
        expect(system.parents).toEqual([]);
        expect(system).not.toHaveProperty("domain");
        expect(system.seat).toBeNull();
    });

    it("records several parents, because a body may sit under more than one", () => {
        const system = build(
            "affiliation",
            { subType: "arcanetradition" },
            { data: { parents: ["ordoarcanis", "vylarianempire"] } },
        );
        expect(system.parents).toEqual(["ordoarcanis", "vylarianempire"]);
    });

    it("ignores domains without emitting an affiliation domain", () => {
        const system = build(
            "affiliation",
            { subType: "polity" },
            { data: { domains: ["kaldorregion", "tashal"] } },
        );
        expect(system).not.toHaveProperty("domain");
        expect(system).not.toHaveProperty("domains");
    });

    it("drops the blank rows a cleared property editor leaves behind", () => {
        const system = build(
            "affiliation",
            { subType: "guild" },
            { data: { parents: ["ordoarcanis", "", "  "], domains: [] } },
        );
        expect(system.parents).toEqual(["ordoarcanis"]);
        expect(system).not.toHaveProperty("domain");
    });

    it("keeps its declared seat while ignoring domains", () => {
        const system = build(
            "affiliation",
            { subType: "polity" },
            { data: { seat: "golotha", domains: ["kaldorregion"] } },
        );
        expect(system.seat).toBe("golotha");
        expect(system).not.toHaveProperty("domain");
    });
});

const GEAR_TYPES = [
    "armorgear",
    "concoctiongear",
    "containergear",
    "miscgear",
    "projectilegear",
    "weapongear",
];
const CRAFT_TARGETS = ["craftCost", "craftTime", "craftSkillCode", "craftSecondarySkillCodes"];

it("projects shared armor material into the system document", () => {
    expect(build("armorgear", {}, { data: { material: "leather" } }).material).toBe("leather");
    expect(
        build("armorgear", { system: { material: "mail" } }, { data: { material: "leather" } })
            .material,
    ).toBe("mail");
});

describe.each(GEAR_TYPES)("%s shared crafting inputs", (type) => {
    it("projects the shared fields without changing their values", () => {
        expect(
            build(
                type,
                type === "concoctiongear" ? { subType: "mundane" }
                : type === "projectilegear" ? { subType: "arrow" }
                : {},
                {
                    data: { craft: { skill: "wpnc", secondary: ["mtlc"], cost: 0, time: null } },
                },
            ),
        ).toMatchObject({
            craftSkillCode: "wpnc",
            craftSecondarySkillCodes: ["mtlc"],
            craftCost: 0,
            craftTime: null,
        });
    });

    it.each(["cost", "time"])("rejects a negative %s at the shared path", (key) => {
        expect(() => build(type, {}, { data: { craft: { [key]: -1 } } })).toThrow(
            expect.objectContaining({ keyPath: ["data", "craft", key] }),
        );
    });
});

describe.each(GEAR_TYPES)("%s crafting fields", (type) => {
    const gear = (sohl: any = {}) => {
        const { craft, ...system } = sohl;
        return build(
            type,
            { subType: "potion", ...system },
            { data: craft === undefined ? {} : { craft } },
        );
    };

    it("keeps unknown expenses distinct from zero and defaults skills independently", () => {
        const first = gear();
        expect(first).toMatchObject({
            craftCost: null,
            craftTime: null,
            craftSkillCode: "",
            craftSecondarySkillCodes: [],
        });
        first.craftSecondarySkillCodes.push("mtlc");
        expect(gear().craftSecondarySkillCodes).toEqual([]);
    });

    it.each([null, 0, 0.5, 240])("preserves the authored expense %s", (value) => {
        expect(gear({ system: { craftCost: value, craftTime: value } })).toMatchObject({
            craftCost: value,
            craftTime: value,
        });
    });

    it("compiles producer spelling verbatim, retaining ordered secondary duplicates and unrelated data", () => {
        const secondary = ["mtlc", "mnrl", "mtlc"];
        const first = gear({
            craft: { skill: " wpnc ", secondary },
            system: { weightBase: 3, qualityBase: -1, durabilityBase: 9 },
        });
        expect(first).toMatchObject({
            craftSkillCode: " wpnc ",
            craftSecondarySkillCodes: secondary,
            weightBase: 3,
            qualityBase: -1,
            durabilityBase: 9,
            quantity: 1,
        });
        first.craftSecondarySkillCodes.push("wdwc");
        expect(secondary).toEqual(["mtlc", "mnrl", "mtlc"]);
        expect(gear({ craft: { secondary } }).craftSecondarySkillCodes).toEqual(secondary);
    });

    it("gives explicit system fields precedence and clones their arrays", () => {
        const secondary = ["wdwc", "mtlc"];
        const fm = {
            craftCost: 99,
            craftTime: 99,
            craft: { skill: null, secondary: false },
            system: {
                craftCost: null,
                craftTime: 0,
                craftSkillCode: "wpnc",
                craftSecondarySkillCodes: secondary,
            },
        };
        const first = gear(fm);
        const second = gear(fm);
        expect(first).toMatchObject({
            craftCost: null,
            craftTime: 0,
            craftSkillCode: "wpnc",
            craftSecondarySkillCodes: secondary,
        });
        first.craftSecondarySkillCodes.push("mnrl");
        expect(second.craftSecondarySkillCodes).toEqual(["wdwc", "mtlc"]);
        expect(secondary).toEqual(["wdwc", "mtlc"]);
    });

    for (const field of ["craftCost", "craftTime"]) {
        it.each(["2", "", -1, NaN, Infinity, -Infinity, false, {}, []].map((value) => [value]))(
            `rejects invalid ${field} %j at its system location`,
            (value) => {
                expect(() => gear({ system: { [field]: value } })).toThrow(
                    expect.objectContaining({
                        keyPath: ["sohl", "system", field],
                    }),
                );
            },
        );
    }

    for (const [name, to, invalid] of [
        ["skill", "craftSkillCode", [null, "", "  ", 1, false, [], {}]],
        [
            "secondary",
            "craftSecondarySkillCodes",
            [null, "mtlc", 1, false, {}, [""], ["  "], [null], [1]],
        ],
    ] as const) {
        it.each(invalid.map((value) => [value]))(
            `rejects invalid craft.${name} %j at its authored location`,
            (value) => {
                expect(() => gear({ craft: { [name]: value } })).toThrow(
                    expect.objectContaining({
                        keyPath: ["data", "craft", name],
                    }),
                );
                expect(() =>
                    gear({
                        craft: { skill: "wpnc", secondary: ["mtlc"] },
                        system: { [to]: value },
                    }),
                ).toThrow(
                    expect.objectContaining({
                        keyPath: ["sohl", "system", to],
                    }),
                );
            },
        );
    }

    it("declares every crafting output in the schema and author vocabulary", () => {
        const fields = ITEM_FIELDS[type] as readonly any[];
        for (const target of CRAFT_TARGETS) {
            expect(fields.filter((field) => field.to === target)).toHaveLength(1);
            expect((schema as any).documents.Item[type].inherited).toContain(target);
            expect(NOTE_SCHEMAS[type]).toContain(fields.find((field) => field.to === target));
        }
        const findings: any[] = lintNote(
            {
                file: "Gear.md",
                type,
                raw: "",
                fm: {
                    type,
                    data: { kind: "miscgear", craft: { skill: "wpnc", secondary: ["mtlc"] } },
                    sohl: {
                        subType: "potion",
                        system: { craftCost: 0.5, craftTime: null },
                    },
                },
            },
            {
                schemas: NOTE_SCHEMAS,
                index: {
                    notes: [],
                    shortcodeHit: (kind: string, code: string) =>
                        kind === "skill" && ["wpnc", "mtlc", "mnrl"].includes(code) ?
                            { shortcode: code }
                        :   null,
                },
            } as any,
        );
        expect(findings.filter((finding) => /craft/.test(finding.message))).toEqual([]);
        const reference = renderItemFieldReference({
            config: { itemTypes: [type], itemFields: { [type]: fields } } as any,
        });
        for (const name of [
            "data.craft.cost",
            "data.craft.time",
            "data.craft.skill",
            "data.craft.secondary",
        ]) {
            expect(reference).toContain(`\`${name}\``);
        }
    });
});

describe("crafting validation shared by lint and compilation", () => {
    it("validates resolved raw values during lint without invoking the coercion", () => {
        const contexts: object[] = [];
        const field = {
            name: "craftCost",
            to: "craftCost",
            default: null,
            describe: "Expense.",
            validate: (value: unknown, context: object) => {
                expect(value).toBeNull();
                contexts.push(context);
            },
            read: () => {
                throw new Error("Lint must not coerce");
            },
        };
        const fm = {
            type: "miscgear",
            data: { kind: "miscgear" },
            sohl: { system: { craftCost: null } },
        };
        const findings: any[] = lintNote({ file: "Gear.md", type: "miscgear", raw: "", fm }, {
            schemas: { miscgear: [field] },
        } as any);
        expect(findings.filter((finding) => /craft/.test(finding.message))).toEqual([]);
        expect(contexts).toHaveLength(1);
        expect(contexts[0]).toMatchObject({ fm, field, block: "sohl", from: "system" });
    });

    it("checks craft keys for a custom skill-only validator", () => {
        const raw = [
            "---",
            "type: miscgear",
            "shortcode: gear",
            "name: {full: Gear}",
            "data:",
            "  craft:",
            "    skil: wpnc",
            "sohl: {}",
            "---",
        ].join("\n");
        const fm = readMatter(raw).data;
        const findings: any[] = lintNote(
            { file: "Gear.md", type: "miscgear", raw, fm } as any,
            {
                schemas: {
                    miscgear: [
                        {
                            name: "data.craft.skill",
                            to: "craftSkillCode",
                            validate: (value: unknown) => {
                                if (value !== undefined && typeof value !== "string")
                                    throw new Error("invalid skill");
                            },
                        },
                    ],
                },
                vocabulary: NOTE_VOCABULARY,
            } as any,
        );
        expect(findings).toContainEqual(
            expect.objectContaining({
                line: 7,
                severity: "error",
                message: expect.stringContaining("skil"),
            }),
        );
    });

    const lint = (lines: string[], type = "concoctiongear") => {
        const systemAt = lines.indexOf("  system:");
        const craftLines =
            lines[0]?.startsWith("  craft:") ?
                lines.slice(0, systemAt < 0 ? lines.length : systemAt)
            :   [];
        const systemLines = craftLines.length ? lines.slice(craftLines.length) : lines;
        const raw = [
            "---",
            `type: ${type}`,
            "shortcode: gear",
            "name: {full: Gear}",
            "data:",
            "  kind: miscgear",
            ...craftLines,
            "sohl:",
            "  subType: potion",
            ...systemLines,
            "---",
        ].join("\n");
        const fm = readMatter(raw).data;
        const findings: any[] = lintNote(
            { file: "Gear.md", type, raw, fm } as any,
            {
                schemas: NOTE_SCHEMAS,
                vocabulary: NOTE_VOCABULARY,
                index: {
                    notes: [],
                    shortcodeHit: (kind: string, code: string) =>
                        kind === "skill" && ["wpnc", "mtlc", "mnrl"].includes(code) ?
                            { shortcode: code }
                        :   null,
                },
            } as any,
        );
        return { fm, findings: findings.filter((finding) => /craft/.test(finding.message)) };
    };

    it("locates invalid daily rates on craft skills", () => {
        const raw = [
            "---",
            "type: skill",
            "subType: craft",
            "shortcode: cmcs",
            "name: {full: Ceramics}",
            "sohl:",
            "  craft:",
            "    expense:",
            "      valuePerDay: 0",
            "      costPerDay: 3",
            "      hoursPerDay: 10",
            "---",
        ].join("\n");
        const findings: any[] = lintNote(
            { file: "Skill.md", type: "skill", raw, fm: readMatter(raw).data } as any,
            { schemas: NOTE_SCHEMAS } as any,
        );
        expect(findings.find((finding) => finding.message.includes("valuePerDay"))).toMatchObject({
            file: "Skill.md",
            line: 9,
            severity: "error",
        });
    });

    it.each([
        ['"12"', '"12"'],
        ["-1", "-1"],
        [".inf", "Infinity"],
        ["-.inf", "-Infinity"],
        [".nan", "NaN"],
    ])(
        "rejects expense %s in lint with its actual value and source position",
        (rawValue, shown) => {
            for (const field of ["craftCost", "craftTime"]) {
                const { fm, findings } = lint(["  system:", `    ${field}: ${rawValue}`]);
                expect(findings).toHaveLength(1);
                expect(findings[0]).toMatchObject({ file: "Gear.md", line: 10, severity: "error" });
                expect(findings[0].message).toContain(`Invalid gear ${field}: ${shown};`);
                expect(() => ITEM_BUILDERS.concoctiongear.system(fm as object)).toThrow(
                    `Invalid gear ${field}: ${shown};`,
                );
            }
        },
    );

    it.each(["null", "0", "0.5"])("accepts expense %s during lint", (value) => {
        expect(
            lint(["  system:", `    craftCost: ${value}`, `    craftTime: ${value}`]).findings,
        ).toEqual([]);
    });

    it.each(GEAR_TYPES)("refuses malformed or unknown craft declarations on %s", (type) => {
        for (const lines of [
            ["  craft: wpnc"],
            ["  craft: null"],
            ["  craft: []"],
            ["  craft:", "    skil: wpnc"],
            ["  craft:", "    skill: wpnc", "    secondry: [mtlc]"],
        ]) {
            const { fm, findings } = lint(lines, type);
            expect(findings).toHaveLength(1);
            expect(findings[0]).toMatchObject({
                file: "Gear.md",
                line: 6 + lines.length,
                severity: "error",
            });
            expect(() => ITEM_BUILDERS[type].system(fm)).toThrow(/Invalid gear craft/);
        }
    });

    it.each([
        ['skill: " "', "craftSkillCode"],
        ['secondary: [mtlc, ""]', "craftSecondarySkillCodes"],
    ])("rejects %s during lint", (entry, target) => {
        const { findings } = lint(["  craft:", `    ${entry}`]);
        expect(findings[0]).toMatchObject({ file: "Gear.md", line: 8, severity: "error" });
        expect(findings[0].message).toContain(`Invalid gear ${target}`);
    });

    it("uses explicit system precedence during lint", () => {
        expect(
            lint([
                "  craft:",
                '    cost: "12"',
                "    time: -1",
                "  system:",
                "    craftCost: null",
                "    craftTime: 0",
            ]).findings,
        ).toEqual([]);
        expect(lint(["  craft:", '    cost: "12"', "    time: -1"]).findings).toHaveLength(2);
        expect(
            lint([
                "  craft:",
                "    skill: null",
                "    secondary: false",
                "  system:",
                "    craftSkillCode: wpnc",
                "    craftSecondarySkillCodes: []",
            ]).findings,
        ).toEqual([]);
        expect(
            lint(["  craft:", "    skill: wpnc", "  system:", "    craftSkillCode: null"])
                .findings[0],
        ).toMatchObject({ line: 12 });
    });

    it("checks producer references and syntax while leaving secondary references unchecked", () => {
        expect(
            lint(["  craft:", "    skill: wpnc", "    secondary: [mtlc, mnrl, unknown]"]).findings,
        ).toEqual([]);
        expect(
            lint(["  craft:", "    skill: unknown"])
                .findings.map((f) => f.message)
                .join(" "),
        ).toContain("no note or fetched index declares it");
        expect(
            lint(["  craft:", '    skill: " wpnc "'])
                .findings.map((f) => f.message)
                .join(" "),
        ).toContain("must be a shortcode");
    });
});
