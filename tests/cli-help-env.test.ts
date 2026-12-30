// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, it, expect } from "vitest";
import path from "node:path";
import fs from "node:fs";
import { CDN_ENV } from "../engine/cdn-publish.mjs";
import os from "node:os";
import { spawnSync, execFileSync } from "node:child_process";
import { CONTENT_TARGETS } from "../engine/content-session.mjs";
import { DEFAULT_CURRENT_DATE, normalizeCurrentDate } from "../engine/current-date.mjs";
import { resolvePackageBuildConfig } from "../config.mjs";
import { dataEnvVar, resolveStagePort, resolveContainer } from "../container.mjs";
import { resolveE2EWorld } from "../e2e.mjs";
import { fileURLToPath } from "node:url";

import { SUBPROCESS_TEST_TIMEOUT } from "./subprocess-timeout.js";

const BIN = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "bin",
    "package-build.mjs",
);

/** The `--help` text of one command. */
function help(...args: string[]): string {
    const command = ["package-build", ...args, "--help"].join(" ");
    const started = performance.now();
    if (process.env.CI)
        console.info(`[cli-help] start ${command}; deadline=${SUBPROCESS_TEST_TIMEOUT}ms`);
    const r = spawnSync(process.execPath, [BIN, ...args, "--help"], {
        cwd: os.tmpdir(),
        env: { ...process.env, PACKAGE_BUILD_CONFIG: path.join(os.tmpdir(), "missing.yaml") },
        encoding: "utf8",
        timeout: SUBPROCESS_TEST_TIMEOUT,
        killSignal: "SIGKILL",
    });
    const elapsed = Math.round(performance.now() - started);
    const outcome = `${command}; elapsed=${elapsed}ms; status=${r.status}; signal=${r.signal}; error=${(r.error as NodeJS.ErrnoException | undefined)?.code ?? "none"}; deadline=${SUBPROCESS_TEST_TIMEOUT}ms`;
    if (process.env.CI) console.info(`[cli-help] end ${outcome}`);
    const output = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    if (r.error || r.status !== 0) throw new Error(`${outcome}\n${output.slice(0, 4000)}`);
    return output;
}

describe("the help of the stage commands names what they read", () => {
    it(
        "e2e lists fast's flags, the sweep build and its variables",
        () => {
            const out = help("e2e");
            for (const word of [
                "sweep <version>",
                "--build=",
                "--recreate",
                "--no-run",
                "--spec",
                "FOUNDRYVTT_<STAGE>_DATA",
                "<PREFIX>_E2E_WORLD_ID",
                "HL_BROWSER_CACHE",
            ]) {
                expect(out).toContain(word);
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "deploy names its stages and variables",
        () => {
            const out = help("deploy");
            for (const word of [
                "dev, qa, prod or test",
                "FOUNDRYVTT_<STAGE>_DATA",
                "<PREFIX>_SFTP_PORT",
            ]) {
                expect(out).toContain(word);
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );

    it(
        "container names its variables",
        () => {
            const out = help("container");
            for (const word of [
                "FOUNDRYVTT_<STAGE>_PORT",
                "FOUNDRYVTT_<STAGE>_WORLD",
                "FOUNDRYVTT_CONTAINER_IMAGE",
            ]) {
                expect(out).toContain(word);
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const manual = read("docs/commands.md");
const section = (heading: string) => {
    const start = manual.indexOf(`### \`${heading}`);
    expect(start, heading).toBeGreaterThanOrEqual(0);
    const end = manual.indexOf("\n### ", start + 4);
    return manual.slice(start, end < 0 ? undefined : end);
};
const optionHelp = (out: string, option: string) => {
    const lines = out.split("\n");
    const start = lines.findIndex((line) => new RegExp(`^\\s+--${option}(?:\\s|$)`).test(line));
    expect(start, option).toBeGreaterThanOrEqual(0);
    let end = start + 1;
    while (end < lines.length && !/^\s*(?:-h, )?--[a-z]/.test(lines[end])) end++;
    return lines.slice(start, end).join(" ").replace(/\s+/g, " ");
};
const row = (text: string, option: string) => {
    const line = text
        .split("\n")
        .find((line) => line.includes(`\`${option}\``) && line.startsWith("|"));
    expect(line, option).toBeDefined();
    return line!;
};
const token = (text: string, name: string) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(text, name).toMatch(new RegExp(`(?<![A-Z0-9_])${escaped}(?![A-Z0-9_])`));
};

const defaultsMatch = (helpText: string, rowText: string, lint: number, score: number) => {
    const helpLint = helpText.match(/proseLint\.minWords defaults to (\d+)/)?.[1];
    const helpScore = helpText.match(/proseScore\.minWords defaults to (\d+)/)?.[1];
    const cell = rowText.split("|")[2] ?? "";
    const docLint = cell.match(/\b(\d+) lint\b/)?.[1];
    const docScore = cell.match(/\b(\d+) score\b/)?.[1];
    return (
        Number(helpLint) === lint &&
        Number(helpScore) === score &&
        Number(docLint) === lint &&
        Number(docScore) === score
    );
};
const declaredTargets = (text: string, kind: "help" | "manual") => {
    const match =
        kind === "help" ?
            text.match(/Operations to run once in ([\s\S]*?) order/)
        :   text.match(/Choose one or more of ([^.]+)\./);
    if (!match) return [];
    return match[1]
        .replace(/`/g, "")
        .split(/,|\band\b/)
        .map((item) => item.trim())
        .filter(Boolean);
};
const indexReaders = (source: string, name: string) => {
    const line = source.split("\n").find((entry) => {
        const cells = entry.split("|");
        return (
            cells.length >= 5 &&
            [...cells[1].matchAll(/`([^`]+)`/g)].some((match) => match[1] === name)
        );
    });
    return line ? [...line.split("|")[3].matchAll(/`([^`]+)`/g)].map((match) => match[1]) : [];
};

describe("command reference details", () => {
    it.each(["encode", "decode"])(
        "names lexical selection syntax in %s help",
        (command) => {
            expect(help(command)).toContain("[chen]{sense=frost}");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "requires an encoding selection",
        () => {
            expect(optionHelp(help("lexicon"), "enc")).toMatch(/required/i);
            expect(row(section("package-build lexicon"), "--enc")).toMatch(/required/i);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "states each configured prose default on its own option",
        () => {
            const defaults = resolvePackageBuildConfig({
                rootDir: "/repo",
                packageKind: "systems",
                foundryPackage: "acme",
                packageBuild: {},
            });
            const out = help("prose");
            const doc = section("package-build prose lint");
            for (const [option, values] of Object.entries({
                age: [defaults.proseLint.age],
                threshold: [defaults.proseLint.threshold],
                rules: [defaults.proseLint.rules],
            })) {
                for (const value of values) {
                    const boundary = new RegExp(`(?<![a-zA-Z0-9])${value}(?![a-zA-Z0-9])`);
                    expect(optionHelp(out, option)).toMatch(boundary);
                    expect(row(doc, `--${option}`)).toMatch(boundary);
                }
            }
            const minHelp = optionHelp(out, "min-words");
            const minRow = row(doc, "--min-words");
            const lint = defaults.proseLint.minWords;
            const score = defaults.proseScore.minWords;
            expect(defaultsMatch(minHelp, minRow, lint, score)).toBe(true);
            expect(
                defaultsMatch(
                    minHelp,
                    minRow.replace(`${lint} lint; ${score} score`, `${score} lint; ${lint} score`),
                    lint,
                    score,
                ),
            ).toBe(false);
            const swappedHelp = minHelp
                .replace(
                    `proseLint.minWords defaults to ${lint}`,
                    `proseLint.minWords defaults to ${score}`,
                )
                .replace(
                    `proseScore.minWords defaults to ${score}`,
                    `proseScore.minWords defaults to ${lint}`,
                );
            expect(defaultsMatch(swappedHelp, minRow, lint, score)).toBe(false);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "states the consumer's target order",
        () => {
            const source = read("bin/content-commands.mjs");
            const consumer = source.slice(source.indexOf("function contentRunCommand()"));
            expect(consumer).toMatch(
                /const targets = CONTENT_TARGETS\.filter\(\(target\) => argv\.targets\.includes\(target\)\)/,
            );
            expect(consumer).toMatch(/for \(const target of targets\)/);
            expect(CONTENT_TARGETS.length).toBeGreaterThan(0);
            const positional = help("content", "run").split("Positionals:")[1].split("Options:")[0];
            const description = section("package-build content run")
                .split("**DESCRIPTION**")[1]
                .split("**OPTIONS**")[0];
            expect(declaredTargets(positional, "help")).toEqual(CONTENT_TARGETS);
            expect(declaredTargets(description, "manual")).toEqual(CONTENT_TARGETS);
            const reversed = [...CONTENT_TARGETS].reverse().join(", ");
            expect(
                declaredTargets(
                    positional.replace(
                        /Operations to run once in [\s\S]*? order/,
                        `Operations to run once in ${reversed} order`,
                    ),
                    "help",
                ),
            ).not.toEqual(CONTENT_TARGETS);
            expect(
                declaredTargets(
                    description.replace(
                        /Choose one or more of [^.]+\./,
                        `Choose one or more of ${reversed}.`,
                    ),
                    "manual",
                ),
            ).not.toEqual(CONTENT_TARGETS);
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "documents the validator's date format and default",
        () => {
            let message = "";
            try {
                normalizeCurrentDate("invalid");
            } catch (error) {
                message = String(error);
            }
            const format = message.match(/"(<year>[^"]+)"/)?.[1];
            expect(format).toBeDefined();
            expect(normalizeCurrentDate()).toBe(DEFAULT_CURRENT_DATE);
            expect(normalizeCurrentDate("720.1:120000")).toBe("720.1:120000");
            const out = execFileSync(
                process.execPath,
                [path.join(root, "bin/package-build-preview.mjs"), "--help"],
                { encoding: "utf8" },
            );
            const doc = section("package-build-preview").match(
                /^- `--current-date(?:\s|`)[^\n]*(?:\n[ \t]+[^\n]*)*/m,
            )?.[0];
            expect(doc).toBeDefined();
            for (const text of [format!, DEFAULT_CURRENT_DATE]) {
                expect(optionHelp(out, "current-date")).toContain(text);
                expect(doc!).toContain(text);
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "documents dependency epilog variables in its section",
        () => {
            const source = read("bin/content-commands.mjs");
            const epilog = source.slice(
                source.indexOf("function depsCommand()"),
                source.indexOf('yargs.option("from"', source.indexOf("function depsCommand()")),
            );
            const names = new Set([...epilog.matchAll(/PACKAGE_BUILD_[A-Z_]+/g)].map((m) => m[0]));
            expect(names.size).toBeGreaterThan(0);
            const out = help("deps");
            for (const name of names) {
                token(out, name);
                token(section("package-build deps fetch"), name);
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it(
        "documents root configuration override",
        () => {
            token(help(), "PACKAGE_BUILD_CONFIG");
            token(manual.split("## Standalone source preview")[0], "PACKAGE_BUILD_CONFIG");
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});

describe("environment reads", () => {
    const index = manual.split("## Standalone source preview")[0];
    for (const [command, files] of [
        ["deploy", ["deploy.mjs"]],
        ["container", ["container.mjs"]],
        ["e2e", ["e2e.mjs", "container.mjs"]],
    ] as const) {
        it(
            `${command} documents direct and computed environment reads`,
            () => {
                const source = files.map(read).join("\n");
                const names = new Set(
                    [...source.matchAll(/\benv\.([A-Z][A-Z0-9_]+)/g)].map((m) => m[1]),
                );
                const stage = [
                    ...source.matchAll(/env\[`FOUNDRYVTT_\$\{[^}]+\}_([A-Z_]+)`\]/g),
                ].map((m) => `FOUNDRYVTT_<STAGE>_${m[1]}`);
                const prefix = [...source.matchAll(/env\[`\$\{prefix\}(_?[A-Z_]+)`\]/g)].map((m) =>
                    command === "e2e" ? `<PREFIX>_E2E_${m[1]}` : `<PREFIX>${m[1]}`,
                );
                expect(stage.length + prefix.length).toBeGreaterThan(0);
                const out = help(command);
                for (const name of [...names, ...stage, ...prefix]) {
                    token(out, name);
                    expect(indexReaders(index, name), name).toContain(command);
                }
                const data = dataEnvVar("dev").replace("DEV", "<STAGE>");
                token(out, data);
                expect(indexReaders(index, data)).toContain(command);
            },
            SUBPROCESS_TEST_TIMEOUT,
        );
    }
    it(
        "associates deploy with the settings its cleanup resolves",
        () => {
            const reads: string[] = [];
            const env = new Proxy(
                {},
                {
                    get: (_target, key) => {
                        reads.push(String(key));
                        return undefined;
                    },
                },
            );
            const config = resolvePackageBuildConfig({
                rootDir: "/repo",
                packageKind: "systems",
                foundryPackage: "acme",
                packageBuild: {},
            });
            resolveContainer({ stage: "dev", config, env });
            expect(reads.length).toBeGreaterThan(0);
            const out = help("deploy");
            for (const key of reads) {
                const name = key.replace("FOUNDRYVTT_DEV_", "FOUNDRYVTT_<STAGE>_");
                expect(indexReaders(index, name), name).toContain("deploy");
                token(out, name);
                const altered = index
                    .split("\n")
                    .map((line) =>
                        line.includes(`\`${name}\``) ? line.replace("`deploy`, ", "") : line,
                    )
                    .join("\n");
                expect(indexReaders(altered, name), name).not.toContain("deploy");
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
    it("maps a real stage and prefix to the documented placeholders", () => {
        const reads: string[] = [];
        const env = new Proxy(
            {},
            {
                get: (_target, key) => {
                    reads.push(String(key));
                    return undefined;
                },
            },
        );
        resolveStagePort("dev", { env });
        resolveE2EWorld({ envPrefix: "SOHL", packageId: "demo", e2eWorld: {}, e2eGm: {} }, env);
        expect(reads).toContain("FOUNDRYVTT_DEV_PORT");
        expect(reads).toContain("SOHL_E2E_WORLD_ID");
        for (const name of reads) {
            const placeholder = name
                .replace("FOUNDRYVTT_DEV_", "FOUNDRYVTT_<STAGE>_")
                .replace(/^SOHL_/, "<PREFIX>_");
            expect(indexReaders(index, placeholder).length).toBeGreaterThan(0);
        }
    });
    it(
        "documents CDN settings",
        () => {
            const out = help("cdn", "publish");
            for (const name of [...Object.values(CDN_ENV), "CDN_INTERNAL_DESTINATION"]) {
                token(out, name);
                expect(
                    indexReaders(index, name).some((reader) => reader.startsWith("cdn publish")),
                ).toBe(true);
            }
        },
        SUBPROCESS_TEST_TIMEOUT,
    );
});
