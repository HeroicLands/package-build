/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import YAML from "yaml";
import { describe, expect, it } from "vitest";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { P1A_FRONTMATTER_RULES } from "../engine/rules-p1a-frontmatter.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

type Fm = Record<string, any>;

const region = (features: unknown, subType = "region"): Fm => ({
    type: "place",
    subType,
    shortcode: "ashlands",
    data: { features },
});
const SHOULETH: Fm = { type: "place", subType: "feature", shortcode: "shouleth", data: {} };

function lint(fms: Fm[], languages?: string[]) {
    const notes = fms.map((fm) => ({
        file: `${fm.shortcode}.md`,
        raw: `---\n${YAML.stringify(fm)}---\nText.\n`,
        type: fm.type,
        fm,
    }));
    const index = {
        contentPackage: "sohl",
        types: new Set(["place"]),
        packages: new Set(["sohl"]),
        notes,
        addressHit: (key: string) =>
            notes.find((note) => key === `sohl-note-${note.type}-${note.fm.shortcode}`),
    };
    return lintFrontmatter(index, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        languages,
    }).findings.filter((finding: any) => finding.file === "ashlands.md");
}
const about = (findings: any[]) =>
    findings.filter(
        (finding) =>
            String(finding.rule).startsWith("place.feature-") ||
            String(finding.message).includes("data.features"),
    );

describe("region features", () => {
    it("declares data.features on place notes and registers its rules", () => {
        expect(dataFields("place").some((field: any) => field.name === "features")).toBe(true);
        const codes = P1A_FRONTMATTER_RULES.map((rule: any) => rule.code);
        for (const code of [
            "place.feature-scope",
            "place.feature-kind",
            "place.feature-name",
            "place.feature-shortcode",
        ])
            expect(codes).toContain(code);
    });

    it("accepts a row whose kind is on no list and whose shortcode is left out", () => {
        const findings = lint(
            [
                region([
                    { kind: "star-well", name: { en: "The Star Well" } },
                    { kind: "volcano", name: { tant: ["Shouleth"] }, description: "A cone." },
                ]),
            ],
            ["tant"],
        );
        expect(about(findings)).toEqual([]);
    });

    it("resolves a shortcode to a place note and warns when it names none", () => {
        const resolved = lint([
            region([{ kind: "volcano", name: { en: "Shouleth" }, shortcode: "shouleth" }]),
            SHOULETH,
        ]);
        expect(about(resolved)).toEqual([]);
        const unresolved = about(
            lint([region([{ kind: "volcano", name: { en: "Shouleth" }, shortcode: "nowhere" }])]),
        );
        expect(unresolved.map((finding) => [finding.rule, finding.severity])).toEqual([
            ["place.feature-shortcode", "warning"],
        ]);
    });

    it("warns when a kind is not a slug", () => {
        for (const kind of ["Hot Spring", "hot_spring", "very-tall-peak"]) {
            const findings = about(lint([region([{ kind, name: { en: "Steam" } }])]));
            expect(
                findings.map((finding) => [finding.rule, finding.severity]),
                kind,
            ).toEqual([["place.feature-kind", "warning"]]);
        }
    });

    it("warns about a name that is not a map of declared codes to names", () => {
        const empty = about(lint([region([{ kind: "lake", name: {} }])]));
        expect(empty.map((finding) => finding.rule)).toEqual(["place.feature-name"]);

        const code = about(lint([region([{ kind: "lake", name: { tant: "Mere" } }])]));
        expect(code.map((finding) => finding.rule)).toEqual(["place.feature-name"]);
        expect(about(lint([region([{ kind: "lake", name: { tant: "Mere" } }])], ["tant"]))).toEqual(
            [],
        );

        const forms = about(lint([region([{ kind: "lake", name: { en: ["Mere", ""] } }])]));
        expect(forms.map((finding) => finding.rule)).toEqual(["place.feature-name"]);

        const entry = about(lint([region([{ kind: "lake", name: { en: ["Mere", 5] } }])]));
        expect(entry.map((finding) => [finding.rule, finding.severity])).toEqual([
            ["data-key.shape", "warning"],
        ]);

        const scalar = about(lint([region([{ kind: "lake", name: "Mere" }])]));
        expect(scalar.map((finding) => [finding.rule, finding.severity])).toEqual([
            ["data-key.shape", "warning"],
        ]);
    });

    it("reports every shape problem as a warning, never an error", () => {
        const findings = about(
            lint([
                region([
                    { name: { en: "Nameless" } },
                    { kind: "ford", name: { en: "Ford" }, depth: 3 },
                    { kind: 7, name: { en: "Seven" } },
                    "a bare string",
                ]),
            ]),
        );
        expect(findings.map((finding) => finding.rule).sort()).toEqual([
            "data-key.required",
            "data-key.shape",
            "data-key.shape",
            "data-key.unknown",
        ]);
        expect(findings.every((finding) => finding.severity === "warning")).toBe(true);

        const notList = about(lint([region({ kind: "lake" })]));
        expect(notList.map((finding) => [finding.rule, finding.severity])).toEqual([
            ["frontmatter.data-field-shape", "warning"],
        ]);
    });

    it("warns when a place that is not a region lists features", () => {
        const findings = about(
            lint([region([{ kind: "well", name: { en: "Well" } }], "settlement")]),
        );
        expect(findings.map((finding) => [finding.rule, finding.severity])).toEqual([
            ["place.feature-scope", "warning"],
        ]);
    });
});
