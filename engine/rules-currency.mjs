/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for a currency note's coins and the currencies a polity uses. */
export const CURRENCY_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "currency.par-positive",
        description: "A coin's par, and a polity's own par for a coin, is a positive number.",
    },
    {
        code: "currency.symbol-character",
        description: "A coin's symbol, where stated, is one character.",
    },
    {
        code: "currency.text-marker-character",
        description: "A coin's textMarker, where stated, is one character.",
    },
    {
        code: "currency.coin-duplicate",
        description: "A currency note names each of its coins once.",
    },
    {
        code: "currency.entry-form",
        description:
            "A polity's currency entry names a currency note, or states alone what the polity uses in place of coin.",
    },
    {
        code: "currency.code-letters",
        description: "A polity's currency code is two capital letters, A to Z.",
    },
    {
        code: "currency.polity-only",
        description: "Only a polity states the currencies it uses.",
    },
    {
        code: "currency.reference-unknown",
        description: "A polity's currency entry names a currency note that defines coins.",
    },
    {
        code: "currency.par-coin-unknown",
        description: "A polity states its own par only for a coin its currency note defines.",
    },
    {
        code: "currency.polity-missing",
        description: "A polity states its currency where `requirePolityCurrency` requires it.",
    },
]);
