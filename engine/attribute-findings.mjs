/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import Handlebars from "handlebars";
import { EXPRESSION } from "./markdown-expressions.mjs";
import { unknownAttributes } from "./attribute-schema.mjs";
import { parseExtensionAttributes } from "./extension-attributes.mjs";
import { blockTokens } from "./markdown-blocks.mjs";
import { scanHeadingAttributes } from "./heading-attributes.mjs";
import { scanFigures } from "./content-figures.mjs";
import { scanAlerts } from "./content-alerts.mjs";
import { matchAllOutsideCode } from "./code-fences.mjs";
import { parseWikilink, WIKILINK } from "./wikilink-syntax.mjs";

/** Locate unknown attributes in authored constructs without changing their rendering. */
export function attributeFindings(source, spans, alerts) {
    const lines = source.split("\n");
    const findings = [];
    const lineStarts = [0];
    for (const match of source.matchAll(/\n/g)) lineStarts.push(match.index + 1);
    const locate = (offset) => {
        let low = 0,
            high = lineStarts.length;
        while (low + 1 < high) {
            const mid = (low + high) >>> 1;
            if (lineStarts[mid] <= offset) low = mid;
            else high = mid;
        }
        return { line: low + 1, column: [...source.slice(lineStarts[low], offset)].length + 1 };
    };
    const deprecated = (from, to, line, column) =>
        findings.push({
            line,
            column,
            severity: "warning",
            rule: "content.attribute-deprecated",
            message: `${from}= is deprecated here; write ${to}=`,
        });
    const add = (values, construct, classes, line, columnOf) => {
        for (const problem of unknownAttributes(values, construct, classes))
            findings.push({
                line,
                column: columnOf(problem.key),
                severity: "warning",
                rule: "content.attribute-unknown",
                message: problem.message,
            });
    };
    const column = (line, key) => {
        const text = lines[line - 1];
        const suffix = /\{([^\n]*)\}\s*$/.exec(text);
        const position =
            suffix &&
            parseExtensionAttributes(suffix[1], { positions: true }).positions[key]?.key.start;
        if (suffix && typeof position === "number")
            return [...text.slice(0, suffix.index + 1 + position)].length + 1;
        return Math.max(1, text.lastIndexOf(`${key}=`) + 1);
    };
    const literal = new Set();
    for (const token of blockTokens(source))
        if (token.map && ["fence", "code_block", "html_block"].includes(token.type))
            for (let line = token.map[0]; line < token.map[1]; line++) literal.add(line);
    for (const [index, line] of lines.entries()) {
        if (literal.has(index)) continue;
        const match = /^ {0,3}:::([A-Za-z][A-Za-z0-9-]*)?\s+(\{[^\n]*\})\s*$/.exec(line);
        if (!match) continue;
        const parsed = parseExtensionAttributes(match[2].slice(1, -1));
        const classes = [...parsed.classes, ...(match[1] ? [match[1]] : [])];
        // Verse and scroll scanners own their attribute warnings.
        if (classes.some((name) => ["verse", "scroll"].includes(name))) continue;
        add(parsed.values, "fence", classes, index + 1, (key) => column(index + 1, key));
    }
    for (const span of spans.spans) {
        const values = Object.fromEntries(span.attrs);
        const classes = (values.class ?? "").split(/\s+/);
        if (classes.includes("glyph") && Object.hasOwn(values, "size")) {
            const site = span.attributePositions?.size?.key;
            deprecated("size", "display", site?.line ?? span.line, site?.column ?? span.column);
        }
        for (const problem of unknownAttributes(values, "span", classes)) {
            const site = span.attributePositions?.[problem.key]?.key;
            findings.push({
                line: site?.line ?? span.line,
                column: site?.column ?? span.column,
                severity: "warning",
                rule: "content.attribute-unknown",
                message: problem.message,
            });
        }
    }
    for (const match of matchAllOutsideCode(source, new RegExp(WIKILINK.source, "g"))) {
        const parsed = parseWikilink(match[1], match[0]);
        if (!parsed.attributes) continue;
        const { line } = locate(match.index);
        add(parsed.attributes.values, "wikilink", parsed.attributes.classes, line, (key) =>
            column(line, key),
        );
    }
    for (const heading of scanHeadingAttributes(source).headings)
        add(heading.values, "heading", heading.classes, heading.line, (key) =>
            column(heading.line, key),
        );
    for (const figure of scanFigures(source).figures) {
        if (Object.hasOwn(figure.attributes, "type"))
            deprecated("type", "kind", figure.line, column(figure.line, "type"));
        add(figure.attributes, "caption", figure.classes, figure.line, (key) =>
            column(figure.line, key),
        );
    }
    for (const alert of (alerts ?? scanAlerts(source)).blocks)
        add(alert.attributes, "fence", alert.classes, alert.start + 1, (key) =>
            column(alert.start + 1, key),
        );
    for (const match of matchAllOutsideCode(source, new RegExp(EXPRESSION.source, "g"))) {
        let ast;
        try {
            ast = Handlebars.parse(match[0]);
        } catch {
            continue;
        }
        const node = ast.body[0];
        if (node?.type !== "MustacheStatement" || node.path?.original !== "ref") continue;
        const pair = node.hash?.pairs.find((entry) => entry.key === "form");
        if (pair) {
            const site = locate(match.index + pair.loc.start.column);
            deprecated("form", "show", site.line, site.column);
        }
    }
    return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}
