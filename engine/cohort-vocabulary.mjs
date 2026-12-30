/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Cohort roster field declarations. @module */
/** Roles stored by SoHL's cohort Actor. */
export const COHORT_ROLES = Object.freeze(["director", "member", "subordinate"]);

/** Authorable roster fields. */
export const COHORT_FIELDS = Object.freeze([
    {
        name: "members",
        kind: "list",
        shape: "An ordered list of actor shortcodes and roles.",
        describe:
            "Required roster; an empty list is a cohort with no members. Each actor has its own note and items.",
        entries: {
            kind: "map",
            shape: "A member record.",
            fields: [
                {
                    name: "shortcode",
                    kind: "string",
                    required: true,
                    shape: "An actor shortcode.",
                    describe:
                        "A unique emitted SoHL actor shortcode in this package or its dependencies.",
                },
                {
                    name: "role",
                    kind: "string",
                    required: true,
                    allowed: COHORT_ROLES,
                    shape: "A cohort role.",
                    describe: "The member's role: director, member, or subordinate.",
                },
            ],
        },
    },
    {
        name: "leader",
        kind: "string",
        shape: "A member shortcode.",
        describe: "Optional leader, selected from members. Omit for a leaderless cohort.",
    },
]);
