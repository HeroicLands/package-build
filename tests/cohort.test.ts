/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import YAML from "yaml";
import { describe, expect, it, vi } from "vitest";
import { Actors } from "../sohl/actors.mjs";
import { checkCohortData } from "../engine/cohort-data.mjs";
import { lintFrontmatter, lintNote } from "../engine/frontmatter-lint.mjs";
import { buildReferenceTargets } from "../engine/reference-targets.mjs";
import { createExceptionTracker } from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { NOTE_VOCABULARY } from "../engine/note-vocabulary.mjs";
import { NOTE_SCHEMAS } from "../sohl/note-schemas.mjs";
import { packForType } from "../engine/ids.mjs";
import { hasDocEntry, itemTypes } from "../engine/item-docs.mjs";

const members = [
    { shortcode: "guide", role: "director" },
    { shortcode: "guard", role: "member" },
    { shortcode: "porter", role: "subordinate" },
];
const frontmatter = (data: any = { members, leader: "guide" }) => ({
    type: "cohort",
    shortcode: "party",
    id: "cohortparty00000",
    name: { full: "Travelers" },
    data,
    sohl: { templatePriority: null },
});
const note = (data?: any) => {
    const fm = frontmatter(data);
    return { fm, file: "party.md", raw: `---\n${YAML.stringify(fm)}---\nA traveling party.\n` };
};
const index = () => ({
    contentPackage: "demo",
    types: new Set(["being", "cohort", "vehicle", "miscgear"]),
    packages: new Set(["demo", "foreign"]),
    referenceTargets: new Map<string, any>(
        members.map(({ shortcode }) => [
            `demo-sohl-being-${shortcode}`,
            { uuid: `Compendium.demo.actors.Actor.${shortcode}`, actorShortcode: shortcode },
        ]),
    ),
});
const compiler = () => {
    const c = new Actors({ contentBase: ".", dest: ".", skipDirectories: [] });
    c.itemsMap = new Map();
    c.linkIndex = index();
    return c;
};

describe("cohort rosters", () => {
    it("routes to Actors and documentation without claiming an Item", () => {
        expect(packForType("cohort")).toEqual({ pack: "actors", docType: "Actor" });
        expect(hasDocEntry("cohort")).toBe(true);
        expect(itemTypes().has("cohort")).toBe(false);
        expect(compiler().eligibleFor(frontmatter())).toBe(true);
        expect(compiler().eligibleFor({ ...frontmatter(), sohl: undefined })).toBe(false);
    });

    it("keeps authored order, roles, leader, prose and the Actor envelope", () => {
        const c = compiler();
        const fm = frontmatter();
        const before = structuredClone(fm);
        const memberships = vi.spyOn(c, "buildMemberships");
        const skills = vi.spyOn(c, "openUnopenedSkills");
        const actor = c.buildEntry(
            fm,
            "# Appearance {#appearance}\n\nTravelers.\n\n# Dossier {#dossier}\n\nA party.",
        );
        expect(actor).toMatchObject({
            type: "cohort",
            _id: fm.id,
            _key: `!actors!${fm.id}`,
            system: {
                shortcode: "party",
                leaderCode: "guide",
                members: members.map(({ shortcode, role }) => ({
                    shortcodeOrUuid: shortcode,
                    role,
                })),
            },
            items: [],
            ownership: { default: 0 },
        });
        expect(actor.system.appearance).toContain("Travelers.");
        expect(actor.system.dossier).toContain("A party.");
        expect(actor.prototypeToken.texture.src).toBe(actor.img);
        expect(actor.system).not.toHaveProperty("memberCount");
        expect(actor.system).not.toHaveProperty("healthBandCounts");
        expect(actor.system).not.toHaveProperty("scheduledActions");
        expect(memberships).not.toHaveBeenCalled();
        expect(skills).not.toHaveBeenCalled();
        expect(fm).toEqual(before);
        expect(c.errorCount).toBe(0);
    });

    it("compiles empty and leaderless rosters with a null leader", () => {
        for (const rows of [[], members]) {
            const c = compiler();
            expect(c.buildEntry(frontmatter({ members: rows }), "").system.leaderCode).toBeNull();
            expect(c.errorCount).toBe(0);
        }
    });

    it("keeps a leader's authored role without promoting the member", () => {
        const actor = compiler().buildEntry(frontmatter({ members, leader: "porter" }), "");
        expect(actor.system.leaderCode).toBe("porter");
        expect(actor.system.members[2]).toEqual({ shortcodeOrUuid: "porter", role: "subordinate" });
    });

    it.each([
        {},
        { members: null },
        { members: "guide" },
        { members: [null] },
        { members: [[]] },
        { members: [{}] },
        { members: [{ shortcode: "guide" }] },
        { members: [{ shortcode: "guide", role: "captain" }] },
        { members: [{ shortcode: "Guide", role: "member" }] },
        { members: [{ shortcode: "Actor.guide", role: "member" }] },
        { members: [{ shortcode: "", role: "member" }] },
        { members: [...members, members[0]] },
        { members, leader: "stranger" },
        { members, leader: null },
        { members, leader: "" },
        { members, leader: 1 },
        { members: [{ shortcode: "party", role: "member" }] },
        { members: [{ ...members[0], quantity: 2 }] },
    ])("rejects malformed roster %j", (data) => {
        expect(checkCohortData(note(data)).length).toBeGreaterThan(0);
    });

    it("locates duplicate members and invalid leaders at their authored keys", () => {
        const source = note({ members: [...members, members[0]], leader: "stranger" });
        const findings = checkCohortData(source);
        for (const finding of findings) {
            expect(finding.file).toBe("party.md");
            expect(finding.line).toBeGreaterThan(1);
            expect(finding.column).toBeGreaterThan(0);
        }
        expect(findings.map((finding: any) => finding.keyPath)).toEqual([
            ["data", "members", 3, "shortcode"],
            ["data", "leader"],
        ]);
    });

    it("accepts only unique SoHL Actor references, including dependencies", () => {
        const links = index();
        expect(checkCohortData(note(), { index: links })).toEqual([]);
        links.referenceTargets.delete("demo-sohl-being-guide");
        links.referenceTargets.set("foreign-sohl-being-guide", {
            uuid: "Compendium.foreign.actors.Actor.guide",
            actorShortcode: "guide",
        });
        expect(checkCohortData(note(), { index: links })).toEqual([]);
        links.referenceTargets.set("demo-sohl-vehicle-guide", {
            uuid: "Compendium.demo.actors.Actor.cart",
            actorShortcode: "guide",
        });
        expect(checkCohortData(note(), { index: links })[0].message).toContain("ambiguous");
        links.referenceTargets.delete("foreign-sohl-being-guide");
        links.referenceTargets.delete("demo-sohl-vehicle-guide");
        links.referenceTargets.set("demo-sohl-miscgear-guide", {
            uuid: "Compendium.demo.items.Item.guide",
        });
        links.referenceTargets.set("demo-hm3-being-guide", {
            uuid: "Compendium.demo.hm3actors.Actor.guide",
        });
        links.referenceTargets.set("demo-sohl-being-guide", { name: "Unpublished actor" } as any);
        expect(checkCohortData(note(), { index: links })[0].message).toContain("does not resolve");
    });

    it.each(["local", "dependency"])("resolves effective %s actor shortcodes", (scope) => {
        const pkg = scope === "local" ? "demo" : "foreign";
        const record = {
            package: pkg,
            type: "being",
            shortcode: "guide",
            sohl: { system: { shortcode: "scout" } },
            foundry: { sohl: { uuid: `Compendium.${pkg}.actors.Actor.guide` } },
        };
        const references = buildReferenceTargets([record]);
        const links = {
            ...index(),
            referenceTargets: scope === "local" ? references : new Map(),
            foreignReferences: scope === "dependency" ? references : new Map(),
            notes: scope === "local" ? [{ fm: record }] : [],
        };
        const source = note({
            members: [{ shortcode: "scout", role: "director" }],
            leader: "scout",
        });
        expect(checkCohortData(source, { index: links })).toEqual([]);
        const c = compiler();
        c.linkIndex = links;
        expect(c.buildEntry(source.fm, "").system).toMatchObject({
            members: [{ shortcodeOrUuid: "scout", role: "director" }],
            leaderCode: "scout",
        });
        expect(
            checkCohortData(note({ members: [members[0]] }), { index: links })[0].message,
        ).toContain("does not resolve");
        const collision = {
            ...record,
            shortcode: "other",
            foundry: {
                sohl: { uuid: `Compendium.${pkg}.actors.Actor.other` },
            },
        };
        const target = scope === "local" ? links.referenceTargets : links.foreignReferences;
        for (const [key, value] of buildReferenceTargets([collision])) target.set(key, value);
        expect(checkCohortData(source, { index: links })[0].message).toContain("ambiguous");
    });

    it("uses effective shortcodes for local lint and cohort self references", () => {
        const guide = {
            type: "being",
            shortcode: "guide",
            sohl: { system: { shortcode: "scout" } },
        };
        const links = { contentPackage: "demo", notes: [{ fm: guide }] };
        const source: any = note({ members: [{ shortcode: "scout", role: "member" }] });
        expect(checkCohortData(source, { index: links })).toEqual([]);
        links.notes.push({ fm: { ...guide, shortcode: "other" } });
        expect(checkCohortData(source, { index: links })[0].message).toContain("ambiguous");
        source.fm.sohl.system = { shortcode: "scout" };
        expect(checkCohortData(source, { index: links })[0].message).toContain("own member");
    });

    it.each([null, ""])(
        "does not substitute note identity for native shortcode %j",
        (shortcode) => {
            const record = {
                package: "foreign",
                type: "being",
                shortcode: "guide",
                sohl: { system: { shortcode } },
                foundry: { sohl: { uuid: "Compendium.foreign.actors.Actor.guide" } },
            };
            const source = note({ members: [members[0]] });
            expect(
                checkCohortData(source, {
                    index: {
                        referenceTargets: buildReferenceTargets([record]),
                    },
                })[0].message,
            ).toContain("does not resolve");
        },
    );

    it("requires explicit numeric or null template priority", () => {
        const fm = frontmatter({ members: [] });
        delete (fm.sohl as any).templatePriority;
        const c = compiler();
        expect(() => c.buildEntry(fm, "")).toThrow("Missing required templatePriority");
        for (const priority of [null, 0, 2]) {
            (fm.data as any).templatePriority = priority;
            expect(c.buildEntry(fm, "").system.templatePriority).toBe(priority);
        }
    });

    it("keeps roster errors visible to lint and compilation despite an exception", () => {
        const source = {
            ...note({ members: [{ shortcode: "missing", role: "member" }] }),
            address: "demo-sohl-cohort-party",
        };
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            contentPackage: "demo",
            entries: [
                { rule: "cohort.roster-invalid", address: "*", reason: "Member is unavailable." },
            ],
        });
        const result = lintFrontmatter({ ...index(), notes: [source] } as any, {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            exceptionTracker: tracker,
        });
        expect(
            result.findings.filter((finding: any) => finding.rule === "cohort.roster-invalid"),
        ).toHaveLength(1);
        expect(tracker.counts()).toEqual([0]);
        const c = compiler();
        vi.spyOn(c, "noteError").mockImplementation(() => {});
        expect(() => c.buildEntry(source.fm, "")).toThrow("Invalid cohort roster");
        expect(c.errorCount).toBe(1);
    });

    it("reports invalid references during compilation", () => {
        const c = compiler();
        const error = vi.spyOn(c, "noteError").mockImplementation(() => {});
        expect(() =>
            c.buildEntry(frontmatter({ members: [{ shortcode: "missing", role: "member" }] }), ""),
        ).toThrow("Invalid cohort roster");
        expect(c.errorCount).toBe(1);
        expect(error).toHaveBeenCalledWith(
            expect.stringContaining("does not resolve"),
            expect.objectContaining({ rule: "cohort.roster-invalid" }),
        );
    });

    it("checks local lint records and keeps item ownership on members", () => {
        const links = {
            contentPackage: "demo",
            types: new Set(["being"]),
            packages: new Set(["demo"]),
            notes: members.map(({ shortcode }) => ({ fm: { type: "being", shortcode, sohl: {} } })),
        };
        expect(checkCohortData(note(), { index: links })).toEqual([]);
        delete (links.notes[0].fm as any).sohl;
        expect(checkCohortData(note(), { index: links })[0].message).toContain("does not resolve");
        for (const key of ["data", "sohl"]) {
            const source: any = note();
            source.fm[key].items = [];
            expect(checkCohortData(source)[0]).toMatchObject({ keyPath: [key, "items"] });
        }
    });

    it("keeps the roster in one authored location", () => {
        const source: any = note();
        source.fm.sohl.system = { members: [], leaderCode: "guard" };
        expect(checkCohortData(source).map((f: any) => f.keyPath)).toEqual([
            ["sohl", "system", "members"],
            ["sohl", "system", "leaderCode"],
        ]);
    });

    it("registers the complete note vocabulary and its validation", () => {
        const findings = lintNote(note({ members: [{ ...members[0], role: "captain" }] }), {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            addressContext: { package: "demo", system: "note" },
        });
        expect(findings.some((f: any) => f.rule === "cohort.roster-invalid")).toBe(true);
    });
});
