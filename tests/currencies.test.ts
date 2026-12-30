/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
    checkCurrencyCoins,
    checkPolityCurrency,
    checkPolityCurrencyRequired,
    currencyDigest,
    currencyRows,
    currencyTableMarkdown,
    formatPar,
} from "../engine/currencies.mjs";
import { CURRENCY_RULES } from "../engine/rules-currency.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { noteInfobox } from "../engine/infobox.mjs";
import { derivedSections } from "../engine/derived-sections.mjs";
import { prepareTreeSqlTables } from "../engine/sql-tables.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { createRenderer } from "../engine/content-render.mjs";
import { buildReferenceTargets } from "../engine/reference-targets.mjs";
import { loadForeignIndexes, metadataFileName } from "../engine/metadata-index.mjs";
import { resolveReference } from "../engine/wikilinks.mjs";
import { defineConfig } from "../index.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";
import { subprocessTimeout } from "./subprocess-timeout.js";

const COINS = [
    { name: "Solden", par: 160, symbol: "$", textMarker: "s", comments: "The gold coin." },
    { name: "Ardin", par: 1, symbol: "α", textMarker: "a" },
    { name: "Bit", par: 0.125, symbol: "β", textMarker: "b" },
];

const currencyNote = (coins: unknown[] = COINS) => ({
    file: "currency.md",
    raw: "",
    fm: { type: "lore", subType: "economy", shortcode: "coin", data: { currency: coins } },
});

const polityNote = (currency: unknown, subType = "polity") => ({
    file: "polity.md",
    raw: "",
    fm: { type: "affiliation", subType, shortcode: "realm", data: { currency } },
});

/** A lint index whose one currency note is `lore-coin`. */
const index = {
    contentPackage: "sample",
    types: new Set(["lore", "affiliation", "place"]),
    packages: new Set(["sample"]),
    addressHit: (key: string) =>
        key === "sample-note-lore-coin" ? currencyNote()
        : key === "sample-note-lore-plain" ? { fm: { type: "lore", shortcode: "plain", data: {} } }
        : undefined,
};

const rules = (findings: Array<{ rule: string }>) => findings.map((finding) => finding.rule);

describe("a currency note's coins", () => {
    it("accepts well-formed coins", () => {
        expect(checkCurrencyCoins(currencyNote())).toEqual([]);
    });

    it("refuses a par that is not a positive number", () => {
        for (const par of [0, -1, "0", "-1"])
            expect(
                rules(checkCurrencyCoins(currencyNote([{ ...COINS[0], par }, COINS[1]]))),
            ).toEqual(["currency.par-positive"]);
    });

    it("reads a quoted par as the number it states, as the inner-key check does", () => {
        expect(checkCurrencyCoins(currencyNote([{ ...COINS[0], par: "160" }, COINS[1]]))).toEqual(
            [],
        );
    });

    it("leaves a par that is not a number to the inner-key check", () => {
        for (const par of ["heavy", Number.NaN, { gold: 1 }])
            expect(checkCurrencyCoins(currencyNote([{ ...COINS[0], par }, COINS[1]]))).toEqual([]);
    });

    it("refuses an empty or long symbol and textMarker", () => {
        expect(
            rules(
                checkCurrencyCoins(
                    currencyNote([
                        { ...COINS[0], symbol: "" },
                        { ...COINS[1], symbol: "αα" },
                        { ...COINS[2], textMarker: "bit" },
                    ]),
                ),
            ),
        ).toEqual([
            "currency.symbol-character",
            "currency.symbol-character",
            "currency.text-marker-character",
        ]);
        expect(rules(checkCurrencyCoins(currencyNote([{ ...COINS[1], textMarker: " " }])))).toEqual(
            ["currency.text-marker-character"],
        );
    });

    it("accepts a coin with no written mark, and refuses a stated empty one", () => {
        const ta = { name: "Ta", par: 0.5 };
        expect(checkCurrencyCoins(currencyNote([ta, { name: "Dau ta", par: 5 }]))).toEqual([]);
        expect(
            rules(checkCurrencyCoins(currencyNote([{ ...ta, symbol: "", textMarker: "" }]))),
        ).toEqual(["currency.symbol-character", "currency.text-marker-character"]);
    });

    it("counts a combined character as one", () => {
        expect(checkCurrencyCoins(currencyNote([{ ...COINS[1], symbol: "á" }]))).toEqual([]);
    });

    it("refuses a coin named twice, case aside", () => {
        const findings = checkCurrencyCoins(
            currencyNote([...COINS, { ...COINS[1], name: "ardin" }]),
        );
        expect(rules(findings)).toEqual(["currency.coin-duplicate"]);
        expect(findings[0].message).toContain("data.currency[3].name");
    });

    it("leaves a note without coins alone", () => {
        expect(checkCurrencyCoins({ file: "x.md", fm: { type: "lore", data: {} } })).toEqual([]);
    });
});

describe("the currencies a polity uses", () => {
    it("accepts a reference, an override of a defined coin and a code", () => {
        expect(
            checkPolityCurrency(
                polityNote([{ address: "coin", code: "VL", par: { Ardin: 0.9 }, comments: "x" }]),
                { index },
            ),
        ).toEqual([]);
        expect(checkPolityCurrency(polityNote([{ none: "kin credit" }]), { index })).toEqual([]);
    });

    it("validates selected denominations and preserves unknown references as warnings", () => {
        expect(
            checkPolityCurrency(polityNote([{ address: "coin", denominations: [" ardin "] }]), {
                index,
            }),
        ).toEqual([]);
        for (const denominations of [[], ["Ardin", "ardin"], [""], "Ardin"]) {
            expect(
                rules(
                    checkPolityCurrency(polityNote([{ address: "coin", denominations }]), {
                        index,
                    }),
                ),
            ).toContain("currency.denominations-shape");
        }
        expect(
            rules(
                checkPolityCurrency(polityNote([{ none: "barter", denominations: ["Ardin"] }]), {
                    index,
                }),
            ),
        ).toContain("currency.entry-form");
        const findings = checkPolityCurrency(
            polityNote([{ address: "coin", denominations: ["Crown"], par: { Ardin: 2 } }]),
            { index },
        );
        expect(findings.map((finding) => [finding.rule, finding.severity])).toEqual([
            ["currency.denomination-unknown", "warning"],
            ["currency.par-unselected", "warning"],
        ]);
    });

    it("warns about an unknown reference, and a lore note that defines no coins", () => {
        for (const address of ["lore-missing", "plain", "place-coin"]) {
            const findings = checkPolityCurrency(polityNote([{ address }]), { index });
            expect(rules(findings)).toEqual(["currency.reference-unknown"]);
            expect(findings[0]).toMatchObject({ severity: "warning", file: "polity.md" });
            expect(findings[0].message).toContain(address);
        }
    });

    it("accepts a code of two capital letters and refuses any other", () => {
        for (const code of ["VL", "EV"])
            expect(checkPolityCurrency(polityNote([{ address: "coin", code }]), { index })).toEqual(
                [],
            );
        for (const code of ["Vilerian", "", "vl", "V", "VLX", "V1", " VL", "ÉV"]) {
            const findings = checkPolityCurrency(polityNote([{ address: "coin", code }]), {
                index,
            });
            expect(rules(findings)).toEqual(["currency.code-letters"]);
            expect(findings[0].message).toContain("data.currency[0].code");
        }
    });

    it("refuses an empty none, which says nothing about what the polity uses", () => {
        for (const none of ["", "   "]) {
            const findings = checkPolityCurrency(polityNote([{ none }]), { index });
            expect(rules(findings)).toEqual(["currency.entry-form"]);
            expect(findings[0].message).toContain("data.currency[0].none");
        }
    });

    it("refuses the field on an affiliation that is not a polity", () => {
        for (const subType of ["guild", "order"]) {
            const findings = checkPolityCurrency(polityNote([{ address: "coin" }], subType), {
                index,
            });
            expect(rules(findings)).toEqual(["currency.polity-only"]);
        }
    });

    it("warns about an override of a coin the currency does not define", () => {
        const findings = checkPolityCurrency(polityNote([{ address: "coin", par: { Crown: 2 } }]), {
            index,
        });
        expect(rules(findings)).toEqual(["currency.par-coin-unknown"]);
        expect(findings[0]).toMatchObject({ severity: "warning" });
        expect(findings[0].message).toContain("Crown");
        expect(findings[0].message).toContain("Solden, Ardin, Bit");
    });

    it("refuses an override that is not a positive number", () => {
        expect(
            rules(
                checkPolityCurrency(polityNote([{ address: "coin", par: { Ardin: 0 } }]), {
                    index,
                }),
            ),
        ).toEqual(["currency.par-positive"]);
        expect(
            rules(
                checkPolityCurrency(polityNote([{ address: "coin", par: { Ardin: null } }]), {
                    index,
                }),
            ),
        ).toEqual(["currency.par-positive"]);
    });

    it("leaves an override that is not a number to the inner-key check", () => {
        for (const par of ["heavy", Number.NaN, { gold: 1 }])
            expect(
                checkPolityCurrency(polityNote([{ address: "coin", par: { Ardin: par } }]), {
                    index,
                }),
            ).toEqual([]);
    });

    it("reads a quoted override as the number it states", () => {
        expect(
            checkPolityCurrency(polityNote([{ address: "coin", par: { Ardin: "0.9" } }]), {
                index,
            }),
        ).toEqual([]);
    });

    it("refuses an entry naming both or neither of a currency and none", () => {
        expect(
            rules(
                checkPolityCurrency(polityNote([{ address: "coin", none: "barter" }]), { index }),
            ),
        ).toEqual(["currency.entry-form"]);
        expect(rules(checkPolityCurrency(polityNote([{ code: "VL" }]), { index }))).toEqual([
            "currency.entry-form",
        ]);
        expect(
            rules(checkPolityCurrency(polityNote([{ none: "barter", code: "VL" }]), { index })),
        ).toEqual(["currency.entry-form"]);
        expect(
            rules(
                checkPolityCurrency(polityNote([{ address: "coin" }, { none: "barter" }]), {
                    index,
                }),
            ),
        ).toEqual(["currency.entry-form"]);
    });

    it("requires a polity's currency only where the configuration asks", () => {
        const bare = { file: "polity.md", raw: "", fm: { type: "affiliation", subType: "polity" } };
        expect(checkPolityCurrencyRequired(bare)).toEqual([]);
        expect(rules(checkPolityCurrencyRequired(bare, { requirePolityCurrency: true }))).toEqual([
            "currency.polity-missing",
        ]);
        expect(
            checkPolityCurrencyRequired(polityNote([{ none: "barter" }]), {
                requirePolityCurrency: true,
            }),
        ).toEqual([]);
        expect(
            checkPolityCurrencyRequired(polityNote(undefined, "guild"), {
                requirePolityCurrency: true,
            }),
        ).toEqual([]);
    });

    it("registers and owns every rule it reports", () => {
        const registry = createPackageDiagnosticRuleRegistry();
        for (const { code } of CURRENCY_RULES) expect(registry.has(code)).toBe(true);
    });
});

describe("a currency in the infobox", () => {
    const resolve = (ref: unknown, hint?: { type?: string }) =>
        ref === "coin" && hint?.type === "lore" ?
            {
                name: "Vilérian Currency",
                url: "/lore-coin/",
                currency: currencyDigest(currencyNote().fm),
            }
        :   undefined;

    it("shows each coin's symbol and resolved par, the polity's own marked, and its code", () => {
        const box = noteInfobox(
            {
                type: "affiliation",
                subType: "polity",
                name: { full: "Valthari" },
                data: { currency: [{ address: "coin", code: "VL", par: { Ardin: 0.9 } }] },
            },
            { resolve },
        );
        const rows = box.sections[0].rows.filter((row: any) => row.label !== "Name");
        expect(rows).toEqual([
            {
                label: "Currency",
                kind: "link",
                value: { text: "Vilérian Currency", url: "/lore-coin/" },
            },
            {
                label: "Par",
                kind: "list",
                value: ["Solden $ 160", "Ardin α 0.9 (own)", "Bit β 0.125"],
            },
            { label: "Code", kind: "text", value: "VL" },
        ]);
    });

    it("omits an unresolved currency and preserves known coins in infobox rows", () => {
        const missing = polityNote([{ address: "lore-missing", code: "VL", par: { Crown: 2 } }]).fm;
        expect(currencyRows(missing, missing.data.currency, () => undefined)).toBeNull();
        expect(
            currencyRows(missing, missing.data.currency, () => ({ name: "Plain lore" })),
        ).toBeNull();
        const unknownCoin = polityNote([{ address: "coin", par: { Crown: 2 } }]).fm;
        expect(currencyRows(unknownCoin, unknownCoin.data.currency, resolve)).toContainEqual({
            label: "Par",
            kind: "list",
            value: ["Solden $ 160", "Ardin α 1", "Bit β 0.125"],
        });
    });

    it("limits infobox pars to selected denominations and fails closed for unknown names", () => {
        const fm = polityNote([
            { address: "coin", denominations: ["ardin"], par: { Ardin: 0.9 } },
        ]).fm;
        expect(currencyRows(fm, fm.data.currency, resolve)).toContainEqual({
            label: "Par",
            kind: "list",
            value: ["Ardin α 0.9 (own)"],
        });
        const unknown = polityNote([{ address: "coin", denominations: ["Crown"] }]).fm;
        expect(
            currencyRows(unknown, unknown.data.currency, resolve)?.some(
                (row) => row.label === "Par",
            ),
        ).toBe(false);
    });

    it("says what a polity uses in place of coin", () => {
        const box = noteInfobox(
            {
                type: "affiliation",
                subType: "polity",
                data: { currency: [{ none: "kin credit" }] },
            },
            { resolve },
        );
        expect(box.sections[0].rows).toEqual([
            { label: "Currency", kind: "text", value: "None — kin credit" },
        ]);
    });

    it("shows a currency note's coins with their marks and pars", () => {
        expect(currencyRows(currencyNote().fm, COINS, resolve)).toEqual([
            {
                label: "Currency",
                kind: "list",
                value: ["Solden $ (s), par 160", "Ardin α (a), par 1", "Bit β (b), par 0.125"],
            },
        ]);
    });

    it("shows a coin with no mark by its name and par alone", () => {
        const fm = currencyNote([{ name: "Ta", par: 0.5 }]).fm;
        expect(currencyRows(fm, fm.data.currency, resolve)).toEqual([
            { label: "Currency", kind: "list", value: ["Ta, par 0.5"] },
        ]);
        const box = noteInfobox(
            { type: "affiliation", subType: "polity", data: { currency: [{ address: "ta" }] } },
            {
                resolve: (ref: unknown) =>
                    ref === "ta" ?
                        { name: "Tantsou Currency", currency: currencyDigest(fm) }
                    :   undefined,
            },
        );
        expect(box.sections[0].rows).toContainEqual({
            label: "Par",
            kind: "list",
            value: ["Ta 0.5"],
        });
    });

    it("sets a none written over several lines on one line", () => {
        const box = noteInfobox(
            {
                type: "affiliation",
                subType: "polity",
                data: { currency: [{ none: "kin\ncredit" }] },
            },
            { resolve },
        );
        expect(box.sections[0].rows).toEqual([
            { label: "Currency", kind: "text", value: "None — kin credit" },
        ]);
    });

    it("leaves a GM-tagged currency note off a public polity's page", () => {
        const secret = (ref: unknown, hint?: { type?: string }) => {
            const found = resolve(ref, hint);
            return found && { ...found, gm: true };
        };
        const polity = (tags?: string[]) => ({
            type: "affiliation",
            subType: "polity",
            ...(tags ? { tags } : {}),
            data: { currency: [{ address: "coin", code: "VL" }] },
        });
        const labels = (box: any) => box.sections[0]?.rows.map((row: any) => row.label) ?? [];
        expect(labels(noteInfobox(polity(), { resolve: secret }))).toEqual([]);
        expect(labels(noteInfobox(polity(["gm"]), { resolve: secret }))).toEqual([
            "Currency",
            "Par",
            "Code",
        ]);
        expect(labels(noteInfobox(polity(), { resolve: secret, audience: "all" }))).toEqual([
            "Currency",
            "Par",
            "Code",
        ]);
    });

    it("shows no currency row for a polity that states none", () => {
        const box = noteInfobox(
            { type: "affiliation", subType: "polity", name: { full: "Realm" }, data: {} },
            { resolve },
        );
        expect(box.sections[0].rows).toEqual([{ label: "Name", kind: "text", value: "Realm" }]);
    });

    it("carries a currency note's coins on a reference to it", () => {
        const targets = buildReferenceTargets([
            { package: "sample", ...currencyNote().fm, name: { full: "Coin" } },
        ]);
        expect(targets.get("sample-note-lore-coin")?.currency).toEqual([
            { name: "Solden", par: 160, symbol: "$", textMarker: "s", comments: "The gold coin." },
            { name: "Ardin", par: 1, symbol: "α", textMarker: "a" },
            { name: "Bit", par: 0.125, symbol: "β", textMarker: "b" },
        ]);
        expect(targets.get("sample-note-lore-coin")?.gm).toBeUndefined();
        const secret = buildReferenceTargets([
            { package: "sample", ...currencyNote().fm, tags: ["gm"], name: { full: "Coin" } },
        ]);
        expect(secret.get("sample-note-lore-coin")?.gm).toBe(true);
        expect(formatPar(1280)).toBe("1,280");
    });
});

type TreeNote = { fm: Record<string, unknown>; body: string };

/** A tree of notes, each written to `<shortcode>.md`. */
function writeTree(notes: TreeNote[]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "polity-currencies-"));
    for (const { fm, body } of notes)
        fs.writeFileSync(
            path.join(root, `${fm.shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\n\n${body}\n`,
        );
    return {
        root,
        file: (shortcode: string) => path.join(root, `${shortcode}.md`),
        dispose: () => fs.rmSync(root, { recursive: true, force: true }),
    };
}

/** A tree: a region with a town, a currency, three polities and a reference note. */
function tree({
    gmBody = "",
    requireBroken = false,
    coins = COINS as unknown[],
    ardinPar = 0.9 as unknown,
    extra = [] as TreeNote[],
} = {}) {
    const notes: TreeNote[] = [
        {
            fm: {
                type: "lore",
                subType: "economy",
                shortcode: "coin",
                name: { full: "Vilérian Currency" },
                data: { currency: coins },
            },
            body: "The coins.",
        },
        {
            fm: { type: "place", subType: "region", shortcode: "vale", name: { full: "The Vale" } },
            body: "A region.",
        },
        {
            fm: {
                type: "place",
                subType: "settlement",
                shortcode: "ford",
                name: { full: "Ford" },
                data: {
                    parents: ["place-vale"],
                    population: { actual: null },
                    notes: "A river crossing.",
                },
            },
            body: "A town.",
        },
        {
            fm: {
                type: "affiliation",
                subType: "polity",
                shortcode: "empire",
                name: { full: "The Empire" },
                data: {
                    seat: "place-ford",
                    territorial_population: { actual: 1000 },
                    currency: [{ address: "coin" }],
                },
            },
            body: "An empire.",
        },
        {
            fm: {
                type: "affiliation",
                subType: "polity",
                shortcode: "valthari",
                name: { full: "Valthari" },
                data: {
                    range: ["place-vale"],
                    currency: [
                        {
                            address: "lore-coin",
                            code: "VL",
                            par: requireBroken ? { Crown: 2 } : { Ardin: ardinPar },
                            comments: "A lighter Ardin.",
                        },
                    ],
                },
            },
            body: "A free city.",
        },
        {
            fm: {
                type: "affiliation",
                subType: "polity",
                shortcode: "clans",
                name: { full: "The Hill Clans" },
                data: { currency: [{ none: "kin credit" }] },
            },
            body: "Clans.",
        },
        {
            fm: { type: "doc", shortcode: "money", name: { full: "Money" } },
            body: gmBody || "Money in the world.",
        },
        ...extra,
    ];
    return writeTree(notes);
}

/** The line of a file holding the first match of a pattern, counted from one. */
function lineOf(file: string, pattern: RegExp) {
    return (
        fs
            .readFileSync(file, "utf8")
            .split("\n")
            .findIndex((line) => pattern.test(line)) + 1
    );
}

const REQUEST = "# Polity currencies {#politycurrencies}\n\nWhat each realm uses.";

describe("the frontmatter lint", () => {
    const currencyFindings = (root: string, options: Record<string, unknown> = {}) =>
        lintFrontmatter(buildLinkIndex(root, { skipDirectories: [] }), {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            ...options,
        }).findings.filter(
            (finding: any) =>
                finding.rule?.startsWith("currency.") || finding.rule?.startsWith("data-key."),
        );

    it("accepts the fields as authored in a tree", () => {
        const f = tree();
        try {
            expect(currencyFindings(f.root)).toEqual([]);
            expect(currencyFindings(f.root, { requirePolityCurrency: true })).toEqual([]);
        } finally {
            f.dispose();
        }
    });

    it("locates a missing currency at its authored address", () => {
        const f = tree();
        try {
            const file = f.file("valthari");
            const source = fs.readFileSync(file, "utf8").replace("lore-coin", "lore-missing");
            fs.writeFileSync(file, source);
            const [finding, ...rest] = currencyFindings(f.root);
            expect(rest).toEqual([]);
            expect(finding).toMatchObject({
                rule: "currency.reference-unknown",
                severity: "warning",
                file,
                line: lineOf(file, /lore-missing/),
                column: expect.any(Number),
            });
            expect(finding.message).toContain("lore-missing");
            expect(fs.readFileSync(file, "utf8")).toBe(source);
        } finally {
            f.dispose();
        }
    });

    it("locates an override of an undefined coin at its key", () => {
        const f = tree({ requireBroken: true });
        try {
            const [finding, ...rest] = currencyFindings(f.root);
            expect(rest).toEqual([]);
            expect(finding).toMatchObject({
                rule: "currency.par-coin-unknown",
                severity: "warning",
                file: f.file("valthari"),
                line: expect.any(Number),
            });
        } finally {
            f.dispose();
        }
    });

    it("refuses an undeclared key and a coin missing its required keys", () => {
        const f = tree({
            coins: [
                { name: "Solden", par: 160, symbol: "$", textMarker: "s", worth: "gold" },
                { name: "Ardin", glyph: "α", symbol: "α", textMarker: "a" },
            ],
        });
        try {
            expect(rules(currencyFindings(f.root)).sort()).toEqual([
                "data-key.required",
                "data-key.unknown",
                "data-key.unknown",
            ]);
        } finally {
            f.dispose();
        }
    });

    it("reports a par that is not a number once, as its shape", () => {
        const f = tree({
            coins: [
                { name: "Solden", par: "heavy", symbol: "$", textMarker: "s" },
                { name: "Ardin", par: 1, symbol: "α", textMarker: "a" },
                { name: "Bit", par: 0.125, symbol: "β", textMarker: "b" },
            ],
        });
        try {
            expect(rules(currencyFindings(f.root))).toEqual(["data-key.shape"]);
        } finally {
            f.dispose();
        }
    });

    it("reports a polity's own par that is not a number once, as its shape", () => {
        const f = tree({ ardinPar: "heavy" });
        try {
            const findings = currencyFindings(f.root);
            expect(rules(findings)).toEqual(["data-key.shape"]);
            expect(findings[0].file).toBe(f.file("valthari"));
        } finally {
            f.dispose();
        }
    });

    it("locates a code that is not two capital letters, and the field on a guild", () => {
        const f = tree({
            extra: [
                {
                    fm: {
                        type: "affiliation",
                        subType: "polity",
                        shortcode: "badcode",
                        name: { full: "Bad Code" },
                        data: { currency: [{ address: "coin", code: "Vilerian" }] },
                    },
                    body: "A polity.",
                },
                {
                    fm: {
                        type: "affiliation",
                        subType: "guild",
                        shortcode: "smiths",
                        name: { full: "The Smiths" },
                        data: { currency: [{ address: "coin" }] },
                    },
                    body: "A guild.",
                },
            ],
        });
        try {
            const findings = currencyFindings(f.root);
            expect(findings).toEqual([
                expect.objectContaining({
                    rule: "currency.code-letters",
                    file: f.file("badcode"),
                    line: lineOf(f.file("badcode"), /code: Vilerian/),
                }),
                expect.objectContaining({
                    rule: "currency.polity-only",
                    file: f.file("smiths"),
                    line: lineOf(f.file("smiths"), /^ {2}currency:/),
                }),
            ]);
        } finally {
            f.dispose();
        }
    });

    it("accepts a currency note whose coins have no written mark", () => {
        const f = tree({
            coins: [
                { name: "Ardin", par: 1 },
                { name: "Dau ta", par: 5 },
            ],
        });
        try {
            expect(currencyFindings(f.root)).toEqual([]);
        } finally {
            f.dispose();
        }
    });

    it("requires a polity's currency only under requirePolityCurrency", () => {
        const f = tree();
        try {
            const file = f.file("clans");
            fs.writeFileSync(
                file,
                fs.readFileSync(file, "utf8").replace(/data:\n(?: {2}.*\n)+/, ""),
            );
            expect(currencyFindings(f.root)).toEqual([]);
            expect(currencyFindings(f.root, { requirePolityCurrency: true })).toEqual([
                expect.objectContaining({ rule: "currency.polity-missing", file }),
            ]);
        } finally {
            f.dispose();
        }
    });
});

describe("the table of polity currencies", () => {
    it("groups the polities by currency, with overrides, codes, regions and the coinless", () => {
        const f = tree();
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const markdown = currencyTableMarkdown(records, { contentPackage: "sohl" });
            expect(markdown).toBe(
                [
                    "**[[sohl-note-lore-coin|]]**",
                    "",
                    "- Solden: \\$ (s), par 160 — The gold coin.",
                    "- Ardin: α (a), par 1",
                    "- Bit: β (b), par 0.125",
                    "",
                    "| Polity | Region | Code | Par | Comments |",
                    "| --- | --- | --- | --- | --- |",
                    "| [[sohl-note-affiliation-empire|]] | [[sohl-note-place-vale|]] | — | as listed | — |",
                    "| [[sohl-note-affiliation-valthari|]] | [[sohl-note-place-vale|]] | VL | Solden 160, Ardin **0.9**, Bit 0.125 | A lighter Ardin. |",
                    "",
                    "**No coin**",
                    "",
                    "| Polity | Region | In place of coin |",
                    "| --- | --- | --- |",
                    "| [[sohl-note-affiliation-clans|]] | — | kin credit |",
                ].join("\n"),
            );
        } finally {
            f.dispose();
        }
    });

    it("is given only to a note that declares its anchor, under that section", async () => {
        const f = tree({ gmBody: REQUEST });
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const fileOf = (record: any) => f.file(record.shortcode);
            const sections = derivedSections(records, {
                fileOf,
                config: { contentPackage: "sohl" },
            });
            expect(sections.get(f.file("money"))?.get("politycurrencies")).toContain(
                "| [[sohl-note-affiliation-valthari|]] |",
            );
            for (const shortcode of ["empire", "valthari", "clans", "coin"])
                expect(sections.get(f.file(shortcode))?.has("politycurrencies") ?? false).toBe(
                    false,
                );

            const prepared = await prepareTreeSqlTables(f.root, { records, skipDirectories: [] });
            const expanded = expandContentTables(REQUEST, {
                source: f.file("money"),
                sqlTables: prepared?.get(f.file("money")),
            });
            const lines = expanded.markdown.split("\n");
            expect(lines.filter((line) => line.startsWith("# "))).toEqual([
                "# Polity currencies {#politycurrencies}",
            ]);
            expect(lines.indexOf("What each realm uses.")).toBeLessThan(
                lines.indexOf("**No coin**"),
            );
            const html = createRenderer("web").render(expanded.markdown);
            expect(html.match(/<table>/g)).toHaveLength(2);
        } finally {
            f.dispose();
        }
    });

    it("is not given where no note asks for it", () => {
        const f = tree();
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const sections = derivedSections(records, {
                fileOf: (record: any) => f.file(record.shortcode),
                config: { contentPackage: "sohl" },
            });
            for (const lists of sections.values())
                expect(lists.has("politycurrencies")).toBe(false);
        } finally {
            f.dispose();
        }
    });

    it("is empty where no polity states a currency", () => {
        expect(
            currencyTableMarkdown([
                {
                    type: "affiliation",
                    subType: "polity",
                    shortcode: "realm",
                    address: {},
                    data: {},
                },
            ]),
        ).toBe("");
    });
});

describe("the table's audiences", () => {
    const polity = (shortcode: string, data: Record<string, unknown>, tags?: string[]) => ({
        fm: {
            type: "affiliation",
            subType: "polity",
            shortcode,
            name: { full: shortcode },
            ...(tags ? { tags } : {}),
            data,
        },
        body: "A polity.",
    });

    it("lists only selected denomination pars in the polity row", () => {
        const f = tree({
            extra: [
                polity("selective", {
                    currency: [{ address: "coin", denominations: ["Ardin"], par: { Ardin: 0.9 } }],
                }),
                polity("unknownselection", {
                    currency: [{ address: "coin", denominations: ["Crown"] }],
                }),
            ],
        });
        try {
            const markdown = currencyTableMarkdown(
                indexRecordsFor({ contentBase: f.root, skipDirectories: [] }),
                { contentPackage: "sohl" },
            );
            const row = markdown.split("\n").find((line) => line.includes("affiliation-selective"));
            expect(row).toContain("Ardin **0.9**");
            expect(row).not.toContain("Solden");
            expect(row).not.toContain("Bit");
            expect(row).not.toContain("as listed");
            const unknown = markdown
                .split("\n")
                .find((line) => line.includes("affiliation-unknownselection"));
            expect(unknown).toContain(" | — | — | — |");
            expect(unknown).not.toContain("as listed");
        } finally {
            f.dispose();
        }
    });

    it("sets a comment written over several lines in one cell", () => {
        const f = tree({
            extra: [
                polity("riverton", {
                    range: ["place-vale"],
                    currency: [
                        { address: "coin", comments: "Struck at the ford.\nTaken upriver." },
                    ],
                }),
            ],
        });
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const markdown = currencyTableMarkdown(records, { contentPackage: "sohl" });
            expect(markdown).toContain(
                "| [[sohl-note-affiliation-riverton|]] | [[sohl-note-place-vale|]] | — | as listed | Struck at the ford. Taken upriver. |",
            );
        } finally {
            f.dispose();
        }
    });

    it("reads a secret seat only for a Game Master's output", () => {
        const f = tree({
            extra: [
                polity("hidden", {
                    seat: { ref: "place-ford", secret: true },
                    currency: [{ address: "coin" }],
                }),
            ],
        });
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const row = (audience: "public" | "all") =>
                currencyTableMarkdown(records, { contentPackage: "sohl", audience })
                    .split("\n")
                    .find((line) => line.startsWith("| [[sohl-note-affiliation-hidden|]]"));
            expect(row("public")).toBe(
                "| [[sohl-note-affiliation-hidden|]] | — | — | as listed | — |",
            );
            expect(row("all")).toBe(
                "| [[sohl-note-affiliation-hidden|]] | [[sohl-note-place-vale|]] | — | as listed | — |",
            );
        } finally {
            f.dispose();
        }
    });

    it("places a polity whose seat is a row at that row's location", () => {
        const location = { settlement: "Keep", shortcode: "keep", location: "place-vale" };
        const f = tree({
            extra: [
                polity("rowseat", {
                    seat: "keep",
                    settlements: [location],
                    currency: [{ address: "coin" }],
                }),
                polity("secretrow", {
                    seat: "hold",
                    settlements: [
                        {
                            settlement: "Hold",
                            shortcode: "hold",
                            location: { ref: "place-vale", secret: true },
                        },
                    ],
                    currency: [{ address: "coin" }],
                }),
            ],
        });
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const row = (name: string, audience: "public" | "all") =>
                currencyTableMarkdown(records, { contentPackage: "sohl", audience })
                    .split("\n")
                    .find((line) => line.startsWith(`| [[sohl-note-affiliation-${name}|]]`));
            expect(row("rowseat", "public")).toContain("| [[sohl-note-place-vale|]] |");
            expect(row("secretrow", "public")).toContain("| — | — |");
            expect(row("secretrow", "all")).toContain("| [[sohl-note-place-vale|]] |");
        } finally {
            f.dispose();
        }
    });

    it("does not follow a secret seat row to its location in public output", () => {
        const f = tree({
            extra: [
                polity("veiled", {
                    seat: { ref: "keep", secret: true },
                    settlements: [
                        { settlement: "Keep", shortcode: "keep", location: "place-vale" },
                    ],
                    currency: [{ address: "coin" }],
                }),
            ],
        });
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const row = (audience: "public" | "all") =>
                currencyTableMarkdown(records, { contentPackage: "sohl", audience })
                    .split("\n")
                    .find((line) => line.startsWith("| [[sohl-note-affiliation-veiled|]]"));
            expect(row("public")).toContain("| — | — |");
            expect(row("all")).toContain("| [[sohl-note-place-vale|]] |");
        } finally {
            f.dispose();
        }
    });

    it("gives a public note no GM-tagged polity or currency note, and a GM note all of them", () => {
        const f = tree({
            gmBody: REQUEST,
            extra: [
                {
                    fm: {
                        type: "lore",
                        subType: "economy",
                        shortcode: "hoard",
                        name: { full: "Hoard Marks" },
                        tags: ["gm"],
                        data: {
                            currency: [{ name: "Mark", par: 10, symbol: "m", textMarker: "m" }],
                        },
                    },
                    body: "Secret coins.",
                },
                polity("shadow", { range: ["place-vale"], currency: [{ address: "coin" }] }, [
                    "gm",
                ]),
                polity("march", { range: ["place-vale"], currency: [{ address: "hoard" }] }),
                {
                    fm: {
                        type: "doc",
                        shortcode: "gmmoney",
                        name: { full: "Money for the GM" },
                        tags: ["gm"],
                    },
                    body: REQUEST,
                },
            ],
        });
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const fileOf = (record: any) => f.file(record.shortcode);
            const tables = (options: Record<string, unknown>) => {
                const sections = derivedSections(records, {
                    fileOf,
                    config: { contentPackage: "sohl" },
                    ...options,
                });
                return {
                    public: sections.get(f.file("money"))?.get("politycurrencies") ?? "",
                    gm: sections.get(f.file("gmmoney"))?.get("politycurrencies") ?? "",
                };
            };
            const secret = [
                "sohl-note-affiliation-shadow",
                "sohl-note-lore-hoard",
                "sohl-note-affiliation-march",
            ];

            const both = tables({ audience: "public", includeGm: true });
            expect(both.public).toContain("sohl-note-affiliation-valthari");
            for (const key of secret) expect(both.public).not.toContain(key);
            for (const key of secret) expect(both.gm).toContain(key);

            const gmOutput = tables({ audience: "all" });
            for (const key of secret) expect(gmOutput.public).toContain(key);

            const publicOutput = tables({ audience: "public" });
            for (const key of secret) expect(publicOutput.public).not.toContain(key);
        } finally {
            f.dispose();
        }
    });
});

describe("a currency note in a declared dependency", () => {
    /** One cached dependency index, as `package-build deps fetch` leaves it. */
    function cacheIndex(cache: string, records: unknown[]) {
        const dir = path.join(cache, "kethira@0.1.0");
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
            path.join(dir, metadataFileName("kethira")),
            records.map((record) => JSON.stringify(record)).join("\n") + "\n",
        );
        fs.writeFileSync(
            path.join(dir, ".complete"),
            JSON.stringify({ file: metadataFileName("kethira"), sha256: null }),
        );
    }

    const record = (type: string, shortcode: string, name: string, extra = {}) => ({
        package: "kethira",
        type,
        shortcode,
        name: { full: name },
        address: { slug: `${type}-${shortcode}`, canonical: `kethira-note-${type}-${shortcode}` },
        anchors: [],
        foundry: null,
        documentation: null,
        ...extra,
    });

    /** The dependency's index loaded as a build loads it, its pages served. */
    function dependency(records: unknown[]) {
        const cache = fs.mkdtempSync(path.join(os.tmpdir(), "currency-dependency-"));
        cacheIndex(cache, records);
        const config = {
            docEntryTypes: loadPackConfig().docEntryTypes,
            paths: { metadataCache: cache },
            contentPackage: "sohl",
            skipDirectories: [],
            packs: [],
            relationships: {
                requires: [{ id: "kethira", manifest: "https://example.invalid/m.json" }],
            },
        };
        return {
            foreign: loadForeignIndexes(config as never, ["sohl"], {
                kethira: "https://kethira.example/",
            }),
            dispose: () => fs.rmSync(cache, { recursive: true, force: true }),
        };
    }

    const DEPENDENCY = [
        record("lore", "dcoin", "Kethiran Currency", {
            subType: "economy",
            data: { currency: COINS },
        }),
        record("lore", "plain", "Plain Lore", { subType: "economy", data: {} }),
        record("place", "dvale", "The Far Vale", { subType: "region", data: {} }),
    ];

    const consumer = (address: string) =>
        writeTree([
            {
                fm: {
                    type: "affiliation",
                    subType: "polity",
                    shortcode: "border",
                    name: { full: "Border March" },
                    data: {
                        range: ["kethira-note-place-dvale"],
                        currency: [{ address, par: { Ardin: 0.8 } }],
                    },
                },
                body: "A march.",
            },
            {
                fm: { type: "doc", shortcode: "money", name: { full: "Money" } },
                body: REQUEST,
            },
        ]);

    const lint = (root: string, foreign: unknown) =>
        lintFrontmatter(buildLinkIndex(root, { skipDirectories: [], foreign } as never), {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
        }).findings.filter((finding: any) => finding.rule?.startsWith("currency."));

    it("carries the coins on the dependency's entry, and none where its record states none", () => {
        const d = dependency(DEPENDENCY);
        try {
            expect(d.foreign.index.get("kethira-note-lore-dcoin")?.currency).toEqual(
                currencyDigest({ type: "lore", data: { currency: COINS } }),
            );
            expect(d.foreign.index.get("kethira-note-lore-plain")?.currency).toBeUndefined();
        } finally {
            d.dispose();
        }
    });

    it("resolves the reference, and warns about a dependency note without coins", () => {
        const d = dependency(DEPENDENCY);
        const good = consumer("kethira-note-lore-dcoin");
        const bad = consumer("kethira-note-lore-plain");
        try {
            expect(lint(good.root, d.foreign)).toEqual([]);
            expect(rules(lint(bad.root, d.foreign))).toEqual(["currency.reference-unknown"]);
        } finally {
            d.dispose();
            good.dispose();
            bad.dispose();
        }
    });

    it("lists the polity under the dependency's currency note and region", () => {
        const d = dependency(DEPENDENCY);
        const f = consumer("kethira-note-lore-dcoin");
        try {
            const records = indexRecordsFor({ contentBase: f.root, skipDirectories: [] });
            const table = derivedSections(records, {
                fileOf: (one: any) => path.join(f.root, `${one.shortcode}.md`),
                foreignIndex: d.foreign.index,
                config: { contentPackage: "sohl" },
            })
                .get(f.file("money"))
                ?.get("politycurrencies");
            expect(table).toContain("**[[kethira-note-lore-dcoin|]]**");
            expect(table).toContain(
                "| [[sohl-note-affiliation-border|]] | [[kethira-note-place-dvale|]] | — | Solden 160, Ardin **0.8**, Bit 0.125 | — |",
            );
        } finally {
            d.dispose();
            f.dispose();
        }
    });

    it("shows the pars in the polity's infobox", () => {
        const d = dependency(DEPENDENCY);
        try {
            const index = {
                contentPackage: "sohl",
                types: new Set(["lore", "affiliation", "place"]),
                packages: new Set(["sohl", "kethira"]),
                foreign: d.foreign.index,
            };
            const box = noteInfobox(
                {
                    type: "affiliation",
                    subType: "polity",
                    data: {
                        currency: [{ address: "kethira-note-lore-dcoin", par: { Ardin: 0.8 } }],
                    },
                },
                { resolve: (ref: unknown, hint?: object) => resolveReference(index, ref, hint) },
            );
            expect(box.sections[0].rows).toEqual([
                {
                    label: "Currency",
                    kind: "link",
                    value: {
                        text: "Kethiran Currency",
                        address: {
                            package: "kethira",
                            system: "note",
                            type: "lore",
                            shortcode: "dcoin",
                        },
                    },
                },
                {
                    label: "Par",
                    kind: "list",
                    value: ["Solden $ 160", "Ardin α 0.8 (own)", "Bit β 0.125"],
                },
            ]);
        } finally {
            d.dispose();
        }
    });
});

describe("requirePolityCurrency in the configuration", () => {
    const minimal = () => ({
        rootDir: "/repo",
        contentPackage: "sohl",
        foundryPackage: "sohl",
        packageKind: "systems",
        stats: { lastModifiedBy: "sohlbuilder00000" },
        packs: [{ name: "items", type: "Item" }],
        compatibility: { minimum: "14.359", verified: "14.359" },
    });

    it("defaults to false and accepts true and false", () => {
        expect(defineConfig(minimal() as never).requirePolityCurrency).toBe(false);
        expect(
            defineConfig({ ...minimal(), requirePolityCurrency: true } as never)
                .requirePolityCurrency,
        ).toBe(true);
        expect(
            defineConfig({ ...minimal(), requirePolityCurrency: false } as never)
                .requirePolityCurrency,
        ).toBe(false);
    });

    it("refuses a value that is not a boolean", () => {
        for (const value of ["yes", 1, null])
            expect(() =>
                defineConfig({ ...minimal(), requirePolityCurrency: value } as never),
            ).toThrow(/requirePolityCurrency/);
    });
});

describe("the lint command", () => {
    const CLI = path.join(
        path.dirname(path.dirname(fileURLToPath(import.meta.url))),
        "bin",
        "package-build.mjs",
    );

    /** A tree holding one polity that states no currency. */
    function fixture(require: boolean) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "require-polity-currency-"));
        fs.mkdirSync(path.join(root, "assets", "content"), { recursive: true });
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "sohl", version: "1.0.0" }),
        );
        fs.writeFileSync(
            path.join(root, "package-build.config.yaml"),
            `contentPackage: sohl
packageKind: systems
compatibility:
    minimum: "14"
    verified: "14.367"
stats:
    lastModifiedBy: currencytestbuild0
systems:
    sohl:
        compatibility: { verified: "0.9.0" }
itemBuilders: [sohl]
packs:
    - { name: items, label: Items, type: Item, system: sohl, default: true }
${require ? "requirePolityCurrency: true\n" : ""}`,
        );
        fs.writeFileSync(
            path.join(root, "assets", "content", "Realm.md"),
            "---\nname:\n  full: Realm\nshortcode: realm\ntype: affiliation\nsubType: polity\n---\n\nA realm.\n",
        );
        return root;
    }

    const run = (root: string) => {
        const result = spawnSync(process.execPath, [CLI, "lint"], {
            cwd: root,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
            },
            encoding: "utf8",
        });
        return `${result.stdout ?? ""}${result.stderr ?? ""}`;
    };

    it.each([
        ["lore-missing", "Ardin", "currency.reference-unknown"],
        ["lore-coin", "Crown", "currency.par-coin-unknown"],
    ])(
        "writes the surrounding content when %s has an unresolved reference",
        (address, coin, rule) => {
            const root = fixture(false);
            const content = path.join(root, "assets", "content");
            const config = path.join(root, "package-build.config.yaml");
            try {
                fs.writeFileSync(
                    config,
                    fs
                        .readFileSync(config, "utf8")
                        .replace(
                            "{ name: items, label: Items, type: Item, system: sohl, default: true }",
                            "{ name: items, label: Items, type: Item, system: sohl, default: true, mayBeEmpty: true }\n    - { name: journals, label: Journals, type: JournalEntry }",
                        ),
                );
                fs.writeFileSync(
                    path.join(content, "Realm.md"),
                    `---
name: { full: Realm }
shortcode: realm
type: affiliation
subType: polity
data:
  id: realmxxxxxxxxxxx
  governance:
    ranks:
      - { level: 0, title: Excluded, description: Excluded }
      - { level: 1, title: Member, description: Member }
  currency:
    - address: ${address}
      par: { ${coin}: 2 }
---

The realm has a harbor.
`,
                );
                fs.writeFileSync(
                    path.join(content, "Coin.md"),
                    `---
name: { full: Coin }
shortcode: coin
type: lore
subType: economy
data:
  id: coinxxxxxxxxxxxx
  currency:
    - { name: Ardin, par: 1 }
---

The coin is silver.
`,
                );
                fs.writeFileSync(
                    path.join(content, "Home.md"),
                    "---\nname: { full: Home }\nshortcode: home\ntype: homepage\n---\n\nWelcome.\n",
                );
                const env = { ...process.env, PACKAGE_BUILD_CONFIG: config };
                const lint = spawnSync(process.execPath, [CLI, "lint"], {
                    cwd: root,
                    env,
                    encoding: "utf8",
                });
                const diagnostics = `${lint.stdout ?? ""}${lint.stderr ?? ""}`;
                const findings = diagnostics
                    .split("\n")
                    .filter((line) => line.includes(`[${rule}]`));
                expect(findings).toHaveLength(1);
                expect(findings[0]).toMatch(/Realm\.md:\d+:\d+: warning:/);
                expect(findings[0]).toContain(
                    rule === "currency.reference-unknown" ? address : coin,
                );

                const generate = pathToFileURL(
                    path.join(
                        path.dirname(path.dirname(fileURLToPath(import.meta.url))),
                        "engine",
                        "generate.mjs",
                    ),
                ).href;
                const script = `const { generatePacksJson } = await import(${JSON.stringify(generate)}); console.log("ERRORS=" + await generatePacksJson());`;
                const compiled = spawnSync(
                    process.execPath,
                    ["--input-type=module", "-e", script],
                    { cwd: root, env, encoding: "utf8" },
                );
                expect(compiled.status).toBe(0);
                expect(
                    compiled.stdout,
                    `${compiled.stdout ?? ""}${compiled.stderr ?? ""}`,
                ).toContain("ERRORS=0");
                const combined = spawnSync(
                    process.execPath,
                    [CLI, "content", "run", "lint", "compile"],
                    {
                        cwd: root,
                        env,
                        encoding: "utf8",
                    },
                );
                expect(combined.status, `${combined.stdout ?? ""}${combined.stderr ?? ""}`).toBe(0);
                const combinedFindings = `${combined.stdout ?? ""}${combined.stderr ?? ""}`
                    .split("\n")
                    .filter((line) => line.includes(`[${rule}]`));
                expect(combinedFindings).toHaveLength(1);
                expect(combinedFindings[0]).toMatch(/Realm\.md:\d+:\d+: warning:/);
                const output = path.join(root, "build", "packs-json", "journals");
                const documents = fs
                    .readdirSync(output)
                    .flatMap(
                        (file) =>
                            JSON.parse(fs.readFileSync(path.join(output, file), "utf8")).pages ??
                            [],
                    )
                    .map((page) => page.text?.content ?? "")
                    .join("\n");
                expect(documents).toContain("The realm has a harbor.");
                expect(documents).toContain("The coin is silver.");
                if (rule === "currency.reference-unknown") {
                    expect(documents).not.toContain(address);
                }
                if (rule === "currency.par-coin-unknown") {
                    expect(documents).toContain("Ardin");
                    expect(documents).not.toContain("Crown");
                }
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );

    it(
        "passes requirePolityCurrency from the configuration to the check",
        () => {
            const requiring = fixture(true);
            const permitting = fixture(false);
            try {
                expect(run(requiring)).toContain("currency.polity-missing");
                expect(run(permitting)).not.toContain("currency.polity-missing");
            } finally {
                fs.rmSync(requiring, { recursive: true, force: true });
                fs.rmSync(permitting, { recursive: true, force: true });
            }
        },
        subprocessTimeout(2),
    );
});
