/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const RULE_CODE = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;

/**
 * Declare diagnostic rules and reject duplicate or undocumented codes.
 * External guards extend the registry with their own rule declarations.
 *
 * @param {{code: string, description: string}[]} definitions - Declared rules.
 * @returns {{has: (code: string) => boolean, list: () => {code: string, description: string}[], extend: (more: {code: string, description: string}[]) => object}} Immutable rule registry.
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
        rules.set(
            definition.code,
            Object.freeze({ code: definition.code, description: definition.description.trim() }),
        );
    }
    return Object.freeze({
        has: (code) => rules.has(code),
        list: () => Array.from(rules.values()),
        extend: (more) => createDiagnosticRuleRegistry([...rules.values(), ...more]),
    });
}

/**
 * Track note-level diagnostic exceptions over a complete run.
 * Register the complete local note inventory before auditing. The same tracker
 * can be passed to each build stage and to external guards.
 *
 * @param {object} options - Exception context.
 * @param {{has: (code: string) => boolean}} options.rules - Known rule registry.
 * @param {{rule: string, address: string, reason: string}[]} options.entries - Authored exceptions.
 * @param {string} options.contentPackage - Local content package.
 * @returns {object} A run-scoped exception tracker.
 */
export function createExceptionTracker({ rules, entries, contentPackage }) {
    if (!rules || typeof rules.has !== "function")
        throw new TypeError("a diagnostic rule registry is required");
    if (typeof contentPackage !== "string" || !contentPackage.trim())
        throw new TypeError("a content package is required");
    if (!Array.isArray(entries)) throw new TypeError("exceptions must be a list");
    const prefix = `${contentPackage}-`;
    function localAddress(address) {
        if (typeof address !== "string" || !address.startsWith(prefix)) return null;
        const tail = address.slice(prefix.length);
        const separator = tail.indexOf("-");
        return separator > 0 && separator < tail.length - 1 ? tail.slice(separator + 1) : null;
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
        const pattern =
            entry.address.startsWith(prefix) ? localAddress(entry.address) : entry.address;
        if (typeof pattern !== "string" || !/^[a-zA-Z0-9*_-]+$/.test(pattern))
            throw new TypeError(`exception ${index + 1} has an invalid address pattern`);
        const matcher = new RegExp(
            `^${pattern
                .split("*")
                .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
                .join(".*")}$`,
        );
        return { rule: entry.rule, matcher, count: 0, matched: false };
    });
    return {
        registerNotes(addresses) {
            for (const address of addresses) {
                const local = localAddress(address);
                if (!local) continue;
                for (const entry of prepared) if (entry.matcher.test(local)) entry.matched = true;
            }
        },
        suppress({ rule, address }) {
            if (!rules.has(rule)) throw new TypeError(`unknown diagnostic rule ${rule}`);
            const local = localAddress(address);
            if (!local) return false;
            const entry = prepared.find(
                (candidate) => candidate.rule === rule && candidate.matcher.test(local),
            );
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
