/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy } from "./diagnostic-rules.mjs";

/** Rules for the format specification check and the asset rows of the configuration. */
export const TOOLING_CHECK_RULES = ownedBy(
    ["tooling"],
    [
        {
            code: "format.schema-target-undeclared",
            description:
                "Every `system.*` target the format specification names is a field the system's schema declares.",
        },
        {
            code: "format.field-drift",
            description:
                "The format specification and the field declarations map a shared source to the same target.",
        },
        {
            code: "migrate.attribute-conflict",
            description: "A construct supplies only one spelling of each contextual attribute.",
        },
        {
            code: "migrate.spoiler-format",
            description: "A rewritten note uses the note formatter's layout.",
        },
        {
            code: "migrate.spoiler-unreadable",
            description: "A note the spoiler migration reads has front matter that parses.",
        },
        {
            code: "migrate.spoiler-unplaced",
            description:
                "Every `secret` spelling in a note sits where the spoiler migration can rewrite it.",
        },
        {
            code: "migrate.spoiler-proof",
            description:
                "A note the spoiler migration rewrites differs only at the reported tokens and parses to the same marks.",
        },
        {
            code: "config.asset-row-picture-root",
            stages: ["configuration"],
            description:
                "A `packageBuild.assets` row copies nothing from the icon or image roots, which the stage copies itself.",
        },
    ],
);
