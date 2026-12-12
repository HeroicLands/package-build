/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The item-type registry, asserted from a **second consumer's** point of view:
 * a repository whose `itemBuilders` are not SoHL's at all.
 *
 * `item-builders.test.ts` covers the registry this repository ships. This file
 * covers the half only a foreign registry can prove — that the builder the
 * compiler dispatches to is the one the consumer configured, not the table the
 * package happens to hold. In this repository the two are the same
 * object, so nothing but a foreign configuration can tell them apart.
 *
 * Out of process, because the resolved configuration is loaded once per module
 * graph: a second config has to be a second process.
 */

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, "..");
const CONFIG_URL = pathToFileURL(path.join(PACKAGE_ROOT, "content-config.mjs")).href;
const ITEMS_URL = pathToFileURL(path.join(PACKAGE_ROOT, "sohl/items.mjs")).href;

const GEAR_ICONS: Record<string, string> = {
    armorgear: "systems/sohl/icons/breastplate.svg",
    concoctiongear: "systems/sohl/icons/flask.svg",
    containergear: "systems/sohl/icons/sack.svg",
    miscgear: "systems/sohl/icons/questionmark.svg",
    projectilegear: "systems/sohl/icons/arrow.svg",
    weapongear: "systems/sohl/icons/sword.svg",
};

/** The `system` builder every variant below shares, as source. */
const RELIC_SYSTEM = `(fm) => ({ builtBy: "consumer", power: fm.sohl?.power ?? 0 })`;

/** The bare-function entry: a builder, and no art of its own. */
const BARE_BUILDER = `{ relic: ${RELIC_SYSTEM} }`;

/**
 * The paired entry: the same builder, with the consumer's own default art.
 *
 * Written as a bare `icons/…` path on purpose — a registry's default art is a
 * pathname, resolved against *this* consumer's asset root.
 */
const RELIC_ART = "icons/relic.svg";
const RELIC_ART_RESOLVED = "modules/sohl-relics/icons/relic.svg";
const PAIRED_BUILDER = `{
        relic: { system: ${RELIC_SYSTEM}, img: ${JSON.stringify(RELIC_ART)} },
    }`;

/**
 * A throwaway consumer repository that ships **one** item type of its own,
 * `relic`, and none of SoHL's.
 *
 * The builder stamps `builtBy` so the compiled `system` block names the table
 * it came from: no SoHL builder writes that field, and no SoHL builder could
 * produce this type at all.
 *
 * @param builders  The `itemBuilders` literal, as source. Defaults to the bare
 *   builder function — the shape that carries no art of its own.
 * @param imports  Static imports supplying the builder expression.
 * @param systems  The game systems this consumer compiles for.
 * @returns The absolute path of the consumer's `package-build.config.mjs`.
 */
function consumerRepo(
    builders: string = BARE_BUILDER,
    imports: string = "",
    systems: Record<string, unknown> = {},
): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sohl-builders-"));
    fs.mkdirSync(path.join(root, "vault/notes"), { recursive: true });
    fs.mkdirSync(path.join(root, "meta"), { recursive: true });
    fs.writeFileSync(
        path.join(root, "meta/module.template.json"),
        `${JSON.stringify(
            {
                id: "sohl-relics",
                packs: [],
                compatibility: { minimum: "14.412" },
            },
            null,
            2,
        )}\n`,
        "utf8",
    );

    const configPath = path.join(root, "package-build.config.mjs");
    fs.writeFileSync(
        configPath,
        `import { defineConfig } from ${JSON.stringify(CONFIG_URL)};
${imports}

export default defineConfig({
    rootDir: ${JSON.stringify(root)},
    contentPackage: "relics",
    foundryPackage: "sohl-relics",
    packageKind: "modules",
    compatibility: { minimum: "14.359", verified: "14.359" },
    stats: {
        lastModifiedBy: "relicsbuilder00",
    },
    paths: { content: "vault/notes" },
    itemBuilders: ${builders},
    systems: ${JSON.stringify(systems)},
    packs: [{ name: "items", type: "Item" }],
});
`,
        "utf8",
    );
    return configPath;
}

/** The stock consumer's packs: gear items, and the journal its prose compiles into. */
const STOCK_PACKS =
    'packs: [{ name: "items", type: "Item" }, { name: "journals", type: "JournalEntry", default: true }],';

/** JavaScript configurations supply the exported registry object. */
function stockConsumerRepo(
    systems: Record<string, unknown> = {
        sohl: { compatibility: { verified: "0.9.0" } },
    },
): string {
    const configPath = consumerRepo(
        "ITEM_BUILDERS",
        `import { ITEM_BUILDERS } from ${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "sohl/item-builders.mjs")).href)};`,
        systems,
    );
    fs.writeFileSync(
        configPath,
        fs
            .readFileSync(configPath, "utf8")
            .replace('packs: [{ name: "items", type: "Item" }],', STOCK_PACKS),
    );
    return configPath;
}

/**
 * Run a script against the consumer's configuration and return what it wrote
 * to stdout, parsed.
 *
 * @param configPath  The consumer's config file, named through the environment.
 * @param body        The module body to run.
 */
function underConfig(configPath: string, body: string): any {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", body], {
        cwd: os.tmpdir(),
        encoding: "utf8",
        env: { ...process.env, PACKAGE_BUILD_CONFIG: configPath },
    });
    if (result.status !== 0) {
        throw new Error(`consumer build failed:\n${result.stderr}`);
    }
    return JSON.parse(result.stdout);
}

/** The compiler, constructed against the consumer's own content tree. */
const PREAMBLE = `
    const { Items } = await import(${JSON.stringify(ITEMS_URL)});
    const { loadPackConfig } = await import(${JSON.stringify(
        pathToFileURL(path.join(PACKAGE_ROOT, "engine/pack-config.mjs")).href,
    )});
    const items = new Items({ skipDirectories: [],
        contentBase: loadPackConfig().paths.content,
        dest: loadPackConfig().paths.packJson,
    });
    // The one file these notes name. An art slot resolves through the compile's
    // index, and \`buildEntry\` is called here without a compile behind it.
    items.linkIndex = {
        types: new Set(["icon", "image", "audio"]),
        packages: new Set(["relics"]),
        contentPackage: "relics",
        assets: new Map([
            ["relics-none-icon-itembag",
                { package: "relics", asset: { path: "icons/svg/item-bag.svg" } }],
        ]),
        foreign: new Map(),
    };
`;

/** One `relic` note's frontmatter, as the walk would hand it over. */
const RELIC_FM = `{
    id: "AAAAAAAAAAAAAAAA",
    type: "relic",
    shortcode: "relic1",
    name: { full: "Cracked Signet" },
    data: { icon: "itembag" },
    sohl: { power: 7, templatePriority: null },
}`;

describe("a consumer's own itemBuilders table is the one that compiles", () => {
    const configPath = consumerRepo();

    it(
        "dispatches to the builder the consumer configured",
        () => {
            const entry = underConfig(
                configPath,
                `${PREAMBLE}
            const entry = items.buildEntry(${RELIC_FM}, "");
            process.stdout.write(JSON.stringify(entry));`,
            );

            expect(entry.type).toBe("relic");
            // Only the consumer's table can have produced this: SoHL's registry has
            // no `relic` builder, and no SoHL builder writes `builtBy`.
            expect(entry.system.builtBy).toBe("consumer");
            expect(entry.system.power).toBe(7);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "claims exactly the types that consumer's table registers",
        () => {
            const selected = underConfig(
                configPath,
                `${PREAMBLE}
            process.stdout.write(JSON.stringify({
                relic: items.selects({ type: "relic" }),
                skill: items.selects({ type: "skill" }),
                types: [...loadPackConfig().itemTypes],
            }));`,
            );

            expect(selected.relic).toBe(true);
            // The registry guarantee, from the other side: the whitelist is the keys of
            // the table the consumer supplied, so SoHL's types are not in it.
            expect(selected.skill).toBe(false);
            expect(selected.types).toEqual(["relic"]);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "cannot fall back to the package's own builders",
        () => {
            // The bug this test exists for: the whitelist came from configuration
            // while the dispatch read the module-level table, so a type the
            // consumer never declared still compiled — with SoHL's builder.
            const outcome = underConfig(
                configPath,
                `${PREAMBLE}
            let error = null;
            try {
                items.buildEntry({
                    id: "BBBBBBBBBBBBBBBB",
                    type: "skill",
                    shortcode: "skill1",
                    name: { full: "Intrusion" },
                    data: { icon: "itembag" },
                    sohl: { subType: "physical", templatePriority: null },
                }, "");
            } catch (e) {
                error = String(e.message);
            }
            process.stdout.write(JSON.stringify({ error }));`,
            );

            expect(outcome.error).toMatch(/no builder.*skill/i);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

/** The file `RELIC_FM` names, after the asset-root resolution every note gets. */
const NOTE_IMG_RESOLVED = "modules/sohl-relics/icons/item-bag.svg";

/** The same relic note, with no art of its own — the case #7 is about. */
const RELIC_FM_NO_IMG = `{
    id: "CCCCCCCCCCCCCCCC",
    type: "relic",
    shortcode: "relic2",
    name: { full: "Tarnished Torc" },
    sohl: { power: 3, templatePriority: null },
}`;

describe("a consumer's own item type has default art of its own", () => {
    it(
        "falls back to the art paired with the consumer's builder",
        () => {
            // The whole point: no `img:` on the note, no entry in any SoHL-owned
            // table, and the item still compiles with a sensible icon.
            const entry = underConfig(
                consumerRepo(PAIRED_BUILDER),
                `${PREAMBLE}
            const entry = items.buildEntry(${RELIC_FM_NO_IMG}, "");
            process.stdout.write(JSON.stringify(entry));`,
            );

            expect(entry.img).toBe(RELIC_ART_RESOLVED);
            expect(entry.system.builtBy).toBe("consumer");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "still lets a note override the configured default",
        () => {
            // Paired art is a *default*, not a policy: the address the note names
            // wins, as it always has.
            const entry = underConfig(
                consumerRepo(PAIRED_BUILDER),
                `${PREAMBLE}
            const entry = items.buildEntry(${RELIC_FM}, "");
            process.stdout.write(JSON.stringify(entry));`,
            );

            expect(entry.img).toBe(NOTE_IMG_RESOLVED);
            expect(entry.img).not.toBe(RELIC_ART_RESOLVED);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "keeps the bare-function entry working when every note names its own art",
        () => {
            // Pairing art is opt-in. A consumer whose notes all name art never
            // needs it, and its existing single-function table must keep compiling.
            const entry = underConfig(
                consumerRepo(BARE_BUILDER),
                `${PREAMBLE}
            const entry = items.buildEntry(${RELIC_FM}, "");
            process.stdout.write(JSON.stringify(entry));`,
            );

            expect(entry.img).toBe(NOTE_IMG_RESOLVED);
            expect(entry.system.builtBy).toBe("consumer");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "fails naming the consumer's own registry, not a SoHL module",
        () => {
            // The reported bug. It is still an error to have neither — the build
            // must not silently ship a mismatched icon — but the error has to point
            // at a table the consumer can actually add to, rather than naming
            // `@heroiclands/package-build/sohl/default-item-art`, which is SoHL's
            // runtime data and closed to consumers.
            const outcome = underConfig(
                consumerRepo(BARE_BUILDER),
                `${PREAMBLE}
            let error = null;
            try {
                items.buildEntry(${RELIC_FM_NO_IMG}, "");
            } catch (e) {
                error = String(e.message);
            }
            process.stdout.write(JSON.stringify({ error }));`,
            );

            expect(outcome.error).toMatch(/no default art.*relic/i);
            expect(outcome.error).toMatch(/itemBuilders/);
            expect(outcome.error).not.toMatch(/default-item-art/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("a setting consumer using the stock SoHL gear builders", () => {
    it(
        "requires a declared system for stock default icons",
        () => {
            expect(() =>
                underConfig(
                    stockConsumerRepo({}),
                    `${PREAMBLE}
                    items.buildEntry({ id: "AAAAAAAAAAAAAAAA", type: "miscgear",
                        shortcode: "gear", name: { full: "Gear" },
                        sohl: { templatePriority: null } }, "");`,
                ),
            ).toThrow(/declares no relationship with a package of that name/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "rejects a registry name in a JavaScript configuration",
        () => {
            expect(() => underConfig(consumerRepo('"sohl"'), PREAMBLE)).toThrow(
                /`itemBuilders` must be an object/,
            );
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "checks producer references against the setting's real note index",
        () => {
            const configPath = stockConsumerRepo();
            const content = path.join(path.dirname(configPath), "vault/notes");
            for (const [code, name] of [
                ["wpnc", "Weaponcraft"],
                ["mtlc", "Metalcraft"],
                ["mnrl", "Mineralogy"],
            ]) {
                fs.writeFileSync(
                    path.join(content, `${code}.md`),
                    [
                        "---",
                        "type: skill",
                        "subType: craft",
                        `shortcode: ${code}`,
                        `name: {full: ${name}}`,
                        "sohl: {subType: craft, templatePriority: null}",
                        "---",
                        "A crafting skill.",
                    ].join("\n"),
                );
            }
            const result = underConfig(
                configPath,
                `${PREAMBLE}
            const { buildLinkIndex } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/content-links.mjs")).href)});
            const { lintNote } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/frontmatter-lint.mjs")).href)});
            const { NOTE_SCHEMAS } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "sohl/note-schemas.mjs")).href)});
            const index = buildLinkIndex(loadPackConfig().paths.content, { skipDirectories: [] });
            const check = (skill) => lintNote({ file: "Gear.md", type: "miscgear", raw: "",
                fm: { type: "miscgear", shortcode: "gear", data: { kind: "miscgear", craft: { skill, secondary: ["mtlc", "mnrl", "unknown"] } },
                    sohl: {} },
            }, { schemas: NOTE_SCHEMAS, index }).filter((finding) => /craft/.test(finding.message));
            process.stdout.write(JSON.stringify({ valid: check("wpnc"), missing: check("unknown"), malformed: check(" wpnc ") }));
        `,
            );
            expect(result.valid).toEqual([]);
            expect(result.missing).toHaveLength(1);
            expect(result.missing[0].message).toContain("no note or fetched index declares it");
            expect(result.malformed).toHaveLength(1);
            expect(result.malformed[0].message).toContain("must be a shortcode");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "writes crafting inputs from a setting content tree into compiled items",
        () => {
            const configPath = stockConsumerRepo();
            const content = path.join(path.dirname(configPath), "vault/notes");
            fs.writeFileSync(
                path.join(content, "producer.md"),
                "---\ntype: skill\nsubType: craft\nshortcode: wpnc\nname: {full: Weaponcraft}\ndata: {pack: none}\n---\nA craft skill.\n",
            );
            const types = [
                "armorgear",
                "concoctiongear",
                "containergear",
                "miscgear",
                "projectilegear",
                "weapongear",
            ];
            types.forEach((type, index) =>
                fs.writeFileSync(
                    path.join(content, `${type}.md`),
                    [
                        "---",
                        `type: ${type}`,
                        `shortcode: gear${index}`,
                        "name: {full: Gear}",
                        "data: {kind: miscgear, weight: 3, craft: {skill: wpnc, secondary: [mtlc, mnrl, mtlc]}}",
                        "sohl:",
                        "  subType: potion",
                        "  templatePriority: null",
                        "  system:",
                        "    craftCost: 12",
                        "    craftTime: 240",
                        "---",
                        "",
                        "An article of gear.",
                    ].join("\n"),
                ),
            );
            const result = underConfig(
                configPath,
                `${PREAMBLE}
            const fs = await import("node:fs");
            const path = await import("node:path");
            const { createRequire } = await import("node:module");
            createRequire(${JSON.stringify(CONFIG_URL)})("loglevel").setLevel("silent");
            fs.mkdirSync(loadPackConfig().paths.packJson, { recursive: true });
            const diagnostics = [];
            const warn = console.warn;
            const error = console.error;
            console.warn = (...parts) => diagnostics.push(parts.join(" "));
            console.error = (...parts) => diagnostics.push(parts.join(" "));
            try { await items.compile(); }
            finally { console.warn = warn; console.error = error; }
            const output = fs.readdirSync(loadPackConfig().paths.packJson)
                .filter((file) => file.endsWith(".json"))
                .map((file) => JSON.parse(fs.readFileSync(path.join(loadPackConfig().paths.packJson, file), "utf8")));
            process.stdout.write(JSON.stringify({ errors: items.errorCount, compiled: items.compiledCount, output, diagnostics }));
        `,
            );
            expect(result.errors, result.diagnostics.join("\n")).toBe(0);
            expect(result.compiled).toBe(types.length);
            expect(result.output.map((item) => item.type).sort()).toEqual([...types].sort());
            for (const item of result.output) {
                expect(item.system).toMatchObject({
                    craftCost: 12,
                    craftTime: 240,
                    craftSkillCode: "wpnc",
                    craftSecondarySkillCodes: ["mtlc", "mnrl", "mtlc"],
                    weightBase: 3,
                });
                expect(item.img).toBe(GEAR_ICONS[item.type]);
                expect(item._stats.systemId).toBe("sohl");
                expect(item._stats.systemVersion).toBe("0.9.0");
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "compiles every gear type with crafting inputs and preserves source independence",
        () => {
            const result = underConfig(
                stockConsumerRepo(),
                `${PREAMBLE}
            items.corpus = { records: ["wpnc", "wdwc"].map((shortcode) => ({ type: "skill", shortcode })), config: { ...loadPackConfig(), contentPackage: "relics" } };
            const types = ["armorgear", "concoctiongear", "containergear", "miscgear", "projectilegear", "weapongear"];
            const output = types.map((type, index) => {
                const secondary = ["mtlc", "mnrl", "mtlc"];
                const fm = {
                    id: "AAAAAAAAAAAAAAA" + index, type, shortcode: "gear" + index,
                    name: { full: "Gear" }, data: { kind: "miscgear", weight: 3, craft: { skill: "wpnc", secondary } },
                    sohl: { subType: "potion", templatePriority: null,
                        system: { craftCost: 0, craftTime: 0.5 } },
                };
                const first = items.buildEntry(fm, "");
                const second = items.buildEntry(fm, "");
                first.system.craftSecondarySkillCodes.push("wdwc");
                const override = items.buildEntry({ ...fm, sohl: { ...fm.sohl,
                    system: { craftCost: null, craftTime: 0, craftSkillCode: "wdwc", craftSecondarySkillCodes: [] },
                } }, "");
                const bare = items.buildEntry({ ...fm, data: { kind: "miscgear", weight: 3 }, sohl: { subType: "potion", templatePriority: null } }, "");
                return { second, secondary, override, bare };
            });
            process.stdout.write(JSON.stringify(output));
        `,
            );
            expect(result).toHaveLength(6);
            for (const { second, secondary, override, bare } of result) {
                expect(second.system).toMatchObject({
                    craftCost: 0,
                    craftTime: 0.5,
                    craftSkillCode: "wpnc",
                    craftSecondarySkillCodes: ["mtlc", "mnrl", "mtlc"],
                    weightBase: 3,
                    quantity: 1,
                    templatePriority: null,
                });
                expect(secondary).toEqual(["mtlc", "mnrl", "mtlc"]);
                expect(override.system).toMatchObject({
                    craftCost: null,
                    craftTime: 0,
                    craftSkillCode: "wdwc",
                    craftSecondarySkillCodes: [],
                });
                expect(bare.system).toMatchObject({
                    craftCost: null,
                    craftTime: null,
                    craftSkillCode: "",
                    craftSecondarySkillCodes: [],
                });
                expect(second.img).toBe(GEAR_ICONS[second.type]);
                expect(second._stats.systemId).toBe("sohl");
                expect(second._stats.systemVersion).toBe("0.9.0");
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "uses a declared dependency index for stock gear expenses",
        () => {
            const result = underConfig(
                stockConsumerRepo(),
                `${PREAMBLE}
                const fs = await import("node:fs");
                const path = await import("node:path");
                const os = await import("node:os");
                const { loadForeignIndexes } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/metadata-index.mjs")).href)});
                const root = fs.mkdtempSync(path.join(os.tmpdir(), "craft-rate-index-"));
                try {
                    const dir = path.join(root, "rates@0.1.0");
                    fs.mkdirSync(dir, { recursive: true });
                    fs.writeFileSync(path.join(dir, "rates-metadata.jsonl"), JSON.stringify({
                        package: "rates", type: "skill", subType: "craft", shortcode: "glas",
                        name: { full: "Glassworking" },
                        address: { canonical: "rates-sohl-skill-glas", slug: "skill-glas" },
                        sohl: { craft: { expense: { valuePerDay: 6, costPerDay: 2.5, hoursPerDay: 10 } } },
                    }) + "\\n");
                    fs.writeFileSync(path.join(dir, ".complete"), JSON.stringify({ file: "rates-metadata.jsonl", sha256: null }));
                    const config = { ...loadPackConfig(), paths: { metadataCache: root },
                        relationships: { systems: [{ id: "rates", manifest: "https://example.invalid/system.json" }] } };
                    items.linkIndex.foreign = loadForeignIndexes(config, ["relics"]).index;
                    items.corpus = { records: [], config: { ...loadPackConfig(), contentPackage: "relics" } };
                    const result = items.buildEntry({ id: "AAAAAAAAAAAAAAAA", type: "miscgear", shortcode: "gear",
                        name: { full: "Gear" }, data: { kind: "miscgear", value: 2.5, craft: { skill: "glas" } },
                        sohl: { templatePriority: null } }, "");
                    process.stdout.write(JSON.stringify(result.system));
                } finally { fs.rmSync(root, { recursive: true, force: true }); }
            `,
            );
            expect(result.craftCost).toBe(25 / 24);
            expect(result.craftTime).toBe(25 / 6);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "derives stock weapon expenses for a weapon that states its weaponCategory",
        () => {
            const result = underConfig(
                stockConsumerRepo(),
                `${PREAMBLE}
                items.corpus = {
                    records: [{
                        package: "relics", type: "skill", subType: "craft", shortcode: "wpnc",
                        name: { full: "Weaponcraft" },
                        address: { canonical: "relics-sohl-skill-wpnc", slug: "skill-wpnc" },
                        sohl: { craft: { expense: { valuePerDay: 6, costPerDay: 2.5, hoursPerDay: 10 } } },
                    }],
                    config: { ...loadPackConfig(), contentPackage: "relics" },
                };
                const result = items.buildEntry({ id: "BBBBBBBBBBBBBBBB", type: "weapongear", shortcode: "blade",
                    name: { full: "Blade" }, data: { value: 2.5, craft: { skill: "wpnc" } },
                    sohl: { templatePriority: null, system: { weaponCategory: "sword" } } }, "");
                process.stdout.write(JSON.stringify(result.system));
            `,
            );
            expect(result.weaponCategory).toBe("sword");
            expect(result.craftSkillCode).toBe("wpnc");
            expect(result.craftCost).toBe(25 / 24);
            expect(result.craftTime).toBe(25 / 6);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "compiles gear against a declared dependency and prefers a local shortcode",
        () => {
            const configPath = stockConsumerRepo();
            const root = path.dirname(configPath);
            const cache = path.join(root, "metadata");
            const config = fs
                .readFileSync(configPath, "utf8")
                .replace(
                    'paths: { content: "vault/notes" },',
                    `paths: { content: "vault/notes", metadataCache: "metadata" },\n    relationships: { systems: [{ id: "rates", manifest: "https://example.invalid/system.json" }] },`,
                );
            fs.writeFileSync(configPath, config);
            const dir = path.join(cache, "rates@0.1.0");
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(
                path.join(dir, "rates-metadata.jsonl"),
                JSON.stringify({
                    package: "rates",
                    type: "skill",
                    subType: "craft",
                    shortcode: "glas",
                    name: { full: "Glassworking" },
                    address: { canonical: "rates-sohl-skill-glas", slug: "skill-glas" },
                    sohl: {
                        craft: { expense: { valuePerDay: 6, costPerDay: 2.5, hoursPerDay: 10 } },
                    },
                }) + "\n",
            );
            fs.writeFileSync(
                path.join(dir, ".complete"),
                JSON.stringify({ file: "rates-metadata.jsonl", sha256: null }),
            );
            const content = path.join(root, "vault/notes");
            fs.writeFileSync(
                path.join(content, "gear.md"),
                [
                    "---",
                    "type: miscgear",
                    "shortcode: gear",
                    "name: {full: Gear}",
                    "data: {kind: miscgear, value: 9, craft: {skill: glas}}",
                    "sohl:",
                    "  templatePriority: null",
                    "---",
                    "Gear.",
                ].join("\n"),
            );
            const compile = `${PREAMBLE}
                const fs = await import("node:fs"), path = await import("node:path");
                const { createRequire } = await import("node:module");
                createRequire(${JSON.stringify(CONFIG_URL)})("loglevel").setLevel("silent");
                const { buildLinkIndex } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/content-links.mjs")).href)});
                const { lintNote } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/frontmatter-lint.mjs")).href)});
                const { NOTE_SCHEMAS } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "sohl/note-schemas.mjs")).href)});
                fs.mkdirSync(loadPackConfig().paths.packJson, { recursive: true });
                for (const file of fs.readdirSync(loadPackConfig().paths.packJson))
                    if (file.endsWith(".json")) fs.unlinkSync(path.join(loadPackConfig().paths.packJson, file));
                const diagnostics = [], warn = console.warn, error = console.error;
                console.warn = (...parts) => diagnostics.push(parts.join(" "));
                console.error = (...parts) => diagnostics.push(parts.join(" "));
                try { await items.compile(); } finally { console.warn = warn; console.error = error; }
                const index = buildLinkIndex(loadPackConfig().paths.content, { config: loadPackConfig() });
                const lint = lintNote(index.notes.find((note) => note.fm.shortcode === "gear"), { schemas: NOTE_SCHEMAS, index });
                const output = fs.readdirSync(loadPackConfig().paths.packJson).filter((file) => file.endsWith(".json"))
                    .map((file) => JSON.parse(fs.readFileSync(path.join(loadPackConfig().paths.packJson, file), "utf8")));
                process.stdout.write(JSON.stringify({ errors: items.errorCount, diagnostics, lint, gear: output.find((entry) => entry.type === "miscgear") }));`;
            const foreign = underConfig(configPath, compile);
            expect(foreign.errors).toBe(0);
            expect(foreign.lint.map((finding: any) => finding.message)).not.toContain(
                'Crafting skill "glas" is ambiguous',
            );
            expect(foreign.gear.system).toMatchObject({ craftCost: 3.75, craftTime: 15 });
            const second = path.join(cache, "other@0.1.0");
            fs.mkdirSync(second, { recursive: true });
            fs.writeFileSync(
                path.join(second, "other-metadata.jsonl"),
                JSON.stringify({
                    package: "other",
                    type: "skill",
                    subType: "craft",
                    shortcode: "glas",
                    name: { full: "Other glassworking" },
                    address: { canonical: "other-sohl-skill-glas", slug: "skill-glas" },
                    sohl: {
                        craft: { expense: { valuePerDay: 6, costPerDay: 3, hoursPerDay: 10 } },
                    },
                }) + "\n",
            );
            fs.writeFileSync(
                path.join(second, ".complete"),
                JSON.stringify({ file: "other-metadata.jsonl", sha256: null }),
            );
            const rates = 'id: "rates", manifest: "https://example.invalid/system.json"';
            const other = 'id: "other", manifest: "https://example.invalid/other.json"';
            for (const pair of [`${rates} }, { ${other}`, `${other} }, { ${rates}`]) {
                fs.writeFileSync(configPath, config.replace(rates, pair));
                const ambiguous = underConfig(configPath, compile);
                expect(ambiguous.errors).toBeGreaterThan(0);
                expect(ambiguous.gear).toBeUndefined();
                expect(ambiguous.diagnostics.join("\n")).toMatch(
                    /gear\.md:\d+:\d+: error:.*Crafting skill "glas" is ambiguous/,
                );
                expect(ambiguous.lint).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ message: 'Crafting skill "glas" is ambiguous' }),
                    ]),
                );
            }
            fs.writeFileSync(
                path.join(content, "local.md"),
                [
                    "---",
                    "type: skill",
                    "subType: craft",
                    "shortcode: glas",
                    "name: {full: Local glassworking}",
                    "data: {pack: none}",
                    "sohl:",
                    "  templatePriority: null",
                    "  craft:",
                    "    expense:",
                    "      valuePerDay: 6",
                    "      costPerDay: 3",
                    "      hoursPerDay: 10",
                    "---",
                    "A skill.",
                ].join("\n"),
            );
            const local = underConfig(configPath, compile);
            expect(local.errors).toBe(0);
            expect(local.lint.map((finding: any) => finding.message)).not.toContain(
                'Crafting skill "glas" is ambiguous',
            );
            expect(local.gear.system).toMatchObject({ craftCost: 4.5, craftTime: 15 });
        },
        subprocessTimeout(3),
    );

    it(
        "leaves a consumer's custom gear builder in control",
        () => {
            const config = consumerRepo(
                `{ miscgear: { system: () => ({ craftCost: 42 }), img: "${RELIC_ART}" } }`,
            );
            const result = underConfig(
                config,
                `${PREAMBLE}
                const entry = items.buildEntry({ id: "AAAAAAAAAAAAAAAA", type: "miscgear", shortcode: "gear",
                    name: { full: "Gear" }, data: { kind: "miscgear", value: 9, craft: { skill: "missing" } },
                    sohl: { templatePriority: null } }, "");
                process.stdout.write(JSON.stringify(entry.system));
            `,
            );
            expect(result.craftCost).toBe(42);
            expect(result.craftTime).toBeUndefined();
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "compiles stock gear using a local indexed craft skill",
        () => {
            const configPath = stockConsumerRepo();
            const content = path.join(path.dirname(configPath), "vault/notes");
            fs.writeFileSync(
                path.join(content, "rate.md"),
                [
                    "---",
                    "type: skill",
                    "subType: craft",
                    "shortcode: cmcs",
                    "name: {full: Ceramics}",
                    "data: {pack: none}",
                    "sohl:",
                    "  templatePriority: null",
                    "  craft:",
                    "    expense:",
                    "      valuePerDay: 6",
                    "      costPerDay: 3",
                    "      hoursPerDay: 10",
                    "---",
                    "A craft skill.",
                ].join("\n"),
            );
            fs.writeFileSync(
                path.join(content, "gear.md"),
                [
                    "---",
                    "type: miscgear",
                    "shortcode: gear",
                    "name: {full: Gear}",
                    "data: {kind: miscgear, value: 9, craft: {skill: cmcs}}",
                    "sohl:",
                    "  templatePriority: null",
                    "---",
                    "An article of gear.",
                ].join("\n"),
            );
            const result = underConfig(
                configPath,
                `${PREAMBLE}
                const fs = await import("node:fs");
                const path = await import("node:path");
                const { createRequire } = await import("node:module");
                createRequire(${JSON.stringify(CONFIG_URL)})("loglevel").setLevel("silent");
                fs.mkdirSync(loadPackConfig().paths.packJson, { recursive: true });
                const diagnostics = [];
                const warn = console.warn, error = console.error;
                console.warn = (...parts) => diagnostics.push(parts.join(" "));
                console.error = (...parts) => diagnostics.push(parts.join(" "));
                try { await items.compile(); } finally { console.warn = warn; console.error = error; }
                const output = fs.readdirSync(loadPackConfig().paths.packJson)
                    .filter((file) => file.endsWith(".json"))
                    .map((file) => JSON.parse(fs.readFileSync(path.join(loadPackConfig().paths.packJson, file), "utf8")));
                process.stdout.write(JSON.stringify({ errors: items.errorCount, output, diagnostics }));
            `,
            );
            expect(result.errors, result.diagnostics.join("\n")).toBe(0);
            expect(result.output).toHaveLength(2);
            expect(result.output.find((entry) => entry.type === "miscgear").system).toMatchObject({
                craftCost: 4.5,
                craftTime: 15,
            });
            expect(result.output.find((entry) => entry.type === "skill").system).not.toHaveProperty(
                "craft",
            );
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "rejects private producer rates in public stock gear and derives them in private gear",
        () => {
            const configPath = stockConsumerRepo();
            fs.writeFileSync(
                configPath,
                fs
                    .readFileSync(configPath, "utf8")
                    .replace(
                        STOCK_PACKS,
                        'packs: [{ name: "items", type: "Item", default: true }, { name: "privateitems", type: "Item", private: true }, { name: "journals", type: "JournalEntry", default: true }, { name: "gm-journals", type: "JournalEntry", private: true }],',
                    ),
            );
            const content = path.join(path.dirname(configPath), "vault/notes");
            fs.writeFileSync(
                path.join(content, "skill.md"),
                [
                    "---",
                    "type: skill",
                    "subType: craft",
                    "shortcode: cmcs",
                    "name: {full: Ceramics}",
                    "tags: [gm]",
                    "data: {pack: none}",
                    "sohl:",
                    "  templatePriority: null",
                    "  craft:",
                    "    expense:",
                    "      valuePerDay: 6",
                    "      costPerDay: 3",
                    "      hoursPerDay: 10",
                    "---",
                    "A skill.",
                ].join("\n"),
            );
            for (const [name, tags, data] of [
                ["publicgear", "", "data: {kind: miscgear, value: 9, craft: {skill: cmcs}}"],
                [
                    "privategear",
                    "tags: [gm]",
                    "data: {kind: miscgear, value: 9, pack: privateitems, craft: {skill: cmcs}}",
                ],
            ]) {
                fs.writeFileSync(
                    path.join(content, `${name}.md`),
                    [
                        "---",
                        "type: miscgear",
                        `shortcode: ${name}`,
                        `name: {full: ${name}}`,
                        tags,
                        data,
                        "sohl:",
                        "  templatePriority: null",
                        "---",
                        "Gear.",
                    ]
                        .filter(Boolean)
                        .join("\n"),
                );
            }
            const result = underConfig(
                configPath,
                `${PREAMBLE}
                const fs = await import("node:fs"), path = await import("node:path");
                const { createRequire } = await import("node:module");
                createRequire(${JSON.stringify(CONFIG_URL)})("loglevel").setLevel("silent");
                const { createPackRouter } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/pack-router.mjs")).href)});
                const config = loadPackConfig();
                const router = createPackRouter(config.packs);
                const diagnostics = [], warn = console.warn, error = console.error;
                console.warn = (...parts) => diagnostics.push(parts.join(" "));
                console.error = (...parts) => diagnostics.push(parts.join(" "));
                const results = [];
                try {
                    for (const packName of ["items", "privateitems"]) {
                        const dest = path.join(config.paths.packJson, packName);
                        fs.mkdirSync(dest, { recursive: true });
                        const pass = new Items({ skipDirectories: [], contentBase: config.paths.content,
                            dest, packName, docType: "Item", router });
                        await pass.compile();
                        results.push({ errors: pass.errorCount, output: fs.readdirSync(dest)
                            .filter((file) => file.endsWith(".json"))
                            .map((file) => JSON.parse(fs.readFileSync(path.join(dest, file), "utf8"))) });
                    }
                } finally { console.warn = warn; console.error = error; }
                process.stdout.write(JSON.stringify({ results, diagnostics }));
            `,
            );
            expect(result.results[0].errors).toBeGreaterThan(0);
            expect(result.diagnostics.join("\n")).toMatch(/not available to public output/);
            expect(result.results[0].output).toHaveLength(0);
            expect(result.results[1].errors).toBe(0);
            expect(result.results[1].output).toHaveLength(1);
            expect(result.results[1].output[0].system).toMatchObject({
                craftCost: 4.5,
                craftTime: 15,
            });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "compiles an embedded gear model with a private actor's producer rates",
        () => {
            const configPath = stockConsumerRepo();
            fs.writeFileSync(
                configPath,
                fs
                    .readFileSync(configPath, "utf8")
                    .replace(
                        STOCK_PACKS,
                        'packs: [{ name: "items", type: "Item", default: true }, { name: "privateactors", type: "Actor", private: true }, { name: "journals", type: "JournalEntry", default: true }, { name: "privatejournals", type: "JournalEntry", private: true }],',
                    ),
            );
            const content = path.join(path.dirname(configPath), "vault/notes");
            fs.writeFileSync(
                path.join(content, "skill.md"),
                [
                    "---",
                    "type: skill",
                    "subType: craft",
                    "shortcode: cmcs",
                    "name: {full: Ceramics}",
                    "tags: [gm]",
                    "data: {pack: none}",
                    "sohl:",
                    "  templatePriority: null",
                    "  craft:",
                    "    expense:",
                    "      valuePerDay: 6",
                    "      costPerDay: 3",
                    "      hoursPerDay: 10",
                    "---",
                    "A skill.",
                ].join("\n"),
            );
            fs.writeFileSync(
                path.join(content, "gear.md"),
                [
                    "---",
                    "type: miscgear",
                    "shortcode: gear",
                    "name: {full: Gear}",
                    "data: {kind: miscgear, value: 9, pack: none, craft: {skill: cmcs}}",
                    "sohl:",
                    "  templatePriority: null",
                    "---",
                    "Gear.",
                ].join("\n"),
            );
            fs.writeFileSync(
                path.join(content, "person.md"),
                [
                    "---",
                    "type: being",
                    "subType: npc",
                    "shortcode: person",
                    "name: {full: Person}",
                    "tags: [gm]",
                    "data:",
                    "  pack: privateactors",
                    "  items: [{model: miscgear-gear}]",
                    "sohl: {templatePriority: null}",
                    "---",
                    "A person.",
                ].join("\n"),
            );
            const result = underConfig(
                configPath,
                `${PREAMBLE}
                const fs = await import("node:fs"), path = await import("node:path");
                const { createRequire } = await import("node:module");
                createRequire(${JSON.stringify(CONFIG_URL)})("loglevel").setLevel("silent");
                const { createPackRouter } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "engine/pack-router.mjs")).href)});
                const { Actors } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE_ROOT, "sohl/actors.mjs")).href)});
                const config = loadPackConfig(), dest = path.join(config.paths.packJson, "privateactors");
                fs.mkdirSync(dest, { recursive: true });
                const pass = new Actors({ contentBase: config.paths.content, skipDirectories: [], dest,
                    packName: "privateactors", docType: "Actor", router: createPackRouter(config.packs), itemsSourceDirs: [] });
                await pass.compile();
                const output = fs.readdirSync(dest).filter((file) => file.endsWith(".json"))
                    .map((file) => JSON.parse(fs.readFileSync(path.join(dest, file), "utf8")));
                process.stdout.write(JSON.stringify({ errors: pass.errorCount, output }));
            `,
            );
            expect(result.errors).toBe(0);
            expect(result.output).toHaveLength(1);
            expect(result.output[0].items[0].system).toMatchObject({
                craftCost: 4.5,
                craftTime: 15,
            });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "keeps authored private gear overrides and changes the lookup with its audience",
        () => {
            const result = underConfig(
                stockConsumerRepo(),
                `${PREAMBLE}
                items.corpus = { config: { ...loadPackConfig(), contentPackage: "relics" }, records: [{ type: "skill", subType: "craft", shortcode: "cmcs", tags: ["gm"],
                    sohl: { craft: { expense: { valuePerDay: 6, costPerDay: 3, hoursPerDay: 10 } } } }] };
                const base = { id: "AAAAAAAAAAAAAAAA", type: "miscgear", shortcode: "gear", name: { full: "Gear" },
                    data: { kind: "miscgear", value: 9, craft: { skill: "cmcs" } }, sohl: { templatePriority: null,
                        system: { craftCost: null, craftTime: 0 } } };
                items.populationAudience = "all";
                const privateOutput = items.buildEntry(base, "").system;
                items.populationAudience = "public";
                let publicError;
                try { items.buildEntry(base, ""); } catch (error) { publicError = error.message; }
                process.stdout.write(JSON.stringify({ privateOutput, publicError }));
            `,
            );
            expect(result.privateOutput).toMatchObject({ craftCost: null, craftTime: 0 });
            expect(result.publicError).toMatch(/not available to public output/);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "derives missing stock gear expenses without replacing authored values",
        () => {
            const result = underConfig(
                stockConsumerRepo(),
                `${PREAMBLE}
            items.corpus = { config: { ...loadPackConfig(), contentPackage: "relics" }, records: [{ type: "skill", subType: "craft", shortcode: "cmcs", sohl: { craft: { expense: { valuePerDay: 6, costPerDay: 3, hoursPerDay: 10 } } } }] };
            const base = { id: "AAAAAAAAAAAAAAAA", type: "miscgear", shortcode: "gear", name: { full: "Gear" },
                data: { kind: "miscgear", value: 9, craft: { skill: "cmcs" } }, sohl: { templatePriority: null } };
            const build = (fm) => items.buildEntry(fm, "").system;
            const unknown = { ...base, data: { kind: "miscgear" } };
            const explicit = { ...base, sohl: { ...base.sohl, system: { craftCost: null } } };
            const zero = { ...base, sohl: { ...base.sohl, system: { craftTime: 0 } } };
            const fractional = { ...base, sohl: { ...base.sohl, system: { craftCost: 0.25 } } };
            const shared = { ...base, data: { ...base.data, craft: { skill: "cmcs", cost: null, time: 0 } } };
            const before = JSON.stringify(base);
            const output = [build(base), build(unknown), build(explicit), build(zero), build(fractional), build(shared)];
            const invalid = ["9", -1].map((value) => {
                try { build({ ...base, data: { ...base.data, value } }); return null; }
                catch (error) { return error.message; }
            });
            process.stdout.write(JSON.stringify({ output, invalid, unchanged: before === JSON.stringify(base) }));
        `,
            );
            expect(result.unchanged).toBe(true);
            expect(result.output[0]).toMatchObject({ craftCost: 4.5, craftTime: 15 });
            expect(result.output[1]).toMatchObject({ craftCost: null, craftTime: null });
            expect(result.output[2]).toMatchObject({ craftCost: null, craftTime: 15 });
            expect(result.output[3]).toMatchObject({ craftCost: 4.5, craftTime: 0 });
            expect(result.output[4]).toMatchObject({ craftCost: 0.25, craftTime: 15 });
            expect(result.output[5]).toMatchObject({ craftCost: null, craftTime: 0 });
            expect(result.invalid).toEqual([
                expect.stringMatching(/finite nonnegative/),
                expect.stringMatching(/finite nonnegative/),
            ]);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "emits located compiler diagnostics for invalid crafting declarations",
        () => {
            const configPath = stockConsumerRepo();
            const content = path.join(path.dirname(configPath), "vault/notes");
            const cases = [
                { lines: ["  system:", "    craftCost: -1"], line: 11, shown: "craftCost: -1;" },
                {
                    lines: ["  system:", '    craftCost: "12"'],
                    line: 11,
                    shown: 'craftCost: "12";',
                },
                {
                    lines: ["  system:", "    craftTime: .inf"],
                    line: 11,
                    shown: "craftTime: Infinity;",
                },
                { lines: ["  system:", "    craftTime: .nan"], line: 11, shown: "craftTime: NaN;" },
                { lines: ["  craft:", "    skill: ' '"], line: 8, shown: 'craftSkillCode: " ";' },
                {
                    lines: ["  craft:", "    secondary: [mtlc, '']"],
                    line: 8,
                    shown: "craftSecondarySkillCodes:",
                },
                {
                    lines: ["  system:", "    craftSkillCode: null"],
                    line: 11,
                    shown: "craftSkillCode: null;",
                },
                {
                    lines: ["  system:", "    craftSecondarySkillCodes: [null]"],
                    line: 11,
                    shown: "craftSecondarySkillCodes:",
                },
                { lines: ["  craft: wpnc"], line: 7, shown: "craft:" },
                { lines: ["  craft:", "    skil: wpnc"], line: 8, shown: "craft.skil:" },
            ];
            cases.forEach(({ lines }, index) =>
                fs.writeFileSync(
                    path.join(content, `Invalid${index}.md`),
                    [
                        "---",
                        "type: concoctiongear",
                        `shortcode: gear${index}`,
                        "name: {full: Gear}",
                        "data:",
                        "  kind: concoction",
                        ...(lines[0].startsWith("  craft:") ? lines : []),
                        "sohl:",
                        "  subType: potion",
                        "  templatePriority: null",
                        ...(lines[0].startsWith("  system:") ? lines : []),
                        "---",
                    ].join("\n"),
                ),
            );
            const result = underConfig(
                configPath,
                `${PREAMBLE}
            const fs = await import("node:fs");
            const { createRequire } = await import("node:module");
            createRequire(${JSON.stringify(CONFIG_URL)})("loglevel").setLevel("silent");
            fs.mkdirSync(loadPackConfig().paths.packJson, { recursive: true });
            const diagnostics = [];
            const warn = console.warn;
            const error = console.error;
            console.warn = (...parts) => diagnostics.push(parts.join(" "));
            console.error = (...parts) => diagnostics.push(parts.join(" "));
            try { await items.compile(); }
            finally { console.warn = warn; console.error = error; }
            process.stdout.write(JSON.stringify({ errors: items.errorCount, compiled: items.compiledCount, diagnostics }));
        `,
            );
            expect(result.compiled).toBe(0);
            expect(result.errors).toBe(cases.length);
            cases.forEach(({ line, shown }, index) => {
                const diagnostic = result.diagnostics.find((message) =>
                    message.includes(`Invalid${index}.md:${line}:`),
                );
                expect(diagnostic).toBeDefined();
                expect(diagnostic).toMatch(/:\d+:\d+: error:/);
                expect(diagnostic).toContain(`Invalid gear ${shown}`);
            });
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
