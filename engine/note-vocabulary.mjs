/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The **closed vocabularies** of a note's frontmatter: the top-level keys, the
 * `data:` container, and the `subType` each note type declares.
 *
 * A note's frontmatter has three regions and every one of them is closed. The
 * **top level** describes the note as a published artefact and is a fixed list
 * — {@link NOTE_TOP_LEVEL_FIELDS} — so a key it does not name is a finding at
 * its own line rather than a value copied into the generated page. The
 * **system blocks** describe the subject as one system's documents, and are
 * checked against the published schema. Between them sits `data:` — the
 * type-specific facts about the subject itself, system-agnostic.
 *
 * Closed is the whole point, and the failure it answers is a misspelling. A
 * region that passes an unrecognised key through cannot tell `wieght` from a
 * weapon that weighs nothing: the note says one thing, the build does another,
 * and nothing says so. Under a closed vocabulary the same misspelling is an
 * error naming the note and the key it was probably meant to be.
 *
 * **`subType` is a top-level key with a per-type vocabulary**, which is why it
 * is declared twice over: once in {@link NOTE_TOP_LEVEL_FIELDS} as a key the
 * region accepts, and once per type below as the closed set of values that type
 * takes. It is not a `data:` key — a note's `(type, subType)` is what each
 * system's map reads to derive a document type, so it describes the note rather
 * than the subject — but its values are enumerated in the same `### type:`
 * section of the specification that enumerates the `data:` keys, and keeping
 * the two together means one entry per type rather than two registries free to
 * disagree about which types exist.
 *
 * **This is note-format knowledge, so it lives in `engine/`.** `data:` holds
 * what is true of the *thing* — a weapon's weight, an affliction's
 * transmission — and is true of it whichever system is reading. What each
 * system makes of that value is declared elsewhere, in that system's own half.
 *
 * **The type names here are the specification's**: `armor`, `projectile`
 * and `concoction` name the thing the note is about, not a SoHL document
 * subtype in a `…gear` spelling. `weapon` is the one
 * the specification and this registry still spell differently: both systems
 * call that document a `weapongear`, so the name says nothing system-specific
 * and the table has no row for it.
 *
 * **A type name and a subType value are held to the address charset**, so
 * both match `ADDRESS_SEGMENT_PATTERN` — the charset `engine/address-charset.mjs`
 * states and the shortcode is already held to. For a type that is literal: it is a
 * segment of every address — the first of the short form an author writes
 * (`type-shortcode`), the third of the canonical
 * `package-system-type-shortcode` — the hyphen is the separator between
 * segments and can therefore never occur inside one, and a hyphenated name
 * would be read back as two segments and resolve to nothing, reporting nothing
 * about why.
 *
 * A subType reaches no address of its own. It keeps the charset rule regardless,
 * and the reason is not inertia: a subType is a vocabulary term the whole toolchain
 * keys on, it is one closed set away from being an address again, and a charset
 * that held for a type, a shortcode and a package but not for a subType would
 * be a rule nobody could state in one sentence. The registry below is checked
 * against it as this module loads, so a declaration that breaks it cannot be
 * imported, let alone shipped.
 *
 * @module
 */

import { VEHICLE_LOOK_VOCABULARY } from "./vehicle-appearance-terms.mjs";
import { checkVehicleAppearance, checkVehicleAppearanceProfile } from "./vehicle-appearance.mjs";
import { MOVEMENT_PROFILE_FIELD } from "./movement-profile-terms.mjs";
import { checkMovementProfiles } from "./movement-profiles.mjs";
import { checkCohortData } from "./cohort-data.mjs";
import { COHORT_FIELDS } from "./cohort-vocabulary.mjs";
import { VEHICLE_FIELDS } from "./vehicle-terms.mjs";
import { checkVehiclePortrait } from "./vehicle-prompt.mjs";
import { checkVehicleData } from "./vehicle-data.mjs";
import { checkSeeAlso } from "./see-also.mjs";
import { checkOccupationChoice } from "./occupation-choice.mjs";
// The one charset, read rather than restated. A second spelling of the pattern
// is how a disagreement between the three arises.
import { ART_SLOTS } from "./art-slots.mjs";
import { ADDRESS_SEGMENT_PATTERN, isAddressSegment } from "./address-charset.mjs";
// The system registry, so the top-level block keys below are the systems this
// toolchain recognises rather than a second list of them.
import { SYSTEM_IDS } from "./systems.mjs";
import { packForType } from "./ids.mjs";
// What a place is next to and reachable from — the two relation lists and
// the checks that hold them to their closed sets and to each other.
import { checkBorders, checkRoutes } from "./place-relations.mjs";
import { FEATURES_FIELD } from "./place-feature-terms.mjs";
import { checkFeatures } from "./place-features.mjs";
import { placeCoordinateCheck } from "./geo-coordinates.mjs";
import { BORDER_FIELDS, ROUTE_FIELDS } from "./place-relation-terms.mjs";
import { CALENDAR_FIELDS, INVARIANT_FIELDS } from "./calendar-terms.mjs";
import { checkCalendarNote, checkWorldFacts } from "./calendar-notes.mjs";
// Whether a being's authored `age` disagrees with what `born` and the
// configured current date compute — the closed `data:` container's own
// question, asked the way `checkPlace` and `checkCalendarNote` are.
import { checkBeingAge } from "./being-age.mjs";
import { checkSocialTies } from "./social-ties.mjs";
import { checkSecretMentions } from "./secret-mentions.mjs";
import { checkStandings } from "./standings.mjs";
import {
    OFFICE_FIELDS,
    RUNG_FIELDS,
    STANDING_BODY_TYPES,
    STANDING_FIELDS,
} from "./standing-terms.mjs";
import { checkDatedOffices } from "./office-holders.mjs";
import { checkUniqueItem } from "./unique-items.mjs";
import { checkPlaceKind } from "./place-kinds.mjs";
import { checkUnits, checkYield } from "./measures.mjs";
import { UNIT_FIELDS, YIELD_FIELDS } from "./measure-fields.mjs";
import { checkAffiliationRankFloor, checkRankLadder } from "./rank-ladder.mjs";
import { COIN_FIELDS, POLITY_CURRENCY_FIELDS } from "./currency-terms.mjs";
import {
    checkCurrencyCoins,
    checkPolityCurrency,
    checkPolityCurrencyRequired,
} from "./currencies.mjs";
import { checkCalendarChoice } from "./calendar-choice.mjs";
import { checkNoteEvents } from "./note-events.mjs";
// The closed set of standings one body holds toward another, read from the one
// list the compiled Item is held to, so the lint and the compile cannot differ.
import { AFFILIATION_STANDINGS } from "../sohl/affiliation-standings.mjs";
import { EVENT_ENTRY } from "./note-event-terms.mjs";
import { GEAR_NOTE_TYPES, itemsField, ITEM_NOTE_FIELDS } from "./item-terms.mjs";
import { checkScenarioIds } from "./scenario-ids.mjs";
import { MAX_NESTING } from "./adventure-limits.mjs";
import { checkOccupations, checkChargen } from "./chargen.mjs";
import { checkItems, checkCultureItems, checkItemNote } from "./item-entries.mjs";
import { SECRET_REFERENCE_FIELDS } from "./secret-reference-terms.mjs";
import { GM_TAG, SPOILER } from "./spoiler-aliases.mjs";
import { cultureField } from "./culture-terms.mjs";
import {
    checkCultureChoice,
    checkCultureSubType,
    checkScenarioCultures,
} from "./culture-choice.mjs";
import {
    POST_AUTHOR_FIELD,
    POST_DATE_FIELD,
    POST_SUBTYPE,
    checkPostFields,
} from "./post-fields.mjs";
import { checkCultureParents } from "./culture-parents.mjs";
import {
    checkAppearanceProfile,
    optionalProfileKeys,
    profileLookKeys,
    requiredHeightGenders,
} from "./appearance-profile.mjs";
import { checkExtraFeatures } from "./appearance-features.mjs";
import { checkPortraitPrompt, checkPortraitSettings } from "./portrait-prompt.mjs";
import { LITERATURE_FIELDS, checkLiteratureNote } from "./literature-notes.mjs";
import { ENGLISH_NAME_FIELD } from "./english-names.mjs";
import {
    AFFIX_FIELDS,
    GLOSSARY_ENTRY_FIELDS,
    WORD_FIELDS,
    WORD_FIELD_FIELDS,
} from "./word-terms.mjs";
import { WORD_CLASS_MODIFIERS } from "./word-classes.mjs";
import {
    checkLanguageAbbreviation,
    checkLanguageFamily,
    checkLanguageWords,
} from "./language-words.mjs";
import { checkGlossary } from "./glossary-entries.mjs";
import { GUIDE_SOUND_FIELDS, LANGUAGE_DATA_FIELDS } from "./language-terms.mjs";
import { ENCODING_NOTE_FIELDS } from "./encoding-terms.mjs";
import { checkEncodingScript } from "./encoding-script-check.mjs";
import { checkGuideSounds, checkLanguageData } from "./language-data.mjs";
import { checkAffiliationReach } from "./culture-reach.mjs";
import { checkLanguageNames, requiredGivenGenders } from "./language-names.mjs";
import { SOCIAL_TIES, SOCIAL_TIE_TARGET_TYPES } from "./social-tie-terms.mjs";
import { parseNoteDate } from "./note-dates.mjs";
import { reckoningContext } from "./reckoning-markers.mjs";
import { checkGovernment } from "./holdings.mjs";
import {
    checkBeingMeasurement,
    parseBeingHeight,
    parseBeingWeight,
} from "./being-measurements.mjs";
import { checkCitedPopulations, checkPopulation } from "./populations.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { checkSettlementTables } from "./settlement-tables.mjs";
import { checkMarket } from "./market-class.mjs";
import {
    SETTLEMENTS_FIELD,
    SETTLEMENT_MODE_FIELD,
    POLITY_DESIGNATION_FIELD,
    SETTLEMENT_ROW_FIELDS,
    SETTLEMENT_TYPES,
    populationField,
} from "./settlement-terms.mjs";
import { SITES_FIELD, SITE_TYPES, SITE_CONDITIONS } from "./site-terms.mjs";
import { checkSiteTables } from "./site-tables.mjs";
import { checkConceptList, checkConceptListCore, checkCoreFlag } from "./core-vocabulary.mjs";
import { METRE_KINDS, checkMetresField } from "./metre-declaration.mjs";
import { checkLanguageEmphasis, checkScriptField } from "./script-emphasis.mjs";
import {
    EMPHASIS_CONVENTIONS,
    LANGUAGE_EMPHASES,
    SCRIPT_DIRECTIONS,
} from "./script-emphasis-terms.mjs";

/**
 * One `data:` key a note type may carry.
 *
 * A deliberate subset of {@link import("./field-spec.mjs").FieldSpec}: no `to`,
 * because nothing here builds anything yet. Reading `data.*` through into a
 * document's `system` block is the passthrough slice, and claiming an
 * emitted path this does not produce would be a lie in the one place a reader
 * would trust it.
 *
 * @typedef {object} DataFieldSpec
 * @property {boolean} [noteOnly] - The address names a note rather than a native document.
 * @property {string} name - The key under `data:`, dotted for a nested one
 *   (`charges.value`).
 * @property {"string"|"number"|"boolean"|"list"|"map"|"scalar-or-map"|"address"|"address-or-string"|"shortcode"} [kind] -
 *   The value's shape, for the lint. Absent means no claim is made about the
 *   value — which is the honest answer wherever the specification's stated
 *   shape and the shape notes are authored in today disagree.
 * @property {"address"|"shortcode"} [entryKind] - Type of each list or pack-map value.
 * @property {boolean} [assetSystem] - An Address of an asset type, such as
 *   `image-sketch`, takes the `none` system assets live in.
 * @property {boolean} [roleLinks] - Each list entry is a bare Address or a
 *   `{ref, text, role}` map, whose `ref` is read as the bare entry is.
 * @property {"address"|"shortcode"} [keyKind] - Type of each map key.
 * @property {boolean} [secretReference] - The Address also accepts a closed `{ref, secret: true}` map.
 * @property {boolean} [standings] - The map's entries are standings held in the
 *   body each is keyed by, so a row names the two together — see
 *   {@link module:engine/standings}.
 * @property {boolean} [roster] - The map names posts, each with a description,
 *   so each takes a row labelled and anchored by the post's own name.
 * @property {"subType"} [keySelector] - An alternative `subType:<skill-subtype>` key.
 * @property {readonly string[]} [accepts] - Allowed Address types, separate from `ref`.
 *   On an `address-or-string` field they are also the types a written string is
 *   looked up as: a string naming a note of one of them shows that note's name as a
 *   link, and any other string shows as written.
 * @property {string} [declines] - The literal value that declines the art this
 *   Address field names. It is not an Address, is never resolved, and is not
 *   reported as unresolved.
 * @property {readonly ("prose"|"event"|"entry")[]} [anchors] - The anchor kinds an
 *   Address here may name with `#<anchor>`. Absent, an anchor is refused.
 * @property {boolean} [single] - The Address names exactly one event: an
 *   anchor of kind `event`, or a note holding one event and no more.
 * @property {string} [nullText] - Infobox text for an explicitly authored null with a declared meaning.
 * @property {string} [shape] - Human-readable shape, for a finding and for
 *   documentation.
 * @property {string} [entryShape] - For a `scalar-or-map` field, what one
 *   entry of the map is. A finding names the entry at fault rather than
 *   quoting the whole map back, so the string an author has to correct is the
 *   one the message holds.
 * @property {string} [ref] - The Address's default type, an art slot declares
 *   one — `icon` for `icon` and `tokenIcon`, `image` for `banner` — so `icon: anvil` names `icon-anvil` while a value carrying the
 *   separator states its own address. Distinct from a `FieldSpec`'s `code`
 *   ({@link module:engine/field-spec}), which names a **Shortcode** instead.
 * @property {string} [sceneProperty] - On a map, the exported Scene property an
 *   Address field's resolved path is written into, as a `data.fixup` path. The
 *   Scene compile applies the field as one more fixup — see
 *   {@link module:engine/exported-scene}.
 * @property {"pack"} [keys] - For a `scalar-or-map` field, what its keys name.
 *   `"pack"` means each is a pack this package declares, so a key naming none
 *   is a finding of its own: it addresses a hierarchy nothing will ever read.
 * @property {(note: object, opts: {index?: object, addressContext?: object}) => object[]} [check] - A
 *   check of the value beyond its shape, run by the frontmatter lint with the
 *   link index once the container has been checked. The lint stays
 *   vocabulary-agnostic this way: the rule lives beside the field that needs
 *   it, and the linter calls whatever it is handed. A place's `borders` and
 *   `routes` carry one, because what they state is checked against the note
 *   at the other end.
 * @property {readonly import("./data-keys.mjs").InnerKeySpec[]} [fields] - The
 *   keys of a value that is a map, closed to them — see
 *   {@link module:engine/data-keys}.
 * @property {object} [entries] - What one entry of a list value is, where the
 *   entries are not Addresses (`entryKind` says that).
 * @property {object} [values] - What the value under each key of a keyed map
 *   is, where the keys are data rather than declared names.
 * @property {readonly string[]} [allowed] - The closed set a present string
 *   value is one of; any other word is a finding at the value.
 * @property {string} describe - One line, for the author-facing reference.
 */

/**
 * What one note type declares.
 *
 * `subTypes` is three-valued, and the difference matters:
 *
 * - **omitted** — the type has no `subType` at all, and a note carrying one is
 *   a finding. A `weapon` is the deliberate case: SoHL distinguishes a
 *   weapon's uses by strike mode rather than by kind.
 * - **`null`** — the type has a `subType` whose values the specification does
 *   not yet enumerate. Presence is permitted and the value is unchecked.
 * - **a list** — the closed set of values, and anything else is a finding.
 *
 * `stubbable` says whether an empty body suppresses this type's page. Every
 * type declares it, so adding one means answering the question rather than
 * inheriting a default nobody chose — and a guard derives the check from this
 * registry's own key list, so an omission is a red test.
 *
 * Two types answer **false**, and both are structural: a `folder` note's page
 * is a generated section index and a `homepage`'s is the site's front door, so
 * an empty body on one of them keeps its address and resolves as `full`.
 * This is classification only: author validation requires a body for every type.
 *
 * @typedef {object} TypeVocabulary
 * @property {readonly DataFieldSpec[]} data - The `data:` keys, closed.
 * @property {readonly string[]|null} [subTypes] - The top-level `subType`
 *   values, as above.
 * @property {boolean} stubbable - Whether an empty body makes a note of this
 *   type a stub — see {@link module:engine/note-state.isStubbableType}.
 * @property {(note: object, opts: {index?: object}) => object[]} [check] - A
 *   check of the whole note, run by the frontmatter lint beside the field
 *   checks with the same index. For a rule that is about the note rather than
 *   one of its fields, located at the note's `type:` line.
 */

/* --------------------------------------------------------------------- */
/*  Shapes                                                                */
/* --------------------------------------------------------------------- */

/** A number. */
const NUM = Object.freeze({ shape: "number", kind: "number" });

/** A string, including the enumerated-value fields the format spells as one. */
const TEXT = Object.freeze({ shape: "string", kind: "string" });

/**
 * One word of a closed vocabulary: the value a note writes, the label a reader
 * sees it by, and what it means.
 *
 * @typedef {object} LookWord
 * @property {string} value - The word as a note writes it.
 * @property {string} label - The word as a reader sees it.
 * @property {string} describe - What it means, in one line.
 */

/** A frozen word list from `[value, label, describe]` rows. */
function lookWords(rows) {
    return Object.freeze(
        rows.map(([value, label, describe]) => Object.freeze({ value, label, describe })),
    );
}

/**
 * The words a being's look is stated in, keyed by the `data:` field that takes
 * them.
 *
 * Each field is closed to its list: any other value, an empty one included, is
 * a finding at the value naming the words it takes. `appearance.complexion`
 * is a list of words, each entry checked on its own. `appearance.extra_features`
 * is not here: it is a list of the physical marks no word covers, held to the
 * rules of `appearance-features.mjs`.
 *
 * @type {Readonly<Record<string, readonly LookWord[]>>}
 */
export const BEING_LOOK_VOCABULARY = Object.freeze({
    gender: lookWords([
        ["female", "Female", "Female."],
        ["male", "Male", "Male."],
        ["nonbinary", "Nonbinary", "Neither male nor female."],
        ["none", "None", "The being has no gender, as against one that is simply unrecorded."],
        ["other", "Other", "A gender none of these words fits."],
    ]),
    frame: lookWords([
        ["scant", "Scant", "Very thin, with little flesh over the bone."],
        ["light", "Light", "Slender, narrow through shoulder and hip."],
        ["medium", "Medium", "The ordinary build, neither slight nor heavy."],
        ["heavy", "Heavy", "Broad and solid, in muscle or in flesh."],
        ["massive", "Massive", "Exceptionally large in frame."],
    ]),
    "appearance.eye_color": lookWords([
        ["amber", "Amber", "Golden or coppery, with no gray or green in it; the honey-toned eye."],
        [
            "black",
            "Black",
            "An iris that cannot be told from the pupil in any light, darker than `dark_brown`.",
        ],
        ["blue", "Blue", "Unmixed blue, from pale ice to deep sea."],
        ["brown", "Brown", "Mid-brown, the iris pattern still legible in ordinary light."],
        ["dark_brown", "Dark Brown", "Brown so deep the iris barely separates from the pupil."],
        ["gold", "Gold", "A bright metallic yellow iris, brighter and colder than `amber`."],
        ["gray", "Gray", "Gray or gray-blue, cool and without green."],
        ["grey", "Gray", "Gray or gray-blue, cool and without green."],
        ["green", "Green", "Green dominant, with no brown ring worth naming."],
        [
            "hazel",
            "Hazel",
            "Brown and green together, often shifting with the light; the commonest mixed eye.",
        ],
        ["red", "Red", "An iris that is red, as in some undead and elder folk."],
        ["pink", "Pink", "A pale pink or rose iris, as in albinism."],
        ["silver", "Silver", "A gray iris with a bright metallic sheen rather than a dull cast."],
        ["violet", "Violet", "The pink-violet of an iris carrying no pigment."],
        ["white", "White", "An iris white or near-white, so that the eye reads pale throughout."],
        ["yellow", "Yellow", "A pale, flat yellow iris without the warmth of `amber`."],
    ]),
    "appearance.hair_color": lookWords([
        ["auburn", "Auburn", "Red-brown with the red dominant."],
        ["black", "Black", "True black, with no brown cast in sunlight."],
        ["blonde", "Blonde", "Light yellow, from near-white to wheat."],
        ["brown", "Brown", "Mid-brown, neither dark nor reddish."],
        [
            "chestnut",
            "Chestnut",
            "Mid-brown with a red cast, the brown dominant — between brown and auburn.",
        ],
        ["dark_blonde", "Dark Blonde", "Blonde darkened towards light brown."],
        ["dark_brown", "Dark Brown", "Brown approaching black, still brown in sunlight."],
        ["gray", "Gray", "Gray throughout, with nothing of the original color left to read."],
        ["grey", "Gray", "Gray throughout, with nothing of the original color left to read."],
        ["graying_auburn", "Graying Auburn", "Auburn still dominant, gray coming in."],
        ["greying_auburn", "Graying Auburn", "Auburn still dominant, gray coming in."],
        ["graying_black", "Graying Black", "Black still dominant, gray coming in."],
        ["greying_black", "Graying Black", "Black still dominant, gray coming in."],
        ["graying_blonde", "Graying Blonde", "Blonde still dominant, gray coming in."],
        ["greying_blonde", "Graying Blonde", "Blonde still dominant, gray coming in."],
        ["graying_brown", "Graying Brown", "Brown still dominant, gray coming in."],
        ["greying_brown", "Graying Brown", "Brown still dominant, gray coming in."],
        ["graying_chestnut", "Graying Chestnut", "Chestnut still dominant, gray coming in."],
        ["greying_chestnut", "Graying Chestnut", "Chestnut still dominant, gray coming in."],
        [
            "graying_dark_blonde",
            "Graying Dark Blonde",
            "Dark Blonde still dominant, gray coming in.",
        ],
        [
            "greying_dark_blonde",
            "Graying Dark Blonde",
            "Dark Blonde still dominant, gray coming in.",
        ],
        ["graying_dark_brown", "Graying Dark Brown", "Dark Brown still dominant, gray coming in."],
        ["greying_dark_brown", "Graying Dark Brown", "Dark Brown still dominant, gray coming in."],
        [
            "graying_light_brown",
            "Graying Light Brown",
            "Light Brown still dominant, gray coming in.",
        ],
        [
            "greying_light_brown",
            "Graying Light Brown",
            "Light Brown still dominant, gray coming in.",
        ],
        [
            "light_brown",
            "Light Brown",
            "Brown lightened toward dark blonde: paler than `brown`, darker than `dark_blonde`.",
        ],
        ["graying_red", "Graying Red", "Red still dominant, gray coming in."],
        ["greying_red", "Graying Red", "Red still dominant, gray coming in."],
        [
            "graying_strawberry_blond",
            "Graying Strawberry Blond",
            "Strawberry Blond still dominant, gray coming in.",
        ],
        [
            "greying_strawberry_blond",
            "Graying Strawberry Blond",
            "Strawberry Blond still dominant, gray coming in.",
        ],
        ["red", "Red", "Ginger or copper, the red unmixed with brown."],
        [
            "silver",
            "Silver",
            "A bright metallic pale between white and gray: the silver of great age, or the natural silver some elder folk are born with.",
        ],
        [
            "strawberry_blond",
            "Strawberry Blond",
            "Pale red-gold: blonde with a red cast, lighter than red.",
        ],
        ["white", "White", "Wholly white, whether from age or from carrying no pigment."],
    ]),
    "appearance.skin_color": lookWords([
        [
            "pale",
            "Pale",
            "The lightest skin, which burns rather than browns; also skin carrying no pigment.",
        ],
        ["fair", "Fair", "Light with a pink cast, burning before it browns."],
        ["light", "Light", "Light and neutral, browning without burning readily."],
        ["medium", "Medium", "Neither light nor dark, with no strong cast either way."],
        ["olive", "Olive", "Medium with a green-gray cast."],
        ["tawny", "Tawny", "Light brown, warm rather than olive."],
        ["golden", "Golden", "Light to medium with a yellow cast."],
        ["tanned", "Tanned", "Medium, darkened by sun rather than by birth."],
        ["swarthy", "Swarthy", "Dark with an olive or sallow cast, between olive and brown."],
        ["brown", "Brown", "Mid-brown."],
        [
            "dark",
            "Dark",
            "Darker than brown with no particular cast; the general word where no finer shade is stated.",
        ],
        ["dark_brown", "Dark Brown", "Deep brown."],
        ["ebony", "Ebony", "The darkest skin, near-black."],
    ]),
    "appearance.complexion": lookWords([
        ["ashen", "Ashen", "Gray and drained; the skin of serious illness, shock or terror."],
        ["blotchy", "Blotchy", "Uneven in color, patched red or pale."],
        ["chapped", "Chapped", "Reddened and cracked by cold and wind."],
        ["clear", "Clear", "Free of blemish, mark or broken vessel."],
        ["freckled", "Freckled", "Freckled, in patches or across the whole face."],
        ["jaundiced", "Jaundiced", "Yellowed, the color a failing liver gives."],
        ["leathery", "Leathery", "Thickened and toughened by years of exposure."],
        ["oily", "Oily", "Carrying a greasy sheen."],
        ["pasty", "Pasty", "Pale and doughy; the skin of indoor work and poor feeding."],
        ["pimpled", "Pimpled", "Presently broken out, with pimples at brow, cheek or jaw."],
        ["pockmarked", "Pockmarked", "Pitted by pox, or by deep pimples long since healed."],
        ["rough", "Rough", "Coarse in texture, without the wear of outdoor work."],
        ["ruddy", "Ruddy", "High color at cheek and nose, from weather, drink or constitution."],
        ["sallow", "Sallow", "Yellowish and bloodless."],
        [
            "scabrous",
            "Scabrous",
            "Rough and scaling, the skin of a lasting complaint such as eczema.",
        ],
        [
            "scarred",
            "Scarred",
            "Marked by healed wounds. `extra_features` says where and from what.",
        ],
        ["smooth", "Smooth", "Even in texture, whatever marks it carries."],
        ["sun_kissed", "Sun-Kissed", "Browned by sun on skin not naturally that dark."],
        ["sunburnt", "Sunburnt", "Presently burned, red and peeling."],
        ["translucent", "Translucent", "So pale the vessels show through."],
        [
            "vitiligo",
            "Vitiligo",
            "Patched with white where the skin has lost its color, most often at face, hands and mouth. The tone it has lost is still what `skin_color` states.",
        ],
        ["wan", "Wan", "Pale and drained; the skin of exhaustion or convalescence."],
        ["weathered", "Weathered", "Worn and lined by sun and wind; the skin of outdoor work."],
        ["wrinkled", "Wrinkled", "Deeply lined by age."],
    ]),
    "appearance.hair_texture": lookWords([
        ["straight", "Straight", "Falls flat from the root, without wave or curl."],
        ["wavy", "Wavy", "Loose waves, bending but not forming curls."],
        ["curly", "Curly", "Defined curls that spring back when pulled."],
        ["coily", "Coily", "Tight coils, springy and dense."],
    ]),
    "appearance.hair_style": lookWords([
        ["bald", "Bald", "No hair on the head, by nature or age."],
        ["shaved", "Shaved", "The head kept shaved, so that bare scalp is the look."],
        ["cropped", "Cropped", "Cut very short, close to the scalp."],
        ["short", "Short", "Cut above the collar."],
        ["shoulder_length", "Shoulder-Length", "Hanging to the shoulders."],
        ["long", "Long", "Hanging past the shoulders."],
        ["braided", "Braided", "Worn in one or more plaits."],
        ["locked", "Locked", "Twisted or matted into locks."],
        ["knotted", "Knotted", "Gathered into a knot or bun."],
        ["tied_back", "Tied Back", "Drawn back from the face and tied, as in a tail."],
        ["pinned_up", "Pinned Up", "Pinned or dressed high on the head."],
        ["shaved_sides", "Shaved Sides", "The sides shaved, with a strip left along the crown."],
    ]),
    "appearance.facial_hair": lookWords([
        ["none", "None", "A bare face, whether shaved or naturally hairless."],
        ["stubble", "Stubble", "A short growth of a day or two."],
        ["moustache", "Moustache", "A moustache and a bare chin."],
        ["goatee", "Goatee", "Hair on the chin, with the cheeks bare."],
        ["short_beard", "Short Beard", "A beard kept close to the jaw."],
        ["full_beard", "Full Beard", "A full beard to the collar."],
        ["long_beard", "Long Beard", "A beard that hangs past the collar."],
        ["braided_beard", "Braided Beard", "A beard worn in plaits."],
    ]),
    "appearance.face_shape": lookWords([
        ["oval", "Oval", "Longer than wide, softly rounded at brow and chin."],
        ["round", "Round", "As wide as it is long, with full cheeks."],
        ["square", "Square", "A strong, level jaw and a broad forehead."],
        ["long", "Long", "Narrow and elongated, with a long chin."],
        ["heart", "Heart", "A broad brow narrowing to a small chin."],
        ["angular", "Angular", "Pronounced bones at cheek, brow and jaw."],
        ["broad", "Broad", "Wide across the cheeks and jaw."],
    ]),
    "appearance.ears": lookWords([
        ["pointed", "Pointed", "Ears that taper to a point."],
        ["fan", "Fan", "Broad fan-shaped ears with folds."],
    ]),
    "appearance.nose": lookWords([
        ["none", "None", "No nose at the center of the face."],
        ["straight", "Straight", "A straight bridge of ordinary width."],
        ["aquiline", "Aquiline", "An arched bridge."],
        ["hooked", "Hooked", "A strongly curved bridge, the tip bent downward."],
        ["broad", "Broad", "Wide across the bridge and nostrils."],
        ["narrow", "Narrow", "Thin through the bridge and nostrils."],
        ["upturned", "Upturned", "The tip tilting upward."],
        ["snub", "Snub", "Short, with a low bridge and a blunt tip."],
        ["crooked", "Crooked", "Bent to one side, as from an old break."],
    ]),
    "appearance.brow": lookWords([
        ["long", "Long", "Long eyebrows."],
        ["trailing", "Trailing", "Very long eyebrows trailing at the sides of the face."],
        ["heavy", "Heavy", "A thick, prominent ridge over the eyes."],
        ["bushy", "Bushy", "Dense, untrimmed hair."],
        ["thin", "Thin", "Sparse, fine hair."],
        ["arched", "Arched", "A pronounced curve."],
        ["straight", "Straight", "Level, without a curve."],
    ]),
    "appearance.mouth": lookWords([
        ["slit", "Slit", "A lipless slit mouth over no chin."],
        ["full", "Full", "Full lips."],
        ["thin", "Thin", "Narrow lips."],
        ["wide", "Wide", "Stretching far across the face."],
        ["small", "Small", "A small mouth, set close."],
    ]),
});

/** The values of one field of {@link BEING_LOOK_VOCABULARY}. */
function lookValues(field) {
    return Object.freeze(BEING_LOOK_VOCABULARY[field].map(({ value }) => value));
}

/** The words a being's `gender` takes. */
const BEING_GENDERS = lookValues("gender");

/** The words a being's `frame` takes, lightest to heaviest. */
const BEING_FRAMES = lookValues("frame");

/** The words a being's `tarona` takes: its station among the Vedyari. */
const BEING_TARONA = Object.freeze([
    "Outcaste",
    "Bonded",
    "Karmija",
    "Danhija",
    "Sentija",
    "Ritrija",
    "Patuta",
    "Lordly",
    "Royal",
]);

/** Words as code spans, joined by commas and a final "or". */
function wordList(words) {
    const spans = words.map((word) => `\`${word}\``);
    return `${spans.slice(0, -1).join(", ")} or ${spans.at(-1)}`;
}

/**
 * A string field closed to one list of {@link BEING_LOOK_VOCABULARY}, its words
 * named in the reference and their meanings linked.
 *
 * @param {string} name - The field, as declared.
 * @param {string} what - What the field states, without a closing stop.
 * @returns {object} The declaration.
 */
function lookField(name, what) {
    const allowed = lookValues(name);
    return {
        name,
        ...TEXT,
        allowed,
        describe:
            `${what}: one of ${wordList(allowed)}. ` +
            "See [a being's look](format-details.md#a-beings-look) for what each word means.",
    };
}

/**
 * A culture's `data.appearanceProfile`: weighted words for each being-look
 * field but `gender`, and height ranges keyed by gender. Its keys and the words
 * each takes are read from {@link BEING_LOOK_VOCABULARY}; what a profile means
 * and how `package-build npc new` draws from it is in `appearance-profile.mjs`.
 *
 * @type {DataFieldSpec}
 */
const APPEARANCE_PROFILE_FIELD = Object.freeze({
    name: "appearanceProfile",
    kind: "map",
    shape: "an appearance profile",
    check: (note) => checkAppearanceProfile(note, BEING_LOOK_VOCABULARY),
    describe:
        "What this culture's people look like, for `package-build npc new`: " +
        `${wordList(profileLookKeys(BEING_LOOK_VOCABULARY)).replace(/ or (?!.* or )/, " and ")} ` +
        "each map words of that field's vocabulary to positive weights, `gill_slits` states visible breathing openings per side, and `height` maps a " +
        "gender to a `{min, max}` range. Height ranges for " +
        `${wordList([...requiredHeightGenders()]).replace(" or ", " and ")} are required. ` +
        "`facial_hair_genders` lists the genders eligible for a facial-hair draw when those " +
        "weights are stated. A culture " +
        "note only. See [appearance profiles](format-details.md#appearance-profiles).",
    fields: Object.freeze([
        ...profileLookKeys(BEING_LOOK_VOCABULARY).map((key) =>
            Object.freeze({
                name: key,
                kind: "map",
                shape: "a map of words to weights",
                required: !optionalProfileKeys().includes(key),
                describe:
                    `Weighted \`${key}\` words; a word left out is never drawn.` +
                    (key === "hair_color" ?
                        " Required with scalp hair texture or a style with hair; otherwise optional."
                    : optionalProfileKeys().includes(key) ?
                        " May be left out, and then none is drawn."
                    :   ""),
                values: Object.freeze({
                    kind: "number",
                    shape: "a positive weight",
                    describe: "The word's weight against the others in its map.",
                }),
            }),
        ),
        Object.freeze({
            name: "gill_slits",
            kind: "integer",
            shape: "a nonnegative whole number",
            describe:
                "Visible breathing openings per side at the sides of the neck or body, for air or water; 0 means none.",
        }),
        Object.freeze({
            name: "facial_hair_genders",
            kind: "list",
            shape: "a list of genders",
            describe:
                "Genders eligible for the weighted facial-hair draw; required with facial-hair weights.",
            entries: Object.freeze({
                kind: "string",
                shape: "a gender word",
                allowed: Object.freeze(BEING_LOOK_VOCABULARY.gender.map(({ value }) => value)),
            }),
        }),
        Object.freeze({
            name: "height",
            kind: "map",
            shape: "a map of genders to height ranges",
            required: true,
            describe:
                "Height ranges keyed by gender; a gender with no range draws from the span " +
                "of every range stated.",
            values: Object.freeze({
                kind: "map",
                shape: "a height range",
                describe: "The shortest and tallest height drawn.",
                fields: Object.freeze([
                    Object.freeze({
                        name: "min",
                        kind: "string",
                        required: true,
                        shape: "a height in meters or feet and inches",
                        describe: "The shortest height drawn.",
                    }),
                    Object.freeze({
                        name: "max",
                        kind: "string",
                        required: true,
                        shape: "a height in meters or feet and inches",
                        describe: "The tallest height drawn.",
                    }),
                ]),
            }),
        }),
    ]),
});

/**
 * A language's words and what they are read against: the class modifiers it
 * uses, the fields its words are grouped under, and the affixes a word's
 * pieces may name. A language skill note only; {@link checkLanguageWords}
 * checks what the values mean.
 *
 * @type {ReadonlyArray<DataFieldSpec>}
 */
const WORD_DATA_FIELDS = Object.freeze([
    Object.freeze({
        name: "classModifiers",
        kind: "list",
        shape: "list of word class modifiers",
        entries: Object.freeze({
            kind: "string",
            allowed: Object.freeze(WORD_CLASS_MODIFIERS.map((item) => item.token)),
            shape: "a word class modifier",
        }),
        describe:
            "The class modifiers the language uses, from the master word classes. A word's " +
            "class may carry only these. Empty when unstated. A language skill note only.",
    }),
    Object.freeze({
        name: "fields",
        kind: "list",
        shape: "list of `{ name, holds }`",
        entries: Object.freeze({
            kind: "map",
            shape: "a map — `{ name, holds }`",
            fields: WORD_FIELD_FIELDS,
        }),
        describe: "The fields the language's words are grouped under. A language skill note only.",
    }),
    Object.freeze({
        name: "words",
        kind: "list",
        shape: "list of `{ form, class, field, gloss, … }`",
        entries: Object.freeze({
            kind: "map",
            shape: "a map — `{ form, class, field, gloss, … }`",
            fields: WORD_FIELDS,
        }),
        describe:
            "The words this language states, one map each, in authored order; its automatic dictionary sorts them alphabetically. A language skill " +
            "note only. See [a language's words](format-details.md#a-languages-words).",
    }),
    Object.freeze({
        name: "affixes",
        kind: "list",
        shape: "list of `{ form, gloss, attaches?, examples? }`",
        entries: Object.freeze({
            kind: "map",
            shape: "a map — `{ form, gloss, attaches?, examples? }`",
            fields: AFFIX_FIELDS,
        }),
        describe:
            "The affixes a word's `built` pieces may name, each with its gloss. A language " +
            "skill note only.",
    }),
]);

/**
 * A language's `data.family`: the parent language whose words it reads as its
 * own. {@link checkLanguageFamily} checks it.
 *
 * @type {DataFieldSpec}
 */
const FAMILY_FIELD = Object.freeze({
    name: "family",
    kind: "address",
    shape: "an Address",
    ref: "skill",
    accepts: Object.freeze(["skill"]),
    check: checkLanguageFamily,
    describe:
        "The parent language, as a language skill note: this language reads the parent's " +
        "words, and its parents' in turn, as its own. A language skill note only. See " +
        "[a language's words](format-details.md#a-languages-words).",
});

/**
 * A language's `data.abbreviation`: the tag a dictionary prints beside an
 * entry's class. {@link checkLanguageAbbreviation} checks it.
 *
 * @type {DataFieldSpec}
 */
const ABBREVIATION_FIELD = Object.freeze({
    name: "abbreviation",
    kind: "string",
    shape: "a string, such as `Prov.`",
    check: checkLanguageAbbreviation,
    describe:
        "The tag a dictionary prints for the language, beside an entry's class and in an " +
        "etymology, as `Prov.`; the language's full name where unstated. A language skill " +
        "note only. See [a language's words](format-details.md#a-languages-words).",
});

/**
 * A language's `data.core`: whether it must cover the core vocabulary.
 * {@link checkCoreFlag} checks where it sits.
 *
 * @type {DataFieldSpec}
 */
const CORE_FIELD = Object.freeze({
    name: "core",
    kind: "boolean",
    shape: "`true` or `false`",
    check: checkCoreFlag,
    describe:
        "Whether the language must cover the core vocabulary: `true` lists it in the " +
        "`package-build core` report. A language skill note only. See " +
        "[the core vocabulary](format-details.md#the-core-vocabulary).",
});

/**
 * A `doc` note's `data.concepts`: the core vocabulary's concept list.
 * {@link checkConceptList} checks what an entry means.
 *
 * @type {DataFieldSpec}
 */
const CONCEPTS_FIELD = Object.freeze({
    name: "concepts",
    kind: "list",
    shape: "list of `{ id, gloss, group }`",
    check: checkConceptList,
    entries: Object.freeze({
        kind: "map",
        shape: "a map — `{ id, gloss, group }`",
        fields: Object.freeze([
            Object.freeze({
                name: "id",
                kind: "string",
                required: true,
                shape: "lowercase letters, digits and `-`",
                describe:
                    "The concept's id, which a word's `concept` names. Unique in the package.",
            }),
            Object.freeze({
                name: "gloss",
                kind: "string",
                required: true,
                shape: "a short gloss, such as `a smell; a scent`",
                describe: "What the concept means, in brief.",
            }),
            Object.freeze({
                name: "group",
                kind: "string",
                required: true,
                shape: "a group name, such as `senses`",
                describe: "The group the report lists the concept under.",
            }),
        ]),
    }),
    describe:
        "The concepts of a core vocabulary, in the order the report lists them. See " +
        "[the core vocabulary](format-details.md#the-core-vocabulary).",
});

/**
 * A `doc` note's `data.core`: whether its concept list is core vocabulary.
 * {@link checkConceptListCore} checks where it sits.
 *
 * @type {DataFieldSpec}
 */
const CONCEPTS_CORE_FIELD = Object.freeze({
    name: "core",
    kind: "boolean",
    shape: "`true` or `false`",
    check: checkConceptListCore,
    describe:
        "Whether the note's `data.concepts` list is core vocabulary: `false` leaves it out of " +
        "the `package-build core` report, and a word may still name its ids. A list is core " +
        "where unstated. Only beside `data.concepts`. See " +
        "[the core vocabulary](format-details.md#the-core-vocabulary).",
});

/**
 * A culture's or an affiliation's `data.glossary`: the terms that belong to
 * its people or members rather than to a language's grammar.
 * {@link checkGlossary} checks what an entry means.
 *
 * @type {DataFieldSpec}
 */
const GLOSSARY_FIELD = Object.freeze({
    name: "glossary",
    kind: "list",
    shape: "list of `{ name, name_sort?, common?, definition?, pronunciation?, language? }`",
    entries: Object.freeze({
        kind: "map",
        shape: "a map — `{ name, name_sort?, common?, definition?, pronunciation?, language? }`",
        fields: GLOSSARY_ENTRY_FIELDS,
    }),
    describe:
        "Its own glossary entries: common vocabulary, dictionary words with a contextual " +
        "meaning, and phrases, compounds or terms of art. A named dictionary word supplies " +
        "its senses and class unless `definition` supplies the sense. Common marks belong " +
        "to this owner. Every entry resolves to a language. " +
        "Empty when unstated. See [glossary terms](format-details.md#glossary-terms).",
});

/**
 * A language's `data.names`: the pattern its speakers' names are built by and
 * the lists each part is drawn from. Its keys beyond `pattern` and `given` are
 * named by the language, so the map declares no closed inner keys and
 * {@link checkLanguageNames} checks the whole of it; what the lists mean and
 * how `package-build npc new` draws from them is in `language-names.mjs`.
 *
 * @type {DataFieldSpec}
 */
const NAMES_FIELD = Object.freeze({
    name: "names",
    kind: "map",
    shape: "a language's name lists",
    check: (note) => checkLanguageNames(note, BEING_LOOK_VOCABULARY),
    describe:
        "How this language's speakers are named, for `package-build npc new`: `pattern` " +
        'builds a name from placeholders such as "{given} {clan}" and literal text, `given` ' +
        "is one list of given names for everyone or a map by gender with " +
        `${wordList([...requiredGivenGenders()]).replace(" or ", " and ")} required, and ` +
        "`en` holds groups of English names, and every other key is a list of names a " +
        "placeholder of the same name draws from. A " +
        "language skill note only. See [name lists](format-details.md#name-lists).",
    fields: Object.freeze([
        Object.freeze({
            name: "pattern",
            kind: "string-list-or-map",
            required: true,
            shape: 'a pattern such as "{given} {clan}", a list of them, or a map of genders to either',
            describe:
                "How a name is built: each `{list}` placeholder is filled from the list of " +
                "that name, `{given.<gender>}` from that gender's given names, `{en.<list>}` from a " +
                "list of English names, and the text " +
                "around them is written as it stands. A list states every form a name may " +
                "take; a map keyed by gender states each gender's forms, and a gender with " +
                "none takes every pattern stated.",
            entries: Object.freeze({
                kind: "string",
                shape: "a pattern",
                describe: "One form a name may take.",
            }),
            values: Object.freeze({
                kind: "string-or-list",
                shape: "a pattern or a list of them",
                describe: "The forms a name of that gender may take.",
                entries: Object.freeze({
                    kind: "string",
                    shape: "a pattern",
                    describe: "One form a name of that gender may take.",
                }),
            }),
        }),
        Object.freeze({
            name: "given",
            kind: "list-or-map",
            required: true,
            shape: "a list of names or a map of genders to lists of names",
            describe:
                "One shared list supplies every gender. A gender map requires female and male; " +
                "a gender with no list draws from every given list together.",
            entries: Object.freeze({
                kind: "string",
                shape: "a name",
                describe: "One name, as written.",
            }),
            values: Object.freeze({
                kind: "list",
                shape: "a list of names",
                describe: "The given names of one gender.",
                entries: Object.freeze({
                    kind: "string",
                    shape: "a name",
                    describe: "One name, as written.",
                }),
            }),
        }),
        Object.freeze({
            name: "en",
            kind: "map",
            shape: "a map of list names to lists of English names",
            describe:
                "English names, never encoded in the tongue's script. A pattern draws from one " +
                "list as `{en.<list>}`, as `{en.epithet}` does.",
            values: Object.freeze({
                kind: "list",
                shape: "a list of English names",
                describe: "A list of English names a placeholder draws from.",
                entries: Object.freeze({
                    kind: "string",
                    shape: "a name",
                    describe: "One English name, as written.",
                }),
            }),
        }),
    ]),
    values: Object.freeze({
        kind: "list",
        shape: "a list of names",
        describe: "A list a placeholder of the same name draws from, such as `clan` or `family`.",
        entries: Object.freeze({
            kind: "string",
            shape: "a name",
            describe: "One name, as written.",
        }),
    }),
});

/** A list. */
const LIST = Object.freeze({ shape: "list", kind: "list" });

/** A list of strings. */
const TEXT_LIST = Object.freeze({
    shape: "list of strings",
    kind: "list",
    entries: Object.freeze({ kind: "string", shape: "a string" }),
});

/**
 * A being's complexion: a list of complexion words, `[]` included. The shape
 * names the list form, because the finding an author meets for a single word
 * quotes it.
 */
const COMPLEXION_LIST = Object.freeze({
    shape: "a list of words, such as `[weathered]` or `[]`",
    kind: "list",
    entries: Object.freeze({
        kind: "string",
        shape: "a string",
        allowed: lookValues("appearance.complexion"),
    }),
});

/** A single Address. */
const LINK = Object.freeze({ shape: "an Address", kind: "address" });

/** A government or seat can mark its reference as a spoiler, omitting it from the spoiler-free view. */
const SECRET_LINK = Object.freeze({
    ...LINK,
    shape: "an Address or `{ref: Address, secret: true}`",
    secretReference: true,
    fields: SECRET_REFERENCE_FIELDS,
});

/** A list of Addresses. */
const LINKS = Object.freeze({ shape: "list of Addresses", kind: "list", entryKind: "address" });

/**
 * A being's memberships, and the standing it holds in each.
 *
 * A map keyed by the body's Address, whose entry is that membership's `rank`
 * and `office` — the pair a flat list of bodies cannot state, because it has
 * nowhere to say which body a standing is held in. A list is an error.
 */
const STANDINGS = Object.freeze({
    shape: "a standing map keyed by Address",
    kind: "map",
    keyKind: "address",
    values: Object.freeze({
        kind: "map",
        shape: "a map — `{ rank?, office?, societies?, secret? }`; rank or a declared office is required",
        fields: STANDING_FIELDS,
    }),
    standings: true,
    ref: "affiliation",
    accepts: STANDING_BODY_TYPES,
    check: checkStandings,
});

/**
 * A single Address, or one per pack.
 *
 * The map form is not a convenience spelling of the scalar: it says something
 * the scalar cannot, that the answer *differs by pack*. A folder's `parent` is
 * the case it exists for — a folder's identity is one thing and its hierarchy
 * another, and both large trees file the same folder under a different parent
 * in the items pack and the journals pack.
 *
 * Typing it as a bare {@link LINK} makes the compiler read both
 * forms and the lint rejected one of them, so every note using the form the
 * specification prescribes was a finding and no note using it was not.
 */
const LINK_BY_PACK = Object.freeze({
    shape: "an Address, or a map of Addresses keyed by pack",
    entryKind: "address",
    kind: "scalar-or-map",
    entryShape: "an Address",
    keys: "pack",
});

/** Whatever the author wrote — declared, but with no claim about its shape. */
const ANY = Object.freeze({ shape: "as authored" });

/**
 * The template-priority key every document-producing type carries.
 *
 * Declared once and shared, rather than retyped in twenty tables where the one
 * that was mistyped would be the one nobody noticed.
 *
 * @type {DataFieldSpec}
 */
const TEMPLATE_PRIORITY = Object.freeze({
    name: "templatePriority",
    ...NUM,
    shape: "A number or null.",
    describe:
        "Required when compiling a SoHL document: a number for a template, or null for a non-template document.",
});

/**
 * What a token on the canvas wears — an Actor type's second piece of art.
 *
 * Declared once and shared by the two Actor types, beside
 * {@link TEMPLATE_PRIORITY} and for the same reason. Unset it follows `icon`:
 * a token has to read at grid scale and when a map is zoomed out, so it is an
 * `icon` rather than an `image` and its fallback has to be `icon`-typed too.
 *
 * @type {DataFieldSpec}
 */
const TOKEN_ICON = Object.freeze({
    name: "tokenIcon",
    ...LINK,
    ref: "icon",
    accepts: ART_SLOTS.find((slot) => slot.key === "tokenIcon").accepts,
    describe: "What a token on the canvas wears — an `icon` address; unset, it follows `icon`.",
});

/**
 * What happened to or at a subject — the `events` key, declared once and spread
 * into every type that carries events, so the schema cannot differ between
 * them. The entry's own schema and its check live in
 * {@link module:engine/note-events}.
 *
 * Declared here rather than in that module because its imports reach back to
 * this one: a function declaration is bound before either module runs, and an
 * object is not.
 *
 * @type {DataFieldSpec}
 */
export const EVENTS_FIELD = Object.freeze({
    name: "events",
    kind: "list",
    shape: "list of event entries",
    entries: EVENT_ENTRY,
    check: checkNoteEvents,
    describe:
        "What happened to or at this subject — each entry one dated, attributed event: " +
        "a founding, a war, a fall, or an occasion that recurs.",
});

/**
 * One top-level frontmatter key.
 *
 * Narrower than a {@link DataFieldSpec}: the top level is a fixed list rather
 * than a per-type vocabulary, nothing there is keyed by pack or resolved as an
 * Address, and the value's shape is checked by whatever owns the region the key
 * opens — `name`, `tags` and each system block each have their own check.
 *
 * @typedef {object} TopLevelFieldSpec
 * @property {string} name - The key, as a note writes it.
 * @property {boolean} [system] - The key opens a game system's block, so it is
 *   one of {@link module:engine/systems.SYSTEM_IDS} rather than a fixed key.
 * @property {string} describe - One line, for the author-facing reference.
 */

/**
 * **The top-level vocabulary**, in the order a formatted note writes it.
 *
 * The region describes the note as a published artefact: what it is called,
 * what kind of thing it is about, how it is classified, and which of the other
 * two regions it opens. Everything else a note states is a fact about the
 * subject, which belongs under `data:`, or a fact about one system's document,
 * which belongs inside that system's block.
 *
 * **Closed, like the other two regions.** A key this list does not name is a
 * finding at its own line, because a region that passed one through would turn
 * a misspelling into a value nothing reads — `title` beside `name`, or `pack`
 * where `data.pack` was meant.
 *
 * **The system blocks are derived from the system registry**, so recognising a
 * further system is a change to {@link module:engine/systems.SYSTEM_IDS} and to
 * nothing else. They sort by name after the fixed keys: a block is the largest
 * thing a note writes, every one of them belongs at the end, and a rule a
 * reader can restate in one sentence is worth more than a hand-kept order.
 *
 * Five readers derive from this one list — the frontmatter lint's accepted set,
 * the message it prints, the formatter's key order, the content-format check,
 * and the author-facing reference — so none of them can fall behind the others.
 *
 * @type {readonly TopLevelFieldSpec[]}
 */
export const NOTE_TOP_LEVEL_FIELDS = Object.freeze([
    Object.freeze({
        name: "shortcode",
        describe: "The note's own address segment, unique within its type.",
    }),
    Object.freeze({
        name: "name",
        describe:
            "The display names — `full`, the title, which a note may leave to the name " +
            "in its language; an optional `demonym`, the word for one of the people; " +
            "the other names under the code of their language, as a list of forms or a " +
            "map of `full`, `demonym` and `aliases` (under `en`, English aliases only); " +
            "and any `sort`.",
    }),
    Object.freeze({
        name: "type",
        describe: "What the note is about, which decides its vocabulary and its document.",
    }),
    Object.freeze({
        name: "subType",
        describe: "The type's own genre, where it declares one.",
    }),
    Object.freeze({
        name: "description",
        describe: "The short page summary.",
    }),
    Object.freeze({
        name: "tags",
        describe: "Draft state, GM routing, and the descriptive labels a page list reads.",
    }),
    Object.freeze({
        name: "texinfo",
        describe: "The page's manual parent and ordering by Address.",
    }),
    Object.freeze({
        name: "commands",
        describe: "The npm scripts and programs documented by this page.",
    }),
    Object.freeze({
        name: "data",
        describe: "The facts about the subject itself, shared by every system.",
    }),
    ...[...SYSTEM_IDS].sort().map((system) =>
        Object.freeze({
            name: system,
            system: true,
            describe:
                `What the \`${system}\` system makes of the subject — its ` +
                `document's mechanics, routing and art.`,
        }),
    ),
]);

/**
 * The top-level keys, in formatted order.
 *
 * @type {readonly string[]}
 */
export const NOTE_TOP_LEVEL_KEYS = Object.freeze(NOTE_TOP_LEVEL_FIELDS.map((field) => field.name));

/**
 * Membership test for the top-level vocabulary.
 *
 * @type {ReadonlySet<string>}
 */
export const NOTE_TOP_LEVEL_KEY_SET = Object.freeze(new Set(NOTE_TOP_LEVEL_KEYS));

/**
 * The `data:` keys **every** note type accepts, whatever it is.
 *
 * `data:` is a closed container and the per-type vocabularies are the only
 * lists there are, so a key legal on every type needs somewhere that is not one
 * type's list — including the types whose own vocabulary is empty. Repeating a
 * row in twenty-five tables would be twenty-five chances for one of them to
 * disagree with the rest.
 *
 * `banner` is an art slot legal everywhere: it reaches no compiled document, it
 * is the page's hero image, and a page is what every note publishes. `icon` is
 * not shared; it is declared by {@link ICON_FIELD} for the types whose
 * document carries art.
 *
 * @type {readonly DataFieldSpec[]}
 */
export const SHARED_DATA_FIELDS = Object.freeze([
    Object.freeze({
        name: "category",
        ...TEXT,
        describe: "The note's free-form category for grouped lists and tables.",
    }),
    Object.freeze({
        name: "lang",
        kind: "string",
        shape: "a language code `languages:` declares, or `en`",
        describe:
            "The language the note is in. Absent, the content index derives it: the " +
            "note's culture's language, then its `data.parents`' nearest first, then `en`.",
    }),
    Object.freeze({
        name: "seeAlso",
        kind: "list",
        shape: "list of `{ address, gloss? }`",
        entries: Object.freeze({
            kind: "map",
            shape: "`{ address, gloss? }`",
            fields: Object.freeze([
                Object.freeze({
                    name: "address",
                    kind: "address",
                    shape: "a note Address",
                    required: true,
                    describe: "The note to read next.",
                }),
                Object.freeze({
                    name: "gloss",
                    kind: "string",
                    shape: "a string",
                    describe: "A short phrase saying why to follow the reference.",
                }),
            ]),
        }),
        check: checkSeeAlso,
        describe:
            "Deliberate cross-references in reading order, with optional glosses; shown on the site, in journals and in books.",
    }),
    Object.freeze({
        name: "calendar",
        ...LINK,
        ref: "lore",
        accepts: Object.freeze(["lore"]),
        check: checkCalendarChoice,
        describe:
            "The calendar this note's dates print in, as a calendar lore note. Absent, the " +
            "note takes its culture's calendar, then — for a place — its parents', then the " +
            "configured `defaultCalendar`.",
    }),
    Object.freeze({
        name: "id",
        ...TEXT,
        describe: "A fixed document identity when the derived identity is unsuitable.",
    }),
    Object.freeze({
        name: "pack",
        ...TEXT,
        describe: "The shared compendium route, with a system block overriding it.",
    }),
    Object.freeze({
        name: "packFolder",
        ...LINK_BY_PACK,
        ref: "folder",
        accepts: ["folder"],
        describe: "The shared compendium folder Address, with a system block overriding it.",
    }),
    Object.freeze({
        name: "harnworld",
        shape: "`{ realm?, ritual? }`",
        kind: "map",
        fields: Object.freeze([
            Object.freeze({
                name: "realm",
                kind: "string",
                shape: "a string",
                describe: "The HârnWorld realm the subject belongs to.",
            }),
            Object.freeze({
                name: "ritual",
                kind: "list",
                shape: "list of strings",
                entries: Object.freeze({ kind: "string", shape: "a string" }),
                describe: "The HârnWorld religions the subject observes.",
            }),
        ]),
        describe: "HârnWorld source details shared by every system — `realm` and `ritual`.",
    }),
    Object.freeze({
        name: "banner",
        ...LINK,
        ref: "image",
        accepts: ART_SLOTS.find((slot) => slot.key === "banner").accepts,
        declines: ART_SLOTS.find((slot) => slot.key === "banner").declines,
        describe:
            "The page's hero image — an `image` address, cut to 1792×768, or `none` " +
            "to decline a hero image. Reaches no compiled document.",
    }),
]);

/**
 * The profile-art field, declared for the types whose document carries art.
 *
 * @type {DataFieldSpec}
 */
const ICON_FIELD = Object.freeze({
    name: "icon",
    ...LINK,
    ref: "icon",
    accepts: ART_SLOTS.find((slot) => slot.key === "icon").accepts,
    describe: "The document's profile art — an `icon` address, resolved into `img`.",
});

/**
 * The document types whose builder emits `icon` art: the Actor, Item and Macro
 * passes and the Adventure (bundle) pass. A Scene and a JournalEntry carry
 * none. Every pass declares this through its `emitsArt`, and a test holds the
 * two statements together.
 *
 * @type {ReadonlySet<string>}
 */
const ICON_DOCUMENT_TYPES = new Set(["Actor", "Item", "Macro", "Adventure"]);

/**
 * Whether a note type compiles into a document carrying `icon` art.
 *
 * A folder and a homepage route like any other type but compile into no art.
 *
 * @param {string} type - The current content type.
 * @returns {boolean} Whether `data.icon` is declared for the type.
 */
function emitsIcon(type) {
    if (type === "folder" || type === "homepage") return false;
    return ICON_DOCUMENT_TYPES.has(packForType(type).docType);
}

/**
 * An Address naming one event: `place-ironfells#sack`, or a note holding
 * exactly one event, with a bare shortcode read as a `lore` note.
 */
const EVENT_ADDRESS = Object.freeze({
    kind: "address",
    ref: "lore",
    anchors: Object.freeze(["event"]),
    single: true,
    shape: "an Address of one event",
});

/**
 * A frontmatter reference, `[address][#anchor]`: a typed Address, an anchor in
 * the note it names, or `#anchor` alone for an anchor in this note.
 */
const REF_KEY = Object.freeze({
    name: "ref",
    kind: "ref",
    shape: "`[address][#anchor]`, at least one part; the address carries its type",
});

/**
 * A list of role entries: each a bare Address, or a map whose `ref` is the
 * Address and whose `text` stands in for a note that does not exist. A keyed
 * list adds `id`, which marks a keyed area. A cast list adds `name`, what the
 * game master calls the individual or group, and `count`, how many are present.
 *
 * @param {object} options - The field.
 * @param {string} options.name - The key.
 * @param {string} options.ref - The type a bare shortcode takes.
 * @param {readonly string[]} [options.accepts] - The types accepted; absent,
 *   every type, written with its type segment.
 * @param {boolean} [options.keyed] - Entries may carry an `id`.
 * @param {boolean} [options.cast] - Entries may carry a `name` and a `count`.
 * @param {Function} [options.check] - The field's own check.
 * @param {string} options.refDescribe - What `ref` names.
 * @param {string} options.roleDescribe - What `role` says.
 * @param {string} options.describe - What the list holds.
 * @returns {DataFieldSpec} The declaration.
 */
function roleLinks({
    name,
    ref,
    accepts,
    keyed = false,
    cast = false,
    check,
    refDescribe,
    roleDescribe,
    describe,
}) {
    const keys = [
        ...(keyed ? ["id?"] : []),
        "ref?",
        ...(cast ? ["name?"] : []),
        "text?",
        "role?",
        ...(cast ? ["count?"] : []),
    ];
    const shape = `\`{ ${keys.join(", ")} }\``;
    const oneOf = cast ? ["ref", "name", "text"] : ["ref", "text"];
    const stating = cast ? "stating `ref`, `name` or `text`" : "stating `ref`, `text` or both";
    return {
        name,
        kind: "list",
        entryKind: "address",
        roleLinks: true,
        shape: `list of Addresses or ${shape}`,
        ref,
        ...(accepts ? { accepts } : {}),
        ...(check ? { check } : {}),
        describe,
        entries: Object.freeze({
            kind: "address-or-map",
            requiresOneOf: Object.freeze(oneOf),
            shape: `an Address, or ${shape} ${stating}`,
            fields: Object.freeze([
                ...(keyed ?
                    [
                        {
                            name: "id",
                            ...TEXT,
                            describe:
                                "Marks a keyed area, in the `P` pattern (`P1`), so a scene's " +
                                "entries, an obstacle's odds and the body can name it as `#P1`.",
                        },
                    ]
                :   []),
                { name: "ref", kind: "address", shape: "an Address", describe: refDescribe },
                ...(cast ?
                    [
                        {
                            name: "name",
                            ...TEXT,
                            describe:
                                "What the game master calls the individual or group here, " +
                                "where it differs from the note's name or no note exists.",
                        },
                    ]
                :   []),
                {
                    name: "text",
                    ...TEXT,
                    describe:
                        cast ?
                            "GM-facing text: a label where no note exists, or a line about the " +
                            "entry; the game master decides what players learn of it."
                        :   "A label where no note exists, or a line about the entry.",
                },
                { name: "role", ...TEXT, describe: roleDescribe },
                ...(cast ?
                    [
                        {
                            name: "count",
                            kind: "nonnegative-integer",
                            shape: "a non-negative whole number",
                            describe:
                                "How many are present; `0` marks a group named but not yet " +
                                "present, and a vague or ranged number goes in `text`.",
                        },
                    ]
                :   []),
            ]),
        }),
    };
}

/**
 * A scene's maps: each a bare Address, or `{ id?, ref?, name?, text? }`. `ref`
 * names a map note, which carries its Foundry Scene, or an image for a plain
 * picture; a bare shortcode names a map note.
 *
 * @returns {DataFieldSpec} The declaration.
 */
function mapLinks() {
    const shape = "`{ id?, ref?, name?, text? }`";
    return {
        name: "maps",
        kind: "list",
        entryKind: "address",
        roleLinks: true,
        shape: `list of Addresses or ${shape}`,
        ref: "map",
        accepts: ["map", "image"],
        assetSystem: true,
        describe:
            "The maps the scene uses; on the adventure scene, the map of the whole adventure.",
        entries: Object.freeze({
            kind: "address-or-map",
            requiresOneOf: Object.freeze(["ref", "name", "text"]),
            shape: `an Address, or ${shape} stating \`ref\`, \`name\` or \`text\``,
            fields: Object.freeze([
                {
                    name: "id",
                    ...TEXT,
                    describe:
                        "The map's anchor id, unique in the note, so an entry or the body can " +
                        "name it as `#id`.",
                },
                {
                    name: "ref",
                    kind: "address",
                    shape: "an Address",
                    describe:
                        "A map note, of any map subtype, or an `image` Address for a plain " +
                        "picture; a bare shortcode names a map note.",
                },
                { name: "name", ...TEXT, describe: "What the game master calls the map here." },
                {
                    name: "text",
                    ...TEXT,
                    describe: "GM-facing text: what the map shows, or how to use it.",
                },
            ]),
        }),
    };
}

/**
 * A cast list: people, groups and forces, each a bare Address or
 * `{ ref?, name?, text?, role?, count? }`. A bare shortcode names a being, and
 * any other type carries its type segment.
 *
 * @param {string} name - The key.
 * @param {string} roleDescribe - What `role` says in this list.
 * @param {string} describe - What the list holds.
 * @returns {DataFieldSpec} The declaration.
 */
function castLinks(name, roleDescribe, describe) {
    return roleLinks({
        name,
        ref: "being",
        cast: true,
        refDescribe:
            "The note the entry names, of any type; a bare shortcode names a being, " +
            "and any other type carries its type segment.",
        roleDescribe,
        describe,
    });
}

/**
 * One of a scene's lists: entries of `{ id?, ref?, text?, condition? }`, plus
 * whatever keys the list adds.
 *
 * @param {string} name - The key on the scene.
 * @param {string} describe - What the list holds.
 * @param {readonly object[]} [extra] - Further keys, after the shared four.
 * @param {readonly string[]} [oneOf] - The keys of which an entry states at
 *   least one.
 * @returns {object} The inner-key declaration.
 */
function sceneEntries(name, describe, extra = [], oneOf = ["ref", "text"]) {
    const keys = ["id?", "ref?", "text?", ...extra.map((key) => `${key.name}?`), "condition?"];
    const shape = `\`{ ${keys.join(", ")} }\``;
    const named = oneOf.map((key) => `\`${key}\``);
    const stating =
        named.length === 2 ?
            `${named.join(", ")} or both`
        :   `${named.slice(0, -1).join(", ")} or ${named.at(-1)}`;
    return {
        name,
        ...LIST,
        shape: `list of ${shape}`,
        describe,
        entries: {
            kind: "map",
            shape: `a map — ${shape}, stating ${stating}`,
            requiresOneOf: oneOf,
            fields: [
                {
                    name: "id",
                    ...TEXT,
                    describe:
                        "The entry's anchor id, unique in the note, so another entry can name " +
                        "it as `#id`; `R`, `T`, `C` and `PZ` ids mark a revelation, a twist, a " +
                        "clue and a puzzle.",
                },
                {
                    ...REF_KEY,
                    describe: "The note, or the anchor in a note, the entry names.",
                },
                {
                    name: "text",
                    ...TEXT,
                    describe:
                        "GM-facing text: the entry in words, an amount included, or a line about " +
                        "the `ref`; the game master decides what players learn of it.",
                },
                ...extra,
                {
                    name: "condition",
                    ...TEXT,
                    describe:
                        "When the entry applies; absent means always, or on completing the " +
                        "scene for a reward.",
                },
            ],
        },
    };
}

/**
 * A scene's objectives: what the scene is for, in the manner of a virtual
 * tabletop's quest log. An objective's `objectives` hold its sub-objectives in
 * the same shape, to {@link MAX_NESTING} levels; the shape check reads the
 * nested list as the objective that holds it.
 *
 * @returns {object} The inner-key declaration.
 */
function objectivesField() {
    const shape =
        "`{ id?, ref?, name?, notes?, gmnotes?, visibility?, objectives?, rewards?, prerequisites? }`";
    return {
        name: "objectives",
        ...LIST,
        shape: `list of ${shape}`,
        describe:
            "What the scene is for, as a quest log lists it; on the adventure scene, the " +
            "adventure-wide objectives, the first naming the adventure's question. Objectives " +
            `nest up to ${MAX_NESTING} levels deep. Whether an objective is achieved is the ` +
            "game master's call, kept in the virtual tabletop.",
        entries: {
            kind: "map",
            shape: `a map — ${shape}, stating \`ref\`, \`name\` or both`,
            requiresOneOf: ["ref", "name"],
            fields: [
                {
                    name: "id",
                    ...TEXT,
                    describe:
                        "The objective's anchor id, unique in the note, so an entry can name it " +
                        "as `#id`; an `R` id marks a revelation the players need to reach.",
                },
                {
                    ...REF_KEY,
                    describe: "The note, or the anchor in a note, the objective is about.",
                },
                {
                    name: "name",
                    ...TEXT,
                    describe: "The objective in a few words, such as `Learn who cut the count`.",
                },
                {
                    name: "notes",
                    ...TEXT,
                    describe:
                        "More about the objective, seen by whoever sees the objective under " +
                        "its `visibility`.",
                },
                {
                    name: "gmnotes",
                    ...TEXT,
                    describe: "Notes for the game master alone, whatever the `visibility`.",
                },
                {
                    name: "visibility",
                    kind: "list",
                    shape: "list of slugs",
                    entries: {
                        kind: "slug",
                        shape: "a slug: lowercase letters and digits, joined by hyphens",
                    },
                    describe:
                        "Who besides the game master sees the objective: each word a class of " +
                        "players, such as an archetype, and `player` for any player. Empty or " +
                        "absent, the objective is the game master's alone.",
                },
                {
                    name: "objectives",
                    kind: "list",
                    shape: "list of objectives",
                    entries: {
                        kind: "map",
                        recursive: true,
                        shape: `an objective, ${shape}`,
                    },
                    describe: `Sub-objectives, each in the objective's own shape, to ${MAX_NESTING} levels.`,
                },
                sceneEntries(
                    "rewards",
                    "What the party gains when the objective is achieved, in the shape of a " +
                        "scene's rewards.",
                ),
                sceneEntries(
                    "prerequisites",
                    "What the objective is built on, in the shape of a scene's prerequisites.",
                ),
            ],
        },
    };
}

/**
 * A `{ ref?, text? }` list under a scene's `environment`.
 *
 * @param {string} name - The key.
 * @param {string} describe - What the list holds.
 * @returns {object} The inner-key declaration.
 */
function refTextList(name, describe) {
    return {
        name,
        ...LIST,
        shape: "list of `{ ref?, text? }`",
        describe,
        entries: {
            kind: "map",
            shape: "a map — `{ ref?, text? }`, stating `ref`, `text` or both",
            requiresOneOf: ["ref", "text"],
            fields: [
                { ...REF_KEY, describe: "The note, or the anchor in a note, the entry names." },
                {
                    name: "text",
                    ...TEXT,
                    describe: "The entry in words, or a line about the `ref`.",
                },
            ],
        },
    };
}

/** The keys of a scenario scene's `environment`. */
const ENVIRONMENT_FIELDS = Object.freeze([
    {
        name: "region",
        kind: "address",
        shape: "a place Address",
        describe: "The region the adventure sits in; absent, the start place's region.",
    },
    {
        name: "when",
        kind: "map",
        shape: "`{ season?, date?, period?, time?, duration? }`",
        describe: "When the adventure begins, and how long it runs in game time.",
        fields: [
            { name: "season", ...TEXT, describe: "The setting's word for the season." },
            {
                name: "date",
                kind: "date",
                shape: "a date in the format of `data.events[].when`",
                describe: "The date the adventure begins, where the setting states one.",
            },
            {
                name: "period",
                ...TEXT,
                describe: "When the adventure falls, in words, for a setting that states no date.",
            },
            { name: "time", ...TEXT, describe: "The time of day the adventure begins." },
            {
                name: "duration",
                kind: "map",
                shape: "`{ days?, hours?, text? }`",
                describe: "How long the adventure runs in game time, not table time.",
                fields: [
                    { name: "days", ...NUM, describe: "The days it runs." },
                    { name: "hours", ...NUM, describe: "The hours it runs, for a shorter span." },
                    { name: "text", ...TEXT, describe: "The span in words." },
                ],
            },
        ],
    },
    {
        name: "travel",
        ...LIST,
        shape: "list of `{ from?, to?, mode?, days?, hours?, text? }`",
        describe: "The journeys the adventure needs that no place note's routes give.",
        entries: {
            kind: "map",
            shape: "a map — `{ from?, to?, mode?, days?, hours?, text? }`",
            fields: [
                {
                    name: "from",
                    ...TEXT,
                    describe: "Where the journey starts: a place Address, or a location's text.",
                },
                {
                    name: "to",
                    ...TEXT,
                    describe: "Where the journey ends: a place Address, or a location's text.",
                },
                {
                    name: "mode",
                    ...TEXT,
                    describe:
                        "How the party travels: foot, horse, cart, boat, ship, sled, or words.",
                },
                { name: "days", ...NUM, describe: "About how many days the journey takes." },
                { name: "hours", ...NUM, describe: "About how many hours a shorter leg takes." },
                {
                    name: "text",
                    ...TEXT,
                    describe: "The distance, the terrain, and hazards or choices on the way.",
                },
            ],
        },
    },
    refTextList("layouts", "The layout of a place, where no map note shows it."),
    {
        name: "conditions",
        kind: "map",
        shape: "`{ weather?, light?, hazards?, supply?, law?, customs?, safety? }`",
        describe: "What the party lives with while the adventure runs.",
        fields: [
            { name: "weather", ...TEXT, describe: "The weather." },
            { name: "light", ...TEXT, describe: "The light, such as a moonless night." },
            refTextList(
                "hazards",
                "Hazards that last across the adventure; a hazard in one scene is an obstacle there.",
            ),
            { name: "supply", ...TEXT, describe: "Food, water and shelter, and where they fail." },
            refTextList("law", "The laws that bear on the adventure."),
            refTextList("customs", "The customs that bear on the adventure."),
            {
                name: "safety",
                ...TEXT,
                allowed: ["safe", "risky", "dangerous"],
                shape: "`safe`, `risky` or `dangerous`",
                describe: "How dangerous the surroundings are.",
            },
        ],
    },
    {
        name: "world",
        kind: "map",
        shape: "`{ situation?, recent?, elsewhere? }`",
        describe: "The state of the world when the adventure begins.",
        fields: [
            { name: "situation", ...TEXT, describe: "The situation, in one or two sentences." },
            refTextList("recent", "Recent events that bear on the adventure."),
            refTextList("elsewhere", "What is happening elsewhere that bears on it."),
        ],
    },
    {
        name: "languages",
        ...LIST,
        shape: "list of `{ lang?, text? }`",
        describe: "The languages spoken, and who speaks them.",
        entries: {
            kind: "map",
            shape: "a map — `{ lang?, text? }`, stating `lang`, `text` or both",
            requiresOneOf: ["lang", "text"],
            fields: [
                { name: "lang", ...TEXT, describe: "A language code `languages:` declares." },
                { name: "text", ...TEXT, describe: "Who speaks it, and what follows from that." },
            ],
        },
    },
    {
        name: "economy",
        kind: "map",
        shape: "`{ currency?, prices?, text? }`",
        describe: "The money and prices the party meets.",
        fields: [
            { name: "currency", ...TEXT, describe: "The money in use, in words." },
            refTextList("prices", "Prices the adventure needs, each amount in `text`."),
            { name: "text", ...TEXT, describe: "Barter, credit and other terms, in words." },
        ],
    },
]);

/**
 * The values every carried thing declares: the four a game reads, the two
 * events of its history, and whether it is the only one of its kind.
 *
 * @type {readonly DataFieldSpec[]}
 */
const GEAR = Object.freeze([
    { name: "weight", ...NUM, describe: "What the thing weighs." },
    { name: "value", ...NUM, describe: "What the thing is worth." },
    { name: "quality", ...NUM, describe: "How well it is made." },
    { name: "durability", ...NUM, describe: "How much wear it takes before it fails." },
    {
        name: "craft",
        kind: "map",
        shape: "a map of crafting inputs",
        describe: "The skills, expense and time needed to make the article.",
        fields: Object.freeze([
            { name: "skill", ...TEXT, describe: "Producer skill shortcode." },
            {
                name: "secondary",
                kind: "list",
                shape: "list of skill shortcodes",
                entries: Object.freeze({ kind: "string", shape: "a skill shortcode" }),
                describe: "Secondary skill shortcodes.",
            },
            {
                name: "cost",
                ...NUM,
                kind: "nonnegative-number",
                nullable: true,
                shape: "a nonnegative finite number or null",
                describe: "Crafting expense in the setting's unit.",
            },
            {
                name: "time",
                ...NUM,
                kind: "nonnegative-number",
                nullable: true,
                shape: "a nonnegative finite number or null",
                describe: "Crafting time in hours.",
            },
        ]),
    },
    {
        name: "made",
        ...EVENT_ADDRESS,
        describe:
            "The event in which the thing was made — `lore-forging`, or one event of a " +
            "note as `place-ironfells#raising`.",
    },
    {
        name: "lost",
        ...EVENT_ADDRESS,
        describe:
            "The event in which the thing was lost — `lore-flood`, or one event of a note " +
            "as `place-ironfells#sack`.",
    },
    {
        name: "unique",
        kind: "boolean",
        shape: "`true` or `false`",
        check: checkUniqueItem,
        describe:
            "`true` for a one-of-a-kind item, such as a named weapon; its note links the " +
            "places and beings involved. Absent, the item is common.",
    },
]);

/** Gear that is counted rather than carried singly. */
const QUANTITY = Object.freeze({
    name: "quantity",
    ...NUM,
    describe: "How many of the thing there are; one when unstated.",
});

/**
 * The charges a mystery or mystical ability holds.
 *
 * @type {readonly DataFieldSpec[]}
 */
const CHARGES = Object.freeze([
    {
        name: "charges.value",
        ...NUM,
        describe: "Charges available now; unset means charges are not used.",
    },
    { name: "charges.max", ...NUM, describe: "Most charges it can hold; unset means no maximum." },
]);

/**
 * Everything `place` asks of a whole note.
 *
 * Three questions about one subject, and they are independent: who governs
 * this inhabited place, what the body states about itself where the note is a
 * body rather than somewhere within one, and whether a settlement's facts
 * meet its table contract. A type declares
 * one whole-note check, so the three are composed here rather than any being
 * folded into another.
 *
 * @param {object} note - The note.
 * @param {object} [opts] - The lint's options, passed through unchanged.
 * @returns {object[]} Findings from all three.
 */
function checkPlace(note, opts) {
    return [
        ...checkGovernment(note),
        ...checkWorldFacts(note, opts),
        ...checkSettlementTables(note, opts),
        ...checkSiteTables(note, opts),
        ...checkPlaceKind(note, opts),
    ];
}

/** Validate a being's authored date using the shared note-date grammar. */
function checkBeingDate(key) {
    return (note, { index } = {}) =>
        parseNoteDate(note.fm?.data?.[key], {
            ...reckoningContext(index),
            field: `data.${key}`,
            file: note.file,
            raw: note.raw,
            keyPath: ["data", key],
        }).findings;
}

/** Geographic activity is stated only by an affiliation without a seat. */
function checkAffiliationRange(note) {
    const data = note.fm?.data ?? {};
    const { seat } = data;
    const empty = (value) =>
        value == null || value === "" || (Array.isArray(value) && value.length === 0);
    if (empty(seat) || !Object.hasOwn(data, "range")) return [];
    return [
        {
            file: note.file,
            ...positionOfFrontmatterPath(note.raw ?? "", ["data", "range"]),
            severity: "error",
            rule: "place.range-with-seat",
            message:
                "`data.range` is permitted only when `data.seat` is empty; a body with a seat states no range",
        },
    ];
}

/** A place's purpose selects one of its own character tags. */
function checkPlacePurpose(note) {
    const value = note.fm?.data?.purpose;
    if (value === undefined || value === null) return [];
    const at = () => ({
        file: note.file,
        ...positionOfFrontmatterPath(note.raw ?? "", ["data", "purpose"]),
        severity: "error",
    });
    const subType = note.fm?.subType;
    if (!["settlement", "site", "structure"].includes(subType))
        return [
            {
                ...at(),
                rule: "place.purpose-subtype",
                message: `data.purpose applies to a settlement, site, or structure; this place is ${subType ?? "untyped"}`,
            },
        ];
    if (!DECLARED_TAGS.placeCharacter.tags.includes(value))
        return [
            {
                ...at(),
                rule: "place.purpose-tag",
                message: `data.purpose ${JSON.stringify(value)} is not a placeCharacter tag; choose one of ${DECLARED_TAGS.placeCharacter.tags.join(", ")}`,
            },
        ];
    if (hasTag(note.fm, value)) return [];
    const tags = note.fm?.tags;
    return [
        {
            ...at(),
            rule: "place.purpose-selected",
            message: `data.purpose ${JSON.stringify(value)} must select one of this place's tags; it carries ${JSON.stringify(tags ?? [])}`,
        },
    ];
}

/* --------------------------------------------------------------------- */
/*  The vocabulary                                                        */
/* --------------------------------------------------------------------- */

/**
 * The declared tag that marks a note as **unfinished**.
 *
 * Named once and referenced from the declaration below, because a second
 * spelling is how the two come apart: rename the tag in `DECLARED_TAGS` and a
 * private copy elsewhere keeps matching the old word, silently.
 *
 * It is a **presentation** fact and nothing more. A draft note compiles,
 * validates, publishes and resolves like any other; only a link *into* it
 * renders marked.
 */
export const DRAFT_TAG = "draft";

/**
 * A note intended for the GM rather than the player-facing outputs.
 *
 * {@link SPOILER_TAG} is the same tag in its `spoiler` spelling.
 */
export { GM_TAG };

/** The `spoiler` spelling of {@link GM_TAG}: a note carrying either is a GM note. */
export const SPOILER_TAG = SPOILER;

/**
 * The tags that **classify** a note, grouped by what they classify.
 *
 * `tags:` holds an open vocabulary of *values*, and most tags belong there: a
 * theme, a region, a working state is the author's own and this build has no
 * opinion about it. A classifying tag is different, because something queries
 * it — a
 * settlement tagged `village` appears in the list of villages and an untagged
 * one does not, so `vilage` does not merely look wrong, it removes the note from
 * an index while the index still renders a table that looks complete.
 *
 * **This list is not a closed set.** An unrecognised tag is legal, because the
 * values are the author's; what is reported is a **near miss** — a tag close
 * enough to a
 * declared one to be a typo of it.
 *
 * **Each group names the types it applies to**, and that scope is what makes the
 * check sound rather than noisy. A place's kinds are only a place's: `azravan`
 * on a faith, `barter` on an economy note and `secret` on three lore notes all
 * sit within a typo's distance of `caravan`, `border` and `sacred`, and not one
 * is a mistake. Checked against every group at once the rule was wrong on every
 * note it touched; scoped to the type it is wrong on none. `types: null` is a
 * group any note may carry.
 *
 * Kind and character are separate groups because one slot could not hold both: a
 * fishing village is a `village` that is `fishing`, and the single-valued field
 * this replaced had to spell it `Fishing Village` as a value of its own.
 *
 * **A group carrying `exclusive` is a single-valued slot**, and that is the one
 * closure a tag vocabulary can make. Its tags are not several things the subject
 * may be at once — they are the alternative answers to one question, so a note
 * naming two of them has named none, and both together are refused as an error.
 * The property is opt-in and changes nothing for a group without it: a place is
 * freely a `port` and a `town`, and `draft` is orthogonal to everything. The
 * value is what the slot is called, for the message a reader gets.
 *
 * **Closure stops at the slot, and deliberately.** A tag outside an exclusive
 * group's list does not fill that group's slot and is not refused for failing
 * to — `tags:` is open and a being tagged `undead` is describing the subject in
 * the author's own words. What is refused is a near miss of a declared value,
 * and two values of one slot; there is no third refusal to make without taking
 * back the openness of the region these tags sit in.
 */
export const DECLARED_TAGS = Object.freeze({
    /** What a place *is*. */
    placeKind: Object.freeze({
        types: ["place"],
        tags: Object.freeze([
            "city",
            "city-state",
            "town",
            "village",
            "settlement",
            "port",
            "fortress",
            "citadel",
            "castle",
            "stronghold",
            "garrison",
            "camp",
            "oasis",
            "waypoint",
            "post",
            "precinct",
            "district",
            "necropolis",
            "hall",
            "capital",
        ]),
    }),
    /** What a place is known for. */
    placeCharacter: Object.freeze({
        types: ["place"],
        tags: Object.freeze([
            "fortified",
            "temple",
            "market",
            "trading",
            "merchant",
            "mining",
            "fishing",
            "naval",
            "military",
            "imperial",
            "provincial",
            "coastal",
            "river",
            "lakeside",
            "hill",
            "mountain",
            "valley",
            "forest",
            "woodland",
            "inland",
            "island",
            "frontier",
            "border",
            "craft",
            "caravan",
            "pilgrimage",
            "holy",
            "sacred",
            "free",
            "ford",
            "portage",
            "pass",
            "well",
        ]),
    }),
    /** A place's scale, where the subtype does not distinguish it. */
    placeScale: Object.freeze({ types: ["place"], tags: Object.freeze(["continent"]) }),
    /** Which kind of body a being belongs to — a station rather than a rank. */
    beingStation: Object.freeze({
        types: ["being"],
        tags: Object.freeze([
            "tradesfolk",
            "common-folk",
            "soldiery",
            "administration",
            "clergy",
            "mages",
            "underworld",
            "dependents",
            "guilded",
            "unguilded",
        ]),
    }),
    /** A note's working state, which any note may carry. */
    state: Object.freeze({ types: null, tags: Object.freeze([DRAFT_TAG]) }),
    /** Who may read a completed note. */
    audience: Object.freeze({ types: null, tags: Object.freeze([GM_TAG, SPOILER_TAG]) }),
});

/**
 * The declared tags a note of this type may carry, flattened.
 *
 * @param {string} type - The note's type.
 * @param {object} [groups] - The grouped declaration.
 * @returns {readonly string[]} The tags, in declaration order.
 */
export function declaredTags(type, groups = DECLARED_TAGS) {
    return Object.freeze(applicableTagGroups(type, groups).flatMap((g) => g.tags));
}

/**
 * The declared groups scoped to this type, in declaration order.
 *
 * The one reading of `types` that the flattened list and the slot check share,
 * so the two can never disagree about which groups a `being` is held to.
 *
 * @param {string} type - The note's type.
 * @param {object} [groups] - The grouped declaration.
 * @returns {object[]} The groups that apply.
 */
export function applicableTagGroups(type, groups = DECLARED_TAGS) {
    return Object.values(groups).filter((g) => !g.types || g.types.includes(type));
}

/**
 * The single-valued slots a note of this type has, in declaration order.
 *
 * A group carrying `exclusive` states alternatives rather than attributes, so a
 * note carrying two of its tags has answered one question twice. Only such a
 * group is returned: the check has nothing to say about a group whose tags
 * genuinely accumulate.
 *
 * @param {string} type - The note's type.
 * @param {object} [groups] - The grouped declaration.
 * @returns {{slot: string, tags: readonly string[]}[]} The slots and their values.
 */
export function exclusiveTagGroups(type, groups = DECLARED_TAGS) {
    return applicableTagGroups(type, groups)
        .filter((g) => g.exclusive)
        .map((g) => ({ slot: g.exclusive, tags: g.tags }));
}

/**
 * Whether a note carries a given tag, however the author wrote it.
 *
 * `tags:` accepts common YAML forms: a single tag
 * may be a scalar rather than a list, a value may carry the leading `#` it is
 * written with in prose, and case and surrounding space are not significant.
 * The spelling of the tag *itself* still is — a near miss is a near miss, and
 * the frontmatter lint is what reports it; nothing here guesses.
 *
 * @param {object|null|undefined} fm - Parsed frontmatter.
 * @param {string} tag - The tag to look for, in its declared spelling.
 * @returns {boolean} Whether the note carries it.
 */
export function hasTag(fm, tag) {
    const raw = fm?.tags;
    if (raw == null) return false;
    const wanted = String(tag).toLowerCase();
    for (const entry of Array.isArray(raw) ? raw : [raw]) {
        if (typeof entry !== "string") continue;
        if (entry.trim().replace(/^#/, "").toLowerCase() === wanted) return true;
    }
    return false;
}

/**
 * Whether a note is tagged as an unfinished **draft**.
 *
 * The one reader of {@link DRAFT_TAG}, so both builds ask the same question of
 * the same field. Presentation only: a draft note is in the packs, in the
 * manifest and on the site exactly as any other, and this decides nothing but
 * whether a link into it renders marked.
 *
 * @param {object|null|undefined} fm - Parsed frontmatter.
 * @returns {boolean} Whether the note carries the `draft` tag.
 */
export function isDraftNote(fm) {
    return hasTag(fm, DRAFT_TAG);
}

/** Whether a note is tagged as a published GM spoiler, in either spelling of the tag. */
export function isGmNote(fm) {
    return hasTag(fm, GM_TAG) || hasTag(fm, SPOILER_TAG);
}

/** The case-sensitive archetypes and their author-facing meanings. */
export const BEING_ARCHETYPES = Object.freeze({
    warrior: "Can hold a line and win a fight.",
    skirmisher: "Fights light — ambush, missile, mobility.",
    infiltrator: "Gets in unseen — locks, stealth, disguise.",
    mage: "Commands arcane practice.",
    cleric: "Commands religious practice and standing.",
    healer: "Treats wounds and illness.",
    scholar: "Reads, researches, and knows things.",
    courtier: "Navigates rank, negotiation, and intrigue.",
    woodsman: "Travels and survives wild country.",
    mariner: "Handles boats and blue water.",
    artisan: "Builds, repairs, and appraises craft work.",
    trader: "Moves goods, values them, and knows markets.",
    commoner: "Fits no more specific archetype; handles ordinary work and daily life.",
    entertainer: "Performs for an audience through acting, music, comedy, or similar arts.",
    guildsperson: "Has professional training, standing, or connections that open doors.",
});

const CULTURE_FIELD = cultureField(checkCultureChoice);
const ITEMS_FIELD = itemsField(checkItems);

/** The recommended words for a setting guide's `data.prologue.type`, which is open. */
const PROLOGUE_TYPES = Object.freeze([
    "bargain",
    "battle",
    "celebration",
    "contest",
    "crime",
    "death",
    "disaster",
    "discovery",
    "journey",
    "judgment",
    "rescue",
    "reunion",
    "rite",
    "work",
]);

/** The recommended words for `data.topothesia.viewpoint`, which is open. */
const TOPOTHESIA_VIEWPOINTS = Object.freeze(["arrival", "omniscient"]);

/** The closed words of `data.topothesia.timeOfDay`. */
const TOPOTHESIA_TIMES = Object.freeze([
    "predawn",
    "dawn",
    "morning",
    "midday",
    "afternoon",
    "dusk",
    "twilight",
    "night",
    "unstated",
]);

/** The recommended words for `data.topothesia.vantage`, which is open. */
const TOPOTHESIA_VANTAGES = Object.freeze([
    "aerial",
    "water",
    "shore",
    "road",
    "gate",
    "street",
    "market",
    "field",
    "interior",
]);

/** The closed words of `data.topothesia.primarySense`. */
const TOPOTHESIA_SENSES = Object.freeze(["sight", "sound", "smell", "touch", "taste"]);

/**
 * A field check that refuses `data.<key>` on a note whose `subType` is not
 * `subType`. A note that leaves the key out passes.
 *
 * @param {string} key - The `data` key.
 * @param {string} subType - The one subType that states it.
 * @param {string} rule - The rule code of the finding.
 * @returns {(note: object) => object[]} The check.
 */
function onlyOnSubType(key, subType, rule) {
    return (note) => {
        const value = note.fm?.data?.[key];
        if (value === undefined || value === null) return [];
        if (String(note.fm?.subType ?? "").toLowerCase() === subType) return [];
        return [
            {
                file: note.file,
                ...positionOfFrontmatterPath(note.raw ?? "", ["data", key], { key: true }),
                severity: "error",
                rule,
                message: `\`data.${key}\` is for ${subType} notes only`,
            },
        ];
    };
}

/** Scope a setting guide's opening field to `settingguide`. */
const settingGuideOnly = (key) => onlyOnSubType(key, "settingguide", "settingguide.opening-scope");

/**
 * Every note type this toolchain compiles, and the closed vocabulary it
 * declares.
 *
 * Taken from the content-format specification, one `### type:` section per
 * entry. Where the specification and the shape notes are authored in today
 * disagree, the specification wins on the **name** — that is what a `data:`
 * key will be called — and the disagreement is recorded on the field rather
 * than resolved silently.
 *
 * @type {Readonly<Record<string, TypeVocabulary>>}
 */
export const NOTE_VOCABULARY = Object.freeze({
    /* ----- actors --------------------------------------------------- */

    being: Object.freeze({
        stubbable: true,
        subTypes: Object.freeze(["npc", "character", "creature"]),
        // Whether an authored `age` disagrees with what `born` and the
        // configured current date compute — see `engine/being-age.mjs`.
        check: (note, context) => [
            ...checkBeingAge(note, context),
            ...checkMovementProfiles(note),
            ...checkPortraitSettings(note, context),
            ...checkSecretMentions(note, context),
        ],
        data: Object.freeze([
            TOKEN_ICON,
            TEMPLATE_PRIORITY,
            MOVEMENT_PROFILE_FIELD,
            { name: "archetypes", ...TEXT_LIST, describe: "Archetypal behaviors the being fits." },
            { name: "occupation", ...TEXT, describe: "What the being does for a living." },
            {
                name: "occupationNote",
                ...LINK,
                ref: "being",
                accepts: ["being"],
                check: checkOccupationChoice,
                describe: "An occupation template, as a being note of subType npc.",
            },
            {
                name: "tarona",
                ...TEXT,
                allowed: BEING_TARONA,
                describe:
                    `The being's station among the Vedyari: one of ${wordList(BEING_TARONA)}. ` +
                    "Absent, the being has no recorded station.",
            },
            {
                ...ITEMS_FIELD,
                describe:
                    "The items the being has, each an entry that names an item note by `model` " +
                    "or defines an item inline with `name` and `kind`.",
            },
            {
                name: "lore",
                ...LINKS,
                ref: "lore",
                accepts: ["lore"],
                describe:
                    "Lore concerning this being — the law it lives under, the customs it is " +
                    "subject to, the traditions it was raised in.",
            },
            {
                ...CULTURE_FIELD,
                describe: "The being's primary culture, as a culture lore note.",
            },
            {
                name: "homes",
                ...LINKS,
                shape: "a list of place Addresses or spoiler references",
                secretReference: true,
                entries: SECRET_LINK,
                ref: "place",
                accepts: ["place"],
                describe:
                    "Places the being calls home; a spoiler reference is omitted from the spoiler-free view.",
            },
            {
                name: "affiliations",
                ...STANDINGS,
                describe:
                    "Bodies the being belongs to, keyed by Address, each entry holding the " +
                    "standing it holds there — `rank`, a level on that body's own ladder, " +
                    "and `office`, a post that body names. Ordinary members require a rank; " +
                    "a declared officeholder may omit it and holds the post by appointment. " +
                    "A `secret: true` entry is marked as a spoiler and left out of the spoiler-free view.",
            },
            {
                name: "socialTies",
                kind: "map",
                keyKind: "address",
                accepts: SOCIAL_TIE_TARGET_TYPES,
                terms: SOCIAL_TIES,
                shape: "a map keyed by Address",
                values: Object.freeze({
                    kind: "string",
                    shape: `a tie — ${SOCIAL_TIES.map(({ term }) => term).join(", ")}`,
                }),
                check: checkSocialTies,
                describe: `Defining ties directed from this being to others: ${SOCIAL_TIES.map(({ term, meaning }) => `\`${term}\` (${meaning})`).join("; ")}`,
            },
            {
                name: "gender",
                ...TEXT,
                allowed: BEING_GENDERS,
                describe:
                    `One of ${wordList(BEING_GENDERS)}. ` +
                    "`none` says the being has no gender; an absent field says its " +
                    "gender is unrecorded. See [a being's look](format-details.md#a-beings-look) " +
                    "for what each word means.",
            },
            {
                name: "species",
                ...LINK,
                ref: "lore",
                accepts: ["lore"],
                describe: "The being's species, as a lore note.",
            },
            {
                name: "born",
                ...TEXT,
                check: checkBeingDate("born"),
                describe:
                    "When the being was born — a date, or `unknown` where the birth is " +
                    "unrecorded. Absent, the being was never born.",
            },
            {
                name: "died",
                ...TEXT,
                check: checkBeingDate("died"),
                describe:
                    "When the being died — a date, or `unknown` where the death is " +
                    "unrecorded. Absent, the being is alive.",
            },
            // Ahead of `height` and behind the dates, because it opens the
            // appearance clause: a composed row stands where its group's first
            // field is declared, so the two dates read before the clause
            // whether or not a note states an age.
            {
                name: "age",
                ...TEXT,
                describe:
                    "Age in years, stated only to override what `born` says — `34`, or `~34` " +
                    "for an estimate. Unstated beside a dated `born` it is computed; unstated " +
                    "beside an unknown or absent `born` the age is unknown.",
            },
            {
                name: "ageYears",
                ...NUM,
                describe:
                    "Written by the compiler beside an `age` estimate — the `~` stripped, " +
                    "the magnitude alone. A note never authors this.",
            },
            {
                name: "height",
                shape: "meters or feet and inches",
                kind: "string",
                check: (note) => checkBeingMeasurement(note, "height", parseBeingHeight),
                describe: "Height in meters or feet and inches.",
            },
            {
                name: "weight",
                shape: "kilograms or pounds",
                kind: "string",
                check: (note) => checkBeingMeasurement(note, "weight", parseBeingWeight),
                describe: "Body weight in kilograms or pounds.",
            },
            {
                name: "frame",
                ...TEXT,
                allowed: BEING_FRAMES,
                describe:
                    `Relative frame — one of ${wordList(BEING_FRAMES)}. ` +
                    "See [a being's look](format-details.md#a-beings-look) for what each word means.",
            },
            lookField("appearance.eye_color", "Eye color"),
            lookField("appearance.hair_color", "Hair color"),
            lookField("appearance.skin_color", "Skin color"),
            lookField("appearance.hair_texture", "Hair texture"),
            lookField("appearance.hair_style", "How the hair is worn"),
            lookField("appearance.facial_hair", "Facial hair, where the being has any"),
            lookField("appearance.face_shape", "The shape of the face"),
            lookField("appearance.ears", "The shape of the ears"),
            {
                name: "appearance.gill_slits",
                kind: "integer",
                shape: "a nonnegative whole number",
                describe:
                    "Visible breathing openings per side at the sides of the neck or body, for air or water; 0 means none.",
                check: (note) => {
                    const count = note?.fm?.data?.appearance?.gill_slits;
                    if (count === undefined || (Number.isSafeInteger(count) && count >= 0))
                        return [];
                    return [
                        {
                            file: note.file,
                            ...positionOfFrontmatterPath(note.raw ?? "", [
                                "data",
                                "appearance",
                                "gill_slits",
                            ]),
                            severity: "error",
                            rule: "frontmatter.data-field-shape",
                            message:
                                "`data.appearance.gill_slits` must be a nonnegative whole number",
                        },
                    ];
                },
            },
            lookField("appearance.nose", "The feature at the center of the face"),
            lookField("appearance.brow", "The brow"),
            lookField("appearance.mouth", "The mouth"),
            {
                ...lookField("appearance.complexion", "The skin's condition"),
                ...COMPLEXION_LIST,
                required: true,
                describe:
                    `The skin's condition, as a list of ${wordList(lookValues("appearance.complexion"))}: ` +
                    "`[weathered, freckled]`, `[clear]` for unremarked skin, or `[]` where no " +
                    "condition is established. Required once a being states an appearance; a " +
                    "single word outside a list is an error. See " +
                    "[a being's look](format-details.md#a-beings-look) for what each word means.",
            },
            {
                name: "portrait.prompt",
                ...TEXT,
                check: (note, context) => checkPortraitPrompt(note, context),
                describe:
                    "The exact text the being's portrait was generated from, present only once a " +
                    "portrait exists. A note without `portrait` has no portrait yet and is valid. " +
                    "See [a being's portrait](format-details.md#a-beings-portrait).",
            },
            {
                name: "portrait.negativePrompt",
                ...TEXT,
                describe:
                    "The separate negative text used for the portrait, when its model has one.",
            },
            {
                name: "portraitSettings.model",
                ...TEXT,
                allowed: ["flux-dev", "flux2-pro", "sdxl"],
                describe: "The portrait prompt's model style: `flux-dev`, `flux2-pro`, or `sdxl`.",
            },
            {
                name: "portraitSettings.extras",
                ...TEXT_LIST,
                describe: "Additional visible prompt details, in order.",
            },
            {
                name: "portraitSettings.seed",
                ...TEXT,
                shape: "a nonblank string or finite number",
                describe:
                    "The seed for the portrait's age detail, as a nonblank string or finite number.",
            },
            {
                name: "portraitSettings.ageBand",
                ...TEXT,
                allowed: ["youth", "adult", "middle", "elder"],
                describe:
                    "The subject's age band for the portrait: `youth`, `adult`, `middle`, or `elder`.",
            },
            {
                name: "appearance.extra_features",
                ...TEXT_LIST,
                check: (note) => checkExtraFeatures(note, BEING_LOOK_VOCABULARY),
                describe:
                    "The visible physical marks no word covers, each a short plain description " +
                    "of one: `a burn scar on the left forearm`, `a missing finger`. An entry " +
                    "stating a hair, eye or skin color or a skin condition, gear or clothing, a " +
                    "voice, behavior or manner, an impression, handedness, sterility or an " +
                    "apparent age is an error, as is any punctuation but a hyphen or apostrophe " +
                    "inside a word. See [a being's look](format-details.md#a-beings-look).",
            },
        ]),
    }),

    cohort: Object.freeze({
        stubbable: true,
        subTypes: Object.freeze([]),
        check: checkCohortData,
        data: Object.freeze([TOKEN_ICON, TEMPLATE_PRIORITY, ...COHORT_FIELDS]),
    }),

    vehicle: Object.freeze({
        stubbable: true,
        subTypes: null,
        check: (note, context) => [
            ...checkVehicleData(note, context),
            ...checkMovementProfiles(note),
            ...checkVehicleAppearance(note),
            ...checkVehiclePortrait(note, context),
        ],
        data: Object.freeze([
            TOKEN_ICON,
            TEMPLATE_PRIORITY,
            MOVEMENT_PROFILE_FIELD,
            ...Object.entries(VEHICLE_LOOK_VOCABULARY).map(([key, words]) => ({
                name: `appearance.${key}`,
                kind: "string",
                shape: "A vehicle look word.",
                describe: words.map(({ value, meaning }) => `\`${value}\`: ${meaning}`).join(" "),
            })),
            {
                name: "appearance.extra_features",
                kind: "list",
                entryKind: "string",
                shape: "A list of visible details.",
                describe:
                    "Short plain descriptions of visible physical details, including colors, condition, sail details, hull count, wheels, and runners.",
            },
            {
                ...ITEMS_FIELD,
                describe: "The vehicle's items, with the same entry fields as a being's items.",
            },
            {
                name: "portrait.prompt",
                ...TEXT,
                describe: "The stored positive prompt for the vehicle picture.",
            },
            {
                name: "portrait.negativePrompt",
                ...TEXT,
                describe: "The stored negative channel when the style uses one.",
            },
            {
                name: "portraitSettings.model",
                ...TEXT,
                describe: "The picture style: `flux-dev`, `flux2-pro`, or `sdxl`.",
            },
            {
                name: "portraitSettings.seed",
                ...TEXT,
                shape: "a nonblank string or finite number",
                describe: "The seed for the picture view.",
            },
            {
                name: "portraitSettings.extras",
                ...TEXT_LIST,
                describe: "Additional visible prompt details.",
            },
            {
                name: "portraitSettings.view",
                ...TEXT,
                allowed: ["side", "three-quarter"],
                describe: "Optional vehicle view: `side` or `three-quarter`.",
            },
            ...VEHICLE_FIELDS,
        ]),
    }),

    /* ----- items ---------------------------------------------------- */

    affiliation: Object.freeze({
        stubbable: true,
        // A body's rank floor, whether it reaches a culture at all — a body
        // reaching none puts its ranks, offices and language in no culture's
        // glossary — and its own glossary.
        check: (note, context) => [
            ...checkSettlementTables(note, context),
            ...checkPolityCurrencyRequired(note, context),
            ...checkAffiliationRankFloor(note, context),
            ...checkAffiliationReach(note, context),
            ...checkGlossary(note, context),
        ],
        subTypes: Object.freeze([
            "guild",
            "order",
            "polity",
            "faithtradition",
            "arcanetradition",
            "spirittradition",
            "lineage",
            "venture",
            "criminal",
            "governmental",
            "fellowship",
        ]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            EVENTS_FIELD,
            ENGLISH_NAME_FIELD,
            {
                name: "epithet",
                ...TEXT,
                describe: "The by-name it is known by — a god's, an order's, a company's.",
            },
            {
                name: "symbol",
                ...TEXT,
                describe:
                    "Its emblem in words: a feather atop a golden scale, a chisel carving " +
                    "a star.",
            },
            {
                name: "governance.model",
                ...TEXT,
                describe: "How the affiliation is governed, where it is.",
            },
            {
                name: "governance.summary",
                ...TEXT,
                describe: "A sentence on how the governance actually works.",
            },
            {
                name: "governance.ranks",
                ...LIST,
                shape: "list of `{ level, title, description, lore? }`",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a map — `{ level, title, description, lore? }`",
                    fields: RUNG_FIELDS,
                }),
                // A rung is `{level, title, description}` with an optional
                // `lore`. The shape check sees a list and stops there, so the
                // rungs inside it are checked here — a ladder is what a being's
                // `rank` indexes into, and an incomplete rung resolves to a
                // standing with no name.
                check: checkRankLadder,
                // Each rung takes a row of its own, labelled and anchored by
                // its title, ordered by level — the ladder's parallel to
                // `governance.offices`' `roster`.
                ranks: true,
                describe:
                    "The ladder of standings the body confers: level 0 for those it excludes " +
                    "and level 1 for its members, both required, and higher rungs only where " +
                    "the body has them.",
            },
            {
                name: "governance.offices",
                kind: "map",
                shape: "a map of named offices",
                values: Object.freeze({
                    kind: "scalar-or-map",
                    shape: "a description, or `{ description, heldBy?, holders? }`",
                    fields: OFFICE_FIELDS,
                }),
                // A map of named posts: each takes a row of its own, labelled
                // by the post and anchored by it, so the description a body
                // declares is a destination a being's `office` can link to.
                roster: true,
                check: checkDatedOffices,
                describe:
                    "Named offices, each with a description, a holder rung and optional dated holders.",
            },
            {
                name: "seat",
                ...SECRET_LINK,
                ref: "place",
                accepts: ["place"],
                describe:
                    "Where the affiliation's authority sits: a place note, or on a polity the bare shortcode of a row in its own `data.settlements`, which is read before any note. A seat row has a null `tributeTo`.",
            },
            {
                name: "range",
                ...LINKS,
                ref: "place",
                accepts: ["place"],
                check: checkAffiliationRange,
                describe:
                    "Places the affiliation is active in; optional and permitted only when `data.seat` is empty. It states neither a seat nor political subordination.",
            },
            { ...populationField("population"), describe: "How many members it counts." },
            {
                ...populationField("territorial_population"),
                describe:
                    "A polity's territorial population, separate from its membership; required with a seat, a governed settlement, or subordinate polities, and not with a null seat alone. Listed settlements must not exceed it, and towns, cities, and metropolises must meet the configured urban-share limit. Complete mode instead requires the listed total within five percent.",
            },
            SETTLEMENTS_FIELD,
            SETTLEMENT_MODE_FIELD,
            POLITY_DESIGNATION_FIELD,
            {
                name: "economy",
                ...LINKS,
                accepts: ["affiliation", "lore"],
                describe: "What its economic life runs on — currencies, banking bodies, goods.",
            },
            {
                name: "currency",
                ...LIST,
                shape: "list of `{ address, code?, par?, denominations?, comments? }`, or one `{ none }`",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a currency used — `{ address, code?, par?, denominations?, comments? }` or `{ none }`",
                    fields: POLITY_CURRENCY_FIELDS,
                }),
                // Called through a closure: the checks reach this module
                // through the Address reader, so their binding is read when
                // a note is checked, not when the vocabulary is built.
                check: (note, context) => checkPolityCurrency(note, context),
                describe:
                    "The currencies a polity uses, each naming its currency note, with the polity's own par only for a coin whose worth differs and the two-capital-letter code of its own coin; or one `{ none }` entry saying what it uses in place of coin. Only a polity states it. A par is a recommendation a game master may change for local conditions.",
            },
            {
                name: "lore",
                ...LINKS,
                ref: "lore",
                accepts: ["lore"],
                describe:
                    "Lore concerning it — the peoples it draws on, the god a faith " +
                    "venerates, its law, its calendar.",
            },
            {
                name: "parents",
                ...LINKS,
                ref: "affiliation",
                accepts: ["affiliation"],
                describe: "Affiliations it is subordinate to.",
            },
            {
                ...CULTURE_FIELD,
                describe: "The people this affiliation belongs to, as a culture lore note.",
            },
            GLOSSARY_FIELD,
            {
                name: "relations",
                kind: "map",
                keyKind: "address",
                ref: "affiliation",
                accepts: ["affiliation"],
                shape: "a map keyed by Address",
                values: Object.freeze({
                    kind: "string",
                    allowed: AFFILIATION_STANDINGS,
                    shape: `a standing — ${AFFILIATION_STANDINGS.join(", ")}`,
                }),
                describe: "Standing with other affiliations — aligned, unaligned, rival, nemesis.",
            },
        ]),
    }),

    affliction: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        subTypes: Object.freeze(["disease", "poisontoxin", "maladiction"]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            ...ITEM_NOTE_FIELDS,
            { name: "transmission", ...TEXT, describe: "How it passes from one host to another." },
            {
                name: "outcome",
                ...TEXT,
                describe: "Where it ends once it has run its course — `death` or `cured`.",
            },
            { name: "healingRate", ...NUM, describe: "How readily a healing test goes well." },
            { name: "contagionIndex", ...NUM, describe: "How contagious it is." },
            {
                name: "outcomeTraumas",
                ...TEXT,
                describe: "Expression returning the traumas recovery leaves behind.",
            },
            {
                name: "onsetDurationFormula",
                ...TEXT,
                describe: "Roll formula for the delay between contraction and onset.",
            },
            {
                name: "onsetDurationBase",
                ...NUM,
                describe: "That delay in seconds, stated outright instead of rolled.",
            },
            {
                name: "healingCheckDurationFormula",
                ...TEXT,
                describe: "Roll formula for the interval between healing checks.",
            },
            {
                name: "healingCheckDurationBase",
                ...NUM,
                describe: "That interval in seconds, stated outright instead of rolled.",
            },
            {
                name: "resolutionDurationFormula",
                ...TEXT,
                describe: "Roll formula for the time from onset to resolution.",
            },
            {
                name: "resolutionDurationBase",
                ...NUM,
                describe: "That time in seconds, stated outright instead of rolled.",
            },
        ]),
    }),

    armorgear: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        // Quantity is always one, so the specification refuses the key rather
        // than defaulting it.
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            ...ITEM_NOTE_FIELDS,
            ...GEAR,
            { name: "armorType", ...TEXT, describe: "The armor's class." },
            { name: "material", ...TEXT, describe: "What the armor is made of." },
            {
                name: "detailMaterial",
                ...TEXT,
                describe: "Material detail shown on the page.",
            },
        ]),
    }),

    armorlocation: Object.freeze({
        stubbable: true,
        subTypes: null,
        data: Object.freeze([TEMPLATE_PRIORITY]),
    }),

    attribute: Object.freeze({
        stubbable: true,
        data: Object.freeze([TEMPLATE_PRIORITY]),
    }),

    concoctiongear: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        subTypes: Object.freeze(["mundane", "exotic", "elixir"]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            ...ITEM_NOTE_FIELDS,
            ...GEAR,
            QUANTITY,
            {
                name: "potency",
                ...TEXT,
                describe: "Potency — `na`, `mild`, `strong` or `great`.",
            },
            { name: "strength", ...NUM, describe: "Strength; the higher, the stronger." },
        ]),
    }),

    containergear: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            ...ITEM_NOTE_FIELDS,
            ...GEAR,
            { name: "capacity", ...NUM, describe: "How much it holds." },
        ]),
    }),

    miscgear: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        data: Object.freeze([TEMPLATE_PRIORITY, ...ITEM_NOTE_FIELDS, ...GEAR, QUANTITY]),
    }),

    mystery: Object.freeze({
        stubbable: true,
        subTypes: Object.freeze(["boon", "boost", "fate", "grace", "birthsign", "other", "piety"]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            {
                name: "assocSkill",
                ...LINK,
                ref: "skill",
                accepts: ["skill"],
                describe: "The skill it is associated with.",
            },
            {
                name: "assocAffiliation",
                ...LINK,
                ref: "affiliation",
                accepts: ["affiliation"],
                describe: "The affiliation it is associated with.",
            },
            {
                name: "skillAptitudes",
                kind: "map",
                keyKind: "shortcode",
                keySelector: "subType",
                shape: "a map keyed by Shortcode or subType selector",
                values: Object.freeze({ kind: "number", shape: "a number" }),
                describe:
                    "Bonuses and penalties, each naming a skill or a `subType:<skill-subtype>`.",
            },
            { name: "level", ...NUM, describe: "The magnitude of the mystery." },
            ...CHARGES,
        ]),
    }),

    mysticalability: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        subTypes: Object.freeze([
            "spiritrite",
            "spiritaction",
            "spiritpower",
            "ritualaction",
            "divineincantation",
            "arcaneincantation",
            "arcanetalent",
            "spirittalent",
            "alchemy",
            "divination",
        ]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            ...ITEM_NOTE_FIELDS,
            {
                name: "assocSkill",
                ...LINK,
                ref: "skill",
                accepts: ["skill"],
                describe: "The skill it is associated with.",
            },
            {
                name: "assocAffiliation",
                ...LINK,
                ref: "affiliation",
                accepts: ["affiliation"],
                describe: "The affiliation it is associated with.",
            },
            { name: "masteryLevel", ...NUM, describe: "Mastery before any modifier." },
            { name: "level", ...NUM, describe: "The magnitude of the ability." },
            ...CHARGES,
        ]),
    }),

    projectilegear: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        subTypes: Object.freeze(["none", "arrow", "bolt", "bullet", "dart", "other"]),
        data: Object.freeze([TEMPLATE_PRIORITY, ...ITEM_NOTE_FIELDS, ...GEAR, QUANTITY]),
    }),

    skill: Object.freeze({
        stubbable: true,
        // A language note's words, held to the master word classes and to what
        // the note declares, and its register, sounds and cognates held to
        // what they name; no other skill states them.
        check: (note, context) => [
            ...checkLanguageWords(note, context),
            ...checkLanguageData(note, { ...context, types: Object.keys(NOTE_VOCABULARY) }),
        ],
        subTypes: Object.freeze([
            "social",
            "nature",
            "craft",
            "lore",
            "language",
            "script",
            "mystical",
            "physical",
            "combat",
            "combattechnique",
        ]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            { name: "masteryLevel", ...NUM, describe: "Mastery before any modifier." },
            {
                name: "parent",
                ...LINK,
                ref: "skill",
                accepts: ["skill"],
                noteOnly: true,
                describe: "The skill this one specializes.",
            },
            NAMES_FIELD,
            FAMILY_FIELD,
            ABBREVIATION_FIELD,
            CORE_FIELD,
            ...WORD_DATA_FIELDS,
            ...LANGUAGE_DATA_FIELDS,
            {
                name: "emphasis",
                kind: "string",
                shape: "`words`, `rubric` or `overline`",
                allowed: LANGUAGE_EMPHASES,
                check: checkLanguageEmphasis,
                describe:
                    "How the language marks a stressed word, over its script's `emphasis`: " +
                    "`rubric` or `overline` sets `*…*` and `**…**` so in a run of the language, " +
                    "and `words` marks it with a word, so either is a finding. Only a skill of " +
                    "`subType: language` states it.",
            },
            {
                name: "script",
                kind: "map",
                shape: "a map — `{ fonts, emphasis, direction? }`",
                check: checkScriptField,
                fields: Object.freeze([
                    {
                        name: "fonts",
                        kind: "list",
                        shape: "list of installed faces' slugs",
                        required: true,
                        entries: Object.freeze({
                            kind: "string",
                            shape: "an installed face's slug",
                        }),
                        describe:
                            "The faces the script is written in, by the slug `font=` names them by. " +
                            "A face belongs to one script.",
                    },
                    {
                        name: "emphasis",
                        kind: "string",
                        shape: "`rubric` or `overline`",
                        allowed: EMPHASIS_CONVENTIONS,
                        required: true,
                        describe:
                            "How the script marks a stressed word: `rubric` sets it in red, " +
                            "`overline` draws a line above it. It sets `.emph` and accepted English emphasis inside a " +
                            "run in one of its faces, unless the run's language states its own " +
                            "`emphasis`.",
                    },
                    {
                        name: "direction",
                        kind: "string",
                        shape: "`vertical-rl`",
                        allowed: SCRIPT_DIRECTIONS,
                        describe:
                            "How the script is written: `vertical-rl` is columns, top to bottom, " +
                            "read from the right, which a `scroll` fence and a verse div set. A " +
                            "script stating none is written in lines.",
                    },
                ]),
                describe:
                    "A script note's faces, how it marks emphasis and the direction it is " +
                    "written in. Only a skill of `subType: script` states it.",
            },
        ]),
    }),

    trauma: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        subTypes: Object.freeze([
            "injury",
            "fear",
            "morale",
            "pall",
            "psycond",
            "physcond",
            "auralshock",
            "fatigue",
            "infection",
            "shock",
            "coma",
        ]),
        data: Object.freeze([
            TEMPLATE_PRIORITY,
            ...ITEM_NOTE_FIELDS,
            {
                name: "healingCheckDurationFormula",
                ...TEXT,
                describe: "Roll formula for the interval between healing checks.",
            },
            {
                name: "healingCheckDurationBase",
                ...NUM,
                describe: "That interval in seconds, stated outright instead of rolled.",
            },
            {
                name: "bloodLossAdvanceDurationFormula",
                ...TEXT,
                describe: "Roll formula for the interval between blood-loss advances.",
            },
            {
                name: "bloodLossAdvanceDurationBase",
                ...NUM,
                describe: "That interval in seconds. Setting it is what makes the wound bleed.",
            },
            {
                name: "courseDurationFormula",
                ...TEXT,
                describe: "Roll formula for the interval between course tests.",
            },
            {
                name: "courseDurationBase",
                ...NUM,
                describe: "That interval in seconds, stated outright instead of rolled.",
            },
        ]),
    }),

    weapongear: Object.freeze({
        stubbable: true,
        check: checkItemNote,
        // No `subTypes`, deliberately: SoHL distinguishes a weapon's uses with
        // strike modes rather than by kind, and HM3's document type follows
        // from which of those a note describes.
        data: Object.freeze([TEMPLATE_PRIORITY, ...ITEM_NOTE_FIELDS, ...GEAR]),
    }),

    /* ----- core documents ------------------------------------------- */

    doc: Object.freeze({
        stubbable: true,
        // A genre is all this field carries: what kind of page
        // it is, never who reads it. An audience term alongside them would give
        // a developer how-to two valid values and no rule for choosing.
        //
        // `userguide` and `howto`, not `user-guide` and `how-to`: a subType is
        // held to the address charset, and a segment carries no hyphen.
        subTypes: Object.freeze([
            "rules",
            "userguide",
            "reference",
            "howto",
            "concept",
            "settingguide",
            "racialguide",
            "chargen",
            POST_SUBTYPE,
        ]),
        // Setting guides, racial guides and character creation companions name
        // their culture.
        // Posts state the publication day and author.
        check: (note, context) => {
            const cultureFindings = checkCultureSubType(note, context);
            return [
                ...checkCitedPopulations(note, context),
                ...cultureFindings,
                ...checkChargen(note, context).filter(
                    (finding) => finding.rule !== "chargen.culture" || cultureFindings.length === 0,
                ),
                ...checkPostFields(note),
            ];
        },
        data: Object.freeze([
            ...ENCODING_NOTE_FIELDS.map((field) =>
                field.name === "script" ? { ...field, check: checkEncodingScript } : field,
            ),
            {
                name: "guide",
                ...LINK,
                ref: "doc",
                accepts: ["doc"],
                describe: "The setting guide or racial guide for this culture.",
            },
            {
                name: "origins",
                ...LIST,
                shape: "list of origins",
                describe: "Character creation origins and their places.",
                entries: {
                    kind: "map",
                    shape: "an origin",
                    fields: [
                        {
                            name: "key",
                            ...TEXT,
                            required: true,
                            describe: "Stable local key unique within this companion's origins.",
                        },
                        {
                            name: "place",
                            ...LINK,
                            ref: "place",
                            accepts: ["place"],
                            required: true,
                            describe: "The place that supplies the origin's underlying facts.",
                        },
                        {
                            name: "name",
                            ...TEXT,
                            describe: "An optional display label. Defaults to the place's name.",
                        },
                    ],
                },
            },
            {
                name: "tables",
                ...LIST,
                shape: "list of tables",
                describe: "Character creation choice and weighted tables.",
                entries: {
                    kind: "map",
                    shape: "a table",
                    fields: [
                        {
                            name: "key",
                            ...TEXT,
                            required: true,
                            describe: "Stable local key unique within this companion's tables.",
                        },
                        {
                            name: "kind",
                            ...TEXT,
                            allowed: ["origin", "household", "occupation"],
                            required: true,
                            describe:
                                "Whether rows select origins, household livelihoods or character occupations.",
                        },
                        {
                            name: "purpose",
                            ...TEXT,
                            allowed: ["population", "adventurer"],
                            describe:
                                "What the distribution represents. Required for a weighted table.",
                        },
                        {
                            name: "die",
                            kind: "number",
                            shape: "a positive integer",
                            describe:
                                "Die size equaling the sum of the row weights. Omit for a choice list.",
                        },
                        {
                            name: "when",
                            kind: "map",
                            shape: "an origin condition",
                            describe: "The local origin to which this whole table applies.",
                            fields: [
                                {
                                    name: "origin",
                                    ...TEXT,
                                    required: true,
                                    describe: "A key from this companion's origins.",
                                },
                            ],
                        },
                        {
                            name: "rows",
                            ...LIST,
                            required: true,
                            shape: "list of rows",
                            describe:
                                "Nonempty selections in authored order, shared by picking and rolling.",
                            entries: {
                                kind: "map",
                                shape: "a row",
                                fields: [
                                    {
                                        name: "ref",
                                        ...TEXT,
                                        required: true,
                                        describe:
                                            "A local origin key, or an occupation key in the selected culture.",
                                    },
                                    {
                                        name: "weight",
                                        kind: "number",
                                        shape: "a positive integer",
                                        describe:
                                            "The number of die results assigned to this row. Omit for a choice list.",
                                    },
                                ],
                            },
                        },
                    ],
                },
            },
            CONCEPTS_FIELD,
            CONCEPTS_CORE_FIELD,
            POST_DATE_FIELD,
            POST_AUTHOR_FIELD,
            {
                ...CULTURE_FIELD,
                describe:
                    "The culture a setting guide or racial guide introduces or a character creation companion serves, " +
                    "as a culture lore note. Required on `settingguide`, `racialguide` and `chargen`.",
            },
            {
                name: "theme",
                ...TEXT,
                check: settingGuideOnly("theme"),
                describe:
                    "Setting guide only: the single concept a setting guide is told through, in one plain " +
                    "sentence. It frames the guide and does not sum up the people.",
            },
            {
                name: "prologue",
                kind: "map",
                check: settingGuideOnly("prologue"),
                shape: "a map — `{ type?, synopsis?, question? }`",
                fields: Object.freeze([
                    {
                        name: "type",
                        ...TEXT,
                        describe:
                            "What kind of thing happens in the scene. Any word is accepted. " +
                            "Use one of these where it applies: " +
                            `${PROLOGUE_TYPES.join(", ")}.`,
                    },
                    {
                        name: "synopsis",
                        ...TEXT,
                        describe: "Who does what in the scene, without explanation.",
                    },
                    {
                        name: "question",
                        ...TEXT,
                        describe: "What the reader most wants to know when the scene ends.",
                    },
                ]),
                describe:
                    "Setting guide only: the short scene that opens a setting guide, described so that guides " +
                    "can be compared.",
            },
            {
                name: "topothesia",
                kind: "map",
                check: settingGuideOnly("topothesia"),
                shape: "a map — `{ synopsis?, viewpoint?, timeOfDay?, vantage?, primarySense? }`",
                fields: Object.freeze([
                    {
                        name: "synopsis",
                        ...TEXT,
                        describe: "What the description shows, in a sentence or two.",
                    },
                    {
                        name: "viewpoint",
                        ...TEXT,
                        describe:
                            "Who sees the place. Any word is accepted. Use one of these where " +
                            `it applies: ${TOPOTHESIA_VIEWPOINTS.join(", ")}.`,
                    },
                    {
                        name: "timeOfDay",
                        kind: "string",
                        allowed: TOPOTHESIA_TIMES,
                        shape: `one of ${TOPOTHESIA_TIMES.join(", ")}`,
                        describe: "The time of day when the description begins.",
                    },
                    {
                        name: "vantage",
                        ...TEXT,
                        describe:
                            "Where the place is seen from. Any word is accepted. Use one of " +
                            `these where it applies: ${TOPOTHESIA_VANTAGES.join(", ")}.`,
                    },
                    {
                        name: "primarySense",
                        kind: "string",
                        allowed: TOPOTHESIA_SENSES,
                        shape: `one of ${TOPOTHESIA_SENSES.join(", ")}`,
                        describe: "The sense that leads the description.",
                    },
                ]),
                describe:
                    "Setting guide only: the sensory description of the place that opens a setting guide's " +
                    "overview, described so that guides can be compared.",
            },
            {
                name: "sounds",
                kind: "map",
                shape: "a map — `{ letters?, marks? }`",
                fields: GUIDE_SOUND_FIELDS,
                check: checkGuideSounds,
                describe:
                    "A spelling guide's letters and the marks written on them, for every " +
                    "tongue of the setting: each letter row's `tongue` names the language notes " +
                    "that write it.",
            },
            {
                name: "metres",
                kind: "list",
                shape: "list of `{ name, beats, kind }`",
                check: checkMetresField,
                entries: Object.freeze({
                    kind: "map",
                    shape: "a map — `{ name, beats, kind }`",
                    fields: Object.freeze([
                        {
                            name: "name",
                            ...TEXT,
                            required: true,
                            describe:
                                "What a verse div's `scan=` names the metre by: lowercase " +
                                "letters, digits and `-`, unique in the package.",
                        },
                        {
                            name: "beats",
                            kind: "integer",
                            shape: "a whole number above zero",
                            required: true,
                            describe: "The beats of one line.",
                        },
                        {
                            name: "kind",
                            kind: "string",
                            allowed: METRE_KINDS,
                            shape: `one of ${METRE_KINDS.join(", ")}`,
                            required: true,
                            describe:
                                "How the beats are counted: `accentual`, one beat for each " +
                                "stressed syllable the shared pronunciation guide and the beat " +
                                "convention give.",
                        },
                    ]),
                }),
                describe:
                    "The metres a verse div's `scan=` names. A div that states one is " +
                    "warned at each line that cannot have its beats. See " +
                    "[metres](../authoring/links-and-markup.md#metre).",
            },
        ]),
    }),

    macro: Object.freeze({ stubbable: true, data: Object.freeze([]) }),

    // Foundry's `Folder`, and the last document this package compiled from
    // bespoke configuration rather than from a note. It declares no
    // system-block fields, like a bundle: a `Folder` is a core Foundry
    // document, so its address carries the `none` system segment and
    // everything it says is a `data` property.
    //
    // Its required body produces no documentation journal and takes
    // no part in `docEntryTypes`.
    folder: Object.freeze({
        stubbable: false,
        data: Object.freeze([
            {
                name: "parent",
                ...LINK_BY_PACK,
                ref: "folder",
                accepts: ["folder"],
                describe:
                    "The folder this one sits in, as an address — or one " +
                    "address per pack, keyed by pack name with `default` for " +
                    "the rest. Unset at the root. A dead address is a " +
                    "dead-address finding and a cycle is refused, per pack.",
            },
            {
                name: "color",
                ...TEXT,
                describe: "The folder's color, as a CSS hex code. Unset for Foundry's default.",
            },
        ]),
    }),

    // Foundry's `Adventure`, named for what it is rather than what Foundry
    // calls it: a set of documents taken as a unit. The document is an
    // installer — it carries copies, and importing one creates or updates each
    // document in the world — which is what separates a bundle from a folder,
    // a live grouping that persists in the pack.
    //
    // How many Adventures a bundle makes is decided by its system blocks, as
    // for every other type, and not by a property: an `Adventure` has no
    // `system` field, so a bundle spanning two systems is two documents, and
    // the pack each is written to is what carries the system.
    bundle: Object.freeze({
        stubbable: true,
        data: Object.freeze([
            {
                name: "contents",
                ...LINKS,
                describe:
                    "The documents the Adventure holds, as addresses. Empty " +
                    "when unstated. A document of neither `none` nor the " +
                    "system being compiled is left out rather than failing.",
            },
        ]),
    }),

    lore: Object.freeze({
        stubbable: true,
        subTypes: Object.freeze([
            "cosmology", // The structure and origin of reality.
            "deity", // An individual god and its attributed nature.
            "theology", // Beliefs about divinity, worship, and the afterlife.
            "arcana", // Beliefs and traditions concerning magic.
            "spirit", // Non-divine supernatural beings and their natures.
            "economy", // Trade, money, and the movement of wealth.
            "law", // Obligations, rights, courts, and tenure.
            "calendar", // The reckoning and marking of time.
            "history", // Events, eras, and chronicles of the past.
            "material", // Physical constituents and their qualities, including regional varieties.
            "folk", // A kindred or ancestry of related sapient beings.
            "culture", // A people sharing beliefs, mores, and values.
            "custom", // How a people practices a rite, observance, or usage.
            "bestiary", // A kind of creature that is not a people.
            "flora", // Plants, fungi, lichens, or regional flora surveys.
            "gathering", // A recurring public assembly, such as a fair or tournament.
            "literature", // A work a people tells, sings, or writes, such as an epic or legend.
            "handout", // One in-world document an adventure gives the players, printed as its own page.
        ]),
        // A lore note is prose, and what it *is* about is its subType — with
        // two exceptions. A calendar is a division of the year, and a division
        // is data; a work of literature states in what tongue it is and what it
        // concerns, and a culture what tongue it speaks and what its people look
        // like. The checks scope each family to the subType that means it,
        // because `DataFieldSpec` declares the keys a type accepts and not the
        // subType that may write them. Any lore note may name the people it
        // belongs to; a culture note names only itself.
        check: (note, context) => [
            ...checkCalendarNote(note, context),
            ...checkLiteratureNote(note),
            ...checkCultureSubType(note, context),
            ...checkGlossary(note, context),
            ...checkCultureItems(note),
            ...checkOccupations(note, context),
        ],
        data: Object.freeze([
            ...CALENDAR_FIELDS,
            {
                name: "stereotype",
                ...TEXT,
                check: onlyOnSubType("stereotype", "culture", "culture.stereotype-scope"),
                describe:
                    "Culture only: the picture of its people that an outsider is likely to " +
                    "hold, in a sentence or two. It is an outside view and not a statement of fact.",
            },
            {
                name: "occupations",
                ...LIST,
                shape: "list of occupations",
                describe: "Culture occupations shared by character creation tables.",
                entries: {
                    kind: "map",
                    shape: "an occupation",
                    fields: [
                        {
                            name: "key",
                            ...TEXT,
                            required: true,
                            describe:
                                "Stable local key unique within this culture's occupation catalog.",
                        },
                        {
                            name: "name",
                            ...TEXT,
                            required: true,
                            describe:
                                "Shared occupation label displayed wherever this entry is selected.",
                        },
                        {
                            name: "description",
                            ...TEXT,
                            required: true,
                            describe: "Short description of the occupation's work.",
                        },
                        {
                            name: "occupationNote",
                            ...LINK,
                            ref: "being",
                            accepts: ["being"],
                            describe:
                                "Optional being/npc occupation template that supplies mechanical details.",
                        },
                        {
                            name: "skills",
                            ...LINKS,
                            ref: "skill",
                            accepts: ["skill"],
                            describe: "Skill notes associated with this occupation.",
                        },
                        {
                            name: "affiliations",
                            ...LINKS,
                            ref: "affiliation",
                            accepts: ["affiliation"],
                            describe: "Affiliations associated with this occupation.",
                        },
                    ],
                },
            },
            {
                name: "parents",
                ...LINKS,
                ref: "lore",
                accepts: ["lore"],
                check: checkCultureParents,
                describe:
                    "Culture only: parent culture lore notes, searched in listed depth-first order for an omitted appearance profile, and nearest first for an omitted `data.lang`.",
            },
            {
                ...CULTURE_FIELD,
                describe:
                    "The people this lore belongs to — for a work of literature, the people " +
                    "whose work it is — as a culture lore note. A culture note is its own " +
                    "culture, and states the field only as itself.",
            },
            ...LITERATURE_FIELDS,
            EVENTS_FIELD,
            {
                name: "currency",
                ...LIST,
                shape: "list of `{ name, par, symbol?, textMarker?, comments? }`",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a coin — `{ name, par, symbol?, textMarker?, comments? }`",
                    fields: COIN_FIELDS,
                }),
                check: (note) => checkCurrencyCoins(note),
                describe:
                    "A currency note's coins, defined once for every polity that uses the currency: each coin's name, its par (the worth of one coin in the setting's reference coin, whose par is 1), and its symbol and plain-keyboard text marker where the coin has a written mark. A par is a recommendation a game master may change for local conditions.",
            },
            {
                ...ITEMS_FIELD,
                describe:
                    "Culture only: the items its people typically carry, each an entry with a " +
                    "`chance` of being drawn that names an item note by `model` or defines an " +
                    "item inline with `name` and `kind`.",
            },
            ENGLISH_NAME_FIELD,
            APPEARANCE_PROFILE_FIELD,
            {
                name: "householdSize",
                ...NUM,
                describe: "Culture only: a positive average number of people per household.",
                check: (note) => {
                    const value = note.fm?.data?.householdSize;
                    if (value === undefined || value === null) return [];
                    const scope = String(note.fm?.subType ?? "").toLowerCase() === "culture";
                    const numeric =
                        (typeof value === "number" ||
                            (typeof value === "string" && value.trim() !== "")) &&
                        Number.isFinite(Number(value));
                    if (scope && (!numeric || Number(value) > 0)) return [];
                    return [
                        {
                            file: note.file,
                            ...positionOfFrontmatterPath(
                                note.raw ?? "",
                                ["data", "householdSize"],
                                { key: true },
                            ),
                            severity: "error",
                            rule:
                                scope ?
                                    "culture.household-size-positive"
                                :   "culture.household-size-scope",
                            message:
                                scope ?
                                    "`data.householdSize` must be positive"
                                :   "`data.householdSize` is for culture notes only",
                        },
                    ];
                },
            },
            {
                name: "units",
                ...LIST,
                shape: "list of `{ term, kind, metric, plural?, gloss? }`",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a unit — `{ term, kind, metric, plural?, gloss? }`",
                    fields: UNIT_FIELDS,
                }),
                check: (note) => checkUnits(note),
                describe:
                    "The measures a culture uses, each with its metric equivalent: weight in kilograms, volume in litres, length in metres or area in hectares per one unit. Terms are unique within the note. A lore note with the shortcode `commonmeasures` states the measures every culture shares.",
            },
            {
                name: "vehicleAppearanceProfile",
                kind: "list",
                shape: "A list of vehicle appearance profile rows.",
                describe:
                    "Culture only: weighted vehicle looks by locomotion and optional exact family.",
                check: checkVehicleAppearanceProfile,
                entries: {
                    kind: "map",
                    shape: "A vehicle profile row.",
                    fields: [
                        {
                            name: "locomotion",
                            kind: "string",
                            required: true,
                            shape: "A locomotion mode.",
                            describe: "The vehicle locomotion mode.",
                        },
                        {
                            name: "family",
                            kind: "string",
                            shape: "An exact family.",
                            describe: "Optional exact vehicle family.",
                        },
                        {
                            name: "fields",
                            kind: "map",
                            required: true,
                            shape: "Weighted look fields.",
                            describe: "Required form and material.",
                            fields: Object.keys(VEHICLE_LOOK_VOCABULARY).map((key) => ({
                                name: key,
                                kind: "map",
                                required: ["form", "material"].includes(key),
                                shape: "A map of words to weights.",
                                describe: `Positive weights for ${key} words.`,
                                values: {
                                    kind: "number",
                                    shape: "A positive weight.",
                                    describe: "A finite positive weight.",
                                },
                            })),
                        },
                    ],
                },
            },
            {
                ...GLOSSARY_FIELD,
                describe: `\`culture\` only: ${GLOSSARY_FIELD.describe}`,
            },
        ]),
    }),

    place: Object.freeze({
        stubbable: true,
        subTypes: Object.freeze([
            "world",
            "region",
            "district",
            "settlement",
            "site",
            "structure",
            "feature",
            "route",
            "celestial",
        ]),
        check: checkPlace,
        data: Object.freeze([
            EVENTS_FIELD,
            ENGLISH_NAME_FIELD,
            SITES_FIELD,
            {
                name: "condition",
                ...TEXT,
                allowed: SITE_CONDITIONS,
                describe: "The condition of a site.",
            },
            {
                name: "occupants",
                ...LINK,
                accepts: ["lore", "affiliation"],
                describe: "The species or affiliation occupying a site.",
            },
            {
                name: "purpose",
                ...TEXT,
                check: checkPlacePurpose,
                describe:
                    "The reason this settlement, site, or structure exists, selected from its placeCharacter tags.",
            },
            {
                name: "lore",
                ...LINKS,
                ref: "lore",
                accepts: ["lore"],
                describe:
                    "Lore concerning this place — its peoples, its law, its calendar, " +
                    "its history.",
            },
            {
                name: "parents",
                ...LINKS,
                ref: "place",
                accepts: ["place"],
                describe: "Enclosing places this one sits within.",
            },
            {
                ...CULTURE_FIELD,
                describe: "The people this place belongs to, as a culture lore note.",
            },
            {
                ...populationField("population"),
                check: checkPopulation,
                describe:
                    "Approximate population, to two significant digits. Settlements state actual: null when unknown and actual: 0 when abandoned.",
            },
            {
                name: "government",
                ...SECRET_LINK,
                shape: "an Address, `{ref: Address, secret: true}`, or null",
                ref: "affiliation",
                accepts: ["affiliation"],
                nullText: "Complete anarchy",
                describe:
                    "The governing affiliation Address; the default target type is affiliation. " +
                    "Explicit null means complete anarchy. " +
                    "Populated settlements require a polity or lineage; other populated places without the key receive an advisory.",
            },
            ...SETTLEMENT_ROW_FIELDS.filter((field) =>
                [
                    "type",
                    "fortification",
                    "stronghold",
                    "holder",
                    "market",
                    "notes",
                    "households",
                    "economicFocus",
                    "estates",
                    "ruralPop",
                ].includes(field.name),
            ).map(({ required, ...field }) =>
                field.name === "type" ?
                    {
                        ...field,
                        allowed: [...SETTLEMENT_TYPES, ...SITE_TYPES],
                        shape: "a settlement or site type",
                        describe:
                            "The type of settlement or site; allowed values depend on the place subtype.",
                    }
                : field.name === "market" ? { ...field, allowed: undefined, check: checkMarket }
                : ["households", "estates"].includes(field.name) ? { ...field, kind: "number" }
                : field,
            ),
            {
                name: "location.lat",
                kind: "number",
                shape: "a latitude in degrees from -90 to 90 with at most five decimals, or null",
                check: placeCoordinateCheck("lat"),
                describe:
                    "Latitude in degrees, at most five decimals (about one meter); null or absent when not placed.",
            },
            {
                name: "location.long",
                kind: "number",
                shape: "a longitude in degrees above -180 and up to 180 with at most five decimals, or null",
                check: placeCoordinateCheck("long"),
                describe:
                    "Longitude in degrees, at most five decimals (about one meter); null or absent when not placed.",
            },
            {
                name: "yield",
                ...LIST,
                shape: "list of `{ crop, value, unit, per, units? }`",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a crop yield — `{ crop, value, unit, per, units? }`",
                    fields: YIELD_FIELDS,
                }),
                check: (note, opts) => checkYield(note, opts),
                describe:
                    "Region only: what its crops yield per unit of land. `unit` is a weight or volume term and `per` an area term, read from the culture note `units` names, else the region's governing culture (the first culture its `data.culture` lists, else that of the nearest ancestor through `data.parents`), else the common measures note. The index computes `yields` in kilograms per hectare for weight units.",
            },
            {
                name: "borders",
                ...LIST,
                shape: "list of `{ to, bearing }` entries",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a map — `{ to, bearing }`",
                    fields: BORDER_FIELDS,
                }),
                check: checkBorders,
                describe:
                    "Places sharing a frontier with this one — each the other's shortcode " +
                    "and where it lies from here.",
            },
            {
                name: "routes",
                ...LIST,
                shape: "list of `{ to, bearing, mode, days, terrain?, leagues? }` entries",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a map — `{ to, bearing, mode, days, terrain?, leagues? }`",
                    fields: ROUTE_FIELDS,
                }),
                check: checkRoutes,
                describe:
                    "Journeys from this place's center — where the destination lies, how " +
                    "it is traveled, and about how many days it takes.",
            },
            { ...FEATURES_FIELD, check: checkFeatures },
            // What a body states about itself: its size, its year, its moon.
            // Legal on a `world` or a `celestial` and nowhere else, which the
            // type's own check is what enforces.
            ...INVARIANT_FIELDS,
        ]),
    }),

    scenario: Object.freeze({
        stubbable: true,
        check: checkScenarioIds,
        subTypes: Object.freeze(["campaign", "adventure", "encounter"]),
        data: Object.freeze([
            {
                name: "parents",
                ...LINKS,
                ref: "scenario",
                accepts: ["scenario"],
                describe: "The campaign frames whose arcs name this scenario.",
            },
            // Deprecated lists, declared where the infobox shows the union of
            // every scene's entries, which includes them.
            {
                name: "locations",
                ...LINKS,
                ref: "place",
                accepts: ["place"],
                describe:
                    "Deprecated; use `locations` on the adventure scene or on the scene that " +
                    "uses the place instead. The SQL and infobox union of every scene's places " +
                    "includes it, and nothing else reads it.",
            },
            {
                name: "cultures",
                ...LINKS,
                ref: "lore",
                accepts: ["lore"],
                check: checkScenarioCultures,
                describe:
                    "Deprecated; use `cultures` on the adventure scene or on the scene the " +
                    "culture matters to instead. The SQL and infobox union of every scene's " +
                    "cultures includes it, and nothing else reads it.",
            },
            {
                name: "cast",
                ...LINKS,
                ref: "being",
                accepts: ["being"],
                describe:
                    "Deprecated; use `cast` on the adventure scene or on the scene that uses " +
                    "the being instead. The SQL and infobox union of every scene's cast includes " +
                    "it, and nothing else reads it.",
            },
            {
                name: "party.archetypes",
                ...TEXT_LIST,
                describe: "The archetypes the hooks are written for.",
            },
            {
                name: "shape",
                ...TEXT,
                shape: "one of `hub`, `gauntlet`, `web`, `site`, `countdown`, `siege`, `heist` or `journey`",
                describe:
                    "How the adventure is organized: hub, gauntlet, web, site, countdown, " +
                    "siege, heist or journey.",
            },
            {
                name: "plannedSessions",
                kind: "integer",
                shape: "integer",
                describe:
                    "The four-hour sessions the adventure is planned for, from 1 to 4, for the " +
                    "time budget and for sizing a campaign; play at the table may differ.",
            },
            {
                name: "subjects",
                ...LIST,
                shape: "list of `{ kind?, text? }`",
                describe:
                    "What sorts of things the adventure has, for search and filtering; " +
                    "each entry states `kind`, `text` or both.",
                entries: {
                    kind: "map",
                    shape: "a map — `{ kind?, text? }`, stating `kind`, `text` or both",
                    requiresOneOf: ["kind", "text"],
                    fields: [
                        {
                            name: "kind",
                            ...TEXT,
                            describe:
                                "One word for a sort of content the adventure offers or a " +
                                "table may avoid, such as `intrigue`, `combat` or `nsfw`; " +
                                "any word is accepted.",
                        },
                        {
                            name: "text",
                            ...TEXT,
                            describe: "One line of detail, such as `a drowning, off the page`.",
                        },
                    ],
                },
            },
            {
                name: "party.assumes",
                kind: "map",
                shape: "map from capability to integer",
                values: {
                    kind: "integer",
                    shape: "an integer",
                    describe:
                        "How many proficient characters the design assumes for that " +
                        "capability; a capability left out assumes none.",
                },
                describe:
                    "Proficient character counts the design assumes, keyed by capability: " +
                    "combat, healing, stealth, social, lore or travel.",
            },
            {
                name: "scenes",
                ...LIST,
                shape: "list of maps",
                describe:
                    "The scenes. One scene with `role: adventure`, conventionally `SX`, stands " +
                    "for the whole adventure; every other scene is played.",
                entries: {
                    kind: "map",
                    shape: "a map",
                    fields: [
                        {
                            name: "id",
                            ...TEXT,
                            required: true,
                            describe:
                                "The scene's anchor id: `SX` for the adventure scene, `S0` for " +
                                "the opening, `S1`, `S2` and on for the middle, `SC` for the " +
                                "climax.",
                        },
                        {
                            name: "title",
                            ...TEXT,
                            describe:
                                "The scene's title, as its card shows it; on the adventure " +
                                "scene, the adventure's name or a short label.",
                        },
                        {
                            name: "role",
                            ...TEXT,
                            describe:
                                "Where the scene sits: `opening`, `middle` or `climax`, or " +
                                "`adventure` for the scene that stands for the whole adventure.",
                        },
                        {
                            name: "kind",
                            ...TEXT,
                            describe:
                                "What the scene asks of the players: confrontation, negotiation, " +
                                "investigation, exploration, puzzle, chase, dilemma or respite. " +
                                "Optional on the opening and the climax, whose role says what " +
                                "they are.",
                        },
                        {
                            name: "session",
                            kind: "integer",
                            shape: "integer",
                            describe: "The planned session the scene falls in, counted from 1.",
                        },
                        {
                            name: "minutes",
                            kind: "integer",
                            shape: "integer",
                            describe:
                                "The likely table minutes the scene takes, its obstacles included.",
                        },
                        {
                            name: "combatants",
                            kind: "integer",
                            shape: "integer",
                            describe:
                                "Participants a fight resolves one by one, on both sides; a unit " +
                                "or a crowd counts as one to three.",
                        },
                        {
                            name: "fought",
                            kind: "boolean",
                            shape: "boolean",
                            describe: "`true` when a fight is the likely way through the scene.",
                        },
                        {
                            name: "leans",
                            ...TEXT_LIST,
                            describe: "The capabilities the scene's obstacle leans on.",
                        },
                        {
                            name: "leads",
                            ...TEXT_LIST,
                            describe:
                                "Suggested next scenes, by id: where play commonly goes from " +
                                "here, never a required path. They stay inside the adventure.",
                        },
                        castLinks(
                            "cast",
                            "What the entry is to the adventure's goal: protagonist, patron, " +
                                "ally, antagonist, rival, neutral, split, victim, witness, " +
                                "informant or bystander, or any other word.",
                            "The people, groups and forces of the scene, each with the role it " +
                                "plays against the goal; on the adventure scene, those that " +
                                "matter across the adventure.",
                        ),
                        roleLinks({
                            name: "locations",
                            ref: "place",
                            accepts: ["place"],
                            keyed: true,
                            refDescribe:
                                "The place the entry names; a bare shortcode names a place.",
                            roleDescribe:
                                "What the place is to the adventure: start, scene, destination, " +
                                "route, refuge, lair, area or background, or any other word.",
                            describe:
                                "The places the scene uses; on the adventure scene, the places " +
                                "of the whole adventure. An entry with an `id` is a keyed area " +
                                "the scenes, obstacle odds and body can name.",
                        }),
                        roleLinks({
                            name: "cultures",
                            ref: "lore",
                            accepts: ["lore"],
                            refDescribe:
                                "The culture the entry names: a `lore` note of `subType: " +
                                "culture`; a bare shortcode names a lore note.",
                            roleDescribe:
                                "What the culture is to the adventure: host, visitor or " +
                                "background, or any other word.",
                            describe:
                                "Cultures meaningfully connected to the scene; on the adventure " +
                                "scene, to the whole adventure.",
                        }),
                        mapLinks(),
                        objectivesField(),
                        sceneEntries(
                            "prerequisites",
                            "What the scene is built on: a fact, an item, an earlier outcome or " +
                                "an earlier adventure. On the adventure scene, what the whole " +
                                "adventure needs; on the opening, what its first scene needs. " +
                                "A prerequisite whose `ref` names an objective, as `#R1`, needs " +
                                "it. A hint to the game master, not an order of play.",
                        ),
                        sceneEntries(
                            "rewards",
                            "What the party gains in the scene. On the adventure scene, what " +
                                "the party can gain in any scene; on the climax, the final " +
                                "rewards and loose threads. A reward whose `ref` names an " +
                                "objective, as `#R1`, is a clue to it.",
                        ),
                        sceneEntries(
                            "obstacles",
                            "What the party must overcome in the scene: an encounter, a puzzle, " +
                                "a twist, a hazard and the like. On the adventure scene, what " +
                                "can arise in any scene. An obstacle with `odds` is a random " +
                                "encounter; one without is planned.",
                            [
                                {
                                    name: "kind",
                                    ...TEXT,
                                    describe:
                                        "What sort of obstacle it is, such as encounter, boss, " +
                                        "puzzle, riddle, trap, hazard, negotiation or twist; " +
                                        "any word is accepted.",
                                },
                                castLinks(
                                    "cast",
                                    "The part the entry plays in the obstacle: leader, " +
                                        "lieutenant, archer, fighter, guard, beast, minion or " +
                                        "captive, or any other word.",
                                    "The beings that make up the obstacle, one entry per part, " +
                                        "such as a gang's leader, archers and fighters.",
                                ),
                                {
                                    name: "odds",
                                    ...LIST,
                                    shape: "list of `{ scene?, prob?, period?, unit?, text? }`",
                                    describe:
                                        "The chance of the obstacle in each scene it can reach, " +
                                        "which makes it a random encounter.",
                                    entries: {
                                        kind: "map",
                                        shape: "a map — `{ scene?, prob?, period?, unit?, text? }`",
                                        fields: [
                                            {
                                                name: "scene",
                                                ...TEXT,
                                                describe:
                                                    "On the adventure scene, the scene, keyed " +
                                                    "area or puzzle the row applies to; left out, " +
                                                    "every playable scene. On a playable scene, " +
                                                    "left out: the row applies to that scene.",
                                            },
                                            {
                                                name: "prob",
                                                kind: "percent",
                                                shape: "a number from 0 to 100",
                                                describe:
                                                    "The percent chance, from 0 to 100, that the " +
                                                    "encounter occurs in each period.",
                                            },
                                            {
                                                name: "period",
                                                ...NUM,
                                                describe:
                                                    "How many units make one period; left out " +
                                                    "for a check made at an occasion.",
                                            },
                                            {
                                                name: "unit",
                                                ...TEXT,
                                                allowed: ["round", "minute", "hour", "day"],
                                                shape: "`round`, `minute`, `hour` or `day`",
                                                describe:
                                                    "The unit of game time the period counts: " +
                                                    "`round`, `minute`, `hour` or `day`.",
                                            },
                                            {
                                                name: "text",
                                                ...TEXT,
                                                describe:
                                                    "A line on these odds, such as `only at " +
                                                    "night`, or the occasion that calls for a " +
                                                    "check.",
                                            },
                                        ],
                                    },
                                },
                                {
                                    name: "without",
                                    ...TEXT,
                                    describe:
                                        "What happens, or which way remains, when the party " +
                                        "cannot overcome the obstacle or it is dropped.",
                                },
                            ],
                            ["ref", "text", "cast"],
                        ),
                        {
                            name: "clock",
                            ...LIST,
                            shape: "list of `{ event?, sign?, day?, time? }`",
                            describe:
                                "On the adventure scene, the antagonist's plan, step by step, as " +
                                "pressure rises when the party does nothing; on a playable " +
                                "scene, a local countdown. The game master may speed a clock " +
                                "up, slow it down or reorder it.",
                            entries: {
                                kind: "map",
                                shape: "a map — `{ event?, sign?, day?, time? }`",
                                fields: [
                                    {
                                        name: "event",
                                        ...TEXT,
                                        describe: "What happens at this step.",
                                    },
                                    {
                                        name: "sign",
                                        ...TEXT,
                                        describe: "What the players can see of the step.",
                                    },
                                    {
                                        name: "day",
                                        kind: "integer",
                                        shape: "integer",
                                        describe:
                                            "The plan's default day for the step, day 1 being " +
                                            "the start.",
                                    },
                                    {
                                        name: "time",
                                        ...TEXT,
                                        describe:
                                            "The plan's default time of day for the step, such " +
                                            "as `dusk`.",
                                    },
                                ],
                            },
                        },
                        {
                            name: "environment",
                            kind: "map",
                            shape: "`{ region?, when?, travel?, layouts?, conditions?, world?, languages?, economy? }`",
                            describe:
                                "On the adventure scene, where and when the adventure is set, " +
                                "the conditions, the state of the world, the languages and the " +
                                "economy; on a playable scene, its own `when` and `conditions`. " +
                                "What a place note states is read from it.",
                            fields: ENVIRONMENT_FIELDS,
                        },
                    ],
                },
            },
            // Deprecated keys: declared so that every note carrying them reads as
            // before, and read by nothing. The adventures report names what
            // carries each one's fact.
            {
                name: "goal",
                ...TEXT,
                advisory: true,
                describe:
                    "Deprecated and ignored; use the adventure scene's first objective, whose " +
                    "`name` is the adventure's question, instead.",
            },
            {
                name: "sessions",
                kind: "integer",
                shape: "integer",
                advisory: true,
                describe: "Deprecated and ignored; use `data.plannedSessions` instead.",
            },
            {
                name: "clock",
                ...LIST,
                shape: "list of maps",
                advisory: true,
                describe: "Deprecated and ignored; use the adventure scene's `clock` instead.",
                entries: {
                    kind: "map",
                    shape: "a map",
                    fields: [
                        { name: "event", ...TEXT, describe: "Event of the clock." },
                        { name: "sign", ...TEXT, describe: "Sign of the clock." },
                    ],
                },
            },
            {
                name: "factions",
                ...LINKS,
                ref: "affiliation",
                accepts: ["affiliation"],
                describe:
                    "Deprecated and ignored; use scene `cast` entries whose `ref` names the affiliation instead.",
            },
            {
                name: "lore",
                ...LINKS,
                ref: "lore",
                accepts: ["lore"],
                describe:
                    "Deprecated and ignored; use scene prerequisites and rewards naming the note instead.",
            },
            {
                name: "items",
                ...LINKS,
                accepts: GEAR_NOTE_TYPES,
                describe:
                    "Deprecated and ignored; use scene prerequisites and rewards naming the note instead.",
            },
            {
                name: "follows",
                ...LINKS,
                ref: "scenario",
                accepts: ["scenario"],
                describe:
                    "Deprecated and ignored; use adventure-scene prerequisites whose `ref` names the earlier adventure instead.",
            },
            {
                name: "party.size",
                ...TEXT,
                describe: "Deprecated and ignored; nothing replaces it.",
            },
            {
                name: "genres",
                ...TEXT_LIST,
                advisory: true,
                describe: "Deprecated and ignored; use `data.subjects` entries instead.",
            },
            {
                name: "overhead",
                kind: "integer",
                shape: "integer",
                advisory: true,
                describe:
                    "Deprecated and ignored; use the report's 30-minute planning constant instead.",
            },
            {
                name: "tone",
                ...TEXT_LIST,
                advisory: true,
                describe: "Deprecated and ignored; use `data.subjects` entries instead.",
            },
            {
                name: "themes",
                ...TEXT_LIST,
                advisory: true,
                describe: "Deprecated and ignored; use `data.subjects` entries instead.",
            },
            {
                name: "content",
                ...TEXT_LIST,
                advisory: true,
                describe: "Deprecated and ignored; use `data.subjects` entries instead.",
            },
            {
                name: "antagonists",
                ...LINKS,
                ref: "being",
                accepts: ["being", "affiliation"],
                advisory: true,
                describe:
                    "Deprecated and ignored; use scene `cast` entries with role `antagonist` instead.",
            },
            {
                name: "leads",
                ...LINKS,
                ref: "scenario",
                accepts: ["scenario"],
                advisory: true,
                describe:
                    "Deprecated and ignored; use climax rewards whose `ref` names the next adventure instead.",
            },
            {
                name: "puzzles",
                ...LIST,
                shape: "list of maps",
                advisory: true,
                describe: "Deprecated and ignored; use scene obstacles of kind `puzzle` instead.",
                entries: {
                    kind: "map",
                    shape: "a map",
                    fields: [
                        { name: "id", ...TEXT, describe: "Id of the puzzle." },
                        { name: "title", ...TEXT, describe: "Title of the puzzle." },
                        { name: "at", ...TEXT, describe: "At of the puzzle." },
                        {
                            name: "session",
                            kind: "integer",
                            shape: "integer",
                            describe: "Session of the puzzle.",
                        },
                        {
                            name: "minutes",
                            kind: "integer",
                            shape: "integer",
                            describe: "Minutes of the puzzle.",
                        },
                    ],
                },
            },
            {
                name: "areas",
                ...LIST,
                shape: "list of maps",
                advisory: true,
                describe:
                    "Deprecated and ignored; use scene `locations` entries with an `id` instead.",
                entries: {
                    kind: "map",
                    shape: "a map",
                    fields: [
                        { name: "id", ...TEXT, describe: "Id of the area." },
                        { name: "title", ...TEXT, describe: "Title of the area." },
                    ],
                },
            },
            {
                name: "revelations",
                ...LIST,
                shape: "list of maps",
                advisory: true,
                describe:
                    "Deprecated and ignored; use scene prerequisites with `R` ids, twist obstacles and clue rewards instead.",
                entries: {
                    kind: "map",
                    shape: "a map",
                    fields: [
                        { name: "id", ...TEXT, describe: "Id of the revelation." },
                        { name: "kind", ...TEXT, describe: "Kind of the revelation." },
                        {
                            name: "clues",
                            kind: "list",
                            shape: "list of maps",
                            entries: {
                                kind: "map",
                                shape: "a map",
                                fields: [
                                    { name: "id", ...TEXT, describe: "Clue id." },
                                    { name: "at", ...TEXT, describe: "Clue at." },
                                    { name: "kind", ...TEXT, describe: "Clue kind." },
                                ],
                            },
                            describe: "Clues of the revelation.",
                        },
                    ],
                },
            },
        ]),
    }),

    homepage: Object.freeze({ stubbable: false, data: Object.freeze([]) }),

    map: Object.freeze({
        stubbable: true,
        // The subType classifies the map; `data.scene` is its Foundry Scene.
        subTypes: Object.freeze(["battlemap", "localmap", "regionalmap", "totm"]),
        data: Object.freeze([
            {
                name: "scene",
                kind: "map",
                shape: "an object — a Foundry Scene document as exported",
                describe:
                    "The Foundry Scene as exported, passed through unchanged apart " +
                    "from `data.fixup` and its pins marked `#anchor`. Nothing inside it is checked; " +
                    "the book prints its levels' background images.",
            },
            {
                name: "fixup",
                ...LIST,
                shape: "list of `{ path, type, value }`",
                entries: Object.freeze({
                    kind: "map",
                    shape: "a map — `{ path, type, value }`",
                    fields: Object.freeze([
                        Object.freeze({
                            name: "path",
                            kind: "string",
                            required: true,
                            shape: "a property path into `data.scene`",
                            describe: "The exported field to replace, from `data.scene`.",
                        }),
                        Object.freeze({
                            name: "type",
                            kind: "string",
                            required: true,
                            allowed: Object.freeze(["address"]),
                            shape: "`address`",
                            describe: "What `value` is: `address`.",
                        }),
                        Object.freeze({
                            name: "value",
                            kind: "address",
                            required: true,
                            shape: "an asset Address",
                            describe: "The asset Address whose path replaces the exported one.",
                        }),
                    ]),
                }),
                describe: "Asset address replacements in an exported Scene.",
            },
            {
                name: "thumbnail",
                ...LINK,
                ref: "image",
                accepts: Object.freeze(["image"]),
                // The Scene property the resolved path is written into, as a
                // fixup path: the compile applies it as one more `data.fixup`.
                sceneProperty: ".thumb",
                describe:
                    "The map's thumbnail — an `image` address, resolved into the Scene's " +
                    "`thumb` the way a `data.fixup` entry is. Background art is untouched.",
            },
            {
                name: "place",
                ...LINK,
                ref: "place",
                accepts: ["place"],
                describe:
                    "The place this map depicts. Named here and not on the place, " +
                    "because a place has several maps and a map depicts one place.",
            },
        ]),
    }),
});

/**
 * What a note carrying a subType outside the address charset is told.
 *
 * **Why the charset holds for a subType, which reaches no address.** The rule
 * says "the hyphen separates the segments of an address", and a subType is not
 * one. The rule stands on its own footing: a subType is a vocabulary term the whole toolchain
 * keys on, and it is one closed set away from being an address segment again —
 * so the reason to spell it in the address charset is that a charset holding
 * for a type, a shortcode and a `contentPackage` but not for a subType is a
 * rule nobody can state in a sentence.
 *
 * Contrast {@link typeCharsetMessage}, which keeps the address reasoning
 * because a type genuinely is the first segment of every address.
 *
 * @param {string} value - The authored `subType`.
 * @returns {string} The message.
 */
export function subTypeCharsetMessage(value) {
    return (
        `\`subType\` "${value}" is not a well-formed subType — a subType is ` +
        `letters and digits only (${ADDRESS_SEGMENT_PATTERN.source}), the same ` +
        `charset a type, a shortcode and a contentPackage are held to. It is a ` +
        `vocabulary term the whole toolchain keys on, and one closed set away ` +
        `from being an address segment again, so a charset that held for every ` +
        `term but this one would be a rule nobody could state in a sentence`
    );
}

/**
 * What a note carrying a type outside the address charset is told.
 *
 * @param {string} type - The authored `type`.
 * @returns {string} The message.
 */
export function typeCharsetMessage(type) {
    return (
        `content type "${type}" is not an address segment — a type is letters ` +
        `and digits only (${ADDRESS_SEGMENT_PATTERN.source}), the same charset ` +
        `a shortcode is held to. A type is a segment of every address, and the ` +
        `first of the short form an author writes ("type-shortcode"), so a ` +
        `hyphenated one is read back as two segments and resolves to nothing`
    );
}

/**
 * Refuse a vocabulary that declares a type or subType outside the charset.
 *
 * Run over {@link NOTE_VOCABULARY} as this module loads, so a declaration that
 * breaks the rule cannot be imported. That is stricter than a lint on purpose:
 * a note's bad value is one author's mistake and belongs in a report, while a
 * bad *declaration* would tell every author to write something unaddressable.
 *
 * The message states the reason **per key**, as {@link typeCharsetMessage} and
 * {@link subTypeCharsetMessage} do: a type is an address segment, and a subType
 * is not one, so a single claim covering both
 * would be half wrong.
 *
 * @param {Readonly<Record<string, TypeVocabulary>>} vocabulary - The registry.
 * @param {string} [where] - What declares it, for the message.
 * @throws {Error} Naming every offending type and subType at once, rather than
 *   stopping at the first — a reader fixing a list wants the whole list.
 */
export function assertVocabularyCharset(vocabulary, where = "the note vocabulary") {
    const bad = [];
    for (const [type, entry] of Object.entries(vocabulary ?? {})) {
        if (!isAddressSegment(type)) bad.push(`type "${type}"`);
        const values = entry?.subTypes;
        if (!Array.isArray(values)) continue;
        for (const value of values) {
            if (!isAddressSegment(value)) bad.push(`subType "${value}" on ${type}`);
        }
    }
    if (!bad.length) return;
    throw new Error(
        `${where} declares ${bad.join(", ")}, which ${bad.length === 1 ? "is" : "are"} ` +
            `not ${ADDRESS_SEGMENT_PATTERN.source}. A type is an address segment, ` +
            `and the hyphen separates segments rather than occurring inside one. ` +
            `A subType reaches no address, and is ` +
            `held to the same charset anyway: it is a vocabulary term the whole ` +
            `toolchain keys on, one closed set away from being a segment again, ` +
            `and a charset holding for every term but that one would be a rule ` +
            `nobody could state in a sentence.`,
    );
}

assertVocabularyCharset(NOTE_VOCABULARY);

/**
 * The `data:` keys a note type may carry.
 *
 * @param {string} type - The note's `type`.
 * @param {Readonly<Record<string, TypeVocabulary>>} [vocabulary] - The registry
 *   to read, defaulting to {@link NOTE_VOCABULARY}.
 * {@link SHARED_DATA_FIELDS} come first, because they are part of every type's
 * declaration and a caller asking what a type accepts must be told all of it.
 *
 * @returns {readonly DataFieldSpec[]|undefined} The declaration, or `undefined`
 *   when the type declares none — which is not the same as declaring an empty
 *   one, and is why the lint makes no claim rather than refusing every key.
 */
export function dataFields(type, vocabulary = NOTE_VOCABULARY) {
    const entry = vocabulary?.[type];
    if (!entry) return undefined;
    // The shared keys first, so a type's own declarations keep their authored
    // order behind them and a reader meets the art before the mechanics.
    const key = type;
    return Object.freeze([
        ...SHARED_DATA_FIELDS,
        ...(emitsIcon(key) ? [ICON_FIELD] : []),
        ...(entry.data ?? []),
    ]);
}

/**
 * The `subType` values a note type declares.
 *
 * @param {string} type - The note's `type`.
 * @param {Readonly<Record<string, TypeVocabulary>>} [vocabulary] - The registry
 *   to read, defaulting to {@link NOTE_VOCABULARY}.
 * @returns {readonly string[]|null|undefined} The closed set; `null` when the
 *   type has a `subType` whose values are not yet enumerated; `undefined` when
 *   it has no `subType` at all — see {@link TypeVocabulary}.
 */
export function subTypes(type, vocabulary = NOTE_VOCABULARY) {
    const entry = vocabulary?.[type];
    if (!entry || !Object.hasOwn(entry, "subTypes")) return undefined;
    return entry.subTypes;
}
