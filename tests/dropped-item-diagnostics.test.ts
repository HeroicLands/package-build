/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Items } from "../sohl/items.mjs";
import { Actors } from "../sohl/actors.mjs";
import { Hm3Actors } from "../hm3/actors.mjs";
import { catalogueKey } from "../engine/actor-compiler.mjs";
import { canonicalKey, parseAddress } from "../engine/address.mjs";
import { createPackRouter, routerFor } from "../engine/pack-router.mjs";
import { buildCompileCorpus, rejectedCorpusNotes } from "../engine/compile-corpus.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { generatePacksJson } from "../engine/generate.mjs";
import { configFromData } from "../engine/pack-config.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";
import { HM3_DOCUMENT_SUBTYPES } from "../hm3/document-subtypes.mjs";
import { contentPackage } from "../engine/content-package.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { buildContentLinkIndex } from "../engine/helpers.mjs";
import {
    createExceptionTracker,
    createDiagnosticRuleRegistry,
} from "../engine/diagnostic-rules.mjs";
import { createPackageDiagnosticRuleRegistry } from "../engine/rule-registry.mjs";
import { CONTENT_LINK_RULES } from "../engine/rules-content-links.mjs";

/** Exercise the shared Item loop with a small document envelope. */
class SkillPass extends Items {
    async prepare() {
        this.linkIndex = this.corpus.linkIndex;
        this.currentDate = "1";
    }
    selects(fm: any) {
        return fm.type === "skill";
    }
    buildEntry(fm: any) {
        return {
            _id: fm.id,
            name: fm.name.full,
            type: this.itemSubtype(fm),
            system: { shortcode: fm.shortcode },
        };
    }
}

let root: string;
let content: string;
let output: string;
let errors: ReturnType<typeof vi.spyOn>;
const packageName = contentPackage();

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "dropped-item-"));
    content = path.join(root, "content");
    output = path.join(root, "items");
    fs.mkdirSync(content);
    fs.mkdirSync(output);
    errors = vi.spyOn(console, "error").mockImplementation(() => {});
    // An actor reports an item it cannot embed as a warning; both severities
    // are read from one list, and each test names the severity it expects.
    vi.spyOn(console, "warn").mockImplementation((...args) => console.error(...args));
});
afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

function source(code: string, body: string) {
    const file = path.join(content, `${code}.md`);
    fs.writeFileSync(
        file,
        `---\ntype: skill\nshortcode: ${code}\nname: { full: ${code} }\nsohl: {}\ndata:\n  events:\n    - id: change\n      when: "1"\n      summary: A change.\n---\n\n${body}\n`,
    );
    return file;
}
function pass(options: any = {}) {
    const parsed = new Map();
    const problems: any[] = [];
    const config = { ...loadPackConfig() };
    const records = indexRecordsFor({
        contentBase: content,
        skipDirectories: [],
        parsed,
        problems,
    });
    const index = buildContentLinkIndex(content, { resolveOrNull: () => null }, { records });
    const compiler = new SkillPass({
        contentBase: content,
        dest: output,
        skipDirectories: [],
        ...options,
    });
    compiler.corpus = {
        records,
        parsed,
        problems,
        rejectedNotes: rejectedCorpusNotes({ config, parsed, problems }),
        foreign: {},
        linkIndex: index,
        config,
    };
    return compiler;
}
function generationConfig(exceptions: any[] = []) {
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "localproof", version: "1.0.0" }),
    );
    return configFromData(
        {
            contentPackage: "localproof",
            exceptions,
            packageKind: "modules",
            compatibility: { minimum: "14", verified: "14.367" },
            stats: { lastModifiedBy: "diagnosticproof0" },
            systems: { sohl: { compatibility: { verified: "0.9.0" } } },
            itemBuilders: ["sohl"],
            packs: [
                { name: "items", type: "Item", system: "sohl", mayBeEmpty: true },
                { name: "actors", type: "Actor", system: "sohl" },
            ],
        },
        path.join(root, "package-build.config.yaml"),
    );
}
function actor(droppedItems?: Map<string, any>, ActorClass: any = Actors) {
    const compiler = new ActorClass({
        contentBase: content,
        dest: output,
        skipDirectories: [],
        ...(droppedItems ? { droppedItems } : {}),
    });
    compiler.corpus = { config: { ...loadPackConfig() } };
    return compiler;
}
function resolve(
    compiler: any,
    shortcode = "first",
    options: any = {},
    items = new Map(),
    type = "skill",
    name = "First actor",
) {
    return compiler.resolveEmbedded(
        items,
        name,
        type,
        shortcode,
        {},
        "sohl.items[0]",
        name,
        options,
    );
}
function messages() {
    return errors.mock.calls.map((args: any[]) => String(args[0])).join("\n");
}

describe("dropped local item causes", () => {
    it("keeps a waived duplicate document id from overwriting its owner", async () => {
        for (const code of ["first", "second"]) {
            const file = source(code, "Text.");
            fs.writeFileSync(
                file,
                fs.readFileSync(file, "utf8").replace("data:", "data:\n  id: sharedDocumentId"),
            );
        }
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            entries: [
                {
                    rule: "compile.document-id-duplicate",
                    address: "*",
                    reason: "Accepted authored id",
                },
            ],
            contentPackage: packageName,
        });
        const items = pass({ exceptionTracker: tracker, docType: "Item", packSystem: "sohl" });
        tracker.registerNotes([...items.corpus.linkIndex.sourceAddresses.values()]);
        await items.compile();
        expect(items.compiledCount).toBe(1);
        expect(items.errorCount).toBe(1);
        expect(fs.readdirSync(output)).toHaveLength(1);
        expect(items.droppedItems.size).toBe(1);
        expect([...items.droppedItems.values()][0].cause.rule).toBe("compile.document-incomplete");
        expect(messages()).not.toContain("compile.document-id-duplicate");
        expect(messages()).toContain("compile.document-incomplete");
        expect(tracker.counts()).toEqual([1]);
        expect(tracker.audit()).toEqual([]);
    });

    it.each(["authorability", "construction"])(
        "accounts for waived %s refusals without repeating them in actor causes",
        async (stage) => {
            const files = [source("first", "Text."), source("second", "Text.")];
            for (const file of files)
                fs.writeFileSync(
                    file,
                    fs
                        .readFileSync(file, "utf8")
                        .replace("sohl: {}", "sohl:\n  system:\n    parentSkillCode: invalid"),
                );
            const rules = createPackageDiagnosticRuleRegistry();
            expect(rules.waivable("compile.document-incomplete")).toBe(false);
            const tracker = createExceptionTracker({
                rules,
                entries: [
                    {
                        rule: "compile.derived-field-authored",
                        address: "skill-first",
                        reason: "Accepted authored field",
                    },
                ],
                contentPackage: packageName,
            });
            const droppedItems = new Map();
            for (const packName of ["items", "extra"]) {
                const items = pass({
                    packName,
                    packSystem: "sohl",
                    docType: "Item",
                    exceptionTracker: tracker,
                    droppedItems,
                });
                if (stage === "construction") {
                    const assertAuthorable = items.assertAuthorable.bind(items);
                    vi.spyOn(items, "assertAuthorable").mockImplementation(() => {});
                    vi.spyOn(items, "buildEntry").mockImplementation((fm) => {
                        assertAuthorable(fm);
                        throw new Error("Authored derived field requires a refusal");
                    });
                }
                tracker.registerNotes([...items.corpus.linkIndex.sourceAddresses.values()]);
                errors.mockClear();
                await items.compile();
                expect(items.compiledCount).toBe(0);
                expect(items.errorCount).toBe(2);
                expect(fs.readdirSync(output)).toEqual([]);
                expect(tracker.counts()).toEqual([1]);
                expect(tracker.audit()).toEqual([]);
                expect(droppedItems.size).toBe(2);
                for (const [at, shortcode] of ["first", "second"].entries()) {
                    const rule =
                        at === 0 ? "compile.document-incomplete" : "compile.derived-field-authored";
                    expect(
                        droppedItems.get(canonicalKey(packageName, "sohl", "skill", shortcode)),
                    ).toMatchObject({
                        source: files[at],
                        cause: {
                            rule,
                            address: canonicalKey(packageName, "sohl", "skill", shortcode),
                            line: 7,
                            column: 5,
                        },
                    });
                    const reports = errors.mock.calls.map((args: any[]) => String(args[0]));
                    const report = reports.find((message) => message.includes(files[at]));
                    expect(report).toContain(rule);
                    if (at === 0) {
                        expect(report).not.toContain("compile.derived-field-authored");
                        expect(report).not.toContain("parentSkillCode");
                    }
                }
                expect(messages().match(/compile\.derived-field-authored/g)).toHaveLength(1);
                for (const [at, shortcode] of ["first", "second"].entries()) {
                    errors.mockClear();
                    const compiler = actor(droppedItems);
                    compiler.corpus = items.corpus;
                    compiler.linkIndex = items.linkIndex;
                    expect(resolve(compiler, shortcode)).toBeNull();
                    const model = parseAddress(
                        `skill-${shortcode}`,
                        { package: packageName, system: "note", types: new Set(["skill"]) },
                        { declared: true },
                    );
                    const models = new Map();
                    expect(
                        compiler.buildNeutralItems(
                            models,
                            "actor",
                            { data: { items: [{ model }] } },
                            [],
                            "Neutral actor",
                        ).items,
                    ).toEqual([]);
                    expect(models.size).toBe(0);
                    expect(compiler.errorCount).toBe(0);
                    const findings = errors.mock.calls.map((args: any[]) => String(args[0]));
                    expect(findings).toHaveLength(2);
                    for (const message of findings) {
                        expect(message).toContain("dropped");
                        expect(message).toContain("warning:");
                        expect(message).toContain(`${files[at]}:7:5:`);
                        expect(message).toContain(
                            at === 0 ?
                                "compile.document-incomplete"
                            :   "compile.derived-field-authored",
                        );
                        if (at === 0) {
                            expect(message).not.toContain("compile.derived-field-authored");
                            expect(message).not.toContain("parentSkillCode");
                        }
                    }
                }
            }
        },
    );

    it.each([true, false])(
        "accounts for waived routing across pack passes when the first routingReporter is %s",
        async (firstReporter) => {
            const file = source("first", "Text.");
            const otherFile = source("second", "Text.");
            for (const target of [file, otherFile])
                fs.writeFileSync(
                    target,
                    fs.readFileSync(target, "utf8").replace("data:", "data:\n  pack: unknown"),
                );
            const rules = createPackageDiagnosticRuleRegistry();
            expect(rules.waivable("compile.pack-routing-incomplete")).toBe(false);
            const tracker = createExceptionTracker({
                rules,
                entries: [
                    {
                        rule: "compile.pack-routing-invalid",
                        address: "skill-first",
                        reason: "Accepted routing declaration",
                    },
                ],
                contentPackage: packageName,
            });
            const router = createPackRouter([
                { name: "items", type: "Item", system: "sohl", default: true },
                { name: "extra", type: "Item", system: "sohl" },
            ]);
            const droppedItems = new Map();
            for (const [at, routingReporter] of [firstReporter, !firstReporter].entries()) {
                const items = pass({
                    router,
                    packName: at === 0 ? "items" : "extra",
                    packSystem: "sohl",
                    docType: "Item",
                    routingReporter,
                    exceptionTracker: tracker,
                    droppedItems,
                });
                tracker.registerNotes([...items.corpus.linkIndex.sourceAddresses.values()]);
                errors.mockClear();
                await items.compile();
                expect(items.compiledCount).toBe(0);
                expect(fs.readdirSync(output)).toEqual([]);
                expect(items.errorCount).toBe(routingReporter ? 2 : 0);
                expect(tracker.counts()).toEqual([1]);
                expect(tracker.audit()).toEqual([]);
                expect(droppedItems.size).toBe(2);
                expect(
                    droppedItems.get(canonicalKey(packageName, "sohl", "skill", "first")),
                ).toMatchObject({
                    source: file,
                    cause: {
                        rule: "compile.pack-routing-incomplete",
                        address: canonicalKey(packageName, "sohl", "skill", "first"),
                    },
                });
                expect(
                    droppedItems.get(canonicalKey(packageName, "sohl", "skill", "second")),
                ).toMatchObject({
                    source: otherFile,
                    cause: { rule: "compile.pack-routing-invalid" },
                });
                const reported = errors.mock.calls.map((args: any[]) => String(args[0]));
                expect(reported).toHaveLength(routingReporter ? 2 : 0);
                if (routingReporter) {
                    expect(
                        reported.filter((message) =>
                            message.includes("compile.pack-routing-invalid"),
                        ),
                    ).toHaveLength(1);
                    expect(reported.find((message) => message.includes(file))).toContain(
                        "compile.pack-routing-incomplete",
                    );
                }
                errors.mockClear();
                const compiler = actor(droppedItems);
                compiler.corpus = items.corpus;
                compiler.linkIndex = items.linkIndex;
                expect(resolve(compiler)).toBeNull();
                const model = parseAddress(
                    "skill-first",
                    { package: packageName, system: "note", types: new Set(["skill"]) },
                    { declared: true },
                );
                const models = new Map();
                expect(
                    compiler.buildNeutralItems(
                        models,
                        "actor",
                        { data: { items: [{ model }] } },
                        [],
                        "Neutral actor",
                    ).items,
                ).toEqual([]);
                expect(models.size).toBe(0);
                expect(compiler.errorCount).toBe(0);
                const findings = errors.mock.calls.map((args: any[]) => String(args[0]));
                expect(findings).toHaveLength(2);
                for (const message of findings) {
                    expect(message).toContain("dropped");
                    expect(message).toContain("warning:");
                    expect(message).toContain(file);
                    expect(message).toContain("compile.pack-routing-incomplete");
                    expect(message).not.toContain("compile.pack-routing-invalid");
                    expect(message).not.toContain("unknown");
                }
            }
        },
    );

    it.each([true, false])(
        "retains routing failures when routingReporter is %s",
        async (routingReporter) => {
            const file = source("first", "Text.");
            fs.writeFileSync(
                file,
                fs.readFileSync(file, "utf8").replace("data:", "data:\n  pack: unknown"),
            );
            const router = createPackRouter([{ name: "items", type: "Item", system: "sohl" }]);
            const items = pass({
                router,
                packName: "items",
                packSystem: "sohl",
                docType: "Item",
                routingReporter,
            });
            await items.compile();
            expect(items.compiledCount).toBe(0);
            expect(items.errorCount).toBe(routingReporter ? 1 : 0);
            expect(items.droppedItems.size).toBe(1);
            errors.mockClear();
            const compiler = actor(items.droppedItems);
            compiler.corpus = items.corpus;
            compiler.linkIndex = items.linkIndex;
            expect(resolve(compiler)).toBeNull();
            const model = parseAddress(
                "skill-first",
                { package: packageName, system: "note", types: new Set(["skill"]) },
                { declared: true },
            );
            const models = new Map();
            expect(
                compiler.buildNeutralItems(
                    models,
                    "actor",
                    { data: { items: [{ model }] } },
                    [],
                    "Neutral actor",
                ).items,
            ).toEqual([]);
            expect(models.size).toBe(0);
            const findings = errors.mock.calls.map((args: any[]) => String(args[0]));
            expect(findings).toHaveLength(2);
            for (const message of findings) {
                expect(message).toContain("dropped");
                expect(message).toContain("warning:");
                expect(message).toContain(file);
                expect(message).toContain("compile.pack-routing-invalid");
                expect(message).toContain("unknown");
            }
        },
    );

    it("keeps an unroutable note out of systems whose block it does not carry", async () => {
        const file = source("first", "Text.");
        fs.writeFileSync(
            file,
            fs
                .readFileSync(file, "utf8")
                .replace("sohl: {}", "hm3: {}")
                .replace("data:", "data:\n  pack: unknown"),
        );
        const items = pass({
            router: createPackRouter([{ name: "items", type: "Item", system: "sohl" }]),
            packName: "items",
            packSystem: "sohl",
            docType: "Item",
        });
        await items.compile();
        expect(items.droppedItems.size).toBe(0);
    });

    it.each([
        ["bad-code", "skill", "sohl: {}"],
        ["first", "skill", "hm3: {}"],
        ["first", "skill", "sohl: []"],
        ["first", "skill", "sohl: { type: unknown }"],
        ["first", "being", "sohl: {}"],
    ])(
        "does not retain an unidentifiable or inapplicable indexed item: %s / %s / %s",
        async (code, type, block) => {
            const file = source(code, "Text.");
            fs.writeFileSync(
                file,
                fs
                    .readFileSync(file, "utf8")
                    .replace("type: skill", `type: ${type}`)
                    .replace("sohl: {}", `package: foreign\n${block}`),
            );
            const items = pass();
            expect(items.corpus.records).toEqual([]);
            expect(items.corpus.problems.length).toBeGreaterThan(0);
            await items.compile();
            expect(items.droppedItems.size).toBe(0);
        },
    );

    it("retains the first indexing cause under the owning package and emitted subtype", async () => {
        class MissilePass extends SkillPass {
            static documentSubtypes = HM3_DOCUMENT_SUBTYPES;
            selects(fm: any) {
                return fm.type === "projectilegear";
            }
        }
        const file = source("first", "Text.");
        fs.writeFileSync(
            file,
            fs
                .readFileSync(file, "utf8")
                .replace("type: skill", "type: projectilegear")
                .replace("sohl: {}", "package: foreign\nhm3: {}"),
        );
        const prepared = pass();
        const firstCause = prepared.corpus.problems[0];
        prepared.corpus.problems.push({ ...firstCause, message: "Another indexing failure" });
        prepared.corpus.rejectedNotes = rejectedCorpusNotes(prepared.corpus);
        const items = new MissilePass({
            contentBase: content,
            dest: output,
            skipDirectories: [],
            corpus: prepared.corpus,
        });
        await items.compile();
        expect([...items.droppedItems.keys()]).toEqual([
            canonicalKey(packageName, "hm3", "missilegear", "first"),
        ]);
        expect([...items.droppedItems.values()][0].cause).toBe(firstCause);
        errors.mockClear();
        expect(
            resolve(actor(items.droppedItems, Hm3Actors), "first", {}, new Map(), "projectilegear"),
        ).toBeNull();
        expect(messages()).toContain("frontmatter.package-forbidden");
        expect(messages()).not.toContain("Another indexing failure");
        errors.mockClear();
        expect(resolve(actor(items.droppedItems))).toBeNull();
        expect(messages()).not.toContain("dropped");
    });

    it("retains the unwaivable incomplete-index cause after the authored finding is waived", async () => {
        const entries = [
            {
                rule: "frontmatter.package-forbidden",
                address: "skill-first",
                reason: "Accepted declaration",
            },
        ];
        const config = generationConfig(entries);
        fs.mkdirSync(config.paths.content, { recursive: true });
        const file = path.join(config.paths.content, "Rejected.md");
        fs.writeFileSync(
            file,
            "---\ntype: skill\nshortcode: first\npackage: foreign\nsohl: {}\n---\n",
        );
        const tracker = createExceptionTracker({
            rules: createPackageDiagnosticRuleRegistry(),
            entries,
            contentPackage: config.contentPackage,
        });
        const session = await createContentSession({ config, indexExceptionStage: tracker });
        try {
            const corpus = await session.compileCorpus();
            expect(tracker.counts()).toEqual([1]);
            const items = new SkillPass({
                contentBase: config.paths.content,
                dest: output,
                skipDirectories: [],
                corpus,
            });
            await items.compile();
            const compiler = actor(items.droppedItems);
            compiler.corpus = corpus;
            errors.mockClear();
            expect(resolve(compiler)).toBeNull();
            expect(messages()).toContain("content.index-incomplete");
            expect(messages()).toContain(file);
            expect(messages()).not.toContain("frontmatter.package-forbidden");
        } finally {
            await session.dispose();
        }
    });

    it.each([false, true])(
        "carries indexing failures through generation with a captured session: %s",
        async (captured) => {
            const config = generationConfig();
            fs.mkdirSync(config.paths.content, { recursive: true });
            const rejected = path.join(config.paths.content, "Rejected.md");
            fs.writeFileSync(
                rejected,
                "---\ntype: skill\nshortcode: first\nname: { full: First }\npackage: foreign\nsohl: {}\n---\n",
            );
            for (const code of ["native", "neutral"]) {
                fs.writeFileSync(
                    path.join(config.paths.content, `${code}.md`),
                    `---\ntype: being\nshortcode: ${code}\nname: { full: ${code} }\nsohl: {}\n---\n`,
                );
            }
            const session = captured ? await createContentSession({ config }) : undefined;
            try {
                const corpus = await buildCompileCorpus({
                    config,
                    contentBase: config.paths.content,
                    skipDirectories: config.skipDirectories,
                    router: routerFor(config),
                    session,
                });
                expect(corpus.records.some((record: any) => record.shortcode === "first")).toBe(
                    false,
                );
                const rejectedNote = corpus.rejectedNotes.get("localproof-note-skill-first");
                expect(rejectedNote.source).toBe(rejected);
                expect(rejectedNote.cause).toMatchObject({
                    file: rejected,
                    line: 5,
                    rule: "frontmatter.package-forbidden",
                });
                const foreign = new Map([
                    [
                        catalogueKey("skill", "first", "foreign"),
                        { name: "Foreign skill", type: "skill", system: { shortcode: "first" } },
                    ],
                ]);
                const foreignResults: any[] = [];
                const localResults: any[] = [];
                vi.spyOn(Actors.prototype, "convertBody").mockReturnValue("");
                vi.spyOn(Actors.prototype, "buildEntry").mockImplementation(function (
                    this: any,
                    fm: any,
                ) {
                    if (fm.shortcode === "native") {
                        localResults.push(
                            resolve(
                                this,
                                "first",
                                { modelPackage: "localproof" },
                                foreign,
                                "skill",
                                fm.shortcode,
                            ),
                        );
                    } else {
                        const model = parseAddress(
                            "skill-first",
                            { package: "localproof", system: "note", types: new Set(["skill"]) },
                            { declared: true },
                        );
                        localResults.push(
                            this.buildNeutralItems(
                                foreign,
                                fm.id,
                                { data: { items: [{ model }] } },
                                [],
                                fm.shortcode,
                            ).items,
                        );
                    }
                    foreignResults.push(
                        resolve(
                            this,
                            "first",
                            { modelPackage: "foreign" },
                            foreign,
                            "skill",
                            fm.shortcode,
                        )?.name,
                    );
                    return {
                        _id: fm.id,
                        name: fm.shortcode,
                        type: "character",
                        system: {},
                        items: [],
                    };
                });
                errors.mockClear();
                expect(await generatePacksJson({ config, session })).toBeGreaterThan(0);
                expect(localResults).toEqual([null, []]);
                expect(foreignResults).toEqual(["Foreign skill", "Foreign skill"]);
                const findings = errors.mock.calls
                    .map((args: any[]) => String(args[0]))
                    .filter((message: string) => message.includes("actor.item-predefined-missing"));
                expect(findings).toHaveLength(2);
                for (const message of findings) {
                    expect(message).toContain("dropped");
                    expect(message).toContain("warning:");
                    expect(message).toContain(`${rejected}:5:`);
                    expect(message).toContain("frontmatter.package-forbidden");
                    expect(message).not.toContain('model "foreign-');
                }
            } finally {
                await session?.dispose();
            }
        },
    );

    it("reports the first retained cause and source for every actor carrying the item", async () => {
        const file = source("first", "[[skill-Missing|Missing]] and [[skill-Other|Other]]");
        const items = pass();
        await items.compile();
        expect(items.compiledCount).toBe(0);
        expect(items.errorCount).toBe(2);
        const compiler = actor(items.droppedItems);
        for (const name of ["First actor", "Second actor"]) {
            const actorFile = path.join(content, `${name}.md`);
            fs.writeFileSync(actorFile, "---\nsohl:\n  items:\n    - model: skill-first\n---\n");
            compiler.currentNote = { absPath: actorFile };
            expect(resolve(compiler, "first", {}, new Map(), "skill", name)).toBeNull();
        }
        expect(compiler.errorCount).toBe(0);
        const actorMessages = errors.mock.calls
            .map((args: any[]) => String(args[0]))
            .filter((message: string) => message.includes("actor.item-predefined-missing"));
        expect(actorMessages).toHaveLength(2);
        for (const [at, message] of actorMessages.entries()) {
            expect(message).toContain(at === 0 ? "First actor.md:4:" : "Second actor.md:4:");
            expect(message).toContain(`model "${packageName}-sohl-skill-first"`);
            expect(message).toContain("dropped");
            expect(message).toContain("warning:");
            expect(message).toContain(`${file}:13:1`);
            expect(message).toContain("link.shortcode-case");
            expect(message).toContain("skill-Missing");
            expect(message).not.toContain("skill-Other");
        }
    });

    it("retains the first non-waived cause and rejects direct event links", async () => {
        source("first", "[[skill-Missing|Missing]] and [[#change|Change]]");
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
            entries: [
                {
                    rule: "link.shortcode-case",
                    address: "skill-first",
                    reason: "Accepted miscased link",
                },
            ],
            contentPackage: packageName,
        });
        tracker.registerNotes([canonicalKey(packageName, "note", "skill", "first")]);
        const items = pass({ exceptionTracker: tracker });
        await items.compile();
        expect(items.compiledCount).toBe(0);
        expect(items.errorCount).toBe(1);
        expect(tracker.counts()).toEqual([1]);
        errors.mockClear();
        expect(resolve(actor(items.droppedItems))).toBeNull();
        expect(messages()).toContain("link.event-anchor");
        expect(messages()).not.toContain("link.shortcode-case");
    });

    it("does not record a note whose only finding is waived", async () => {
        source("first", "[[skill-Missing|Missing]]");
        const tracker = createExceptionTracker({
            rules: createDiagnosticRuleRegistry(CONTENT_LINK_RULES),
            entries: [
                {
                    rule: "link.shortcode-case",
                    address: "skill-first",
                    reason: "Accepted miscased link",
                },
            ],
            contentPackage: packageName,
        });
        tracker.registerNotes([canonicalKey(packageName, "note", "skill", "first")]);
        const items = pass({ exceptionTracker: tracker });
        await items.compile();
        expect(items.errorCount).toBe(0);
        expect(items.compiledCount).toBe(1);
        expect(items.droppedItems.size).toBe(0);
    });

    it("retains a source cause even when its diagnostic is deduplicated across notes", async () => {
        source("first", "Text.");
        source("second", "Text.");
        const items = pass();
        const external = path.join(content, "included.md");
        vi.spyOn(items, "convertBody").mockImplementation(() => {
            items.reportConvertBodyFindings([
                {
                    file: external,
                    line: 7,
                    column: 3,
                    rule: "link.event-anchor",
                    message: "An event is not a prose anchor",
                },
            ]);
            return "";
        });
        await items.compile();
        expect(items.compiledCount).toBe(0);
        expect(items.errorCount).toBe(1);
        errors.mockClear();
        const compiler = actor(items.droppedItems);
        for (const code of ["first", "second"]) {
            expect(resolve(compiler, code)).toBeNull();
        }
        expect(messages().split(`${external}:7:3`)).toHaveLength(3);
    });

    it("retains located authoring and builder failures", async () => {
        source("first", "Text.");
        const items = pass();
        vi.spyOn(items, "assertAuthorable").mockImplementation(() => {
            throw Object.assign(new Error("Invalid authored field"), {
                position: { line: 6, column: 3 },
                rule: "compile.system-key-undeclared",
            });
        });
        await items.compile();
        expect(resolve(actor(items.droppedItems))).toBeNull();
        expect(messages()).toContain("Invalid authored field");
        expect(messages()).toContain("first.md:6:3");
        vi.restoreAllMocks();
        errors = vi.spyOn(console, "error").mockImplementation(() => {});
        const builder = pass();
        vi.spyOn(builder, "buildEntry").mockImplementation(() => {
            throw new Error("The item cannot be built");
        });
        await builder.compile();
        expect(resolve(actor(builder.droppedItems))).toBeNull();
        expect(messages()).toContain("dropped");
        expect(messages()).toContain("The item cannot be built");
    });

    it("keeps missing and foreign models separate from a dropped local model", async () => {
        source("first", "[[skill-Missing|Missing]]");
        const items = pass();
        await items.compile();
        const compiler = actor(items.droppedItems);
        errors.mockClear();
        for (const [code, options] of [
            ["absent", {}],
            ["first", { modelPackage: "foreign" }],
        ] as const) {
            expect(resolve(compiler, code, options)).toBeNull();
        }
        expect(messages()).toContain("no predefined item");
        expect(messages()).not.toContain("dropped");
        const foreign = new Map([
            [
                catalogueKey("skill", "first", "foreign"),
                { name: "Foreign skill", type: "skill", system: { shortcode: "first" } },
            ],
        ]);
        expect(resolve(compiler, "first", { modelPackage: "foreign" }, foreign)?.name).toBe(
            "Foreign skill",
        );
    });

    it("scopes causes to the package, system, subtype, shortcode and build", async () => {
        source("first", "[[skill-Missing|Missing]]");
        const items = pass();
        await items.compile();
        const anotherPackage = actor(items.droppedItems);
        anotherPackage.corpus.config.contentPackage = "another";
        errors.mockClear();
        expect(resolve(anotherPackage)).toBeNull();
        expect(resolve(actor(items.droppedItems, Hm3Actors))).toBeNull();
        expect(
            resolve(
                actor(items.droppedItems),
                "first",
                { systemTypes: true },
                new Map(),
                "weapongear",
            ),
        ).toBeNull();
        expect(resolve(actor(items.droppedItems), "other")).toBeNull();
        expect(resolve(actor())).toBeNull();
        expect(messages()).not.toContain("dropped");
        errors.mockClear();
        expect(
            resolve(actor(items.droppedItems), "FIRST", { modelPackage: packageName }),
        ).toBeNull();
        expect(messages()).toContain("dropped");
    });

    it("resolves an unqualified model within the captured build package", async () => {
        source("first", "[[skill-Missing|Missing]]");
        const items = pass();
        items.corpus.config.contentPackage = "another";
        await items.compile();
        const compiler = actor(items.droppedItems);
        compiler.corpus.config.contentPackage = "another";
        const model = compiler.readModel("skill-first", 0, "First actor");
        expect(model.package).toBe("another");
        errors.mockClear();
        expect(resolve(compiler, model.shortcode, { modelPackage: model.package })).toBeNull();
        expect(messages()).toContain('model "another-sohl-skill-first"');
        expect(messages()).toContain("dropped");
    });

    it("does not reuse a cause in a fresh compile of the same corpus", async () => {
        source("first", "[[skill-Missing|Missing]]");
        const first = pass();
        await first.compile();
        const second = pass();
        second.corpus = first.corpus;
        vi.spyOn(second, "convertBody").mockReturnValue("Text.");
        await second.compile();
        expect(second.compiledCount).toBe(1);
        expect(second.droppedItems.size).toBe(0);
        expect(first.droppedItems.size).toBe(1);
    });
    it("does not reconstruct a rejected local neutral model", async () => {
        source("first", "[[skill-Missing|Missing]]");
        const items = pass();
        await items.compile();
        const compiler = actor(items.droppedItems);
        compiler.corpus = items.corpus;
        compiler.linkIndex = items.linkIndex;
        errors.mockClear();
        const models = new Map();
        const model = parseAddress(
            "skill-first",
            { package: packageName, system: "note", types: new Set(["skill"]) },
            { declared: true },
        );
        const result = compiler.buildNeutralItems(
            models,
            "actor",
            { data: { items: [{ model }] } },
            [],
            "First actor",
        );
        expect(result.items).toEqual([]);
        expect(models.size).toBe(0);
        expect(compiler.errorCount).toBe(0);
        expect(messages()).toContain("dropped");
        expect(messages()).toContain("link.shortcode-case");
    });

    it("keys a rejected model by the system's emitted subtype", async () => {
        class MissilePass extends SkillPass {
            static documentSubtypes = HM3_DOCUMENT_SUBTYPES;
            selects(fm: any) {
                return fm.type === "projectilegear";
            }
        }
        const file = source("first", "[[skill-Missing|Missing]]");
        fs.writeFileSync(
            file,
            fs
                .readFileSync(file, "utf8")
                .replace("type: skill", "type: projectilegear")
                .replace("sohl: {}", "hm3: {}"),
        );
        const prepared = pass();
        const items = new MissilePass({
            contentBase: content,
            dest: output,
            skipDirectories: [],
            corpus: prepared.corpus,
        });
        await items.compile();
        expect(items.compiledCount).toBe(0);
        expect(
            items.droppedItems.has(canonicalKey(packageName, "hm3", "missilegear", "first")),
        ).toBe(true);
        errors.mockClear();
        expect(
            resolve(actor(items.droppedItems, Hm3Actors), "first", {}, new Map(), "projectilegear"),
        ).toBeNull();
        expect(messages()).toContain("dropped");
        expect(messages()).toContain(`${packageName}-hm3-projectilegear-first`);
    });

    it("does not label an emitted item as dropped when it has a nonfatal error", async () => {
        source("first", "Text.");
        const items = pass();
        const build = items.buildEntry.bind(items);
        vi.spyOn(items, "buildEntry").mockImplementation((fm: any) => {
            items.noteError("An emitted field is undeclared", {
                rule: "compile.system-key-undeclared",
            });
            items.errorCount++;
            return build(fm);
        });
        await items.compile();
        expect(items.errorCount).toBe(1);
        expect(items.compiledCount).toBe(1);
        expect(items.droppedItems.size).toBe(0);
    });
});
