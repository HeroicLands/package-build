/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * General divs and the `:::spoiler` disclosure fence.
 *
 * ```
 * :::secret {#route title="For the GM" .wide}
 * The ford floods in Azlet.
 * :::
 * ```
 *
 * The spoiler fence carries a heading, defaulting to `Spoiler`. General divs carry only authored classes and ordinary attributes.
 * The author supplies spoiler headings through the reserved `title` attribute.
 * Neither construct adds inline styles.
 *
 * Each block stands on its own: a malformed one is a finding at its own line
 * and the blocks around it still render.
 *
 * **An H1, or an anchored heading at any level, is refused inside a block.**
 * Either starts a Foundry journal page, which would tear the block's own
 * page in two and publish the rest with no wrapper around it at all.
 *

 * **One pass reads named blocks and general divs.**
 *
 * **A block's body is left as Markdown, not pre-rendered.** The wrapper is
 * written with a blank line after the opening tag and before the closing one,
 * which is what lets the surrounding renderer — Foundry's single parse of the
 * whole page, or the site renderer's of the whole page — read the body as part of its
 * own document rather than as an isolated fragment. A fragment rendered on its
 * own has no access to the note's footnote definitions, which live at the top
 * level outside every block, so a reference inside one would fall through as
 * literal `[^id]` text if rendered alone; reached by the one parse that also sees the
 * definitions, it resolves exactly as a reference inside a list item or a
 * block quote already does.
 *
 * @module
 */

import crypto from "node:crypto";
import { slugify } from "./content-slug.mjs";
import MarkdownIt from "markdown-it";
import { blockTokens } from "./markdown-blocks.mjs";
import { parseExtensionAttributes, refusedAttributeFindings } from "./extension-attributes.mjs";
import { SECRET, SPOILER, spoilerClass } from "./spoiler-aliases.mjs";
import { scanAlerts } from "./content-alerts.mjs";
import { scanSpans } from "./content-spans.mjs";
import { scanHeadingAttributes } from "./heading-attributes.mjs";
import { scanVerse, renderVerse } from "./content-verse.mjs";
import { renderScroll, scanScrolls } from "./content-scroll.mjs";
import { WITHHELD_CLASS, parseHeadingLine, withheldSections } from "./heading-attributes.mjs";

/**
 * Titles carry emphasis and nothing else. `html: false` escapes any tag an
 * author writes there, because a title is written into an element's first child
 * and a stray `<section>` would close the block early.
 */
const titleParser = new MarkdownIt({ html: false });

/** The blocks an author may open, with the heading each takes by default. */
export const BLOCK_NAMES = Object.freeze({ spoiler: "Spoiler" });

/**
 * Container fences whose bodies are scanned and rendered recursively.
 *
 * A spoiler may hold general divs; a general div may hold another div or a
 * spoiler. A spoiler nested directly within another spoiler is refused.
 *
 * @type {readonly string[]}
 */
export const BLOCK_CONTAINERS = Object.freeze(["spoiler", "div"]);

const names = () => [...Object.keys(BLOCK_NAMES), "div"].join(", ");

/** Text safe inside a double-quoted attribute. */
function escapeAttribute(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/**
 * Find named blocks, leaving code examples alone.
 *
 * A block reaches `blocks` only when it is well formed and closed; everything
 * else is a finding, and the surrounding blocks are unaffected.
 *
 * Both `:::spoiler` and `:::secret` open a block named `spoiler`.
 *
 * @param {string} source - Markdown that may contain named blocks.
 * @returns {{blocks: Array<{name: string, title: string, id: string, classes: string[], attributes: Record<string, string>, start: number, end: number, body: string, role?: string, spoiler?: boolean}>, errors: Array<{line: number, column: number, message: string, rule?: string}>, unsafeSpoilers: Array<{line: number, column: number}>}}
 */
export function scanBlocks(source) {
    const lines = String(source ?? "").split(/\r?\n/),
        blocks = [],
        errors = [],
        warnings = [];
    const stack = [];
    const spoilerNodes = [];
    const withheld = withheldSections(source).sections;
    // A bare fence can belong to a quote through lazy continuation.
    // Parser ranges decide whether it can delimit a container.
    const literalLines = new Set();
    const quotedLines = new Map();
    for (const token of blockTokens(source)) {
        if (
            !token.map ||
            !["blockquote_open", "fence", "code_block", "html_block", "verse_div"].includes(
                token.type,
            )
        )
            continue;
        for (let line = token.map[0]; line < token.map[1]; line++) {
            if (token.type === "blockquote_open") quotedLines.set(line, token.map[0]);
            else literalLines.add(line);
        }
    }
    for (let i = 0; i < lines.length; i++) {
        if (literalLines.has(i)) continue;
        const line = lines[i];
        const quoteStart = quotedLines.get(i);
        if (
            quoteStart !== undefined &&
            !(stack.length && quoteStart > stack.at(-1).start && /^ *:::\s*$/.test(line))
        )
            continue;
        const close = /^ *:::\s*$/.test(line);
        const named = /^ *:::([A-Za-z][A-Za-z0-9-]*)(?:\s+(.*))?$/.exec(line);
        const div = /^ *:::\s+(\{.*)$/.exec(line);
        if (close && stack.length) {
            const block = stack.pop();
            block.closed = true;
            if (block.rejected) continue;
            block.end = i;
            block.body = lines
                .slice(block.start + 1, i)
                .join("\n")
                .trim();
            if (block.role) {
                const body = lines.slice(block.start + 1, i).join("\n");
                for (const alert of scanAlerts(body).blocks.filter((one) => one.depth === 1))
                    errors.push({
                        line: block.start + alert.start + 2,
                        column: 1,
                        rule: "content.player-holds-alert",
                        message: "a player block cannot contain an alert",
                    });
                for (const heading of scanHeadingAttributes(body).headings)
                    if (heading.classes.includes(WITHHELD_CLASS))
                        errors.push({
                            line: block.start + heading.line + 1,
                            column: 1,
                            rule: "content.player-holds-spoiler",
                            message: "a player block cannot contain a spoiler heading",
                        });
                for (const span of scanSpans(body).spans)
                    if (
                        span.attrs.some(
                            ([key, value]) =>
                                key === "class" &&
                                value.split(/\s+/).some((name) => spoilerClass(name) === SPOILER),
                        )
                    )
                        warnings.push({
                            line: block.start + span.line + 1,
                            column: span.column,
                            severity: "warning",
                            rule: "content.player-inline-spoiler",
                            message: "a player block contains an inline spoiler",
                        });
            }
            if (!block.body)
                errors.push({
                    line: block.start + 1,
                    column: lines[block.start].indexOf(":::") + 1,
                    rule: "content.block-empty",
                    message: `${block.name} block is empty`,
                });
            if (!stack.length) blocks.push(block);
            continue;
        }
        if (!close && !named && !div) continue;
        // Both authored spellings select the spoiler block.
        let name = named?.[1] === SECRET ? SPOILER : (named?.[1] ?? "div");
        const raw = named?.[2] ?? div?.[1] ?? "";
        const at = { line: i + 1, column: line.indexOf(":::") + 1 };
        const attributeText = raw.trim();
        const spoilerAttributes = parseExtensionAttributes(
            attributeText.replace(/^\{/, "").replace(/\}$/, ""),
        );
        const assignedClasses = spoilerAttributes.assignments
            .filter(({ key }) => key.toLowerCase() === "class")
            .flatMap(({ value }) =>
                value.split(/\s+/).map((part) => spoilerClass(part.replace(/^['"]|['"]$/g, ""))),
            );
        if (name === "div" && spoilerAttributes.classes.includes(SPOILER)) name = SPOILER;
        const node = { start: i, name, parent: stack.at(-1), closed: false, rejected: false };
        if (
            name === "spoiler" ||
            spoilerAttributes.classes.includes("spoiler") ||
            assignedClasses.includes("spoiler")
        )
            spoilerNodes.push(node);
        if (name !== "div" && !Object.hasOwn(BLOCK_NAMES, name)) {
            errors.push({
                ...at,
                rule: "content.block-unknown",
                message: `there is no ${name} block; the blocks are ${names()}`,
            });
            node.rejected = true;
            stack.push(node);
            continue;
        }
        if (stack.length && name !== "div" && !["spoiler", "div"].includes(stack.at(-1).name)) {
            errors.push({
                ...at,
                rule: "content.block-nested-unsupported",
                message: `nested ${name} blocks are not supported`,
            });
            node.rejected = true;
            stack.push(node);
            continue;
        }
        if (stack.length && name === "spoiler" && stack.at(-1).name === "spoiler") {
            errors.push({
                ...at,
                rule: "content.block-nested-spoiler",
                message: "nested spoiler blocks are not supported",
            });
            node.rejected = true;
            stack.push(node);
            continue;
        }
        let parsed = { id: "", classes: [], values: {}, problems: [], problemRules: [] };
        if (raw.trim()) {
            if (!/^\{[^}\n]*\}$/.test(raw.trim())) {
                parsed.problems.push("block attributes need {…} braces");
                parsed.problemRules.push("content.block-attributes-braces");
            } else parsed = parseExtensionAttributes(raw.trim().slice(1, -1));
        }
        const problems = [
            ...parsed.problems.map((message, index) => ({
                message,
                rule: parsed.problemRules[index],
            })),
            ...refusedAttributeFindings(parsed.values),
        ];
        for (const problem of problems) errors.push({ ...at, ...problem });
        const role =
            parsed.classes.includes("handout") ? "handout"
            : parsed.classes.includes("readaloud") ? "readaloud"
            : undefined;
        const spoiler =
            name === "spoiler" || parsed.classes.some((c) => spoilerClass(c) === "spoiler");
        const parentPlayer = stack.some((parent) => parent.role);
        const parentSpoiler =
            stack.some((parent) => parent.spoiler) ||
            withheld.some((section) => section.start < i && i < section.end);
        const finding = (rule, message) => errors.push({ ...at, rule, message });
        if (parsed.classes.includes("handout") && parsed.classes.includes("readaloud"))
            warnings.push({
                ...at,
                severity: "warning",
                rule: "content.player-roles-both",
                message: "a player block has both roles",
            });
        if (role === "handout" && !parsed.id)
            finding("content.handout-needs-id", "a handout needs an #id");
        if (role === "handout" && !parsed.values.title?.trim())
            finding("content.handout-needs-title", "a handout needs a title");
        if (role && parentPlayer)
            finding("content.player-nested", "a player block cannot contain another player block");
        if (spoiler && (parentPlayer || role))
            finding("content.player-holds-spoiler", "a player block cannot contain a spoiler");
        if (role === "handout" && parentSpoiler)
            finding("content.handout-in-spoiler", "a handout cannot be inside a spoiler");
        const attributes = { ...parsed.values };
        let title = BLOCK_NAMES[name] ?? "";
        if (Object.hasOwn(attributes, "title")) {
            title = attributes.title;
            delete attributes.title;
        }
        stack.push(
            Object.assign(node, {
                title,
                role,
                spoiler,
                id: parsed.id,
                classes: parsed.classes,
                attributes,
                rejected: problems.length > 0,
                indent: /^ */.exec(line)[0],
            }),
        );
    }
    for (const block of stack)
        if (!block.rejected)
            errors.push({
                line: block.start + 1,
                column: lines[block.start].indexOf(":::") + 1,
                rule: "content.block-unclosed",
                message: `${block.name} block needs a closing ::: line`,
            });
    for (const block of blocks) {
        for (let i = block.start + 1; i < block.end; i++) {
            if (literalLines.has(i)) continue;
            if (parseHeadingLine(lines[i])?.startsPage)
                errors.push({
                    line: i + 1,
                    column: 1,
                    rule: "content.block-page-heading",
                    message: `a heading that starts a page cannot be written inside a ${block.name} block — keep an H1 or an anchored heading at the top level, or drop the anchor and the level to stay inside it`,
                });
        }
    }
    const result = {
        blocks: blocks.map(({ parent, closed, ...block }) => block),
        unsafeSpoilers: spoilerNodes
            .filter((node) => {
                let current = node;
                while (current) {
                    if (!current.closed || current.rejected) return true;
                    current = current.parent;
                }
                return false;
            })
            .map((node) => ({
                line: node.start + 1,
                column: lines[node.start].indexOf(":::") + 1,
            })),
        errors: [...errors, ...scanVerse(source).errors, ...scanScrolls(source).errors],
        warnings,
    };
    return result;
}

/**
 * The id an element carries.
 *
 * A spoiler with no id of its own is given one derived from its body, because
 * Foundry tracks a revealed section by id and a section without one cannot be
 * remembered.
 */
function elementId(block, target) {
    if (block.id) return slugify(block.id);
    if (target !== "foundry" || block.name !== "spoiler") return "";
    const digest = crypto
        .createHash("sha256")
        .update(`${block.start}:${block.body}`)
        .digest("hex")
        .slice(0, 12);
    return `spoiler-${digest}`;
}

/** The attribute text shared by both surfaces, id and classes first. */
function attributeText(block, target, classes) {
    const id = elementId(block, target);
    const parts = [`class="${escapeAttribute(classes.join(" "))}"`];
    if (id) parts.push(`id="${escapeAttribute(id)}"`);
    for (const [key, value] of Object.entries(block.attributes)) {
        const attribute = key;
        parts.push(`${attribute}="${escapeAttribute(value)}"`);
    }
    return parts.join(" ");
}

/**
 * Render named blocks for one publishing surface.
 *
 * `foundry` emits a `<section>` whose heading is its first line; `web` emits a
 * `<details>` the reader opens, and `preview` the same without the search
 * marker. None carries an inline `style`.
 *
 * The body is left as Markdown between the wrapper's tags, each separated from
 * its tag by a blank line — see the module docs for why that is what lets the
 * surrounding render treat the body as real content rather than an opaque
 * fragment.
 *
 * A finding does not stop the well-formed blocks around it from rendering.
 *
 * @param {string} source - Markdown containing named blocks.
 * @param {"foundry"|"web"|"preview"} target - Publishing surface.
 * @param {object} [options]
 * @param {(markdown: string) => string} [options.renderInline] - How a title
 *   is rendered; omitted, a title is plain inline Markdown.
 * @param {Map<string, object>} [options.verses] - Shared encoded verse presentations.
 * @returns {{markdown: string, errors: Array<{line: number, column: number, message: string}>}}
 */
export function renderBlocks(source, target, { renderInline, verses } = {}) {
    const { errors } = scanBlocks(source);
    source = renderScroll(renderVerse(source, { verses }).markdown).markdown;
    const renderedBlocks = scanBlocks(source).blocks;
    if (!renderedBlocks.length) return { markdown: String(source ?? ""), errors };
    const lines = String(source ?? "").split("\n");
    const output = [];
    let cursor = 0;
    for (const block of renderedBlocks) {
        output.push(...lines.slice(cursor, block.start));
        const classes = [
            ...(block.name === "div" ? [] : [block.name]),
            ...block.classes.filter((name) => name !== block.name),
            ...(block.name === "spoiler" && target === "foundry" ? ["secret"] : []),
        ];
        const attributes = attributeText(block, target, classes);
        // A container's body may hold a block of its own, rendered first so
        // its own wrapper is already written when the outer one wraps it in
        // turn — nesting composes because each level is markdown-with-raw-HTML
        // at every depth, never a rendered fragment.
        const held =
            BLOCK_CONTAINERS.includes(block.name) ?
                renderBlocks(block.body, target, { renderInline, verses }).markdown
            :   block.body;
        if (block.name === "div" && block.role) {
            const title =
                block.title ?
                    (renderInline ?? titleParser.renderInline.bind(titleParser))(block.title)
                :   "";
            output.push(
                "",
                `<aside ${attributes}>`,
                ...(title ? [`<strong>${title}</strong>`] : []),
                "",
                held,
                "",
                "</aside>",
                "",
            );
            cursor = block.end + 1;
            continue;
        }
        if (block.name === "div") {
            const title =
                block.title ?
                    `<header class="block-title">${(renderInline ?? titleParser.renderInline.bind(titleParser))(block.title)}</header>`
                :   "";
            output.push(
                "",
                `<div ${attributes}>`,
                ...(title ? [title] : []),
                "",
                held,
                "",
                "</div>",
                "",
            );
            cursor = block.end + 1;
            continue;
        }
        const title = (renderInline ?? titleParser.renderInline.bind(titleParser))(block.title);
        if (target === "foundry") {
            output.push(
                "",
                `<section ${attributes}>`,
                `<strong>${title}</strong>:<br/>`,
                "",
                held,
                "",
                "</section>",
                "",
            );
        } else if (target === "preview") {
            output.push(
                "",
                `<details ${attributes}><summary>${title}</summary>`,
                "",
                held,
                "",
                "</details>",
                "",
            );
        } else {
            output.push(
                "",
                `<details ${attributes} data-pagefind-ignore>`,
                `<summary class="${escapeAttribute(block.name === "spoiler" ? "spoiler" : block.name)}">${title}</summary>`,
                "",
                held,
                "",
                "</details>",
                "",
            );
        }
        cursor = block.end + 1;
    }
    output.push(...lines.slice(cursor));
    return { markdown: output.join("\n"), errors };
}

/**
 * Wrap each withheld section in the disclosure a spoiler block renders as.
 *
 * The section's own Markdown is left as Markdown, with a blank line either side
 * of it, so the page's renderer still reads it: the heading keeps its id, the
 * prose keeps its links, and only the disclosure around them is written as HTML.
 *
 * **A spoiler, not access control.** The section is in the published page, so a
 * reader who opens the element or reads the source reads it. Foundry is the one
 * surface that withholds anything. The disclosure is kept out of the site's
 * search index, as a spoiler block is, so no result quotes it.
 *
 * @param {string} source - A page's Markdown, headings intact.
 * @returns {string} The same Markdown, each withheld section inside a
 *   `<details>`.
 */
export function renderWithheldSections(source) {
    const text = String(source ?? "");
    const { sections } = withheldSections(text);
    if (!sections.length) return text;
    const lines = text.split("\n");
    const output = [];
    let cursor = 0;
    for (const section of sections) {
        output.push(...lines.slice(cursor, section.start));
        const classes = [
            "spoiler",
            ...section.heading.classes.filter((name) => name !== WITHHELD_CLASS),
        ];
        output.push(
            "",
            `<details class="${escapeAttribute(classes.join(" "))}" data-pagefind-ignore>`,
            `<summary class="spoiler">${BLOCK_NAMES[SPOILER]}</summary>`,
            "",
            ...lines.slice(section.start, section.end),
            "",
            "</details>",
            "",
        );
        cursor = section.end;
    }
    output.push(...lines.slice(cursor));
    return output.join("\n");
}
