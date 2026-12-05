/* SPDX-License-Identifier: GPL-3.0-or-later */
import { expect, it } from "vitest";
import { checkAffiliationRankFloor, checkRankLadder } from "../engine/rank-ladder.mjs";
import { checkDatedOffices } from "../engine/office-holders.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { AFFILIATION_OFFICE_RULES } from "../engine/rules-affiliation-office.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

it("distinguishes missing and duplicate ladder levels", () => {
    const note = {
        file: "guild.md",
        fm: {
            type: "affiliation",
            data: {
                governance: {
                    ranks: [
                        { level: 2, title: "A" },
                        { level: 2, title: "B" },
                    ],
                },
            },
        },
    };
    expect(checkAffiliationRankFloor(note).map((f) => f.rule)).toEqual([
        "affiliation.rank-member-missing",
        "affiliation.rank-excluded-missing",
    ]);
    expect(checkRankLadder(note).map((f) => f.rule)).toEqual(["affiliation.rank-level-duplicate"]);
    expect(checkAffiliationRankFloor({ ...note, fm: { type: "affiliation" } })[0].rule).toBe(
        "affiliation.rank-floor-missing",
    );
});

it("keeps an office roster from revealing secret membership even under an exception", () => {
    const address = "sample-sohl-affiliation-guild";
    const note = {
        file: "guild.md",
        address,
        raw: "",
        fm: {
            type: "affiliation",
            shortcode: "guild",
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Excluded", description: "Excluded" },
                        { level: 1, title: "Member", description: "Member" },
                    ],
                    offices: {
                        Keeper: {
                            description: "Keeps records.",
                            holders: [{ being: "being-hero" }],
                        },
                    },
                },
            },
        },
    };
    const target = { fm: { data: { affiliations: { "affiliation-guild": { secret: true } } } } };
    const index = {
        notes: [note],
        contentPackage: "sample",
        types: new Set(["being", "affiliation"]),
        packages: new Set(["sample"]),
        addressHit: () => target,
    };
    expect(checkDatedOffices(note, { index }).map((f) => f.rule)).toContain(
        "affiliation.office-holder-secret",
    );
    const tracker = createExceptionTracker({
        rules: createDiagnosticRuleRegistry(AFFILIATION_OFFICE_RULES),
        contentPackage: "sample",
        entries: [
            {
                rule: "affiliation.office-holder-secret",
                address: "affiliation-guild",
                reason: "Documented",
            },
        ],
    });
    const result = lintFrontmatter(index, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        exceptionTracker: tracker,
        references: true,
    });
    expect(result.findings).toContainEqual(
        expect.objectContaining({ rule: "affiliation.office-holder-secret", address }),
    );
    expect(tracker.audit()).toContainEqual({ index: 0, kind: "unused-exception" });
});
