/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { SECRET, SPOILER, spoilerClass } from "./spoiler-aliases.mjs";

/**
 * A name an id, a class or an attribute key may carry.
 *
 * One letter first, then letters, digits, `_` and `-`: a CSS class and an
 * attribute key are written this way wherever they appear.
 */
const NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;

/**
 * Read the shared braced attribute grammar used by body extensions.
 * Callers validate which names and classes their extension understands.
 *
 * The class `.secret` is read as `.spoiler`, so every construct that takes a
 * class sees one name for the spoiler mark; writing both is a duplicate.
 * @param {string} source - Text inside the braces.
 * @param {object} [options={}]
 * @param {RegExp} [options.idPattern=NAME] - What an `#id` may be named. A
 *   construct whose id is published as an HTML `id` admits a digit first and
 *   passes a looser pattern; the default is the pattern every other name takes.
 * @param {boolean} [options.positions=false] - Retain the first supplied
 *   attribute's key/value ranges as UTF-16 offsets within this input.
 * @returns {{id: string, classes: string[], values: Record<string, string>, problems: string[], problemRules: string[],
 *   assignments: Array<{key: string, value: string}>, positions?: Record<string, {key: {start: number, end: number}, value: {start: number, end: number}}>}}
 */
export function parseExtensionAttributes(source, { idPattern = NAME, positions = false } = {}) {
    const text = String(source ?? "");
    const result = {
        id: "",
        classes: [],
        values: {},
        problems: [],
        problemRules: [],
        ...(positions ? { positions: {} } : {}),
    };
    const assignments = [];
    const writtenClasses = new Set();
    Object.defineProperty(result, "assignments", { value: assignments, enumerable: false });
    const problemRules = result.problemRules;
    Object.defineProperty(result, "problemRules", { value: problemRules, enumerable: false });
    const problem = (rule, message) => {
        result.problems.push(message);
        problemRules.push(rule);
    };
    let at = 0;
    while (at < text.length) {
        while (/\s/.test(text[at] ?? "")) at++;
        if (at >= text.length) break;
        const start = at;
        if (text[at] === "#" || text[at] === ".") {
            const kind = text[at++];
            while (at < text.length && !/\s/.test(text[at])) at++;
            const name = text.slice(start + 1, at);
            if (!(kind === "#" ? idPattern : NAME).test(name)) {
                problem(
                    kind === "#" ?
                        "content.attribute-id-invalid"
                    :   "content.attribute-class-invalid",
                    `invalid ${kind === "#" ? "id" : "class"} attribute ${text.slice(start, at)}`,
                );
            } else if (kind === "#") {
                if (result.id)
                    problem(
                        "content.attribute-id-duplicate",
                        "an attribute list has more than one id",
                    );
                else result.id = name;
            } else if (result.classes.includes(spoilerClass(name))) {
                problem(
                    "content.attribute-class-duplicate",
                    writtenClasses.has(name) ?
                        `class .${name} is written twice`
                    :   `classes .${SECRET} and .${SPOILER} are two spellings of one class`,
                );
            } else {
                writtenClasses.add(name);
                result.classes.push(spoilerClass(name));
            }
            continue;
        }
        const key = /^[A-Za-z][A-Za-z0-9_-]*/.exec(text.slice(at))?.[0];
        if (!key || text[at + key.length] !== "=") {
            while (at < text.length && !/\s/.test(text[at])) at++;
            problem(
                "content.attribute-assignment-invalid",
                `${text.slice(start, at)} is not a key=value attribute`,
            );
            continue;
        }
        const keyEnd = at + key.length;
        at += key.length + 1;
        let value = "",
            valueStart = at,
            valueEnd;
        if (text[at] === '"') {
            at++;
            valueStart = at;
            let closed = false;
            while (at < text.length) {
                if (text[at] === '"') {
                    valueEnd = at;
                    at++;
                    closed = true;
                    break;
                }
                if (text[at] === "\\" && ["\\", '"'].includes(text[at + 1])) at++;
                value += text[at++];
            }
            valueEnd ??= at;
            if (!closed)
                problem("content.attribute-quote-unclosed", `${key} has an unclosed quoted value`);
            if (at < text.length && !/\s/.test(text[at])) {
                while (at < text.length && !/\s/.test(text[at])) at++;
                problem(
                    "content.attribute-quote-trailing",
                    `${key} has text after its quoted value`,
                );
            }
        } else {
            while (at < text.length && !/\s/.test(text[at])) value += text[at++];
            valueEnd = at;
            if (/[{},"\[\]]/.test(value))
                problem("content.attribute-value-quote", `${key} needs a quoted value`);
        }
        assignments.push({ key, value });
        if (!value) problem("content.attribute-value-required", `${key} needs a value`);
        if (Object.hasOwn(result.values, key))
            problem("content.attribute-key-duplicate", `${key} is written twice`);
        else {
            result.values[key] = value;
            if (positions)
                result.positions[key] = {
                    key: { start, end: keyEnd },
                    value: { start: valueStart, end: valueEnd },
                };
        }
    }
    return result;
}

/** A Boolean attribute is spelled exactly `true` or `false`. */
export function booleanAttribute(value, key) {
    if (value === "true") return true;
    if (value === "false") return false;
    throw new TypeError(`${key} needs the literal value true or false`);
}

/**
 * Attributes a construct's own markup owns, so an author sets them through
 * `#id` and `.class` rather than through a key.
 */
const OWNED = Object.freeze(["id", "class"]);

/**
 * The attribute keys no construct writes onto an element.
 *
 * `id=` and `class=` are refused in favour of `#id` and `.class`, which the
 * grammar already states; a key beginning `on` is an event handler, and nothing
 * authored in a note becomes code on a published page.
 *
 * Shared by every construct that writes an author's attributes onto an element,
 * because a refusal that held on one and not the next would be the hole the
 * other construct is checked for.
 *
 * @param {Record<string, string>} values - The `key=value` attributes parsed.
 * @returns {{rule: string, message: string}[]} One finding per refused key, in the order written.
 */
export function refusedAttributeFindings(values) {
    const problems = [];
    for (const key of Object.keys(values ?? {})) {
        if (OWNED.includes(key.toLowerCase())) {
            problems.push({
                rule: "content.attribute-owned",
                message: `set ${key} with ${key.toLowerCase() === "id" ? "#id" : ".class"} rather than ${key}=`,
            });
        } else if (key === "map") {
            problems.push({ rule: "content.attribute-map", message: "map is not an attribute" });
        } else if (/^on/i.test(key)) {
            problems.push({
                rule: "content.attribute-event-handler",
                message: `${key} is an event handler and is not written`,
            });
        }
    }
    return problems;
}

/** Return refused attribute messages. */
export function refusedAttributes(values) {
    return refusedAttributeFindings(values).map(({ message }) => message);
}
