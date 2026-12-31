/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Frontmatter shapes for executable encoding documents. */
const text = (name, describe, required = false) => ({
    name,
    kind: "string",
    shape: "a string",
    describe,
    required,
});
const fixed = (name, value) => ({
    ...text(name, `Required value: ${JSON.stringify(value)}.`, true),
    kind: typeof value === "boolean" ? "boolean" : "string",
    shape: JSON.stringify(value),
    ...(typeof value === "string" ? { allowed: [value] } : {}),
});
const block = (name, describe, fields) => ({ name, kind: "map", shape: "a map", describe, fields });
const sequence = {
    kind: "string-or-list",
    shape: "one glyph code for a sound; a code sequence for a logograph",
    entries: {
        kind: "string",
        shape: "a glyph code",
        describe: "A code published by the selected font.",
    },
};
/** Closed nested keys, also documented by the generated note reference. */
export const ENCODING_RULE_FIELDS = Object.freeze([
    fixed("normalization", "NFC"),
    fixed("matching", "longest-first"),
    {
        ...text(
            "roundTrip",
            "Exact sound conversion by default, requiring the configured language note’s guide-subset data.sounds.letters. Logographic none declares no round-trip promise and returns every registered reading.",
        ),
        allowed: ["exact", "none"],
    },
    {
        name: "word-separators",
        kind: "list",
        shape: "a list of nonempty NFC source sequences",
        entries: {
            kind: "string",
            shape: "a word separator",
            describe: "A source sequence that writes the shared word space.",
        },
        describe:
            "Source word dividers written as shared spaces, after contextual alternatives; cannot also be ordinary mappings or replace shared punctuation.",
    },
    {
        ...text(
            "word-spaces",
            "Whether a run of Roman whitespace writes one space between words, the default space, or nothing, none, for a script whose signs sit side by side. With none, decoding puts a space after each word and around marks as in a spaced script, and the encoding states no word-separators. A sound encoding follows the shared guide and does not state it.",
        ),
        allowed: ["space", "none"],
    },
    {
        name: "numerals",
        kind: "list",
        shape: "a list of single numeral characters",
        entries: {
            kind: "string",
            shape: "a numeral character",
            describe: "One character the encoding maps as a numeral beyond 0 to 9.",
        },
        describe:
            "An exact sound encoding's numeral characters beyond 0 to 9, such as @ for ten in a script that counts in sixteens; each is mapped to one glyph. A numeral is no letter, mark, digit, space, hyphen, apostrophe or literal marker, and begins no standard punctuation except ^, which keeps its line-start reading. # before digits in a name span stays ordinal notation.",
    },
    {
        name: "punctuation",
        kind: "list",
        shape: "a list of single punctuation characters",
        entries: {
            kind: "string",
            shape: "a punctuation character",
            describe: "One character the encoding maps as punctuation beyond the shared standard.",
        },
        describe:
            "An exact sound encoding's punctuation beyond the shared standard, such as a middle dot that ends a verse unit; each is mapped to one glyph. A punctuation mark is no letter, mark, digit, space, hyphen, apostrophe or literal marker, is not also a numeral, and begins no standard punctuation except ^, which keeps its line-start reading. # before digits in a name span stays ordinal notation.",
    },
    block("case", "Case handling for letters and consonant groups.", [
        fixed("single-letter", "preserve"),
        fixed("consonant-group", "lowercase-or-initial-uppercase"),
        fixed("other-group-cases", "forbidden"),
    ]),
    block("stress", "The font's nonprinting stress modifier after an acute vowel.", [
        text("modifier", "The font code for U+E0114.", true),
        fixed("position", "after-stressed-vowel"),
        fixed("printing", false),
        fixed("effect", "stress-only"),
        fixed("changes-sound", false),
        fixed("changes-length", false),
        fixed("vowel-group-position", "first-vowel"),
    ]),
    block("vowel-groups", "Explicit recognized vowel groups and their acute placement.", [
        fixed("reading", "established"),
        fixed("allow-splitting", false),
        fixed("unrecognized-adjacent-vowels", "separate"),
        {
            name: "groups",
            kind: "list",
            shape: "a list of vowel groups",
            required: true,
            entries: {
                kind: "string",
                shape: "a lowercase vowel sequence",
                describe: "One recognized sequence of declared unaccented vowels.",
            },
            describe: "The complete authored group inventory.",
        },
    ]),
    block("diaeresis", "Whether diaeresis vowels are allowed, and how they are written.", [
        {
            name: "allowed",
            kind: "boolean",
            shape: "true or false",
            required: true,
            describe:
                "For logographic glyph matching, false forbids diaeresis and true permits derived plain-vowel mappings. Sound encodings follow the shared guide and omit this block.",
        },
    ]),
    block("grave-accent", "Whether grave-accent mappings are allowed.", [
        {
            name: "allowed",
            kind: "boolean",
            shape: "true or false",
            required: true,
            describe:
                "False forbids the accent; true permits explicitly mapped and accepted characters.",
        },
    ]),
    {
        name: "contextual-mappings",
        kind: "list",
        shape: "a list of conditional mappings",
        describe:
            "Alternatives conditioned on the preceding letter, following letter or source position, applied before unconditional mappings.",
        entries: {
            kind: "map",
            shape: "a contextual mapping",
            fields: [
                text("match", "The source sequence.", true),
                {
                    ...text(
                        "after",
                        "Match after one exact NFC Unicode letter, a declared vowel or another letter.",
                    ),
                    shape: "one NFC Unicode letter, vowel or consonant",
                },
                {
                    ...text("before", "Match before a declared vowel or another letter."),
                    allowed: ["vowel", "consonant"],
                },
                {
                    ...text("at", "Match at word start, word end or line start."),
                    allowed: ["start", "end", "line-start"],
                },
                {
                    name: "emit",
                    ...sequence,
                    required: true,
                    describe: "The font codes written by this alternative.",
                },
            ],
        },
    },
    block("y", "The consonant reading of y.", [
        fixed("kind", "consonant"),
        fixed("sound", "y in yes"),
        fixed("vowel-reading", false),
    ]),
    block(
        "verse-marks",
        "Visible glyphs a logographic or glyph-selection encoding writes at verse stanza and canto ends, each before its structural control. At least one is stated; sound encodings and zxx do not state the block.",
        [
            {
                ...text(
                    "stanza",
                    "The font code written before the stanza control U+E010D at a verse stanza end. A stanza end beside a canto end, or after another stanza end with no text between, writes the bare control.",
                ),
                shape: "a glyph code",
            },
            {
                ...text(
                    "canto",
                    "The font code written before the canto control U+E010E at a verse canto end, which draws only this glyph. A canto end after another canto end, with only whitespace between, writes the bare control U+E010E and no glyph. A prose `***` line writes the bare control.",
                ),
                shape: "a glyph code",
            },
        ],
    ),
]);
/** The additional data keys a document may use to define its encoding. */
export const ENCODING_NOTE_FIELDS = Object.freeze([
    {
        ...text("language", "The configured language alias an encoding document writes."),
        shape: "a configured language alias",
    },
    {
        name: "script",
        kind: "address",
        shape: "a script shortcode or skill Address",
        ref: "skill",
        accepts: ["skill"],
        describe: "The sound or logographic script written by this encoding.",
    },
    {
        ...text("font", "The encoding's installed font, which supplies its visible glyph codes."),
        shape: "an installed font slug",
    },
    {
        name: "accepts",
        kind: "list",
        shape: "a list of characters or ranges",
        entries: {
            kind: "string",
            shape: "characters or a range",
            describe: "Accepted Roman characters or a range.",
        },
        describe:
            "Logographic source characters and additions to standard punctuation. Sound encodings derive accepted spellings from the guide and language inventory.",
    },
    text(
        "vowels",
        "Vowel characters used for logographic glyph-selection conditions. Sound encodings derive vowel classes from the guide and omit this key.",
    ),
    {
        name: "mappings",
        kind: "map",
        shape: "Roman strings to glyph codes",
        values: {
            ...sequence,
            describe: "The font code or sequence written for this Roman string.",
        },
        describe:
            "For a sound encoding, one guide spelling per allowed sound mapped to its chosen visible or shared invisible glyph code; optional capital forms, digits, the numerals listed under rules.numerals and the punctuation listed under rules.punctuation are accepted. For logographs and template glyph selection, source words mapped to font codes. An NFC grave vowel (à, ì, ò or ù, including capitals) plus combining acute requires declared stress rules, allowed grave accents, a declared plain vowel and its mapping, and a grave mapping to that plain output plus SHORT (U+E0116). Its output is the grave mapping followed by the stress modifier (U+E0114); accepts includes the grave vowel and combining acute. Other acute-vowel sources are single code points.",
    },
    {
        name: "rules",
        kind: "map",
        shape: "the closed encoding rules vocabulary",
        fields: ENCODING_RULE_FIELDS,
        describe:
            "Sound encodings use normalization, matching, roundTrip, numerals and punctuation only. Additional glyph-selection rules belong to logographic encodings.",
    },
]);
