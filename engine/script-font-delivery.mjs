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
 * **Delivering the consumer's faces to each target.** A consumer's fonts are
 * the zip it pins under `fonts`, or else an installed `@heroiclands/fonts`
 * (see {@link module:engine/script-fonts}). A consumer that sets text in one of
 * their faces, with `font=` or by a encoding document's `data.font`, gets the
 * fonts on the site, in the Foundry module and in its books. A consumer whose
 * Rómandon face its fonts register as a text face (see
 * {@link module:engine/romandon-face}), and whose notes have at least one run a
 * target's renderer selects by the Rómandon rule (see
 * {@link module:engine/romandon} and {@link romandonSelected}), gets that face
 * on that target the same way. Without fonts, or with neither, nothing ships
 * and nothing links to it.
 *
 * Every decision point reads the same input: the notes under the content tree
 * outside `skipDirectories`, from a session's captured sources or from disk.
 * The manifest, the Foundry stage, the site and the book therefore agree on
 * what ships while the notes are unchanged.
 *
 * - **Site and Foundry** receive `fonts.css`, listing only the WOFF2 sources,
 *   the WOFF2 files, `LICENSE`, and the Rómandon face's WOFF2 files and
 *   licence; the stylesheet ends with the face's `.rmn` rule.
 * - **Books** search the package's `fonts/` directory and its subdirectories,
 *   which hold the TTFs.
 *
 * @module
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import YAML from "yaml";

import { baseStyleLayer } from "./base-styles.mjs";
import { createRenderer } from "./content-render.mjs";
import { scanRuns } from "./content-scripts.mjs";
import { walkMarkdownFiles } from "./helpers.mjs";
import { ROMANDON_CLASS, romandonPageSelection, romandonSelection } from "./romandon.mjs";
import { loadForeignIndexes } from "./metadata-index.mjs";
import {
    romandonFace,
    romandonFaceFiles,
    romandonFaceFindings,
    romandonTargetStylesheet,
} from "./romandon-face.mjs";
import { FONTS_MANIFEST, resolveScriptFonts } from "./script-fonts.mjs";

/**
 * Where the files land in the staged Foundry module, relative to its root.
 *
 * @type {string}
 */
export const STAGED_FONTS_DIR = "fonts/heroiclands";

/**
 * Where the files land in the site's static tree, beneath a directory per
 * version.
 *
 * @type {string}
 */
export const SITE_FONTS_DIR = "fonts/heroiclands";

/** The stylesheet the fonts package publishes at its root. */
const STYLESHEET = "fonts.css";

/** The licence the fonts package publishes at its root. */
const LICENSE = "LICENSE";

/**
 * The part of a resolved configuration delivery reads.
 *
 * @typedef {object} DeliveryConfig
 * @property {string} [rootDir] - The consuming package's root.
 * @property {{content?: string}} [paths] - Where its notes are; relative to
 *   `rootDir` unless absolute.
 * @property {readonly string[]} [skipDirectories] - Directories the walk of
 *   its notes leaves out.
 * @property {Readonly<Record<string, {tag: string}>>} [languages] - Its languages.
 * @property {{face: string, sizes: Readonly<Record<string, number>>}} [romandon] -
 *   Its Rómandon face.
 */

/**
 * What a build has found about its notes, by question, for each content
 * session. A session's captured sources do not change, so its answers hold
 * for its life and end with it.
 *
 * @type {WeakMap<object, Map<string, unknown>>}
 */
const sessionAnswers = new WeakMap();

/**
 * What has been found about a configuration's notes without a session, by
 * question, each with the stamp of the notes it was read from. An answer is
 * read again once a note is added, removed or written, so a server that
 * rebuilds with one configuration never serves a stale one.
 *
 * @type {WeakMap<object, Map<string, {stamp: string, value: unknown}>>}
 */
const configAnswers = new WeakMap();

/** A note's frontmatter block. */
const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * The notes delivery reads: every Markdown file under the content tree,
 * leaving out the directories `skipDirectories` names, as the content index
 * and the renderers do.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources.
 * @returns {string[]} The files, in walk order; empty without a content tree.
 */
function noteFiles(config, session) {
    const content =
        config.paths?.content && config.rootDir ?
            path.resolve(config.rootDir, config.paths.content)
        :   undefined;
    if (!content || !fs.existsSync(content)) return [];
    const skipDirectories = config.skipDirectories ?? session?.skipDirectories ?? [];
    return [...walkMarkdownFiles(content, { skipDirectories })];
}

/**
 * A note's text: the captured source when a session holds it, else the file.
 *
 * @param {string} file - The note's file.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources.
 * @returns {string} The note's text.
 */
function noteSource(file, session) {
    return session?.sources.get(file)?.raw ?? fs.readFileSync(file, "utf8");
}

/**
 * A stamp of the notes' files: each one's path, size and modification time.
 *
 * @param {string[]} files - The files.
 * @returns {string} The stamp; it differs once a file is added, removed or
 *   written.
 */
function notesStamp(files) {
    const hash = crypto.createHash("sha256");
    for (const file of files) {
        const stat = fs.statSync(file);
        hash.update(`${file}\0${stat.size}\0${stat.mtimeMs}\n`);
    }
    return hash.digest("hex");
}

/**
 * One answer about the notes, found once per session, or once per state of
 * the notes without one.
 *
 * @template T
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./content-session.mjs").ContentSession|undefined} session - Captured sources.
 * @param {string} question - What is asked, which keys the answer.
 * @param {(files: string[]) => T} find - Finds the answer from the notes' files.
 * @returns {T} The answer.
 */
function remembered(config, session, question, find) {
    if (session) {
        let answers = sessionAnswers.get(session);
        if (!answers) sessionAnswers.set(session, (answers = new Map()));
        if (!answers.has(question)) answers.set(question, find(noteFiles(config, session)));
        return /** @type {T} */ (answers.get(question));
    }
    const files = noteFiles(config);
    const stamp = notesStamp(files);
    let answers = configAnswers.get(config);
    if (!answers) configAnswers.set(config, (answers = new Map()));
    const known = answers.get(question);
    if (known?.stamp === stamp) return /** @type {T} */ (known.value);
    const value = find(files);
    answers.set(question, { stamp, value });
    return value;
}

/**
 * The face an encoding document names in `data.font`, where it is installed.
 *
 * @param {string} source - The note's file.
 * @param {import("./script-fonts.mjs").ScriptFonts} installed - The fonts package.
 * @param {import("./content-session.mjs").ContentNoteSource} [parsed] - The
 *   note as the content session already parsed it.
 * @returns {string|undefined} The face's slug.
 */
function encodingNoteFace(source, installed, parsed) {
    const yaml = FRONTMATTER.exec(source)?.[1];
    if (yaml === undefined) return undefined;
    let fm;
    try {
        fm = parsed ? parsed.frontmatter : YAML.parse(yaml);
    } catch {
        return undefined;
    }
    if (fm?.type !== "doc" || !fm.data?.mappings || !fm.data?.rules) return undefined;
    const font = fm.data?.font;
    return typeof font === "string" && installed.faces.has(font) ? font : undefined;
}

/**
 * The faces the package's notes set text in, read from the notes
 * themselves: every note that writes `font=` is scanned for its runs, and
 * encoding documents supply the fonts their encoded runs infer.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./script-fonts.mjs").ScriptFonts} installed - The fonts package.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources when staging within a content build.
 * @returns {ReadonlySet<string>} The slugs of the faces used.
 */
export function facesUsed(config, installed, session) {
    return remembered(config, session, `faces:${installed.root}`, (files) => {
        const used = new Set();
        const ctx = { languages: config.languages ?? {}, faces: installed.faces };
        for (const file of files) {
            const source = noteSource(file, session);
            if (/^\s*font:/m.test(source)) {
                const face = encodingNoteFace(source, installed, session?.parsed.get(file));
                if (face) used.add(face);
            }
            if (!/\bfont=/.test(source)) continue;
            const body = source.replace(FRONTMATTER, (frontmatter) =>
                frontmatter.replace(/[^\r\n]/g, " "),
            );
            for (const run of scanRuns(body, ctx).runs)
                if (run.font !== undefined && installed.faces.has(run.font)) used.add(run.font);
        }
        return /** @type {ReadonlySet<string>} */ (used);
    });
}

/**
 * The target a face is delivered to.
 *
 * @typedef {"site"|"foundry"|"book"} DeliveryTarget
 */

/**
 * The renderer each target applies the Rómandon rule with.
 *
 * @type {Readonly<Record<DeliveryTarget, import("./content-render.mjs").RendererTarget>>}
 */
const TARGET_RENDERER = Object.freeze({ site: "web", foundry: "foundry", book: "book" });

/**
 * Each target's renderer, built once.
 *
 * @type {Map<DeliveryTarget, import("./content-render.mjs").Renderer>}
 */
const renderers = new Map();

/**
 * Text that can hold a marked or classed span: a `.name` or `.rmn` attribute,
 * or a raw tag's `class` naming either.
 */
const MARKED = /\.(?:name|rmn)\b|\bclass\s*=\s*["']?[^"'>]*\b(?:name|rmn)\b/;

/** A raw tag that carries the Rómandon class. */
const CLASSED_TAG = new RegExp(`\\sclass\\s*=\\s*["']?[^"'>]*\\b${ROMANDON_CLASS}\\b`);

/**
 * Whether a token, or any token inside it, is a selected Rómandon run.
 *
 * @param {any} token - A markdown-it token.
 * @returns {boolean} Whether it opens a run, carries the class, or is a raw
 *   tag that carries it.
 */
function selectsRun(token) {
    if (token.type === "romandon_open") return true;
    if ((token.attrGet?.("class") ?? "").split(/\s+/).includes(ROMANDON_CLASS)) return true;
    if (token.type === "html_inline" && CLASSED_TAG.test(token.content)) return true;
    return (token.children ?? []).some(selectsRun);
}

/**
 * Whether a target's renderer selects a run in a note's body: the body goes
 * through the stages the target sets it with, verse divs, raw HTML and code
 * included, and the Rómandon rule is applied to what they leave.
 *
 * @param {string} body - The note's body.
 * @param {import("./romandon.mjs").RomandonSelection} selection - The forms.
 * @param {DeliveryTarget} target - The target.
 * @returns {boolean} Whether a run is selected; true when the body cannot be
 *   read, so a face is never missing where it is applied.
 */
function selectsInBody(body, selection, target) {
    let renderer = renderers.get(target);
    if (!renderer) renderers.set(target, (renderer = createRenderer(TARGET_RENDERER[target])));
    try {
        const text = target === "book" ? body : renderer.prepare(body, {});
        return renderer.md.parse(text, { romandon: selection }).some(selectsRun);
    } catch {
        return true;
    }
}

/**
 * The string values of a note's frontmatter, at any depth.
 *
 * @param {unknown} value - The parsed frontmatter, or a value within it.
 * @returns {string[]} The strings, in document order.
 */
function frontmatterTexts(value) {
    if (typeof value === "string") return [value];
    if (Array.isArray(value)) return value.flatMap(frontmatterTexts);
    if (value && typeof value === "object") return Object.values(value).flatMap(frontmatterTexts);
    return [];
}

/**
 * Whether a target applies the Rómandon rule to at least one run of the
 * package's notes.
 *
 * - **A package that declares a form, cites a word or configures a language
 *   other than English** selects a run. The build adds text to notes before
 *   the rule is applied: the generated sections list notes by their names and
 *   the tables set fields, so a declared form can be selected in text no
 *   authored body holds.
 * - **Any other package** selects only a marked span, `.name`, or a span
 *   already classed `rmn`. Each note's body is set by the target's own
 *   renderer, so a span in a verse div or a code block is not selected. Each
 *   string value of a note's frontmatter is set the same way, since a table
 *   can set that field on a page; frontmatter that cannot be parsed counts
 *   as selected wherever its text holds a mark.
 *
 * The forms come from each note's frontmatter, so every caller, with a session
 * or without, reads the same notes. Notes under `skipDirectories` are not
 * read.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources.
 * @param {DeliveryTarget} [target] - The target whose renderer is applied.
 * @returns {boolean} Whether a run is selected; false without a content tree.
 */
export function romandonSelected(config, session, target = "site") {
    return remembered(config, session, `romandon:${target}`, (files) => {
        const notes = files.map((file) => {
            const source = noteSource(file, session);
            const yaml = FRONTMATTER.exec(source)?.[1];
            const parsed = session?.parsed.get(file);
            let frontmatter = null;
            try {
                frontmatter =
                    yaml === undefined ? null
                    : parsed ? parsed.frontmatter
                    : YAML.parse(yaml);
            } catch {
                frontmatter = null;
            }
            return { yaml: yaml ?? "", frontmatter, body: source.replace(FRONTMATTER, "") };
        });
        const records = notes
            .map((note) => note.frontmatter)
            .filter((frontmatter) => frontmatter && typeof frontmatter === "object");
        const selection = romandonSelection(records, config.languages);
        if (selection.forms.size || selection.words.size || selection.tongues.size) return true;
        const foreign =
            session?.foreign ??
            loadForeignIndexes(config, [config.contentPackage], undefined, {
                references: false,
            });
        if (
            notes.some(
                ({ body }) =>
                    romandonPageSelection(selection, body, config.contentPackage, foreign.index)
                        .forms.size,
            )
        )
            return true;
        const selects = (text) => MARKED.test(text) && selectsInBody(text, selection, target);
        return notes.some(
            ({ yaml, frontmatter, body }) =>
                (frontmatter === null ?
                    MARKED.test(yaml)
                :   frontmatterTexts(frontmatter).some(selects)) || selects(body),
        );
    });
}

/**
 * What this consumer is to ship of the installed package.
 *
 * @typedef {object} Delivery
 * @property {import("./script-fonts.mjs").ScriptFonts} installed - The package.
 * @property {boolean} scripts - Whether a note sets text in one of its script
 *   faces, so the script faces' files ship.
 * @property {import("./romandon-face.mjs").TextFace|undefined} romandon - The
 *   registered Rómandon face, whose files ship when the target selects a
 *   Rómandon run in the notes.
 */

/**
 * The installed package, when this consumer is to ship it to a target.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./content-session.mjs").ContentSession|undefined} session - Captured sources.
 * @param {DeliveryTarget} target - The target.
 * @returns {Delivery|undefined} What ships, or `undefined` without a root, an
 *   install, a manifest, or either a note that sets text in one of its faces
 *   or a registered Rómandon face with a run the target selects.
 */
function delivered(config, session, target) {
    if (!config?.rootDir) return undefined;
    const installed = resolveScriptFonts(config.rootDir, config);
    if (!installed?.manifest) return undefined;
    const scripts = facesUsed(config, installed, session).size > 0;
    const face = romandonFace(config, installed);
    const romandon = face && romandonSelected(config, session, target) ? face : undefined;
    return scripts || romandon ? { installed, scripts, romandon } : undefined;
}

/**
 * The Rómandon face this consumer ships, which its books set.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources.
 * @returns {import("./romandon-face.mjs").TextFace|undefined} The registered
 *   face, or `undefined` when it is not registered or the book's renderer
 *   selects no Rómandon run in the notes.
 */
export function deliveredRomandonFace(config, session) {
    return delivered(config, session, "book")?.romandon;
}

/**
 * The files of a delivery a target receives, as paths relative to the fonts
 * package root.
 *
 * @param {Delivery} shipped - What ships.
 * @param {string[]} formats - The font formats the target uses: `woff2`, `ttf`.
 * @returns {{root: string, version: string, files: string[]}} The files, sorted.
 */
function deliveryFiles(shipped, formats) {
    const { installed } = shipped;
    const fontsDir = path.join(installed.root, "fonts");
    const fonts =
        shipped.scripts && fs.existsSync(fontsDir) ?
            fs
                .readdirSync(fontsDir, { withFileTypes: true })
                .filter(
                    (entry) =>
                        entry.isFile() &&
                        formats.some((format) => entry.name.endsWith(`.${format}`)),
                )
                .map((entry) => `fonts/${entry.name}`)
        :   [];
    const face = shipped.romandon ? romandonFaceFiles(shipped.romandon, formats) : [];
    const files = [...new Set([STYLESHEET, LICENSE, ...fonts, ...face])].filter((file) =>
        fs.existsSync(path.join(installed.root, file)),
    );
    return { root: installed.root, version: installed.version, files: files.sort() };
}

/**
 * The files a target receives, as paths relative to the fonts package root.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {string[]} formats - The font formats the target uses: `woff2`, `ttf`.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources when staging within a content build.
 * @param {DeliveryTarget} [target] - The target the files are for.
 * @returns {{root: string, version: string, files: string[]}|undefined} The
 *   files, sorted: `fonts.css`, `LICENSE`, every file directly in `fonts/` of
 *   a listed format when a note sets text in a script face, and the Rómandon
 *   face's licence and files of a listed format when the target selects a
 *   Rómandon run in the notes. `undefined` when the consumer ships none.
 */
export function scriptFontFiles(config, formats, session, target = "foundry") {
    const shipped = delivered(config, session, target);
    return shipped ? deliveryFiles(shipped, formats) : undefined;
}

/**
 * The source list of a `src` declaration, split at its top-level commas.
 *
 * @param {string} list - The value, without `src:` and the closing `;`.
 * @returns {string[]} The sources, each with its leading whitespace.
 */
function splitSources(list) {
    const out = [];
    let depth = 0;
    let quote = "";
    let start = 0;
    for (let i = 0; i < list.length; i++) {
        const char = list[i];
        if (quote) {
            if (char === "\\") i++;
            else if (char === quote) quote = "";
        } else if (char === '"' || char === "'") quote = char;
        else if (char === "(") depth++;
        else if (char === ")") depth--;
        else if (char === "," && depth === 0) {
            out.push(list.slice(start, i));
            start = i + 1;
        }
    }
    out.push(list.slice(start));
    return out;
}

/** A source's `url(…)` address, unquoted, or `undefined` for a `local(…)`. */
const sourceUrl = (source) => {
    const match = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/u.exec(source);
    return match ? (match[1] ?? match[2] ?? match[3]).replace(/^\.\//u, "") : undefined;
};

/**
 * The fonts package's stylesheet as a target stages it: each `@font-face`
 * `src` lists only the files staged beside it, so no browser asks for a
 * format the target does not carry. A `local(…)` source stays, and a face
 * left with no source is dropped.
 *
 * @param {string} css - The stylesheet as the package publishes it.
 * @param {ReadonlySet<string>} staged - The staged files, relative to the
 *   stylesheet: `fonts/SemaronKuriale-Regular.woff2`.
 * @returns {string} The stylesheet to stage.
 */
export function stagedStylesheet(css, staged) {
    return css.replace(/@font-face\s*\{[^}]*\}(?:[ \t]*\r?\n)?/gu, (face) => {
        let empty = false;
        const kept = face.replace(/(\bsrc\s*:)([^;}]*)(;?)/u, (_all, key, list, end) => {
            const sources = splitSources(list).filter((source) => {
                const url = sourceUrl(source);
                return url === undefined ? source.trim() !== "" : staged.has(url);
            });
            if (!sources.length) empty = true;
            return `${key} ${sources.map((source) => source.trim()).join(", ")}${end}`;
        });
        return empty ? "" : kept;
    });
}

/**
 * Copy the delivered files into a directory, keeping their relative layout so
 * the stylesheet's `url("fonts/…")` resolves from where it lands. The
 * stylesheet is rewritten by {@link stagedStylesheet} to name only the files
 * copied with it, and ends with the Rómandon face's `.rmn` rule for the
 * target when the face ships.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {string} dest - The directory to fill; created when there is
 *   something to put in it.
 * @param {string[]} formats - The font formats the target uses.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources when staging within a content build.
 * @param {"site"|"foundry"} [target] - The target the files are staged for,
 *   which decides whether the face ships and the `.rmn` rule's size.
 * @returns {number} How many files were written; 0 when the consumer ships none.
 */
export function copyScriptFonts(config, dest, formats, session, target = "foundry") {
    const shipped = delivered(config, session, target);
    if (!shipped) return 0;
    const found = deliveryFiles(shipped, formats);
    const staged = new Set(found.files);
    const romandon =
        shipped.romandon ? romandonTargetStylesheet(config, target, shipped.installed) : "";
    for (const file of found.files) {
        const to = path.join(dest, file);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (file === STYLESHEET) {
            const css = stagedStylesheet(
                fs.readFileSync(path.join(found.root, file), "utf8"),
                staged,
            );
            fs.writeFileSync(to, romandon ? `${css.replace(/\n*$/u, "\n")}\n${romandon}` : css);
        } else fs.copyFileSync(path.join(found.root, file), to);
    }
    return found.files.length;
}

/**
 * Whether the package ships what its manifest and stylesheet promise: the
 * stylesheet, the licence, every file the manifest lists for its script
 * faces, and the Rómandon face's licence and files when it ships; and whether the
 * configured Rómandon face is one it registers.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @param {import("./content-session.mjs").ContentSession} [session] - Captured sources when staging within a content build.
 * @param {"site"|"foundry"} [target] - The target the files are staged for.
 * @returns {{rule: string, file: string, severity: "error", message: string}[]}
 *   The refusal of an unregistered Rómandon face, then one finding per
 *   missing file, located at the manifest; empty when the face is in order and
 *   the consumer ships none.
 */
export function checkScriptFonts(config, session, target = "foundry") {
    const refusals = config?.rootDir ? romandonFaceFindings(config) : [];
    const shipped = delivered(config, session, target);
    if (!shipped) return refusals;
    const { installed } = shipped;
    const manifest = path.join(installed.root, FONTS_MANIFEST);
    const wanted = new Set([STYLESHEET, LICENSE]);
    for (const entry of installed.manifest?.families ?? []) {
        for (const format of ["woff2", "ttf"]) {
            const file = entry.files?.[format];
            if (file) wanted.add(file);
        }
    }
    if (shipped.romandon)
        for (const file of romandonFaceFiles(shipped.romandon, ["woff2", "ttf"])) wanted.add(file);
    const missing = [...wanted]
        .filter((file) => !fs.existsSync(path.join(installed.root, file)))
        .map((file) => ({
            rule: "script-font.file-missing",
            file: manifest,
            severity: /** @type {const} */ ("error"),
            message:
                `${installed.source} does not ship \`${file}\`, ` +
                "which the package's fonts depend on",
        }));
    return [...refusals, ...missing];
}

/**
 * The site param naming the stylesheet, relative to the site root.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @returns {string|undefined} The versioned address, or `undefined` when the
 *   site ships no fonts.
 */
export function siteFontsParam(config) {
    const found = scriptFontFiles(config, ["woff2"], undefined, "site");
    return found ? `${SITE_FONTS_DIR}/${found.version}/${STYLESHEET}` : undefined;
}

/**
 * The directory under the site's static tree that holds this version's fonts.
 *
 * @param {string} version - The fonts package's version.
 * @returns {string} The POSIX path, relative to the static tree.
 */
export function siteFontsDestination(version) {
    return `${SITE_FONTS_DIR}/${version}`;
}

/**
 * The manifest `styles`, with the fonts' stylesheet named after the base sheet.
 *
 * @param {object} options
 * @param {unknown} options.styles - The `styles` so far, base sheet included.
 * @param {"system"|"module"} options.artifact - Which artifact is shipped.
 * @param {boolean} options.delivered - Whether the module carries the fonts.
 * @returns {unknown} The `styles` to emit.
 */
export function withScriptFontStyle({ styles, artifact, delivered: carried }) {
    if (!carried) return styles;
    const list = Array.isArray(styles) ? styles : [];
    const src = `${STAGED_FONTS_DIR}/${STYLESHEET}`;
    const names = (entry) => (typeof entry === "string" ? entry : entry?.src);
    if (list.some((entry) => names(entry) === src)) return list;
    const entry = { src, layer: baseStyleLayer(artifact) };
    const baseAt = list.findIndex((item) => names(item) === "styles/package-build-base.css");
    return [...list.slice(0, baseAt + 1), entry, ...list.slice(baseAt + 1)];
}

/**
 * The directory of TTFs a book's compiler searches, with its subdirectories,
 * where the Rómandon face is when it ships.
 *
 * @param {DeliveryConfig} config - The resolved configuration.
 * @returns {string|undefined} The package's `fonts/` directory, or `undefined`
 *   when the consumer ships no fonts.
 */
export function typstScriptFontPath(config) {
    const shipped = delivered(config, undefined, "book");
    return shipped ? path.join(shipped.installed.root, "fonts") : undefined;
}
