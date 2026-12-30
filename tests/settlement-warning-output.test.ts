/* SPDX-License-Identifier: GPL-3.0-or-later */

import { expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { emitContentIndex } from "../engine/content-index.mjs";
import { createContentSession } from "../engine/content-session.mjs";
import { loadPackConfig } from "../engine/pack-config.mjs";

const row = {
    settlement: "East Farm",
    polity: "The Council",
    location: "place-vale",
    type: "village",
    fortification: null,
    stronghold: null,
    holder: "The Council",
    population: { actual: 5 },
    market: "local",
    notes: "A farm.",
};

async function publish(rule: string, duplicate: boolean, designation = false) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "settlement-warning-output-"));
    const content = path.join(root, "content");
    fs.mkdirSync(content);
    const assets = path.join(root, "assets");
    fs.mkdirSync(assets);
    const notes = [
        { type: "place", subType: "region", shortcode: "vale", name: { full: "The Vale" } },
        {
            type: "affiliation",
            subType: "polity",
            shortcode: "council",
            name: { full: "The Council" },
            data: {
                population: { actual: 10 },
                ...(designation ? { designation: "chai" } : {}),
                ...(duplicate || designation ? { territorial_population: { actual: 1000 } } : {}),
                settlements: [row],
            },
        },
        ...(duplicate ?
            [
                {
                    type: "place",
                    subType: "settlement",
                    shortcode: "farm",
                    name: { full: "East Farm" },
                    data: {
                        parents: ["place-vale"],
                        government: "affiliation-council",
                        type: "village",
                        population: { actual: 5 },
                        market: "local",
                        notes: "A farm.",
                    },
                },
            ]
        :   []),
    ];
    for (const fm of notes)
        fs.writeFileSync(
            path.join(content, `${fm.shortcode}.md`),
            `---\n${YAML.stringify(fm)}---\nAn account.\n`,
        );
    let session: Awaited<ReturnType<typeof createContentSession>> | undefined;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
        const defaults = loadPackConfig();
        const config = {
            ...defaults,
            paths: { ...defaults.paths, content, assets, contentIndex: path.join(root, "out") },
            contentPackage: "sohl",
            skipDirectories: [],
            packs: [],
            packageBuild: { settlementPopulation: { mode: "ceiling" } },
        };
        session = await createContentSession({ config });
        const publication = await session.publication();
        const result = emitContentIndex({ config, publication });
        const warnings = [...warn.mock.calls, ...error.mock.calls]
            .map(([message]) => String(message))
            .filter((message) => message.includes(`[${rule}]`));
        expect(warnings).toHaveLength(1);
        if (designation) expect(warnings[0]).toContain("chai");
        expect(warnings[0]).toMatch(
            new RegExp(
                `^${path.join(content, "council.md").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\d+:\\d+: warning:`,
            ),
        );
        const output = fs
            .readFileSync(result.file, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
        expect(output).toContainEqual(
            expect.objectContaining({
                type: "affiliation",
                shortcode: "council",
                name: expect.objectContaining({ full: "The Council" }),
            }),
        );
    } finally {
        await session?.dispose();
        warn.mockRestore();
        error.mockRestore();
        fs.rmSync(root, { recursive: true, force: true });
    }
}

it("publishes the polity with a missing designation headword warning", async () => {
    await publish("settlement.designation-unresolved", false, true);
});

it("publishes the polity with a duplicate settlement warning", async () => {
    await publish("settlement.duplicate-entry", true);
});

it("publishes the polity with a missing territorial population warning", async () => {
    await publish("settlement.territorial-required", false);
});
