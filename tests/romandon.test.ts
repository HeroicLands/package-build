/* SPDX-License-Identifier: GPL-3.0-or-later */

import { describe, expect, it } from "vitest";

import { createRenderer } from "../engine/content-render.mjs";
import { homepageRomandonSelection, packageSite } from "../engine/site-render.mjs";
import { buildJournalEntry } from "../engine/journals.mjs";
import { runContext } from "../engine/content-scripts.mjs";
import { bookTypstPreamble, markdownToTypst } from "../engine/pdf-render.mjs";
import {
    EMPTY_ROMANDON_SELECTION,
    ROMANDON_CLASS,
    romandonKey,
    romandonSelection,
    romandonPageSelection,
    selectRomandonRuns,
} from "../engine/romandon.mjs";

const tongue = {
    type: "skill",
    subType: "language",
    shortcode: "khelathilng",
    name: { full: "Khelathi" },
    address: { canonical: "demo-note-skill-khelathilng" },
    data: {
        register: [
            { name: "Khelathi", tongue: "khelathi" },
            { name: "Khelathu", tongue: "khelathi" },
            { name: "Tvurn", tongue: "khelathi" },
            { name: "Tantsou", tongue: "tantsou" },
            { name: "Vilari", tongue: "translation" },
        ],
        words: [
            { form: "au'khelathu", class: "name", gloss: "the old land" },
            { form: "dun", class: "name", gloss: "a hill fort", variants: ["dunn"] },
            { form: "sathra", class: "n", gloss: "river", variants: ["sathre"] },
        ],
    },
};
const place = {
    type: "place",
    subType: "settlement",
    shortcode: "tvurnhal",
    name: { full: "Tvurn Gate", en: ["The Gate"], khe: ["Tvurn Hal"] },
    address: { canonical: "demo-note-place-tvurnhal" },
    data: {},
};
const vilari = {
    type: "lore",
    subType: "culture",
    shortcode: "vilari",
    name: { full: "Vilari" },
    address: { canonical: "demo-note-lore-vilari" },
    data: {
        english: {
            demonym: "Vilerian",
            reading: "vih-LEER-ee-un",
            adjective: "Vileric",
            land: "Vileria",
        },
    },
};
// A people whose English word is its own word unchanged: declared both ways.
const tantsou = {
    type: "lore",
    subType: "culture",
    shortcode: "tantsou",
    name: { full: "Tantsou" },
    address: { canonical: "demo-note-lore-tantsou" },
    data: { english: { demonym: "Tantsou", reading: "TAHN-tsoh" } },
};
const records = [tongue, place, vilari, tantsou];
const languages = {
    en: { tag: "en" },
    khe: { tag: "art-x-khe" },
};
const config = { rootDir: process.cwd(), contentPackage: "demo", languages };
const selection = romandonSelection(records, languages);

/** The text of each run prose selects. */
const runs = (text: string) =>
    selectRomandonRuns(text, selection).map(({ start, end }) => text.slice(start, end));

describe("the forms the rule reads", () => {
    it("gathers name forms, register names and proper names from the records", () => {
        for (const form of [
            "khelathi",
            "khelathu",
            "tvurn",
            "tvurn hal",
            "au'khelathu",
            "dun",
            "dunn",
            "vilari",
        ])
            expect(selection.forms.has(form), form).toBe(true);
    });

    it("leaves out English name forms and common words", () => {
        for (const form of ["tvurn gate", "the gate", "sathra"])
            expect(selection.forms.has(form), form).toBe(false);
        expect(selection.words.has("sathra")).toBe(true);
        expect(selection.words.has("sathre")).toBe(true);
    });

    it("holds every data.english word, and the demonym with s added", () => {
        expect([...selection.english].sort()).toEqual(
            ["tantsou", "tantsous", "vileria", "vilerian", "vilerians", "vileric"].sort(),
        );
    });

    it("gathers a note's demonym and each language's names as Rómandon forms", () => {
        const declared = romandonSelection(
            [
                {
                    ...vilari,
                    name: {
                        full: "Viléria",
                        demonym: "Vilérian",
                        khe: { full: "Vileira", demonym: "Vileiran", aliases: ["Vileir"] },
                    },
                    data: {},
                },
            ],
            languages,
        );
        for (const form of ["vilérian", "vilérians", "vileira", "vileiran", "vileirans", "vileir"])
            expect(declared.forms.has(form), form).toBe(true);
        expect(declared.english.size).toBe(0);
        const text = "A Vilérian met a Vileiran.";
        expect(
            selectRomandonRuns(text, declared).map(({ start, end }) => text.slice(start, end)),
        ).toEqual(["Vilérian", "Vileiran"]);
    });

    it("selects a demonym's regular plural, also for an invariant demonym, and no second s", () => {
        const declared = romandonSelection(
            [
                { ...vilari, name: { full: "Viléria", demonym: "Vilérian" }, data: {} },
                {
                    ...tantsou,
                    name: { full: "Khelathu", demonym: "Khelathi" },
                    data: {},
                },
                {
                    ...tantsou,
                    shortcode: "bethuas",
                    address: { canonical: "demo-note-lore-bethuas" },
                    name: { full: "Bethua", demonym: "Bethuas" },
                    data: {},
                },
            ],
            languages,
        );
        const text = "The Vilérians and a Vilérian met the Khelathi and the Bethuas.";
        expect(
            selectRomandonRuns(text, declared).map(({ start, end }) => text.slice(start, end)),
        ).toEqual(["Vilérians", "Vilérian", "Khelathi", "Bethuas"]);
        expect(declared.forms.has("khelathis")).toBe(true);
        expect(declared.forms.has("bethuass")).toBe(false);
    });

    it("selects the configured languages other than English, by code and tag", () => {
        expect([...selection.tongues].sort()).toEqual(["art-x-khe", "khe"]);
    });

    it.each([
        ["Nordman", "Nordmen"],
        ["Khelathi", "Khelathi"],
    ])("uses the explicit plural of %s without adding s", (demonym, plural) => {
        const declared = romandonSelection(
            [{ ...vilari, data: { english: { demonym, plural, reading: "NORD-mun" } } }],
            languages,
        );
        expect([...declared.english].sort()).toEqual(
            [...new Set([demonym.toLowerCase(), plural.toLowerCase()])].sort(),
        );
        expect(declared.english.has(`${demonym.toLowerCase()}s`)).toBe(false);
    });

    it("does not inherit a land from a related culture", () => {
        const declared = romandonSelection(
            [
                {
                    ...vilari,
                    data: {
                        parents: [vilari.address.canonical],
                        english: { demonym: "Vilerian", reading: "vih-LEER-ee-un" },
                    },
                },
            ],
            languages,
        );
        expect(declared.english.has("vileria")).toBe(false);
    });

    it("counts the words of the longest form", () => {
        expect(selection.longest).toBe(2);
    });

    it("has no forms without records", () => {
        const none = romandonSelection(undefined, undefined);
        expect(none.forms.size + none.words.size + none.english.size + none.tongues.size).toBe(0);
        expect(EMPTY_ROMANDON_SELECTION.forms.size).toBe(0);
    });

    it("matches a form whatever its case, apostrophe and spacing", () => {
        expect(romandonKey("Au’Khelathu")).toBe("au'khelathu");
        expect(romandonKey("  Tvurn \n Hal ")).toBe("tvurn hal");
    });
});

describe("declared forms in prose", () => {
    it("selects a register name used as an English modifier", () => {
        expect(runs("The Khelathi legions marched.")).toEqual(["Khelathi"]);
    });

    it("requires context for common-English names", () => {
        expect(runs("a dun horse and the khelathi road")).toEqual([]);
        expect(runs("Dun stands above the ford.")).toEqual([]);
        expect(selectRomandonRuns("Dun", selection, { inLink: true })).toEqual([
            { start: 0, end: 3 },
        ]);
    });

    it.each(["Fen", "Moor", "Wold"])(
        "requires context for the reviewed English landscape word %s",
        (name) => {
            const declared = romandonSelection(
                [
                    {
                        type: "place",
                        shortcode: "landscape",
                        address: { canonical: "demo-note-place-landscape" },
                        name: { khe: [name] },
                    },
                ],
                languages,
            );
            const linked = romandonPageSelection(declared, "[[place-landscape|Land]]", "demo");
            expect(selectRomandonRuns(name, declared)).toEqual([]);
            expect(selectRomandonRuns(name, declared, { inLink: true })).toEqual([
                { start: 0, end: name.length },
            ]);
            expect(selectRomandonRuns(name, linked)).toEqual([{ start: 0, end: name.length }]);
        },
    );

    it("limits page context to forms belonging to a linked note", () => {
        const pageSelection = romandonSelection(
            [
                {
                    type: "place",
                    shortcode: "hill",
                    address: { canonical: "demo-note-place-hill" },
                    name: { khe: ["Dun"] },
                },
                {
                    type: "place",
                    shortcode: "tree",
                    address: { canonical: "demo-note-place-tree" },
                    name: { khe: ["Ash"] },
                },
            ],
            languages,
        );
        const linked = romandonPageSelection(pageSelection, "[[place-hill|Hill]]", "demo");
        expect(selectRomandonRuns("Dun and Ash", linked)).toEqual([{ start: 0, end: 3 }]);
        expect(selectRomandonRuns("Dun and Ash", pageSelection)).toEqual([]);
    });

    it("takes the longest declared form first", () => {
        expect(runs("They met at Tvurn Hal at dawn.")).toEqual(["Tvurn Hal"]);
        expect(runs("They met at Tvurn at dawn.")).toEqual(["Tvurn"]);
    });

    it("reads either apostrophe as one", () => {
        expect(runs("Au’Khelathu and Au'Khelathu")).toEqual(["Au’Khelathu", "Au'Khelathu"]);
    });

    it("leaves a possessive outside the run", () => {
        expect(runs("Khelathu's roads and Khelathu’s rivers")).toEqual(["Khelathu", "Khelathu"]);
    });

    it("never cuts a word joined by a hyphen or an apostrophe", () => {
        expect(runs("a Khelathi-born smith from O'Khelathu")).toEqual([]);
    });

    it("joins forms that stand side by side with one space", () => {
        expect(runs("the Khelathi Khelathu road")).toEqual(["Khelathi Khelathu"]);
        expect(runs("Khelathi, Khelathu")).toEqual(["Khelathi", "Khelathu"]);
    });

    it("passes over a data.english word, its plural and its adjective", () => {
        expect(runs("Vilerian traders, two Vilerians and Vileric silver from Vileria")).toEqual([]);
    });

    it("passes over a word declared both as a name and in data.english", () => {
        expect(runs("A Tantsou magistrate met the Tantsous.")).toEqual([]);
    });

    it("selects nothing without declared forms", () => {
        expect(selectRomandonRuns("The Khelathi legions", EMPTY_ROMANDON_SELECTION)).toEqual([]);
    });

    it("never reaches into a Foundry content link or its label", () => {
        expect(
            runs("Khelathi roads lead to @UUID[JournalEntry.abc.JournalEntryPage.def]{Khelathu}."),
        ).toEqual(["Khelathi"]);
        expect(runs("@UUID[JournalEntry.Khelathu]{Khelathi Khelathu}")).toEqual([]);
        expect(runs("@UUID[JournalEntry.Khelathu]")).toEqual([]);
    });

    it("never reaches into a compendium link, an embed or another enricher", () => {
        for (const text of [
            "@Compendium[demo.notes.Khelathu]{Khelathu}",
            "@Embed[JournalEntry.abc]{Khelathu}",
            "@Check[Khelathu]{Khelathu}",
        ])
            expect(runs(text), text).toEqual([]);
    });

    it("never reaches into a bare URL or an email address", () => {
        for (const text of [
            "https://example.org/Khelathu",
            "see http://Khelathi.example.org/Tvurn.",
            "www.Khelathu.example.org",
            "Khelathu@example.org",
            "write to scribe@Khelathi.example.org",
        ])
            expect(runs(text), text).toEqual([]);
        expect(runs("Khelathi notes at https://example.org/Khelathu and Khelathu")).toEqual([
            "Khelathi",
            "Khelathu",
        ]);
    });
});

describe("page-local name context", () => {
    const names = [
        {
            type: "place",
            shortcode: "hill",
            address: { canonical: "demo-note-place-hill" },
            name: { khe: ["Dun"] },
        },
        {
            type: "place",
            shortcode: "tree",
            address: { canonical: "demo-note-place-tree" },
            name: { khe: ["Ash"] },
        },
    ];
    const shared = romandonSelection(names, languages);

    it("uses only matching linked subjects and does not share page context", () => {
        const selected = romandonPageSelection(shared, "A [[place-hill|hill]].", "demo");
        const untouched = romandonPageSelection(shared, "A [[place-tree|tree]].", "demo");
        const ranges = (text: string, context: typeof shared) =>
            selectRomandonRuns(text, context).map(({ start, end }) => text.slice(start, end));
        expect(ranges("Dun and Ash", selected)).toEqual(["Dun"]);
        expect(ranges("Dun and Ash", untouched)).toEqual(["Ash"]);
        expect(ranges("Dun and Ash", shared)).toEqual([]);
        expect(selected.forms).toBe(shared.forms);
        expect(selected.english).toBe(shared.english);
        expect(selected.subjectsByForm).toBe(shared.subjectsByForm);
    });

    it("associates register names and name-word variants with their language note", () => {
        const language = {
            type: "skill",
            subType: "language",
            shortcode: "speech",
            address: { canonical: "demo-note-skill-speech" },
            name: { khe: ["Speech"] },
            data: {
                register: [{ name: "Ash" }],
                words: [{ form: "Dun", variants: ["Ford"], class: "name" }],
            },
        };
        const selected = romandonPageSelection(
            romandonSelection([language], languages),
            "[[skill-speech|Speech]]",
            "demo",
        );
        expect(selectRomandonRuns("Ash", selected)).toEqual([{ start: 0, end: 3 }]);
        expect(selectRomandonRuns("Dun", selected)).toEqual([{ start: 0, end: 3 }]);
        expect(selectRomandonRuns("Ford", selected)).toEqual([{ start: 0, end: 4 }]);
        const unrelated = romandonPageSelection(
            romandonSelection([language], languages),
            "[[skill-other|Other]]",
            "demo",
        );
        expect(selectRomandonRuns("Ash Dun Ford", unrelated)).toEqual([]);
    });

    it("uses the names of a linked dependency note", () => {
        const foreign = new Map([
            ["other-note-place-hill", { type: "place", forms: { khe: ["Dun"] } }],
        ]);
        const selected = romandonPageSelection(
            shared,
            "[[other-note-place-hill|Hill]]",
            "demo",
            foreign,
        );
        expect(selectRomandonRuns("Dun", selected)).toEqual([{ start: 0, end: 3 }]);
        expect(
            selectRomandonRuns("Dun", romandonPageSelection(shared, "No links", "demo", foreign)),
        ).toEqual([]);
    });

    it("uses the demonyms of a linked dependency note", () => {
        const foreign = new Map([
            [
                "other-note-lore-vileria",
                { type: "lore", demonym: "Vilérian", demonyms: { khe: "Vileiran" } },
            ],
        ]);
        const selected = romandonPageSelection(
            shared,
            "[[other-note-lore-vileria|Viléria]]",
            "demo",
            foreign,
        );
        const text = "Vilérians and Vileiran";
        expect(
            selectRomandonRuns(text, selected).map(({ start, end }) => text.slice(start, end)),
        ).toEqual(["Vilérians", "Vileiran"]);
    });

    it("preserves declared English forms on linked dependency notes", () => {
        const foreign = new Map([
            [
                "other-note-place-hill",
                {
                    type: "place",
                    forms: { khe: ["Dun"] },
                    english: { demonym: "Dun" },
                },
            ],
        ]);
        const selected = romandonPageSelection(
            shared,
            "[[other-note-place-hill|Hill]]",
            "demo",
            foreign,
        );
        expect(selectRomandonRuns("Dun", selected)).toEqual([]);
    });

    it("uses the homepage's real markdown page links", () => {
        const pages = new Map([["/demo/place-hill/", "demo-note-place-hill"]]);
        const linked = homepageRomandonSelection(
            shared,
            "Dun. [Hill](place-hill/)",
            "/demo/",
            pages,
        );
        expect(selectRomandonRuns("Dun", linked)).toEqual([{ start: 0, end: 3 }]);
        const code = homepageRomandonSelection(shared, "`[Hill](place-hill/)`", "/demo/", pages);
        expect(selectRomandonRuns("Dun", code)).toEqual([]);
    });

    it("uses homepage links when the package site renders its pages", () => {
        const config = {
            contentPackage: "demo",
            paths: { content: "content" },
            site: { sections: {}, sitemaps: [], mergeIndexes: [] },
        };
        const page = {
            url: "/demo/place-hill/",
            slug: "place-hill",
            pkg: "demo",
            fm: { type: "place", shortcode: "hill" },
            body: "",
            ownerAddress: "demo-sohl-place-hill",
        };
        const built = {
            site: {
                records: [],
                foreign: { index: new Map() },
                index: undefined,
                base: "/demo/",
                runs: { romandon: shared },
                pages: [{ page, markdown: "", figures: [], data: { title: "Hill" } }],
                homepages: [{ body: "Dun. [Hill](place-hill/)", data: { title: "Home" } }],
            },
        };
        const result = packageSite({
            config,
            built,
            settings: { title: "Demo", baseURL: "https://example.org/", params: {} },
        } as never);
        expect(result.pages[0].content).toContain('<span class="rmn">Dun</span>');
    });

    it("does not treat a link inside code as page context", () => {
        const selected = romandonPageSelection(shared, "`[[place-hill|hill]]`", "demo");
        expect(selectRomandonRuns("Dun", selected)).toEqual([]);
    });

    it("applies page context in each target", () => {
        const selected = romandonPageSelection(shared, "[[place-hill|hill]]", "demo");
        const runs = { romandon: selected };
        for (const target of ["web", "foundry"])
            expect(createRenderer(target).render("Dun and Ash", { runs })).toContain(
                '<span class="rmn">Dun</span>',
            );
        expect(markdownToTypst("Dun and Ash", { runs })).toContain("#book-romandon[Dun]");
    });
});

describe("rendered body text", () => {
    const ctx = runContext(config, records);
    const foundry = (source: string) => createRenderer("foundry").render(source, { runs: ctx });
    const web = (source: string) => createRenderer("web").render(source, { runs: ctx });
    const book = (source: string) => markdownToTypst(source, { runs: ctx });

    it("reads its forms from the run context", () => {
        expect(ctx.romandon.forms.has("khelathi")).toBe(true);
    });

    it("classes a name and leaves English prose alone", () => {
        const html = foundry("The river runs past [Khelathu]{.name} to the sea.");
        expect(html).toBe(
            '<p>The river runs past <span class="name rmn">Khelathu</span> to the sea.</p>\n',
        );
        expect(foundry("The river runs east to the sea.")).not.toContain(ROMANDON_CLASS);
    });

    it("wraps a declared form in prose", () => {
        expect(foundry("The Khelathi legions marched.")).toBe(
            '<p>The <span class="rmn">Khelathi</span> legions marched.</p>\n',
        );
    });

    it("selects a name inside bold text", () => {
        expect(foundry("**the Khelathi host** and **[Khelathu]{.name}**")).toBe(
            '<p><strong>the <span class="rmn">Khelathi</span> host</strong> and ' +
                '<strong><span class="name rmn">Khelathu</span></strong></p>\n',
        );
    });

    it("classes a roman run in a configured language, and no other", () => {
        expect(foundry("[sathra]{lang=khe}")).toMatch(
            /<span (?=[^>]*lang="art-x-khe")(?=[^>]*class="rmn")[^>]*>sathra<\/span>/,
        );
        expect(foundry("[ad astra]{lang=la}")).not.toContain(ROMANDON_CLASS);
    });

    it("wraps an italic citation of a lexicon word, its variants included", () => {
        expect(foundry("the _sathra_ and the _sathre_ but not the _river_")).toBe(
            '<p>the <em><span class="rmn">sathra</span></em> and the ' +
                '<em><span class="rmn">sathre</span></em> but not the <em>river</em></p>\n',
        );
    });

    it("leaves declared English words in the body face in prose, links and italics", () => {
        for (const source of [
            "Vilerian traders and Tantsou magistrates",
            "[Vilerian](https://example.org/vilari) traders",
            "_Vilerian_ traders",
        ])
            expect(foundry(source), source).not.toContain(ROMANDON_CLASS);
    });

    it.each(["Vilerian", "Tantsou", "the watcher", "Dun"])(
        "honors the author's name mark for %s on every target",
        (name) => {
            for (const render of [foundry, web]) {
                expect(render(`[${name}]{.name}`)).toContain(
                    `<span class="name rmn">${name}</span>`,
                );
                expect(render(`[${name}]{.name lang=en}`)).not.toContain(ROMANDON_CLASS);
            }
            expect(book(`[${name}]{.name}`)).toContain(
                `#book-span(classes: ("name", "rmn"))[${name}]`,
            );
            expect(book(`[${name}]{.name lang=en}`)).not.toContain('"rmn"');
        },
    );

    it("honors name marks with non-English languages while ordinary spans require configured languages", () => {
        for (const lang of ["de", "la", "fr"]) {
            for (const render of [foundry, web]) {
                expect(render(`[Khelathu]{.name lang=${lang}}`)).toContain('class="name rmn"');
                expect(render(`[ad astra]{lang=${lang}}`)).not.toContain(ROMANDON_CLASS);
            }
            expect(book(`[Khelathu]{.name lang=${lang}}`)).toContain('"name", "rmn"');
            expect(book(`[ad astra]{lang=${lang}}`)).not.toContain('"rmn"');
        }
    });

    it("selects a register name tagged translation on every target", () => {
        for (const render of [foundry, web])
            expect(render("The Vilari host.")).toContain('<span class="rmn">Vilari</span>');
        expect(book("The Vilari host.")).toContain("#book-romandon[Vilari]");
    });

    it("gives declared English forms precedence over every register tag", () => {
        const ctx = runContext(config, [
            ...records,
            {
                ...tongue,
                data: {
                    register: [
                        { name: "Vilerian", tongue: "translation" },
                        { name: "Tantsou", tongue: "khelathi" },
                    ],
                },
            },
        ]);
        for (const target of ["web", "foundry"])
            expect(
                createRenderer(target).render("Vilerian and Tantsou", { runs: ctx }),
            ).not.toContain(ROMANDON_CLASS);
        expect(markdownToTypst("Vilerian and Tantsou", { runs: ctx })).not.toContain(
            "book-romandon",
        );
    });

    it("preserves literal exclusions around explicit names on every target", () => {
        for (const source of [
            "[Tantsou]{.name .ipa}",
            "`[Tantsou]{.name}`",
            "```\n[Tantsou]{.name}\n```",
            "::: {.verse lang=en}\n[Tantsou]{.name}\n:::",
        ]) {
            for (const render of [foundry, web])
                expect(render(source), source).not.toContain('class="name rmn"');
            expect(book(source), source).not.toContain('"name", "rmn"');
        }
    });

    it("honors a raw HTML name mark and its English escape", () => {
        for (const render of [foundry, web]) {
            expect(render('<span class="name">Tantsou</span>')).toContain(
                '<span class="name rmn">Tantsou</span>',
            );
            expect(render('<span class="name" lang="en">Tantsou</span>')).not.toContain(
                ROMANDON_CLASS,
            );
            expect(render('<code><span class="name">Tantsou</span></code>')).not.toContain(
                ROMANDON_CLASS,
            );
        }
    });

    it.each([
        ["Nordman", "Nordmen"],
        ["Khelathi", "Khelathi"],
    ])("keeps the explicit plural of %s English on every target", (demonym, plural) => {
        const ctx = runContext(config, [
            { ...vilari, data: { english: { demonym, plural, reading: "NORD-mun" } } },
            {
                ...tongue,
                data: {
                    register: [demonym, plural, `${demonym}s`].map((name) => ({
                        name,
                        tongue: "khelathi",
                    })),
                },
            },
        ]);
        for (const target of ["web", "foundry"]) {
            const html = createRenderer(target).render(`${demonym}, ${plural}, ${demonym}s`, {
                runs: ctx,
            });
            expect(html).toBe(
                `<p>${demonym}, ${plural}, <span class="rmn">${demonym}s</span></p>\n`,
            );
        }
        expect(markdownToTypst(`${demonym}, ${plural}, ${demonym}s`, { runs: ctx })).toBe(
            `${demonym}, ${plural}, #book-romandon[${demonym}s]`,
        );
    });

    it("selects a link's label but never its address", () => {
        expect(foundry("[Khelathi roads](https://example.org/Khelathi)")).toBe(
            '<p><a href="https://example.org/Khelathi"><span class="rmn">Khelathi</span> roads</a></p>\n',
        );
        expect(foundry("<https://Khelathi.example.org>")).not.toContain(ROMANDON_CLASS);
    });

    it("never selects code, image text, IPA or verse", () => {
        for (const source of [
            "The `Khelathi` key.",
            "```\nKhelathi\n```",
            "![Khelathi](https://example.org/map.png)",
            "[Khelathi]{.ipa}",
            "::: {.verse lang=en}\nThe Khelathi shore.\n:::",
            "Before [The Khelathi shore/..the watch]{.verse lang=en} after.",
        ])
            expect(foundry(source), source).not.toContain(ROMANDON_CLASS);
    });

    it("classes an unmarked name span and one in a language of the package", () => {
        expect(foundry("[Khelathu]{.name}")).toBe(
            '<p><span class="name rmn">Khelathu</span></p>\n',
        );
        expect(foundry("[Khelathu]{.name lang=khe}")).toMatch(
            /<span (?=[^>]*class="name rmn")[^>]*>Khelathu<\/span>/,
        );
        expect(foundry("[[Khelathu](https://example.org/k)]{.name}")).toContain(ROMANDON_CLASS);
        expect(foundry("[[Khelathu](https://example.org/k)]{.name lang=khe}")).toContain(
            ROMANDON_CLASS,
        );
    });

    it("leaves explicitly English name spans in the body face", () => {
        for (const source of [
            "[Khelathu]{.name lang=en}",
            "[[Khelathu](https://example.org/k)]{.name lang=en}",
        ])
            expect(foundry(source), source).not.toContain(ROMANDON_CLASS);
        expect(web("[Khelathu]{.name lang=en}")).not.toContain(ROMANDON_CLASS);
    });

    it("leaves a Foundry content link whole", () => {
        const link = "@UUID[JournalEntry.abc.JournalEntryPage.def]{Khelathu}";
        const html = foundry(`The road to ${link} and the Khelathi host.`);
        expect(html).toContain(`The road to <span class="rmn">${link}</span> and the `);
        expect(html).toContain('<span class="rmn">Khelathi</span> host');
        for (const source of [
            "@Compendium[demo.notes.Khelathu]{Khelathu}",
            "@Embed[JournalEntry.abc]{Khelathu}",
        ])
            expect(foundry(source), source).not.toContain(ROMANDON_CLASS);
    });

    it("keeps a Foundry link intact when a common name is the whole label", () => {
        const link = "@UUID[JournalEntry.abc]{Dun}";
        expect(foundry(link)).toContain(`<span class="rmn">${link}</span>`);
        expect(foundry("@UUID[JournalEntry.abc]{Tantsou}")).not.toContain(ROMANDON_CLASS);
        expect(foundry("@UUID[JournalEntry.abc]{Dun Valley}")).not.toContain(ROMANDON_CLASS);
    });

    it("records only the selected ranges of an intact journal content link", () => {
        const label = '🧭 Dun & "Khelathu"';
        const source = `Before @UUID[JournalEntry.abc#heading]{${label}} after.`;
        const rendered = buildJournalEntry({
            id: "0000000000000000",
            name: "Directions",
            markdown: source,
            runs: ctx,
        }).pages[0].text.content;
        expect(rendered).toContain(
            String.raw`<span data-sohl-rmn-link="{&quot;label&quot;:&quot;🧭 Dun &amp; \&quot;Khelathu\&quot;&quot;,` +
                '&quot;runs&quot;:[{&quot;start&quot;:3,&quot;end&quot;:6},{&quot;start&quot;:10,&quot;end&quot;:18}]}">' +
                "@UUID[JournalEntry.abc#heading]{🧭 Dun &amp; &quot;Khelathu&quot;}</span>",
        );
    });

    it("limits partial labels to journal prose that retains an intact UUID link", () => {
        const link = "@UUID[JournalEntry.abc]{Dun Valley}";
        const journal = (markdown: string) =>
            buildJournalEntry({
                id: "0000000000000000",
                name: "Directions",
                markdown,
                runs: ctx,
            }).pages[0].text.content;
        expect(journal(link)).toContain("data-sohl-rmn-link");
        expect(journal(`A route.\n\n### To ${link}`)).toContain("data-sohl-rmn-link");
        expect(journal("@UUID[JournalEntry.abc]{Dun}")).toContain(
            '<span class="rmn">@UUID[JournalEntry.abc]{Dun}</span>',
        );
        for (const source of [
            `\`${link}\``,
            `[${link}]{.ipa}`,
            `[${link}](https://example.org/)`,
            '<a href="https://example.org/">' + link + "</a>",
            "@UUID[JournalEntry.abc]{Dun *Valley*}",
            "@UUID[JournalEntry.abc]{Tantsou Valley}",
            "@Compendium[demo.notes.abc]{Dun Valley}",
            "@Embed[JournalEntry.abc]{Dun Valley}",
            `@Embed[JournalEntry.abc]{${link}}`,
        ])
            expect(journal(source), source).not.toContain("data-sohl-rmn-link");
        for (const target of ["web", "preview", "foundry"])
            expect(createRenderer(target).render(link, { runs: ctx })).not.toContain(
                "data-sohl-rmn-link",
            );
        expect(
            createRenderer("preview", { source: true }).render(link, { runs: ctx }),
        ).not.toContain("data-sohl-rmn-link");
        expect(book(link)).not.toContain("data-sohl-rmn-link");
    });

    it("preserves addresses around Foundry journal link syntax", () => {
        const journal = (markdown: string) =>
            buildJournalEntry({
                id: "0000000000000000",
                name: "Directions",
                markdown,
                runs: ctx,
            }).pages[0].text.content;
        for (const source of [
            "https://example.org/@UUID[JournalEntry.abc]{Dun,Valley}",
            "www.example.org/@UUID[JournalEntry.abc]{Dun}",
        ])
            expect(journal(source)).toBe(`<p>${source}</p>\n`);

        const email = "Dun@example.org";
        const content = journal(`${email} @UUID[JournalEntry.abc]{Dun,Valley}`);
        expect(content).toContain(`<p>${email} <span data-sohl-rmn-link=`);
        expect(journal(`@UUID[JournalEntry.abc]{Dun and ${email}}`)).toContain(
            "data-sohl-rmn-link",
        );
    });

    it("leaves a bare URL and an email address whole", () => {
        for (const source of [
            "See https://example.org/Khelathu now.",
            "Write to Khelathu@example.org.",
        ])
            expect(foundry(source), source).not.toContain(ROMANDON_CLASS);
    });

    it("never selects the content of a raw script, style or button element", () => {
        for (const source of [
            "Before <script>Khelathi</script> after.",
            "Before <style>Khelathi</style> after.",
            "Press <button>Khelathi</button> now.",
        ])
            expect(web(source), source).not.toContain(ROMANDON_CLASS);
    });

    it("never wraps text inside a selected span again", () => {
        expect(foundry("[Khelathi Khelathu]{.name}")).toBe(
            '<p><span class="name rmn">Khelathi Khelathu</span></p>\n',
        );
        expect(foundry("[Khelathi]{.rmn}")).toBe('<p><span class="rmn">Khelathi</span></p>\n');
    });

    it("leaves a heading's id alone", () => {
        const html = web("## The Khelathi\n");
        expect(html).toContain('id="the-khelathi"');
        expect(html).toContain('<span class="rmn">Khelathi</span>');
    });

    it("leaves the book's heading attribute suffix as written", () => {
        const typst = book("## The Khelathi {#Khelathu}\n");
        expect(typst).toContain("#book-romandon[Khelathi]");
        expect(typst).not.toContain("book-romandon[Khelathu]");
        expect(typst).not.toContain("{");
    });

    it("classes the site's raw name spans", () => {
        const html = web("The road to [Khelathu]{.name} and the Khelathi host.");
        expect(html).toContain('<span class="name rmn">Khelathu</span>');
        expect(html).toContain('<span class="rmn">Khelathi</span> host');
        expect(web("[Vilerian]{.name} traders")).toContain(
            '<span class="name rmn">Vilerian</span>',
        );
    });

    it("sets a prose match in the book's hook and a name through book-span", () => {
        const typst = book("The Khelathi host reached [Khelathu]{.name}.");
        expect(typst).toContain("#book-romandon[Khelathi]");
        expect(typst).toContain('#book-span(classes: ("name", "rmn"))[Khelathu]');
        expect(book("The river runs east.")).not.toContain("book-romandon");
        expect(book("**[Khelathu]{.name}**")).toContain(
            '#strong[#book-span(classes: ("name", "rmn"))[Khelathu]]',
        );
    });

    it("declares the book's hook, which sets nothing of its own", () => {
        const preamble = bookTypstPreamble();
        expect(preamble).toContain("#let book-romandon(body) = body");
        expect(preamble).toContain('if "rmn" in classes { styled = book-romandon(styled) }');
    });

    it("selects nothing in a render with no run context", () => {
        expect(createRenderer("foundry").render("[Khelathu]{.name} and the Khelathi host")).toBe(
            '<p><span class="name">Khelathu</span> and the Khelathi host</p>\n',
        );
        expect(markdownToTypst("[Khelathu]{.name}")).toBe(
            '#book-span(classes: ("name",))[Khelathu]',
        );
    });
});
