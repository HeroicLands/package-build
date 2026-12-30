/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import YAML from "yaml";
import { expect, it } from "vitest";
import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";

const packageRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const write = (root: string, file: string, text: string) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
};
const source = (fm: object) =>
    `---\n${YAML.stringify(fm)}---\n\n# Dossier {#dossier}\n\nA traveling party.\n`;

function consumer() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cohort-consumer-"));
    write(root, "package.json", JSON.stringify({ name: "cohortfixture", version: "1.0.0" }));
    write(
        root,
        "package-build.config.yaml",
        YAML.stringify({
            contentPackage: "cohortfixture",
            packageKind: "modules",
            compatibility: { minimum: "14", verified: "14.367" },
            stats: { lastModifiedBy: "cohortbuild00000" },
            systems: { sohl: { compatibility: { verified: "0.9.0" } } },
            itemBuilders: ["sohl"],
            packs: [
                { name: "actors", label: "Actors", type: "Actor", system: "sohl", default: true },
                { name: "journals", label: "Journals", type: "JournalEntry", default: true },
            ],
        }),
    );
    write(
        root,
        "build/cache/foreign/sohl@0.9.0/schema.json",
        fs.readFileSync(
            path.join(packageRoot, "tests/fixtures/content-format/schema-sohl.json"),
            "utf8",
        ),
    );
    const gear = (code: string, shared: boolean) => ({
        type: "miscgear",
        name: code,
        system: { shortcode: code, ...(shared ? { sharedWithCohortIds: ["party"] } : {}) },
    });
    write(
        root,
        "assets/content/guard.md",
        source({
            type: "being",
            subType: "npc",
            shortcode: "guard",
            name: { full: "Guard" },
            sohl: { templatePriority: null, items: [gear("lantern", true), gear("purse", false)] },
        }),
    );
    write(
        root,
        "assets/content/guide.md",
        source({
            type: "being",
            subType: "npc",
            shortcode: "guide",
            name: { full: "Guide" },
            sohl: { templatePriority: null, system: { shortcode: "scout" } },
        }),
    );
    write(
        root,
        "assets/content/cart.md",
        source({
            type: "vehicle",
            shortcode: "cart",
            name: { full: "Cart" },
            sohl: { templatePriority: null, system: { occupantCapacity: 2 } },
        }),
    );
    return root;
}

function compile(root: string) {
    const module = pathToFileURL(path.join(packageRoot, "engine/generate.mjs")).href;
    const run = spawnSync(
        process.execPath,
        [
            "--input-type=module",
            "-e",
            `
        const { generatePacksJson } = await import(${JSON.stringify(module)});
        console.log("ERRORS=" + await generatePacksJson());
    `,
        ],
        {
            cwd: root,
            encoding: "utf8",
            timeout: SUBPROCESS_TEST_TIMEOUT,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
            },
        },
    );
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    expect(run.status, output).toBe(0);
    return { output, errors: Number(output.match(/ERRORS=(\d+)/)?.[1] ?? NaN) };
}
const actors = (root: string) =>
    fs
        .readdirSync(path.join(root, "build/packs-json/actors"))
        .filter((file) => file.endsWith(".json"))
        .map((file) =>
            JSON.parse(fs.readFileSync(path.join(root, "build/packs-json/actors", file), "utf8")),
        );
const cohort = (members: object[], leader?: string) => ({
    type: "cohort",
    shortcode: "party",
    name: { full: "Party" },
    data: { members, ...(leader === undefined ? {} : { leader }) },
    sohl: { templatePriority: null },
});

it(
    "compiles cohorts without changing member actors or automatically sharing their items",
    () => {
        const root = consumer();
        try {
            const baseline = compile(root);
            expect(baseline.errors, baseline.output).toBe(0);
            const before = actors(root);
            write(
                root,
                "assets/content/party.md",
                source(
                    cohort(
                        [
                            { shortcode: "scout", role: "director" },
                            { shortcode: "guard", role: "subordinate" },
                        ],
                        "scout",
                    ),
                ),
            );
            const result = compile(root);
            expect(result.errors, result.output).toBe(0);
            const docs = actors(root);
            expect(docs).toHaveLength(before.length + 1);
            for (const actor of before)
                expect(docs.find((doc) => doc._id === actor._id)).toEqual(actor);
            const party = docs.find((doc) => doc.type === "cohort");
            expect(party).toMatchObject({
                items: [],
                system: {
                    shortcode: "party",
                    leaderCode: "scout",
                    members: [
                        { shortcodeOrUuid: "scout", role: "director" },
                        { shortcodeOrUuid: "guard", role: "subordinate" },
                    ],
                },
            });
            const guard = docs.find((doc) => doc.system.shortcode === "guard");
            expect(
                guard.items.find((item: any) => item.system.shortcode === "lantern").system
                    .sharedWithCohortIds,
            ).toEqual(["party"]);
            expect(
                guard.items.find((item: any) => item.system.shortcode === "purse").system
                    .sharedWithCohortIds ?? [],
            ).toEqual([]);
            expect(docs.find((doc) => doc.system.shortcode === "scout").items).toEqual([]);
            expect(docs.find((doc) => doc.type === "vehicle").system.occupantCapacity).toBe(2);
            const journals = fs
                .readdirSync(path.join(root, "build/packs-json/journals"))
                .filter((file) => file.endsWith(".json"))
                .map((file) =>
                    JSON.parse(
                        fs.readFileSync(path.join(root, "build/packs-json/journals", file), "utf8"),
                    ),
                );
            expect(journals.some((doc) => doc.name === "Party")).toBe(true);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    },
    subprocessTimeout(2),
);

it(
    "reports an unresolved roster at its source during the pack compile",
    () => {
        const root = consumer();
        try {
            const text = source(cohort([{ shortcode: "missing", role: "member" }]));
            write(root, "assets/content/party.md", text);
            const result = compile(root);
            expect(result.errors, result.output).toBeGreaterThan(0);
            const line =
                text.split("\n").findIndex((row) => row.includes("shortcode: missing")) + 1;
            expect(result.output).toContain(`assets/content/party.md:${line}:`);
            expect(result.output).toContain("does not resolve to a SoHL Actor");
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);
