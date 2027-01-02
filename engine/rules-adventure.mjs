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
        {
            code: "adventure.v02",
            description:
                "A stated shape and planned length take their forms, and the adventure scene's first objective is a question.",
        },
        { code: "adventure.v04", description: "An adventure has a usable scene structure." },
        {
            code: "adventure.v05",
            description: "Adventure capabilities and scene kinds use the configured vocabulary.",
        },
        { code: "adventure.v06", description: "Middle scenes draw on multiple capabilities." },
        {
            code: "adventure.v07",
            description: "Scenes suggest enough ways on, each naming an existing scene.",
        },
        {
            code: "adventure.v08",
            description: "Every scene has a suggested way in from the opening's leads.",
        },
        { code: "adventure.v09", description: "Every clock step has an event and a sign." },
        {
            code: "adventure.v10",
            description:
                "Objectives that clues point at, twists and puzzles have clues in enough scenes.",
        },
        { code: "adventure.v12", description: "A stated scene minutes is a whole number." },
        { code: "adventure.v13", description: "Likely play time fits the session." },
        { code: "adventure.v14", description: "Combat scenes budget time for their combatants." },
        {
            code: "adventure.v15",
            description:
                "Worst-case play time fits the session, or the body says what gives way when it runs long.",
        },
        { code: "adventure.v16", description: "Middle scenes vary their kinds and capabilities." },
        {
            code: "adventure.v17",
            description:
                "The body has a card or anchor for each frontmatter id, and an untagged note lists each clue under its scene's Clues line.",
        },
        {
            code: "adventure.v19",
            description: "No entry's ref is empty, as an unquoted '#anchor' leaves it.",
        },
        {
            code: "adventure.v20",
            description:
                "References to the note's own anchors resolve, and something gives what a prerequisite names.",
        },
        {
            code: "adventure.v22",
            description: "Each handout the body links is a scene reward or a cast entry.",
        },
        {
            code: "adventure.v23",
            description:
                "Each random encounter's odds name a playable scene, keyed area or puzzle.",
        },
        {
            code: "adventure.v24",
            description: "The note uses only the scenario keys the format reads.",
        },
        { code: "adventure.v26", description: "Player text uses a player block." },
        {
            code: "adventure.v25",
            description:
                "One adventure scene carries no playable-scene keys, and a playable scene's environment holds only when and conditions.",
        },
    ],
);
