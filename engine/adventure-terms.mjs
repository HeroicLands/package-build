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
    clueKinds: ["object", "witness", "document", "behavior", "absence", "consequence"],
    revelationKinds: ["must", "twist"],
    roles: ["opening", "middle", "climax"],
});
