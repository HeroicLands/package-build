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

import YAML from "yaml";
import { positionOfYamlPath } from "./diagnostics.mjs";
import { docHeadingAnchors } from "./docs-checks.mjs";

/** A nonempty, single-line authored value. */
const named = (value) =>
    typeof value === "string" && Boolean(value.trim()) && !/[\r\n]/.test(value);

/** A portable path contained by the repository. */
export function documentationPath(value) {
    return (
        named(value) &&
        !/^[\/]|^[A-Za-z]:|\\|\0/.test(value) &&
        value.split("/").every((part) => part && part !== "." && part !== "..")
    );
}

/**
 * Validate the closed documentation frontmatter shapes without reading files.
 * @param {object} front - The page's parsed frontmatter.
 * @returns {Array<{rule: string, path: (string|number)[], message: string, key: boolean}>} Authored paths, rules, errors and whether each finding addresses a key.
 */
export function documentationMetadataProblems(front) {
    const problems = [];
    const add = (rule, path, message, key = false) => problems.push({ rule, path, message, key });
    const mapping = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
    if (front.texinfo !== undefined) {
        const value = front.texinfo;
        if (!mapping(value))
            add("frontmatter.texinfo-mapping", ["texinfo"], "texinfo must be a mapping");
        else {
            for (const key of Object.keys(value))
                if (!["parent", "before", "after"].includes(key))
                    add(
                        "frontmatter.texinfo-unknown-key",
                        ["texinfo", key],
                        `unknown texinfo key ${JSON.stringify(key)}`,
                        true,
                    );
            if (!("parent" in value) || (value.parent !== null && !named(value.parent)))
                add(
                    "frontmatter.texinfo-parent",
                    ["texinfo", "parent"],
                    "texinfo.parent must name a page Address or be null",
                );
            for (const key of ["before", "after"])
                if (
                    value[key] !== undefined &&
                    (!Array.isArray(value[key]) || value[key].some((item) => !named(item)))
                )
                    add(
                        key === "before" ?
                            "frontmatter.texinfo-before"
                        :   "frontmatter.texinfo-after",
                        ["texinfo", key],
                        `texinfo.${key} must be a list of page Addresses`,
                    );
        }
    }
    if (front.commands === undefined) return problems;
    if (!Array.isArray(front.commands)) {
        add("frontmatter.commands-list", ["commands"], "commands must be a list");
        return problems;
    }
    for (const [index, record] of front.commands.entries()) {
        const at = ["commands", index];
        if (!mapping(record)) {
            add("frontmatter.command-mapping", at, "a command must be a mapping");
            continue;
        }
        for (const key of Object.keys(record))
            if (!["name", "script", "file", "anchor"].includes(key))
                add(
                    "frontmatter.command-unknown-key",
                    [...at, key],
                    `unknown command key ${JSON.stringify(key)}`,
                    true,
                );
        if (!named(record.name))
            add(
                "frontmatter.command-name",
                [...at, "name"],
                "command.name must be a nonempty single-line invocation",
            );
        if ((record.script !== undefined) === (record.file !== undefined))
            add(
                "frontmatter.command-source",
                at,
                "a command must declare exactly one of script or file",
            );
        if (record.script !== undefined && !named(record.script))
            add(
                "frontmatter.command-script",
                [...at, "script"],
                "command.script must name an npm script",
            );
        if (record.file !== undefined && !documentationPath(record.file))
            add(
                "frontmatter.command-file",
                [...at, "file"],
                "command.file must be a repository-relative path without dot segments",
            );
        if (record.anchor !== undefined && !named(record.anchor))
            add(
                "frontmatter.command-anchor",
                [...at, "anchor"],
                "command.anchor must name a heading anchor on this page",
            );
    }
    return problems;
}

/**
 * Read command declarations and their source positions from a Markdown page.
 * The caller supplies the package's scripts and repository-relative file lookup.
 * @param {object} options
 * @param {string} options.source - Complete Markdown source.
 * @param {string} options.file - The page path used in diagnostics.
 * @param {{scripts?: Record<string, string>}} options.packageJson
 * @param {(file: string) => boolean} options.exists - Whether the program path resolves to a regular file.
 * @returns {{commands: Array<{name: string, script?: string, file?: string, anchor?: string,
 *   source: {file: string, line?: number, column?: number}}>, findings: object[]}}
 */
export function readDocumentationCommands({ source, file, packageJson, exists }) {
    const match = /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
    if (!match) return { commands: [], findings: [] };
    const yaml = match[1];
    const position = (keys, { key = false } = {}) => {
        for (let length = keys.length; length > 0; length--) {
            const at = positionOfYamlPath(yaml, keys.slice(0, length), { key });
            if (at.line !== undefined) return { file, line: at.line + 1, column: at.column };
        }
        return { file };
    };
    let front;
    try {
        front = YAML.parse(yaml);
    } catch (error) {
        const at = error.linePos?.[0];
        return {
            commands: [],
            findings: [
                {
                    file,
                    ...(at ? { line: at.line + 1, column: at.col } : {}),
                    severity: "error",
                    rule: "frontmatter.documentation-yaml-syntax",
                    message: `front matter is not YAML: ${error.message}`,
                },
            ],
        };
    }
    if (!front || typeof front !== "object" || Array.isArray(front))
        return { commands: [], findings: [] };
    const findings = documentationMetadataProblems(front).map(({ path, message, key, rule }) => ({
        ...position(path, { key }),
        severity: "error",
        rule,
        message,
    }));
    if (findings.length) return { commands: [], findings };
    const anchors = new Set(
        front.commands?.length ? docHeadingAnchors(source).map(({ anchor }) => anchor) : [],
    );
    const commands = [];
    for (const [index, record] of (front.commands ?? []).entries()) {
        const add = (key, rule, message) =>
            findings.push({
                ...position(["commands", index, key]),
                severity: "error",
                rule,
                message,
            });
        const before = findings.length;
        if (record.script !== undefined && !Object.hasOwn(packageJson.scripts ?? {}, record.script))
            add(
                "script",
                "frontmatter.command-script-missing",
                `npm script ${JSON.stringify(record.script)} does not exist in package.json`,
            );
        if (record.file !== undefined && !exists(record.file))
            add(
                "file",
                "frontmatter.command-file-missing",
                `command program ${JSON.stringify(record.file)} does not name an existing regular file`,
            );
        if (record.anchor !== undefined && !anchors.has(record.anchor))
            add(
                "anchor",
                "frontmatter.command-anchor-missing",
                `command anchor ${JSON.stringify(record.anchor)} does not name a heading on this page`,
            );
        if (findings.length === before)
            commands.push({ ...record, source: position(["commands", index, "name"]) });
    }
    return { commands, findings };
}
