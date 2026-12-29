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

/**
 * **The Python environment of a drawn recipe.**
 *
 * A drawn recipe whose `python3` script declares a `requirements` file runs in
 * a fresh virtual environment built from that file. {@link
 * prepareRecipeEnvironment} creates the environment in a temporary directory,
 * installs the file's pins, checks the installed versions against them, and
 * returns the interpreter to run the script with. The caller removes the
 * directory after the run.
 *
 * - **Exact pins only.** {@link parseRequirements} admits a line of the form
 *   `<name>==<version>`, optionally followed by `--hash=sha256:<digest>`
 *   options. Any other line, such as a range, an extra, a marker, a URL or a pip
 *   option, is refused, so the file cannot add an index or a source.
 * - **Hashes.** When the file gives hashes, every pin must have one, and pip
 *   installs with `--require-hashes`, which also refuses a dependency the file
 *   does not pin. A file without hashes installs with `--no-deps`.
 * - **No code runs to install.** pip installs wheels only
 *   (`--only-binary=:all:`), so no build backend runs.
 * - **No pip configuration.** Every command runs with `PIP_CONFIG_FILE` set to
 *   the null device, which makes pip skip its global, user and site
 *   configuration files. The child environment holds no other `PIP_*`
 *   variable, and pip runs with `--isolated`, which also ignores such
 *   variables. Neither a runner's configuration nor its environment can change
 *   the index or an install option, so pip reads only its default index.
 * - **Versions are checked.** After the install, the environment's interpreter
 *   lists its installed distributions, and each pin must be installed at
 *   exactly the version the file states.
 *
 * Failures are problems with a rule code, never throws.
 *
 * @module
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

/** How long each command that creates, installs or checks an environment may take, in milliseconds. */
export const ENVIRONMENT_TIMEOUT_MS = 600_000;

/** The most output an environment command may write to its standard streams, in bytes. */
const ENVIRONMENT_MAX_BUFFER = 8 * 1024 * 1024;

/** The interpreter that creates an environment. */
const BASE_PYTHON = "python3";

/** The variables passed to pip besides the script environment, so a proxy or a certificate store still works. */
const NETWORK_VARIABLES = [
    "HTTPS_PROXY",
    "https_proxy",
    "HTTP_PROXY",
    "http_proxy",
    "NO_PROXY",
    "no_proxy",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
];

/**
 * The path that makes pip load no configuration file when `PIP_CONFIG_FILE`
 * names it. pip compares the variable with Python's `os.devnull`, which is
 * `nul` on Windows and `/dev/null` elsewhere.
 */
const PYTHON_DEVNULL = process.platform === "win32" ? "nul" : "/dev/null";

/** A project name, as PEP 508 allows it. */
const PROJECT_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/u;

/** A version a pin may state: no wildcard, no space, no comparison. */
const PIN_VERSION = /^[A-Za-z0-9](?:[A-Za-z0-9.+!_-]*[A-Za-z0-9])?$/u;

/** A hash option. */
const HASH_OPTION = /^--hash=sha256:[0-9a-f]{64}$/u;

/** The program that prints every installed distribution's name and version as JSON. */
const LIST_INSTALLED =
    "import importlib.metadata as m, json; " +
    'print(json.dumps([[d.metadata["Name"], d.version] for d in m.distributions()]))';

/**
 * One exact pin.
 *
 * @typedef {object} RequirementPin
 * @property {string} name - The project name as the file writes it.
 * @property {string} key - The name normalized as PEP 503 does it.
 * @property {string} version - The pinned version.
 * @property {string[]} hashes - The `--hash` options, possibly none.
 * @property {number} line - The file's line on which the pin starts.
 */

/**
 * A problem with a requirements file or its environment.
 *
 * @typedef {object} EnvironmentProblem
 * @property {string} rule - The rule code.
 * @property {string} message - What is wrong.
 */

/**
 * A ready environment.
 *
 * @typedef {object} RecipeEnvironment
 * @property {string} directory - The temporary directory that holds it, which
 *   the caller removes.
 * @property {string} python - The environment's interpreter.
 * @property {Record<string, string>} env - The variables that select the
 *   environment, to add to the script's environment.
 */

/**
 * Runs a command and resolves with its output, or rejects with an error that
 * carries `code`, `stderr` and `killed`, as `execFile` does.
 *
 * @callback CommandRunner
 * @param {string} command - The program.
 * @param {string[]} args - Its arguments.
 * @param {import("node:child_process").ExecFileOptions} options - The options.
 * @returns {Promise<{stdout: string, stderr: string}>} The output.
 */

/** @type {CommandRunner} */
const execute = /** @type {any} */ (promisify(execFile));

/**
 * Normalize a project name as PEP 503 does.
 *
 * @param {string} name - A project name.
 * @returns {string} The name in lower case with each run of `-`, `_` and `.` made one `-`.
 */
export function normalizeProjectName(name) {
    return name.toLowerCase().replace(/[-_.]+/gu, "-");
}

/**
 * Parse a requirements file of exact pins.
 *
 * @param {string} text - The file's text.
 * @param {string} label - The file as messages name it.
 * @returns {{pins: RequirementPin[], hashed: boolean, problems: EnvironmentProblem[]}}
 *   The pins, whether the file gives hashes, and every problem.
 */
export function parseRequirements(text, label) {
    /** @type {RequirementPin[]} */
    const pins = [];
    /** @type {EnvironmentProblem[]} */
    const problems = [];
    const problem = (message) =>
        problems.push({ rule: "image-recipe.requirements-invalid", message });
    const lines = text.split(/\r?\n/u);
    for (let index = 0; index < lines.length; index += 1) {
        const start = index + 1;
        let logical = "";
        let physical = lines[index];
        while (true) {
            const uncommented = physical.replace(/(^|\s)#.*$/u, "$1");
            if (uncommented.endsWith("\\") && index + 1 < lines.length) {
                logical += `${uncommented.slice(0, -1)} `;
                index += 1;
                physical = lines[index];
                continue;
            }
            logical += uncommented;
            break;
        }
        const words = logical.trim().split(/\s+/u).filter(Boolean);
        if (words.length === 0) continue;
        const [requirement, ...options] = words;
        const match = /^([^=<>!~;@\[\s]+)==([^=]+)$/u.exec(requirement);
        if (
            !match ||
            !PROJECT_NAME.test(match[1]) ||
            !PIN_VERSION.test(match[2]) ||
            !options.every((option) => HASH_OPTION.test(option))
        ) {
            problem(
                `${label} line ${start} is not an exact pin \`<name>==<version>\`: ${logical.trim()}`,
            );
            continue;
        }
        const key = normalizeProjectName(match[1]);
        if (pins.some((pin) => pin.key === key)) {
            problem(`${label} line ${start} pins ${match[1]} again`);
            continue;
        }
        pins.push({ name: match[1], key, version: match[2], hashes: options, line: start });
    }
    const hashed = pins.some((pin) => pin.hashes.length > 0);
    if (hashed)
        for (const pin of pins)
            if (pin.hashes.length === 0)
                problem(
                    `${label} line ${pin.line} has no \`--hash\`, and the file's other pins have one`,
                );
    if (pins.length === 0 && problems.length === 0) problem(`${label} pins no packages`);
    return { pins, hashed, problems };
}

/**
 * The environment the preparation commands run in: the script environment
 * without any `PIP_*` variable, the network variables that are set, and
 * `PIP_CONFIG_FILE` set to the null device so pip loads no configuration file.
 *
 * @param {Record<string, string>} base - The script environment.
 * @returns {Record<string, string>} The environment.
 */
function pipEnvironment(base) {
    /** @type {Record<string, string>} */
    const env = {};
    for (const [name, value] of Object.entries(base))
        if (!name.toUpperCase().startsWith("PIP_")) env[name] = value;
    for (const name of NETWORK_VARIABLES) {
        const value = process.env[name];
        if (value !== undefined) env[name] = value;
    }
    env.PIP_CONFIG_FILE = PYTHON_DEVNULL;
    return env;
}

/**
 * The last part of a failed command's error output.
 *
 * @param {{stderr?: string, message: string}} failure - The error.
 * @returns {string} At most 2000 characters, trimmed.
 */
function tail(failure) {
    return (failure.stderr || failure.message).trim().slice(-2000);
}

/**
 * Check that the machine can build a recipe environment, installing nothing
 * large.
 *
 * Each check is one small command: `python3 --version`, `python3 -m venv
 * --help`, `python3 -m ensurepip --version` (the pip a new environment gets)
 * and, only when `network` is set, `python3 -m pip download --no-deps pip` into
 * a temporary directory. The checks stop at the first problem.
 *
 * @param {object} [options] - The options.
 * @param {boolean} [options.network] - Also download one small package from the default index.
 * @param {Record<string, string>} [options.env] - The environment the commands start from.
 * @param {CommandRunner} [options.run] - The command runner.
 * @param {string} [options.tmpDir] - The directory the download is made in.
 * @returns {Promise<{problems: string[]}>} One plain message per missing piece.
 */
export async function checkRecipeEnvironment({
    network = false,
    env = /** @type {Record<string, string>} */ (process.env),
    run = execute,
    tmpDir = os.tmpdir(),
} = {}) {
    const options = {
        env: pipEnvironment(env),
        timeout: ENVIRONMENT_TIMEOUT_MS,
        maxBuffer: ENVIRONMENT_MAX_BUFFER,
    };
    /**
     * @param {string[]} args - The arguments to `python3`.
     * @returns {Promise<string|undefined>} The problem, or `undefined` when the command worked.
     */
    const attempt = async (args) => {
        try {
            await run(BASE_PYTHON, args, options);
            return undefined;
        } catch (error) {
            const failure = /** @type {any} */ (error);
            if (failure.code === "ENOENT") return "ENOENT";
            if (failure.killed) return `ran past ${ENVIRONMENT_TIMEOUT_MS / 1000} seconds`;
            return tail(failure);
        }
    };
    const missing = await attempt(["--version"]);
    if (missing === "ENOENT") return { problems: [`\`${BASE_PYTHON}\` is not on the search path`] };
    if (missing !== undefined)
        return { problems: [`\`${BASE_PYTHON} --version\` failed: ${missing}`] };
    const venv = await attempt(["-m", "venv", "--help"]);
    if (venv !== undefined)
        return { problems: [`the \`venv\` module of \`${BASE_PYTHON}\` is missing: ${venv}`] };
    const pip = await attempt(["-m", "ensurepip", "--version"]);
    if (pip !== undefined)
        return {
            problems: [
                `pip is missing: \`${BASE_PYTHON} -m ensurepip\`, which gives a new environment its pip, does not work: ${pip}`,
            ],
        };
    if (!network) return { problems: [] };
    let directory;
    try {
        directory = fs.mkdtempSync(path.join(tmpDir, "package-build-recipe-check-"));
    } catch (error) {
        return {
            problems: [
                `the temporary directory for the download cannot be created: ${/** @type {Error} */ (error).message}`,
            ],
        };
    }
    try {
        const download = await attempt([
            "-m",
            "pip",
            "download",
            "--isolated",
            "--no-input",
            "--disable-pip-version-check",
            "--no-deps",
            "--only-binary=:all:",
            "--dest",
            directory,
            "pip",
        ]);
        return {
            problems:
                download === undefined ?
                    []
                :   [`PyPI cannot be reached with \`${BASE_PYTHON} -m pip download\`: ${download}`],
        };
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

/**
 * Create a fresh environment from a requirements file, install its pins and
 * check the installed versions.
 *
 * On success the result holds the environment, and the caller removes its
 * `directory` after the run. On failure the directory is already removed.
 *
 * @param {string} requirementsFile - The absolute path of the requirements file.
 * @param {object} options - The options.
 * @param {string} options.label - The file as messages name it.
 * @param {Record<string, string>} options.env - The script environment the
 *   commands start from.
 * @param {CommandRunner} [options.run] - The command runner.
 * @param {string} [options.tmpDir] - The directory the environment is made in.
 * @returns {Promise<{environment?: RecipeEnvironment, problems: EnvironmentProblem[]}>}
 *   The environment, or the problems that stopped it.
 */
export async function prepareRecipeEnvironment(
    requirementsFile,
    { label, env, run = execute, tmpDir = os.tmpdir() },
) {
    let text;
    try {
        text = fs.readFileSync(requirementsFile, "utf8");
    } catch (error) {
        return {
            problems: [
                {
                    rule: "image-recipe.requirements-invalid",
                    message: `${label} cannot be read: ${/** @type {Error} */ (error).message}`,
                },
            ],
        };
    }
    const parsed = parseRequirements(text, label);
    if (parsed.problems.length) return { problems: parsed.problems };
    let directory;
    try {
        directory = fs.mkdtempSync(path.join(tmpDir, "package-build-recipe-env-"));
    } catch (error) {
        return {
            problems: [
                {
                    rule: "image-recipe.environment-failed",
                    message: `the environment's temporary directory cannot be created: ${/** @type {Error} */ (error).message}`,
                },
            ],
        };
    }
    const venv = path.join(directory, "venv");
    const bin = path.join(venv, process.platform === "win32" ? "Scripts" : "bin");
    const python = path.join(bin, process.platform === "win32" ? "python.exe" : "python");
    const options = {
        env: pipEnvironment(env),
        timeout: ENVIRONMENT_TIMEOUT_MS,
        maxBuffer: ENVIRONMENT_MAX_BUFFER,
        cwd: directory,
    };
    /** @type {EnvironmentProblem[]} */
    const problems = [];
    let ready = false;
    const failed = (message) => problems.push({ rule: "image-recipe.environment-failed", message });
    /**
     * Run one step, recording a problem when it fails.
     *
     * @param {string} command - The program.
     * @param {string[]} args - Its arguments.
     * @param {(failure: any) => string} describe - The message for a failure that is not a timeout.
     * @returns {Promise<string|undefined>} The step's standard output, or `undefined` when it failed.
     */
    const step = async (command, args, describe) => {
        try {
            return (await run(command, args, options)).stdout;
        } catch (error) {
            const failure = /** @type {any} */ (error);
            failed(
                failure.killed ?
                    `preparing the environment for ${label} ran past ${ENVIRONMENT_TIMEOUT_MS / 1000} seconds`
                :   describe(failure),
            );
            return undefined;
        }
    };
    try {
        const created = await step(BASE_PYTHON, ["-m", "venv", venv], (failure) =>
            failure.code === "ENOENT" ?
                `the interpreter \`${BASE_PYTHON}\` is not on the search path`
            :   `\`${BASE_PYTHON} -m venv\` could not create the environment: ${tail(failure)}`,
        );
        if (created === undefined) return { problems };
        const installed = await step(
            python,
            [
                "-m",
                "pip",
                "install",
                "--isolated",
                "--no-input",
                "--disable-pip-version-check",
                "--only-binary=:all:",
                parsed.hashed ? "--require-hashes" : "--no-deps",
                "--requirement",
                requirementsFile,
            ],
            (failure) => `pip could not install ${label}: ${tail(failure)}`,
        );
        if (installed === undefined) return { problems };
        const listing = await step(
            python,
            ["-I", "-c", LIST_INSTALLED],
            (failure) => `the environment's installed versions could not be read: ${tail(failure)}`,
        );
        if (listing === undefined) return { problems };
        /** @type {Map<string, string>} */
        const versions = new Map();
        try {
            for (const [name, version] of JSON.parse(listing))
                versions.set(normalizeProjectName(String(name)), String(version));
        } catch (error) {
            failed(
                `the environment's installed versions could not be read: ${/** @type {Error} */ (error).message}`,
            );
            return { problems };
        }
        for (const pin of parsed.pins) {
            const version = versions.get(pin.key);
            if (version === undefined)
                problems.push({
                    rule: "image-recipe.environment-mismatch",
                    message: `${pin.name} is pinned at ${pin.version} in ${label} and is not installed`,
                });
            else if (version !== pin.version)
                problems.push({
                    rule: "image-recipe.environment-mismatch",
                    message: `${pin.name} is installed at ${version}, not the ${pin.version} that ${label} pins`,
                });
        }
        if (problems.length) return { problems };
        ready = true;
        return {
            environment: {
                directory,
                python,
                env: { VIRTUAL_ENV: venv, PATH: `${bin}${path.delimiter}${env.PATH ?? ""}` },
            },
            problems,
        };
    } finally {
        if (!ready) fs.rmSync(directory, { recursive: true, force: true });
    }
}
