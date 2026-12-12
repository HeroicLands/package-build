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

/**
 * Declared frontmatter fields — what a note may write, said out loud.
 *
 * **The declaration is the builder, not a description of one.** A builder used
 * to be an opaque function: the mapping from a note's `sohl:` frontmatter to
 * the emitted `system` block existed only inside its body, so nothing could
 * read it — not a documentation generator, not a validator, not a person.
 * The obvious repair, a table written *beside* the function, buys very
 * little: two statements of one rule drift, and nothing notices.
 *
 * So the table is the only statement. {@link buildFromFields} turns a field
 * list into the builder, which means a field that is not declared is not
 * emitted, and a field whose declaration changes changes the output. There is
 * no second place for the truth to live.
 *
 * **A field carries its coercion, not just its name.** `weight` is not merely
 * "a number" — it is *this* reading of a raw YAML value, with *this* default
 * when absent. Pairing the two ({@link NUMBER} and friends are `{shape, read}`
 * pairs, spread into a field) means the documented shape and the executed
 * coercion cannot disagree either: they are one object.
 *
 * **Not everything in a `system` block is authored.** Constants (`quantity: 1`)
 * and derived values (a projectile's `numDice`, which follows from its die)
 * are declared with a `value` instead of a frontmatter `name`, so the emitted
 * block stays complete while the author-facing reference — anything built on
 * {@link authoredFields} — lists only what an author can actually write.
 *
 * Plain ESM, no configuration, no filesystem — a leaf, importable by anything.
 *
 * @module
 */

import { resolveFieldValue, setPath } from "./system-block.mjs";

export { setPath };

/**
 * The canonical resolution passed to a field's validation and read callbacks.
 * @typedef {object} FieldReadContext
 * @property {object} fm - The note's frontmatter.
 * @property {FieldSpec} field - The field declaration.
 * @property {string} block - The selected system block.
 * @property {import("./system-block.mjs").FieldSource} from - The resolved source.
 */

/**
 * @typedef {object} FieldSpec
 * @property {string} to - Dotted path in the emitted `system` block — and,
 *   the path a note authors the field at directly:
 *   `<system>.system.<to>`.
 * @property {boolean} [authorOnly] - Authoring metadata validated and
 *   documented by this declaration, without an emitted system field; `to` is empty.
 * @property {string} [name] - The **shared, top-level property this field draws
 *   from** when the note authors no value at `<system>.system.<to>`. Dotted for
 *   a path into a shared container (`data.portrait`), which is now the ordinary
 *   case: `data:` puts every type-specific fact under one.
 *
 *   Read as "frontmatter key under `sohl:`", that meaning is the
 *   degenerate case where the shared source and the system destination happen
 *   to share a name. They constantly do not — one shared `data.portrait` feeds
 *   `sohl.system.portrait` *and* `hm3.system.bioImage` — so the source is
 *   declared rather than matched by spelling. A name that is not a path into
 *   `data:` is also read inside the system block, second.
 *
 *   Absent means the value is not authored at all — see `value`.
 * @property {string} [topLevelMeans] - **Why the note's top-level key of this
 *   name is not this field's source** — declared wherever that key's spelling
 *   means something else at the note level, or the closed top-level
 *   vocabulary refuses it outright, and stating either removes the shared
 *   top-level position from this field's resolution order.
 *
 *   A field's `name` doubles as its identity and as the shared property it
 *   draws from, which is right wherever the two levels state the same quantity
 *   — `data.weight` is the weight, whoever reads it. It is wrong wherever a
 *   spelling collides across the two vocabularies, or names a key the closed
 *   top-level vocabulary does not admit at all. An `affiliation` item's
 *   `system.title` is the style of address an office carries; a note's
 *   top-level `title` is refused outright. Nothing relates them, and before
 *   this key one silently fed the other, stringifying an authored `title:
 *   null` into fifteen documents.
 *
 *   **The value is the reason**, not a flag with a comment beside it. A boolean
 *   would record the decision and lose the case for it, and the next person
 *   adding a field needs to know the question exists — this package's own rule
 *   that the declaration *is* the statement, never a description of one. The
 *   author-facing reference renders it, so an author reading the field table
 *   learns that the top-level key will not fill this field, and why.
 *
 *   The exempted field is still authorable, at both of the positions that
 *   describe the *document* rather than the note: `<system>.system.<to>` and
 *   the in-block `<system>.<name>`. Absent means the ordinary case —
 *   the top level is read, as the third step.
 *
 *   **It is read from the other side too**, because the statement is symmetric:
 *   if the two positions hold unrelated quantities then the *in-block* position
 *   is not the note-level field either, so a check about the note-level field
 *   reads past it. `engine/frontmatter-lint.mjs` resolves that through
 *   `collidingBlockKeys`. Reading it for the emitted field alone is
 *   how an affiliation's office style came to answer for its page heading.
 * @property {string} [shape] - Human-readable shape, for documentation. Comes
 *   paired with `read` from one of the coercion constants below.
 * @property {(raw: any, ctx: FieldReadContext) => void} [validate] -
 *   Pure validation of the resolved raw value, including defaults and explicit
 *   nulls, before coercion. Return normally to accept it; throw an Error to
 *   reject it. An error's optional `keyPath` names the authored YAML path for
 *   a located finding. Compilation and frontmatter lint both call this
 *   callback; neither mutates the value. Constant `value` fields skip it.
 * @property {"craft"} [validatesDataContainer] - Declares that this field's
 *   validator checks the complete shape and keys of `data.craft`, with member
 *   values checked by the schema's field validators using resolved precedence.
 *   The generic data check delegates `data.craft` only when declared here.
 * @property {(raw: any, ctx: FieldReadContext) => any} [read] -
 *   How the validated raw value becomes the emitted one. Identity if absent.
 *   Receives the same resolution context as `validate`; neither callback
 *   needs to resolve the source again. Lint validates without calling `read`.
 * @property {any} [default] - Emitted when the note does not carry the field.
 * @property {boolean} [required] - Whether a note must carry it. A required
 *   field's `read` is expected to throw when it is missing.
 * @property {boolean} [shared] - Whether the field is authored at the note's
 *   **top level** rather than inside a system block, because what it states is
 *   not system-specific — a map's background art is the same art whichever
 *   system reads the note. It changes no reader: the top level is already the
 *   third step of {@link module:engine/system-block.resolveFieldValue}'s order,
 *   so the value resolves whichever region carries it. What it tells the
 *   author-facing surfaces is which of the two is the field's *home*, so a
 *   message about it names `img` rather than sending an author to `sohl.img`.
 * @property {"string"|"number"|"boolean"|"list"|"map"} [kind] - The value's
 *   shape, for the frontmatter linter. Distinct from `shape`, which is
 *   prose for a reader, and from `read`, which is what the compiler does: a
 *   field may declare `kind` without changing a byte of what it emits, and
 *   several do — `weight` is coerced leniently but is still a number, and
 *   `weight: heavy` is an authoring mistake worth reporting where it was made.
 *   Absent means the lint makes no claim about the value.
 * @property {string} [code] - The content type a value names by **Shortcode**,
 *   for the linter's dead-reference check. The authored value is one segment —
 *   held to {@link module:engine/address-charset.ADDRESS_SEGMENT_PATTERN} —
 *   persisted verbatim into the emitted field and resolved at runtime among
 *   the items embedded on one actor, where packages do not exist; the linter
 *   still forms the `type-shortcode` pair to check it against the index. Only
 *   for references to a **note**: `bodyLocationCode` names a part inside a
 *   being's own body structure, not a note, so it declares none. Distinct
 *   from a `DataFieldSpec`'s `ref` ({@link module:engine/note-vocabulary}),
 *   which names an **Address** instead.
 * @property {import("./address-fields.mjs").AddressPosition} [address] - The
 *   authored value is an Address. The emitted value is its Shortcode, or the
 *   exact published Item UUID when `emit: "uuid"` is declared. The
 *   statement carries the default type an omitted `<type>` segment takes, the
 *   set of types the position accepts — two separate things, which coincide at
 *   most positions — and where the Addresses sit: the value itself, every
 *   element of a list, or every key of a map.
 *   {@link module:engine/address-fields.reduceAddressFields} performs the
 *   reduction once the block is assembled, so a value authored at the
 *   destination is reduced along with one this field read. Distinct from `code`,
 *   which is a Shortcode at both ends and resolves nothing.
 * @property {boolean} [secretReference] - Read the actual Address from a secret government or seat at native reduction.
 * @property {any|((fm: object) => any)} [value] - For a field with no `name`:
 *   the constant, or a function deriving it from the frontmatter.
 * @property {(fm: object, out: object) => boolean} [when] - Emit this field
 *   only when the note and fields already built meet the condition. The path
 *   remains declared for schema checks and authoring validation.
 * @property {boolean} [omitWhenAbsent] - **The key is left out entirely when
 *   the note does not carry the field**, rather than written from a
 *   declared default.
 *
 *   Every other field answers absence with a value: an unauthored `weight` is
 *   `0`, an unauthored `seat` is `null`. That is right wherever the type has an
 *   opinion about the empty case. It is wrong wherever the **DataModel** is the
 *   one holding the answer — an affliction's `onsetDurationFormula` has no
 *   compile-time value, and writing `null` over it does not merely fail to
 *   help: it makes "the author said none" and "the author said nothing"
 *   indistinguishable to every reader downstream, and it overwrites an
 *   `initial` the system chose on purpose.
 *
 *   It is the other conditional row of the same table
 *   {@link FieldSpec.runtimeOnly} completes, and the two differ only in what
 *   they do about an *authored* value:
 *
 *   | declaration      | authored | absent |
 *   | --- | --- | --- |
 *   | ordinary         | emitted  | default written |
 *   | `omitWhenAbsent` | emitted  | key omitted |
 *   | `runtimeOnly`    | refused  | key omitted |
 *
 *   **A field declaring it must declare no `default`**, and the two are
 *   contradictory rather than merely redundant — a default is a value for the
 *   absent case, which is the case this says has none. Nor may it be combined
 *   with `required` (which fails the build on absence, so nothing is ever
 *   omitted) or with `runtimeOnly` (which is never emitted at all). The shipped
 *   declarations are checked for all three in `tests/item-fields.test.ts`.
 *
 *   Unlike `runtimeOnly` this is a flag rather than a reason, because there is
 *   only ever one reason and no message prints it: the DataModel's `initial`
 *   stands. What an author needs to know is *that* the field has no default,
 *   which the generated reference states in the field's own row.
 * @property {string} [runtimeOnly] - **What the field holds once play has
 *   started** — declared on a field the *document* writes for itself, which no
 *   note may author.
 *
 *   A schema declares plenty of fields a compiled document has no business
 *   carrying: an affliction's `onsetDate` is the world time its onset fired
 *   at, crystallized when the phase runs. World time does not exist while
 *   content is compiled, so there is no authoring-time value — and `0` is
 *   itself a valid world time, which is why such a field is nullable rather
 *   than sentineled and why a default cannot stand in for one.
 *
 *   Nothing else stops a note writing one. The three checks that might have
 *   each declined for its own correct reason —
 *   {@link module:engine/system-block.unknownBlockKeys} reads the block's top
 *   level and never descends into `system:`;
 *   {@link module:engine/system-block.mergeSystemData} passes through every
 *   authored path no declared field claims; and the schema check's fatal
 *   direction is *undeclared*, which a field the schema really does declare
 *   satisfies. What was missing was a rule saying "declared by the system,
 *   but never authorable", and this is it.
 *
 *   Declaring it does two things, which are the two directions of one fact:
 *
 *   | declaration | authored | absent |
 *   | --- | --- | --- |
 *   | ordinary | emitted | default written |
 *   | runtime-only | **refused** | key omitted |
 *
 *   The refusal is {@link module:engine/runtime-only-fields.assertNoRuntimeOnlyFields}'s;
 *   the omission is {@link buildFromFields}'s. A runtime-only entry declares a
 *   `to` and **no `name`**, so it stays out of {@link authoredFields} and every
 *   author-facing surface built on it, while still giving `mergeSystemData` a
 *   claimed path and the refusal something to name.
 *
 *   **The value is the reason**, as {@link FieldSpec.topLevelMeans}'s is: a
 *   boolean would record the decision and lose the case for it, and the reason
 *   is what the refusal's message and the generated reference both print. It
 *   completes the sentence "it holds …".
 * @property {boolean} [kbcat] - **The field's value is the note's
 *   knowledgebase category.** A note of the type that authors a non-blank
 *   string the field's `validate` accepts, at any position the builder reads
 *   it from, carries it as `data.category` in the content index and on its
 *   published page, so a list grouped by `data.category` groups by this field without
 *   the note stating the category twice. A category the note authors itself is
 *   left as written; whether the two must agree is the field's own `validate`.
 *   At most one field of a type declares it; the configuration refuses a
 *   second.
 *   {@link module:engine/derived-kbcat.applyDerivedKbcat} applies it.
 * @property {string} describe - One line, for the author-facing reference.
 */

/* --------------------------------------------------------------------- */
/*  Coercions — a shape and its reading, as one object                    */
/* --------------------------------------------------------------------- */

/** Whatever the author wrote, unconverted. */
export const AS_AUTHORED = Object.freeze({ shape: "as authored" });

/** Coerced with `String()`. */
export const STRING = Object.freeze({
    shape: "string",
    kind: "string",
    read: (raw) => String(raw),
});

/** Coerced with `Number()`, with a non-numeric or absent value reading `0`. */
export const NUMBER = Object.freeze({
    shape: "number",
    kind: "number",
    read: (raw) => Number(raw) || 0,
});

/** Coerced with `Boolean()`. */
export const BOOLEAN = Object.freeze({
    shape: "boolean",
    kind: "boolean",
    read: (raw) => Boolean(raw),
});

/**
 * A number whose *absence* is meaningful: unset or blank ships `null`, and any
 * other value goes through `Number()` unguarded (so a non-numeric one is
 * `NaN`, not a silent `0` — an authoring mistake worth seeing).
 */
export const NULLABLE_NUMBER = Object.freeze({
    shape: "number or unset",
    kind: "number",
    read: (raw) => (raw == null || raw === "" ? null : Number(raw)),
});

/**
 * A number whose absence is meaningful, but whose *value* is guarded: unset
 * ships `null`, anything else reads as a number defaulting to `0`.
 */
export const NULLABLE_COUNT = Object.freeze({
    shape: "number or unset",
    kind: "number",
    read: (raw) => (raw == null ? null : Number(raw) || 0),
});

/** Anything falsy — including a cleared `""` — ships `null`. */
export const BLANK_IS_NULL = Object.freeze({
    shape: "as authored, blank is unset",
    read: (raw) => raw || null,
});

/** Anything falsy — including a cleared `""` — falls back to the default. */
export const BLANK_IS_DEFAULT = Object.freeze({
    shape: "as authored, blank is the default",
    read: (raw, { field }) => raw || field.default,
});

/* --------------------------------------------------------------------- */
/*  Applying a declaration                                                */
/* --------------------------------------------------------------------- */

/**
 * Read one declared field out of a note's frontmatter.
 *
 * The *position* is resolved by {@link resolveFieldValue} — `<system>.system`
 * first, then the in-block key, then the declared shared source, then the
 * default. The **coercion** is applied here, once, wherever the value
 * came from: a field's `read` is a statement about the field, not about where
 * an author happened to write it, so `weight: "7"` reads as `7` at every one of
 * those positions.
 *
 * @param {FieldSpec} field - The declaration.
 * @param {object} fm - The note's frontmatter.
 * @param {object} [options] - Options.
 * @param {string} [options.block="sohl"] - Which system's block to resolve
 *   against. The default is the one block every existing tree authors; a
 *   second system passes its own.
 * @returns {any} The value to emit.
 */
export function readField(field, fm, options = {}) {
    return readFieldEntry(field, fm, options).value;
}

/**
 * The same read, reporting **where the value came from** as well.
 *
 * {@link readField} answers "what does this field hold", which is what almost
 * every caller wants. A builder has one further question — *should the key be
 * written at all* — and it cannot be answered from the value: `null` from a
 * note and `null` from a declared default are the same value and opposite
 * facts.
 *
 * So the position rides back beside the value, resolved **once**. The
 * alternative is a builder that calls {@link resolveFieldValue} for the source
 * and {@link readField} for the value, which resolves the position twice and
 * states in two places the rule that a field is authored in exactly one.
 *
 * @param {FieldSpec} field - The declaration.
 * @param {object} fm - The note's frontmatter.
 * @param {object} [options] - Options, as {@link readField} takes them.
 * @param {string} [options.block="sohl"] - Which system's block to resolve
 *   against.
 * @returns {{value: any, from: import("./system-block.mjs").FieldSource}} The
 *   value to emit, and the position it was read from.
 */
export function readFieldEntry(field, fm, { block = "sohl" } = {}) {
    const { value, from } = resolveFieldValue(field, fm, { block });
    if (from === "value") return { value, from };
    const context = { fm, field, from, block };
    field.validate?.(value, context);
    return { value: field.read ? field.read(value, context) : value, from };
}

/**
 * Whether a note supplied a value for a field, as opposed to a default doing it.
 *
 * The question {@link FieldSpec.omitWhenAbsent} turns on, asked of the
 * *position* rather than of the value — which cannot answer it, since a
 * declared `default: null` and an authored `null` are indistinguishable once
 * the value is in hand.
 *
 * `undefined` counts as absent whatever position reported it, because writing
 * the key then emits a value `JSON.stringify` drops — the key present in the
 * object and absent from the pack, which is the sort of disagreement this
 * package exists to remove. It arrives from one place: the in-block step
 * answers `value ?? field.default` for a key authored as `null`, so a field
 * declaring no default resolves through "authored" to nothing at all. A field
 * that also declares a `read` never reaches this, since its coercion has by
 * then turned the `undefined` into whatever it makes of an absent value —
 * ordinarily `null`, which is a value the note asked for and is emitted.
 *
 * @param {import("./system-block.mjs").FieldSource} from - Where
 *   {@link resolveFieldValue} said the value came from.
 * @param {any} value - The value it gave back.
 * @returns {boolean} True when the note wrote one.
 */
export function isAuthored(from, value) {
    return from !== "default" && value !== undefined;
}

/**
 * Turn a field declaration into the builder it declares.
 *
 * @param {readonly FieldSpec[]} fields - The declaration, in emission order.
 * @param {object} [options] - Options.
 * @param {string} [options.block="sohl"] - Which system's block the builder
 *   reads. One declaration compiles against any block, which is what lets two
 *   systems declare the same shared source and different destinations.
 * @returns {(fm: object) => object} A `system`-block builder.
 */
export function buildFromFields(fields, { block = "sohl" } = {}) {
    return function buildDeclaredSystem(fm) {
        const out = {};
        for (const field of fields) {
            if (field.when && !field.when(fm, out)) continue;
            // A runtime-only field is not this builder's to write. It is
            // declared so that the path is *claimed* — so the verbatim
            // passthrough leaves it alone and the refusal has a name — not so
            // that a compile-time answer is invented for a question only play
            // can answer. Omitting the key is what leaves the DataModel's own
            // `initial` standing; writing the `undefined` a source-less
            // declaration resolves to would put the key in the document.
            if (field.runtimeOnly) continue;
            if (field.authorOnly) {
                readFieldEntry(field, fm, { block });
                continue;
            }
            const { value, from } = readFieldEntry(field, fm, { block });
            // The other conditional row: a field whose *absence* is meaningful.
            // Writing a declared default would answer a question the
            // note did not ask — "this affliction's onset takes `null` days" —
            // and would make the field's unset state indistinguishable from an
            // authored one for every reader downstream. Omitting the key leaves
            // the DataModel's own `initial` to say it instead, which is the one
            // place the answer actually lives.
            if (field.omitWhenAbsent && !isAuthored(from, value)) continue;
            setPath(out, field.to, value);
        }
        return out;
    };
}

/**
 * The fields of a declaration an author actually writes.
 *
 * Constants and derived values are part of the emitted document but not part of
 * the vocabulary, so every author-facing surface — the reference generator, a
 * frontmatter linter, an unknown-key check — wants this list rather than the
 * whole declaration.
 *
 * @param {readonly FieldSpec[]} fields - The declaration.
 * @returns {FieldSpec[]} Only the fields with a frontmatter `name`.
 */
export function authoredFields(fields) {
    return fields.filter((field) => field.name !== undefined);
}

/**
 * The fields of a declaration a note may **never** write.
 *
 * The complement of {@link authoredFields} in the direction that matters: those
 * are the fields an author may write, these are the ones authoring is an error.
 * Everything else in a declaration — a constant, a derived value — is
 * simply not authored, which is a statement about the *builder* rather than
 * about the author, and says nothing about what happens if a note writes the
 * path anyway.
 *
 * @param {readonly FieldSpec[]} fields - The declaration.
 * @returns {FieldSpec[]} Only the fields declaring `runtimeOnly`.
 */
export function runtimeOnlyFields(fields) {
    return (fields ?? []).filter((field) => Boolean(field?.runtimeOnly));
}
