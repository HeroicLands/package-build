/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Compile the closed encoding-note template into the engine's internal row program. */
import { STANDARD_ROWS, STANDARD_CONTROLS } from "./encoding-standard.mjs";
import { soundProgram } from "./encoding-sounds.mjs";
import { assertUniqueOutputs } from "./encoding-integrity.mjs";

const map = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const scalar = (value) =>
    typeof value === "string" &&
    !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
const base = (value) => value.normalize("NFD").replace(/\p{M}/gu, "");
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Each diaeresis vowel and the plain vowel whose mapping writes it. */
const DIAERESIS_VOWELS = Object.freeze(
    Object.fromEntries(
        [..."aeiouAEIOU"].map((plain) => [(plain + "\u0308").normalize("NFC"), plain]),
    ),
);
const codeName = /^[A-Za-z0-9_]+$/;
/**
 * Validate note data and resolve its code references without reading files.
 * @param {any} data - Encoding-note data, excluding ordinary document metadata.
 * @param {{codes?: Record<string,string>, name?: string, sounds?: any[]}} options - Selected font codes and document identity.
 * @param {(key:string,message:string)=>never} fault - Schema-error constructor supplied by the engine.
 */
export function templateProgram(data, options, fault) {
    const closed = (value, allowed, key) => {
        if (!map(value)) fault(key, `${key || "Encoding data"} must be an object`);
        for (const name of Object.keys(value))
            if (!allowed.includes(name))
                fault(key ? `${key}.${name}` : name, `Unknown encoding key ${name}`);
    };
    const exact = (value, expected, key) => {
        if (value !== expected) fault(key, `${key} must be ${JSON.stringify(expected)}`);
    };
    const fixed = (value, fields, key) => {
        closed(value, Object.keys(fields), key);
        for (const [name, expected] of Object.entries(fields))
            exact(value[name], expected, `${key}.${name}`);
    };
    closed(data, ["language", "font", "accepts", "vowels", "mappings", "rules"], "");
    closed(options, ["codes", "name", "sounds"], "options");
    for (const key of ["language", "font"])
        if (typeof data[key] !== "string" || !slug.test(data[key]))
            fault(key, `${key} must be a lowercase slug`);
    if (options.name !== undefined && (!scalar(options.name) || !options.name))
        fault("options.name", "name must be a nonempty document identity");
    if (!map(options.codes)) fault("options.codes", "Supply the selected font's glyph code table");
    for (const [name, target] of Object.entries(options.codes)) {
        if (!codeName.test(name))
            fault(`options.codes.${name}`, "A glyph code must be a short named code");
        if (!scalar(target) || !target)
            fault(
                `options.codes.${name}`,
                "A glyph code must resolve to nonempty Unicode scalar text",
            );
    }
    const resolve = (value, key, allowEmpty = false) => {
        const sequence = typeof value === "string" ? [value] : value;
        if (!Array.isArray(sequence) || (!sequence.length && !allowEmpty))
            fault(
                key,
                "A mapping is a glyph code or a code sequence; an empty sequence requires roundTrip: none",
            );
        return sequence
            .map((name) => {
                if (
                    typeof name !== "string" ||
                    !codeName.test(name) ||
                    !Object.hasOwn(options.codes, name)
                )
                    fault(key, `Unknown glyph code ${String(name)}`);
                return options.codes[name];
            })
            .join("");
    };
    closed(
        data.rules,
        [
            "normalization",
            "matching",
            "roundTrip",
            "word-separators",
            "word-spaces",
            "case",
            "stress",
            "vowel-groups",
            "diaeresis",
            "grave-accent",
            "contextual-mappings",
            "y",
            "verse-marks",
            "numerals",
            "punctuation",
        ],
        "rules",
    );
    const rules = data.rules;
    exact(rules.normalization, "NFC", "rules.normalization");
    exact(rules.matching, "longest-first", "rules.matching");
    if (rules.roundTrip !== undefined && !["exact", "none"].includes(rules.roundTrip))
        fault("rules.roundTrip", "roundTrip is exact or none");
    closed(data.mappings, Object.keys(map(data.mappings) ? data.mappings : {}), "mappings");
    if (rules["word-spaces"] !== undefined && !["space", "none"].includes(rules["word-spaces"]))
        fault("rules.word-spaces", "word-spaces is space or none");
    const none = rules.roundTrip === "none";
    const unspaced = rules["word-spaces"] === "none";
    if (unspaced && rules["word-separators"] !== undefined)
        fault(
            "rules.word-separators",
            "An encoding with word-spaces: none writes no word spaces, so it states no word-separators",
        );
    for (const key of ["numerals", "punctuation"])
        if (rules[key] !== undefined && (none || options.sounds === undefined))
            fault(
                `rules.${key}`,
                `Only an exact sound encoding declares rules.${key}; other encodings map any source text`,
            );
    if (!none && options.sounds !== undefined) {
        const sound = soundProgram(data, options, fault);
        sound.capitals = new Map(
            Object.entries(data.mappings).map(([from, value]) => [
                from,
                options.codes[Array.isArray(value) ? value[0] : value],
            ]),
        );
        // A font that publishes the capital marker as a code of its own keeps that meaning.
        sound.capital =
            Object.values(options.codes).includes(STANDARD_CONTROLS.capital) ?
                undefined
            :   STANDARD_CONTROLS.capital;
        const rows = [...STANDARD_ROWS, ...sound.rows];
        return {
            definition: {
                name: "encoding-note",
                fonts: [data.font],
                accepts: [
                    ...new Set([
                        ...Object.keys(data.mappings).join(""),
                        ..."áéíóúÁÉÍÓÚäëïöüÄËÏÖÜàìòùÀÌÒÙǎǐǔâîûǍǏǓÂÎÛ’-'",
                        ...STANDARD_ROWS.flatMap((row) => [
                            ...(Array.isArray(row) ? row[0] : row.from),
                        ]),
                    ]),
                ],
                separator: " ",
                roundTrip: "exact",
                rows,
                codes: Object.entries(options.codes),
                controls: STANDARD_CONTROLS,
            },
            rowKeys: rows.map((row) => `mappings.${Array.isArray(row) ? row[0] : row.from}`),
            metadata: {
                name: options.name ?? `${data.language}-${data.font}`,
                language: data.language,
                font: data.font,
                sound,
                template: { normalization: "NFC", vowelGroups: [], maxVowelGroup: 0 },
            },
        };
    }

    if (rules.case !== undefined)
        fixed(
            rules.case,
            {
                "single-letter": "preserve",
                "consonant-group": "lowercase-or-initial-uppercase",
                "other-group-cases": "forbidden",
            },
            "rules.case",
        );
    for (const key of ["diaeresis", "grave-accent"])
        if (rules[key] !== undefined) {
            closed(rules[key], ["allowed"], `rules.${key}`);
            if (typeof rules[key].allowed !== "boolean")
                fault(`rules.${key}.allowed`, "allowed must be true or false");
        }
    const vowels = data.vowels ?? "";
    if (!scalar(vowels)) fault("vowels", "vowels must be a Unicode scalar string");
    const vowelSet = new Set([...vowels].map(base));
    if (rules.y !== undefined) {
        fixed(rules.y, { kind: "consonant", sound: "y in yes", "vowel-reading": false }, "rules.y");
        if (/[yY]/u.test(vowels)) fault("rules.y", "Consonant y cannot be declared a vowel");
    }
    let vowelGroups = [];
    if (rules["vowel-groups"] !== undefined) {
        const block = rules["vowel-groups"];
        closed(
            block,
            ["reading", "allow-splitting", "unrecognized-adjacent-vowels", "groups"],
            "rules.vowel-groups",
        );
        exact(block.reading, "established", "rules.vowel-groups.reading");
        exact(block["allow-splitting"], false, "rules.vowel-groups.allow-splitting");
        exact(
            block["unrecognized-adjacent-vowels"],
            "separate",
            "rules.vowel-groups.unrecognized-adjacent-vowels",
        );
        if (!Array.isArray(block.groups))
            fault("rules.vowel-groups.groups", "List established vowel groups explicitly");
        const seen = new Set();
        vowelGroups = block.groups
            .map((group, i) => {
                const key = `rules.vowel-groups.groups.${i}`;
                if (
                    !scalar(group) ||
                    [...group].length < 2 ||
                    group !== group.toLowerCase() ||
                    base(group) !== group ||
                    [...group].some((c) => !vowelSet.has(c)) ||
                    seen.has(group)
                )
                    fault(
                        key,
                        "A vowel group is a unique lowercase sequence of declared unaccented vowels",
                    );
                seen.add(group);
                return group;
            })
            .sort((a, b) => [...b].length - [...a].length);
    }
    let stress;
    if (rules.stress !== undefined) {
        const block = rules.stress;
        closed(
            block,
            [
                "modifier",
                "position",
                "printing",
                "effect",
                "changes-sound",
                "changes-length",
                "vowel-group-position",
            ],
            "rules.stress",
        );
        for (const [name, value] of Object.entries({
            position: "after-stressed-vowel",
            printing: false,
            effect: "stress-only",
            "changes-sound": false,
            "changes-length": false,
            "vowel-group-position": "first-vowel",
        }))
            exact(block[name], value, `rules.stress.${name}`);
        stress = resolve(block.modifier, "rules.stress.modifier");
        if (stress !== "\u{E0114}")
            fault("rules.stress.modifier", "Stress is the nonprinting U+E0114 modifier");
        if (!vowels) fault("vowels", "Stress rules require declared vowels");
    }
    const validateSource = (from, key) => {
        if (!scalar(from) || !from || from !== from.normalize("NFC"))
            fault(key, "Mapping sources must be nonempty NFC Unicode scalar text");
        if (/[\p{White_Space}⟦⟧]/u.test(from))
            fault(key, "Whitespace and literal markers belong to the shared standard");
        const decomposed = from.normalize("NFD");
        if (rules.diaeresis?.allowed === false && decomposed.includes("\u0308"))
            fault(key, "Diaeresis is forbidden");
        if (rules["grave-accent"]?.allowed === false && decomposed.includes("\u0300"))
            fault(key, "Grave accents are forbidden");
    };
    const validateOutput = (from, to, key) => {
        if (/[\u{E010D}-\u{E010F}\u{E0112}\u{E0113}\u{E0115}]/u.test(to))
            fault(key, "Structural controls cannot be mapping outputs");
        if (from.normalize("NFD").includes("\u0301") && stress) {
            const plain = from.normalize("NFD").replaceAll("\u0301", "").normalize("NFC");
            const decomposed = from.normalize("NFD");
            const shortStress = /^[aiouAIOU]\u0300\u0301$/u.test(decomposed);
            const vowel = base(from);
            const graveOutput =
                shortStress && Object.hasOwn(data.mappings, plain) ?
                    resolve(data.mappings[plain], key)
                :   undefined;
            const validShortStress =
                shortStress &&
                [...from].length === 2 &&
                Object.hasOwn(data.mappings, vowel) &&
                options.codes.SHORT === "\u{E0116}" &&
                graveOutput === resolve(data.mappings[vowel], key) + options.codes.SHORT;
            if (
                ([...from].length !== 1 && !validShortStress) ||
                !vowelSet.has(vowel) ||
                !Object.hasOwn(data.mappings, plain) ||
                to !== resolve(data.mappings[plain], key) + stress
            )
                fault(
                    key,
                    decomposed.includes("\u0300") ?
                        "A stressed grave vowel must emit its plain vowel, SHORT, then the stress modifier; declare the vowel and both mappings, with SHORT at U+E0116"
                    :   "An acute vowel must emit its unchanged vowel followed by the stress modifier",
                );
        } else if (stress && to.includes(stress))
            fault(key, "The stress modifier belongs only after an acute vowel");
    };
    const mappings = [];
    for (const [from, output] of Object.entries(data.mappings)) {
        const key = `mappings.${from}`;
        validateSource(from, key);
        const to = resolve(output, key, none);
        validateOutput(from, to, key);
        mappings.push([from, to]);
    }
    let verseMarks;
    if (rules["verse-marks"] !== undefined) {
        if (data.language === "zxx")
            fault(
                "rules.verse-marks",
                "A zxx encoding writes literal codage; it states no verse marks",
            );
        closed(rules["verse-marks"], ["stanza", "canto"], "rules.verse-marks");
        if (!Object.keys(rules["verse-marks"]).length)
            fault(
                "rules.verse-marks",
                "Verse marks name a stanza glyph code, a canto glyph code or both",
            );
        verseMarks = {};
        for (const [kind, code] of Object.entries(rules["verse-marks"])) {
            const key = `rules.verse-marks.${kind}`;
            if (typeof code !== "string") fault(key, "A verse mark is one glyph code");
            const glyph = resolve(code, key);
            if (
                /[\p{Cc}\p{Cf}\p{M}\p{White_Space}\p{Default_Ignorable_Code_Point}\u{E0100}-\u{E01EF}]/u.test(
                    glyph,
                )
            )
                fault(
                    key,
                    "A verse mark is a visible glyph, not whitespace, a combining mark, an ignorable character or a structural control",
                );
            verseMarks[kind] = glyph;
        }
    }
    const separators = [];
    if (rules["word-separators"] !== undefined) {
        if (!Array.isArray(rules["word-separators"]))
            fault("rules.word-separators", "word-separators must be a list");
        const seen = new Set();
        for (const [i, from] of rules["word-separators"].entries()) {
            const key = `rules.word-separators.${i}`;
            validateSource(from, key);
            if (
                [...from].some(
                    (char) =>
                        "^/{}".includes(char) || /[\p{Cc}\p{Cf}\u{E0100}-\u{E01EF}]/u.test(char),
                ) ||
                STANDARD_ROWS.some((row) => (Array.isArray(row) ? row[0] : row.from) === from)
            )
                fault(
                    key,
                    "Word separators cannot replace shared punctuation or contain structural controls",
                );
            if (seen.has(from)) fault(key, "A word separator is stated twice");
            if (Object.hasOwn(data.mappings, from))
                fault(key, "A word separator cannot also have an ordinary mapping");
            seen.add(from);
            separators.push({ from, to: STANDARD_CONTROLS.wordSeparator });
        }
    }
    const contextual = [];
    if (rules["contextual-mappings"] !== undefined) {
        if (!Array.isArray(rules["contextual-mappings"]))
            fault("rules.contextual-mappings", "Contextual mappings must be a list");
        const seen = new Set();
        for (const [i, row] of rules["contextual-mappings"].entries()) {
            const key = `rules.contextual-mappings.${i}`;
            closed(row, ["match", "after", "before", "at", "emit"], key);
            if (!scalar(row.match) || !row.match || row.match !== row.match.normalize("NFC"))
                fault(`${key}.match`, "A contextual match must be nonempty NFC text");
            if (row.after === undefined && row.before === undefined && row.at === undefined)
                fault(key, "A contextual mapping requires after, before or at");
            if (row.after !== undefined) {
                if (
                    !["vowel", "consonant"].includes(row.after) &&
                    (typeof row.after !== "string" ||
                        !/^\p{L}$/u.test(row.after) ||
                        row.after !== row.after.normalize("NFC"))
                )
                    fault(`${key}.after`, "after is one NFC Unicode letter, vowel or consonant");
                if (["vowel", "consonant"].includes(row.after) && !vowels)
                    fault(
                        `${key}.after`,
                        "After-vowel or after-consonant mappings require declared vowels",
                    );
            }
            if (row.before !== undefined && !["vowel", "consonant"].includes(row.before))
                fault(`${key}.before`, "before is vowel or consonant");
            if (row.at !== undefined && !["start", "end", "line-start"].includes(row.at))
                fault(`${key}.at`, "at is start, end or line-start");
            if (row.before && !vowels)
                fault(
                    `${key}.before`,
                    "Before-vowel or before-consonant mappings require declared vowels",
                );
            const condition = JSON.stringify([
                row.match,
                row.after ?? null,
                row.before ?? null,
                row.at ?? null,
            ]);
            if (seen.has(condition))
                fault(
                    `${key}.match`,
                    "A contextual mapping repeats the same source and conditions",
                );
            validateSource(row.match, `${key}.match`);
            const to = resolve(row.emit, `${key}.emit`, none);
            validateOutput(row.match, to, `${key}.emit`);
            seen.add(condition);
            contextual.push({
                from: row.match,
                to,
                ...(row.after !== undefined ? { after: row.after } : {}),
                ...(row.before !== undefined ? { before: row.before } : {}),
                ...(row.at !== undefined ? { at: row.at } : {}),
            });
        }
    }
    if (rules.case)
        for (const [from] of [...mappings, ...contextual.map((r) => [r.from])]) {
            if ([...from].length < 2 || !/^\p{L}+$/u.test(from)) continue;
            const lower = from.toLowerCase(),
                initial = [...lower][0].toUpperCase() + [...lower].slice(1).join("");
            if (from !== lower && from !== initial)
                fault(`mappings.${from}`, "A group must be lowercase or initial uppercase");
        }
    const overridden = new Set(mappings.map(([from]) => from));
    const rows = [
        ...STANDARD_ROWS.filter((row) => !overridden.has(Array.isArray(row) ? row[0] : row.from)),
        ...contextual,
        ...mappings,
        ...separators,
    ];
    const sourceKey = (row) => {
        if (Array.isArray(row)) return `mappings.${row[0]}`;
        const separator = separators.indexOf(row);
        if (separator >= 0) return `rules.word-separators.${separator}`;
        const context = contextual.indexOf(row);
        return context < 0 ? "rules" : `rules.contextual-mappings.${context}`;
    };
    if (!none)
        assertUniqueOutputs(
            [
                ...rows.map((row) =>
                    Array.isArray(row) ?
                        { from: row[0], to: row[1], key: sourceKey(row) }
                    :   { ...row, key: sourceKey(row) },
                ),
                ...(unspaced ? [] : [{ from: " ", to: " ", key: "rules" }]),
            ],
            fault,
        );
    const accepts = data.accepts ?? [
        ...new Set([
            ...Object.keys(data.mappings).join(""),
            ...contextual.map((r) => r.from).join(""),
            ...separators.map((row) => row.from).join(""),
        ]),
    ];
    if (!Array.isArray(accepts)) fault("accepts", "accepts must be a list of characters or ranges");
    // A diaeresis vowel no source names is written with its plain vowel's rows,
    // and decoding restores it by rule.
    const named = [...mappings.map(([from]) => from), ...contextual.map((r) => r.from)];
    const derived =
        rules.diaeresis?.allowed === true ?
            Object.fromEntries(
                Object.entries(DIAERESIS_VOWELS).filter(
                    ([letter, plain]) =>
                        named.includes(plain) &&
                        !named.some((from) => from.includes(letter)) &&
                        !separators.some((row) => row.from.includes(letter)),
                ),
            )
        :   undefined;
    return {
        definition: {
            name: "encoding-note",
            fonts: [data.font],
            accepts: [
                ...accepts,
                ...Object.keys(derived ?? {}),
                ...STANDARD_ROWS.flatMap((r) => [...(Array.isArray(r) ? r[0] : r.from)]),
            ],
            separator: unspaced ? "" : " ",
            roundTrip: none ? "none" : "exact",
            vowels,
            rows,
            codes: Object.entries(options.codes),
            controls: STANDARD_CONTROLS,
            ...(verseMarks ? { verseMarks } : {}),
            ...(rules.case ? { groupCase: "initial" } : {}),
        },
        rowKeys: rows.map(sourceKey),
        metadata: {
            name: options.name ?? `${data.language}-${data.font}`,
            language: data.language,
            font: data.font,
            template: Object.freeze({
                normalization: "NFC",
                vowelGroups: Object.freeze(vowelGroups),
                maxVowelGroup: Math.max(0, ...vowelGroups.map((group) => [...group].length)),
                stress,
                diaeresis: rules.diaeresis?.allowed === false,
                apart:
                    derived ?
                        Object.freeze({
                            letters: Object.freeze(derived),
                            groups: Object.freeze(vowelGroups),
                        })
                    :   undefined,
                grave: rules["grave-accent"]?.allowed === false,
            }),
        },
    };
}
