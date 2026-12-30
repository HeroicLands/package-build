/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { checkDatedOffices } from "../engine/office-holders.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { checkDataKeys } from "../engine/data-keys.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

function roster(offices: unknown, people: Record<string, object> = {}) {
    const note = { file: "Guild.md", raw: "", fm: { data: { governance: { offices } } } };
    const index = {
        contentPackage: "thalorna",
        types: new Set(["being"]),
        packages: new Set(["thalorna"]),
        notes: [{ fm: { type: "place", data: { year: { days: 365 } } } }],
        addressHit: (address: string) => people[address],
    };
    // What a roster holds is the inner-key check's, read from the
    // declaration; what its holders and dates mean is `checkDatedOffices`'.
    return [
        ...checkDataKeys(note, dataFields("affiliation")),
        ...checkDatedOffices(note, { index }),
    ];
}

describe("dated office holders", () => {
    it("checks each office holder level against its own ladder", () => {
        const raw = `---
type: affiliation
data:
  governance:
    ranks:
      - { level: 0, title: Excluded, description: Excluded. }
      - { level: 1, title: Member, description: Member. }
      - { level: 2, title: Bishop, description: Bishop. }
    offices:
      Presiding Bishop:
        description: Chairs the synod.
        heldBy: 2
      Abbot:
        description: Leads the abbey.
        heldBy: 4
---
`;
        const note = {
            file: "guild.md",
            raw,
            fm: {
                type: "affiliation",
                data: {
                    governance: {
                        ranks: [
                            { level: 0, title: "Excluded", description: "Excluded." },
                            { level: 1, title: "Member", description: "Member." },
                            { level: 2, title: "Bishop", description: "Bishop." },
                        ],
                        offices: {
                            "Presiding Bishop": { description: "Chairs the synod.", heldBy: 2 },
                            Abbot: { description: "Leads the abbey.", heldBy: 4 },
                            Member: "A post.",
                        },
                    },
                },
            },
        };
        const findings = [
            ...checkDataKeys(note, dataFields("affiliation")),
            ...checkDatedOffices(note),
        ];
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ file: "guild.md", line: 15, severity: "error" });
        expect(findings[0].message).toContain("4");
        expect(findings[0].message).toContain("Abbot");
    });

    it("rejects a stated null or blank holder rung while allowing omission", () => {
        for (const value of [null, "", "  "]) {
            const note = {
                file: "guild.md",
                raw: "",
                fm: {
                    data: {
                        governance: {
                            ranks: [{ level: 1, title: "Member", description: "Member." }],
                            offices: { Leader: { description: "Leads.", heldBy: value } },
                        },
                    },
                },
            };
            const findings = [
                ...checkDataKeys(note, dataFields("affiliation")),
                ...checkDatedOffices(note),
            ];
            expect(findings.map((finding) => finding.message)).toContainEqual(
                expect.stringContaining("heldBy"),
            );
        }
        const omitted = {
            file: "guild.md",
            raw: "",
            fm: {
                data: {
                    governance: {
                        ranks: [{ level: 1, title: "Member", description: "Member." }],
                        offices: { Leader: { description: "Leads." } },
                    },
                },
            },
        };
        expect([
            ...checkDataKeys(omitted, dataFields("affiliation")),
            ...checkDatedOffices(omitted),
        ]).toEqual([]);
    });

    it("validates the optional rung as an integer", () => {
        const note = {
            file: "guild.md",
            raw: "",
            fm: {
                type: "affiliation",
                data: {
                    governance: {
                        ranks: [{ level: 1 }],
                        offices: { Leader: { description: "Leads.", heldBy: "bishop" } },
                    },
                },
            },
        };
        const findings = checkDataKeys(note, dataFields("affiliation"));
        expect(findings.map((finding) => finding.message)).toContainEqual(
            expect.stringContaining("heldBy"),
        );
    });

    it("runs from the note linter's affiliation vocabulary", () => {
        const note = {
            file: "Guild.md",
            raw: "---\nshortcode: guild\ntype: affiliation\n---\n",
            fm: {
                shortcode: "guild",
                type: "affiliation",
                name: { full: "Guild" },
                data: {
                    governance: { offices: { Chancellor: { description: "Keeper", holder: [] } } },
                },
            },
        };
        const findings = lintNote(note, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            index: { notes: [], contentPackage: "thalorna" },
        });
        expect(findings.map((f) => f.message)).toContainEqual(
            expect.stringContaining(
                '"holder" is not a key of `data.governance.offices.Chancellor`; it takes only `description`, `heldBy`, `holders`. Did you mean "holders"?',
            ),
        );
    });

    it("keeps string descriptions and living current holders valid", () => {
        expect(roster({ Chancellor: "Keeps the seal." })).toEqual([]);
        expect(
            roster(
                {
                    Chancellor: {
                        description: "Keeps the seal.",
                        holders: [{ being: "being-aran", start: "720.1" }],
                    },
                },
                { "thalorna-note-being-aran": { fm: { data: {} } } },
            ),
        ).toEqual([]);
    });

    it("rejects dated and unknown deaths for current claims", () => {
        for (const died of ["719.100", "unknown"])
            expect(
                roster(
                    {
                        Chancellor: {
                            description: "Keeps the seal.",
                            holders: [{ being: "being-aran", start: "720.1" }],
                        },
                    },
                    { "thalorna-note-being-aran": { fm: { data: { died } } } },
                ).map((f) => f.message),
            ).toEqual([expect.stringContaining("current holder")]);
    });

    it("reports misspelled keys, missing beings, reversed and overlapping terms", () => {
        const findings = roster(
            {
                Chancellor: {
                    description: "Keeps the seal.",
                    holder: [],
                    holders: [
                        { being: "being-aran", start: "720.200", end: "720.100", unknown: true },
                        { being: "being-mara", start: "720.150", end: "720.250" },
                    ],
                },
            },
            { "thalorna-note-being-aran": { fm: { data: {} } } },
        );
        const messages = findings.map((f) => f.message);
        expect(messages).toContainEqual(
            expect.stringContaining(
                '"holder" is not a key of `data.governance.offices.Chancellor`',
            ),
        );
        expect(messages).toContainEqual(
            expect.stringContaining(
                '"unknown" is not a key of `data.governance.offices.Chancellor.holders[0]`',
            ),
        );
        expect(messages).toContainEqual(expect.stringContaining("does not resolve"));
        expect(messages).toContainEqual(expect.stringContaining("ends before its start"));
    });

    it("rejects overlapping terms unless one is contested", () => {
        const people = {
            "thalorna-note-being-aran": { fm: { data: {} } },
            "thalorna-note-being-mara": { fm: { data: {} } },
        };
        const holders = [
            { being: "being-aran", start: "720.100", end: "720.200" },
            { being: "being-mara", start: "720.150", end: "720.250" },
        ];
        const offices = { Chancellor: { description: "Keeps the seal.", holders } };
        expect(roster(offices, people).map((f) => f.message)).toEqual([
            expect.stringContaining("overlapping holder terms"),
        ]);
        holders[0].contested = true;
        expect(roster(offices, people)).toEqual([]);
    });
});
