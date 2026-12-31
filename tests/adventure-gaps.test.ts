/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { lintAdventure } from "../engine/adventure-lint.mjs";
import { adventureReport, adventureReportText } from "../engine/adventure-report.mjs";
import { DEFAULT_ADVENTURE_TERMS } from "../engine/adventure-terms.mjs";
import { collectAnchors, markupAnchorFindings } from "../engine/anchors.mjs";
import { scanSpans } from "../engine/content-spans.mjs";
import { createRenderer } from "../engine/content-render.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { nameRefFindings } from "../engine/name-refs.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { subprocessTimeout } from "./subprocess-timeout.js";

const scene = (id: string, role: string, kind: string, leans: string[], leads: string[]) => ({
    id,
    role,
    kind,
    session: 1,
    minutes: 10,
    leans,
    leads,
});

function adventure(gaps: unknown, body: string) {
    return {
        file: "adventure.md",
        frontMatter: {
            shortcode: "example",
            name: { full: "Example" },
            description: "Example",
            type: "scenario",
            subType: "adventure",
            data: {
                goal: "What happens?",
                shape: "gauntlet",
                sessions: 1,
                scenes: [
                    scene("S1", "opening", "confrontation", ["combat"], ["S2"]),
                    scene("S2", "middle", "negotiation", ["social", "lore"], ["S3"]),
                    scene("S3", "middle", "exploration", ["travel", "stealth"], ["SC"]),
                    scene("SC", "climax", "dilemma", ["social"], []),
                ],
                clock: [
                    { event: "a", sign: "a" },
                    { event: "b", sign: "b" },
                    { event: "c", sign: "c" },
                ],
                revelations: [
                    {
                        id: "R1",
                        kind: "must",
                        clues: [
                            { id: "C1", at: "S1", kind: "object" },
                            { id: "C2", at: "S2", kind: "witness" },
                            { id: "C3", at: "S3", kind: "behavior" },
                        ],
                    },
                ],
                gaps,
            },
        },
        body,
    };
}

const BODY = [
    "## At a glance",
    "",
    "The villain is [the badguy]{#badgnm}.",
    "",
    "## Scenes",
    "",
    "### S1 · The gate",
    "",
    "The prince is gone[]{#prince1}.",
    "",
    "### S2 · The hall",
    "",
    "The prince greets the party[]{#prince2}. A stray anchor []{#loose} sits here.",
    "",
].join("\n");

const GAPS = [
    { id: "badgnm", kind: "missing", text: "The villain has no name" },
    { id: "prince1", kind: "conflict", text: "S1 says the prince is gone; see prince2" },
    { id: "prince2", kind: "conflict", text: "S2 has the prince meet the party; see prince1" },
];

const gapFindings = (result: { findings: Array<{ rule: string }> }) =>
    result.findings.filter((finding) => finding.rule === "adventure.v18");

describe("an empty bracket span as an anchor", () => {
    const source = "The villain is []{#badgnm} here and [the badguy]{#badgn2} there.\n";

    it("keeps an empty span and a span with words, each with its id", () => {
        const { spans, errors } = scanSpans(source);
        expect(errors).toEqual([]);
        expect(spans.map((span) => [span.id, span.text, span.attrs])).toEqual([
            ["badgnm", "", [["id", "badgnm"]]],
            ["badgn2", "the badguy", [["id", "badgn2"]]],
        ]);
        expect(collectAnchors(source).map((anchor) => anchor.slug)).toEqual(["badgnm", "badgn2"]);
    });

    it("renders an anchor with no visible text and no class on every HTML target", () => {
        for (const target of ["web", "foundry", "preview"] as const) {
            const html = createRenderer(target).render(source);
            expect(html).toContain('<span id="badgnm"></span>');
            expect(html).toContain('<span id="badgn2">the badguy</span>');
            expect(html).not.toMatch(/class=/);
            expect(html.replace(/<[^>]+>/g, "")).toBe(
                "The villain is  here and the badguy there.\n",
            );
        }
    });

    it("prints no text for the empty span in the book", () => {
        const typst = markdownToTypst(source);
        expect(typst).toContain("#box[] <badgnm>");
        expect(typst).not.toMatch(/badgnm[^>]/);
    });

    it("keeps a span id apart from a page-local ref key of the same word", () => {
        const body = '[Jane Doe]{.name ref="#jane"} waits. The gap is []{#jane}.\n';
        expect(collectAnchors(body).map((anchor) => anchor.slug)).toEqual(["jane"]);
        expect(markupAnchorFindings(body)).toEqual([]);
        expect(nameRefFindings(scanSpans(body).spans)).toEqual([]);
    });
});

describe("adventure gaps", () => {
    it("locates each anchored gap and counts the gaps by kind and section", () => {
        const result = lintAdventure(adventure(GAPS, BODY));
        expect(gapFindings(result)).toEqual([]);
        expect(result.gaps).toEqual({
            total: 3,
            kinds: { missing: 1, conflict: 2 },
            sections: [
                { section: "At a glance", count: 1 },
                { section: "S1", count: 1 },
                { section: "S2", count: 1 },
            ],
            entries: [
                { ...GAPS[0], section: "At a glance", line: 3 },
                { ...GAPS[1], section: "S1", line: 9 },
                { ...GAPS[2], section: "S2", line: 13 },
            ],
        });
    });

    it("warns about an entry with no anchor and leaves an unowned anchor alone", () => {
        const result = lintAdventure(
            adventure([...GAPS, { id: "count", kind: "missing", text: "No raider count" }], BODY),
        );
        expect(gapFindings(result).map((finding: any) => finding.message)).toEqual([
            "count has no '{#count}' anchor in the body",
        ]);
        expect(result.gaps.entries.at(-1)).toMatchObject({
            id: "count",
            section: null,
            line: null,
        });
        expect(result.findings.every((finding: any) => finding.severity === "warning")).toBe(true);
    });

    it("warns when a gap id repeats a scene, clue or heading id or another gap", () => {
        const body = `${BODY}\n## Cast {#cast}\n\nA []{#s1} and []{#c2} and []{#cast} and []{#the-hall}.\n`;
        const result = lintAdventure(
            adventure(
                [
                    ...GAPS,
                    { id: "s1", kind: "missing", text: "a" },
                    { id: "c2", kind: "missing", text: "b" },
                    { id: "cast", kind: "missing", text: "c" },
                    { id: "the-hall", kind: "missing", text: "d" },
                    { id: "badgnm", kind: "missing", text: "e" },
                ],
                body,
            ),
        );
        expect(gapFindings(result).map((finding: any) => finding.message)).toEqual([
            "gap id s1 is also the id S1 in front matter",
            "gap id c2 is also the id C2 in front matter",
            "gap id cast is also the id of the heading 'Cast'",
            "gap id badgnm is used twice",
        ]);
    });

    it("warns when an anchor repeats in the body", () => {
        const result = lintAdventure(adventure(GAPS, `${BODY}\nAgain []{#badgnm}.\n`));
        expect(gapFindings(result).map((finding: any) => finding.message)).toEqual([
            "gap id badgnm is also another anchor in the body",
        ]);
    });

    it("warns about a malformed entry and counts only the declared kinds", () => {
        const result = lintAdventure(
            adventure(
                [
                    { id: "Bad Id", kind: "todo", text: "" },
                    { id: "badgnm", kind: "missing", text: "x" },
                ],
                BODY,
            ),
        );
        expect(gapFindings(result).map((finding: any) => finding.message)).toEqual([
            "gap 1: id Bad Id must be a lower-case slug",
            "Bad Id: kind 'todo' is not missing or conflict",
            "Bad Id: text must be one line naming the gap",
            "Bad Id has no '{#Bad Id}' anchor in the body",
        ]);
        expect(result.gaps.kinds).toEqual({ missing: 1, conflict: 0 });
        expect(gapFindings(lintAdventure(adventure("none", BODY)))).toHaveLength(1);
    });

    it("prints gap counts and the gap list in the report", () => {
        const config = {
            contentPackage: "world",
            exceptions: [],
            adventures: {
                enabled: true,
                subTypes: ["adventure"],
                terms: DEFAULT_ADVENTURE_TERMS,
                checkBody: false,
            },
        };
        const report = adventureReport(
            [adventure([...GAPS, { id: "count", kind: "missing", text: "No count" }], BODY)],
            config,
        );
        expect(report.adventures[0].gaps.total).toBe(4);
        const text = adventureReportText(report);
        expect(text).toContain("Example\tAll\t4 (missing 2; conflict 2)");
        expect(text).toContain("Example\tS1\t1");
        expect(text).toContain("Example\tNo anchor\t1");
        expect(text).toContain("Example\tbadgnm\tmissing\tAt a glance\tThe villain has no name");
        expect(text).toContain("Example\tcount\tmissing\tNo anchor\tNo count");
    });

    it("declares data.gaps for scenario notes and warns on an unknown kind", () => {
        const lint = (gaps: unknown) => {
            const fm = {
                type: "scenario",
                subType: "adventure",
                name: { full: "Example" },
                data: { gaps },
            };
            return lintNote(
                { file: "example.md", type: "scenario", fm, raw: `---\n${stringify(fm)}---\n` },
                {
                    schemas: ENGINE_NOTE_SCHEMAS,
                    vocabulary: NOTE_VOCABULARY,
                    addressContext: {
                        package: "world",
                        system: "none",
                        type: "scenario",
                        types: new Set(["scenario"]),
                    },
                },
            ).filter((finding: any) => /gaps/.test(finding.message ?? ""));
        };
        expect(lint(GAPS)).toEqual([]);
        const wrong = lint([{ id: "x", kind: "todo", text: "y" }]);
        expect(wrong.length).toBeGreaterThan(0);
        expect(wrong.every((finding: any) => finding.severity === "warning")).toBe(true);
    });

    it(
        "exits 0 from the command when gaps draw warnings",
        () => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), "adventure-gaps-"));
            try {
                fs.writeFileSync(
                    path.join(root, "package.json"),
                    JSON.stringify({ name: "fixture", version: "1.0.0" }),
                );
                const config = path.join(root, "package-build.config.yaml");
                fs.writeFileSync(
                    config,
                    `contentPackage: fixture\npackageKind: systems\ncompatibility: { minimum: "14" }\nstats: { lastModifiedBy: fixturebuild0000 }\npacks: [{ name: items, type: Item }]\nadventures: { enabled: true }\n`,
                );
                const note = adventure([{ id: "count", kind: "missing", text: "No count" }], BODY);
                fs.writeFileSync(
                    path.join(root, "gaps.md"),
                    `---\n${stringify(note.frontMatter)}---\n${BODY}`,
                );
                const run = spawnSync(
                    process.execPath,
                    [
                        fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url)),
                        "adventures",
                        "gaps.md",
                    ],
                    {
                        cwd: root,
                        encoding: "utf8",
                        env: { ...process.env, PACKAGE_BUILD_CONFIG: config },
                    },
                );
                expect(run.status).toBe(0);
                expect(run.stdout).toContain("Example\tcount\tmissing\tNo anchor\tNo count");
                expect(run.stderr).toMatch(/gaps\.md:\d+:\d+: warning: .*\[adventure\.v18\]/);
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(4),
    );
});
