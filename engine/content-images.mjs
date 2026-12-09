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
 * An image saying how wide it is and where it sits.
 *
 * A markdown image carries no indication of either, so each of the three
 * surfaces decides for itself and the author — who is the one who knows — has
 * no way to say. A directive in the curly-attribute convention Pandoc and
 * Kramdown use closes that:
 *
 *     ![Brànwâal Dôrgaar](images/beings/branwldrgr-portrait.webp){float=top-left}
 *     ![Map of Thalorna](images/map.webp){.full-width}
 *
 * ## Three closed vocabularies, and closed is the point
 *
 * **Width is a class**, and the ordinary width carries no marker at all — the
 * simple case needs no spelling. {@link IMAGE_CLASSES} holds the one class
 * there is. **Position is `float`**, and {@link IMAGE_FLOATS} holds the five
 * values it takes. **Named size is `size`**, and {@link IMAGE_SIZES} holds its
 * values. The HTML surfaces receive a size class; the book receives a print
 * measure.
 *
 * All three are closed, and an unrecognised value is **refused with a located
 * diagnostic** rather than ignored. Ignoring is the failure worth preventing:
 * `{.fullwidth}` rendering as an ordinary image looks exactly like a directive
 * that worked, so the author publishes a page that is not the one they asked
 * for and nothing says a word.
 *
 * ## No dimensions, and no general attribute plugin
 *
 * **No pixel values.** A number means something in a browser and nothing
 * coherent in print, and a directive carrying both a class and a dimension
 * gives one question two answers with no rule for which wins.
 *
 * **Not `markdown-it-attrs`.** It is a general attribute injector: it will set
 * `style`, `id` or `onclick`, and those reach emitted markup on the website and
 * inside Foundry journal content. This package holds that data is never
 * compiled into markup, so the rule here accepts a closed vocabulary on images
 * alone, carries no injection surface, and can refuse what it does not know.
 * The only author-supplied text that reaches markup is the address and the alt
 * text, both escaped, and the address is held to {@link imageSourceProblem}'s
 * schemes.
 *
 * ## An image is a block
 *
 * A directive states a width and a position, and neither means anything applied
 * to a word in the middle of a sentence. So an image stands alone in its
 * paragraph, every surface renders it as a figure, and an image sharing its
 * paragraph with prose is reported. That is also what lets the three renderers
 * agree: a figure is a block on all three, and nothing has to decide what a
 * floated run of text inside a paragraph would mean.
 *
 * **Alt text renders as a caption on no surface.** A caption is drawn only for
 * an image inside a captioned item that carries an authored caption, and the
 * text drawn is always that caption. An image with no fence, or a fence with no
 * caption, draws no line under the picture anywhere. The HTML surfaces still
 * carry the alt text as the `img` element's `alt` attribute, for the reader a
 * screen reader serves.
 *
 * ## Where the address resolves
 *
 * An address is a pathname, and follows the one rule every pathname follows —
 * see {@link module:engine/pathnames}. The note states which package owns the
 * file, and each surface derives the address it serves: Foundry the path inside
 * the install, the website one on the asset host, the book a staged copy.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { capturedSources } from "./content-sources.mjs";

import { matchAllOutsideCode } from "./code-fences.mjs";
import { parseExtensionAttributes } from "./extension-attributes.mjs";
import { positionInBody, splitFrontmatter } from "./diagnostics.mjs";
import { FOOTNOTE_REFERENCE } from "./content-footnotes.mjs";
import { foundryAddressFinding, pathnameFinding, servesFoundry } from "./pathnames.mjs";
import { ASSET_ROLES } from "./asset-index.mjs";
import { generatedDirectoryProblem } from "./generated-sections.mjs";

/**
 * The width classes an image may carry, and what each means to a renderer.
 *
 * **The ordinary width is absent from this table on purpose.** It is what an
 * image with no marker gets, and giving it a name would invite a note to write
 * it — two spellings of one thing, one of which every existing note omits.
 *
 * `scope` is Typst's: a float placed with `scope: "parent"` spans every column
 * of the page, and one placed with `scope: "column"` occupies the column it
 * sits in. The book is set in one column, where the two measure the same, and
 * stays correct when it is set in two.
 *
 * `class` is the class the HTML surfaces put on the `<figure>`. Named rather
 * than reused from the authored spelling so a bare `full-width` in some other
 * stylesheet cannot claim it.
 *
 * @type {Readonly<Record<string, {class: string, scope: string, describe: string}>>}
 */
export const IMAGE_CLASSES = Object.freeze({
    "full-width": {
        class: "note-image-full-width",
        scope: "parent",
        describe: "the full page in the book, and the full content width elsewhere",
    },
});

/** The named sizes an image directive accepts. */
export const IMAGE_SIZES = Object.freeze([
    "auto",
    "small",
    "medium",
    "large",
    "xlarge",
    "full-width",
]);

/**
 * The `float` positions an image may take, and where each puts it.
 *
 * `align` is the Typst alignment the float is placed at. **Print cannot wrap
 * text around an arbitrary shape**: a Typst float occupies the column measure,
 * so the horizontal half of a position has no effect on the page and only the
 * vertical half — top of the column, or bottom of it — does. The website and a
 * Foundry journal get true CSS wrap from the same directive. Same statement,
 * different fidelity, which is stated in the specification rather than left for
 * a reader to discover by comparing two outputs.
 *
 * @type {Readonly<Record<string, {class: string, align: string, describe: string}>>}
 */
export const IMAGE_FLOATS = Object.freeze({
    "top-left": {
        class: "note-image-float-top-left",
        align: "top + left",
        describe: "the top left of the text it sits in",
    },
    "bottom-left": {
        class: "note-image-float-bottom-left",
        align: "bottom + left",
        describe: "the bottom left of the text it sits in",
    },
    "top-right": {
        class: "note-image-float-top-right",
        align: "top + right",
        describe: "the top right of the text it sits in",
    },
    "bottom-right": {
        class: "note-image-float-bottom-right",
        align: "bottom + right",
        describe: "the bottom right of the text it sits in",
    },
    center: {
        class: "note-image-float-center",
        align: "top + center",
        describe: "the middle of the measure, with no text beside it",
    },
});

/**
 * The class every figure carries, whatever its width or position.
 *
 * One hook a stylesheet can reach every authored image through, so the two
 * vocabularies stay about what differs between images rather than what they
 * share.
 *
 * @type {string}
 */
export const IMAGE_FIGURE_CLASS = "note-image";

/**
 * A markdown image, with the directive it may carry.
 *
 * The alt text admits no `]`, and the address no whitespace or `)`, which is
 * the shape markdown-it itself accepts for the common case and the only shape
 * this format asks anyone to write. A title — `![alt](src "title")` — is
 * matched so it can be reported rather than silently dropped.
 *
 * The directive is `{…}` immediately after the closing parenthesis, holding no
 * newline: a brace that opens and never closes on its line is prose, not a
 * directive, and reading on to the next paragraph to find its `}` would make
 * one stray character swallow a page.
 *
 * @type {RegExp}
 */
export const IMAGE_PATTERN = /!\[([^\]\n]*)\]\(\s*([^\s)]*)(?:\s+"([^"\n]*)")?\s*\)(\{[^}\n]*\})?/g;

/** The URI schemes an address may carry. Anything else is not an image. */
const IMAGE_SCHEMES = Object.freeze(["http:", "https:"]);

/**
 * What is wrong with an image's address, or `""` when nothing is.
 *
 * The address is the one piece of author-supplied text that has to reach an
 * `src` attribute, so it is the one piece that has to be held to a shape. A
 * scheme this does not name — `javascript:`, `data:`, `vbscript:` — is refused
 * rather than escaped, because escaping makes it inert markup and this makes it
 * a finding the author can act on.
 *
 * @param {string} src - The address, exactly as authored.
 * @returns {string} The problem, as a finding's sentence, or `""`.
 */
export function imageSourceProblem(src) {
    const s = String(src ?? "").trim();
    if (!s) return "names no file — an image with no address shows nothing on any surface";
    if (/[\s<>"']/.test(s)) {
        return (
            `\`${s}\` is not an address — an image's address carries no whitespace, ` +
            "angle bracket or quote"
        );
    }
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
    if (scheme && !IMAGE_SCHEMES.includes(scheme[0].toLowerCase())) {
        return (
            `\`${scheme[0]}\` is not an address this format serves — an image is ` +
            `${IMAGE_SCHEMES.join(" or ")} or a path inside a package`
        );
    }
    return "";
}

/**
 * Read the directive on an image.
 *
 * Values are validated here rather than at the point of rendering, so a mistake
 * is one finding with a position rather than three surfaces quietly drawing
 * something else. A directive that holds a problem yields **no** class, size or
 * float: a half-honoured directive is the silent failure in a smaller costume.
 *
 * @param {string} [raw] - The text between the braces, braces included or not.
 * @returns {{classes: string[], size: string, float: string, problems: string[]}} What was
 *   written, and what cannot be honoured. A non-enumerable `problemRules` holds
 *   the rule code of each problem at the same index.
 */
export function parseImageDirective(raw) {
    /** @type {string[]} */
    const classes = [];
    let size = "auto";
    let float = "";
    /** @type {string[]} */
    const problems = [];
    /** @type {string[]} */
    const problemRules = [];
    const problem = (rule, message) => {
        problems.push(message);
        problemRules.push(rule);
    };
    const result = (value) =>
        Object.defineProperty(value, "problemRules", { value: problemRules, enumerable: false });

    const inner = String(raw ?? "")
        .replace(/^\{/, "")
        .replace(/\}$/, "");
    if (!inner.trim()) return result({ classes, size, float, problems });

    const parsed = parseExtensionAttributes(inner);
    parsed.problems.forEach((message, index) => problem(parsed.problemRules[index], message));
    if (parsed.id) problem("content.image-id", "an image does not accept an id");
    for (const name of parsed.classes) {
        if (!Object.hasOwn(IMAGE_CLASSES, name))
            problem("content.image-width-unknown", `.${name} is not an image width`);
        else classes.push(name);
    }
    for (const [key, value] of Object.entries(parsed.values)) {
        if (key === "size") {
            if (!IMAGE_SIZES.includes(value))
                problem("content.image-size-unknown", `size=${value} is not a named image size`);
            else size = value;
        } else if (key === "float") {
            if (!Object.hasOwn(IMAGE_FLOATS, value))
                problem("content.image-float-unknown", `float=${value} is not an image position`);
            else float = value;
        } else problem("content.image-attribute-unknown", `${key} is not an image attribute`);
    }

    if (classes.length > 1) {
        problem(
            "content.image-width-repeated",
            "an image states one width, and this states more than one",
        );
    }
    // Nothing partial: a directive with a problem in it is not honoured at all.
    if (problems.length) return result({ classes: [], size: "auto", float: "", problems });
    return result({ classes, size, float, problems });
}

/**
 * The class a picture's role names, or `""` for no role or one outside the
 * closed set — the same silent-degrade rule every other unrecognised value
 * here gets, since a role this far downstream has already been validated or
 * dropped by the asset record that carries it.
 *
 * @param {string} [role] - The role, from the resolved asset record.
 * @returns {string} The class, or `""`.
 */
export function roleClass(role) {
    return role && ASSET_ROLES.includes(role) ? `note-image-role-${role}` : "";
}

/**
 * The classes a figure carries, from a parsed directive and its asset's role.
 *
 * @param {{classes?: string[], size?: string, float?: string, role?: string}} [directive] -
 *   As parsed, plus the role the resolved asset record carries, if any.
 * @returns {string} A space-separated class list, always naming
 *   {@link IMAGE_FIGURE_CLASS} first.
 */
export function figureClasses({ classes = [], size = "auto", float = "", role = "" } = {}) {
    const names = [IMAGE_FIGURE_CLASS];
    for (const name of classes) {
        const spec = IMAGE_CLASSES[/** @type {keyof typeof IMAGE_CLASSES} */ (name)];
        if (spec) names.push(spec.class);
    }
    if (size !== "auto" && IMAGE_SIZES.includes(size)) names.push(`note-image-size-${size}`);
    const position = IMAGE_FLOATS[/** @type {keyof typeof IMAGE_FLOATS} */ (float)];
    if (position) names.push(position.class);
    const roleName = roleClass(role);
    if (roleName) names.push(roleName);
    return names.join(" ");
}

/**
 * Text going inside an HTML attribute or between tags.
 *
 * @param {string} text - The raw value.
 * @returns {string} The same value, safe in markup.
 */
export function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/**
 * One image as the `<figure>` both HTML surfaces render.
 *
 * The website and a Foundry journal page get the identical string, from one
 * function, so the two cannot drift into styling the same directive through
 * different class names.
 *
 * **No `<figcaption>` is emitted here.** A captioned item draws its own
 * label and authored caption around whatever this returns; the alt text stays
 * on the `img` element alone.
 *
 * **The role class and the `width`/`height` attributes are what a stylesheet
 * elsewhere keys a role's size on.** This module states none — the measure a
 * `portrait` fills on a page is a site theme's or a Foundry system's own
 * decision — and emits only what the resolved asset record states: a role
 * class when the picture declares one, and the attributes whenever the
 * picture resolved to an asset record at all, blank for a vector. The
 * attributes reserve the picture's own layout space before it loads, which is
 * what lets a page avoid reflowing as pictures load in.
 *
 * @param {object} image - The image.
 * @param {string} image.src - The address, resolved for the surface.
 * @param {string} [image.alt] - The alt text, for a reader who cannot see the
 *   picture.
 * @param {string[]} [image.classes] - Width classes, from the directive.
 * @param {string} [image.size] - Named display size, from the directive.
 * @param {string} [image.float] - The float position, from the directive.
 * @param {string} [image.role] - The picture's declared role, from the
 *   resolved asset record.
 * @param {number|""} [image.width] - The file's own pixel width, from the
 *   resolved asset record; `""` for a vector. Omitted entirely when the
 *   address resolved to no asset record at all.
 * @param {number|""} [image.height] - As `width`.
 * @returns {string} The figure, as one HTML block.
 */
export function imageFigureHtml({
    src,
    alt = "",
    classes = [],
    size = "auto",
    float = "",
    role = "",
    width,
    height,
}) {
    const dims =
        width !== undefined && height !== undefined ?
            ` width="${escapeHtml(String(width))}" height="${escapeHtml(String(height))}"`
        :   "";
    return (
        `<figure class="${figureClasses({ classes, size, float, role })}">\n` +
        `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${dims}>\n` +
        `</figure>`
    );
}

/**
 * A body extension's own delimiter — a `:::` opener or closer, or a figure's
 * `///`.
 *
 * It bounds a paragraph exactly as a blank line does: the line belongs to the
 * construct rather than to the prose, and the pass that owns the construct
 * hands its body on by itself. So a picture written tight against one is a
 * block of its own, which is how `:::figure` is written.
 */
const DELIMITER = /^(?::{3,}[^\n]*|\/{3,}[ \t]*)$/;

/**
 * A footnote reference immediately trailing a match, anchored so it only
 * consumes one sitting right against the end of it.
 */
const TRAILING_FOOTNOTE_REFERENCE = new RegExp(`^${FOOTNOTE_REFERENCE.source}`);

/**
 * Whether a match sits alone in its own paragraph.
 *
 * "Alone" is the whole of a block: nothing else on its line, and a blank line,
 * a body-extension delimiter or the end of the body either side of it. A
 * leading `>` or list marker disqualifies it for the same reason a word does —
 * the paragraph it belongs to holds something the figure would have to be
 * lifted out of.
 *
 * **A footnote reference trailing the match is not "other text."** `[^note]`
 * annotates the picture rather than sitting beside it in prose, the same
 * standing its own directive already has, so `![A ranger](r.webp)[^note]` is
 * still alone.
 *
 * @param {string} text - The body the match indexes into.
 * @param {number} start - Where the match begins.
 * @param {number} end - Where it ends.
 * @returns {boolean} Whether the match is a block of its own.
 */
export function standsAlone(text, start, end) {
    const src = String(text ?? "");
    const lineStart = src.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    // Up to three leading spaces is still a paragraph in markdown; a fourth
    // makes it an indented code block, which `matchAllOutsideCode` skips.
    if (!/^[ \t]*$/.test(src.slice(lineStart, start))) return false;
    const lineEnd = src.indexOf("\n", end);
    const afterMatch = src.slice(end, lineEnd === -1 ? src.length : lineEnd);
    const reference = TRAILING_FOOTNOTE_REFERENCE.exec(afterMatch);
    if (!/^[ \t]*\r?$/.test(reference ? afterMatch.slice(reference[0].length) : afterMatch))
        return false;

    const before = src.slice(0, lineStart);
    const previous =
        before
            .replace(/\r?\n$/, "")
            .split(/\r?\n/)
            .pop() ?? "";
    if (before.trim() && !/\n[ \t]*\r?\n[ \t]*$/.test(before) && !DELIMITER.test(previous))
        return false;
    const after = lineEnd === -1 ? "" : src.slice(lineEnd);
    const next = after.replace(/^\n/, "").split(/\r?\n/)[0] ?? "";
    if (after.trim() && !/^\n[ \t]*\r?\n/.test(after) && !DELIMITER.test(next)) return false;
    return true;
}

/**
 * Every image in one body, with its directive and its position.
 *
 * Code is skipped, because an image shown as an example is prose *about* an
 * image and resolving it would make this very module impossible to document.
 *
 * @param {string} body - The note's markdown, without its frontmatter.
 * @returns {Array<{alt: string, src: string, title: string, directive: string,
 *   index: number, length: number, block: boolean}>} One entry per image, in
 *   source order.
 */
export function imagesIn(body) {
    const text = String(body ?? "");
    return matchAllOutsideCode(text, IMAGE_PATTERN).map((match) => {
        const index = /** @type {number} */ (match.index);
        return {
            alt: match[1] ?? "",
            src: match[2] ?? "",
            title: match[3] ?? "",
            directive: match[4] ?? "",
            index,
            length: match[0].length,
            block: standsAlone(text, index, index + match[0].length),
        };
    });
}

/**
 * Every image address one body names, in order of appearance.
 *
 * What a build reads to know which files it has to stage before a compiler can
 * see them.
 *
 * @param {string} body - The note's markdown.
 * @returns {string[]} The addresses, with repeats.
 */
export function imageSourcesIn(body) {
    return imagesIn(body)
        .map((image) => image.src)
        .filter(Boolean);
}

/**
 * Every defect in one note's images.
 *
 * **Errors, not warnings.** A refusal that does not fail the build is not a
 * refusal: `reportFindings` fails on an error and not on a warning, so a
 * directive reported as advisory publishes anyway, looking exactly like one
 * that worked.
 *
 * @param {string} body - The note's markdown, without its frontmatter.
 * @param {string} file - The note's path, for the finding.
 * @param {object} [opts]
 * @param {number} [opts.bodyLine=1] - The 1-based file line the body starts on.
 * @param {number} [opts.bodyColumn=1] - The 1-based file column it starts at.
 * @param {Array<{line: number, generated: boolean}>} [opts.lineMap] - From
 *   table expansion, mapping each line of `body` back to the line an author
 *   wrote, for a caller handing in a body whose tables already expanded.
 * @param {object} [opts.config] - The resolved build configuration. Supplied,
 *   an address is also held to the one surface a pathname can be dead on
 *   without any other pass noticing — see the Foundry address below. Omitted,
 *   the config-free checks run alone, which is what lets a caller with no
 *   repository to resolve still read a body.
 * @param {boolean} [opts.generated] - Whether `body` is a note's generated
 *   sections, which name the build's own drawings under `generated/`; an
 *   author's text may not.
 * @returns {Array<{file: string, line: number, column: number|undefined,
 *   severity: "error", message: string, rule?: string}>} One finding per defect, in source
 *   order.
 */
export function checkImages(
    body,
    file,
    { bodyLine = 1, bodyColumn = 1, lineMap, config, generated = false } = {},
) {
    const text = String(body ?? "");
    if (!text) return [];

    /** @type {Array<{file: string, line: number, column: number|undefined, severity: "error", message: string, rule?: string}>} */
    const findings = [];
    /**
     * @param {number} offset - Where in the body the finding is.
     * @param {string} message - What is wrong.
     * @param {string} rule - The diagnostic rule.
     */
    const report = (offset, message, rule) => {
        const { line, column } = positionInBody(text, offset, { bodyLine, bodyColumn, lineMap });
        findings.push({
            file,
            line,
            column,
            severity: /** @type {"error"} */ ("error"),
            message,
            rule,
        });
    };

    // The Foundry address is the one form a pathname can lack while every other
    // surface resolves it, and the renderer that hands a journal its markup has
    // no channel to say so — so it is asked here, where a line and a column are
    // at hand. A build that installs nothing in Foundry has no such surface and
    // is not asked.
    const foundry = config && servesFoundry(config);
    for (const image of imagesIn(text)) {
        const sourceProblem = imageSourceProblem(image.src);
        const pathname = sourceProblem && image.src.trim() ? null : pathnameFinding(image.src);
        const generatedProblem = generated ? "" : generatedDirectoryProblem(image.src);
        const foundryFinding = foundry ? foundryAddressFinding(image.src, config) : null;
        // An empty address is the pathname finding the link resolver also
        // reports, so the two meet as one finding under one rule.
        if (pathname?.message) report(image.index, pathname.message, pathname.rule);
        else if (sourceProblem) report(image.index, sourceProblem, "content.image-source-invalid");
        else if (generatedProblem)
            report(image.index, generatedProblem, "content.image-generated-directory");
        else if (foundryFinding?.message)
            report(image.index, foundryFinding.message, foundryFinding.rule);
        if (image.title) {
            report(
                image.index,
                `\`"${image.title}"\` is a title on an image, and no surface here draws ` +
                    "one — write a leading caption before the image",
                "content.image-title",
            );
        }
        if (!image.block) {
            report(
                image.index,
                `\`![${image.alt}](…)\` shares its paragraph with other text — an image ` +
                    "is a block, standing alone with a blank line either side of it, " +
                    "because a width and a position mean nothing applied to a word in a " +
                    "sentence",
                "content.image-paragraph",
            );
        }
        if (!image.directive) continue;
        const { problems, problemRules } = parseImageDirective(image.directive);
        // Located on the brace rather than the image: the brace is what the
        // author has to edit, and an image with two problems in one directive
        // should not send them to the same column twice.
        const at = image.index + image.length - image.directive.length;
        problems.forEach((message, index) => report(at, message, problemRules[index]));
    }
    return findings;
}

/**
 * A file's body, its path, and where the body starts in the file.
 *
 * The same split {@link module:engine/helpers.parseMarkdownFile} makes, without
 * parsing the YAML: this check has no use for the frontmatter's *values*, and
 * reading them would make an unparseable note silently unscanned.
 *
 * @param {string} content - The whole file.
 * @param {string} file - Its path, for the finding.
 * @returns {[string, string, {bodyLine: number, bodyColumn: number}]} The
 *   arguments {@link checkImages} takes.
 */
function bodyOf(content, file) {
    const match = splitFrontmatter(content);
    if (!match) return [content, file, { bodyLine: 1, bodyColumn: 1 }];

    const raw = match.body;
    const body = raw.trim();
    const bodyStart = content.length - raw.length + (raw.length - raw.trimStart().length);
    const before = content.slice(0, bodyStart);
    return [
        body,
        file,
        {
            bodyLine: before.split("\n").length,
            bodyColumn: bodyStart - before.lastIndexOf("\n"),
        },
    ];
}

/**
 * Walk a content tree and report every image it cannot render as authored.
 *
 * Its own walk, like the icon and HTML checks beside it, so all three stay
 * leaves with nothing imported between them.
 *
 * A finding names its file **relative to the working directory**, which is
 * where a reader is standing and what `formatDiagnostic` emits. The content
 * root is where the walk starts, not what a path is measured from.
 *
 * @param {string} contentBase - Root of the content tree.
 * @param {object} [opts]
 * @param {readonly string[]} [opts.skipDirectories] - Directory names to ignore
 *   in addition to the dot-directories always skipped.
 * @param {object} [opts.config] - The resolved build configuration, passed to
 *   {@link checkImages} so an address is held to the Foundry surface too.
 * @param {Map<string, {raw: string}>} [opts.sources] - Exact captured source strings; omitted, walks and reads the tree.
 * @returns {{findings: Array<{file: string, line: number, column: number|undefined,
 *   severity: "error", message: string}>, files: number}} The findings, and how
 *   many files were read.
 */
export function lintContentImages(contentBase, { skipDirectories = [], config, sources } = {}) {
    const skip = new Set(skipDirectories);
    /** @type {Array<{file: string, line: number, column: number|undefined, severity: "error", message: string}>} */
    const findings = [];
    let files = 0;
    if (sources) {
        for (const [full, content] of capturedSources(
            contentBase,
            sources,
            skipDirectories,
            new Set([".md", ".markdown"]),
        )) {
            files++;
            const [body, rel, at] = bodyOf(content, path.relative(process.cwd(), full));
            findings.push(...checkImages(body, rel, { ...at, config }));
        }
        return { findings, files };
    }

    /** @param {string} dir - Directory to descend into. */
    const walk = (dir) => {
        /** @type {import("node:fs").Dirent[]} */
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            if (entry.name.startsWith(".") || skip.has(entry.name)) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
                continue;
            }
            if (!/\.(md|markdown)$/i.test(entry.name)) continue;
            let content;
            try {
                content = fs.readFileSync(full, "utf8");
            } catch {
                continue;
            }
            files += 1;
            const [body, rel, at] = bodyOf(content, path.relative(process.cwd(), full));
            findings.push(...checkImages(body, rel, { ...at, config }));
        }
    };

    walk(contentBase);
    return { findings, files };
}

/**
 * Rewrite every block image in a body into the figure the website publishes.
 *
 * **The directive is resolved before the markdown is parsed.** A `{…}`
 * directive left in the body would reach the page as its own literal braces: a
 * block-attribute parser would accept `style` and `id` alongside the closed
 * vocabularies, which is the injection surface this rule exists to avoid. So
 * the directive is resolved here, into markup the renderer passes through.
 *
 * An image whose directive does not parse is left exactly as written, so the
 * page shows the braces and the lint says why — the same visible degradation an
 * unknown icon name gets.
 *
 * Call this **inside** {@link module:engine/code-fences.protectCode}: an image
 * in a fence is an example of one.
 *
 * @param {string} body - The note's markdown.
 * @param {(src: string) => string} [resolveSrc] - Translates an authored
 *   pathname into the address this surface serves. The default is the identity,
 *   for a caller rendering the format rather than publishing it.
 * @param {(src: string) => {type?: string, role?: string, width?: number|"", height?: number|""}|undefined}
 *   [lookupAsset] - What the resolved asset record says about the address, as
 *   authored — before `resolveSrc` translates it. The default answers nothing,
 *   which is what an address resolving to no asset record gets anyway.
 * @returns {string} The same body, with each block image as a `<figure>`.
 */
export function renderImageFigures(body, resolveSrc = (src) => src, lookupAsset = () => undefined) {
    const text = String(body ?? "");
    let out = "";
    let last = 0;
    for (const image of imagesIn(text)) {
        if (!image.block || imageSourceProblem(image.src) || image.title) continue;
        const { classes, size, float, problems } = parseImageDirective(image.directive);
        if (problems.length) continue;
        out += text.slice(last, image.index);
        const asset = lookupAsset(image.src);
        out += imageFigureHtml({
            src: resolveSrc(image.src),
            alt: image.alt,
            classes,
            size,
            float,
            role: asset?.role,
            width: asset?.width,
            height: asset?.height,
        });
        last = image.index + image.length;
    }
    return out + text.slice(last);
}

/**
 * A markdown-it plugin that reads an image's directive and renders its figure.
 *
 * **A core rule, not an inline one.** markdown-it's own `image` rule consumes
 * `![alt](src)` and leaves `{float=top-left}` behind as text, and a rule
 * running before it would have to re-implement link parsing to find the brace.
 * Reading the token stream afterwards costs one pass and re-implements nothing.
 *
 * Two things happen to a paragraph holding one image and nothing else: the
 * directive is lifted off the text token that follows it, and the paragraph's
 * own tokens are hidden, so the figure is a block rather than a `<figure>`
 * nested inside a `<p>`. The Typst renderer reads the same `meta`, which is
 * what keeps the book and the two HTML surfaces honouring one statement.
 *
 * An image whose directive does not parse keeps its braces and renders as its
 * own literal text, which is how the author sees the mistake without reading a
 * log.
 *
 * @param {(src: string) => string} [resolveSrc] - Translates an authored
 *   address into the one this surface serves. Foundry is handed the path inside
 *   the install; a renderer that resolves the address itself — the book stages
 *   its own copy — passes nothing and gets the address as authored.
 * @param {(src: string, env?: any) => {type?: string, role?: string, width?: number|"", height?: number|""}|undefined}
 *   [lookupAsset] - What the resolved asset record says about the address, as
 *   authored — before `resolveSrc` runs. The default answers nothing, which is
 *   what an address resolving to no asset record gets anyway.
 * @returns {(md: object) => void} A markdown-it plugin.
 */
export function imagePlugin(resolveSrc = (src) => src, lookupAsset = () => undefined) {
    return (md) => {
        /** @type {any} */ (md).core.ruler.push("heroiclands_image", (state) => {
            attachImageDirectives(state.tokens);
        });
        const base = /** @type {any} */ (md).renderer.rules.image;
        /** @type {any} */ (md).renderer.rules.image = (
            /** @type {any[]} */ tokens,
            /** @type {number} */ idx,
            /** @type {any} */ options,
            /** @type {any} */ env,
            /** @type {any} */ self,
        ) => {
            const token = tokens[idx];
            if (!token.meta?.block) return base(tokens, idx, options, env, self);
            const src = token.attrGet("src") ?? "";
            const asset = lookupAsset(src, env);
            return `${imageFigureHtml({
                src: resolveSrc(src),
                alt: token.content ?? "",
                classes: token.meta.classes,
                size: token.meta.size,
                float: token.meta.float,
                role: asset?.role,
                width: asset?.width,
                height: asset?.height,
            })}\n`;
        };
    };
}

/**
 * Mark every paragraph that is one image, and lift its directive onto it.
 *
 * @param {any[]} tokens - A markdown-it block token stream.
 * @returns {void}
 */
function attachImageDirectives(tokens) {
    for (let i = 0; i + 2 < tokens.length; i += 1) {
        if (tokens[i].type !== "paragraph_open") continue;
        if (tokens[i + 1].type !== "inline") continue;
        if (tokens[i + 2].type !== "paragraph_close") continue;

        const children = tokens[i + 1].children ?? [];
        const meaningful = children.filter(
            (/** @type {any} */ child) => child.type !== "text" || child.content.trim(),
        );
        const image = meaningful[0];
        if (!image || image.type !== "image") continue;

        // At most one thing may follow the image, and only if it is the
        // directive: anything else means the paragraph holds prose too.
        const trailing = meaningful[1];
        if (meaningful.length > 2) continue;
        let directive = "";
        if (trailing) {
            if (trailing.type !== "text") continue;
            const brace = /^\{[^}\n]*\}/.exec(trailing.content);
            if (!brace || trailing.content.slice(brace[0].length).trim()) continue;
            directive = brace[0];
        }

        const { classes, size, float, problems } = parseImageDirective(directive);
        // Not ours to consume: leaving the braces in place is what makes an
        // unrecognised value visible on the page instead of passing as ordinary.
        if (problems.length) continue;

        image.meta = { ...(image.meta ?? {}), block: true, classes, size, float };
        if (trailing) trailing.content = trailing.content.slice(directive.length);
        // The figure is a block, so the paragraph that held it renders nothing.
        tokens[i].hidden = true;
        tokens[i + 2].hidden = true;
    }
}
