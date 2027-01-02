/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Checking a note's **frontmatter** against the schema its `type` declares.
 *
 * Until now nothing did. A note's type decides which properties are required,
 * what shape each value has, and which name another note — but that knowledge
 * existed only implicitly, spread across the readers that happen to consume
 * each field. So an authoring mistake was never reported where it was made:
 *
 * - a **missing required property** surfaced as a downstream failure whose
 *   message was about something else, or as a silently empty field;
 * - a **wrong type** threw deep inside a builder, or was coerced;
 * - a **misspelled property** was simply *ignored* — the builders are an
 *   allow-list, so an unrecognised `sohl:` key is dropped without a word. That
 *   is how 204 kethira mystical abilities shipped with no affiliation, and
 *   why the silence mattered more than the missing field: an author could not
 *   tell a builder that forgot the field apart from a field that does
 *   not belong on the type at all;
 * - a **dead shortcode reference** in frontmatter was not checked at all, only
 *   wikilinks in the body were.
 *
 * **This module is vocabulary-agnostic.** It validates a note against whatever
 * schema its type declares and knows no type names of its own; the SoHL
 * vocabulary lives in `sohl/note-schemas.mjs`. That line is between knowledge
 * of the *game system* and knowledge of the *note format* — not a permission
 * boundary between consumers. Every content project authors the full type
 * vocabulary (an adventure module ships skills, beings and magic swords), so
 * every consumer loads all of it.
 *
 * The rule that is not schema-driven sits on the *note format* side of that
 * line, which is why it is here and not in `sohl/`: the address-bearing fields
 * a `type: homepage` note refuses. The message comes from `homepage.mjs`, which
 * owns the knowledge, and this module only locates it in the file.
 *
 * **It takes a built link index rather than walking itself.** The dead-
 * reference check has to resolve exactly as a wikilink does, cross-package
 * manifests and all, and the way to guarantee that is to call the same
 * resolver rather than write a second one.
 *
 * @module
 */

import { referenceSeverity } from "./reference-warnings.mjs";
import { romandonNameFields, romandonNameProblem } from "./name-romandon.mjs";
import { seatRowOf } from "./settlement-seat.mjs";
import { createExceptionTracker } from "./diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "./rule-registry.mjs";
import { documentationMetadataProblems } from "./documentation-commands.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { scanSpans } from "./content-spans.mjs";
import { scanHeadingAttributes } from "./heading-attributes.mjs";
import { isAddressTuple } from "./address.mjs";
import { fail } from "../config.mjs";
import { normalizeSettlementPopulation } from "./settlement-population.mjs";
import {
    settlementExceptionTracker,
    settlementNoteAddress,
    settlementFieldRule,
    validateSettlementExceptions,
} from "./settlement-tables.mjs";
import { listed, nearest } from "./near-miss.mjs";
import { spoilerSpellingFindings } from "./spoiler-spellings.mjs";
import { checkDataKeys, fitsKind, isPlainMap, pathLabel } from "./data-keys.mjs";
import {
    DEMONYM_SUBTYPES,
    FALLBACK_LANGUAGE,
    LANGUAGE_NAME_KEYS,
    isLanguageNameMap,
    normalizeName,
    writtenName,
} from "./name-forms.mjs";
import {
    authoredNoteKeys,
    CHARACTER_NAME_KEYS,
    NOTE_NAME_KEYS,
    NOTE_TOP_LEVEL_KEY_SET,
    NOTE_TOP_LEVEL_KEYS,
} from "./note-frontmatter.mjs";
import { AddressEntries, AddressLink } from "./address-values.mjs";
import { resolveEventReference } from "./note-events.mjs";
import { addressPositions, parseNoteOrAsset } from "./note-addresses.mjs";
import { isSpoilerReference } from "./spoiler-references.mjs";
import { normalizeSpoilerFrontmatter } from "./spoiler-aliases.mjs";
import { authoredFields } from "./field-spec.mjs";
import {
    inBlockKey,
    resolveFieldValue,
    systemBlock,
    SYSTEM_BLOCK_KEYS,
    unknownBlockKeys,
} from "./system-block.mjs";
import {
    frontmatterValueAt,
    positionInFrontmatter,
    positionOfFrontmatterPath,
    splitFrontmatter,
} from "./diagnostics.mjs";
import { pathnameFinding } from "./pathnames.mjs";
import { checkHomepageAddressFields } from "./homepage.mjs";
import {
    parseAddress,
    readCanonicalKey,
    acceptsType,
    renderAddress,
    hasAnchor,
    splitAnchor,
    ownDocumentSystem,
} from "./address.mjs";
import { ASSET_TYPE_NAMES } from "./asset-types.mjs";
import { isAddressSegment } from "./address-charset.mjs";
// The one place the "every pack not named" key is spelled. Imported rather
// than repeated, because a linter holding its own copy of what the compiler
// reads is exactly the disagreement to avoid.
import { DEFAULT_PARENT } from "./folder-notes.mjs";
import {
    BEING_ARCHETYPES,
    dataFields,
    declaredTags,
    isGmNote,
    subTypeCharsetMessage,
    typeCharsetMessage,
} from "./note-vocabulary.mjs";
// The art slots, declared once. The linter states no art key of its own.
import { ART_SLOTS } from "./art-fields.mjs";
import { checkItemModel, checkSystemItemKeys } from "./item-entries.mjs";

/**
 * `sohl:` keys every type accepts, whatever its schema says.
 *
 * These directives apply to every note, independent of its item schema:
 * `packFolder`, `pack`, and `templatePriority`.
 *
 * @type {ReadonlySet<string>}
 */
export const UNIVERSAL_KEYS = Object.freeze(new Set(["packFolder", "pack", "templatePriority"]));

// These names receive the generic unknown-key diagnostic even when data declares them.
const RETIRED_SOHL_ARMOR_KEYS = new Set(["armorType", "detailMaterial"]);

/**
 * The system blocks a build checks, and what each accepts beyond the shared
 * vocabulary.
 *
 * One entry, because one system is what every existing tree declares — and it
 * is a *fallback*, not the rule. {@link systemBlocksFor} derives the map from
 * the configuration, which is what makes the block a package actually ships for
 * the block that gets checked; this is what a caller holding no configuration
 * gets, which in practice is a unit test.
 *
 * A block nothing declares is not checked, because nothing can say what it may
 * carry, and inventing a rule for it would report a correct tree red.
 *
 * Three ways a block may state its vocabulary, and a spec declares at most one:
 *
 * - `known` — an explicit list of keys, for a caller stating them outright.
 * - `fieldVocabulary` — the note type's own declared field names, as the
 *   caller's `schemas` state them, are keys of this block. That holds for the
 *   **one** system a single-registry tree ships for, where `schemas` *is* that
 *   system's vocabulary, and in general holds for no other.
 * - `fields` — type → that system's own declared fields, from the registry the
 *   system declares. What a second system's block is checked against, because a
 *   second system's notes write a second system's fields and the note-type
 *   schemas describe somebody else's.
 *
 * @type {Readonly<Record<string, SystemBlockSpec>>}
 */
export const DEFAULT_SYSTEM_BLOCKS = Object.freeze({
    sohl: Object.freeze({ fieldVocabulary: true }),
});

/**
 * What one system block accepts beyond the keys every block carries.
 *
 * @typedef {object} SystemBlockSpec
 * @property {readonly string[]} [known] - Keys stated outright.
 * @property {boolean} [fieldVocabulary] - Whether the note type's declared field
 *   names, as the caller's `schemas` state them, are keys of this block.
 * @property {Readonly<Record<string, readonly object[]>>} [fields] - Type → this
 *   system's own declared fields. A type it does not name is a type this system
 *   says nothing about, and its block is left unchecked on such a note rather
 *   than reported wholesale.
 */

/**
 * Every system a configuration says its tree carries.
 *
 * **Which systems a package ships for is already declared**, in three places
 * that answer different questions, so this reads all three rather than asking a
 * new one:
 *
 * - `systems:` declares them without requiring one, which is how a
 *   package ships for several;
 * - a **pack's** `system:` is the same statement made per pack, and it is the
 *   one some trees make: `harn-ensemble` declares an `actors-sohl` and an
 *   `actors-hm3` and nothing else about either system. It is already
 *   authoritative elsewhere — `eligibleFor` fails a note for want of the block
 *   a pack's `system:` names — so a lint that did not read it would refuse a
 *   note at compile for a block it never checked;
 * - `stats.systemId` is the package-wide answer where there is one, and it has
 *   already absorbed every way of spelling that: a system package is its own
 *   system, and a module takes `requiresSystem`, its lone `systems:` entry, or
 *   its lone system relationship.
 *
 * A package naming a system in none of them is system-agnostic on purpose — its
 * packs are core document types carrying no system data — so it carries no
 * system block and naming one would invent it.
 *
 * @param {object} [config] - A resolved configuration from `defineConfig`.
 * @returns {string[]} The system ids, deduplicated, in declared order.
 */
export { declaredSystems } from "./system-vocabulary.mjs";

/**
 * The system blocks a configuration says its tree carries, and what each
 * accepts.
 *
 * The lint checks the blocks its caller names, and for as long as there was one
 * system the only caller named none — so every tree took the `sohl:` of
 * {@link DEFAULT_SYSTEM_BLOCKS}, a constant, in a module whose whole discipline
 * is that it states no vocabulary of its own. That is wrong in both directions
 * the moment a second system exists, and the second direction is the worse:
 *
 * - a package shipping for `hm3` had its `hm3:` block **never looked at**, so
 *   every key in it was discarded at compile without a word — the silent-drop
 *   family this check exists to close;
 * - and the block that *was* checked was named after a system that package does
 *   not ship for, so the one finding it could make was about nothing.
 *
 * **A block's vocabulary has two sources, and a system may have both.**
 *
 * - The **note schemas** the caller hands in as `schemas`. Those belong to one
 *   system — the CLI imports `sohl/note-schemas.mjs` — and `schemaSystem` is the
 *   caller naming which, because only the caller knows. It is the only source
 *   that reaches a type no item registry declares, which is to say `being`: the
 *   2,512 notes `harn-ensemble` is made of, and the reason this is not an
 *   optional refinement.
 * - The system's **own registry**, `itemFieldsBySystem`, keyed by system and
 *   until now read by nothing. This is what a *second* system's block is held
 *   to, since the note schemas describe its neighbour.
 *
 * A system with neither is left out: nothing can state what its block may
 * carry, and holding it to an empty vocabulary would report every key in a
 * correct tree. **That is a check that does not run**, which is
 * indistinguishable from one that passed, so the caller says it out loud —
 * {@link declaredSystems} is the other half of that comparison. `harn-ensemble`
 * is the tree it names: two systems, and an `itemBuilders` registry for
 * neither, so its `hm3:` block is unchecked until it declares one.
 *
 * An earlier draft of this took the note schemas for a system's vocabulary only
 * where the package declared **one** system, on the reasoning that with several
 * there is nothing to say which one they describe. There is: the caller, which
 * chose them. The guess cost `harn-ensemble` its whole `sohl:` check — two
 * systems declared, so the fallback never fired — which is the coverage this
 * change exists to widen rather than narrow.
 *
 * @param {object} [config] - A resolved configuration from `defineConfig`.
 * @param {object} [options] - Options.
 * @param {string} [options.schemaSystem] - The system whose vocabulary the
 *   caller's `schemas` state. There are two systems, not an open set, so this is
 *   one word from the caller rather than a mechanism.
 * @returns {Readonly<Record<string, SystemBlockSpec>>} The blocks to check, in
 *   declared order. A system nothing states the vocabulary of is absent.
 */
export { systemBlocksFor } from "./system-vocabulary.mjs";

/**
 * Whether a value satisfies a declared {@link FieldSpec.kind}.
 *
 * Deliberately lenient about the spellings YAML makes ambiguous: `"12"` is a
 * number, because a quoted scalar is how a number arrives from many editors,
 * and a map authored as an empty list has no entries, just like `{}`. What it rejects is a value
 * that cannot mean what the field is for — `weight: heavy`.
 *
 * @param {unknown} value - The authored value.
 * @param {string} kind - The declared kind.
 * @param {object} [context] - Complete Address defaults and known type vocabulary.
 * @returns {boolean} Whether it is acceptable.
 */
export function matchesKind(value, kind, context = {}) {
    switch (kind) {
        case "address":
            return !parseAddress(value, context, { declared: true }).reason;
        case "shortcode":
            return isAddressSegment(value);
        case "number":
            return typeof value === "number" ?
                    Number.isFinite(value)
                :   typeof value === "string" &&
                        value.trim() !== "" &&
                        Number.isFinite(Number(value));
        case "boolean":
            return typeof value === "boolean" || value === "true" || value === "false";
        case "address-or-string":
            return typeof value === "string" || isAddressTuple(value);
        case "string":
            return typeof value !== "object" || value === null;
        case "list":
            return Array.isArray(value);
        case "map":
            // An emptied map arrives as `[]` from the property editor, and
            // means "this note authors no entries" — the same thing `{}` means.
            return (
                (typeof value === "object" && value !== null && !Array.isArray(value)) ||
                (Array.isArray(value) && value.length === 0)
            );
        case "scalar-or-map":
            // A scalar, or a map of them. The map's *entries* are checked
            // separately, by the caller that can name the key at fault; all
            // this answers is whether the value has one of the two shapes the
            // field admits. A list has neither.
            return matchesKind(value, "string") || matchesKind(value, "map");
        case "string-or-list":
            // One value or several of the same kind. The
            // two halves say the same thing at different lengths, so either is
            // accepted here and the entries are read by the field's own check.
            return matchesKind(value, "string") || Array.isArray(value);
        default:
            return true;
    }
}

/**
 * The entries of a `scalar-or-map` value written in its map form, or `null`
 * where it was written as the scalar.
 *
 * The empty-list spelling of an emptied map ({@link matchesKind}) has no
 * entries, so it reads the same as `{}` here too.
 *
 * @param {unknown} value - The authored value.
 * @returns {Record<string, unknown>|null} Its entries, or `null` for a scalar.
 */
function mapEntries(value) {
    if (isAddressTuple(value)) return null;
    if (Array.isArray(value)) return value.length === 0 ? {} : null;
    if (typeof value !== "object" || value === null) return null;
    return /** @type {Record<string, unknown>} */ (value);
}

/**
 * The `data:` container a note authored.
 *
 * An emptied map arrives from the property editor as `[]` and means the same
 * thing `{}` does — this note authors no entries — so both read as an
 * empty container rather than as a malformed one.
 *
 * @param {object} fm - The note's frontmatter.
 * @returns {{present: boolean, entries: object, malformed: boolean}} What was
 *   authored, and whether it is a container at all.
 */
function dataBlock(fm) {
    if (!Object.hasOwn(fm ?? {}, "data")) {
        return { present: false, entries: {}, malformed: false };
    }
    const value = fm.data;
    if (value == null || (Array.isArray(value) && value.length === 0)) {
        return { present: true, entries: {}, malformed: false };
    }
    if (typeof value !== "object" || Array.isArray(value)) {
        return { present: true, entries: {}, malformed: true };
    }
    return { present: true, entries: value, malformed: false };
}

/**
 * Attach a rule and a verified source-note address when available.
 * @param {object} note The source note.
 * @param {string} contentPackage The configured content package.
 * @param {string} rule The diagnostic rule.
 * @returns {{rule: string, address?: string}} Diagnostic identity.
 */
function verifiedRuleFields(note, contentPackage, rule) {
    const address = note.address == null ? null : settlementNoteAddress(note, contentPackage);
    return { rule, ...(address ? { address } : {}) };
}

/**
 * Check a note's `data:` container against the closed vocabulary its type
 * declares.
 *
 * `data:` holds the type-specific facts about the subject, and every key of it
 * is declared by the note's type. An unrecognised key is therefore a finding
 * naming the note, with the key it was most likely meant to be — the same
 * capped edit distance {@link nearest} applies to a `sohl:` key, drawn from
 * this type's own vocabulary rather than from every type's.
 *
 * @param {object} note - The note.
 * @param {object} opts
 * @param {string} opts.type - The note's type, for the message.
 * @param {readonly object[]} opts.fields - The type's `data:` declaration.
 * @param {object} [opts.settlementExceptions] - Tracker for eligible settlement findings.
 * @param {{mode?: "ceiling"|"complete", urbanShare?: number}} [opts.settlementPopulation] - Aggregate population policy.
 * @param {object} [opts.addressContext] - Builder package and Address type vocabulary.
 * @param {readonly string[]} [opts.packs] - The pack names this package
 *   declares, against which a `keys: "pack"` map's keys are checked. Absent,
 *   no claim is made about them: a caller that cannot see the configuration
 *   knows no pack names, and reporting every key as unknown because nothing
 *   was loaded to recognise it would be worse than not checking.
 * @returns {object[]} Findings.
 */
function checkDataContainer(
    note,
    { type, fields, packs, addressContext, index, settlementExceptions },
) {
    const findings = [];
    const ownAddress =
        note.address == null ?
            null
        :   settlementNoteAddress(note, index?.contentPackage ?? addressContext?.package);
    const ruleFields = (rule) => ({ rule, ...(ownAddress ? { address: ownAddress } : {}) });
    const addFieldFindings = (items) => {
        const address = settlementNoteAddress(
            note,
            index?.contentPackage ?? addressContext?.package,
        );
        const classified = items.map(({ fieldPath, ...finding }) => {
            const rule = settlementFieldRule(note, fieldPath) ?? finding.rule;
            return {
                ...finding,
                ...(rule ? { rule } : {}),
                ...(rule && note.address != null && address ? { address } : {}),
            };
        });
        for (const finding of classified) {
            if (settlementExceptions && finding.rule?.startsWith("settlement."))
                findings.push(...settlementExceptions.filter(note, [finding]));
            else findings.push(finding);
        }
    };
    const { present, entries, malformed } = dataBlock(note.fm ?? {});
    if (!present) return findings;

    const raw = note.raw ?? "";
    if (malformed) {
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(raw, ["data"], { key: true }),
            severity: "error",
            ...ruleFields("frontmatter.data-map"),
            message:
                "`data:` must be a map of the note's own type-specific " +
                `properties, but reads ${JSON.stringify(note.fm.data)}`,
        });
        return findings;
    }

    /** First segment of each declared name — `charges.value` is authored as `charges`. */
    const declared = new Set(fields.map((f) => f.name.split(".")[0]));

    for (const key of Object.keys(entries)) {
        if (declared.has(key)) continue;
        const guess = nearest(key, declared);
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(raw, ["data", key], { key: true }),
            severity: "error",
            ...ruleFields("frontmatter.data-key"),
            message:
                type === "affiliation" && key === "commonSkills" ?
                    "`data.commonSkills` is not an affiliation field; write skill Addresses at `sohl.system.commonSkills`"
                : type === "affiliation" && key === "unit" ?
                    "`data.unit` is not an affiliation field; a polity states the culture's own term for its kind in `data.designation`, a headword of its glossary or its culture's glossary"
                :   `"${key}" is not a \`data:\` property declared by ${type}; ` +
                    `the container is closed, so the key reaches no document ` +
                    `and no page` +
                    (guess ? `. Did you mean "${guess}"?` : ""),
        });
    }

    // Population declarations distinguish an absent field from an explicit null.
    const checkPopulationMap = (value, segments) => {
        const finding = (path, message) =>
            addFieldFindings([
                {
                    file: note.file,
                    ...positionOfFrontmatterPath(raw, ["data", ...path]),
                    severity: "error",
                    fieldPath: ["data", ...path],
                    rule: "frontmatter.population-map",
                    message,
                },
            ]);
        const name = pathLabel(["data", ...segments]);
        if (value === null || (Array.isArray(value) && value.length === 0)) {
            finding(segments, `\`${name}\` must be a population map with an actual figure`);
        }
    };
    for (const field of fields) {
        if (field.populationMap && Object.hasOwn(entries, field.name))
            checkPopulationMap(entries[field.name], [field.name]);
    }
    if (Array.isArray(entries.settlements))
        entries.settlements.forEach((row, index) => {
            if (row && typeof row === "object" && Object.hasOwn(row, "population"))
                checkPopulationMap(row.population, ["settlements", index, "population"]);
        });

    for (const field of fields) {
        if (note.inheritedCultureFields?.has(field.name)) continue;
        if (!field.kind) continue;
        const segments = field.name.split(".");
        let value = entries;
        for (const segment of segments) {
            value = value && typeof value === "object" ? value[segment] : undefined;
        }
        if (value === undefined || value === null) continue;
        if (field.kind === "address" && hasAnchor(value) && !field.anchors) {
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(raw, ["data", ...segments]),
                severity: "error",
                ...ruleFields("content.address-anchor"),
                message: `\`data.${field.name}\` ${NO_ANCHOR}, but reads ${JSON.stringify(value)}`,
            });
            continue;
        }
        if (
            !(field.kind === "address" && field.anchors && anchored(value)) &&
            !(field.secretReference && isPlainMap(value)) &&
            !matchesKind(value, field.kind, { ...addressContext, type: field.ref })
        ) {
            addFieldFindings([
                {
                    file: note.file,
                    ...positionOfFrontmatterPath(raw, ["data", ...segments]),
                    severity: field.advisory ? "warning" : "error",
                    fieldPath: ["data", ...segments],
                    ...ruleFields("frontmatter.data-field-shape"),
                    message:
                        `\`data.${field.name}\` should be ${field.shape ?? field.kind}, ` +
                        `but reads ${JSON.stringify(value)}`,
                },
            ]);
            continue;
        }
        findings.push(...checkDataReferences(note, field, value, segments, addressContext, index));
        if (type === "vehicle" && field.name === "occupants" && Array.isArray(value)) {
            const addressField = field.entries.fields.find((entry) => entry.name === "address");
            const occupantIndex =
                index?.addressHit ?
                    {
                        ...index,
                        addressHit(target) {
                            const hit = index.addressHit(target);
                            if (hit) return hit;
                            const tuple = parseAddress(target, addressContext, { declared: true });
                            if (
                                tuple.reason ||
                                tuple.package === index.contentPackage ||
                                tuple.system !== "note"
                            )
                                return undefined;
                            return index.foreign?.references?.get(
                                renderAddress({ ...tuple, system: ownDocumentSystem(tuple.type) }),
                            );
                        },
                    }
                :   index;
            value.forEach((row, i) => {
                const address = row?.address;
                if (
                    address == null ||
                    (typeof address === "string" && !address.trim()) ||
                    !fitsKind(address, "address")
                )
                    return;
                findings.push(
                    ...checkDataReferences(
                        note,
                        addressField,
                        address,
                        [...segments, i, "address"],
                        addressContext,
                        occupantIndex,
                    ),
                );
            });
        }
        // A scenario scene's role lists, and each obstacle's cast, are checked
        // as a top-level role list is, at their own paths.
        if (type === "scenario" && field.name === "scenes" && Array.isArray(value))
            findings.push(
                ...sceneRoleReferences(note, field, value, segments, addressContext, index),
            );
        // A `scalar-or-map` written in its map form is checked entry by entry,
        // because that is the correction an author has to make: one key's
        // value, not the whole map. Quoting the map back would name every
        // entry that is right alongside the one that is not.
        const written = field.kind === "scalar-or-map" ? mapEntries(value) : null;
        if (written) {
            findings.push(
                ...checkKeyedMap(note, {
                    field,
                    segments,
                    entries: written,
                    raw,
                    packs,
                    contentPackage: index?.contentPackage ?? addressContext?.package,
                }),
            );
        }
    }

    // One level down and every level below: each field's value is closed to
    // the inner keys its declaration states, as the container is to its own.
    addFieldFindings(
        checkDataKeys(
            {
                ...note,
                fm: {
                    ...note.fm,
                    data: {
                        ...entries,
                        ...(Array.isArray(entries.settlements) ?
                            {
                                settlements: entries.settlements.map((row) =>
                                    row?.population === null ?
                                        { ...row, population: { actual: null } }
                                    :   row,
                                ),
                            }
                        :   {}),
                    },
                },
            },
            fields.filter((field) => !note.inheritedCultureFields?.has(field.name)),
            { includePath: true },
        ),
    );

    return findings;
}

/** What a finding says of an anchor on a field that declares no anchor kind. */
const NO_ANCHOR = "takes no anchor — it names a whole note, so write the Address without `#…`";

/**
 * Whether an Address value names an anchor: written with `#<anchor>`, or read
 * into an {@link AddressLink}.
 *
 * @param {unknown} value - The value as the note holds it.
 * @returns {boolean} Whether it carries an anchor.
 */
function anchored(value) {
    return value instanceof AddressLink || hasAnchor(value);
}

/**
 * The value as an author wrote it, for a message: a read Address back to its
 * canonical text, with `#<anchor>` where it has one.
 *
 * @param {unknown} value - The value as the note holds it.
 * @returns {unknown} Its written form.
 */
function writtenForm(value) {
    if (value instanceof AddressLink) return `${renderAddress(value.target)}#${value.anchor}`;
    if (isAddressTuple(value)) return renderAddress(value);
    return value;
}

/**
 * Why an Address on a field declaring anchor kinds names nothing it accepts, or
 * `undefined` when it does.
 *
 * With an index, the Address is resolved as an event's own `follows` is —
 * the anchor must exist and be of a kind the field declares, and a field
 * declaring `single` must name exactly one event. Without one, only its form is
 * checked.
 *
 * @param {unknown} value - The value as the note holds it.
 * @param {object} field - The field's declaration.
 * @param {object} defaults - The Address context, with the field's default type.
 * @param {object} [index] - The link index.
 * @returns {string|undefined} The reason.
 */
function eventReferenceProblem(value, field, defaults, index) {
    if (index?.addressHit)
        return resolveEventReference(
            value,
            {
                ...(field.ref ? { ref: field.ref } : {}),
                ...(field.accepts ? { accepts: field.accepts } : {}),
                anchors: field.anchors,
                ...(field.single ? { single: true } : {}),
            },
            index,
        ).problem;
    const written = writtenForm(value);
    if (typeof written !== "string") return "should be an Address";
    const { address, anchor } = splitAnchor(written);
    if (anchor !== undefined && !isAddressSegment(anchor))
        return `names the anchor \`${anchor}\`, which is not an address segment`;
    return matchesKind(address, "address", defaults) ? undefined : "should be an Address";
}

/**
 * Validate typed entries and resolve declared non-art Address targets.
 * @param {object} note - The authored note.
 * @param {object} field - Its data field declaration.
 * @param {unknown} value - The field value.
 * @param {Array<string|number>} segments - The field's path under `data`.
 * @param {object} context - The builder's Address context.
 * @param {object} [index] - The local and declared dependency Address index.
 * @returns {object[]} Located findings.
 */
function checkDataReferences(note, field, value, segments, context, index) {
    const checks = [];
    if (field.kind === "address") {
        if (field.secretReference && isPlainMap(value)) {
            if (value.ref != null && value.ref !== "")
                checks.push({ value: value.ref, path: ["ref"], kind: "address" });
        } else checks.push({ value, path: [], kind: "address" });
    }
    if (field.entryKind) {
        if (Array.isArray(value)) {
            value.forEach((entry, i) => {
                if ((field.secretReference || field.roleLinks) && isPlainMap(entry)) {
                    if (entry.ref != null && entry.ref !== "")
                        checks.push({ value: entry.ref, path: [i, "ref"], kind: field.entryKind });
                } else checks.push({ value: entry, path: [i], kind: field.entryKind });
            });
        } else if (value && typeof value === "object" && !isAddressTuple(value)) {
            Object.entries(value).forEach(([key, entry]) => {
                if (entry != null)
                    checks.push({ value: entry, path: [key], kind: field.entryKind, atKey: true });
            });
        } else checks.push({ value, path: [], kind: field.entryKind });
    }
    if (field.keyKind && !Array.isArray(value)) {
        if (value instanceof AddressEntries) {
            for (const entry of value.entries)
                checks.push({
                    value: entry.target,
                    path: [entry.sourceKey],
                    kind: field.keyKind,
                    key: true,
                });
        } else
            Object.keys(value).forEach((key) =>
                checks.push({ value: key, path: [key], kind: field.keyKind, key: true }),
            );
    }
    const findings = [];
    const defaults = { ...context, type: field.ref };
    const accepted = field.accepts;
    const slot = ART_SLOTS.find((candidate) => candidate.key === field.name);
    for (const check of checks) {
        if (field.declines !== undefined && check.value === field.declines) continue;
        if (
            check.key &&
            field.keySelector === "subType" &&
            typeof check.value === "string" &&
            check.value.startsWith("subType:") &&
            isAddressSegment(check.value.slice("subType:".length))
        )
            continue;
        let reason;
        let rule;
        if (check.kind === "address" && field.anchors && (field.single || anchored(check.value))) {
            reason = eventReferenceProblem(check.value, field, defaults, index);
            rule = "frontmatter.event-reference";
        } else if (check.kind === "address" && hasAnchor(check.value) && !field.anchors) {
            reason = NO_ANCHOR;
            rule = "content.address-anchor";
        } else if (!matchesKind(check.value, check.kind, defaults)) {
            reason = `should be ${
                check.kind === "address" ? "an Address"
                : check.kind === "shortcode" ? "a Shortcode"
                : check.kind === "string" ? "a string"
                : check.kind
            }`;
            rule =
                check.kind === "address" ? "content.address-invalid"
                : check.kind === "shortcode" ? "frontmatter.reference-shortcode"
                : check.kind === "string" ? "frontmatter.entry-string"
                : "frontmatter.entry-kind";
        } else if (check.kind === "address") {
            const tuple =
                field.assetSystem ?
                    parseNoteOrAsset(check.value, defaults)
                :   parseAddress(check.value, defaults, { declared: true });
            if (accepted && !acceptsType(tuple, accepted)) {
                reason = `accepts ${accepted.join(" or ")}, not ${tuple.type}`;
                rule = "content.address-type";
            } else if (field.noteOnly && tuple.system !== "note") {
                reason = `names a ${field.ref} note, not a native Item`;
                rule = "content.address-note-system";
            } else if (
                index?.addressHit &&
                !(
                    field.name === "seat" &&
                    seatRowOf(note.fm, index.contentPackage ?? context?.package)
                ) &&
                !index.addressHit(renderAddress(tuple))
            ) {
                reason =
                    `names ${renderAddress(tuple)}, which does not resolve in this package or its declared dependencies` +
                    (slot?.declines === undefined ?
                        ""
                    :   `; write \`${slot.declines}\` to decline the image on purpose`);
                rule = "frontmatter.address-unresolved";
            }
        }
        if (!reason) continue;
        if (
            note.fm?.type === "lore" &&
            note.fm?.subType === "culture" &&
            field.name === "parents" &&
            note.reportedCultureParents?.has(check.path[0])
        )
            continue;
        const path = ["data", ...segments, ...check.path];
        const ownAddress =
            note.address != null ?
                settlementNoteAddress(note, index?.contentPackage ?? context?.package)
            :   null;
        findings.push({
            file: note.file,
            rule,
            ...(ownAddress ? { address: ownAddress } : {}),
            ...positionOfFrontmatterPath(note.raw ?? "", path, { key: check.key || check.atKey }),
            severity: field.advisory ? "warning" : referenceSeverity(rule),
            // The value as the file states it: the note's own Addresses are
            // already canonical, and a key is quoted as the key it is.
            message: `\`${path.join(".")}\` ${reason}, but reads ${JSON.stringify(
                (!check.key && frontmatterValueAt(note.raw, path)) || writtenForm(check.value),
            )}`,
        });
    }
    return findings;
}

/**
 * Check the Addresses in a scenario's scenes: each scene's `cast`, `locations`,
 * `cultures` and `maps`, and each obstacle's `cast`, against their declarations.
 *
 * @param {object} note - The authored note.
 * @param {object} field - The `scenes` declaration.
 * @param {unknown[]} scenes - The authored scenes.
 * @param {Array<string|number>} segments - The field's path under `data`.
 * @param {object} context - The builder's Address context.
 * @param {object} [index] - The local and declared dependency Address index.
 * @returns {object[]} Located findings.
 */
function sceneRoleReferences(note, field, scenes, segments, context, index) {
    const inner = (spec, name) => spec?.entries?.fields?.find((entry) => entry.name === name);
    const obstacles = inner(field, "obstacles");
    const findings = [];
    const check = (spec, value, path) => {
        if (spec && Array.isArray(value))
            findings.push(...checkDataReferences(note, spec, value, path, context, index));
    };
    scenes.forEach((scene, i) => {
        if (!isPlainMap(scene)) return;
        for (const key of ["cast", "locations", "cultures", "maps"])
            check(inner(field, key), scene[key], [...segments, i, key]);
        if (!Array.isArray(scene.obstacles)) return;
        scene.obstacles.forEach((obstacle, j) => {
            if (isPlainMap(obstacle))
                check(inner(obstacles, "cast"), obstacle.cast, [
                    ...segments,
                    i,
                    "obstacles",
                    j,
                    "cast",
                ]);
        });
    });
    return findings;
}

/**
 * Read values at a schema-declared address path, expanding wildcard segments.
 * @param {unknown} value - The value at the current path.
 * @param {readonly string[]} path - Remaining declaration path.
 * @param {readonly (string|number)[]} [actual] - Authored path so far.
 * @returns {Array<{value: unknown, path: Array<string|number>}>} Values and their paths.
 */
function valuesAtAddressPath(value, path, actual = []) {
    if (!path.length) return [{ value, path: [...actual] }];
    const [head, ...tail] = path;
    if (head === "*") {
        const entries =
            Array.isArray(value) ? value.map((entry, index) => [index, entry])
            : value && typeof value === "object" && !isAddressTuple(value) ? Object.entries(value)
            : [];
        return entries.flatMap(([key, entry]) =>
            valuesAtAddressPath(entry, tail, [...actual, key]),
        );
    }
    if (!value || typeof value !== "object" || isAddressTuple(value)) return [];
    return valuesAtAddressPath(value[head], tail, [...actual, head]);
}

/**
 * Resolve system-block addresses declared by the system's own field schema.
 * @param {object} note - A note from the link index.
 * @param {object} opts
 * @param {object} opts.index - The address index.
 * @param {Record<string, readonly object[]>} [opts.schemas] - Note schemas.
 * @param {Readonly<Record<string, object>>} [opts.systems] - Declared system blocks.
 * @returns {object[]} Located findings for unresolved addresses.
 */
export function systemAddressFindings(note, { index, schemas, systems } = {}) {
    if (!index?.addressHit) return [];
    const findings = [];
    const fm = note.fm ?? {};
    for (const position of addressPositions(fm, { schemas, systemBlocks: systems })) {
        const block = position.path[0];
        if (!Object.hasOwn(systems ?? {}, block) || position.path[1] === "packFolder") continue;
        const candidates = valuesAtAddressPath(fm, position.path);
        for (const candidate of candidates) {
            let values;
            if (position.shape === "list") {
                values =
                    Array.isArray(candidate.value) ?
                        candidate.value.map((value, index) => ({
                            value,
                            path: [...candidate.path, index],
                        }))
                    :   [];
            } else if (position.shape === "keys") {
                values =
                    candidate.value instanceof AddressEntries ?
                        candidate.value.entries.map((entry) => ({
                            value: entry.target,
                            path: [...candidate.path, entry.sourceKey],
                            key: true,
                        }))
                    : candidate.value && typeof candidate.value === "object" ?
                        Object.keys(candidate.value).map((key) => ({
                            value: key,
                            path: [...candidate.path, key],
                            key: true,
                        }))
                    :   [];
            } else if (position.shape === "scalar-or-map" && mapEntries(candidate.value)) {
                values = Object.entries(mapEntries(candidate.value)).map(([key, value]) => ({
                    value,
                    path: [...candidate.path, key],
                }));
            } else {
                values = [candidate];
            }

            for (const item of values) {
                if (item.value == null || item.value === "") continue;
                const context = {
                    package: index.contentPackage,
                    system: position.system ?? block,
                    type: position.type,
                    types: index.types,
                };
                const secret = position.secretReference && isSpoilerReference(item.value);
                const value = secret ? item.value.ref : item.value;
                if (
                    index.config &&
                    ["being", "vehicle"].includes(fm.type) &&
                    position.path[1] === "items" &&
                    position.path[3] === "model"
                ) {
                    findings.push(
                        ...checkItemModel(
                            note,
                            value,
                            secret ? [...item.path, "ref"] : item.path,
                            index,
                        ).map((result) => ({
                            ...result,
                            ...verifiedRuleFields(note, index.contentPackage, result.rule),
                        })),
                    );
                    continue;
                }
                const address =
                    isAddressTuple(value) ? value
                    : typeof value === "string" ? parseAddress(value, context, { declared: true })
                    : null;
                if (!address || address.reason) continue;
                if (position.accepts && !acceptsType(address, position.accepts)) continue;
                const target = renderAddress(address);
                if (index.addressHit(target)) continue;
                const path = secret ? [...item.path, "ref"] : item.path;
                findings.push({
                    file: note.file,
                    ...positionOfFrontmatterPath(note.raw ?? "", path, { key: item.key }),
                    severity: "warning",
                    ...verifiedRuleFields(note, index.contentPackage, "link.system-unresolved"),
                    message:
                        `\`${path.map(String).join(".")}\` names ${target}, which does not ` +
                        `resolve in this package or its declared dependencies`,
                });
            }
        }
    }
    return findings;
}

/**
 * Check one `scalar-or-map` field written in its map form, entry by entry.
 *
 * Two separate statements are checked, and they fail independently: whether a
 * key names something — a pack, for `keys: "pack"` — and whether the value
 * under it has the shape one entry is declared to have. A key nobody declares
 * is not a harmless surplus: the compiler asks the map for the pack it is
 * compiling and takes `default` when there is no such key, so a mistyped
 * `journal:` silently files the folder wherever the default puts it, which is
 * exactly the hierarchy the author wrote the key to override.
 *
 * @param {object} note - The note.
 * @param {object} opts
 * @param {object} opts.field - The field's declaration.
 * @param {readonly string[]} opts.segments - Its path under `data:`.
 * @param {Record<string, unknown>} opts.entries - The map's entries.
 * @param {string} opts.raw - The note's raw text, for positions.
 * @param {readonly string[]} [opts.packs] - The declared pack names, if known.
 * @returns {object[]} Findings, one per offending entry.
 */
function checkKeyedMap(note, { field, segments, entries, raw, packs, contentPackage }) {
    const findings = [];
    const known = field.keys === "pack" && packs?.length ? new Set(packs) : undefined;

    for (const [key, value] of Object.entries(entries)) {
        const path = ["data", ...segments, key];
        const named = `data.${field.name}.${key}`;

        // `default` is the map's own key for "every pack not named", not a
        // pack — spelled out rather than left as an absent key, so a map
        // stating only exceptions still reads as a complete answer.
        if (known && key !== DEFAULT_PARENT && !known.has(key)) {
            const guess = nearest(key, known);
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(raw, path, { key: true }),
                severity: "error",
                ...verifiedRuleFields(note, contentPackage, "frontmatter.pack-key"),
                message:
                    `"${key}" is not a pack this package declares, so ` +
                    `\`${named}\` states a hierarchy nothing reads` +
                    (guess ? `. Did you mean "${guess}"?` : ""),
            });
            continue;
        }

        // An explicit `~` under a key is a statement, not an omission: it says
        // "at the root there", which is different from saying nothing.
        if (value === undefined || value === null) continue;
        if (field.entryKind || matchesKind(value, "string")) continue;
        findings.push({
            file: note.file,
            // On the key, not the value: an entry whose value is itself a map
            // begins on the *next* line, so pointing at the value lands a
            // reader inside the thing that is wrong rather than on the entry
            // the message names.
            ...positionOfFrontmatterPath(raw, path, { key: true }),
            severity: "error",
            ...verifiedRuleFields(note, contentPackage, "frontmatter.map-entry-shape"),
            message:
                `\`${named}\` should be ${field.entryShape ?? "a scalar"}, ` +
                `but reads ${JSON.stringify(value)}`,
        });
    }

    return findings;
}

/**
 * Check a note's top-level `subType` against the values its type declares.
 *
 * `subType` stays at the top level — it is what each system's map reads to
 * derive a document type, so it describes the note rather than the subject —
 * but it is not open like the rest of that region: a type either declares a
 * `subType` or does not, and a type that does declares its values.
 *
 * **It is a genre, and only a genre.** A second reading of the field — a
 * `README.md` as its section's landing page, whose `subType` is the segment it
 * lands at — would mean checking the value against the sections that could
 * exist (every content type, plus whatever a repository configured) rather
 * than against the genres its type declares. Two vocabularies in one field is
 * the cause, and it is removed rather than the symptom: a section is a
 * directory the note format does not
 * carry, and a page introducing a type is an ordinary note addressed
 * `doc-<type>`. So the closed list answers for every note, whatever it is
 * called, and `rules`, `userguide`, `reference` mean three genres and nothing
 * else.
 *
 * **Two checks, in this order** — the charset, then the closed set. The
 * charset is first because it is the more general statement about
 * the same value: a value outside `ADDRESS_SEGMENT_PATTERN` is refused
 * whatever the type declares, and only once it is a well-formed term is the
 * type's own list the reason to refuse it.
 *
 * A hyphenated term such as `user-guide` falls through to the charset check,
 * which refuses it because it contains a hyphen.
 *
 * @param {object} note - The note.
 * @param {object} opts
 * @param {string} opts.type - The note's type, for the message.
 * @param {object} opts.entry - The type's vocabulary entry.
 * @returns {object[]} Findings.
 */
function checkSubType(note, { type, entry, contentPackage }) {
    const fm = note.fm ?? {};
    if (!Object.hasOwn(fm, "subType") || fm.subType == null || fm.subType === "") return [];

    const value = String(fm.subType);
    const at = positionInFrontmatter(note.raw ?? "", "subType");

    if (!Object.hasOwn(entry, "subTypes")) {
        return [
            {
                file: note.file,
                ...at,
                severity: "error",
                ...verifiedRuleFields(note, contentPackage, "frontmatter.subtype-forbidden"),
                message:
                    `\`subType\` is not a property declared by ${type}; it ` +
                    `declares no subtypes, so nothing reads this value`,
            },
        ];
    }

    // The charset, before the closed set: a value outside it is refused
    // whatever the type declares, and the type's list is not the reason it is
    // refused. Reported here rather than only for an enumerated type, so a
    // `subTypes: null` type — whose values nothing may yet check — is still
    // held to the one rule that does not depend on knowing them.
    if (!isAddressSegment(value)) {
        return [
            {
                file: note.file,
                ...at,
                severity: "error",
                ...verifiedRuleFields(note, contentPackage, "frontmatter.subtype-charset"),
                message: subTypeCharsetMessage(value),
            },
        ];
    }

    const values = entry.subTypes;
    // `null` is "declared, values not yet enumerated" — presence is legal and
    // the value is nobody's to check yet.
    if (values == null || values.includes(value)) return [];

    const guess = nearest(value, values);
    return [
        {
            file: note.file,
            ...at,
            severity: "error",
            ...verifiedRuleFields(note, contentPackage, "frontmatter.subtype-unknown"),
            message:
                `\`subType\` "${value}" is not one of the subtypes ` +
                `${type} declares (${values.join(", ")})` +
                (guess ? `. Did you mean "${guess}"?` : ""),
        },
    ];
}

/**
 * Check a note's `tags` for near misses against the tags that classify.
 *
 * `tags:` is a closed key holding an open vocabulary of values, so an
 * unrecognised tag is **not** a finding: a theme, a region or a working state
 * is the author's own vocabulary and this build has no standing to refuse it.
 *
 * **Distance alone is not enough either**, which the corpus settles rather than
 * argues: `azravan` on a faith, `barter` on an economy note and `secret` on
 * three lore notes are all within a typo's distance of `caravan`, `border` and
 * `sacred`, and not one is a mistake. Checked against every declared tag at
 * once, the rule was wrong on every note it touched.
 *
 * **The scope is what makes it sound.** Each group names the types it applies
 * to, so a place's kinds are only ever checked on a place, and the eight
 * findings above become none while a settlement tagged `vilage` is still
 * caught.
 *
 * @param {object} note - The note.
 * @param {object} opts
 * @param {string} opts.type - The note's declared `type`, which scopes the
 *   groups checked against.
 * @returns {object[]} Findings.
 */
function checkTags(note, { type, contentPackage }) {
    const authored = (note.fm ?? {}).tags;
    if (!Array.isArray(authored)) return [];

    const tags = declaredTags(type);
    if (!tags.length) return [];
    const declared = new Set(tags);
    const findings = [];
    for (const raw of authored) {
        if (typeof raw !== "string" || !raw.trim()) continue;
        const value = raw.trim();
        if (declared.has(value)) continue;
        const guess = nearest(value, tags);
        if (!guess) continue;
        findings.push({
            file: note.file,
            ...positionInFrontmatter(note.raw ?? "", "tags"),
            severity: "error",
            ...verifiedRuleFields(note, contentPackage, "frontmatter.tag-near-miss"),
            message:
                `tag "${value}" is not declared, and is a near miss for the declared ` +
                `tag "${guess}". A classifying tag is queried, so a misspelt one drops ` +
                `this note out of an index without failing anything. Write "${guess}", ` +
                `or rename the tag so it is plainly the author's own`,
        });
    }
    return findings;
}

/**
 * The frontmatter fields that name artwork.
 *
 * {@link module:engine/art-fields.ART_SLOTS} is the declaration; this is that
 * list in the shape the checks below read, so the linter states no art key of
 * its own and a slot added there is checked here with no second edit. Every
 * slot is authored under `data:`, which is what `inData` records.
 *
 * `document` separates the slots that reach a compiled document from `banner`,
 * which reaches none by design. The inert-art check reads it: a key that is
 * *meant* to reach no document is not an inert key, and reporting every note
 * that names a hero image would bury the finding that matters.
 *
 * @type {readonly {key: string, inData: boolean, document: boolean}[]}
 */
export const ART_FIELDS = Object.freeze(
    ART_SLOTS.map((slot) =>
        Object.freeze({ key: slot.key, inData: true, document: slot.document }),
    ),
);

/**
 * The keys a field declaration is authored at **inside a system block**.
 *
 * The first segment of each field's in-block key: `impact.die` is authored as
 * `impact`. A field whose `name` is a path into `data:` has none: it is
 * authored in the container.
 *
 * Written once and read twice: the note type's own declaration answers for the
 * system whose vocabulary the caller's `schemas` are, and a second system's
 * registry answers for its block. Two derivations of one thing would be
 * free to disagree about which position a note authors.
 *
 * @param {readonly object[]|null|undefined} schema - A type's declarations.
 * @returns {Set<string>} The in-block keys.
 */
function inBlockKeys(schema) {
    return new Set(
        authoredFields(schema ?? [])
            .map((f) => inBlockKey(f)?.split(".")[0])
            .filter((key) => key !== undefined),
    );
}

/**
 * The in-block keys a type's own declarations claim for a *different* quantity.
 *
 * {@link module:engine/field-spec.FieldSpec.topLevelMeans} read from the other
 * side. That property says the note's top-level key of a field's name means
 * something else, and `resolveFieldValue` honours it by refusing to read the
 * shared position *for that field*. The statement is symmetric: if the two
 * positions hold unrelated quantities, then the **block** position is not the
 * note-level field either, and a check about the note-level field must not read
 * it.
 *
 * `affiliation`'s `commonSkills` is the case to read it against: the skills
 * common among a society's members belong to the SoHL affiliation item, so
 * nothing outside that item supplies them and a note-level check must not go
 * looking in the block for one.
 *
 * Keyed on the **in-block** key — its first segment where that is dotted —
 * because that is the position a note
 * authors, and so the position a note-level check would otherwise read.
 *
 * @param {readonly object[]|null|undefined} schema - The type's declarations.
 * @returns {Set<string>} The in-block keys that are not the note-level field of
 *   the same name.
 */
function collidingBlockKeys(schema) {
    const keys = new Set();
    if (!Array.isArray(schema)) return keys;
    for (const field of authoredFields(schema)) {
        if (field.topLevelMeans === undefined) continue;
        const key = inBlockKey(field);
        if (key !== undefined) keys.add(key.split(".")[0]);
    }
    return keys;
}

/**
 * Read a shared field the way the compiler reads one: the `sohl:` block first,
 * then `data:` where the field lives there, then the note's top level.
 *
 * The same order {@link module:engine/system-block.resolveFieldValue} uses,
 * restated here rather than imported so this module stays a leaf the linter can
 * load without a resolved build configuration. Unlike that resolver it
 * distinguishes the two empties — an authored `""` comes back as `""` and an
 * authored `null` as `null` — which is the whole point of the caller below.
 *
 * **`blockCollides` drops the first position**, where the note's type declares
 * a system field of that name meaning something else — the resolver's
 * `topLevelMeans` exemption, applied from the note-level side. See
 * {@link collidingBlockKeys}. The caller decides per key rather than this
 * function deciding for itself, because this module knows no type's vocabulary:
 * the declarations arrive from the caller, as `schemas` and `vocabulary` do.
 *
 * @param {object|null|undefined} fm - Parsed frontmatter.
 * @param {string} key - The field name.
 * @param {object} [options] - Options.
 * @param {boolean} [options.inData=false] - Whether the field's shared source
 *   is `data.<key>` rather than the top-level key.
 * @param {boolean} [options.blockCollides=false] - Whether `sohl.<key>` is a
 *   system field that merely shares this name, and so answers for nothing here.
 * @returns {any} The authored value, or `undefined` where no position declares
 *   one.
 */
function authoredValue(fm, key, { inData = false, blockCollides = false } = {}) {
    const block = blockCollides ? undefined : fm?.sohl;
    if (block && typeof block === "object" && !Array.isArray(block) && Object.hasOwn(block, key)) {
        return block[key];
    }
    const data = inData ? fm?.data : undefined;
    if (data && typeof data === "object" && !Array.isArray(data) && Object.hasOwn(data, key)) {
        return data[key];
    }
    return fm && Object.hasOwn(fm, key) ? fm[key] : undefined;
}

/**
 * Findings for a language's map of names, `name.<code>` written as
 * `{full?, demonym?, aliases?}`.
 *
 * `full` and `demonym` are nonempty strings, `aliases` a list of nonempty
 * strings, and the map states at least one of them. Under `en` the map holds
 * `aliases` alone: the English title is `name.full` and the English demonym
 * `name.demonym`.
 *
 * @param {string} file - The note's path.
 * @param {string} raw - The note's full contents.
 * @param {string} code - The language code.
 * @param {Record<string, unknown>} map - The authored map.
 * @param {(rule: string) => object} ruleFields - The note's rule and address fields.
 * @returns {object[]} The findings, each at its own key.
 */
function languageNameMapFindings(file, raw, code, map, ruleFields) {
    const at = (path) => positionOfFrontmatterPath(raw, ["name", code, ...path], { key: true });
    const finding = (path, message) => ({
        file,
        ...at(path),
        severity: "error",
        ...ruleFields("frontmatter.name-language-map"),
        message,
    });
    const english = code === FALLBACK_LANGUAGE;
    const allowed = new Set(english ? ["aliases"] : LANGUAGE_NAME_KEYS);
    const findings = [];
    for (const key of Object.keys(map)) {
        if (allowed.has(key)) continue;
        if (english && (key === "full" || key === "demonym")) {
            findings.push(
                finding(
                    [key],
                    `\`name.${code}.${key}\` is not valid: the English ` +
                        `${key === "full" ? "title" : "demonym"} is \`name.${key}\`, and ` +
                        `\`name.${code}\` holds only \`aliases\``,
                ),
            );
            continue;
        }
        findings.push(
            finding(
                [key],
                `\`name.${code}.${key}\` is not valid: a language's map of names holds ` +
                    `${[...allowed].map((name) => `\`${name}\``).join(", ")}`,
            ),
        );
    }
    const isForm = (value) => typeof value === "string" && value.trim() !== "";
    for (const key of ["full", "demonym"]) {
        if (allowed.has(key) && Object.hasOwn(map, key) && !isForm(map[key]))
            findings.push(finding([key], `\`name.${code}.${key}\` must be a nonempty string`));
    }
    if (
        Object.hasOwn(map, "aliases") &&
        (!Array.isArray(map.aliases) || !map.aliases.every(isForm))
    )
        findings.push(
            finding(["aliases"], `\`name.${code}.aliases\` must be a list of nonempty strings`),
        );
    if (!findings.length && ![...allowed].some((key) => Object.hasOwn(map, key)))
        findings.push(
            finding(
                [],
                english ?
                    `\`name.${code}\` must state \`aliases\``
                :   `\`name.${code}\` must state \`full\`, \`demonym\` or \`aliases\``,
            ),
        );
    return findings;
}

/**
 * Two embedded items on one actor may not share `(type, shortcode)`.
 *
 * SoHL treats `(type, shortcode)` as a **logical identity**, not a lookup
 * convenience: two documents of one type bearing one shortcode denote *the same
 * entity*, whatever their `_id`s or field values. It is unique within four
 * scopes, one of which is an actor's own embedded items — and the invariant
 * exists to keep that identity well-defined. Two colliding entries make "the
 * same thing" ambiguous, and every match resolving by it — compendium↔world
 * reconciliation, archetype shadowing, `fvttFindItemByShortcode`, cohort
 * membership, expression and effect references — becomes unsound.
 *
 * Nothing else catches it. The compiler resolves each entry independently and
 * distinguishes the two only when seeding `_id`, so the collision compiles to
 * two documents with distinct ids and ships unremarked.
 *
 * **Decidable from frontmatter alone**, which is why it belongs here rather
 * than in the compiler. An entry's effective key is
 * `system.shortcode ?? shortcode`: a top-level `shortcode` merely selects the
 * template the entry is written from and is never written to the document,
 * while a template's own `system.shortcode` is its address by construction. So
 * neither the catalogue nor a compile is needed to know what an entry will
 * carry.
 *
 * Only entries naming both a type and a key are compared. One naming neither —
 * a stand-alone entry still missing its `system.shortcode` — is the compiler's
 * finding to make, and reporting it twice helps nobody.
 *
 * @param {object} note - A note from the link index (`{fm, file, raw}`).
 * @param {string} blockName - The system block whose `items` to check.
 * @returns {object[]} One finding per collision, at the later entry.
 */
function checkEmbeddedShortcodes(note, blockName, contentPackage) {
    const findings = [];
    const block = systemBlock(note.fm ?? {}, blockName);
    const entries = block?.items;
    if (!Array.isArray(entries)) return findings;

    /** `type\0key` → the index that claimed it first. */
    const claimed = new Map();
    entries.forEach((entry, index) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
        const type = entry.type;
        const system = entry.system;
        const key =
            system && typeof system === "object" && !Array.isArray(system) ?
                (system.shortcode ?? entry.shortcode)
            :   entry.shortcode;
        if (!type || !key) return;

        const address = `${type}/${key}`;
        const first = claimed.get(address);
        if (first === undefined) {
            claimed.set(address, index);
            return;
        }
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(note.raw ?? "", [blockName, "items", index]),
            severity: "error",
            ...verifiedRuleFields(note, contentPackage, "frontmatter.embedded-shortcode-duplicate"),
            message:
                `"${type}:${key}" is already the shortcode of ` +
                `\`${blockName}.items[${first}]\` on this actor; ` +
                `(type, shortcode) identifies *which entity* an item is, and ` +
                `must be unique among an actor's embedded items, so the two ` +
                `denote one thing and every lookup by it is ambiguous. Give ` +
                `this entry its own \`system.shortcode\`` +
                (entry.shortcode && !entry.system?.shortcode ?
                    ` — a top-level \`shortcode\` only selects the template ` +
                    `this entry is written from and never reaches the document`
                :   "") +
                `, or delete it if it is a duplicate.`,
        });
    });
    return findings;
}

/**
 * Check one note against its type's schema.
 *
 * @param {object} note - A note from the link index (`{fm, file, raw, type}`),
 *   with `nameFullDerived: true` where the content index derived `fm.name.full`
 *   from the note's language forms; the name checks read the name without it.
 * @param {object} opts
 * @param {Record<string, readonly object[]>} opts.schemas - Type → declaration.
 * @param {string} [opts.currentDate="720.1"] - Setting-wide neutral date for age checks.
 * @param {object} [opts.index] - The link index, for the reference check, which
 *   runs through its `shortcodeHit`. Its absence skips that check rather than
 *   reporting every reference as dead.
 * @param {Record<string, object>} [opts.vocabulary] - Type → the closed regions
 *   it declares, as `engine/note-vocabulary.mjs` states them. Supplied
 *   by the caller for the same reason `schemas` is: this module validates a
 *   note against whatever its type declares and knows no type names of its
 *   own. Its absence skips the `data:` and `subType` checks rather than
 *   reporting every key as unknown.
 * @param {(type: string) => {document: string|null, art: readonly string[]}|null} [opts.emittedArt]
 *   What art a note of one type reaches its document through — the passes' own
 *   declaration, asked through `engine/generate.mjs`'s `emittedArtFor`.
 *   Supplied by the caller like `schemas`, so this module states no list of
 *   iconless types of its own; absent it, an inert `img:` goes unreported
 *   rather than every note's being.
 * @param {Readonly<Record<string, SystemBlockSpec>>} [opts.systems]
 *   The system blocks to check, and what each accepts. Supplied by the caller
 *   for the same reason `schemas` is — a build derives them from its
 *   configuration through {@link systemBlocksFor}, and this module states no
 *   system name of its own. See {@link DEFAULT_SYSTEM_BLOCKS} for the fallback.
 * @param {object} [opts.settlementExceptions] - Tracker for eligible settlement findings.
 * @param {{mode?: "ceiling"|"complete", urbanShare?: number}} [opts.settlementPopulation] - Aggregate population policy.
 * @param {boolean} [opts.requirePolityCurrency] - Whether a polity must state `data.currency`.
 * @param {object} [opts.addressContext] - Builder package and Address type vocabulary.
 * @param {Iterable<string>} [opts.languages] - The language codes the
 *   configuration's `languages:` declares. A `name` key that is one of them, or
 *   `en`, is a list of forms; absent, only `en` is.
 * @param {readonly string[]} [opts.packs] - The pack names this package
 *   declares, for a `data:` field whose map is keyed by pack. Supplied by the
 *   caller like `schemas` and `vocabulary`, and absent it no claim is made
 *   about those keys.
 * @returns {object[]} Findings, each with a locator where one is obtainable.
 */
export function lintNote(
    note,
    {
        schemas,
        index,
        currentDate,
        vocabulary,
        packs,
        emittedArt,
        addressContext,
        languages,
        systems = DEFAULT_SYSTEM_BLOCKS,
        settlementExceptions,
        settlementPopulation: authoredPopulation,
        requirePolityCurrency = false,
    },
) {
    const settlementPopulation = normalizeSettlementPopulation(authoredPopulation, fail);
    const findings = [];
    const fm = normalizeSpoilerFrontmatter(note.fm ?? {});
    note = { ...note, fm };
    const ownAddress =
        note.address == null ?
            null
        :   settlementNoteAddress(note, index?.contentPackage ?? addressContext?.package);
    const ruleFields = (rule) => ({ rule, ...(ownAddress ? { address: ownAddress } : {}) });
    findings.push(...spoilerSpellingFindings(note, ruleFields));
    if (isGmNote(fm) && typeof note.body === "string") {
        const body = note.body;
        const rawSource = String(note.raw ?? "");
        const split = splitFrontmatter(rawSource);
        const bodyLine =
            split ? rawSource.slice(0, rawSource.length - split.body.length).split("\n").length : 1;
        const positions = [];
        const collectBlocks = (source, offset = 0) => {
            const lines = source.split("\n");
            for (const block of scanBlocks(source).blocks) {
                if (block.name === "spoiler" || block.classes.includes("spoiler"))
                    positions.push({
                        line: bodyLine + offset + block.start,
                        column: lines[block.start].indexOf(":::") + 1,
                        construct: "spoiler block",
                    });
                if (block.end > block.start + 1)
                    collectBlocks(
                        lines.slice(block.start + 1, block.end).join("\n"),
                        offset + block.start + 1,
                    );
            }
        };
        collectBlocks(body);
        for (const heading of scanHeadingAttributes(body, bodyLine).headings)
            if (heading.classes.includes("spoiler"))
                positions.push({
                    line: heading.line,
                    column: body.split("\n")[heading.line - bodyLine].indexOf("#") + 1,
                    construct: "spoiler heading",
                });
        for (const span of scanSpans(body).spans)
            if (
                span.attrs.some(
                    ([key, value]) => key === "class" && value.split(/\s+/).includes("spoiler"),
                )
            )
                positions.push({
                    line: bodyLine + span.line - 1,
                    column: span.column,
                    construct: "spoiler span",
                });
        for (const position of positions.sort((a, b) => a.line - b.line || a.column - b.column))
            findings.push({
                file: note.file,
                line: position.line,
                column: position.column,
                severity: "error",
                ...ruleFields("frontmatter.gm-spoiler-markup"),
                message: `${position.construct} in a note tagged \`gm\`; the whole note is a spoiler, so remove the markup and keep its text`,
            });
    }
    const referenceContext = {
        package: index?.contentPackage,
        system: "note",
        ...addressContext,
        types: new Set([
            ...Object.keys(vocabulary ?? {}),
            ...ASSET_TYPE_NAMES,
            ...(index?.types ?? []),
            ...(addressContext?.types ?? []),
        ]),
    };
    const type = String(fm.type ?? "");
    const raw = () => note.raw ?? "";
    const at = (key, literal) => positionInFrontmatter(raw(), key, literal ?? undefined);

    if (type === "being") {
        const archetypes = fm.data?.archetypes;
        if (
            ["character", "npc"].includes(fm.subType) &&
            (archetypes == null || (Array.isArray(archetypes) && archetypes.length === 0))
        ) {
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(
                    raw(),
                    archetypes == null ? ["subType"] : ["data", "archetypes"],
                ),
                severity: "error",
                ...ruleFields("frontmatter.archetypes-required"),
                message: "A character or npc requires at least one `data.archetypes` value",
            });
        }
        if (Array.isArray(archetypes)) {
            archetypes.forEach((value, i) => {
                if (!Object.hasOwn(BEING_ARCHETYPES, value)) {
                    findings.push({
                        file: note.file,
                        ...positionOfFrontmatterPath(raw(), ["data", "archetypes", i]),
                        severity: "error",
                        ...ruleFields("frontmatter.archetype-unknown"),
                        message: `Unknown archetype \`${String(value)}\`; use a case-sensitive archetype from the reference`,
                    });
                }
            });
            const commoner = archetypes.indexOf("commoner");
            if (commoner !== -1 && archetypes.length > 1) {
                findings.push({
                    file: note.file,
                    ...positionOfFrontmatterPath(raw(), ["data", "archetypes", commoner]),
                    severity: "error",
                    ...ruleFields("frontmatter.archetype-commoner"),
                    message: "`data.archetypes` may contain `commoner` only by itself",
                });
            }
        }
    }
    if (Object.hasOwn(fm, "name")) {
        // The name as written: a `full` the content index derived is no
        // author's, and repeats a form by construction.
        const name = writtenName(fm.name, note.nameFullDerived === true);
        const nameAt = (path) => positionOfFrontmatterPath(raw(), ["name", ...path], { key: true });
        if (!name || typeof name !== "object" || Array.isArray(name)) {
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(raw(), ["name"], { key: true }),
                severity: "error",
                ...ruleFields("frontmatter.name-map"),
                message: "`name` must be a map",
            });
        } else {
            const allowed = new Set(NOTE_NAME_KEYS);
            if (type === "being" && fm.subType === "character") {
                for (const key of CHARACTER_NAME_KEYS) allowed.add(key);
            }
            const codes = new Set([FALLBACK_LANGUAGE, ...(languages ?? [])]);
            for (const key of Object.keys(name)) {
                if (allowed.has(key) || codes.has(key)) continue;
                findings.push({
                    file: note.file,
                    ...nameAt([key]),
                    severity: "error",
                    ...ruleFields("frontmatter.name-key"),
                    message:
                        `\`name.${key}\` is not valid for this note: a name lists its forms ` +
                        `under a language code \`languages:\` declares, or \`${FALLBACK_LANGUAGE}\``,
                });
            }
            // A `name` without `full` prints the form in the note's language,
            // which only the content index resolves; it reports a name that
            // resolves to none.
            if (
                Object.hasOwn(name, "full") &&
                (typeof name.full !== "string" || !name.full.trim())
            ) {
                findings.push({
                    file: note.file,
                    ...nameAt(["full"]),
                    severity: "error",
                    ...ruleFields("frontmatter.name-full"),
                    message: "`name.full` must be a nonempty string",
                });
            }
            if (
                Object.hasOwn(name, "demonym") &&
                (typeof name.demonym !== "string" || !name.demonym.trim())
            ) {
                findings.push({
                    file: note.file,
                    ...nameAt(["demonym"]),
                    severity: "error",
                    ...ruleFields("frontmatter.name-demonym"),
                    message: "`name.demonym` must be a nonempty string",
                });
            }
            for (const { value, path } of romandonNameFields(
                name,
                type,
                fm.subType,
                note.lang ?? fm.data?.lang,
            )) {
                // A key refused above holds no name form to spell.
                if (!allowed.has(path[0]) && !codes.has(path[0])) continue;
                const problem = romandonNameProblem(value);
                if (problem)
                    findings.push({
                        file: note.file,
                        ...positionOfFrontmatterPath(raw(), ["name", ...path]),
                        severity: "warning",
                        ...ruleFields("frontmatter.name-romandon"),
                        message: `\`name.${path.join(".")}\` “${value}”: ${problem}`,
                    });
            }
            const demonymScope = DEMONYM_SUBTYPES[type]?.includes(fm.subType) ?? false;
            if (!demonymScope) {
                const scopes = Object.entries(DEMONYM_SUBTYPES)
                    .map(([owner, subTypes]) => `${owner} ${subTypes.join(" or ")}`)
                    .join(", ");
                const stated = [
                    ...(Object.hasOwn(name, "demonym") ? [["demonym"]] : []),
                    ...Object.keys(name)
                        .filter(
                            (code) =>
                                codes.has(code) &&
                                code !== FALLBACK_LANGUAGE &&
                                !allowed.has(code) &&
                                isLanguageNameMap(name[code]) &&
                                Object.hasOwn(name[code], "demonym"),
                        )
                        .map((code) => [code, "demonym"]),
                ];
                for (const path of stated)
                    findings.push({
                        file: note.file,
                        ...nameAt(path),
                        severity: "error",
                        ...ruleFields("frontmatter.name-demonym-scope"),
                        message:
                            `\`name.${path.join(".")}\` is not valid for this note: only a note ` +
                            `that stands for a people states a demonym (${scopes})`,
                    });
            }
            /**
             * Each English alias that repeats `name.full`, which is the
             * English title already.
             *
             * @param {unknown[]} aliases - The aliases.
             * @param {Array<string|number>} keyPath - Where they are written.
             * @param {string} label - Their key under `name`.
             * @returns {object[]} The findings.
             */
            const repeatsFull = (aliases, keyPath, label) => {
                if (typeof name.full !== "string") return [];
                const full = normalizeName(name.full);
                return aliases.flatMap((form, i) =>
                    typeof form === "string" && normalizeName(form) === full ?
                        [
                            {
                                file: note.file,
                                ...positionOfFrontmatterPath(raw(), [...keyPath, i]),
                                severity: "error",
                                ...ruleFields("frontmatter.name-duplicate-full"),
                                message: `\`name.${label}\` repeats \`name.full\` (${form}); leave it out`,
                            },
                        ]
                    :   [],
                );
            };
            for (const code of Object.keys(name)) {
                if (!codes.has(code) || allowed.has(code)) continue;
                const forms = name[code];
                if (isLanguageNameMap(forms)) {
                    findings.push(
                        ...languageNameMapFindings(note.file, raw(), code, forms, ruleFields),
                    );
                    if (code === FALLBACK_LANGUAGE && Array.isArray(forms.aliases))
                        findings.push(
                            ...repeatsFull(
                                forms.aliases,
                                ["name", code, "aliases"],
                                `${code}.aliases`,
                            ),
                        );
                    continue;
                }
                if (
                    !Array.isArray(forms) ||
                    forms.some((form) => typeof form !== "string" || !form.trim())
                ) {
                    findings.push({
                        file: note.file,
                        ...nameAt([code]),
                        severity: "error",
                        ...ruleFields("frontmatter.name-language-forms"),
                        message:
                            code === FALLBACK_LANGUAGE ?
                                `\`name.${code}\` must be a list of nonempty strings, or a map ` +
                                "of `aliases`"
                            :   `\`name.${code}\` must be a list of nonempty strings, or a map ` +
                                "of `full`, `demonym` and `aliases`",
                    });
                    continue;
                }
                if (code === FALLBACK_LANGUAGE)
                    findings.push(...repeatsFull(forms, ["name", code], code));
            }
            if (
                Object.hasOwn(name, "sort") &&
                (typeof name.sort !== "string" || !name.sort.trim())
            ) {
                findings.push({
                    file: note.file,
                    ...nameAt(["sort"]),
                    severity: "error",
                    ...ruleFields("frontmatter.name-sort"),
                    message: "`name.sort` must be a nonempty string",
                });
            }
            for (const key of CHARACTER_NAME_KEYS) {
                if (!Object.hasOwn(name, key) || !allowed.has(key)) continue;
                if (typeof name[key] === "string" && name[key].trim()) continue;
                findings.push({
                    file: note.file,
                    ...nameAt([key]),
                    severity: "error",
                    ...ruleFields("frontmatter.name-character-part"),
                    message: `\`name.${key}\` must be a nonempty string`,
                });
            }
        }
    }
    /**
     * The in-block keys this note's own type claims for something other than
     * the note-level field of that name, which every note-level check below
     * reads past. Resolved once: the type is fixed for the note, and
     * each check would otherwise ask the same question of the same
     * declarations.
     */
    const blockCollisions = collidingBlockKeys(schemas?.[type]);

    // `package:` is never a note property: the package is the repository's
    // configured `contentPackage`. Reported here as well as refused at compile
    // because this is where an author meets every finding in the tree at once.
    if (Object.hasOwn(fm, "package")) {
        findings.push({
            file: note.file,
            ...at("package"),
            severity: "error",
            ...ruleFields("frontmatter.package-forbidden"),
            message:
                "`package:` is not a frontmatter field — delete it. A note's package " +
                "is this repository's configured `contentPackage`, in " +
                "package-build.config.yaml, and every note in the tree belongs to it",
        });
    }
    // An empty art value is an error. A slot names an image or is left out; a
    // blank is how an unfinished note looks, and declining art has to be said
    // by omitting the key. Every art slot is checked, wherever the note writes
    // it, because the rule belongs to the slots and not to one key.
    //
    // **A block key a type claims for something else is read past.**
    // `topLevelMeans` settles which position the *emitted field* reads; it says
    // nothing about which position a *check* reads, and `authoredValue` would
    // go on resolving through the block regardless — so an office with no style
    // of address would answer for a note's art, in twenty-eight
    // `sohl-kethira-basic` affiliations. Hence `blockCollisions`.

    // An art field a note's own type never emits. `img` is a *shared
    // top-level* field — `BLOCK_DOCUMENT_PROPERTIES` maps it onto
    // `document.img`, so it is legal on every note whatever the type — and a
    // note whose document has no such property authors it, validates, compiles,
    // and loses the value with nothing said. `Parrot` in `sohl-thalorna` had
    // declared `img: images/mystery/parrot.webp` since long before the art rule
    // was written and compiled `img: null`, exactly as a note declaring nothing
    // does. The author's only evidence was the absence of an icon somewhere
    // they were probably not looking.
    //
    // **Which types those are is not stated here.** It is asked of the passes,
    // through the `emittedArt` the caller supplies — a note's type routes to a
    // document, a document to the pass that compiles it, and the pass declares
    // its own art. A list of iconless types kept in the linter would be a list
    // free to drift from what is actually emitted, which is the defect rather
    // than the check. Absent the option no claim is made, on the pattern
    // `index` and `vocabulary` set.
    //
    // **Only an authored value, never `null`.** `null` is the blessed spelling
    // for "this note names no art", and on a type with no art that is a
    // true and harmless thing to say — it compiles identically to writing
    // nothing. Twenty-six `sohl-thalorna` place notes are in exactly that
    // state, and telling each of them to delete a key that already means
    // nothing would bury the fifty-seven that name a path they believe ships.
    //
    // A **warning**: the note compiles correctly and the value is merely inert. Nor is it certainly
    // unwanted — a note's top level is the generated page's front matter as
    // well, so a template may read there what no document carries, which is a
    // judgement only the tree's author can make.
    const emitted = emittedArt ? emittedArt(type) : null;
    /** The art fields this note's type reaches nothing through. */
    const inertArt = new Set(
        emitted ?
            ART_FIELDS.filter(({ key, document }) => document && !emitted.art.includes(key)).map(
                (f) => f.key,
            )
        :   [],
    );
    for (const { key, inData } of ART_FIELDS) {
        if (!inertArt.has(key)) continue;
        const authored = authoredValue(fm, key, {
            inData,
            blockCollides: blockCollisions.has(key),
        });
        if (typeof authored !== "string" && !isAddressTuple(authored)) continue;
        // An empty value has its own finding below; one finding per key.
        if (authored === "") continue;
        findings.push({
            file: note.file,
            ...at(key),
            severity: "warning",
            ...ruleFields("frontmatter.art-inert"),
            message:
                `\`${key}:\` reaches no document from a \`${type}\` note — ` +
                (emitted?.document ?
                    `it compiles into a ${emitted.document}, which carries no artwork`
                :   "it compiles into a page rather than a compendium document") +
                ", so the path is dropped. Delete the key, or move the art onto " +
                "the note whose document is meant to show it; keep it only where " +
                "a page template reads it as a parameter",
        });
    }

    // A pathname written in Foundry's own spelling. It resolves for Foundry and
    // for neither of the other two surfaces, which have no such directory — so
    // the website serves a 404 and the book prints a caption with no picture,
    // and nothing in either build has any reason to look twice at a string that
    // parses. An **error**: the replacement is mechanical and named in the
    // message, and a tree that has not been swept should stop rather than
    // publish two broken surfaces out of three.
    for (const { key, inData } of ART_FIELDS) {
        const authored = authoredValue(fm, key, {
            inData,
            blockCollides: blockCollisions.has(key),
        });
        if (typeof authored !== "string" && !isAddressTuple(authored)) continue;
        // An empty value has its own finding below.
        if (authored === "") continue;
        const problem = pathnameFinding(authored);
        if (!problem) continue;
        findings.push({
            file: note.file,
            ...at(key, authored),
            severity: "error",
            ...ruleFields(problem.rule),
            message: problem.message,
        });
    }

    for (const { key, inData } of ART_FIELDS) {
        if (authoredValue(fm, key, { inData, blockCollides: blockCollisions.has(key) }) !== "")
            continue;
        findings.push({
            file: note.file,
            ...at(key),
            severity: "error",
            ...ruleFields("frontmatter.art-empty"),
            message:
                `\`${key}: ""\` is not a valid art value — an empty value names no ` +
                `image. Remove the key to name none, or name an image`,
        });
    }
    // What the address rule says about a homepage's top-level fields: the
    // `shortcode` it owes, and the `id` it may not write. It must survive the
    // two early returns below: the finding stands whatever else the type is.
    // Tags are checked here for the same reason: a classifying tag is not a
    // type's property — `draft` belongs to any note and `village` to a place —
    // so the finding must survive the early returns below.
    findings.push(
        ...checkTags(note, {
            type,
            contentPackage: index?.contentPackage ?? addressContext?.package,
        }),
    );

    // A refused field must be one the note *wrote*: `resolveNoteId` fills
    // `fm.id` in place, so the parsed frontmatter carries a derived id the
    // author never typed. The raw text is the only place that
    // distinguishes them, and `positionInFrontmatter` already answers it —
    // `topLevel` so a nested `id:` under some other key is not mistaken for the
    // note's own.
    const authoredAtTopLevel = (key) =>
        positionInFrontmatter(note.raw ?? "", key, undefined, { topLevel: true }).line !==
        undefined;
    for (const { locator, message, rule, address } of checkHomepageAddressFields(fm, {
        isAuthored: authoredAtTopLevel,
    })) {
        const candidate = readCanonicalKey(note.address ?? address);
        const producedAddress = readCanonicalKey(address);
        const ownAddress =
            (
                candidate &&
                isAddressSegment(fm.type) &&
                isAddressSegment(fm.shortcode) &&
                candidate.type === fm.type &&
                candidate.shortcode === fm.shortcode &&
                candidate.system === ownDocumentSystem(fm.type) &&
                (!address ||
                    (producedAddress &&
                        renderAddress(producedAddress) === renderAddress(candidate))) &&
                (!index?.contentPackage || candidate.package === index.contentPackage)
            ) ?
                renderAddress(candidate)
            :   undefined;
        findings.push({
            file: note.file,
            ...at(locator.key, locator.literal),
            severity: "error",
            ...(rule ? { rule } : {}),
            ...(ownAddress ? { address: ownAddress } : {}),
            message,
        });
    }

    for (const problem of documentationMetadataProblems(fm)) {
        findings.push({
            file: note.file,
            ...positionOfFrontmatterPath(raw(), problem.path, { key: problem.key }),
            severity: "error",
            ...(problem.rule ? ruleFields(problem.rule) : {}),
            message: problem.message,
        });
    }

    for (const key of authoredNoteKeys(raw())) {
        if (NOTE_TOP_LEVEL_KEY_SET.has(key)) continue;
        const position = positionInFrontmatter(raw(), key, undefined, { topLevel: true });
        if (
            findings.some(
                (finding) => finding.severity === "error" && finding.line === position.line,
            )
        ) {
            continue;
        }
        const guess = nearest(key, NOTE_TOP_LEVEL_KEYS);
        findings.push({
            file: note.file,
            ...position,
            severity: "error",
            ...ruleFields("frontmatter.top-level-key"),
            message:
                `unknown top-level frontmatter key ${JSON.stringify(key)}; ` +
                `the region is closed, so the key reaches no document and no ` +
                `page. Use ${listed(NOTE_TOP_LEVEL_KEYS)}` +
                (guess ? `. Did you mean "${guess}"?` : ""),
        });
    }

    // The type's charset, before anything that looks the type up. A
    // hyphenated type is unaddressable, and every lookup below would report it
    // as a type nobody declared — true, but not the reason, and it would send
    // the author to declare one rather than to rename it.
    //
    // Guarded on a non-empty type: an absent one is a missing key, not a
    // charset violation, and is reported as the missing schema it causes.
    // There is **no transitional path** here, deliberately: no tree authors a
    // hyphenated type, so an acceptance would guard a case that does not exist.
    if (type && !isAddressSegment(type)) {
        findings.push({
            file: note.file,
            ...at("type", type),
            severity: "error",
            ...ruleFields("frontmatter.type-charset"),
            message: typeCharsetMessage(type),
        });
        return findings;
    }

    const schema = schemas[type];
    if (!schema) {
        findings.push({
            file: note.file,
            ...at("type", type),
            severity: "error",
            ...ruleFields("frontmatter.type-schema"),
            message:
                `no schema is declared for content type "${type}", so nothing ` +
                `can say what this note may write; declare it, or correct the type`,
        });
        return findings;
    }

    // The closed frontmatter regions, checked beside the `sohl:` block
    // because they are the same statement about the same note: this key is not
    // one this type may write. Skipped entirely when the caller declares no
    // vocabulary — reporting every key as unknown because nothing was loaded
    // to recognise it would be worse than not checking.
    const entry = vocabulary?.[type];
    if (entry) {
        const fields = (dataFields(type, vocabulary) ?? []).map((field) => {
            // The item schema validates the complete craft map and each resolved
            // input, including explicit system overrides. Avoid a second, divergent
            // shape check when that validator is present; other schemas retain
            // the shared vocabulary's normal validation.
            if (
                field.name === "craft" &&
                schema.some(
                    (item) =>
                        item.validatesDataContainer === field.name &&
                        typeof item.validate === "function",
                )
            ) {
                return { ...field, kind: undefined, fields: undefined };
            }
            return field;
        });
        findings.push(
            ...checkDataContainer(note, {
                type,
                settlementExceptions,
                // Read through `dataFields`, so the keys **every** type accepts
                // are part of what this type declares rather than a second list
                // the container check would have to be told about.
                fields,
                packs,
                addressContext: referenceContext,
                index,
            }),
        );
        findings.push(
            ...checkSubType(note, {
                type,
                entry,
                contentPackage: index?.contentPackage ?? addressContext?.package,
            }),
        );
        // A field that declares a check of its own, beyond its shape. Handed
        // the index the reference check resolves through, so a value naming
        // another note reads that note — local or in a fetched index — the
        // way a wikilink would. The linter names no such field itself; the
        // vocabulary does, beside the field.
        const ownedFindings = (items) =>
            items.map((finding) =>
                (
                    ownAddress &&
                    finding.file === note.file &&
                    typeof finding.rule === "string" &&
                    finding.address === undefined
                ) ?
                    { ...finding, address: ownAddress }
                :   finding,
            );
        for (const field of fields) {
            if (note.inheritedCultureFields?.has(field.name)) continue;
            if (typeof field.check !== "function") continue;
            findings.push(
                ...ownedFindings(
                    field.check(note, { index, addressContext: referenceContext, languages }),
                ),
            );
        }
        // A check the type declares of the whole note, with the same index.
        if (typeof entry.check === "function")
            findings.push(
                ...ownedFindings(
                    entry.check(note, {
                        index,
                        addressContext: referenceContext,
                        currentDate,
                        settlementExceptions,
                        settlementPopulation,
                        requirePolityCurrency,
                    }),
                ),
            );
    }

    const fields = authoredFields(schema);
    /** The keys this type's own declaration is authored at inside a block. */
    const declared = inBlockKeys(schema);

    // Every declared system's block, each against its own vocabulary. A
    // block carries the shared keys any system's does — `system`, `type`,
    // `img`, `effects`, `flags`, `pack` — plus whatever that system declares:
    // the note type's own field names for the system those schemas describe,
    // and a second system's own registry for its block. Which systems arrive
    // here is the configuration's answer, not this module's; see
    // {@link systemBlocksFor}.
    for (const [blockName, spec] of Object.entries(systems ?? {})) {
        // Two embedded items denoting one entity. Per block, because
        // `items` is a block key and a second system's actor carries its own.
        // Before the `continue` below, because it is a statement about the
        // block's *shape* and holds whether or not this system declares a
        // vocabulary for the note's type.
        findings.push(
            ...checkEmbeddedShortcodes(
                note,
                blockName,
                index?.contentPackage ?? addressContext?.package,
            ),
        );
        findings.push(...checkSystemItemKeys(note, blockName));
        // A block is checked only where its system speaks about this type. A
        // type a system's registry does not name is a type it says nothing
        // about — SoHL's `mysticalability` is not an HM3 type at all — and
        // holding the block to an empty vocabulary would report every key in
        // it, which is the correct tree reported red.
        //
        // `fieldVocabulary` reaches types no registry declares, `being` above
        // all, so a spec carrying it always speaks. Only a spec whose *sole*
        // statement is `fields` can fall silent here.
        const own = spec?.fields;
        if (own && !own[type] && !spec?.fieldVocabulary && !spec?.known) continue;
        const accepted = new Set([
            ...UNIVERSAL_KEYS,
            ...(spec?.known ?? []),
            ...(spec?.fieldVocabulary ? declared : []),
            ...(own ? inBlockKeys(own[type]) : []),
        ]);
        // A field whose home is `data:`, written in the block instead. The
        // block does not read it, and it may share a name with a field the
        // block does read, so it is named here rather than left to the
        // unknown-key finding below.
        const misplaced = new Set(
            [...(spec?.fieldVocabulary ? fields : []), ...authoredFields(own?.[type] ?? [])]
                .filter((field) => field.name.startsWith("data."))
                .map((field) => field.name.slice("data.".length).split(".")[0]),
        );
        const block = systemBlock(fm, blockName);
        const reported = new Set();
        for (const key of Object.keys(block ?? {})) {
            if (blockName === "sohl" && type === "armorgear" && RETIRED_SOHL_ARMOR_KEYS.has(key))
                continue;
            const replacement = misplaced.has(key) ? `data.${key}` : null;
            if (!replacement) continue;
            reported.add(key);
            findings.push({
                file: note.file,
                ...positionOfFrontmatterPath(raw(), [blockName, key], { key: true }),
                severity: "error",
                ...ruleFields("frontmatter.data-misplaced"),
                message:
                    `\`${blockName}.${key}\` is a \`data:\` property of a ${type}; ` +
                    `write it at \`${replacement}\` — the block does not read it`,
            });
        }
        for (const key of unknownBlockKeys(fm, blockName, { known: accepted })) {
            if (reported.has(key)) continue;
            const guess = nearest(key, [...accepted, ...SYSTEM_BLOCK_KEYS]);
            findings.push({
                file: note.file,
                ...at(key),
                severity: "error",
                ...ruleFields("frontmatter.system-key"),
                message:
                    `"${key}" is not a property of a ${type}` +
                    (blockName === "sohl" ? "" : ` under \`${blockName}\``) +
                    `; it is discarded at compile with no warning` +
                    (guess ? `. Did you mean "${guess}"?` : ""),
            });
        }
    }

    for (const field of fields) {
        // Only top-level names are read here: a nested one (`impact.die`) is
        // reached through its parent, and reporting the parent twice — once as
        // itself and once as its child — helps nobody.
        const [head] = field.name.split(".");
        // Resolved exactly as the compiler resolves it: the system path
        // first, then the block, then the declared shared source. A lint that
        // read only one of the three would report a note's own field as missing
        // the moment it moved to another of them. A **shared** field needs
        // nothing extra here — the note's top level *is* the third step — so
        // `shared` says only where the field's home is, for the message below.
        const { value, from } = resolveFieldValue(field, fm, { block: "sohl" });
        const absent = from === "default" || value === undefined || value === null;
        // Where the field belongs, as a message names it: a shared field is not
        // under `sohl:`, so telling an author to write `sohl.img` would send
        // them to the wrong region. Nor is a field whose shared source is a
        // path into `data:` — `sohl.data.species` is a region that does not
        // exist, and the home of that field is the container it names.
        const label =
            field.shared || field.name.startsWith("data.") ?
                `\`${field.name}\``
            :   `\`sohl.${field.name}\``;

        if (field.validate) {
            try {
                field.validate(value, { fm, field, from, block: "sohl" });
            } catch (error) {
                findings.push({
                    file: note.file,
                    ...(error.keyPath ? positionOfFrontmatterPath(raw(), error.keyPath) : at(head)),
                    severity: "error",
                    rule: error.rule ?? "frontmatter.field-invalid",
                    message: error.message,
                });
                continue;
            }
        }

        if (
            field.required &&
            absent &&
            (!field.when || field.when(fm, { subType: fm.subType ?? fm.sohl?.subType }))
        ) {
            findings.push({
                file: note.file,
                ...at("type", type),
                severity: "error",
                ...ruleFields("frontmatter.field-required"),
                message: `a ${type} must declare ${label} — ${field.describe}`,
            });
            continue;
        }
        if (absent) continue;

        if (field.kind && !matchesKind(value, field.kind)) {
            findings.push({
                file: note.file,
                ...at(head),
                severity: "error",
                ...ruleFields("frontmatter.field-shape"),
                message:
                    `${label} should be ${field.shape ?? field.kind}, ` +
                    `but reads ${JSON.stringify(value)}`,
            });
            continue;
        }

        // A `code:` field's value is a Shortcode, not an Address: one segment,
        // persisted verbatim and resolved at runtime among the items embedded
        // on one actor, where packages do not exist. The charset is checked
        // first, because a value carrying the separator cannot mean what this
        // position asks for, whatever the field supplies as the type — and the
        // message says so, rather than reporting a lookup failure for a value
        // that was never going to resolve. Once it passes, the field's type and
        // the value form the `(type, shortcode)` pair the resolver takes; it
        // resolves in any reachable package, because the value comes from
        // every package the actor draws on. The crafting producer skill is
        // the exception: it is taken as written and is not checked against
        // any note, so gear can name a skill before the skill note exists.
        const codeType = field.code;
        if (codeType && typeof value === "string" && value) {
            if (!isAddressSegment(value)) {
                findings.push({
                    file: note.file,
                    ...at(head, value),
                    severity: "error",
                    ...ruleFields("frontmatter.field-shortcode"),
                    message:
                        `${label} must be a shortcode — the ${codeType}'s ` +
                        `\`shortcode\`, not an address — because this position ` +
                        `resolves it at runtime among one actor's embedded ` +
                        `items, where packages do not exist, but reads ` +
                        `${JSON.stringify(value)}`,
                });
            } else if (
                field.to !== "craftSkillCode" &&
                index &&
                !index.shortcodeHit(codeType, value)
            ) {
                findings.push({
                    file: note.file,
                    ...at(head, value),
                    severity: "warning",
                    ...ruleFields("frontmatter.field-shortcode-unresolved"),
                    message:
                        `${label} names ${codeType} ` +
                        `"${value}", and no note or fetched index declares it`,
                });
            }
        }
    }

    findings.push(...systemAddressFindings(note, { index, schemas, systems }));

    return findings;
}

/**
 * Check every note in a built index against its type's schema.
 *
 * @param {object} index - From `buildLinkIndex`.
 * @param {object} opts
 * @param {Record<string, readonly object[]>} opts.schemas - Type → declaration.
 * @param {string} [opts.currentDate="720.1"] - Setting-wide neutral date for age checks.
 * @param {Record<string, object>} [opts.vocabulary] - Type → the closed regions
 *   it declares; see {@link lintNote}.
 * @param {boolean} [opts.references=true] - Whether to check references.
 * @param {Readonly<Record<string, SystemBlockSpec>>} [opts.systems]
 *   The system blocks to check; see {@link lintNote} and
 *   {@link systemBlocksFor}.
 * @param {Iterable<string>} [opts.languages] - The configured language codes,
 *   which a note's `name` lists its forms under; see {@link lintNote}.
 * @param {readonly string[]} [opts.packs] - The declared pack names; see
 *   {@link lintNote}.
 * @param {(type: string) => {document: string|null, art: readonly string[]}|null} [opts.emittedArt]
 *   What art a type reaches its document through; see {@link lintNote}.
 * @param {readonly {rule:string,address:string,reason:string}[]} [opts.exceptions] Reasoned exceptions.
 * @param {import("./diagnostic-rules.mjs").ExceptionTracker | import("./exception-run.mjs").ExceptionStage} [opts.exceptionTracker] Shared run-scoped exception participant.
 * @param {{mode?: "ceiling"|"complete", urbanShare?: number}} [opts.settlementPopulation] Aggregate population policy.
 * @param {boolean} [opts.requirePolityCurrency] Whether a polity must state `data.currency`.
 * @returns {{findings: object[], notes: number, settlementExceptionNotes: number}} Findings and note counts.
 */
export function lintFrontmatter(
    index,
    {
        schemas,
        vocabulary,
        packs,
        emittedArt,
        references = true,
        systems,
        currentDate,
        languages,
        exceptions = [],
        exceptionTracker,
        settlementPopulation: authoredPopulation,
        requirePolityCurrency = false,
    },
) {
    const findings = [];
    const settlementPopulation = normalizeSettlementPopulation(authoredPopulation, fail);
    validateSettlementExceptions(exceptions, settlementPopulation);
    const rules = createPackageDiagnosticRuleRegistry();
    const participant =
        exceptionTracker ??
        (exceptions.length && index.contentPackage ?
            createExceptionTracker({
                rules,
                entries: exceptions,
                contentPackage: index.contentPackage,
            })
        :   undefined);
    if (
        participant &&
        ["supportsRule", "registerNotes", "suppress"].some(
            (method) => typeof participant[method] !== "function",
        )
    )
        throw new TypeError(
            "an exception participant requires supportsRule, registerNotes, and suppress methods",
        );
    const safeParticipant = participant && {
        registerNotes: (addresses) => participant.registerNotes(addresses),
        suppress: (finding) =>
            rules.waivable(finding.rule) &&
            participant.supportsRule(finding.rule) &&
            participant.suppress(finding),
    };
    const settlementTracker =
        safeParticipant &&
        settlementExceptionTracker([], index.contentPackage, {
            tracker: safeParticipant,
        });
    const tracker = settlementTracker && {
        ...settlementTracker,
        filter(note, findings) {
            if (note.address == null || !settlementNoteAddress(note, index.contentPackage))
                return findings;
            return settlementTracker.filter(note, findings);
        },
        get count() {
            return settlementTracker.count;
        },
    };
    const notes = [...index.notes].sort((a, b) =>
        a.file < b.file ? -1
        : a.file > b.file ? 1
        : 0,
    );
    tracker?.registerNotes(
        notes.flatMap((note) => {
            const address =
                note.address == null ? null : settlementNoteAddress(note, index.contentPackage);
            return address ? [address] : [];
        }),
    );
    for (const note of notes) {
        const noteFindings = lintNote(note, {
            schemas,
            vocabulary,
            currentDate,
            settlementExceptions: tracker,
            settlementPopulation,
            requirePolityCurrency,
            packs,
            emittedArt,
            languages,
            index: references ? index : undefined,
            addressContext: {
                package: index.contentPackage,
                system: "note",
                types: index.types,
            },
            ...(systems ? { systems } : {}),
        });
        const address =
            note.address == null ? null : settlementNoteAddress(note, index.contentPackage);
        for (const finding of noteFindings) {
            if (
                address &&
                finding.file === note.file &&
                finding.address === address &&
                typeof finding.rule === "string" &&
                !finding.rule.startsWith("settlement.") &&
                safeParticipant?.suppress({ rule: finding.rule, address })
            )
                continue;
            findings.push(finding);
        }
    }
    return { findings, notes: notes.length, settlementExceptionNotes: tracker?.count ?? 0 };
}
