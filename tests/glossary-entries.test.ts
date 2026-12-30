/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A culture or an affiliation states its own glossary terms** in
 * `data.glossary`. An entry with a definition creates a term; an entry without
 * one only marks a term the note already has — a word of a language that
 * reaches it, or a rank or office — and one that marks nothing is a finding at
 * its name.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { collectContentIndex } from "../engine/content-index.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { GLOSSARY_ENTRY_KEYS } from "../engine/word-terms.mjs";
import { NOTE_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { GLOSSARY_RULES } from "../engine/rules-glossary.mjs";
import { checkGlossary } from "../engine/glossary-entries.mjs";

/** The configured languages the tree's notes state in `data.lang`. */
const LANGUAGES = {
    sinale: { tag: "art-x-sinale", note: "skill-sinalelng" },
    trade: { tag: "art-x-trade", note: "skill-tradelng" },
};

const roots: string[] = [];
afterAll(() => {
    for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

const SUPPORT: Record<string, string> = {
    "Skills/Sinale.md": [
        "---",
        "shortcode: sinalelng",
        "name: {full: Sinalë}",
        "type: skill",
        "subType: language",
        "data:",
        "  family: skill-oldlng",
        "  fields:",
        "    - {name: Spirit, holds: The spirit world.}",
        "  words:",
        "    - {form: síladòr, class: n, field: Spirit, gloss: a spirit-walker}",
        "    - {form: wulf-, class: stem, field: Spirit, gloss: wolf}",
        "---",
        "A tongue.",
        "",
    ].join("\n"),
    "Skills/Old.md": [
        "---",
        "shortcode: oldlng",
        "name: {full: Old Sinalë}",
        "type: skill",
        "subType: language",
        "data:",
        "  fields:",
        "    - {name: Spirit, holds: The spirit world.}",
        "  words:",
        "    - {form: ursíl, class: n, field: Spirit, gloss: the first spirit}",
        "---",
        "The parent tongue.",
        "",
    ].join("\n"),
    "Skills/Trade.md": [
        "---",
        "shortcode: tradelng",
        "name: {full: Trade Cant}",
        "type: skill",
        "subType: language",
        "data:",
        "  fields:",
        "    - {name: Market, holds: The market.}",
        "  words:",
        "    - {form: zarq, class: n, field: Market, gloss: a fair price}",
        "---",
        "A cant.",
        "",
    ].join("\n"),
    "Affiliations/Wardens.md": [
        "---",
        "shortcode: wardens",
        "name: {full: The Wardens}",
        "type: affiliation",
        "subType: order",
        "data:",
        "  culture: lore-sinaleclt",
        "  lang: trade",
        "  governance:",
        "    ranks:",
        "      - {level: 0, title: Outcast, description: Cast out.}",
        "      - {level: 1, title: Knight-Captain, description: A captain of the order.}",
        "    offices:",
        "      Warden: Keeps the gate.",
        "---",
        "An order.",
        "",
    ].join("\n"),
    "Lore/Road.md":
        "---\nshortcode: road\nname: {full: The Road}\ntype: lore\nsubType: history\n---\nA road.\n",
    "Lore/Far.md":
        "---\nshortcode: farclt\nname: {full: The Far Folk}\ntype: lore\nsubType: culture\ndata:\n  lang: trade\n---\nA people.\n",
    "Affiliations/Marchers.md": [
        "---",
        "shortcode: marchers",
        "name: {full: The Marchers}",
        "type: affiliation",
        "subType: order",
        "data:",
        "  culture: lore-farclt",
        "  parents: [affiliation-wardens]",
        "  governance:",
        "    ranks:",
        "      - {level: 0, title: Outcast, description: Cast out.}",
        "      - {level: 1, title: Marcher-Lord, description: Holds a march.}",
        "---",
        "An order of the Far Folk sworn to the Wardens.",
        "",
    ].join("\n"),
};

const ENTRIES = [
    "    - {name: síladòr, common: true}",
    "    - {name: Knight-Captain, common: true}",
    "    - {name: Warden}",
    "    - {name: zarq, language: skill-tradelng, common: true}",
    '    - {name: blood-field, name_sort: bloodfield, definition: "ground where a battle tore the boundary", pronunciation: BLUD-feeld}',
];

/** A Sinalë culture note holding the given glossary entry lines. */
function culture(lines: string[], subType = "culture") {
    return [
        "---",
        "shortcode: sinaleclt",
        "name: {full: The Sinalë}",
        "type: lore",
        `subType: ${subType}`,
        "data:",
        "  lang: sinale",
        "  glossary:",
        ...lines,
        "---",
        "A people.",
        "",
    ].join("\n");
}

/** Lint a tree holding the support notes and `text` at `rel`, returning its findings. */
function lint(
    text: string,
    rel = "Lore/Sinale.md",
    support = SUPPORT,
    references = true,
    exceptionOptions: any = {},
    alterIndex: (index: any) => void = () => {},
    allFindings = false,
) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "glossary-entries-"));
    roots.push(root);
    for (const [name, body] of Object.entries({
        "Lore/Sinale.md": culture([]),
        ...support,
        [rel]: text,
    })) {
        const file = path.join(root, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body);
    }
    const problems: any[] = [];
    const records = collectContentIndex(root, {
        languages: LANGUAGES,
        contentPackage: "sohl",
        skipDirectories: [],
        problems,
    });
    const index = buildLinkIndex(root, { records, skipDirectories: [] });
    alterIndex(index);
    const own = path.join(root, rel);
    return [
        ...problems,
        ...lintFrontmatter(index, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            references,
            ...exceptionOptions,
        }).findings,
    ].filter((finding) => allFindings || finding.file === own);
}

/** The text at a finding's position. */
function at(text: string, finding: { line?: number; column?: number }) {
    expect(finding.line).toBeTypeOf("number");
    expect(finding.column).toBeTypeOf("number");
    return text.split("\n")[finding.line! - 1].slice(finding.column! - 1);
}

/** Exactly one finding, saying `message`, located at `where`. */
function one(text: string, message: RegExp, where: string, severity = "error", rel?: string) {
    const findings = lint(text, rel);
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe(severity);
    expect(findings[0].message).toMatch(message);
    expect(at(text, findings[0]).startsWith(where), `located at ${where}`).toBe(true);
}

describe("data.glossary", () => {
    it("identifies independent glossary findings by rule and their verified owning note", () => {
        const text = culture([
            "    - {name: síladòr}",
            "    - {name: síladòr}",
            "    - {name: kith, definition: kin, pronunciation: KITH-KIN}",
        ]);
        const findings = lint(text);
        expect(findings.map((finding: any) => finding.rule)).toEqual([
            "glossary.duplicate-name",
            "glossary.pronunciation",
        ]);
        expect(findings.map((finding: any) => finding.address)).toEqual([
            "sohl-note-lore-sinaleclt",
            "sohl-note-lore-sinaleclt",
        ]);
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries: [
                { rule: "glossary.duplicate-name", address: "lore-sinaleclt", reason: "Example" },
            ],
        });
        tracker.registerNotes(["sohl-note-lore-sinaleclt"]);
        expect(
            findings
                .filter((finding: any) => !tracker.suppress(finding))
                .map((finding: any) => finding.rule),
        ).toEqual(["glossary.pronunciation"]);
        expect(tracker.counts()).toEqual([1]);
    });

    it("keeps verified owners for selective exceptions without reference checks", () => {
        const text = culture([
            "    - {name: Stone}",
            "    - {name: Stone}",
            "    - {name: Hill, pronunciation: HILL-TOP}",
        ]);
        const other = text.replace("sinaleclt", "otherclt");
        const findings = [
            ...lint(text, "Lore/Sinale.md", SUPPORT, false),
            ...lint(other, "Lore/Other.md", SUPPORT, false),
        ].filter((finding: any) => finding.rule?.startsWith("glossary."));
        expect(findings.map((finding: any) => [finding.rule, finding.address])).toEqual([
            ["glossary.duplicate-name", "sohl-note-lore-sinaleclt"],
            ["glossary.pronunciation", "sohl-note-lore-sinaleclt"],
            ["glossary.duplicate-name", "sohl-note-lore-otherclt"],
            ["glossary.pronunciation", "sohl-note-lore-otherclt"],
        ]);
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries: [
                { rule: "glossary.duplicate-name", address: "lore-sinaleclt", reason: "Example" },
            ],
        });
        tracker.registerNotes(["sohl-note-lore-sinaleclt", "sohl-note-lore-otherclt"]);
        expect(
            findings
                .filter((finding: any) => !tracker.suppress(finding))
                .map((finding: any) => [finding.rule, finding.address]),
        ).toEqual([
            ["glossary.pronunciation", "sohl-note-lore-sinaleclt"],
            ["glossary.duplicate-name", "sohl-note-lore-otherclt"],
            ["glossary.pronunciation", "sohl-note-lore-otherclt"],
        ]);
    });

    it("filters verified findings through the shared participant once", () => {
        const text = culture([
            "    - {name: Stone}",
            "    - {name: Stone}",
            "    - {name: Hill, pronunciation: HILL-TOP}",
        ]);
        const exceptions = [
            { rule: "glossary.duplicate-name", address: "lore-*", reason: "Example" },
        ];
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries: exceptions,
        });
        const options = { exceptions, exceptionTracker: tracker };
        const findings = [
            ...lint(text, "Lore/Sinale.md", SUPPORT, false, options),
            ...lint(
                text.replace("sinaleclt", "otherclt"),
                "Lore/Other.md",
                SUPPORT,
                false,
                options,
            ),
        ].filter((finding: any) => finding.rule?.startsWith("glossary."));
        expect(findings.map((finding: any) => finding.rule)).toEqual([
            "glossary.pronunciation",
            "glossary.pronunciation",
        ]);
        expect(tracker.counts()).toEqual([2]);
    });

    it("honors either exceptions alone or a shared tracker alone", () => {
        const text = culture(["    - {name: Stone}", "    - {name: Stone}"]);
        const exceptions = [
            { rule: "glossary.duplicate-name", address: "lore-sinaleclt", reason: "Example" },
        ];
        const filtered = (options: any) =>
            lint(text, "Lore/Sinale.md", SUPPORT, false, options).filter(
                (finding: any) => finding.rule === "glossary.duplicate-name",
            );
        expect(filtered({ exceptions })).toHaveLength(0);
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries: exceptions,
        });
        expect(filtered({ exceptionTracker: tracker })).toHaveLength(0);
        expect(tracker.counts()).toEqual([1]);
    });

    it("accepts a complete exception adapter and rejects an incomplete one", () => {
        const text = culture(["    - {name: Stone}", "    - {name: Stone}"]);
        const entries = [
            { rule: "glossary.duplicate-name", address: "lore-sinaleclt", reason: "Example" },
        ];
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries,
        });
        const adapter = {
            supportsRule: (rule: string) => tracker.supportsRule(rule),
            registerNotes: (addresses: string[]) => tracker.registerNotes(addresses),
            matches: (finding: any) => tracker.matches(finding),
            suppress: (finding: any) => tracker.suppress(finding),
            counts: () => tracker.counts(),
            audit: () => tracker.audit(),
        };
        const findings = lint(text, "Lore/Sinale.md", SUPPORT, false, {
            exceptionTracker: adapter,
        });
        expect(findings.some((f: any) => f.rule === "glossary.duplicate-name")).toBe(false);
        expect(tracker.counts()).toEqual([1]);
        const { supportsRule: _, ...incomplete } = adapter;
        expect(() =>
            lint(text, "Lore/Sinale.md", SUPPORT, false, { exceptionTracker: incomplete }),
        ).toThrow(/supportsRule/);
    });

    it("retains findings outside a supplied tracker's registry", () => {
        const text = culture(["    - {name: Stone}", "    - {name: Stone}"]);
        const entries = [
            { rule: "glossary.duplicate-name", address: "lore-sinaleclt", reason: "Example" },
        ];
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries,
        });
        const findings = lint(
            text,
            "Lore/Sinale.md",
            {
                ...SUPPORT,
                "Home.md":
                    "---\ntype: homepage\nshortcode: root\nname: {full: Home}\nid: forbidden\n---\nHome.\n",
            },
            false,
            { exceptionTracker: tracker },
            () => {},
            true,
        );
        expect(findings.some((f: any) => f.rule === "homepage.id-forbidden")).toBe(true);
        expect(findings.some((f: any) => f.rule === "glossary.duplicate-name")).toBe(false);
        expect(tracker.counts()).toEqual([1]);
    });

    it("accepts an index without package identity when no exception is configured", () => {
        expect(
            lintFrontmatter({ notes: [] }, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY })
                .findings,
        ).toEqual([]);
    });

    it("defers other stages' exception audits", () => {
        const text = culture([]);
        const findings = lint(text, "Lore/Sinale.md", SUPPORT, true, {
            exceptions: [{ rule: "link.unresolved", address: "lore-sinaleclt", reason: "Example" }],
        });
        expect(findings.some((f: any) => /unused exception|matches no note/.test(f.message))).toBe(
            false,
        );
    });

    it("registers only verified note identities for the shared audit", () => {
        const text = culture(["    - {name: Stone}", "    - {name: Stone}"]);
        const exceptions = [
            { rule: "glossary.duplicate-name", address: "lore-sinaleclt", reason: "Example" },
        ];
        for (const address of [
            undefined,
            null,
            "sohl-note-lore-other",
            "remote-note-lore-sinaleclt",
        ]) {
            const tracker = createExceptionTracker({
                rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
                contentPackage: "sohl",
                entries: exceptions,
            });
            const findings = lint(
                text,
                "Lore/Sinale.md",
                SUPPORT,
                false,
                { exceptionTracker: tracker },
                (index) => {
                    const own = index.notes.find((note: any) => note.fm.shortcode === "sinaleclt");
                    own.address = address;
                },
            );
            expect(
                findings.some((finding: any) => finding.rule === "glossary.duplicate-name"),
            ).toBe(true);
            expect(tracker.counts()).toEqual([0]);
            expect(tracker.audit()).toEqual([{ index: 0, kind: "unmatched-address" }]);
        }
    });

    it("does not attribute malformed or mismatched identities to another note", () => {
        const fm = {
            type: "lore",
            subType: "culture",
            shortcode: "sinaleclt",
            data: { glossary: [{ name: "one" }, { name: "one" }] },
        };
        const index = { contentPackage: "sohl" };
        for (const address of [null, "sohl-note-lore-other", "remote-note-lore-sinaleclt"]) {
            const [finding] = checkGlossary({ fm, address, file: "culture.md" }, { index });
            expect(finding.rule).toBe("glossary.duplicate-name");
            expect(finding.address).toBeUndefined();
        }
        const [finding] = checkGlossary(
            { fm: { ...fm, shortcode: "Sinaleclt" }, address: "sohl-note-lore-sinaleclt" },
            { index },
        );
        expect(finding.address).toBeUndefined();
    });

    it("distinguishes missing, invalid, unresolved, and wrong-type language rules", () => {
        const cases = [
            ["    - {name: blood-field, definition: ground}", "glossary.language-missing"],
            [
                "    - {name: blood-field, definition: ground, language: 42}",
                "glossary.language-address",
            ],
            [
                "    - {name: blood-field, definition: ground, language: skill-missing}",
                "glossary.language-unresolved",
            ],
            [
                "    - {name: blood-field, definition: ground, language: lore-farclt}",
                "glossary.language-type",
            ],
        ];
        for (const [line, rule] of cases) {
            const text = culture([line]).replace("  lang: sinale\n", "");
            expect(lint(text).map((finding: any) => finding.rule)).toContain(rule);
        }
    });
    it("reports one warning when an entry's language does not resolve", () => {
        const text = culture(["    - {name: absent, language: skill-missing}"]);
        const findings = lint(text).filter((finding: any) => finding.rule?.startsWith("glossary."));
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            rule: "glossary.language-unresolved",
            severity: "warning",
        });
        expect(at(text, findings[0]).startsWith("skill-missing")).toBe(true);
    });

    it("distinguishes an absent language from a missing default language note", () => {
        const entry = ["    - {name: absent}"];
        const absent = culture(entry).replace("  lang: sinale\n", "");
        const missing = culture(entry);
        const withoutLanguage = lint(absent).filter((finding: any) =>
            finding.rule?.startsWith("glossary."),
        );
        expect(withoutLanguage).toHaveLength(1);
        expect(withoutLanguage[0]).toMatchObject({
            rule: "glossary.language-missing",
            severity: "error",
        });
        const support = { ...SUPPORT };
        delete support["Skills/Sinale.md"];
        const unresolved = lint(missing, "Lore/Sinale.md", support).filter((finding: any) =>
            finding.rule?.startsWith("glossary."),
        );
        expect(unresolved).toHaveLength(1);
        expect(unresolved[0]).toMatchObject({
            rule: "glossary.language-default-unresolved",
            severity: "warning",
        });
    });

    it("applies an exception to an unresolved glossary term", () => {
        const text = culture(["    - {name: absent}"]);
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(GLOSSARY_RULES),
            contentPackage: "sohl",
            entries: [
                { rule: "glossary.term-missing", address: "lore-sinaleclt", reason: "Example." },
            ],
        });
        expect(lint(text, "Lore/Sinale.md", SUPPORT, true, { exceptionTracker: tracker })).toEqual(
            [],
        );
        expect(tracker.counts()).toEqual([1]);
    });

    it("is a lore field of the entry keys the format names", () => {
        const field = dataFields("lore").find((f: { name: string }) => f.name === "glossary");
        expect(field).toMatchObject({ kind: "list" });
        expect(GLOSSARY_ENTRY_KEYS).toEqual([
            "name",
            "name_sort",
            "common",
            "definition",
            "pronunciation",
            "language",
        ]);
    });

    it("is an affiliation field of the same entry", () => {
        const field = dataFields("affiliation").find(
            (f: { name: string }) => f.name === "glossary",
        );
        expect(field).toMatchObject({ kind: "list" });
    });

    it("lints clean marking a word, a rank, an office and a word of a body's tongue, and creating a term", () => {
        expect(lint(culture(ENTRIES))).toEqual([]);
    });

    it("warns when an entry names nothing and gives no definition, at its name", () => {
        expect(lint(culture(["    - {name: nothing, common: true}"]))[0].rule).toBe(
            "glossary.term-missing",
        );
        one(
            culture([...ENTRIES, "    - {name: nothing, common: true}"]),
            /`nothing`.*names nothing/,
            "nothing",
            "warning",
        );
    });

    it("names a word its language inherits through data.family", () => {
        expect(lint(culture([...ENTRIES, "    - {name: ursíl, common: true}"]))).toEqual([]);
    });

    it("names a rank of an affiliation that reaches it through a parent", () => {
        expect(lint(culture([...ENTRIES, "    - {name: Marcher-Lord, common: true}"]))).toEqual([]);
    });

    it("inherits a word only from the entry's resolved language", () => {
        const text = culture(["    - {name: zarq, common: true}"]);
        one(text, /`zarq`.*names nothing/, "zarq", "warning");
        expect(
            lint(culture(["    - {name: zarq, language: skill-tradelng, common: true}"])),
        ).toEqual([]);
    });

    it("does not count a stem as a term", () => {
        one(
            culture([...ENTRIES, "    - {name: wulf-}"]),
            /`wulf-`.*names nothing/,
            "wulf-",
            "warning",
        );
    });

    it("refuses two entries of one name, at the second", () => {
        const text = culture([...ENTRIES, "    - {name: síladòr, common: false}"]);
        const findings = lint(text);
        expect(findings).toHaveLength(1);
        expect(findings[0].message).toMatch(/`síladòr` stands twice/);
        expect(findings[0].line).toBe(14);
        expect(at(text, findings[0]).startsWith("síladòr")).toBe(true);
    });

    it("compares names after NFC normalisation", () => {
        const decomposed = "síladòr".normalize("NFD");
        one(culture([...ENTRIES, `    - {name: ${decomposed}}`]), /stands twice/, decomposed);
    });

    it("refuses an entry with neither a name nor anything else", () => {
        one(culture([...ENTRIES, "    - {common: true}"]), /must state `name`/, "{common");
    });

    it("refuses data.glossary on lore that is not a culture, at the key", () => {
        const text = culture(ENTRIES, "history");
        const findings = lint(text).filter((f: any) => /glossary/.test(f.message));
        expect(findings).toHaveLength(1);
        expect(findings[0].message).toMatch(/`data\.glossary`.*culture/);
        expect(findings[0].rule).toBe("glossary.owner-type");
        expect(at(text, findings[0]).startsWith("glossary:")).toBe(true);
    });

    it("includes inherited meanings of other classes in the definition check", () => {
        const support = {
            ...SUPPORT,
            "Skills/Sinale.md": SUPPORT["Skills/Sinale.md"].replace(
                "    - {form: síladòr, class: n, field: Spirit, gloss: a spirit-walker}",
                "    - {form: síladòr, class: n, field: Spirit, gloss: a spirit-walker}\n    - {form: ursíl, class: n, field: Spirit, gloss: the first spirit}",
            ),
            "Skills/Old.md": SUPPORT["Skills/Old.md"].replace(
                "    - {form: ursíl, class: n, field: Spirit, gloss: the first spirit}",
                "    - {form: ursíl, class: v, field: Spirit, gloss: lead a spirit}\n    - {form: ursíl, class: n, field: Spirit, gloss: an older sense}",
            ),
        };
        const findings = lint(
            culture(["    - {name: ursíl, definition: the first spirit}"]),
            "Lore/Sinale.md",
            support,
        );
        expect(findings).toEqual([]);
    });

    it("warns of a definition that only repeats the gloss it replaces", () => {
        expect(
            lint(
                culture([
                    ...ENTRIES.slice(1),
                    "    - {name: síladòr, definition: a spirit-walker}",
                ]),
            )[0].rule,
        ).toBe("glossary.definition-redundant");
        one(
            culture([...ENTRIES.slice(1), "    - {name: síladòr, definition: a spirit-walker}"]),
            /repeats/,
            "a spirit-walker",
            "warning",
        );
    });

    it("refuses a pronunciation that is not a respelling", () => {
        one(
            culture([...ENTRIES, "    - {name: kith, definition: kin, pronunciation: KITH-KIN}"]),
            /respelling/,
            "KITH-KIN",
        );
    });
});

/** The Wardens, holding the given glossary entry lines. */
function wardens(lines: string[]) {
    return SUPPORT["Affiliations/Wardens.md"].replace(
        "  governance:\n",
        ["  glossary:", ...lines, "  governance:", ""].join("\n"),
    );
}

describe("data.glossary on an affiliation", () => {
    const WARDENS = "Affiliations/Wardens.md";

    it("lints clean marking its rank, its office and a word of its language, and creating a term", () => {
        const text = wardens([
            "    - {name: Knight-Captain, common: true}",
            "    - {name: Warden}",
            "    - {name: zarq, common: true}",
            "    - {name: gate-oath, definition: the oath sworn at the gate}",
        ]);
        expect(lint(text, WARDENS)).toEqual([]);
    });

    it("warns when an entry names nothing it holds, at its name", () => {
        one(
            wardens(["    - {name: síladòr, common: true}"]),
            /`síladòr`.*names nothing/,
            "síladòr",
            "warning",
            WARDENS,
        );
    });
});

describe("data.glossary on any other type", () => {
    it("is an unknown key", () => {
        const text =
            "---\nshortcode: road2\nname: {full: Road}\ntype: place\nsubType: road\ndata:\n  glossary:\n    - {name: way, definition: a road}\n---\nA road.\n";
        const findings = lint(text, "Places/Road.md").filter((f: any) =>
            /glossary/.test(f.message),
        );
        expect(findings).toHaveLength(1);
        expect(findings[0].severity).toBe("error");
        expect(findings[0].message).toMatch(/"glossary" is not a `data:` property/);
    });
});
