/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { createExceptionTracker } from "./diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "./rule-registry.mjs";

/**
 * @typedef {object} ExceptionStage
 * @property {(addresses: string[]) => void} registerNotes - Register local note addresses.
 * @property {(finding: {rule: string, address?: string}) => boolean} suppress - Record a matching exception.
 * @property {() => void} finish - Mark this participant complete.
 */

/**
 * @typedef {object} ExceptionRun
 * @property {(name: string) => ExceptionStage} stage - Access a named participant.
 * @property {() => {counts: number[], findings: {index: number, kind: "unmatched-address"|"unused-exception"}[]}} finalize - Audit completed work.
 * @property {() => ExceptionRunSnapshot} snapshot - Export completed participants for aggregation.
 */

/**
 * @typedef {object} ExceptionRunSnapshot
 * @property {number} version - Snapshot format version.
 * @property {string} configuration - Identity of the exception configuration and rules.
 * @property {{name: string, notes: string[], findings: {rule: string, address?: string}[]}[]} stages - Completed participant data.
 */

/**
 * Share exception usage between the participating stages of a content run.
 * The final audit requires every named stage to finish.
 *
 * @param {object} options - Run configuration.
 * @param {string} options.contentPackage - Local content package.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Authored exceptions.
 * @param {string[]} options.stages - Unique names of participating stages.
 * @param {import("./diagnostic-rules.mjs").DiagnosticRule[]} [options.externalRules] - Rules supplied by guards.
 * @returns {ExceptionRun} Run-scoped stage access and final audit.
 */
export function createExceptionRun({ contentPackage, entries, stages, externalRules = [] }) {
    if (!Array.isArray(stages) || stages.length === 0)
        throw new TypeError("an exception run requires at least one stage");
    const participants = new Map();
    for (const name of stages) {
        if (typeof name !== "string" || !name.trim())
            throw new TypeError("an exception stage requires a name");
        if (participants.has(name)) throw new TypeError(`duplicate exception stage ${name}`);
        participants.set(name, false);
    }
    const rules = createPackageDiagnosticRuleRegistry(externalRules);
    const tracker = createExceptionTracker({
        rules,
        entries,
        contentPackage,
    });
    const configuration = JSON.stringify({
        contentPackage,
        entries: entries.map(({ rule, address, reason }) => ({ rule, address, reason })),
        rules: rules.list().sort((left, right) => left.code.localeCompare(right.code)),
    });
    let finalized = false;
    const views = new Map();
    /** @type {Map<string, {name: string, notes: string[], findings: {rule: string, address?: string}[]}>} */
    const events = new Map();
    for (const name of participants.keys()) {
        /** @type {{name: string, notes: string[], findings: {rule: string, address?: string}[]}} */
        const event = { name, notes: [], findings: [] };
        events.set(name, event);
        function requireActive() {
            if (participants.get(name) || finalized)
                throw new Error(`exception stage ${name} is finished`);
        }
        views.set(
            name,
            Object.freeze({
                registerNotes(addresses) {
                    requireActive();
                    tracker.registerNotes(addresses);
                    event.notes.push(...addresses);
                },
                suppress(finding) {
                    requireActive();
                    const suppressed = tracker.suppress(finding);
                    event.findings.push({
                        rule: finding.rule,
                        ...(finding.address === undefined ? {} : { address: finding.address }),
                    });
                    return suppressed;
                },
                finish() {
                    requireActive();
                    participants.set(name, true);
                },
            }),
        );
    }
    return Object.freeze({
        stage(name) {
            const view = views.get(name);
            if (!view) throw new TypeError(`unknown exception stage ${name}`);
            return view;
        },
        finalize() {
            if (finalized) throw new Error("exception run is finished");
            const pending = [...participants]
                .filter(([, finished]) => !finished)
                .map(([name]) => name);
            if (pending.length)
                throw new Error(`unfinished exception stages: ${pending.join(", ")}`);
            finalized = true;
            return { counts: tracker.counts(), findings: tracker.audit() };
        },
        snapshot() {
            const pending = [...participants]
                .filter(([, finished]) => !finished)
                .map(([name]) => name);
            if (pending.length)
                throw new Error(`unfinished exception stages: ${pending.join(", ")}`);
            return {
                version: 1,
                configuration,
                stages: [...events.values()].map((event) => ({
                    name: event.name,
                    notes: [...event.notes],
                    findings: event.findings.map((finding) => ({ ...finding })),
                })),
            };
        },
    });
}

/**
 * Aggregate completed stage snapshots produced by independent processes.
 *
 * @param {object} options - Run configuration and stage snapshots.
 * @param {string} options.contentPackage - Local content package.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Authored exceptions.
 * @param {string[]} options.stages - All required stage names.
 * @param {import("./diagnostic-rules.mjs").DiagnosticRule[]} [options.externalRules] - Rules supplied by guards.
 * @param {ExceptionRunSnapshot[]} options.snapshots - Completed stage snapshots.
 * @returns {{counts: number[], findings: {index: number, kind: "unmatched-address"|"unused-exception"}[]}} Final audit.
 */
export function mergeExceptionRunSnapshots({
    contentPackage,
    entries,
    stages,
    externalRules = [],
    snapshots,
}) {
    if (!Array.isArray(snapshots)) throw new TypeError("exception snapshots must be a list");
    const run = createExceptionRun({ contentPackage, entries, stages, externalRules });
    const expectedConfiguration = JSON.stringify({
        contentPackage,
        entries: entries.map(({ rule, address, reason }) => ({ rule, address, reason })),
        rules: createPackageDiagnosticRuleRegistry(externalRules)
            .list()
            .sort((left, right) => left.code.localeCompare(right.code)),
    });
    const seen = new Set();
    for (const snapshot of snapshots) {
        if (
            !snapshot ||
            snapshot.version !== 1 ||
            snapshot.configuration !== expectedConfiguration ||
            !Array.isArray(snapshot.stages)
        )
            throw new TypeError("exception snapshot configuration does not match the run");
        for (const event of snapshot.stages) {
            if (
                !event ||
                typeof event.name !== "string" ||
                !Array.isArray(event.notes) ||
                !Array.isArray(event.findings)
            )
                throw new TypeError("invalid exception stage snapshot");
            if (seen.has(event.name))
                throw new TypeError(`duplicate exception stage ${event.name}`);
            const participant = run.stage(event.name);
            participant.registerNotes(event.notes);
            for (const finding of event.findings) participant.suppress(finding);
            participant.finish();
            seen.add(event.name);
        }
    }
    return run.finalize();
}
