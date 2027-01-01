/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **Both spellings of a spoiler mark write the same bytes.**
 *
 * The parity fixture is copied twice. Each copy gains the notes of
 * `SPOILER_SPELLINGS`, one copy in the `secret` spelling and the other in the
 * `spoiler` spelling. Both copies are built for the Foundry packs, the website
 * and the book, and every file each target writes must match byte for byte.
 * The SQL answers reach all three through the query notes, so they are held to
 * the same bytes.
 */

import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import YAML from "yaml";

import { SPOILER_CONFIG, SPOILER_SPELLINGS } from "./helpers/parity-expectations";
import { buildOutputs, copyFixture, type Outputs } from "./helpers/parity";

const IDS = Object.keys(SPOILER_SPELLINGS);
const TARGETS = ["foundry", "web", "book"] as const;
const roots: string[] = [];
let secret: Outputs;
let spoiler: Outputs;

/** A fixture copy carrying every spoiler note in one spelling. */
function copyIn(spelling: "secret" | "spoiler"): string {
    const root = copyFixture();
    roots.push(root);
    const configFile = path.join(root, "package-build.config.yaml");
    const config = YAML.parse(fs.readFileSync(configFile, "utf8"));
    const { pack, ...settings } = SPOILER_CONFIG;
    fs.writeFileSync(
        configFile,
        YAML.stringify({ ...config, ...settings, packs: [...config.packs, pack] }),
    );
    const write = (name: string, text: string) => {
        const file = path.join(root, "assets", "content", name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
    };
    for (const construct of Object.values(SPOILER_SPELLINGS)) {
        write(construct.file, construct[spelling]);
        if (construct.companion) write(construct.companion.file, construct.companion.text);
    }
    return root;
}

beforeAll(async () => {
    secret = await buildOutputs(copyIn("secret"));
    spoiler = await buildOutputs(copyIn("spoiler"));
}, 600_000);

afterAll(() => {
    for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe("the two spellings of every spoiler mark", () => {
    it.each(IDS)("%s differ in their source", (id) => {
        const construct = SPOILER_SPELLINGS[id];
        expect(construct.spoiler).not.toBe(construct.secret);
        expect(construct.spoiler).toMatch(/spoiler/);
    });

    it.each(TARGETS)("write the same files for %s", (target) => {
        expect(secret[target].size, `${target} wrote nothing`).toBeGreaterThan(0);
        expect([...spoiler[target].keys()]).toEqual([...secret[target].keys()]);
        for (const [file, text] of secret[target])
            expect(spoiler[target].get(file) === text, `${target}: ${file} differs`).toBe(true);
    });

    it("draw the same findings from the Foundry and book runs", () => {
        expect(spoiler.findings).toBe(secret.findings);
    });

    it.each(IDS)("%s reaches the Foundry pack", (id) => {
        const { rendered } = SPOILER_SPELLINGS[id];
        for (const outputs of [secret, spoiler])
            expect([...outputs.foundry.values()].some((text) => text.includes(rendered))).toBe(
                true,
            );
    });

    it("selects the GM note by either spelling of the tag in a query", () => {
        const journal = (outputs: Outputs) =>
            [...outputs.foundry.entries()].find(([file]) =>
                file.includes("The_Spoiler_Query"),
            )?.[1] ?? "";
        expect(journal(secret)).toContain("spoilertag");
        expect(journal(spoiler)).toContain("spoilertag");
    });
});
