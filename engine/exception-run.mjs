/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
    createExceptionTracker,
    EXCEPTION_STAGES,
    EXCEPTION_SUBJECTS,
    PIPELINE_STAGES,
    UNCONSULTED_STAGES,
} from "./diagnostic-rules.mjs";
import { positionOfYamlPath } from "./diagnostics.mjs";
import { configSourcePath, loadPackConfig } from "./pack-config.mjs";
import { createPackageDiagnosticRuleRegistry } from "./rule-registry.mjs";
import {
    EXTERNAL_GUARD_RULE_OWNERS,
    GUARD_NAME,
    RESERVED_GUARD_NAMES,
} from "./rules-external-guards.mjs";

const INTERNAL_EXCEPTION_STAGES = new Set(EXCEPTION_STAGES);
const CONTENT_TARGETS = ["index", "lint", "links", "compile"];
const CANONICAL_ADDRESS = /^[a-z0-9]+(?:-[a-z0-9]+){3}$/;

/** @typedef {import("./diagnostic-rules.mjs").DiagnosticRule & {owner: string}} GuardRule */

/**
 * Whether a run audits an exception for a rule: every owner stage of the rule
 * finished in the run. A run that finishes every pipeline stage also stands
 * in for the stages that consult no exception, since nothing else can use
 * an exception for their rules.
 *
 * @param {readonly string[]} owners - The rule's owner stages.
 * @param {ReadonlySet<string>} finished - The stages that finished in the run.
 * @returns {boolean} Whether the run audits the rule.
 */
export function auditsRule(owners, finished) {
    const complete = PIPELINE_STAGES.every((stage) => finished.has(stage));
    return (
        owners.length > 0 &&
        owners.every(
            (stage) => finished.has(stage) || (complete && UNCONSULTED_STAGES.includes(stage)),
        )
    );
}

/**
 * The run summary of exception use: a line per authored exception with the
 * findings it suppressed, then the total.
 *
 * @param {readonly {rule: string, address: string}[]} entries - Authored exceptions.
 * @param {readonly number[]} counts - Suppressed findings per entry.
 * @returns {string[]} Summary lines, none when there are no exceptions.
 */
export function exceptionSummaryLines(entries, counts) {
    if (!entries.length) return [];
    const total = counts.reduce((sum, count) => sum + count, 0);
    return [
        ...entries.map(
            ({ rule, address }, index) =>
                `Exception ${rule} at ${address} suppressed ${counts[index] ?? 0} finding(s).`,
        ),
        `Exceptions suppressed ${total} finding(s) in total.`,
    ];
}

/**
 * The guard that owns each guard rule: the built-in outline and coverage rules
 * and the rules the configuration's `guards` section declares.
 *
 * @param {GuardRule[]} [externalRules] - Rules declared for consumer guards.
 * @returns {Map<string, string>} Owning guard by rule code.
 */
export function guardRuleOwners(externalRules = []) {
    const owners = new Map(Object.entries(EXTERNAL_GUARD_RULE_OWNERS));
    for (const rule of externalRules) {
        if (
            typeof rule?.owner !== "string" ||
            !GUARD_NAME.test(rule.owner) ||
            RESERVED_GUARD_NAMES.includes(rule.owner)
        )
            throw new TypeError(`external rule ${rule?.code} requires a guard owner`);
        if (owners.has(rule.code))
            throw new TypeError(`external rule ${rule.code} already has a guard owner`);
        owners.set(rule.code, rule.owner);
    }
    return owners;
}

/**
 * The rules a configuration's `guards` section declares, each with its owner.
 *
 * @param {{guards?: Readonly<Record<string, readonly {code: string, description: string}[]>>}} config - Resolved configuration.
 * @returns {GuardRule[]} Declared guard rules, in configuration order.
 */
export function configuredGuardRules(config) {
    return Object.entries(config?.guards ?? {}).flatMap(([owner, rules]) =>
        rules.map(({ code, description }) => ({ code, description, owner, stages: [owner] })),
    );
}

/**
 * Located `config.exception-unmatched` and `config.exception-unused`
 * diagnostics for audit findings, positioned on the entry's `address` in the
 * configuration file when the configuration was read from one. An unmatched
 * entry is reported as matching no subject of its rule's kind: no note, or no
 * npm script, repository file, localization key or template text. Both are
 * warnings: a stale entry is housekeeping and never fails the run.
 *
 * @param {{index: number, kind: "unmatched-address"|"unused-exception"}[]} findings - Audit findings.
 * @param {{exceptions: readonly {rule: string, address: string}[]}} config - Resolved configuration.
 * @param {string} [file] - The configuration file; defaults to the file the configuration was read from.
 * @returns {{file?: string, line?: number, column?: number, severity: "warning", rule: string, message: string}[]} Diagnostics ready to emit.
 */
export function exceptionAuditFindings(findings, config, file = configSourcePath(config)) {
    let source = "";
    if (file) {
        try {
            source = fs.readFileSync(file, "utf8");
        } catch {
            /* No authored position is available. */
        }
    }
    const rules = createPackageDiagnosticRuleRegistry(configuredGuardRules(config));
    return findings.map((finding) => {
        const entry = config.exceptions[finding.index];
        const unmatched = finding.kind === "unmatched-address";
        const subject = EXCEPTION_SUBJECTS[rules.subject(entry.rule)] ?? EXCEPTION_SUBJECTS.note;
        return {
            ...(file ? { file } : {}),
            ...positionOfYamlPath(source, ["exceptions", finding.index, "address"], {
                key: true,
                expectedValue: entry.address,
            }),
            severity: /** @type {const} */ ("warning"),
            rule: unmatched ? "config.exception-unmatched" : "config.exception-unused",
            message:
                unmatched ?
                    `exception ${JSON.stringify(entry.address)} matches no ${subject}`
                :   `unused exception for ${entry.rule} at ${JSON.stringify(entry.address)}`,
        };
    });
}

/**
 * @typedef {object} ExceptionStage
 * @property {(rule: string) => boolean} supportsRule - Whether this participant can evaluate the rule.
 * @property {(addresses: string[]) => void} registerNotes - Register local note addresses.
 * @property {(subject: string, values: string[]) => void} registerSubjects - Register every subject of a kind other than a note that the stage inspected.
 * @property {(finding: {rule: string, address?: string}) => boolean} matches - Check a matching exception without recording use.
 * @property {(finding: {rule: string, address?: string}) => boolean} suppress - Record a matching exception.
 * @property {() => void} finish - Mark this participant complete.
 */

/**
 * @typedef {object} ExceptionRun
 * @property {(name: string) => ExceptionStage} stage - Access a named participant.
 * @property {() => {counts: number[], findings: {index: number, kind: "unmatched-address"|"unused-exception"}[]}} finalize - Count suppressions and audit the entries whose rules' owner stages all finished.
 * @property {(stage: string) => ExceptionRunSnapshot} snapshot - Export one completed participant for aggregation.
 */

/**
 * @typedef {object} ExceptionRunSnapshot
 * @property {number} version - Snapshot format version.
 * @property {string} runId - Identifier issued by the run coordinator.
 * @property {string} configuration - Identity of the exception configuration and rules.
 * @property {{name: string, notes: string[], subjects: Record<string, string[]>, findings: {rule: string, address?: string}[]}[]} stages - Completed participant data.
 */

/** @returns {string} A new invocation identifier for participating processes. */
export function createExceptionRunId() {
    return randomUUID();
}

/**
 * @typedef {object} ExceptionGuard
 * @property {(addresses: string[]) => void} registerNotes - Register the canonical address of every note the guard inspected.
 * @property {(finding: {rule: string, address?: string}) => boolean} suppress - Whether an exception covers a finding of a rule this guard owns; true means drop the finding.
 * @property {() => Promise<{findings: ReturnType<typeof exceptionAuditFindings>}>} finish - Complete the guard and return its audit diagnostics.
 */

/**
 * Create the exception participant for one guard.
 *
 * Launched by the coordinator (`content run|build --guard <name>=<module>`, or
 * `runCoordinatedExceptions`), the guard sends its usage to the coordinator,
 * which audits the whole run, and `finish()` resolves to no findings. Run on
 * its own, the guard audits the exceptions for the rules it owns and
 * `finish()` resolves to their `config.exception-unmatched` and
 * `config.exception-unused` diagnostics.
 *
 * @param {object} options - Guard identity and configuration.
 * @param {string} options.name - The guard's name: `outline`, `coverage` or a name the configuration's `guards` section declares.
 * @param {{contentPackage: string, exceptions: readonly {rule: string, address: string, reason: string}[], guards?: object}} [options.config] - Resolved configuration; defaults to `loadPackConfig()`.
 * @returns {ExceptionGuard} The guard participant.
 * @throws {TypeError} When the name owns no rule, or the coordinator launched this process as another participant.
 */
export function createExceptionGuard({ name, config = loadPackConfig() }) {
    const externalRules = configuredGuardRules(config);
    const owners = guardRuleOwners(externalRules);
    if (typeof name !== "string" || ![...owners.values()].includes(name))
        throw new TypeError(`unknown exception guard ${name}`);
    const launchedAs = process.env.PACKAGE_BUILD_EXCEPTION_STAGE;
    const coordinated = Boolean(launchedAs);
    if (coordinated) {
        if (launchedAs !== name)
            throw new TypeError(`exception guard ${name} was launched as ${launchedAs}`);
        if (!process.env.PACKAGE_BUILD_EXCEPTION_RUN_ID || typeof process.send !== "function")
            throw new Error("the coordinated exception guard requires a coordinator IPC channel");
    }
    const entries = config.exceptions ?? [];
    const run = createExceptionRun({
        runId: coordinated ? process.env.PACKAGE_BUILD_EXCEPTION_RUN_ID : createExceptionRunId(),
        contentPackage: config.contentPackage,
        entries,
        stages: [name],
        externalRules,
    });
    const participant = run.stage(name);
    /** @param {unknown} address - A note address passed by the guard. */
    function requireCanonical(address) {
        if (typeof address !== "string" || !CANONICAL_ADDRESS.test(address))
            throw new TypeError(
                `exception guard ${name} requires canonical note addresses <package>-<system>-<type>-<name>, not ${JSON.stringify(address)}`,
            );
    }
    return Object.freeze({
        registerNotes(addresses) {
            if (!Array.isArray(addresses))
                throw new TypeError("exception guard note addresses must be a list");
            addresses.forEach(requireCanonical);
            participant.registerNotes(addresses);
        },
        suppress(finding) {
            if (finding?.address !== undefined) requireCanonical(finding.address);
            return participant.suppress(finding);
        },
        async finish() {
            participant.finish();
            if (coordinated) {
                await sendExceptionSnapshot(run.snapshot(name));
                return { findings: [] };
            }
            return { findings: exceptionAuditFindings(run.finalize().findings, config) };
        },
    });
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
 * Each guard is a Node module that uses createExceptionGuard and awaits its
 * `finish()` before exiting. Participant names are assigned by this caller.
 *
 * @param {object} options - Coordinator inputs.
 * @param {string} options.contentPackage - Local package name.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Loaded exceptions.
 * @param {GuardRule[]} [options.externalRules] - The configuration's guard rules, as `configuredGuardRules` returns them.
 * @param {string} options.cwd - Consumer working directory.
 * @param {{name: string, module: string, args?: string[]}[]} options.guards - Trusted guard programs.
 * @param {{kind: "run"} | {kind: "build", calendariaVersion: string, sqlTimings?: boolean, sqlTimingsFile?: string}} [options.content] - Content operation to coordinate.
 * @param {NodeJS.ProcessEnv} [options.env] - Environment passed to child processes.
 * @returns {Promise<{exitCode: number, counts: number[], findings: {index: number, kind: "unmatched-address"|"unused-exception"}[]}>} Process and audit result.
 */
export async function runCoordinatedExceptions({
    contentPackage,
    entries,
    externalRules = [],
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
    const contentStages = [...PIPELINE_STAGES];
    const guardNames = guards.map(({ name }) => name);
    const stages = [...contentStages, ...guardNames];
    const runId = createExceptionRunId();
    // Validate names, rules and entries before launching any process.
    createExceptionRun({ runId, contentPackage, entries, stages, externalRules });
    const owners = guardRuleOwners(externalRules);
    const registeredOwners = new Set(owners.values());
    for (const name of guardNames)
        if (!registeredOwners.has(name))
            throw new TypeError(`unknown exception guard participant ${name}`);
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
                :   ["content", "run", ...CONTENT_TARGETS],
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
                    const owner = owners.get(finding?.rule);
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
    const audit = mergeExceptionRunSnapshots({
        runId,
        contentPackage,
        entries,
        stages,
        externalRules,
        snapshots,
    });
    return { exitCode, ...audit };
}

/**
 * Share exception usage between the participating stages of a content run.
 * A participant finishes when its stage ran over the whole content tree; the
 * final audit covers the entries whose rules' owner stages all finished, and
 * leaves every other entry unreported.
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
    const owners = guardRuleOwners(externalRules);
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
    /** @type {Map<string, {name: string, notes: string[], subjects: Record<string, string[]>, findings: {rule: string, address?: string}[]}>} */
    const events = new Map();
    for (const name of participants.keys()) {
        /** @type {{name: string, notes: string[], subjects: Record<string, string[]>, findings: {rule: string, address?: string}[]}} */
        const event = { name, notes: [], subjects: {}, findings: [] };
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
                registerSubjects(subject, values) {
                    requireActive();
                    if (
                        !Array.isArray(values) ||
                        values.some((value) => typeof value !== "string" || !value.trim())
                    )
                        throw new TypeError("exception stage subjects must be nonempty strings");
                    tracker.registerSubjects(subject, values);
                    (event.subjects[subject] ??= []).push(...values);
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
            finalized = true;
            const finished = new Set(
                [...participants].filter(([, done]) => done).map(([name]) => name),
            );
            return {
                counts: tracker.counts(),
                findings: tracker
                    .audit()
                    .filter(({ index }) => auditsRule(rules.owners(entries[index].rule), finished)),
            };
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
                        subjects: Object.fromEntries(
                            Object.entries(event.subjects).map(([subject, values]) => [
                                subject,
                                [...values],
                            ]),
                        ),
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
 * @param {string[]} options.stages - All required stage names; each must send a snapshot.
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
        owners: [...guardRuleOwners(externalRules).entries()].sort(([left], [right]) =>
            left.localeCompare(right),
        ),
    });
    const owners = guardRuleOwners(externalRules);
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
                !event.subjects ||
                typeof event.subjects !== "object" ||
                Array.isArray(event.subjects) ||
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
            for (const [subject, values] of Object.entries(event.subjects))
                participant.registerSubjects(subject, values);
            for (const finding of event.findings) {
                const owner = owners.get(finding?.rule);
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
    const missing = stages.filter((stage) => !seen.has(stage));
    if (missing.length) throw new Error(`unfinished exception stages: ${missing.join(", ")}`);
    return run.finalize();
}

/**
 * @typedef {object} RepositoryExceptionStage
 * @property {ExceptionStage} stage - The participant the check consults.
 * @property {() => {summary: string[], findings: ReturnType<typeof exceptionAuditFindings>}} report - The run summary and the audit diagnostics, once the check has finished the participant after inspecting every subject, or left it unfinished when it stopped early.
 */

/**
 * The exception participant of a repository check that runs on its own, such
 * as `docs commands`, `lang coverage` or `lang hardcoded`. A configuration with
 * no exceptions gets a participant that suppresses nothing and reports nothing.
 *
 * @param {object} options - Stage identity and configuration.
 * @param {string} options.name - The check's stage, one of the stages that consult exceptions.
 * @param {{contentPackage?: string, exceptions?: readonly {rule: string, address: string, reason: string}[], guards?: object}} options.config - Resolved configuration.
 * @returns {RepositoryExceptionStage} The participant and its report.
 */
export function createRepositoryExceptionStage({ name, config }) {
    if (!INTERNAL_EXCEPTION_STAGES.has(name))
        throw new TypeError(`unknown exception stage ${name}`);
    const entries = config?.exceptions ?? [];
    if (!entries.length) {
        const idle = Object.freeze({
            supportsRule: () => false,
            registerNotes: () => {},
            registerSubjects: () => {},
            matches: () => false,
            suppress: () => false,
            finish: () => {},
        });
        return Object.freeze({ stage: idle, report: () => ({ summary: [], findings: [] }) });
    }
    const run = createExceptionRun({
        runId: createExceptionRunId(),
        contentPackage: config.contentPackage,
        entries,
        stages: [name],
        externalRules: configuredGuardRules(config),
    });
    const stage = run.stage(name);
    return Object.freeze({
        stage,
        report() {
            const { counts, findings } = run.finalize();
            return {
                summary: exceptionSummaryLines(entries, counts),
                findings: exceptionAuditFindings(findings, config),
            };
        },
    });
}
