/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { resolvePackageBuildConfig } from "../config.mjs";
import { configSourcePath, loadPackConfig, locateConfigError } from "./pack-config.mjs";
import { convertDocs, formatFinding, manualOutputName } from "./docs-texinfo.mjs";

/** Generated Texinfo sources, relative to the consumer root. */
export const TEXINFO_BUILD = "build/texinfo";
/** Generated Info manuals, relative to the consumer root. */
export const INFO_BUILD = "build/info";

/** Whether a path names a directory or one of its descendants. */
function contains(directory, file) {
    const relative = path.relative(directory, file);
    return (
        !relative ||
        (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
    );
}

/** Resolve existing ancestors so a directory alias cannot hide an overlap. */
function physicalPath(file) {
    try {
        return fs.realpathSync(file);
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        const parent = path.dirname(file);
        if (parent === file) throw error;
        return path.join(physicalPath(parent), path.basename(file));
    }
}

/**
 * List the release asset basenames declared by the resolved configuration.
 * This reads package.json only when manuals are declared and does not inspect
 * generated files, read manual pages, invoke tools or write files.
 * @param {object} [options]
 * @param {object} [options.config] - Resolved consumer configuration.
 * @returns {string[]} Info filenames followed by the Info directory, or an empty list.
 * @throws {Error} When configuration, package name or output names are invalid.
 */
export function listInfoAssets({ config = loadPackConfig() } = {}) {
    const sourcePath = configSourcePath(config);
    let settings;
    try {
        settings = resolvePackageBuildConfig(config);
    } catch (error) {
        throw sourcePath ? locateConfigError(error, sourcePath) : error;
    }
    if (!settings.texinfo.length) return [];
    const packageFile = path.join(config.rootDir, "package.json");
    let pkg;
    try {
        pkg = JSON.parse(fs.readFileSync(packageFile, "utf8"));
    } catch (error) {
        throw new Error(`${packageFile}: error: package.json cannot be read: ${error.message}`);
    }
    if (typeof pkg.name !== "string" || !pkg.name)
        throw new Error(`${packageFile}: error: package.json has no \`name\``);
    const names = new Set();
    for (const manual of settings.texinfo) {
        const name = manualOutputName(manual, pkg.name);
        if (name === "." || name === ".." || !/^[A-Za-z0-9._+-]+$/.test(name))
            throw new Error(
                `${packageFile}: error: invalid manual output name ${JSON.stringify(name)}`,
            );
        if (names.has(name))
            throw new Error(
                `${packageFile}: error: duplicate manual output name ${JSON.stringify(name)}`,
            );
        names.add(name);
    }
    return [...names].map((name) => `${name}.info`).concat("dir");
}

/**
 * Convert declared Markdown manuals and build their Info files.
 * No declarations means no work. Check mode validates without tools or writes.
 * Every generated artifact is beneath the consumer's build directory.
 * @param {object} [options]
 * @param {object} [options.config] - The consumer's resolved content configuration.
 * @param {boolean} [options.check] - Validate only.
 * @param {boolean} [options.texinfoOnly] - Write Texinfo without invoking Info tools.
 * @param {string} [options.out] - Texinfo destination beneath build/.
 * @param {typeof spawnSync} [options.run] - Process runner.
 * @returns {{manuals: object[], files: string[], infoFiles: string[], findings: object[], dir?: string}}
 */
export function buildInfo({
    config = loadPackConfig(),
    check = false,
    texinfoOnly = false,
    out,
    run = spawnSync,
} = {}) {
    const root = config.rootDir;
    const sourcePath = configSourcePath(config);
    let settings;
    try {
        settings = resolvePackageBuildConfig(config);
    } catch (error) {
        throw sourcePath ? locateConfigError(error, sourcePath) : error;
    }
    if (!settings.texinfo.length) return { manuals: [], files: [], infoFiles: [], findings: [] };
    const output = path.resolve(root, out ?? TEXINFO_BUILD);
    const build = path.resolve(root, "build");
    const inside = path.relative(build, output);
    if (!inside || inside.startsWith(`..${path.sep}`) || inside === ".." || path.isAbsolute(inside))
        throw new Error("the Texinfo output must be a directory beneath build/");
    const infoOut = path.join(root, INFO_BUILD);
    const findings = [];
    const fail = (file, message, rule) =>
        findings.push({
            file: path.relative(root, file),
            severity: "error",
            kind: "tool",
            rule,
            message,
        });
    const generatedDirectories = [output, ...(!texinfoOnly ? [infoOut] : [])];
    const protectedInputs = new Set([
        path.join(root, "package.json"),
        ...(sourcePath ? [sourcePath] : []),
    ]);
    const protect = (file, directory = false) => {
        for (const generated of generatedDirectories) {
            const physicalGenerated = physicalPath(generated);
            const physicalInput = physicalPath(file);
            if (
                contains(generated, file) ||
                contains(physicalGenerated, physicalInput) ||
                (directory &&
                    (contains(file, generated) || contains(physicalInput, physicalGenerated)))
            )
                findings.push({
                    file: path.relative(root, file),
                    severity: "error",
                    kind: "output",
                    rule: "info.input-overlaps-output",
                    message: `authored input overlaps generated manual directory ${path.relative(root, generated)}`,
                });
        }
    };
    protect(path.resolve(root, settings.texinfoSource), true);
    if (findings.length) return { manuals: [], files: [], infoFiles: [], findings };
    if (!texinfoOnly && !check) {
        for (const tool of ["makeinfo", "install-info"]) {
            const probe = run(tool, ["--version"], { encoding: "utf8", timeout: 300_000 });
            const version = /\(GNU texinfo\)\s+(\d+)\.(\d+)/.exec(
                String(probe.stdout ?? "").split("\n")[0],
            );
            if (probe.error || probe.status !== 0 || !version || Number(version[1]) < 7)
                fail(
                    sourcePath ?? path.join(root, "package.json"),
                    `${tool} requires GNU Texinfo 7.0 or later on PATH${probe.error ? `: ${probe.error.message}` : ""}`,
                    "info.tool-unavailable",
                );
        }
        if (findings.length) return { manuals: [], files: [], infoFiles: [], findings };
    }
    const result = convertDocs({
        root,
        docsDir: settings.texinfoSource,
        manuals: settings.texinfo,
        read: (file) => {
            const input = path.resolve(root, file);
            protectedInputs.add(input);
            return fs.readFileSync(input, "utf8");
        },
        isFile: (file) => {
            const input = path.resolve(root, file);
            protectedInputs.add(input);
            return fs.statSync(input, { throwIfNoEntry: false })?.isFile() ?? false;
        },
        authors: (config.authors ?? []).map((author) => author.name),
        contentPackage: config.contentPackage,
        ...(sourcePath && !sourcePath.endsWith(".mjs") ?
            {
                config: {
                    file: path.relative(root, sourcePath),
                    text: fs.readFileSync(sourcePath, "utf8"),
                },
            }
        :   {}),
    });
    findings.push(...result.findings);
    result.findings = findings;
    const answer = { ...result, dir: undefined, files: [], infoFiles: [] };
    for (const manual of result.manuals)
        for (const asset of manual.assets) protectedInputs.add(path.resolve(root, asset.from));
    for (const input of protectedInputs) protect(input);
    if (check || findings.some((finding) => finding.severity === "error")) return answer;
    for (const generated of generatedDirectories)
        fs.rmSync(generated, { recursive: true, force: true });
    fs.mkdirSync(output, { recursive: true });
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
        answer.files.push(file);
    };
    for (const manual of result.manuals) {
        write(path.join(output, `${manual.out}.texi`), manual.texinfo);
        for (const chapter of manual.chapters)
            write(path.join(output, chapter.path), chapter.texinfo);
        for (const asset of manual.assets) {
            const target = path.join(output, asset.to);
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.copyFileSync(path.join(root, asset.from), target);
            answer.files.push(target);
        }
        write(
            path.join(output, `${manual.out}.report.txt`),
            manual.findings.length ? `${manual.findings.map(formatFinding).join("\n")}\n` : "",
        );
    }
    write(path.join(output, "dir"), result.dir);
    if (texinfoOnly) return answer;
    fs.mkdirSync(infoOut, { recursive: true });
    const directory = path.join(infoOut, "dir");
    write(directory, result.dir);
    const execute = (tool, args, file) => {
        const invocation = run(tool, args, {
            cwd: output,
            encoding: "utf8",
            maxBuffer: 1 << 26,
            timeout: 300_000,
        });
        const stderr = String(invocation.stderr ?? "").trim();
        if (invocation.error || invocation.status !== 0 || stderr) {
            fail(
                file,
                `${tool} failed${invocation.error ? `: ${invocation.error.message}` : ` with status ${invocation.status}`}${stderr ? `: ${stderr.replace(/\r?\n/g, "; ")}` : ""}`,
                "info.tool-failed",
            );
            return false;
        }
        return true;
    };
    for (const manual of result.manuals) {
        const input = path.join(output, `${manual.out}.texi`);
        const info = path.join(infoOut, `${manual.out}.info`);
        if (!execute("makeinfo", ["--no-split", "-I", output, "-o", info, input], input)) continue;
        if (!fs.existsSync(info)) {
            fail(input, "makeinfo produced no Info file", "info.output-missing");
            continue;
        }
        if (!execute("install-info", [info, directory], info)) continue;
        answer.infoFiles.push(info);
        answer.files.push(info);
    }
    answer.dir = directory;
    return answer;
}
