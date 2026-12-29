/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Pack JSON generation — in-repo Markdown → per-entry JSON (build-only).
 *
 * Reads the authoritative content tree at the configured content root and
 * compiles each pack's entries to per-entry JSON under its build directory
 * (`build/packs-json/<pack>/` in this repository). The JSON is
 * a disposable build intermediate consumed by `build:compiledb` (which turns it
 * into the shipped LevelDB packs) — it is never committed.
 *
 * Each `*` compiler walks the whole content tree and selects its own entries by
 * the note's `type` — every note in the tree belongs to this repository's
 * `contentPackage` — so routing is directory-agnostic: a file lands in a
 * pack because of its `type`, not its location. Which packs exist is declared
 * in `package-build.config.yaml`; the **folder hierarchy is not declared
 * anywhere**. A folder is a note like any other, named by `packFolder`
 * — its address — and it materialises in every pack that holds a document
 * naming it, its ancestors with it. So no pack loads a folder list, and
 * two packs cannot disagree about a folder they both hold.
 *
 * **The order the passes run in is derived, not declared** — see
 * {@link orderPassesByDependency}. The declared list is the manifest's `packs`
 * array as well, so it is ordered for a reader; a pass that reads another's
 * output states that on its compiler and is scheduled after it.
 *
 * The HeroicLands vault is not a build input for SoHL content.
 */

import { buildLinkIndex } from "./content-links.mjs";
import { checkPolityCurrency } from "./currencies.mjs";
import { settlementNoteAddress } from "./settlement-tables.mjs";
import { populationJournalPlan, resolvePopulationReference } from "./population-journals.mjs";
import { noteAddressContext, decodeNoteAddresses } from "./note-addresses.mjs";
import { GENERATED_DRAWING_DIR } from "./generated-sections.mjs";
import fs from "fs";
import path from "path";
import log from "loglevel";
import { privateArtRoots } from "./art-inputs.mjs";
import { assertPrivateArtRoots } from "./art-masters.mjs";

import { foreignItemCatalogDirs } from "./foreign-catalog.mjs";

import { Items } from "../sohl/items.mjs";
import { Journals } from "./journals.mjs";
import { Actors } from "../sohl/actors.mjs";
import { Hm3Items } from "../hm3/items.mjs";
import { Hm3Actors } from "../hm3/actors.mjs";
import { Macros } from "./macros.mjs";
import { Scenes } from "./scenes.mjs";
import { Bundles } from "./bundles.mjs";
import { statsForPack, folderFilename } from "./helpers.mjs";
import {
    buildFolderNoteIndex,
    collectFolderNotes,
    DEFAULT_PARENT,
    FOLDER_TYPE,
    folderDocument,
} from "./folder-notes.mjs";
import { isAddressTuple, renderAddress } from "./address.mjs";
import { countContentNotes } from "./content-tree.mjs";
import { emitDiagnostic } from "./diagnostics.mjs";
// The corpus every pass runs over, derived once.
import { buildCompileCorpus } from "./compile-corpus.mjs";
// The record accessors only — see `engine/index-records.mjs`.
import { isNoteRecord, noteFile, withIndexedName } from "./index-records.mjs";
import { loadPackConfig } from "./pack-config.mjs";
import { routerFor } from "./pack-router.mjs";
import { NEVER_PACKED_TYPES, unclaimedNoteFindings } from "./note-claims.mjs";
// Which document a content type compiles into, so the art declaration below is
// answered from the same routing the compile uses.
import { packForType } from "./ids.mjs";
import { contentPackage } from "./content-package.mjs";

/**
 * The compiler class for each Foundry document type a pack may hold.
 *
 * The pack list is data (`package-build.config.yaml`), so the one thing it
 * cannot carry is the code that compiles it — a document type maps to its
 * compiler here. Unknown types fail the build rather than defaulting, so a pack
 * declaring a type nothing can compile is loud at the first pass instead of
 * shipping empty.
 *
 * **Two of the six are a system's, and the SoHL pair is not a default.** An
 * Item or an Actor *is* a system's data — both passes declare
 * `requiresSystemBlock` — so which compiler a pack gets is decided together
 * with which system it declares; see {@link SYSTEM_COMPILERS}. The four
 * system-neutral passes have one implementation because a JournalEntry, a
 * Macro, a Scene and an Adventure are Foundry's documents rather than any
 * system's — an `Adventure` does not even have a `system` field, which is why a
 * bundle spanning two systems is two documents.
 */
const COMPILERS = {
    Item: Items,
    JournalEntry: Journals,
    Actor: Actors,
    Macro: Macros,
    Scene: Scenes,
    Adventure: Bundles,
};

/**
 * Every pass this toolchain ships that writes one system's data.
 *
 * The list a system joins, and the only place it is named. Each class already
 * declares which system it is for (`documentSubtypes`) and which document it
 * writes (`documentClass`), so the pairing is read off the passes rather than
 * spelled a second time beside them — a table keyed by system id is a table
 * free to disagree with the classes it names, and the way it disagrees is
 * silent: a system absent from it took the fallback pass and compiled its packs
 * out of a neighbour's blocks.
 *
 * @type {readonly Function[]}
 */
const SYSTEM_PASSES = Object.freeze([Items, Actors, Hm3Items, Hm3Actors]);

/**
 * The system-specific compilers, derived from the passes themselves.
 *
 * A repository feeding two systems declares one Item pack and one Actor pack
 * per system — `harn-ensemble` has `actors-hm3` and `actors-sohl` — and each
 * pack's `system:` is what says whose data model its documents are shaped for.
 * That is the same field the `_stats` stamp, the item-catalogue scope and the
 * `itemBuilders` lookup already read, so nothing new is declared to make the
 * compiler follow it.
 *
 * @param {readonly Function[]} passes - The system passes to table.
 * @returns {Readonly<Record<string, Readonly<Record<string, Function>>>>}
 *   System id → document class → pass.
 * @throws {Error} When a pass declares no system or no document class, which is
 *   a pass that cannot be addressed by either question this table answers.
 */
export function systemCompilers(passes) {
    /** @type {Record<string, Record<string, Function>>} */
    const table = {};
    for (const pass of passes) {
        const declared =
            /** @type {{documentSubtypes?: {system?: string},
             *   documentClass?: string, name: string}} */ (pass);
        const system = declared.documentSubtypes?.system;
        const docType = declared.documentClass;
        if (!system || !docType) {
            throw new Error(
                `${declared.name} is registered as a system pass but declares ` +
                    `${system ? "no `documentClass`" : "no `documentSubtypes`"} — a pass ` +
                    `writing a system's data states both, so which system and which ` +
                    `document it answers for is read from the class itself.`,
            );
        }
        (table[system] ??= {})[docType] = pass;
    }
    return Object.freeze(
        Object.fromEntries(
            Object.entries(table).map(([system, byType]) => [system, Object.freeze(byType)]),
        ),
    );
}

/** @type {Readonly<Record<string, Readonly<Record<string, Function>>>>} */
const SYSTEM_COMPILERS = systemCompilers(SYSTEM_PASSES);

/**
 * The document classes some system writes its own data into.
 *
 * Derived from {@link SYSTEM_COMPILERS}, so it is the set of classes for which
 * "which system?" is a question with consequences. Every other class has one
 * implementation whatever a pack declares.
 *
 * @type {ReadonlySet<string>}
 */
const SYSTEM_DOCUMENT_CLASSES = Object.freeze(
    new Set(Object.values(SYSTEM_COMPILERS).flatMap((byType) => Object.keys(byType))),
);

/**
 * The compiler class a pack of one document type and one system gets.
 *
 * A pack declaring **no** system takes the fallback pass for its document
 * class, which reads
 * {@link module:engine/subtype-registry.DEFAULT_DOCUMENT_SUBTYPES} — the
 * single-system convenience every tree shipping for one system is built on.
 *
 * A pack declaring a system this toolchain has no pass for is **refused by
 * name**. Falling through to the fallback would compile that pack out of
 * another system's blocks and ship it stamped with the system it asked for,
 * which is the quiet failure the refusal exists to replace.
 *
 * @param {string} docType - The Foundry document type the pack holds.
 * @param {string|null} [system] - The system the pack declares, if any.
 * @returns {Function|undefined} The compiler class, or `undefined` for a
 *   document type nothing here compiles — which {@link generatePack} reports
 *   rather than defaulting past.
 * @throws {Error} When a system-bearing document class is asked for a system
 *   this toolchain ships no pass for.
 */
export function compilerFor(docType, system = null) {
    if (system && SYSTEM_DOCUMENT_CLASSES.has(docType) && !SYSTEM_COMPILERS[system]?.[docType]) {
        throw new Error(
            `no ${docType} compiler for system "${system}" — this toolchain ships ` +
                `passes for ${Object.keys(SYSTEM_COMPILERS).sort().join(", ")}. Declare a ` +
                `system one of those names, or add the pass that reads a ` +
                `\`${system}:\` block.`,
        );
    }
    return (system && SYSTEM_COMPILERS[system]?.[docType]) || COMPILERS[docType];
}

/**
 * The art fields a note of one content type reaches its document through, and
 * the document it reaches.
 *
 * **Derived, never listed.** A note's type routes to a document type
 * ({@link packForType}), a document type routes to the pass that compiles it
 * ({@link compilerFor}), and the pass declares which art it emits
 * ({@link BasePackCompiler.emitsArt}). So the answer is assembled from the same
 * three statements the compile itself follows, and a pass that starts or stops
 * emitting art changes this by changing its own declaration. A second table of
 * "types with no image" would be a table free to drift from what is emitted,
 * which is the defect this exists to report rather than to reproduce.
 *
 * **The union across systems**, because a note is compiled by whichever pack
 * claims it: a tree feeding both SoHL and HM3 has two Actor passes, and a field
 * either of them emits is live for the note. Only a field *no* pass emits is
 * inert, and that is the finding this supports.
 *
 * @param {string} type - The note's content type.
 * @returns {{document: string|null, art: readonly string[]}|null} What the type
 *   compiles into and the art it carries there, or `null` where no claim can be
 *   made.
 */
export function emittedArtFor(type) {
    const name = String(type ?? "");
    if (!name) return null;

    // A homepage compiles into a *page*, not a compendium document, so nothing
    // it authors reaches one. It is the one type whose absence from every pack
    // is the intended state (`NEVER_PACKED_TYPES`).
    if (NEVER_PACKED_TYPES.has(name)) return { document: null, art: [] };

    // A folder reaches a pack by a route of its own — it materialises in every
    // pack holding a document that references it — so `packForType` has no
    // answer for it and no compiler class writes it. `folderDocument` does, and
    // a Foundry `Folder` has no artwork at all.
    if (name === FOLDER_TYPE) return { document: "Folder", art: [] };

    const { docType } = packForType(name);
    const passes = [
        COMPILERS[docType],
        ...Object.values(SYSTEM_COMPILERS).map((bySystem) => bySystem[docType]),
    ].filter(Boolean);
    if (!passes.length) return null;

    const art = new Set();
    for (const pass of passes) for (const field of pass.emitsArt ?? []) art.add(field);
    return { document: docType, art: Object.freeze([...art]) };
}

/**
 * Root of the build-only JSON tree for one pack.
 *
 * @param {string} name - The pack name.
 * @param {object} [config] - The resolved build configuration. Defaults to this
 *   repository's.
 * @returns {string} The pack's JSON directory.
 */
export const packJsonDir = (name, config = loadPackConfig()) =>
    path.join(config.paths.packJson, name);

/**
 * The generated JSON of **every** configured Item pack — what the actors pass
 * reads its predefined items from.
 *
 * All of them, not the first: a repository may ship several Item packs,
 * and an actor's embedded items may be sourced from any of them. Finding one
 * pack and stopping is how embedded-item resolution would silently miss every
 * item that landed in another. Returned in configured order, which is also the
 * order they compile in — {@link orderPassesByDependency} keeps the declared
 * order among packs of one type — and every one of them is written before the
 * actors pass that reads them.
 *
 * **Scoped to one system when the caller has one.** A being addresses an
 * item by `(type, shortcode)`, and that address is unique within one system and
 * not across two: `skill:sword` is an HM3 skill *and* a SoHL skill, with
 * different data models behind them. The reference itself is unambiguous — it
 * sits inside a system block, so position says which it means — but the
 * resolver has to know which catalogue it is searching, or it resolves the pair
 * by whichever pack was read first. So an Actor pass reads the Item packs of
 * **its own** system plus the system-neutral ones, which belong to every
 * system. Asking for no system reads them all, which is every single-system
 * build and the behaviour this always had.
 *
 * @param {object} [config] - The resolved build configuration. Defaults to this
 *   repository's.
 * @param {string|null} [system] - The system whose catalogue is wanted. Omitted
 *   or `null`, every Item pack is read.
 * @returns {string[]} Each Item pack's JSON directory. Empty when the
 *   repository ships no items at all, which is a legitimate package: the actors
 *   pass accepts an empty list and reports an item it cannot resolve per
 *   `(type, shortcode)` instead, naming the being.
 */
export function itemPackJsonDirs(config = loadPackConfig(), system = null) {
    return config.packs
        .filter((pack) => pack.type === "Item")
        .filter((pack) => system == null || !pack.system || pack.system === system)
        .map((pack) => packJsonDir(pack.name, config));
}

/**
 * The compiled JSON a bundle may hold copies of, by document type.
 *
 * An `Adventure` carries **copies**, not references, so a bundle resolves its
 * `contents` against compiled output rather than against the content tree — the
 * same arrangement the actors pass has for `itemsSourceDirs`, generalised to
 * every document class an Adventure can hold.
 *
 * Two kinds of pack are left out, each because it holds nothing a note
 * addresses. A **prebuilt** pack's JSON is checked in rather than compiled, so
 * no note is routed into it and nothing in it answers to an address. An
 * **Adventure** pack holds Adventures, and Foundry's `contentFields` has no
 * field for one — a bundle of bundles is not a shape the document admits.
 *
 * **Scoped to one system when the pack has one**, exactly as
 * {@link itemPackJsonDirs} is: a pack declaring `system: sohl` reads that
 * system's packs and the system-neutral ones, so a `(type, shortcode)` that
 * exists in two systems is read out of the right catalogue. Asking for no
 * system reads them all, which is every single-system build.
 *
 * @param {object} [config] - The resolved build configuration. Defaults to this
 *   repository's.
 * @param {string|null} [system] - The system whose documents are wanted.
 *   Omitted or `null`, every pack is read.
 * @returns {Record<string, string[]>} Each readable pack's JSON directory, by
 *   the Foundry document type it holds.
 */
export function bundleSourceJsonDirs(config = loadPackConfig(), system = null) {
    /** @type {Record<string, string[]>} */
    const dirs = {};
    for (const pack of config.packs) {
        if (pack.prebuilt) continue;
        if (pack.type === "Adventure") continue;
        if (system != null && pack.system && pack.system !== system) continue;
        (dirs[pack.type] ??= []).push(packJsonDir(pack.name, config));
    }
    return dirs;
}

/**
 * The document types whose compiled output a pass of this type reads.
 *
 * Asked of the compiler rather than held in a table here, so the dependency
 * lives in the class that does the reading and a consumer's own compiler can
 * declare its own. A type no compiler is registered for waits on nothing —
 * {@link generatePack} reports it as an unknown type, which is the better
 * message.
 *
 * @param {string} type - A pack's document type.
 * @returns {readonly string[]} The types it reads the output of.
 */
function readsOutputOf(type) {
    return COMPILERS[type]?.readsPackOutputOf ?? [];
}

/**
 * The passes to run, ordered so that each one follows the output it reads.
 *
 * **Declaration order is presentation, not compile order.** The same
 * `packs:` list is the manifest's `packs` array, which a consumer orders for a
 * reader browsing compendiums; the actors pass, meanwhile, resolves each
 * being's embedded items against the item passes' *output*. Making one list
 * satisfy both meant an Actor pack declared first compiled only where a
 * previous run had already left `build/packs-json` populated — green on a warm
 * tree, exit 1 on every fresh checkout and every CI runner, and `build/` is
 * gitignored so that is the state CI always starts from.
 *
 * **The reordering is the smallest one that works.** Each step takes the
 * *earliest declared* pass whose dependencies are all already emitted, so a
 * list that was already in a workable order comes back untouched, and one that
 * was not moves exactly the passes that had to move. A dependency is satisfied
 * only when **every** pack of that type has run: a being addresses an item by
 * `(type, shortcode)` without knowing which Item pack ships it, so waiting for
 * one of several would resolve some beings and silently fail others.
 *
 * A dependency on a type this configuration declares no pack of is not waited
 * for. A package may ship an Actor pack and no Item pack; the pass that needs
 * one refuses on its own, with a message about items rather than about order.
 *
 * @param {readonly object[]} packs - The passes to be run, as declared.
 * @returns {object[]} A new list, in compile order. The input is untouched.
 * @throws {Error} If the passes read each other's output in a cycle, which no
 *   order can satisfy. Only reachable from a mis-declared compiler, so it names
 *   the passes rather than blaming the pack list.
 */
export function orderPassesByDependency(packs) {
    const declared = new Set(packs.map((pack) => pack.type));
    const remaining = [...packs];
    const emitted = new Set();
    /** @type {object[]} */
    const ordered = [];

    /** Whether every pack this pass reads the output of has already run. */
    const ready = (pack) =>
        readsOutputOf(pack.type).every(
            (dependency) =>
                !declared.has(dependency) ||
                packs.every((other) => other.type !== dependency || emitted.has(other.name)),
        );

    while (remaining.length) {
        const next = remaining.findIndex(ready);
        if (next === -1) {
            throw new Error(
                `package-build: the configured passes read each other's ` +
                    `output in a cycle (` +
                    `${remaining.map((pack) => `${pack.name} (${pack.type})`).join(", ")}` +
                    `); no compile order can satisfy that.`,
            );
        }
        const [pack] = remaining.splice(next, 1);
        emitted.add(pack.name);
        ordered.push(pack);
    }
    return ordered;
}

/**
 * The dependencies this run cannot satisfy by ordering, because the pass that
 * would produce them is not in it.
 *
 * Ordering answers the whole-package build; a run restricted to one pack
 * (`package-build package compile <name>`) cannot conjure the passes it left
 * out. Where their output is already on disk from an earlier run that is fine
 * — it is how compiling one pack at a time is meant to work — so this reports
 * only what is genuinely absent, and names the pack that would write it rather
 * than the directory that is missing.
 *
 * @param {readonly object[]} running - The passes this run will execute.
 * @param {object} config - The resolved build configuration.
 * @returns {string[]} One message per unsatisfiable dependency.
 */
export function unsatisfiedPassDependencies(running, config) {
    const included = new Set(running.map((pack) => pack.name));
    /** @type {string[]} */
    const messages = [];
    for (const pack of running) {
        for (const dependency of readsOutputOf(pack.type)) {
            for (const producer of config.packs) {
                if (producer.type !== dependency) continue;
                if (included.has(producer.name)) continue;
                const dir = packJsonDir(producer.name, config);
                if (fs.existsSync(dir)) continue;
                messages.push(
                    `pack "${pack.name}" (${pack.type}) reads the compiled ` +
                        `output of the ${producer.type} pack ` +
                        `"${producer.name}", which this run does not compile ` +
                        `and which ${dir} does not hold — compile the whole ` +
                        `package, or compile "${producer.name}" first`,
                );
            }
        }
    }
    return messages;
}

/**
 * Generate the per-entry JSON for one pack into `build/packs-json/<name>/`.
 *
 * @param {object} pack - One entry of the configured pack list.
 * @param {object} config - The resolved build configuration.
 * @param {object} router - The pack router, which decides which pack of this
 *     pass's document type each claimed note belongs in.
 * @param {boolean} routingReporter - Whether this pass reports a note of its
 *     document type that routes nowhere. True for the first configured pack of
 *     the type, so one unroutable note yields one error rather than one per
 *     pack.
 * @param {object} folderNotes - The folder index, which resolves a note's
 *     `packFolder` address to a Foundry folder id and its ancestor chain.
 * @param {object} corpus - The corpus this compile derived once, shared by
 *     every pass so that no two answer "which files are the corpus?"
 *     differently.
 * @param {import("./exception-run.mjs").ExceptionStage} exceptionTracker - Shared compilation participant.
 * @param {Map<string, object>} droppedItems - Rejected local Items and their first retained causes.
 * @param {Set<string>} unresolvedFolders - The note and address pairs whose
 *     unmatched `packFolder` this build has already warned about, shared by
 *     every pass.
 * @returns {Promise<{errors: number, compiled: number}>} The compiler's error
 *     count (0 on success) and the number of entries it wrote.
 */
async function generatePack(
    { name, type, companions, system },
    config,
    router,
    routingReporter,
    folderNotes,
    corpus,
    exceptionTracker,
    droppedItems,
    unresolvedFolders,
) {
    const contentBase = config.paths.content;
    const dest = packJsonDir(name, config);

    const packClass = compilerFor(type, system ?? null);
    if (!packClass) {
        log.error(
            `Pack ${name}: no compiler for document type "${type}" — the ` +
                `configured pack list names a type this toolchain cannot compile.`,
        );
        return { errors: 1, compiled: 0 };
    }

    log.info(`Pack ${name}: ${contentBase} → ${dest}`);

    // Which folder notes this pack turned out to hold something for. A folder
    // materialises in every pack holding a document that references it, so the
    // set is not knowable until the pass has compiled, which is why these
    // documents are written after `compile()`.
    /** @type {Set<import("./folder-notes.mjs").FolderNote>} */
    const referencedFolders = new Set();

    /**
     * The Foundry folder id a note names, by its folder note's address.
     *
     * `packFolder` names a folder **note**, resolved through the address index
     * shared by the whole build. An address that matches no folder note is a
     * warning, not an error: the document is filed at the pack root and the
     * build goes on. Each note and address pair warns once per build, however
     * many packs file the note.
     *
     * A map keyed by pack names one address per pack. This pack takes its own
     * entry, or the `default` entry when the map has none for it. A map with
     * neither entry names no folder here, so the document sits at the pack
     * root without a warning.
     *
     * @param {string|object|null|undefined} value - As authored: an address,
     *     or a map of addresses keyed by pack.
     * @param {{note?: string}} [options] - The path of the note being compiled.
     * @returns {string|null} The folder id, or `null` for an absent value or
     *     one that matches no folder note.
     */
    const resolver = (authored, options) => {
        const value =
            authored != null && typeof authored === "object" && !isAddressTuple(authored) ?
                Object.hasOwn(authored, name) ?
                    authored[name]
                :   authored[DEFAULT_PARENT]
            :   authored;
        if (value == null || value === "") return null;
        let folder;
        try {
            folder = folderNotes.resolve(value);
        } catch (err) {
            // Keyed by the canonical address: a parsed address is a plain
            // object, so two different addresses would share a string form.
            const address = isAddressTuple(value) ? renderAddress(value) : String(value);
            const key = JSON.stringify([options?.note ?? null, address]);
            if (!unresolvedFolders.has(key)) {
                unresolvedFolders.add(key);
                emitDiagnostic({
                    rule: "compile.note-warning",
                    file: options?.note,
                    severity: "warning",
                    message: `packFolder: ${err.message}; the document is filed at the pack root`,
                });
            }
            return null;
        }
        // Its ancestors with it: a `Folder` whose parent is absent from the
        // pack is an orphan Foundry renders at the root, so materialising a
        // folder without its chain breaks the tree at the top rather than
        // merely leaving it incomplete.
        referencedFolders.add(folder);
        // Asked of *this* pack: a folder's hierarchy is per-pack even though
        // its identity is not, so the chain that has to come with it is the
        // chain it has here.
        for (const ancestor of folderNotes.ancestorsOf(folder, name)) {
            referencedFolders.add(ancestor);
        }
        return folder.id;
    };

    // Wipe and recreate so removed content notes leave no stale JSON.
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });

    // A companion pack is written by the same pass — the scenes pass also emits
    // the adventures that bundle them — so it is wiped on the same schedule.
    const companionDests = {};
    for (const companion of companions) {
        const companionDest = packJsonDir(companion.name, config);
        fs.rmSync(companionDest, { recursive: true, force: true });
        fs.mkdirSync(companionDest, { recursive: true });
        companionDests[companion.name] = companionDest;
    }

    const pack = new packClass({
        contentBase,
        dest,
        // The corpus this compile derived once, shared by every pass.
        corpus,
        exceptionTracker,
        droppedItems,
        companionDests,
        // The actors pass resolves each being's embedded items against the items
        // passes' output. An unwritten sibling-directory contract
        // (`path.resolve(dest, "..", "items")`); the configured pack list names
        // the Item packs, so the dependency is stated rather than assumed
        // — and it is every Item pack, since a repository may ship more
        // than one.
        // Scoped to this pack's system, so a being resolves `(type, shortcode)`
        // against its own system's catalogue and the neutral one.
        itemsSourceDirs: itemPackJsonDirs(config, system ?? null),
        // The catalogue of a package this repository depends on but does
        // not contain, for a repository that authors beings without
        // holding the items they are assembled from. Cache-only: a cold
        // cache throws naming `package-build deps fetch` rather than
        // downloading inside a compile. Scoped to this pack's system for the
        // reason the local half is: both halves answer one lookup, so a
        // dependency shipping two systems' items would otherwise supply the
        // wrong vocabulary's document for an address that exists in both.
        foreignSourceDirs: foreignItemCatalogDirs(config, system ?? null),
        // The bundles pass resolves each Adventure's members against the output
        // of every pass that produces one. Stated from the configured pack list
        // for the same reason `itemsSourceDirs` is, and scoped to this
        // pack's system so a bundle holds the catalogue it is compiled for.
        bundleSourceDirs: bundleSourceJsonDirs(config, system ?? null),
        config,
        folderResolver: resolver,
        // One answer to "which files are the corpus?", from the configuration
        // this build resolved rather than from the working directory.
        skipDirectories: config.skipDirectories,
        packName: name,
        // Which system this pack's documents are stamped for.
        packSystem: system ?? null,
        docType: type,
        router,
        routingReporter,
    });
    await pack.compile();

    // After the pass, because only now is it known what this pack references.
    // One folder note materialises in several packs — the items pack and the
    // journals pack both hold it when both hold something filed in it — and
    // every copy carries the same `_id`, which is what files a documentation
    // journal beside the item it describes rather than in a folder that merely
    // looks alike.
    writeFolderNoteDocs(
        referencedFolders,
        folderNotes,
        statsForPack(system, config),
        dest,
        type,
        name,
    );

    return { errors: pack.errorCount, compiled: pack.compiledCount };
}

/**
 * Write one `Folder` document per referenced folder note into a pack.
 *
 * Emitted in address order rather than in the order the pass happened to
 * reference them, so the same tree compiles to the same bytes on every run.
 *
 * @param {Set<import("./folder-notes.mjs").FolderNote>} referenced - The folder
 *   notes this pack holds something for, ancestors included.
 * @param {object} folderNotes - The folder-note index.
 * @param {object} stats - The `_stats` block every emitted document carries.
 * @param {string} dest - The pack's JSON directory.
 * @param {string} documentType - The document class the pack holds.
 * @param {string} packName - Which pack, so each folder takes the parent it has
 *   *here* rather than the one it has by default.
 * @returns {void}
 */
function writeFolderNoteDocs(referenced, folderNotes, stats, dest, documentType, packName) {
    if (referenced.size === 0) return;
    const ordered = [...referenced].sort((a, b) => (a.address < b.address ? -1 : 1));
    for (const folder of ordered) {
        const doc = folderDocument(
            folder,
            folderNotes.parentOf(folder, packName),
            documentType,
            stats,
        );
        fs.writeFileSync(
            path.join(dest, folderFilename(folder.name, folder.id)),
            JSON.stringify(doc, null, 2),
            "utf8",
        );
    }
    log.info(`Emitted ${ordered.length} folder-note document(s) to ${dest}`);
}

/**
 * The passes that compiled nothing when they were expected to compile
 * something — a build failure, not a quiet no-op.
 *
 * A pack ships blank whenever every note in a full tree was rejected — by a
 * `selects` that claims nothing, or a `pack:` that routes everything elsewhere
 * — and the build then exits 0. The empty-tree guard in
 * {@link generatePacksJson} cannot see that: the tree is full, it is the
 * *output* that is empty.
 *
 * @param {Array<{name: string, compiled: number, mayBeEmpty?: boolean}>} passes -
 *     One entry per generated pack.
 * @returns {string[]} One message per pass that must not have been empty.
 */
export function emptyPassErrors(passes) {
    return passes
        .filter((pass) => !pass.mayBeEmpty && pass.compiled === 0)
        .map(
            (pass) =>
                `Pack "${pass.name}" compiled 0 entries from a non-empty ` +
                `content tree. Every note was rejected — check that the tree ` +
                `holds notes of the type this pack claims, and that their ` +
                `\`pack:\` routes here, or declare the pack \`mayBeEmpty\` if it ` +
                `genuinely ships nothing.`,
        );
}

/**
 * Where the module ships the drawings its generated sections name, below the
 * staged package root: `assets/generated/`, so a section's
 * `generated/from-<shortcode>.svg` resolves inside the install as every other
 * own-package pathname does — `modules/<id>/assets/generated/…`.
 *
 * The staged package root is the directory holding the compiled packs, which
 * the manifest addresses as `packs/<name>`.
 *
 * @param {object} config - The resolved configuration.
 * @returns {string} The directory, absolute.
 */
function stagedDrawingDir(config) {
    return path.join(path.dirname(config.paths.stage), "assets", GENERATED_DRAWING_DIR);
}

/**
 * Draw the map from each place given a **From here** section and stage it
 * into the module, where the section's image resolves. Drawn under
 * `build/map/foundry/` and copied, so the `.dot` each drawing is made from
 * stays out of the module.
 *
 * @param {object[]} records - The corpus this compile derived.
 * @param {object} config - The resolved configuration.
 * @returns {Promise<object[]>} What drawing found, as diagnostics.
 */
async function stageGeneratedDrawings(records, config) {
    // Imported here: the derivation reads the map world, which reaches the
    // content index, and a static import from this module would close a cycle
    // through the compilers.
    const { drawMapsFrom } = await import("./derived-sections.mjs");
    let foreignIndex = new Map();
    try {
        const { loadForeignIndexes } = await import("./metadata-index.mjs");
        foreignIndex = loadForeignIndexes(config, [config.contentPackage]).index;
    } catch {
        foreignIndex = new Map();
    }
    const staged = stagedDrawingDir(config);
    fs.rmSync(staged, { recursive: true, force: true });
    const { maps, findings } = drawMapsFrom(records, {
        outDir: path.join(config.rootDir, "build", "map", "foundry"),
        foreignIndex,
        config,
    });
    if (maps.size) fs.mkdirSync(staged, { recursive: true });
    for (const [name, file] of maps) fs.copyFileSync(file, path.join(staged, name));
    return findings;
}

/**
 * Generate the build-only JSON for every pack (or one, when `only` is given).
 *
 * @param {object} [opts]
 * @param {string} [opts.only] - Restrict to a single pack name.
 * @param {object} [opts.config] - The resolved build configuration. Defaults to
 *   this repository's. Supplying one is how a caller compiles a *different*
 *   package's tree — and how the guard-order test below induces id drift, now
 *   that the manifest is located by configuration rather than by the working
 *   directory.
 * @param {import("./content-session.mjs").ContentSession} [opts.session] - Same configuration, root and scope as this generation.
 * @param {import("./exception-run.mjs").ExceptionStage} [opts.exceptionTracker] - Shared compilation participant.
 * @param {boolean} [opts.reportCurrencyWarnings=true] - Emit currency warnings unless lint already reported them.
 * @param {boolean} [opts.reportPreparation=true] - Emit shared preparation findings; false when already reported by the caller.
 * @returns {Promise<number>} Total error count across the generated packs.
 * @throws {Error} If the configured Foundry package id has drifted from the
 *   shipped manifest's `id` (see `package-manifest.mjs`).
 */
export async function generatePacksJson({
    only,
    config = loadPackConfig(),
    session,
    exceptionTracker = session?.exceptionStage,
    reportPreparation = true,
    reportCurrencyWarnings = true,
} = {}) {
    assertPrivateArtRoots(privateArtRoots(config), [
        ...(!fs.existsSync(config.paths.packJson) ? [config.paths.packJson] : []),
        ...config.packs
            .filter(
                (pack) =>
                    !pack.prebuilt &&
                    (!only ||
                        pack.name === only ||
                        pack.companions.some((companion) => companion.name === only)),
            )
            .flatMap((pack) => [pack.name, ...pack.companions.map((companion) => companion.name)])
            .map((name) => path.join(config.paths.packJson, name)),
        stagedDrawingDir(config),
        path.join(config.rootDir, "build", "map", "foundry"),
    ]);
    // Before anything is generated: every UUID written below is addressed to
    // the configured `foundryPackage`, so a value that has drifted from the shipped
    // manifest's `id` produces a whole pack of links that resolve nowhere.
    // Throws rather than counting an error — there is nothing worth compiling.
    //
    const contentBase = config.paths.content;
    session?.assertContext({ config, contentBase, skipDirectories: config.skipDirectories });
    if (!fs.existsSync(contentBase)) {
        log.error(`Content tree not found at ${contentBase}.`);
        return 1;
    }
    // A tree that is present but empty compiles zero documents *without an
    // error*, and ships blank compendiums. Refuse instead: this only happens
    // when the generated tree was never exported, or exported from the wrong
    // place, and neither is something to build on.
    const noteCount = countContentNotes(contentBase);
    if (noteCount === 0) {
        log.error(
            `Content tree at ${contentBase} holds no notes, so every pack would ` +
                `compile empty. The configured content root is ` +
                `this repository's own source — check out the tree.`,
        );
        return 1;
    }
    log.info(`Content tree: ${noteCount} note(s) at ${contentBase}`);

    // One router per configuration, so every pass agrees about where a note
    // goes, and the first pack of each document type owns the error message for
    // a note of that type that goes nowhere. Resolved here because the corpus
    // below is derived against it, and the corpus is what every reader from
    // this point on reads.
    const router = session?.router ?? routerFor(config);

    // The corpus every pass runs over, and the three whole-tree indexes built
    // over it, derived **once** for the whole compile. Each is a pure
    // function of (tree, scope, router), none of which varies between passes —
    // `router` is one object, handed to all of them — so the passes were
    // deriving the same answers over and over. Compiling `sohl` read every note
    // twenty times before this: four per pass, five passes.
    //
    // Derived here, before the first reader: the unclaimed-type check below is
    // one, and a check that walked the tree itself would be answering about a
    // different corpus from the one the passes then compile.
    const corpusProblems = session?.problems ?? [];
    const corpusWarnings = session?.warnings ?? [];
    const corpus = await buildCompileCorpus({
        contentBase,
        skipDirectories: config.skipDirectories,
        router,
        config,
        problems: corpusProblems,
        warnings: corpusWarnings,
        session,
    });
    const currencyIndex = buildLinkIndex(contentBase, {
        config,
        skipDirectories: config.skipDirectories,
        records: corpus.records,
        parsed: corpus.parsed,
        foreign: corpus.foreign,
    });
    for (const note of currencyIndex.notes) {
        const address =
            note.address == null ? null : settlementNoteAddress(note, config.contentPackage);
        for (const finding of checkPolityCurrency(note, { index: currencyIndex })) {
            if (finding.severity !== "warning") continue;
            if (address && exceptionTracker?.suppress({ rule: finding.rule, address })) continue;
            if (reportCurrencyWarnings) emitDiagnostic(finding);
        }
    }
    populationJournalPlan(corpus.records, {
        router,
        config,
        parsed: corpus.parsed,
        contentBase,
        privateTables: corpus.audiences.all.sqlTables,
        foreign: corpus.foreign,
        resolve: (address) => resolvePopulationReference(corpus.audiences.all.linkIndex, address),
    });
    if (reportPreparation)
        for (const finding of [...corpusProblems, ...corpusWarnings]) emitDiagnostic(finding);
    for (const finding of await stageGeneratedDrawings(corpus.records, config))
        emitDiagnostic(finding);

    // A note whose `type:` no configured pack claims compiles into nothing, and
    // no pass gets far enough to reject it, so the silence has no owner. Asked once, of the whole configuration, because
    // that is the only place it can be answered: a per-pass check would report
    // every type a system deliberately does not map, which is exactly the
    // silence the rule requires. Independent of `only`, since it is a fact about the
    // configured pack list rather than about which passes this run executes.
    const unclaimed = unclaimedNoteFindings(config, undefined, {
        records: corpus.records,
        parsed: corpus.parsed,
    });
    for (const finding of unclaimed) emitDiagnostic(finding);

    fs.mkdirSync(config.paths.packJson, { recursive: true });

    // A companion pack has no pass of its own — naming it selects the pass that
    // writes it, so `compile adventures` is not a silent no-op.
    //
    // A **prebuilt** pack has no pass either, and for a plainer reason: its
    // per-document JSON is checked in. Passed over rather than compiled — which
    // it could not be otherwise, since the only prebuilt pack in the wild
    // holds Adventures and no compiler was registered for that document type,
    // so the pack failed the build with "no compiler for document type". Now
    // one is registered, and running it would wipe `build/packs-json/<name>/`
    // and write nothing into it — then report the empty pass as an error.
    const packs = config.packs.filter(
        (pack) =>
            !pack.prebuilt &&
            (!only ||
                pack.name === only ||
                pack.companions.some((companion) => companion.name === only)),
    );
    // Built once for the whole build, not once per pack: a folder note is one
    // definition with one address, and every pass resolves against the same
    // index. A dangling `parent` or a parent cycle is therefore reported once,
    // as a fact about the tree, rather than once per pass that happened to walk
    // it.
    let folderNotes;
    try {
        folderNotes = buildFolderNoteIndex(
            collectFolderNotes(
                // Folder pins are authored ids; index-derived ids must not
                // turn an unpinned folder into a pinned one.
                corpus.records
                    .filter(
                        (record) =>
                            isNoteRecord(record) &&
                            String(record.type ?? "").toLowerCase() === FOLDER_TYPE,
                    )
                    .map((record) => {
                        const absPath = noteFile(contentBase, record);
                        // The authored frontmatter, with the name the index
                        // derived where the note leaves `full` out.
                        return {
                            frontmatter: decodeNoteAddresses(
                                withIndexedName(
                                    structuredClone(corpus.parsed.get(absPath).frontmatter),
                                    record,
                                ),
                                noteAddressContext(config),
                            ),
                            absPath,
                        };
                    }),
                // The package this build resolved, not the ambient accessor:
                // they are the same value in a real repository and different
                // ones under `PACKAGE_BUILD_CONFIG`, in a worktree, or in a
                // test.
                config.contentPackage,
            ),
        );
    } catch (err) {
        emitDiagnostic({
            rule: "generate.content-unreadable",
            file: err.absPath ?? contentBase,
            severity: "error",
            message: err.message,
        });
        return 1;
    }

    const firstOfType = new Map();
    for (const pack of config.packs) {
        if (!firstOfType.has(pack.type)) firstOfType.set(pack.type, pack.name);
    }

    // Compile order is derived from what each pass reads, not from the order
    // `packs:` declares — that list is also the manifest's, which a consumer
    // orders for a reader.
    const ordered = orderPassesByDependency(packs);
    if (ordered.some((pack, index) => pack !== packs[index])) {
        log.info(
            `Pass order: ${ordered.map((pack) => pack.name).join(", ")} — a ` +
                `pass that reads another's output compiles after it, whatever ` +
                `order \`packs:\` declares.`,
        );
    }

    // What ordering cannot reach: a run restricted to one pack, whose
    // dependencies are simply not in it and not on disk either.
    const unsatisfied = unsatisfiedPassDependencies(ordered, config);
    if (unsatisfied.length) {
        for (const message of unsatisfied) {
            emitDiagnostic({
                rule: "generate.pass-dependency-unsatisfied",
                severity: "error",
                message,
            });
        }
        return unsatisfied.length + unclaimed.length;
    }

    const droppedItems = new Map();
    const unresolvedFolders = new Set();
    let totalErrors = unclaimed.length + corpusProblems.length;
    const passes = [];
    for (const pack of ordered) {
        const { errors, compiled } = await generatePack(
            pack,
            config,
            router,
            firstOfType.get(pack.type) === pack.name,
            folderNotes,
            corpus,
            exceptionTracker,
            droppedItems,
            unresolvedFolders,
        );
        totalErrors += errors;
        passes.push({
            name: pack.name,
            compiled,
            mayBeEmpty: pack.mayBeEmpty,
        });
    }

    for (const message of emptyPassErrors(passes)) {
        log.error(message);
        totalErrors++;
    }
    return totalErrors;
}
