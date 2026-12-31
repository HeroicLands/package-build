/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { parseAddress, isAddressTuple, renderAddress } from "./address.mjs";
import { lintAdventure } from "./adventure-lint.mjs";
import { createExceptionTracker } from "./diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "./rule-registry.mjs";
import { noteAddressOf } from "./word-rows.mjs";

/**
 * Report selected source notes and summarize campaigns from the same index.
 *
 * @param {object[]} notes - The indexed notes, each with `file`, `raw`, `body`
 *   and the parsed `frontMatter`.
 * @param {object} config - The loaded content configuration.
 * @param {object} [options] - What to report.
 * @param {boolean} [options.checkBody] - Hold the body to the front matter.
 * @param {boolean} [options.explicit] - Report every note given, whatever its
 *   type and subtype.
 * @param {(address: string) => ({type?: string, subType?: string, minutes?: number|null}|undefined)} [options.noteInfo] -
 *   A note's type, subtype and stated scene minutes by canonical Address, for
 *   the handout check and a random encounter's cost.
 * @returns {{adventures: object[], campaigns: object[], findings: object[]}} The
 *   report of each adventure, each campaign summary and the findings.
 */
export function adventureReport(
    notes,
    config,
    { checkBody = config.adventures.checkBody, explicit = false, noteInfo } = {},
) {
    const settings = config.adventures;
    if (!settings.enabled) return { adventures: [], campaigns: [], findings: [] };
    const entries = (config.exceptions ?? []).filter((entry) =>
        entry.rule.startsWith("adventure."),
    );
    const tracker = createExceptionTracker({
        rules: createPackageDiagnosticRuleRegistry(),
        entries,
        contentPackage: config.contentPackage,
    });
    const addressOf = (note) =>
        note.address ?? noteAddressOf({ ...note.frontMatter, package: config.contentPackage });
    tracker.registerNotes(notes.map(addressOf).filter(Boolean));
    const findings = [];
    const selected = notes.filter(
        ({ frontMatter: fm }) =>
            explicit || (fm?.type === "scenario" && settings.subTypes.includes(fm.subType)),
    );
    const adventures = selected.map((note) => {
        const {
            findings: found,
            budget,
            entries,
            needs,
            filled,
            fromCast,
            objectives,
        } = lintAdventure(note, {
            checkBody,
            terms: settings.terms,
            subTypes: settings.subTypes,
            noteInfo,
            addressContext: { package: config.contentPackage, config },
        });
        const address = addressOf(note);
        findings.push(
            ...found.filter((finding) => !tracker.suppress({ rule: finding.rule, address })),
        );
        return {
            file: note.file,
            name: note.frontMatter?.name?.full ?? note.frontMatter?.shortcode ?? note.file,
            address,
            plannedSessions: note.frontMatter?.data?.plannedSessions ?? null,
            budget,
            entries,
            needs,
            filled,
            fromCast,
            objectives,
        };
    });
    const campaigns = notes
        .filter(({ frontMatter: fm }) => fm?.type === "scenario" && fm.subType === "campaign")
        .map((campaign) => {
            const address = addressOf(campaign);
            const shortcode = campaign.frontMatter.shortcode;
            const members = notes
                .filter(
                    ({ frontMatter: fm }) =>
                        fm?.type === "scenario" &&
                        settings.subTypes.includes(fm.subType) &&
                        Array.isArray(fm.data?.parents) &&
                        fm.data.parents.some((parent) => {
                            const target = typeof parent === "string" ? parent : parent?.address;
                            const parsed = parseAddress(
                                target,
                                {
                                    package: config.contentPackage,
                                    system: "note",
                                    type: "scenario",
                                    types: new Set(["scenario"]),
                                    config,
                                },
                                { declared: true },
                            );
                            return isAddressTuple(parsed) && renderAddress(parsed) === address;
                        }),
                )
                .map(({ frontMatter: fm }) => ({
                    name: fm.name?.full ?? fm.shortcode,
                    plannedSessions:
                        (
                            Number.isInteger(fm.data?.plannedSessions) &&
                            fm.data.plannedSessions >= 1 &&
                            fm.data.plannedSessions <= 4
                        ) ?
                            fm.data.plannedSessions
                        :   null,
                }));
            const lengths = members.filter((member) => member.plannedSessions !== null);
            const total = lengths.reduce((sum, member) => sum + member.plannedSessions, 0);
            return {
                name: campaign.frontMatter.name?.full ?? shortcode,
                address,
                adventures: members,
                total,
                count: members.length,
                average: lengths.length ? total / lengths.length : null,
                withoutLength: members
                    .filter((member) => member.plannedSessions === null)
                    .map((member) => member.name),
            };
        });
    for (const { index, kind } of tracker.audit())
        findings.push({
            file: "package-build.config.yaml",
            line: 1,
            column: 1,
            severity: "warning",
            rule: `config.exception-${kind === "unmatched-address" ? "unmatched" : "unused"}`,
            message: `Adventure exception ${entries[index].rule} (${entries[index].address}) is ${kind === "unmatched-address" ? "unmatched" : "unused"}.`,
        });
    return { adventures, campaigns, findings };
}

/** Format session and campaign tables for the terminal. */
export function adventureReportText(report) {
    const lines = ["Adventure\tSession\tLikely minutes\tWorst minutes"];
    for (const adventure of report.adventures)
        for (const row of adventure.budget)
            lines.push(`${adventure.name}\t${row.session}\t${row.likely}\t${row.worst}`);
    lines.push("", "Adventure\tCast\tPrerequisites\tRewards\tObstacles\tRandom encounters");
    for (const adventure of report.adventures) {
        const { entries } = adventure;
        lines.push(
            `${adventure.name}\t${entries.cast}\t${entries.prerequisites}\t${entries.rewards}\t${entries.obstacles}\t${entries.encounters}`,
        );
    }
    // What each adventure fills so far: information about an outline in
    // progress, never a grade.
    lines.push("", "Adventure\tFilled");
    for (const adventure of report.adventures)
        lines.push(`${adventure.name}\t${adventure.filled.join(", ") || "nothing yet"}`);
    // Each scene's authored combatants beside the figure its obstacle cast
    // gives: information, never a finding.
    lines.push("", "Adventure\tScene\tCombatants\tFrom cast");
    for (const adventure of report.adventures)
        for (const row of adventure.fromCast ?? [])
            lines.push(
                `${adventure.name}\t${row.scene}\t${row.combatants ?? "unstated"}\t${row.opponents} opponents and ${row.heroes} heroes, ${row.fromCast}${row.estimate ? " (estimate)" : ""}`,
            );
    // Each scene's objectives: information, never a finding.
    lines.push("", "Adventure\tScene\tObjectives");
    for (const adventure of report.adventures)
        for (const row of adventure.objectives ?? [])
            lines.push(`${adventure.name}\t${row.scene}\t${row.objectives}`);
    // Each same-note prerequisite, as a hint of where the adventure gives it.
    lines.push("", "Adventure\tScene\tNeeds\tGiven in");
    for (const adventure of report.adventures)
        for (const need of adventure.needs)
            lines.push(
                `${adventure.name}\t${need.scene}\t${need.ref}\t${need.sources.length ? need.sources.join(", ") : "nothing"}`,
            );
    lines.push("", "Campaign\tAdventure\tPlanned sessions");
    for (const campaign of report.campaigns) {
        for (const member of campaign.adventures)
            lines.push(
                `${campaign.name}\t${member.name}\t${member.plannedSessions ?? "unspecified"}`,
            );
        lines.push(
            `${campaign.name}\tTotal: ${campaign.total}; count: ${campaign.count}; average: ${campaign.average ?? "unspecified"}\t`,
        );
    }
    return `${lines.join("\n")}\n`;
}
