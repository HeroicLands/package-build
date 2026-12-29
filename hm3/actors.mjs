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
 * **HM3's Actor pass** — what an HM3 `character` or `creature` holds.
 *
 * The machinery is {@link module:engine/actor-compiler}'s and is shared with
 * the SoHL pass: the predefined-item catalogue, the note-vocabulary →
 * document-subtype translation each embedded reference goes through, the
 * merge and the stable embedded ids. This module states HM3's data model and
 * nothing else.
 *
 * **A vehicle note becomes HM3's `container` Actor.** HM3 has no vehicle, and
 * its `container` holds items against a cargo capacity, which is what a ship or
 * a wagon does. The note writes `hm3.type: container`; a note with no `hm3:`
 * block gets a warning rather than a document, so the author decides per
 * vehicle. The note's `capacity` in seams becomes `capacity.max` in pounds, and
 * the `{#appearance}` section becomes `description`.
 *
 * **A being note is one Actor per system, and the subtype is authored.** HM3
 * splits what a note calls a `being` into a `character` and a `creature`, and
 * nothing in the note's own vocabulary partitions cleanly onto that split — so
 * the note says which, by writing `hm3.type`. An absent one is an error naming
 * the note, never a default.
 *
 * Shared gender, occupation and template priority map to HM3's native fields.
 * Native species text is independent of the lore Address in `data.species`.
 * The anchored prose section `{#appearance}` supplies HM3's
 * `description` and `{#dossier}` its
 * `biography`. Everything else an HM3 actor carries — the thirteen abilities,
 * the sunsign, `move`, `fatigue`, `shockIndex`, a creature's `loadRating` — has
 * no shared source stated anywhere, so it is authored at its own path under
 * `hm3.system` and reaches the document through the verbatim passthrough. It is
 * checked against HM3's published `schema.json` like everything else; it simply
 * is not invented here.
 *
 * `gender` and `occupation` are written **only on a `character`**, because that
 * is the only subtype HM3 declares them on. Emitting them on a creature would
 * be a key Foundry discards at load without a word — which is exactly what the
 * emitted-`system` check would report, on every creature in the pack.
 *
 * @module
 */

import { resolveName } from "../engine/helpers.mjs";
import { buildFromFields, NUMBER, STRING } from "../engine/field-spec.mjs";
import { SystemActorCompiler } from "../engine/actor-compiler.mjs";
import { Hm3Items } from "./items.mjs";
import { renderSection } from "../engine/anchored-sections.mjs";
import { withDraftNotice } from "../engine/draft-notice.mjs";
import { documentSubtype } from "../engine/document-subtypes.mjs";
import { carriesSystemBlock } from "../engine/system-block.mjs";
import { HM3_DOCUMENT_SUBTYPES } from "./document-subtypes.mjs";
import { templateFlags } from "./template-priority.mjs";
// The note-level `hm3:` block: `hm3.system` onto the document's `system`
// verbatim, and `hm3.img` / `hm3.items` / `hm3.effects` / `hm3.flags`
// overriding their shared top-level forms for this system alone.
import {
    blockDataProperty,
    blockField,
    blockProperty,
    mergeSystemData,
} from "../engine/system-block.mjs";

/**
 * Native HM3 facts shared by its actor subtypes.
 *
 * Species is native text. The note's lore Address in `data.species` is
 * independent and supplies no native value.
 *
 * @type {readonly import("../engine/field-spec.mjs").FieldSpec[]}
 */
export const ACTOR_FIELDS = Object.freeze([
    {
        name: "species",
        to: "species",
        ...STRING,
        topLevelMeans: "The shared species is a lore Address, independent of native species text.",
        default: "",
        describe: "The kind of creature this is.",
    },
]);

/**
 * The two `data:` facts HM3 declares on a `character` and not on a `creature`.
 *
 * Both name a shared source in `data:`, which is the only place they are authored.
 *
 * @type {readonly import("../engine/field-spec.mjs").FieldSpec[]}
 */
export const CHARACTER_FIELDS = Object.freeze([
    {
        name: "data.gender",
        to: "gender",
        ...STRING,
        default: "",
        describe: "The character's gender.",
    },
    {
        name: "data.occupation",
        to: "occupation",
        ...STRING,
        default: "",
        describe: "What the character does for a living.",
    },
]);

/**
 * Pounds in one seam, the unit a vehicle note states its capacity in.
 *
 * One seam is 280 pounds. HM3 states a container's capacity in pounds.
 *
 * @type {number}
 */
const POUNDS_PER_SEAM = 280;

/**
 * The one `data:` fact HM3's `container` Actor takes from a vehicle note.
 *
 * The note states `capacity` in seams and HM3 counts pounds, so the value is
 * converted on the way in.
 *
 * @type {readonly import("../engine/field-spec.mjs").FieldSpec[]}
 */
const CONTAINER_FIELDS = Object.freeze([
    {
        name: "data.capacity",
        to: "capacity.max",
        ...NUMBER,
        read: (raw) => (Number(raw) || 0) * POUNDS_PER_SEAM,
        default: 0,
        describe: "How much the vehicle carries, in pounds, from the note's capacity in seams.",
    },
]);

/**
 * Default art per HM3 actor **subtype**, applied when the note supplies no
 * `img` / `portrait`.
 *
 * The two paths HM3's own actor model and migration use, so a compiled actor
 * looks like one created in the client.
 *
 * @type {Readonly<Record<string, string>>}
 */
const DEFAULT_IMG = Object.freeze({
    character: "systems/hm3/images/knightsilhouette.svg",
    creature: "systems/hm3/images/monstersilhouette.svg",
    // The icon HM3 gives a container Actor it creates in the client.
    container: "systems/hm3/icons/chest.svg",
});

/**
 * The default art for an HM3 actor subtype.
 *
 * Fail-fast, for the reason the item art map is: a subtype with no art would
 * otherwise ship a document with no image and nothing said about it.
 *
 * @param {string} subType - The Foundry actor subtype.
 * @returns {string} The default image path.
 * @throws {Error} When this map pairs no art with the subtype.
 */
function defaultActorImg(subType) {
    const img = /** @type {Record<string, string|undefined>} */ (DEFAULT_IMG)[subType];
    if (!img) {
        throw new Error(
            `No default art for HM3 actor subtype "${subType}" — add an entry ` +
                `to \`DEFAULT_IMG\` in hm3/actors.mjs, beside the map row that ` +
                `introduced the subtype.`,
        );
    }
    return img;
}

/**
 * Default art for the three subtypes HM3's one-to-many `mysticalability` row
 * permits — `spell`, `invocation` and `psionic` — keyed by the **document**
 * subtype rather than the note type.
 *
 * `hm3/default-item-art.mjs` is keyed the other way on purpose: a registry
 * entry is addressed by what a note calls itself, and no note ever authors
 * `type: spell` — only `mysticalability`, discriminated by its own
 * `hm3.type`. But a being's `(type, shortcode)` reference has no note to
 * discriminate, so it names the subtype it wants directly, and an embedded
 * entry that supplies neither a template's own `img` nor a `data.icon` of its
 * own reaches {@link Hm3Actors#embeddedItemArt} in exactly that vocabulary.
 *
 * Each path is the icon HM3's own item sheet assigns a freshly created item
 * of that subtype — `HM3.defaultMagicIconName`, `HM3.defaultRitualIconName`
 * and `HM3.defaultPsionicsIconName` in the system's own `config.js` — so a
 * compiled item looks like one created in the client. `weapongear` and
 * `missilegear` need no row here: a reference spelled either resolves through
 * `HM3_DEFAULT_ITEM_ART`'s own `weapongear` key, and every
 * predefined weapon and missile in HM3's catalogue carries its own `img`.
 *
 * @type {Readonly<Record<string, string>>}
 */
const EMBEDDED_ITEM_ART = Object.freeze({
    invocation: "systems/hm3/icons/circle.svg",
    psionic: "systems/hm3/icons/psionics.svg",
    spell: "systems/hm3/icons/pentacle.svg",
});

/**
 * HM3's Actor compile pass.
 *
 * Declares HM3's note-type → document-subtype map and builds a `being` note's
 * document: the subtype the note authors in `hm3.type`, the mapped fields and
 * the two anchored prose sections, and the embedded items `hm3.items` names.
 * Everything else is {@link module:engine/actor-compiler}'s.
 */
export class Hm3Actors extends SystemActorCompiler {
    static itemCompiler = Hm3Items;
    static itemDescriptionField = "description";
    /**
     * HM3's note-type → document-subtype map — the one declaration that says
     * which block this pass reads, which notes it claims, and what each
     * becomes. It is also what every embedded reference is translated through.
     *
     * @type {import("../engine/document-subtypes.mjs").DocumentSubtypeMap}
     */
    static documentSubtypes = HM3_DOCUMENT_SUBTYPES;

    /**
     * Compile one `being` note into its HM3 actor document.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} markdown - The body, tables expanded and wikilinks
     *   resolved.
     * @returns {object} The actor document, keyed for the pack.
     */
    buildEntry(fm, markdown) {
        return this.buildActor(this.itemsMap, fm, markdown);
    }

    /**
     * @inheritdoc
     *
     * A `vehicle` note with no `hm3:` block compiles into no HM3 document, and
     * the build says so, because HM3 has no vehicle and the author decides per
     * vehicle whether it becomes a `container` Actor.
     */
    eligibleFor(fm) {
        const eligible = super.eligibleFor(fm);
        if (!eligible && fm.type === "vehicle" && !carriesSystemBlock(fm, this.system)) {
            this.noteWarn(
                `${this.noteLabel(fm)}: this vehicle has no \`${this.system}:\` block, so it ` +
                    `compiles into no ${this.documentSubtypes.system} document. HM3 has no ` +
                    `vehicle; write \`${this.system}.type: container\` to make it a ` +
                    `container Actor with a cargo capacity.`,
                { rule: "actor.hm3-vehicle-block-missing" },
            );
        }
        return eligible;
    }

    /**
     * @inheritdoc
     *
     * Answers for `spell`, `invocation` and `psionic` too — see
     * {@link EMBEDDED_ITEM_ART} — falling back to the engine's note-type
     * table for every other reference, `weapongear` and `missilegear`
     * included.
     */
    embeddedItemArt(type, subType) {
        const art = /** @type {Record<string, string|undefined>} */ (EMBEDDED_ITEM_ART)[subType];
        return art ?? super.embeddedItemArt(type, subType);
    }

    /**
     * Build an HM3 actor’s items from `data.items` and `hm3.items`.
     *
     * HM3 keeps a character's abilities in `system.abilities` rather than as
     * embedded documents, so an ability reaches the document through the
     * `hm3.system` passthrough and never through this list.
     *
     * @param {Map<string, object>} itemsMap - The predefined items, by address.
     * @param {string} actorId - The owning actor's id, seeding embedded ids.
     * @param {object} fm - The note's frontmatter.
     * @param {string} ctx - Diagnostic context (the actor's label).
     * @returns {object[]} The embedded items.
     */
    buildEmbeddedItems(itemsMap, actorId, fm, ctx) {
        const declared = blockField(fm, this.system, "items", null);
        return this.buildNeutralItems(itemsMap, actorId, fm, declared, ctx).items;
    }

    /**
     * Build one HM3 actor document from a `being` note.
     *
     * @param {Map<string, object>} itemsMap - The predefined items, by address.
     * @param {object} fm - The note's frontmatter.
     * @param {string} body - The note body, converted.
     * @returns {object} The actor document, keyed for the pack.
     */
    buildActor(itemsMap, fm, body) {
        const block = this.system;
        const name = resolveName(fm);
        const id = fm.id;
        const ctx = `actor "${name}"`;
        // The document's own subtype, and the art that goes with it. Both are
        // looked up from the note's `type` rather than spelled here; for
        // HM3 the row is one-to-many, so the note's `hm3.type` decides.
        const subType = /** @type {string} */ (
            documentSubtype(this.documentSubtypes, fm.type, fm, {
                absPath: this.currentNote?.absPath,
            })
        );
        // The being's own default sits above the subtype's: only the note's
        // tags say whether it is a person or a creature, and only this pass
        // reads them.
        const art = this.actorArt(fm, defaultActorImg(subType));

        const items = this.buildEmbeddedItems(itemsMap, id, fm, ctx);

        const reports = { block };

        // `packFolder` names a folder note by its address.
        const folder = this.folderResolver(blockDataProperty(fm, block, "packFolder", null), {
            isAddress: true,
        });

        this.checkAnchoredSection(body || "", "appearance", ctx);
        this.checkAnchoredSection(body || "", "dossier", ctx);

        const system =
            subType === "container" ?
                this.containerSystem(fm, body, reports)
            :   this.beingSystem(fm, body, subType, reports);

        // Whatever the note authors under `hm3.system`, at the DataModel's own
        // paths. This pass has no field declaration, so it claims
        // nothing: every authored path is the author's, and the fields above
        // are what a note that authors none still gets.
        mergeSystemData(system, fm, { block });
        this.reportUndeclaredSystemData(fm, block, "Actor", subType);
        // And what this pass wrote itself — there is no field declaration for a
        // being at all, so every key above is a compiler emission.
        this.reportEmittedSystemData(system, {
            fm,
            block,
            documentType: "Actor",
            subType,
            type: fm.type,
        });

        const effects = blockProperty(fm, block, "effects");

        return {
            name,
            type: subType,
            img: art.img,
            _id: id,
            system,
            items,
            prototypeToken: {
                name,
                displayName: 0,
                actorLink: false,
                texture: { src: art.token },
                width: 1,
                height: 1,
                sight: { enabled: false },
                detectionModes: [],
            },
            effects: Array.isArray(effects) ? [...effects] : [],
            folder,
            sort: 0,
            ownership: { default: 0 },
            // Whatever the note authors, plus the template priority — which HM3
            // keeps in flags rather than in `system`, so there is nowhere in
            // the data model for it to go.
            flags: this.actorFlags(fm, block),
            _stats: this.stats,
            _key: `!actors!${id}`,
        };
    }

    /**
     * The `system` of a `character` or `creature`.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} body - The note body, converted.
     * @param {string} subType - `character` or `creature`.
     * @param {object} reports - Where the field reader reports.
     * @returns {object} The system data before the `hm3.system` passthrough.
     */
    beingSystem(fm, body, subType, reports) {
        return {
            // `system.bioImage` is **not** written here, for the reason SoHL's
            // `system.portrait` is not: a being's portrait is the lead image of
            // its `{#appearance}` section, which is the markup below.
            description: renderSection(body || "", "appearance"),
            // `biography` is this system's dossier: the two are paired by the
            // authored section each reads, not by their names, so the notice
            // lands on the same prose here as it does under SoHL.
            biography: withDraftNotice(fm, renderSection(body || "", "dossier")),
            ...buildFromFields(ACTOR_FIELDS, reports)(fm),
            // Declared on `character` alone, so written there alone — see the
            // module note.
            ...(subType === "character" ? buildFromFields(CHARACTER_FIELDS, reports)(fm) : {}),
        };
    }

    /**
     * The `system` of a `container` Actor built from a `vehicle` note.
     *
     * HM3's container declares a description, a bio image, macros and a
     * capacity, and nothing else, so nothing a being carries is written here.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} body - The note body, converted.
     * @param {object} reports - Where the field reader reports.
     * @returns {object} The system data before the `hm3.system` passthrough.
     */
    containerSystem(fm, body, reports) {
        return {
            description: renderSection(body || "", "appearance"),
            ...buildFromFields(CONTAINER_FIELDS, reports)(fm),
        };
    }

    /**
     * The document's `flags`: whatever the note authors, plus this system's
     * template priority.
     *
     * The rule itself is {@link module:hm3/template-priority.templateFlags},
     * because the Item pass writes the same flag from the same statement
     * and two copies of it were one copy too many — this pass had the only one,
     * and the Item pass had none.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} block - This pass's system block.
     * @returns {object} The flags to emit.
     */
    actorFlags(fm, block) {
        return templateFlags(fm, block);
    }
}
