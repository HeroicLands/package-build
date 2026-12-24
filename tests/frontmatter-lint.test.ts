/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { FRONTMATTER_RULES } from "../engine/rules-frontmatter.mjs";
import { FRONTMATTER_MORE_RULES } from "../engine/rules-frontmatter-more.mjs";
import { CONTENT_INDEX_RULES } from "../engine/rules-content-index.mjs";

import {
    UNIVERSAL_KEYS,
    lintFrontmatter,
    lintNote,
    matchesKind,
} from "../engine/frontmatter-lint.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { authoredFields, STRING } from "../engine/field-spec.mjs";
import { MAP_TYPES, PACK_BY_TYPE } from "../engine/ids.mjs";

/** A note as the link index hands one over. */
const note = (type: string, sohl: object = {}, extra: object = {}) => ({
    file: `/tree/${type}.md`,
    type,
    raw: `---\ntype: ${type}\n---\n`,
    fm: { type, ...extra, sohl },
});

/** An index whose references resolve to exactly the pairs it is given. */
const indexOf = (...addresses: string[]) => ({
    notes: [],
    shortcodeHit: (type: string, shortcode: string) =>
        addresses.includes(`${type}-${shortcode}`) ? {} : null,
});

const messages = (findings: Array<{ message: string }>) =>
    findings.map((f) => f.message).join("\n");

describe("shared craft expenses", () => {
    const craftFindings = (cost: unknown, time: unknown) =>
        lintNote(note("miscgear", {}, { data: { craft: { cost, time } } }), {
            schemas: { miscgear: [] },
            vocabulary: NOTE_VOCABULARY,
        } as any).filter((finding) => finding.message.includes("data.craft."));

    it.each([-1, "12", "bad", Infinity, -Infinity, NaN, false, []].map((value) => ({ value })))(
        "rejects $value once for each expense",
        ({ value }) => {
            const findings = craftFindings(value, value);
            expect(findings).toHaveLength(2);
            expect(findings.map((finding) => finding.rule)).toEqual([
                "data-key.shape",
                "data-key.shape",
            ]);
            expect(findings[0].message).toContain("data.craft.cost");
            expect(findings[1].message).toContain("data.craft.time");
        },
    );

    it.each([null, 0, 0.5])("accepts %s for each expense", (value) => {
        expect(craftFindings(value, value)).toEqual([]);
    });
});

describe("GM note secret markup", () => {
    it("locates secret blocks, sections and spans in GM notes", () => {
        const body = "# Hidden {.secret}\n\n:::secret\nHidden.\n:::\n\n[Hidden]{.secret}\n";
        const source = { ...note("lore", {}, { tags: ["gm"] }), body };
        const raw = `---\ntype: lore\ntags: [gm]\n---\n${body}`;
        const findings = lintNote({ ...source, raw }, { schemas: { lore: [] } as any }).filter(
            (finding) => finding.message.includes("tagged `gm`"),
        );
        expect(findings.map(({ line, column }) => [line, column])).toEqual([
            [5, 1],
            [7, 1],
            [11, 1],
        ]);
        expect(findings.map((finding) => finding.message)).toEqual([
            expect.stringContaining("secret heading"),
            expect.stringContaining("secret block"),
            expect.stringContaining("secret span"),
        ]);
    });

    it("locates an indented secret heading at its marker", () => {
        const body = "  ## Hidden {.secret}\n";
        const raw = `---\ntype: lore\ntags: [gm]\n---\n${body}`;
        const findings = lintNote(
            { ...note("lore", {}, { tags: ["gm"] }), raw, body },
            { schemas: { lore: [] } as any },
        ).filter((finding) => finding.message.includes("secret heading"));
        expect(findings.map(({ line, column }) => [line, column])).toEqual([[5, 3]]);
    });

    it("locates class-form blocks nested in divs after a blank line", () => {
        const body = "\n::: {.notice}\n  ::: {.secret}\nHidden.\n  :::\n:::\n";
        const raw = `---\ntype: lore\ntags: [gm]\n---\n${body}`;
        const findings = lintNote(
            { ...note("lore", {}, { tags: ["gm"] }), raw, body },
            { schemas: { lore: [] } as any },
        ).filter((finding) => finding.message.includes("tagged `gm`"));
        expect(findings.map(({ line, column }) => [line, column])).toEqual([[7, 3]]);
    });

    it("does not report examples in code or secret frontmatter references", () => {
        const body = "```md\n:::secret\n# Hidden {.secret}\n[Hidden]{.secret}\n:::\n```\n";
        const raw = `---\ntype: lore\ntags: [gm]\ndata:\n  owner: {ref: example, secret: true}\n---\n${body}`;
        const findings = lintNote(
            { ...note("lore", {}, { tags: ["gm"] }), raw, body },
            { schemas: { lore: [] } as any },
        );
        expect(messages(findings)).not.toContain("tagged `gm`");
    });
});

describe("matchesKind", () => {
    it("accepts a number however YAML spelled it, and rejects a word", () => {
        expect(matchesKind(12, "number")).toBe(true);
        // Quoted scalars are how a number arrives from several editors.
        expect(matchesKind("12", "number")).toBe(true);
        expect(matchesKind("heavy", "number")).toBe(false);
        expect(matchesKind("", "number")).toBe(false);
    });

    it("treats an emptied map as a map", () => {
        // `[]` and `{}` both state that the map has no entries.
        expect(matchesKind({}, "map")).toBe(true);
        expect(matchesKind([], "map")).toBe(true);
        expect(matchesKind([1], "map")).toBe(false);
    });

    it("makes no claim about a field that declares no kind", () => {
        expect(matchesKind("anything", undefined as any)).toBe(true);
    });
});

describe("the five failure classes", () => {
    const schemas = {
        skill: [
            {
                name: "subType",
                required: true,
                shape: "string",
                describe: "Which family of skill it is.",
            },
            {
                name: "masteryLevelBase",
                kind: "number",
                shape: "number",
                describe: "Mastery before any modifier.",
            },
            {
                name: "parentSkillCode",
                code: "skill",
                describe: "The skill this one specializes.",
            },
        ],
    } as any;

    it("does not validate constant fields during frontmatter lint", () => {
        const validate = () => {
            throw new Error("Constant validation must not run");
        };
        const constantSchema = {
            skill: [{ to: "quantity", value: 1, validate }],
        } as any;

        expect(messages(lintNote(note("skill"), { schemas: constantSchema }))).not.toContain(
            "Constant validation must not run",
        );
    });

    it("reports a type no schema declares", () => {
        const findings = lintNote(note("sandwich"), { schemas });
        expect(messages(findings)).toContain("no schema is declared");
    });

    it("reports a missing required property", () => {
        const findings = lintNote(note("skill", {}), { schemas });
        expect(messages(findings)).toContain("must declare `sohl.subType`");
    });

    it("reports a wrong value shape", () => {
        const findings = lintNote(note("skill", { subType: "craft", masteryLevelBase: "heavy" }), {
            schemas,
        });
        expect(messages(findings)).toContain("`sohl.masteryLevelBase` should");
    });

    it("reports an unknown property and suggests the near miss", () => {
        const findings = lintNote(note("skill", { subType: "craft", masterylevelBase: 3 }), {
            schemas,
        });
        // The whole reason the silence mattered: a misspelling is discarded at
        // compile with no warning.
        expect(messages(findings)).toContain("is not a property of a skill");
        expect(messages(findings)).toContain('Did you mean "masteryLevelBase"');
    });

    it("does not guess when nothing is close", () => {
        const findings = lintNote(note("skill", { subType: "craft", elephant: 1 }), { schemas });
        expect(messages(findings)).not.toContain("Did you mean");
    });

    it("reports a reference that lands nowhere, and accepts one that lands", () => {
        const live = lintNote(note("skill", { subType: "craft", parentSkillCode: "swrd" }), {
            schemas,
            index: indexOf("skill-swrd"),
        });
        expect(live).toEqual([]);

        const dead = lintNote(note("skill", { subType: "craft", parentSkillCode: "nope" }), {
            schemas,
            index: indexOf("skill-swrd"),
        });
        expect(messages(dead)).toContain("no note or fetched index");
    });

    it("refuses a `code:` value carrying the address separator, explaining why", () => {
        // A Shortcode is one segment: this position resolves it at runtime
        // among one actor's embedded items, where packages do not exist, so a
        // qualified value can never mean what it asks for — caught before the
        // resolver is even asked, so the message never reads as a dead
        // reference when it is a wrong data type instead.
        const findings = lintNote(
            note("skill", { subType: "craft", parentSkillCode: "sohl-sohl-skill-swrd" }),
            { schemas, index: indexOf("skill-sohl-sohl-skill-swrd") },
        );
        expect(messages(findings)).toContain("must be a shortcode");
        expect(messages(findings)).toContain("not an address");
        expect(messages(findings)).toContain("packages do not exist");
    });

    it("asks the resolver for the field's type and shortcode", () => {
        // The field supplies the type, so the pair is the whole of what the
        // resolver is handed. Asked for anything less, every reference in every
        // tree lands nowhere.
        const asked: Array<[string, string]> = [];
        const index = {
            notes: [],
            shortcodeHit: (type: string, shortcode: string) => {
                asked.push([type, shortcode]);
                return {};
            },
        };
        lintNote(note("skill", { subType: "craft", parentSkillCode: "swrd" }), {
            schemas,
            index: index as any,
        });
        expect(asked).toEqual([["skill", "swrd"]]);
    });

    it("takes the reference resolver's answer, not the address rule's", () => {
        // A reference is a shortcode: persisted as written and looked up at
        // runtime among one actor's items, so a parent another package declares
        // resolves unqualified. `resolve` defaults the package to this one and
        // would report the reference dead.
        const index = {
            notes: [],
            shortcodeHit: (type: string, shortcode: string) =>
                type === "skill" && shortcode === "lang" ? {} : null,
            resolve: () => undefined,
            manifestHit: () => null,
        };
        const findings = lintNote(note("skill", { subType: "craft", parentSkillCode: "lang" }), {
            schemas,
            index: index as any,
        });
        expect(findings).toEqual([]);
    });

    it("skips the reference check when it has no index to check against", () => {
        // Reporting every reference as dead because nothing was loaded to
        // resolve it would be worse than not checking.
        const findings = lintNote(note("skill", { subType: "craft", parentSkillCode: "nope" }), {
            schemas,
        });
        expect(findings).toEqual([]);
    });

    it("reports nothing for a correct note", () => {
        expect(
            lintNote(note("skill", { subType: "craft", masteryLevelBase: 30 }), {
                schemas,
            }),
        ).toEqual([]);
    });

    it("reports a top-level `package:`, at its own position", () => {
        // The lint is where an author meets the whole list at once; the compile
        // refuses one note at a time. Reported whatever it says — the
        // value is the repository's `contentPackage` and no note restates it.
        const declaring = {
            file: "/tree/skill.md",
            type: "skill",
            raw: `---\ntype: skill\npackage: sohl\n---\n`,
            fm: { type: "skill", package: "sohl", sohl: { subType: "craft" } },
        };
        const findings = lintNote(declaring, { schemas });
        expect(messages(findings)).toContain("not a frontmatter field");
        expect(messages(findings)).toContain("contentPackage");
        expect(findings[0]).toMatchObject({ line: 3, column: 1 });
    });
});

it("rejects daily craft rates on a non-craft skill", () => {
    const findings = lintNote(
        note(
            "skill",
            { craft: { expense: { valuePerDay: 6, costPerDay: 3, hoursPerDay: 10 } } },
            { subType: "physical" },
        ),
        { schemas: NOTE_SCHEMAS },
    );
    expect(messages(findings)).toMatch(/belongs on a craft skill/);
});

describe("keys every type accepts", () => {
    it("allows the universal keys on any type", () => {
        const schemas = { doc: [] } as any;
        const sohl = Object.fromEntries([...UNIVERSAL_KEYS].map((k) => [k, "x"]));
        const findings = lintNote(note("doc", sohl), { schemas });

        expect(findings).toEqual([]);
    });

    it.each(["kbcat", "armorType", "detailMaterial", "craftCost", "craftTime"])(
        "reports unknown SoHL key %s without naming its data counterpart",
        (key) => {
            const type = "armorgear";
            const raw = `---\ntype: ${type}\nsohl:\n  ${key}: example\n---\n`;
            const findings = lintNote(
                { ...note(type, { [key]: "example" }), raw },
                { schemas: NOTE_SCHEMAS },
            ).filter((finding) => finding.message.includes(key));
            expect(findings).toHaveLength(1);
            expect(findings[0]).toMatchObject({
                rule: "frontmatter.system-key",
                severity: "error",
                message: expect.stringContaining("is not a property"),
            });
            expect(findings[0].message).not.toContain("data.");
        },
    );

    it("still locates other data fields written in a system block", () => {
        const findings = lintNote(note("armorgear", { material: "iron" }), {
            schemas: NOTE_SCHEMAS,
        }).filter((finding) => finding.rule === "frontmatter.data-misplaced");
        expect(findings).toEqual([
            expect.objectContaining({ message: expect.stringContaining("data.material") }),
        ]);
    });

    it("does not accept the retired system category key", () => {
        expect(UNIVERSAL_KEYS.has("kbcat")).toBe(false);
    });

    it.each(["armorType", "detailMaterial", "craftCost", "craftTime"])(
        "reports %s as unknown on an unrelated SoHL type",
        (key) => {
            const findings = lintNote(note("skill", { [key]: "example" }), {
                schemas: NOTE_SCHEMAS,
            });
            expect(findings.filter((finding) => finding.message.includes(key))).toEqual([
                expect.objectContaining({ rule: "frontmatter.system-key" }),
            ]);
        },
    );

    it.each(["kbcat", "armorType", "detailMaterial", "craftCost", "craftTime"])(
        "checks %s against another system's vocabulary",
        (key) => {
            const source = { ...note("armorgear"), fm: { type: "armorgear", hm3: { [key]: "x" } } };
            const options = { schemas: NOTE_SCHEMAS, systems: { hm3: { known: [] } } };
            const findings = lintNote(source, options);
            expect(findings.filter((finding) => finding.message.includes(key))).toEqual([
                expect.objectContaining({ rule: "frontmatter.system-key" }),
            ]);
            const accepted = lintNote(source, {
                ...options,
                systems: { hm3: { known: [key] } },
            });
            expect(accepted.filter((finding) => finding.message.includes(key))).toEqual([]);
        },
    );
});

describe("NOTE_SCHEMAS covers what the package compiles", () => {
    it("declares every item type and every non-item type", () => {
        for (const type of Object.keys(ITEM_FIELDS)) {
            expect(NOTE_SCHEMAS, type).toHaveProperty(type);
        }
        for (const type of [...Object.keys(PACK_BY_TYPE), ...MAP_TYPES]) {
            expect(NOTE_SCHEMAS, type).toHaveProperty(type);
        }
    });

    it("leaves ITEM_FIELDS untouched — the builder registry holds that identity", () => {
        for (const [type, fields] of Object.entries(ITEM_FIELDS as any)) {
            expect(NOTE_SCHEMAS[type], type).not.toBe(fields);
            // …but every compiled field is still in the schema.
            const declared = new Set(
                authoredFields(NOTE_SCHEMAS[type] as any).map((f: any) => f.name),
            );
            for (const field of authoredFields(fields as any)) {
                expect(declared, `${type}.${(field as any).name}`).toContain((field as any).name);
            }
        }
    });

    it("gives every declared field a name and a description", () => {
        for (const [type, fields] of Object.entries(NOTE_SCHEMAS as any)) {
            for (const field of authoredFields(fields as any)) {
                expect((field as any).name, type).toBeTruthy();
                expect((field as any).describe, `${type}.${(field as any).name}`).toBeTruthy();
            }
        }
    });

    it("points every reference at a type the vocabulary declares", () => {
        for (const [type, fields] of Object.entries(NOTE_SCHEMAS as any)) {
            for (const field of fields as any[]) {
                if (!field.code) continue;
                expect(NOTE_SCHEMAS, `${type}.${field.name}`).toHaveProperty(field.code);
            }
        }
    });

    it("derives the classification from the declaration, so a tenth field cannot omit it", () => {
        // A `system`-block field naming a content type declares a Shortcode —
        // `code:` — never an Address, because an Address's `ref:` belongs to a
        // `data:` field's own vocabulary. A field found here still carrying the
        // old `ref:` key would silently mean an Address to nothing and a
        // Shortcode to no one, so its absence is asserted rather than assumed.
        for (const [type, fields] of Object.entries(NOTE_SCHEMAS as any)) {
            for (const field of fields as any[]) {
                expect(field.ref, `${type}.${field.name}`).toBeUndefined();
            }
        }
    });

    it("holds the converse for every `data:` field, so the two kinds cannot swap", () => {
        // A `data:` field naming a content type declares an Address — `ref:` —
        // never a Shortcode: `code:` at this position would mean nothing to
        // any reader, since only a `system`-block field is ever resolved among
        // one actor's embedded items.
        for (const type of Object.keys(NOTE_VOCABULARY as any)) {
            for (const field of dataFields(type) ?? []) {
                expect((field as any).code, `${type}.${field.name}`).toBeUndefined();
            }
        }
    });
});

describe("lintFrontmatter over an index", () => {
    it("reports each note, in path order", () => {
        const index = {
            notes: [note("sandwich"), note("baguette")],
            shortcodeHit: () => null,
        } as any;
        const r = lintFrontmatter(index, { schemas: NOTE_SCHEMAS });
        expect(r.notes).toBe(2);
        expect(r.findings).toHaveLength(2);
        expect(r.findings[0].file).toContain("baguette");
    });

    it("reports nothing for a tree of correct notes", () => {
        const index = {
            notes: [note("skill", { subType: "craft" })],
            shortcodeHit: () => ({}),
        } as any;
        expect(lintFrontmatter(index, { schemas: NOTE_SCHEMAS }).findings).toEqual([]);
    });
});

describe("checkTags — a classifying tag is queried, so a near miss is a finding", () => {
    /** A note carrying tags, as the index hands one over. */
    const tagged = (tags: string[]) => ({
        file: "/tree/place.md",
        type: "place",
        raw: `---\ntags:\n${tags.map((x) => `  - ${x}`).join("\n")}\ntype: place\n---\n`,
        fm: { type: "place", subType: "settlement", tags },
    });
    const tagFindings = (tags: string[]) =>
        lintFrontmatter({ notes: [tagged(tags)], shortcodeHit: () => ({}) } as any, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
        }).findings.filter((f: { message: string }) => f.message.startsWith('tag "'));

    it("passes a declared tag", () => {
        expect(tagFindings(["village", "fishing", "draft"])).toEqual([]);
    });

    it("passes a tag that is plainly the author's own", () => {
        // The top level is open, so an unrecognised tag is legal. Only a tag
        // close enough to a declared one to be a typo of it is reported.
        expect(tagFindings(["byzaria", "underworld", "heroes-and-knaves"])).toEqual([]);
    });

    it("reports a near miss, naming what was probably meant", () => {
        const f = tagFindings(["vilage"]);
        expect(f).toHaveLength(1);
        expect(f[0].message).toContain('"vilage"');
        expect(f[0].message).toContain('"village"');
    });

    it("reports a near miss in any group, not only a place's kind", () => {
        expect(tagFindings(["contienent"])[0].message).toContain('"continent"');
        expect(tagFindings(["drafft"])[0].message).toContain('"draft"');
        expect(tagFindings(["fortifed"])[0].message).toContain('"fortified"');
    });

    it("reports a declared tag written in the wrong case", () => {
        // A query for `village` does not find `Village`, which is the whole
        // reason the tag is checked at all.
        expect(tagFindings(["Village"])[0].message).toContain('"village"');
    });

    it("survives the early return for a type with no vocabulary entry", () => {
        // `place` declares no `data:` vocabulary, so the type-scoped checks
        // return early — the tag finding has to be raised before that.
        expect(tagFindings(["vilage"])).toHaveLength(1);
    });

    it("checks a group only on the types it applies to", () => {
        // Distance alone was wrong on every note it touched: `azravan` on a
        // faith, `barter` on an economy note and `secret` on three lore notes
        // are each a typo's distance from `caravan`, `border` and `sacred`, and
        // none is a mistake. A place's kinds are only ever a place's.
        const on = (type: string, tags: string[]) =>
            lintFrontmatter(
                {
                    notes: [
                        {
                            file: "/tree/n.md",
                            type,
                            raw: `---\ntags:\n${tags.map((x) => `  - ${x}`).join("\n")}\ntype: ${type}\n---\n`,
                            fm: { type, tags },
                        },
                    ],
                    shortcodeHit: () => ({}),
                } as any,
                { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY },
            ).findings.filter((f: { message: string }) => f.message.startsWith('tag "'));

        expect(on("lore", ["secret"])).toEqual([]);
        expect(on("affiliation", ["azravan"])).toEqual([]);
        expect(on("lore", ["barter"])).toEqual([]);
        // `draft` applies to any note, so a near miss of it is caught anywhere.
        expect(on("lore", ["drafft"])[0].message).toContain('"draft"');
    });

    it("catches a misspelt kind even beside a correct one", () => {
        expect(tagFindings(["town", "vilage"])).toHaveLength(1);
    });

    it("ignores a note with no tags, and a non-string tag", () => {
        expect(tagFindings([])).toEqual([]);
        expect(tagFindings([null as any, 3 as any])).toEqual([]);
    });
});

describe("a being's closed subtype vocabulary", () => {
    const being = (subType: string | undefined, tags: string[] = []) => ({
        file: "/tree/being.md",
        type: "being",
        raw: `---\ntype: being\n${subType ? `subType: ${subType}\n` : ""}tags:\n${tags.map((x) => `  - ${x}`).join("\n")}\n---\n`,
        fm: { type: "being", ...(subType ? { subType } : {}), tags },
    });
    const findings = (subType: string | undefined, tags: string[] = [], type = "being") =>
        lintFrontmatter(
            {
                notes: [
                    {
                        ...being(subType, tags),
                        type,
                        fm: {
                            type,
                            ...(subType ? { subType } : {}),
                            tags,
                            ...(type === "being" ? { data: { archetypes: ["warrior"] } } : {}),
                        },
                    },
                ],
                shortcodeHit: () => ({}),
            } as any,
            { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY },
        ).findings;

    it("accepts each declared subtype", () => {
        expect(findings("npc")).toEqual([]);
        expect(findings("character")).toEqual([]);
        expect(findings("creature")).toEqual([]);
    });

    it("keeps subtype optional and tags open", () => {
        expect(findings(undefined, ["character", "creature", "soldiery", "draft"])).toEqual([]);
    });

    it("rejects unknown subtypes at the subType key", () => {
        const f = findings("charcter");
        expect(f).toHaveLength(1);
        expect(f[0].severity).toBe("error");
        expect(f[0].message).toContain('"character"');
        expect(f[0].line).toBe(3);
        expect(f[0].column).toBe(1);
    });

    it("does not interpret category tags as a subtype", () => {
        expect(findings(undefined, ["charcter", "creture", "character", "creature"])).toEqual([]);
    });
});

describe("flora lore", () => {
    const findings = (subType: string) =>
        lintFrontmatter(
            {
                notes: [
                    {
                        file: "/tree/flora.md",
                        type: "lore",
                        raw: `---\ntype: lore\nsubType: ${subType}\n---\n`,
                        fm: { type: "lore", subType },
                    },
                ],
                shortcodeHit: () => ({}),
            } as any,
            { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY },
        ).findings;

    it("accepts flora and existing bestiary, but rejects an unknown subtype", () => {
        expect(findings("flora")).toEqual([]);
        expect(findings("bestiary")).toEqual([]);
        expect(findings("floras").some((finding) => finding.severity === "error")).toBe(true);
    });
});

/* -------------------------------------------------------------------- */
/*  An empty art value                                                   */
/* -------------------------------------------------------------------- */

describe("an authored empty art value", () => {
    const schemas = { skill: [] as any[] };
    const empty = (findings: Array<{ message: string }>, key: string) =>
        findings.filter((f) => new RegExp(`\`${key}: ""\``).test(f.message));

    it("is an error at the key, whose compiled document field is `img`", () => {
        const raw = '---\ntype: skill\ndata:\n  icon: ""\n---\n';
        const n = note("skill", {}, { data: { icon: "" } });
        const hit = empty(lintNote({ ...n, raw }, { schemas }), "icon");

        expect(hit).toHaveLength(1);
        expect(hit[0]).toMatchObject({ severity: "error", line: 4, column: 3 });
        expect(hit[0].message).toMatch(/remove the key/i);
        expect(hit[0].message).toMatch(/name an image/);
    });

    it("is an error for every art slot, whichever position the note writes it at", () => {
        for (const key of ["icon", "tokenIcon", "banner"]) {
            const f = empty(lintNote(note("skill", {}, { data: { [key]: "" } }), { schemas }), key);
            expect(f, key).toHaveLength(1);
            expect(f[0].severity, key).toBe("error");
        }
    });

    it("is an error under a system block too, where a note may also write it", () => {
        const f = empty(lintNote(note("skill", { icon: "" }), { schemas }), "icon");
        expect(f).toHaveLength(1);
        expect(f[0].severity).toBe("error");
    });

    it("says nothing about `null`, a named image, or an absent key", () => {
        for (const data of [{ icon: null }, { icon: "sword" }, {}]) {
            expect(empty(lintNote(note("skill", {}, { data }), { schemas }), "icon")).toHaveLength(
                0,
            );
        }
        expect(empty(lintNote(note("skill"), { schemas }), "img")).toHaveLength(0);
        expect(empty(lintNote(note("skill", {}, { img: null }), { schemas }), "img")).toHaveLength(
            0,
        );
    });

    it("says nothing about a page heading, which is not an art path", () => {
        // A page's heading is `name.full`, and a blank one there is a finding
        // of its own: a written full name is never empty.
        const findings = lintNote(note("skill", {}, { name: { full: "" } }), { schemas });

        expect(findings.filter((f) => /not a valid art value/.test(f.message))).toHaveLength(0);
        expect(findings.some((f) => /`name.full` must be a nonempty string/.test(f.message))).toBe(
            true,
        );
    });
});

/* -------------------------------------------------------------------- */
/*  A system field that merely shares a note-level field's name   */
/* -------------------------------------------------------------------- */

describe("a system field that merely shares a note-level field's name", () => {
    /** The empty-art finding, whichever position provoked it. */
    const inertArt = (findings: Array<{ message: string }>) =>
        findings.filter((f) => /not a valid art value/.test(f.message));

    it("says nothing about an affiliation whose office has no style of address", () => {
        // `sohl.title` on an affiliation is the style of address the office
        // carries — "Ajaw", "Warden" — and `""` is the ordinary way to say an
        // office carries none. Twenty-eight `sohl-kethira-basic` affiliations
        // are in this state and every one of them was reported.
        const findings = lintNote(note("affiliation", { title: "" }), { schemas: NOTE_SCHEMAS });

        expect(findings.filter((f) => /title/.test(f.message))).toHaveLength(0);
    });

    it("still resolves through the block for a key no type claims", () => {
        // `icon` is an art slot and no shipped type declares a system field of
        // that name, so nothing competes for the spelling and a `sohl.icon: ""`
        // answers for the note's own art.
        const findings = lintNote(note("skill", { icon: "" }), { schemas: NOTE_SCHEMAS });

        expect(inertArt(findings)).toHaveLength(1);
    });

    it("reads the declaration rather than the field name", () => {
        // The mechanism is `topLevelMeans`, which `resolveFieldValue` already
        // honours — so the linter and the resolver agree about the one field
        // that declares it, and a hardcoded `title` would not have said so.
        const title = ITEM_FIELDS.affiliation.find((field) => field.name === "title") as any;

        expect(title.topLevelMeans).toBeTruthy();
    });

    it("applies to the art fields too, where a type claims the block key", () => {
        // An art slot is checked the same way. No shipped type declares a
        // system field of any slot's name today — which is why `sohl.icon: ""`
        // still answers for the art check, the emitter reading the block first
        // — so the exemption is exercised with a declaration of its own, and
        // the next such collision must not need this fixed a second time.
        const schemas = {
            widget: [
                {
                    name: "icon",
                    to: "icon",
                    ...STRING,
                    default: "",
                    topLevelMeans: "the note's own artwork, not the widget's stamped badge",
                    describe: "The badge a widget is stamped with.",
                },
            ],
        } as any;
        const art = (findings: Array<{ message: string }>) =>
            findings.filter((f) => /`icon: ""`/.test(f.message));

        expect(art(lintNote(note("widget", { icon: "" }), { schemas }))).toHaveLength(0);
        expect(art(lintNote(note("widget", {}, { data: { icon: "" } }), { schemas }))).toHaveLength(
            1,
        );
    });
});

describe("two embedded items denoting one entity", () => {
    /** `lintNote` returns early on a type no schema declares, so give it one. */
    const BEING_SCHEMA = { being: [] } as any;

    /** YAML flow form of one entry, so the fence matches the parsed frontmatter. */
    const flow = (entry: Record<string, any>): string =>
        `{ ${Object.entries(entry)
            .map(([k, v]) => `${k}: ${v && typeof v === "object" ? flow(v) : v}`)
            .join(", ")} }`;

    /** A being note whose `sohl.items` is spelled out in the fence, so findings can be located. */
    const being = (entries: Array<Record<string, any>>) => ({
        file: "/tree/being.md",
        type: "being",
        raw:
            `---\ntype: being\nsohl:\n  items:\n` +
            entries.map((e) => `    - ${flow(e)}\n`).join("") +
            `---\n`,
        fm: { type: "being", sohl: { items: entries } },
    });

    const dup = (findings: Array<{ message: string }>) =>
        findings.filter((f) => f.message.includes("is already the shortcode of"));

    const lint = (entries: Array<Record<string, any>>) =>
        dup(lintNote(being(entries), { schemas: BEING_SCHEMA }));

    it("reports two entries that inherit one template's shortcode", () => {
        const findings = lint([
            { shortcode: "swim", type: "skill" },
            { shortcode: "swim", type: "skill" },
        ]);
        expect(messages(findings)).toContain('"skill:swim" is already the shortcode of');
    });

    it("points at the later entry and names the earlier one", () => {
        const [finding] = lint([
            { shortcode: "swim", type: "skill" },
            { shortcode: "swim", type: "skill" },
        ]) as any[];
        // The fence's line 1 is `---`, so the second entry is the file's line 6.
        expect(finding.line).toBe(6);
        expect(finding.message).toContain("sohl.items[0]");
        expect(finding.severity).toBe("error");
    });

    it("explains that a top-level shortcode only selects a template", () => {
        const [finding] = lint([
            { shortcode: "swim", type: "skill" },
            { shortcode: "swim", type: "skill" },
        ]) as any[];
        expect(finding.message).toContain("never reaches the document");
    });

    it("accepts a second instance that overrides `system.shortcode`", () => {
        expect(
            lint([
                { shortcode: "Dgr", type: "weapongear" },
                { shortcode: "Dgr", type: "weapongear", system: { shortcode: "Dgr2" } },
            ]),
        ).toHaveLength(0);
    });

    it("keys on the pair, so two types may share a shortcode", () => {
        expect(
            lint([
                { shortcode: "swim", type: "skill" },
                { shortcode: "swim", type: "miscgear" },
            ]),
        ).toHaveLength(0);
    });

    it("leaves an entry naming no key to the compiler", () => {
        expect(lint([{ type: "skill" }, { type: "skill" }])).toHaveLength(0);
    });

    it("catches a stand-alone entry colliding with a template instance", () => {
        const findings = lint([
            { shortcode: "sting", type: "skill" },
            { type: "skill", system: { shortcode: "sting" } },
        ]);
        expect(messages(findings)).toContain('"skill:sting" is already the shortcode of');
    });

    it("says nothing about a note with no items", () => {
        expect(
            dup(
                lintNote(
                    {
                        file: "/t/x.md",
                        type: "being",
                        raw: "---\n---\n",
                        fm: { type: "being", sohl: {} },
                    },
                    { schemas: BEING_SCHEMA },
                ),
            ),
        ).toHaveLength(0);
    });
});

describe("affiliation domains", () => {
    it("is an undeclared data key, reported at the key's own line", () => {
        const affiliation = {
            file: "/tree/affiliation.md",
            type: "affiliation",
            raw: "---\ntype: affiliation\ndata:\n  domains: [old-place]\n---\n",
            fm: { type: "affiliation", subType: "polity", data: { domains: ["old-place"] } },
        };
        const findings = lintNote(affiliation, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
        });
        const hit = findings.find((f: any) => f.message.includes('"domains" is not'));
        expect(hit).toMatchObject({ severity: "error", line: 4 });
        expect(dataFields("affiliation")?.some((field) => field.name === "domains")).toBe(false);
    });
    it("does not admit domains on a place", () => {
        const findings = lintNote(note("place", {}, { data: { domains: [] } }), {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
        });
        expect(messages(findings)).toContain('"domains" is not');
    });
});

describe("frontmatter diagnostic exceptions", () => {
    it("suppresses only the selected rule and verified note", () => {
        const makeNote = (shortcode: string, address: string) => ({
            file: `/tree/${shortcode}.md`,
            address,
            type: "lore",
            raw: `---\ntype: lore\nshortcode: ${shortcode}\nname:\n  full: ''\n  sort: ''\n---\n`,
            fm: { type: "lore", shortcode, name: { full: "", sort: "" } },
        });
        const notes = [
            makeNote("one", "demo-note-lore-one"),
            makeNote("two", "demo-note-lore-two"),
            makeNote("three", "demo-note-lore-wrong"),
        ];
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...FRONTMATTER_RULES]),
            contentPackage: "demo",
            entries: [
                {
                    rule: "frontmatter.name-full",
                    address: "demo-note-lore-one",
                    reason: "Example.",
                },
            ],
        });
        const result = lintFrontmatter({ notes, contentPackage: "demo", types: ["lore"] } as any, {
            schemas: { lore: [] } as any,
            references: false,
            exceptionTracker: tracker,
        });
        const relevant = result.findings.filter((finding) =>
            finding.rule?.startsWith("frontmatter.name-"),
        );
        expect(relevant.map(({ file, rule, address }) => [file, rule, address])).toEqual([
            ["/tree/one.md", "frontmatter.name-sort", "demo-note-lore-one"],
            ["/tree/three.md", "frontmatter.name-full", undefined],
            ["/tree/three.md", "frontmatter.name-sort", undefined],
            ["/tree/two.md", "frontmatter.name-full", "demo-note-lore-two"],
            ["/tree/two.md", "frontmatter.name-sort", "demo-note-lore-two"],
        ]);
        expect(tracker.counts()).toEqual([1]);
    });
});

describe("anchored data references", () => {
    it("codes list entries and map keys and values with the verified source note", () => {
        const makeNote = (shortcode: string, address: string) => ({
            file: `/tree/${shortcode}.md`,
            address,
            type: "lore",
            raw: `---\ntype: lore\nshortcode: ${shortcode}\ndata:\n  links: [place-town#section]\n  keyed:\n    place-town#section: value\n  values:\n    first: place-town#section\n---\n`,
            fm: {
                type: "lore",
                shortcode,
                data: {
                    links: ["place-town#section"],
                    keyed: { "place-town#section": "value" },
                    values: { first: "place-town#section" },
                },
            },
        });
        const notes = [
            makeNote("one", "demo-note-lore-one"),
            makeNote("two", "demo-note-lore-two"),
            makeNote("three", "demo-note-lore-wrong"),
        ];
        const vocabulary = {
            lore: {
                data: [
                    { name: "links", kind: "list", entryKind: "address" },
                    { name: "keyed", kind: "map", keyKind: "address" },
                    { name: "values", kind: "map", entryKind: "address" },
                ],
            },
        };
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...FRONTMATTER_RULES, ...CONTENT_INDEX_RULES]),
            contentPackage: "demo",
            entries: [
                {
                    rule: "content.address-anchor",
                    address: "demo-note-lore-one",
                    reason: "Example.",
                },
            ],
        });
        const result = lintFrontmatter(
            { notes, contentPackage: "demo", types: ["lore", "place"] } as any,
            {
                schemas: { lore: [] } as any,
                vocabulary,
                references: false,
                exceptionTracker: tracker,
            },
        );
        const anchors = result.findings.filter(
            (finding) => finding.rule === "content.address-anchor",
        );
        expect(anchors).toHaveLength(6);
        expect(
            anchors
                .filter((finding) => finding.file === "/tree/two.md")
                .map((finding) => finding.address),
        ).toEqual(["demo-note-lore-two", "demo-note-lore-two", "demo-note-lore-two"]);
        expect(
            anchors
                .filter((finding) => finding.file === "/tree/three.md")
                .map((finding) => finding.address),
        ).toEqual([undefined, undefined, undefined]);
        expect(tracker.counts()).toEqual([3]);
    });
});

describe("additional frontmatter diagnostic exceptions", () => {
    it("suppresses only the selected subtype condition on the selected note", () => {
        const makeNote = (shortcode: string, subType: string, address: string) => ({
            file: `/tree/${shortcode}.md`,
            address,
            type: "lore",
            raw: `---\ntype: lore\nshortcode: ${shortcode}\nsubType: ${subType}\n---\n`,
            fm: { type: "lore", shortcode, subType },
        });
        const notes = [
            makeNote("one", "invalid", "demo-note-lore-one"),
            makeNote("two", "invalid", "demo-note-lore-two"),
            makeNote("three", "bad-value", "demo-note-lore-wrong"),
        ];
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...FRONTMATTER_MORE_RULES]),
            contentPackage: "demo",
            entries: [
                {
                    rule: "frontmatter.subtype-unknown",
                    address: "demo-note-lore-one",
                    reason: "Example.",
                },
            ],
        });
        const result = lintFrontmatter({ notes, contentPackage: "demo", types: ["lore"] } as any, {
            schemas: { lore: [] } as any,
            vocabulary: { lore: { subTypes: ["valid"] } },
            references: false,
            exceptionTracker: tracker,
        });
        const findings = result.findings.filter((finding) =>
            finding.rule?.startsWith("frontmatter.subtype-"),
        );
        expect(findings.map(({ file, rule, address }) => [file, rule, address])).toEqual([
            ["/tree/three.md", "frontmatter.subtype-charset", undefined],
            ["/tree/two.md", "frontmatter.subtype-unknown", "demo-note-lore-two"],
        ]);
        expect(tracker.counts()).toEqual([1]);
    });
});

describe("vehicle text entry diagnostics", () => {
    it("keeps malformed vehicle text entries separate from shortcode exceptions", () => {
        const makeVehicle = (shortcode: string) => ({
            file: `/tree/${shortcode}.md`,
            type: "vehicle",
            address: `demo-sohl-vehicle-${shortcode}`,
            raw: `---\ntype: vehicle\nshortcode: ${shortcode}\ndata:\n  locomotion: [{mode: floating}]\n  role: [{kind: merchant}]\n  codes: {bad-code: value}\n---\n`,
            fm: {
                type: "vehicle",
                shortcode,
                data: {
                    locomotion: [{ mode: "floating" }],
                    role: [{ kind: "merchant" }],
                    codes: { "bad-code": "value" },
                },
            },
        });
        const vehicleVocabulary = {
            ...NOTE_VOCABULARY,
            vehicle: {
                ...NOTE_VOCABULARY.vehicle,
                data: [
                    ...NOTE_VOCABULARY.vehicle.data,
                    { name: "codes", kind: "map", keyKind: "shortcode" },
                ],
            },
        };
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry([...FRONTMATTER_MORE_RULES]),
            contentPackage: "demo",
            entries: [
                {
                    rule: "frontmatter.reference-shortcode",
                    address: "demo-sohl-vehicle-one",
                    reason: "Example.",
                },
            ],
        });
        const result = lintFrontmatter(
            {
                notes: [makeVehicle("one"), makeVehicle("two")],
                contentPackage: "demo",
                types: ["vehicle"],
            } as any,
            {
                schemas: NOTE_SCHEMAS,
                vocabulary: vehicleVocabulary,
                references: false,
                exceptionTracker: tracker,
            },
        );
        const findings = result.findings.filter((finding) =>
            ["frontmatter.entry-string", "frontmatter.reference-shortcode"].includes(finding.rule),
        );
        expect(
            findings.filter((finding) => finding.rule === "frontmatter.entry-string"),
        ).toHaveLength(4);
        expect(
            findings
                .filter((finding) => finding.rule === "frontmatter.entry-string")
                .every((finding) => finding.message.includes("should be a string")),
        ).toBe(true);
        expect(
            findings
                .filter((finding) => finding.rule === "frontmatter.reference-shortcode")
                .map((finding) => finding.address),
        ).toEqual(["demo-sohl-vehicle-two"]);
        expect(tracker.counts()).toEqual([1]);
    });
});

it("names the declared reference type when a note-only address names a native item", () => {
    const skill = NOTE_VOCABULARY.skill;
    const vocabulary = {
        ...NOTE_VOCABULARY,
        skill: {
            ...skill,
            data: skill.data.map((field) =>
                field.name === "parent" ? { ...field, ref: "place", accepts: ["place"] } : field,
            ),
        },
    };
    const findings = lintNote(note("skill", {}, { data: { parent: "demo-sohl-place-common" } }), {
        schemas: NOTE_SCHEMAS,
        vocabulary,
        addressContext: { package: "demo" },
    } as any);
    expect(findings).toEqual(
        expect.arrayContaining([
            expect.objectContaining({
                rule: "content.address-note-system",
                message: expect.stringContaining("names a place note, not a native Item"),
            }),
        ]),
    );
});

describe("Rómandon name warnings", () => {
    const check = (name: object, type = "lore", subType = "culture", lang = "vil") =>
        lintNote({ ...note(type, {}, { name, subType }), lang }, {
            schemas: { [type]: [] },
            languages: ["vil"],
        } as any).filter((finding) => finding.rule === "frontmatter.name-romandon");

    it("checks language forms and demonyms, but leaves an English title and aliases alone", () => {
        const findings = check({
            full: "City",
            en: ["County"],
            demonym: "Corlen",
            vil: ["Pracchan", "Kûrbúl"],
        });
        expect(findings).toHaveLength(3);
        expect(findings.every((finding) => finding.severity === "warning")).toBe(true);
    });

    it("checks a full title equal to a language form, and beings with an in-world language", () => {
        expect(check({ full: "Corlen", vil: ["Corlen"] })).toHaveLength(2);
        expect(check({ given: "Corlen" }, "being", "character", "vil")).toHaveLength(1);
        expect(check({ given: "Corlen" }, "being", "character", "en")).toHaveLength(0);
        expect(check({ vil: ["Corlen"] }, "skill", "craft")).toHaveLength(0);
    });

    it.each(["Khaǎan", "Kâan", "Kàra", "Kaü", "Káira", "Kò\u0301ra", "Siy", "Kaya"])(
        "accepts %s",
        (form) => {
            expect(check({ vil: [form] })).toHaveLength(0);
        },
    );

    it.each([
        "Corlen",
        "Xara",
        "Germeryt",
        "Ilmy-Za",
        "Kûrbúl",
        "Kêra",
        "Kära",
        "Kálá",
        "Kǎaǐi",
        "Ká'lé",
        "Kara😀",
    ])("warns for %s", (form) => {
        expect(check({ vil: [form] })).toHaveLength(1);
    });
});
