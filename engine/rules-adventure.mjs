/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy } from "./diagnostic-rules.mjs";

/** Advisory adventure authoring rules. */
export const ADVENTURE_RULES = ownedBy(
    ["adventures"],
    [
        { code: "adventure.v01", description: "An adventure has the expected note envelope." },
        { code: "adventure.v02", description: "An adventure states a goal, shape and length." },
        { code: "adventure.v04", description: "An adventure has a usable scene structure." },
        {
            code: "adventure.v05",
            description: "Adventure capabilities and scene kinds use the configured vocabulary.",
        },
        { code: "adventure.v06", description: "Middle scenes draw on multiple capabilities." },
        { code: "adventure.v07", description: "Scene leads name enough existing scenes." },
        { code: "adventure.v08", description: "Scenes are reachable from the opening." },
        { code: "adventure.v09", description: "The adventure clock has visible steps." },
        {
            code: "adventure.v10",
            description: "Revelation clues have distinct locations and valid kinds.",
        },
        {
            code: "adventure.v11",
            description: "Revelations use valid kinds and include a necessary revelation.",
        },
        { code: "adventure.v12", description: "Scenes and puzzles state their time and location." },
        { code: "adventure.v13", description: "Likely play time fits the session." },
        { code: "adventure.v14", description: "Combat scenes budget time for their combatants." },
        { code: "adventure.v15", description: "Worst-case play time fits the session." },
        { code: "adventure.v16", description: "Middle scenes vary their kinds and capabilities." },
        { code: "adventure.v17", description: "The body agrees with the adventure structure." },
        {
            code: "adventure.v18",
            description: "Each gap has a well-formed entry and its own anchor in the body.",
        },
    ],
);
