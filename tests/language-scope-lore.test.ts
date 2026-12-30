/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A language's `data.scope.lore` catches beings, affiliations and places whose
 * `data.lore` names a scoped note, and never a scenario's `data.lore`.
 */
import { describe, expect, it } from "vitest";

import { inScope } from "../engine/language-rows.mjs";

const scope = { lore: ["demo-note-lore-culture"] };
const data = { lore: ["demo-note-lore-culture"] };

describe("inScope with scope.lore", () => {
    it("does not take a scenario that lists the culture in its lore", () => {
        expect(inScope({ type: "scenario", data }, "demo-note-scenario-tale", scope)).toBe(false);
    });

    it("takes a being, an affiliation and a place that list the culture", () => {
        for (const type of ["being", "affiliation", "place"]) {
            expect(inScope({ type, data }, `demo-note-${type}-one`, scope)).toBe(true);
        }
    });
});
