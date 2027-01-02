/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The `spoiler` spellings read as the `secret` and `gm` names: each parser, the
 * frontmatter readers, the tag test, the SQL `tags` column and the lint that
 * counts the `secret` spelling. The same body renders the same bytes for
 * Foundry, the web and the book in either spelling.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import YAML from "yaml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildCompileCorpus } from "../engine/compile-corpus.mjs";
import { renderWithheldSections, scanBlocks } from "../engine/content-blocks.mjs";
import { createRenderer } from "../engine/content-render.mjs";
import { expandContentTables } from "../engine/content-tables.mjs";
import { parseExtensionAttributes } from "../engine/extension-attributes.mjs";
import { foundryIdentities } from "../engine/foundry-entries.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { splitHeadingAttributes } from "../engine/heading-attributes.mjs";
import { parseMarkdownFile } from "../engine/helpers.mjs";
import { buildPages, splitPages } from "../engine/journals.mjs";
import { readMatter } from "../engine/note-matter.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { NOTE_VOCABULARY, declaredTags, isGmNote } from "../engine/note-vocabulary.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { isErrorFinding } from "../engine/reference-warnings.mjs";
import {
    SPOILER_FLAG_PATHS,
    flaggedSpoiler,
    normalizeSpoilerFrontmatter,
    secretSpellingsInFrontmatter,
    spoilerKeyConflicts,
} from "../engine/spoiler-aliases.mjs";
import { secretSpellingsInBody } from "../engine/spoiler-spellings.mjs";
import { prepareTreeSqlTables } from "../engine/sql-tables.mjs";
import { parseWikilink } from "../engine/wikilink-syntax.mjs";

describe("the spoiler class", () => {
    it("reads as .spoiler in the shared attribute grammar", () => {
        expect(parseExtensionAttributes(".spoiler").classes).toEqual(["spoiler"]);
        expect(parseExtensionAttributes(".secret").classes).toEqual(["spoiler"]);
        expect(parseExtensionAttributes("#a .wide .spoiler").classes).toEqual(["wide", "spoiler"]);
    });

    it("is a duplicate beside .secret", () => {
        const parsed = parseExtensionAttributes(".secret .spoiler");
        expect(parsed.classes).toEqual(["spoiler"]);
        expect(parsed.problems).toEqual([
            "classes .secret and .spoiler are two spellings of one class",
        ]);
        expect(parseExtensionAttributes(".secret .secret").problems).toEqual([
            "class .secret is written twice",
        ]);
    });

    it("reads as .spoiler on a heading", () => {
        expect(splitHeadingAttributes("The Cellar {#cellar .spoiler}")).toEqual(
            splitHeadingAttributes("The Cellar {#cellar .secret}"),
        );
    });

    it("reads as .spoiler on a link", () => {
        expect(
            parseWikilink("place-harbor|the harbor", "[[place-harbor|the harbor]]{.spoiler}")
                .attributes?.classes,
        ).toEqual(["spoiler"]);
    });
});

describe("the spoiler block", () => {
    it("opens a secret block, bare and titled", () => {
        const spoiler = scanBlocks(':::spoiler\nA.\n:::\n\n:::spoiler {title="T"}\nB.\n:::\n');
        const secret = scanBlocks(':::secret\nA.\n:::\n\n:::secret {title="T"}\nB.\n:::\n');
        expect(spoiler).toEqual(secret);
        expect(spoiler.blocks.map((block) => block.name)).toEqual(["spoiler", "spoiler"]);
    });

    it("reads both div class spellings alike", () => {
        expect(scanBlocks("::: {.spoiler}\nA.\n:::\n")).toEqual(
            scanBlocks("::: {.secret}\nA.\n:::\n"),
        );
    });

    it("reports an unclosed spoiler block as an unsafe secret", () => {
        expect(scanBlocks(":::secret\nA.\n").unsafeSpoilers).toEqual([{ line: 1, column: 1 }]);
    });
});

/** Each construct, in its `secret` spelling. */
const BODIES: Record<string, string> = {
    block: ':::secret\nThe ledger is forged.\n:::\n\n:::secret {title="For the GM"}\nThe clerk.\n:::\n\n::: {.secret}\nA seal.\n:::\n',
    heading: "# The Taproom {#taproom}\n\nAle.\n\n# The Cellar {#cellar .secret}\n\nContraband.\n",
    span: "# Keys {#keys}\n\nThe key is [under the stair]{.secret}, the map [in the chest]{#chest .secret}.\n",
};

/** A body with every `secret` spelling written as `spoiler`. */
const toSpoiler = (body: string) =>
    body.replaceAll(":::secret", ":::spoiler").replaceAll(".secret", ".spoiler");

describe.each(Object.keys(BODIES))("the %s construct in either spelling", (id) => {
    const secret = BODIES[id];
    const spoiler = toSpoiler(secret);

    it("is written differently", () => {
        expect(spoiler).not.toBe(secret);
    });

    it("renders the same Foundry pages", () => {
        const pages = (body: string) =>
            JSON.stringify(buildPages(splitPages(body), "aaaaaaaaaaaaaaaa", "Note", []));
        expect(pages(spoiler)).toBe(pages(secret));
    });

    it("renders the same web HTML", () => {
        const web = (body: string) =>
            createRenderer("web").render(renderWithheldSections(body), {});
        expect(web(spoiler)).toBe(web(secret));
    });

    it("renders the same book source", () => {
        expect(markdownToTypst(spoiler)).toBe(markdownToTypst(secret));
    });
});

describe("the spoiler key", () => {
    it("normalizes legacy flags without changing unrelated secret keys", () => {
        const input = { data: { seat: { ref: "p", secret: true }, notes: { secret: "fact" } } };
        expect(normalizeSpoilerFrontmatter(input)).toEqual({
            data: { seat: { ref: "p", spoiler: true }, notes: { secret: "fact" } },
        });
    });
    it("reads as spoiler in a reference, a standing and a home", () => {
        expect(
            normalizeSpoilerFrontmatter({
                type: "place",
                data: {
                    government: { ref: "affiliation-x", spoiler: true },
                    affiliations: { guild: { rank: 1, spoiler: true, office: "Clerk" } },
                    homes: [{ spoiler: true, ref: "place-y" }],
                },
            }),
        ).toEqual({
            type: "place",
            data: {
                government: { ref: "affiliation-x", spoiler: true },
                affiliations: { guild: { rank: 1, spoiler: true, office: "Clerk" } },
                homes: [{ spoiler: true, ref: "place-y" }],
            },
        });
    });

    it("keeps the key's written position, so the map serializes as a secret one does", () => {
        const spoiler = normalizeSpoilerFrontmatter({
            data: { seat: { spoiler: true, ref: "p" } },
        });
        expect(JSON.stringify(spoiler)).toBe(
            JSON.stringify({ data: { seat: { spoiler: true, ref: "p" } } }),
        );
    });

    it("returns frontmatter without a legacy spelling unchanged", () => {
        const fm = { type: "lore", tags: ["gm"], data: { seat: { ref: "p", spoiler: true } } };
        expect(normalizeSpoilerFrontmatter(fm)).toBe(fm);
    });

    it("leaves a top-level key and a map-valued key alone", () => {
        const fm = { spoiler: true, data: { affiliations: { spoiler: { rank: 1 } } } };
        expect(normalizeSpoilerFrontmatter(fm)).toBe(fm);
    });

    /** A frontmatter holding `map` at a flag path, `*` read as `sohl` or the first entry. */
    const atPath = (flagPath: readonly string[], map: object): any => {
        const segments = flagPath.map((segment, index) =>
            segment !== "*" ? segment
            : index === 0 ? "sohl"
            : 0,
        );
        let value: any = map;
        for (const segment of [...segments].reverse())
            value = typeof segment === "number" ? [value] : { [segment]: value };
        return value;
    };

    it.each(SPOILER_FLAG_PATHS.map((flagPath) => [flagPath.join(".")]))(
        "reads as spoiler at %s",
        (written) => {
            const flagPath = written.split(".");
            expect(
                normalizeSpoilerFrontmatter(atPath(flagPath, { ref: "p", spoiler: true })),
            ).toEqual(atPath(flagPath, { ref: "p", spoiler: true }));
            expect(
                spoilerKeyConflicts(atPath(flagPath, { ref: "p", secret: false, spoiler: true })),
            ).toHaveLength(1);
        },
    );

    it("takes the flag in exactly the maps the engine reads it from", () => {
        expect(SPOILER_FLAG_PATHS.map((flagPath) => flagPath.join("."))).toEqual([
            "data.government",
            "data.seat",
            "data.homes.*",
            "data.settlements.*.location",
            "data.affiliations.*",
            "data.items.*",
            "data.items.*.model",
            "*.items.*",
            "*.items.*.model",
            "*.commonSkills.*",
            "*.system.commonSkills.*",
            "*.items.*.system.commonSkills.*",
        ]);
    });

    it("reads as spoiler in a common skill of an item entry's system data", () => {
        const skill = (flag: object) => ({
            sohl: {
                items: [{ key: "k", system: { commonSkills: [{ ref: "skill-x", ...flag }] } }],
            },
        });
        expect(normalizeSpoilerFrontmatter(skill({ spoiler: true }))).toEqual(
            skill({ spoiler: true }),
        );
        expect(spoilerKeyConflicts(skill({ secret: false, spoiler: true }))).toEqual([
            ["sohl", "items", 0, "system", "commonSkills", 0],
        ]);
    });

    it("leaves an unrelated map with both keys as written, and finds no conflict in it", () => {
        const fm = {
            type: "lore",
            data: {
                something: { spoiler: "plot twist", secret: false },
                notes: [{ spoiler: true }],
                government: { ref: "affiliation-x", extra: { spoiler: true } },
            },
            sohl: { system: { spoiler: true } },
        };
        expect(normalizeSpoilerFrontmatter(fm)).toBe(fm);
        expect(spoilerKeyConflicts(fm)).toEqual([]);
        expect(secretSpellingsInFrontmatter(fm)).toBe(0);
    });

    it("reads both keys as one flag, true when either is true", () => {
        expect(
            normalizeSpoilerFrontmatter({
                data: { seat: { ref: "p", secret: true, spoiler: true } },
            }),
        ).toEqual({
            data: { seat: { ref: "p", spoiler: true } },
        });
        expect(
            normalizeSpoilerFrontmatter({
                data: { seat: { ref: "p", secret: false, spoiler: true } },
            }),
        ).toEqual({
            data: { seat: { ref: "p", spoiler: true } },
        });
    });

    it("finds a map whose two keys disagree, and not one whose keys agree", () => {
        expect(
            spoilerKeyConflicts({ data: { seat: { ref: "p", secret: false, spoiler: true } } }),
        ).toEqual([["data", "seat"]]);
        expect(
            spoilerKeyConflicts({ data: { seat: { ref: "p", secret: true, spoiler: true } } }),
        ).toEqual([]);
    });

    it("flags a raw map in either spelling", () => {
        expect(flaggedSpoiler({ spoiler: true })).toBe(true);
        expect(flaggedSpoiler({ secret: true })).toBe(true);
        expect(flaggedSpoiler({ secret: false })).toBe(false);
    });
});

describe("the gm tag", () => {
    it("marks a GM note, and the spoiler word is not a GM tag", () => {
        expect(isGmNote({ tags: ["gm"] })).toBe(true);
        expect(isGmNote({ tags: "#GM" })).toBe(true);
        expect(isGmNote({ tags: ["spoiler"] })).toBe(false);
        expect(isGmNote({ tags: ["harbor"] })).toBe(false);
        expect(declaredTags("lore")).toContain("gm");
        expect(declaredTags("lore")).not.toContain("spoiler");
    });

    it("is left as written in the frontmatter", () => {
        const fm = { tags: ["harbor", "spoiler", "gm"] };
        expect(normalizeSpoilerFrontmatter(fm)).toBe(fm);
    });
});

describe("the frontmatter readers", () => {
    const secretNote =
        "---\ntype: place\nshortcode: town\ntags: [gm]\ndata:\n    government: { ref: affiliation-x, secret: true }\n---\n\nA town.\n";
    const spoilerNote = secretNote.replace("secret: true", "spoiler: true");

    it("read the spoiler spellings as the content index reads the secret ones", () => {
        const file = path.join(os.tmpdir(), "spoiler-reader.md");
        const parse = (raw: string) =>
            parseMarkdownFile(file, { raw, renderDescription: false }).frontmatter;
        expect(parse(spoilerNote)).toEqual(parse(secretNote));
        expect(readMatter(spoilerNote).data).toEqual(readMatter(secretNote).data);
    });
});

describe("the lint of the secret spelling", () => {
    const lint = (raw: string) => {
        const fm = normalizeSpoilerFrontmatter(YAML.parse(/^---\n([\s\S]*?)\n---/.exec(raw)![1]));
        return lintNote(
            { file: "n.md", raw, fm, body: raw.replace(/^---\n[\s\S]*?\n---\n/, "") } as any,
            {
                schemas: NOTE_SCHEMAS as any,
                vocabulary: NOTE_VOCABULARY,
            },
        ).filter((finding: any) =>
            ["content.deprecated-spoiler-spelling", "frontmatter.spoiler-key-conflict"].includes(
                finding.rule,
            ),
        );
    };

    it("counts every secret spelling outside code", () => {
        expect(
            secretSpellingsInBody(
                [
                    ":::secret",
                    "A [b]{.secret} and [[x|y]]{.wide .secret}.",
                    ":::",
                    "",
                    "::: {.secret}",
                    "C.",
                    ":::",
                    "",
                    "# D {#d .secret}",
                    "",
                    '[e]{title="a .secret b"} and `[f]{.secret}`',
                    "",
                    "```",
                    ":::secret",
                    "```",
                ].join("\n"),
            ),
        ).toBe(5);
        expect(
            secretSpellingsInFrontmatter({
                tags: ["gm", "harbor"],
                data: { seat: { ref: "p", secret: true }, homes: [{ ref: "q", secret: true }] },
            }),
        ).toBe(2);
    });

    it("does not count a tag", () => {
        expect(secretSpellingsInFrontmatter({ tags: ["gm"] })).toBe(0);
        expect(secretSpellingsInFrontmatter({ tags: ["spoiler"] })).toBe(0);
        expect(
            lint("---\ntype: lore\nshortcode: n\ntags: [gm]\nname: { full: N }\n---\n\nText.\n"),
        ).toEqual([]);
    });

    it("warns once per note with the count, and never as an error", () => {
        const raw =
            "---\ntype: lore\nshortcode: n\ntags: [gm]\nname: { full: N }\n---\n\n:::secret\nA [b]{.secret}.\n:::\n";
        const findings = lint(raw);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            rule: "content.deprecated-spoiler-spelling",
            severity: "warning",
            message: expect.stringMatching(/^2 spoiler marks are written in the `secret` spelling/),
        });
        expect(isErrorFinding(findings[0])).toBe(false);
    });

    it("says nothing of a note written in the spoiler spelling", () => {
        expect(
            lint(
                "---\ntype: lore\nshortcode: n\nname: { full: N }\n---\n\n:::spoiler\nA [b]{.spoiler}.\n:::\n",
            ),
        ).toEqual([]);
    });

    it("refuses a map whose secret and spoiler keys disagree, at the spoiler key", () => {
        const raw =
            "---\ntype: place\nshortcode: n\nname: { full: N }\ndata:\n    government:\n        ref: affiliation-x\n        secret: false\n        spoiler: true\n---\n\nA town.\n";
        const conflicts = lint(raw).filter(
            (finding: any) => finding.rule === "frontmatter.spoiler-key-conflict",
        );
        expect(conflicts).toHaveLength(1);
        expect(conflicts[0]).toMatchObject({ severity: "error", line: 9 });
    });
});

describe("the SQL tags column", () => {
    let root: string;
    let config: any;
    let corpus: any;
    let tables: Map<string, any>;
    const file = (name: string) => path.join(config.paths.content, `${name}.md`);

    beforeAll(async () => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), "spoiler-tags-sql-"));
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "demo", version: "1.0.0" }),
        );
        config = configFromData(
            {
                contentPackage: "demo",
                packageKind: "modules",
                compatibility: { minimum: "14", verified: "14.367" },
                stats: { lastModifiedBy: "spoilertagsql000" },
                packs: [{ name: "journals", type: "JournalEntry", default: true }],
            },
            path.join(root, "package-build.config.yaml"),
        );
        fs.mkdirSync(config.paths.content, { recursive: true });
        const notes: Record<string, [object, string]> = {
            Old: [
                {
                    type: "lore",
                    subType: "history",
                    shortcode: "old",
                    name: { full: "Old" },
                    tags: ["gm"],
                },
                "Old prose.",
            ],
            New: [
                {
                    type: "lore",
                    subType: "history",
                    shortcode: "new",
                    name: { full: "New" },
                    tags: ["gm", "harbor"],
                },
                "New prose.",
            ],
            Loose: [
                {
                    type: "lore",
                    subType: "history",
                    shortcode: "loose",
                    name: { full: "Loose" },
                    tags: ["spoiler"],
                },
                "Loose prose.",
            ],
            Open: [
                {
                    type: "lore",
                    subType: "history",
                    shortcode: "open",
                    name: { full: "Open" },
                    tags: ["harbor"],
                },
                "Open prose.",
            ],
            Report: [
                {
                    type: "lore",
                    subType: "history",
                    shortcode: "report",
                    name: { full: "Report" },
                    tags: ["gm"],
                },
                "```sql\nSELECT shortcode, tags FROM notes WHERE list_contains(tags, 'gm') ORDER BY shortcode\n```",
            ],
        };
        for (const [name, [fm, body]] of Object.entries(notes))
            fs.writeFileSync(file(name), `---\n${YAML.stringify(fm)}---\n\n${body}\n`);
        corpus = await buildCompileCorpus({
            contentBase: config.paths.content,
            skipDirectories: [],
            config,
            router: foundryIdentities(config).packRouter,
        });
        tables = await prepareTreeSqlTables(config.paths.content, {
            config,
            records: corpus.records,
            parsed: corpus.parsed,
            audience: "all",
            foreignIndex: new Map(),
        });
    }, 60_000);

    afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

    it("selects the notes tagged gm and not a note tagged spoiler", () => {
        const markdown = expandContentTables(corpus.parsed.get(file("Report")).body, {
            sqlTables: tables.get(file("Report")),
        }).markdown;
        for (const shortcode of ["old", "new", "report"]) expect(markdown).toContain(shortcode);
        expect(markdown).not.toContain("open");
        expect(markdown).not.toContain("loose");
    });
});
