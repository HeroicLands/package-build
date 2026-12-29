/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** The settlement market vocabulary. @module */
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
/** @typedef {{value: string, name: string, trade: string}} MarketClass */
/** @type {readonly MarketClass[]} */
export const MARKET_CLASSES = Object.freeze(
    [
        { value: "international", name: "International", trade: "Trade across nations." },
        { value: "regional", name: "Regional", trade: "Trade across the surrounding region." },
        { value: "local", name: "Local", trade: "Trade among nearby settlements." },
        { value: "subsistence", name: "Subsistence", trade: "Production for local needs." },
    ].map(Object.freeze),
);
/** The declared class, if the value names one. */
export function marketClass(value) {
    return MARKET_CLASSES.find((entry) => entry.value === value);
}
/** Whether the authored value names a market class. */
export function isMarketClass(value) {
    return Boolean(marketClass(value));
}
/** Located findings for a place's market. */
export function checkMarket(note) {
    const value = note?.fm?.data?.market;
    if (
        value === undefined ||
        (value !== null && typeof value === "object") ||
        isMarketClass(value)
    )
        return [];
    return [
        {
            file: note.file,
            ...positionOfFrontmatterPath(note.raw ?? "", ["data", "market"]),
            severity: "error",
            rule: "place.market-class",
            message: `\`data.market\` must be ${MARKET_CLASSES.map((c) => c.value).join(", ")}; got ${JSON.stringify(value)}`,
        },
    ];
}
