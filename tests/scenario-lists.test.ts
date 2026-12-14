/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { noteInfobox } from "../engine/infobox.mjs";

const context = { package: "demo", system: "note" };
const targets = new Map([
    ["demo-note-lore-letter", { name: "The Letter", file: "letter.md" }],
    ["demo-note-lore-moss", { name: "Grey Moss", file: "moss.md" }],
    ["foreign-note-lore-oath", { name: "The Oath", file: "oath.md" }],
    ["demo-note-being-wolf", { name: "Wolf", file: "wolf.md" }],
    ["demo-note-weapongear-spear", { name: "Spear", file: "spear.md" }],
    ["demo-note-concoctiongear-salve", { name: "Salve", file: "salve.md" }],
    ["foreign-note-miscgear-rope", { name: "Rope", file: "rope.md" }],
    ["demo-note-affliction-fever", { name: "Fever", file: "fever.md" }],
]);
const index = {
    contentPackage: "demo",
    packages: new Set(["demo", "foreign"]),
    types: new Set(Object.keys(NOTE_VOCABULARY)),
    referenceTargets: targets,
    addressHit: (key: string) => targets.get(key),
};

function check(lore: unknown, key = "lore") {
    const fm = {
        type: "scenario",
        subType: "adventure",
        shortcode: "raid",
        data: { [key]: lore },
    };
    const raw = `---\n${stringify(fm)}---\n`;
    return {
        raw,
        findings: lintNote(
            { file: "raid.md", fm, raw },
            {
                schemas: ENGINE_NOTE_SCHEMAS,
                vocabulary: NOTE_VOCABULARY,
                addressContext: context,
                index,
            },
        ),
    };
}

const resolve = (ref: any) => {
    const key =
        typeof ref === "string" ? ref : `${ref.package}-${ref.system}-${ref.type}-${ref.shortcode}`;
    const found = targets.get(key);
    return found ? { name: found.name, url: `/${found.file}` } : undefined;
};

function infoboxRow(data: object, label: string) {
    const box = noteInfobox(
        {
            type: "scenario",
            subType: "adventure",
            shortcode: "raid",
            name: { full: "The Raid" },
            data,
        },
        { resolve },
    );
    return box.sections
        .flatMap((section: any) => section.rows ?? [])
        .find((row: any) => row.label === label);
}

describe("a scenario's lore", () => {
    it("is declared on scenario notes as a list of lore Addresses, like the cast", () => {
        const fields = dataFields("scenario");
        const lore = fields.find((f: any) => f.name === "lore");
        const cast = fields.find((f: any) => f.name === "cast");
        expect(lore).toMatchObject({
            kind: cast.kind,
            entryKind: cast.entryKind,
            ref: "lore",
            accepts: ["lore"],
        });
    });

    it("accepts lore notes of this package and a declared dependency", () => {
        expect(
            check(["lore-letter", "demo-note-lore-moss", "foreign-note-lore-oath"]).findings,
        ).toEqual([]);
    });

    it("accepts a repeated entry", () => {
        expect(check(["lore-letter", "lore-letter"]).findings).toEqual([]);
    });

    it("accepts an empty list", () => {
        expect(check([]).findings).toEqual([]);
    });

    it("refuses an unresolved Address and a note of another type at the entry", () => {
        const { raw, findings } = check(["lore-missing", "being-wolf"]);
        expect(findings).toHaveLength(2);
        for (const [value, rule] of [
            ["lore-missing", "frontmatter.address-unresolved"],
            ["being-wolf", "content.address-type"],
        ]) {
            const finding = findings.find((f: any) => f.rule === rule);
            expect(finding, rule).toBeDefined();
            expect(finding.message).toContain("data.lore");
            expect(raw.split("\n")[finding.line - 1].slice(finding.column - 1)).toBe(value);
        }
    });

    it("shows the listed lore as linked rows in the scenario's note infobox", () => {
        expect(
            infoboxRow({ lore: ["demo-note-lore-letter", "demo-note-lore-moss"] }, "Lore"),
        ).toEqual({
            label: "Lore",
            kind: "links",
            value: [
                { text: "The Letter", url: "/letter.md" },
                { text: "Grey Moss", url: "/moss.md" },
            ],
        });
    });
});

describe("a scenario's items", () => {
    it("is declared on scenario notes as a list of gear Addresses, like the cast", () => {
        const fields = dataFields("scenario");
        const items = fields.find((f: any) => f.name === "items");
        const cast = fields.find((f: any) => f.name === "cast");
        expect(items).toMatchObject({ kind: cast.kind, entryKind: cast.entryKind });
        expect(items.accepts).toEqual([
            "weapongear",
            "armorgear",
            "containergear",
            "miscgear",
            "projectilegear",
            "concoctiongear",
        ]);
    });

    it("accepts gear notes of this package and a declared dependency", () => {
        expect(
            check(
                [
                    "weapongear-spear",
                    "demo-note-concoctiongear-salve",
                    "foreign-note-miscgear-rope",
                ],
                "items",
            ).findings,
        ).toEqual([]);
    });

    it("accepts a repeated entry", () => {
        expect(check(["weapongear-spear", "weapongear-spear"], "items").findings).toEqual([]);
    });

    it("accepts an empty list", () => {
        expect(check([], "items").findings).toEqual([]);
    });

    it("refuses an unresolved Address and a note that is not gear at the entry", () => {
        const { raw, findings } = check(
            ["weapongear-missing", "affliction-fever", "lore-letter"],
            "items",
        );
        expect(findings).toHaveLength(3);
        for (const [value, rule] of [
            ["weapongear-missing", "frontmatter.address-unresolved"],
            ["affliction-fever", "content.address-type"],
            ["lore-letter", "content.address-type"],
        ]) {
            const finding = findings.find(
                (f: any) =>
                    f.rule === rule && raw.split("\n")[f.line - 1].slice(f.column - 1) === value,
            );
            expect(finding, value).toBeDefined();
            expect(finding.message).toContain("data.items");
        }
    });

    it("shows the listed gear as linked rows in the scenario's note infobox", () => {
        expect(
            infoboxRow(
                { items: ["demo-note-weapongear-spear", "foreign-note-miscgear-rope"] },
                "Items",
            ),
        ).toEqual({
            label: "Items",
            kind: "links",
            value: [
                { text: "Spear", url: "/spear.md" },
                { text: "Rope", url: "/rope.md" },
            ],
        });
    });
});
