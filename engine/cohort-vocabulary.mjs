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
