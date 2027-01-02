/*
 * This file is part of HeroicLands.
 * Copyright (c) 2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import MarkdownIt from "markdown-it";
import { collectAnchors } from "./anchors.mjs";
import { slugify } from "./content-slug.mjs";
import YAML from "yaml";
import { isDeepStrictEqual } from "node:util";
import { matchAllOutsideCode } from "./code-fences.mjs";
import { blockTokens } from "./markdown-blocks.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { scanAlerts } from "./content-alerts.mjs";
import { withheldSections } from "./heading-attributes.mjs";
import { readMatter } from "./note-matter.mjs";

const parser = new MarkdownIt({ html: false });

/** Plan a conservative rewrite of explicitly cued player text. */
export function migratePlayerBlocksSource(raw, { includeUncued = false } = {}) {
    const { data, content } = readMatter(raw);
    if (data?.type === "lore" && data?.subType === "handout")
        return {
            text: raw,
            edits: [],
            review: [
                { line: 1, reason: "standalone handout requires ownership and reference review" },
            ],
        };
    if (data?.type !== "scenario" || data?.subType !== "adventure")
        return { text: raw, edits: [], review: [] };
    const prefix = raw.slice(0, raw.length - content.length);
    const lineOffset = prefix.split("\n").length - 1;
    const offsets = [0];
    for (let at = content.indexOf("\n"); at >= 0; at = content.indexOf("\n", at + 1))
        offsets.push(at + 1);
    const lines = content.split(/\r?\n/);
    const blocks = scanBlocks(content);
    if (blocks.errors.length || blocks.unsafeSpoilers.length)
        return {
            text: raw,
            edits: [],
            review: [{ line: lineOffset + 1, reason: "invalid block markup" }],
        };
    const excluded = [...blocks.blocks, ...withheldSections(content).sections];
    const alerts = new Set(scanAlerts(content).blocks.map((block) => block.start));
    const edits = [];
    const review = [];
    let depth = 0;
    let listDepth = 0;
    for (const token of blockTokens(content)) {
        if (token.type === "bullet_list_open" || token.type === "ordered_list_open") listDepth++;
        if (token.type === "bullet_list_close" || token.type === "ordered_list_close") listDepth--;
        if (token.type === "blockquote_close") {
            depth--;
            continue;
        }
        if (token.type !== "blockquote_open" || !token.map) continue;
        depth++;
        const [start, end] = token.map;
        if (
            depth !== 1 ||
            listDepth !== 0 ||
            alerts.has(start) ||
            excluded.some((block) => start >= block.start && start <= block.end)
        )
            continue;
        const original = lines.slice(start, end);
        const plain = original.map((line) => line.replace(/^ {0,3}> ?/, ""));
        const previous =
            lines
                .slice(0, start)
                .reverse()
                .find((line) => line.trim()) ?? "";
        const uncertain =
            /^(?:dear\s+[^,:]+|to\s+\w+|greetings|my\s+\w+)[,:]/i.test(plain[0].trim()) ||
            plain.some((line) => /^\s*(?:—|--|–)\s*\S/.test(line));
        const explicit = /read\s+(?:or\s+paraphrase|aloud)\s*:?\s*$/i.test(
            previous.replace(/\*\*/g, "").trim(),
        );
        const complete = original.every((line) => /^ {0,3}>/.test(line));
        const before = parser.render(original.join("\n") + "\n");
        const inside = parser.render(plain.join("\n") + "\n");
        if (uncertain || !complete || before !== `<blockquote>\n${inside}</blockquote>\n`) {
            review.push({
                line: lineOffset + start + 1,
                reason: uncertain ? "possible letter or quotation" : "uncertain player text",
            });
            continue;
        }
        if (!explicit) {
            review.push({
                line: lineOffset + start + 1,
                reason:
                    includeUncued ?
                        "uncued player text converted"
                    :   "uncued quotation needs review",
            });
            if (!includeUncued) continue;
        }
        edits.push({ start, end, lines: ["::: {.readaloud}", ...plain, ":::"] });
    }
    let output = content;
    for (const edit of [...edits].reverse()) {
        const start = offsets[edit.start];
        const end = offsets[edit.end] ?? content.length;
        const original = content.slice(start, end);
        const newline = original.includes("\r\n") ? "\r\n" : "\n";
        const replacement = edit.lines.join(newline) + (original.endsWith("\n") ? newline : "");
        output = output.slice(0, start) + replacement + output.slice(end);
    }
    return { text: prefix + output, edits, review };
}

/**
 * Rewrite Markdown files in the named paths, leaving other files untouched.
 * @param {string[]} paths - Input files or directories.
 * @param {{check?: boolean, reviewList?: string, includeUncued?: boolean}} [options] - Migration options.
 */
export function migratePlayerBlocksFiles(
    paths,
    { check = false, reviewList, includeUncued = false } = {},
) {
    const files = new Set();
    const visit = (name) => {
        const stat = fs.lstatSync(name);
        if (stat.isSymbolicLink()) return;
        if (stat.isDirectory())
            for (const child of fs.readdirSync(name).sort()) visit(path.join(name, child));
        else if (stat.isFile() && name.endsWith(".md")) files.add(path.resolve(name));
    };
    for (const name of paths) visit(name);
    if (reviewList && fs.existsSync(reviewList)) {
        const target = fs.statSync(reviewList);
        if (
            [...files].some((file) => {
                const stat = fs.statSync(file);
                return stat.dev === target.dev && stat.ino === target.ino;
            })
        )
            throw new Error("review list aliases an input file");
    }
    const changed = [];
    const review = [];
    for (const file of [...files].sort()) {
        const raw = fs.readFileSync(file, "utf8");
        const result = migratePlayerBlocksSource(raw, { includeUncued });
        review.push(...result.review.map((entry) => ({ file, ...entry })));
        if (result.edits.length) {
            changed.push(file);
            if (!check) fs.writeFileSync(file, result.text);
        }
    }
    return { files: files.size, changed, review };
}

/** Plan folds only when the complete content tree proves a single simple owner. */
export function planHandoutFolds(contentRoot) {
    const files = [];
    const visit = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const name = path.join(dir, entry.name);
            if (entry.isSymbolicLink())
                throw new Error(`cannot prove ownership through symlink: ${name}`);
            if (entry.isDirectory()) visit(name);
            else if (entry.isFile() && name.endsWith(".md")) files.push(name);
        }
    };
    visit(contentRoot);
    const notes = files.sort().map((file) => {
        const raw = fs.readFileSync(file, "utf8");
        return { file, raw, ...readMatter(raw) };
    });
    const plans = [];
    const review = [];
    for (const handout of notes.filter(
        (note) => note.data?.type === "lore" && note.data?.subType === "handout",
    )) {
        const code = handout.data.shortcode;
        const title = handout.data.name?.full;
        const reject = (reason) => review.push({ file: handout.file, line: 1, reason });
        if (
            typeof code !== "string" ||
            !/^[a-z0-9]+$/.test(code) ||
            typeof title !== "string" ||
            !title.trim() ||
            /[\r\n"\\]/.test(title)
        ) {
            reject("handout needs a simple shortcode and title");
            continue;
        }
        const allowed = new Set([
            "type",
            "subType",
            "shortcode",
            "name",
            "tags",
            "data",
            "description",
        ]);
        if (
            Object.keys(handout.data).some((key) => !allowed.has(key)) ||
            Object.keys(handout.data.name ?? {}).some((key) => key !== "full") ||
            (handout.data.data !== undefined &&
                (typeof handout.data.data !== "object" ||
                    Array.isArray(handout.data.data) ||
                    handout.data.data === null ||
                    Object.keys(handout.data.data).some((key) => key !== "packFolder") ||
                    handout.data.data.packFolder !== "handouts")) ||
            !Array.isArray(handout.data.tags ?? []) ||
            (handout.data.tags ?? []).some((tag) => tag !== "printable")
        ) {
            reject("handout metadata needs manual preservation");
            continue;
        }
        const text = handout.content.trim();
        if (!text || scanBlocks(text).errors.length) {
            reject("handout content needs manual review");
            continue;
        }
        const address = `lore-${code}`;
        const mention = new RegExp(`(?<![a-z0-9])${code}(?![a-z0-9])`, "i");
        const users = notes.filter((note) => note !== handout && mention.test(note.raw));
        if (
            users.length !== 1 ||
            users[0].data?.type !== "scenario" ||
            users[0].data?.subType !== "adventure"
        ) {
            reject("handout does not have exactly one adventure owner");
            continue;
        }
        const owner = users[0];
        const current = plans.find((plan) => plan.owner === owner.file);
        const source = current?.after ?? owner.raw;
        const matter = readMatter(source);
        const doc = YAML.parseDocument(matter.matter);
        const expected = structuredClone(matter.data);
        const lore = doc.getIn(["data", "lore"], true);
        if (lore !== undefined && !YAML.isSeq(lore)) {
            reject("owner lore needs manual preservation");
            continue;
        }
        if (lore) {
            const indices = lore.items.flatMap((item, i) => (item?.value === code ? [i] : []));
            if (indices.length > 1) {
                reject("owner lore contains duplicate entries");
                continue;
            }
            if (indices.length) {
                lore.items.splice(indices[0], 1);
                expected.data.lore.splice(indices[0], 1);
            }
        }
        const rewards = [];
        const visitRewards = (node, value, key) => {
            if (YAML.isMap(node)) {
                if (key === "reward" && node.get("ref") === address) rewards.push([node, value]);
                for (const pair of node.items) {
                    const name = pair.key?.value;
                    visitRewards(pair.value, value?.[name], name);
                }
            } else if (YAML.isSeq(node)) {
                node.items.forEach((item, i) =>
                    visitRewards(item, value?.[i], key === "rewards" ? "reward" : key),
                );
            }
        };
        visitRewards(doc.contents, expected, "");
        for (const [node, value] of rewards) {
            node.set("ref", `#${code}`);
            value.ref = `#${code}`;
        }
        const description = handout.data.description;
        if (description !== undefined) {
            const empty = rewards.filter(([, value]) => value.text == null || value.text === "");
            if (typeof description !== "string" || empty.length !== 1) {
                reject("handout description needs one empty reward text");
                continue;
            }
            empty[0][0].set("text", description);
            empty[0][1].text = description;
        }
        const link = new RegExp(`\\[\\[lore-${code}(\\\\?\\|[^\\]\\n]+)\\]\\]`, "g");
        const matches = [...matchAllOutsideCode(matter.content, link)];
        let body = matter.content;
        for (const match of matches.reverse()) {
            body =
                body.slice(0, match.index) +
                `[[#${code}${match[1]}]]` +
                body.slice(match.index + match[0].length);
        }
        const yaml = String(doc).trimEnd();
        const eol = source.includes("\r\n") ? "\r\n" : "\n";
        const from = `---${eol}${yaml.replace(/\n/g, eol)}${eol}---${eol}`;
        if (
            (!matches.length && !rewards.length) ||
            new RegExp(`(?<![a-z0-9#])${code}(?![a-z0-9])`, "i").test(from + body)
        ) {
            reject("owner references need manual preservation");
            continue;
        }
        const heading = /^## Handouts\s*$/gm;
        let headings = [...body.matchAll(heading)];
        if (headings.length === 0) {
            body = body.trimEnd() + `${eol}${eol}## Handouts${eol}`;
            headings = [...body.matchAll(heading)];
        }
        const validHeading =
            headings.length === 1 &&
            blockTokens(body).some(
                (token) =>
                    token.type === "heading_open" &&
                    token.map?.[0] === body.slice(0, headings[0].index).split("\n").length - 1,
            );
        if (
            !validHeading ||
            scanBlocks(body).errors.length ||
            matter.content.includes(`#${code}`) ||
            collectAnchors(matter.content).some((anchor) => anchor.slug === code) ||
            blockTokens(matter.content).some(
                (token, i, tokens) =>
                    token.type === "heading_open" && slugify(tokens[i + 1]?.content ?? "") === code,
            )
        ) {
            reject("owner needs one safe Handouts section and an unused anchor");
            continue;
        }
        const offset = headings[0].index + headings[0][0].length;
        const block = `${eol}${eol}::: {.handout #${code} title=${JSON.stringify(title)}}${eol}${text}${eol}:::${eol}`;
        body = body.slice(0, offset) + block + body.slice(offset);
        const rewritten = from + body;
        const parsed = readMatter(rewritten);
        const scan = scanBlocks(parsed.content);
        if (
            !isDeepStrictEqual(parsed.data, expected) ||
            parser.render(text) !== parser.render(handout.content) ||
            scan.errors.length ||
            !scan.blocks.some(
                (item) => item.role === "handout" && item.id === code && item.body === text,
            )
        ) {
            reject("fold could not be verified");
            continue;
        }
        if (current) {
            current.after = rewritten;
            current.handouts.push({ file: handout.file, before: handout.raw });
        } else {
            plans.push({
                owner: owner.file,
                before: owner.raw,
                after: rewritten,
                handouts: [{ file: handout.file, before: handout.raw }],
            });
        }
    }
    return { plans, review };
}

/** Replace an owner through a fully written file in the same directory. */
function replaceOwner(file, text) {
    const temp = path.join(
        path.dirname(file),
        `.${path.basename(file)}.${randomBytes(12).toString("hex")}.stage`,
    );
    const mode = fs.statSync(file).mode & 0o777;
    let created = false;
    try {
        const descriptor = fs.openSync(temp, "wx", mode);
        created = true;
        try {
            fs.writeFileSync(descriptor, text);
        } finally {
            fs.closeSync(descriptor);
        }
        fs.renameSync(temp, file);
        created = false;
    } finally {
        if (created) fs.unlinkSync(temp);
    }
}

/** Apply verified folds, restoring captured source when an operation fails. */
export function applyHandoutFolds(plans) {
    for (const plan of plans) {
        if (
            fs.readFileSync(plan.owner, "utf8") !== plan.before ||
            plan.handouts.some(
                (handout) => fs.readFileSync(handout.file, "utf8") !== handout.before,
            )
        )
            throw new Error("handout source changed after planning");
    }
    const applied = [];
    try {
        for (const plan of plans) {
            applied.push(plan);
            replaceOwner(plan.owner, plan.after);
            for (const handout of plan.handouts) fs.unlinkSync(handout.file);
        }
    } catch (error) {
        for (const plan of applied.reverse()) {
            replaceOwner(plan.owner, plan.before);
            for (const handout of plan.handouts) fs.writeFileSync(handout.file, handout.before);
        }
        throw error;
    }
}
