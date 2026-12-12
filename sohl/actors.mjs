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
 * **SoHL's Actor pass** compiles being, cohort, and vehicle notes into Actors.
 * Shared identity, embedded items, art and anchored prose are assembled here;
 * being-specific memberships and skill opening apply only to beings.
 *
 * Each entry in `sohl.items` is resolved by `(type, shortcode)` and deep-merged
 * with the entry's other properties, so an attribute carries its `scoreBase`
 * and a skill its `masteryLevelBase` as that entry's own `system` overlay.
 *
 * **A being's own document fields are authored under `sohl.system`**, which
 * {@link module:engine/system-block.mergeSystemData} writes at the DataModel's
 * own paths: a being's body is `sohl.system.body`, with
 * `sohl.system.currentMoveMedium` and `sohl.system.movementProfiles` beside it.
 * So this pass writes no body itself, and an incorporeal being authors none and
 * keeps the schema's empty one.
 *
 * **A membership is derived, never authored here.** `data.affiliations` names
 * the bodies a being belongs to and the standing it holds in each, and each
 * entry becomes one embedded affiliation item: the entry's `rank` is that
 * item's `system.level`, its `office` is `system.office` (several posts joined
 * by commas), and the first of its
 * `societies` is `system.society`, the one society the SoHL item carries. A
 * standing is a fact about the setting rather than about one system — it does
 * not become true because SoHL is installed — so the system block states none
 * of it, and a sheet and a page cannot come to disagree.
 *
 * Not a standalone script — exports the `Actors` compiler class, imported and
 * driven by `engine/generate.mjs`. Must run after the items passes, since it
 * reads their generated JSON trees.
 *
 * @module
 */

import {
    sohlField,
    resolveName,
    systemTemplatePriority,
    folderField,
    resolveImg,
} from "../engine/helpers.mjs";
import fs from "node:fs";
import { checkCohortData } from "../engine/cohort-data.mjs";
import { openingMasteryLevel } from "./skill-base.mjs";
import { SystemActorCompiler, renderSection } from "../engine/actor-compiler.mjs";
import { Items } from "./items.mjs";
import { withDraftNotice } from "../engine/draft-notice.mjs";
// Which Foundry Actor subtype a note's `type` compiles into. Looked up in the
// system's declared map, never inferred from the type itself.
import { documentSubtype } from "../engine/document-subtypes.mjs";
import { SOHL_DOCUMENT_SUBTYPES } from "./document-subtypes.mjs";
// The note-level `sohl:` block: `sohl.system` onto the document's `system`
// verbatim, and `sohl.img` / `sohl.effects` / `sohl.flags` overriding their
// shared top-level forms for this system alone.
import { blockProperty, mergeSystemData, systemData } from "../engine/system-block.mjs";
// A being's memberships and the standing it holds in each, read from the one
// place they are authored. The rank *is* the affiliation item's `level`, so
// there is nothing to map and nowhere for a second authoring to disagree.
import { readStandings, standingOffices } from "../engine/standings.mjs";

/**
 * The system this pass compiles for — the block its notes write.
 *
 * Read from the map rather than spelled here, so the block name and the subtype
 * map are one statement.
 *
 * @type {string}
 */
const SYSTEM = SOHL_DOCUMENT_SUBTYPES.block;

// Default art per actor **subtype**, applied when frontmatter supplies no `img`
// / `portrait`. Beings default to the generic person icon; another subtype adds
// its own entry here as the map gains a row for it. Each is an authored
// pathname, resolved like any `img:`, so its Foundry path follows the deployed
// layout of the package that ships it.
const DEFAULT_IMG = {
    being: "sohl/assets/icons/game-icons/delapouite/person.svg",
    cohort: "sohl/assets/icons/game-icons/delapouite/person.svg",
    vehicle: "sohl/assets/icons/game-icons/delapouite/oldwagon.svg",
};

/**
 * The default art for an actor subtype.
 *
 * Fail-fast, for the reason {@link itemArt} is: a subtype with no art would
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
            `No default art for actor subtype "${subType}" — add an entry to ` +
                `\`DEFAULT_IMG\` in sohl/actors.mjs, beside the map row that ` +
                `introduced the subtype.`,
        );
    }
    return img;
}

/**
 * SoHL's Actor compile pass.
 *
 * Declares SoHL's note-type → document-subtype map and builds a `being` note's
 * document: the embedded item documents the frontmatter names, and the `system`
 * block. Everything else is {@link module:engine/actor-compiler}'s.
 */
export class Actors extends SystemActorCompiler {
    static itemCompiler = Items;
    static itemDescriptionField = "docHtml";
    /**
     * SoHL's note-type → document-subtype map — the one declaration that says
     * which block this pass reads, which notes it claims, and what each
     * becomes. It is also what every embedded reference is translated
     * through, which is why a subclass replaces one thing and not two.
     *
     * @type {import("../engine/document-subtypes.mjs").DocumentSubtypeMap}
     */
    static documentSubtypes = SOHL_DOCUMENT_SUBTYPES;

    /**
     * Compile one Actor note into its document.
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
     * Build an actor's generic items and native item entries, joined by key.
     * A being also receives an affiliation item for each membership.
     */
    buildEmbeddedItems(itemsMap, actorId, fm, ctx) {
        const sohlItems = sohlField(fm, "items", null);
        const { items, remaining, remainingIndices } = this.buildNeutralItems(
            itemsMap,
            actorId,
            fm,
            sohlItems,
            ctx,
        );
        if (Array.isArray(sohlItems)) {
            remaining.forEach((entry, at) => {
                const index = remainingIndices[at];
                if (!entry || typeof entry !== "object") {
                    this.noteError(`${ctx}: sohl.items[${index}] is not an object`);
                    this.errorCount++;
                    return;
                }
                const { model, type, key: _key, ...rest } = entry;
                const read = model === undefined ? null : this.readModel(model, index, ctx);
                if (model !== undefined && !read) return;
                if (read && type !== undefined) {
                    this.noteError(
                        `${ctx}: sohl.items[${index}] states both \`model\` and ` +
                            `\`type\` — the model's address already names the ` +
                            `type, so the second is a place to be wrong. Drop \`type\`.`,
                    );
                    this.errorCount++;
                    return;
                }
                const effectiveType = read ? read.type : type;
                if (!effectiveType) {
                    this.noteError(
                        `${ctx}: sohl.items[${index}] names no \`model\` and no ` +
                            `\`type\` — an entry that copies nothing must state ` +
                            `\`name\`, \`type\` and \`system.shortcode\`.`,
                    );
                    this.errorCount++;
                    return;
                }
                const embedded = this.resolveEmbedded(
                    itemsMap,
                    actorId,
                    effectiveType,
                    read ? read.shortcode : null,
                    rest,
                    `items:${index}`,
                    ctx,
                    { fmKey: "items", modelPackage: read?.package ?? null },
                );
                if (embedded) items.push(embedded);
            });
        }

        if (fm.type === "being") {
            for (const embedded of this.buildMemberships(itemsMap, actorId, fm, ctx)) {
                items.push(embedded);
            }
            this.openUnopenedSkills(items, ctx);
        }
        return items;
    }

    /**
     * One embedded affiliation item per body the being belongs to.
     *
     * The body's own compiled item is the model, so a membership carries
     * whatever that body declares — its subtype, its common skills, its
     * standings toward others — and the being adds only what is true of *this*
     * membership: the rung it stands on, the post it holds, and the society it
     * is held in.
     *
     * A being naming a body that compiles to no item is a finding rather than a
     * silently dropped membership: the note says the being belongs somewhere,
     * and a sheet that shows nothing says it does not.
     *
     * @param {Map<string, object>} itemsMap - The predefined-item catalog.
     * @param {string} actorId - The owning actor's id.
     * @param {object} fm - The note's frontmatter.
     * @param {string} ctx - Diagnostic context.
     * @returns {object[]} The embedded items, in the order the note names them.
     */
    buildMemberships(itemsMap, actorId, fm, ctx) {
        const { entries } = readStandings(fm?.data?.affiliations);
        const items = [];
        for (const { body, standing } of entries) {
            const shortcode = body?.shortcode;
            if (!shortcode) continue;
            const level = Number(standing?.rank);
            const office = standingOffices(standing).join(", ");
            const [first] = Array.isArray(standing?.societies) ? standing.societies : [];
            const society = typeof first === "string" ? first.trim() : "";
            const system = {
                ...(Number.isFinite(level) ? { level } : {}),
                ...(office ? { office } : {}),
                ...(society ? { society } : {}),
            };
            const embedded = this.resolveEmbedded(
                itemsMap,
                actorId,
                "affiliation",
                shortcode,
                Object.keys(system).length ? { system } : {},
                `affiliations:${shortcode}`,
                ctx,
                { fmKey: "affiliations", modelPackage: body.package ?? null },
            );
            if (embedded) {
                // An appointment carries no standing from the body's item model.
                if (standing?.rank == null && office) delete embedded.system.level;
                items.push(embedded);
            }
        }
        return items;
    }

    /**
     * Bake each unopened skill's opening mastery level into the document.
     *
     * A skill whose `masteryLevelBase` is still null once the note's frontmatter
     * has been merged onto the catalog entry is *not yet opened*, and the
     * client fills it in on import — `Skill Base × initSkillMult`, in
     * `SkillLogic.initialize`. Computing it here instead leaves the compiled
     * pack self-describing: what a being's skills open at is visible in the
     * document, reviewable in a diff, and testable without standing up Foundry.
     *
     * This runs last because the Skill Base formula reads the actor's
     * attributes, so every attribute item has to exist first. It only ever
     * fills nulls — a skill that states a `masteryLevelBase`, whether from the
     * catalog or the note, keeps it untouched.
     *
     * **The scores used are the ones just written.** `SkillLogic` resolves
     * `attr.<code>` to an attribute's *effective* score, after active effects;
     * all this pass has is the `scoreBase` on each embedded attribute item. For
     * a compiled being carrying no attribute-altering effects the two agree,
     * which is every being in content today. One that did carry such an effect
     * would bake a Skill Base its client then disagrees with — that is the
     * limit of doing this at build time, and the point to revisit if it bites.
     *
     * @param {object[]} items - The actor's embedded items, attributes included.
     * @param {string} ctx - Diagnostic context (the actor's label).
     */
    openUnopenedSkills(items, ctx) {
        const skills = items.filter(
            (item) => item.type === "skill" && item.system && item.system.masteryLevelBase == null,
        );
        if (!skills.length) return;

        const attrs = {};
        for (const item of items) {
            if (item.type !== "attribute") continue;
            const code = item.system?.shortcode?.toLowerCase();
            if (code) attrs[code] = Number(item.system.scoreBase) || 0;
        }

        for (const skill of skills) {
            const { value, error } = openingMasteryLevel(skill.system, attrs);
            if (error) {
                this.noteError(`${ctx}: skill "${skill.name}": ${error}`);
                this.errorCount++;
                continue;
            }
            if (value !== null) skill.system.masteryLevelBase = value;
        }
    }

    /** Build a SoHL Actor with native fields overriding generic defaults. */
    buildActor(itemsMap, fm, body) {
        const name = resolveName(fm);
        const id = fm.id;
        const ctx = `actor "${name}"`;
        // The document's own subtype, and the art that goes with it. Both are
        // looked up from the note's `type` rather than spelled here.
        const subType = /** @type {string} */ (
            documentSubtype(this.constructor.documentSubtypes, fm.type, fm, {
                absPath: this.currentNote?.absPath,
            })
        );
        const art = this.actorArt(fm, resolveImg(defaultActorImg(subType)));

        const items = fm.type === "cohort" ? [] : this.buildEmbeddedItems(itemsMap, id, fm, ctx);

        const { value: authoredFolder, isAddress } = folderField(fm);
        const folder = this.folderResolver(authoredFolder, { isAddress });

        this.checkAnchoredSection(body || "", "appearance", ctx);
        this.checkAnchoredSection(body || "", "dossier", ctx);

        const system = {
            // The frontmatter shortcode is the actor's stable `(type, shortcode)`
            // key — and, for a being that is an archetype, its archetype
            // identity (the dedup/override key of the Create-dialog picker).
            shortcode: fm.shortcode || "",
            // Required nullable number: a priority, or `null` for a being that
            // is not a template (the archetype contract).
            templatePriority: systemTemplatePriority(fm, ctx),
            // `system.portrait` is **not** written here. A picture of the
            // subject is a picture, so a being's portrait is the lead image of
            // its `{#appearance}` section — which is the markup below. With no
            // authored source, the field keeps the schema's own initial.
            appearance: renderSection(body || "", "appearance"),
            // One document says it once. `dossier` is the field that carries
            // an unsettled entry's notice, and `appearance` carries none —
            // the print sheet draws both blocks in turn, so a notice on each
            // would be read twice on one page.
            dossier: withDraftNotice(fm, renderSection(body || "", "dossier")),
        };

        const native = systemData(fm, SYSTEM);
        if (
            !Object.hasOwn(native, "movementProfiles") &&
            Array.isArray(fm.data?.movementProfiles)
        ) {
            system.movementProfiles = fm.data.movementProfiles.map((row) => ({ ...row }));
        }
        if (fm.type === "vehicle") {
            if (
                !Object.hasOwn(native, "occupantCapacity") &&
                fm.data?.occupantCapacity !== undefined
            ) {
                system.occupantCapacity = fm.data.occupantCapacity;
            }
            if (!Object.hasOwn(native, "occupants") && Array.isArray(fm.data?.occupants)) {
                const addresses = { occupants: fm.data.occupants.map((row) => row.address) };
                this.reduceEmittedAddresses(addresses, [
                    {
                        name: "occupants",
                        to: "occupants",
                        address: { type: "being", accepts: ["being"], holds: "items" },
                    },
                ]);
                system.occupants = fm.data.occupants.map((row, i) => ({
                    actorCodeOrUuid: addresses.occupants[i],
                    role: row.role === "draft_animal" ? "draftCreature" : row.role,
                    quantity: 1,
                }));
            }
        }
        // Being-only combat grouping.
        const defaultCombatGroup =
            fm.type === "being" ? sohlField(fm, "defaultCombatGroup", undefined) : undefined;
        if (defaultCombatGroup !== undefined) {
            system.defaultCombatGroup = defaultCombatGroup;
        }

        // Native fields overlay the shared defaults at the DataModel's paths.
        // Cohort membership comes only from the validated authored roster.
        mergeSystemData(system, fm, { block: SYSTEM });
        if (fm.type === "cohort") {
            const findings = checkCohortData(
                {
                    fm,
                    file: this.currentNote?.absPath,
                    raw:
                        this.currentNote?.absPath ?
                            fs.readFileSync(this.currentNote.absPath, "utf8")
                        :   "",
                },
                { index: this.linkIndex },
            );
            for (const finding of findings) {
                this.noteError(finding.message, {
                    line: finding.line,
                    column: finding.column,
                    rule: finding.rule,
                });
                this.errorCount++;
            }
            if (findings.length)
                throw Object.assign(new Error("Invalid cohort roster"), { alreadyReported: true });
            system.members = fm.data.members.map(({ shortcode, role }) => ({
                shortcodeOrUuid: shortcode,
                role,
            }));
            system.leaderCode = fm.data.leader ?? null;
        }
        this.reportUndeclaredSystemData(fm, SYSTEM, "Actor", subType);
        // And what this pass wrote itself. There is no field declaration for a
        // being at all, so *every* key here is a compiler emission — including
        // `templatePriority`, which nothing compared until.
        this.reportEmittedSystemData(system, {
            fm,
            block: SYSTEM,
            documentType: "Actor",
            subType,
            type: fm.type,
        });

        const effects = blockProperty(fm, SYSTEM, "effects");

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
            // Whatever the note authors, and nothing else. The template
            // priority is a schema field and sits in `system`.
            flags: blockProperty(fm, SYSTEM, "flags", {}),
            _stats: this.stats,
            _key: `!actors!${id}`,
        };
    }
}
