/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Currencies**: the coins a currency note defines, and the currencies a
 * polity uses.
 *
 * A currency note (`type: lore`) defines its coins once, in `data.currency`:
 * each coin's `name`, its `par`, its optional `symbol` and `textMarker`, and
 * optional `comments`. A coin written in words after the number has no mark.
 * A par is the worth of one coin in the setting's reference coin, the coin
 * whose par is 1, and it is a recommendation: a game master may change it for
 * local economic, social or civic conditions.
 *
 * A polity (`type: affiliation`, `subType: polity`) lists the currencies it
 * uses in its own `data.currency`, each entry naming a currency note by
 * `address`. An entry states `par` only for a coin whose worth differs from
 * the currency note's, and `code` where the polity's own coin carries two
 * capital letters written before the mark. A polity that uses no coin states
 * one entry, `{ none: <what it uses> }`.
 *
 * The coins travel with a reference to the currency note, as a body's
 * standings do ({@link currencyDigest}), so the polity's infobox shows the
 * resolved pars without a second lookup. A dependency's entry carries them the
 * same way, read from the `data.currency` its published index record states;
 * a record that states none carries no coins. A note requests the table of
 * every polity's currencies by declaring the `politycurrencies` anchor
 * ({@link currencyTableMarkdown}).
 *
 * @module
 */

import {
    canonicalKey,
    isAddressTuple,
    parseAddress,
    readCanonicalKey,
    renderAddress,
} from "./address.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { fitsKind, isPlainMap } from "./data-keys.mjs";
import { isSpoilerReference, referenceValue } from "./spoiler-references.mjs";
import { seatRowOf } from "./settlement-seat.mjs";

export {
    COIN_FIELDS,
    CURRENCY_TABLE_HEADING,
    CURRENCY_TABLE_SLUG,
    POLITY_CURRENCY_FIELDS,
} from "./currency-terms.mjs";

/** The finding a check reports, located at a key path below the frontmatter. */
function finding(note, rule, path, message, key = false, severity = "error") {
    return {
        file: note.file,
        ...positionOfFrontmatterPath(note.raw ?? "", path, { key }),
        severity,
        rule,
        message,
    };
}

/**
 * A value as a par: the number it states, as the shared `number` kind reads it,
 * a quoted `"160"` included, where that number is above zero; otherwise `null`.
 */
function parValue(value) {
    if (!fitsKind(value, "number")) return null;
    const par = Number(value);
    return par > 0 ? par : null;
}

/** Whether a value is a par: a number above zero. */
function positive(value) {
    return parValue(value) !== null;
}

/**
 * Whether a stated par is a number that is not above zero. A value that is not
 * a number at all is the inner-key check's to report, so it is not reported
 * again here.
 */
function badPar(value) {
    return value !== undefined && value !== null && fitsKind(value, "number") && !positive(value);
}

/** A polity's currency code: two capital letters, A to Z. */
const CODE = /^[A-Z]{2}$/;

/** Text on one line: every run of whitespace, line breaks included, one space. */
function oneLine(text) {
    return String(text ?? "")
        .replace(/\s+/g, " ")
        .trim();
}

/** The comparison form of a coin name: trimmed, NFC and lowercase. */
function coinKey(name) {
    return String(name).trim().normalize("NFC").toLowerCase();
}

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Whether a mark is exactly one character, as a reader counts one. */
function oneCharacter(value) {
    if (value.trim() === "") return false;
    let count = 0;
    for (const _ of graphemes.segment(value.normalize("NFC"))) if (++count > 1) return false;
    return count === 1;
}

/** A path as a diagnostic spells it: `data.currency[0].par`. */
function label(path) {
    return path
        .map((segment, i) =>
            typeof segment === "number" ? `[${segment}]`
            : i ? `.${segment}`
            : segment,
        )
        .join("");
}

/**
 * The coins a note defines: each well-formed entry of a lore note's
 * `data.currency`, in the order written. A coin without a name is left out;
 * a par that is not a positive number reads `null`, and an absent mark `""`.
 *
 * @param {object} [fm] - A note's frontmatter or index record.
 * @returns {Array<{name: string, par: number|null, symbol: string, textMarker: string, comments?: string}>}
 *   The coins; empty for a note that defines none.
 */
export function coinsOf(fm) {
    if (fm?.type !== undefined && fm.type !== "lore") return [];
    const list = fm?.data?.currency;
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const coin of list) {
        if (!isPlainMap(coin) || typeof coin.name !== "string" || !coin.name.trim()) continue;
        out.push({
            name: coin.name.trim(),
            par: parValue(coin.par),
            symbol: typeof coin.symbol === "string" ? coin.symbol : "",
            textMarker: typeof coin.textMarker === "string" ? coin.textMarker : "",
            ...(typeof coin.comments === "string" && coin.comments.trim() ?
                { comments: coin.comments.trim() }
            :   {}),
        });
    }
    return out;
}

/**
 * What a currency note lends to a reference to it: its coins, so a polity's
 * infobox resolves its pars from the reference alone.
 *
 * @param {object} [fm] - The note's frontmatter or index record.
 * @returns {ReturnType<typeof coinsOf>|undefined} The coins, or nothing for a
 *   note that defines none.
 */
export function currencyDigest(fm) {
    const coins = coinsOf(fm);
    return coins.length ? coins : undefined;
}

/**
 * The coins an index entry answers with: a note's own `data.currency` where the
 * entry holds the note, and the coins carried on it where it is a reference
 * or a dependency's entry.
 *
 * @param {object} [hit] - A lint index hit, an index record or a dependency's
 *   entry.
 * @returns {ReturnType<typeof coinsOf>} The coins; empty where it defines none.
 */
function coinsAt(hit) {
    if (!hit) return [];
    if (hit.fm) return coinsOf(hit.fm);
    if (Array.isArray(hit.currency)) return hit.currency;
    return coinsOf(hit);
}

/**
 * One currency as a polity uses it: the currency note's coins with the
 * polity's own par in place of a coin's where it states one.
 *
 * @param {object} entry - One entry of the polity's `data.currency`.
 * @param {ReturnType<typeof coinsOf>} coins - The currency note's coins.
 * @returns {{coins: Array<ReturnType<typeof coinsOf>[number] & {own: boolean}>, code?: string, comments?: string}}
 *   The resolved coins, each marked `own` where the polity's par replaced the
 *   currency's, and the entry's code and comments.
 */
export function resolveCurrencyUse(entry, coins) {
    const overrides = new Map(
        isPlainMap(entry?.par) ?
            Object.entries(entry.par)
                .filter(([, value]) => positive(value))
                .map(([name, value]) => [coinKey(name), parValue(value)])
        :   [],
    );
    const selected =
        entry?.denominations === undefined ?
            null
        :   new Set(
                Array.isArray(entry.denominations) ?
                    entry.denominations.filter((name) => typeof name === "string").map(coinKey)
                :   [],
            );
    return {
        coins: coins
            .filter((coin) => selected === null || selected.has(coinKey(coin.name)))
            .map((coin) => {
                const own = overrides.get(coinKey(coin.name));
                return { ...coin, par: own ?? coin.par, own: own !== undefined };
            }),
        ...(typeof entry?.code === "string" && entry.code.trim() ?
            { code: entry.code.trim() }
        :   {}),
        ...(typeof entry?.comments === "string" && entry.comments.trim() ?
            { comments: entry.comments.trim() }
        :   {}),
    };
}

/**
 * A par as a page prints it: `160`, `0.125`, `1,280`.
 *
 * @param {number|null} par - The par.
 * @returns {string} The figure, or `—` where there is none.
 */
export function formatPar(par) {
    return typeof par === "number" && Number.isFinite(par) ?
            par.toLocaleString("en-US", { maximumFractionDigits: 6 })
        :   "—";
}

/**
 * Check a currency note's coins: each par a positive number, each symbol and
 * textMarker one character, and each coin named once.
 *
 * That the list holds maps, that each map holds only the declared keys and
 * states the required ones, that `name`, `symbol` and `textMarker` are
 * strings and that `par` is a number is the inner-key check's to report.
 *
 * @param {{file: string, raw?: string, fm?: object}} note - The note.
 * @returns {object[]} The findings.
 */
export function checkCurrencyCoins(note) {
    const list = note.fm?.data?.currency;
    if (note.fm?.type !== "lore" || !Array.isArray(list)) return [];
    const findings = [];
    const seen = new Set();
    list.forEach((coin, i) => {
        if (!isPlainMap(coin)) return;
        const at = ["data", "currency", i];
        if (badPar(coin.par))
            findings.push(
                finding(
                    note,
                    "currency.par-positive",
                    [...at, "par"],
                    `\`${label([...at, "par"])}\` must be a positive number, but reads ${JSON.stringify(coin.par)}`,
                ),
            );
        for (const [key, rule] of [
            ["symbol", "currency.symbol-character"],
            ["textMarker", "currency.text-marker-character"],
        ]) {
            const mark = coin[key];
            if (typeof mark === "string" && !oneCharacter(mark))
                findings.push(
                    finding(
                        note,
                        rule,
                        [...at, key],
                        `\`${label([...at, key])}\` must be one character, but reads ${JSON.stringify(mark)}`,
                    ),
                );
        }
        if (typeof coin.name === "string" && coin.name.trim()) {
            const name = coinKey(coin.name);
            if (seen.has(name))
                findings.push(
                    finding(
                        note,
                        "currency.coin-duplicate",
                        [...at, "name"],
                        `\`${label([...at, "name"])}\` names ${JSON.stringify(coin.name.trim())}, which an earlier coin of this currency already names`,
                    ),
                );
            seen.add(name);
        }
    });
    return findings;
}

/**
 * The coins of the currency note an entry's `address` names, read through the
 * index; `undefined` where the address names no note defining coins.
 *
 * @param {unknown} value - The authored `address`.
 * @param {object} index - The lint index: its package, vocabularies and
 *   `addressHit`.
 * @returns {ReturnType<typeof coinsOf>|undefined} The coins.
 */
function referencedCoins(value, index) {
    const tuple = parseAddress(value, {
        package: index.contentPackage,
        system: "note",
        type: "lore",
        types: index.types,
        packages: index.packages,
    });
    if (!isAddressTuple(tuple) || tuple.type !== "lore") return undefined;
    const hit = index.addressHit(renderAddress({ ...tuple, system: "note" }));
    const coins = coinsAt(hit);
    return coins.length ? coins : undefined;
}

/** The address as a message quotes it. */
function written(value) {
    return isAddressTuple(value) ? renderAddress(value) : String(value);
}

/**
 * Check the currencies a polity uses: only a polity states them, each entry
 * names a currency note or states a nonempty `none` alone, each code is two
 * capital letters, each par it states is a positive number, and each coin it
 * gives a par for is one its currency note defines.
 *
 * @param {{file: string, raw?: string, fm?: object}} note - The note.
 * @param {{index?: object}} [context] - The index the reference resolves
 *   through; without one, references are not resolved.
 * @returns {object[]} The findings.
 */
export function checkPolityCurrency(note, { index } = {}) {
    const list = note.fm?.data?.currency;
    if (note.fm?.type !== "affiliation" || list === undefined || list === null) return [];
    if (note.fm.subType !== "polity")
        return [
            finding(
                note,
                "currency.polity-only",
                ["data", "currency"],
                `\`data.currency\` is stated only on a polity, but this affiliation's subType is ${JSON.stringify(note.fm.subType ?? null)}`,
                true,
            ),
        ];
    if (!Array.isArray(list)) return [];
    const findings = [];
    list.forEach((entry, i) => {
        if (!isPlainMap(entry)) return;
        const at = ["data", "currency", i];
        const named = entry.address !== undefined && entry.address !== null && entry.address !== "";
        const none = entry.none !== undefined && entry.none !== null;
        if (typeof entry.code === "string" && !CODE.test(entry.code))
            findings.push(
                finding(
                    note,
                    "currency.code-letters",
                    [...at, "code"],
                    `\`${label([...at, "code"])}\` must be two capital letters, A to Z, as \`VL\`, but reads ${JSON.stringify(entry.code)}`,
                ),
            );
        if (typeof entry.none === "string" && !entry.none.trim())
            findings.push(
                finding(
                    note,
                    "currency.entry-form",
                    [...at, "none"],
                    `\`${label([...at, "none"])}\` is empty; it says what the polity uses in place of coin`,
                ),
            );
        else if (named === none)
            findings.push(
                finding(
                    note,
                    "currency.entry-form",
                    at,
                    `\`${label(at)}\` must state either \`address\`, naming a currency note, or \`none\`, saying what the polity uses in place of coin`,
                ),
            );
        else if (
            none &&
            ["code", "par", "comments", "denominations"].some((key) => entry[key] !== undefined)
        )
            findings.push(
                finding(
                    note,
                    "currency.entry-form",
                    at,
                    `\`${label(at)}\` states \`none\`, which stands without \`code\`, \`par\`, \`comments\` or \`denominations\``,
                ),
            );
        else if (none && list.length > 1)
            findings.push(
                finding(
                    note,
                    "currency.entry-form",
                    at,
                    `\`${label(at)}\` states \`none\`, which is the polity's only entry when it uses no coin`,
                ),
            );
        const selection = entry.denominations;
        if (selection !== undefined) {
            const keys =
                Array.isArray(selection) ?
                    selection.filter((name) => typeof name === "string" && name.trim()).map(coinKey)
                :   [];
            if (
                !Array.isArray(selection) ||
                !selection.length ||
                keys.length !== selection.length ||
                new Set(keys).size !== keys.length
            )
                findings.push(
                    finding(
                        note,
                        "currency.denominations-shape",
                        [...at, "denominations"],
                        `\`${label([...at, "denominations"])}\` must be a nonempty list of distinct denomination names`,
                    ),
                );
        }
        const overrides = isPlainMap(entry.par) ? Object.entries(entry.par) : [];
        for (const [coin, par] of overrides)
            if (par === null || badPar(par))
                findings.push(
                    finding(
                        note,
                        "currency.par-positive",
                        [...at, "par", coin],
                        `\`${label([...at, "par", coin])}\` must be a positive number, but reads ${JSON.stringify(par)}`,
                    ),
                );
        if (!named || !index?.addressHit) return;
        const coins = referencedCoins(entry.address, index);
        if (!coins) {
            findings.push(
                finding(
                    note,
                    "currency.reference-unknown",
                    [...at, "address"],
                    `\`${label([...at, "address"])}\` names ${written(entry.address)}, which is no currency note in this package or its declared dependencies — a currency note is a lore note stating \`data.currency\``,
                    false,
                    "warning",
                ),
            );
            return;
        }
        const defined = new Set(coins.map((coin) => coinKey(coin.name)));
        const selected =
            Array.isArray(selection) ?
                new Set(selection.filter((name) => typeof name === "string").map(coinKey))
            :   null;
        if (Array.isArray(selection))
            for (const [j, name] of selection.entries())
                if (typeof name === "string" && name.trim() && !defined.has(coinKey(name)))
                    findings.push(
                        finding(
                            note,
                            "currency.denomination-unknown",
                            [...at, "denominations", j],
                            `Denomination ${JSON.stringify(name)} is not defined by ${written(entry.address)}`,
                            true,
                            "warning",
                        ),
                    );
        for (const [coin] of overrides)
            if (selected && defined.has(coinKey(coin)) && !selected.has(coinKey(coin)))
                findings.push(
                    finding(
                        note,
                        "currency.par-unselected",
                        [...at, "par", coin],
                        `Par for ${JSON.stringify(coin)} names an unselected denomination`,
                        true,
                        "warning",
                    ),
                );
        for (const [coin] of overrides)
            if (!defined.has(coinKey(coin)))
                findings.push(
                    finding(
                        note,
                        "currency.par-coin-unknown",
                        [...at, "par", coin],
                        `\`${label([...at, "par"])}\` gives a par for ${JSON.stringify(coin)}, which ${written(entry.address)} does not define; it defines ${coins.map((one) => one.name).join(", ")}`,
                        true,
                        "warning",
                    ),
                );
    });
    return findings;
}

/**
 * Require a polity to state its currency, where the configuration's
 * `requirePolityCurrency` asks for it.
 *
 * @param {{file: string, raw?: string, fm?: object}} note - The note.
 * @param {{requirePolityCurrency?: boolean}} [context] - The configured
 *   requirement.
 * @returns {object[]} The finding, or none.
 */
export function checkPolityCurrencyRequired(note, { requirePolityCurrency } = {}) {
    const fm = note.fm ?? {};
    if (!requirePolityCurrency || fm.type !== "affiliation" || fm.subType !== "polity") return [];
    const list = fm.data?.currency;
    if (Array.isArray(list) ? list.length > 0 : list !== undefined && list !== null) return [];
    const atData = positionOfFrontmatterPath(note.raw ?? "", ["data"], { key: true });
    const position =
        atData.line !== undefined ?
            atData
        :   positionOfFrontmatterPath(note.raw ?? "", ["subType"], { key: true });
    return [
        {
            file: note.file,
            ...position,
            severity: "error",
            rule: "currency.polity-missing",
            message:
                "a polity states `data.currency` in this package, as `requirePolityCurrency` requires: the currencies it uses, or one `{ none: <what it uses> }` entry",
        },
    ];
}

/* --------------------------------------------------------------------- */
/*  The table of polity currencies                                        */
/* --------------------------------------------------------------------- */

/**
 * Text set as plain Markdown on one line, its inline markup characters
 * escaped, so a value written over several lines stays in its table cell.
 */
function plain(text) {
    return oneLine(text).replace(/([\\`*_[\]<>{}|#!~$])/g, "\\$1");
}

/** A record's name, as the table sorts and prints it. */
function titleOf(record) {
    return String(record?.name?.full ?? record?.name ?? record?.shortcode ?? "");
}

/**
 * The table of every polity's currencies, for a note that declares the
 * `politycurrencies` anchor.
 *
 * One group to each currency note a polity names, in name order: the
 * currency's coins with their marks and pars, once, then a table of the
 * polities using it, by region and then by name, with each one's code, its
 * pars (every coin's, its own in bold, where it states any) and comments. The
 * polities that use no coin follow under **No coin**. A polity's region is the
 * nearest region above its seat, or above the first place of its range where
 * it has no seat; a secret seat is read only for a Game Master's output.
 *
 * The table lists exactly the records it is given: a caller building it for a
 * public note passes only the public records and dependency entries.
 *
 * @param {object[]} records - This package's note records, of the audience the
 *   surface publishes to.
 * @param {object} [options]
 * @param {Iterable<[string, object]>} [options.foreign] - The entries of
 *   declared dependencies by canonical key, as
 *   {@link module:engine/metadata-index.loadForeignIndexes} gives them, whose
 *   currency notes and places a polity may name.
 * @param {string} [options.contentPackage] - The package a short Address
 *   names.
 * @param {"public"|"all"} [options.audience="public"] - Whether a secret seat
 *   is read.
 * @returns {string} The Markdown, without a heading; `""` where no polity
 *   states a currency.
 */
export function currencyTableMarkdown(
    records,
    { foreign = new Map(), contentPackage, audience = "public" } = {},
) {
    const local = records.filter((record) => record?.type && record?.shortcode);
    const packageOf = (record) => String(record.package ?? contentPackage ?? "");
    const keyOf = (record) =>
        canonicalKey(packageOf(record), "note", record.type, record.shortcode);
    /** @type {Map<string, {record: object, key: string, page: boolean}>} */
    const byKey = new Map();
    for (const [key, record] of foreign) {
        if (!record?.type || readCanonicalKey(key)?.system !== "note") continue;
        byKey.set(key, { record, key, page: Boolean(record.url) });
    }
    for (const record of local) {
        const key = keyOf(record);
        byKey.set(key, { record, key, page: Boolean(record.address) });
    }
    const types = new Set([...byKey.values()].map(({ record }) => record.type));
    const packages = new Set([...byKey.values()].map(({ record }) => packageOf(record)));
    const lookup = (value, type) => {
        const tuple = parseAddress(value, {
            package: contentPackage,
            system: "note",
            type,
            types,
            packages,
        });
        if (!isAddressTuple(tuple)) return undefined;
        return byKey.get(renderAddress({ ...tuple, system: "note" }));
    };
    const linkOf = (hit) => (hit.page ? `[[${hit.key}|]]` : plain(titleOf(hit.record)));

    const regionOf = (polity) => {
        const data = polity.data ?? {};
        const hidden = isSpoilerReference(data.seat) && audience !== "all";
        const row = hidden ? undefined : seatRowOf(polity, polity.package ?? contentPackage);
        // A seat that names a row sits where that row's location says.
        const seat =
            hidden ? undefined
            : row ?
                isSpoilerReference(row.location) && audience !== "all" ?
                    undefined
                :   referenceValue(row.location)
            :   referenceValue(data.seat);
        const start = seat ?? (Array.isArray(data.range) ? data.range[0] : undefined);
        if (start === undefined || start === null || start === "") return undefined;
        let hit = lookup(start, "place");
        const seen = new Set();
        while (hit && !seen.has(hit)) {
            seen.add(hit);
            if (hit.record.type === "place" && hit.record.subType === "region") return hit;
            // A dependency's entry carries its place's parents at the top.
            const parents = hit.record.data?.parents ?? hit.record.parents;
            const parent = Array.isArray(parents) ? parents[0] : undefined;
            if (parent === undefined || parent === null) return undefined;
            hit = lookup(parent, "place");
        }
        return undefined;
    };

    /** @type {Map<string, {hit: object, coins: object[], rows: object[]}>} */
    const groups = new Map();
    const coinless = [];
    for (const polity of local) {
        if (polity.type !== "affiliation" || polity.subType !== "polity" || !polity.address)
            continue;
        const list = polity.data?.currency;
        if (!Array.isArray(list)) continue;
        const own = { record: polity, key: keyOf(polity), page: true };
        const region = regionOf(polity);
        const row = {
            polity: linkOf(own),
            sort: titleOf(polity),
            region: region ? linkOf(region) : "—",
            regionSort: region ? titleOf(region.record) : "",
        };
        for (const entry of list) {
            if (!isPlainMap(entry)) continue;
            if (typeof entry.none === "string" && entry.none.trim()) {
                coinless.push({ ...row, none: plain(entry.none.trim()) });
                continue;
            }
            if (entry.address === undefined || entry.address === null) continue;
            const hit = lookup(entry.address, "lore");
            const coins = coinsAt(hit?.record);
            if (!coins.length) continue;
            const key = hit.key;
            if (!groups.has(key)) groups.set(key, { hit, coins, rows: [] });
            const use = resolveCurrencyUse(entry, coins);
            groups.get(key).rows.push({
                ...row,
                code: use.code ? plain(use.code) : "—",
                pars:
                    entry.denominations !== undefined || use.coins.some((coin) => coin.own) ?
                        use.coins
                            .map((coin) => {
                                const par = formatPar(coin.par);
                                return `${plain(coin.name)} ${coin.own ? `**${par}**` : par}`;
                            })
                            .join(", ") || "—"
                    :   "as listed",
                comments: use.comments ? plain(use.comments) : "—",
            });
        }
    }
    if (!groups.size && !coinless.length) return "";

    const byRegion = (a, b) =>
        (a.regionSort === "") - (b.regionSort === "") ||
        a.regionSort.localeCompare(b.regionSort, "en") ||
        a.sort.localeCompare(b.sort, "en");
    const blocks = [];
    const ordered = [...groups.values()].sort((a, b) =>
        titleOf(a.hit.record).localeCompare(titleOf(b.hit.record), "en"),
    );
    for (const { hit, coins, rows } of ordered) {
        const coinLines = coins.map((coin) => {
            const marks = [coin.symbol, coin.textMarker].filter(Boolean).map(plain);
            const shown =
                marks.length === 2 && marks[0] !== marks[1] ? `${marks[0]} (${marks[1]})`
                : marks.length ? marks[0]
                : "";
            return (
                `- ${plain(coin.name)}${shown ? `: ${shown}` : ""}, par ${formatPar(coin.par)}` +
                (coin.comments ? ` — ${plain(coin.comments)}` : "")
            );
        });
        blocks.push(
            [
                `**${linkOf(hit)}**`,
                "",
                ...coinLines,
                "",
                "| Polity | Region | Code | Par | Comments |",
                "| --- | --- | --- | --- | --- |",
                ...rows
                    .sort(byRegion)
                    .map(
                        (row) =>
                            `| ${row.polity} | ${row.region} | ${row.code} | ${row.pars} | ${row.comments} |`,
                    ),
            ].join("\n"),
        );
    }
    if (coinless.length)
        blocks.push(
            [
                "**No coin**",
                "",
                "| Polity | Region | In place of coin |",
                "| --- | --- | --- |",
                ...coinless
                    .sort(byRegion)
                    .map((row) => `| ${row.polity} | ${row.region} | ${row.none} |`),
            ].join("\n"),
        );
    return blocks.join("\n\n");
}

/* --------------------------------------------------------------------- */
/*  The infobox                                                           */
/* --------------------------------------------------------------------- */

/** A coin's marks, as an infobox row prints them: `$ (s)`. */
function marksText(coin) {
    const marks = [coin.symbol, coin.textMarker].filter(Boolean);
    if (marks.length === 2 && marks[0] !== marks[1]) return `${marks[0]} (${marks[1]})`;
    return marks[0] ?? "";
}

/**
 * The infobox rows of a note's `data.currency`, each labelled by the field or
 * one of its declared keys.
 *
 * On a currency note, one **Currency** row listing each coin with its marks
 * and par. On a polity, for each currency it uses a **Currency** row linking
 * the currency note, a **Par** row listing each coin with its symbol and
 * resolved par, `(own)` after a par the polity states itself, and a **Code**
 * row where it states a code; or one **Currency** row saying what it uses in
 * place of coin. A currency note tagged `gm` is left out of a page that may
 * not show it, rows and all.
 *
 * @param {object} fm - The note's frontmatter.
 * @param {unknown} raw - Its `data.currency`.
 * @param {(ref: unknown, hint?: object) => object|undefined} [resolve] -
 *   Resolves a reference to `{name, url?, uuid?, address?, currency?, gm?}`.
 * @param {{showGm?: boolean}} [options] - `showGm`: whether the page shows a
 *   note tagged `gm`, as a Game Master's output or a GM-tagged page does.
 * @returns {Array<{label: string, kind: string, value: unknown}>|null} The
 *   rows: none for an absent or empty list, and `null` for a list holding no
 *   entry these rows can read, which the infobox draws as it draws any list.
 */
export function currencyRows(fm, raw, resolve, { showGm = false } = {}) {
    if (raw === undefined || raw === null || (Array.isArray(raw) && !raw.length)) return [];
    if (!Array.isArray(raw)) return null;
    const rows = [];
    if (fm?.type === "lore") {
        const coins = coinsOf(fm).map((coin) => {
            const marks = marksText(coin);
            return `${coin.name}${marks ? ` ${marks}` : ""}, par ${formatPar(coin.par)}`;
        });
        if (coins.length) rows.push({ label: "Currency", kind: "list", value: coins });
        return rows.length ? rows : null;
    }
    if (fm?.type !== "affiliation") return null;
    for (const entry of raw) {
        if (!isPlainMap(entry)) continue;
        if (typeof entry.none === "string" && entry.none.trim()) {
            rows.push({ label: "Currency", kind: "text", value: `None — ${oneLine(entry.none)}` });
            continue;
        }
        if (entry.address === undefined || entry.address === null || entry.address === "") continue;
        const hit = resolve?.(entry.address, { type: "lore" });
        if (!coinsAt(hit).length || (hit.gm && !showGm)) continue;
        rows.push({
            label: "Currency",
            kind: "link",
            value: {
                text: String(hit.name ?? written(entry.address)),
                ...(hit.url ? { url: hit.url } : {}),
                ...(hit.uuid ? { uuid: hit.uuid } : {}),
                ...(hit.address ? { address: hit.address } : {}),
            },
        });
        const use = resolveCurrencyUse(entry, Array.isArray(hit?.currency) ? hit.currency : []);
        if (use.coins.length)
            rows.push({
                label: "Par",
                kind: "list",
                value: use.coins.map((coin) => {
                    const mark = coin.symbol || coin.textMarker;
                    return `${coin.name}${mark ? ` ${mark}` : ""} ${formatPar(coin.par)}${coin.own ? " (own)" : ""}`;
                }),
            });
        if (use.code) rows.push({ label: "Code", kind: "text", value: use.code });
    }
    return rows.length ? rows : null;
}
