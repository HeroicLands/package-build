/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { joinAddress, splitAddress } from "./address-render.mjs";

const RULE_CODE = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
const STAGE_NAME = /^[a-z][a-z0-9-]*$/;

/** Alternate waiver names for the corresponding spoiler rules. */
export const SPOILER_RULE_ALIASES = Object.freeze(
    Object.fromEntries(
        [
            "affiliation.office-holder-secret",
            "content.block-nested-secret",
            "content.secret-heading-no-page",
            "content.secret-membership-mention",
            "content.secret-reference-flag",
            "content.secret-reference-key",
            "content.secret-reference-target",
            "content.secret-reference-type",
            "frontmatter.gm-secret-markup",
            "frontmatter.social-tie-secret-membership",
            "population.secret-journal-destination",
            "population.secret-relation-unresolved",
            "see-also.address-secret",
        ].map((code) => [code, code.replace("secret", "spoiler")]),
    ),
);

/** Canonical diagnostic rule for a waiver or finding. */
export const canonicalDiagnosticRule = (code) => SPOILER_RULE_ALIASES[code] ?? code;

/**
 * The stages that consult exceptions. Each is a participant name in an
 * exception run: `index` reads and indexes the content tree and prepares the
 * published bodies, `sql` prepares the `sql` tables, `lint`, `links` and
 * `compile` are the content run's targets, `site` is `site build`, `preview`
 * is `site serve` and `pdf` is `pdf`. The repository checks that consult them
 * are `docs-commands`, which is `docs commands`, `lang-coverage`, which is
 * `lang coverage`, and `lang-hardcoded`, which is `lang hardcoded`.
 */
export const EXCEPTION_STAGES = Object.freeze([
    "adventures",
    "index",
    "sql",
    "lint",
    "links",
    "compile",
    "site",
    "preview",
    "pdf",
    "docs-commands",
    "lang-coverage",
    "lang-hardcoded",
]);

/**
 * What an exception's `address` selects for a rule, by the rule's subject, as
 * the noun the audit names. A note address is matched against the final
 * hyphen-separated segments of a note's canonical address; every other subject
 * is matched against the whole subject, `*` standing for any run of
 * characters.
 */
export const EXCEPTION_SUBJECTS = Object.freeze({
    note: "note",
    script: "npm script",
    file: "repository file",
    "lang-key": "localization key",
    "template-text": "template text",
});

/**
 * Why an address pattern is not valid for a subject, or `null` when it is.
 *
 * @param {string} subject - The rule's subject, a key of {@link EXCEPTION_SUBJECTS}.
 * @param {string} address - The authored address pattern.
 * @returns {string|null} The problem, phrased to follow the field name.
 */
export function exceptionAddressProblem(subject, address) {
    switch (subject) {
        case "script":
            return /^\S+$/.test(address) ? null : "must be an npm script name pattern";
        case "file":
            return (
                    /^[^\s\\]+$/.test(address) &&
                        address
                            .split("/")
                            .every(
                                (segment) => segment !== "" && segment !== "." && segment !== "..",
                            )
                ) ?
                    null
                :   "must be a repository-relative file path pattern";
        case "lang-key":
            return /^\S+$/.test(address) ? null : "must be a localization key pattern";
        case "template-text":
            return address === address.replace(/\s+/g, " ").trim() ?
                    null
                :   "must be template text with single spaces and no surrounding space";
        default:
            return /^[a-z0-9*]+(?:-[a-z0-9*]+){0,3}$/.test(address) ? null : (
                    "must be a note address pattern"
                );
    }
}

/**
 * A matcher for an address pattern: `*` stands for any run of characters and
 * every other character stands for itself.
 *
 * @param {string} pattern - The address pattern.
 * @returns {RegExp} The anchored matcher.
 */
function addressMatcher(pattern) {
    return new RegExp(
        `^${pattern
            .split("*")
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join(".*")}$`,
        "s",
    );
}

/**
 * Stages that raise findings no exception suppresses: `configuration` loads
 * the configuration and checks command arguments, and `tooling` is every
 * command and repository tool outside the content stages except the
 * repository checks that consult exceptions.
 */
export const UNCONSULTED_STAGES = Object.freeze(["configuration", "tooling"]);

/**
 * The stages a complete `content run` or `content build` finishes, and the
 * owner stages of a rule raised throughout the content pipeline.
 */
export const PIPELINE_STAGES = Object.freeze(["index", "sql", "lint", "links", "compile"]);

/**
 * @typedef {object} DiagnosticRule
 * @property {string} code - Dotted rule code.
 * @property {string} description - One-sentence meaning.
 * @property {readonly string[]} [stages] - Owner stages: the stages whose complete runs together raise every finding of the rule that an exception can suppress.
 * @property {false} [waivable] - `false` for a rule no exception waives: the configuration refuses an exception naming it, and no exception suppresses its findings. The registry also sets it on every rule whose owner stages are all stages that consult no exception.
 * @property {keyof typeof EXCEPTION_SUBJECTS} [subject] - What an exception's address selects for the rule; a note when absent.
 */
/**
 * @typedef {object} DiagnosticRuleRegistry
 * @property {(code: string) => boolean} has - Whether a rule is declared.
 * @property {() => DiagnosticRule[]} list - Declared rules.
 * @property {(code: string) => readonly string[]} owners - A rule's owner stages; empty when it declares none.
 * @property {(code: string) => boolean} waivable - Whether an exception can waive a declared rule; false for an undeclared rule.
 * @property {(code: string) => keyof typeof EXCEPTION_SUBJECTS} subject - What an exception's address selects for a rule: `note` unless the rule declares another subject.
 * @property {(more: DiagnosticRule[]) => DiagnosticRuleRegistry} extend - Registry including additional rules.
 */

/**
 * Give each rule of a rules module its owner stages. A rule that states its
 * own `stages` keeps them.
 *
 * @param {readonly string[]} stages - The module's owner stages.
 * @param {readonly DiagnosticRule[]} rules - The module's rules.
 * @returns {readonly DiagnosticRule[]} The rules, each with its owner stages.
 */
export function ownedBy(stages, rules) {
    return Object.freeze(
        rules.map((rule) =>
            Object.freeze({ ...rule, stages: Object.freeze([...(rule.stages ?? stages)]) }),
        ),
    );
}
/**
 * @typedef {object} ExceptionTracker
 * @property {(rule: string) => boolean} supportsRule - Whether this participant can evaluate the rule.
 * @property {(addresses: string[]) => void} registerNotes - Register local note addresses.
 * @property {(subject: string, values: string[]) => void} registerSubjects - Register every subject of a kind other than a note that the stage inspected, such as every npm script.
 * @property {(finding: {rule: string, address?: string}) => boolean} matches - Check a matching exception without recording use.
 * @property {(finding: {rule: string, address?: string}) => boolean} suppress - Record a suppressed finding.
 * @property {() => number[]} counts - Suppression count per authored entry.
 * @property {() => {index: number, kind: "unmatched-address"|"unused-exception"}[]} audit - Entries requiring attention.
 */

/**
 * Declare diagnostic rules and reject duplicate or undocumented codes.
 * External guards extend the registry with their own rule declarations. A rule
 * owned only by stages that consult no exception is not waivable.
 *
 * @param {DiagnosticRule[]} definitions - Declared rules.
 * @returns {DiagnosticRuleRegistry} Immutable rule registry.
 */
export function createDiagnosticRuleRegistry(definitions) {
    if (!Array.isArray(definitions)) throw new TypeError("diagnostic rules must be a list");
    const rules = new Map();
    for (const definition of definitions) {
        if (
            !definition ||
            typeof definition.code !== "string" ||
            !RULE_CODE.test(definition.code) ||
            typeof definition.description !== "string" ||
            !definition.description.trim()
        )
            throw new TypeError("a diagnostic rule requires a valid code and description");
        if (rules.has(definition.code))
            throw new TypeError(`duplicate diagnostic rule ${definition.code}`);
        const { stages } = definition;
        if (
            stages !== undefined &&
            (!Array.isArray(stages) ||
                stages.length === 0 ||
                new Set(stages).size !== stages.length ||
                stages.some((stage) => typeof stage !== "string" || !STAGE_NAME.test(stage)))
        )
            throw new TypeError(
                `diagnostic rule ${definition.code} requires distinct owner stage names`,
            );
        if (definition.waivable !== undefined && definition.waivable !== false)
            throw new TypeError(`diagnostic rule ${definition.code} sets waivable only to false`);
        if (
            definition.subject !== undefined &&
            (definition.subject === "note" ||
                !Object.hasOwn(EXCEPTION_SUBJECTS, definition.subject))
        )
            throw new TypeError(
                `diagnostic rule ${definition.code} declares a subject other than a note from: ${Object.keys(
                    EXCEPTION_SUBJECTS,
                )
                    .filter((subject) => subject !== "note")
                    .join(", ")}`,
            );
        rules.set(
            definition.code,
            Object.freeze({
                code: definition.code,
                description: definition.description.trim(),
                ...(stages === undefined ? {} : { stages: Object.freeze([...stages]) }),
                ...(definition.subject === undefined ? {} : { subject: definition.subject }),
                ...((
                    definition.waivable === false ||
                    stages?.every((stage) => UNCONSULTED_STAGES.includes(stage))
                ) ?
                    { waivable: false }
                :   {}),
            }),
        );
    }
    return Object.freeze({
        has: (code) => rules.has(code) || rules.has(canonicalDiagnosticRule(code)),
        list: () => Array.from(rules.values()),
        owners: (code) =>
            rules.get(code)?.stages ??
            rules.get(canonicalDiagnosticRule(code))?.stages ??
            Object.freeze([]),
        waivable: (code) =>
            (rules.get(code) ?? rules.get(canonicalDiagnosticRule(code)))?.waivable !== false &&
            (rules.has(code) || rules.has(canonicalDiagnosticRule(code))),
        subject: (code) =>
            (rules.get(code) ?? rules.get(canonicalDiagnosticRule(code)))?.subject ?? "note",
        extend: (more) => createDiagnosticRuleRegistry([...rules.values(), ...more]),
    });
}

/**
 * Track diagnostic exceptions over a complete run.
 * Register the complete inventory of every subject the run inspects before
 * auditing: the local notes, and for a stage whose rules have another subject,
 * every subject of that kind. The same tracker can be passed to each build
 * stage and to external guards. No entry matches a finding of a rule the
 * registry marks unwaivable or does not declare, so such a finding is never
 * suppressed.
 *
 * @param {object} options - Exception context.
 * @param {{has: (code: string) => boolean, waivable: (code: string) => boolean, subject?: (code: string) => string}} options.rules - Known rule registry.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Authored exceptions.
 * @param {string} options.contentPackage - Local content package.
 * @returns {ExceptionTracker} A run-scoped exception tracker.
 */
export function createExceptionTracker({ rules, entries, contentPackage }) {
    if (!rules || typeof rules.has !== "function" || typeof rules.waivable !== "function")
        throw new TypeError("a diagnostic rule registry is required");
    if (typeof contentPackage !== "string" || !contentPackage.trim())
        throw new TypeError("a content package is required");
    if (!Array.isArray(entries)) throw new TypeError("exceptions must be a list");
    const subjectOf = (rule) =>
        typeof rules.subject === "function" ? rules.subject(rule) : "note";
    function localAddress(address) {
        if (typeof address !== "string") return null;
        const segments = splitAddress(address);
        return (
                segments.length === 4 &&
                    segments[0] === contentPackage &&
                    segments.every((segment) => /^[a-z0-9]+$/.test(segment))
            ) ?
                segments
            :   null;
    }
    const prepared = entries.map((entry, index) => {
        if (
            !entry ||
            typeof entry !== "object" ||
            Array.isArray(entry) ||
            Object.keys(entry).length !== 3 ||
            !["rule", "address", "reason"].every(
                (key) => typeof entry[key] === "string" && entry[key].trim(),
            )
        )
            throw new TypeError(`exception ${index + 1} requires only rule, address and reason`);
        if (!rules.has(entry.rule))
            throw new TypeError(`exception ${index + 1} names unknown rule ${entry.rule}`);
        const subject = subjectOf(entry.rule);
        if (exceptionAddressProblem(subject, entry.address))
            throw new TypeError(`exception ${index + 1} has an invalid address pattern`);
        return {
            rule: entry.rule,
            subject,
            matcher: addressMatcher(entry.address),
            segments: splitAddress(entry.address).length,
            count: 0,
            matched: false,
        };
    });
    /**
     * Whether an entry's pattern selects a subject: the final segments of a
     * local note address, or the whole of any other subject.
     */
    function selects(entry, value) {
        if (entry.subject !== "note") return typeof value === "string" && entry.matcher.test(value);
        const local = localAddress(value);
        return Boolean(local) && entry.matcher.test(joinAddress(local.slice(-entry.segments)));
    }
    function matchingEntry({ rule, address }) {
        if (!rules.waivable(rule)) return undefined;
        return prepared.find(
            (candidate) =>
                canonicalDiagnosticRule(candidate.rule) === canonicalDiagnosticRule(rule) &&
                selects(candidate, address),
        );
    }
    function register(subject, values) {
        for (const value of values)
            for (const entry of prepared)
                if (entry.subject === subject && !entry.matched && selects(entry, value))
                    entry.matched = true;
    }
    return {
        supportsRule: (rule) => rules.has(rule),
        registerNotes(addresses) {
            register("note", addresses);
        },
        registerSubjects(subject, values) {
            if (subject === "note" || !Object.hasOwn(EXCEPTION_SUBJECTS, subject))
                throw new TypeError(`unknown exception subject ${subject}`);
            register(subject, values);
        },
        matches(finding) {
            return Boolean(matchingEntry(finding));
        },
        suppress(finding) {
            const entry = matchingEntry(finding);
            if (!entry) return false;
            entry.count++;
            return true;
        },
        counts: () => prepared.map((entry) => entry.count),
        audit: () =>
            prepared.flatMap((entry, index) =>
                !entry.matched ? [{ index, kind: "unmatched-address" }]
                : entry.count === 0 ? [{ index, kind: "unused-exception" }]
                : [],
            ),
    };
}
