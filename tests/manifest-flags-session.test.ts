/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **A converter's `flags` receives the command's content session.** A package
 * that declares `art.archives` has no content index without a prepared
 * session, so `package-build manifest` passes the one it opened to `flags`.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { zipSync } from "fflate";
import { afterEach, expect, it } from "vitest";
import YAML from "yaml";

import { openArtArchive } from "../engine/art-archive.mjs";
import { writeSvgProvenance } from "../engine/art-provenance.mjs";
import { removeTreeSync } from "./helpers/art-archive-server.js";
import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const roots: string[] = [];
afterEach(() => {
    for (const root of roots.splice(0)) removeTreeSync(root);
});

const ADDRESS = "sample-none-icon-example";

/** A package that declares one archive, already expanded in the download cache. */
async function packageWithArchive(flagsSource: string) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "manifest-flags-")));
    roots.push(root);
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
            name: "sample",
            version: "1.0.0",
            homepage: "https://example.invalid/sample/",
            repository: { type: "git", url: "https://github.com/HeroicLands/sample.git" },
        }),
    );
    fs.mkdirSync(path.join(root, "assets", "content"), { recursive: true });
    const svg = writeSvgProvenance(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>',
        {
            address: ADDRESS,
            subject: "graphic",
            creator: ["Author"],
            rights: "Terms",
            license: "CC-BY-SA-4.0",
            ai: false,
        },
    ).bytes;
    const zip = Buffer.from(zipSync({ "icons/example.svg": svg }, { level: 0 }));
    const sha256 = createHash("sha256").update(zip).digest("hex");
    const cache = path.join(root, "shared-cache");
    const opened = await openArtArchive("https://example.test/originals.zip", sha256, {
        cacheDir: path.join(cache, "heroiclands", "downloads"),
        fetch: async () => new Response(zip),
    });
    await opened.dispose();
    fs.writeFileSync(path.join(root, "flags.mjs"), flagsSource);
    const file = path.join(root, "package-build.config.yaml");
    fs.writeFileSync(
        file,
        YAML.stringify({
            contentPackage: "sample",
            packageKind: "modules",
            stats: { lastModifiedBy: "samplebuilder000" },
            compatibility: { minimum: "14.359" },
            packs: [{ name: "items", type: "Item", label: "Items", default: true }],
            art: { archives: [{ url: "https://example.test/originals.zip", sha256 }] },
            packageBuild: { manifest: { title: "Sample" }, manifestFlags: "./flags.mjs" },
        }),
    );
    return { root, file, cache };
}

const manifest = (fixture: { root: string; file: string; cache: string }) =>
    spawnSync(
        process.execPath,
        [new URL("../bin/package-build.mjs", import.meta.url).pathname, "manifest"],
        {
            cwd: fixture.root,
            encoding: "utf8",
            timeout: SUBPROCESS_TEST_TIMEOUT,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: fixture.file,
                XDG_CACHE_HOME: fixture.cache,
            },
        },
    );

it(
    "gives a converter's flags the session's records when the package declares art.archives",
    async () => {
        const fixture = await packageWithArchive(
            `export function flags(config, { session }) {
    const icons = session.records.filter((record) => record.shortcode === "example");
    return { sample: { icons: icons.length } };
}
`,
        );
        const result = manifest(fixture);
        expect(result.status, result.stderr).toBe(0);
        const written = JSON.parse(
            fs.readFileSync(path.join(fixture.root, "build/stage/module.json"), "utf8"),
        );
        expect(written.flags.sample).toEqual({ icons: 1 });
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "gives flags no session when the package declares no art.archives",
    async () => {
        const fixture = await packageWithArchive(
            `export function flags(config, { session }) {
    return { sample: { session: session === undefined } };
}
`,
        );
        const declared = YAML.parse(fs.readFileSync(fixture.file, "utf8"));
        delete declared.art;
        fs.writeFileSync(fixture.file, YAML.stringify(declared));
        const result = manifest(fixture);
        expect(result.status, result.stderr).toBe(0);
        const written = JSON.parse(
            fs.readFileSync(path.join(fixture.root, "build/stage/module.json"), "utf8"),
        );
        expect(written.flags.sample).toEqual({ session: true });
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it.each([
    ["cannot load", "throw new Error('invalid module');\n"],
    ["exports no `flags`", "export const other = true;\n"],
])(
    "rejects a manifestFlags module that %s without leaving archive scratch directories",
    async (message, source) => {
        const fixture = await packageWithArchive(source);
        const result = manifest(fixture);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(message);
        expect(fs.existsSync(path.join(fixture.root, "build/stage/module.json"))).toBe(false);
        const downloads = path.join(fixture.cache, "heroiclands", "downloads");
        expect(
            fs
                .readdirSync(downloads)
                .filter((name) => /^\.(?:art-expand-|art-scratch-|download-)/u.test(name)),
        ).toEqual([]);
    },
    SUBPROCESS_TEST_TIMEOUT,
);
