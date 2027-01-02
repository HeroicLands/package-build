/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { loadPackConfig } from "../engine/pack-config.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { afterEach, describe, expect, it, vi } from "vitest";
import { collectContentIndex, emitContentIndex } from "../engine/content-index.mjs";
import { lintFrontmatter } from "../engine/frontmatter-lint.mjs";
import { NOTE_VOCABULARY, BEING_LOOK_VOCABULARY, dataFields } from "../engine/note-vocabulary.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { profileFindings } from "../engine/appearance-profile.mjs";
import {
    cultureHierarchyProblems,
    cultureFieldSource,
    cultureInheritance,
} from "../engine/culture-parents.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";

const roots: string[] = [];
const profile = { frame: { light: 1 }, eye_color: { brown: 1 } };
function tree(entries: Record<string, any>) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "culture-parents-"));
    roots.push(root);
    for (const [shortcode, data] of Object.entries(entries)) {
        const fm = { type: "lore", subType: "culture", shortcode, data };
        fs.writeFileSync(
            path.join(root, `${shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\nA people.\n`,
        );
    }
    return root;
}
const LANGUAGES = Object.fromEntries(
    ["one", "two", "own", "deep", "shallow", "good"].map((code) => [
        code,
        { tag: `art-x-${code}` },
    ]),
);
const distinct = (name: string) => ({ frame: { [name]: 1 } });
function records(root: string, problems?: any[]) {
    return collectContentIndex(root, {
        contentPackage: "sohl",
        skipDirectories: [],
        languages: LANGUAGES,
        problems,
        warnings: problems,
    });
}
function recordAt(entries: any[], shortcode: string) {
    return entries.find((entry) => entry.shortcode === shortcode && entry.type === "lore");
}
function dataAt(entries: any[], shortcode: string) {
    return recordAt(entries, shortcode).data;
}
function lint(entries: Record<string, any>, hierarchy = false) {
    const notes = Object.entries(entries).map(([shortcode, fields]) => {
        const fm = { type: "lore", subType: "culture", shortcode, ...fields };
        const raw = `---\n${YAML.stringify(fm)}---\nA people.\n`;
        return { file: `${shortcode}.md`, raw, type: fm.type, fm };
    });
    const index = {
        contentPackage: "sohl",
        types: new Set(["lore", "place", "skill"]),
        packages: new Set(["sohl"]),
        notes,
        addressHit: (key: string) =>
            notes.find((note) => key === `sohl-note-${note.type}-${note.fm.shortcode}`),
    };
    return hierarchy ?
            cultureInheritance(index).findings
        :   lintFrontmatter(index, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY }).findings;
}
afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("culture parents", () => {
    it("declares a checked lore Address list and scopes it to culture", () => {
        expect(dataFields("lore")?.find((field) => field.name === "parents")).toMatchObject({
            kind: "list",
            ref: "lore",
            accepts: ["lore"],
            check: expect.any(Function),
        });
        expect(lint({ child: { subType: "law", data: { parents: [] } } })).toContainEqual(
            expect.objectContaining({ message: expect.stringContaining("only culture") }),
        );
    });
    it("emits inherited fields as stated canonical JSONL and preserves source", () => {
        const root = tree({
            parent: { lang: "en", appearanceProfile: profile },
            child: { parents: ["parent"] },
        });
        const before = fs.readFileSync(path.join(root, "child.md"), "utf8");
        const result = emitContentIndex({
            config: {
                ...loadPackConfig(),
                paths: { content: root, contentIndex: path.join(root, "out") },
                contentPackage: "sohl",
                skipDirectories: [],
                packs: [],
            },
        });
        const output = fs
            .readFileSync(result.file, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
        expect(dataAt(output, "child")).toEqual({
            parents: [{ address: "sohl-note-lore-parent", anchor: null, anchorKind: null }],
            appearanceProfile: profile,
            culture: { address: "sohl-note-lore-child", anchor: null, anchorKind: null },
        });
        expect(recordAt(output, "child").lang).toBe("en");
        expect(fs.readFileSync(path.join(root, "child.md"), "utf8")).toBe(before);
    });
    it.each([
        ["wrong type", "place-other", "culture.parents-target-type"],
        ["wrong subtype", "law", "culture.parents-target-subtype"],
    ])("publishes a culture with a %s parent and reports it once", (_label, parent, rule) => {
        const root = tree({
            child: { parents: [parent, "valid"] },
            valid: { appearanceProfile: profile },
        });
        fs.writeFileSync(
            path.join(root, "law.md"),
            "---\ntype: lore\nsubType: law\nshortcode: law\n---\nA law.\n",
        );
        const source = fs.readFileSync(path.join(root, "child.md"), "utf8");
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            const result = emitContentIndex({
                config: {
                    ...loadPackConfig(),
                    paths: { content: root, contentIndex: path.join(root, "out") },
                    contentPackage: "sohl",
                    skipDirectories: [],
                    packs: [],
                },
            });
            const output = fs
                .readFileSync(result.file, "utf8")
                .trim()
                .split("\n")
                .map((line) => JSON.parse(line));
            expect(dataAt(output, "child").appearanceProfile).toEqual(profile);
            expect(fs.readFileSync(path.join(root, "child.md"), "utf8")).toBe(source);
            expect(
                warning.mock.calls.flat().filter((line) => String(line).includes(rule)),
            ).toHaveLength(1);
        } finally {
            warning.mockRestore();
        }
        const problems: any[] = [];
        const output = records(root, problems);
        const index = buildLinkIndex(root, { records: output, skipDirectories: ["out"] });
        const findings = [
            ...problems,
            ...lintFrontmatter(index, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY })
                .findings,
        ];
        expect(findings.filter((finding) => finding.rule === rule)).toEqual([
            expect.objectContaining({
                severity: "warning",
                file: path.join(root, "child.md"),
                line: expect.any(Number),
            }),
        ]);
    });
    it("inherits the entire facial hair declaration and never borrows a child list", () => {
        const parent = {
            ...profile,
            facial_hair: { full_beard: 1 },
            facial_hair_genders: ["male"],
        };
        const child = { ...profile, facial_hair: { stubble: 1 } };
        const output = records(
            tree({
                parent: { appearanceProfile: parent },
                inherited: { parents: ["parent"] },
                child: { parents: ["parent"], appearanceProfile: child },
            }),
        );
        expect(dataAt(output, "inherited").appearanceProfile).toEqual(parent);
        expect(dataAt(output, "child").appearanceProfile).toEqual(child);
        const note = {
            file: "child.md",
            raw: `---\ndata:\n  appearanceProfile:\n    facial_hair: { stubble: 1 }\n---\n`,
            fm: { data: { appearanceProfile: child } },
        };
        expect(
            profileFindings(note, BEING_LOOK_VOCABULARY).some((f: any) =>
                f.message.includes("facial_hair_genders"),
            ),
        ).toBe(true);
    });
    it("resolves fields independently with first-listed depth-first precedence", () => {
        const root = tree({
            grand: { lang: "deep", appearanceProfile: profile },
            first: { parents: ["grand"] },
            second: { lang: "shallow" },
            child: { parents: ["first", "second"], appearanceProfile: { frame: { heavy: 1 } } },
        });
        const result = recordAt(records(root), "child");
        expect(result.lang).toBe("deep");
        expect(result.data.appearanceProfile).toEqual({ frame: { heavy: 1 } });
    });
    it("reports same-depth disagreement and withholds that inherited field", () => {
        const root = tree({
            first: { appearanceProfile: distinct("one") },
            second: { appearanceProfile: distinct("two") },
            child: { parents: ["first", "second"] },
        });
        const problems: any[] = [];
        expect(dataAt(records(root, problems), "child").appearanceProfile).toBeUndefined();
        expect(problems).toContainEqual(
            expect.objectContaining({
                file: path.join(root, "child.md"),
                severity: "warning",
                line: expect.any(Number),
                message: expect.stringContaining("disagree"),
            }),
        );
        expect(dataAt(records(root), "child").appearanceProfile).toBeUndefined();
    });
    it("publishes a conflict once and preserves the culture and unambiguous fields", () => {
        const root = tree({
            first: { appearanceProfile: distinct("one") },
            second: { appearanceProfile: distinct("two") },
            child: { parents: ["first", "second"], vehicleAppearanceProfile: null },
        });
        const source = fs.readFileSync(path.join(root, "child.md"), "utf8");
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
            const result = emitContentIndex({
                config: {
                    ...loadPackConfig(),
                    paths: { content: root, contentIndex: path.join(root, "out") },
                    contentPackage: "sohl",
                    skipDirectories: [],
                    packs: [],
                },
            });
            const output = fs
                .readFileSync(result.file, "utf8")
                .trim()
                .split("\n")
                .map((line) => JSON.parse(line));
            expect(dataAt(output, "child").appearanceProfile).toBeUndefined();
            expect(dataAt(output, "child").vehicleAppearanceProfile).toBeNull();
            expect(dataAt(output, "child").parents).toHaveLength(2);
            expect(fs.readFileSync(path.join(root, "child.md"), "utf8")).toBe(source);
            expect(
                warning.mock.calls
                    .flat()
                    .filter((line) => String(line).includes("culture.parents-field-conflict")),
            ).toHaveLength(1);
        } finally {
            warning.mockRestore();
        }
        const problems: any[] = [];
        const output = records(root, problems);
        const index = buildLinkIndex(root, { records: output, skipDirectories: ["out"] });
        const findings = [
            ...problems,
            ...lintFrontmatter(index, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY })
                .findings,
        ];
        expect(
            findings.filter((finding) => finding.rule === "culture.parents-field-conflict"),
        ).toEqual([
            expect.objectContaining({
                severity: "warning",
                file: path.join(root, "child.md"),
                line: expect.any(Number),
            }),
        ]);
    });
    it("does not treat child-owned fields or agreeing parents as conflicts", () => {
        const root = tree({
            first: { appearanceProfile: distinct("one") },
            second: { appearanceProfile: distinct("two") },
            child: { parents: ["first", "second"], appearanceProfile: distinct("own") },
            agreed: { parents: ["first", "first"] },
        });
        expect(dataAt(records(root), "child").appearanceProfile).toEqual(distinct("own"));
        expect(dataAt(records(root), "agreed").appearanceProfile).toEqual(distinct("one"));
    });
    it("locates wrong-subtype, unresolved, and wrong-type parents individually", () => {
        const findings = lint({
            child: { data: { parents: ["law", "missing", "place-other"] } },
            law: { subType: "law" },
        });
        expect(
            findings.filter(
                (f) => /parents\./.test(f.message) || /parent.*culture/.test(f.message),
            ),
        ).toHaveLength(3);
        expect(findings.some((f) => f.message.includes("does not resolve"))).toBe(true);
        expect(findings.some((f) => f.message.includes("not culture"))).toBe(true);
    });
    it("reports every cyclic edge including self-parenting", () => {
        const findings = lint(
            {
                one: { data: { parents: ["two"] } },
                two: { data: { parents: ["one"] } },
                self: { data: { parents: ["self"] } },
            },
            true,
        );
        expect(findings.filter((f) => f.message.includes("cycle"))).toHaveLength(3);
        expect(findings.filter((f) => f.message.includes("cycle")).every((f) => f.line === 7)).toBe(
            true,
        );
    });
    it("ignores a broken parent edge while inheriting through a valid one", () => {
        const root = tree({
            valid: { lang: "good", appearanceProfile: profile },
            child: { parents: ["missing", "valid"] },
        });
        const problems: any[] = [];
        const output = records(root, problems);
        expect(recordAt(output, "child").lang).toBe("good");
        expect(dataAt(output, "child").appearanceProfile).toEqual(profile);
        expect(problems).toContainEqual(
            expect.objectContaining({ message: expect.stringContaining("does not resolve") }),
        );
    });
    it("accepts a diamond and structurally equal profiles regardless of map order", () => {
        const root = tree({
            grand: { lang: "one" },
            first: { parents: ["grand"], appearanceProfile: profile },
            second: {
                parents: ["grand"],
                appearanceProfile: { eye_color: { brown: 1 }, frame: { light: 1 } },
            },
            child: { parents: ["first", "second"] },
        });
        expect(recordAt(records(root), "child").lang).toBe("one");
        expect(dataAt(records(root), "child").appearanceProfile).toEqual(profile);
    });
    it("retains an explicit null child field rather than inheriting it", () => {
        const root = tree({
            parent: { appearanceProfile: profile },
            child: { parents: ["parent"], appearanceProfile: null },
        });
        expect(dataAt(records(root), "child").appearanceProfile).toBeNull();
    });
    it("uses a foreign culture's published resolved fields without walking its parents", () => {
        const root = tree({ child: { parents: ["other-note-lore-parent"] } });
        const foreign = {
            type: "lore",
            subType: "culture",
            parents: ["unavailable"],
            lang: "tongue",
            data: { appearanceProfile: profile },
        };
        const output = collectContentIndex(root, {
            contentPackage: "sohl",
            skipDirectories: [],
            foreignRecord: (key: string) =>
                key === "other-note-lore-parent" ? foreign : undefined,
        });
        expect(recordAt(output, "child").lang).toBe("tongue");
        expect(dataAt(output, "child").appearanceProfile).toEqual(profile);
    });
    it("keeps hierarchy diagnostics scoped to the selected culture and off JSONL", () => {
        const root = tree({
            broken: { parents: ["broken"] },
            parent: { lang: "good" },
            child: { parents: ["parent"] },
        });
        const problems: any[] = [];
        const output = records(root, problems);
        expect(cultureHierarchyProblems(output, "sohl-note-lore-broken")).toHaveLength(1);
        expect(cultureHierarchyProblems(output, "sohl-note-lore-child")).toEqual([]);
        expect(JSON.stringify(output)).not.toContain("culture-parents");
    });
    it("reports invalid parent entries once through the index and lint pipeline", () => {
        const root = tree({ child: { parents: ["missing", "law"] }, law: {} });
        fs.writeFileSync(
            path.join(root, "law.md"),
            "---\ntype: lore\nsubType: law\nshortcode: law\n---\nA law.\n",
        );
        const problems: any[] = [];
        const output = records(root, problems);
        const index = buildLinkIndex(root, { records: output, skipDirectories: [] });
        const findings = [
            ...problems,
            ...lintFrontmatter(index, { schemas: NOTE_SCHEMAS, vocabulary: NOTE_VOCABULARY })
                .findings,
        ];
        expect(findings.filter((f) => f.message.includes("does not resolve"))).toHaveLength(1);
        expect(findings.filter((f) => f.message.includes("subType is not culture"))).toHaveLength(
            1,
        );
        expect(findings.filter((f) => /data.parents/.test(f.message)).map((f) => f.line)).toEqual([
            7, 8,
        ]);
    });
    it("locates an invalid inherited profile on its authored parent without a duplicate child finding", () => {
        const root = tree({
            parent: { appearanceProfile: { frame: { impossible: 1 } } },
            child: { parents: ["parent"] },
        });
        const output = records(root);
        const index = buildLinkIndex(root, { records: output, skipDirectories: [] });
        const findings = lintFrontmatter(index, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
        }).findings;
        expect(
            findings.some(
                (f) =>
                    f.file === path.join(root, "parent.md") &&
                    f.message.includes("appearanceProfile"),
            ),
        ).toBe(true);
        expect(findings.filter((f) => f.file === path.join(root, "child.md"))).toEqual([]);
    });
    it("retains transitive inherited field sources without publishing provenance", () => {
        const root = tree({
            grand: { appearanceProfile: { frame: { impossible: 1 } } },
            parent: { parents: ["grand"] },
            child: { parents: ["parent"] },
        });
        const output = records(root);
        const source = cultureFieldSource(output, "sohl-note-lore-child", "appearanceProfile");
        expect(source).toMatchObject({
            file: path.join(root, "grand.md"),
            raw: fs.readFileSync(path.join(root, "grand.md"), "utf8"),
        });
        const findings = profileFindings(source, BEING_LOOK_VOCABULARY);
        expect(
            findings.some(
                (finding) => finding.file === path.join(root, "grand.md") && finding.line === 8,
            ),
        ).toBe(true);
        expect(
            cultureFieldSource(output, "sohl-note-lore-grand", "appearanceProfile"),
        ).toBeUndefined();
        expect(JSON.stringify(output)).not.toContain("inheritedSources");
    });

    it("retains a foreign field source without inventing a local file or position", () => {
        const root = tree({ child: { parents: ["other-note-lore-parent"] } });
        const foreign = {
            type: "lore",
            subType: "culture",
            data: { appearanceProfile: { frame: { impossible: 1 } } },
        };
        const output = collectContentIndex(root, {
            contentPackage: "sohl",
            skipDirectories: [],
            foreignRecord: (key: string) =>
                key === "other-note-lore-parent" ? foreign : undefined,
        });
        const source = cultureFieldSource(output, "sohl-note-lore-child", "appearanceProfile");
        expect(source.fm).toBe(foreign);
        expect(source.file).toBeUndefined();
        expect(source.raw).toBeUndefined();
        expect(
            profileFindings(source, BEING_LOOK_VOCABULARY).every(
                (finding) => finding.file === undefined && finding.line === undefined,
            ),
        ).toBe(true);
    });
});

it("inherits vehicle and being appearance profiles independently", () => {
    const vehicle = [
        {
            locomotion: "floating",
            fields: {
                form: { round_hull: 1 },
                material: { wood: 1 },
            },
        },
    ];
    const root = tree({
        parent: { appearanceProfile: profile, vehicleAppearanceProfile: vehicle },
        child: { parents: ["parent"] },
        own: { parents: ["parent"], vehicleAppearanceProfile: [{ ...vehicle[0], family: "Ship" }] },
    });
    const all = records(root);
    expect(dataAt(all, "child")).toMatchObject({
        appearanceProfile: profile,
        vehicleAppearanceProfile: vehicle,
    });
    expect(dataAt(all, "own")).toMatchObject({
        appearanceProfile: profile,
        vehicleAppearanceProfile: [{ ...vehicle[0], family: "Ship" }],
    });
});

it("reports conflicting inherited vehicle profiles and accepts an explicit override", () => {
    const first = [
        {
            locomotion: "wheeled",
            fields: {
                form: { open_body: 1 },
                material: { wood: 1 },
            },
        },
    ];
    const second = [{ ...first[0], fields: { ...first[0].fields, material: { pine: 1 } } }];
    const root = tree({
        first: { vehicleAppearanceProfile: first },
        second: { vehicleAppearanceProfile: second },
        child: { parents: ["first", "second"] },
        own: { parents: ["first", "second"], vehicleAppearanceProfile: second },
    });
    const problems: any[] = [];
    const all = records(root, problems);
    expect(dataAt(all, "child").vehicleAppearanceProfile).toBeUndefined();
    expect(dataAt(all, "own").vehicleAppearanceProfile).toEqual(second);
    expect(problems.some((item) => item.message.includes("disagree"))).toBe(true);
});
it("inherits a vehicle profile from a dependency without a file path", () => {
    const vehicleAppearanceProfile = [
        {
            locomotion: "carried",
            fields: {
                form: { litter: 1 },
                material: { wood: 1 },
            },
        },
    ];
    const root = tree({ child: { parents: ["other-note-lore-parent"] } });
    const foreign = { type: "lore", subType: "culture", data: { vehicleAppearanceProfile } };
    const all = collectContentIndex(root, {
        contentPackage: "sohl",
        skipDirectories: [],
        foreignRecord: (key: string) => (key === "other-note-lore-parent" ? foreign : undefined),
    });
    expect(dataAt(all, "child").vehicleAppearanceProfile).toEqual(vehicleAppearanceProfile);
});
