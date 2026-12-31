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

/** Report selected source notes and summarize campaigns from the same index. */
export function adventureReport(
    notes,
    config,
    { checkBody = config.adventures.checkBody, explicit = false } = {},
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
            gaps,
        } = lintAdventure(note, {
            checkBody,
            terms: settings.terms,
            subTypes: settings.subTypes,
        });
        const address = addressOf(note);
        findings.push(
            ...found.filter((finding) => !tracker.suppress({ rule: finding.rule, address })),
        );
        return {
            file: note.file,
            name: note.frontMatter?.name?.full ?? note.frontMatter?.shortcode ?? note.file,
            address,
            sessions: note.frontMatter?.data?.sessions ?? null,
            budget,
            gaps,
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
                    sessions:
                        (
                            Number.isInteger(fm.data?.sessions) &&
                            fm.data.sessions >= 1 &&
                            fm.data.sessions <= 4
                        ) ?
                            fm.data.sessions
                        :   null,
                }));
            const lengths = members.filter((member) => member.sessions !== null);
            const total = lengths.reduce((sum, member) => sum + member.sessions, 0);
            return {
                name: campaign.frontMatter.name?.full ?? shortcode,
                address,
                adventures: members,
                total,
                count: members.length,
                average: lengths.length ? total / lengths.length : null,
                withoutLength: members
                    .filter((member) => member.sessions === null)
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
    lines.push("", "Adventure\tSection\tGaps");
    for (const adventure of report.adventures) {
        const { gaps } = adventure;
        if (!gaps.total) continue;
        const kinds = Object.entries(gaps.kinds)
            .map(([kind, count]) => `${kind} ${count}`)
            .join("; ");
        lines.push(`${adventure.name}\tAll\t${gaps.total} (${kinds})`);
        for (const { section, count } of gaps.sections)
            lines.push(`${adventure.name}\t${section ?? "Before the first heading"}\t${count}`);
        const unplaced = gaps.entries.filter((entry) => entry.line === null).length;
        if (unplaced) lines.push(`${adventure.name}\tNo anchor\t${unplaced}`);
    }
    lines.push("", "Adventure\tGap\tKind\tSection\tText");
    for (const adventure of report.adventures)
        for (const entry of adventure.gaps.entries)
            lines.push(
                `${adventure.name}\t${entry.id}\t${entry.kind}\t${
                    entry.line === null ?
                        "No anchor"
                    :   (entry.section ?? "Before the first heading")
                }\t${entry.text}`,
            );
    lines.push("", "Campaign\tAdventure\tSessions");
    for (const campaign of report.campaigns) {
        for (const member of campaign.adventures)
            lines.push(`${campaign.name}\t${member.name}\t${member.sessions ?? "unspecified"}`);
        lines.push(
            `${campaign.name}\tTotal: ${campaign.total}; count: ${campaign.count}; average: ${campaign.average ?? "unspecified"}\t`,
        );
    }
    return `${lines.join("\n")}\n`;
}
