/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { afterAll, expect, it } from "vitest";
import { cacheNavigation, fixtureConfig } from "./helpers/parity";
import { SUBPROCESS_TEST_TIMEOUT, subprocessTimeout } from "./subprocess-timeout.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "site-progress-")));
fs.cpSync(new URL("./fixtures/site-search/", import.meta.url), root, { recursive: true });
cacheNavigation(fixtureConfig(root));
const cli = new URL("../bin/package-build.mjs", import.meta.url).pathname;
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

it(
    "builds the site when a culture parent has the wrong type",
    () => {
        const tree = fs.realpathSync(
            fs.mkdtempSync(path.join(os.tmpdir(), "site-culture-parent-")),
        );
        try {
            fs.cpSync(new URL("./fixtures/site-search/", import.meta.url), tree, {
                recursive: true,
            });
            cacheNavigation(fixtureConfig(tree));
            const config = path.join(tree, "package-build.config.yaml");
            fs.writeFileSync(
                path.join(tree, "assets/content/child.md"),
                "---\ntype: lore\nsubType: culture\nshortcode: child\nname: { full: Child }\ndata: { parents: [place-portlow] }\n---\n\nA culture with enough content to publish.\n",
            );
            const result = spawnSync(process.execPath, [cli, "site", "build"], {
                cwd: tree,
                encoding: "utf8",
                timeout: SUBPROCESS_TEST_TIMEOUT,
                env: { ...process.env, PACKAGE_BUILD_CONFIG: config },
            });
            expect(result.status, result.stderr).toBe(0);
            expect(result.stderr).toContain("[culture.parents-target-type]");
        } finally {
            fs.rmSync(tree, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "reuses the validated index when a culture conflict is excepted",
    () => {
        const tree = fs.realpathSync(
            fs.mkdtempSync(path.join(os.tmpdir(), "site-culture-exception-")),
        );
        try {
            fs.cpSync(new URL("./fixtures/site-search/", import.meta.url), tree, {
                recursive: true,
            });
            const config = path.join(tree, "package-build.config.yaml");
            fs.appendFileSync(
                config,
                "\nexceptions:\n  - rule: content.culture-conflict\n    address: place-pass\n    reason: Known conflict\n",
            );
            cacheNavigation(fixtureConfig(tree));
            const content = path.join(tree, "assets/content");
            for (const [code, type, data] of [
                ["northfolk", "lore", "lang: en"],
                ["southfolk", "lore", "lang: en"],
                ["north", "place", "culture: lore-northfolk"],
                ["south", "place", "culture: lore-southfolk"],
                ["pass", "place", "parents: [north, south]"],
            ])
                fs.writeFileSync(
                    path.join(content, `${code}.md`),
                    `---\ntype: ${type}\n${type === "lore" ? "subType: culture\n" : ""}shortcode: ${code}\nname: { full: ${code} }\ndata: { ${data} }\n---\n\nA note with enough content to publish.\n`,
                );
            const result = spawnSync(process.execPath, [cli, "site", "build"], {
                cwd: tree,
                encoding: "utf8",
                timeout: SUBPROCESS_TEST_TIMEOUT,
                env: { ...process.env, PACKAGE_BUILD_CONFIG: config },
            });
            expect(result.status, result.stderr).toBe(0);
            expect(result.stderr).not.toContain("[content.culture-conflict]");
        } finally {
            fs.rmSync(tree, { recursive: true, force: true });
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "applies configured exceptions in the site build command without hiding sibling warnings",
    () => {
        const tree = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "site-cli-exception-")));
        try {
            fs.cpSync(new URL("./fixtures/site-search/", import.meta.url), tree, {
                recursive: true,
            });
            const config = path.join(tree, "package-build.config.yaml");
            fs.appendFileSync(
                config,
                "\nexceptions:\n  - rule: link.unresolved\n    address: place-portlow\n    reason: Known link\n",
            );
            cacheNavigation(fixtureConfig(tree));
            const file = path.join(tree, "assets/content/Places/portlow.md");
            fs.appendFileSync(file, "\n[[place-missing|Missing]].\n");
            const run = () =>
                spawnSync(process.execPath, [cli, "site", "build"], {
                    cwd: tree,
                    encoding: "utf8",
                    timeout: SUBPROCESS_TEST_TIMEOUT,
                    env: { ...process.env, PACKAGE_BUILD_CONFIG: config },
                });
            const waived = run();
            expect(waived.status, waived.stderr).toBe(0);
            expect(waived.stderr).not.toContain("[link.unresolved]");
            const sibling = path.join(tree, "assets/content/Places", "sibling.md");
            fs.copyFileSync(file, sibling);
            fs.writeFileSync(
                sibling,
                fs
                    .readFileSync(sibling, "utf8")
                    .replace(/shortcode:\s*portlow/, "shortcode: sibling"),
            );
            // An unresolved link is a warning: the build writes its pages.
            const warned = run();
            expect(warned.status, warned.stderr).toBe(0);
            expect(warned.stderr).toMatch(/sibling\.md:\d+:\d+: warning: .*\[link\.unresolved\]/);
        } finally {
            fs.rmSync(tree, { recursive: true, force: true });
        }
    },
    subprocessTimeout(2),
);

it(
    "reports the full build's phases and cheap counts on stdout",
    () => {
        const result = spawnSync(process.execPath, [cli, "site", "build"], {
            cwd: root,
            encoding: "utf8",
            timeout: SUBPROCESS_TEST_TIMEOUT,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
            },
        });
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toMatch(
            /indexing content[\s\S]*rendering \d+ page\(s\)[\s\S]*writing \d+ page\(s\)[\s\S]*building the search index[\s\S]*indexed \d+ page\(s\)/,
        );
        expect(result.stderr).not.toMatch(
            /indexing content|rendering \d+ page|writing \d+ page|building the search index/,
        );
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "keeps located diagnostics on stderr when a build fails",
    () => {
        // A capital in a link's shortcode is an error, unlike a link to a
        // note nobody publishes.
        const note = path.join(root, "assets/content/Places/portlow.md");
        fs.appendFileSync(note, "\n[[place-Missing|Missing]].\n");
        const result = spawnSync(process.execPath, [cli, "site", "build"], {
            cwd: root,
            encoding: "utf8",
            timeout: SUBPROCESS_TEST_TIMEOUT,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
            },
        });
        expect(result.status).toBe(1);
        expect(result.stdout).toContain("indexing content");
        expect(result.stderr).toMatch(/assets\/content\/Places\/portlow\.md:\d+:\d+: error:/);
        expect(result.stdout).not.toContain(": error:");
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "prints the listening address before the first build phase and shuts down after a failed build",
    async () => {
        const child = spawn(process.execPath, [cli, "site", "serve", "--port", "0"], {
            cwd: root,
            env: {
                ...process.env,
                PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
            },
            stdio: ["ignore", "pipe", "pipe"],
        });
        let stdout = "";
        let stderr = "";
        const exited = new Promise((resolve) => child.once("exit", resolve));
        try {
            await new Promise<void>((resolve, reject) => {
                const timer = setTimeout(
                    () => reject(new Error(`preview timed out: ${stdout}\n${stderr}`)),
                    SUBPROCESS_TEST_TIMEOUT,
                );
                child.stdout.on("data", (chunk) => {
                    stdout += chunk;
                });
                child.stderr.on("data", (chunk) => {
                    stderr += chunk;
                    if (stderr.includes(": error:")) {
                        clearTimeout(timer);
                        resolve();
                    }
                });
                child.once("error", reject);
                child.once("exit", () => {
                    clearTimeout(timer);
                    reject(new Error(`preview exited early: ${stdout}\n${stderr}`));
                });
            });
            expect(stdout).toMatch(/serving http:\/\/127\.0\.0\.1:\d+\/searchdemo\//);
            expect(stdout.indexOf("serving http:")).toBeLessThan(
                stdout.indexOf("indexing content"),
            );
            expect(stderr).toMatch(/portlow\.md:\d+:\d+: error:/);
        } finally {
            child.kill("SIGTERM");
            await exited;
        }
    },
    SUBPROCESS_TEST_TIMEOUT,
);

it(
    "exits with a failure when the listening HTTP worker stops unexpectedly",
    () => {
        const preload = `import { createRequire, syncBuiltinESMExports } from 'node:module';
        const threads = createRequire(process.cwd() + '/worker-probe.mjs')('node:worker_threads');
        const NativeWorker = threads.Worker;
        threads.Worker = class extends NativeWorker {
            constructor(...args) { super(...args); setTimeout(() => this.terminate(), 500); }
        };
        syncBuiltinESMExports();`;
        const result = spawnSync(
            process.execPath,
            [
                "--import",
                `data:text/javascript,${encodeURIComponent(preload)}`,
                cli,
                "site",
                "serve",
                "--port",
                "0",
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
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(1);
        expect(result.stdout).toContain("serving http:");
        expect(result.stderr).toContain("the preview HTTP server stopped");
    },
    SUBPROCESS_TEST_TIMEOUT,
);
