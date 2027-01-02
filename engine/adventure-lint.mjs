/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { blockTokens } from "./markdown-blocks.mjs";
import { scanAlerts } from "./content-alerts.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { isAddressTuple, parseAddress, readRef, renderAddress, splitAnchor } from "./address.mjs";
import { positionOfFrontmatterPath, positionOfLiteral } from "./diagnostics.mjs";
import { NOTE_TOP_LEVEL_KEYS, NOTE_VOCABULARY, isGmNote } from "./note-vocabulary.mjs";
import {
    DEFAULT_ADVENTURE_TERMS,
    SUPERSEDED_PARTY_KEYS,
    SUPERSEDED_SCENARIO_KEYS,
} from "./adventure-terms.mjs";
import { collectAnchors } from "./anchors.mjs";
import { sceneSession, sessionBudget } from "./adventure-budget.mjs";
import {
    ADVENTURE_ROLE,
    PLAYABLE_SCENE_KEYS,
    SCENE_ENVIRONMENT_KEYS,
    SCENE_ROLE_LISTS,
    OBJECTIVE_LEVELS,
    adventureScenes,
    eachObjective,
    isAdventureScene,
    playableScenes,
    scenarioRoleUnion,
} from "./scenario-scenes.mjs";
import { slugify } from "./content-slug.mjs";
import { scanHeadingAttributes } from "./heading-attributes.mjs";
import { WIKILINK } from "./wikilink-pattern.mjs";
import { parseWikilink } from "./wikilink-syntax.mjs";

const map = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const list = (value) => (Array.isArray(value) ? value : []);
const integer = (value) => Number.isInteger(value);
const display = (value) => {
    if (value === undefined) return "undefined";
    if (value === null) return "null";
    if (typeof value === "object") {
        try {
            return JSON.stringify(value) ?? "[object]";
        } catch {
            return "[object]";
        }
    }
    return String(value);
};
const number = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
/** Whether the note states a value: absent, `null` and `""` state nothing. */
const stated = (value) => value !== undefined && value !== null && value !== "";

/** The lists a scene carries, each entry `{id, ref, text, condition}`. */
const SCENE_LISTS = Object.freeze(["prerequisites", "rewards", "obstacles"]);

/** The id patterns the guide gives a revelation, a twist and a puzzle. */
const REVELATION_ID = /^R\d+$/;
const TWIST_ID = /^T\d+$/;
const PUZZLE_ID = /^PZ\d+$/;

/** A filled **If it runs long.** body field, in any letter case: the label, then text on the same line. */
const RUNS_LONG_FIELD = /^[ \t]*(?:[-*][ \t]+)?\*\*If it runs long\.\*\*[ \t]*\S/im;

/** The `{ref, text}` lists under a scene's `environment`, by path. */
const ENVIRONMENT_LISTS = Object.freeze([
    ["layouts"],
    ["conditions", "hazards"],
    ["conditions", "law"],
    ["conditions", "customs"],
    ["world", "recent"],
    ["world", "elsewhere"],
    ["economy", "prices"],
]);

/**
 * A list of names as a sentence: `S1`, `S1 and S2`, `S1, S2 and S3`.
 *
 * @param {readonly unknown[]} items - The names.
 * @returns {string} The sentence.
 */
const sentence = (items) => {
    const all = items.map(display);
    return all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
};

/**
 * Check an adventure note. All findings are advisory.
 *
 * Scenes may be played in any order, or skipped, so no check reads an order of
 * play into a scene's prerequisites and rewards. The scene with `role:
 * adventure` stands for the whole adventure: it is never counted, ordered or
 * timed, and its entries count as one scene's. A prerequisite is a hint: the
 * report lists where the adventure gives what it names, and warns only when
 * nothing does.
 *
 * @param {object} note - `file`, `raw`, `body` and the parsed `frontMatter`.
 * @param {object} [options] - What to check.
 * @param {boolean} [options.checkBody] - Hold the body to the front matter.
 * @param {object} [options.terms] - The adventure vocabularies and timings.
 * @param {readonly string[]} [options.topLevelKeys] - The note's top-level keys.
 * @param {readonly string[]} [options.subTypes] - The scenario subtypes checked.
 * @param {(address: string) => ({type?: string, subType?: string, minutes?: number|null}|undefined)} [options.noteInfo] -
 *   A note's type, subtype and stated scene minutes by canonical Address, for
 *   the handout check and a random encounter's cost.
 * @param {object} [options.addressContext] - The package and note types an
 *   Address is read against, for the handout check and a random encounter's cost.
 * @returns {{findings: object[], budget: object[], entries: object, needs: object[], filled: string[], fromCast: object[], objectives: object[]}}
 *   The findings, each session's budget, the entry counts, each
 *   same-note prerequisite with the scenes that give it, the keys filled,
 *   each scene's "from cast" figure, and each scene's objectives.
 */
export function lintAdventure(
    note,
    {
        checkBody = false,
        terms = DEFAULT_ADVENTURE_TERMS,
        topLevelKeys = NOTE_TOP_LEVEL_KEYS,
        subTypes = ["adventure"],
        noteInfo,
        addressContext,
    } = {},
) {
    const { file, body = "", raw = "" } = note;
    if (note.frontMatter === null)
        return {
            findings: [
                {
                    file,
                    severity: "warning",
                    rule: "adventure.v01",
                    message: "no YAML front matter",
                },
            ],
            budget: [],
            entries: entryCounts({}, []),
            needs: [],
            filled: [],
            fromCast: [],
            objectives: [],
        };
    const fm = map(note.frontMatter);
    const data = map(fm.data);
    const text = typeof body === "string" ? body : "";
    const findings = [];
    const warn = (rule, message, path = [], literal) => {
        const position =
            literal ? positionOfLiteral(raw, literal) : positionOfFrontmatterPath(raw, path);
        findings.push({
            file,
            ...position,
            severity: "warning",
            rule: `adventure.v${rule}`,
            message,
        });
    };
    const alertStarts = new Set(scanAlerts(text).blocks.map((block) => block.start));
    const playerRanges = scanBlocks(text).blocks.filter((block) => block.role);
    let quoteDepth = 0;
    for (const token of blockTokens(text)) {
        if (token.type === "blockquote_close") {
            quoteDepth--;
            continue;
        }
        if (token.type !== "blockquote_open" || !token.map) continue;
        quoteDepth++;
        const start = token.map[0];
        if (
            quoteDepth !== 1 ||
            alertStarts.has(start) ||
            playerRanges.some((block) => start > block.start && start < block.end)
        )
            continue;
        const bodyOffset = raw.indexOf(text);
        const bodyLine = bodyOffset < 0 ? 1 : raw.slice(0, bodyOffset).split("\n").length;
        findings.push({
            file,
            line: bodyLine + start,
            column: 1,
            severity: "info",
            rule: "adventure.v26",
            message:
                "a plain blockquote may be player text; mark player text with a readaloud or handout block",
        });
    }
    const at = (...path) => ["data", ...path];
    for (const key of Object.keys(fm))
        if (!topLevelKeys.includes(key)) warn("01", `unknown top-level key '${key}'`, [key]);
    for (const key of ["shortcode", "description"])
        if (!fm[key]) warn("01", `missing '${key}'`, [key]);
    if (!map(fm.name).full) warn("01", "missing 'name.full'", ["name", "full"]);
    if (fm.type !== "scenario" || !subTypes.includes(fm.subType))
        warn("01", "type must be 'scenario' and subType a selected subtype", ["type"]);
    for (const [key, carrier] of Object.entries(SUPERSEDED_SCENARIO_KEYS))
        if (Object.hasOwn(data, key))
            warn("24", `data.${key} is deprecated and ignored; use ${carrier} instead`, at(key));
    for (const key of Object.keys(SUPERSEDED_PARTY_KEYS))
        if (Object.hasOwn(map(data.party), key))
            warn("24", `data.party.${key} is deprecated and ignored; delete it`, at("party", key));
    // Every key is optional: an adventure may be an outline, so a check reads
    // only what the note states, and nothing is reported for being absent.
    const shape = data.shape;
    if (stated(shape) && !terms.shapes.includes(shape))
        warn("02", `data.shape '${display(shape)}' is not a shape`, at("shape"));
    let sessions = data.plannedSessions;
    if (!integer(sessions) || sessions < 1 || sessions > 4) {
        if (stated(sessions))
            warn(
                "02",
                "data.plannedSessions must be an integer from 1 to 4",
                at("plannedSessions"),
            );
        sessions = 1;
    }
    const assumes = map(map(data.party).assumes);
    if (
        map(data.party).assumes != null &&
        (typeof data.party.assumes !== "object" || Array.isArray(data.party.assumes))
    )
        warn(
            "05",
            "party.assumes must be a map of capabilities to positive integers",
            at("party", "assumes"),
        );
    for (const [cap, count] of Object.entries(assumes)) {
        if (!terms.capabilities.includes(cap))
            warn(
                "05",
                `party.assumes '${display(cap)}' is not a capability`,
                at("party", "assumes", cap),
            );
        if (!integer(count) || count <= 0)
            warn(
                "05",
                `party.assumes '${display(cap)}' must be a positive integer`,
                at("party", "assumes", cap),
            );
    }
    // The adventure scene stands for the whole adventure and is never played:
    // every check that counts, orders or times scenes reads the playable ones.
    const allScenes = list(data.scenes).map(map);
    const position = new Map(list(data.scenes).map((scene, i) => [scene, i]));
    const scenes = playableScenes(data.scenes);
    const adventure = adventureScenes(data.scenes);
    const indexOf = (scene) => position.get(scene);
    const ids = allScenes.map((s) => s.id),
        idset = new Set(ids);
    if (ids.length !== idset.size) warn("04", "scene IDs are not unique", at("scenes"));
    if (adventure.length > 1)
        warn(
            "25",
            `${adventure.length} scenes have role '${ADVENTURE_ROLE}'; one scene stands for the whole adventure`,
            at("scenes", indexOf(adventure[1]), "role"),
        );
    for (const s of adventure)
        for (const key of PLAYABLE_SCENE_KEYS)
            if (Object.hasOwn(s, key))
                warn(
                    "25",
                    `${display(s.id)}: the adventure scene is never played, so '${key}' belongs on a playable scene`,
                    at("scenes", indexOf(s), key),
                );
    for (const s of scenes)
        for (const key of Object.keys(map(s.environment)))
            if (!SCENE_ENVIRONMENT_KEYS.includes(key))
                warn(
                    "25",
                    `${display(s.id)}: a playable scene's environment holds its own when and conditions; '${key}' belongs on the adventure scene`,
                    at("scenes", indexOf(s), "environment", key),
                );
    // The adventure scene's first objective names the adventure's question.
    if (adventure.length) {
        const [question] = list(adventure[0].objectives);
        const name = map(question).name;
        if (stated(name) && (typeof name !== "string" || !name.trim().endsWith("?")))
            warn(
                "02",
                `${display(adventure[0].id)}: the first objective names the adventure's question; end it with a question mark`,
                at("scenes", indexOf(adventure[0]), "objectives", 0, "name"),
            );
    }
    const byRole = Object.fromEntries(
        ["opening", "middle", "climax"].map((role) => [
            role,
            scenes.filter((s) => s.role === role),
        ]),
    );
    // The scene structure is read once the scenes state their roles.
    if (scenes.some((s) => stated(s.role))) {
        if (byRole.opening.length !== 1 || byRole.climax.length !== 1)
            warn("04", "consider exactly one opening and one climax", at("scenes"));
        if (byRole.middle.length < 2 * sessions)
            warn(
                "04",
                `${byRole.middle.length} middle scenes for ${sessions} session(s); the list is still short of ${2 * sessions}`,
                at("scenes"),
            );
    }
    const usedCaps = new Set();
    for (const s of scenes) {
        const p = (...keys) => at("scenes", indexOf(s), ...keys);
        if (stated(s.role) && !terms.roles.includes(s.role))
            warn(
                "04",
                `${display(s.id)}: role '${display(s.role)}' is not opening, middle, climax or adventure`,
                p("role"),
            );
        if (stated(s.session) && (!integer(s.session) || s.session < 1 || s.session > sessions))
            warn("04", `${display(s.id)}: session is outside 1..${sessions}`, p("session"));
        if (stated(s.kind) && !terms.sceneKinds.includes(s.kind))
            warn(
                "05",
                `${display(s.id)}: kind '${display(s.kind)}' is not a scene kind`,
                p("kind"),
            );
        list(s.leans).forEach((cap, j) => {
            usedCaps.add(cap);
            if (!terms.capabilities.includes(cap))
                warn(
                    "05",
                    `${display(s.id)}: '${display(cap)}' is not a capability`,
                    p("leans", j),
                );
        });
        if (s.role === "middle" && stated(s.leans) && new Set(list(s.leans)).size < 2)
            warn(
                "06",
                `${display(s.id)}: consider leaning a middle scene on at least two capabilities`,
                p("leans"),
            );
    }
    // A scene's leads are suggested next scenes, not a path. These notes ask
    // for more ways on and in, against dead ends; none requires an order, and
    // none fires before the scenes state any leads.
    const need = terms.openShapes.includes(shape) ? 2 : 1,
        graph = new Map(),
        playableIds = new Set(scenes.map((s) => s.id)),
        adventureIds = new Set(adventure.map((s) => s.id)),
        leadsStated = scenes.some((s) => stated(s.leads));
    for (const s of scenes) {
        const i = indexOf(s);
        const leads = list(s.leads);
        graph.set(s.id, leads);
        leads.forEach((lead, j) => {
            if (adventureIds.has(lead))
                warn(
                    "07",
                    `${display(s.id)}: suggested lead '${display(lead)}' names the adventure scene, which is never played`,
                    at("scenes", i, "leads", j),
                );
            else if (!playableIds.has(lead))
                warn(
                    "07",
                    `${display(s.id)}: suggested lead '${display(lead)}' names no scene`,
                    at("scenes", i, "leads", j),
                );
        });
        const ways = new Set(leads).size;
        if (leadsStated && ["opening", "middle"].includes(s.role) && ways < need) {
            const count =
                ways === 0 ? "no suggested way"
                : ways === 1 ? "one suggested way"
                : `${ways} suggested ways`;
            const where = stated(shape) ? ` in a ${display(shape)} adventure` : "";
            warn(
                "07",
                `${display(s.id)} has ${count} on; consider ${ways === 0 ? "one" : "another"}${where}`,
                at("scenes", i, "leads"),
            );
        }
    }
    if (leadsStated && byRole.opening.length) {
        const seen = new Set(),
            stack = [byRole.opening[0].id];
        while (stack.length) {
            const id = stack.pop();
            if (!seen.has(id)) {
                seen.add(id);
                for (const lead of graph.get(id) || []) stack.push(lead);
            }
        }
        for (const s of scenes)
            if (["middle", "climax"].includes(s.role) && !seen.has(s.id))
                warn(
                    "08",
                    `${display(s.id)} has no suggested way in from the opening's leads; consider a lead to it`,
                    at("scenes", indexOf(s), "id"),
                );
    }
    // The adventure scene's clock is the antagonist's plan; a playable
    // scene's clock is a local countdown, held only to an event and a sign.
    for (const s of adventure) {
        const clock = list(s.clock);
        if (clock.length && (clock.length < 3 || clock.length > 6))
            warn(
                "09",
                `${display(s.id)}: clock has ${clock.length} steps; ${clock.length < 3 ? "the list is still short of three" : "six is the most a table can track"}`,
                at("scenes", indexOf(s), "clock"),
            );
    }
    for (const s of [...adventure, ...scenes])
        list(s.clock).forEach((step, j) => {
            if (!map(step).event || !map(step).sign)
                warn(
                    "09",
                    `${display(s.id)}: clock step ${j + 1} needs an event and a sign`,
                    at("scenes", indexOf(s), "clock", j),
                );
        });

    // Every entry of a scene's lists, with where it sits; the adventure
    // scene's entries count as one scene's.
    // An objective's rewards and prerequisites, at any depth, are its scene's.
    const sceneEntries = [];
    allScenes.forEach((s, i) => {
        const push = (entry, kind, path) =>
            sceneEntries.push({
                entry: map(entry),
                raw: entry,
                kind,
                scene: s.id,
                adventure: isAdventureScene(s),
                path,
            });
        eachObjective(s.objectives, at("scenes", i, "objectives"), (objective, path) => {
            push(objective, "objectives", path);
            for (const kind of ["rewards", "prerequisites"])
                list(objective[kind]).forEach((entry, j) => push(entry, kind, [...path, kind, j]));
        });
        SCENE_LISTS.forEach((kind) =>
            list(s[kind]).forEach((entry, j) => push(entry, kind, at("scenes", i, kind, j))),
        );
    });
    const keyedAreas = allScenes.flatMap((s, i) =>
        list(s.locations)
            .map((entry, j) => ({ entry: map(entry), path: at("scenes", i, "locations", j) }))
            .filter(({ entry }) => typeof entry.id === "string" && entry.id),
    );

    const maps = allScenes.flatMap((s, i) =>
        list(s.maps)
            .map((entry, j) => ({ entry: map(entry), path: at("scenes", i, "maps", j) }))
            .filter(({ entry }) => typeof entry.id === "string" && entry.id),
    );

    // The note's frontmatter ids, one namespace: scenes and their objectives,
    // keyed areas, maps, prerequisites, rewards and obstacles.
    const declared = [
        ...allScenes.map((s, i) => ({
            id: s.id,
            what: "scene",
            scene: s.id,
            adventure: isAdventureScene(s),
            path: at("scenes", i, "id"),
        })),
        ...keyedAreas.map(({ entry, path }) => ({
            id: entry.id,
            what: "area",
            path: [...path, "id"],
        })),
        ...maps.map(({ entry, path }) => ({
            id: entry.id,
            what: "map",
            path: [...path, "id"],
        })),
        ...sceneEntries.map(({ entry, kind, scene, path }) => ({
            id: entry.id,
            what: kind,
            scene,
            entry,
            path: [...path, "id"],
        })),
    ].filter((item) => typeof item.id === "string" && item.id);
    const bySlug = new Map();
    for (const item of declared) {
        const slug = slugify(item.id);
        if (!bySlug.has(slug)) bySlug.set(slug, []);
        bySlug.get(slug).push(item);
    }
    // Two ids sharing a slug, and an entry that names nothing, are the
    // structural lint's errors at compile; this report gives advice only.
    const bodyAnchors = new Set([
        ...collectAnchors(text).map((anchor) => slugify(anchor.slug)),
        ...scanHeadingAttributes(text, 1).headings.map((heading) =>
            slugify(heading.id || heading.text),
        ),
    ]);
    // A `ref` YAML read as null is most likely an unquoted `#anchor`.
    const nullRef = (raw, path) => {
        if (!raw || typeof raw !== "object" || Array.isArray(raw) || isAddressTuple(raw)) return;
        if (Object.hasOwn(raw, "ref") && raw.ref === null)
            warn("19", "ref is empty; a ref that starts with '#' must be quoted, as ref: \"#R1\"", [
                ...path,
                "ref",
            ]);
    };
    /** Each `{ref, text}` list under a scene's environment, with its path. */
    const environmentLists = allScenes.flatMap((s, i) =>
        ENVIRONMENT_LISTS.map((keys) => {
            let value = map(s.environment);
            for (const key of keys) value = value?.[key];
            return { entries: list(value), path: at("scenes", i, "environment", ...keys) };
        }),
    );
    allScenes.forEach((s, i) => {
        for (const key of [...SCENE_ROLE_LISTS, "maps"])
            list(s[key]).forEach((entry, j) => nullRef(entry, at("scenes", i, key, j)));
        list(s.obstacles).forEach((obstacle, j) =>
            list(map(obstacle).cast).forEach((entry, k) =>
                nullRef(entry, at("scenes", i, "obstacles", j, "cast", k)),
            ),
        );
    });
    for (const { raw: entry, path } of sceneEntries) nullRef(entry, path);
    for (const { entries, path } of environmentLists)
        entries.forEach((entry, i) => nullRef(entry, [...path, i]));

    // References to this note's own anchors, and where the adventure gives
    // what a prerequisite names.
    const anchorOf = (ref) => {
        const read = readRef(ref);
        return read && read.address === null ? read.anchor : null;
    };
    const known = (slug) => bySlug.has(slug) || bodyAnchors.has(slug);
    const refsHere = [
        ...sceneEntries.map(({ entry, path }) => ({ ref: entry.ref, path: [...path, "ref"] })),
        ...environmentLists.flatMap(({ entries, path }) =>
            entries.map((entry, i) => ({ ref: map(entry).ref, path: [...path, i, "ref"] })),
        ),
    ];
    for (const { ref, path } of refsHere) {
        const anchor = anchorOf(ref);
        if (anchor !== null && !known(slugify(anchor)))
            warn("20", `'#${anchor}' names no anchor in this note`, path);
    }
    /** The scenes whose rewards name `#slug`, in scene order. */
    const rewardedIn = (slug) => [
        ...new Set(
            sceneEntries
                .filter(
                    ({ entry, kind }) =>
                        kind === "rewards" &&
                        anchorOf(entry.ref) !== null &&
                        slugify(anchorOf(entry.ref)) === slug,
                )
                .map(({ scene }) => scene),
        ),
    ];
    const needs = [];
    for (const { entry, kind, scene, path } of sceneEntries) {
        if (kind !== "prerequisites") continue;
        const anchor = anchorOf(entry.ref);
        if (anchor === null) continue;
        const slug = slugify(anchor);
        const targets = bySlug.get(slug) ?? [];
        if (!targets.length) continue;
        if (targets.some((target) => TWIST_ID.test(target.id)))
            warn(
                "20",
                `${display(scene)} rests on the twist '#${anchor}'; a twist changes the players' aim, so consider resting the scene on something else`,
                [...path, "ref"],
            );
        // A scene, an objective, a reward and an obstacle each give what they
        // are, and a keyed area or a map is there to be found; a prerequisite is given by the
        // rewards that name it, as clues give a revelation. A reward on the
        // adventure scene can be given in any scene.
        const sources = new Set(rewardedIn(slug));
        let present = false;
        for (const target of targets) {
            if (["scene", "objectives", "rewards", "obstacles"].includes(target.what))
                sources.add(target.scene);
            if (target.what === "area" || target.what === "map") present = true;
        }
        const given = [...sources];
        needs.push({ scene, ref: `#${anchor}`, sources: given });
        if (!given.length && !present)
            warn(
                "20",
                `${display(scene)} needs '#${anchor}'; nothing in this adventure gives it; consider where the party could get it`,
                [...path, "ref"],
            );
    }

    // Objectives that clue rewards point at, and twists: clue rewards in
    // enough scenes, so the players can reach each by more than one way.
    const cluesFor = (slug) =>
        sceneEntries.filter(
            ({ entry: reward, kind }) =>
                kind === "rewards" &&
                anchorOf(reward.ref) !== null &&
                slugify(anchorOf(reward.ref)) === slug,
        );
    const revelations = sceneEntries.filter(
        ({ entry, kind }) =>
            typeof entry.id === "string" &&
            entry.id &&
            ((kind === "objectives" && cluesFor(slugify(entry.id)).length > 0) ||
                (kind !== "rewards" && TWIST_ID.test(entry.id))),
    );
    for (const { entry, path } of revelations) {
        const clues = cluesFor(slugify(entry.id));
        const where = [...new Set(clues.map(({ scene }) => scene))];
        if (clues.length < 3 || where.length < 3)
            warn(
                "10",
                `${display(entry.id)} has ${clues.length} clue${clues.length === 1 ? "" : "s"}${where.length ? ` in ${sentence(where)}` : ""}; three clues in three scenes give the players more than one way to it`,
                [...path, "id"],
            );
    }
    for (const { entry, scene, kind, path } of sceneEntries) {
        if (kind !== "obstacles" || typeof entry.id !== "string" || !PUZZLE_ID.test(entry.id))
            continue;
        const slug = slugify(entry.id);
        const clues = sceneEntries.filter(
            ({ entry: reward, kind: list, scene: from }) =>
                list === "rewards" &&
                from !== scene &&
                anchorOf(reward.ref) !== null &&
                slugify(anchorOf(reward.ref)) === slug,
        );
        if (clues.length < 3)
            warn(
                "10",
                `${display(entry.id)} has ${clues.length} clue${clues.length === 1 ? "" : "s"} in other scenes; three give the players a way to its solution`,
                [...path, "id"],
            );
    }
    for (const s of scenes)
        if (stated(s.minutes) && (!integer(s.minutes) || s.minutes < 0))
            warn(
                "12",
                `${display(s.id)}: minutes ${display(s.minutes)} is not a whole number`,
                at("scenes", indexOf(s), "minutes"),
            );
    // The body's **If it runs long.** field says what gives way in the worst
    // case, so a filled field quiets V15.
    // A random encounter costs the minutes of the scenario note its `ref`
    // names, where the report knows that note.
    const canonical = addressReader(addressContext);
    const overhead = terms.overheadMinutes,
        runsLong = RUNS_LONG_FIELD.test(text),
        budget = [];
    const rows =
        scenes.length ?
            sessionBudget(data, {
                terms,
                encounterMinutes: (ref) => {
                    if (!noteInfo) return null;
                    const read = isAddressTuple(ref) ? { address: ref } : readRef(ref);
                    const address = read?.address ? canonical(read.address, "scenario") : null;
                    const minutes = address ? noteInfo(address)?.minutes : null;
                    return Number.isFinite(minutes) ? minutes : null;
                },
            })
        :   [];
    for (const { session: n, likely, worst } of rows) {
        budget.push({ session: n, likely, worst });
        if (likely > terms.sessionMinutes)
            warn(
                "13",
                `session ${n}: ${likely} likely minutes with the ${overhead}-minute planning constant; the limit is ${terms.sessionMinutes}`,
                at("plannedSessions"),
            );
        else if (worst > terms.sessionMinutes && !runsLong)
            warn(
                "15",
                `session ${n}: ${worst} minutes if every possible fight is fought, and the body has no 'If it runs long.' line saying what gives way`,
                at("plannedSessions"),
            );
    }
    for (const s of scenes)
        if (s.fought) {
            const fight = terms.minutesPerCombatant * number(s.combatants);
            if (!fight || number(s.minutes) < fight)
                warn(
                    "14",
                    `${display(s.id)}: marked fought; consider minutes of at least ${fight || "ten per combatant"}`,
                    at("scenes", indexOf(s), "minutes"),
                );
        }
    for (let n = 1; n <= sessions; n++) {
        const kinds = byRole.middle
            .filter((s) => sceneSession(s, sessions) === n)
            .map((s) => s.kind);
        if (kinds.length !== new Set(kinds).size)
            warn("16", `session ${n}: two middle scenes share a kind`, at("scenes"));
    }
    if (usedCaps.size && usedCaps.size < 4)
        warn(
            "16",
            `only ${usedCaps.size} capabilities are drawn on; aim for four or more`,
            at("scenes"),
        );

    // The places a random encounter's odds may name: playable scenes, keyed
    // areas and puzzles.
    const encounterPlaces = new Set([
        ...playableIds,
        ...keyedAreas.map(({ entry }) => entry.id),
        ...sceneEntries
            .filter(
                ({ entry, kind }) =>
                    kind === "obstacles" &&
                    typeof entry.id === "string" &&
                    PUZZLE_ID.test(entry.id),
            )
            .map(({ entry }) => entry.id),
    ]);
    // Random encounters are obstacles with odds: each row that names a place
    // names one in this adventure. The shape of each row is the structural
    // lint's.
    for (const { entry, kind, scene, path } of sceneEntries) {
        if (kind !== "obstacles") continue;
        list(entry.odds).forEach((rawRow, j) => {
            const row = map(rawRow);
            if (stated(row.scene) && !encounterPlaces.has(row.scene))
                warn(
                    "23",
                    `${display(scene)}: the odds of ${typeof entry.id === "string" && entry.id ? `'${entry.id}'` : "an obstacle"} name '${display(row.scene)}', which is no playable scene, keyed area or puzzle id`,
                    [...path, "odds", j, "scene"],
                );
        });
    }

    if (noteInfo) checkHandouts({ text, data, sceneEntries, noteInfo, addressContext, warn });

    if (checkBody)
        checkAdventureBody({
            body: text,
            scenes: allScenes,
            declared,
            sceneEntries,
            anchorOf,
            generated: isGmNote(fm),
            warn,
        });
    return {
        findings,
        budget,
        entries: entryCounts(data, sceneEntries),
        needs,
        filled: filledKeys(data),
        fromCast: fromCastFigures(scenes, terms),
        objectives: objectiveLines(allScenes),
    };
}

/**
 * Each scene's objectives as one line of information: the adventure scene
 * first, then the playable scenes in order, each objective by its name, else
 * its id or ref, with its sub-objectives in brackets after it.
 *
 * @param {object[]} scenes - Every scene.
 * @returns {Array<{scene: unknown, objectives: string}>} One per scene with objectives.
 */
function objectiveLines(scenes) {
    const label = (objective) =>
        String(objective.name ?? objective.id ?? objective.ref ?? "an objective");
    const line = (objectives, level) =>
        list(objectives)
            .map(map)
            .map((objective) => {
                const inner = level < OBJECTIVE_LEVELS ? line(objective.objectives, level + 1) : "";
                return inner ? `${label(objective)} (${inner})` : label(objective);
            })
            .join("; ");
    return [...scenes.filter(isAdventureScene), ...scenes.filter((s) => !isAdventureScene(s))]
        .map((s) => ({ scene: s.id, objectives: line(s.objectives, 1) }))
        .filter(({ objectives }) => objectives);
}

/**
 * The "from cast" figure of each playable scene whose planned obstacles have a
 * cast: the opponents their counts give, plus the planned heroes. An entry
 * with no `count` is one individual. The figure is information beside the
 * scene's authored `combatants`, never a finding; with no `combatants`, it is
 * marked an estimate.
 *
 * @param {object[]} scenes - The playable scenes.
 * @param {object} terms - The adventure terms.
 * @returns {Array<{scene: unknown, combatants: number|null, opponents: number,
 *   heroes: number, fromCast: number, estimate: boolean}>} One per scene with a
 *   planned obstacle cast, in scene order.
 */
function fromCastFigures(scenes, terms) {
    const heroes = terms.plannedHeroes ?? DEFAULT_ADVENTURE_TERMS.plannedHeroes;
    return scenes.flatMap((s) => {
        const cast = list(s.obstacles)
            .map(map)
            .filter((obstacle) => !list(obstacle.odds).length)
            .flatMap((obstacle) => list(obstacle.cast));
        if (!cast.length) return [];
        const opponents = cast.reduce((sum, entry) => {
            const count = map(entry).count;
            return sum + (integer(count) && count >= 0 ? count : 1);
        }, 0);
        const combatants = integer(s.combatants) ? s.combatants : null;
        return [
            {
                scene: s.id,
                combatants,
                opponents,
                heroes,
                fromCast: opponents + heroes,
                estimate: combatants === null,
            },
        ];
    });
}

/** The top-level keys the completeness summary reports, in the order the guide gives them. */
const SUMMARY_KEYS = Object.freeze([
    "shape",
    "plannedSessions",
    "subjects",
    "party.assumes",
    "scenes",
]);

/** The scene keys the summary reports as filled when any scene fills them. */
const SUMMARY_SCENE_KEYS = Object.freeze([
    "objectives",
    "cast",
    "locations",
    "cultures",
    "maps",
    "clock",
    "environment",
]);

/** Whether a value is filled: an empty list or map counts as unfilled. */
const filled = (value) => {
    if (!stated(value)) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") return Object.keys(value).length > 0;
    return true;
};

/**
 * The adventure keys the note fills, for a plain completeness summary. The
 * summary is information, never a grade or a finding.
 *
 * @param {Record<string, unknown>} data - `data` as written.
 * @returns {string[]} The filled top-level keys in {@link SUMMARY_KEYS} order,
 *   then the scene keys any scene fills in {@link SUMMARY_SCENE_KEYS} order.
 */
function filledKeys(data) {
    const scenes = list(data.scenes).map(map);
    return [
        ...SUMMARY_KEYS.filter((key) => {
            let value = data;
            for (const part of key.split(".")) value = map(value)[part];
            return filled(value);
        }),
        ...SUMMARY_SCENE_KEYS.filter((key) => scenes.some((scene) => filled(scene[key]))),
    ];
}

/**
 * How many entries each of the adventure's lists holds: the cast, places and
 * cultures as the union over every scene, and the scene lists over every
 * scene. A random encounter is an obstacle with odds.
 *
 * @param {Record<string, unknown>} data - `data` as written.
 * @param {Array<{kind: string, entry: object}>} sceneEntries - Every scene list entry.
 * @returns {Record<string, number>} The counts, by list.
 */
function entryCounts(data, sceneEntries) {
    const count = (kind) => sceneEntries.filter((item) => item.kind === kind).length;
    return {
        cast: scenarioRoleUnion(data, "cast").length,
        locations: scenarioRoleUnion(data, "locations").length,
        cultures: scenarioRoleUnion(data, "cultures").length,
        subjects: list(data.subjects).length,
        objectives: count("objectives"),
        prerequisites: count("prerequisites"),
        rewards: count("rewards"),
        obstacles: count("obstacles"),
        encounters: sceneEntries.filter(
            ({ kind, entry }) => kind === "obstacles" && list(entry.odds).length > 0,
        ).length,
    };
}

/**
 * A reader of written Addresses as canonical keys, against the package and
 * note types the report reads.
 *
 * @param {object} [addressContext] - The package and note types.
 * @returns {(written: unknown, type?: string) => string|null} The canonical
 *   Address of what is written, read with `type` for a bare shortcode, or
 *   `null`.
 */
function addressReader(addressContext = {}) {
    const context = {
        ...addressContext,
        system: "note",
        types: new Set([...Object.keys(NOTE_VOCABULARY), ...(addressContext.types ?? [])]),
    };
    return (written, type) => {
        if (written == null) return null;
        if (isAddressTuple(written)) return renderAddress(written);
        const tuple = parseAddress(splitAnchor(String(written)).address, { ...context, type });
        return isAddressTuple(tuple) ? renderAddress(tuple) : null;
    };
}

/**
 * Warn at each handout the body links that no scene gives as a reward and no
 * cast entry names.
 *
 * A handout is a `lore` note of `subType: handout`. A body link, a reward
 * `ref` and a cast entry of any scene or obstacle are read to the same
 * canonical Address, the cast's bare shortcode as a being.
 *
 * @param {object} options - What to check.
 * @returns {void}
 */
function checkHandouts({ text, data, sceneEntries, noteInfo, addressContext = {}, warn }) {
    const canonical = addressReader(addressContext);
    const given = new Set([
        ...sceneEntries
            .filter(({ kind }) => kind === "rewards")
            .map(({ entry }) => {
                const read = readRef(entry.ref);
                return read?.address ? canonical(read.address) : null;
            }),
        ...scenarioRoleUnion(data, "cast").map((entry) =>
            canonical(
                map(entry).ref ??
                    (typeof entry === "object" && !isAddressTuple(entry) ? null : entry),
                "being",
            ),
        ),
    ]);
    const reported = new Set();
    for (const match of text.matchAll(WIKILINK)) {
        const { target } = parseWikilink(match[1], match[0]);
        const address = canonical(target, "lore");
        if (!address || reported.has(address) || given.has(address)) continue;
        const info = noteInfo(address);
        if (info?.type !== "lore" || info?.subType !== "handout") continue;
        reported.add(address);
        warn(
            "22",
            `the body links the handout ${address}, but no scene gives it as a reward and no cast entry names it`,
            [],
            match[0],
        );
    }
}

/**
 * Hold the body to the front matter: each frontmatter id has its card or its
 * anchor in the body, and each clue appears in the card of the scene that
 * gives it. The adventure scene is the adventure itself, so neither it nor a
 * clue it gives needs a card.
 *
 * A card is a `### <id> · <title>` heading. A clue is a reward whose `ref`
 * names an objective, a revelation, a twist or a puzzle of this note. A note
 * tagged `gm` is given its scene cards' generated lines, whose Gives line or
 * objective line carries each clue, so only an untagged note lists a clue on
 * the `**Clues.**` line of its scene's card. A clue listed in another scene's
 * card is reported either way.
 *
 * @param {object} options - What to check.
 * @returns {void}
 */
function checkAdventureBody({ body, scenes, declared, sceneEntries, anchorOf, generated, warn }) {
    const clueTargets = new Set(
        sceneEntries
            .filter(
                ({ entry, kind }) =>
                    kind !== "rewards" &&
                    typeof entry.id === "string" &&
                    (kind === "objectives" ||
                        REVELATION_ID.test(entry.id) ||
                        TWIST_ID.test(entry.id) ||
                        PUZZLE_ID.test(entry.id)),
            )
            .map(({ entry }) => slugify(entry.id)),
    );
    const clues = sceneEntries.filter(
        ({ entry, kind }) =>
            kind === "rewards" &&
            typeof entry.id === "string" &&
            entry.id &&
            anchorOf(entry.ref) !== null &&
            clueTargets.has(slugify(anchorOf(entry.ref))),
    );
    const clueIds = new Set(clues.map(({ entry }) => entry.id));
    const expected = new Set(
        declared
            .filter((item) => !(item.what === "scene" && item.adventure))
            .map((item) => item.id)
            .filter((id) => !clueIds.has(id)),
    );
    const blocks = new Map();
    let current;
    for (const line of body.split(/\r?\n/)) {
        const heading = /^### (.+?) · /.exec(line);
        if (
            heading &&
            !expected.has(heading[1]) &&
            !/^(?:S\d+|SC|PZ\d+|P\d+|R\d+|T\d+|N\d+)$/.test(heading[1])
        ) {
            current = undefined;
            continue;
        }
        if (heading) {
            current = heading[1];
            blocks.set(current, []);
        } else if (line.startsWith("## ")) current = undefined;
        else if (current) blocks.get(current).push(line);
    }
    const anchors = new Set(collectAnchors(body).map((anchor) => slugify(anchor.slug)));
    const found = new Set(
        [...blocks.keys()].filter((id) => expected.has(id) || !id.startsWith("N")),
    );
    for (const id of [...expected].sort())
        if (!found.has(id) && !anchors.has(slugify(id)))
            warn(
                "17",
                `${display(id)} is in front matter but has no '### ${display(id)} · ' card or '{#${display(id)}}' anchor in the body`,
                ["data"],
            );
    for (const id of [...found].sort())
        if (!expected.has(id))
            warn(
                "17",
                `${display(id)} has a body heading but is not in front matter`,
                [],
                `### ${display(id)} · `,
            );
    const sceneIds = new Set(scenes.map((scene) => scene.id));
    for (const { entry, scene, adventure } of clues) {
        if (adventure) continue;
        const clue = entry.id;
        const pattern = new RegExp(`\\b${clue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
        const hasClue = (lines) =>
            lines.some((line) => line.includes("**Clues.**") && pattern.test(line));
        if (!generated && !hasClue(blocks.get(scene) || []))
            warn(
                "17",
                `${display(clue)} is not listed under **Clues.** in ${display(scene)}; without the gm tag, the build gives the card no Gives line`,
                ["data", "scenes"],
            );
        for (const [other, lines] of blocks)
            if (other !== scene && sceneIds.has(other) && hasClue(lines))
                warn(
                    "17",
                    `${display(clue)} is listed under **Clues.** in ${other}, but front matter gives it in ${display(scene)}`,
                    [],
                    `### ${other} · `,
                );
    }
}
