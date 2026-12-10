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

/**
 * What a currency note's coins and a polity's currencies are declared to hold,
 * and the anchor that requests the table of polity currencies. A leaf, so the
 * note vocabulary reads the declarations without reaching the checks in
 * {@link module:engine/currencies}.
 *
 * @module
 */

/** The anchor a note declares to receive the table of polity currencies. */
export const CURRENCY_TABLE_SLUG = "politycurrencies";

/** The heading of the table of polity currencies. */
export const CURRENCY_TABLE_HEADING = "Polity currencies";

/**
 * The keys of one coin of a currency note's `data.currency`.
 *
 * The inner-key check holds `par` to a number, and
 * {@link module:engine/currencies.checkCurrencyCoins} holds a number to above
 * zero and `symbol` and `textMarker` to one character, which the inner-key
 * check does not judge. A coin without a written mark leaves `symbol` and
 * `textMarker` out.
 *
 * @type {ReadonlyArray<object>}
 */
export const COIN_FIELDS = Object.freeze([
    Object.freeze({
        name: "name",
        kind: "string",
        required: true,
        shape: "a coin name",
        describe: "The coin's name, as a price names it: `Ardin`.",
    }),
    Object.freeze({
        name: "par",
        kind: "number",
        required: true,
        shape: "a positive number",
        describe:
            "The worth of one coin in the setting's reference coin, whose par is 1. A recommended starting point that a game master may change for local conditions.",
    }),
    Object.freeze({
        name: "symbol",
        kind: "string",
        shape: "one character",
        describe:
            "The mark written after a number: `α`. Left out for a coin written in words after the number, with no mark.",
    }),
    Object.freeze({
        name: "textMarker",
        kind: "string",
        shape: "one character",
        describe:
            "The plain-keyboard form of the mark: `a`. It may differ from the symbol, as `s` stands for `$`. Left out for a coin with no mark.",
    }),
    Object.freeze({
        name: "comments",
        kind: "string",
        allowEmpty: true,
        shape: "text",
        describe: "Anything further about the coin.",
    }),
]);

/**
 * The keys of one entry of a polity's `data.currency`.
 *
 * `par` holds numbers keyed by coin name. The inner-key check holds each to a
 * number, and {@link module:engine/currencies.checkPolityCurrency} holds a
 * number to above zero. It also judges a `code` that is not two capital
 * letters and a blank `none`, which the inner-key check accepts as strings.
 *
 * @type {ReadonlyArray<object>}
 */
export const POLITY_CURRENCY_FIELDS = Object.freeze([
    Object.freeze({
        name: "address",
        kind: "address",
        shape: "an Address of a currency note",
        describe: "The currency note whose coins the polity uses.",
    }),
    Object.freeze({
        name: "code",
        kind: "string",
        shape: "two capital letters, A to Z",
        describe:
            "The two capital letters, A to Z, written before the mark when the polity's own coin is named elsewhere: `VL`.",
    }),
    Object.freeze({
        name: "par",
        kind: "map",
        shape: "a map of coin name to a positive number",
        values: Object.freeze({ kind: "number", shape: "a positive number" }),
        describe:
            "The polity's own par for a coin of the currency, stated only where its coin's worth differs from the currency note's.",
    }),
    Object.freeze({
        name: "comments",
        kind: "string",
        allowEmpty: true,
        shape: "text",
        describe: "Anything further about the polity's use of the currency.",
    }),
    Object.freeze({
        name: "none",
        kind: "string",
        shape: "nonempty text",
        describe:
            "What a polity that uses no coin uses in its place: `barter`, `kin credit`. Stated alone, as the only entry.",
    }),
]);
