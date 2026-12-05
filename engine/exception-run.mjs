/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { randomUUID } from "node:crypto";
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
 * @property {(stage: string) => ExceptionRunSnapshot} snapshot - Export one completed participant for aggregation.
 */

/**
 * @typedef {object} ExceptionRunSnapshot
 * @property {number} version - Snapshot format version.
 * @property {string} runId - Identifier issued by the run coordinator.
 * @property {string} configuration - Identity of the exception configuration and rules.
 * @property {{name: string, notes: string[], findings: {rule: string, address?: string}[]}[]} stages - Completed participant data.
 */

/** @returns {string} A new invocation identifier for participating processes. */
export function createExceptionRunId() {
    return randomUUID();
}

/**
 * Share exception usage between the participating stages of a content run.
 * The final audit requires every named stage to finish.
 *
 * @param {object} options - Run configuration.
 * @param {string} options.runId - Coordinator-issued invocation identifier.
 * @param {string} options.contentPackage - Local content package.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Authored exceptions.
 * @param {string[]} options.stages - Unique names of participating stages.
 * @param {import("./diagnostic-rules.mjs").DiagnosticRule[]} [options.externalRules] - Rules supplied by guards.
 * @returns {ExceptionRun} Run-scoped stage access and final audit.
 */
export function createExceptionRun({ runId, contentPackage, entries, stages, externalRules = [] }) {
    if (
        typeof runId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(runId)
    )
        throw new TypeError("an exception run requires a coordinator-issued invocation identifier");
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
                    if (
                        !Array.isArray(addresses) ||
                        addresses.some((address) => typeof address !== "string" || !address.trim())
                    )
                        throw new TypeError(
                            "exception stage note addresses must be nonempty strings",
                        );
                    tracker.registerNotes(addresses);
                    event.notes.push(...addresses);
                },
                suppress(finding) {
                    requireActive();
                    if (
                        !finding ||
                        typeof finding !== "object" ||
                        Array.isArray(finding) ||
                        typeof finding.rule !== "string" ||
                        !finding.rule.trim() ||
                        (finding.address !== undefined &&
                            (typeof finding.address !== "string" || !finding.address.trim()))
                    )
                        throw new TypeError(
                            "an exception finding requires a rule and an optional string address",
                        );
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
        snapshot(name) {
            if (!participants.has(name)) throw new TypeError(`unknown exception stage ${name}`);
            if (!participants.get(name)) throw new Error(`unfinished exception stage: ${name}`);
            const event = events.get(name);
            if (!event) throw new Error(`unknown exception stage ${name}`);
            return {
                version: 1,
                runId,
                configuration,
                stages: [
                    {
                        name: event.name,
                        notes: [...event.notes],
                        findings: event.findings.map((finding) => ({ ...finding })),
                    },
                ],
            };
        },
    });
}

/**
 * Aggregate completed stage snapshots produced by independent processes.
 *
 * @param {object} options - Run configuration and stage snapshots.
 * @param {string} options.runId - Coordinator-issued invocation identifier.
 * @param {string} options.contentPackage - Local content package.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Authored exceptions.
 * @param {string[]} options.stages - All required stage names.
 * @param {import("./diagnostic-rules.mjs").DiagnosticRule[]} [options.externalRules] - Rules supplied by guards.
 * @param {{stage: string, snapshot: ExceptionRunSnapshot}[]} options.snapshots - Snapshots identified by their trusted result channels.
 * @returns {{counts: number[], findings: {index: number, kind: "unmatched-address"|"unused-exception"}[]}} Final audit.
 */
export function mergeExceptionRunSnapshots({
    runId,
    contentPackage,
    entries,
    stages,
    externalRules = [],
    snapshots,
}) {
    if (!Array.isArray(snapshots)) throw new TypeError("exception snapshots must be a list");
    const run = createExceptionRun({ runId, contentPackage, entries, stages, externalRules });
    const expectedConfiguration = JSON.stringify({
        contentPackage,
        entries: entries.map(({ rule, address, reason }) => ({ rule, address, reason })),
        rules: createPackageDiagnosticRuleRegistry(externalRules)
            .list()
            .sort((left, right) => left.code.localeCompare(right.code)),
    });
    const seen = new Set();
    for (const result of snapshots) {
        if (!result || typeof result.stage !== "string" || !result.stage.trim())
            throw new TypeError("an exception result requires a trusted participant");
        const { stage, snapshot } = result;
        if (
            !snapshot ||
            snapshot.version !== 1 ||
            snapshot.configuration !== expectedConfiguration ||
            !Array.isArray(snapshot.stages) ||
            snapshot.stages.length !== 1
        )
            throw new TypeError("exception snapshot configuration does not match the run");
        if (snapshot.runId !== runId)
            throw new TypeError("exception snapshot invocation does not match the run");
        for (const event of snapshot.stages) {
            if (
                !event ||
                typeof event.name !== "string" ||
                !Array.isArray(event.notes) ||
                !Array.isArray(event.findings)
            )
                throw new TypeError("invalid exception stage snapshot");
            if (event.name !== stage)
                throw new TypeError(
                    "exception snapshot participant does not match the trusted result channel",
                );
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
