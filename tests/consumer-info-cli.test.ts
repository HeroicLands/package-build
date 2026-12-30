/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { builtinModules } from "node:module";
import { buildSync } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { infoToolsSkip, skipUnlessPresent } from "./helpers/texinfo-tools";
import { proofEnabled, requireProofInputs } from "./helpers/sohl-info-proof.mjs";

const root = path.resolve(import.meta.dirname, "..");
let scratch: string;
let installed: string;
let cli: string;
const timeout = 300_000;
const source = `---
type: doc
shortcode: guide
name: {full: Command Guide}
texinfo: {parent: null}
commands:
  - name: npm run verify
    script: verify
    anchor: verification
  - name: node tools/report.mjs
    file: tools/report.mjs
---

# Command Guide

## Verification

The verification command reports the package's inputs.

Use [[doc-guide#verification|verification]] for the command details.
`;

/** Copy immutable dependency files without a link back to ancestor node_modules. */
function copyDependency(from: string, to: string) {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const a = path.join(from, entry.name),
            b = path.join(to, entry.name);
        if (entry.isDirectory()) copyDependency(a, b);
        else if (entry.isFile()) fs.copyFileSync(a, b, fs.constants.COPYFILE_FICLONE);
        else fs.cpSync(a, b, { dereference: true, recursive: true });
    }
}

function fixture(extension: string) {
    const cwd = path.join(scratch, extension);
    fs.mkdirSync(path.join(cwd, "manual"), { recursive: true });
    fs.mkdirSync(path.join(cwd, "tools"));
    fs.writeFileSync(
        path.join(cwd, "package.json"),
        JSON.stringify({
            name: "manual-consumer",
            version: "1.0.0",
            author: "Writer",
            scripts: { verify: "node tools/report.mjs" },
            texinfo: { dircategory: "Fixtures" },
        }),
    );
    fs.writeFileSync(path.join(cwd, "tools/report.mjs"), "console.log('report');\n");
    fs.writeFileSync(path.join(cwd, "manual/index.md"), source);
    const config = {
        contentPackage: "manualconsumer",
        packageKind: "documentation",
        authors: [{ name: "Writer" }],
        packageBuild: { texinfoSource: "manual", texinfo: [{ page: "index.md", out: "guide" }] },
    };
    fs.writeFileSync(
        path.join(cwd, `package-build.config.${extension}`),
        extension === "mjs" ?
            `import { defineConfig } from "@heroiclands/package-build/content-config";\nexport default defineConfig({ ...${JSON.stringify(config)}, rootDir: import.meta.dirname });\n`
        :   JSON.stringify(config),
    );
    return cwd;
}
function consumerEnv() {
    const env = { ...process.env, SOURCE_DATE_EPOCH: "1700000000" };
    delete env.PACKAGE_BUILD_CONFIG;
    return env;
}
function invoke(cwd: string, args: string[] = []) {
    return spawnSync(process.execPath, [cli, "docs", "info", ...args], {
        cwd,
        env: consumerEnv(),
        encoding: "utf8",
        timeout,
    });
}

// CI copies the source page and program into a disposable consumer. The overlay
// adds a manual top and command identities to frontmatter, selects that page in
// a minimal config, and supplies the Info directory category in package.json.
// The source page body and program bytes remain unchanged.
const SOHL_REVISION = "a6e2bb46bf24a8a7089ff4f4cf295e4d3f4817ba";
const SOHL_PAGE = "assets/content/Dev_Docs/how-to/build-and-deployment.md";
const SOHL_PROGRAM = "utils/build-system-manifest.mjs";
const SOHL_OVERLAY = `texinfo: {parent: null}
commands:
  - {name: npm run build:system, script: "build:system"}
  - {name: node utils/build-system-manifest.mjs, file: utils/build-system-manifest.mjs}
`;
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

describe.skipIf(!proofEnabled(process.env))("packed Info CLI", () => {
    beforeAll(() => {
        scratch = fs.mkdtempSync(path.join(os.tmpdir(), "consumer-info-cli-"));
        installed = path.join(scratch, "node_modules", "@heroiclands", "package-build");
        cli = path.join(installed, "bin", "package-build.mjs");
        const pack = spawnSync(
            "npm",
            ["pack", "--ignore-scripts", "--json", "--pack-destination", scratch],
            { cwd: root, encoding: "utf8", timeout, maxBuffer: 16 << 20 },
        );
        expect(pack.status, pack.stderr).toBe(0);
        const packed = JSON.parse(pack.stdout)[0];
        fs.mkdirSync(installed, { recursive: true });
        const unpack = spawnSync(
            "tar",
            ["-xzf", path.join(scratch, packed.filename), "--strip-components=1", "-C", installed],
            { encoding: "utf8", timeout },
        );
        expect(unpack.status, unpack.stderr).toBe(0);
        for (const file of [
            "engine/info-build.mjs",
            "engine/docs-texinfo.mjs",
            "engine/docs-texinfo-text.mjs",
            "engine/documentation-commands.mjs",
        ])
            expect(fs.existsSync(path.join(installed, file)), file).toBe(true);
        const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
        const graph = buildSync({
            entryPoints: [path.join(installed, "bin/package-build.mjs")],
            bundle: true,
            packages: "external",
            platform: "node",
            format: "esm",
            metafile: true,
            write: false,
            logLevel: "silent",
        }).metafile;
        const roots = Object.values(graph.outputs)
            .flatMap((output) => output.imports)
            .filter(
                (entry) =>
                    entry.external &&
                    !entry.path.startsWith("node:") &&
                    !builtinModules.includes(entry.path),
            )
            .map(({ path: specifier }) =>
                specifier.startsWith("@") ?
                    specifier.split("/").slice(0, 2).join("/")
                :   specifier.split("/")[0],
            );
        const copied = new Set<string>();
        const visit = (name: string, parent = "", optional = false) => {
            let directory = parent;
            let key = "";
            while (true) {
                const candidate = path.posix.join(directory, "node_modules", name);
                if (lock.packages[candidate]) {
                    key = candidate;
                    break;
                }
                const marker = directory.lastIndexOf("/node_modules/");
                if (marker < 0) {
                    if (directory) {
                        directory = "";
                        continue;
                    }
                    if (optional) return;
                    throw new Error(
                        `dependency ${name} required by ${parent || "the CLI"} is absent from the lockfile`,
                    );
                }
                directory = directory.slice(0, marker);
            }
            if (copied.has(key)) return;
            const from = path.join(root, key);
            if (!fs.existsSync(from)) {
                if (optional) return;
                throw new Error(
                    `dependency ${name} required by ${parent || "the CLI"} is not installed`,
                );
            }
            copied.add(key);
            copyDependency(from, path.join(scratch, key));
            const metadata = lock.packages[key];
            const optionalDependencies = metadata.optionalDependencies ?? {};
            const peerMeta = metadata.peerDependenciesMeta ?? {};
            for (const dependency of Object.keys(metadata.dependencies ?? {}))
                visit(dependency, key, Object.hasOwn(optionalDependencies, dependency));
            for (const dependency of Object.keys(optionalDependencies))
                visit(dependency, key, true);
            for (const dependency of Object.keys(metadata.peerDependencies ?? {}))
                visit(dependency, key, peerMeta[dependency]?.optional === true);
        };
        for (const name of roots) visit(name);
    }, timeout);
    afterAll(() => {
        if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
    });
    it(
        "builds the pinned SoHL command reference and its declared command index",
        () => {
            const sourceRoot = process.env.SOHL_INFO_SOURCE ?? "";
            const receiptDir = process.env.SOHL_INFO_RECEIPT;
            if (receiptDir) fs.mkdirSync(receiptDir, { recursive: true });
            const receipt: Record<string, unknown> = {
                source: SOHL_REVISION,
                sourcePage: SOHL_PAGE,
                sourceProgram: SOHL_PROGRAM,
                overlay: SOHL_OVERLAY,
                status: "incomplete",
            };
            try {
                requireProofInputs(process.env, infoToolsSkip());
                const sourceHead = spawnSync("git", ["rev-parse", "HEAD"], {
                    cwd: sourceRoot,
                    encoding: "utf8",
                });
                const producerHead = spawnSync("git", ["rev-parse", "HEAD"], {
                    cwd: root,
                    encoding: "utf8",
                });
                expect(sourceHead.status, sourceHead.stderr).toBe(0);
                expect(sourceHead.stdout.trim()).toBe(SOHL_REVISION);
                expect(producerHead.status, producerHead.stderr).toBe(0);
                receipt.producer = producerHead.stdout.trim();
                receipt.consumerConfiguration = {
                    contentPackage: "sohl",
                    packageKind: "documentation",
                    texinfoSource: "manual",
                    page: "command.md",
                    out: "sohl-commands",
                    dircategory: "HeroicLands",
                };
                const original = fs.readFileSync(path.join(sourceRoot, SOHL_PAGE), "utf8");
                const program = fs.readFileSync(path.join(sourceRoot, SOHL_PROGRAM));
                const packageText = fs.readFileSync(path.join(sourceRoot, "package.json"), "utf8");
                const pkg = JSON.parse(packageText);
                expect(pkg.scripts["build:system"]).toBe(`node ${SOHL_PROGRAM}`);
                expect(original.startsWith("---\n")).toBe(true);
                expect(original).toContain("## 2. Command reference");
                expect(original).toContain("`build:system`");
                expect(original).toContain(SOHL_PROGRAM);
                expect(original).not.toMatch(/^texinfo:|^commands:/m);
                receipt.inputs = {
                    page: sha256(original),
                    program: sha256(program),
                    package: sha256(packageText),
                };
                const setup = (name: string, declarations: boolean) => {
                    const cwd = path.join(scratch, name);
                    fs.mkdirSync(path.join(cwd, "manual"), { recursive: true });
                    fs.mkdirSync(path.join(cwd, "utils"));
                    const page = original.replace(
                        /^---\n/,
                        `---\n${declarations ? SOHL_OVERLAY : "texinfo: {parent: null}\n"}`,
                    );
                    fs.writeFileSync(path.join(cwd, "manual/command.md"), page);
                    fs.writeFileSync(path.join(cwd, SOHL_PROGRAM), program);
                    fs.writeFileSync(
                        path.join(cwd, "package.json"),
                        JSON.stringify({
                            ...pkg,
                            texinfo: { ...(pkg.texinfo ?? {}), dircategory: "HeroicLands" },
                        }),
                    );
                    fs.writeFileSync(
                        path.join(cwd, "package-build.config.yaml"),
                        JSON.stringify({
                            contentPackage: "sohl",
                            packageKind: "documentation",
                            authors: [{ name: "Tom Rodriguez" }],
                            packageBuild: {
                                texinfoSource: "manual",
                                texinfo: [{ page: "command.md", out: "sohl-commands" }],
                            },
                        }),
                    );
                    const config = fs.readFileSync(
                        path.join(cwd, "package-build.config.yaml"),
                        "utf8",
                    );
                    const packageOverlay = fs.readFileSync(path.join(cwd, "package.json"), "utf8");
                    return { cwd, page, config, packageOverlay };
                };
                const positive = setup("sohl-info-positive", true);
                const built = invoke(positive.cwd);
                receipt.positive = {
                    status: built.status,
                    stdout: built.stdout,
                    stderr: built.stderr,
                };
                expect(built.status, built.stderr).toBe(0);
                const infoFile = path.join(positive.cwd, "build/info/sohl-commands.info");
                const dirFile = path.join(positive.cwd, "build/info/dir");
                const info = fs.readFileSync(infoFile, "utf8");
                const texi = fs.readFileSync(
                    path.join(positive.cwd, "build/texinfo/sohl-commands.texi"),
                    "utf8",
                );
                expect(info.length).toBeGreaterThan(0);
                expect(fs.statSync(dirFile).size).toBeGreaterThan(0);
                for (const command of [
                    "npm run build:system",
                    "node utils/build-system-manifest.mjs",
                ]) {
                    expect(texi).toContain(`@cmindex ${command}`);
                }
                expect(info).toContain("Command Index");
                expect(info).toMatch(/^\* npm run build:system:/m);
                expect(info).toMatch(/^\* node utils\/build-system-manifest\.mjs:/m);
                const negative = setup("sohl-info-negative", false);
                const omitted = invoke(negative.cwd);
                receipt.negative = {
                    status: omitted.status,
                    stdout: omitted.stdout,
                    stderr: omitted.stderr,
                };
                expect(omitted.status, omitted.stderr).toBe(0);
                const negativeTexi = fs.readFileSync(
                    path.join(negative.cwd, "build/texinfo/sohl-commands.texi"),
                    "utf8",
                );
                expect(negativeTexi).not.toContain("@cmindex npm run build:system");
                expect(negativeTexi).not.toContain("@cmindex node utils/build-system-manifest.mjs");
                const negativeInfo = fs.readFileSync(
                    path.join(negative.cwd, "build/info/sohl-commands.info"),
                    "utf8",
                );
                expect(negativeInfo).not.toMatch(/^\* npm run build:system:/m);
                expect(negativeInfo).not.toMatch(/^\* node utils\/build-system-manifest\.mjs:/m);
                expect(fs.readFileSync(path.join(positive.cwd, "manual/command.md"), "utf8")).toBe(
                    positive.page,
                );
                expect(
                    fs.readFileSync(path.join(positive.cwd, "package-build.config.yaml"), "utf8"),
                ).toBe(positive.config);
                expect(fs.readFileSync(path.join(positive.cwd, "package.json"), "utf8")).toBe(
                    positive.packageOverlay,
                );
                expect(sha256(fs.readFileSync(path.join(positive.cwd, SOHL_PROGRAM)))).toBe(
                    sha256(program),
                );
                expect(fs.readFileSync(path.join(sourceRoot, SOHL_PAGE), "utf8")).toBe(original);
                expect(sha256(fs.readFileSync(path.join(sourceRoot, SOHL_PROGRAM)))).toBe(
                    sha256(program),
                );
                expect(fs.readFileSync(path.join(sourceRoot, "package.json"), "utf8")).toBe(
                    packageText,
                );
                receipt.outputs = {
                    infoBytes: fs.statSync(infoFile).size,
                    infoSha256: sha256(info),
                    dirBytes: fs.statSync(dirFile).size,
                    dirSha256: sha256(fs.readFileSync(dirFile)),
                };
                receipt.status = "passed";
            } catch (error) {
                receipt.error =
                    error instanceof Error ? (error.stack ?? error.message) : String(error);
                throw error;
            } finally {
                if (receiptDir)
                    fs.writeFileSync(
                        path.join(receiptDir, "receipt.json"),
                        JSON.stringify(receipt, null, 2) + "\n",
                    );
            }
        },
        timeout,
    );
    it(
        "checks command declarations through the packed CLI",
        () => {
            const cwd = fixture("commands-packed");
            fs.renameSync(
                path.join(cwd, "package-build.config.commands-packed"),
                path.join(cwd, "package-build.config.yaml"),
            );
            const run = () => {
                return spawnSync(process.execPath, [cli, "docs", "commands"], {
                    cwd,
                    env: consumerEnv(),
                    encoding: "utf8",
                    timeout,
                });
            };
            const accepted = run();
            expect(accepted.status, accepted.stderr).toBe(0);
            const file = path.join(cwd, "manual/index.md");
            fs.writeFileSync(file, source.replace("script: verify", "script: nonexistent"));
            const rejected = run();
            expect(rejected.status).toBe(1);
            expect(rejected.stderr).toMatch(/manual\/index\.md:8:13: error:.*nonexistent/);
        },
        timeout,
    );
    it.each(["yaml", "yml", "mjs"])(
        "lists Info assets as JSON from packed %s configuration",
        (extension) => {
            const name = `inventory-${extension}`;
            const cwd = fixture(name);
            const configFile = path.join(cwd, `package-build.config.${name}`);
            const actualFile = path.join(cwd, `package-build.config.${extension}`);
            const data = {
                contentPackage: "manualconsumer",
                packageKind: "documentation",
                authors: [{ name: "Writer" }],
                packageBuild: {
                    texinfo: [
                        { page: "index.md" },
                        { page: "guide/second.md" },
                        { page: "third.md", out: "custom" },
                    ],
                },
            };
            fs.writeFileSync(
                actualFile,
                extension === "mjs" ?
                    `import { defineConfig } from "@heroiclands/package-build/content-config";\nexport default defineConfig({ ...${JSON.stringify(data)}, rootDir: import.meta.dirname });\n`
                :   JSON.stringify(data),
            );
            fs.unlinkSync(configFile);
            const before = fs.readFileSync(actualFile, "utf8");
            const env = { ...consumerEnv(), PATH: "" };
            const list = spawnSync(process.execPath, [cli, "docs", "info", "--list"], {
                cwd,
                env,
                encoding: "utf8",
                timeout,
            });
            expect(list.status, list.stderr).toBe(0);
            expect(JSON.parse(list.stdout)).toEqual([
                "manual-consumer.info",
                "second.info",
                "custom.info",
                "dir",
            ]);
            expect(fs.readFileSync(actualFile, "utf8")).toBe(before);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
            const invalid = spawnSync(
                process.execPath,
                [cli, "docs", "info", "--list", "--check"],
                { cwd, env, encoding: "utf8", timeout },
            );
            expect(invalid.status).toBe(1);
            expect(invalid.stderr).toMatch(/mutually exclusive/);
        },
        timeout,
    );
    it(
        "lists no assets for a consumer without manuals",
        () => {
            const cwd = fixture("inventory-empty");
            const config = path.join(cwd, "package-build.config.inventory-empty");
            const content = JSON.parse(fs.readFileSync(config, "utf8"));
            content.packageBuild.texinfo = [];
            fs.writeFileSync(path.join(cwd, "package-build.config.yaml"), JSON.stringify(content));
            fs.unlinkSync(config);
            const result = invoke(cwd, ["--list"]);
            expect(result.status, result.stderr).toBe(0);
            expect(JSON.parse(result.stdout)).toEqual([]);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
        },
        timeout,
    );
    it.each(["yaml", "yml", "mjs"])(
        "reads %s configuration and validates without writes",
        (extension) => {
            const cwd = fixture(extension);
            const result = invoke(cwd, ["--check"]);
            expect(result.status, result.stderr).toBe(0);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
            expect(fs.readFileSync(path.join(cwd, "manual/index.md"), "utf8")).toBe(source);
        },
        timeout,
    );
    it.each<[string, string, RegExp | null]>([
        [
            "unknown-key",
            "{parent: null, typo: true}",
            /manual\/index\.md:5:25: error:.*unknown texinfo key/,
        ],
        [
            "bad-order",
            "{parent: null, after: other}",
            /manual\/index\.md:5:32: error:.*texinfo.after must be a list/,
        ],
        ["valid-order", "{parent: null, before: [], after: []}", null],
    ])(
        "validates texinfo-only pages (%s)",
        (name, metadata, diagnostic) => {
            const cwd = fixture(name);
            fs.renameSync(
                path.join(cwd, `package-build.config.${name}`),
                path.join(cwd, "package-build.config.yaml"),
            );
            const text = source
                .replace(/commands:[\s\S]*?---/, "---")
                .replace("{parent: null}", metadata);
            fs.writeFileSync(path.join(cwd, "manual/index.md"), text);
            const result = invoke(cwd, ["--check"]);
            expect(result.status, result.stderr).toBe(diagnostic ? 1 : 0);
            if (diagnostic) expect(result.stderr).toMatch(diagnostic);
            expect(fs.readFileSync(path.join(cwd, "manual/index.md"), "utf8")).toBe(text);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
        },
        timeout,
    );
    it(
        "rejects a directory as a program at the authored file value",
        () => {
            const cwd = fixture("directory-target");
            fs.renameSync(
                path.join(cwd, "package-build.config.directory-target"),
                path.join(cwd, "package-build.config.yaml"),
            );
            const text = source.replace("file: tools/report.mjs", "file: tools");
            fs.writeFileSync(path.join(cwd, "manual/index.md"), text);
            const result = invoke(cwd, ["--check"]);
            expect(result.status).toBe(1);
            expect(result.stderr).toMatch(/manual\/index\.md:11:11: error:.*regular file/);
            expect(fs.readFileSync(path.join(cwd, "manual/index.md"), "utf8")).toBe(text);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
        },
        timeout,
    );
    it.each(["texinfo", "info"])(
        "rejects an ancestor source containing build/%s in check mode",
        (output) => {
            const cwd = fixture(`overlap-${output}`);
            fs.renameSync(
                path.join(cwd, `package-build.config.overlap-${output}`),
                path.join(cwd, "package-build.config.yaml"),
            );
            const configuration = path.join(cwd, "package-build.config.yaml");
            const parsed = JSON.parse(fs.readFileSync(configuration, "utf8"));
            parsed.packageBuild.texinfoSource = "build";
            parsed.packageBuild.texinfo[0].page = `${output}/index.md`;
            fs.writeFileSync(configuration, JSON.stringify(parsed));
            fs.mkdirSync(path.join(cwd, "build", output), { recursive: true });
            const input = path.join(cwd, "build", output, "index.md");
            fs.renameSync(path.join(cwd, "manual/index.md"), input);
            const result = invoke(cwd, ["--check"]);
            expect(result.status).toBe(1);
            expect(result.stderr).toContain("overlaps");
            expect(fs.readFileSync(input, "utf8")).toBe(source);
            expect(fs.existsSync(path.join(cwd, "build/texinfo/guide.texi"))).toBe(false);
            expect(fs.existsSync(path.join(cwd, "build/info/guide.info"))).toBe(false);
        },
        timeout,
    );
    it(
        "builds meaningful Info and a command index without a bin entry",
        (context) => {
            skipUnlessPresent(context, infoToolsSkip());
            const cwd = fixture("info");
            fs.renameSync(
                path.join(cwd, "package-build.config.info"),
                path.join(cwd, "package-build.config.yaml"),
            );
            const result = invoke(cwd);
            expect(result.status, result.stderr).toBe(0);
            const info = fs.readFileSync(path.join(cwd, "build/info/guide.info"), "utf8");
            expect(info).toContain("Command Index");
            expect(info).toContain("npm run verify");
            expect(info).toContain("node tools/report.mjs");
            expect(info).toContain("The verification command reports");
            expect(fs.existsSync(path.join(cwd, "info"))).toBe(false);
            expect(fs.readFileSync(path.join(cwd, "manual/index.md"), "utf8")).toBe(source);
        },
        timeout,
    );
    it(
        "fails an unreachable command page before producing outputs",
        () => {
            const cwd = fixture("unreachable");
            fs.renameSync(
                path.join(cwd, "package-build.config.unreachable"),
                path.join(cwd, "package-build.config.yaml"),
            );
            const configPath = path.join(cwd, "package-build.config.yaml");
            const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
            config.paths = { content: "content" };
            fs.writeFileSync(configPath, JSON.stringify(config));
            fs.mkdirSync(path.join(cwd, "content"));
            fs.writeFileSync(
                path.join(cwd, "content/homepage.md"),
                "---\ntype: homepage\nshortcode: root\nname: {full: Manual Consumer}\n---\n\nWelcome.\n",
            );
            const lint = () =>
                spawnSync(process.execPath, [cli, "lint"], {
                    cwd,
                    env: consumerEnv(),
                    encoding: "utf8",
                    timeout,
                });
            const baseline = lint();
            expect(baseline.status, baseline.stderr).toBe(0);
            fs.writeFileSync(
                path.join(cwd, "manual/lost.md"),
                "---\ntype: doc\nshortcode: lost\nname: {full: Lost}\ntexinfo: {parent: guide}\n---\n\n# Lost\n",
            );
            const result = invoke(cwd, ["--check"]);
            expect(result.status).toBe(1);
            expect(result.stderr).toMatch(/manual\/lost\.md:1:1: error:.*no chain/);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
            const invalid = lint();
            expect(invalid.status).toBe(1);
            expect(invalid.stderr).toMatch(/manual\/lost\.md:1:1: error:.*no chain/);
            expect(fs.existsSync(path.join(cwd, "build"))).toBe(false);
        },
        timeout,
    );
});
