/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A verse div declares its metre, and the build counts its beats.** The
 * shared guide supplies pronunciation, a `doc` note declares the metre, and
 * a div with `scan=` and `lang=` is warned at each line that cannot scan.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { collectContentIndex } from "../engine/content-index.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import {
    buildWikilinkIndex,
    resolveReference,
    packLinkView,
    resolveWikilinks,
} from "../engine/wikilinks.mjs";
import { previewIndex } from "../engine/preview-index.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

import { scanVerse } from "../engine/content-verse.mjs";
import { runContext, scanRuns } from "../engine/content-scripts.mjs";
import { lineBeats, metreBooksFromRecords, metresFromRecords } from "../engine/verse-metre.mjs";

const language = (extra: object = {}) => ({
    type: "skill",
    subType: "language",
    shortcode: "vylarilng",
    name: { full: "Vylari" },
    address: { canonical: "demo-note-skill-vylarilng" },
    data: {
        roman: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZáéíóú.,-",
        words: [
            { form: "zar", class: "n", gloss: "an oath" },
            { form: "lon", class: "v", gloss: "to go" },
            { form: "mal", class: "adj", gloss: "bad" },
            { form: "tri", class: "num", gloss: "three" },
            { form: "ul", class: "part", gloss: "and" },
            { form: "pra", class: "part", gloss: "before" },
            { form: "ir", class: "conj", gloss: "or" },
            { form: "ol", class: "n", gloss: "a hand" },
            { form: "ol", class: "part", gloss: "of" },
            { form: "inwe", class: "part", gloss: "and then" },
            { form: "virwe", class: "pron", gloss: "with them" },
            { form: "howra", class: "n", gloss: "a measure" },
            { form: "howra", class: "part", gloss: "until" },
            { form: "inwevirwe", class: "part", gloss: "even then" },
            { form: "zaros", class: "n", gloss: "an oath-giver" },
            { form: "alatha", class: "n", gloss: "a hill" },
            { form: "malkothoi", class: "n", gloss: "stones" },
            { form: "ulthalonar", class: "n", gloss: "a long road" },
        ],
        ...extra,
    },
});

const metres = {
    type: "doc",
    subType: "reference",
    shortcode: "metres",
    address: { canonical: "demo-note-doc-metres" },
    data: {
        metres: [
            { name: "hexameter", beats: 6, kind: "accentual" },
            { name: "trimeter", beats: 3, kind: "accentual" },
        ],
    },
};

const config = {
    contentPackage: "demo",
    languages: {
        vyl: { tag: "art-x-vyl", note: "skill-vylarilng" },
        bare: { tag: "art-x-bare", note: "skill-barelng" },
    },
};

const bare = {
    ...language(),
    shortcode: "barelng",
    address: { canonical: "demo-note-skill-barelng" },
};

const ctx = runContext(config, [language(), bare, metres]);

const fence = (attrs: string, ...lines: string[]) =>
    ["::: {.verse " + attrs + "}", ...lines, ":::"].join("\n");

/** Every warning of a source, as `line:column: message`. */
const warnings = (source: string) =>
    scanRuns(source, ctx).warnings.map(
        (w: { line: number; column: number; message: string }) =>
            `${w.line}:${w.column}: ${w.message}`,
    );

const errors = (source: string) =>
    scanRuns(source, ctx).errors.map(
        (w: { line: number; column: number; message: string }) =>
            `${w.line}:${w.column}: ${w.message}`,
    );

const book = () => metreBooksFromRecords([language()], config).get("vyl");

describe("a metre's declaration", () => {
    it("is read from the metres of a doc note, by name", () => {
        expect([...metresFromRecords([metres]).keys()]).toEqual(["hexameter", "trimeter"]);
        expect(metresFromRecords([metres]).get("hexameter")).toEqual({
            name: "hexameter",
            beats: 6,
            kind: "accentual",
        });
    });
});

describe("the beats of a line", () => {
    const beats = (line: string) => {
        const { min, max } = lineBeats(line, book());
        return [min, max];
    };

    it("gives a content word of two or more syllables one beat", () => {
        expect(beats("zaros")).toEqual([1, 1]);
        expect(beats("alatha")).toEqual([1, 1]);
    });

    it("allows multi-syllable function words to go unstressed", () => {
        expect(beats("zaros zaros zaros zaros inwe virwe")).toEqual([4, 6]);
        expect(beats("inwevirwe")).toEqual([0, 2]);
    });

    it("keeps a beat for multi-syllable words with any content class or no entry", () => {
        expect(beats("howra")).toEqual([1, 1]);
        expect(beats("quzar")).toEqual([1, 1]);
    });

    it("gives a one-syllable noun, verb, adjective or numeral a beat", () => {
        expect(beats("zar")).toEqual([1, 1]);
        expect(beats("lon")).toEqual([1, 1]);
        expect(beats("mal")).toEqual([1, 1]);
        expect(beats("tri")).toEqual([1, 1]);
    });

    it("gives a one-syllable particle, preposition or conjunction none", () => {
        expect(beats("ul")).toEqual([0, 0]);
        expect(beats("pra")).toEqual([0, 0]);
        expect(beats("ir")).toEqual([0, 0]);
    });

    it("lets a word of four or more syllables take a second beat", () => {
        expect(beats("ulthalonar")).toEqual([1, 2]);
        expect(beats("malkothoi")).toEqual([1, 1]);
        expect(beats("ulthalonar zaros")).toEqual([2, 3]);
    });

    it("takes no second beat where the stress is already on the first syllable", () => {
        const stressed = lineBeats("últhalonar", book());
        expect([stressed.min, stressed.max]).toEqual([1, 1]);
    });

    it("counts a one-syllable word the lexicon is not read for as a content word", () => {
        expect(beats("quz")).toEqual([1, 1]);
    });

    it("counts a word whose entries differ in class as a beat that may be left out", () => {
        expect(beats("ol")).toEqual([0, 1]);
    });

    it("reads a derived form by the class of its word", () => {
        const derived = language({
            grammar: { plural: [{ ending: "", becomes: "s" }] },
        });
        const derivedBook = metreBooksFromRecords([derived], config).get("vyl");
        expect([...(derivedBook?.classes.get("zars") ?? [])]).toEqual(["n"]);
    });

    it("inherits family word classes and derives forms with the child's rules", () => {
        const child = {
            ...language({
                family: "skill-vylarilng",
                words: [{ form: "ul", class: "n", gloss: "an ember" }],
                grammar: { plural: [{ ending: "", becomes: "en" }] },
            }),
            shortcode: "childlng",
            address: { canonical: "demo-note-skill-childlng" },
        };
        const inheritedConfig = {
            ...config,
            languages: { child: { tag: "art-x-child", note: "skill-childlng" } },
        };
        const inherited = metreBooksFromRecords([child, language()], inheritedConfig).get("child");
        expect(lineBeats("pra ir", inherited)).toEqual({ min: 0, max: 0 });
        expect([...(inherited?.classes.get("ul") ?? [])]).toEqual(["n", "part"]);
        expect(lineBeats("ul", inherited)).toEqual({ min: 0, max: 1 });
        expect([...(inherited?.classes.get("ulen") ?? [])]).toEqual(["n"]);
        expect([...(inherited?.classes.get("zaren") ?? [])]).toEqual(["n"]);
        expect(inherited?.classes.has("zars")).toBe(false);
    });

    it.each([
        { homograph: "sa", classes: ["n", "part", "v", "adj"] },
        { homograph: "ol", classes: ["n", "part", "v"] },
    ])(
        "inherits each class independently for $homograph and replaces only matching entries",
        ({ homograph, classes }) => {
            const ancestor = {
                ...language({
                    words: [
                        { form: "sa", class: "adj" },
                        { form: "sa", class: " n ", variants: ["pra"] },
                        { form: "ol", class: "v" },
                        { form: "ol", class: " n ", variants: ["lon"] },
                        { form: "ir", class: "conj" },
                    ],
                }),
                shortcode: "rootlng",
                address: { canonical: "demo-note-skill-rootlng" },
            };
            const parent = language({
                family: "skill-rootlng",
                words: [
                    { form: "sa", class: "v" },
                    { form: "ol", class: "n" },
                    { form: "ol", class: "part" },
                ],
            });
            const child = {
                ...language({
                    family: "skill-vylarilng",
                    words: [
                        { form: "sa", class: "n" },
                        { form: "sa", class: "part" },
                    ],
                    grammar: { plural: [{ ending: "", becomes: "s" }] },
                }),
                shortcode: "childlng",
                address: { canonical: "demo-note-skill-childlng" },
            };
            const familyConfig = {
                ...config,
                languages: { child: { tag: "art-x-child", note: "skill-childlng" } },
            };
            const inherited = metreBooksFromRecords([ancestor, child, parent], familyConfig).get(
                "child",
            );
            expect([...inherited.classes.get(homograph)]).toEqual(classes);
            expect(inherited.classes.has("pra")).toBe(false);
            expect(inherited.classes.has("lon")).toBe(false);
            expect(lineBeats(homograph, inherited)).toEqual({ min: 0, max: 1 });
            expect([...inherited.classes.get("ir")]).toEqual(["conj"]);
            expect(lineBeats("ir", inherited)).toEqual({ min: 0, max: 0 });
            for (const form of ["sas", "ols"])
                expect([...inherited.classes.get(form)]).toEqual(["n"]);
        },
    );

    it("reads a compound as one word", () => {
        expect(beats("zar-zaros ul")).toEqual([1, 1]);
    });
});

describe("the warning", () => {
    const six = "ul zaros alatha zaros alatha zaros mal";

    it("is silent on a line that has the metre's beats", () => {
        expect(
            warnings(fence("scan=hexameter lang=vyl", "zaros zaros zaros zaros zaros zaros")),
        ).toEqual([]);
    });

    it.each([
        "[[place-ashkarad|zaros]] zaros zaros",
        "[[lore-hndrdbnnrs#old|zaros]]{.name} zaros zaros",
        "[[place-ashkarad|*zaros*]] zaros zaros",
    ])("counts only a wikilink's visible label in %s", (line) => {
        expect(warnings(fence("scan=trimeter lang=vyl", line))).toEqual([]);
    });

    it("counts an empty wikilink label by its indexed target name", () => {
        const place = {
            package: "demo",
            type: "place",
            shortcode: "ashkarad",
            name: { full: "zaros" },
            address: { canonical: "demo-note-place-ashkarad" },
        };
        const withNames = runContext(config, [language(), metres, place]);
        const source = fence("scan=trimeter lang=vyl", "[[place-ashkarad|]] zaros zaros");
        expect(scanRuns(source, withNames).warnings).toEqual([]);
    });

    it("counts an empty foreign label through the compile's reference view", () => {
        const foreign = new Map([
            [
                "sohl-note-place-ashkarad",
                {
                    name: "zaros zaros",
                    type: "place",
                    package: "sohl",
                    uuid: "Compendium.sohl.journals.JournalEntry.foreignplace",
                },
            ],
        ]);
        const index = buildWikilinkIndex([], "demo", foreign, "demo", {
            referenceTargets: new Map(),
            foreignReferences: foreign,
        });
        const withNames = runContext(config, [language(), metres], {
            referenceName: (target) => resolveReference(index, target)?.name,
        });
        const source = fence("scan=trimeter lang=vyl", "[[sohl-note-place-ashkarad|]] zaros");
        expect(scanRuns(source, withNames).warnings).toEqual([]);
    });

    it("uses the indexed preview's foreign target name for both display and metre", () => {
        const foreign = new Map([
            [
                "sohl-note-place-ashkarad",
                {
                    name: "zaros zaros",
                    type: "place",
                    package: "sohl",
                    url: "/sohl/place-ashkarad/",
                },
            ],
        ]);
        const preview = previewIndex({
            config: { ...config, site: { base: "/demo/" } },
            records: [language(), metres],
            foreign: { index: foreign, references: foreign },
        });
        const source = fence("scan=trimeter lang=vyl", "[[sohl-note-place-ashkarad#hill|]] zaros");
        expect(scanRuns(source, preview.runs).warnings).toEqual([]);
        expect(preview.runs.referenceName("sohl-note-place-ashkarad")).toBe("zaros zaros");
        const expanded = preview.expand(source.replace("#hill", ""), {
            fm: { type: "lore" },
            file: "Verse.md",
        });
        expect(expanded.markdown).toContain("[zaros zaros](/sohl/place-ashkarad/)");
    });

    it("retains the link resolver's own missing-target finding for an unscannable line", () => {
        const index = buildWikilinkIndex([], "demo", new Map(), "demo");
        const source = fence("scan=trimeter lang=vyl", "[[place-nowhere|]] zaros zaros");
        expect(warnings(source)).toEqual([]);
        const resolved = resolveWikilinks(source, {
            view: packLinkView(
                { ...index, types: new Set(["place"]) },
                { type: "lore", id: "verse" },
            ),
            write: (link) => link.text,
        });
        expect(resolved.findings).toEqual([
            expect.objectContaining({ target: "place-nowhere", reason: "unresolved" }),
        ]);
    });

    it("keeps a supplied reference view authoritative over cached local names", () => {
        const place = {
            package: "demo",
            type: "place",
            shortcode: "ashkarad",
            name: { full: "zaros" },
        };
        const records = [language(), metres, place];
        const source = fence("scan=trimeter lang=vyl", "[[place-ashkarad|]] zaros");
        const shorter = runContext(config, records, { referenceName: () => "zaros" });
        const longer = runContext(config, records, { referenceName: () => "zaros zaros" });
        expect(scanRuns(source, shorter).warnings[0].message).toContain("2 beats");
        expect(scanRuns(source, longer).warnings).toEqual([]);
        expect(scanRuns(source, shorter).warnings[0].message).toContain("2 beats");
    });

    it.each(["[[place-nowhere|]]", "[[#figure|]]", "[[place-nowhere]]"])(
        "leaves a line unscanned when the empty label has no resolved spoken text: %s",
        (link) => {
            const source = fence("scan=trimeter lang=vyl", `${link} zaros zaros`);
            expect(warnings(source)).toEqual([]);
        },
    );

    it("keeps an unresolved presentation-only reference out of the spoken scan", () => {
        const source = fence(
            "scan=trimeter lang=vyl",
            "[Speaker [[place-nowhere|]]]{.speaker} zaros zaros",
        );
        expect(warnings(source)).toEqual([
            "2:1: this line has 2 beats; the metre `trimeter` has 3",
        ]);
    });

    it("retains the original location of a foreign run after a wikilink", () => {
        const source = fence(
            "scan=trimeter lang=vyl",
            "[[place-ashkarad|zaros]] [foreign]{lang=en} zaros",
        );
        expect(errors(source).filter((message) => message.includes("counts one language"))).toEqual(
            [
                "2:26: `scan=` counts one language's beats; this verse line contains another language",
            ],
        );
    });

    it("applies a wikilink's language attribute to its label", () => {
        const source = fence(
            "scan=trimeter lang=vyl",
            "[[place-ashkarad|zaros]]{lang=en} zaros zaros",
        );
        expect(errors(source).filter((message) => message.includes("counts one language"))).toEqual(
            ["2:1: `scan=` counts one language's beats; this verse line contains another language"],
        );
    });

    it("says how many beats the line has and how many the metre wants, at the line", () => {
        const source = fence("scan=hexameter lang=vyl", "zaros alatha zaros ul zar/", six);
        expect(warnings(source)).toEqual([
            "2:1: this line has 4 beats; the metre `hexameter` has 6",
        ]);
    });

    it("gives both counts where a second beat would change the line", () => {
        const source = fence("scan=hexameter lang=vyl", "  ulthalonar zaros zaros zaros");
        expect(warnings(source)).toEqual([
            "2:3: this line has 4 beats (5 with secondary beats); the metre `hexameter` has 6",
        ]);
    });

    it("is silent where secondary beats reach the metre's count", () => {
        const source = fence("scan=hexameter lang=vyl", "ulthalonar zaros zaros zaros zaros");
        expect(warnings(source)).toEqual([]);
    });

    it("counts text inside same-language spans and ignores indentation and stanza markers", () => {
        const source = fence(
            "scan=trimeter lang=vyl",
            "[..zaros zaros zaros]{lang=vyl}",
            "",
            "--- {.canto}",
            ".zaros zaros zaros",
        );
        expect(warnings(source)).toEqual([]);
        expect(errors(source)).toEqual([]);
    });

    it("skips speaker and direction labels and counts only verse text beside them", () => {
        const source = fence(
            "scan=trimeter lang=vyl",
            "[zaros]{.speaker}/",
            "[zaros [quietly]{lang=en}]{.direction}/",
            "[zaros]{.speaker} zaros [zaros zaros]{.direction} zaros zaros/",
            "[zaros [zaros]{.speaker} zaros]{lang=vyl} zaros",
        );
        expect(warnings(source)).toEqual([]);
        expect(errors(source)).toEqual([]);
    });

    it("refuses to scan another language with the div's beat rules", () => {
        const source = fence("scan=trimeter lang=vyl", "zaros [a foreign phrase]{lang=en} zaros");
        expect(errors(source)).toContain(
            "2:7: `scan=` counts one language's beats; this verse line contains another language",
        );
        expect(warnings(source)).toEqual([]);
    });

    it("warns at each line that fails, past stanza breaks", () => {
        const source = fence(
            "scan=trimeter lang=vyl",
            "zaros zaros zaros",
            "",
            "zaros zaros/",
            "zaros zaros zaros zaros",
        );
        expect(warnings(source)).toEqual([
            "4:1: this line has 2 beats; the metre `trimeter` has 3",
            "5:1: this line has 4 beats; the metre `trimeter` has 3",
        ]);
    });

    it("is positioned on the file's line when the div sits below other text", () => {
        const source = ["Intro", "", fence("scan=trimeter lang=vyl", "zaros zaros")].join("\n");
        expect(warnings(source)).toEqual([
            "4:1: this line has 2 beats; the metre `trimeter` has 3",
        ]);
    });

    it("runs no check without `scan=`", () => {
        expect(warnings(fence("lang=vyl", "zaros"))).toEqual([]);
        expect(warnings(fence("form=epic", "zaros"))).toEqual([]);
        expect(errors(fence("lang=vyl", "zaros"))).toEqual([]);
    });

    it("refuses `meter=` as an unknown verse attribute", () => {
        expect(
            scanVerse(fence('meter="common metre" lang=vyl', "zaros")).errors.map(
                (e: { line: number; column: number; message: string }) =>
                    `${e.line}:${e.column}: ${e.message}`,
            ),
        ).toEqual(["1:13: meter= is not a verse attribute"]);
    });

    it("refuses `metre=` now that `scan=` names the metre", () => {
        expect(
            scanVerse(fence("metre=hexameter lang=vyl", "zaros")).errors.map(
                (e: { line: number; column: number; message: string }) =>
                    `${e.line}:${e.column}: ${e.message}`,
            ),
        ).toEqual(["1:13: metre= is not a verse attribute"]);
    });

    it("is carried to the page as a plain attribute", async () => {
        const { renderVerse } = await import("../engine/content-verse.mjs");
        const { markdown } = renderVerse(fence("scan=hexameter lang=vyl", "zaros"));
        expect(markdown).toContain('data-scan="hexameter"');
    });
});

describe("a `scan=` that cannot mean anything", () => {
    it("is refused when no declared metre has the name", () => {
        expect(errors(fence("scan=hexamter lang=vyl", "zaros"))).toEqual([
            "1:18: `hexamter` is not a declared metre: `scan=` names the `name` of a `data.metres` entry of a `doc` note; did you mean `hexameter`?",
        ]);
    });

    it("is refused without a `lang=`", () => {
        expect(errors(fence("scan=hexameter", "zaros"))).toEqual([
            "1:13: `scan=` needs a `lang=` to look up word classes in its language note",
        ]);
    });

    it("scans a language without pronunciation metadata", () => {
        expect(errors(fence("scan=hexameter lang=bare", "zaros"))).toEqual([]);
        expect(warnings(fence("scan=hexameter lang=bare", "zaros"))).toEqual([
            "2:1: this line has 1 beats; the metre `hexameter` has 6",
        ]);
    });

    it("is refused for a language that is only a tag", () => {
        expect(errors(fence("scan=hexameter lang=en", "zaros"))).toEqual([
            "1:33: the language `en` is not a configured language with a `note` for `scan=` to look up word classes",
        ]);
    });

    it("does not count a defined footnote label as a word of the verse", () => {
        const source =
            fence("scan=trimeter lang=vyl", "zaros zaros zaros[^zaros]") +
            "\n\n[^zaros]: A translator's note.";
        expect(warnings(source)).toEqual([]);
    });
    it("retains Unicode and CRLF locations after omitting a footnote label", () => {
        const source = (
            fence("scan=trimeter lang=vyl", "😀 zaros[^a] [foreign]{lang=en}") + "\n\n[^a]: A note."
        ).replace(/\n/g, "\r\n");
        expect(errors(source).filter((message) => message.includes("counts one language"))).toEqual(
            [
                "2:13: `scan=` counts one language's beats; this verse line contains another language",
            ],
        );
    });
    it("counts joined source lines as one logical line", () => {
        const source = fence("scan=trimeter lang=vyl", "zaros", "zaros zaros");
        expect(warnings(source)).toEqual([]);
    });
    it("counts several explicit logical lines on one source line", () => {
        const source = fence("scan=trimeter lang=vyl", "zaros zaros/zaros zaros zaros zaros");
        expect(warnings(source)).toEqual([
            "2:1: this line has 2 beats; the metre `trimeter` has 3",
            "2:13: this line has 4 beats; the metre `trimeter` has 3",
        ]);
    });
});

describe("a doc note's metres", () => {
    const roots: string[] = [];
    afterAll(() => {
        for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
    });

    const note = (name: string, body: string, subType = "reference") =>
        `---\nshortcode: ${name}\nname: {full: ${name}}\ntype: doc\nsubType: ${subType}\ndata:\n${body}\n---\nText.\n`;

    /** Lint a tree of notes, returning the findings on the first. */
    function lint(notes: Record<string, string>) {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "verse-metre-"));
        roots.push(root);
        for (const [rel, text] of Object.entries(notes)) {
            fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
            fs.writeFileSync(path.join(root, rel), text);
        }
        const problems: any[] = [];
        const records = collectContentIndex(root, {
            contentPackage: "sohl",
            skipDirectories: [],
            problems,
        });
        const index = buildLinkIndex(root, { records, skipDirectories: [] });
        const findings = [
            ...problems,
            ...lintFrontmatter(index, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY })
                .findings,
        ];
        const first = path.join(root, Object.keys(notes)[0]);
        return findings
            .filter((finding) => finding.file === first)
            .map((finding) => {
                const text = notes[Object.keys(notes)[0]].split("\n");
                return {
                    message: finding.message as string,
                    at: finding.line ? text[finding.line - 1].slice(finding.column - 1) : "",
                };
            });
    }

    const good = "  metres:\n    - {name: hexameter, beats: 6, kind: accentual}";

    it("are accepted as a list of `{ name, beats, kind }`", () => {
        expect(lint({ "Docs/Metres.md": note("metres", good) })).toEqual([]);
    });

    it("refuse a beat count that is not a whole number above zero, at the value", () => {
        const [finding] = lint({
            "Docs/Metres.md": note("metres", good.replace("beats: 6", "beats: 0")),
        });
        expect(finding.message).toMatch(/`data\.metres\[0\]\.beats`/);
        expect(finding.at.startsWith("0")).toBe(true);
    });

    it("refuse a kind other than accentual, at the value", () => {
        const [finding] = lint({
            "Docs/Metres.md": note("metres", good.replace("accentual", "quantitative")),
        });
        expect(finding.message).toMatch(/`data\.metres\[0\]\.kind` should be `accentual`/);
        expect(finding.at.startsWith("quantitative")).toBe(true);
    });

    it("refuse an entry with no name, beats or kind, at the entry", () => {
        const findings = lint({
            "Docs/Metres.md": note("metres", "  metres:\n    - {name: hexameter}"),
        });
        expect(findings.map((finding) => finding.message).join("\n")).toMatch(
            /`data\.metres\[0\]` must state `beats`[\s\S]*must state `kind`/,
        );
    });

    it("refuse a name another note declares, at the name", () => {
        const [finding] = lint({
            "Docs/Metres.md": note("metres", good),
            "Docs/Other.md": note("other", good),
        });
        expect(finding.message).toMatch(
            /`data\.metres\[0\]\.name` is `hexameter`, which .* also declares/,
        );
        expect(finding.at.startsWith("hexameter")).toBe(true);
    });

    it("refuse a name declared twice in one note, at the second", () => {
        const [finding] = lint({
            "Docs/Metres.md": note(
                "metres",
                `${good}\n    - {name: hexameter, beats: 5, kind: accentual}`,
            ),
        });
        expect(finding.message).toMatch(/`data\.metres\[1\]\.name` is `hexameter`/);
    });

    it("refuse a name that is not lowercase letters, digits and hyphens", () => {
        const [finding] = lint({
            "Docs/Metres.md": note("metres", good.replace("hexameter", "Hexameter")),
        });
        expect(finding.message).toMatch(/`data\.metres\[0\]\.name` is `Hexameter`/);
    });

    it("are refused on a note that is not a doc", () => {
        const text = `---\nshortcode: riding\nname: {full: Riding}\ntype: skill\nsubType: physical\ndata:\n${good}\n---\nText.\n`;
        const [finding] = lint({ "Skills/Riding.md": text });
        expect(finding.message).toMatch(/metres/);
        expect(finding.at.startsWith("metres")).toBe(true);
    });
});

describe("the metre modules", () => {
    it.each(["metre-declaration", "verse-metre", "note-vocabulary"])(
        "load as the first import of a process: %s",
        (name) => {
            const url = new URL(`../engine/${name}.mjs`, import.meta.url).href;
            expect(() =>
                execFileSync(process.execPath, [
                    "--input-type=module",
                    "-e",
                    `await import(${JSON.stringify(url)})`,
                ]),
            ).not.toThrow();
        },
    );
});
