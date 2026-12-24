/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { encodingContext } from "./helpers/encoding.js";
import { defaultMetadataCache, pinFontsFixture } from "./helpers/pinned-fonts";

/**
 * **Emphasis inside a script run is set by the script's own convention.** A
 * script note's `data.script` names its faces and its convention; `*…*` and
 * `**…**` inside a run in one of those faces render as `<em>` and `<strong>`
 * carrying the convention's class on the site and in Foundry, and as red text
 * or an overline in the book. Goldens for each target, the vocabulary's
 * findings at their `line:column`, and the checks on the faces a note lists.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import MarkdownIt from "markdown-it";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import YAML from "yaml";

import { renderBlocks } from "../engine/content-blocks.mjs";
import { renderRuns, runContext, scanRuns } from "../engine/content-scripts.mjs";
import { renderSpans } from "../engine/content-spans.mjs";
import { renderVerse } from "../engine/content-verse.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { renderFoundryMarkdown } from "../engine/helpers.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { bookTypstPreamble, markdownToTypst } from "../engine/pdf-render.mjs";
import {
    EMPHASIS_CLASSES,
    EMPHASIS_CONVENTIONS,
    checkScriptNoteFonts,
    emphasesFromRecords,
} from "../engine/script-emphasis.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, "fixtures", "script-fonts", "fonts");

/** A mapping note's record, as the content index carries it. */
const mapNote = (shortcode: string, enc: object) => ({
    type: "doc",
    shortcode,
    address: { canonical: `demo-note-doc-${shortcode}` },
    encodingDefinition: enc,
});

/** A script note's record, as the content index carries it. */
const scriptNote = (shortcode: string, script: object) => ({
    type: "skill",
    subType: "script",
    shortcode,
    address: { canonical: `demo-note-skill-${shortcode}` },
    data: { script },
});

/** A language note's record, as the content index carries it. */
const languageNote = (shortcode: string, data: object) => ({
    type: "skill",
    subType: "language",
    shortcode,
    address: { canonical: `demo-note-skill-${shortcode}` },
    data: { roman: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ", ...data },
});

/** Semaron Kuriale's letters for the words used here. */
const VYL_SEMARON = {
    name: "semaron",
    rows: [
        ["th", "\u{F0250}"],
        ["r", "\u{F023F}"],
        ["i", "\u{F0237}"],
        ["m", "\u{F023B}"],
        ["a", "\u{F0230}"],
        ["s", "\u{F0240}"],
        ["o", "\u{F023D}"],
    ],
    fonts: [{ font: "semaron-kuriale" }],
};

/** Qalezu Hand's consonants, with the vowels dropped. */
const KHEL_QALEZU = {
    name: "khel-qalezu",
    rows: [
        ["a", ""],
        ["n", "\u{1EA08}"],
        ["l", "\u{1EA00}"],
        ["g", "\u{1EA06}"],
        ["r", "\u{1EA01}"],
    ],
    fonts: [{ font: "qalezu-hand" }],
};

/** Thuravark's letters for `sorima`. */
const VYL_THURAVARK = {
    name: "vyl-thuravark",
    rows: [
        ["s", "\u{F0100}"],
        ["o", "\u{F0101}"],
        ["r", "\u{F0102}"],
        ["i", "\u{F0103}"],
        ["m", "\u{F0104}"],
        ["a", "\u{F0105}"],
    ],
    fonts: [{ font: "thuravark-carved" }],
};

const THRIMA = "\u{F0250}\u{F023F}\u{F0237}\u{F023B}\u{F0230}";
const SORIMA = "\u{F0240}\u{F023D}\u{F023F}\u{F0237}\u{F023B}\u{F0230}";
const GAR = "\u{1EA06}\u{1EA01}";
const NL = "\u{1EA08}\u{1EA00}";
/** `sorima` in Thuravark. */
const SO = "\u{F0100}\u{F0101}\u{F0102}\u{F0103}\u{F0104}\u{F0105}";
/** Two Pirzath letters, typed as the face draws them. */
const PZ = "\u{F0000}\u{F0001}";

let root: string;
let metadataCache: string;
let fonts: { url: string; sha256: string };
let ctx: ReturnType<typeof runContext>;

beforeAll(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "script-emphasis-")));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "demo" }));
    metadataCache = defaultMetadataCache(root);
    fonts = pinFontsFixture(metadataCache, FIXTURE);
    ctx = encodingContext(
        {
            rootDir: root,
            fonts,
            paths: { metadataCache },
            contentPackage: "demo",
            languages: {
                vyl: { tag: "art-x-vyl", note: "skill-vylarilng" },
                prv: { tag: "art-x-prv" },
                tar: { tag: "art-x-tar", note: "skill-tarvenilng" },
                khel: { tag: "art-x-khel" },
            },
        },
        [
            languageNote("vylarilng", { emphasis: "words", words: [] }),
            languageNote("tarvenilng", {
                emphasis: "overline",
                words: [
                    { form: "thrima", class: "n", gloss: "a song" },
                    { form: "sorima", class: "n", gloss: "a verse" },
                ],
            }),
            mapNote("vylsemaron", VYL_SEMARON),
            mapNote("romanmap", { name: "roman", fonts: ["semaron-kuriale"], rows: [["a", "a"]] }),
            mapNote("pirzathmap", { name: "pirzath", fonts: ["pirzath-hand-lifted"], rows: [] }),
            mapNote("khelqalezu", KHEL_QALEZU),
            mapNote("vylthuravark", VYL_THURAVARK),
            scriptNote("semaronscrpt", { fonts: ["semaron-kuriale"], emphasis: "rubric" }),
            scriptNote("qalezuscrpt", { fonts: ["qalezu-hand"], emphasis: "overline" }),
            scriptNote("pirzathscrpt", {
                fonts: ["pirzath-hand-lifted"],
                emphasis: "overline",
            }),
        ],
    );
});

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const SEMARON_RUN = "lang=en font=semaron-kuriale enc=semaron";
const SEMARON = `${SEMARON_RUN}`;
const VYLARI = "lang=vyl font=semaron-kuriale enc=semaron";
const TARVENI = "lang=tar font=semaron-kuriale enc=semaron";
const QALEZU = "lang=en font=qalezu-hand enc=khel-qalezu";
const THURAVARK = "lang=en font=thuravark-carved enc=vyl-thuravark";

const errors = (source: string) =>
    scanRuns(source, ctx).errors.map(
        (error: { line: number; column: number; message: string }) =>
            `${error.line}:${error.column}: ${error.message}`,
    );

describe("the conventions", () => {
    it("are rubric and overline, each with its class", () => {
        expect(EMPHASIS_CONVENTIONS).toEqual(["rubric", "overline"]);
        expect(EMPHASIS_CLASSES).toEqual({ rubric: "emph-rubric", overline: "emph-overline" });
    });

    it("are read from each script note, both levels from its one convention", () => {
        expect(
            emphasesFromRecords([
                scriptNote("a", { fonts: ["f", "g"], emphasis: "rubric" }),
                scriptNote("b", { fonts: ["h"], emphasis: "overline" }),
                { type: "skill", subType: "language", data: { script: { fonts: ["x"] } } },
            ]),
        ).toEqual(
            new Map([
                ["f", { em: "rubric", strong: "rubric" }],
                ["g", { em: "rubric", strong: "rubric" }],
                ["h", { em: "overline", strong: "overline" }],
            ]),
        );
    });

    it("keep the first note's claim on a face two notes list", () => {
        expect(
            emphasesFromRecords([
                scriptNote("a", { fonts: ["f"], emphasis: "rubric" }),
                scriptNote("b", { fonts: ["f"], emphasis: "overline" }),
            ]).get("f"),
        ).toEqual({ em: "rubric", strong: "rubric" });
    });
});

describe("emphasis in a script run is accepted", () => {
    it.each([
        ["a span", `[thrima *sorima*]{${SEMARON}}`],
        ["strong emphasis in a span", `[thrima **sorima**]{${SEMARON}}`],
        ["both levels at once", `[***sorima*** thrima]{${SEMARON}}`],
        ["a div", [`::: {${SEMARON}}`, "thrima *sorima*", "", "**thrima**", ":::"].join("\n")],
        ["a verse", [":::verse {" + QALEZU + "}", "gar *nal*", "  **gar**", ":::"].join("\n")],
        ["a face whose script states no convention", `[*sorima*]{${THURAVARK}}`],
        ["emphasis written with underscores", `[thrima _sorima_]{${SEMARON}}`],
        ["strong emphasis written with underscores", `[thrima __sorima__]{${SEMARON}}`],
        ["a mix of stars and underscores", `[_thrima_ **sorima**]{${SEMARON}}`],
        ["literal native codage", `[*⟦U+F0250 U+F023F U+F0237 U+F023B U+F0230⟧*]{${SEMARON}}`],
    ])("in %s", (_, source) => {
        expect(errors(source)).toEqual([]);
    });

    it("reads an unpaired or escaped star as a character the map spells", () => {
        expect(errors(`[thrima \\*sorima*]{${SEMARON}}`)).toEqual([
            '1:10: "*" (U+002A) is not in the `semaron` encoding',
            '1:17: "*" (U+002A) is not in the `semaron` encoding',
        ]);
    });

    it("reads an escaped or unpaired underscore as a character the map spells", () => {
        expect(errors(`[thrima \\_sorima_]{${SEMARON}}`)).toEqual([
            '1:10: "_" (U+005F) is not in the `semaron` encoding',
            '1:17: "_" (U+005F) is not in the `semaron` encoding',
        ]);
    });

    it("checks the text between the stars against the face, at the character", () => {
        expect(errors(`[thrima *sorimak*]{${SEMARON}}`)).toEqual([
            "1:16: `k` encodes to U+006B in `semaron`, which the font `semaron-kuriale` does not draw",
        ]);
    });
});

describe("emphasis that is still a finding", () => {
    it.each([
        [
            "a strikethrough in a face",
            `[a ~~b~~ c]{${SEMARON}}`,
            [
                `1:4: text marked \`${SEMARON_RUN}\` takes emphasis only as \`*…*\`, \`_…_\`, \`**…**\` or \`__…__\``,
            ],
        ],
        [
            "emphasis in a declared language with no face",
            "[a *b* c]{lang=prv}",
            ["1:4: a span in non-English language `prv` holds no bold or italic markup"],
        ],
        [
            "emphasis in a generic family",
            "[a *b* c]{font=serif}",
            ["1:4: text marked `font=serif enc=default` is plain text and holds no emphasis"],
        ],
        [
            "an encoding refuses an incompatible ordinary typeface",
            "[abc]{enc=roman lang=en font=serif}",
            ["1:30: `serif` is not a font of the encoding `roman`; it serves `semaron-kuriale`"],
        ],
    ])("%s", (_, source, expected) => {
        expect(errors(source)).toEqual(expected);
    });
});

describe("a language's own convention", () => {
    it("is a finding at each emphasis where the language marks it with a word", () => {
        expect(errors(`[thrima *sorima* **thrima**]{${VYLARI}}`)).toEqual([
            "1:9: a span in non-English language `vyl` holds no bold or italic markup",
            "1:18: a span in non-English language `vyl` holds no bold or italic markup",
        ]);
        expect(errors("[a *b* _c_]{lang=vyl}")).toEqual([
            "1:4: a span in non-English language `vyl` holds no bold or italic markup",
            "1:8: a span in non-English language `vyl` holds no bold or italic markup",
        ]);
    });

    it("overrides the script's, and a tongue that states none takes the script's", () => {
        const render = (source: string) =>
            renderRuns(source, ctx, undefined, { target: "foundry" }).markdown;
        expect(render(`::: {${TARVENI}}\nthrima *sorima*\n:::`)).toBe(
            `::: {lang=art-x-tar .script .script-block .hl-semaron-kuriale}\n${THRIMA} <em class="emph-overline">${SORIMA}</em>\n:::`,
        );
        expect(render(`[thrima *sorima*]{${SEMARON}}`)).toBe(
            `[${THRIMA} <em class="emph-rubric">${SORIMA}</em>]{lang=en .script .hl-semaron-kuriale}`,
        );
    });

    it("sets underscore emphasis exactly as the star forms", () => {
        const render = (source: string) =>
            renderRuns(source, ctx, undefined, { target: "foundry" }).markdown;
        expect(render(`[thrima _sorima_]{${SEMARON}}`)).toBe(
            render(`[thrima *sorima*]{${SEMARON}}`),
        );
        expect(render(`[thrima __sorima__]{${SEMARON}}`)).toBe(
            render(`[thrima **sorima**]{${SEMARON}}`),
        );
        expect(render(`[thrima __sorima__]{${SEMARON}}`)).toContain(
            `<strong class="emph-rubric">${SORIMA}</strong>`,
        );
    });

    it("leaves a Vylari run with a finding as written", () => {
        const source = `[thrima *sorima*]{${VYLARI}}`;
        expect(renderRuns(source, ctx).markdown).toBe(source);
    });
});

const LTR = `Said [thrima *sorima*]{${SEMARON}} once.`;
const STRONG = `Said [thrima **sorima**]{${SEMARON}} once.`;
const OVER = `Said [gar *nal*]{${QALEZU}} once.`;
const MIXED = `[*⟦U+F0000 U+F0001⟧* **⟦U+F0000 U+F0001⟧**]{lang=en enc=pirzath font=pirzath-hand-lifted}`;
const PLAIN = `[*sorima* **sorima**]{${THURAVARK}}`;
const ROMAN = "Roman *stays* **as** written, [and *here*]{lang=en}.";
const DIV = [`::: {${SEMARON}}`, "thrima *sorima*", ":::"].join("\n");
const VERSE = [":::verse {" + QALEZU + "}", "gar **nal**", ":::"].join("\n");

describe("renderRuns, goldens", () => {
    const render = (source: string, target = "site") =>
        renderRuns(source, ctx, undefined, { target: target as "site" }).markdown;

    it("writes a rubric script's emphasis as a classed em and strong", () => {
        expect(render(LTR, "foundry")).toBe(
            `Said [${THRIMA} <em class="emph-rubric">${SORIMA}</em>]{lang=en .script .hl-semaron-kuriale} once.`,
        );
        expect(render(STRONG, "foundry")).toBe(
            `Said [${THRIMA} <strong class="emph-rubric">${SORIMA}</strong>]{lang=en .script .hl-semaron-kuriale} once.`,
        );
    });

    it("writes an overline script's emphasis with the overline class", () => {
        expect(render(OVER, "foundry")).toBe(
            `Said [${GAR} <em class="emph-overline">${NL}</em>]{lang=en .script .hl-qalezu-hand} once.`,
        );
    });

    it("gives both levels the script convention", () => {
        expect(render(MIXED, "foundry")).toBe(
            `[<em class="emph-overline">\u{E0112}${PZ}\u{E0113}</em> <strong class="emph-overline">\u{E0112}${PZ}\u{E0113}</strong>]{lang=en .script .hl-pirzath-hand-lifted}`,
        );
    });

    it("leaves a script's emphasis classless where its note states no convention", () => {
        expect(render(PLAIN, "foundry")).toBe(
            `[<em>${SO}</em> <strong>${SO}</strong>]{lang=en .script .hl-thuravark-carved}`,
        );
    });

    it("leaves emphasis outside a script run as written", () => {
        expect(render(ROMAN)).toBe(ROMAN);
    });

    it("sets a div's and a verse's emphasis line by line", () => {
        expect(render(DIV, "foundry")).toBe(
            [
                "::: {lang=en .script .script-block .hl-semaron-kuriale}",
                `${THRIMA} <em class="emph-rubric">${SORIMA}</em>`,
                ":::",
            ].join("\n"),
        );
        const pair = [
            ...renderRuns(VERSE, ctx, undefined, { target: "foundry" }).verses.values(),
        ][0];
        expect(pair.model.groups[0].lines[0]).toMatchObject({
            text: `${GAR} <strong class="emph-overline">${NL}</strong>`,
            romanText: "gar **nal**",
        });
    });

    it("drops a classless emphasis in the book, where the face has only its Regular", () => {
        expect(render(PLAIN, "book")).toBe(`[${SO} ${SO}]{lang=en .script .hl-thuravark-carved}`);
        expect(render(LTR, "book")).toBe(render(LTR, "foundry"));
    });
});

describe("the site", () => {
    const md = new MarkdownIt({ html: true });
    const site = (source: string) =>
        md.render(
            renderSpans(
                renderVerse(
                    renderBlocks(
                        renderRuns(source, ctx, undefined, { target: "site" }).markdown,
                        "web",
                    ).markdown,
                ).markdown,
            ).markdown,
        );

    it.each([
        ["emph", "*"],
        ["strong", "**"],
    ])("sets .%s like Markdown in an English face run", (name, mark) => {
        expect(site(`[thrima [sorima]{.${name}}]{${SEMARON}}`)).toBe(
            site(`[thrima ${mark}sorima${mark}]{${SEMARON}}`),
        );
    });

    it("renders a rubric run's emphasis as a classed em", () => {
        expect(site(LTR)).toContain(
            `<span class="script hl-semaron-kuriale" lang="en" data-pagefind-ignore="true">${THRIMA} <em class="emph-rubric">${SORIMA}</em></span>`,
        );
    });

    it("renders an overline run's strong emphasis as a classed strong", () => {
        expect(site(VERSE)).toContain(`${GAR} <strong class="emph-overline">${NL}</strong>`);
    });

    it("renders a script with no convention as a bare em", () => {
        expect(site(PLAIN)).toContain(`<em>${SO}</em> <strong>${SO}</strong>`);
    });

    it("leaves roman emphasis bare", () => {
        expect(site(ROMAN)).toContain("Roman <em>stays</em> <strong>as</strong> written");
    });
});

describe("Foundry", () => {
    const foundry = (source: string) =>
        renderFoundryMarkdown(source, undefined, undefined, undefined, undefined, ctx);

    it("renders each convention's class on the element", () => {
        expect(foundry(LTR)).toBe(
            `<p>Said <span class="script hl-semaron-kuriale" lang="en">${THRIMA} <em class="emph-rubric">${SORIMA}</em></span> once.</p>\n`,
        );
        expect(foundry(OVER)).toContain(`<em class="emph-overline">${NL}</em>`);
        expect(foundry(DIV)).toContain(`${THRIMA} <em class="emph-rubric">${SORIMA}</em>`);
    });
});

describe("Typst", () => {
    const typst = (source: string) => markdownToTypst(source, { runs: ctx });

    it.each([
        ["emph", "*"],
        ["strong", "**"],
    ])("sets .%s like Markdown in each English face in the book", (name, mark) => {
        for (const attrs of [SEMARON, QALEZU, THURAVARK]) {
            const word = attrs === QALEZU ? "gar" : "sorima";
            expect(typst(`[${word} [${word}]{.${name}}]{${attrs}}`)).toBe(
                typst(`[${word} ${mark}${word}${mark}]{${attrs}}`),
            );
        }
    });

    it("sets a rubric in the book's rubric ink", () => {
        expect(typst(LTR)).toContain(
            `#book-span(classes: ("script", "hl-semaron-kuriale"), lang: "en")[${THRIMA} #text(fill: book-rubric)[${SORIMA}]]`,
        );
        expect(typst(STRONG)).toContain(`#text(fill: book-rubric)[${SORIMA}]`);
    });

    it("sets an overline with Typst's own overline", () => {
        expect(typst(OVER)).toContain(
            `#book-span(classes: ("script", "hl-qalezu-hand"), lang: "en")[${GAR} #overline[${NL}]]`,
        );
    });

    it("sets a verse's emphasis by its convention", () => {
        expect(typst(VERSE)).toContain(`${GAR} #overline[${NL}]`);
    });

    it("sets a script with no convention plain", () => {
        expect(typst(PLAIN)).toContain(
            `#book-span(classes: ("script", "hl-thuravark-carved"), lang: "en")[${SO} ${SO}]`,
        );
    });

    it("defines the rubric ink once in the preamble", () => {
        expect(bookTypstPreamble(ctx)).toMatch(/^#let book-rubric = rgb\("#[0-9a-f]{6}"\)$/m);
    });

    it("reads no other tag, and no closing tag it did not open", () => {
        const out = typst('Roman <em>x</em>, <em class="name">y</em> and </strong>.');
        expect(out).not.toContain("#emph[");
        expect(out).not.toContain("book-rubric");
        expect(out).not.toContain("#overline[");
    });
});

/** A note as the lint reads it, its YAML written out so positions are real. */
const noteOf = (file: string, fm: object) => ({
    file,
    fm,
    raw: `---\n${YAML.stringify(fm)}---\n`,
});
const located = (findings: Array<{ line?: number; column?: number; message: string }>) =>
    findings.map((finding) => `${finding.line}:${finding.column}: ${finding.message}`);

const skill = (subType: string, script: object, shortcode = "semaronscrpt") =>
    noteOf(`${shortcode}.md`, {
        type: "skill",
        subType,
        shortcode,
        name: { full: "Semaron Script" },
        data: { script },
    });

const lint = (note: ReturnType<typeof noteOf>, index?: object) =>
    located(
        lintNote(note, {
            schemas: { ...ENGINE_NOTE_SCHEMAS, ...NOTE_SCHEMAS },
            vocabulary: NOTE_VOCABULARY,
            ...(index ? { index } : {}),
        }).filter((finding: { message: string }) => finding.message.includes("data.script")),
    );

describe("`data.script` in the note lint", () => {
    it("accepts a script note's faces and its convention", () => {
        expect(lint(skill("script", { fonts: ["semaron-kuriale"], emphasis: "rubric" }))).toEqual(
            [],
        );
        expect(
            lint(
                skill("script", {
                    fonts: ["pirzath-hand"],
                    emphasis: "overline",
                }),
            ),
        ).toEqual([]);
    });

    it("refuses a convention the build does not know, at its value", () => {
        expect(lint(skill("script", { fonts: ["semaron-kuriale"], emphasis: "rubrik" }))).toEqual([
            '11:15: `data.script.emphasis` should be `rubric` or `overline`, but reads "rubrik". Did you mean "rubric"?',
        ]);
        expect(
            lint(
                skill("script", {
                    fonts: ["semaron-kuriale"],
                    emphasis: "rubric",
                    strongEmphasis: "bold",
                }),
            ),
        ).toEqual([
            '12:5: "strongEmphasis" is not a key of `data.script`; it takes only `fonts`, `emphasis`, `direction`',
        ]);
    });

    it("refuses a key it does not declare, and a missing face list or convention", () => {
        expect(
            lint(skill("script", { fonts: ["semaron-kuriale"], emphasis: "rubric", colour: "x" })),
        ).toEqual([
            '12:5: "colour" is not a key of `data.script`; it takes only `fonts`, `emphasis`, `direction`',
        ]);
        expect(lint(skill("script", { emphasis: "rubric" }))).toEqual([
            "8:3: `data.script` must state `fonts` — list of installed faces' slugs",
        ]);
        expect(lint(skill("script", { fonts: ["semaron-kuriale"] }))).toEqual([
            "8:3: `data.script` must state `emphasis` — `rubric` or `overline`",
        ]);
    });

    it("refuses `data.script` on a skill that is not a script", () => {
        expect(lint(skill("language", { fonts: ["semaron-kuriale"], emphasis: "rubric" }))).toEqual(
            [
                "8:3: `data.script` states a script's faces and emphasis, and this note's `subType` is not `script`",
            ],
        );
    });

    it("refuses an empty list, a generic family and a face listed twice", () => {
        expect(lint(skill("script", { fonts: [], emphasis: "rubric" }))).toEqual([
            "9:12: `data.script.fonts` is empty; a script lists each face it is written in",
        ]);
        expect(lint(skill("script", { fonts: ["serif"], emphasis: "rubric" }))).toEqual([
            "10:9: `data.script.fonts[0]` is `serif`, a generic family; a script lists the faces it is written in",
        ]);
        expect(
            lint(
                skill("script", {
                    fonts: ["semaron-kuriale", "semaron-kuriale"],
                    emphasis: "rubric",
                }),
            ),
        ).toEqual([
            "11:9: `data.script.fonts[1]` lists the font `semaron-kuriale` a second time; the first is `data.script.fonts[0]`",
        ]);
    });

    it("refuses a face another script note lists", () => {
        const other = skill(
            "script",
            { fonts: ["semaron-kuriale"], emphasis: "overline" },
            "othrscrpt",
        );
        const note = skill("script", { fonts: ["semaron-kuriale"], emphasis: "rubric" });
        expect(lint(note, { notes: [note, other] })).toEqual([
            "10:9: `data.script.fonts[0]` is `semaron-kuriale`, which othrscrpt.md also lists; a face belongs to one script",
        ]);
    });
});

describe("the faces a script note lists", () => {
    it("are installed faces", () => {
        expect(
            located(
                checkScriptNoteFonts(
                    skill("script", {
                        fonts: ["semaron-kuriale", "qalezu-hnad"],
                        emphasis: "rubric",
                    }),
                    ctx,
                ),
            ),
        ).toEqual([
            "11:9: `qalezu-hnad` is not a font: `data.script.fonts[1]` names an installed face; did you mean `qalezu-hand`?",
        ]);
    });

    it("name the fonts package where none is installed", () => {
        expect(
            located(
                checkScriptNoteFonts(
                    skill("script", { fonts: ["semaron-kuriale"], emphasis: "rubric" }),
                    {
                        faces: new Map(),
                    },
                ),
            ),
        ).toEqual([
            "10:9: `semaron-kuriale` is not a font: `data.script.fonts[0]` names a face of the fonts, which this package does not pin under `fonts`",
        ]);
    });
});
