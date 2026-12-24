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
 * Shared helpers for the pack compilers in `packages/package-build/`.
 *
 * The HeroicLands vault is authoritative for compendium item data. Pack
 * compilers walk the vault, read markdown files with YAML frontmatter, and
 * emit Foundry-compatible JSON. These helpers handle the common shape:
 * markdown parsing, frontmatter access (including the nested `sohl:` block),
 * filename generation, and slug normalization.
 *
 * Not a standalone script — a shared helper module imported by the pack
 * generation orchestrator and compilers (generate.mjs, items.mjs,
 * journals.mjs, actors.mjs).
 */

import { createRenderer } from "./content-render.mjs";
import { buildReferenceTargets } from "./reference-targets.mjs";
import { standingsDigest } from "./standings.mjs";
import { currencyDigest } from "./currencies.mjs";
import { settlementNoteAddress } from "./settlement-tables.mjs";

import { decodeNoteAddresses } from "./note-addresses.mjs";
import { positionOfYamlPath } from "./diagnostics.mjs";
import { completeAddress, renderAddress } from "./address.mjs";
import { encodeAddresses } from "./address-values.mjs";
import fs from "fs";
import crypto from "crypto";
import path from "path";
import yaml from "yaml";
import unidecode from "unidecode";
import { imagesIn } from "./content-images.mjs";
import { embedRole, resolveEmbeds } from "./content-embeds.mjs";
import { collectAssetRecords } from "./asset-index.mjs";
import { assetImageInfoByPathname } from "./art-fields.mjs";
import {
    assetPathnameKey,
    foundryAddressFinding,
    foundryAddressProblem,
    pathnameFinding,
    pathnameProblem,
    resolvePathname,
} from "./pathnames.mjs";
import log from "loglevel";

import { loadPackConfig } from "./pack-config.mjs";
import { declaresNoPack, packRouter } from "./pack-router.mjs";
import { contentPackage, foundryPackageId } from "./content-package.mjs";
import { PACKAGE_BASE } from "./content-address.mjs";
import { resolveNoteId } from "./note-ids.mjs";
import { loadForeignIndexes, noContentIndexPackages } from "./metadata-index.mjs";
// The record accessors only — deriving records reaches the pack router and the
// manifest emitter, which reach the compilers, which load this module. Reading
// a record needs none of that.
import { authoredFrontmatter, isAssetRecord, isNoteRecord, noteFile } from "./index-records.mjs";
import { buildWikilinkIndex, convertWikilinks } from "./wikilinks.mjs";
// One vocabulary of link findings, and one message per class, so no two
// builds word the same defect differently.
import { linkFindingMessage } from "./wikilink-syntax.mjs";
import { LINK_REASON_RULES } from "./rules-content-links.mjs";
// The declared tag vocabulary, which is where `draft` is stated. Read
// from there rather than respelt, so the tag and its one reader cannot drift.
import { isGmNote, isDraftNote } from "./note-vocabulary.mjs";
import { DERIVED_PACKED_TYPES, NEVER_PACKED_TYPES } from "./note-claims.mjs";
import { expandContentTables } from "./content-tables.mjs";
import { scanFigures } from "./content-figures.mjs";
import { positionInBody, splitFrontmatter } from "./diagnostics.mjs";
// The pure `sohl:` frontmatter readers live in a leaf module so the item-type
// registry can import them without reaching back through this one.
// Re-exported here so every existing importer keeps its single import path.
import { getFrontmatter } from "./frontmatter.mjs";
export {
    getFrontmatter,
    sohlField,
    folderField,
    resolveCharges,
    resolveSkillAptitudes,
    resolveRelation,
    requireSubType,
    parseValueDesc,
} from "./frontmatter.mjs";

/** @type {Map<string, object>|undefined} */
let localAssetImageInfoCache;

/**
 * The Foundry renderer: the shared configuration of
 * {@link module:engine/content-render.createRenderer} for the `foundry`
 * target.
 *
 * `html: true` is long-standing and load-bearing — notes carry raw blocks — and
 * it is also why {@link module:engine/content-icons} exists rather than an
 * instruction to write `<i class="fa-solid …">` by hand: that would render on
 * the two HTML surfaces and be silently dropped by the third.
 *
 * The icon registry and the image resolvers are read per render, not at import:
 * this constant is built before any configuration is read, and a package's own
 * icons live in the configuration. A tree with none — or a caller with no
 * configuration to find — falls back to the shipped table and to the authored
 * pathname.
 */
const renderer = createRenderer("foundry", {
    icons: () => {
        try {
            return loadPackConfig().icons;
        } catch {
            return undefined;
        }
    },
    // The width and position an image states, honoured as a figure. The
    // vocabularies are closed and need no configuration; the address does, and
    // is resolved per render for the reason the icon registry is — Foundry
    // serves a file from inside the install, so a body image's address is
    // translated by the same rule `img:` follows.
    images: {
        resolveSrc: (src) => {
            // **Reported upstream, never here.** A renderer has no channel to
            // report through, and this one runs inside the very passes whose
            // job is to collect findings — a throw would take the whole lint
            // down and lose every other finding in the tree. So nothing reaches
            // this point unreported: {@link convertNoteWikilinks} refuses a body
            // image with no address inside the install before a compiler renders
            // one, and the address passes report the same pathname with a line
            // and a column. What is left here is a fallback for a caller with no
            // configuration to resolve against, where the authored pathname is
            // the most honest thing to emit.
            try {
                return resolveImg(src, loadPackConfig()) ?? src;
            } catch {
                return src;
            }
        },
        lookupAsset: (src, env) => {
            // A body image is free to write the bare, own-package form,
            // so the address is normalized to the pathname the cache
            // below keys by before it is looked up.
            try {
                const config = env?.runs?.assetConfig ?? loadPackConfig();
                const key = assetPathnameKey(src, config);
                return key ? (env?.runs?.assetInfo ?? localAssetImageInfo()).get(key) : undefined;
            } catch {
                return undefined;
            }
        },
    },
});

/** The Foundry renderer's parser, for callers that parse or render a fragment. */
export const md = renderer.md;

/**
 * The pictures this package's own tree ships, by the pathname their address
 * resolves to — read lazily and cached for the process, exactly as
 * {@link loadPackConfig} is, since one compile reads one tree once.
 *
 * **Local only.** A picture embedded from a dependency carries no role or
 * pixel size here: fetching a foreign package's own asset index to size one
 * inline Foundry image is a cost this lazy cache does not pay, and the
 * picture simply draws at the medium's ordinary size, as it always has.
 *
 * @returns {Map<string, {type: string, role?: string, width: number|"", height: number|""}>}
 */
function localAssetImageInfo() {
    if (localAssetImageInfoCache) return localAssetImageInfoCache;
    try {
        const config = loadPackConfig();
        const records = collectAssetRecords(config.paths.assets, {
            contentPackage: config.contentPackage,
            problems: [],
        });
        localAssetImageInfoCache = assetImageInfoByPathname(records);
    } catch {
        localAssetImageInfoCache = new Map();
    }
    return localAssetImageInfoCache;
}

/**
 * Render a note body with Foundry's named-block markup.
 *
 * @param {string} body - The body, tables expanded and wikilinks resolved.
 * @param {Array<{id: string, label: string}>} [figures] - Labels assigned by
 *   a note-wide scan, matched by id — see
 *   {@link module:engine/content-figures.renderFigureBlocks}.
 * @param {Map<string, number>} [footnoteNumbers] - Shared across the note.
 * @param {string} [docId] - Threaded into footnote anchors.
 * @param {(address: string) => string|undefined} [resolveRole] - From a
 *   picture's address to the role its asset declares — see
 *   {@link module:engine/content-figures.scanFigures}.
 * @param {import("./content-scripts.mjs").RunContext} [runs] - The package's
 *   languages, faces and maps. Given, text marked with `lang=`, `font=` and
 *   `enc=` is rewritten first, so it is tagged for its language, mapped and
 *   set in its font.
 * @param {{foundryJournal?: boolean}} [options] - Mark mixed UUID labels for journal views.
 * @returns {string} The rendered HTML.
 */
export function renderFoundryMarkdown(
    body,
    figures,
    footnoteNumbers,
    docId,
    resolveRole,
    runs,
    { foundryJournal = false } = {},
) {
    return renderer.render(body, {
        runs,
        figures,
        resolveRole,
        footnoteNumbers,
        docId,
        foundryJournal,
    });
}

/**
 * Parses a markdown file with LF or CRLF YAML frontmatter delimiters.
 *
 * Returns `{ frontmatter, body, description, bodyLine, bodyColumn, raw }` where
 * `body` is the trimmed raw markdown after the frontmatter block, and
 * `description` is `body` rendered to HTML. The full source is retained as
 * `raw` for diagnostic locations. `bodyLine` / `bodyColumn` are the
 * 1-based **file** position of the body's first character, which is what turns
 * an offset within `body` into a position a diagnostic can name — see
 * {@link positionInBody}. If the file has no frontmatter block, returns
 * `{ frontmatter: null, body: "", description: "", raw }` and no
 * position: there is no body to have one.
 * @param {string} filePath - Markdown file to read.
 * @param {object} [opts]
 * @param {object} [opts.addressContext] - Address defaults for decoded fields.
 * @param {string} [opts.raw] - Exact captured source; omitted, reads the file.
 * @param {boolean} [opts.renderDescription=true] - Render the body's HTML description.
 *   False leaves `description` empty for readers that only use authored text.
 * @returns {{frontmatter: object|null, body: string, description: string, raw: string,
 *   bodyLine?: number, bodyColumn?: number, parseError?: {message: string,
 *   line?: number, column?: number}}} Parsed note and body position.
 */
export function parseMarkdownFile(
    filePath,
    { addressContext, raw: capturedRaw, renderDescription = true } = {},
) {
    const content = capturedRaw ?? fs.readFileSync(filePath, "utf8");
    const fmMatch = splitFrontmatter(content);
    if (!fmMatch) {
        return { frontmatter: null, body: "", description: "", raw: content };
    }
    let frontmatter;
    try {
        frontmatter = yaml.parse(fmMatch.yaml) || {};
    } catch (err) {
        const firstLine = String(err.message).split("\n", 1)[0];
        const message = firstLine.replace(/ at line \d+, column \d+.*$/, "");
        const location = err.linePos?.[0];
        return {
            frontmatter: null,
            body: "",
            description: "",
            raw: content,
            parseError: {
                message: `YAML parse error: ${message}`,
                ...(Number.isInteger(location?.line) ? { line: location.line + 1 } : {}),
                ...(Number.isInteger(location?.col) ? { column: location.col } : {}),
            },
        };
    }
    if (addressContext) {
        try {
            decodeNoteAddresses(frontmatter, addressContext);
        } catch (error) {
            const position = positionOfYamlPath(fmMatch.yaml, error.keyPath ?? [], {
                key: error.addressKey,
            });
            if (position.line) position.line++;
            error.file = filePath;
            error.position = position;
            throw error;
        }
    }
    const raw = fmMatch.body;
    const body = raw.trim();
    const description = body && renderDescription ? renderFoundryMarkdown(body) : "";
    // Where the trimmed body starts in the *file*, so an offset within it can
    // be reported as a file position. The frontmatter's lines and the
    // blank lines `trim()` removes both sit in between, and the trim can take
    // indentation off the first line as well — hence a column, not just a line.
    const bodyStart = content.length - raw.length + (raw.length - raw.trimStart().length);
    const before = content.slice(0, bodyStart);
    const bodyLine = before.split("\n").length;
    const bodyColumn = bodyStart - before.lastIndexOf("\n");
    return { frontmatter, body, description, bodyLine, bodyColumn, raw: content };
}

/**
 * Refuse a corpus read whose scope its caller did not state.
 *
 * The rule in one place, so every reader of the tree refuses the same
 * way and says so in the same words. It is shared rather than repeated because
 * the corpus is read by more than {@link walkMarkdownTree}: a pass that
 * reads the content index instead is making the identical claim about which
 * files it is looking at, and must be held to the identical requirement — a
 * scope that quietly defaulted there would reintroduce exactly the second
 * answer the walk's requirement removed.
 *
 * @param {readonly string[]|undefined} skipDirectories - The stated scope.
 * @param {string} who - The reader, named in the message.
 * @throws {Error} When no scope was stated.
 * @returns {void}
 */
export function assertStatedScope(skipDirectories, who) {
    if (skipDirectories === undefined) {
        throw new Error(
            `${who} requires \`skipDirectories\`: the scope is the ` +
                "caller's to state, so two passes cannot disagree about which " +
                "files are the corpus",
        );
    }
}

/**
 * Refuse a corpus read whose records its caller did not supply.
 *
 * The sibling of {@link assertStatedScope}, and required for the same reason
 * one step further on. These two readers cannot derive the corpus themselves:
 * deriving it reaches the pack router and the manifest emitter, which reach the
 * compilers, which load this module — so importing the index here closes a
 * cycle. They take the records their caller already holds.
 *
 * That is not a workaround dressed up as a rule. A compile runs several passes
 * over one tree, and the whole point is that they must not each answer "which
 * files are the corpus?" for themselves. Requiring the answer to be handed in
 * makes the sharing structural rather than remembered.
 *
 * @param {readonly object[]|undefined} records - The supplied corpus.
 * @param {string} who - The reader, named in the message.
 * @throws {Error} When no corpus was supplied.
 * @returns {void}
 */
export function assertSuppliedCorpus(records, who) {
    if (!records) {
        throw new Error(
            `${who} requires \`records\`: the corpus is derived once per ` +
                "compile and handed to every pass, so no two passes can " +
                "disagree about which files it holds",
        );
    }
}

/**
 * Recursively yields every `.md` file under `rootDir`, parsed.
 *
 * Yields `{ frontmatter, body, description, file, absPath, bodyLine,
 * bodyColumn }` for each match — the last from {@link parseMarkdownFile}, so a
 * caller can report a position inside the body as a position in the file. A
 * root that does not exist yields nothing, and a directory that cannot be read
 * is warned about and skipped.
 *
 * Directory names in `skipDirectories` are ignored wherever they appear. The
 * walk itself knows nothing about what they mean: `Templates/` is authoring
 * scaffolding rather than content, so the caller names it explicitly.
 *
 * @param {string} rootDir - Root of the tree to walk.
 * @param {object} opts
 * @param {readonly string[]} opts.skipDirectories - Directory names to ignore.
 *   Required: the scope is the caller's to state, so two passes cannot
 *   disagree about which files are the corpus.
 * @param {object} [opts.addressContext] - Address resolution context.
 * @param {Map<string, {raw: string}>} [opts.sources] - Selected sources in walk order.
 *   Supplied, the walk parses these strings instead of reading the filesystem.
 * @param {boolean} [opts.renderDescription=true] - Render each body's description.
 * @param {typeof parseMarkdownFile} [opts.parse] - What reads one file, called
 *   as {@link parseMarkdownFile} is; a caller holding earlier parses answers
 *   from them.
 * @yields {{frontmatter: object|null, body: string, description: string,
 *   file: string, absPath: string, bodyLine?: number, bodyColumn?: number}}
 *   One entry per `.md` file found.
 * @throws {Error} When `skipDirectories` is not stated — see
 *   {@link assertStatedScope}.
 */
export function* walkMarkdownTree(
    rootDir,
    {
        skipDirectories,
        addressContext,
        sources,
        renderDescription = true,
        parse = parseMarkdownFile,
    } = {},
) {
    // Stated by the caller, never resolved here. A default here
    // — `loadPackConfig().skipDirectories` — read whichever configuration
    // resolved from the working directory rather than the one the caller was
    // working under. In an ordinary build those are the same object and nothing
    // shows; they are not the same when a test injects a configuration, when
    // `PACKAGE_BUILD_CONFIG` names one, or when the command runs from a
    // worktree. Six of this function's twelve callers were on that default, so
    // "which files are the corpus?" had two answers depending on who asked
    // — the same defect class as `entriesForNote` reading `docEntryTypes` from
    // the ambient config rather than the passed one, which a fixture can pass
    // on indefinitely.
    assertStatedScope(skipDirectories, "walkMarkdownTree");
    if (sources) {
        for (const [absPath, source] of sources) {
            yield {
                ...parse(absPath, {
                    addressContext,
                    raw: source.raw,
                    renderDescription,
                }),
                file: path.basename(absPath),
                absPath,
            };
        }
        return;
    }
    for (const absPath of walkMarkdownFiles(rootDir, { skipDirectories })) {
        yield {
            ...parse(absPath, { addressContext, renderDescription }),
            file: path.basename(absPath),
            absPath,
        };
    }
}

/**
 * Recursively yields the path of every `.md` file under `rootDir`, in the
 * order {@link walkMarkdownTree} reads them, without reading any.
 *
 * @param {string} rootDir - Root of the tree to walk.
 * @param {{skipDirectories: readonly string[]}} opts - Directory names to
 *   ignore wherever they appear; required, as for {@link walkMarkdownTree}.
 * @yields {string} Each file's absolute path.
 * @throws {Error} When `skipDirectories` is not stated.
 */
export function* walkMarkdownFiles(rootDir, { skipDirectories } = {}) {
    assertStatedScope(skipDirectories, "walkMarkdownFiles");
    if (!fs.existsSync(rootDir)) return;
    const stack = [rootDir];
    while (stack.length > 0) {
        const dir = stack.pop();
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (err) {
            log.warn(`Cannot read directory ${dir}: ${err.message}`);
            continue;
        }
        for (const entry of entries) {
            const absPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (skipDirectories.includes(entry.name)) continue;
                stack.push(absPath);
            } else if (entry.isFile() && entry.name.endsWith(".md")) yield absPath;
        }
    }
}

/**
 * Every position a note may state its template priority at, for one system
 * block, in the order they answer — and whichever of them the note actually
 * wrote.
 *
 * Three places: the specification calls this `data.templatePriority`, and the
 * system block and the note's top level answer after it.
 *
 * **The block is a parameter because the value is shared, not per-system.** One
 * `data.templatePriority` is the note's statement that it is a template; SoHL
 * records it as `system.templatePriority` and HM3 as `flags.hm3.templatePriority`.
 * The in-block position is therefore read from *the block being compiled*
 * rather than always from `sohl:`, so an HM3-only note is not asked to author a
 * SoHL block to be read.
 *
 * @param {object} fm     Parsed frontmatter.
 * @param {string} block  The system block being compiled.
 * @returns {{found: [object, string]|undefined, KEY: string}} The answering
 *   position and the key name.
 */
function findTemplatePriority(fm, block) {
    const inBlock =
        fm != null && typeof fm[block] === "object" && fm[block] !== null ? fm[block] : null;
    const data = fm != null && typeof fm.data === "object" && fm.data !== null ? fm.data : null;

    const KEY = "templatePriority";
    const sources = /** @type {[object|null, string][]} */ ([
        [data, KEY],
        [inBlock, KEY],
        [fm, KEY],
    ]);
    const found = sources.find(([where, key]) => where != null && key in where);
    return { found: /** @type {[object, string]|undefined} */ (found), KEY };
}

/**
 * The template priority a note states, for a system that treats an unstated one
 * as "not a template" rather than as an authoring error.
 *
 * Reads exactly the positions {@link resolveTemplatePriority} reads, so the two
 * systems cannot disagree about what a note said. It differs only in what
 * silence means: SoHL requires the statement, while HM3 keeps the value in a
 * flag it simply omits, so there is no tri-state for an absent value to corrupt
 * and nothing to demand.
 *
 * @param {object} fm      Parsed frontmatter.
 * @param {string} label   Human-readable context for error messages.
 * @param {object} [options] Options.
 * @param {string} [options.block="sohl"] The system block being compiled.
 * @returns {number|null}  The priority, or `null` when the note is not a
 *   template or states nothing.
 */
export function statedTemplatePriority(fm, label, { block = "sohl" } = {}) {
    const { found } = findTemplatePriority(fm, block);
    if (!found) return null;
    const raw = found[0][found[1]];
    return raw === null || raw === "" || raw === undefined ? null : raw;
}

/**
 * Resolve the required `templatePriority` frontmatter for an Item/Actor entry
 * (the archetype contract). The property is a nullable number that
 * authors must state explicitly:
 *   - a number → the document is a template of that priority.
 *   - `null`   → the document is not a template.
 *   - absent   → an authoring error (throws), so "not a template" is never
 *                silently assumed.
 *
 * Reads the positions {@link findTemplatePriority} lists: `data.templatePriority`
 * first — the specified home — then the system block and the top level.
 *
 * @param {object} fm      Parsed frontmatter.
 * @param {string} label   Human-readable context for error messages.
 * @param {object} [options] Options.
 * @param {string} [options.block="sohl"] The system block being compiled.
 * @returns {number|undefined}  The template priority, or `undefined` when null.
 * @throws {Error} When the property is absent or is not a number/null.
 */
export function resolveTemplatePriority(fm, label, { block = "sohl" } = {}) {
    const { found, KEY } = findTemplatePriority(fm, block);

    if (!found) {
        throw new Error(
            `Missing required ${KEY} for ${label} — set a number (this is a template, at that priority) or null (it is not)`,
        );
    }
    const raw = found[0][found[1]];
    if (raw === null) return undefined;
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
        throw new Error(
            `Invalid ${found[1]} for ${label}: expected a number or null, got ${JSON.stringify(raw)}`,
        );
    }
    return raw;
}

/**
 * The value a document's `system.templatePriority` carries, from the required
 * `templatePriority` frontmatter.
 *
 * A **schema field**, so the tri-state is written out in full rather than
 * expressed by a key's presence: a number is a template at that priority, and
 * `null` is not a template. This is where {@link resolveTemplatePriority}'s
 * `undefined` becomes the field's `null` — an emitted `undefined` would be
 * dropped by `JSON.stringify`, leaving the compiled document with no
 * `templatePriority` at all and the tri-state readable as two.
 *
 * **`0` is a template.** It is the priority SoHL's own templates ship at, and
 * it is falsy, so this returns it unchanged and every caller must ask
 * `typeof v === "number"` rather than testing truthiness.
 *
 * @param {object} fm      Parsed frontmatter.
 * @param {string} label   Human-readable context for error messages.
 * @returns {number|null}  The template priority, or `null` for a document that
 *   is not a template.
 * @throws {Error} When the property is absent or invalid.
 */
export function systemTemplatePriority(fm, label) {
    const priority = resolveTemplatePriority(fm, label);
    return priority === undefined ? null : priority;
}

/**
 * Generates a compendium-source filename: `Name_id.json` with non-
 * alphanumeric runs replaced by underscores.
 * @param {string} name - Document name.
 * @param {string} id - Document id.
 * @returns {string} Filename for the document.
 */
export function makeFilename(name, id) {
    return `${unidecode(name)}_${id}`.replace(/[^0-9a-zA-Z]+/g, "_") + ".json";
}

/**
 * Translate an authored pathname into the address a Foundry install serves.
 *
 * The Foundry half of {@link module:engine/pathnames.resolvePathname}, which
 * states the rule and derives the other three surfaces from the same
 * statement. Kept as its own function because the compilers want one address
 * and nothing else, and because the default a caller applies to an unset one is
 * domain-specific — actors default differently from items, and gear differently
 * again — so each compiler owns its default and applies it with **nullish**
 * coalescing: `resolveImg(fm.img) ?? <default>`.
 *
 * `null` — or an absent key, which reaches here as `undefined` — means _unset_:
 * the note names no art and the caller's default applies. An empty string is
 * not a pathname and is refused like any other value that names no file.
 *
 * **`title` does not follow this rule**, and must not be made to. On a
 * `type: affiliation` note `title` is a declared item field with its own
 * default (`""`, in `sohl/item-fields.mjs`), authored only inside the item's
 * own `sohl` block — the closed top-level vocabulary has no `title` entry, so
 * there is no shared key for this function's null-versus-blank distinction to
 * apply to.
 *
 * **`banner:` does not follow it either, deliberately.** It is not a file
 * inside a Foundry install: it reaches no compiled document, and the site build
 * resolves it through the website's own resolver before a page is written, so
 * the theme receives a URL rather than an address. The book's section plates
 * read a banner of their own, from the book plan's `presentation.page.banner`
 * rather than from a note. See `docs/guides/site.md`.
 *
 * For items, the default is the art paired with the type's builder, reached
 * through `itemArt()`, which runs the pathname back through this function so a
 * registry entry and a note's `img:` are spelled the same way.
 *
 * @param {string | null | undefined} raw - The pathname from frontmatter.
 * @param {{assetRoot: string|null}} [config] - The resolved build configuration.
 *   Defaults to this repository's.
 * @returns {string | null} the Foundry-relative path, and `null` when the
 *   note names no art at all.
 * @throws {Error} When the pathname is empty, or when no Foundry address can
 *   be derived — a `documentation` package, which Foundry installs nothing of,
 *   or a pathname naming a package this build declares no relationship with.
 */
export function resolveImg(raw, config = loadPackConfig()) {
    const forms = resolvePathname(raw, config);
    if (forms === null) return null;
    if (forms.foundry !== null) return forms.foundry;
    // One sentence per class, stated where the rule is, so an art field that
    // refuses and a body image that refuses tell an author the same thing.
    throw new Error(`package-build: ${foundryAddressProblem(raw, config)}.`);
}

/**
 * Resolves the display name from frontmatter, preferring `name.full`,
 * falling back to `name` (if string), then `defaultValue`.
 * @param {object|null|undefined} fm - Parsed frontmatter.
 * @param {string} [defaultValue] - Name when the note provides none.
 * @returns {string} Display name.
 */
export function resolveName(fm, defaultValue = "Unnamed") {
    const fullName = getFrontmatter(fm, "name.full", null);
    if (fullName) return String(fullName);
    if (typeof fm?.name === "string") return fm.name;
    return defaultValue;
}

/**
 * The oldest Foundry core this package supports, stamped into every compiled
 * document as `_stats.coreVersion`.
 *
 * **Derived, never written twice.** `_stats.coreVersion` is what Foundry gates
 * its migration shims on: a record stamped older than a shim is rewritten by it
 * on load. Every pack once shipped `coreVersion: "14"`, which sorts *below*
 * every v14 build and so left all shipped content permanently eligible for
 * every v14 migration.
 *
 * **Read from the configuration, not from the shipped manifest.** The
 * manifest is generated *from* the configuration, so reading it back would be
 * a round trip through an artifact that need not exist yet: `build:db` can run
 * before the manifest is written.
 *
 * Absent is a hard failure, not a default. A guessed floor is stamped into
 * every document in the pack and stays invisible until something migrates on
 * it, which is exactly why the manifest read threw rather than falling back.
 *
 * @param {{compatibility: {minimum: string}|null}} [config] - The resolved
 *   configuration. Defaults to this repository's.
 * @returns {string} The declared `compatibility.minimum`.
 * @throws {Error} When the configuration declares no `compatibility.minimum`.
 */
export function supportedCoreVersion(config = loadPackConfig()) {
    const minimum = config.compatibility?.minimum;
    if (!minimum) {
        throw new Error(
            "package-build: the configuration declares no " +
                "`compatibility.minimum`, so compiled documents have no " +
                "honest core version to stamp. Declare it at the top level of " +
                "package-build.config.yaml.",
        );
    }
    return String(minimum);
}

/**
 * Default `_stats` block for compiled compendium entries.
 *
 * Every stamped identity is configuration. `coreVersion` alone is *not* configuration — it
 * comes from {@link supportedCoreVersion}, the configured Foundry floor,
 * so a document never claims to predate the migrations that would rewrite it.
 *
 * @param {string} [systemVersion] - The system version to stamp. Defaults to the
 *   configured one.
 * @param {{stats: {systemId: string, systemVersion: string,
 *   lastModifiedBy: string}, paths: {packageManifest: string}}} [config] -
 *   The resolved build configuration. Defaults to this repository's.
 * @returns {object} The `_stats` block.
 */
export function buildStats(systemVersion = undefined, config = loadPackConfig()) {
    return {
        systemId: config.stats.systemId,
        systemVersion: systemVersion ?? config.stats.systemVersion,
        coreVersion: supportedCoreVersion(config),
        createdTime: 0,
        modifiedTime: 0,
        lastModifiedBy: config.stats.lastModifiedBy,
    };
}

/**
 * The `_stats` block for one pack, stamped with the system that pack is for.
 *
 * **`systemId` travels with `systemVersion`.** They are one decision, so where
 * one is omitted both are. Stamping a per-pack version against a package-wide
 * id would emit `systemId: sohl, systemVersion: 1.6.3` on HM3 documents — a
 * *plausible lie*, which is worse than a missing value, because
 * nothing about it looks wrong.
 *
 * Resolution, in order:
 *
 * 1. The pack's own `system:`, looked up in the `systems:` block. That is the
 *    case a module shipping for two systems needs, and the one no
 *    package-wide value could express.
 * 2. Failing that, the package-wide `stats` — a package whose packs are all for
 *    one system, which is every package that worked before this existed.
 *
 * A pack naming a system is validated against `systems:` at configuration time,
 * so an unresolvable name never reaches here.
 *
 * @param {string|null|undefined} packSystem - The pack's declared `system:`.
 * @param {object} [config] - The resolved configuration.
 * @returns {object} The `_stats` block for that pack.
 */
export function statsForPack(packSystem, config = loadPackConfig()) {
    const declared = packSystem ? config.systems?.[packSystem] : null;
    if (!declared) return buildStats(undefined, config);
    return {
        systemId: packSystem,
        systemVersion: declared.compatibility.verified,
        coreVersion: supportedCoreVersion(config),
        createdTime: 0,
        modifiedTime: 0,
        lastModifiedBy: config.stats.lastModifiedBy,
    };
}

/** Memoised {@link defaultStats}. */
let cachedDefaultStats;

/**
 * The `_stats` block every compiler stamps on an entry it emits, built once.
 *
 * Built on first use and memoised, not at module scope: building it reads the
 * shipped package manifest, and importing a compiler must not require a
 * manifest to exist when nothing is going to be compiled.
 *
 * @returns {object} The default `_stats` block, shared by every compiler.
 */
export function defaultStats() {
    cachedDefaultStats ??= buildStats();
    return cachedDefaultStats;
}

// The one slug rule, re-exported so callers keep a single import path.
/**
 * Standardize a name into a slug: lowercase, apostrophes removed,
 * non-alphanumerics collapsed to single hyphens.
 */
export { slugify } from "./content-slug.mjs";

/**
 * Stable 16-char hex id derived from `${namespace}:${value}`.
 *
 * Defined in {@link sohl.utils.packs.ids} — a leaf module, so that the link
 * resolver this one imports can derive ids too — and re-exported here for the
 * passes that have always reached it through `helpers`.
 */
export { makeId } from "./ids.mjs";

// The content-type → document-type map, which decides *which* pack list a
// note's own document is routed against.
import { packForType } from "./ids.mjs";
import { collectAnchors } from "./anchors.mjs";

/* ------------------------------------------------------------------------ */
/*  Wikilink resolution: the content-wide link index                        */
/* ------------------------------------------------------------------------ */

/**
 * Indexes **every** note in the content tree so any pack compiler can resolve a
 * wikilink to any other document. Shared by all three compilers: a skill links
 * to another skill, a journal to a creature, a creature to a rules page, and
 * each target's own **type** decides which pack the UUID points into.
 *
 * Each note's pack is resolved here, once, and stored on its index entry: a
 * UUID carries a pack name, so a repository shipping several packs of one type
 * would otherwise address every one of them as the first. A note whose
 * declaration is unroutable is indexed against the conventional name and left
 * for the compile pass to report — the index has no business failing a build,
 * and the pass fails it with a far better message.
 *
 * @param {string} contentBase - Root of the content tree.
 * @param {object} [router] - The pack router. Supplied by the calling pass so
 *   the index and the compile agree about where each note landed; defaults to
 *   this repository's own.
 * @param {object} [opts]
 * @param {object} [opts.config] - The resolved build configuration; loaded when
 *   omitted.
 * @param {readonly object[]} [opts.records] - The corpus, derived once per
 *   compile and handed in. Required: see {@link assertSuppliedCorpus}.
 * @param {Map<string, object[]>} [opts.sqlTables] - Prepared directives,
 *   including the anchors and Foundry page maps of their expanded bodies.
 * @param {ReturnType<import("./metadata-index.mjs").loadForeignIndexes>} [opts.foreign] -
 *   Captured dependency address and reference views for this context.
 * @returns {ReturnType<typeof buildWikilinkIndex> & {sourceAddresses: Map<string, string>}} The link index and verified note owners by source file.
 */
export function buildContentLinkIndex(
    contentBase,
    router = packRouter(),
    { config, records, sqlTables, foreign: capturedForeign } = {},
) {
    const docs = [];
    const sourceAddresses = new Map();
    /** The files this package ships, by canonical address. */
    const assets = new Map();
    const resolved = config ?? loadPackConfig();
    assertSuppliedCorpus(records, "buildContentLinkIndex");
    const recordsByAddress = new Map(
        records.map((record) => [encodeAddresses(record.address?.canonical), record]),
    );
    for (const record of records) {
        // An asset's record addresses a file rather than a note, so it becomes
        // no `doc` and takes no part in link resolution — it is keyed for the
        // art fields, which name a file and never a document.
        if (isAssetRecord(record)) {
            if (record.address?.canonical)
                assets.set(encodeAddresses(record.address.canonical), record);
            continue;
        }
        // A documentation journal is a document this tree emits, not a note in
        // it; the note it documents is indexed here and carries its address.
        if (!isNoteRecord(record)) continue;
        // The note as its author wrote it — the router and the draft tag read
        // authored fields, and neither may be handed the keys the index derived.
        const fm = authoredFrontmatter(record);
        const absPath = noteFile(contentBase, record);
        const canonical = record.address?.canonical;
        if (canonical != null) {
            const owner = settlementNoteAddress(
                { fm, address: canonical },
                resolved.contentPackage,
            );
            if (owner) sourceAddresses.set(absPath, owner);
        }
        const prepared = sqlTables?.get(absPath);
        if (prepared?.privatePageSourcePending)
            throw Object.assign(
                new Error(
                    `${absPath}:${prepared.privatePageSourcePending.bodyLine ?? 1}:1: error: private generated journal targets require paired public preparation; use the compile corpus's prepared link index`,
                ),
                { located: true },
            );
        // The id a note's document is filed under: its authored pin, or the
        // one derived from its canonical address. Derived by the index
        // against the configuration this build resolved — never here through
        // `resolveNoteId(fm)` with no package, which falls back to the ambient
        // `contentPackage()` and so to whichever configuration the working
        // directory answers with.
        // What is left after that is a file with **no address** — no type, or
        // no shortcode — which is not an addressable note and has no document
        // to link to.
        if (!fm?.id) continue;
        const base = String(record.file.name).replace(/_/g, " ");
        const documentation = recordsByAddress.get(encodeAddresses(record.documentation));
        const noOwnDocument =
            declaresNoPack(fm) ||
            NEVER_PACKED_TYPES.has(fm.type) ||
            DERIVED_PACKED_TYPES.has(fm.type);
        docs.push({
            documentationUuid: documentation?.foundry?.none?.uuid ?? null,
            type: fm.type,
            id: fm.id,
            // Where this note's own document lands, and where the JournalEntry
            // its prose compiles into lands — two documents, two packs.
            pack: noOwnDocument ? null : router.resolveOrNull(fm, packForType(fm.type).docType),
            docPack: noOwnDocument ? null : router.resolveOrNull(fm, "JournalEntry"),
            // A note with no single document still has an address, but no
            // compendium UUID for a wikilink to open.
            none: noOwnDocument,
            shortcode: fm.shortcode ?? null,
            // What the note *is*, carried so a caller resolving a reference
            // can group by the family its target declares rather than only by
            // where the target lives.
            subType: fm.subType ?? null,
            // The rungs and posts this body confers, carried for the same
            // reason: a being holds a rank as a number, and the body is where
            // what that number is called is declared.
            standings: standingsDigest(fm) ?? null,
            // The coins a currency note defines, carried so a polity's
            // infobox resolves the pars it does not state itself.
            currency: currencyDigest(fm) ?? null,
            name: fm.name?.full ?? base,
            // Whether the note is tagged `draft`. Read from the tag
            // vocabulary that declares it, and used for one thing: a link
            // *into* this note renders marked. It takes no part in resolution,
            // so the note is indexed, compiled and published as any other.
            draft: isDraftNote(fm),
            gm: isGmNote(fm),
            noteAnchors: [...(record.anchors ?? []), ...(prepared?.anchors ?? [])],
            // The anchors this note declares, carried so the *builds* can check
            // a `#section` link and not only the checker. A foreign
            // anchor has always been checked, because a fetched index
            // publishes the map; a local one was not, because the set was
            // discarded here — the walk yields the body and nothing read it.
            // Read from the record rather than from a second reading of the
            // note's headings — the one-anchor-reader rule.
            anchors: new Set([
                ...(record.anchors ?? [])
                    .filter((anchor) => anchor.kind === "prose")
                    .map((anchor) => anchor.slug),
                ...(prepared?.anchors ?? []).map((anchor) => anchor.slug),
            ]),
            // The note's event ids, which a wikilink may not name: a link to
            // one is refused with its own message rather than as unknown.
            eventAnchors: new Set(
                (record.anchors ?? [])
                    .filter((anchor) => anchor.kind === "event")
                    .map((anchor) => anchor.slug),
            ),
            anchorUuids: prepared?.anchorUuids ?? record.foundry?.note?.anchors,
            docAnchorUuids: prepared?.docAnchorUuids ?? documentation?.foundry?.note?.anchors,
        });
    }
    // Packages this build links *into* but does not publish. Each publishes
    // its own content index and this build fetched the ones it depends on, so
    // a contributor without every repository checked out resolves the same
    // links CI does — from an artifact the producer shipped rather than a copy
    // this repository committed.
    const {
        index: foreign,
        references: foreignReferences,
        stale,
    } = capturedForeign ?? loadForeignIndexes(resolved, [resolved.contentPackage], PACKAGE_BASE);
    if (stale.length) {
        for (const st of stale) {
            log.error(`Unusable content index for "${st.package}": ${st.reason}`);
        }
        throw new Error(
            "Cross-package links cannot be resolved from an unusable index; " +
                "re-run `package-build deps fetch`.",
        );
    }
    log.debug(
        `Wikilink index: ${docs.length} local document(s), ` +
            `${foreign.size} foreign address(es)`,
    );
    const referenceTargets = buildReferenceTargets(records, new Map(), resolved);
    const index = buildWikilinkIndex(
        docs,
        resolved.foundryPackage,
        foreign,
        resolved.contentPackage,
        {
            referenceTargets,
            foreignReferences,
            config: resolved,
            assets,
            noIndexPackages: noContentIndexPackages(resolved),
        },
    );
    return Object.assign(index, { sourceAddresses });
}

/**
 * Converts the wikilinks in one note's markdown, reporting any that have no
 * target in the content tree. Every compiler funnels through this so the
 * diagnostic text and the leave-it-alone fallback are identical everywhere.
 *
 * Each report names the **file, line and column** the link sits on, so
 * it can be opened and fixed — and so two identical links on one note are
 * tellable apart. That needs `file` and the note's `bodyLine` / `bodyColumn`;
 * without them the diagnostic still reports, one field shorter, rather than
 * inventing a position.
 *
 * @param {string} body - The note's markdown body, tables already expanded.
 * @param {object} ctx
 * @param {string} ctx.type - The source note's content type.
 * @param {string} ctx.id - The source note's document id.
 * @param {string} ctx.pack - The pack the note's own document lands in, which
 *   addresses a `[[#slug]]` self-link: its target is the source note itself, so
 *   it has no index entry.
 * @param {string} ctx.docPack - The pack the note's documentation journal lands
 *   in, addressing a self-link the same way.
 * @param {object} ctx.index - The address index every link resolves through.
 * @param {string} ctx.name - The note, for the message.
 * @param {object} [ctx.config] - The resolved build configuration, which is
 *   what says which packages this build can address a file in. Loaded when
 *   omitted, exactly as an art field's resolution loads it.
 * @param {string} [ctx.file] - The note's file, so a report names it.
 * @param {number} [ctx.bodyLine] - 1-based file line of the body's first line.
 * @param {number} [ctx.bodyColumn] - 1-based file column of the same character.
 * @param {Array<{line: number, generated: boolean}>} [ctx.lineMap] - Which
 *   authored line each body line came from, from {@link module:engine/content-tables.expandContentTables}.
 * @returns {{markdown: string, unresolved: Array<object>}}
 * @throws {Error} On any link that does not resolve — an unlabelled one, a
 *   target that is not an address, or an address nothing publishes — and on a
 *   body image whose pathname names no file a Foundry install serves. The error
 *   carries `file` and `position`, so a caller reports it in the same form
 *   rather than re-deriving one.
 */
export function convertNoteWikilinks(
    body,
    { type, id, pack, docPack, index, name, file, bodyLine, bodyColumn, lineMap, config },
) {
    const source = body ?? "";
    // **Embeds first, and on the authored text.** An embed's interior is a
    // wikilink, so resolving it here is what stops the link pass reading
    // `![[wildboar|Wild Boar]]` as a link to a note called `wildboar`. The
    // rewrite it produces carries no newline, so the line every later offset
    // lands on — and the `lineMap` a generated table supplied — survive it, and
    // only the embed's own findings need the authored text to locate against.
    const embedded = resolveEmbeds(source, {
        index,
        unresolvedFallback: (embed) => {
            const label = embed.display || embed.target || "Image";
            const escaped = String(label)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;");
            return `<span class="sohl-unresolved-link">${escaped}</span>`;
        },
    });
    // The link and image scans read the rewritten text. Map each offset back
    // through the embed replacements before locating it in the authored body.
    const authoredOffset = (offset) => {
        let shift = 0;
        for (const replacement of embedded.replacements) {
            if (offset < replacement.outputStart) break;
            if (offset < replacement.outputEnd) return replacement.sourceStart;
            shift = replacement.sourceEnd - replacement.outputEnd;
        }
        return offset + shift;
    };
    const result = convertWikilinks(embedded.markdown, {
        type,
        id,
        pack,
        docPack,
        index,
        captionLabels: new Map(
            scanFigures(source, { resolveRole: (address) => embedRole(index, address) })
                .figures.filter((figure) => figure.id)
                .map((figure) => [figure.id, figure.label]),
        ),
    });
    /**
     * Where one unresolved link sits, in file coordinates.
     *
     * @param {object} u - An entry of an `unresolved` list.
     * @param {string} text - The body its `offset` indexes into.
     * @returns {{line?: number, column?: number, generated?: boolean}} Empty
     *   when the caller supplied no position to resolve against.
     */
    const locate = (u, text) =>
        bodyLine === undefined || u.offset === undefined ?
            {}
        :   positionInBody(text, u.offset, {
                bodyLine,
                bodyColumn,
                lineMap,
            });

    /**
     * Fails the note, carrying the position for the caller to report.
     *
     * @param {object} u - The offending link.
     * @param {string} message - What is wrong.
     * @param {string} text - The body its `offset` indexes into.
     * @returns {void}
     */
    const failures = [];
    const fail = (u, message, text) => {
        const at = locate(u, text);
        // A link this build wrote is not at any authored position, so say
        // where it came from rather than implying an edit site.
        failures.push({
            file,
            ...at,
            message:
                at.generated ? `${message} Emitted by the content table on this line.` : message,
            ...(u.rule ? { rule: u.rule } : {}),
        });
    };

    for (const u of embedded.unresolved) {
        fail(
            { ...u, rule: u.rule ?? LINK_REASON_RULES[u.reason] },
            `${linkFindingMessage(u)} — in "${name}".`,
            source,
        );
    }
    // A directive that cannot be honoured is refused for the reason an image's
    // is: rendering as the ordinary width looks exactly like a directive that
    // worked, so it fails here rather than publishing a page nobody asked for.
    for (const problem of embedded.problems) {
        fail(problem, `${problem.message} — in "${name}".`, source);
    }

    // **One scan, both spellings.** By here an `![[…]]` embed has been
    // rewritten into the ordinary image every surface renders, so a single walk
    // of the rewritten body holds an authored `![alt](…)` and an embed to the
    // same rule — there is no second image path to keep in step.
    //
    // A pathname the rule refuses is **refused here too, not emitted**. The
    // renderer below has no channel to report through and hands the journal the
    // pathname as authored — which for one class resolves against nothing
    // Foundry serves, and for the other resolves here and on neither of the
    // remaining two surfaces. Every surface refuses such a value rather than
    // deriving an address from it, and this is that refusal on the Foundry one:
    // the same one an art field already makes through {@link resolveImg}.
    const images = imagesIn(embedded.markdown);
    if (images.length) {
        const resolved = config ?? loadPackConfig();
        for (const image of images) {
            const problem =
                pathnameFinding(image.src) ?? foundryAddressFinding(image.src, resolved);
            if (!problem) continue;
            fail(
                {
                    offset: authoredOffset(image.index),
                    ...(problem.rule ? { rule: problem.rule } : {}),
                },
                `${problem.message} — in "${name}".`,
                source,
            );
        }
    }

    for (const u of result.unresolved) {
        // Every class fails, and every class is worded by the shared table,
        // so an author who ran the pack build first and the link checker second
        // is told one thing about one mistake.
        //
        // The note's name is appended rather than woven in: the message is the
        // defect, the name is the context this build can add.
        fail(
            {
                ...u,
                offset: authoredOffset(u.offset),
                rule: u.rule ?? LINK_REASON_RULES[u.reason],
            },
            `${linkFindingMessage(u)} — in "${name}".`,
            source,
        );
    }
    if (failures.length) {
        const err = new Error(failures[0].message);
        err.file = file;
        err.position = failures[0];
        err.findings = failures;
        err.partialResult = result;
        throw err;
    }
    return result;
}

/* ------------------------------------------------------------------------ */
/*  Generated tables: the searchable content universe                       */
/* ------------------------------------------------------------------------ */

/**
 * Expand prepared SQL tables and page lists before resolving wikilinks in the
 * links they generate.
 * @param {string} body - The note body.
 * @param {object} ctx - Source and prepared results.
 * @param {string} ctx.name - Name used in diagnostics.
 * @param {number} [ctx.bodyLine] - The first body line in the source file.
 * @param {object[]} [ctx.sqlTables] - Prepared SQL results in document order.
 * @param {object[]} [ctx.pageLists] - Prepared page lists in document order.
 * @returns {{markdown: string, lineMap: Array<{line: number, generated: boolean}>}}
 */
export function expandNoteTables(body, { name, bodyLine, sqlTables, pageLists }) {
    const { markdown, errors, lineMap } = expandContentTables(body ?? "", {
        source: name,
        sqlTables,
        pageLists,
    });
    if (errors.length) {
        const err = new Error(errors.map((e) => `content table — ${e.reason}`).join("; "));
        if (bodyLine !== undefined && errors[0].line !== undefined) {
            err.position = { line: bodyLine + errors[0].line };
        }
        throw err;
    }
    return { markdown, lineMap };
}

/* ------------------------------------------------------------------------ */
/*  Folder document filenames                                               */
/* ------------------------------------------------------------------------ */

/**
 * Builds a compendium-source filename for a folder JSON document:
 * `folder_Name_id.json` with non-alphanumeric runs replaced by
 * underscores.
 * @param {string} name - Folder name.
 * @param {string} id - Folder id.
 * @returns {string} Filename for the folder.
 */
export function folderFilename(name, id) {
    return `folder_${unidecode(name)}_${id}`.replace(/[^0-9a-zA-Z]+/g, "_") + ".json";
}
