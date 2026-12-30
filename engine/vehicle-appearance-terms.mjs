/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Closed vehicle look terms. @module */
const definitions = (entries) =>
    Object.freeze(
        Object.entries(entries).map(([value, meaning]) => Object.freeze({ value, meaning })),
    );
/** Closed vehicle look words and their meanings. */
export const VEHICLE_LOOK_VOCABULARY = Object.freeze({
    form: definitions({
        narrow_hull: "A narrow hull.",
        round_hull: "A rounded hull.",
        flat_bottomed_hull: "A flat-bottomed hull.",
        open_body: "An open body.",
        flatbed: "A flat platform.",
        covered_body: "A covered body.",
        chariot: "A light open chariot body.",
        travois: "A dragged frame.",
        drag_sledge: "A dragged sledge.",
        runner_sleigh: "A sleigh on runners.",
        litter: "A carried litter.",
        carrying_frame: "A carried frame.",
    }),
    material: definitions({
        wood: "Wood.",
        oak: "Oak.",
        pine: "Pine.",
        cedar: "Cedar.",
        teak: "Teak.",
        reed: "Reed.",
        hide: "Hide.",
        bamboo: "Bamboo.",
        metal: "Metal.",
    }),
});
