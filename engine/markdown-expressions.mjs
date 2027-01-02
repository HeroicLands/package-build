/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { projectPopulationFrontmatter } from "./population-values.mjs";
import Handlebars from "handlebars";

import { hasAnchor, isAddressTuple, renderAddress } from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { matchAllOutsideCode, replaceOutsideCode } from "./code-fences.mjs";
import {
    calendarEras,
    DATEFROM_PATTERN,
    formatDateInCalendar,
    parseNoteDate,
} from "./note-dates.mjs";
import { numberWords, numberDigits } from "./number-words.mjs";
import { slugify } from "./content-slug.mjs";
import { WIKILINK, authoredLabel, isSamePage, parseWikilink } from "./wikilink-syntax.mjs";
import { EVENT_REFERENCE_FIELDS, eventFieldText, printEventDate } from "./event-fields.mjs";
import { noteCalendar } from "./note-calendars.mjs";
import { isGmNote } from "./note-vocabulary.mjs";
import { referenceSeverity } from "./reference-warnings.mjs";

// Keep an unavailable value distinct from an event whose actual text is "unknown".
const MISSING_EVENT = new Handlebars.SafeString("unknown");

/** Attach a stable rule to an authored expression error. */
function expressionError(Type, rule, message) {
    return Object.assign(new Type(message), { rule });
}

function referenceFault(rule, message) {
    return { rule, message };
}

/**
 * An inline expression, as an author writes one.
 *
 * Exported because a renderer that meets one has met a body this pass never ran
 * over, and has to be able to say so.
 *
 * @type {RegExp}
 */
export const EXPRESSION = /(?<![\\{])\{\{(?![{<%])([^{}\n]+)\}\}(?!\})/g;

/**
 * Which of `dateformat`'s arguments is which. Three are a calendar, a date and
 * a format. Two are a calendar and a date, unless the first is absent — a
 * `data.calendar` the note leaves unset is no calendar — or is a date that
 * names no calendar, when they are a date and a format. One is a date.
 *
 * @param {unknown[]} given - The arguments, without Handlebars' options.
 * @param {object} [dates] - The reckoning context.
 * @returns {{calendar?: unknown, authored: unknown, format?: unknown}} The roles.
 */
function dateformatArguments(given, dates) {
    if (given.length >= 3) {
        const [calendar, authored, format] = given;
        return { calendar: calendar ?? undefined, authored, format };
    }
    if (given.length < 2) return { authored: given[0] };
    const [first, second] = given;
    if (first === undefined || first === null) return { authored: second };
    if (typeof first === "number") return { authored: first, format: second };
    if (typeof first === "string" && !namesCalendar(first, dates)) {
        const trimmed = first.trim();
        const unmarked = trimmed.startsWith("~") ? trimmed.slice(1).trim() : trimmed;
        if (
            DATEFROM_PATTERN.test(unmarked) ||
            unmarked === "unknown" ||
            /^-?\d+(?:[./:\s]|$)/.test(unmarked)
        )
            return { authored: first, format: second };
        const parsed = parseNoteDate(first, { ...dates, allowUnknown: false });
        if (parsed.date && !parsed.findings.some((item) => item.severity === "error"))
            return { authored: first, format: second };
    }
    return { calendar: first, authored: second };
}

/**
 * Whether a string names a calendar or one of its eras.
 *
 * @param {string} value - The string.
 * @param {object} [dates] - The reckoning context.
 * @returns {boolean} Whether it resolves to one.
 */
function namesCalendar(value, dates) {
    try {
        return calendarEras(value, dates).length > 0;
    } catch {
        return false;
    }
}

/**
 * Every helper an expression may call, with the parameters it takes.
 *
 * **This is the one list.** The engine registers from it and the authoring
 * document is checked against it, so a helper added here is a helper the
 * document must describe, and a helper the document describes but the engine
 * does not register fails the same test.
 *
 * `make` receives the render's context — the prepared SQL results and the date
 * rules — and returns the function Handlebars calls. A helper that needs
 * neither ignores it.
 */
const HELPERS = Object.freeze([
    Object.freeze({
        name: "eq",
        params: "a b",
        summary: 'True when both are the same value. Compares exactly, so 1 and "1" differ.',
        make: () => (left, right) => left === right,
    }),
    Object.freeze({
        name: "gt",
        params: "a b",
        summary: "True when a is greater than b. Both must be finite numbers.",
        make: () => numericCompare("gt", (a, b) => a > b),
    }),
    Object.freeze({
        name: "gte",
        params: "a b",
        summary: "True when a is greater than or equal to b. Both must be finite numbers.",
        make: () => numericCompare("gte", (a, b) => a >= b),
    }),
    Object.freeze({
        name: "lt",
        params: "a b",
        summary: "True when a is less than b. Both must be finite numbers.",
        make: () => numericCompare("lt", (a, b) => a < b),
    }),
    Object.freeze({
        name: "lte",
        params: "a b",
        summary: "True when a is less than or equal to b. Both must be finite numbers.",
        make: () => numericCompare("lte", (a, b) => a <= b),
    }),
    Object.freeze({
        name: "not",
        params: "value",
        summary: "True when the value is false, zero, empty or absent.",
        make: () => (value) => !value,
    }),
    Object.freeze({
        name: "and",
        params: "value …",
        summary: "True when every value given is true. Takes two or more.",
        make:
            () =>
            (...args) =>
                args.slice(0, -1).every(Boolean),
    }),
    Object.freeze({
        name: "or",
        params: "value …",
        summary: "True when any value given is true. Takes two or more.",
        make:
            () =>
            (...args) =>
                args.slice(0, -1).some(Boolean),
    }),
    Object.freeze({
        name: "words",
        params: "number",
        summary:
            "The number spelled out for running prose — `1200` becomes one thousand two hundred. " +
            "Whole numbers only; a decimal is a finding, and `digits` takes one.",
        make: () => (value) => numberWords(value),
    }),
    Object.freeze({
        name: "digits",
        params: "number",
        summary:
            "The number as a grouped numeral — `1200` becomes 1,200, and a fractional part is kept.",
        make: () => (value) => numberDigits(value),
    }),
    Object.freeze({
        name: "sql",
        params: '"query"',
        summary:
            "The single value a query returns, for use inside a sentence. The query is a quoted " +
            "string, the same SQL a table fence takes.",
        make:
            ({ sqlResults }) =>
            (query) => {
                if (typeof query !== "string" || !query.trim())
                    throw expressionError(
                        TypeError,
                        "expression.sql-query",
                        "sql needs a nonempty query string",
                    );
                const result = sqlResults?.get(query);
                if (!result)
                    throw expressionError(
                        RangeError,
                        "expression.sql-unprepared",
                        `SQL expression has no prepared result: ${query}`,
                    );
                if (result.error)
                    throw expressionError(
                        RangeError,
                        result.rule,
                        `SQL expression failed: ${result.error}`,
                    );
                return result.value;
            },
    }),
    Object.freeze({
        name: "dateformat",
        params: '[calendar] date ["format"]',
        summary:
            "A date written in a calendar. The calendar is an Address or its shortcode; left " +
            "out, it is the note's own calendar — its `data.calendar`, else its culture's, " +
            "else for a place its parents', else the configured `defaultCalendar` — and a " +
            "note with none prints a day as a plain year and day, such as `day 120 of 709`. " +
            "The date is the value a note carries, and the optional last argument names an " +
            "output pattern; left out, the calendar's `display` format prints the date when it " +
            "declares one, else its `std` format.",
        make:
            ({ dates, fm, onFinding }) =>
            (...args) => {
                const { calendar, authored, format } = dateformatArguments(
                    args.slice(0, -1),
                    dates,
                );
                if (
                    !(
                        calendar === undefined ||
                        typeof calendar === "string" ||
                        isAddressTuple(calendar)
                    ) ||
                    !["string", "number"].includes(typeof authored) ||
                    !(format === undefined || typeof format === "string")
                )
                    throw expressionError(
                        TypeError,
                        "expression.date-arguments",
                        "dateformat needs a date, and takes a calendar Address",
                    );
                const parsed = parseNoteDate(authored, { ...dates, allowUnknown: false });
                for (const finding of parsed.findings)
                    if (finding.severity === "warning") onFinding(finding);
                const error = parsed.findings.find((item) => item.severity === "error");
                if (!parsed.date && !error && parsed.findings.length) return String(authored);
                if (error || !parsed.date)
                    throw expressionError(
                        RangeError,
                        error?.rule ?? "expression.date-invalid",
                        error?.message ?? "date does not resolve",
                    );
                const reference =
                    calendar === undefined ? noteCalendar(fm, dates)
                    : isAddressTuple(calendar) ? renderAddress(calendar)
                    : calendar;
                if (reference === undefined)
                    return printEventDate(authored, parsed.date, dates, { plain: true });
                const printable = formatDateInCalendar(parsed.date, reference, dates, format, {
                    display: true,
                    onFinding,
                });
                if (!printable)
                    throw expressionError(
                        RangeError,
                        "expression.date-calendar",
                        `date cannot be printed in calendar ${reference}`,
                    );
                return printable.prose ?? printable.text;
            },
    }),
    Object.freeze({
        name: "ref",
        params:
            'address [show="number"|"full"|"title"] ' +
            '| address field="when"|"until"|"kind"|"summary"|"name"',
        summary:
            'A link to a captioned item, by its anchor — `"#thorn"` on this note, ' +
            '`"note-address#thorn"` on another. `show` is `number` (the default, and ' +
            'admitted explicitly), rendering "Figure 13"; `full`, the number and the ' +
            "caption; or `title`, the caption alone. Always renders as a link to the " +
            "figure, and a link inside the caption contributes only its label text. " +
            "The number rendered is the one the figure carries on the surface doing " +
            "the rendering, whichever note names it. With `field` in place of `show`, " +
            'the address names an event — `"place-ironfells#sack"`, `"#sack"` on this ' +
            'note, or `"lore-founding"` for a note holding one event — and the reference ' +
            "prints that event's `when`, `until`, `kind`, `summary` or `name` as plain " +
            "text, never a link; a date prints as the note format prints any date.",
        make:
            ({ figures, eventContext, onMissingEvent }) =>
            (address, options) => {
                const hash = options?.hash ?? {};
                if (Object.hasOwn(hash, "show") && Object.hasOwn(hash, "form"))
                    throw expressionError(
                        RangeError,
                        "expression.ref-form-and-field",
                        "ref takes show= or form=, not both",
                    );
                if (Object.hasOwn(hash, "field")) {
                    if (Object.hasOwn(hash, "form") || Object.hasOwn(hash, "show"))
                        throw expressionError(
                            RangeError,
                            "expression.ref-form-and-field",
                            REF_BOTH_FAULT,
                        );
                    const result = eventReference(address, hash.field, eventContext);
                    if (result.problem && referenceSeverity(result.rule) === "warning") {
                        onMissingEvent(result.rule, result.problem, options.loc.start.column);
                        return MISSING_EVENT;
                    }
                    if (result.problem)
                        throw expressionError(RangeError, result.rule, result.problem);
                    return result.text;
                }
                const form = hash.show ?? hash.form ?? "number";
                const formFault = refFormFault(form);
                if (formFault) throw expressionError(RangeError, "expression.ref-form", formFault);
                if (typeof address !== "string" || !address.trim())
                    throw expressionError(
                        TypeError,
                        "expression.ref-address",
                        "ref needs an address naming a figure's anchor",
                    );
                const { parsed, figure, crossNote, noteFound, url } = refFigure(address, figures);
                if (!figure)
                    throw expressionError(
                        RangeError,
                        !crossNote ? "expression.ref-own-figure"
                        : !noteFound ? "expression.ref-target-note"
                        : "expression.ref-target-figure",
                        refNotFoundFault(address, parsed, crossNote, noteFound),
                    );
                if (form === "number" && !figure.label)
                    throw expressionError(
                        RangeError,
                        "expression.ref-unnumbered",
                        'a reference to an unnumbered caption requires form="title" or form="full"',
                    );
                if (form !== "number" && !figure.hasCaption)
                    throw expressionError(
                        RangeError,
                        "expression.ref-caption",
                        refNoCaptionFault(form, parsed),
                    );
                return renderRef(figure, parsed, form, { url, link: figures?.link });
            },
    }),
]);

/** What a reference writing both `form` and `field` is told. */
const REF_BOTH_FAULT = "ref takes show= or form= for a figure, or field= for an event, not both";

/** An event field is a literal, even when a helper supplies the address. */
function eventFieldFault(field) {
    return EVENT_REFERENCE_FIELDS.includes(field) ? null : (
            `ref's field must be one of ${EVENT_REFERENCE_FIELDS.join(", ")}`
        );
}

/**
 * The text one event reference prints, or why it prints nothing.
 *
 * The address is read through the wikilink grammar, as a figure reference's
 * is: `"#sack"` names an event of this note, `"place-ironfells#sack"` one of
 * another, and `"lore-founding"` a note holding exactly one event. The anchor
 * must be one the note declares, and an `event` one.
 *
 * @param {unknown} address - The reference's address.
 * @param {unknown} field - The field to print, one of {@link EVENT_REFERENCE_FIELDS}.
 * @param {{events?: {note: (written: string) => object|null|undefined,
 *   own?: (fm: object) => object|undefined}, fm?: object,
 *   dates?: object, showGm?: boolean}} context - Every note's events, this note's frontmatter,
 *   and the reckoning context.
 * @returns {{text: string}|{problem: string, rule: string}} The text, with any link reduced to
 *   its label, or the finding's message.
 */
function eventReference(address, field, { events, fm, dates, showGm } = {}) {
    const fieldFault = eventFieldFault(field);
    if (fieldFault) return { rule: "expression.event-field", problem: fieldFault };
    if (typeof address !== "string" || !address.trim())
        return {
            rule: "expression.event-address",
            problem: "ref needs an address naming an event",
        };
    if (!events?.note)
        return {
            rule: "expression.event-resolution",
            problem: `ref "${address}" names an event, and this build resolves none`,
        };
    const parsed = parseWikilink(address);
    const same = isSamePage(parsed);
    const note = same ? events.own?.(fm) : events.note(parsed.target);
    if ((!same && note === null) || (hasAnchor(address) && !isAddressSegment(parsed.anchor)))
        return {
            rule: "expression.event-address",
            problem: `ref "${address}" needs a valid note address or #event id`,
        };
    if (!note || (note.gm && !showGm))
        return {
            rule: same ? "expression.event-own-note" : "expression.event-target-note",
            problem:
                same ?
                    `ref "${address}" names an event of this note, which this build does not resolve`
                :   `ref "${address}" addresses "${parsed.target}", which names no note this build resolves`,
        };
    let event;
    if (parsed.anchor) {
        const anchor = note.anchors.find((one) => one?.slug === parsed.anchor);
        event = note.events.find((one) => one.id === parsed.anchor);
        if (anchor && anchor.kind !== "event")
            return {
                rule: "expression.event-anchor-kind",
                problem:
                    `ref "${address}" names "#${parsed.anchor}", a ${anchor.kind ?? "prose"} ` +
                    "anchor — field= reads an event",
            };
        if (!event)
            return {
                rule: "expression.event-anchor-missing",
                problem: `ref "${address}" names no anchor "#${parsed.anchor}" in "${note.target}"`,
            };
    } else {
        if (note.events.length !== 1)
            return {
                rule:
                    note.events.length === 0 ?
                        "expression.event-absent"
                    :   "expression.event-ambiguous",
                problem:
                    note.events.length === 0 ?
                        `ref "${address}" names "${note.target}", which holds no events`
                    :   `ref "${address}" names "${note.target}", which holds ` +
                        `${note.events.length} events — name one as "${parsed.target}#<id>"`,
            };
        event = note.events[0];
    }
    const value = eventFieldText(event, field, dates, fm ? noteCalendar(fm, dates) : undefined);
    if (value.invalid)
        return {
            rule: "expression.event-field",
            problem: `ref "${address}" field="${field}": the event has an invalid value for this field`,
        };
    if (value.missing)
        return {
            rule: "expression.event-field-missing",
            problem: `ref "${address}" field="${field}": that event states no ${field}`,
        };
    return { text: flattenCaptionLinks(value.text) };
}

/** The closed set of forms a figure reference may render as; `number` is the default. */
const REF_FORMS = Object.freeze(["number", "full", "title"]);

/**
 * Whether a `ref` helper's `form` is one of {@link REF_FORMS}.
 * @param {unknown} form - The resolved value, quoted or not.
 * @returns {string|null} A finding message, or `null` when the form is valid.
 */
function refFormFault(form) {
    return REF_FORMS.includes(form) ? null : `ref's form must be one of ${REF_FORMS.join(", ")}`;
}

/**
 * The figure a `ref` address names, read through the wikilink grammar's own
 * address parsing rather than a second parser.
 *
 * A same-page address reads `figures.get`. A cross-note address reads
 * `figures.note`, which resolves the written address exactly as a wikilink
 * does and hands back the target's own figures and its own address — a build
 * that resolves no cross-note reference simply omits `note`, and every
 * cross-note address is then refused alike.
 *
 * @param {string} address - `"#thorn"` or `"note-address#thorn"`.
 * @param {{get: (id: string) => object|undefined,
 *   note?: (address: string) => {url: string|null,
 *   figures: Map<string, object>}|undefined, link?: Function}} [figures] -
 *   This note's figures, and how to reach another note's.
 * @returns {{parsed: object, figure: object|null, crossNote: boolean,
 *   noteFound: boolean, url: string|null}} The parsed address, the figure it
 *   names (`null` when none matches), whether the address names another
 *   note, whether that note was found at all, and the target's own address
 *   (`null` for a same-page reference).
 */
function refFigure(address, figures) {
    const parsed = parseWikilink(address);
    if (isSamePage(parsed)) {
        return {
            parsed,
            figure: figures?.get(parsed.anchor) ?? null,
            crossNote: false,
            noteFound: true,
            url: null,
        };
    }
    const note = figures?.note?.(parsed.target);
    if (!note) return { parsed, figure: null, crossNote: true, noteFound: false, url: null };
    return {
        parsed,
        figure: note.figures.get(parsed.anchor) ?? null,
        crossNote: true,
        noteFound: true,
        url: note.url ?? null,
    };
}

/** The message for a `ref` address naming no figure, same-note or across notes. */
function refNotFoundFault(address, parsed, crossNote, noteFound) {
    if (!crossNote) return `ref "${address}" names no figure for anchor "#${parsed.anchor}"`;
    if (!noteFound)
        return `ref "${address}" addresses "${parsed.target}", which names no note this build resolves`;
    return `ref "${address}" names no figure for anchor "#${parsed.anchor}" in "${parsed.target}"`;
}

/** The message for a `full` or `title` reference to a figure with no caption. */
function refNoCaptionFault(form, parsed) {
    return `ref form="${form}" needs a caption, and figure "#${parsed.anchor}" has none`;
}

/**
 * A figure caption's markdown, with every link flattened to its label text.
 *
 * `ref` renders as a link, so a link nested inside the label it wraps would be
 * a second anchor — invalid HTML, and unreadable in Typst. Emphasis and an
 * icon embed nest inside an anchor legally, and are left as written.
 *
 * @param {string} caption - The figure's raw caption markdown.
 * @returns {string} The caption, every link reduced to its label.
 */
function flattenCaptionLinks(caption) {
    return String(caption ?? "")
        .replace(WIKILINK, (_all, inner) => {
            const link = parseWikilink(inner);
            return authoredLabel(link) ?? link.inner;
        })
        .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1");
}

/** A `ref` call's label text, for the form it was asked to render. */
function refLabel(figure, form) {
    if (form === "number") return figure.label;
    const title = flattenCaptionLinks(figure.caption);
    return form === "title" || !figure.label ? title : `${figure.label}: ${title}`;
}

/**
 * The default rendering of a `ref` call — a Markdown link to the figure's
 * anchor, on the target's own address when the reference crosses notes.
 *
 * @param {{anchor: string, url: string|null}} target - The anchor, and the
 *   target note's own address (`null` for a same-page reference).
 * @param {string} label - The link's text.
 * @returns {string} `[label](url#anchor)`, `url` empty for a same-page link.
 */
function defaultRefLink({ anchor, url }, label) {
    return `[${label}](${url ?? ""}#${slugify(anchor)})`;
}

/**
 * A `ref` call's rendered Markdown, always a link to the figure's anchor.
 *
 * `link`, when the surface supplies one, replaces the default Markdown link
 * — the one override this build needs is Foundry, which addresses a figure
 * through its own wikilink conversion rather than through an anchor fragment
 * a journal page cannot resolve.
 *
 * @param {object} figure - The figure record.
 * @param {object} parsed - The parsed `ref` address.
 * @param {string} form - One of {@link REF_FORMS}.
 * @param {{url: string|null, link?: (target: {anchor: string, url: string|null},
 *   label: string) => string}} context - The target's own address, and the
 *   surface's own link renderer.
 */
function renderRef(figure, parsed, form, { url, link } = {}) {
    const label = refLabel(figure, form);
    const render = link ?? defaultRefLink;
    return render({ anchor: parsed.anchor, url }, label);
}

/**
 * A comparison of two numbers, which refuses anything else.
 *
 * Four helpers differ only in the comparison, and a value that is not a finite
 * number is a finding rather than a silent `false`.
 *
 * @param {string} name - The helper's name, for the message.
 * @param {(a: number, b: number) => boolean} compare - The comparison.
 * @returns {(left: unknown, right: unknown) => boolean} The helper.
 */
function numericCompare(name, compare) {
    return (left, right) => {
        const finite = (value) =>
            typeof value === "bigint" || (typeof value === "number" && Number.isFinite(value));
        if (!finite(left) || !finite(right))
            throw expressionError(
                TypeError,
                "expression.comparison-operands",
                `${name} needs two finite numbers`,
            );
        return compare(left, right);
    };
}

/**
 * Each helper's parameters and what it does, keyed by name.
 *
 * The authoring document describes this surface, and a test holds the two
 * together. A consumer reads it to list what an expression may call.
 *
 * @type {Readonly<Record<string, Readonly<{params: string, summary: string}>>>}
 */
export const EXPRESSION_HELPERS = Object.freeze(
    Object.fromEntries(
        HELPERS.map(({ name, params, summary }) => [name, Object.freeze({ params, summary })]),
    ),
);

/** Find SQL helper calls, including calls nested inside Boolean expressions. */
export function sqlQueriesInMarkdown(body, fm = {}) {
    const queries = [];
    const queryValue = (parameter) => {
        if (parameter?.type === "StringLiteral") return parameter.value;
        if (parameter?.type !== "PathExpression") return null;
        return parameter.parts.reduce((value, part) => value?.[part], fm);
    };
    const visit = (node) => {
        if (!node || typeof node !== "object") return;
        if (node.path?.original === "sql") {
            const query = queryValue(node.params?.[0]);
            if (typeof query === "string") queries.push(query);
        }
        for (const parameter of node.params ?? []) visit(parameter);
    };
    for (const match of matchAllOutsideCode(body, EXPRESSION)) {
        try {
            for (const node of Handlebars.parse(match[0]).body) visit(node);
        } catch {
            // The render pass reports the malformed expression at its source position.
        }
    }
    return queries;
}

/**
 * A `ref` call's fault, told from its AST node rather than its rendered
 * result. **Only the AST tells a quoted `"full"` from an unquoted `full`** —
 * Handlebars resolves the unquoted form against the render context before a
 * helper ever sees it, so by the time `ref` runs the two are the same value
 * and the distinction is gone.
 *
 * @param {object} node - A `MustacheStatement`/`SubExpression` AST node.
 * @param {object} [figures] - This note's figures, and how to reach another
 *   note's — see {@link refFigure}.
 * @param {object} [eventContext] - What an event reference reads — see
 *   {@link eventReference}.
 * @returns {{rule: string, message: string}|null} A finding, or `null` when the call is sound.
 */
function refCallFault(node, figures, eventContext) {
    const oldPair = node.hash?.pairs?.find((entry) => entry.key === "form");
    const showPair = node.hash?.pairs?.find((entry) => entry.key === "show");
    if (oldPair && showPair)
        return referenceFault(
            "expression.ref-form-and-field",
            "ref takes show= or form=, not both",
        );
    const pair = showPair ?? oldPair;
    const fieldPair = node.hash?.pairs?.find((entry) => entry.key === "field");
    if (fieldPair) {
        if (fieldPair.value.type !== "StringLiteral")
            return referenceFault(
                "expression.ref-field-quoted",
                "ref's field must be a quoted string — one of " + EVENT_REFERENCE_FIELDS.join(", "),
            );
        if (pair) return referenceFault("expression.ref-form-and-field", REF_BOTH_FAULT);
        const fieldFault = eventFieldFault(fieldPair.value.value);
        if (fieldFault) return referenceFault("expression.event-field", fieldFault);
        const addressParam = node.params?.[0];
        if (addressParam?.type !== "StringLiteral") return null;
        const result = eventReference(addressParam.value, fieldPair.value.value, eventContext);
        return result.problem ? referenceFault(result.rule, result.problem) : null;
    }
    if (pair && pair.value.type !== "StringLiteral")
        return referenceFault(
            "expression.ref-form-quoted",
            `ref's ${pair.key} must be a quoted string — one of ${REF_FORMS.join(", ")}`,
        );
    const form = pair ? pair.value.value : "number";
    const formFault = refFormFault(form);
    if (formFault) return referenceFault("expression.ref-form", formFault);
    const addressParam = node.params?.[0];
    const address = addressParam?.type === "StringLiteral" ? addressParam.value : null;
    // Not a literal address: left to the render pass, which reports whatever
    // the resolved value turns out to be.
    if (typeof address !== "string" || !address.trim()) return null;
    const { parsed, figure, crossNote, noteFound } = refFigure(address, figures);
    if (!figure)
        return referenceFault(
            !crossNote ? "expression.ref-own-figure"
            : !noteFound ? "expression.ref-target-note"
            : "expression.ref-target-figure",
            refNotFoundFault(address, parsed, crossNote, noteFound),
        );
    if (form === "number" && !figure.label)
        return referenceFault(
            "expression.ref-unnumbered",
            'a reference to an unnumbered caption requires form="title" or form="full"',
        );
    if (form !== "number" && !figure.hasCaption)
        return referenceFault("expression.ref-caption", refNoCaptionFault(form, parsed));
    return null;
}

/**
 * Every `ref` call's fault in a body, reachable without rendering a thing —
 * walked from the same parsed AST {@link sqlQueriesInMarkdown} walks, since a
 * `ref` call can sit nested inside a Boolean helper exactly as a `sql` one
 * can.
 *
 * @param {string} body
 * @param {object} [figures] - This note's figures, and how to reach another
 *   note's — see {@link refFigure}.
 * @param {object} [eventContext] - What an event reference reads — see
 *   {@link eventReference}.
 * @returns {Array<{offset: number, column: number, rule: string, message: string, referenceOnly: boolean}>} One entry per faulty
 *   `{{...}}` expression, `offset` into `body`, and whether it contains no SQL call.
 */
function refFaults(body, figures, eventContext) {
    const faults = [];
    for (const match of matchAllOutsideCode(body, EXPRESSION)) {
        let program;
        try {
            program = Handlebars.parse(match[0]).body;
        } catch {
            continue; // The render pass reports the malformed expression itself.
        }
        const containsSql = (node) =>
            node &&
            typeof node === "object" &&
            (node.path?.original === "sql" || Object.values(node).some(containsSql));
        const referenceOnly = !containsSql(program);
        const visit = (node) => {
            if (!node || typeof node !== "object") return;
            if (node.path?.original === "ref") {
                const fault = refCallFault(node, figures, eventContext);
                if (fault)
                    faults.push({
                        offset: match.index,
                        column: node.loc.start.column,
                        ...fault,
                        referenceOnly,
                    });
            }
            for (const parameter of node.params ?? []) visit(parameter);
        };
        for (const node of program) visit(node);
    }
    return faults;
}

function expressionContainsSql(source) {
    const contains = (node) =>
        node &&
        typeof node === "object" &&
        (node.path?.original === "sql" || Object.values(node).some(contains));
    return Boolean(contains(Handlebars.parse(source).body));
}

/** Where an offset into `body` sits, in the file's own line and column. */
function positionAt(body, offset, bodyLine) {
    const before = String(body).slice(0, offset);
    const lines = before.split("\n");
    return { line: bodyLine + lines.length - 1, column: lines.at(-1).length + 1 };
}

/**
 * Expand scalar frontmatter references and registered functions in Markdown prose.
 * @param {string} body
 * @param {{fm?: object, dates?: object, sqlResults?: Map<string, object>,
 *   figures?: {get: (id: string) => {label: string, caption: string,
 *   hasCaption: boolean}|undefined, note?: (address: string) =>
 *   {url: string|null, figures: Map<string, object>}|undefined,
 *   link?: Function}, events?: {note: (written: string) => object|null|undefined,
 *   own?: (fm: object) => object|undefined},
 *   file?: string, address?: string, bodyLine?: number, audience?: "public"|"all",
 *   onExpansion?: (expansion: {offset: number, source: string, rendered: string}) => void}} [options] -
 *   `figures` is the `ref` helper's own view of the corpus: `get` reads this
 *   note's captioned items by id, and `note` resolves another note's the
 *   way a wikilink would — omitted, a cross-note address is refused rather
 *   than looked up. `link` overrides how a resolved reference renders; the
 *   default is a Markdown link to the target's own anchor. `events` is what an
 *   event reference reads: every note's events by Address, from
 *   {@link module:engine/event-fields.eventNoteIndex}; omitted, an event
 *   reference is refused.
 * @param {"public"|"all"} [options.audience="public"] - Population visibility at this output.
 * @param {Function} [options.onExpansion] - Internal provenance callback with the expression's
 *   offset in the supplied body, original expression and rendered text.
 */
export function renderMarkdownExpressions(
    body,
    {
        fm,
        dates,
        sqlResults,
        figures,
        events,
        file,
        address,
        bodyLine = 1,
        audience = "public",
        onExpansion,
    } = {},
) {
    fm = projectPopulationFrontmatter(fm, audience);
    const findings = [];
    const engine = Handlebars.create();
    let expressionLocation = {};
    const onFinding = (finding) =>
        findings.push({
            ...finding,
            ...(file ? { file } : {}),
            ...(typeof address === "string" ? { address } : {}),
            ...expressionLocation,
        });
    const eventContext = { events, fm, dates, showGm: audience === "all" || isGmNote(fm) };
    // A literal ref is checked before evaluation and also runs as a helper.
    // Report each call once, even when a different argument fails to evaluate.
    const missing = new Set();
    const onMissingEvent = (rule, message, column) => {
        if (missing.has(column)) return;
        missing.add(column);
        const finding = {
            ...(file ? { file } : {}),
            ...(typeof address === "string" ? { address } : {}),
            line: expressionLocation.line,
            column: expressionLocation.column + column,
            severity: "warning",
            rule,
            message,
        };
        Object.defineProperty(finding, "code", { value: "reference" });
        findings.push(finding);
    };
    for (const helper of HELPERS) {
        const run = helper.make({
            sqlResults,
            dates,
            figures,
            eventContext,
            fm,
            onFinding,
            onMissingEvent,
        });
        // Handlebars evaluates sibling calls before invoking the outer helper.
        // Only the helper that needs the unavailable value skips its work.
        engine.registerHelper(helper.name, (...args) =>
            args.includes(MISSING_EVENT) ? MISSING_EVENT : run(...args),
        );
    }
    const staticFaults = new Map();
    for (const fault of refFaults(body, figures, eventContext)) {
        const atOffset = staticFaults.get(fault.offset) ?? [];
        atOffset.push(fault);
        staticFaults.set(fault.offset, atOffset);
    }
    const markdown = replaceOutsideCode(body, EXPRESSION, (source, _inside, offset) => {
        missing.clear();
        expressionLocation = positionAt(body, offset, bodyLine);
        const faults = staticFaults.get(offset);
        if (faults?.length) {
            const { line, column } = expressionLocation;
            let failed = false;
            for (const fault of faults) {
                if (referenceSeverity(fault.rule) === "warning") {
                    onMissingEvent(fault.rule, fault.message, fault.column);
                    continue;
                }
                failed = true;
                const finding = {
                    ...(file ? { file } : {}),
                    line,
                    column,
                    severity: "error",
                    ...(fault.rule ? { rule: fault.rule } : {}),
                    ...(typeof address === "string" ? { address } : {}),
                    message: `Markdown expression ${source} failed: ${fault.message}`,
                };
                if (fault.referenceOnly)
                    Object.defineProperty(finding, "code", { value: "reference" });
                findings.push(finding);
            }
            if (failed) return missing.size ? MISSING_EVENT.toString() : source;
        }
        try {
            Handlebars.parse(source);
        } catch (error) {
            const { line, column } = positionAt(body, offset, bodyLine);
            findings.push({
                ...(file ? { file } : {}),
                ...(typeof address === "string" ? { address } : {}),
                line,
                column,
                severity: "error",
                rule: "expression.syntax",
                message: `Markdown expression ${source} failed: ${error.message}`,
            });
            return source;
        }
        try {
            const result = engine.compile(source, { strict: true })(fm ?? {});
            const rendered = missing.size ? MISSING_EVENT.toString() : result;
            onExpansion?.({ offset, source, rendered });
            return rendered;
        } catch (error) {
            const { line, column } = positionAt(body, offset, bodyLine);
            const finding = {
                ...(file ? { file } : {}),
                line,
                column,
                severity: "error",
                ...(typeof error.rule === "string" ? { rule: error.rule } : {}),
                ...(typeof address === "string" ? { address } : {}),
                message: `Markdown expression ${source} failed: ${error.message}`,
            };
            if (
                typeof error.rule === "string" &&
                (error.rule.startsWith("expression.ref-") ||
                    error.rule.startsWith("expression.event-")) &&
                !expressionContainsSql(source)
            )
                Object.defineProperty(finding, "code", { value: "reference" });
            findings.push(finding);
            return missing.size ? MISSING_EVENT.toString() : source;
        }
    });
    return { markdown, findings };
}
