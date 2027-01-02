/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The infobox as a declared structure** — what a note's summary panel holds,
 * decided once here and rendered by each medium.
 *
 * A note carries an ordered list of boxes, and each medium lays that list out
 * its own way: the book flows it in the column measure, the website puts it in
 * a side rail, a Foundry Journal Page inlines it. None of them decides the
 * *content*, which is what stops the same panel being defined once per
 * renderer.
 *
 * **Two kinds of box**, exactly as `docs/content-format.md` states them:
 *
 * - A **note infobox** summarises the subject from `data:` — system-agnostic
 *   facts about the thing itself. Every type has one, because every note has a
 *   name.
 * - A **system infobox** summarises what one system makes of the note, from
 *   that system's block. There is one per system the note's type maps to, and
 *   a box whose system this note produces no document for reads
 *   {@link NOT_AVAILABLE}. A system that does not map the type at all draws
 *   no box —
 *   HM3 has no affiliations, mysteries or attributes, and a box reading "Not
 *   available" on those pages would suggest a gap in the note when the truth
 *   is about the system's scope.
 *
 * **Which boxes appear is derived, never declared a second time.** The note
 * box is the type's `data:` vocabulary; the system boxes are the note-type →
 * document-subtype map. That is what makes _every page carries exactly the
 * boxes its type maps to_ an assertion the build can make —
 * {@link assertInfoboxSet} — rather than a property nobody checks.
 *
 * **What a field is called and where it sits is the only thing declared**, in
 * {@link NOTE_FIELD_PRESENTATION} for the note box and in each system's own
 * `presentation` overlay for its box. The field *set* comes from
 * {@link NOTE_VOCABULARY} and from the system's field declaration, in their
 * declared order, so a key added to a type appears on every surface with no
 * second edit. A field an overlay does not mention still gets a row,
 * humanised from its own name.
 *
 * ## Six rules that hold in every medium
 *
 * 1. **Placement belongs to the medium.** The book puts boxes after the
 *    authored body, Foundry appends one page per box, and the website uses
 *    a side rail on wide screens and inline boxes on narrow screens.
 * 2. **It contains no image.** A picture is authored in the text with its own
 *    directive, and its position governs. {@link NOTE_FIELD_PRESENTATION}
 *    withholds the art slots for that reason and no other.
 * 3. **A section is the unit that flows.** Sections are whole and unbreakable;
 *    the panel breaks between them. This is what lets a long box cross a
 *    column or page boundary without splitting a stat grid.
 * 4. **An absent field is absent, not empty.** A row with no value is not
 *    emitted, and neither is a section with no rows — a creature carrying no
 *    equipment gets no equipment section rather than an empty one. An em-dash
 *    placeholder asserts a fact that is not there, and an empty heading asserts
 *    that something was expected and is missing.
 * 5. **A system box is never empty; it says which silence it is.** Rule 4
 *    governs rows, and a box is not a row. A mapped system that produced no
 *    document says {@link NOT_AVAILABLE}; one that produced a document holding
 *    nothing a reader has not already been shown says
 *    {@link NOTHING_BEYOND_PROFILE}. Both travel as the box's `statement`, so
 *    a medium draws one thing and decides neither.
 * 6. **Order is the toolchain's.** A medium renders boxes, sections and rows
 *    in the order given.
 *
 * ## The shape
 *
 * ```yaml
 * infoboxes:
 *   - id: note
 *     kind: note
 *     title: Profile
 *     sections:
 *       - id: profile
 *         layout: rows
 *         rows:
 *           - label: Name
 *             kind: text
 *             value: Brànwâal Dôrgaar
 *           - label: Affiliations
 *             kind: links
 *             value:
 *               - text: The Silent Talon Company
 *                 url: /thalorna/affiliation-slntlncmpny/
 *   - id: sohl
 *     kind: system
 *     system: sohl
 *     title: SoHL
 *     available: true
 *     sections:
 *       - id: attributes
 *         label: Attributes
 *         layout: grid
 *         cells: [{ label: STR, value: 14 }]
 * ```
 *
 * Four layouts, a closed set, each one the book prototype actually uses; five
 * value kinds. **A renderer switches on `layout` and `kind`, never on a field
 * name** — that is what stops the field list leaking back into a template.
 *
 * @module
 */

import { SUPERSEDED_SCENARIO_KEYS } from "./adventure-terms.mjs";
import { SCENE_ROLE_LISTS, scenarioRoleUnion } from "./scenario-scenes.mjs";
import {
    projectPopulationFrontmatter,
    populationForAudience,
    populationApparent,
    populationDiffers,
} from "./population-values.mjs";
import { isAddressTuple, parseAddress, renderAddress } from "./address.mjs";
import { referenceValue } from "./spoiler-references.mjs";
import { getFrontmatter } from "./frontmatter.mjs";
import {
    BEING_LOOK_VOCABULARY,
    NOTE_VOCABULARY,
    dataFields,
    isGmNote,
} from "./note-vocabulary.mjs";
import { ITEM_NOTE_TYPES } from "./item-entries.mjs";
import { subtypeRow } from "./document-subtypes.mjs";
import { authoredKey } from "./system-block.mjs";
import { cultureNamesItself } from "./culture-choice.mjs";
import { parseNoteDate } from "./note-dates.mjs";
import { printEventDateIn } from "./event-fields.mjs";
import { displayBeingHeight, displayBeingWeight } from "./being-measurements.mjs";
import {
    officeAnchor,
    officeRoster,
    rankAnchor,
    readStandings,
    spoilerBodies,
    standingLead,
} from "./standings.mjs";
import { AddressEntries } from "./address-values.mjs";
import { noteCalendar } from "./note-calendars.mjs";
import { languageDemonyms, nameFormsOf, normalizeName } from "./name-forms.mjs";
import { currencyRows } from "./currencies.mjs";

/**
 * How a section arranges what it holds.
 *
 * Closed, and keyed by the property the section carries its content in — a
 * renderer reads one of four keys and needs no other knowledge of the data.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const INFOBOX_LAYOUTS = Object.freeze({
    /** Label/value pairs, one per line. A profile. */
    rows: "rows",
    /** Short label/value cells packed into a grid. An attribute block. */
    grid: "cells",
    /** Groups of comma-joined entries, each run in after its label. */
    runin: "groups",
    /** One entry per line. */
    list: "entries",
});

/**
 * What a row's `value` is.
 *
 * Closed. `link` and `links` carry `{text, url?, uuid?, address?}` — the three
 * addresses a medium may need, whichever of them its own index could supply.
 *
 * @type {readonly string[]}
 */
export const INFOBOX_VALUE_KINDS = Object.freeze(["text", "number", "link", "links", "list"]);

/**
 * What a mapped system that produced no document for this note says.
 *
 * Stated rather than inferred from an empty block, because an absence is a
 * poor signal: noticing that something is missing requires already knowing it
 * should have been there, and a reader meeting one page has no way to know.
 *
 * @type {string}
 */
export const NOT_AVAILABLE = "Not available";

/**
 * What a system that does produce a document, and holds nothing a reader has
 * not already been shown, says.
 *
 * The third state of a system box, and the reason it is stated rather than
 * drawn as an empty panel: a heading over nothing asserts that something
 * should have been there. It is not {@link NOT_AVAILABLE} — the system
 * compiles this note, and a reader told otherwise would go looking for a
 * document that exists. It is that everything this system holds about the note
 * is either the subject's own fact, carried by the note box above, or a value
 * the compiler would have supplied anyway.
 *
 * @type {string}
 */
export const NOTHING_BEYOND_PROFILE = "Nothing beyond the profile";

/** The note infobox's id, which is not a system id. @type {string} */
export const NOTE_BOX_ID = "note";

/** The note infobox's title. @type {string} */
export const NOTE_BOX_TITLE = "Profile";

/** The note infobox's single section id. @type {string} */
export const NOTE_SECTION_ID = "profile";

/** @type {Readonly<Record<string, string>>} */
const BEING_SUBTYPE_LABELS = Object.freeze({
    npc: "NPC",
    character: "Character",
    creature: "Creature",
});

/**
 * What a **duration pair** is called.
 *
 * A note states an interval twice over — once as a roll formula and once as a
 * flat number of seconds — and the declaration names the two by what they hold:
 * `courseDurationFormula` and `courseDurationBase`. A page wants the thing
 * being timed and which of the two it is reading.
 *
 * Shared by the note box's overlay and by a system's, because the two
 * declarations spell these fields identically and a reader meeting an
 * affliction written one way and one written the other should meet one word.
 *
 * @type {Readonly<Record<string, {label: string}>>}
 */
export const DURATION_LABELS = Object.freeze({
    onsetDurationFormula: Object.freeze({ label: "Onset roll" }),
    onsetDurationBase: Object.freeze({ label: "Onset" }),
    healingCheckDurationFormula: Object.freeze({ label: "Healing check roll" }),
    healingCheckDurationBase: Object.freeze({ label: "Healing check" }),
    resolutionDurationFormula: Object.freeze({ label: "Resolution roll" }),
    resolutionDurationBase: Object.freeze({ label: "Resolution" }),
    bloodLossAdvanceDurationFormula: Object.freeze({ label: "Blood loss roll" }),
    bloodLossAdvanceDurationBase: Object.freeze({ label: "Blood loss" }),
    courseDurationFormula: Object.freeze({ label: "Course roll" }),
    courseDurationBase: Object.freeze({ label: "Course" }),
});

/**
 * What a gear item's two measured quantities are called, and measured in.
 *
 * Price is in the setting's unit and weight is in pounds. Both overlays read
 * the same declaration whether a fact is authored under `data:` or at its
 * destination path.
 *
 * @type {Readonly<Record<string, {label?: string, unit?: string}>>}
 */
export const GEAR_UNITS = Object.freeze({
    value: Object.freeze({ label: "Price" }),
    weight: Object.freeze({ unit: " lbs" }),
});

/**
 * The presentation overlay: what a `data:` field is called, and whether it
 * belongs in the box at all.
 *
 * **This is not a second field list.** The fields come from
 * {@link NOTE_VOCABULARY}; this says only what the vocabulary cannot — the
 * label where humanising the key is wrong, the group a field composes into,
 * and the handful of keys that are not reader-facing.
 *
 * Three properties, all optional:
 *
 * - `label` — what the row is called. Absent means the key, humanised.
 * - `withheld` — why the field carries no row. Three reasons only: it is
 *   machinery — something that steers a build or an interface rather than
 *   describing the subject, which includes a calendar's definition and a map's
 *   canvas — it is an image, which rule 2 keeps out of the box, or it is a
 *   source system's own detail, which no surface's box shows.
 * - `unit` — what the quantity is measured in, appended to the value verbatim.
 *   See {@link applyUnit}.
 * - `group` / `phrase` — the field composes into one row with its group mates
 *   rather than taking a row of its own. `phrase` turns the value into its
 *   clause; without one the value stands alone, so a field added to a group
 *   still appears.
 *
 * A key is either a field name or `<type>.<field name>`, and the qualified one
 * wins. One spelling is not one quantity across the vocabulary: `data.weight`
 * is a being's body weight, which reads as a clause of its appearance, and a
 * gear item's mass, which is a row. An overlay keyed on the bare word would
 * compose a coin's weight into its appearance.
 *
 * @type {Readonly<Record<string, {label?: string, withheld?: string,
 *   unit?: string, group?: string, phrase?: (value: any) => string}>>}
 */
export const NOTE_FIELD_PRESENTATION = Object.freeze({
    category: Object.freeze({ withheld: "listing machinery, not a subject fact" }),
    craft: Object.freeze({ withheld: "crafting machinery, presented by the system fields" }),
    detailMaterial: Object.freeze({ label: "Material detail" }),
    seeAlso: Object.freeze({
        withheld: "navigation machinery, rendered in its own reading section",
    }),
    ...DURATION_LABELS,
    ...GEAR_UNITS,
    items: Object.freeze({ withheld: "list machinery, which no infobox row draws on" }),
    "scenario.scenes": Object.freeze({ withheld: "list machinery the adventures report reads" }),
    "scenario.subjects": Object.freeze({
        withheld: "catalogue machinery for search and filtering",
    }),
    // Deprecated scenario keys: declared, and read by nothing. The cast,
    // places and cultures rows show the union over every scene instead.
    ...Object.fromEntries(
        [...Object.keys(SUPERSEDED_SCENARIO_KEYS), "party.size"]
            .filter((key) => !SCENE_ROLE_LISTS.includes(key))
            .map((key) => [
                `scenario.${key}`,
                Object.freeze({ withheld: "deprecated machinery nothing reads" }),
            ]),
    ),

    ...Object.fromEntries(
        ITEM_NOTE_TYPES.flatMap((type) =>
            ["kind", "name", "img"].map((key) => [
                `${type}.${key}`,
                Object.freeze({
                    withheld: "listing machinery, read by the notes that list this item",
                }),
            ]),
        ),
    ),

    templatePriority: Object.freeze({
        withheld: "template machinery, not a fact about the subject",
    }),
    id: Object.freeze({ withheld: "document identity machinery, not a fact about the subject" }),
    lang: Object.freeze({
        withheld: "language machinery, a code rather than a fact a reader follows",
    }),
    pack: Object.freeze({ withheld: "compendium routing machinery, not a fact about the subject" }),
    packFolder: Object.freeze({
        withheld: "compendium routing machinery, not a fact about the subject",
    }),
    harnworld: Object.freeze({
        withheld: "HârnWorld source detail, which no surface's box shows",
    }),
    color: Object.freeze({
        withheld: "sidebar machinery, not a fact about the subject",
    }),
    icon: Object.freeze({ withheld: "an image, which the box never carries" }),
    tokenIcon: Object.freeze({ withheld: "an image, which the box never carries" }),
    banner: Object.freeze({ withheld: "an image, which the box never carries" }),
    events: Object.freeze({ withheld: "chronology machinery, which no infobox row draws on" }),
    made: Object.freeze({
        withheld: "chronology machinery — an event, which no infobox row draws on",
    }),
    lost: Object.freeze({
        withheld: "chronology machinery — an event, which no infobox row draws on",
    }),
    // A calendar's definition is what dates are read through, not a fact a
    // summary row can carry: a list of months or eras is the calendar itself.
    "lore.epoch": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    "lore.months": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    "lore.weekdays": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    "lore.seasons": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    "lore.namedDays": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    "lore.eras": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    "lore.formats": Object.freeze({ withheld: "calendar machinery, not a summary row" }),
    // A map's canvas — the exported Scene and its asset fixups — is the
    // Scene itself, not a fact a summary row can carry.
    "map.scene": Object.freeze({ withheld: "canvas machinery, not a summary row" }),
    "map.fixup": Object.freeze({ withheld: "canvas machinery, not a summary row" }),
    "map.thumbnail": Object.freeze({ withheld: "an image, which the box never carries" }),
    // A language's words and a glossary's terms are what dictionary sections
    // are drawn from, not facts a summary row can carry.
    "skill.classModifiers": Object.freeze({ withheld: "word machinery, not a summary row" }),
    "skill.fields": Object.freeze({ withheld: "word machinery, not a summary row" }),
    "skill.words": Object.freeze({ withheld: "word machinery, not a summary row" }),
    "skill.affixes": Object.freeze({ withheld: "word machinery, not a summary row" }),
    "lore.glossary": Object.freeze({ withheld: "glossary machinery, not a summary row" }),
    "affiliation.glossary": Object.freeze({ withheld: "glossary machinery, not a summary row" }),

    assocSkill: Object.freeze({ label: "Skill" }),
    assocAffiliation: Object.freeze({ label: "Affiliation" }),
    "skill.parent": Object.freeze({ label: "Specializes" }),
    "governance.model": Object.freeze({ label: "Government" }),
    "governance.summary": Object.freeze({ label: "How it governs" }),
    "governance.ranks": Object.freeze({ label: "Ranks" }),
    "governance.offices": Object.freeze({ label: "Offices" }),
    "scenario.party.assumes": Object.freeze({ label: "Designed for" }),
    "party.archetypes": Object.freeze({ label: "Written for" }),
    seat: Object.freeze({ label: "Seat" }),
    "affiliation.range": Object.freeze({ label: "Active in" }),
    parents: Object.freeze({ label: "Within" }),
    lore: Object.freeze({ label: "Lore" }),
    homes: Object.freeze({ label: "Home" }),

    // The appearance clause: a being's measurements read as a sentence rather
    // than as six rows of numbers, exactly as the book prototype sets them.
    // Qualified by type, because `weight` is also what a coin weighs.
    "being.age": Object.freeze({ group: "appearance", phrase: (v) => `Age ${v}` }),
    // The `~` estimate's numeric companion — beside `age` in the index for a
    // machine to sort or filter on, not a second row for a reader who already
    // meets it inside the appearance clause.
    "being.ageYears": Object.freeze({
        withheld: "the `age` row's own machinery, not a second fact about the subject",
    }),
    "being.height": Object.freeze({ group: "appearance", phrase: displayBeingHeight }),
    "being.weight": Object.freeze({ group: "appearance", phrase: displayBeingWeight }),
    "being.frame": Object.freeze({ group: "appearance", phrase: (v) => `${v} frame` }),
    "being.appearance.eye_color": Object.freeze({
        group: "appearance",
        phrase: (v) => `${lookLabel("appearance.eye_color", v)} eyes`,
    }),
    "being.appearance.hair_color": Object.freeze({
        group: "appearance",
        phrase: (v) => `${lookLabel("appearance.hair_color", v)} hair`,
    }),
    "being.appearance.skin_color": Object.freeze({
        group: "appearance",
        phrase: (v) => `${lookLabel("appearance.skin_color", v)} skin`,
    }),
    "being.appearance.complexion": Object.freeze({
        group: "appearance",
        whole: true,
        phrase: (v) => `${humanizedList(v)} complexion`,
    }),
    "being.appearance.extra_features": Object.freeze({ group: "appearance" }),
});

/**
 * One field's overlay entry, qualified by type where the declaration qualifies
 * it.
 *
 * `<type>.<field>` wins over the bare name, so a spelling two types use for two
 * quantities can be said differently on each without splitting the overlay.
 *
 * **Keyed by the key an author writes, not by the path a declaration names.**
 * One fact has two declarations — the note vocabulary's `weight` and an item
 * field's `data.weight` — and the overlay says what a *reader* is shown, which
 * is one word either way. So the container is dropped before the lookup, and
 * `GEAR_UNITS` answers for both sides with one entry.
 *
 * @param {Readonly<Record<string, object>>} presentation - The overlay.
 * @param {string|undefined} type - The note's type.
 * @param {string} name - The field's declared name.
 * @returns {object} The entry, or an empty one.
 */
export function overlayFor(presentation, type, name) {
    const key = authoredKey(name);
    return presentation?.[`${type}.${key}`] ?? presentation?.[key] ?? {};
}

/** What a composed group's row is called. @type {Readonly<Record<string, string>>} */
const GROUP_LABELS = Object.freeze({ appearance: "Appearance" });

/** Whether a value is a plain mapping. */
function isMapping(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
/**
 * The words a note writes when it means "there is nothing here".
 *
 * A corpus states an absence three ways, and only two of them are the absence
 * of a value: the key is omitted, or it holds the field's own default. The
 * third is a **sentinel** — a token standing in for the unset state, spelled
 * however the note happened to spell it. `potency: na` and `category: none`
 * are not a sodium potion and a category called None; they are two authors
 * writing "not applicable" in the space a value would go.
 *
 * Compared after {@link normalizeToken} strips everything but letters, so
 * `n/a`, `N/A` and `not applicable` are one word and `none of the above` is
 * not one of them.
 *
 * @type {readonly string[]}
 */
export const UNSET_VALUES = Object.freeze([
    "na",
    "none",
    "notapplicable",
    "unset",
    "null",
    "undefined",
]);

/**
 * A value reduced to its letters, lowercased.
 *
 * @param {unknown} value - The authored value.
 * @returns {string} The token.
 */
function normalizeToken(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z]/g, "");
}

/**
 * Whether a value is a word meaning "nothing here" rather than a value.
 *
 * @param {unknown} value - The authored value.
 * @returns {boolean} Whether it is one of {@link UNSET_VALUES}.
 */
export function isUnsetSentinel(value) {
    if (typeof value !== "string") return false;
    return UNSET_VALUES.includes(normalizeToken(value));
}

/**
 * Whether a value is worth a row.
 *
 * A field declaring `nullText` handles explicit null before this general test.
 * Rule 4: an absent field is absent. `null`, `""` and `[]` are how the corpus
 * writes "nobody filled this in" — a note that declares every key of its type
 * and leaves most of them empty is the ordinary shape, not the exception — and
 * so is a sentinel, which is the same absence written as a word. Judged here
 * rather than per field, because a sentinel that reaches a page reaches it the
 * same way whichever box was building the row.
 *
 * @param {unknown} value - The authored value.
 * @returns {boolean} Whether to emit it.
 */
export function hasValue(value) {
    if (isAddressTuple(value)) return true;
    if (value == null) return false;
    if (typeof value === "string") return value.trim() !== "" && !isUnsetSentinel(value);
    if (Array.isArray(value)) return value.some((entry) => hasValue(entry));
    if (isMapping(value)) return false;
    return true;
}

/**
 * A key as a reader sees it: `healingRate` → `Healing rate`.
 *
 * The last dotted segment only — a nested key's container is already said by
 * the section it sits in, and "Appearance eye color" says it twice.
 *
 * @param {string} name - The declared key.
 * @returns {string} The label.
 */
export function humanizeFieldName(name) {
    const leaf =
        String(name ?? "")
            .split(".")
            .pop() ?? "";
    const words = leaf
        .replace(/[_-]+/g, " ")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .trim()
        .toLowerCase();
    return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/** The declared appearance label, or the authored value if it is unknown. */
function lookLabel(field, value) {
    return (
        BEING_LOOK_VOCABULARY[field]?.find((word) => word.value === value)?.label.toLowerCase() ??
        humanizeValue(value)
    );
}

/**
 * An enumerated value as a reader sees it: `greying_brown` → `greying brown`.
 *
 * @param {unknown} value - The authored value.
 * @returns {string} The text.
 */
export function humanizeValue(value) {
    if (isAddressTuple(value)) value = value.shortcode;
    return String(value ?? "")
        .replace(/[_-]+/g, " ")
        .trim();
}

/**
 * Several enumerated values as one clause — `weathered, ruddy and scarred`.
 *
 * A list field reads as a single phrase, so the noun it qualifies is said
 * once rather than once per value. Internal: the phrase that wants it is
 * declared in this module.
 *
 * @param {unknown} value - A list of values.
 * @returns {string} The text.
 */
function humanizedList(value) {
    const parts = (Array.isArray(value) ? value : [])
        .filter((entry) => entry !== undefined && entry !== null && entry !== "")
        .map((entry) => humanizeValue(entry));
    if (parts.length < 2) return parts[0] ?? "";
    return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/**
 * A value as a row shows it.
 *
 * A **single lowercase token** is an enumerated value — `male`, `medium`,
 * `city-state` — and a row reading "male" beside a name reads as a fault
 * rather than as a value, so its words are capitalised. Anything else is prose
 * the author wrote and is shown as written: title-casing "a dispossessed
 * noble" would be this build editing the corpus.
 *
 * @param {unknown} value - The authored value.
 * @returns {string} The text.
 */
export function presentValue(value) {
    if (isAddressTuple(value)) value = value.shortcode;
    if (!/^[a-z][a-z0-9_-]*$/.test(String(value ?? ""))) return String(value ?? "");
    const text = humanizeValue(value);
    return text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/**
 * Whether a built value is worth a row.
 *
 * Separate from {@link hasValue}, which judges what an author wrote: a `link`
 * value is a mapping and a `links` value is a list of them, and both are
 * exactly what the authored form is not.
 *
 * @param {string} kind - One of {@link INFOBOX_VALUE_KINDS}.
 * @param {unknown} value - The built value.
 * @returns {boolean} Whether to emit the row.
 */
export function hasRenderableValue(kind, value) {
    if (kind === "link") return Boolean(value && value.text);
    if (kind === "links" || kind === "list") return Array.isArray(value) && value.length > 0;
    return hasValue(value);
}

/**
 * The value kind a `data:` declaration implies.
 *
 * Read from the declaration's own shape rather than from the value, so two
 * notes of one type describe the same field the same way — a one-entry list
 * and a two-entry list are both `links`.
 *
 * @param {object} field - A `DataFieldSpec`.
 * @param {unknown} value - The authored value, for the shapes the declaration
 *   makes no claim about.
 * @returns {string} One of {@link INFOBOX_VALUE_KINDS}.
 */
export function valueKindOf(field, value) {
    if (field?.kind === "address" || field?.shape === "a wikilink") return "link";
    if (
        (field?.kind === "list" && field?.entryKind === "address") ||
        field?.shape === "list of wikilinks"
    )
        return "links";
    if (field?.kind === "number") return "number";
    if (field?.kind === "list") return "list";
    if (field?.kind === "string") return "text";
    return Array.isArray(value) ? "list" : "text";
}

/**
 * A number as a reader reads it in a profile: under a million in full with
 * thousands separators (`850`, `12,500`), and from a million up in words with
 * at most one decimal (`11 million`, `1.2 million`, `3 billion`). Every figure
 * the setting gives at that scale is an estimate, and the words say so.
 * Decimals below a million keep the digits they were written with.
 *
 * @param {number} value - The number.
 * @returns {string} The text the row shows.
 */
export function formatQuantity(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    const size = Math.abs(n);
    if (size < 1e6) return n.toLocaleString("en-US", { maximumFractionDigits: 20 });
    // A figure that rounds up to a thousand million is a billion.
    const [scale, word] = size < 999.95e6 ? [1e6, "million"] : [1e9, "billion"];
    const scaled = Math.round((n / scale) * 10) / 10;
    return `${scaled.toLocaleString("en-US", { maximumFractionDigits: 1 })} ${word}`;
}

/**
 * Build one row's value, resolving whatever the kind says is a reference.
 *
 * @param {string} kind - One of {@link INFOBOX_VALUE_KINDS}.
 * @param {unknown} raw - The authored value.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @param {object} [hint] - What the reference is expected to name.
 * @param {boolean} [verbatim] - The value is a symbol, shown exactly as written.
 * @returns {unknown} The row value, shaped for the kind.
 */
function rowValue(kind, raw, resolve, hint, verbatim = false) {
    if (kind === "link") return linkValue(raw, resolve, hint);
    if (kind === "links") {
        return (Array.isArray(raw) ? raw : [raw])
            .filter(hasValue)
            .map((r) => linkValue(r, resolve, hint));
    }
    // A symbol such as a unit is shown as written, never recased.
    const shown = (value) => (verbatim ? String(value) : presentValue(value));
    if (kind === "list") {
        return (Array.isArray(raw) ? raw : [raw]).filter(hasValue).map((v) => shown(v));
    }
    if (kind === "number") return formatQuantity(raw);
    return shown(raw);
}

/**
 * The section id and title a being's memberships are drawn under.
 *
 * @type {Readonly<{id: string, label: string}>}
 */
export const MEMBERSHIPS_SECTION = Object.freeze({ id: "affiliations", label: "Affiliations" });

/**
 * A being's memberships, one entry each, in the order the note writes them.
 *
 * Each entry is the line a reader meets — `War Chief, Hárár (5), of Vrystwald
 * Tribes` — with the body's name as the link and the standing before it as the
 * entry's `lead`, drawn as plain text. The rung's title is read from the body's
 * own ladder, carried on the reference as its `standings` digest, so renaming a
 * rung renames every line pointing at it. A body that publishes no page keeps
 * its name as plain text, and a membership stating no standing is the name alone.
 *
 * The entries are a `list` section of their own rather than one `links` row,
 * because a line already holds commas and a `links` row joins its values with
 * them: one line per membership is what keeps two memberships apart.
 *
 * @param {object} field - The declaration.
 * @param {unknown} raw - The authored value, in either form.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @returns {object[]} One entry per membership.
 */
function membershipEntries(field, raw, resolve) {
    const { entries } = readStandings(raw);
    const out = [];
    for (const { body, standing } of entries) {
        if (!hasValue(body)) continue;
        const link = linkValue(body, resolve, { type: field.ref });
        const digest = resolve?.(body, { type: field.ref })?.standings;
        const lead = standingLead(isMapping(standing) ? standing : {}, digest);
        out.push(lead ? { lead, ...link } : link);
    }
    return out;
}

/**
 * A map of named posts, one row each, anchored by its name.
 *
 * The **name is the label and its description is the value**, which is the way
 * round a reader needs: a field name belongs in the label column, and a whole
 * sentence there leaves the post itself standing where a value goes.
 *
 * Each row carries the anchor its name derives, so the description is a
 * destination rather than merely text on a page — which is what lets a being's
 * `office` string link to the post it names without anyone authoring a note
 * about the post.
 *
 * @param {unknown} raw - The authored map.
 * @returns {object[]|null} One row per post, in the order the body declared
 *   them, or `null` where the value is not a map of them — a note writing
 *   something else keeps its row and states what it wrote.
 */
function rosterRows(raw) {
    if (!isMapping(raw) || isAddressTuple(raw)) return null;
    const rows = [];
    for (const [post, description] of officeRoster(raw)) {
        if (!hasValue(post)) continue;
        const anchor = officeAnchor(post);
        rows.push({
            ...(anchor ? { id: anchor } : {}),
            label: String(post),
            kind: "text",
            value: hasValue(description) ? String(description) : String(post),
        });
    }
    return rows;
}

/**
 * A ladder of named ranks, one row each, ordered by the level a body confers.
 *
 * The **title is the label and its description is the value**, the same
 * convention {@link rosterRows} draws a body's offices with, so a reader
 * meets the two lists the same way. A rung's optional `lore` — already
 * resolved to an Address by the time this runs — reads alongside the
 * description rather than replacing it, since the description is what the
 * rung itself states and the lore is a pointer to more.
 *
 * @param {unknown} raw - The authored `governance.ranks` list.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @returns {object[]|null} One row per rung, in ascending level, or `null`
 *   where the value is not a list of them.
 */
function rankRows(raw, resolve) {
    if (!Array.isArray(raw)) return null;
    const rungs = raw
        .filter((rung) => isMapping(rung) && hasValue(rung.title))
        .toSorted((a, b) => Number(a.level ?? 0) - Number(b.level ?? 0));
    const rows = [];
    for (const rung of rungs) {
        const anchor = rankAnchor(String(rung.title));
        const description =
            hasValue(rung.description) ? String(rung.description) : String(rung.title);
        const lore = hasValue(rung.lore) ? linkValue(rung.lore, resolve, { type: "lore" }) : null;
        rows.push({
            ...(anchor ? { id: anchor } : {}),
            label: String(rung.title),
            kind: "text",
            value: lore?.text ? `${description} (Lore: ${lore.text})` : description,
        });
    }
    return rows;
}

/**
 * Expand structured references using the existing linked-row shape.
 *
 * @param {string} [contentPackage] - This build's content package, the
 *   default a short-form Address resolves against — the same value the site
 *   build and the pack compiler read `contentPackage()` for. A row naming a
 *   short Address with none handed to it skips rather than guesses.
 */
function structuredRows(field, raw, resolve, label, contentPackage, hiddenTargets) {
    // Drawn as a section of their own; see `membershipEntries`.
    if (field.standings) return [];
    if (field.roster) {
        const roster = rosterRows(raw);
        if (roster) return roster;
    }
    if (field.ranks) {
        const ranks = rankRows(raw, resolve);
        if (ranks) return ranks;
    }
    if (field.roleLinks) return roleLinkRows(field, raw, resolve, label);
    // A relationship entry — `{to, ...}` — is a mapping that is not itself an
    // Address: an authored plain list of addresses normalises to a list of
    // Address tuples, which `isMapping` also reports true for, and treating
    // one as a relationship keyed off a `to` it never carries is what emptied
    // `lore`, `parents` and `economy` silently.
    const relations =
        Array.isArray(raw) ? raw.filter((entry) => isMapping(entry) && !isAddressTuple(entry)) : [];
    if (relations.length) {
        const links = relations
            .filter((entry) => hasValue(entry.to))
            .map((entry) => {
                const link = linkValue(entry.to, resolve, { type: field.ref ?? "place" });
                const details = Object.entries(entry)
                    .filter(([key, value]) => key !== "to" && hasValue(value))
                    .map(([key, value]) => `${humanizeFieldName(key)}: ${presentValue(value)}`);
                return {
                    ...link,
                    text: details.length ? `${link.text} (${details.join(", ")})` : link.text,
                };
            });
        return links.length ? [{ label, kind: "links", value: links }] : [];
    }
    if (!isMapping(raw) || isAddressTuple(raw)) return null;
    // A map keyed by Address relates this note to others, and its value is
    // the term the relation goes by: the term labels the row and the targets
    // are its links.
    if (field.keyKind === "address")
        return relationRows(field, raw, resolve, contentPackage, hiddenTargets);
    // A map keyed by Shortcode weighs each named thing: one row, each target
    // linked and its weight beside it.
    if (field.keyKind === "shortcode") return weightedRows(field, raw, resolve, label);
    // A map with declared keys: each key is a row's label and its value the
    // row's value.
    if (field.fields) return declaredKeyRows(field.fields, raw);
    // Any other map has no summary shape, and a map is never drawn as text.
    return [];
}

/**
 * A list of role entries, one link per entry in authored order. An entry
 * prints its `name`, else its note's name, else its `text`, linked to its note
 * where it names one; a `count` above one follows as `×N`, and the entry's
 * `role` follows in brackets.
 *
 * @param {object} field - The declaration.
 * @param {unknown} raw - The authored list.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @param {string} label - The row's label.
 * @returns {object[]} Zero or one row.
 */
function roleLinkRows(field, raw, resolve, label) {
    if (!Array.isArray(raw)) return [];
    const links = raw.flatMap((entry) => {
        const mapped = isMapping(entry) && !isAddressTuple(entry);
        if (!mapped && !hasValue(entry)) return [];
        const ref = mapped ? entry.ref : entry;
        const count =
            mapped && Number.isInteger(entry.count) && entry.count > 1 ? ` ×${entry.count}` : "";
        const role = mapped && hasValue(entry.role) ? ` (${String(entry.role)})` : "";
        const name = mapped && hasValue(entry.name) ? String(entry.name) : null;
        if (hasValue(ref)) {
            const link = linkValue(ref, resolve, { type: field.ref });
            return [{ ...link, text: `${name ?? link.text}${count}${role}` }];
        }
        const text = name ?? (mapped && hasValue(entry.text) ? String(entry.text) : null);
        return text === null ? [] : [{ text: `${text}${count}${role}` }];
    });
    return links.length ? [{ label, kind: "links", value: links }] : [];
}

/**
 * The authored entries of a keyed map, with each key's Address where the note
 * boundary has typed it.
 *
 * @param {unknown} raw - The authored map.
 * @returns {Array<[unknown, unknown]>} `[key, value]` pairs, in authored order.
 */
function keyedEntries(raw) {
    if (raw instanceof AddressEntries)
        return raw.entries.map((entry) => [entry.target, entry.value]);
    return Object.entries(raw);
}

/**
 * A map keyed by Address, one row per relation term, each target linked.
 *
 * @param {object} field - The declaration.
 * @param {unknown} raw - The authored map.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @param {string} [contentPackage] - This build's content package.
 * @returns {object[]} The rows, in the declared term order where one is
 *   declared and in authored order otherwise.
 */
function relationRows(field, raw, resolve, contentPackage, hiddenTargets) {
    const groups = new Map();
    const seen = new Set();
    for (const [target, relation] of keyedEntries(raw)) {
        if (!hasValue(target) || !hasValue(relation) || isMapping(relation)) continue;
        const term = String(relation);
        if (field.terms && !field.terms.some((entry) => entry.term === term)) continue;
        if (field.terms) {
            const address =
                isAddressTuple(target) ? target : (
                    parseAddress(
                        target,
                        { package: contentPackage, system: "note", types: new Set(field.accepts) },
                        { declared: true },
                    )
                );
            if (address.reason || (field.accepts && !field.accepts.includes(address.type)))
                continue;
            const canonical = renderAddress(address);
            if (hiddenTargets?.has(canonical)) continue;
            if (seen.has(canonical)) continue;
            seen.add(canonical);
        }
        const links = groups.get(term) ?? [];
        links.push(linkValue(target, resolve, { type: field.ref }));
        groups.set(term, links);
    }
    const terms = field.terms ? field.terms.map(({ term }) => term) : [...groups.keys()];
    return terms
        .filter((term) => groups.has(term))
        .map((term) => ({ label: presentValue(term), kind: "links", value: groups.get(term) }));
}

/**
 * A map keyed by Shortcode, one row: each key linked, its value beside it.
 *
 * A `subType:<subtype>` key names every skill of that kind rather than one
 * note, so it reads as the kind and links nowhere.
 *
 * @param {object} field - The declaration.
 * @param {unknown} raw - The authored map.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @param {string} label - The row's label.
 * @returns {object[]} The row, or none where nothing is stated.
 */
function weightedRows(field, raw, resolve, label) {
    const value = [];
    for (const [key, weight] of keyedEntries(raw)) {
        if (!hasValue(key) || !hasValue(weight) || isMapping(weight)) continue;
        const selector =
            field.keySelector === "subType" &&
            typeof key === "string" &&
            key.startsWith("subType:");
        const link =
            selector ?
                { text: `${humanizeFieldName(key.slice("subType:".length))} skills` }
            :   linkValue(key, resolve, { type: field.ref });
        const amount = Number(weight);
        const shown = Number.isFinite(amount) && amount > 0 ? `+${amount}` : presentValue(weight);
        value.push({ ...link, text: `${link.text} (${shown})` });
    }
    return value.length ? [{ label, kind: "links", value }] : [];
}

/**
 * A map whose keys are declared: one row per key that holds a value, in
 * declared order, labelled by the key and carrying its value.
 *
 * A list of words is one row of them; a key holding a map has no summary
 * shape and takes no row; a key holding nothing takes none either.
 *
 * @param {readonly object[]} fields - The declared keys.
 * @param {Record<string, unknown>} raw - The authored map.
 * @returns {object[]} The rows.
 */
function declaredKeyRows(fields, raw) {
    const rows = [];
    for (const inner of fields) {
        const value = raw[inner.name];
        if (isMapping(value) && !isAddressTuple(value)) continue;
        if (!hasValue(value)) continue;
        const label = inner.label ?? humanizeFieldName(inner.name);
        // A symbol such as a unit is shown as written: `km` recased is a
        // different unit, or none.
        const shown = (entry) => (inner.verbatim ? String(entry) : presentValue(entry));
        if (Array.isArray(value)) {
            const words = value
                .filter((entry) => hasValue(entry) && !isMapping(entry))
                .map((entry) => shown(entry));
            if (words.length) rows.push({ label, kind: "list", value: words });
        } else if (
            (inner.kind === "number" || inner.kind === "integer") &&
            Number.isFinite(Number(value))
        ) {
            rows.push({ label, kind: "number", value: formatQuantity(Number(value)) });
        } else {
            rows.push({ label, kind: "text", value: shown(value) });
        }
    }
    return rows;
}

/**
 * One row, with its unit on it.
 *
 * **The unit goes on the value, not on the label**, because it belongs to the
 * quantity rather than to the name of the quantity. A weight is 1.1 lbs;
 * splitting that across two cells — `Weight (lbs)` beside `1.1` — makes a
 * reader reassemble one fact from two places.
 *
 * A medium cannot supply it without knowing what the row measures, so the
 * unit is declared here and travels as part of the value.
 *
 * The declared string is appended **verbatim**, which is what lets a symbol
 * hug its number (`160d`) and a word stand off it (`1.1 lbs`). The row's kind
 * becomes `text`: a number with a unit on it is not a number, and saying
 * otherwise would invite a medium to format it as one.
 *
 * @param {string} kind - The row's kind.
 * @param {unknown} value - The built value.
 * @param {string} [unit] - The declared unit, or nothing.
 * @returns {{kind: string, value: unknown}} The row's kind and value.
 */
export function applyUnit(kind, value, unit) {
    if (!unit || (kind !== "number" && kind !== "text")) return { kind, value };
    return { kind: "text", value: `${value}${unit}` };
}

/**
 * One reference, resolved as far as the medium's index reaches.
 *
 * An unresolved reference keeps its own text rather than being dropped: a page
 * that names something the index has not heard of is better than a page
 * silently missing a row.
 *
 * @param {unknown} ref - The authored reference — a shortcode or an address.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @param {object} [hint] - What the reference is expected to name, where the
 *   declaration says: `{type}`. A shortcode is unique within a type and not
 *   across a tree, so a hint is what stops a region resolving to a polity.
 * @returns {{text: string, url?: string, uuid?: string, address?: string}} The value.
 */
export function linkValue(ref, resolve, hint) {
    const found = resolve?.(ref, hint);
    const value = { text: found?.name || humanizeValue(ref) };
    if (found?.url) value.url = found.url;
    if (found?.uuid) value.uuid = found.uuid;
    if (found?.address) value.address = found.address;
    return value;
}

/**
 * A value that is either an Address or a plain name, shown as the name of the
 * note it addresses.
 *
 * A string is looked up as each of the types in turn, because a shortcode is
 * unique within a type and not across a tree. One that names no note is a name
 * written out, and reads as written. A resolved note keeps every part of the
 * medium's answer — `url`, `uuid` and `address` — so each medium links it the way
 * it links anything else.
 *
 * @param {string} raw - The authored string.
 * @param {(ref: unknown, hint?: object) => object|undefined} resolve - The
 *   medium's resolver.
 * @param {readonly string[]} types - The Address types a string may name.
 * @returns {{found: true, link: object}|{found: false, text: string}} The
 *   resolved link, or the text as written.
 */
function holderValue(raw, resolve, types) {
    for (const type of types) {
        if (resolve?.(raw, { type })?.name) {
            return { found: true, link: linkValue(raw, resolve, { type }) };
        }
    }
    return { found: false, text: String(raw) };
}

/**
 * The note infobox: the subject from `data:`, plus the name every note has.
 *
 * The rows are {@link NOTE_VOCABULARY}'s declaration for the type, in its
 * order, minus what {@link NOTE_FIELD_PRESENTATION} withholds and minus every
 * field the note left empty. A being's top-level `subType` adds its profile
 * type. A type that declares no `data:` fields still gets the box, because
 * `Name` is a fact about every note. `data.culture` is the resolved culture,
 * inherited ones included, and is left out where it names the note itself.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {object} [options] - Options.
 * @param {(ref: unknown) => object|undefined} [options.resolve] - Resolves a
 *   reference to `{name, url?, uuid?, address?}`.
 * @param {string} [options.contentPackage] - This build's content package,
 *   the default a relation row's short-form Address resolves against.
 * @param {object} [options.vocabulary] - The note vocabulary to read.
 * @param {"public"|"all"} [options.audience="public"] - Population visibility at this output.
 * @param {object} [options.presentation] - The overlay to read.
 * @returns {object} The box.
 */
export function noteInfobox(fm, options = {}) {
    const hiddenTargets = spoilerBodies(fm?.data?.affiliations, {
        package: options.contentPackage,
        types: new Set(["being", "affiliation"]),
    });
    return noteBox(
        projectPopulationFrontmatter(fm, options.audience ?? "public", {
            contentPackage: options.contentPackage,
        }),
        {
            ...options,
            hiddenTargets,
        },
    ).box;
}

/**
 * The note infobox, and the names of the fields it actually shows.
 *
 * The second half is what a system box needs: a field is the note's to state
 * only where the note box **states** it, which is not the same as the
 * vocabulary declaring it. A gear item's weight is declared under `data:` and
 * authored at `sohl.system.weightBase`, so the note box shows nothing for it,
 * and a system box that stood down on the strength of the declaration alone
 * left the fact on no surface at all.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {object} [options] - As {@link noteInfobox}.
 * @returns {{box: object, shown: Set<string>}} The box, and the field names it
 *   put on the page.
 */
function noteBox(
    fm,
    {
        resolve,
        dates,
        contentPackage,
        vocabulary = NOTE_VOCABULARY,
        presentation = NOTE_FIELD_PRESENTATION,
        audience = "public",
        hiddenTargets,
    } = {},
) {
    const rows = [];
    /** @type {Set<string>} */
    const shown = new Set();
    const name = fm?.name?.full;
    if (hasValue(name)) rows.push({ label: "Name", kind: "text", value: String(name) });
    const demonym = fm?.name?.demonym;
    if (hasValue(demonym)) rows.push({ label: "Demonym", kind: "text", value: String(demonym) });
    // A title derived from a language's form is that form, shown once as Name.
    const title = hasValue(name) ? normalizeName(String(name)) : null;
    const forms = nameFormsOf(fm?.name).filter((form) => normalizeName(form) !== title);
    if (forms.length) rows.push({ label: "Other names", kind: "list", value: forms });
    // A language's demonym spelled as the note's own is already in `Demonym`.
    const own = hasValue(demonym) ? normalizeName(String(demonym)) : null;
    const demonyms = [
        ...new Set(
            languageDemonyms(fm?.name)
                .map(([, form]) => form)
                .filter((form) => normalizeName(form) !== own),
        ),
    ];
    if (demonyms.length) rows.push({ label: "Other demonyms", kind: "list", value: demonyms });
    if (fm?.type === "being" && Object.hasOwn(BEING_SUBTYPE_LABELS, fm.subType)) {
        rows.push({ label: "Type", kind: "text", value: BEING_SUBTYPE_LABELS[fm.subType] });
    }

    const data = isMapping(fm?.data) ? fm.data : {};
    /** @type {Map<string, {label: string, entries: string[]}>} */
    const groups = new Map();
    /** One entry per membership, drawn as a section after the profile. */
    const memberships = [];

    for (const field of dataFields(fm?.type, vocabulary) ?? []) {
        const overlay = overlayFor(presentation, fm?.type, field.name);
        if (overlay.withheld) continue;
        let raw = getFrontmatter(data, field.name, undefined);
        if (field.secretReference) raw = referenceValue(raw);
        if (field.name === "homes" && Array.isArray(raw)) raw = raw.map(referenceValue);
        // A culture note resolves to itself, and a row linking it to itself
        // says nothing.
        if (field.name === "culture" && cultureNamesItself(fm, raw, { contentPackage })) continue;
        if (fm?.type === "being" && ["born", "died"].includes(field.name) && dates) {
            const parsed = parseNoteDate(raw, dates).date;
            if (parsed?.known) raw = printEventDateIn(raw, parsed, dates, noteCalendar(fm, dates));
        }
        if (["population", "territorial_population"].includes(field.name) && raw !== undefined) {
            const label = overlay.label ?? humanizeFieldName(field.name);
            const value = populationForAudience(raw, audience);
            if (value !== null && value !== undefined) {
                rows.push({ label, kind: "number", value: formatQuantity(value) });
                shown.add(field.name);
            }
            if (audience === "all" && populationDiffers(raw)) {
                if (value === null) rows.push({ label, kind: "text", value: "Unknown" });
                const apparent = populationApparent(raw);
                rows.push({
                    label: `Apparent ${label}`,
                    kind: apparent === null ? "text" : "number",
                    value: apparent === null ? "Unknown" : formatQuantity(apparent),
                });
                shown.add(field.name);
            }
            continue;
        }
        if (field.standings) {
            const entries = membershipEntries(field, raw, resolve);
            memberships.push(...entries);
            if (entries.length) shown.add(field.name);
            continue;
        }
        // A note's coins, or the currencies a polity uses with each coin's
        // par resolved against the currency note the reference carries. A
        // GM-tagged currency note shows only on a page that may show it.
        const currency =
            field.name === "currency" ?
                currencyRows(fm, raw, resolve, {
                    showGm: audience === "all" || isGmNote(fm),
                })
            :   null;
        if (currency) {
            rows.push(...currency);
            if (currency.length) shown.add(field.name);
            continue;
        }
        // A scenario's cast, places and cultures: one row each, the union of
        // every scene's entries, each with its role.
        if (fm?.type === "scenario" && SCENE_ROLE_LISTS.includes(field.name)) {
            const union = roleLinkRows(
                field,
                scenarioRoleUnion(data, field.name),
                resolve,
                overlay.label ?? humanizeFieldName(field.name),
            );
            rows.push(...union);
            if (union.length) shown.add(field.name);
            continue;
        }
        if (fm?.type === "scenario" && field.name === "party.assumes") {
            if (isMapping(raw) && !isAddressTuple(raw)) {
                const values = Object.entries(raw).map(([key, value]) => `${key} ${value}`);
                if (values.length) {
                    rows.push({
                        label: NOTE_FIELD_PRESENTATION["scenario.party.assumes"].label,
                        kind: "list",
                        value: values,
                    });
                    shown.add(field.name);
                }
            }
            continue;
        }
        const structured = structuredRows(
            field,
            raw,
            resolve,
            overlay.label ?? humanizeFieldName(field.name),
            contentPackage,
            field.name === "socialTies" && audience === "public" ? hiddenTargets : undefined,
        );
        if (structured) {
            rows.push(...structured);
            if (structured.length) shown.add(field.name);
            continue;
        }
        if (raw === null && field.nullText) {
            rows.push({
                label: overlay.label ?? humanizeFieldName(field.name),
                kind: "text",
                value: field.nullText,
            });
            shown.add(field.name);
            continue;
        }
        if (!hasValue(raw)) continue;

        if (overlay.group) {
            const group = groups.get(overlay.group) ?? {
                label: GROUP_LABELS[overlay.group] ?? humanizeFieldName(overlay.group),
                entries: [],
            };
            // A `whole` phrase reads the value entire, so several values compose
            // into one clause rather than repeating the noun once each.
            const parts = overlay.whole || !Array.isArray(raw) ? [raw] : raw.filter(hasValue);
            for (const part of parts) {
                group.entries.push(overlay.phrase ? overlay.phrase(part) : humanizeValue(part));
            }
            if (!groups.has(overlay.group)) {
                groups.set(overlay.group, group);
                // A composed row takes the place of its group's first field, so
                // the group appears where the vocabulary put it.
                rows.push({ label: group.label, kind: "list", value: group.entries });
            }
            shown.add(field.name);
            continue;
        }

        if (field.kind === "address-or-string" && field.accepts && typeof raw === "string") {
            const held = holderValue(raw, resolve, field.accepts);
            rows.push({
                label: overlay.label ?? humanizeFieldName(field.name),
                kind: held.found ? "link" : "text",
                value: held.found ? held.link : held.text,
            });
            shown.add(field.name);
            continue;
        }

        const declaredKind = valueKindOf(field, raw);
        const built = rowValue(declaredKind, raw, resolve, undefined, field.verbatim);
        if (!hasRenderableValue(declaredKind, built)) continue;
        const { kind, value } = applyUnit(declaredKind, built, overlay.unit);
        rows.push({ label: overlay.label ?? humanizeFieldName(field.name), kind, value });
        shown.add(field.name);
    }

    return {
        box: {
            id: NOTE_BOX_ID,
            kind: "note",
            title: NOTE_BOX_TITLE,
            sections: [
                { id: NOTE_SECTION_ID, layout: "rows", rows },
                ...(memberships.length ?
                    [{ ...MEMBERSHIPS_SECTION, layout: "list", entries: memberships }]
                :   []),
            ],
        },
        shown,
    };
}

/**
 * Declare one system's half of the infobox.
 *
 * The **mechanism** is here and the **declaration** is the system's, which is
 * the `engine/` ÷ `sohl/` line everywhere else in this package: what a box
 * looks like is note-format knowledge, and which of a system's fields are
 * worth a row is that system's.
 *
 * A declaration is refused at module evaluation rather than when some note
 * reaches it: it is a small piece of authored data loaded once per build, so a
 * mistake in it should stop the build immediately and name the fault.
 *
 * @param {object} declaration - The system's declaration.
 * @param {string} declaration.system - The system id.
 * @param {string} declaration.title - What the box is called.
 * @param {Readonly<Record<string, readonly object[]>>} [declaration.fields] -
 *   Note type → that system's declared field list, read for the generic rows
 *   section. The same list the compiler obeys, never a copy of it.
 * @param {Readonly<Record<string, {label?: string, withheld?: string}>>} [declaration.presentation] -
 *   The presentation overlay: what one of this system's fields is called where
 *   humanising its key is wrong, and the fields that carry no row at all.
 *   **Not a second field list** — the fields come from `fields`, and a field
 *   the overlay does not mention still gets a row, so a field added to the
 *   system reaches the box with no edit here.
 * @param {Record<string, (fm: object, ctx: object) => object[]>} [declaration.sections] -
 *   Note type → a builder returning that type's sections, for a type whose box
 *   is derived rather than read field by field.
 * @returns {object} The frozen declaration.
 * @throws {Error} When it names no system or no title.
 */
export function defineInfobox(
    { system, title, fields, presentation, sections } = /** @type {never} */ ({}),
) {
    if (typeof system !== "string" || system === "") {
        throw new Error(
            "An infobox declaration must name the `system` it belongs to — a box " +
                "is built per system, and its rows are only meaningful against one.",
        );
    }
    if (typeof title !== "string" || title === "") {
        throw new Error(
            `The "${system}" infobox declares no \`title\` — the box carries a ` +
                "heading on every surface, and a heading nobody wrote would be " +
                "invented once per renderer.",
        );
    }
    return Object.freeze({
        system,
        title,
        fields: Object.freeze({ ...(fields ?? {}) }),
        presentation: Object.freeze({ ...(presentation ?? {}) }),
        sections: Object.freeze({ ...(sections ?? {}) }),
    });
}

/**
 * Whether two authored values say the same thing.
 *
 * Structural, because a declared default is as often `[]` or `{value: null}`
 * as it is a number.
 *
 * @param {unknown} a - One value.
 * @param {unknown} b - The other.
 * @returns {boolean} Whether they agree.
 */
function sameValue(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && a.every((entry, at) => sameValue(entry, b[at]));
    }
    if (isMapping(a) && isMapping(b)) {
        const keys = Object.keys(a);
        if (keys.length !== Object.keys(b).length) return false;
        return keys.every((key) => key in b && sameValue(a[key], b[key]));
    }
    return false;
}

/**
 * Whether a field's value is the one its own declaration would have supplied.
 *
 * _A field answered by its default is a fact about the compiler, not about the
 * note_ — and that is true of the **value**, not of where it was written. A
 * corpus writes its defaults out: `improveFlag: false`, `combatCategory: none`
 * and `initSkillMult: 0` are typed into hundreds of notes that mean nothing by
 * them, and a row for each says the compiler's word back to a reader who came
 * for the note's.
 *
 * A field declaring no default has nothing to be equal to, so every value it
 * holds is the note's.
 *
 * @param {object} field - The declaration.
 * @param {unknown} raw - The resolved value.
 * @returns {boolean} Whether the value is the declaration's own.
 */
export function isDeclaredDefault(field, raw) {
    return "default" in (field ?? {}) && sameValue(raw, field.default);
}

/**
 * The generic rows section: what this note authors in one system's block.
 *
 * Read through the system's own field declaration, in its order, and only
 * where the note said something the declaration does not already say — a value
 * equal to the field's own default is the compiler's answer wherever it was
 * typed.
 *
 * A field the **note box** already put on the page is skipped, so the panel
 * does not say one fact twice. It is what the note box *shows* rather than
 * what its vocabulary declares: a gear item's weight is declared under `data:`
 * and authored at `sohl.system.weightBase`, and standing down on the
 * declaration alone left the fact on no surface at all.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {readonly object[]} fields - The system's field declaration.
 * @param {{block: string, resolve?: Function, resolveField?: Function, taken?: Set<string>, presentation?: object, audience?: "public"|"all"}} ctx - Rendering context.
 * @returns {object[]} Zero or one section.
 */
export function systemRowsSection(
    fm,
    fields,
    { block, resolve, resolveField, taken = new Set(), presentation = {}, audience = "public" },
) {
    fm = projectPopulationFrontmatter(fm, audience);
    const rows = [];
    for (const field of fields ?? []) {
        // Asked on the authored key: the note box records what it showed by the
        // key a note writes, and a field whose shared source is a path into
        // `data:` names the container as well — so comparing the declared names
        // would put one fact on two surfaces.
        if (!field?.name || taken.has(authoredKey(field.name))) continue;
        const overlay = overlayFor(presentation, fm?.type, field.name);
        if (overlay.withheld) continue;
        const { value: resolved, from } = resolveField(field, fm, { block });
        const raw = field.secretReference ? referenceValue(resolved) : resolved;
        if (from === "default" || from === "value") continue;
        if (isDeclaredDefault(field, raw)) continue;
        if (!hasValue(raw)) continue;
        const declaredKind = field.secretReference || field.code ? "link" : valueKindOf(field, raw);
        const built = rowValue(
            declaredKind,
            raw,
            resolve,
            field.code ? { kind: "shortcode", type: field.code, system: block } : undefined,
        );
        if (!hasRenderableValue(declaredKind, built)) continue;
        const { kind, value } = applyUnit(declaredKind, built, overlay.unit);
        rows.push({ label: overlay.label ?? humanizeFieldName(field.name), kind, value });
    }
    return rows.length ? [{ id: "profile", layout: "rows", rows }] : [];
}

/**
 * Every box a note carries, in the order every medium renders them.
 *
 * The note box first — it is the subject itself — then one box per system the
 * note's type maps to, in the order the maps are declared.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {object} options - Options.
 * @param {readonly object[]} options.maps - The document-subtype maps this
 *   build ships, which decide the box set.
 * @param {readonly object[]} [options.providers] - The systems' infobox
 *   declarations, keyed by `system`.
 * @param {(fm: object, map: object) => boolean} options.compilesDocument -
 *   Whether that system compiles a document for this note, which decides
 *   {@link NOT_AVAILABLE}. Asked of the routing and the passes rather than of
 *   the frontmatter: a pack declaring no `system:` compiles a note from `data:`
 *   and the field defaults, so the block's presence is not the question.
 * @param {(field: object, fm: object, opts: object) => object} options.resolveField -
 *   Resolves one declared field against the note.
 * @param {(ref: unknown) => object|undefined} [options.resolve] - Resolves a
 *   reference to `{name, url?, uuid?, address?}`.
 * @param {string} [options.contentPackage] - This build's content package,
 *   the default a note box's short-form Address resolves against.
 * @param {object} [options.vocabulary] - The note vocabulary to read.
 * @param {"public"|"all"} [options.audience="public"] - Population visibility at this output.
 * @returns {object[]} The boxes.
 */
export function buildInfoboxes(fm, options) {
    const hiddenTargets = spoilerBodies(fm?.data?.affiliations, {
        package: options.contentPackage,
        types: new Set(["being", "affiliation"]),
    });
    fm = projectPopulationFrontmatter(fm, options.audience ?? "public", {
        contentPackage: options.contentPackage,
    });
    const {
        maps,
        providers = [],
        compilesDocument,
        resolveField,
        resolve,
        contentPackage,
        vocabulary = NOTE_VOCABULARY,
        dates,
    } = options;

    const { box: note, shown: taken } = noteBox(fm, {
        resolve,
        vocabulary,
        dates,
        contentPackage,
        audience: options.audience ?? "public",
        hiddenTargets,
    });
    const boxes = [note];

    for (const map of maps ?? []) {
        if (!subtypeRow(map, fm?.type)) continue;
        const provider = providers.find((entry) => entry.system === map.system);
        const available = Boolean(compilesDocument(fm, map));
        const box = {
            id: map.system,
            kind: "system",
            system: map.system,
            title: provider?.title ?? map.system,
            available,
            sections: [],
        };
        if (available && provider) {
            const type = fm.type;
            const ctx = {
                audience: options.audience ?? "public",
                block: map.block,
                resolve,
                resolveField,
                taken,
                presentation: provider.presentation ?? {},
            };
            const build = provider.sections[type];
            box.sections =
                build ? build(fm, ctx) : systemRowsSection(fm, provider.fields[type], ctx);
        }
        // A system box is never an empty panel. It either holds something, or
        // it says which of the two silences this is.
        if (!available) box.statement = NOT_AVAILABLE;
        else if (!box.sections.some(sectionHolds)) box.statement = NOTHING_BEYOND_PROFILE;
        boxes.push(box);
    }
    return boxes;
}

/**
 * Whether a section holds anything a medium would draw.
 *
 * Keyed by {@link INFOBOX_LAYOUTS}, so a layout added there is understood here
 * without a second edit.
 *
 * @param {object} section - The section.
 * @returns {boolean} Whether it holds anything.
 */
export function sectionHolds(section) {
    const key = INFOBOX_LAYOUTS[section?.layout];
    return Boolean(key && Array.isArray(section[key]) && section[key].length);
}

/**
 * The box ids a note's type requires, in order.
 *
 * Derived from the same two declarations {@link buildInfoboxes} reads, so the
 * assertion below compares an emitter's output against the format rather than
 * against a restatement of it.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {{maps: readonly object[]}} options - Document subtype mappings.
 * @returns {string[]} The ids.
 */
export function requiredInfoboxIds(fm, { maps }) {
    const ids = [NOTE_BOX_ID];
    for (const map of maps ?? []) {
        if (subtypeRow(map, fm?.type)) ids.push(map.system);
    }
    return ids;
}

/**
 * Refuse a page carrying anything but the boxes its type maps to.
 *
 * _Every page carries exactly the boxes its type maps to_ is the property the
 * format states and the reason the box set is derived rather than declared.
 * Asserted where the boxes are emitted, in every medium, so a missing infobox
 * is a failure rather than something nobody notices — and so is a box for a
 * system that will compile no document, which is a note claiming a system it
 * does not reach.
 *
 * @param {readonly object[]} boxes - What was built.
 * @param {object} fm - The note's frontmatter.
 * @param {{maps: readonly object[], where?: string}} options - Document subtype mappings and context.
 * @returns {readonly object[]} The boxes, unchanged, so a caller may assert
 *   inline.
 * @throws {Error} Naming the note, what is missing and what is extra.
 */
export function assertInfoboxSet(boxes, fm, { maps, where = "" } = {}) {
    const required = requiredInfoboxIds(fm, { maps });
    const got = (boxes ?? []).map((box) => box.id);
    const missing = required.filter((id) => !got.includes(id));
    const extra = got.filter((id) => !required.includes(id));
    if (!missing.length && !extra.length) return boxes;

    const subject = fm?.name?.full ?? fm?.shortcode ?? "this note";
    const parts = [];
    if (missing.length) parts.push(`is missing ${missing.map((id) => `\`${id}\``).join(", ")}`);
    if (extra.length) parts.push(`carries ${extra.map((id) => `\`${id}\``).join(", ")} as well`);
    throw new Error(
        `"${subject}" is a "${fm?.type}", whose type maps to the infoboxes ` +
            `${required.map((id) => `\`${id}\``).join(", ")}, and the page ${parts.join(" and ")}` +
            `${where ? ` — ${where}` : ""}. Which boxes a page carries is decided by ` +
            `the note-type → document-subtype map, so a set that disagrees with it ` +
            `means either a system block nothing will compile or a panel a reader ` +
            `is silently not shown.`,
    );
}
