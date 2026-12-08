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
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { findNodeAtLocation, parseTree } from "jsonc-parser";
import YAML from "yaml";
import { minimatch } from "minimatch";

/** The exception participant of a check run with no exceptions: it suppresses nothing. */
const NO_EXCEPTIONS = Object.freeze({
    supportsRule: () => false,
    registerNotes: () => {},
    registerSubjects: () => {},
    matches: () => false,
    suppress: () => false,
    finish: () => {},
});

const candidateRoots = new Set(["scripts", "utils", "tools"]);
const excludedDirectories = new Set([
    ".git",
    ".claude",
    ".codex",
    "node_modules",
    "build",
    "dist",
    "types",
    "coverage",
    "nogit",
    ".cache",
    "vendor",
]);
const jsExtensions = new Set([".js", ".mjs", ".cjs"]);
const shellExtensions = new Set([".sh", ".bash", ".zsh"]);
const unknownExtensions = new Set([
    ".ts",
    ".mts",
    ".cts",
    ".tsx",
    ".jsx",
    ".rb",
    ".pl",
    ".ps1",
    ".lua",
    ".php",
]);
const lifecycleNames = new Set([
    "prepare",
    "prepublish",
    "prepublishOnly",
    "prepack",
    "postpack",
    "publish",
    "postpublish",
    "preinstall",
    "install",
    "postinstall",
    "preuninstall",
    "uninstall",
    "postuninstall",
    "dependencies",
]);
const childFunctions = new Set([
    "spawn",
    "spawnSync",
    "execFile",
    "execFileSync",
    "exec",
    "execSync",
    "fork",
]);
const mapping = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const portable = (value) =>
    typeof value === "string" &&
    value.length > 0 &&
    !/^[\\/]|^[A-Za-z]:|\\|\0/.test(value) &&
    value.split("/").every((part) => part && part !== "." && part !== "..");
const slash = (value) => value.split(path.sep).join("/");
/**
 * Whether a repository-relative path names a test, fixture or declaration file.
 * @param {string} file - Path with forward slashes.
 * @returns {boolean} Whether runnable discovery excludes the path as test support.
 */
export const isTest = (file) =>
    /(?:^|\/)(?:tests?|__tests__|fixtures?)(?:\/|$)|(?:^|\/)(?:test_[^/]+|[^/]+(?:[.-](?:test|spec)|_test))\.[^/]+$|\.d\.(?:ts|mts|cts)$/.test(
        file,
    );
const inContrib = (file) => file.split("/").includes("contrib");
const candidate = (file) =>
    candidateRoots.has(file.split("/")[0]) && !isTest(file) && !inContrib(file);

function position(file, source, offset) {
    if (!Number.isInteger(offset)) return { file };
    return {
        file,
        line: source.slice(0, offset).split("\n").length,
        column: offset - source.lastIndexOf("\n", offset - 1),
    };
}

/** Read regular files only; symlinks cannot expand the repository boundary. */
function inventory(root) {
    const files = new Map();
    const contribs = [];
    function visit(dir, relative = "") {
        for (const entry of fs
            .readdirSync(dir, { withFileTypes: true })
            .sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)))) {
            const name = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (excludedDirectories.has(entry.name)) continue;
                if (entry.name === "contrib") contribs.push(name);
                visit(path.join(dir, entry.name), name);
            } else if (entry.isFile()) files.set(name, path.join(dir, entry.name));
        }
    }
    visit(root);
    return { files, contribs };
}

/** Conditional operands are data; executable substitutions require explicit review. */
function shellCondition(source, start) {
    let quote = "",
        substitution = false;
    for (let index = start + 2; index < source.length; index++) {
        const char = source[index];
        if (char === "\\" && quote !== "'") {
            index++;
            continue;
        }
        if (
            quote !== "'" &&
            (char === "`" ||
                (char === "$" && source[index + 1] === "(") ||
                (!quote && "<>".includes(char) && source[index + 1] === "("))
        )
            substitution = true;
        if (quote) {
            if (char === quote) quote = "";
        } else if (char === "'" || char === '"') quote = char;
        else if (
            source.startsWith("]]", index) &&
            /\s/.test(source[index - 1]) &&
            (index + 2 === source.length || /[\s;&|()]/.test(source[index + 2]))
        )
            return { end: index + 2, closed: true, substitution };
    }
    return { end: source.length, closed: false, substitution };
}

/** Shell words retain quoted strings as single arguments and ignore comments. */
function shellCommands(source) {
    source = maskHereDocuments(source);
    const commands = [];
    let words = [],
        value = "",
        start = 0,
        active = false,
        quote = "",
        dynamic = false;
    const word = () => {
        if (active) words.push({ value, offset: start, dynamic });
        value = "";
        active = false;
        dynamic = false;
    };
    const command = () => {
        word();
        if (words.length) commands.push(words);
        words = [];
    };
    for (let index = 0; index < source.length; index++) {
        const char = source[index];
        if (
            !quote &&
            !active &&
            source.startsWith("[[", index) &&
            (index + 2 === source.length || /\s/.test(source[index + 2])) &&
            words.every((word) =>
                ["if", "elif", "then", "else", "while", "until", "do", "!"].includes(word.value),
            )
        ) {
            const condition = shellCondition(source, index);
            words.push({ value: "[[", offset: index, dynamic: false, condition });
            command();
            index = condition.end - 1;
        } else if (char === "\\" && quote !== "'") {
            if (source[index + 1] === "\n") {
                index++;
                continue;
            }
            if (!active) {
                active = true;
                start = index;
            }
            value += source[++index] ?? "";
        } else if (quote) {
            if (char === quote) quote = "";
            else {
                if (quote === '"' && (char === "$" || char === "`")) dynamic = true;
                value += char;
            }
        } else if (char === "'" || char === '"') {
            if (!active) {
                active = true;
                start = index;
            }
            quote = char;
        } else if (char === "#" && !active) {
            while (index < source.length && source[index] !== "\n") index++;
            command();
        } else if (/\s/.test(char)) {
            if (char === "\n") command();
            else word();
        } else if (";&|(){}".includes(char)) {
            command();
        } else {
            if (!active) {
                active = true;
                start = index;
            }
            if (char === "$" || char === "`") dynamic = true;
            value += char;
        }
    }
    command();
    return commands;
}

/** Here-document bodies are data, so their command-shaped lines create no edges. */
function maskHereDocuments(source) {
    const lines = source.split(/(?<=\n)/);
    let delimiter,
        tabs = false;
    return lines
        .map((line) => {
            if (delimiter !== undefined) {
                const end =
                    (tabs ? line.replace(/^\t+/, "") : line).replace(/\r?\n$/, "") === delimiter;
                if (end) delimiter = undefined;
                return line.replace(/[^\n]/g, " ");
            }
            let quote;
            for (let index = 0; index < line.length; index++) {
                if (line[index] === "\\" && quote !== "'") {
                    index++;
                    continue;
                }
                if (quote) {
                    if (line[index] === quote) quote = undefined;
                    continue;
                }
                if (["'", '"'].includes(line[index])) {
                    quote = line[index];
                    continue;
                }
                if (line[index] === "#") break;
                const match = /^<<(-?)\s*(?:'([^']+)'|"([^"]+)"|(\w+))/.exec(line.slice(index));
                if (match) {
                    delimiter = match[2] ?? match[3] ?? match[4];
                    tabs = Boolean(match[1]);
                    break;
                }
            }
            return line;
        })
        .join("");
}

/** Function-only shell libraries have no top-level invocation. */
function shellEntry(source) {
    let body = maskHereDocuments(source);
    const pattern = /(?:^|\n)[ \t]*(?:function\s+)?[A-Za-z_]\w*\s*\(\s*\)\s*\{/g;
    for (const match of [...body.matchAll(pattern)]) {
        let depth = 1,
            quote,
            end = match.index + match[0].length;
        for (; end < body.length && depth; end++) {
            const char = body[end];
            if (char === "\\" && quote !== "'") {
                end++;
                continue;
            }
            if (quote) {
                if (char === quote) quote = undefined;
                continue;
            }
            if (["'", '"'].includes(char)) quote = char;
            else if (char === "{") depth++;
            else if (char === "}") depth--;
        }
        body =
            body.slice(0, match.index) +
            body.slice(match.index, end).replace(/[^\n]/g, " ") +
            body.slice(end);
    }
    return shellCommands(body).find(
        (words) =>
            words.some((word) => !/^[A-Za-z_]\w*=/.test(word.value)) &&
            !["export", "readonly", "declare"].includes(words[0].value),
    )?.[0].offset;
}

function walk(node, visit) {
    if (!node || typeof node !== "object") return;
    if (typeof node.type === "string") visit(node);
    for (const [key, value] of Object.entries(node)) {
        if (key === "loc") continue;
        if (Array.isArray(value)) for (const child of value) walk(child, visit);
        else if (value && typeof value === "object") walk(value, visit);
    }
}

/** A nested local binding cannot stand in for an imported process function. */
function walkScoped(node, visit, shadowed = new Set()) {
    if (!node || typeof node !== "object") return;
    if (/Function/.test(node.type) || node.type === "BlockStatement") {
        shadowed = new Set(shadowed);
        const bind = (pattern) => {
            if (!pattern) return;
            if (pattern.type === "Identifier") shadowed.add(pattern.name);
            else if (pattern.type === "ObjectPattern")
                for (const prop of pattern.properties) bind(prop.value ?? prop.argument);
            else if (pattern.type === "ArrayPattern")
                for (const element of pattern.elements) bind(element);
            else if (pattern.type === "AssignmentPattern") bind(pattern.left);
            else if (pattern.type === "RestElement") bind(pattern.argument);
        };
        for (const parameter of node.params ?? []) bind(parameter);
        const block = node.type === "BlockStatement" ? node : node.body;
        const statements = block?.type === "BlockStatement" ? block.body : [];
        for (const statement of statements) {
            if (statement.type === "VariableDeclaration")
                for (const declaration of statement.declarations) bind(declaration.id);
            else if (["FunctionDeclaration", "ClassDeclaration"].includes(statement.type))
                bind(statement.id);
        }
    }
    if (typeof node.type === "string") visit(node, shadowed);
    for (const [key, value] of Object.entries(node)) {
        if (key === "loc") continue;
        if (Array.isArray(value)) for (const child of value) walkScoped(child, visit, shadowed);
        else if (value && typeof value === "object") walkScoped(value, visit, shadowed);
    }
}

const member = (node) =>
    node?.type === "MemberExpression" && !node.computed ?
        `${member(node.object) ?? ""}.${node.property.name}`
    : node?.type === "Identifier" ? node.name
    : node?.type === "MetaProperty" ? `${node.meta.name}.${node.property.name}`
    : undefined;

/** Only literal path construction is evaluated; no source code runs. */
function literal(node, { root, file }, depth = 0) {
    if (!node || depth > 12) return undefined;
    if (node.type === "Literal") return node.value;
    if (node.type === "TemplateLiteral" && !node.expressions.length)
        return node.quasis[0].value.cooked;
    if (node.type === "ArrayExpression") {
        const values = node.elements.map((item) => literal(item, { root, file }, depth + 1));
        return values.some((item) => item === undefined) ? undefined : values;
    }
    const name = member(node);
    if (name === "process.execPath") return "node";
    if (name === "__dirname" || name === "import.meta.dirname") return path.dirname(file);
    if (node.type === "CallExpression") {
        const callee = member(node.callee);
        if (callee === "process.cwd" && !node.arguments.length) return root;
        const args = node.arguments.map((arg) => literal(arg, { root, file }, depth + 1));
        if (args.every((arg) => typeof arg === "string")) {
            if (["path.join", "path.resolve"].includes(callee)) return path.resolve(root, ...args);
            if (callee === "path.dirname") return path.dirname(args[0]);
            if (callee === "fileURLToPath") {
                try {
                    return fileURLToPath(args[0]);
                } catch {
                    return undefined;
                }
            }
        }
        if (callee === "fileURLToPath" && member(node.arguments[0]) === "import.meta.url")
            return file;
    }
    if (
        node.type === "NewExpression" &&
        node.callee.name === "URL" &&
        member(node.arguments[1]) === "import.meta.url"
    ) {
        const target = literal(node.arguments[0], { root, file }, depth + 1);
        if (typeof target === "string" && target.startsWith("."))
            return path.resolve(path.dirname(file), target);
    }
    return undefined;
}

/** Return a main-entry offset, excluding calls inside function declarations. */
function jsEntry(ast) {
    let found;
    function visit(node) {
        if (!node || found !== undefined || /Function|Class/.test(node.type)) return;
        if (
            node.type === "ExpressionStatement" &&
            ["CallExpression", "AwaitExpression", "NewExpression", "AssignmentExpression"].includes(
                node.expression.type,
            )
        ) {
            if (
                node.expression.type === "AssignmentExpression" &&
                /^(?:module\.exports|exports)(?:\.|$)/.test(member(node.expression.left) ?? "")
            )
                return;
            found = node.start;
            return;
        }
        if (node.type === "IfStatement") {
            let entry = false;
            walk(node.test, (part) => {
                if (["import.meta.url", "import.meta.main", "require.main"].includes(member(part)))
                    entry = true;
            });
            if (entry) {
                found = node.start;
                return;
            }
        }
        if (/Export|Variable/.test(node.type)) return;
        for (const [key, value] of Object.entries(node)) {
            if (key === "loc") continue;
            if (Array.isArray(value)) {
                for (const child of value) if (child?.type) visit(child);
            } else if (value?.type) visit(value);
        }
    }
    for (const node of ast.body) visit(node);
    return found;
}

/**
 * Check npm entry points and repository programs against declared command metadata.
 * No source is executed and no inputs are changed. Findings use absolute file paths
 * except for source locations supplied by the caller.
 *
 * A script with no incoming npm edge, or with multiple outgoing npm edges, is a
 * public root. Other scripts are internal only when reachable from a public,
 * documented, lifecycle, CI, hook, or source invocation root. An isolated cycle
 * therefore cannot make itself reachable. CI/hook/lifecycle roots may be aggregates.
 *
 * The `docs-commands` exception stage waives the findings of the
 * `commands.script-*` rules by npm script name and of the `commands.program-*`
 * rules by repository-relative file path. A script whose
 * `commands.script-undeclared` finding an exception waives counts as a root,
 * so the scripts it runs count as reached. The check registers every npm
 * script and repository file with the stage, and finishes the stage once it
 * has inspected the whole repository.
 *
 * @param {object} options
 * @param {string} options.root - Repository root.
 * @param {{scripts?: Record<string,string>}} [options.packageJson] - Parsed root package.json.
 * @param {ReadonlyArray<{name: string, script?: string, file?: string, source?: {file: string, line?: number, column?: number}}>} [options.commands]
 * @param {import("./exception-run.mjs").ExceptionStage} [options.exceptions] - The `docs-commands` exception participant; none suppresses nothing.
 * @returns {Array<{file: string, line?: number, column?: number, severity: "error", rule: string, message: string}>}
 */
export function checkRunnableDocumentation({
    root,
    packageJson,
    commands = [],
    exceptions = NO_EXCEPTIONS,
}) {
    root = path.resolve(root);
    const findings = [];
    const add = (at, rule, message) => findings.push({ ...at, severity: "error", rule, message });
    /** Report a finding of a waivable rule unless an exception for its subject covers it. */
    const addUnlessExcepted = (at, rule, address, message) => {
        if (!exceptions.suppress({ rule, ...(address === undefined ? {} : { address }) }))
            add(at, rule, message);
    };
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
        add({ file: root }, "commands.root-missing", "repository root does not exist");
        return findings;
    }
    const { files, contribs } = inventory(root);
    const sources = new Map();
    const read = (file) => {
        if (!sources.has(file))
            sources.set(file, fs.readFileSync(path.resolve(root, file), "utf8"));
        return sources.get(file);
    };
    const packageFile = path.join(root, "package.json");
    let packageTree;
    if (files.has("package.json")) {
        const source = read("package.json");
        const errors = [];
        packageTree = parseTree(source, errors, {
            disallowComments: true,
            allowTrailingComma: false,
        });
        if (errors.length) {
            for (const error of errors)
                add(
                    position(packageFile, source, error.offset),
                    "commands.package-json-invalid",
                    "package.json is not valid JSON",
                );
            return findings;
        }
        packageJson ??= JSON.parse(source);
    } else if (!packageJson) {
        add({ file: packageFile }, "commands.package-json-missing", "package.json does not exist");
        return findings;
    }
    if (
        !mapping(packageJson) ||
        (packageJson.scripts !== undefined && !mapping(packageJson.scripts))
    ) {
        add(
            { file: packageFile },
            "commands.package-json-shape",
            "package.json must contain an object with a scripts mapping",
        );
        return findings;
    }
    const scripts = packageJson.scripts ?? {};
    const scriptAt = (name) => {
        const node = packageTree && findNodeAtLocation(packageTree, ["scripts", name]);
        return position(
            packageFile,
            sources.get("package.json") ?? "",
            node?.parent?.children?.[0]?.offset,
        );
    };
    exceptions.registerSubjects("script", Object.keys(scripts));
    exceptions.registerSubjects("file", [...files.keys()]);
    const documentedScripts = new Set(),
        referencedFiles = new Set(),
        externalScripts = new Set();
    const edges = new Map(Object.keys(scripts).map((name) => [name, new Set()]));
    for (const command of commands) {
        const at = command.source ?? { file: packageFile };
        if (command.script !== undefined) {
            if (!Object.hasOwn(scripts, command.script))
                add(
                    at,
                    "commands.documented-script-missing",
                    `documented npm script ${JSON.stringify(command.script)} does not exist`,
                );
            else documentedScripts.add(command.script);
        }
        if (command.file !== undefined) {
            if (!portable(command.file) || !files.has(command.file))
                add(
                    at,
                    "commands.documented-program-missing",
                    `documented program ${JSON.stringify(command.file)} does not exist`,
                );
            else referencedFiles.add(command.file);
        }
    }
    function fileReference(target, cwd, at, sourceFile, required = true, nodeResolve = false) {
        let resolved = slash(path.relative(root, path.resolve(cwd, target)));
        if (resolved.startsWith("../") || path.isAbsolute(resolved)) return;
        if (nodeResolve && !files.has(resolved))
            resolved =
                [".js", ".cjs", ".json", "/index.js", "/index.cjs"]
                    .map((suffix) => resolved + suffix)
                    .find((name) => files.has(name)) ?? resolved;
        if (files.has(resolved)) {
            if (resolved !== sourceFile) referencedFiles.add(resolved);
        } else if (
            required &&
            (sourceFile === undefined || candidate(sourceFile) || candidate(resolved))
        )
            add(
                at,
                "commands.referenced-program-missing",
                `referenced program ${JSON.stringify(resolved)} does not exist`,
            );
    }
    function npmReference(name, owner, at, pattern = false) {
        const matches =
            pattern ?
                Object.keys(scripts).filter((item) => minimatch(item, name, { nonegate: true }))
            :   [name];
        if (pattern && !matches.length) {
            add(
                at,
                "commands.script-pattern-unmatched",
                `npm script pattern ${JSON.stringify(name)} matches no npm script`,
            );
            return;
        }
        for (const target of matches) {
            if (!Object.hasOwn(scripts, target)) {
                add(
                    at,
                    "commands.referenced-script-missing",
                    `referenced npm script ${JSON.stringify(target)} does not exist`,
                );
                continue;
            }
            if (owner !== undefined) edges.get(owner).add(target);
            else externalScripts.add(target);
        }
    }
    function inspectWords(words, context) {
        const { owner, at, sourceFile } = context;
        let cwd = context.cwd;
        words = [...words];
        while (
            context.shellSyntax !== false &&
            words.length &&
            (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0].value) ||
                [
                    "then",
                    "else",
                    "do",
                    "while",
                    "until",
                    "if",
                    "elif",
                    "!",
                    "command",
                    "exec",
                    "env",
                ].includes(words[0].value))
        )
            words.shift();
        if (!words.length) return cwd;
        const first = words.shift();
        const name = path.basename(first.value);
        const unresolved = (what) => {
            if (context.reportUnknown === false) return;
            if (owner !== undefined && documentedScripts.has(owner)) return;
            addUnlessExcepted(
                at,
                owner === undefined ? "commands.program-unresolved" : "commands.script-unresolved",
                owner ?? sourceFile,
                `cannot resolve ${what}; ${owner === undefined ? "add an exception" : "document the script or add an exception"}`,
            );
        };
        if (first.condition) {
            if (!first.condition.closed) unresolved("shell condition boundary");
            else if (first.condition.substitution) unresolved("shell condition substitution");
            return cwd;
        }
        if (first.dynamic) {
            unresolved("executable target");
            return cwd;
        }
        if (context.shellSyntax === false && ["cd", ".", "source"].includes(name)) return cwd;
        if (name === "cd") {
            if (cwd && words[0] && !words[0].dynamic) return path.resolve(cwd, words[0].value);
            unresolved("working directory");
            return undefined;
        }
        if (!cwd) {
            if (
                [
                    "npm",
                    "node",
                    "python",
                    "python3",
                    "sh",
                    "bash",
                    "run-s",
                    "run-p",
                    "npm-run-all",
                ].includes(name)
            )
                unresolved("command working directory");
            return cwd;
        }
        if (name === "npm") {
            let prefix = cwd;
            let explicitPrefix = false;
            const beforeArguments = words.findIndex((word) => word.value === "--");
            const limit = beforeArguments < 0 ? words.length : beforeArguments;
            for (let index = 0; index < limit; index++) {
                const flag = words[index];
                if (
                    ["--workspace", "-w"].includes(flag.value) ||
                    flag.value.startsWith("--workspace=")
                )
                    return cwd;
                if (flag.value === "--prefix" || flag.value === "-C") {
                    explicitPrefix = true;
                    const value = words[index + 1];
                    if (!value || value.dynamic) {
                        unresolved("npm prefix");
                        return cwd;
                    }
                    prefix = path.resolve(cwd, value.value);
                    words.splice(index, 2);
                    index--;
                } else if (flag.value.startsWith("--prefix=")) {
                    explicitPrefix = true;
                    if (flag.dynamic) {
                        unresolved("npm prefix");
                        return cwd;
                    }
                    prefix = path.resolve(cwd, flag.value.slice(9));
                    words.splice(index, 1);
                    index--;
                }
                if (index + 1 >= words.length || words[index + 1]?.value === "--") break;
            }
            while (words[0]?.value.startsWith("-")) {
                const flag = words.shift();
                if (["--prefix", "-C"].includes(flag.value)) {
                    explicitPrefix = true;
                    const value = words.shift();
                    if (!value || value.dynamic) {
                        unresolved("npm prefix");
                        return cwd;
                    }
                    prefix = path.resolve(cwd, value.value);
                } else if (flag.value.startsWith("--prefix=")) {
                    explicitPrefix = true;
                    if (flag.dynamic) {
                        unresolved("npm prefix");
                        return cwd;
                    }
                    prefix = path.resolve(cwd, flag.value.slice(9));
                } else if (
                    ["--workspace", "-w"].includes(flag.value) ||
                    flag.value.startsWith("--workspace=")
                )
                    return cwd;
            }
            if (!explicitPrefix) {
                while (prefix !== root) {
                    const relative = slash(path.relative(root, prefix));
                    if (
                        relative === ".." ||
                        relative.startsWith("../") ||
                        path.isAbsolute(relative)
                    )
                        break;
                    if (files.has(slash(path.relative(root, path.join(prefix, "package.json")))))
                        break;
                    const parent = path.dirname(prefix);
                    if (parent === prefix) break;
                    prefix = parent;
                }
            }
            if (prefix !== root) return cwd;
            let action = words.shift();
            if (!action) return cwd;
            if (action.dynamic) {
                unresolved("npm action");
                return cwd;
            }
            if (["run", "run-script"].includes(action.value)) {
                while (words[0]?.value.startsWith("-") && words[0]?.value !== "--") words.shift();
                action = words.shift();
            } else if (!["test", "t", "start", "stop", "restart"].includes(action.value))
                return cwd;
            if (!action) return cwd;
            if (action.dynamic) unresolved("npm script target");
            else npmReference(action.value === "t" ? "test" : action.value, owner, at);
            return cwd;
        }
        if (["run-s", "run-p", "npm-run-all"].includes(name)) {
            for (let i = 0; i < words.length; i++) {
                const word = words[i];
                if (word.value === "--") break;
                if (["--max-parallel", "--npm-path"].includes(word.value)) {
                    i++;
                    continue;
                }
                if (word.value.startsWith("-")) continue;
                if (word.dynamic || /\{[0-9@*]/.test(word.value)) unresolved("npm-run-all target");
                else npmReference(word.value.split(/\s/)[0], owner, at, true);
            }
            return cwd;
        }
        if (
            [
                "node",
                "nodejs",
                "python",
                "python3",
                "sh",
                "bash",
                "dash",
                "zsh",
                ".",
                "source",
            ].includes(name)
        ) {
            const args = [...words];
            while (args[0]?.value.startsWith("-")) {
                const flag = args.shift().value;
                if (flag === "-c" && ["sh", "bash", "dash", "zsh"].includes(name)) {
                    const body = args.shift();
                    if (!body || body.dynamic) unresolved("shell command text");
                    else shell(body.value, { ...context, cwd });
                    return cwd;
                }
                if (
                    ["-e", "--eval", "-p", "--print", "-c", "-m"].includes(flag) ||
                    /^(?:--eval|--print)=/.test(flag)
                )
                    return cwd;
                if (
                    ["--require", "-r", "--import", "--loader", "--experimental-loader"].includes(
                        flag,
                    )
                ) {
                    const preload = args.shift();
                    if (preload?.value.startsWith("."))
                        fileReference(preload.value, cwd, at, sourceFile);
                }
            }
            const target = args[0];
            if (target?.dynamic) unresolved(`${name} program target`);
            else if (target && target.value !== "-")
                fileReference(target.value, cwd, at, sourceFile);
            return cwd;
        }
        if (first.dynamic && (first.value.startsWith(".") || first.value.startsWith("$")))
            unresolved("executable target");
        else if (/^\.?\.?\//.test(first.value)) fileReference(first.value, cwd, at, sourceFile);
        return cwd;
    }
    function shell(source, context) {
        let cwd = context.cwd;
        for (const words of shellCommands(source))
            cwd = inspectWords(words, { ...context, cwd, shellSyntax: true });
    }
    for (const [name, source] of Object.entries(scripts)) {
        if (typeof source !== "string") {
            add(
                scriptAt(name),
                "commands.script-not-string",
                `npm script ${JSON.stringify(name)} must be a string`,
            );
            continue;
        }
        shell(source, { owner: name, at: scriptAt(name), cwd: root });
        if (
            lifecycleNames.has(name) ||
            ((name.startsWith("pre") || name.startsWith("post")) &&
                Object.hasOwn(scripts, name.slice(name.startsWith("pre") ? 3 : 4)))
        )
            externalScripts.add(name);
    }
    for (const directory of contribs) {
        const children = [...files.keys()].filter((file) => file.startsWith(`${directory}/`));
        if (
            children.length &&
            !children.some(
                (file) =>
                    path.posix.dirname(file) === directory &&
                    /^readme(?:\.(?:md|txt|rst))?$/i.test(path.posix.basename(file)),
            )
        )
            add(
                { file: path.join(root, directory) },
                "commands.contrib-readme-missing",
                "populated contrib directory needs a README",
            );
    }
    const entries = new Map();
    for (const [file, absolute] of files) {
        if (inContrib(file) || isTest(file)) continue;
        if (isWorkflow(file)) {
            let document, data;
            try {
                document = YAML.parseDocument(read(file));
                if (document.errors.length) continue;
                data = document.toJS();
            } catch {
                continue;
            }
            for (const [jobName, job] of Object.entries(data?.jobs ?? {})) {
                if (!mapping(job)) continue;
                if (job.steps !== undefined && !Array.isArray(job.steps)) continue;
                for (const [index, step] of (job.steps ?? []).entries()) {
                    if (!mapping(step) || typeof step.run !== "string") continue;
                    const run = document.getIn(["jobs", jobName, "steps", index, "run"], true);
                    const at = position(absolute, read(file), run?.range?.[0]);
                    const directory =
                        step["working-directory"] ??
                        job.defaults?.run?.["working-directory"] ??
                        data.defaults?.run?.["working-directory"] ??
                        ".";
                    const interpreter =
                        step.shell ??
                        job.defaults?.run?.shell ??
                        data.defaults?.run?.shell ??
                        "bash";
                    if (
                        typeof interpreter !== "string" ||
                        !/^(?:bash|sh|dash|zsh)(?:\s|$)/.test(interpreter)
                    )
                        continue;
                    if (typeof directory !== "string" || directory.includes("${{")) continue;
                    shell(step.run, {
                        at,
                        sourceFile: file,
                        cwd: path.resolve(root, directory),
                        reportUnknown: false,
                    });
                }
            }
            continue;
        }
        let ext = path.extname(file);
        const supported = isReferenceSource(file);
        if (!supported && !candidate(file)) continue;
        if (
            !supported &&
            ext &&
            !unknownExtensions.has(ext) &&
            !(fs.statSync(absolute).mode & 0o111)
        )
            continue;
        const source = read(file);
        const at = (offset) => position(absolute, source, offset);
        const shebang = source.startsWith("#!");
        if (!ext && shebang) {
            if (/^#![^\n]*\bnode\b/.test(source)) ext = ".mjs";
            else if (/^#![^\n]*\bpython(?:3)?\b/.test(source)) ext = ".py";
        }
        if (jsExtensions.has(ext)) {
            let ast;
            try {
                ast = parse(source, {
                    ecmaVersion: "latest",
                    sourceType: ext === ".cjs" ? "script" : "module",
                    allowHashBang: true,
                });
            } catch (error) {
                if (candidate(file))
                    addUnlessExcepted(
                        at(error.pos),
                        "commands.program-unparseable",
                        file,
                        `cannot inspect JavaScript: ${error.message}; add an exception for unsupported syntax`,
                    );
                continue;
            }
            const entry = shebang ? 0 : jsEntry(ast);
            if (candidate(file) && entry !== undefined) entries.set(file, at(entry));
            const reportUnknown = candidate(file) && entry !== undefined;
            const children = new Map();
            walk(ast, (node) => {
                if (
                    node.type === "ImportDeclaration" &&
                    ["child_process", "node:child_process"].includes(node.source.value)
                )
                    for (const specifier of node.specifiers)
                        children.set(
                            specifier.local.name,
                            specifier.type === "ImportSpecifier" ? specifier.imported.name : "*",
                        );
                if (
                    node.type === "VariableDeclarator" &&
                    node.init?.type === "CallExpression" &&
                    node.init.callee.name === "require" &&
                    ["child_process", "node:child_process"].includes(node.init.arguments[0]?.value)
                ) {
                    if (node.id.type === "Identifier") children.set(node.id.name, "*");
                    else if (node.id.type === "ObjectPattern")
                        for (const prop of node.id.properties)
                            children.set(prop.value.name, prop.key.name);
                }
            });
            walkScoped(ast, (node, shadowed) => {
                let imported;
                if (
                    [
                        "ImportDeclaration",
                        "ExportNamedDeclaration",
                        "ExportAllDeclaration",
                    ].includes(node.type)
                )
                    imported = node.source;
                else if (node.type === "ImportExpression") imported = node.source;
                else if (
                    node.type === "CallExpression" &&
                    node.callee.name === "require" &&
                    !shadowed.has("require")
                )
                    imported = node.arguments[0];
                if (imported) {
                    const target = literal(imported, { root, file: absolute });
                    if (typeof target === "string" && target.startsWith("."))
                        fileReference(
                            target,
                            path.dirname(absolute),
                            at(imported.start),
                            file,
                            candidate(
                                slash(
                                    path.relative(
                                        root,
                                        path.resolve(path.dirname(absolute), target),
                                    ),
                                ),
                            ),
                            node.type === "CallExpression",
                        );
                    else if (target === undefined && reportUnknown)
                        addUnlessExcepted(
                            at(imported.start),
                            "commands.program-unresolved",
                            file,
                            "cannot resolve module reference; add an exception",
                        );
                }
                if (node.type !== "CallExpression") return;
                const callee = node.callee;
                const operation =
                    callee.type === "Identifier" ? children.get(callee.name)
                    : (
                        callee.type === "MemberExpression" &&
                        children.get(callee.object.name) === "*"
                    ) ?
                        callee.property.name
                    :   undefined;
                if (
                    !childFunctions.has(operation) ||
                    shadowed.has(callee.type === "Identifier" ? callee.name : callee.object.name)
                )
                    return;
                const target = literal(node.arguments[0], { root, file: absolute });
                const location = at(node.start);
                if (typeof target !== "string") {
                    if (reportUnknown)
                        addUnlessExcepted(
                            location,
                            "commands.program-unresolved",
                            file,
                            "cannot resolve child-process target; add an exception",
                        );
                    return;
                }
                const unresolved = (what) => {
                    if (reportUnknown)
                        addUnlessExcepted(
                            location,
                            "commands.program-unresolved",
                            file,
                            `cannot resolve child-process ${what}; add an exception`,
                        );
                };
                const shellOperation = ["exec", "execSync"].includes(operation);
                const argument = node.arguments[1];
                const hasArgs = !shellOperation && argument?.type === "ArrayExpression";
                const options = node.arguments[shellOperation || !hasArgs ? 1 : 2];
                let cwd = root;
                let useShell = shellOperation;
                if (
                    options &&
                    !["FunctionExpression", "ArrowFunctionExpression"].includes(options.type) &&
                    !(options.type === "Identifier" && options.name === "undefined") &&
                    !(options.type === "Literal" && options.value === null)
                ) {
                    if (options.type !== "ObjectExpression") {
                        unresolved("options");
                        return;
                    }
                    for (const property of options.properties) {
                        const key =
                            property.type === "Property" ?
                                property.computed ?
                                    literal(property.key, { root, file: absolute })
                                :   (property.key.name ?? property.key.value)
                            :   undefined;
                        if (typeof key !== "string") {
                            unresolved("options");
                            return;
                        }
                        if (key === "shell" && !shellOperation && operation !== "fork") {
                            const value = literal(property.value, { root, file: absolute });
                            if (typeof value === "boolean") useShell = value;
                            else if (
                                typeof value === "string" &&
                                ["sh", "bash", "dash", "zsh"].includes(path.basename(value))
                            )
                                useShell = true;
                            else {
                                unresolved("shell option");
                                return;
                            }
                        }
                        if (key !== "cwd") continue;
                        const value = literal(property.value, { root, file: absolute });
                        if (value === null) cwd = root;
                        else if (typeof value === "string") cwd = path.resolve(root, value);
                        else {
                            unresolved("working directory");
                            return;
                        }
                    }
                }
                const context = {
                    at: location,
                    sourceFile: file,
                    cwd,
                    reportUnknown,
                    shellSyntax: false,
                };
                if (shellOperation) {
                    shell(target, context);
                    return;
                }
                if (operation === "fork") {
                    fileReference(target, cwd, location, file);
                    return;
                }
                const args =
                    hasArgs ?
                        argument.elements.map((item) => {
                            const value = literal(item, { root, file: absolute });
                            return {
                                value: typeof value === "string" ? value : "",
                                dynamic: typeof value !== "string",
                            };
                        })
                    :   [];
                if (useShell) {
                    if (args.some((argument) => argument.dynamic)) {
                        unresolved("shell arguments");
                        return;
                    }
                    shell([target, ...args.map((argument) => argument.value)].join(" "), context);
                    return;
                }
                inspectWords([{ value: target, dynamic: false }, ...args], context);
            });
        } else if (ext === ".py") {
            const lines = pythonLines(source);
            const entry =
                shebang ? 0 : (
                    lines.find(({ text }) =>
                        /^(?:if\s+__name__\s*==\s*["']__main__["']\s*:|[A-Za-z_]\w*(?:\.\w+)*\s*\()/.test(
                            text,
                        ),
                    )?.offset
                );
            const reportUnknown = candidate(file) && entry !== undefined;
            for (const line of lines) {
                const code = line.text;
                const imported = /^\s*(?:from\s+([.\w]+)\s+import\s|import\s+([.\w]+))/.exec(code);
                if (imported) {
                    const target = (imported[1] ?? imported[2])
                        .replace(/^\./, "")
                        .replaceAll(".", "/");
                    fileReference(
                        `${target}.py`,
                        path.dirname(absolute),
                        at(line.offset),
                        file,
                        false,
                    );
                }
                const call =
                    /^\s*(?:\w+\s*=\s*)?(subprocess\.(?:run|call|check_call|check_output|Popen)|os\.system)\s*\(\s*(.*)/.exec(
                        code,
                    );
                if (!call) continue;
                const unresolved = (what) => {
                    if (reportUnknown)
                        addUnlessExcepted(
                            at(line.offset),
                            "commands.program-unresolved",
                            file,
                            `cannot resolve Python process ${what}; add an exception`,
                        );
                };
                const parts = pythonArguments(call[2], ")");
                if (!parts) {
                    unresolved("arguments");
                    continue;
                }
                const positional = [],
                    keywords = new Map();
                let unknownOptions = false;
                for (const part of parts) {
                    const keyword = /^([A-Za-z_]\w*)\s*=(?!=)([\s\S]*)$/.exec(part);
                    if (part.startsWith("**")) unknownOptions = true;
                    else if (keyword) {
                        if (keywords.has(keyword[1])) unknownOptions = true;
                        keywords.set(keyword[1], keyword[2].trim());
                    } else positional.push(part);
                }
                const isSystem = call[1] === "os.system";
                if (
                    unknownOptions ||
                    positional.length > 1 ||
                    keywords.has("executable") ||
                    (positional.length && keywords.has("args")) ||
                    (isSystem && keywords.size)
                ) {
                    unresolved("options");
                    continue;
                }
                let cwd = root;
                if (keywords.has("cwd")) {
                    const directory = pythonLiteral(keywords.get("cwd"));
                    if (directory !== null && typeof directory !== "string") {
                        unresolved("working directory");
                        continue;
                    }
                    if (typeof directory === "string") cwd = path.resolve(root, directory);
                }
                let useShell = isSystem;
                if (keywords.has("shell")) {
                    const value = pythonLiteral(keywords.get("shell"));
                    if (value !== null && typeof value !== "boolean") {
                        unresolved("shell option");
                        continue;
                    }
                    useShell = value === true;
                }
                const value = pythonLiteral(positional[0] ?? keywords.get("args"));
                const context = {
                    at: at(line.offset),
                    sourceFile: file,
                    cwd,
                    reportUnknown,
                    shellSyntax: false,
                };
                if (useShell) {
                    const command = Array.isArray(value) && !isSystem ? value[0] : value;
                    if (typeof command !== "string") {
                        unresolved("target");
                        continue;
                    }
                    shell(command, context);
                } else {
                    const args =
                        Array.isArray(value) ? value
                        : typeof value === "string" ? [value]
                        : undefined;
                    if (!args?.length) {
                        unresolved("target");
                        continue;
                    }
                    inspectWords(
                        args.map((argument) => ({
                            value: typeof argument === "string" ? argument : "",
                            dynamic: typeof argument !== "string",
                        })),
                        context,
                    );
                }
            }
            if (candidate(file) && entry !== undefined) entries.set(file, at(entry));
        } else if (
            shellExtensions.has(ext) ||
            isHook(file) ||
            (shebang && /^#![^\n]*\b(?:sh|bash|dash|zsh)\b/.test(source))
        ) {
            const commands = shellCommands(source);
            const entry = shebang ? 0 : shellEntry(source);
            if (candidate(file) && entry !== undefined) entries.set(file, at(entry));
            let cwd = root;
            for (const words of commands)
                cwd = inspectWords(words, {
                    at: at(words[0].offset),
                    sourceFile: file,
                    cwd,
                    reportUnknown: candidate(file) && entry !== undefined,
                });
        } else if (
            candidate(file) &&
            (unknownExtensions.has(ext) || shebang || fs.statSync(absolute).mode & 0o111)
        )
            addUnlessExcepted(
                at(shebang ? 0 : undefined),
                "commands.program-unclassified",
                file,
                "cannot classify program language; add an exception",
            );
    }
    const incoming = new Map(Object.keys(scripts).map((name) => [name, new Set()]));
    for (const [owner, targets] of edges)
        for (const target of targets) incoming.get(target).add(owner);
    const roots = new Set([...documentedScripts, ...externalScripts]);
    for (const name of Object.keys(scripts))
        if (!incoming.get(name).size || edges.get(name).size > 1) roots.add(name);
    const reachable = new Set();
    function reach(name) {
        if (reachable.has(name)) return;
        reachable.add(name);
        for (const target of edges.get(name) ?? []) reach(target);
    }
    for (const name of roots) reach(name);
    const declarable = (name) =>
        typeof scripts[name] === "string" &&
        !documentedScripts.has(name) &&
        !externalScripts.has(name);
    const covered = (name) =>
        incoming.get(name).size > 0 && edges.get(name).size <= 1 && reachable.has(name);
    // A script an exception declares is a root, and what it runs is reached
    // from it, so one exception can cover the scripts that another reaches.
    const excepted = new Set();
    for (let grown = true; grown;) {
        grown = false;
        for (const name of Object.keys(scripts)) {
            if (!declarable(name) || excepted.has(name) || covered(name)) continue;
            if (!exceptions.matches({ rule: "commands.script-undeclared", address: name }))
                continue;
            excepted.add(name);
            reach(name);
            grown = true;
        }
    }
    for (const name of Object.keys(scripts)) {
        if (!declarable(name)) continue;
        if (excepted.has(name)) {
            exceptions.suppress({ rule: "commands.script-undeclared", address: name });
            continue;
        }
        if (covered(name)) continue;
        add(
            scriptAt(name),
            "commands.script-undeclared",
            `npm script ${JSON.stringify(name)} needs a command declaration or an exception`,
        );
    }
    for (const [file, at] of entries)
        if (!referencedFiles.has(file))
            addUnlessExcepted(
                at,
                "commands.program-unreferenced",
                file,
                "runnable program has no npm, workflow, hook, source, or command declaration reference",
            );
    exceptions.finish();
    return findings.sort(
        (a, b) =>
            Buffer.compare(Buffer.from(a.file), Buffer.from(b.file)) ||
            (a.line ?? 0) - (b.line ?? 0) ||
            (a.column ?? 0) - (b.column ?? 0) ||
            Buffer.compare(Buffer.from(a.message), Buffer.from(b.message)),
    );
}

function isWorkflow(file) {
    return /^\.(?:github|gitea)\/workflows\/[^/]+\.ya?ml$/.test(file);
}
function isHook(file) {
    return /^(?:\.githooks|\.husky|githooks)\/(?!.*(?:README|\.md$))[^/]+$/.test(file);
}
function isReferenceSource(file) {
    return (
        jsExtensions.has(path.extname(file)) ||
        shellExtensions.has(path.extname(file)) ||
        path.extname(file) === ".py" ||
        isWorkflow(file) ||
        isHook(file)
    );
}

/** Split one complete Python argument list without interpreting expressions. */
function pythonArguments(source, close) {
    const parts = [];
    const stack = [];
    let quote,
        start = 0;
    for (let index = 0; index < source.length; index++) {
        const char = source[index];
        if (quote) {
            if (char === "\\") index++;
            else if (char === quote) quote = undefined;
            continue;
        }
        if (char === "'" || char === '"') {
            quote = char;
            continue;
        }
        if ("([{".includes(char)) {
            stack.push(char);
            continue;
        }
        if (")]}".includes(char)) {
            if (!stack.length) {
                if (char !== close) return undefined;
                const last = source.slice(start, index).trim();
                if (last) parts.push(last);
                return parts;
            }
            const expected = { ")": "(", "]": "[", "}": "{" }[char];
            if (stack.pop() !== expected) return undefined;
        } else if (char === "," && !stack.length) {
            parts.push(source.slice(start, index).trim());
            start = index + 1;
        }
    }
    return undefined;
}

/** Only Python strings, lists, booleans and None have static process semantics. */
function pythonLiteral(source) {
    if (typeof source !== "string") return undefined;
    source = source.trim();
    if (source === "True") return true;
    if (source === "False") return false;
    if (source === "None") return null;
    if (source.startsWith("[") && source.endsWith("]"))
        return pythonArguments(source.slice(1), "]")?.map(pythonLiteral);
    const match = /^(['"])((?:\\[\s\S]|(?!\1)[\s\S])*)\1$/.exec(source);
    if (!match) return undefined;
    const escapes = {
        n: "\n",
        r: "\r",
        t: "\t",
        b: "\b",
        f: "\f",
        v: "\v",
        "\\": "\\",
        "'": "'",
        '"': '"',
    };
    let valid = true;
    const value = match[2].replace(/\\([\s\S])/g, (_, char) => {
        if (!Object.hasOwn(escapes, char)) {
            valid = false;
            return "";
        }
        return escapes[char];
    });
    return valid ? value : undefined;
}

/** Ignore Python comments and triple-quoted prose while preserving line offsets. */
function pythonLines(source) {
    const lines = [];
    let offset = 0,
        triple;
    for (const text of source.split("\n")) {
        let code = "",
            quote;
        for (let index = 0; index < text.length; index++) {
            if (triple) {
                if (text.slice(index, index + 3) === triple) {
                    triple = undefined;
                    index += 2;
                }
                continue;
            }
            if (quote) {
                code += text[index];
                if (text[index] === "\\") code += text[++index] ?? "";
                else if (text[index] === quote) quote = undefined;
                continue;
            }
            if (text[index] === "#") break;
            if (["'''", '\"\"\"'].includes(text.slice(index, index + 3))) {
                triple = text.slice(index, index + 3);
                index += 2;
                continue;
            }
            if (["'", '"'].includes(text[index])) quote = text[index];
            code += text[index];
        }
        lines.push({ text: code, offset });
        offset += text.length + 1;
    }
    return lines;
}
