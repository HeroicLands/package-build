// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, it } from "vitest";
import { noteInfobox } from "../engine/infobox.mjs";
import { renderSitePage, siteBodyRenderer } from "../engine/site-page.mjs";
import { createSiteTheme } from "../engine/site-theme.mjs";
import { internalLinks, pruneGenerated, splitContent } from "../engine/site-reach.mjs";

const theme = createSiteTheme({ site: { title: "Demo", baseURL: "https://example.org/" } });
it("renders title and description apostrophes consistently with headings", () => {
    const content = siteBodyRenderer({})("## The Sun’s Word and the Keepers'");
    const html = theme.render({
        kind: "page",
        title: "K'ich'chik",
        url: "/x/",
        params: {
            type: "culture",
            description: "The people's story",
            infoboxes: [
                noteInfobox({
                    type: "culture",
                    name: { full: "K'ich'chik", kl: ["k'ich'chik", "s'ela"] },
                }),
            ],
        },
        content,
    });
    expect(html).toContain("<title>K’ich’chik — Demo</title>");
    expect(html).toContain('<meta name="description" content="The people’s story">');
    expect(html).toContain("<h1>K’ich’chik</h1>");
    expect(html).toContain('<p class="hero-tagline">The people’s story</p>');
    expect(html).toMatch(/<dt>Name<\/dt>\s*<dd>\s*K’ich’chik\s*<\/dd>/);
    expect(html).toMatch(/<dt>Other names<\/dt>\s*<dd>\s*S’ela\s*<\/dd>/);
    expect(html).toContain(">The Sun’s Word and the Keepers’</h2>");
});
it("omits unreachable generated sections and their table-of-contents entries", () => {
    const generated =
        '<h2 id="within">Within</h2>\n<p><a href="/hidden/">Hidden</a></p>\n<h2 id="events">Events</h2>\n<p><a href="/kept/">Kept</a></p>';
    const content =
        '<h2 id="one">One</h2><p>A</p><h2 id="two">Two</h2><p>B</p><h2 id="three">Three</h2><p>C</p><h2 id="four">Four</h2><p>D</p>' +
        pruneGenerated(generated, (href: string) => href === "/hidden/");
    const html = theme.render({
        kind: "page",
        title: "Example",
        url: "/example/",
        params: {},
        content,
    });
    expect(html).not.toContain('id="within"');
    expect(html).not.toContain('href="#within"');
    expect(html).toContain('id="events"');
    expect(html).toContain('href="#events"');
});
it("renders proper other names without repeating the page title", () => {
    const box = noteInfobox({
        type: "culture",
        name: { full: "Kelwanuk", kl: ["kelwanuk", "osetakona"] },
    });
    const html = theme.render({
        kind: "page",
        title: "Kelwanuk",
        url: "/x/",
        params: { type: "culture", infoboxes: [box] },
        content: "<p>Body.</p>",
    });
    expect(html).toContain("Osetakona");
    expect(html).not.toContain("kelwanuk, osetakona");
    expect(html).not.toContain("Kelwanuk, Osetakona");
});
it("renders generated sections as second level headings", () => {
    const page = {
        file: "note.md",
        body: "## Authored\n\nText.",
        bodyLine: 1,
        fm: { type: "lore", name: { full: "Example" } },
        slug: "example",
        base: "note.md",
        url: "/example/",
    };
    const sqlTables = new Map([
        [
            "note.md",
            Object.assign([], {
                generated: ["within", "chronology", "settlements", "events", "accounts"]
                    .map((id) => `# ${id[0].toUpperCase() + id.slice(1)} {#${id}}\n\nSome text.`)
                    .join("\n\n"),
                lexical: [
                    {
                        slug: "dictionary",
                        heading: "Dictionary",
                        aliases: ["dictionary"],
                        result: {
                            columns: ["name", "senses", "usage"],
                            rows: [{ name: "alpha", senses: [{ text: "a word" }], usage: "" }],
                        },
                        options: {},
                    },
                    {
                        slug: "glossary",
                        heading: "Glossary",
                        aliases: ["glossary"],
                        result: {
                            columns: ["name", "senses", "usage"],
                            rows: [{ name: "beta", senses: [{ text: "another word" }], usage: "" }],
                        },
                        options: {},
                    },
                ],
            }),
        ],
    ]);
    const rendered = renderSitePage(page, {
        index: {},
        foreign: { index: new Map() },
        config: { contentPackage: "demo" },
        sqlTables,
    });
    const content = siteBodyRenderer({})(rendered.markdown);
    const html = theme.render({
        kind: "page",
        title: "Example",
        url: "/example/",
        params: {},
        content,
    });
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    for (const id of ["within", "chronology", "settlements", "events", "accounts"])
        expect(html).toContain(`<h2 id="${id}">`);
    expect(html).toContain('<h2 id="dictionary">');
    expect(html).toContain('<h2 id="glossary">');
    expect(html).toMatch(/<h3[^>]*>A<\/h3>/);
    expect(html).toMatch(/<h3[^>]*>B<\/h3>/);
});

it("keeps authored and generated main headings beside each other", () => {
    const markdown =
        "# Appearance {#appearance}\n\n## Details {#details}\n\nText.\n\n<!--generated-sections-->\n\n## Events {#events}\n\nText.";
    const html = siteBodyRenderer({})(markdown);
    expect(html).toContain('<h2 id="appearance">');
    expect(html).toContain('<h3 id="details">');
    expect(html).toContain('<h2 id="events">');
    expect(html).not.toContain("<h1");
});

it.each([false, true])(
    "keeps authored sections beside inserted sections with appended sections=%s",
    (appended) => {
        const page = {
            file: "polity.md",
            body: "## History {#history}\n\nText.\n\n## Settlements {#settlements}\n\nIntro.\n\n## Life {#life}\n\n[An authored link](/kept/).\n\n## Customs {#customs}\n\nText.",
            bodyLine: 1,
            fm: { type: "affiliation", name: { full: "A Polity" } },
            slug: "polity",
            base: "polity.md",
            url: "/polity/",
        };
        const sqlTables = new Map([
            [
                "polity.md",
                Object.assign([], {
                    declared: [
                        { slug: "settlements", heading: "Settlements", markdown: "A settlement." },
                        { slug: "governed", heading: "Governed places", markdown: "A place." },
                    ],
                    ...(appended ?
                        {
                            generated: "# Events {#events}\n\nAn event.",
                            lexical: [
                                {
                                    slug: "dictionary",
                                    heading: "Dictionary",
                                    aliases: ["dictionary"],
                                    result: {
                                        columns: ["name", "senses", "usage"],
                                        rows: [
                                            {
                                                name: "alpha",
                                                senses: [{ text: "a word" }],
                                                usage: "",
                                            },
                                        ],
                                    },
                                    options: {},
                                },
                            ],
                        }
                    :   {}),
                }),
            ],
        ]);
        const rendered = renderSitePage(page, {
            index: {},
            foreign: { index: new Map() },
            config: { contentPackage: "demo" },
            sqlTables,
        });
        const content = siteBodyRenderer({})(rendered.markdown);
        const html = theme.render({
            kind: "page",
            title: "A Polity",
            url: "/polity/",
            params: {},
            content,
        });
        for (const slug of ["history", "settlements", "life", "customs", "governed"]) {
            expect(content).toContain(`<h2 id="${slug}">`);
            expect(html).toContain(`href="#${slug}"`);
        }
        if (appended) {
            expect(content).toContain('<h2 id="events">');
            expect(content).toContain('<h2 id="dictionary">');
            expect(content).toMatch(/<h3[^>]*>A<\/h3>/);
        }
        expect(content).not.toContain("<h1");
        expect(content).not.toContain("site-declared-heading");
        expect(internalLinks(splitContent(content).authored, "/polity/", "/")).toContain("/kept/");
    },
);

it("keeps a real authored H1 and its H2 children above an inserted section", () => {
    const page = {
        file: "district.md",
        body: "# History {#history}\n\n## Details {#details}\n\nText.",
        bodyLine: 1,
        fm: { type: "affiliation", name: { full: "A District" } },
        slug: "district",
        base: "district.md",
        url: "/district/",
    };
    const sqlTables = new Map([
        [
            "district.md",
            Object.assign([], {
                declared: [
                    { slug: "settlements", heading: "Settlements", markdown: "A settlement." },
                ],
            }),
        ],
    ]);
    const result = renderSitePage(page, {
        index: {},
        foreign: { index: new Map() },
        config: { contentPackage: "demo" },
        sqlTables,
    });
    const content = siteBodyRenderer({})(result.markdown);
    expect(content).toContain('<h2 id="history">');
    expect(content).toContain('<h3 id="details">');
    expect(content).toContain('<h2 id="settlements">');
    expect(content).not.toContain("<h1");
});

it("keeps authored sections beside declared and lexical sections without an appended event view", () => {
    const page = {
        file: "polity-lexical.md",
        body: "## History {#history}\n\nText.\n\n## Life {#life}\n\n[An authored link](/kept/).\n\n## Customs {#customs}\n\nText.",
        bodyLine: 1,
        fm: { type: "affiliation", name: { full: "A Polity" } },
        slug: "polity-lexical",
        base: "polity-lexical.md",
        url: "/polity-lexical/",
    };
    const sqlTables = new Map([
        [
            "polity-lexical.md",
            Object.assign([], {
                declared: [
                    { slug: "settlements", heading: "Settlements", markdown: "A settlement." },
                ],
                lexical: [
                    {
                        slug: "dictionary",
                        heading: "Dictionary",
                        aliases: ["dictionary"],
                        result: {
                            columns: ["name", "senses", "usage"],
                            rows: [{ name: "alpha", senses: [{ text: "a word" }], usage: "" }],
                        },
                        options: {},
                    },
                ],
            }),
        ],
    ]);
    const result = renderSitePage(page, {
        index: {},
        foreign: { index: new Map() },
        config: { contentPackage: "demo" },
        sqlTables,
    });
    const content = siteBodyRenderer({})(result.markdown);
    const html = theme.render({
        kind: "page",
        title: "A Polity",
        url: "/polity-lexical/",
        params: {},
        content,
    });
    for (const slug of ["history", "life", "customs", "settlements", "dictionary"]) {
        expect(content).toContain(`<h2 id="${slug}">`);
        expect(html).toContain(`href="#${slug}"`);
    }
    expect(content).toMatch(/<h3[^>]*>A<\/h3>/);
    expect(content).not.toContain("site-lexical-heading");
    expect(internalLinks(splitContent(content).authored, "/polity-lexical/", "/")).toContain(
        "/kept/",
    );
});
it("uses the same quotes throughout display text while keeping search names unchanged", () => {
    const other = createSiteTheme({ site: { title: "Demo's", baseURL: "https://example.org/" } });
    const html = other.render({
        kind: "page",
        title: "The 'Old' Road",
        url: "/x/",
        params: { description: "rock 'n' roll" },
        content: "<p>Body.</p>",
    });
    expect(html).toContain("<h1>The ‘Old’ Road</h1>");
    expect(html).toContain("rock ’n’ roll");
    expect(html).toContain("Demo’s");
});

it("uses the same terminal apostrophe in body and page title", () => {
    const title = "The Keepers'.";
    const html = theme.render({
        kind: "page",
        title,
        url: "/keepers/",
        params: {},
        content: siteBodyRenderer({})(`## ${title}`),
    });
    expect(html).toContain("<h1>The Keepers’.</h1>");
    expect(html).toContain(">The Keepers’.</h2>");
    expect(siteBodyRenderer({})("The Keepers'\n\nAnother paragraph.")).toContain("The Keepers’");
});
