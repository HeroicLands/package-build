/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createExceptionTracker } from "./diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "./rule-registry.mjs";
import { EXTERNAL_GUARD_RULE_OWNERS } from "./rules-external-guards.mjs";

const INTERNAL_EXCEPTION_STAGES = new Set(["index", "lint", "links", "compile", "build"]);
const GUARD_EXCEPTION_STAGES = new Set(Object.values(EXTERNAL_GUARD_RULE_OWNERS));

/** @param {(import("./diagnostic-rules.mjs").DiagnosticRule & {owner: string})[]} externalRules - Additional registered guard rules. */
function guardOwners(externalRules) {
    const owners = new Map(Object.entries(EXTERNAL_GUARD_RULE_OWNERS));
    for (const rule of externalRules) {
        if (!GUARD_EXCEPTION_STAGES.has(rule.owner))
            throw new TypeError(`external rule ${rule.code} requires a registered guard owner`);
        owners.set(rule.code, rule.owner);
    }
    return owners;
}

/**
 * @typedef {object} ExceptionStage
 * @property {(rule: string) => boolean} supportsRule - Whether this participant can evaluate the rule.
 * @property {(addresses: string[]) => void} registerNotes - Register local note addresses.
 * @property {(finding: {rule: string, address?: string}) => boolean} matches - Check a matching exception without recording use.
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
 * Create the participant used by a guard launched by the coordinator.
 *
 * @param {{contentPackage: string, entries: {rule: string, address: string, reason: string}[]}} options - The loaded package configuration.
 * @returns {{stage: ExceptionStage, finish: () => Promise<void>}} Guard participant and snapshot sender.
 */
export function createCoordinatedGuard({ contentPackage, entries }) {
    const runId = process.env.PACKAGE_BUILD_EXCEPTION_RUN_ID;
    const name = process.env.PACKAGE_BUILD_EXCEPTION_STAGE;
    if (!runId || !name || typeof process.send !== "function")
        throw new Error("the exception guard requires a coordinator IPC channel");
    const run = createExceptionRun({ runId, contentPackage, entries, stages: [name] });
    const participant = run.stage(name);
    const stage = Object.freeze({
        registerNotes: participant.registerNotes,
        matches(finding) {
            if (EXTERNAL_GUARD_RULE_OWNERS[finding.rule] !== name)
                throw new TypeError(`exception guard ${name} does not own rule ${finding.rule}`);
            return participant.matches(finding);
        },
        suppress(finding) {
            if (EXTERNAL_GUARD_RULE_OWNERS[finding.rule] !== name)
                throw new TypeError(`exception guard ${name} does not own rule ${finding.rule}`);
            return participant.suppress(finding);
        },
        finish: participant.finish,
    });
    return {
        stage,
        async finish() {
            stage.finish();
            await sendExceptionSnapshot(run.snapshot(name));
        },
    };
}

/** @param {ExceptionRunSnapshot} snapshot - A completed participant result. */
export async function sendExceptionSnapshot(snapshot) {
    if (typeof process.send !== "function")
        throw new Error("the exception participant requires a coordinator IPC channel");
    await new Promise((resolve, reject) => {
        process.send({ kind: "package-build-exception-snapshot", snapshot }, (error) =>
            error ? reject(error) : resolve(undefined),
        );
    });
}

/**
 * Run the content stages and external guards under one exception audit.
 * Each guard is a Node module that uses createCoordinatedGuard and sends its
 * snapshot before exiting. Participant names are assigned by this caller.
 *
 * @param {object} options - Coordinator inputs.
 * @param {string} options.contentPackage - Local package name.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Loaded exceptions.
 * @param {string} options.cwd - Consumer working directory.
 * @param {{name: string, module: string, args?: string[]}[]} options.guards - Trusted guard programs.
 * @param {{kind: "run"} | {kind: "build", calendariaVersion: string, sqlTimings?: boolean, sqlTimingsFile?: string}} [options.content] - Content operation to coordinate.
 * @param {NodeJS.ProcessEnv} [options.env] - Environment passed to child processes.
 * @returns {Promise<{exitCode: number, counts: number[], findings: {index: number, kind: "unmatched-address"|"unused-exception"}[]}>} Process and audit result.
 */
export async function runCoordinatedExceptions({
    contentPackage,
    entries,
    cwd,
    guards,
    content = { kind: "run" },
    env = process.env,
}) {
    if (!Array.isArray(guards)) throw new TypeError("exception guards must be a list");
    if (
        !content ||
        (content.kind !== "run" && content.kind !== "build") ||
        (content.kind === "build" && !/^\d+\.\d+\.\d+$/.test(content.calendariaVersion))
    )
        throw new TypeError("coordinated content requires run or build with a Calendaria version");
    if (
        content.kind === "build" &&
        ((content.sqlTimings !== undefined && typeof content.sqlTimings !== "boolean") ||
            (content.sqlTimingsFile !== undefined && typeof content.sqlTimingsFile !== "string"))
    )
        throw new TypeError("coordinated SQL timing options require a boolean and a file path");
    const contentStages = ["index", "lint", "links", "compile"];
    const guardNames = guards.map(({ name }) => name);
    const stages = [...contentStages, ...guardNames];
    const runId = createExceptionRunId();
    // Validate names, rules and entries before launching any process.
    createExceptionRun({ runId, contentPackage, entries, stages });
    const registeredOwners = new Set(Object.values(EXTERNAL_GUARD_RULE_OWNERS));
    for (const name of guardNames)
        if (!registeredOwners.has(name))
            throw new TypeError(`unknown exception guard participant ${name}`);
    for (const { rule } of entries) {
        const owner = EXTERNAL_GUARD_RULE_OWNERS[rule];
        if (owner && !guardNames.includes(owner))
            throw new Error(`exception rule ${rule} requires guard ${owner}`);
    }
    if (
        entries.some(
            ({ rule }) => !rule.startsWith("settlement.") && !EXTERNAL_GUARD_RULE_OWNERS[rule],
        )
    )
        throw new Error("exception accounting is incomplete for this rule");
    const cli = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
    const programs = [
        {
            name: "content",
            module: cli,
            args:
                content.kind === "build" ?
                    [
                        "content",
                        "build",
                        "--calendaria-version",
                        content.calendariaVersion,
                        ...(content.sqlTimings === true ? ["--sql-timings"]
                        : content.sqlTimings === false ? ["--no-sql-timings"]
                        : []),
                        ...(content.sqlTimingsFile === undefined ?
                            []
                        :   ["--sql-timings-file", content.sqlTimingsFile]),
                    ]
                :   ["content", "run", ...contentStages],
            expected: contentStages,
        },
        ...guards.map(({ name, module, args = [] }) => ({ name, module, args, expected: [name] })),
    ];
    const snapshots = [];
    let exitCode = 0;
    for (const program of programs) {
        if (typeof program.module !== "string" || !program.module)
            throw new TypeError("an exception participant requires a module");
        const result = await new Promise((resolve, reject) => {
            const child = fork(program.module, program.args, {
                cwd,
                env: {
                    ...env,
                    PACKAGE_BUILD_EXCEPTION_RUN_ID: runId,
                    PACKAGE_BUILD_EXCEPTION_STAGE: program.name,
                },
                stdio: ["inherit", "inherit", "inherit", "ipc"],
            });
            const received = [];
            child.on("message", (message) => {
                if (message && message.kind === "package-build-exception-snapshot")
                    received.push(message.snapshot);
            });
            child.once("error", reject);
            child.once("close", (code, signal) => {
                if (signal || code === null)
                    return reject(
                        new Error(`exception participant ${program.name} did not complete`),
                    );
                resolve({ code, received });
            });
        });
        exitCode ||= result.code;
        if (result.received.length !== program.expected.length)
            throw new Error(`exception participant ${program.name} did not report every stage`);
        for (let index = 0; index < program.expected.length; index++) {
            const stage = program.expected[index];
            const snapshot = result.received[index];
            for (const event of snapshot?.stages ?? []) {
                for (const finding of event?.findings ?? []) {
                    const owner = EXTERNAL_GUARD_RULE_OWNERS[finding?.rule];
                    if (
                        (owner && owner !== stage) ||
                        (guardNames.includes(stage) && owner !== stage)
                    )
                        throw new TypeError(
                            `exception guard ${stage} does not own rule ${finding?.rule}`,
                        );
                }
            }
            snapshots.push({ stage, snapshot });
        }
    }
    const audit = mergeExceptionRunSnapshots({ runId, contentPackage, entries, stages, snapshots });
    return { exitCode: exitCode || (audit.findings.length ? 1 : 0), ...audit };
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
 * @param {(import("./diagnostic-rules.mjs").DiagnosticRule & {owner: string})[]} [options.externalRules] - Rules supplied by guards.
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
    const owners = guardOwners(externalRules);
    const tracker = createExceptionTracker({
        rules,
        entries,
        contentPackage,
    });
    const configuration = JSON.stringify({
        contentPackage,
        entries: entries.map(({ rule, address, reason }) => ({ rule, address, reason })),
        rules: rules.list().sort((left, right) => left.code.localeCompare(right.code)),
        owners: [...owners.entries()].sort(([left], [right]) => left.localeCompare(right)),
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
        function validateFinding(finding) {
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
            const owner = owners.get(finding.rule);
            if (owner ? owner !== name : !INTERNAL_EXCEPTION_STAGES.has(name))
                throw new TypeError(
                    `exception participant ${name} does not own rule ${finding.rule}`,
                );
        }
        views.set(
            name,
            Object.freeze({
                supportsRule(rule) {
                    const owner = owners.get(rule);
                    return (
                        rules.has(rule) &&
                        (owner ? owner === name : INTERNAL_EXCEPTION_STAGES.has(name))
                    );
                },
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
                matches(finding) {
                    validateFinding(finding);
                    return tracker.matches(finding);
                },
                suppress(finding) {
                    requireActive();
                    validateFinding(finding);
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
            for (const { rule } of entries) {
                const owner = owners.get(rule);
                if (owner && !participants.has(owner))
                    throw new Error(`exception rule ${rule} requires guard ${owner}`);
            }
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
 * @param {(import("./diagnostic-rules.mjs").DiagnosticRule & {owner: string})[]} [options.externalRules] - Rules supplied by guards.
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
        owners: [...guardOwners(externalRules).entries()].sort(([left], [right]) =>
            left.localeCompare(right),
        ),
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
            for (const finding of event.findings) {
                const owner = EXTERNAL_GUARD_RULE_OWNERS[finding?.rule];
                if (owner && owner !== event.name)
                    throw new TypeError(
                        `exception guard ${event.name} does not own rule ${finding.rule}`,
                    );
                participant.suppress(finding);
            }
            participant.finish();
            seen.add(event.name);
        }
    }
    return run.finalize();
}
