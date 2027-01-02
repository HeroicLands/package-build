/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { scanFigures } from "./content-figures.mjs";
import { scanSpans } from "./content-spans.mjs";
import { parseExtensionAttributes } from "./extension-attributes.mjs";
import { splitFrontmatter } from "./diagnostics.mjs";
import { matchAllOutsideCode } from "./code-fences.mjs";
import { EXPRESSION } from "./markdown-expressions.mjs";

/** Rewrite only keys located by the caption, span and expression parsers. */
export function migrateAttributeSource(raw) {
    const body = splitFrontmatter(raw)?.body ?? raw;
    const base = raw.length - body.length;
    const edits = [],
        findings = [];
    const locate = (offset) => {
        const prefix = raw.slice(0, offset);
        return {
            line: prefix.split("\n").length,
            column: [...prefix.slice(prefix.lastIndexOf("\n") + 1)].length + 1,
        };
    };
    const rename = (offset, from, to, conflict) => {
        if (conflict) {
            findings.push({
                ...locate(base + offset),
                severity: "warning",
                rule: "migrate.attribute-conflict",
                message: `Both ${from}= and ${to}= are present; choose one value before rewriting`,
            });
        } else if (body.slice(offset, offset + from.length) === from) {
            edits.push({ start: base + offset, end: base + offset + from.length, from, to });
        }
    };
    const attributes = (text, start, from, to) => {
        const parsed = parseExtensionAttributes(text, { positions: true });
        if (parsed.problems.length || !parsed.positions[from]) return;
        rename(
            start + parsed.positions[from].key.start,
            from,
            to,
            Object.hasOwn(parsed.values, to),
        );
    };
    const lines = body.split("\n");
    const starts = [];
    let offset = 0;
    for (const line of lines) {
        starts.push(offset);
        offset += line.length + 1;
    }
    for (const caption of scanFigures(body).figures) {
        const line = lines[caption.line - 1];
        const match = /\s+\{(.*)\}\s*$/.exec(line);
        if (match)
            attributes(
                match[1],
                starts[caption.line - 1] + match.index + match[0].indexOf("{") + 1,
                "type",
                "kind",
            );
    }
    for (const span of scanSpans(body).spans) {
        const classes = (span.attrs.find(([key]) => key === "class")?.[1] ?? "").split(/\s+/);
        const text = body.slice(span.contentEnd + 2, span.end - 1);
        if (classes.includes("glyph")) attributes(text, span.contentEnd + 2, "size", "display");
        if (classes.includes("name")) attributes(text, span.contentEnd + 2, "ref", "addr");
    }
    for (const match of matchAllOutsideCode(body, new RegExp(EXPRESSION.source, "g"))) {
        let ast;
        try {
            ast = Handlebars.parse(match[0]);
        } catch {
            continue;
        }
        const node = ast.body[0];
        if (node?.type !== "MustacheStatement" || node.path?.original !== "ref") continue;
        const pairs = node.hash?.pairs ?? [];
        const pair = pairs.find((entry) => entry.key === "form");
        if (pair)
            rename(
                match.index + pair.loc.start.column,
                "form",
                "show",
                pairs.some((entry) => entry.key === "show"),
            );
    }
    let markdown = raw;
    for (const edit of edits.sort((a, b) => b.start - a.start))
        markdown = markdown.slice(0, edit.start) + edit.to + markdown.slice(edit.end);
    return { markdown, edits, findings };
}

/** Rewrite Markdown files, or report changes without writing when check is true. */
export function migrateAttributeFiles(paths, { check = false } = {}) {
    const files = new Set();
    const visit = (file) => {
        const stat = fs.lstatSync(file);
        if (stat.isSymbolicLink()) return;
        if (stat.isDirectory()) {
            for (const name of fs.readdirSync(file).sort()) visit(path.join(file, name));
        } else if (/\.md$/i.test(file)) files.add(path.resolve(file));
    };
    paths.forEach(visit);
    const changed = [],
        findings = [];
    for (const file of files) {
        const source = fs.readFileSync(file, "utf8");
        const result = migrateAttributeSource(source);
        findings.push(...result.findings.map((finding) => ({ file, ...finding })));
        if (result.edits.length) {
            changed.push(file);
            if (!check) fs.writeFileSync(file, result.markdown);
        }
    }
    return { files: files.size, changed, findings };
}
