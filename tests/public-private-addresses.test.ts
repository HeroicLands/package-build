/* SPDX-License-Identifier: GPL-3.0-or-later */
import { afterEach, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { ITEM_FIELDS } from "../sohl/item-fields.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { decodeNoteAddresses } from "../engine/note-addresses.mjs";
import { collectContentIndex, resolveCultures } from "../engine/content-index.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";

const trees: string[] = [];
afterEach(() =>
    trees.splice(0).forEach((tree) => fs.rmSync(tree, { recursive: true, force: true })),
);

function cultureFixture(route: string, override?: string) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "private-culture-"));
    trees.push(root);
    const write = (shortcode, fields) =>
        fs.writeFileSync(
            path.join(root, `${shortcode}.md`),
            `---\n${YAML.stringify({ shortcode, name: { full: shortcode }, ...fields })}---\nAn account.\n`,
        );
    write("hidden", { type: "lore", subType: "culture", tags: ["gm"] });
    write("public", { type: "lore", subType: "culture" });
    write("source", {
        type: route === "parents" ? "affiliation" : "place",
        subType: route === "parents" ? "guild" : "site",
        ...(route === "parents" ? {} : { tags: ["gm"] }),
        data: {
            culture: "lore-hidden",
            ...(route === "governed" ?
                { government: { ref: "affiliation-reader", secret: true } }
            :   {}),
        },
    });
    write("reader", {
        type: "affiliation",
        subType: "polity",
        data: {
            ...(route === "seat" ? { seat: { ref: "place-source", secret: true } } : {}),
            ...(route === "parents" ? { parents: ["affiliation-source"] } : {}),
            ...(override ? { culture: `lore-${override}` } : {}),
        },
    });
    const records = collectContentIndex(root, {
        contentPackage: "demo",
        skipDirectories: [],
        problems: [],
    });
    resolveCultures(records, { contentPackage: "demo" });
    const config = {
        ...loadPackConfig(),
        contentPackage: "demo",
        relationships: { requires: [] },
    };
    const index = buildLinkIndex(root, { config, records, skipDirectories: [] });
    const note = index.notes.find((entry) => entry.fm.shortcode === "reader");
    const findings = lintNote(note, {
        index,
        schemas: NOTE_SCHEMAS,
        vocabulary: NOTE_VOCABULARY,
    }).filter((finding) => finding.message.includes("GM-only"));
    return { root, records, note, findings };
}

it.each(["seat", "parents", "governed"])(
    "locates a private culture derived through %s at its authored cause",
    (route) => {
        const { root, records, note, findings } = cultureFixture(route);
        expect(note.fm.data.culture.shortcode).toBe("hidden");
        expect(note.raw).not.toContain("culture:");
        const derived = findings.filter((finding) => finding.message.includes("resolves to"));
        expect(derived).toHaveLength(1);
        const file = path.join(root, route === "governed" ? "source.md" : "reader.md");
        expect(derived[0].file).toBe(file);
        const line = fs.readFileSync(file, "utf8").split("\n")[derived[0].line - 1];
        expect(line.slice(derived[0].column - 1)).toContain(
            route === "governed" ? "lore-hidden"
            : route === "parents" ? "affiliation-source"
            : "place-source",
        );
        expect(derived[0].message).toContain("explicit public `data.culture`");
        expect(derived[0].message).not.toContain("{ref:");
        expect(JSON.stringify(records)).not.toContain("cultureSource");
    },
);

it.each(["seat", "parents", "governed"])(
    "accepts an explicit public culture over the %s derivation",
    (route) => {
        const { note, findings } = cultureFixture(route, "public");
        expect(note.fm.data.culture.shortcode).toBe("public");
        expect(findings).toEqual([]);
    },
);

it("locates an explicit private culture at its own authored field", () => {
    const { root, note, findings } = cultureFixture("seat", "hidden");
    expect(note.cultureSource).toBeUndefined();
    expect(findings).toHaveLength(1);
    expect(findings[0].file).toBe(path.join(root, "reader.md"));
    const line = note.raw.split("\n")[findings[0].line - 1];
    expect(line.slice(findings[0].column - 1)).toContain("lore-hidden");
    expect(findings[0].message).toContain("`data.culture` names");
});

const cases = [
    {
        type: "place",
        subType: "site",
        data: { government: "affiliation-hidden" },
        target: "affiliation",
        path: "data.government",
        secret: true,
    },
    {
        type: "affiliation",
        subType: "guild",
        data: { seat: "place-hidden" },
        target: "place",
        path: "data.seat",
        secret: true,
    },
    {
        type: "affiliation",
        subType: "guild",
        data: { parents: ["affiliation-hidden"] },
        target: "affiliation",
        path: "data.parents.0",
        secret: false,
    },
    {
        type: "being",
        subType: "character",
        data: { homes: ["place-hidden"] },
        target: "place",
        path: "data.homes.0",
        secret: false,
    },
    {
        type: "being",
        subType: "character",
        data: { affiliations: { "affiliation-hidden": { rank: 1 } } },
        target: "affiliation",
        path: "data.affiliations.affiliation-hidden",
        secret: false,
    },
];

function check(
    input,
    { privateSource = false, privateTarget = true, decoded = false, foreign = false } = {},
) {
    const { target: targetType, path: _path, secret: _secret, ...fields } = input;
    const fm = {
        shortcode: "reader",
        name: { full: "Reader" },
        ...fields,
        ...(privateSource ? { tags: ["gm"] } : {}),
    };
    const raw = `---\n${YAML.stringify(fm)}---\nA body link [[affiliation-hidden]].\n`;
    const target = {
        type: targetType ?? "affiliation",
        shortcode: "hidden",
        tags: privateTarget ? ["gm"] : [],
    };
    const source = decoded ? decodeNoteAddresses(fm, { package: "demo" }) : fm;
    const findings = lintNote(
        { fm: source, raw, file: "/notes/Reader.md" },
        {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            systems: { sohl: { fields: ITEM_FIELDS, fieldVocabulary: true } },
            index: {
                contentPackage: foreign ? "elsewhere" : "demo",
                types: new Set(Object.keys(NOTE_VOCABULARY)),
                notes: [{ fm: target }],
                addressHit: () => ({ fm: target }),
                shortcodeHit: () => target,
            },
            addressContext: { package: "demo" },
        },
    );
    return { raw, findings: findings.filter((finding) => finding.message.includes("GM-only")) };
}

it.each(cases)("locates a public $path reference to a private source", (input) => {
    const { raw, findings } = check(input);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ file: "/notes/Reader.md", severity: "error" });
    expect(findings[0].message).toContain(input.path);
    expect(raw.split("\n")[findings[0].line - 1].slice(findings[0].column - 1)).toContain("hidden");
    expect(findings[0].message.includes("{ref: Address, secret: true}")).toBe(input.secret);
    if (!input.secret) expect(findings[0].message).toContain("remove the reference");
});

it.each(cases)("keeps actual and ordinary references for $path", (input) => {
    expect(check(input, { privateSource: true }).findings).toEqual([]);
    expect(check(input, { privateTarget: false }).findings).toEqual([]);
    expect(check(input, { foreign: true }).findings).toEqual([]);
    expect(check(input, { decoded: true }).findings).toHaveLength(1);
});

it("permits supported secret forms, null and body links without changing the source", () => {
    for (const input of cases.slice(0, 2)) {
        const key = input.type === "place" ? "government" : "seat";
        for (const value of [{ ref: input.data[key], secret: true }, null])
            expect(check({ ...input, data: { [key]: value } }).findings).toEqual([]);
    }
    expect(
        check({
            type: "being",
            subType: "character",
            data: { affiliations: { "affiliation-hidden": { rank: 1, secret: true } } },
        }).findings,
    ).toEqual([]);
    expect(check({ type: "place", subType: "site", data: {} }).findings).toEqual([]);
});

it("checks a typed system Address and locates an entry after an ordinary list target", () => {
    const system = check({
        type: "affiliation",
        subType: "guild",
        target: "place",
        sohl: { system: { seat: "place-hidden" } },
    });
    expect(system.findings).toHaveLength(1);
    expect(system.findings[0].message).toContain("sohl.system.seat");
    const list = check({
        type: "place",
        subType: "site",
        target: "place",
        data: { parents: [null, "place-hidden"] },
    });
    expect(list.findings).toHaveLength(1);
    expect(list.findings[0].message).toContain("data.parents.1");
});
