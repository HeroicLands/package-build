/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { positionOfFrontmatterPath, positionOfLiteral } from "./diagnostics.mjs";
import { NOTE_TOP_LEVEL_KEYS } from "./note-vocabulary.mjs";
import { DEFAULT_ADVENTURE_TERMS } from "./adventure-terms.mjs";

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

/** Check an adventure note. All findings are advisory. */
export function lintAdventure(
    note,
    {
        checkBody = false,
        terms = DEFAULT_ADVENTURE_TERMS,
        topLevelKeys = NOTE_TOP_LEVEL_KEYS,
        subTypes = ["adventure"],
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
        };
    const fm = map(note.frontMatter);
    const data = map(fm.data);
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
    const at = (...path) => ["data", ...path];
    for (const key of Object.keys(fm))
        if (!topLevelKeys.includes(key)) warn("01", `unknown top-level key '${key}'`, [key]);
    for (const key of ["shortcode", "description", "data"])
        if (!fm[key]) warn("01", `missing '${key}'`, [key]);
    if (!map(fm.name).full) warn("01", "missing 'name.full'", ["name", "full"]);
    if (fm.type !== "scenario" || !subTypes.includes(fm.subType))
        warn("01", "type must be 'scenario' and subType a selected subtype", ["type"]);
    if (typeof data.goal !== "string" || !data.goal.trim().endsWith("?"))
        warn("02", "data.goal must be a question", at("goal"));
    const shape = data.shape;
    if (!terms.shapes.includes(shape))
        warn("02", `data.shape '${display(shape)}' is not a shape`, at("shape"));
    let sessions = data.sessions;
    if (!integer(sessions) || sessions < 1 || sessions > 4) {
        warn("02", "data.sessions must be an integer from 1 to 4", at("sessions"));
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
    const scenes = list(data.scenes).map(map),
        puzzles = list(data.puzzles).map(map),
        areas = list(data.areas).map(map),
        revelations = list(data.revelations).map(map);
    const ids = scenes.map((s) => s.id),
        idset = new Set(ids);
    if (ids.length !== idset.size) warn("04", "scene IDs are not unique", at("scenes"));
    const byRole = Object.fromEntries(
        ["opening", "middle", "climax"].map((role) => [
            role,
            scenes.filter((s) => s.role === role),
        ]),
    );
    if (byRole.opening.length !== 1 || byRole.climax.length !== 1)
        warn("04", "there must be exactly one opening and one climax", at("scenes"));
    if (byRole.middle.length < 2 * sessions)
        warn(
            "04",
            `${byRole.middle.length} middle scenes for ${sessions} session(s); at least ${2 * sessions} needed`,
            at("scenes"),
        );
    const usedCaps = new Set();
    scenes.forEach((s, i) => {
        const p = (...keys) => at("scenes", i, ...keys);
        if (!terms.roles.includes(s.role))
            warn(
                "04",
                `${display(s.id)}: role '${display(s.role)}' is not opening, middle or climax`,
                p("role"),
            );
        if (!integer(s.session) || s.session < 1 || s.session > sessions)
            warn("04", `${display(s.id)}: session is outside 1..${sessions}`, p("session"));
        if (!terms.sceneKinds.includes(s.kind))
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
        if (s.role === "middle" && new Set(list(s.leans)).size < 2)
            warn(
                "06",
                `${display(s.id)}: a middle scene must lean on at least two capabilities`,
                p("leans"),
            );
    });
    const need = terms.openShapes.includes(shape) ? 2 : 1,
        graph = new Map();
    scenes.forEach((s, i) => {
        const leads = list(s.leads);
        graph.set(s.id, leads);
        leads.forEach((lead, j) => {
            if (!idset.has(lead))
                warn(
                    "07",
                    `${display(s.id)}: lead '${display(lead)}' does not resolve`,
                    at("scenes", i, "leads", j),
                );
        });
        if (["opening", "middle"].includes(s.role) && new Set(leads).size < need)
            warn(
                "07",
                `${display(s.id)}: needs at least ${need} lead(s) in a ${display(shape)} adventure`,
                at("scenes", i, "leads"),
            );
    });
    if (byRole.opening.length) {
        const seen = new Set(),
            stack = [byRole.opening[0].id];
        while (stack.length) {
            const id = stack.pop();
            if (!seen.has(id)) {
                seen.add(id);
                for (const lead of graph.get(id) || []) stack.push(lead);
            }
        }
        scenes.forEach((s, i) => {
            if (["middle", "climax"].includes(s.role) && !seen.has(s.id))
                warn(
                    "08",
                    `${display(s.id)} cannot be reached from the opening by following leads`,
                    at("scenes", i, "id"),
                );
        });
    }
    const clock = list(data.clock);
    if (clock.length < 3 || clock.length > 6)
        warn("09", `clock has ${clock.length} steps; three to six needed`, at("clock"));
    clock.forEach((step, i) => {
        if (!map(step).event || !map(step).sign)
            warn("09", `clock step ${i + 1} needs an event and a sign`, at("clock", i));
    });
    const places = new Set([...ids, ...puzzles.map((p) => p.id), ...areas.map((a) => a.id)]),
        clueAt = new Map();
    revelations.forEach((rev, i) => {
        const clues = list(rev.clues).map(map),
            spots = new Set(clues.map((c) => c.at));
        if (clues.length < 3 || spots.size < 3)
            warn(
                "10",
                `${display(rev.id)}: ${clues.length} clues in ${spots.size} places; three in three needed`,
                at("revelations", i, "clues"),
            );
        clues.forEach((c, j) => {
            const p = (...keys) => at("revelations", i, "clues", j, ...keys);
            if (clueAt.has(c.id)) warn("10", `clue ID ${display(c.id)} is used twice`, p("id"));
            clueAt.set(c.id, c.at);
            if (!places.has(c.at))
                warn("10", `${display(c.id)}: place '${display(c.at)}' does not resolve`, p("at"));
            if (!terms.clueKinds.includes(c.kind))
                warn(
                    "10",
                    `${display(c.id)}: kind '${display(c.kind)}' is not a clue kind`,
                    p("kind"),
                );
        });
        if (!terms.revelationKinds.includes(rev.kind))
            warn(
                "11",
                `${display(rev.id)}: kind must be 'must' or 'twist'`,
                at("revelations", i, "kind"),
            );
    });
    if (!revelations.some((r) => r.kind === "must"))
        warn("11", "no revelation of kind 'must'", at("revelations"));
    const puzzlePlaces = new Set([...ids, ...areas.map((a) => a.id)]);
    puzzles.forEach((p, i) => {
        if (!puzzlePlaces.has(p.at))
            warn(
                "12",
                `${display(p.id)}: place '${display(p.at)}' does not resolve`,
                at("puzzles", i, "at"),
            );
    });
    for (const [key, items] of [
        ["scenes", scenes],
        ["puzzles", puzzles],
    ])
        items.forEach((item, i) => {
            if (!integer(item.minutes))
                warn("12", `${display(item.id)}: minutes missing`, at(key, i, "minutes"));
        });
    const overhead = data.overhead === undefined ? terms.overheadMinutes : number(data.overhead),
        budget = [];
    for (let n = 1; n <= sessions; n++) {
        let likely = overhead,
            worst = overhead;
        for (const item of [...scenes, ...puzzles])
            if (item.session === n) {
                const minutes = number(item.minutes),
                    fight = terms.minutesPerCombatant * number(item.combatants);
                likely += minutes;
                worst += Math.max(minutes, fight);
            }
        budget.push({ session: n, likely, worst });
        if (likely > terms.sessionMinutes)
            warn(
                "13",
                `session ${n}: ${likely} likely minutes with overhead; the limit is ${terms.sessionMinutes}`,
                at("sessions"),
            );
        else if (worst > terms.sessionMinutes)
            warn(
                "15",
                `session ${n}: ${worst} minutes if every possible fight is fought`,
                at("sessions"),
            );
    }
    scenes.forEach((s, i) => {
        if (s.fought) {
            const fight = terms.minutesPerCombatant * number(s.combatants);
            if (!fight || number(s.minutes) < fight)
                warn(
                    "14",
                    `${display(s.id)}: marked fought, so minutes must be at least ${fight || "ten per combatant"}`,
                    at("scenes", i, "minutes"),
                );
        }
    });
    for (let n = 1; n <= sessions; n++) {
        const kinds = byRole.middle.filter((s) => s.session === n).map((s) => s.kind);
        if (kinds.length !== new Set(kinds).size)
            warn("16", `session ${n}: two middle scenes share a kind`, at("scenes"));
    }
    if (usedCaps.size < 4)
        warn(
            "16",
            `only ${usedCaps.size} capabilities are drawn on; aim for four or more`,
            at("scenes"),
        );
    if (checkBody)
        checkAdventureBody({
            body: typeof body === "string" ? body : "",
            scenes,
            puzzles,
            areas,
            revelations,
            clueAt,
            warn,
        });
    return { findings, budget };
}

function checkAdventureBody({ body, scenes, puzzles, areas, revelations, clueAt, warn }) {
    const expected = new Set(
        [...scenes, ...puzzles, ...areas, ...revelations]
            .map((item) => item.id)
            .filter((id) => typeof id === "string"),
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
    const found = new Set(
        [...blocks.keys()].filter((id) => expected.has(id) || !id.startsWith("N")),
    );
    for (const id of [...expected].sort())
        if (!found.has(id))
            warn(
                "17",
                `${display(id)} is in front matter but has no '### ${display(id)} · ' heading in the body`,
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
    for (const rev of revelations) {
        const listed = new Map();
        for (const line of blocks.get(rev.id) || []) {
            const match = /^- \*\*(C\d+)\*\* \((\w+)\)/.exec(line);
            if (match) listed.set(match[1], match[2]);
        }
        const wanted = new Map(
            list(rev.clues)
                .map(map)
                .map((c) => [c.id, c.at]),
        );
        if (
            listed.size !== wanted.size ||
            [...wanted].some(([id, at]) => !listed.has(id) || listed.get(id) !== at)
        )
            warn(
                "17",
                `${display(rev.id)}: clues in the body ${display([...listed])} differ from front matter ${display([...wanted])}`,
                ["data", "revelations"],
            );
    }
    for (const [clue, at] of clueAt) {
        if (typeof clue !== "string") continue;
        const pattern = new RegExp(`\\b${clue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
        const hasClue = (lines) =>
            lines.some((line) => line.includes("**Clues.**") && pattern.test(line));
        if (!hasClue(blocks.get(at) || []))
            warn("17", `${display(clue)} is not listed under **Clues.** in ${display(at)}`, [
                "data",
                "revelations",
            ]);
        for (const [other, lines] of blocks)
            if (other !== at && !other.startsWith("R") && !other.startsWith("T") && hasClue(lines))
                warn(
                    "17",
                    `${display(clue)} is listed under **Clues.** in ${other}, but front matter places it in ${display(at)}`,
                    [],
                    `### ${other} · `,
                );
    }
}
