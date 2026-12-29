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

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for the note, culture, place, being, item, event and portrait checks of frontmatter. */
export const P1A_FRONTMATTER_RULES = ownedBy(PIPELINE_STAGES, [
    // Notes as a whole.
    {
        code: "note.unparseable",
        description: "A note's frontmatter parses.",
    },
    {
        code: "note.frontmatter-missing",
        description: "A note opens with a frontmatter block.",
    },
    {
        code: "note.page-missing",
        description: "A note has a type and publishes a page.",
    },
    {
        code: "frontmatter.field-invalid",
        stages: ["lint"],
        description: "A field's value passes the check its declaration carries.",
    },
    {
        code: "frontmatter.population-map",
        stages: ["lint"],
        description: "A population field is a map that states an actual figure.",
    },
    {
        code: "frontmatter.lang-unknown",
        description: "A note's language is a code the package declares.",
    },
    {
        code: "frontmatter.name-unresolved",
        description: "A note writes name.full or names its subject in the note's language.",
    },
    {
        code: "frontmatter.name-full-redundant",
        description: "A full name does not repeat the name in the note's language.",
    },
    {
        code: "frontmatter.name-list-deprecated",
        description:
            "A non-English language's name forms use the map rather than the deprecated list.",
    },
    {
        code: "frontmatter.parents-cycle",
        description: "A note is never its own ancestor through its parents.",
    },
    {
        code: "frontmatter.system-block-discarded",
        description: "A system block belongs to a pack that compiles that system's documents.",
    },
    {
        code: "frontmatter.type-partially-compiled",
        description: "A pack is declared for every document class a note type compiles into.",
    },
    {
        code: "frontmatter.type-unclaimed",
        description: "A note type is compiled by at least one declared pack.",
    },

    // Appearance and portraits.
    {
        code: "appearance.profile-subtype",
        description: "An appearance profile belongs to a note of the profile subtype.",
    },
    {
        code: "appearance.profile-shape",
        description: "An appearance profile has the shape of keys, maps and ranges it declares.",
    },
    {
        code: "appearance.profile-value",
        description: "An appearance profile's words, weights and ranges are ones it admits.",
    },
    {
        code: "appearance.feature-hair-colour",
        description: "An extra feature leaves the hair color to the appearance's hair color field.",
    },
    {
        code: "appearance.feature-eye-colour",
        description: "An extra feature leaves the eye color to the appearance's eye color field.",
    },
    {
        code: "appearance.feature-skin-colour",
        description: "An extra feature leaves the skin color to the appearance's skin color field.",
    },
    {
        code: "appearance.feature-complexion",
        description:
            "An extra feature leaves a skin condition to the appearance's complexion field.",
    },
    {
        code: "appearance.feature-punctuation",
        description:
            "An extra feature is a short plain description with no punctuation beyond hyphens and apostrophes inside words.",
    },
    {
        code: "appearance.feature-gear",
        description:
            "An extra feature describes a physical mark and not gear, clothing or a weapon.",
    },
    {
        code: "appearance.feature-voice",
        description: "An extra feature describes a physical mark and not a voice or speech.",
    },
    {
        code: "appearance.feature-behaviour",
        description:
            "An extra feature describes a physical mark and not behavior, manner or temperament.",
    },
    {
        code: "appearance.feature-impression",
        description: "An extra feature describes a physical mark and not an impression.",
    },
    {
        code: "appearance.feature-handedness",
        description: "An extra feature describes a physical mark and not handedness.",
    },
    {
        code: "appearance.feature-sterility",
        description: "An extra feature describes a physical mark and not sterility.",
    },
    {
        code: "appearance.feature-age",
        description: "An extra feature describes a physical mark and not an apparent-age reading.",
    },
    {
        code: "portrait.settings-field",
        description: "Portrait settings state a nonblank model, seed and age band.",
    },
    {
        code: "portrait.settings-direction",
        description: "A portrait direction names only what the portrait vocabulary allows.",
    },
    {
        code: "portrait.prompt-required",
        description: "A note with a portrait block states the portrait prompt.",
    },
    {
        code: "portrait.prompt-blank",
        description: "A portrait prompt holds the portrait's exact prompt text.",
    },
    {
        code: "portrait.settings-incomplete",
        description: "Portrait settings carry the model, seed and age band that freshness needs.",
    },
    {
        code: "portrait.items-unresolved",
        description: "The items a portrait draws on resolve, so its freshness can be checked.",
    },
    {
        code: "portrait.settings-invalid",
        description: "Portrait settings produce a prompt.",
    },
    {
        code: "portrait.prompt-stale",
        description: "A portrait prompt matches the prompt its declared data generates.",
    },

    // Beings.
    {
        code: "being.age-disagrees-with-born",
        description: "A being's stated age agrees with the age its birth date computes.",
    },
    {
        code: "being.occupation-note-type",
        description: "An occupation note names a being of the npc subtype.",
    },

    // Character creation.
    {
        code: "chargen.scope",
        description:
            "Occupation catalogs belong to culture notes, and character creation selections belong to chargen notes.",
    },
    {
        code: "chargen.shape",
        description: "Character creation fields use their declared maps and lists.",
    },
    {
        code: "chargen.key",
        description:
            "A catalog, origin or table entry has a nonempty local key without surrounding whitespace.",
    },
    {
        code: "chargen.duplicate-key",
        description: "Local keys are unique within their catalog, origin list or table list.",
    },
    {
        code: "chargen.text",
        description: "Required character creation text is nonempty.",
    },
    {
        code: "chargen.culture",
        description: "A character creation companion names its culture.",
    },
    {
        code: "chargen.target",
        description: "A character creation Address names a note of the required type and subtype.",
    },
    {
        code: "chargen.unresolved",
        description: "Each character creation Address resolves to a note.",
    },
    {
        code: "chargen.guide-culture",
        description: "A companion and its setting guide or racial guide name the same culture.",
    },
    {
        code: "chargen.visibility",
        description: "Public character creation data uses only public, completed source notes.",
    },
    {
        code: "chargen.rows",
        description: "A character creation table has a nonempty list of rows.",
    },
    {
        code: "chargen.kind",
        description: "A table's kind is origin, household or occupation.",
    },
    {
        code: "chargen.purpose",
        description: "A weighted table declares a population or adventurer purpose.",
    },
    {
        code: "chargen.die",
        description: "A weighted table's die size is a positive safe integer.",
    },
    {
        code: "chargen.weight",
        description: "Weighted rows have positive safe integer weights, and choice rows have none.",
    },
    {
        code: "chargen.weight-total",
        description: "A table's row weights total its die size.",
    },
    {
        code: "chargen.origin-ref",
        description: "A table condition names an origin in its companion.",
    },
    {
        code: "chargen.row-ref",
        description: "A row names a local origin or an occupation in the selected culture.",
    },
    {
        code: "chargen.index",
        description: "Normalizing referenced character creation data uses an Address resolver.",
    },
    {
        code: "chargen.identity",
        description: "Normalized character creation data has a canonical source Address.",
    },

    // Cultures.
    {
        code: "culture.choice-not-culture",
        description: "A note's culture names a lore note of the culture subtype.",
    },
    {
        code: "culture.choice-setting-guide-only",
        description:
            "Only setting guides, racial guides and character creation companions state a culture on a doc note.",
    },
    {
        code: "culture.choice-setting-guide-missing",
        description:
            "A setting guide, racial guide or character creation companion states its culture.",
    },
    {
        code: "culture.choice-names-another-note",
        description: "A culture note's culture names the note itself.",
    },
    {
        code: "culture.affiliation-reach",
        description: "An affiliation reaches a culture, its own or one inherited from its parents.",
    },
    {
        code: "culture.language-unresolved",
        description: "A culture resolves to a language through itself or its parent cultures.",
    },
    {
        code: "culture.household-size-positive",
        description: "A culture's household size is a positive number.",
    },
    {
        code: "culture.household-size-scope",
        description: "Only a culture note states a household size.",
    },
    {
        code: "culture.stereotype-scope",
        description: "Only a culture note states a stereotype.",
    },
    {
        code: "settingguide.opening-scope",
        description: "Only a setting guide states a theme, a prologue or a topothesia.",
    },
    {
        code: "units.scope",
        description: "Only a culture note or the common measures note states units.",
    },
    {
        code: "units.kind",
        description: "A unit's kind is weight, volume, length or area.",
    },
    {
        code: "units.metric",
        description: "A unit's metric value is a positive number.",
    },
    {
        code: "units.term-duplicate",
        description: "A unit term is defined once within its note.",
    },
    {
        code: "yield.scope",
        description: "Only a region note states a crop yield.",
    },
    {
        code: "yield.value",
        description: "A crop yield's value is a positive number.",
    },
    {
        code: "yield.units-address",
        description: "A yield's units address names a culture note.",
    },
    {
        code: "yield.units-culture",
        description: "A yield's units address names a culture lore note.",
    },
    {
        code: "yield.term-unresolved",
        description: "A yield's unit and per terms are defined in the units it reads.",
    },
    {
        code: "yield.unit",
        description: "A yield's unit term names a weight or volume unit.",
    },
    {
        code: "yield.per",
        description: "A yield's per term names an area unit.",
    },
    {
        code: "scenario.culture-not-culture",
        description: "Each scenario culture is a culture lore note.",
    },
    {
        code: "culture.parents-note-type",
        description: "Only a culture lore note states parents.",
    },
    {
        code: "culture.parents-target-type",
        description: "Each parent of a culture is a lore note.",
    },
    {
        code: "culture.parents-unresolved",
        description: "Each parent of a culture resolves in the package or its dependencies.",
    },
    {
        code: "culture.parents-target-subtype",
        description: "Each parent of a culture is itself a culture.",
    },
    {
        code: "culture.parents-cycle",
        description: "A culture is never its own ancestor.",
    },
    {
        code: "culture.parents-field-conflict",
        description: "Parent cultures at the same depth agree on each field the culture inherits.",
    },

    // Places.
    {
        code: "place.government-missing",
        description: "A populated place states its government, or null for complete anarchy.",
    },
    {
        code: "place.market-class",
        description: "A place's market is one of the declared market classes.",
    },
    {
        code: "place.range-with-seat",
        description: "A body states a range only when it has no seat.",
    },
    {
        code: "place.location-coordinate",
        description:
            "A place's location.lat and location.long are null or numbers in range with at most five decimals.",
    },
    {
        code: "place.purpose-subtype",
        description: "Only a settlement, site or structure states a purpose.",
    },
    {
        code: "place.purpose-tag",
        description: "A place's purpose is a place character tag.",
    },
    {
        code: "place.purpose-selected",
        description: "A place's purpose selects one of the tags the place carries.",
    },
    {
        code: "place.district-parent-missing",
        description: "A district names the settlement or region it stands within.",
    },
    {
        code: "place.district-parent-kind",
        description: "A district's parent is a settlement or a region.",
    },
    {
        code: "place.route-journeys-missing",
        description: "A route states at least one journey.",
    },
    {
        code: "place.relation-target-unindexed",
        description: "A border or route names a place in a package whose content is indexed.",
    },
    {
        code: "place.relation-target-form",
        description: "A border or route names a place by shortcode or address.",
    },
    {
        code: "place.relation-target-kind",
        description: "A border or route names a place note.",
    },
    {
        code: "place.relation-target-unresolved",
        description:
            "A border or route names a place that the package or a fetched index declares.",
    },
    {
        code: "place.relation-bearing-invalid",
        description: "A border or route states a bearing from the declared set.",
    },
    {
        code: "place.relation-mode-invalid",
        description: "A route states a mode of travel from the declared set.",
    },
    {
        code: "place.relation-days-invalid",
        description: "A route states its days as one of the declared travel markers.",
    },
    {
        code: "place.relation-leagues-invalid",
        description: "A route states its length as a distance in leagues.",
    },
    {
        code: "place.relation-duplicate",
        description: "A pair of places appears once in a place's borders or once per route mode.",
    },
    {
        code: "place.relation-target-not-place",
        description: "A border or route links two places and not another kind of note.",
    },
    {
        code: "place.relation-parent-border",
        description: "A place does not border its own parent.",
    },
    {
        code: "place.relation-child-border",
        description: "A place does not border its own child.",
    },
    {
        code: "place.relation-border-reciprocal-missing",
        description: "A border is stated at both of the places it joins.",
    },
    {
        code: "place.relation-border-bearing-mismatch",
        description: "The two ends of a border state opposite bearings.",
    },
    {
        code: "place.relation-route-reciprocal-missing",
        description: "A route is stated at both of the places it joins.",
    },
    {
        code: "place.relation-route-mode-mismatch",
        description: "The two ends of a route state the same mode of travel.",
    },
    {
        code: "place.relation-route-bearing-mismatch",
        description: "The two ends of a route state opposite bearings.",
    },
    {
        code: "place.relation-route-days-mismatch",
        description: "The two ends of a route state the same number of days.",
    },
    {
        code: "place.relation-terrain-unknown",
        description: "A route crosses terrain from the declared registry.",
    },
    {
        code: "place.relation-terrain-mode",
        description: "A route crosses only terrain that its mode of travel can cross.",
    },
    {
        code: "place.feature-scope",
        description: "Only a region note lists features.",
    },
    {
        code: "place.feature-kind",
        description: "A feature's kind is a lowercase slug of one or two words.",
    },
    {
        code: "place.feature-name",
        description: "A feature's name maps declared language codes to names or lists of names.",
    },
    {
        code: "place.feature-shortcode",
        description: "A feature's shortcode names a place note.",
    },

    // Populations.
    {
        code: "population.over-full-region",
        description: "The regions inside a place count no more people than the place states.",
    },
    {
        code: "population.oversized-settlement",
        description: "A settlement holds no more people than any place containing it states.",
    },
    {
        code: "population.disputed-figure",
        description: "A cited population figure matches the figure on the place's own note.",
    },
    {
        code: "population.secret-relation-unresolved",
        waivable: false,
        description: "A secret relationship names a target that resolves.",
    },
    {
        code: "population.secret-journal-destination",
        waivable: false,
        description: "Secret relationships and population facts have one journal destination.",
    },

    // Standings.
    {
        code: "affiliation.standings-map",
        description: "A being's affiliations are a map from affiliation address to standing.",
    },
    {
        code: "affiliation.standing-body-duplicate",
        description: "A being holds one membership per body.",
    },
    {
        code: "affiliation.standing-body-address",
        description: "An affiliation key is a complete Address.",
    },
    {
        code: "affiliation.standing-body-type",
        description: "An affiliation key names an affiliation note.",
    },
    {
        code: "affiliation.standing-body-unresolved",
        description: "An affiliation key resolves in the package or its dependencies.",
    },
    {
        code: "affiliation.standing-rank-missing",
        description: "A member without a declared office states a rank.",
    },
    {
        code: "affiliation.standing-rank-invalid",
        description: "A standing's rank is a whole number on the body's own ladder.",
    },
    {
        code: "affiliation.standing-rank-no-ladder",
        description: "A standing states a rank only in a body that declares a rank ladder.",
    },
    {
        code: "affiliation.standing-rank-unconferred",
        description: "A standing's rank is a level its body confers.",
    },
    {
        code: "affiliation.standing-office-shape",
        description: "A standing's office is a post name or a list of post names.",
    },
    {
        code: "affiliation.standing-office-blank",
        description: "A standing's office names a post from the body's offices.",
    },
    {
        code: "affiliation.standing-office-no-roster",
        description: "A standing names an office only in a body that declares offices.",
    },
    {
        code: "affiliation.standing-office-unlisted",
        description: "A standing's office is one the body's governance names.",
    },

    // Items.
    {
        code: "item.unique-link",
        description: "A unique item links the place or being where it lies or who holds it.",
    },
    {
        code: "item.kind-missing",
        description: "An item note states what sort of item it is.",
    },
    {
        code: "item.culture-items-subtype",
        description: "Only a culture lore note lists the items its people carry.",
    },
    {
        code: "item.inline-name-missing",
        description: "An item defined inline states its name.",
    },
    {
        code: "item.inline-type-missing",
        description: "An item defined inline states its note type.",
    },
    {
        code: "item.inline-type-invalid",
        description: "An item defined inline names an item note type.",
    },
    {
        code: "item.model-type-conflict",
        description: "An item entry with a model states no type of its own.",
    },
    {
        code: "item.model-affiliation",
        description:
            "A neutral item entry names no affiliation; a membership is written in `data.affiliations`.",
    },
    {
        code: "item.model-system-specific",
        description: "A neutral item entry names no attribute or armor location.",
    },
    {
        code: "item.system-type-invalid",
        description: "An item entry's system block names an Item type of that system.",
    },
    {
        code: "item.chance-range",
        description: "An item's chance is a percentage from 0 to 100.",
    },
    {
        code: "item.key-duplicate",
        description: "Each entry of a note's item list has its own key.",
    },
    {
        code: "item.model-address-invalid",
        description: "An item entry's model is an accepted Address.",
    },
    {
        code: "item.model-document",
        description: "An item model names a note or an applicable actor system's Item.",
    },
    {
        code: "item.model-system-owned",
        description: "An item entry's model names a note of a setting and never of a game system.",
    },
    {
        code: "item.model-module-missing",
        description: "An item entry's model names a package the note's package requires.",
    },
    {
        code: "item.model-not-item-note",
        description: "An item entry's model names a note of an item type.",
    },
    {
        code: "item.model-unresolved",
        description: "An item entry's model resolves to a note.",
    },

    // Names.
    {
        code: "names.kind-invalid",
        description: "A name span declares a kind that its vocabulary admits.",
    },
    {
        code: "names.unwritten-or-conflicting",
        description:
            "Each name used in prose is written in a note, and every use agrees on its kind.",
    },

    // Events.
    {
        code: "event.value-not-admitted",
        description: "An event field holds one of the values it admits.",
    },
    {
        code: "event.string-blank",
        description: "An event field that is text states a value.",
    },
    {
        code: "event.address-invalid",
        description: "An event field that names a note holds an Address.",
    },
    {
        code: "event.id-missing",
        description: "Each event of a note that holds two or more events has an id.",
    },
    {
        code: "event.id-form",
        description: "An event id is an address segment of lowercase letters and digits.",
    },
    {
        code: "event.id-duplicate",
        description: "An event id is unique within its note.",
    },
    {
        code: "event.cause-misplaced",
        description: "An event states a cause only beside a misattributed knowledge value.",
    },
    {
        code: "event.reference-unresolved",
        description: "An event's reference to another event or note resolves.",
    },
    {
        code: "event.follows-cycle",
        description: "An event never follows from itself through a chain of follows.",
    },
    {
        code: "event.follows-later",
        description: "An event follows only an earlier event.",
    },
    {
        code: "event.recurs-when-missing",
        description: "A recurring event states the date its recurrence counts from.",
    },
    {
        code: "event.recurs-year-zero",
        description:
            "A recurrence beside a date of year 0 states no interval above 1, because no anchor year counts it.",
    },
    {
        code: "event.recurs-both",
        description: "A recurrence declares either an interval or an enumeration, not both.",
    },
    {
        code: "event.recurs-neither",
        description: "A recurrence declares an interval or an enumeration.",
    },
    {
        code: "event.recurs-every-invalid",
        description: "A recurrence interval is a whole number of years, 1 or more.",
    },
    {
        code: "event.recurs-until-with-on",
        description: "A recurrence enumeration does not also state an end.",
    },
    {
        code: "event.recurs-on-list",
        description: "A recurrence enumeration is a list of dates.",
    },
    {
        code: "event.recurs-on-order",
        description:
            "Each date of a recurrence enumeration is a later occurrence than the event's own date.",
    },
]);
