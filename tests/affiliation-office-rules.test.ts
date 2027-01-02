/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import { checkAffiliationRankFloor, checkRankLadder } from "../engine/rank-ladder.mjs";
import { checkDatedOffices } from "../engine/office-holders.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { AFFILIATION_OFFICE_RULES } from "../engine/rules-affiliation-office.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

it("distinguishes missing and duplicate ladder levels", () => {
    const note = {
        file: "guild.md",
        fm: {
            type: "affiliation",
            data: {
                governance: {
                    ranks: [
                        { level: 2, title: "A" },
                        { level: 2, title: "B" },
                    ],
                },
            },
        },
    };
    expect(checkAffiliationRankFloor(note).map((f) => f.rule)).toEqual([
        "affiliation.rank-member-missing",
        "affiliation.rank-excluded-missing",
    ]);
    expect(checkRankLadder(note).map((f) => f.rule)).toEqual(["affiliation.rank-level-duplicate"]);
    expect(checkAffiliationRankFloor({ ...note, fm: { type: "affiliation" } })[0].rule).toBe(
        "affiliation.rank-floor-missing",
    );
});

it("keeps an office roster from showing spoiler membership even under an exception", () => {
    const address = "sample-sohl-affiliation-guild";
    const note = {
        file: "guild.md",
        address,
        raw: "",
        fm: {
            type: "affiliation",
            shortcode: "guild",
            data: {
                governance: {
                    ranks: [
                        { level: 0, title: "Excluded", description: "Excluded" },
                        { level: 1, title: "Member", description: "Member" },
                    ],
                    offices: {
                        Keeper: {
                            description: "Keeps records.",
                            holders: [{ being: "being-hero" }],
                        },
                    },
                },
            },
        },
    };
    const target = { fm: { data: { affiliations: { "affiliation-guild": { secret: true } } } } };
    const index = {
        notes: [note],
        contentPackage: "sample",
        types: new Set(["being", "affiliation"]),
        packages: new Set(["sample"]),
        addressHit: () => target,
    };
    expect(checkDatedOffices(note, { index }).map((f) => f.rule)).toContain(
        "affiliation.office-holder-spoiler",
    );
    const tracker = createExceptionTracker({
        rules: createDiagnosticRuleRegistry(AFFILIATION_OFFICE_RULES),
        contentPackage: "sample",
        entries: [
            {
                rule: "affiliation.office-holder-spoiler",
                address: "affiliation-guild",
                reason: "Documented",
            },
        ],
    });
    const result = lintFrontmatter(index, {
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
        exceptionTracker: tracker,
        references: true,
    });
    expect(result.findings).toContainEqual(
        expect.objectContaining({ rule: "affiliation.office-holder-spoiler", address }),
    );
    expect(tracker.audit()).toContainEqual({ index: 0, kind: "unused-exception" });
    const permissive = {
        supportsRule: () => true,
        registerNotes: () => {},
        suppress: () => true,
    };
    expect(
        lintFrontmatter(index, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            exceptionTracker: permissive,
            references: true,
        }).findings,
    ).toContainEqual(
        expect.objectContaining({ rule: "affiliation.office-holder-spoiler", address }),
    );
});

it("refuses a spoiler-free index and SQL database that list a spoiler holder even with an exception", async () => {
    const { serializeContentIndex } = await import("../engine/content-index.mjs");
    const { openNotesDatabase } = await import("../engine/sql-tables.mjs");
    const records = [
        {
            package: "sample",
            type: "affiliation",
            shortcode: "guild",
            address: "sample-note-affiliation-guild",
            name: { full: "Guild" },
            data: {
                governance: {
                    offices: {
                        Keeper: {
                            description: "Keeps records",
                            holders: [{ being: "being-hero" }],
                        },
                    },
                },
            },
        },
        {
            package: "sample",
            type: "being",
            shortcode: "hero",
            address: "sample-note-being-hero",
            name: { full: "Hero" },
            data: { affiliations: { "affiliation-guild": { secret: true } } },
        },
    ];
    const tracker = createExceptionTracker({
        rules: createDiagnosticRuleRegistry(AFFILIATION_OFFICE_RULES),
        contentPackage: "sample",
        entries: [
            {
                rule: "affiliation.office-holder-spoiler",
                address: "affiliation-guild",
                reason: "Documented",
            },
        ],
    });
    tracker.registerNotes(["sample-note-affiliation-guild"]);
    expect(() => serializeContentIndex(records)).toThrow("affiliation.office-holder-spoiler");
    await expect(
        openNotesDatabase(records, { audience: "public", exceptionTracker: tracker }),
    ).rejects.toThrow("affiliation.office-holder-spoiler");
    expect(tracker.audit()).toContainEqual({ index: 0, kind: "unused-exception" });
    const all = await openNotesDatabase(records, { audience: "all" });
    try {
        const result = await all.query(
            "SELECT to_json(data) AS data FROM notes WHERE shortcode = 'guild'",
        );
        expect(JSON.stringify(result.rows)).toContain("being-hero");
    } finally {
        await all.close();
    }
});

it("keeps a same-named holder from another package distinct from a spoiler member", async () => {
    const { serializeContentIndex } = await import("../engine/content-index.mjs");
    const records = [
        {
            package: "sample",
            type: "affiliation",
            shortcode: "guild",
            data: {
                governance: {
                    offices: {
                        Keeper: {
                            description: "Keeper",
                            holders: [{ being: "other-note-being-hero" }],
                        },
                    },
                },
            },
        },
        {
            package: "sample",
            type: "being",
            shortcode: "hero",
            data: { affiliations: { "affiliation-guild": { secret: true } } },
        },
        { package: "other", type: "being", shortcode: "hero", data: {} },
    ];
    expect(serializeContentIndex(records)).toContain("other-note-being-hero");
});

it("checks dependency rosters against local spoiler members before spoiler-free SQL creation", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { openNotesDatabase } = await import("../engine/sql-tables.mjs");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "office-dependency-"));
    const file = path.join(root, "index.jsonl");
    const office = {
        package: "other",
        type: "affiliation",
        shortcode: "guild",
        address: "other-note-affiliation-guild",
        data: {
            governance: {
                offices: {
                    Keeper: {
                        description: "Keeps records",
                        holders: [{ being: "sample-note-being-hero" }],
                    },
                },
            },
        },
    };
    const being = {
        package: "sample",
        type: "being",
        shortcode: "hero",
        address: "sample-note-being-hero",
        data: { affiliations: { "other-note-affiliation-guild": { secret: true } } },
    };
    fs.writeFileSync(file, JSON.stringify(office) + "\n");
    try {
        await expect(
            openNotesDatabase([being], {
                audience: "public",
                dependencies: [{ id: "other", file }],
            }),
        ).rejects.toThrow("affiliation.office-holder-spoiler");
        const complete = await openNotesDatabase([being], {
            audience: "all",
            dependencies: [{ id: "other", file }],
        });
        try {
            expect(
                JSON.stringify(
                    (
                        await complete.query(
                            "SELECT to_json(data) AS data FROM other.notes WHERE shortcode = 'guild'",
                        )
                    ).rows,
                ),
            ).toContain("sample-note-being-hero");
        } finally {
            await complete.close();
        }
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("reports the actual path of a collected note when a roster lists a spoiler member", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const YAML = (await import("yaml")).default;
    const { indexRecordsFor, serializeContentIndex } = await import("../engine/content-index.mjs");
    const { lexicalSectionsFor } = await import("../engine/lexical-sections.mjs");
    const { configFromData } = await import("../engine/pack-config.mjs");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "office-source-"));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    const config = configFromData(
        {
            contentPackage: "sample",
            packageKind: "modules",
            compatibility: { minimum: "14", verified: "14.367" },
            stats: { lastModifiedBy: "1234567890123456" },
            packs: [],
        },
        path.join(root, "package-build.config.yaml"),
    );
    fs.mkdirSync(config.paths.content, { recursive: true });
    const office = {
        type: "affiliation",
        shortcode: "guild",
        name: { full: "Guild" },
        data: {
            glossary: [{ name: "Keeper" }],
            governance: {
                offices: {
                    Keeper: { description: "Keeps records", holders: [{ being: "being-hero" }] },
                },
            },
        },
    };
    const being = {
        type: "being",
        shortcode: "hero",
        name: { full: "Hero" },
        data: { affiliations: { "affiliation-guild": { secret: true } } },
    };
    for (const [name, fm] of [
        ["Guild.md", office],
        ["Hero.md", being],
    ])
        fs.writeFileSync(
            path.join(config.paths.content, name),
            `---\n${YAML.stringify(fm)}---\n\nText.\n`,
        );
    try {
        const records = indexRecordsFor({
            contentBase: config.paths.content,
            config,
            skipDirectories: [],
        });
        expect(() => serializeContentIndex(records)).toThrow(
            /Guild\.md: error:.*affiliation\.office-holder-spoiler/,
        );
        const publicSections = lexicalSectionsFor(records, records);
        const allSections = lexicalSectionsFor(records, records, { audience: "all" });
        const usages = (sections) =>
            [...sections.values()]
                .flat()
                .flatMap((section) => section.result.rows)
                .flatMap((row) => row.usage);
        expect(usages(publicSections)).not.toContain("sample-note-being-hero");
        expect(usages(allSections)).toContain("sample-note-being-hero");
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

it("refuses glossary-only public rendering of an unsafe roster while keeping the complete audience", async () => {
    const { lexicalSectionsFor } = await import("../engine/lexical-sections.mjs");
    const { renderGlossary } = await import("../engine/dictionary-layout.mjs");
    const records = [
        {
            package: "sample",
            type: "affiliation",
            shortcode: "guild",
            address: "sample-note-affiliation-guild",
            file: { path: "guild.md" },
            name: { full: "Guild" },
            data: {
                glossary: [{ name: "Keeper" }],
                governance: {
                    offices: {
                        Keeper: {
                            description: "Keeps records",
                            holders: [{ being: "being-hero" }],
                        },
                    },
                },
            },
        },
        {
            package: "sample",
            type: "being",
            shortcode: "hero",
            address: "sample-note-being-hero",
            file: { path: "hero.md" },
            name: { full: "Hero" },
            data: { affiliations: { "affiliation-guild": { secret: true } } },
        },
    ];
    const visible = lexicalSectionsFor(records, records);
    const publicSection = [...visible.values()].flat().find((entry) => entry.slug === "glossary");
    expect(publicSection).toBeDefined();
    expect(renderGlossary(publicSection.result)).not.toContain("sample-note-being-hero");
    const all = lexicalSectionsFor(records, records, { audience: "all" });
    const section = [...all.values()].flat().find((entry) => entry.slug === "glossary");
    expect(section).toBeDefined();
    expect(renderGlossary(section.result)).toContain("sample-note-being-hero");
});
