/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Journals pack compiler — produces JSON pack files for the "journals"
 * Foundry compendium from markdown notes in the `assets/content/` tree.
 *
 * The content root (`contentBase`) is walked recursively; any `.md` file
 * whose frontmatter declares either `type: doc` or a
 * **doc-carrying type** ({@link sohl.utils.packs.docEntryTypes} — every item
 * type, every actor type, every map type, plus `macro`) is compiled into one
 * JournalEntry document. Each note's
 * body is split on top-level H1 headings; the optional content before the
 * first H1 becomes a lead page, and each subsequent H1 starts a new page named
 * after its heading text. All page bodies are rendered to HTML.
 *
 * A doc-carrying note compiles into that document's **documentation** — the
 * same prose and pages, filed in the same folder as the document itself. An
 * item keeps only a pointer to it; an actor keeps its own inline prose as
 * well, because the indirection an item pays for is bought by embedding one
 * item across hundreds of beings and an actor is singular. See `item-docs.mjs` for why, and for the ids the
 * two passes agree on. A macro note's `{#script}` page is compiled here like
 * any other: the macro pass reads the same page independently, and withholds
 * nothing from the journal.
 *
 * Folder placement is identical to the items pack: `sohl.packFolder` in
 * frontmatter is a folder **note's address**, resolved through the shared
 * address index by the constructor's `folderResolver`. A folder
 * materialises in every pack holding a document that names it, so a journals
 * pack needs to declare nothing — which is what stopped this pass
 * filing documentation into folders its own pack had never heard of. A
 * documentation entry reuses its document's folder verbatim.
 *
 * Not a standalone script — exports the `Journals` compiler class, imported
 * and driven by `packages/package-build/engine/generate.mjs` (via `npm run build:compiledb`).
 *
 * The walk itself — filtering by type, expanding tables, converting
 * wikilinks, writing the JSON and counting errors — belongs to {@link sohl.utils.packs.BasePackCompiler}; this module
 * states only what makes this pass its own.
 */

import { romandonPageSelection } from "./romandon.mjs";
import {
    populationJournalPlan,
    populationJournalMarkdown,
    resolvePopulationReference,
    selectsJournal,
} from "./population-journals.mjs";
import { routerFor } from "./pack-router.mjs";
import { loadPackConfig } from "./pack-config.mjs";
import { metadataRelationships, noContentIndexPackages } from "./metadata-index.mjs";
import { packageAddresses } from "./pathnames.mjs";
import log from "loglevel";
import { seeAlsoEntries, seeAlsoMarkdown } from "./see-also.mjs";

import path from "node:path";

import {
    sohlField,
    makeId,
    resolveName,
    resolveImg,
    defaultStats,
    renderFoundryMarkdown,
    md,
    folderField,
} from "./helpers.mjs";
import { BasePackCompiler } from "./base-compiler.mjs";
import { scanBlocks } from "./content-blocks.mjs";
import { extractableHandouts } from "./player-handouts.mjs";
import { anchorPageId, resolveReference } from "./wikilinks.mjs";
import { infoboxesToHtml, linkToUuid } from "./infobox-render.mjs";
import { noteInfoboxes } from "./infobox-registry.mjs";
import { reckoningContext } from "./reckoning-markers.mjs";
import { hasDocEntry, itemDocEntryId } from "./item-docs.mjs";
import { journalHasContent } from "./note-state.mjs";
import { hasLexicalEntries } from "./lexical-sections.mjs";
import { draftNoticeFor } from "./draft-notice.mjs";
import { scanFigures } from "./content-figures.mjs";
import { verseRegions } from "./verse-regions.mjs";
import { separateFootnotes } from "./content-footnotes.mjs";
import {
    WITHHELD_CLASS,
    pageOpenings,
    scanHeadingAttributes,
    splitHeadingAttributes,
} from "./heading-attributes.mjs";
import { codeRegions, matchAllOutsideCode, replaceOutsideCode } from "./code-fences.mjs";
import { EXPRESSION } from "./markdown-expressions.mjs";
import { WIKILINK, authoredLabel, parseWikilink } from "./wikilink-syntax.mjs";
import { buildReferenceTargets } from "./reference-targets.mjs";
import { readCanonicalKey } from "./content-address.mjs";
import { imagesIn } from "./content-images.mjs";
import { IMAGE_EXTENSIONS } from "./asset-types.mjs";
import { pathnameRoles } from "./art-fields.mjs";

/**
 * `CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE`, the default ownership a page marked
 * as a spoiler states. Foundry then keeps players from seeing the page unless
 * a GM changes its ownership. A GM can read every document whatever it says.
 */
const WITHHELD_OWNERSHIP = 0;

/**
 * Every line a named block's own markup occupies, from its `:::name` opener
 * to its closing `:::` inclusive.
 *
 * Read from {@link module:engine/content-blocks.scanBlocks}'s own ranges
 * rather than restated here, so a figure cannot disagree with the blocks pass
 * about what counts as a named block or where one ends. `scanBlocks` already
 * recognises every name in its registry, carrying an attribute block or not,
 * and already tracks a nested construct's own closer by depth rather than by
 * a flag a bare `:::` clears regardless of whose closer it is.
 *
 * @param {string} markdown - A note's body, as {@link splitPages} receives it.
 * @returns {Set<number>} 0-based line indices inside a named block.
 */
function namedBlockLines(markdown, syntax) {
    const lines = new Set();
    for (const { start, end } of (syntax ? syntax(markdown).blocks : scanBlocks(markdown)).blocks) {
        for (let i = start; i <= end; i++) lines.add(i);
    }
    return lines;
}

/**
 * Resolve static page-link labels from captured declared note names.
 * @internal
 * @param {readonly object[]} records - Captured frontmatter or index records.
 * @param {{contentPackage: string, config?: object, addressContext?: object, docEntryTypes?: ReadonlySet<string>, packages?: ReadonlySet<string>, noIndexPackages?: ReadonlySet<string>, foreignReferences?: Map<string, object>|(() => Map<string, object>)}} context - Captured address and name context.
 * @returns {(target: string) => string|undefined} The shared reference resolver's declared name.
 */
export function sourceReferenceNames(records, context) {
    const config = context.config ??
        context.addressContext?.config ?? {
            contentPackage: context.contentPackage,
            docEntryTypes: context.docEntryTypes ?? new Set(),
        };
    const dependencies = new Set(metadataRelationships(config).map((entry) => entry.id));
    const packages = new Set([
        context.contentPackage,
        ...(context.packages ?? []),
        ...[...packageAddresses(config)]
            .filter(([, entry]) => dependencies.has(entry.id))
            .map(([name]) => name),
    ]);
    const noIndexPackages = new Set([
        ...noContentIndexPackages(config),
        ...(context.noIndexPackages ?? []),
    ]);
    const named = records.filter(Boolean).map((record) => ({
        ...record,
        package: record.package ?? context.contentPackage,
    }));
    let index;
    let foreignReferences;
    return (target) => {
        index ??= {
            config,
            contentPackage: context.contentPackage,
            packages,
            noIndexPackages,
            referenceTargets: buildReferenceTargets(named, new Map(), config),
            foreignReferences: {
                get(key) {
                    if (readCanonicalKey(key)?.package === context.contentPackage) return undefined;
                    foreignReferences ??=
                        typeof context.foreignReferences === "function" ?
                            context.foreignReferences()
                        :   context.foreignReferences;
                    return foreignReferences?.get(key);
                },
            },
            types: new Set(named.map((record) => record.type)),
        };
        return resolveReference(index, target)?.name;
    };
}

/** Static authored link labels share the visible name used by Foundry page generation. */
function sourcePageName(markdown, referenceName) {
    if (matchAllOutsideCode(markdown, EXPRESSION).length) return pageNameText(markdown);
    return pageNameText(
        replaceOutsideCode(markdown, WIKILINK, (literal, inner) => {
            const link = parseWikilink(inner, literal);
            return (
                authoredLabel(link) ??
                (link.labelled ? referenceName?.(link.target) : undefined) ??
                literal
            );
        }),
    );
}

/**
 * Associate private page openings with authored names and literal anchor declarations.
 * @param {string} body - Expanded body.
 * @param {{source: string, lineMap?: object[], generatedFrom?: number, file?: string, bodyLine?: number, referenceName?: (target: string) => string|undefined, publicAnchors?: Map<string, number>}} context - Captured source provenance.
 * @param {(address: string) => string|undefined} [resolveRole] - Figure roles.
 * @returns {(line: number, kind: string, anchor?: string|null) => object} Internal identity of an opening.
 */
function sourcePageIdentity(body, context, resolveRole) {
    const fail = (message, line = 0) => {
        throw Object.assign(
            new Error(
                `${context.file || "<journal>"}:${(context.bodyLine ?? 1) + line}:1: error: ${message}`,
            ),
            { located: true },
        );
    };
    if (typeof context.source !== "string") fail("private journal has no captured source");
    const source = context.source;
    const lines = source.split("\n");
    const mappings =
        context.lineMap ??
        (source === body ? lines.map((_, line) => ({ line, generated: false })) : []);
    const authored = new Map();
    for (const heading of scanHeadingAttributes(source).headings)
        authored.set(heading.line - 1, {
            name: sourcePageName(heading.text, context.referenceName),
            anchor: heading.id,
        });
    for (const figure of scanFigures(source, { resolveRole }).figures)
        authored.set(figure.line - 1, {
            name: figure.label || sourcePageName(figure.caption, context.referenceName),
            anchor: figure.id,
        });
    const directives = new Map();
    for (const { start, end } of codeRegions(source, { spans: false })) {
        const line = source.slice(0, start).split("\n").length - 1;
        directives.set(line, source.slice(start, end));
    }
    const ordinals = new Map();
    const ordinal = (key) => {
        const value = ordinals.get(key) ?? 0;
        ordinals.set(key, value + 1);
        return value;
    };
    return (line, kind, anchor) => {
        const location = mappings[line];
        const appended = context.generatedFrom !== undefined && line >= context.generatedFrom;
        if (
            !location ||
            !Number.isInteger(location.line) ||
            location.line < 0 ||
            (!appended && location.line >= lines.length)
        )
            fail("private journal page opening has no source association", location?.line ?? line);
        const declared = !appended && authored.get(location.line);
        if (declared) {
            const sourceOpening =
                location.generated ?
                    {}
                :   {
                        [kind === "heading" ? "sourceHeading" : "sourceFigure"]: location.line,
                    };
            if (anchor && declared.anchor === anchor)
                return {
                    name: declared.name,
                    anchor,
                    authoredOrigin: !location.generated,
                    ...sourceOpening,
                };
            const repeat = ordinal(`${kind}:${declared.name}`);
            return {
                name: declared.name,
                ...(repeat ? { ordinal: repeat } : {}),
                authoredOrigin: !location.generated,
                ...sourceOpening,
            };
        }
        const directive =
            appended ? "generated sections" : (
                (directives.get(location.line) ?? lines[location.line])
            );
        // Public expansion or a literal declaration authorizes a generated slug as an ID seed.
        if (
            anchor &&
            (context.publicAnchors?.has(anchor) ||
                (!appended &&
                    [...directive.matchAll(/\{[^{}\n]*\}/g)].some(
                        ([attributes]) =>
                            splitHeadingAttributes(`Page ${attributes}`).id === anchor,
                    )))
        )
            return { anchor };
        const key = `${kind}:${directive}`;
        return { key: `${key}:${ordinal(key)}`, privateOnly: true };
    };
}

/**
 * Splits a markdown body into pages by top-level H1 headings. Fenced
 * code blocks are respected so `# foo` inside ``` or ~~~ blocks doesn't
 * trigger a split. Content before the first H1 (if non-empty) becomes a
 * leading page. Each H1 yields a page whose name is the heading
 * text without inline markup (with any `{#anchor-id}` suffix stripped out and
 * surfaced as `anchorSlug`). The classes the heading declares come along as
 * `classes`, so a surface that honours one has it without reading the suffix again.
 *
 * `leadName` names that leading page. A journal note's is "Introduction",
 * because it introduces the pages that follow. An item doc's is the item — a
 * note with no headings at all is one page holding the whole description, and
 * calling that page "Introduction" would label the description as a preamble to
 * nothing.
 *
 * A captioned item's page holds the item alone, and carries the item's record
 * as `figure` — `null` for every other page. {@link buildPages} reads it to
 * build the `image` or `text` page; nothing else sets it. The page is named
 * for the item's number, or else its caption's visible text.
 *
 * Body that follows an item, up to the next page opening, resumes in a
 * **continuation** of the section the item interrupted: the section's name,
 * level and classes, with `continues` naming the item it follows. A
 * continuation holding nothing is not emitted.
 *
 * @param {string} body - Markdown body to split.
 * @param {string} [leadName] - Name of the page before the first heading.
 * @param {(address: string) => string|undefined} [resolveRole] - From a
 *   picture's address to the role its asset declares, so a figure page's
 *   name reads `Map 1` rather than `Figure 1` where it is due — see
 *   {@link module:engine/content-figures.scanFigures}.
 * @param {import("./content-session.mjs").ContentSyntax} [syntax] - Session scanner projections.
 * @param {{source: string, lineMap?: object[], generatedFrom?: number, file?: string, bodyLine?: number, referenceName?: (target: string) => string|undefined, publicAnchors?: Map<string, number>}} [pageSource] - Private page source provenance; omitted for public pages.
 * @returns {Array<{name: string, anchorSlug: string|null, level: number,
 *   classes: string[], figure: object|null, continues?: string,
 *   sourceAuthored?: boolean, sourceHeading?: number, sourceFigure?: number, sourceAfterFigure?: number, sourceIdentity?: {anchor?: string, name?: string, continues?: string, ordinal?: number, key?: string, privateOnly?: boolean}, markdown: string}>} Pages in document order.
 */
export function splitPages(body, leadName = "Introduction", resolveRole, syntax, pageSource) {
    const identityAt = pageSource ? sourcePageIdentity(body, pageSource, resolveRole) : undefined;
    const openingIdentity = (line, kind, anchor) => {
        const {
            authoredOrigin = false,
            sourceHeading,
            sourceFigure,
            ...sourceIdentity
        } = identityAt(line, kind, anchor);
        const sourceLine = pageSource.lineMap?.[line]?.line ?? line;
        return {
            sourceIdentity,
            sourceAuthored: authoredOrigin,
            sourceHeading,
            sourceFigure,
            sourceLocation: {
                file: pageSource.file || "<journal>",
                line: (pageSource.bodyLine ?? 1) + sourceLine,
            },
        };
    };
    const authoredLine = (line) => {
        const location = pageSource?.lineMap?.[line];
        return (
            pageSource?.generatedFrom !== undefined && line >= pageSource.generatedFrom ? false
            : location ? !location.generated
            : pageSource?.source === body
        );
    };
    const { markdown, definitions } = separateFootnotes(body);
    const lines = markdown.split("\n");
    const figureStarts = new Map(
        scanFigures(markdown, { resolveRole }).figures.map((figure) => [figure.line - 1, figure]),
    );
    const blockLines = namedBlockLines(markdown, syntax);
    const verseLines = new Set();
    for (const region of verseRegions(markdown))
        for (let line = region.start; line <= region.end; line++) {
            blockLines.add(line);
            verseLines.add(line);
        }
    const openings = pageOpenings(markdown, blockLines);
    const pages = [];
    const beforeFirstH1 = [];
    let current = null;
    let codeFence = null;
    let introAuthored = true;
    /** The page a heading last opened, which a captioned item interrupts. */
    let section = {
        name: leadName,
        level: 1,
        classes: [],
        ...(identityAt ?
            { sourceIdentity: { name: leadName }, sourceAuthored: introAuthored }
        :   {}),
    };

    const closeCurrent = () => {
        if (!current) return;
        const markdown = current.lines.join("\n").trim();
        // A continuation exists only to carry what follows its item; one
        // holding nothing is not a page.
        if (current.continues && !markdown) {
            current = null;
            return;
        }
        pages.push({
            name: current.name,
            anchorSlug: current.anchorSlug,
            level: current.level,
            classes: current.classes,
            figure: current.figure ?? null,
            ...(current.sourceIdentity ?
                {
                    sourceIdentity: current.sourceIdentity,
                    sourceAuthored: current.sourceAuthored,
                    sourceHeading: current.sourceHeading,
                    sourceFigure: current.sourceFigure,
                    sourceAfterFigure: current.sourceAfterFigure,
                    sourceLocation: current.sourceLocation,
                }
            :   {}),
            ...(current.continues ? { continues: current.continues } : {}),
            markdown,
        });
        current = null;
    };

    for (const [lineIndex, line] of lines.entries()) {
        // A fence's closer must carry the same character as its opener and
        // be at least as long — a longer fence is what lets a fenced example
        // carry a shorter fence of its own as literal content, same as
        // {@link module:engine/content-blocks.scanBlocks} and
        // {@link module:engine/content-figures.scanFigures} track it.
        const fence = verseLines.has(lineIndex) ? null : /^ {0,3}(`{3,}|~{3,})/.exec(line);
        if (codeFence) {
            if (fence && fence[1][0] === codeFence[0] && fence[1].length >= codeFence.length) {
                codeFence = null;
            }
        } else if (fence) {
            codeFence = fence[1];
        }
        const inCodeBlock = codeFence !== null;

        // An H1 starts a page, as does any heading carrying an `{#slug}`
        // anchor: a Foundry UUID can only address a page, so a linkable
        // section has to be one.
        // {@link module:engine/heading-attributes.parseHeadingLine} is the one
        // reading of that rule — `scanBlocks` and `scanFigures` refuse such a
        // heading written where it cannot become a page, from the same
        // function, so none of them can disagree about what starts one. The
        // lines it claims here are collected by `pageOpenings`, which also
        // skips a fence and a named block. A figure fence opens a page of its
        // own, named for the figure's label.
        // A captioned item's page holds the item alone. The body after it
        // resumes in a continuation of the section it interrupted, keyed on
        // the item so its id holds still when pages move around it.
        if (current?.figure && lineIndex > current.figure.close) {
            const item = current.figure;
            const itemIdentity = current.sourceIdentity;
            const itemAuthored = current.sourceAuthored;
            const itemSourceFigure = current.sourceFigure;
            closeCurrent();
            current = {
                name: section.name,
                anchorSlug: null,
                level: section.level,
                classes: section.classes,
                continues: item.slug || item.label || pageNameText(item.caption),
                ...(identityAt ?
                    {
                        sourceAuthored: section.sourceAuthored === true && itemAuthored === true,
                        sourceLocation: current?.sourceLocation ?? section.sourceLocation,
                        ...((
                            section.sourceAuthored === true &&
                            itemAuthored === true &&
                            section.sourceHeading !== undefined &&
                            itemSourceFigure !== undefined
                        ) ?
                            {
                                sourceHeading: section.sourceHeading,
                                sourceAfterFigure: itemSourceFigure,
                            }
                        :   {}),
                        sourceIdentity: {
                            ...((
                                section.sourceIdentity?.name !== undefined &&
                                (itemIdentity?.anchor || itemIdentity?.name !== undefined)
                            ) ?
                                {
                                    name: section.sourceIdentity.name,
                                    continues: itemIdentity.anchor ? item.slug : itemIdentity.name,
                                    ...(section.sourceIdentity.ordinal ?
                                        { ordinal: section.sourceIdentity.ordinal }
                                    :   {}),
                                }
                            :   {
                                    key: `continuation:${JSON.stringify(section.sourceIdentity)}:${JSON.stringify(itemIdentity)}`,
                                    ...((
                                        section.sourceIdentity?.privateOnly ||
                                        itemIdentity?.privateOnly
                                    ) ?
                                        { privateOnly: true }
                                    :   {}),
                                }),
                        },
                    }
                :   {}),
                lines: [],
            };
        }

        const opening = openings.get(lineIndex);
        const figure =
            !inCodeBlock && !blockLines.has(lineIndex) ? figureStarts.get(lineIndex) : null;
        if (figure) {
            closeCurrent();
            current = {
                name: figure.label || pageNameText(figure.caption),
                anchorSlug: figure.id || null,
                level: 1,
                classes: section.classes.includes(WITHHELD_CLASS) ? [WITHHELD_CLASS] : [],
                figure,
                ...(identityAt ? openingIdentity(lineIndex, "figure", figure.id) : {}),
                lines: [line],
            };
            continue;
        }
        if (opening) {
            closeCurrent();
            current = {
                name: pageNameText(opening.text),
                anchorSlug: opening.id || null,
                level: opening.level,
                classes: opening.classes,
                ...(identityAt ? openingIdentity(lineIndex, "heading", opening.id) : {}),
                lines: [],
            };
            section = current;
            continue;
        }

        if (current) {
            current.lines.push(line);
        } else {
            beforeFirstH1.push(line);
            if (line.trim() && identityAt) {
                introAuthored &&= authoredLine(lineIndex);
                section.sourceAuthored = introAuthored;
            }
        }
    }
    closeCurrent();

    const intro = beforeFirstH1.join("\n").trim();
    if (intro) {
        pages.unshift({
            name: leadName,
            anchorSlug: null,
            level: 1,
            classes: [],
            figure: null,
            ...(identityAt ?
                { sourceIdentity: { name: leadName }, sourceAuthored: introAuthored }
            :   {}),
            markdown: intro,
        });
    }

    if (definitions) {
        for (const page of pages) page.markdown += `\n\n${definitions}`;
    }
    return pages;
}

/**
 * Two pages in one note that would derive the same id, which the LevelDB packer
 * reports only as an opaque duplicate-key collision. Catch it here, where the
 * note and the page can be named.
 *
 * Both halves of {@link journalPageId} are checked, because each is now keyed
 * on an identity alone:
 *
 * - **An anchor**, declared twice, has always collided.
 * - **A name**, repeated among the unanchored pages, collides once
 *   the index out of the key. `MD024` with `siblings_only` already makes two
 *   sibling headings with the same text a lint error, so this is the same rule
 *   restated where the build can enforce it — a lint is a separate command, and
 *   the compile must not depend on someone having run it.
 *
 * The two are counted separately: an anchored page takes its id from the slug
 * and an unanchored one from the name, so a page named for another's anchor is
 * not a collision.
 *
 * @param {Array<{anchorSlug: string|null, name: string, sourceIdentity?: object}>} rawPages - From
 *   {@link splitPages}.
 * @param {string} noteName - The note, for the error message.
 * @throws {Error} When two pages in one note share an anchor or a name.
 */
export function assertUniquePages(rawPages, noteName) {
    const anchors = new Set();
    const names = new Set();
    const continuations = new Set();
    const sourceIdentities = new Set();
    const duplicate = (page, message) => {
        if (!page.sourceIdentity) throw new Error(message);
        const location = page.sourceLocation ?? { file: "<journal>", line: 1 };
        const source =
            page.sourceAuthored && page.sourceIdentity.name !== undefined ?
                ` "${page.sourceIdentity.name}"`
            :   "";
        throw Object.assign(
            new Error(
                `${location.file}:${location.line}:1: error: note "${noteName}" repeats a private page${source}`,
            ),
            { located: true },
        );
    };
    for (const page of rawPages) {
        if (page.sourceIdentity) {
            const key = JSON.stringify(page.sourceIdentity);
            if (sourceIdentities.has(key))
                duplicate(page, `note "${noteName}" repeats a private page source identity`);
            sourceIdentities.add(key);
        }
        if (page.continues) {
            const key = `${page.name}\u0000${page.continues}`;
            if (continuations.has(key)) {
                duplicate(
                    page,
                    `note "${noteName}" has two captioned items both captioned "${page.continues}" in "${page.name}"; give one an {#anchor}`,
                );
            }
            continuations.add(key);
            continue;
        }
        if (page.anchorSlug) {
            if (anchors.has(page.anchorSlug)) {
                duplicate(
                    page,
                    `note "${noteName}" declares the anchor {#${page.anchorSlug}} on more than one heading; an anchor must be unique within its note`,
                );
            }
            anchors.add(page.anchorSlug);
            continue;
        }
        if (names.has(page.name)) {
            duplicate(
                page,
                `note "${noteName}" has more than one page named "${page.name}"; a page is identified by its heading, so the two would compile to one document — rename one, or give it an {#anchor}`,
            );
        }
        names.add(page.name);
    }
}

/**
 * The anchor half of {@link assertUniquePages}.
 *
 * @deprecated Call {@link assertUniquePages}, which checks page names too.
 * @param {Array<{anchorSlug: string|null, name: string}>} rawPages - From
 *   {@link splitPages}.
 * @param {string} noteName - The note, for the error message.
 */
export function assertUniqueAnchors(rawPages, noteName) {
    assertUniquePages(rawPages, noteName);
}

/**
 * The id of one page within its entry.
 * Private pages use captured source identity, retaining literal explicit anchors.
 * Public pages use their anchor or displayed section and continuation names.
 * @param {string} entryId - The owning JournalEntry's id.
 * @param {{anchorSlug: string|null, name: string, continues?: string,
 *   sourceIdentity?: {anchor?: string, name?: string, continues?: string, ordinal?: number, key?: string, privateOnly?: boolean}}} page - A split page.
 * @returns {string} A deterministic Foundry id.
 */
export function journalPageId(entryId, page) {
    if (page.sourceIdentity) {
        if (page.sourceIdentity.anchor) return anchorPageId(entryId, page.sourceIdentity.anchor);
        const { name, continues, ordinal, key } = page.sourceIdentity;
        if (name !== undefined) {
            const seed = continues ? `${name}:after:${continues}` : name;
            return ordinal ?
                    makeId(
                        "journal-private-page",
                        JSON.stringify([entryId, name, continues, ordinal]),
                    )
                :   makeId("journal-page", `${entryId}:${seed}`);
        }
        return makeId("journal-private-page", `${entryId}:${key}`);
    }
    if (page.anchorSlug) return anchorPageId(entryId, page.anchorSlug);
    return page.continues ?
            makeId("journal-page", `${entryId}:${page.name}:after:${page.continues}`)
        :   makeId("journal-page", `${entryId}:${page.name}`);
}

/**
 * The name of a page a heading or caption begins: its visible text.
 *
 * Foundry shows a page name as plain text, so inline markup — emphasis, a
 * code span, a Markdown link, or the `@UUID[...]{label}` a resolved wikilink
 * has already become, inside its wrapping `<span>` — reduces to the text a
 * reader sees, the same text a reference to the caption displays. The markup
 * itself stays in the page's content, where it renders.
 *
 * @param {string} markdown - A heading or caption, as the journal pass sees it.
 * @returns {string} Its visible text, whitespace collapsed.
 */
function pageNameText(markdown) {
    if (!markdown) return "";
    const [inline] = md.parseInline(markdown, {});
    const text = (inline?.children ?? [])
        .map((token) =>
            token.type === "text" || token.type === "code_inline" ? token.content
            : token.type === "softbreak" || token.type === "hardbreak" ? " "
            : "",
        )
        .join("");
    return text
        .replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Whether a caption carries markup an `image` page's `caption` field cannot
 * hold.
 *
 * `image.caption` is a `StringField`; `text.content` is an `HTMLField`.
 * Parsed as inline Markdown, plain prose tokenises as `text` alone, wrapping
 * at most on a `softbreak` — anything else (emphasis, a code span, a link, an
 * inline image) is a token an image page has nowhere to render.
 *
 * @param {string} caption - The figure's raw caption markdown.
 * @returns {boolean} Whether the caption needs a `text` page.
 */
function captionCarriesMarkup(caption) {
    if (!caption) return false;
    const [inline] = md.parseInline(caption, {});
    return (inline?.children ?? []).some(
        (token) => token.type !== "text" && token.type !== "softbreak",
    );
}

/**
 * The one picture a `figure`-kind fence holds, when it holds exactly one and
 * nothing else — the shape an `image` page can draw on its own. A grouped
 * fence, two pictures or more, keeps the `text` page a single `src` cannot
 * hold, and an embed that resolves to a sound rather than a picture does too,
 * there being no audio page type.
 *
 * By the time a journal note's markdown reaches this pass, an embed has
 * already been rewritten into the ordinary `![alt](src)` image every surface
 * renders ({@link module:engine/content-embeds}), so the file this needs is
 * already sitting in the fence's own contents rather than behind an address
 * this pass would have to resolve a second time.
 *
 * @param {object} figure - The figure record, `kind` already derived.
 * @param {object} page - From {@link splitPages}; `page.markdown` starts on
 *   the figure's own opening line, so `figure`'s line-based offsets translate
 *   into it directly.
 * @returns {string|null} The picture's `src`, or `null`.
 */
function soleFigurePicture(figure, page) {
    if (figure.kind !== "figure" && figure.kind !== "map") return null;
    const offset = figure.line - 1;
    const lines = page.markdown.split("\n");
    const contents = lines.slice(figure.bodyStart - offset, figure.bodyEnd - offset).join("\n");
    const images = imagesIn(contents);
    if (images.length !== 1) return null;
    const extension = path.extname(images[0].src).toLowerCase();
    return IMAGE_EXTENSIONS.includes(extension) ? images[0].src : null;
}

/**
 * The fields particular to the Foundry page a captioned item begins.
 *
 * A captioned item holding exactly one picture, captioned with no inline
 * markup, becomes a page of type `image`: `src` the picture, `image.caption`
 * the caption text, the page named for the figure's own number. Every other
 * item — grouped, an audio embed, or a caption `image.caption` cannot hold —
 * becomes a page of type `text`.
 *
 * The `text` page's content is rendered and then relabeled. The render sees
 * only this one fence — {@link scanFigures}, called again inside
 * {@link module:engine/content-figures.renderFigureBlocks} on this page's own
 * markdown, recounts it as the first of its kind regardless of its true,
 * note-wide number. The fence is the whole of the figure on this page, so its
 * label paragraph is the one element to correct, to the number the note-wide
 * scan in {@link buildJournalEntry} already assigned.
 *
 * @param {object} figure - The figure record from {@link scanFigures},
 *   carried onto the page by {@link splitPages}.
 * @param {object} page - From {@link splitPages}.
 * @param {string} pageId - The page's `_id`, threaded into footnote anchors.
 * @param {Map<string, number>} footnoteNumbers - Shared across the note.
 * @param {(address: string) => string|undefined} [resolveRole] - See
 *   {@link splitPages}.
 * @param {import("./content-scripts.mjs").RunContext} [runs] - The package's
 *   languages, faces and maps — see {@link module:engine/helpers.renderFoundryMarkdown}.
 * @returns {{name: string, type: "image", src: string, image: {caption?: string}}
 *   |{name: string, type: "text", text: {format: number, content: string}}}
 */
function buildFigurePageFields(figure, page, pageId, footnoteNumbers, resolveRole, runs) {
    const picture = soleFigurePicture(figure, page);
    if (picture && !captionCarriesMarkup(figure.caption)) {
        let src = picture;
        try {
            src = resolveImg(picture) ?? picture;
        } catch {
            // Left as the authored pathname — the same fallback an inline
            // image's own render takes when no configuration resolves it.
        }
        return {
            name: figure.label || pageNameText(figure.caption),
            type: "image",
            src,
            image: figure.hasCaption ? { caption: figure.caption } : {},
        };
    }
    const label =
        figure.hasCaption ?
            `${figure.label ? `${figure.label}: ` : ""}${md.renderInline(figure.caption)}`
        :   figure.label;
    const content = renderFoundryMarkdown(
        page.markdown,
        undefined,
        footnoteNumbers,
        pageId,
        resolveRole,
        runs,
        { foundryJournal: true },
    );
    return {
        name: figure.label || pageNameText(figure.caption),
        type: "text",
        text: {
            format: 1,
            content: content.replace(
                /<p class="content-figure-label">[\s\S]*?<\/p>/,
                () => `<p class="content-figure-label">${label}</p>`,
            ),
        },
    };
}

/**
 * Compile split pages into JournalEntryPage documents.
 *
 * @param {Array<object>} rawPages - From {@link splitPages}.
 * @param {string} entryId - The owning JournalEntry's `_id`.
 * @param {string} noteName - The note, for error messages.
 * A page whose opening heading carries `.secret` is marked as a spoiler by the
 * one ownership value Foundry reads as "nobody but a GM"; so is a captioned
 * item's page and a continuation page inside such a section. Every other page
 * states no ownership and inherits the journal's. A caption's own classes carry
 * no `.secret`, because {@link scanFigures} validates them against a closed
 * vocabulary without it.
 *
 * @param {Array<object>} figures - From {@link scanFigures}, numbered across
 *   the whole note. Read by a page a heading started; a page a figure started
 *   carries its own figure already, from {@link splitPages}.
 * @param {(address: string) => string|undefined} [resolveRole] - See
 *   {@link splitPages}.
 * @param {import("./content-scripts.mjs").RunContext} [runs] - The package's
 *   languages, faces and maps — see {@link module:engine/helpers.renderFoundryMarkdown}.
 * @returns {Array<{_id: string, name: string, type: string,
 *   title: {show: boolean, level: number},
 *   text: {format: number, content: string}, _key: string,
 *   ownership?: {default: number}}>} The page documents, in order.
 * @throws {Error} When the note has no content at all, or repeats an anchor.
 */
export function buildPages(rawPages, entryId, noteName, figures, resolveRole, runs) {
    if (rawPages.length === 0) {
        throw new Error(
            `note "${noteName}" has no Introduction content and no H1 headings — nothing to compile`,
        );
    }
    assertUniquePages(rawPages, noteName);
    const footnoteNumbers = new Map();
    for (const page of rawPages) {
        const env = {};
        md.parse(page.markdown ?? "", env);
        for (const { label } of env.footnotes?.list ?? []) {
            if (!footnoteNumbers.has(label)) footnoteNumbers.set(label, footnoteNumbers.size + 1);
        }
    }
    return rawPages.map((page) => {
        const pageId = journalPageId(entryId, page);
        const withheld = (page.classes ?? []).includes(WITHHELD_CLASS);
        const fields =
            page.figure ?
                buildFigurePageFields(page.figure, page, pageId, footnoteNumbers, resolveRole, runs)
            :   {
                    name: page.name,
                    type: "text",
                    text: {
                        format: 1,
                        content:
                            page.markdown ?
                                renderFoundryMarkdown(
                                    page.markdown,
                                    figures,
                                    footnoteNumbers,
                                    pageId,
                                    resolveRole,
                                    runs,
                                    { foundryJournal: true },
                                )
                            :   "",
                    },
                };
        return {
            _id: pageId,
            ...fields,
            // A continuation resumes its section, whose title its first
            // page already shows.
            title: { show: !page.continues, level: page.level ?? 1 },
            ...(withheld ? { ownership: { default: WITHHELD_OWNERSHIP } } : {}),
            _key: `!journal.pages!${entryId}.${pageId}`,
        };
    });
}

/**
 * Assemble one JournalEntry document from a note's converted markdown.
 *
 * Shared with the scenes pass, which needs the *same* entry a map note's prose
 * compiles into so it can bundle it into an Adventure alongside the Scene. Two
 * passes deriving the same document from the same body is what keeps a map
 * pin's `pageId` pointing at a page that actually exists.
 *
 * @param {object} params
 * @param {string} params.id - The entry's `_id`.
 * @param {string} params.name - The entry's name.
 * @param {string} params.markdown - The body, tables expanded and wikilinks
 *   resolved.
 * @param {string} [params.leadName] - Name for the page before the first
 *   heading; see {@link splitPages}.
 * @param {string|null} [params.folder] - The folder id, or `null`.
 * @param {object} [params.stats] - The `_stats` block to stamp. Passed by the
 *   caller because it is a property of the *pack* being written, not of the
 *   entry: a module may ship the same content for two systems, and each pack's
 *   documents record the system version they were built against. A
 *   caller with no pack in hand gets the package-wide block.
 * @param {Array<{id: string, name: string, html: string}>} [params.infoboxes] -
 *   Emitted boxes, each rendered to HTML. Each becomes a separate page after
 *   the authored pages. Its identity uses the box id in a generated-page
 *   namespace, independent of authored headings and anchors.
 * @param {string} [params.notice] - A statement about the entry rather than
 *   about its subject, already rendered to HTML — see {@link
 *   module:engine/draft-notice}. It leads the first authored page,
 *   because a reader deciding whether to rely on the entry has to be told
 *   before they read it rather than after.
 * @param {(address: string) => string|undefined} [params.resolveRole] - From
 *   a picture's address to the role its asset declares, so a figure page's
 *   name reads `Map 1` rather than `Figure 1` where it is due — see
 *   {@link module:engine/content-figures.scanFigures}.
 * @param {import("./content-session.mjs").ContentSyntax} [params.syntax] - Session scanner projections.
 * @param {import("./content-scripts.mjs").RunContext} [params.runs] - The package's
 *   languages, faces and maps — see {@link module:engine/helpers.renderFoundryMarkdown}.
 * @param {{source: string, lineMap?: object[], generatedFrom?: number, file?: string, bodyLine?: number, referenceName?: (target: string) => string|undefined}} [params.pageSource] - Captured source provenance for a private destination.
 * @param {boolean} [params.playerHandouts=false] - Extract player handouts into journal pages.
 * @returns {object} The JournalEntry document, keyed for the pack.
 */
export function buildJournalEntry({
    id,
    name,
    markdown,
    leadName,
    folder = null,
    stats = defaultStats(),
    infoboxes = [],
    notice = "",
    resolveRole,
    syntax,
    runs,
    pageSource,
    playerHandouts = false,
}) {
    const handouts =
        playerHandouts ?
            extractableHandouts(markdown).map((block) => ({
                block,
                pageId: anchorPageId(id, block.id),
            }))
        :   [];
    if (handouts.length) {
        const lines = markdown.split("\n");
        for (const { block, pageId } of [...handouts].reverse()) {
            const link = `@UUID[JournalEntry.${id}.JournalEntryPage.${pageId}]{${block.title}}`;
            lines.splice(
                block.start,
                block.end - block.start + 1,
                link,
                ...Array(block.end - block.start).fill(""),
            );
        }
        markdown = lines.join("\n");
    }
    const rawPages = splitPages(markdown, leadName, resolveRole, syntax, pageSource);
    const pages = buildPages(
        rawPages,
        id,
        name,
        scanFigures(markdown, { resolveRole }).figures,
        resolveRole,
        runs,
    );
    for (const { block, pageId } of handouts) {
        const attributes = Object.entries(block.attributes)
            .filter(([key]) => key !== "title")
            .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
            .join(" ");
        const body = `::: {.handout #${block.id} title=${JSON.stringify(block.title)} ${attributes}}\n${block.body}\n:::`;
        pages.push({
            _id: pageId,
            name: block.title,
            type: "text",
            title: { show: true, level: 1 },
            text: {
                format: 1,
                content: renderFoundryMarkdown(
                    body,
                    undefined,
                    undefined,
                    pageId,
                    resolveRole,
                    runs,
                    { foundryJournal: true },
                ),
            },
            ownership: { default: 2 },
            _key: `!journal.pages!${id}.${pageId}`,
        });
    }
    for (const box of infoboxes) {
        const pageId = makeId("journal-infobox-page", `${id}:${box.id}`);
        pages.push({
            _id: pageId,
            name: box.name,
            type: "text",
            title: { show: true, level: 1 },
            text: { format: 1, content: box.html },
            _key: `!journal.pages!${id}.${pageId}`,
        });
    }
    if (notice.trim() && pages.length) {
        pages[0].text.content = `${notice}\n${pages[0].text.content}`;
    }
    return {
        name,
        pages,
        folder,
        sort: 0,
        ownership: { default: 0 },
        flags: {},
        _id: id,
        _stats: stats,
        _key: `!journal!${id}`,
    };
}

/**
 * Journals pack compiler.
 *
 * Walks the content tree and compiles every `type: doc` note, and every note of
 * a doc-carrying type, into one JournalEntry document: the body split into
 * pages on its top-level H1 headings, each rendered to HTML. A doc-carrying
 * note's entry is that document's documentation, filed in the document's own
 * folder.
 */
export class Journals extends BasePackCompiler {
    static id = "journals";
    static label = "journal";

    /**
     * A note with no id is skipped with a warning rather than failing the
     * build: unlike an item or a macro, an unidentified journal note is prose
     * that simply never became an entry.
     */
    static requiresId = false;

    /**
     * **None.** A JournalEntry has no artwork — no `img` property, and no
     * nested place for one — so a note whose whole document is prose has
     * nowhere to put an authored path.
     *
     * The emptiness is the declaration, in the sense `JOURNAL_ONLY_FIELDS` is:
     * it is what separates a pass that emits no art from one that has simply
     * not said, and it is the fact the frontmatter lint reports a `lore` note's
     * inert `img:` from.
     *
     * @type {readonly string[]}
     */
    static emitsArt = Object.freeze([]);

    /**
     * How many of the compiled entries were documentation for a document
     * compiled elsewhere, for the summary.
     *
     * @type {number}
     */
    docEntries = 0;

    /**
     * Journal notes, plus every doc-carrying note — an item's prose is its
     * documentation, so it compiles here and the item keeps a pointer to it;
     * a macro's is the same arrangement, and so is a map's,
     * whose prose is the place description its pins point at.
     *
     * Two memberships, and they mean different things.
     * {@link module:engine/ids.JOURNAL_TYPES} is the types whose whole document
     * *is* a journal — `doc`, `place`, `lore` and `scenario`,
     * which the content format has always described and nothing compiled.
     * {@link sohl.utils.packs.docEntryTypes}, read through
     * {@link sohl.utils.packs.hasDocEntry}, is the types whose prose becomes a
     * journal *beside* another document. The second is the one the link
     * manifest also reads, so what compiles and what is published cannot drift
     * apart; the first has no second document to point at.
     *
     * @param {object} fm - The note's frontmatter.
     * @returns {boolean} True for a journal-only note or a doc-carrying one.
     */
    selects(fm) {
        return selectsJournal(fm, this.corpus?.config);
    }

    /**
     * **A journal that would be empty is not created**, and that is the whole
     * rule — one test, asked of every note this pass claims, whether its
     * journal is its own document or the documentation standing beside an item.
     * A note with no prose gets no entry: the items pass leaves its description
     * empty rather than pointing at nothing, a map gets no pin target, and
     * {@link module:engine/foundry-entries} publishes no UUID, so nothing names
     * a document that was not made.
     *
     * An entry holding only its infobox is empty by this test. The panel is a
     * rendering of `data:` that the content index already carries, so a
     * compendium entry of nothing else tells a reader what the index told them.
     * A frontmatter dictionary or glossary supplies pages of its own, so it
     * qualifies before the shared body expansion inserts it.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} body - The note body, frontmatter stripped.
     * @returns {boolean} True to skip the note.
     */
    skipNote(fm, body) {
        return !journalHasContent(body) && !hasLexicalEntries(fm);
    }

    /**
     * Compile one note into a JournalEntry.
     *
     * A `doc` note becomes the entry its frontmatter describes. A
     * **doc-carrying note** — every item, actor, map and macro note — becomes
     * that document's documentation instead: the same prose, the same pages,
     * in the same folder, under an id derived from the note's, so the pointer
     * the items pass wrote resolves to it (see
     * {@link sohl.utils.packs.itemDocPointer}). A macro's `{#script}` page is
     * compiled here like any other; nothing is withheld from the journal
     * because the macro pass also reads it.
     *
     * @param {object} fm - The note's frontmatter.
     * @param {string} markdown - The body, tables expanded and wikilinks
     *   resolved. The links are resolved from the note as authored — against
     *   the note's own id, not the entry's.
     * @returns {object} The JournalEntry document.
     */
    buildEntry(fm, markdown) {
        const name = resolveName(fm);
        const ownsDoc = hasDocEntry(fm.type, this.corpus?.config);
        const id = ownsDoc ? itemDocEntryId(fm.id) : fm.id;

        // A documentation entry is filed exactly where the document it
        // describes is, so the journals pack mirrors the items pack and a doc
        // sits under the same heading a reader found the item under.
        //
        // An address is resolved wherever it is written, including here — and
        // resolving it *here* keeps the folders agreeing. A folder note has one definition and one address, so the
        // journals pack materialises the very folder the items pack does, by
        // the same id. There is no second folder file left to disagree
        // with the first, and so no arrangement to assume: the mirroring
        // failure is unrepresentable rather than merely reported.
        const { value: authoredFolder } = folderField(fm);
        const folder = this.folderResolver(authoredFolder, { isAddress: true });

        // What the note summarises, in the panel every medium draws from one
        // definition. Links are compendium references rather than website
        // URLs: a player reading this at the table stays in Foundry.
        const boxes = noteInfoboxes(fm, {
            audience: this.populationAudience,
            resolve: (ref, hint) => resolveReference(this.linkIndex, ref, hint),
            // This compile's own router, so the panel's `available` is decided
            // by the pack list this build is being driven by.
            router: this.router,
            dates: reckoningContext(this.linkIndex),
            contentPackage: this.linkIndex?.contentPackage,
        });

        // The markdown this pass reads has already had its embeds rewritten
        // into ordinary images, each `src` the pathname `pathnameRoles` keys
        // its roles by — so a captioned map names itself `Map 1` here
        // exactly as the website and the book name the same picture.
        const roles = pathnameRoles(this.linkIndex);
        const appendix = seeAlsoMarkdown(
            seeAlsoEntries(fm, (ref) => resolveReference(this.linkIndex, ref)),
            linkToUuid,
            1,
        );
        let pageSource = this.journalPageSource(fm);
        if (pageSource && appendix) {
            const sourceLine = Math.max(0, pageSource.source.split("\n").length - 1);
            pageSource = {
                ...pageSource,
                lineMap: [
                    ...pageSource.lineMap,
                    ...Array.from({ length: appendix.split("\n").length + 1 }, () => ({
                        line: sourceLine,
                        generated: true,
                    })),
                ],
            };
        }

        return buildJournalEntry({
            syntax: this.corpus?.syntax,
            playerHandouts: fm.type === "scenario" && fm.subType === "adventure",
            pageSource,
            id,
            name,
            markdown: [markdown, appendix].filter(Boolean).join("\n\n"),
            resolveRole: (pathname) => roles.get(pathname),
            runs:
                this.corpus?.runs?.romandon ?
                    {
                        ...this.corpus.runs,
                        romandon: romandonPageSelection(
                            this.corpus.runs.romandon,
                            this.currentNote?.source,
                            this.corpus.config?.contentPackage,
                            this.corpus.foreign?.index,
                        ),
                    }
                :   this.corpus?.runs,
            infoboxes: boxes.map((box) => ({
                id: box.id,
                name: `${
                    box.id === "note" ? "Properties"
                    : box.id === "sohl" ? "SoHL"
                    : "HM3"
                } Infobox`,
                html: infoboxesToHtml([box], { link: linkToUuid }),
            })),
            // Whether the entry is settled, asked of the tag through the one
            // reader of it. This sits here rather than in `buildJournalEntry`
            // for the reason `skipNote` runs first: a note with no prose
            // compiles into nothing, and a notice composed before that test
            // would be content enough to give it an entry.
            notice: draftNoticeFor(fm),
            // A doc-carrying note's lead page is the document itself, not an
            // "Introduction" — see {@link splitPages}.
            leadName: ownsDoc ? name : undefined,
            folder,
            stats: this.stats,
        });
    }

    /** @inheritdoc */
    async prepare() {
        await super.prepare();
        const config = this.corpus.config ?? loadPackConfig();
        this.populationPlan = populationJournalPlan(this.corpus.records, {
            router: this.router ?? routerFor(config),
            config,
            parsed: this.corpus.parsed,
            contentBase: this.contentBase,
            privateTables: this.corpus.audiences?.all.sqlTables,
            foreign: this.corpus.foreign,
            resolve: (address) =>
                resolvePopulationReference(this.corpus.audiences.all.linkIndex, address),
        });
    }

    /** @inheritdoc */
    async finish(stats) {
        const plan = this.populationPlan;
        if (plan.pack !== this.packName) return;
        for (const subject of plan.subjects) {
            const markdown = populationJournalMarkdown(subject, (address) =>
                this.corpus?.audiences?.all?.linkIndex ?
                    resolvePopulationReference(this.corpus.audiences.all.linkIndex, address)
                :   undefined,
            );
            this.writeEntry(
                buildJournalEntry({
                    id: subject.id,
                    name: `${subject.name} — ${subject.facts.length ? "Population" : "Private facts"}`,
                    markdown: plan.secretSections ? `:::spoiler\n${markdown}\n:::` : markdown,
                    stats: this.stats,
                }),
            );
            stats.compiled++;
        }
        this.compiledCount = stats.compiled;
    }

    /** @inheritdoc */
    onCompiled(fm) {
        if (hasDocEntry(fm.type, this.corpus?.config)) this.docEntries++;
    }

    /** @inheritdoc */
    reportCompiled(stats) {
        log.info(
            `Compiled ${stats.compiled} journal entr${stats.compiled === 1 ? "y" : "ies"} (${this.docEntries} documentation entr${this.docEntries === 1 ? "y" : "ies"})`,
        );
    }

    /** @inheritdoc */
    reportDetail(stats) {
        log.debug(`Skipped ${stats.skippedOther} non-doc file(s) (not type:doc)`);
    }
}
