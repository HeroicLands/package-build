/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Default vocabulary and timing values for adventure reports. */
export const DEFAULT_ADVENTURE_TERMS = Object.freeze({
    sessionMinutes: 240,
    overheadMinutes: 30,
    minutesPerCombatant: 10,
    plannedHeroes: 4,
    encounterMinutes: 15,
    shapes: ["hub", "gauntlet", "web", "site", "countdown", "siege", "heist", "journey"],
    openShapes: ["hub", "web", "site"],
    sceneKinds: [
        "confrontation",
        "negotiation",
        "investigation",
        "exploration",
        "puzzle",
        "chase",
        "dilemma",
        "respite",
    ],
    capabilities: ["combat", "healing", "stealth", "social", "lore", "travel"],
    prices: ["time", "resources", "exposure", "position"],
    roles: ["opening", "middle", "climax"],
});

/**
 * Deprecated scenario `data:` keys, each with what carries its fact. The
 * vocabulary declares each one, so a note carrying it reads without a finding.
 * Nothing reads its value, except that the SQL tables, the infobox and site search count `cast`,
 * `locations` and `cultures` in the union it publishes; only the adventures
 * report mentions a deprecated key, naming what carries the fact.
 */
export const SUPERSEDED_SCENARIO_KEYS = Object.freeze({
    goal: "the adventure scene's first objective, whose `name` is the adventure's question",
    sessions: "`data.plannedSessions`",
    cast: "`cast` on the adventure scene or on the scene that uses the entry",
    locations: "`locations` on the adventure scene or on the scene that uses the place",
    cultures: "`cultures` on the adventure scene or on the scene the culture matters to",
    clock: "the adventure scene's `clock`",
    overhead: "the report's `overheadMinutes` planning constant",
    tone: "`data.subjects` entries",
    themes: "`data.subjects` entries",
    genres: "`data.subjects` entries",
    content: "`data.subjects` entries",
    revelations:
        "scene prerequisites with `R` ids, twist obstacles with `T` ids, and clue rewards whose `ref` names them",
    puzzles: "scene obstacles of kind `puzzle` with `PZ` ids",
    areas: "scene `locations` entries with an `id`",
    follows: "adventure-scene prerequisites whose `ref` names the earlier adventure",
    leads: "climax rewards whose `ref` names the next adventure",
    antagonists: "scene `cast` entries with role `antagonist`",
    factions: "scene `cast` entries whose `ref` names the affiliation",
    lore: "scene prerequisites and rewards naming the note",
    items: "scene prerequisites and rewards naming the note",
});

/** Deprecated `data.party` keys, as {@link SUPERSEDED_SCENARIO_KEYS}; nothing carries their fact. */
export const SUPERSEDED_PARTY_KEYS = Object.freeze({ size: true });
