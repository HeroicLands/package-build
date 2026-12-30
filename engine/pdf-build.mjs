/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The content tree, built into a book.
 *
 * The I/O half of the PDF surface: it reads the configuration, the document
 * tree and the notes, drives the passes the site build already owns, hands the
 * result to {@link module:engine/pdf-render} and runs Typst over what comes
 * back. Everything about *what the book says* is decided in the pure half; this
 * module is where the filesystem and the compiler live.
 *
 * ## The same passes, deliberately
 *
 * A reader who finds the book and the website describing the tree differently
 * has found a bug in one of them, so the book does not get its own walk, its
 * own frontmatter reader or its own link resolver. It collects pages with
 * {@link module:engine/site-build.collectContentPages}, indexes them with
 * `siteGates`, and expands each body with
 * {@link module:engine/content-expand.expandContent} for the `book` target —
 * the same calls the site makes. What differs is how a link is written, the
 * figure numbering, which runs across the whole book, the last step and the
 * *selection*: the site publishes every page, and the book publishes what its
 * document tree asked for.
 *
 * The book builds when the authored tree contains content pages. The same
 * {@link module:content-config.publishesContentPages} decision governs the
 * site and the content index.
 *
 * ## Every gate reports; none exits
 *
 * A filter that selects nothing, a `file:` that resolves nowhere, a table that
 * will not run and a missing Typst binary are all findings handed back to the
 * caller. `bin/package-build.mjs` decides what to do about them — which is the
 * rule the whole engine is built on, and what lets one pass serve a lint, a
 * build step and a unit test.
 *
 * ## Typst is a binary, not a dependency
 *
 * The compiler is invoked as an external program, found on `PATH` or named by
 * `pdf.binary`. The alternative — a native npm package — would put a
 * platform-specific compiled artefact into the dependency tree of three
 * repositories, only one of which is mostly a book, and would have to resolve
 * on every consumer's CI runner before any of them could install the
 * toolchain at all. A missing binary is reported as a finding and leaves the
 * `.typ` source on disk, which is both the diagnostic and the thing a consumer
 * can compile by hand.
 *
 * ## The faces are the toolchain's and the compiler's, never the machine's
 *
 * Every face the book sets resolves from one of two places that travel with the
 * build: the faces this package ships — see {@link BOOK_FONTS_PATH} — and the
 * ones the compiler embeds. The compile passes the shipped directory as
 * `--font-path` and `--ignore-system-fonts` alongside it, so a machine carrying
 * its own copy of a named family cannot quietly set a different book from the
 * same source.
 *
 * `pdf.fonts.path` is searched as well, so a consumer naming a face of its own
 * in `pdf.fonts` still resolves it — and a name nothing resolves is reported,
 * because the compiler says so and a compile that says it still exits 0 with a
 * book set in the fallback.
 *
 * @module
 */

import { romandonPageSelection } from "./romandon.mjs";
import { projectPopulationFrontmatter } from "./population-values.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import YAML from "yaml";

import { CONFIG_FILENAMES, loadPackConfig, packConfigPath } from "./pack-config.mjs";
import { runContext } from "./content-scripts.mjs";
import { routerFor } from "./pack-router.mjs";
import { publishesContentPages } from "../content-config.mjs";
import { indexRecordsFor } from "./content-index.mjs";
import { createContentSession } from "./content-session.mjs";
import { createPdfFindingFilter, pdfTableFindings } from "./pdf-exceptions.mjs";
import { privateArtRoots } from "./art-inputs.mjs";
import { recipesFor, renderRecipeSet } from "./image-recipe-build.mjs";
import { classifyBeingMasters } from "./art-being-ratio.mjs";
import { assertPrivateArtRoots } from "./art-masters.mjs";
import { ownDocumentSystem, readCanonicalKey, renderAddress } from "./address.mjs";
import { canonicalKey } from "./content-address.mjs";
import { isNoteRecord, noteFile } from "./index-records.mjs";
import { coverage, isPrintable, recordKey } from "./pdf-coverage.mjs";
import {
    elsewhereFor,
    homeEntries,
    movedPages,
    pageTable,
    readEntryPages,
    typstFailure,
} from "./pdf-pages.mjs";
import {
    cachedDependencies,
    openConfiguredNotesDatabase,
    prepareTreeSqlTables,
} from "./sql-tables.mjs";
import { parseDocumentTree, runTreeFilters, planDocument } from "./pdf-toc.mjs";
import { collectContentPages, siteGates, gatesFailed, resolveSitePass } from "./site-build.mjs";
import { figureIndexKeys, resolveInfoboxRef } from "./site-index.mjs";
import { expandContent, expandTables } from "./content-expand.mjs";
import { linkFindingMessage } from "./wikilink-syntax.mjs";
import { isErrorFinding, referenceSeverity } from "./reference-warnings.mjs";
import {
    positionOfFrontmatterPath,
    positionOfLiteral,
    positionOfYamlPath,
    yamlKeyPath,
} from "./diagnostics.mjs";
import { artPathname, assetAddressIndex, pathnameRoles } from "./art-fields.mjs";
import { embedRole } from "./content-embeds.mjs";
import { seeAlsoEntries, seeAlsoMarkdown, seeAlsoWebLink } from "./see-also.mjs";
import { eventNoteIndex } from "./event-fields.mjs";
import { numberFigures, scanFigures } from "./content-figures.mjs";
import { imagesIn, parseImageDirective } from "./content-images.mjs";
import { symbolImagesIn } from "./content-symbols.mjs";
import {
    bookImageWidthIn,
    PDF_IMAGE_INCHES,
    PDF_PAGE,
    PDF_EDITIONS,
    pdfColumnWidth,
    pdfTextHeight,
    pdfTextWidth,
    resamplePdfImages,
} from "./pdf-images.mjs";
import { assetPathnameKey, pathnameProblem, resolvePathname } from "./pathnames.mjs";
import {
    createParser,
    absolutePageUrl,
    labelFor,
    markdownToTypst,
    renderBook,
    resolveDanglingLabels,
} from "./pdf-render.mjs";
import { draftNoticeTypst } from "./draft-notice.mjs";
import { isDraftNote, isGmNote } from "./note-vocabulary.mjs";
import { infoboxTypstPreamble, infoboxesToTypst, linkToTypst } from "./infobox-render.mjs";
import { noteInfoboxes } from "./infobox-registry.mjs";
import { resolveIconGlyphs } from "./pdf-fonts.mjs";
import { drawMapsFrom } from "./derived-sections.mjs";
import { generatedDrawing } from "./generated-sections.mjs";
import { bookRomandonFace, romandonFaceFindings } from "./romandon-face.mjs";
import { deliveredRomandonFace, typstScriptFontPath } from "./script-font-delivery.mjs";

/**
 * The file on disk an authored image pathname names, or `null`.
 *
 * Two of the four forms {@link module:engine/pathnames.resolvePathname}
 * derives, taken together: `local` is the file in this repository's own tree,
 * and `pdf` is where the book stages a copy of it.
 *
 * **Typst decides where that copy goes.** It resolves a path against its root —
 * the directory holding the source it is given — and refuses to read anything
 * above it. So a file reaches the compiler by being copied under the output
 * directory rather than by widening the root to the whole repository: the
 * emitted `.typ` and everything it opens sit in one directory, which is what
 * makes source from `--no-compile` compilable by hand with no flags, and what keeps
 * a build from touching a path outside its own output.
 *
 * A file **this** package ships stages directly. A picture of a picture
 * package it declares under `art.packages` has no file in this tree: it is
 * marked `served`, `from` names where its render is written under
 * `build/art`, and the book draws it from its master only — without one the
 * caller treats it as a picture the book does not carry. A pathname naming
 * another package's file, or a URL, names something no build here can open — a
 * build reaches no network — and the caller reports it as a picture the book
 * will not carry.
 *
 * @param {string} src - The pathname, as authored.
 * @param {object} config - The resolved configuration.
 * @returns {{from: string, to: string, served?: true}|null} The file, and where
 *   under the output directory it is staged.
 */
export function stagedImagePath(src, config) {
    const forms = resolvePathname(src, config);
    if (!forms || forms.state !== "package") return null;
    if (forms.own) {
        return {
            from: path.resolve(config.rootDir, forms.local),
            to: forms.pdf,
        };
    }
    if (forms.served) {
        return {
            from: path.resolve(config.rootDir, "build", "art", forms.pdf.slice("assets/".length)),
            to: forms.pdf,
            served: true,
        };
    }
    return null;
}

/**
 * Refuse a staged copy whose source leaves the package root or whose target
 * leaves the book's output directory.
 *
 * @param {{from: string}} staged - What {@link stagedImagePath} answered.
 * @param {string} target - The absolute target file.
 * @param {string} rootDir - The package root.
 * @param {string} outDir - The book's output directory.
 * @returns {void}
 * @throws {Error} When either path escapes its directory.
 */
export function assertStagedInside(staged, target, rootDir, outDir) {
    const inside = (parent, child) => {
        const relative = path.relative(path.resolve(parent), path.resolve(child));
        return (
            relative !== "" &&
            relative !== ".." &&
            !relative.startsWith(`..${path.sep}`) &&
            !path.isAbsolute(relative)
        );
    };
    if (!inside(rootDir, staged.from) || !inside(outDir, target))
        throw new Error(
            `\`${path.relative(rootDir, staged.from)}\` resolves outside the package or the ` +
                "book's output directory, so the book does not copy it",
        );
}

/**
 * Where the book keeps the pictures its section plates are drawn over.
 *
 * Typst resolves a path against its root, which is the directory holding the
 * source it is given, and refuses to read anything above it. So a banner
 * reaches the compiler by being **copied under the output directory** rather
 * than by widening the root to the whole repository: the emitted `.typ` and
 * everything it opens then sit in one directory, which is what makes the
 * source from `--no-compile` compilable by hand with no flags.
 *
 * The declared path is mirrored beneath it, so two banners with the same base
 * name cannot land on each other.
 *
 * @type {string}
 */
const STAGED_PLATES = "plates";

/** Where the book draws the map from a place, beside its Typst source. */
const BOOK_MAP_DIR = "maps";

/** Resolve an asset file through the same indexed pathname as a body image. */
function bookAssetKey(file, config) {
    const relative = path.relative(config.paths.assets, path.resolve(config.rootDir, file));
    if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
    return assetPathnameKey(relative.split(path.sep).join("/"), config);
}

/**
 * Copy every banner the document tree names into the output directory.
 *
 * **A missing banner is not a failure.** A section plate implies a banner per
 * section and art arrives later than rendering does, so a section that names
 * none draws its plate over the book's ink and says nothing about it. One that
 * names a file the build cannot read is a different matter — that is a
 * statement the tree makes and the build cannot honour — and it is reported.
 *
 * @param {object[]} entries - The plan's entries.
 * @param {object} config - The resolved configuration.
 * @param {string} outDir - Where the book is written.
 * @param {object[]} findings - Collected here rather than thrown.
 * @param {string} treeFile - The file the book's tree was read from — its
 *   `document`, or the configuration for a tree written inline — which is
 *   where a banner is declared.
 * @param {string} [treeText] - That file's source, so a finding is located at
 *   the `banner:` key that declared the value.
 * @returns {Map<string, string>} Declared path → the staged file's path,
 *   relative to the `.typ`.
 */
export function stageBanners(
    entries,
    config,
    outDir,
    findings,
    treeFile,
    treeText = "",
    masterByPath = new Map(),
    recipeByPath = new Map(),
    unavailableRecipes = new Set(),
) {
    const staged = new Map();
    const seen = new Set();
    for (const entry of entries ?? []) {
        const declared = entry?.presentation?.page?.banner;
        if (typeof declared !== "string" || !declared.trim() || seen.has(declared)) continue;
        seen.add(declared);
        // The banner is declared by the `page:` mapping in force for the entry,
        // which the plan carries as the path to the section that wrote it.
        const at =
            Array.isArray(entry.pageAt) ?
                positionOfYamlPath(treeText, [...entry.pageAt, "banner"], { key: true })
            :   {};
        const from = path.resolve(config.rootDir, declared);
        const within = path.relative(config.rootDir, from);
        if (within.startsWith("..") || path.isAbsolute(within)) {
            findings.push({
                rule: "pdf.banner-outside-package",
                file: treeFile,
                ...at,
                severity: "warning",
                message:
                    `the banner \`${declared}\` is outside this package, so the section ` +
                    "plate is drawn without a picture — a banner is a file this repository ships",
            });
            continue;
        }
        const master = masterByPath.get(bookAssetKey(from, config));
        const screen = recipeByPath.get(bookAssetKey(from, config));
        if (unavailableRecipes.has(bookAssetKey(from, config))) continue;
        const relative = within.split(path.sep).join("/");
        const to = `${STAGED_PLATES}/${master ? `${relative.replace(/\.[^.]+$/, "")}.jpg` : relative}`;
        const dest = path.join(outDir, to);
        try {
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            if (screen) fs.writeFileSync(dest, screen());
            else if (!master) fs.copyFileSync(from, dest);
        } catch (err) {
            if (screen) throw err;
            findings.push({
                rule: "pdf.banner-unreadable",
                file: treeFile,
                ...at,
                severity: "warning",
                message:
                    `the banner \`${declared}\` cannot be read, so the section plate is ` +
                    `drawn without a picture: ${err.message}`,
            });
            continue;
        }
        staged.set(declared, to);
    }
    return staged;
}

/**
 * The file name a downloaded book identifies itself by.
 *
 * The zip and the manifest take their names from the manifest, so an asset's
 * name and its advertised URL cannot disagree. A PDF has no advertised URL, so
 * its name is the book's own file stem — its `out`, default
 * `<contentPackage>-<id>` — with the version appended.
 *
 * @param {string} stem - The book's file stem.
 * @param {string} version - The version being released.
 * @param {"screen"|"print"} [edition] - Output edition, screen by default.
 * @returns {string} `<stem>-<version>.pdf`, or `<stem>.pdf` unversioned.
 */
export function pdfFileName(stem, version, edition = "screen") {
    if (!Object.hasOwn(PDF_EDITIONS, edition)) throw new Error(`unknown PDF edition ${edition}`);
    const safe = String(stem || "content").replace(/[^\w.-]+/g, "-");
    const name = edition === "print" ? `${safe}-print` : safe;
    return version ? `${name}-${version}.pdf` : `${name}.pdf`;
}

/**
 * Read and parse the declared document tree.
 *
 * @param {string} file - Absolute path to the document tree.
 * @param {string} field - The key that names it, for the finding.
 * @returns {{raw: unknown, text: string, findings: object[]}} What it held.
 */
function readDocumentTree(file, field) {
    let text;
    try {
        text = fs.readFileSync(file, "utf8");
    } catch {
        return {
            raw: null,
            text: "",
            findings: [
                {
                    rule: "pdf.tree-unreadable",
                    file,
                    severity: "error",
                    message: `the document tree named by \`${field}\` cannot be read`,
                },
            ],
        };
    }
    try {
        return { raw: YAML.parse(text), text, findings: [] };
    } catch (err) {
        return {
            raw: null,
            text,
            findings: [
                {
                    rule: "pdf.tree-yaml-invalid",
                    file,
                    severity: "error",
                    message: `the document tree is not readable YAML: ${err.message}`,
                },
            ],
        };
    }
}

/**
 * The release assets the declared books produce, in configuration order.
 *
 * Builds nothing and reads no note: each declared main book is listed, and an
 * opted-in companion is listed when its PDF exists. Each path is what
 * {@link buildPdf} writes for that book at `version`, relative to the working
 * directory inside `out` (default the configured `pdf.out`, else
 * `build/dist`). A package that publishes no book — no `pdf:` block, or a
 * content tree holding only a homepage — lists none.
 *
 * @param {object} [opts] - Options.
 * @param {object} [opts.config] - A resolved configuration; loaded when absent.
 * @param {string} [opts.version] - The version stamped in each file name.
 * @param {string} [opts.out] - Where the books are written, overriding `pdf.out`.
 * @param {"screen"|"print"} [opts.edition] - Output edition, screen by default.
 * @returns {Array<{id: string, title: string, file: string}>} The book assets.
 */
export function listBookAssets({ config, version = "", out, edition = "screen" } = {}) {
    if (!Object.hasOwn(PDF_EDITIONS, edition)) throw new Error(`unknown PDF edition ${edition}`);
    const resolved = config ?? loadPackConfig();
    if (!resolved.pdf || !publishesContentPages(resolved)) return [];
    const outDir = path.resolve(
        resolved.rootDir,
        out || resolved.pdf.out || path.join("build", "dist"),
    );
    return resolved.pdf.books.flatMap((book) => {
        const main = path.join(outDir, pdfFileName(book.out, version, edition));
        const companion = main.replace(/\.pdf$/, "_gm.pdf");
        return [
            { id: book.id, title: book.title, file: path.relative(process.cwd(), main) },
            ...(book.gmCompanion && fs.existsSync(companion) ?
                [
                    {
                        id: `${book.id}_gm`,
                        title: `${book.title} — Game Master`,
                        file: path.relative(process.cwd(), companion),
                    },
                ]
            :   []),
        ];
    });
}

/**
 * The configuration file a finding about a configured key names.
 *
 * The path the loader read when it loaded the configuration; for a
 * configuration handed in by a caller, the one configuration file in its
 * `rootDir`, which is where a YAML configuration always sits.
 *
 * @param {object|undefined} config - The configuration the caller supplied.
 * @param {string} rootDir - The resolved configuration's root.
 * @returns {string} Its absolute path, or `rootDir` when there is none to name.
 */
function configFileFor(config, rootDir) {
    if (!config) return packConfigPath();
    const found = CONFIG_FILENAMES.map((name) => path.join(rootDir, name)).find((file) =>
        fs.existsSync(file),
    );
    return found ?? rootDir;
}

/**
 * Build the books the `pdf:` block declares — every one, or the one `book`
 * names.
 *
 * Every declared book's filters run against one corpus and one database first,
 * so coverage and each note's home book are computed over the whole set
 * whichever books are requested. A book whose filters select no note is an
 * error at its `id` and is not built; a section that selects none is left out.
 *
 * A finding about a configured key — an unknown `--book`, a `coverImage`,
 * `document` or `front` file that does not exist — names the configuration
 * file and, for a YAML one, the line and column of that key. A book with a
 * missing file is not built; the others still are.
 *
 * @param {object} [opts] - Options.
 * @param {object} [opts.config] - A resolved configuration; loaded when absent.
 * @param {string} [opts.configPath] - The file `config` was read from, for
 *   findings at a configured key. Defaults to the file the loader read, or to
 *   the configuration file in `config.rootDir`.
 * @param {string} [opts.book] - The `id` of the one book to build; every book
 *   when absent.
 * @param {string} [opts.out] - Where to write, overriding `pdf.out`.
 * @param {string} [opts.version] - Stamped on the title page and the file name.
 * @param {"screen"|"print"} [opts.edition] - Output edition, screen by default.
 * @param {boolean} [opts.compile] - Whether to run Typst. False leaves the
 *   `.typ` source, which is what the unit tests read, and runs a single pass:
 *   a reference to a note another book is home to prints `p. ?`. True renders
 *   every book, measures the page each entry starts on, writes `pages.json`
 *   into the output directory, and renders again with those pages — see
 *   {@link module:engine/pdf-pages}.
 * @param {Function} [opts.readPages] - {@link
 *   module:engine/pdf-pages.readEntryPages}, for tests.
 * @param {import("./content-session.mjs").ContentSession} [opts.session] - Captured content.
 * @param {import("./exception-run.mjs").ExceptionStage} [opts.exceptionTracker] - Shared note exception participant.
 * @returns {Promise<{built: boolean, reason: string|null, findings: object[],
 *   imageReports: object[], books: Array<{id: string, title: string,
 *   built: boolean, typ: string|null, pdf: string|null, stats: object}>,
 *   homes: Map<string, string>, summary: object|null}>}
 *   `built` is true when every requested book was written (and compiled, when
 *   asked); `books` holds each book whose source was written. `homes` maps a
 *   selected note's canonical address to the id of the first book that selects
 *   it, and `summary` is {@link module:engine/pdf-coverage.coverage}'s, over
 *   every declared book whichever was requested; both are empty when a book's
 *   selection could not be read.
 */
export async function buildPdf({
    config,
    configPath,
    book,
    out,
    version = "",
    edition = "screen",
    compile = true,
    readPages = readEntryPages,
    session,
    exceptionTracker,
} = {}) {
    if (!Object.hasOwn(PDF_EDITIONS, edition)) throw new Error(`unknown PDF edition ${edition}`);
    const resolved = config ?? loadPackConfig();
    const findings = [];
    const none = (reason) => ({
        built: false,
        reason,
        findings,
        imageReports: [],
        books: [],
        homes: new Map(),
        summary: null,
    });

    // The fence, first — before any tree is read, before anything is walked.
    if (!publishesContentPages(resolved)) {
        return none(
            fs.existsSync(resolved.paths.content) ?
                "The content tree contains only a homepage, so there is no book to build."
            :   "this package has no content tree, so there is nothing to print",
        );
    }
    if (!resolved.pdf) {
        return none("no `pdf:` block is configured, so this package publishes no book");
    }
    const contentBase = resolved.paths.content;
    if (!fs.existsSync(contentBase)) {
        return none("this package has no content tree, so there is nothing to print");
    }

    const configFile = configPath ?? configFileFor(config, resolved.rootDir);
    // Only a YAML configuration is searched for positions: JavaScript fed to a
    // YAML parser parses as something, and a position that is wrong is worse
    // than none.
    let configText = "";
    if (/\.ya?ml$/i.test(configFile)) {
        try {
            configText = fs.readFileSync(configFile, "utf8");
        } catch {
            configText = "";
        }
    }
    const atKey = (field) => ({
        file: configFile,
        ...positionOfYamlPath(configText, yamlKeyPath(field), { key: true }),
    });

    const declared = resolved.pdf.books.map((entry, index) => ({ book: entry, index }));
    const requested =
        book === undefined ? declared : declared.filter((entry) => entry.book.id === book);
    if (!requested.length) {
        findings.push({
            rule: "pdf.book-unknown",
            ...atKey("pdf.books"),
            severity: "error",
            message:
                `--book \`${book}\` names no declared book; declared: ` +
                declared.map((entry) => entry.book.id).join(", "),
        });
        return none(null);
    }

    const outDir = path.resolve(
        resolved.rootDir,
        out || resolved.pdf.out || path.join("build", "dist"),
    );

    assertPrivateArtRoots(privateArtRoots(resolved), [outDir]);

    const mainBookFiles = new Set(
        declared.map(({ book: entry }) =>
            path.join(outDir, pdfFileName(entry.out, version, edition)).toLowerCase(),
        ),
    );
    const clearCompanion = (entry, { keepSource = false } = {}) => {
        const companion = path
            .join(outDir, pdfFileName(entry.out, version, edition))
            .replace(/\.pdf$/, "_gm");
        if (mainBookFiles.has(`${companion}.pdf`.toLowerCase())) return;
        fs.rmSync(`${companion}.pdf`, { force: true });
        if (!keepSource) fs.rmSync(`${companion}.typ`, { force: true });
    };
    for (const { book: entry } of requested) {
        if (compile || !entry.gmCompanion) clearCompanion(entry);
    }

    const world = await prepareWorld(resolved, {
        contentBase,
        findings,
        companions: (compile ? declared : requested).some(({ book: entry }) => entry.gmCompanion),
        session,
        exceptionTracker,
    });
    if (!world) {
        for (const { book: entry } of requested) clearCompanion(entry);
        return none(null);
    }
    const retainPdfFindings = createPdfFindingFilter({
        records: world.records,
        contentBase,
        contentPackage: resolved.contentPackage,
        exceptionTracker,
        eventWarnings: session?.eventWarnings,
    });

    const books = [];
    const imageReports = [];
    const stagingOutDir = compile ? path.join(world.dir, "books") : outDir;
    const publishBook = (result, includePdf) => {
        if (!compile || !result.typ) return result;
        fs.mkdirSync(outDir, { recursive: true });
        const stagedTyp = result.typ;
        for (const key of ["typ", ...(includePdf ? ["pdf"] : [])]) {
            const destination = path.join(outDir, path.basename(result[key]));
            assertPrivateArtRoots(privateArtRoots(resolved), [destination]);
            fs.copyFileSync(result[key], destination);
            result[key] = destination;
        }
        for (const finding of findings) {
            if (
                !["pdf.typst-failed", "pdf.typst-warning"].includes(finding.rule) ||
                finding.file !== stagedTyp
            )
                continue;
            finding.file = result.typ;
            finding.message = finding.message
                .replaceAll(stagedTyp, result.typ)
                .replaceAll(stagingOutDir, "<temporary book files>");
        }
        return result;
    };
    let built = true;
    let homes = new Map();
    let summary = null;
    try {
        // Every declared book's filters run before any book renders, because
        // coverage and the home book are properties of the whole set.
        const selections = [];
        for (const { book: entry, index } of declared) {
            const where = `pdf.books[${index}]`;
            const wanted = requested.some((r) => r.index === index);
            // Checked here rather than when the configuration loads, so a command
            // that builds no book never fails for a cover held outside the tree.
            // A book that is not requested is read for its selection alone.
            const missing = [
                ...(wanted && entry.coverImage ?
                    [[`${where}.coverImage`, entry.coverImage, "cover image"]]
                :   []),
                ...(entry.document ? [[`${where}.document`, entry.document, "document tree"]] : []),
                ...(wanted ?
                    entry.front.map((file, j) => [
                        `${where}.front[${j}]`,
                        file,
                        "front-matter file",
                    ])
                :   []),
            ].filter(
                ([field, file]) =>
                    !fs.existsSync(file) &&
                    !(
                        field.endsWith(".coverImage") &&
                        (world.masterByPath.has(bookAssetKey(file, resolved)) ||
                            world.recipeByPath.has(bookAssetKey(file, resolved)) ||
                            world.unavailableRecipes.has(bookAssetKey(file, resolved)))
                    ),
            );
            for (const [field, file, what] of missing) {
                findings.push({
                    rule: "pdf.book-file-missing",
                    ...atKey(field),
                    severity: "error",
                    message:
                        `book \`${entry.id}\`: the ${what} \`` +
                        `${path.relative(resolved.rootDir, file).split(path.sep).join("/")}\` ` +
                        (wanted ?
                            "does not exist, so the book is not built"
                        :   "does not exist, so coverage cannot be computed"),
                });
            }
            if (missing.length) {
                selections.push({ usable: false, broken: true });
                continue;
            }
            selections.push(
                await selectBook(entry, index, {
                    world,
                    configFile,
                    configText,
                    findings,
                }),
            );
        }

        // Coverage, over every book whether or not it renders.
        let unprinted = [];
        let unprintedKnown = true;
        if (resolved.pdf.unprinted) {
            try {
                ({ rows: unprinted } = await world.db.query(
                    `SELECT * FROM notes WHERE ${resolved.pdf.unprinted}`,
                ));
            } catch (err) {
                unprintedKnown = false;
                findings.push({
                    rule: "pdf.coverage-query-failed",
                    ...atKey("pdf.unprinted"),
                    severity: "error",
                    message:
                        "the query did not run, so coverage cannot be computed — " +
                        String(err.message).split("\n")[0],
                });
            }
        }
        if (unprintedKnown && selections.every((selection) => selection.usable)) {
            const covered = coverage({
                books: declared.map(({ book: entry }, i) => ({
                    id: entry.id,
                    records: selections[i].records,
                })),
                corpus: world.records,
                unprinted,
                mode: resolved.pdf.coverage,
                locate: (record) => locateType(contentBase, record),
            });
            findings.push(...covered.findings);
            homes = covered.homes;
            summary = covered.summary;
        }

        const companionSelections = new Map();
        const companionWorlds = new Map();
        for (const { book: entry, index } of compile ? declared : requested) {
            if (
                !entry.gmCompanion ||
                !selections[index]?.usable ||
                (!requested.some((item) => item.index === index) &&
                    !selections[index].records?.length)
            )
                continue;
            const wanted = requested.some((item) => item.index === index);
            const selection = await selectBook(entry, index, {
                world,
                configFile,
                configText,
                findings: wanted ? findings : [],
                companion: true,
            });
            companionSelections.set(index, selection);
            if (wanted && selection.usable && !selection.broken && selection.records.length) {
                companionWorlds.set(
                    index,
                    await companionWorld(world, selection, resolved, contentBase, findings),
                );
            }
        }

        // Which books render, and which of those the caller asked for. A book
        // whose selection could not be read, or selects nothing, is reported
        // when it is requested and left out of the page table either way.
        const buildable = [];
        for (const { book: entry, index } of declared) {
            const selection = selections[index];
            const wanted = requested.some((r) => r.index === index);
            if (!selection.usable) {
                if (wanted) built = false;
                continue;
            }
            if (!selection.records.length) {
                if (wanted) {
                    built = false;
                    // A tree that failed to read already has its findings.
                    if (!selection.broken) {
                        findings.push({
                            rule: "pdf.book-selection-empty",
                            ...atKey(`pdf.books[${index}].id`),
                            severity: "error",
                            message:
                                companionSelections.get(index)?.records?.length ?
                                    `book \`${entry.id}\` selects only GM notes; its companion holds them`
                                :   `book \`${entry.id}\` selects no note`,
                        });
                    }
                }
                continue;
            }
            buildable.push({ entry, index, selection, wanted });
        }

        // The books that render are the books that are measured, so a page
        // table is only ever read from the books it describes.
        const toRender = compile ? buildable : buildable.filter((b) => b.wanted);

        // A face the `romandon` section names and the package's fonts do not
        // register is refused once for the package, as on the site and in
        // the module, whatever the number of books.
        if (toRender.length) findings.push(...romandonFaceFindings(resolved));

        const homed = homeEntries({
            books: buildable.map((b) => ({
                id: b.entry.id,
                title: b.entry.title,
                abbreviation: b.entry.abbreviation,
                plan: b.selection.plan,
            })),
            homes,
        });

        /**
         * Render every book once against a page table.
         *
         * @param {Record<string, {book: string, page: number}>|undefined} table
         * @returns {Promise<{written: Map<string, object>, local: object[], used: number}>}
         */
        const renderAll = async (table) => {
            const local = [];
            const written = new Map();
            let used = 0;
            for (const { entry, index, selection, wanted } of toRender) {
                const elsewhere = elsewhereFor({
                    entries: homed,
                    book: entry.id,
                    printed: selection.plan.links,
                    table,
                    seeAlso: resolved.pdf.indexSeeAlso,
                });
                const result = await buildBook(entry, {
                    resolved,
                    world: mainWorldWithCompanionAnchors(
                        world,
                        companionWorlds.get(index),
                        companionSelections.get(index),
                    ),
                    selection,
                    authors: resolved.authors ?? [],
                    copyright: resolved.pdf.copyright,
                    license: resolved.pdf.license,
                    outDir: stagingOutDir,
                    contentBase,
                    version,
                    edition,
                    findings: local,
                    elsewhere,
                    homes,
                    textOnlyUrls: selectionUrls(companionSelections.get(index), world),
                    textOnlySelection: wanted ? undefined : companionSelections.get(index),
                });
                used += elsewhere.used;
                written.set(entry.id, result);
            }
            return { written, local, used };
        };

        /**
         * Lay every written book out and read the page each entry starts on.
         *
         * @param {Map<string, object>} written - From {@link renderAll}.
         * @returns {{table: Record<string, {book: string, page: number}>|null,
         *   message: string}} The table, or null with why it could not be read.
         */
        const measureAll = (written) => {
            const fontArgs = typstFontArgs(resolved.pdf, resolved);
            const measured = new Map();
            for (const { entry } of toRender) {
                const result = readPages(
                    written.get(entry.id).typ,
                    fontArgs,
                    resolved.pdf.binary || "typst",
                );
                if (!result.ok) return { table: null, message: result.message };
                measured.set(entry.id, result.pages);
            }
            return { table: pageTable(homed, measured), message: "" };
        };

        // The first pass prints `p. ?` for every note another book is home to.
        // Without Typst there is nothing to measure, and that pass is the
        // output.
        let pass = await renderAll(undefined);
        if (pass.local.some((finding) => finding.rule === "content.table-incomplete")) {
            findings.push(...retainPdfFindings(pass.local));
            return none(null);
        }
        if (compile) {
            const unread = (message) => {
                findings.push({
                    rule: "pdf.page-unread",
                    file: configFile,
                    severity: "error",
                    message: `the page of each entry could not be read: ${message}`,
                });
                built = false;
            };
            let measure = measureAll(pass.written);
            if (!measure.table) unread(measure.message);
            else {
                let table = measure.table;
                // A second pass prints the measured pages. Those words change
                // the layout, so the pages are measured again: when none moved
                // the pass stands, and when any did the books are rendered a
                // final time against the new table and whatever still differs
                // is reported.
                if (pass.used) {
                    pass = await renderAll(table);
                    measure = measureAll(pass.written);
                    if (!measure.table) unread(measure.message);
                    else if (movedPages(table, measure.table).length) {
                        const printed = measure.table;
                        pass = await renderAll(printed);
                        measure = measureAll(pass.written);
                        if (!measure.table) unread(measure.message);
                        else {
                            for (const moved of movedPages(printed, measure.table)) {
                                const home = homed.find((h) => h.key === moved.key);
                                findings.push({
                                    rule: "pdf.entry-page-moved",
                                    file: noteFile(contentBase, home.record),
                                    severity: "warning",
                                    message:
                                        `\`${home.record?.name?.full ?? home.slug}\` starts on page ` +
                                        `${moved.after} of \`${home.title}\`, but the references ` +
                                        `to it in other books print page ${moved.before}`,
                                });
                            }
                        }
                    }
                    table = measure.table ?? table;
                }
                fs.mkdirSync(outDir, { recursive: true });
                fs.writeFileSync(
                    path.join(outDir, "pages.json"),
                    `${JSON.stringify(table, null, 2)}\n`,
                );
            }
        }
        findings.push(...retainPdfFindings(pass.local));

        for (const { entry, wanted } of toRender) {
            const result = pass.written.get(entry.id);
            if (!wanted) {
                publishBook(result, false);
                continue;
            }
            imageReports.push(...(result.imageReports ?? []));
            const ok = compile ? compileBook(result, resolved.pdf, findings, resolved) : true;
            if (!ok) built = false;
            publishBook(result, ok);
            books.push({
                id: entry.id,
                title: entry.title,
                built: ok,
                typ: result.typ,
                pdf: compile && ok ? result.pdf : null,
                stats: result.stats,
            });
        }
        for (const { book: entry, index } of requested) {
            if (!entry.gmCompanion) continue;
            if (!selections[index]?.usable) {
                clearCompanion(entry);
                continue;
            }
            const selection = companionSelections.get(index);
            if (!selection.usable || selection.broken) {
                clearCompanion(entry);
                built = false;
                continue;
            }
            if (!selection.records.length) {
                clearCompanion(entry);
                continue;
            }
            const gmWorld = companionWorlds.get(index);
            if (!gmWorld) {
                clearCompanion(entry);
                built = false;
                continue;
            }
            const priorFindings = findings.length;
            let result;
            try {
                result = await buildBook(
                    {
                        ...entry,
                        id: `${entry.id}_gm`,
                        title: `${entry.title} — Game Master`,
                        front: [],
                        coverImage: "",
                    },
                    {
                        resolved,
                        world: gmWorld,
                        selection,
                        authors: resolved.authors ?? [],
                        copyright: resolved.pdf.copyright,
                        license: resolved.pdf.license,
                        outDir: stagingOutDir,
                        contentBase,
                        version,
                        edition,
                        findings,
                        companion: true,
                        textOnlyUrls: selectionUrls(selections[index], world),
                    },
                );
            } catch (error) {
                clearCompanion(entry);
                throw error;
            }
            const filteredCompanion = retainPdfFindings(findings.splice(priorFindings));
            findings.push(...filteredCompanion);
            imageReports.push(...(result.imageReports ?? []));
            const sourceOk = !findings.slice(priorFindings).some((f) => f.severity === "error");
            const ok =
                sourceOk &&
                (compile ? compileBook(result, resolved.pdf, findings, resolved) : true);
            if (!ok) {
                clearCompanion(entry, { keepSource: sourceOk });
                built = false;
            }
            if (sourceOk) publishBook(result, ok);
            books.push({
                id: `${entry.id}_gm`,
                title: `${entry.title} — Game Master`,
                built: ok,
                typ: sourceOk ? result.typ : null,
                pdf: compile && ok ? result.pdf : null,
                stats: result.stats,
            });
        }
    } finally {
        try {
            await world.session?.dispose();
            await world.gmDb?.close?.();
            await world.db.close?.();
        } finally {
            fs.rmSync(world.dir, { recursive: true, force: true });
        }
    }
    return { built, reason: null, findings, imageReports, books, homes, summary };
}

/**
 * Where a note's `type:` key sits, for a finding about the note as a whole.
 *
 * @param {string} contentBase - The content tree.
 * @param {object} record - The note's index record.
 * @returns {{file: string, line?: number, column?: number}} The note's file and,
 *   when the key is found, its line and column.
 */
function locateType(contentBase, record) {
    const file = noteFile(contentBase, record);
    let raw;
    try {
        raw = fs.readFileSync(file, "utf8");
    } catch {
        return { file };
    }
    return { file, ...positionOfFrontmatterPath(raw, ["type"], { key: true }) };
}

/** URLs of the notes selected for the other volume. */
function selectionUrls(selection, world) {
    const urls = new Set();
    for (const record of selection?.records ?? []) {
        const page = world.allByFile.get(noteFile(world.contentBase, record));
        if (page?.url) urls.add(absolutePageUrl(page.url, world.site).replace(/[#?].*$/, ""));
    }
    return urls;
}

/** Give the main book the validated anchors of its companion's selected notes. */
function mainWorldWithCompanionAnchors(world, companion, selection) {
    if (!companion || !selection) return world;
    const index = new Map(world.gates.index.index);
    for (const record of selection.records) {
        const key = canonicalKey(record.package, "note", record.type, record.shortcode);
        const stub = index.get(key);
        const target = companion.gates.index.index.get(key);
        if (!stub || !target) continue;
        const enriched = { ...stub, anchors: target.anchors, noteAnchors: target.noteAnchors };
        const addresses = [
            `${record.type}/${record.shortcode}`.toLowerCase(),
            key,
            canonicalKey(
                record.package,
                ownDocumentSystem(record.type),
                record.type,
                record.shortcode,
            ),
        ];
        for (const address of addresses) {
            if (index.get(address) === stub) index.set(address, enriched);
        }
    }
    return { ...world, gates: { ...world.gates, index: { ...world.gates.index, index } } };
}

/** Retain published GM page URLs without adding their bodies to a book. */
function addGmPageUrls(index, pages) {
    for (const page of pages) {
        if (page.kind !== "content" || !isGmNote(page.fm) || !page.url) continue;
        const key = `${page.fm.type}/${page.fm.shortcode}`.toLowerCase();
        const entry = index.index.get(key);
        if (!entry?.gm || entry.url) continue;
        entry.url = page.url;
        const pkg = page.pkg ?? index.contentPackage;
        for (const system of new Set(["note", ownDocumentSystem(page.fm.type)])) {
            const address = canonicalKey(pkg, system, page.fm.type, page.fm.shortcode);
            const target = index.referenceTargets?.get(address);
            if (target) target.url = page.url;
        }
    }
}

/** A companion indexes the public pages and the GM pages it actually prints. */
async function companionWorld(world, selection, resolved, contentBase, findings) {
    const selected = new Set(selection.records.map((record) => noteFile(contentBase, record)));
    const missing = [...selected].filter((file) => !world.allByFile.has(file));
    if (missing.length) {
        for (const file of missing)
            findings.push({
                rule: "pdf.gm-note-unpaged",
                file,
                severity: "error",
                message: "the selected GM note has no page to print",
            });
        return null;
    }
    const pages = world.collected.pages.filter(
        (page) => !world.gmFiles.has(page.file) || selected.has(page.file),
    );
    const selectedFinding = (finding) =>
        !world.gmFiles.has(finding.file) || selected.has(finding.file);
    const collected = {
        ...world.collected,
        pages,
        addressFindings: world.collected.addressFindings.filter(selectedFinding),
        fmLinkFindings: world.collected.fmLinkFindings.filter(selectedFinding),
    };
    const gmTables = await prepareTreeSqlTables(contentBase, {
        config: resolved,
        skipDirectories: resolved.skipDirectories,
        records: world.records,
        parsed: world.parsed,
        database: world.gmDb,
        exceptionTracker: world.exceptionTracker,
        audience: "all",
        only: selected,
    });
    const tables = mergePreparedTables(world.sqlTables, gmTables);
    const gates = siteGates(pages, collected, {
        config: resolved,
        records: world.records,
        sqlTables: tables,
    });
    if (gatesFailed(gates)) {
        for (const [name, list] of Object.entries(gates)) {
            if (!Array.isArray(list)) continue;
            for (const finding of list)
                findings.push({
                    rule: "pdf.site-gate-failed",
                    ...finding,
                    severity: "error",
                    message: finding.message ?? name,
                });
        }
        return null;
    }
    addGmPageUrls(gates.index, world.collected.pages);
    return {
        ...world,
        gates,
        byFile: new Map(pages.map((page) => [page.file, page])),
        sqlTables: tables,
    };
}

/** Join per-file preparations without replacing the public pages' audience. */
function mergePreparedTables(publicTables, gmTables) {
    if (!publicTables && !gmTables) return undefined;
    const merged = new Map([...(publicTables ?? []), ...(gmTables ?? [])]);
    merged.inline = new Map([...(publicTables?.inline ?? []), ...(gmTables?.inline ?? [])]);
    merged.pageLists = new Map([
        ...(publicTables?.pageLists ?? []),
        ...(gmTables?.pageLists ?? []),
    ]);
    return merged;
}

/**
 * Bind book asset paths to their source masters and public note data.
 * @param {Record<string, any>[]} records Indexed content and asset records.
 * @param {Map<string, any>} masters Source masters keyed by address.
 * @returns {Map<string, any>} Master records keyed by asset path.
 */
export function bookMasterPaths(records, masters) {
    const beingMasters = classifyBeingMasters(masters);
    const addressText = (record) => {
        const tuple = readCanonicalKey(record.address?.canonical);
        return tuple ? renderAddress(tuple) : undefined;
    };
    const publicNotes = new Map(
        records
            .filter((record) => isNoteRecord(record) && !isGmNote(record))
            .map((record) => [addressText(record), record]),
    );
    const masterByPath = new Map();
    for (const record of records) {
        const master = masters.get(addressText(record));
        if (!master || !record.asset?.path) continue;
        const key = `${record.package}/assets/${record.asset.path}`;
        const note = publicNotes.get(master.record.primaryNote);
        const provenance = { ...master.record };
        if (note) provenance.name = note.name?.full;
        masterByPath.set(key, {
            ...master,
            record: provenance,
            notePublic: Boolean(note),
            being: beingMasters.has(addressText(record)),
        });
    }
    return masterByPath;
}

/**
 * Everything every book reads and none writes: the corpus, the notes database,
 * the collected pages and their gates, the SQL tables, the address space
 * pictures resolve against and the staging options.
 *
 * Built once per run. A book renders from it; coverage and the home book are
 * computed over it.
 *
 * @param {object} resolved - The resolved configuration.
 * @param {object} shared - Options.
 * @param {string} shared.contentBase - The content tree.
 * @param {object[]} shared.findings - Collected here rather than thrown.
 * @returns {Promise<object|null>} The world, or null when a site gate fired
 *   and the findings say why.
 */
async function prepareWorld(
    resolved,
    { contentBase, findings, companions = false, session: suppliedSession, exceptionTracker },
) {
    // The corpus, once — the same records the index, the site and the SQL
    // tables read, so the book cannot select a note the other surfaces do not
    // have.
    const session =
        suppliedSession ??
        (exceptionTracker || resolved.art?.masterRoots?.length || resolved.art?.archives?.length ?
            await createContentSession({
                config: resolved,
                contentBase,
                indexExceptionStage: exceptionTracker,
            })
        :   null);
    session?.assertContext({ config: resolved, contentBase });
    if (session?.problems.length) {
        findings.push(...session.problems);
        if (!suppliedSession) await session.dispose();
        return null;
    }
    let dir;
    let db;
    let gmDb;
    try {
        const parsed = session?.parsed ?? new Map();
        const records =
            session?.records ??
            indexRecordsFor({
                contentBase,
                config: resolved,
                skipDirectories: resolved.skipDirectories,
                parsed,
            });
        const masters = session?.masters ?? new Map();
        const addressText = (record) => {
            const tuple = readCanonicalKey(record.address?.canonical);
            return tuple ? renderAddress(tuple) : undefined;
        };
        const masterByPath = bookMasterPaths(records, masters);
        const recipeByPath = new Map();
        const unavailableRecipes = new Set();
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "content-pdf-"));
        // The pictures image recipes derive, at book resolution, in the scratch
        // directory this build removes with the rest of `dir`. The book reads
        // them as it reads a rendered screen picture.
        const recipeSet = recipesFor(resolved, {
            identified: session?.identified,
            assetsBase: resolved.paths?.assets,
        });
        const recipeRender = await renderRecipeSet("book", {
            config: resolved,
            recipes: recipeSet.recipes,
            identified: session?.identified,
            records,
            outDir: path.join(dir, "recipes"),
        });
        findings.push(...recipeRender.findings);
        if (recipeRender.findings.some(isErrorFinding)) {
            fs.rmSync(dir, { recursive: true, force: true });
            if (!suppliedSession) await session?.dispose();
            return null;
        }
        const unavailableAddresses = new Set(
            recipeRender.findings.map((finding) => finding.address),
        );
        for (const record of records) {
            if (unavailableAddresses.has(addressText(record)) && record.asset?.path)
                unavailableRecipes.add(`${record.package}/assets/${record.asset.path}`);
            const file = recipeRender.files.get(addressText(record));
            if (file && record.asset?.path)
                recipeByPath.set(`${record.package}/assets/${record.asset.path}`, () =>
                    fs.readFileSync(file),
                );
        }
        // The one database over the corpus: the books' filters, the generated
        // sections and every authored query read it.
        const dependencies = await cachedDependencies(resolved);
        db = await openConfiguredNotesDatabase(records, resolved, {
            dir,
            dependencies,
            audience: "public",
            contentBase,
        });
        gmDb =
            companions ?
                await openConfiguredNotesDatabase(records, resolved, {
                    dir: path.join(dir, "gm"),
                    dependencies,
                    audience: "all",
                    contentBase,
                })
            :   null;

        // Pages, indexed and gated exactly as the site does. A book of a tree whose
        // addresses collide would print the wrong entry under the right name.
        const scheme = resolved.publish.address;
        const base = resolved.site.base || `/${resolved.contentPackage}/`;
        // Where the pages this book cites are served. A page's address is written
        // from the root of a site, which is right everywhere on the web and nowhere
        // in a PDF, so the book resolves each one against this — see
        // {@link module:engine/pdf-render.absolutePageUrl}. `package.json`'s
        // `homepage` is the one absolute address a build holds, and the site reads
        // its own `baseURL` from it, so the book and the website cannot disagree
        // about where a page is.
        const site = typeof resolved.homepage === "string" ? resolved.homepage : "";
        if (!site) {
            findings.push({
                rule: "pdf.homepage-undeclared",
                file: "package.json",
                severity: "error",
                message:
                    "`homepage` is not declared, so a page the book cites is set as a path " +
                    `rather than an address a reader can follow — add \`https://www.heroiclands.org/${resolved.contentPackage}/\``,
            });
        }
        const ctx = {
            packages: new Set(
                resolved.site.packages.length ? resolved.site.packages : [resolved.contentPackage],
            ),
            contentPackage: resolved.contentPackage,
            skipDirectories: resolved.skipDirectories,
            config: resolved,
            records,
            base,
            mount: `${base}${scheme.prefix}`,
            scheme,
        };
        const collected = collectContentPages(contentBase, ctx);
        const gmFiles = new Set(
            records
                .filter((record) => isNoteRecord(record) && isGmNote(record))
                .map((record) => noteFile(contentBase, record)),
        );
        const publicCollected = {
            ...collected,
            pages: collected.pages.filter((page) => !isGmNote(page.fm)),
            addressFindings: collected.addressFindings.filter(
                (finding) => !gmFiles.has(finding.file),
            ),
            fmLinkFindings: collected.fmLinkFindings.filter(
                (finding) => !gmFiles.has(finding.file),
            ),
        };
        const sqlTables = await prepareTreeSqlTables(contentBase, {
            config: resolved,
            skipDirectories: resolved.skipDirectories,
            records,
            parsed,
            database: db,
            exceptionTracker,
            audience: "public",
        });
        const gates = siteGates(publicCollected.pages, publicCollected, {
            config: resolved,
            records,
            sqlTables,
        });
        if (gatesFailed(gates)) {
            for (const [name, list] of Object.entries(gates)) {
                if (!Array.isArray(list)) continue;
                for (const f of list) {
                    findings.push({
                        rule: f.rule ?? "pdf.site-gate-failed",
                        file: f.file ?? contentBase,
                        severity: "error",
                        message: f.message ?? `${name}: ${JSON.stringify(f)}`,
                    });
                }
            }
            await gmDb?.close?.();
            await db.close?.();
            fs.rmSync(dir, { recursive: true, force: true });
            if (!suppliedSession) await session?.dispose();
            return null;
        }

        addGmPageUrls(gates.index, collected.pages);

        const byFile = new Map(publicCollected.pages.map((page) => [page.file, page]));
        const allByFile = new Map(collected.pages.map((page) => [page.file, page]));
        // The address space an `![[…]]` embed resolves against — the same one the
        // site builds, so one authored picture reaches both surfaces or neither.
        const assets = assetAddressIndex(records, {
            config: resolved,
            foreign: gates.foreign,
            types: gates.index?.contentTypes ?? [],
        });
        const md = createParser(resolved.icons);
        const glyphs = resolveIconGlyphs(resolved.icons, resolved.pdf.iconFonts, findings);

        return {
            records,
            contentBase,
            parsed,
            db,
            gmDb,
            dir,
            site,
            gates,
            byFile,
            allByFile,
            collected,
            gmFiles,
            sqlTables,
            exceptionTracker,
            assets,
            md,
            glyphs,
            masterByPath,
            recipeByPath,
            unavailableRecipes,
            session: suppliedSession ? undefined : session,
        };
    } catch (error) {
        if (!suppliedSession) await session?.dispose();
        await gmDb?.close?.();
        await db?.close?.();
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
        throw error;
    }
}

/**
 * Read one book's tree and run its filters against the shared database.
 *
 * @param {import("../content-config.mjs").ResolvedPdfBook} book - The book.
 * @param {number} index - Its place in `pdf.books`.
 * @param {object} shared - What the selection reads.
 * @param {object} shared.world - From {@link prepareWorld}.
 * @param {string} shared.configFile - The configuration file.
 * @param {string} shared.configText - Its text, for positions.
 * @param {object[]} shared.findings - Collected here rather than thrown.
 * @returns {Promise<{usable: boolean, broken: boolean, treeFile?: string,
 *   treeText?: string, plan?: object, records?: object[]}>} `usable` is false when the tree
 *   cannot be read; `broken` is true when it was read with findings;
 *   `records` holds every record the filters selected, a repeat counted again.
 */
async function selectBook(
    book,
    index,
    { world, configFile, configText, findings, companion = false },
) {
    // The tree is written inline in the configuration or kept in its own
    // file, and every finding about it names whichever file holds it.
    let treeFile;
    let treeText;
    let raw;
    let at;
    if (book.contents) {
        treeFile = configFile;
        treeText = configText;
        raw = { contents: book.contents };
        at = ["pdf", "books", index];
    } else {
        const tree = readDocumentTree(book.document, `pdf.books[${index}].document`);
        findings.push(...tree.findings);
        if (!tree.raw) return { usable: false, broken: true };
        treeFile = book.document;
        treeText = tree.text;
        raw = tree.raw;
        at = [];
    }

    const parsed = parseDocumentTree(raw, { text: treeText, at });
    const parseFindings = parsed.findings.map((f) => ({ file: treeFile, ...f }));
    findings.push(...parseFindings);
    const ran = await runTreeFilters(parsed.nodes, companion ? world.gmDb : world.db, {
        // A stub is a note and is deliberately in the corpus, but it has no
        // body — selecting one would print a blank page under its name.
        keep:
            companion ?
                (record) => isGmNote(record) && isNoteRecord(record) && Boolean(record.address)
            :   isPrintable,
        text: treeText,
    });
    const filterFindings = ran.findings.map((f) => ({ file: treeFile, ...f }));
    findings.push(...filterFindings);
    return {
        usable: true,
        broken: [...parseFindings, ...filterFindings].some((f) => f.severity === "error"),
        treeFile,
        treeText,
        plan: planDocument(
            companion ?
                parsed.nodes.map((node) => ({
                    ...node,
                    items: node.items.filter((item) => item.kind !== "prose"),
                }))
            :   parsed.nodes,
            { selections: ran.selections },
        ),
        records: [...ran.selections.values()].flat(),
    };
}

/**
 * Build one book.
 *
 * Everything a book does not share with its siblings — its tree, its title,
 * subtitle and cover, its front matter and its file stem — is read from
 * `book`; everything shared from `shared`. The corpus, the database, the site
 * gates and the book's selection are computed before any book renders. Pictures
 * are staged under a directory named for the book's file stem, so one book's
 * resampling cannot change a file another book's source names.
 *
 * @param {import("../content-config.mjs").ResolvedPdfBook} book - The book.
 * @param {object} shared - What every book is built with.
 * @param {object} shared.resolved - The resolved configuration.
 * @param {number} shared.index - The book's place in `pdf.books`.
 * @param {object} shared.world - From {@link prepareWorld}.
 * @param {{treeFile: string, treeText: string, plan: object}} shared.selection - From
 *   {@link selectBook}.
 * @param {readonly object[]} shared.authors - The top-level `authors`.
 * @param {string} shared.copyright - `pdf.copyright`; `""` when none.
 * @param {string} shared.license - `pdf.license`; `""` when none.
 * @param {string} shared.outDir - Where the book is written.
 * @param {string} shared.contentBase - The content tree.
 * @param {string} shared.version - Stamped on the title page and the file name.
 * @param {Map<string, string>} [shared.homes] - Each note's key → its home
 *   book's id.
 * @param {{get: Function}} [shared.elsewhere] - From
 *   {@link module:engine/pdf-pages.elsewhereFor}: the notes another book is
 *   home to, which this book names by book and page rather than links.
 * @param {object[]} shared.findings - Collected here rather than thrown.
 * @returns {Promise<{built: boolean, typ: string|null, pdf: string|null,
 *   stats: object|null, imageReports?: object[]}>} What was written: the
 *   source and its resampled pictures. The compile is {@link compileBook}'s.
 */
async function buildBook(book, shared) {
    const { resolved, world, selection, outDir, contentBase, version, findings, elsewhere } =
        shared;
    const firstFinding = findings.length;
    // The index lists the notes this book is home to; a note whose home is
    // another book is a reprint, and its term is in that book's index.
    const index = {
        owns: (entry) => (shared.homes?.get(recordKey(entry.record)) ?? book.id) === book.id,
        heads: resolved.pdf.indexHeads,
        ...(elsewhere?.seeAlso ? { foreign: elsewhere.listed } : {}),
    };

    const { treeFile, treeText, plan } = selection;
    // The directory this book stages its pictures in, beside its source.
    const stageDir = pdfFileName(book.out, "", shared.edition).replace(
        /\.pdf$/,
        shared.companion ? "_gm" : "",
    );
    const inBook = (relative) => `${stageDir}/${relative}`;
    /**
     * {@link stagedImagePath}, with the file placed in this book's directory.
     *
     * @param {string} src - The authored address.
     * @returns {object|null} The staged paths, an unavailable recipe, or no local image.
     */
    const stage = (src) => {
        // Resolve the package before normalizing its local file. A foreign
        // picture with the same suffix has a different owner.
        const pathname =
            typeof src === "string" && !src.startsWith("/") && !/^[a-z][a-z0-9+.-]*:/iu.test(src) ?
                src
                    .split("/")
                    .filter((part) => part && part !== ".")
                    .join("/")
            :   src;
        const staged = stagedImagePath(pathname, resolved);
        if (!staged) return null;
        const key =
            staged.served ?
                assetPathnameKey(pathname, resolved)
            :   bookAssetKey(staged.from, resolved);
        if (world.unavailableRecipes.has(key)) return { unavailable: true };
        const master = world.masterByPath.get(key);
        const screen = world.recipeByPath.get(key);
        // A picture package's picture is drawn from its master or not at all.
        if (staged.served && !master && !screen) return null;
        return {
            ...staged,
            ...(master ? { master } : {}),
            ...(screen ? { screen } : {}),
            to: inBook(master ? `${staged.to.replace(/\.[^.]+$/, "")}.jpg` : staged.to),
        };
    };
    const { records, site, gates, byFile, sqlTables, assets, md, glyphs } = world;

    fs.mkdirSync(outDir, { recursive: true });

    /** @type {Map<string, string>} Authored address → the staged file's path. */
    const images = new Map();
    const unavailableImages = new Set();
    /** @type {Map<string, {type: string, role?: string, width: number|"", height: number|""}>}
     *  Authored address, exactly as the note wrote it → its asset's role and
     *  pixel size. Keyed the same way {@link images} is rather than by the
     *  asset index's own canonical pathname, because a body image is free to
     *  write the bare, own-package form — see
     *  {@link module:engine/pathnames.assetPathnameKey}. */
    const imageAssets = new Map();
    /** @type {Map<string, {from: string, to: string, relative: string, file: string, uses: Array<{width: number, height: number}>}>} */
    const imageCandidates = new Map();
    /** @type {Set<string>} Addresses already looked for, staged or not. */
    const seenImages = new Set();

    /**
     * Copy every picture one body names into the output directory.
     *
     * Run per body rather than in a pass of its own, because the addresses are
     * read from the markdown *after* its tables have expanded — a generated
     * table is as free to carry an image as prose is.
     *
     * @param {string} body - The rendered markdown.
     * @param {string} file - The note, for the finding.
     * @param {number} columns - The page's column count.
     * @returns {void}
     */
    const stageImages = (body, file, columns = 2) => {
        // A finding about an image is located by searching the note for the
        // address the body matched, at the occurrence this image is among the
        // body's images of that address. Read once, and only for a finding.
        let raw;
        const seenHere = new Map();
        /** @param {string} src @returns {{line?: number, column?: number}} */
        const where = (src, occurrence) => {
            if (raw === undefined) {
                try {
                    raw = fs.readFileSync(file, "utf8");
                } catch {
                    raw = "";
                }
            }
            return positionOfLiteral(raw, src, occurrence);
        };
        // A glyph or a cartouche is a picture the package ships, staged like
        // any other and located in the note by its slug.
        const symbols = symbolImagesIn(body).map(({ src, locate }) => ({
            src,
            locate,
            directive: "",
        }));
        for (const image of [...imagesIn(body), ...symbols]) {
            const src = image.src;
            const occurrence = (seenHere.get(src) ?? 0) + 1;
            seenHere.set(src, occurrence);
            // A generated section's drawing is the one this build drew beside
            // its source — see `drawn` below — and is vector, so nothing
            // resamples it.
            const drawing = generatedDrawing(src);
            if (drawing) {
                if (drawn.maps.has(drawing)) images.set(src, inBook(`${BOOK_MAP_DIR}/${drawing}`));
                continue;
            }
            const directive = parseImageDirective(image.directive);
            const wide =
                directive.size === "full-width" || directive.classes.includes("full-width");
            const availableWidth = wide ? pdfTextWidth : pdfColumnWidth(columns);
            const assetKey = assetPathnameKey(src, resolved);
            const asset = assetKey ? assets.byPath.get(assetKey) : undefined;
            if (asset) imageAssets.set(src, asset);
            // `auto` is the one size a role or an icon's nominal width can
            // narrow — a named `size=` is the author's own statement, honoured
            // as it always was.
            const roleWidth = directive.size === "auto" ? bookImageWidthIn(asset) : undefined;
            const use = {
                width: Math.min(
                    roleWidth ?? PDF_IMAGE_INCHES[directive.size] ?? availableWidth,
                    availableWidth,
                ),
                height: pdfTextHeight * 0.8,
            };
            if (seenImages.has(src)) {
                const stagedTo = images.get(src);
                if (stagedTo) imageCandidates.get(stagedTo)?.uses.push(use);
                continue;
            }
            seenImages.add(src);
            // An **error**, where a picture the book cannot carry is a warning:
            // this pathname resolves on no surface at all, and the replacement
            // is mechanical and named in the message.
            const problem = pathnameProblem(src);
            if (problem) {
                findings.push({
                    rule: "pdf.image-pathname-invalid",
                    file,
                    ...where(image.locate ?? src, occurrence),
                    severity: "error",
                    message: problem,
                });
                continue;
            }
            let staged;
            try {
                staged = stage(src);
            } catch (err) {
                findings.push({
                    rule: "pdf.image-stage-failed",
                    file,
                    ...where(image.locate ?? src, occurrence),
                    severity: "error",
                    message: err.message,
                });
                continue;
            }
            if (staged?.unavailable) {
                unavailableImages.add(src);
                continue;
            }
            if (!staged) {
                findings.push({
                    rule: "pdf.image-unshipped",
                    file,
                    ...where(image.locate ?? src, occurrence),
                    severity: "warning",
                    message:
                        `\`${src}\` names a file this package does not ship, so the book ` +
                        "prints the caption where the picture would be — an image the book " +
                        "carries is addressed inside this package",
                });
                continue;
            }
            const dest = path.join(outDir, staged.to);
            try {
                assertStagedInside(staged, dest, resolved.rootDir, outDir);
            } catch (err) {
                findings.push({
                    rule: "pdf.image-stage-failed",
                    file,
                    ...where(image.locate ?? src, occurrence),
                    severity: "error",
                    message: err.message,
                });
                continue;
            }
            try {
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                if (staged.screen) fs.writeFileSync(dest, staged.screen());
                else if (!staged.master) fs.copyFileSync(staged.from, dest);
            } catch (err) {
                if (staged.screen) throw err;
                findings.push({
                    rule: "pdf.image-unreadable",
                    file,
                    ...where(image.locate ?? src, occurrence),
                    severity: "warning",
                    message:
                        `\`${src}\` cannot be read from ` +
                        `\`${path.relative(resolved.rootDir, staged.from)}\`, so the book ` +
                        `prints the caption where the picture would be: ${err.message}`,
                });
                continue;
            }
            images.set(src, staged.to);
            const candidate = imageCandidates.get(staged.to);
            if (candidate) candidate.uses.push(use);
            else
                imageCandidates.set(staged.to, {
                    ...staged,
                    relative: path.relative(resolved.rootDir, staged.from),
                    file,
                    uses: [use],
                });
        }
    };

    /**
     * One note's markdown, through the same passes the site runs.
     *
     * @param {object} page - A collected page.
     * @param {number} headingOffset - Where the book put this entry.
     * @param {string} anchorPrefix - The entry's anchor, namespacing its sections.
     * @param {number} columns - The entry's page columns.
     * @returns {string} Typst markup.
     */
    const figureCounts = { code: 0, table: 0, figure: 0, map: 0, poem: 0, prose: 0 };
    // The role lookup a captioned item's `map` counter reaches through —
    // see `engine/content-figures.mjs`'s `resolveRole`. Addressed form, for a
    // page's own scan below, which runs before its embeds are rewritten into
    // ordinary images; `pathRoles` is the same lookup keyed by the pathname
    // that rewrite leaves behind, for the renderer's own rescan of the
    // resolved body.
    const resolveRole = (address) => embedRole(assets, address);
    const pathRoles = pathnameRoles(assets);
    const frontFigures = new Map();
    for (const file of book.front) {
        try {
            const scan = scanFigures(fs.readFileSync(file, "utf8"), { resolveRole });
            // Numbered here, because a number runs across the whole book and only
            // this loop knows the order; what is *wrong* with a figure is
            // reported by the renderer, which reads every one of the three kinds
            // of markdown a book is made of.
            frontFigures.set(file, numberFigures(scan.figures, figureCounts));
        } catch {
            // The rendering pass reports an unreadable front-matter file.
        }
    }
    const pass = resolveSitePass(resolved.site?.pass, {
        ...resolved.site?.passOptions,
        repoRoot: resolved.rootDir,
        config: resolved,
        book: true,
    });

    /**
     * Every entry's own figures, numbered across the whole book in reading
     * order, before any entry's expressions render — so a cross-note `ref`
     * finds the number its target carries in the finished book rather than a
     * page-local recount. Walked in the same order {@link bodies} fills
     * below, so `figureCounts` lands on the same final tallies either way. A
     * note's {@link module:engine/content-expand.expandTables} is kept here
     * with its figures numbered, and the render loop expands the rest from it.
     *
     * @type {Map<string, {staged?: import("./content-expand.mjs").ExpandedTables,
     *   numberedFigures: object[]}>}
     */
    const prepared = new Map();
    // The map from each selected place given a From here section, drawn before
    // any body is rendered so the section's image names a file the book holds.
    // A place's map is printed there, inside its entry, and nowhere else.
    const drawn = drawMapsFrom(records, {
        outDir: path.join(outDir, stageDir, BOOK_MAP_DIR),
        foreignIndex: gates.foreign.index,
        config: resolved,
        only: plan.entries
            .filter((entry) => entry.kind === "note" && entry.record?.type === "place")
            .map((entry) => String(entry.record.shortcode ?? "")),
    });
    findings.push(...drawn.findings);
    // Every note's events by Address, for an inline reference to an event's
    // field — the same lookup the website and the Foundry compile build.
    const events = eventNoteIndex(
        records.filter(
            (record) =>
                !isGmNote(record) ||
                (shared.companion && byFile.has(noteFile(contentBase, record))),
        ),
        {
            contentPackage: gates.index.contentPackage,
            foreignIndex:
                shared.companion ?
                    gates.foreign?.index
                :   new Map([...(gates.foreign?.index ?? [])].filter(([, entry]) => !entry.gm)),
            dates: gates.index.dateContext,
        },
    );
    // Every note's figures, by the address a `ref` crossing into it would
    // write — see `engine/site-index.mjs`'s `figureIndexKeys`.
    const figuresByAddress = new Map();
    for (const entry of plan.entries) {
        if (entry.kind === "note") {
            const file = noteFile(contentBase, entry.record);
            const page = byFile.get(file);
            if (!page) continue; // reported as `missing` by the render loop below
            const staged = expandTables(page.body, {
                source: page.relPath ?? page.base,
                prepared: {
                    sqlTables: sqlTables?.get(page.file),
                    pageLists: sqlTables?.pageLists?.get(page.file),
                },
                resolveRole,
            });
            const numberedFigures = numberFigures(staged.figures.figures, figureCounts);
            prepared.set(entry.anchor, {
                staged: { ...staged, figures: { ...staged.figures, figures: numberedFigures } },
                numberedFigures,
            });
            const shortcode = page.fm.shortcode;
            if (typeof shortcode === "string" && shortcode) {
                const byId = new Map(
                    numberedFigures
                        .filter((figure) => figure.id)
                        .map((figure) => [
                            figure.id,
                            {
                                label: figure.label,
                                caption: figure.caption,
                                hasCaption: figure.hasCaption,
                            },
                        ]),
                );
                const type = String(page.fm.type ?? "").toLowerCase();
                for (const key of figureIndexKeys(page.pkg, type, shortcode))
                    figuresByAddress.set(key, byId);
            }
            continue;
        }
        if (entry.kind === "prose") {
            const file = path.resolve(resolved.rootDir, entry.file);
            let text;
            try {
                text = fs.readFileSync(file, "utf8");
            } catch {
                continue; // reported by the render loop below
            }
            prepared.set(entry.anchor, {
                numberedFigures: numberFigures(
                    scanFigures(text, { resolveRole }).figures,
                    figureCounts,
                ),
            });
        }
    }

    const textOnlyDestinations = new Set(
        (shared.textOnlySelection?.records ?? [])
            .map((record) =>
                gates.index.index.get(
                    canonicalKey(record.package, "note", record.type, record.shortcode),
                ),
            )
            .filter(Boolean),
    );

    const renderPage = (page, headingOffset, anchorPrefix, columns) => {
        const audience = shared.companion ? "all" : "public";
        page = { ...page, fm: projectPopulationFrontmatter(page.fm, audience) };
        const { staged, numberedFigures } = prepared.get(anchorPrefix);
        // The book's own figure numbering, from `prepared`: the book numbers
        // each kind across the whole book in reading order, so a reference
        // reads the number the book gives the figure, not the number the note
        // would give it alone.
        const expanded = expandContent(page.body, {
            target: "book",
            audience,
            index: gates.index,
            note: {
                fm: page.fm,
                file: page.file,
                source: page.relPath ?? page.base,
                bodyLine: page.bodyLine,
            },
            prepared: { inline: sqlTables?.inline?.get(page.file) },
            events,
            figuresByAddress,
            tables: staged,
            links: {
                foreign: gates.foreign.index,
                assets,
                textOnlyDestinations,
                beforeLinks: pass.beforeLinks ? (text) => pass.beforeLinks(text, page) : undefined,
            },
        });
        const { lineMap, generatedFrom } = expanded;
        // A content-table finding states its `reason`, its 0-based line within
        // the body and its column, exactly as the site build reports them.
        // Reading it as `message` yields `[object Object]` and discards the
        // position, which is the one thing a reader needs to find the fence.
        findings.push(...pdfTableFindings(page, expanded.findings));
        findings.push(...expanded.findings.expressions);
        // A link finding carries the authored link and which occurrence of it
        // this was, which is exactly what locates it: the position is implicit
        // in the literal the pass matched, so it is recovered by searching the
        // note for it rather than dropped. Read once per page, and only when
        // there is a finding to locate.
        let raw;
        const noteSource = () => {
            if (raw === undefined) {
                try {
                    raw = fs.readFileSync(page.file, "utf8");
                } catch {
                    raw = "";
                }
            }
            return raw;
        };
        // The same severity as from the pack build and from the site build. A
        // reference that resolves to nothing is a warning, and the page prints
        // the label followed by `(unresolved link)`. A malformed link is an
        // error. The source is written and the compiler still runs either way,
        // so the finding is a report on a book that was built.
        for (const err of expanded.findings.links) {
            findings.push({
                file: page.file,
                ...positionOfLiteral(noteSource(), err.link, err.occurrence),
                severity: referenceSeverity(err.rule),
                // A link finding names a `reason` from the shared table and no
                // sentence of its own; an embed's directive complaint carries
                // the sentence instead.
                message: err.message ?? (err.reason ? linkFindingMessage(err) : String(err)),
                ...(err.rule ? { rule: err.rule } : {}),
            });
        }
        stageImages(expanded.markdown, page.file, columns);
        const { authored, generated } = expanded;
        const typst = (text, options) =>
            markdownToTypst(text, {
                md,
                links: plan.links,
                glyphs,
                images,
                unavailableImages,
                assets: imageAssets,
                headingOffset,
                anchorPrefix,
                url: site,
                elsewhere,
                textOnlyUrls: shared.textOnlyUrls,
                findings,
                runs: (() => {
                    const runs = runContext(resolved, records, {
                        referenceName: (target) => resolveInfoboxRef(gates.index, target)?.name,
                    });
                    return runs.romandon ?
                            {
                                ...runs,
                                romandon: romandonPageSelection(
                                    runs.romandon,
                                    page.body,
                                    resolved.contentPackage,
                                    gates.foreign?.index,
                                ),
                            }
                        :   runs;
                })(),
                file: page.file,
                bodyLine: page.bodyLine,
                prepared: true,
                resolveRole: (pathname) => pathRoles.get(pathname),
                ...options,
            });
        const prose = [
            typst(authored, { captions: numberedFigures, lineMap, indexMentions: true }),
            ...(generated ?
                [
                    typst(generated, {
                        captions: [],
                        lineMap: lineMap.slice(generatedFrom),
                        generated: true,
                    }),
                ]
            :   []),
        ].join("\n");
        // Infoboxes follow the authored body within this note's entry.
        const boxes = noteInfoboxes(page.fm, {
            resolve: (ref, hint) => resolveInfoboxRef(gates.index, ref, hint),
            router: routerFor(resolved),
            dates: gates.index.dateContext,
            contentPackage: gates.index.contentPackage,
            audience,
        });
        const panel = infoboxesToTypst(boxes, {
            link: (value) =>
                linkToTypst(value, plan.links, labelFor, site, elsewhere, shared.textOnlyUrls),
        });
        // Whether the entry is settled comes before anything it says: the
        // notice leads the leaf, before the authored body.
        const notice = isDraftNote(page.fm) ? draftNoticeTypst() : "";
        const references = seeAlsoMarkdown(
            seeAlsoEntries(page.fm, (ref) => resolveInfoboxRef(gates.index, ref)),
            seeAlsoWebLink,
        );
        const parts = [notice, prose, panel, references ? typst(references, {}) : ""].filter(
            (part) => part,
        );
        return parts.join("\n\n");
    };

    const bodies = new Map();
    let missing = 0;
    for (const entry of plan.entries) {
        if (entry.kind === "note") {
            const file = noteFile(contentBase, entry.record);
            const page = byFile.get(file);
            if (!page) {
                missing += 1;
                continue;
            }
            // The note's own headings nest *under* the heading the book gave its
            // entry. A note's body starts at `##` — its name is frontmatter, not
            // an H1 — so an offset of the entry's depth puts that `##` one level
            // below the entry heading at `depth + 1`, which is where it belongs.
            bodies.set(
                entry.anchor,
                renderPage(page, entry.depth, entry.anchor, entry.presentation?.page?.columns ?? 2),
            );
            continue;
        }
        if (entry.kind === "prose") {
            const file = path.resolve(resolved.rootDir, entry.file);
            let text;
            try {
                text = fs.readFileSync(file, "utf8");
            } catch {
                findings.push({
                    rule: "pdf.prose-unreadable",
                    file: treeFile,
                    severity: "error",
                    message: `the prose file \`${entry.file}\` cannot be read`,
                });
                continue;
            }
            stageImages(text, file, entry.presentation?.page?.columns ?? 2);
            bodies.set(
                entry.anchor,
                markdownToTypst(text, {
                    md,
                    links: plan.links,
                    glyphs,
                    images,
                    unavailableImages,
                    assets: imageAssets,
                    headingOffset: entry.depth,
                    anchorPrefix: entry.anchor,
                    captions: prepared.get(entry.anchor).numberedFigures,
                    url: site,
                    elsewhere,
                    textOnlyUrls: shared.textOnlyUrls,
                    indexMentions: true,
                    findings,
                    runs: runContext(resolved, records, {
                        referenceName: (target) => resolveInfoboxRef(gates.index, target)?.name,
                    }),
                    file,
                }),
            );
        }
    }
    if (missing) {
        findings.push({
            rule: "pdf.page-uncollected",
            file: contentBase,
            severity: "warning",
            message:
                `${missing} selected note(s) have an index record but no collected page, ` +
                "so they print as a heading with no body",
        });
    }

    const front = book.front.map((file, position) => {
        try {
            const text = fs.readFileSync(file, "utf8");
            stageImages(text, file, 1);
            return markdownToTypst(text, {
                md,
                links: plan.links,
                glyphs,
                images,
                unavailableImages,
                assets: imageAssets,
                footnotePrefix: `footnote-front-${position + 1}`,
                captions: frontFigures.get(file),
                url: site,
                elsewhere,
                textOnlyUrls: shared.textOnlyUrls,
                indexMentions: true,
                findings,
                runs: runContext(resolved, records, {
                    referenceName: (target) => resolveInfoboxRef(gates.index, target)?.name,
                }),
                file,
            });
        } catch {
            findings.push({
                rule: "pdf.front-unreadable",
                file,
                severity: "error",
                message: `the front-matter file named by \`pdf.books[${index}].front\` cannot be read`,
            });
            return "";
        }
    });

    const banners = new Map(
        [
            ...stageBanners(
                plan.entries,
                resolved,
                path.join(outDir, stageDir),
                findings,
                treeFile,
                treeText,
                world.masterByPath,
                world.recipeByPath,
                world.unavailableRecipes,
            ),
        ].map(([declared, to]) => [declared, inBook(to)]),
    );
    for (const [declared, to] of banners) {
        const from = path.resolve(resolved.rootDir, declared);
        const master = world.masterByPath.get(bookAssetKey(from, resolved));
        const screen = world.recipeByPath.get(bookAssetKey(from, resolved));
        imageCandidates.set(`banner:${declared}`, {
            from,
            ...(master ? { master } : {}),
            ...(screen ? { screen } : {}),
            to,
            relative: path.relative(resolved.rootDir, from),
            file: treeFile,
            uses: [{ width: PDF_PAGE.width, height: Infinity }],
        });
    }

    /** @type {Map<string, Array<{path: string, title: string}>>} Entry anchor → map pages. */
    const maps = new Map();
    const addMapPage = (anchor, page) => {
        if (!maps.has(anchor)) maps.set(anchor, []);
        maps.get(anchor).push(page);
    };
    const stageMapBackground = (entry, value, title, keyPath) => {
        const file = noteFile(contentBase, entry.record);
        // Located at the frontmatter key that declared the value. Read only
        // for a finding.
        const where = () => {
            let raw = "";
            try {
                raw = fs.readFileSync(file, "utf8");
            } catch {
                return {};
            }
            return positionOfFrontmatterPath(raw, keyPath);
        };
        const found = artPathname(assets, value, "image", ["image", "icon"]);
        let staged;
        try {
            staged = stage(found.pathname ?? value);
        } catch (err) {
            findings.push({
                rule: "pdf.map-background-failed",
                file,
                ...where(),
                severity: "error",
                message: err.message,
            });
            return;
        }
        if (staged?.unavailable) return;
        if (!staged || (!staged.master && !staged.screen && !fs.existsSync(staged.from))) {
            findings.push({
                rule: "pdf.map-background-unresolved",
                file,
                ...where(),
                severity: "warning",
                message: `the map background "${value}" cannot be resolved for the book`,
            });
            return;
        }
        const target = path.join(outDir, staged.to);
        try {
            assertStagedInside(staged, target, resolved.rootDir, outDir);
        } catch (err) {
            findings.push({
                rule: "pdf.map-background-failed",
                file,
                ...where(),
                severity: "error",
                message: err.message,
            });
            return;
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        if (staged.screen) fs.writeFileSync(target, staged.screen());
        else if (!staged.master) fs.copyFileSync(staged.from, target);
        addMapPage(entry.anchor, { path: staged.to, title });
        const candidate = imageCandidates.get(staged.to);
        const use = {
            width: PDF_PAGE.height - 2 * PDF_PAGE.margin,
            height: pdfTextWidth - 2 / 2.54,
        };
        if (candidate) candidate.uses.push(use);
        else
            imageCandidates.set(staged.to, {
                ...staged,
                relative: path.relative(resolved.rootDir, staged.from),
                file,
                uses: [use],
            });
    };
    for (const entry of plan.entries) {
        if (entry.kind !== "note" || entry.record?.type !== "map") continue;
        const title = entry.record.name?.full ?? entry.record.shortcode;
        // Every subtype's picture is its exported Scene's level backgrounds,
        // each with `data.fixup` applied. Nothing else in the Scene is read.
        const levels = entry.record.data?.scene?.levels;
        for (const [index, level] of (Array.isArray(levels) ? levels : []).entries()) {
            if (!level || typeof level !== "object") continue;
            const paths = [
                `.levels[${index}].background.src`,
                ...(level._id ?
                    [
                        `.levels[${level._id}].background.src`,
                        `.levels[_id=${level._id}].background.src`,
                        `.levels[_id="${level._id}"].background.src`,
                        `.levels[_id='${level._id}'].background.src`,
                    ]
                :   []),
            ];
            const fixups = entry.record.data?.fixup;
            const fixupIndex = (Array.isArray(fixups) ? fixups : []).findIndex((item) =>
                paths.includes(item?.path),
            );
            const fixup = fixupIndex < 0 ? undefined : fixups[fixupIndex];
            const value = fixup?.value ?? level.background?.src;
            // The key that supplied the value: the fixup's, else the Scene's.
            const keyPath =
                fixup?.value ?
                    ["data", "fixup", fixupIndex, "value"]
                :   ["data", "scene", "levels", index, "background", "src"];
            if (value)
                stageMapBackground(
                    entry,
                    value,
                    level.name ? `${title}: ${level.name}` : title,
                    keyPath,
                );
        }
    }

    // The cover is staged like a banner and resampled to the larger of the
    // two sizes that fill the page when cropped.
    let cover = "";
    if (book.coverImage && !world.unavailableRecipes.has(bookAssetKey(book.coverImage, resolved))) {
        const master = world.masterByPath.get(bookAssetKey(book.coverImage, resolved));
        const screen = world.recipeByPath.get(bookAssetKey(book.coverImage, resolved));
        const basename = path.basename(book.coverImage);
        cover = inBook(`cover/${master ? `${basename.replace(/\.[^.]+$/, "")}.jpg` : basename}`);
        try {
            fs.mkdirSync(path.dirname(path.join(outDir, cover)), { recursive: true });
            if (screen) fs.writeFileSync(path.join(outDir, cover), screen());
            else if (!master) fs.copyFileSync(book.coverImage, path.join(outDir, cover));
            imageCandidates.set(`cover:${book.coverImage}`, {
                from: book.coverImage,
                ...(master ? { master } : {}),
                ...(screen ? { screen } : {}),
                to: cover,
                relative: path.relative(resolved.rootDir, book.coverImage),
                file: treeFile,
                uses: [
                    { width: PDF_PAGE.width, height: Infinity },
                    { width: Infinity, height: PDF_PAGE.height },
                ],
            });
        } catch (err) {
            if (screen) throw err;
            cover = "";
            findings.push({
                rule: "pdf.cover-unreadable",
                file: treeFile,
                severity: "warning",
                message: `the cover image \`${book.coverImage}\` cannot be read, so the book opens on its title page: ${err.message}`,
            });
        }
    }

    const assembled = renderBook({
        plan,
        bodies,
        title: book.title,
        subtitle: book.subtitle,
        front,
        fonts: resolved.pdf.fonts,
        romandon: deliveredRomandonFace(resolved) ? bookRomandonFace(resolved) : undefined,
        version,
        preamble: infoboxTypstPreamble(),
        banners,
        maps,
        coverImage: cover,
        authors: shared.authors,
        copyright: shared.copyright,
        license: shared.license,
        index,
        runs: runContext(resolved, records, {
            referenceName: (target) => resolveInfoboxRef(gates.index, target)?.name,
        }),
    });
    // Last, over the whole document: a reference can only be checked once every
    // declaration is in one string, and Typst treats a dangling one as fatal.
    const source = resolveDanglingLabels(assembled, findings);

    const stem = pdfFileName(book.out, version, shared.edition).replace(
        /\.pdf$/,
        shared.companion ? "_gm.pdf" : ".pdf",
    );
    const typPath = path.join(outDir, stem.replace(/\.pdf$/, ".typ"));
    const pdfPath = path.join(outDir, stem);
    if (findings.slice(firstFinding).some((finding) => finding.rule === "content.table-incomplete"))
        return { built: false, typ: null, pdf: null, imageReports: [], stats: null };
    fs.writeFileSync(typPath, source);

    const imageReports = await resamplePdfImages(
        imageCandidates,
        outDir,
        shared.edition,
        path.join(world.dir, "art-cache"),
    );

    const stats = { ...plan.stats, entries: plan.entries.length, bytes: source.length };
    return { built: true, imageReports, typ: typPath, pdf: pdfPath, stats };
}

/**
 * Compile one written book.
 *
 * @param {{typ: string, pdf: string}} written - From {@link buildBook}.
 * @param {object} pdf - The resolved `pdf:` block.
 * @param {object[]} findings - Collected here rather than thrown.
 * @param {object} config - The resolved configuration.
 * @returns {boolean} Whether the PDF was written.
 */
function compileBook(written, pdf, findings, config) {
    const compiled = compileTypst(written.typ, written.pdf, pdf, config);
    findings.push(...compiled.findings);
    if (!compiled.ok) {
        findings.push({
            rule: "pdf.typst-failed",
            file: written.typ,
            severity: "error",
            message: compiled.message,
        });
        return false;
    }
    return true;
}

/**
 * The faces the book is set in that the compiler does not carry itself.
 *
 * Resolved from this module rather than from the working directory, on the same
 * rule the specification and `--version` follow: a consumer runs the build
 * inside its own repository, and the faces it sets the book in are the ones
 * that came with the toolchain version it resolved.
 *
 * What is here is the **sans**, in the three styles a heading can ask for, the
 * superfamily's **mono** for a package that names it, and the licence they
 * travel under. The serif is not: the compiler embeds one, and a second copy of
 * a face it already carries is a file nothing selects.
 *
 * It is **not** an addressable asset root: the compiler matches a face by
 * family name, so nothing addresses these files and nothing needs to.
 *
 * @type {string}
 */
export const BOOK_FONTS_PATH = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "assets",
    "fonts",
);

/**
 * The command line the compile runs, as data.
 *
 * Separate from running it so the flags that decide which faces are in play
 * can be asserted without a compiler installed — which is the half of the
 * invocation that changes what the book looks like.
 *
 * @param {string} typPath - The `.typ` file.
 * @param {string} pdfPath - Where the PDF goes.
 * @param {object} [pdf] - The resolved `pdf:` block.
 * @param {{rootDir?: string, paths?: {content?: string}}} [config] - The
 *   resolved configuration; the installed faces are searched when a note sets
 *   text in one.
 * @returns {string[]} The arguments, in order.
 */
export function typstArgs(typPath, pdfPath, pdf = {}, config) {
    return ["compile", ...typstFontArgs(pdf, config), typPath, pdfPath];
}

/**
 * The flags that decide which faces a layout uses, shared by the compile and by
 * the page measurement so both lay the book out in the same metrics.
 *
 * @param {object} [pdf] - The resolved `pdf:` block.
 * @param {{rootDir?: string, paths?: {content?: string}}} [config] - The
 *   resolved configuration; the installed faces are searched when a note sets
 *   text in one.
 * @returns {string[]} The arguments, in order.
 */
export function typstFontArgs(pdf = {}, config) {
    // One flag, the paths joined by the platform's separator: the compiler
    // takes a list, and the shipped faces come first so a consumer's own
    // directory and the installed script fonts extend the set rather than
    // standing in for it.
    const fontPaths = [BOOK_FONTS_PATH];
    if (pdf.fonts?.path) fontPaths.push(pdf.fonts.path);
    const scriptFonts = config && typstScriptFontPath(config);
    if (scriptFonts) fontPaths.push(scriptFonts);
    return ["--ignore-system-fonts", "--font-path", fontPaths.join(path.delimiter)];
}

/**
 * The compiler's own warnings, as findings.
 *
 * A compile that says `unknown font family` still exits 0 and still writes a
 * book — one set in whatever face the fallback reached. That is the failure
 * this surface is least able to see, so the compiler's warnings are read back
 * and reported on the same terms as everything else the build finds.
 *
 * Typst writes a warning as a `warning:` line followed by a `┌─ file:line:col`
 * locator over a source excerpt. The message and the position are taken; the
 * excerpt is not, since the reader has the file.
 *
 * @param {string} output - What the compiler wrote to stderr.
 * @returns {Array<{file: string, line?: number, column?: number,
 *   severity: string, message: string}>} One finding per warning.
 */
export function typstWarnings(output) {
    const lines = String(output || "").split("\n");
    const findings = [];
    for (let i = 0; i < lines.length; i += 1) {
        const warned = /^warning: (.+)$/.exec(lines[i]);
        if (!warned) continue;
        const finding = {
            rule: "pdf.typst-warning",
            file: "",
            severity: "warning",
            message: warned[1].trim(),
        };
        const at = /^\s*┌─ (.+):(\d+):(\d+)\s*$/.exec(lines[i + 1] ?? "");
        if (at) {
            // The compiler writes the path relative to its own working
            // directory, which is this process's, so resolving it there is what
            // recovers the file a reader can open.
            finding.file = path.resolve(at[1]);
            finding.line = Number(at[2]);
            finding.column = Number(at[3]);
        }
        findings.push(finding);
    }
    return findings;
}

/**
 * Run Typst over the emitted source.
 *
 * @param {string} typPath - The `.typ` file.
 * @param {string} pdfPath - Where the PDF goes.
 * @param {object} pdf - The resolved `pdf:` block.
 * @param {{rootDir?: string, paths?: {content?: string}}} [config] - The
 *   resolved configuration, for the installed faces.
 * @returns {{ok: boolean, message: string, findings: object[]}} What happened,
 *   and what the compiler warned about on the way.
 */
export function compileTypst(typPath, pdfPath, pdf = {}, config) {
    const binary = pdf.binary || "typst";
    const args = typstArgs(typPath, pdfPath, pdf, config);
    let result;
    try {
        result = spawnSync(binary, args, { encoding: "utf8" });
    } catch (err) {
        return { ok: false, message: `could not run \`${binary}\`: ${err.message}`, findings: [] };
    }
    if (result.error) {
        const missing = /** @type {any} */ (result.error).code === "ENOENT";
        return {
            ok: false,
            message:
                missing ?
                    `\`${binary}\` is not installed. Rerun with \`--no-compile\` to keep compilable source and its images. ` +
                    "Name another binary with " +
                    "`pdf.binary`."
                :   `could not run \`${binary}\`: ${result.error.message}`,
            findings: [],
        };
    }
    if (result.status !== 0) {
        return { ok: false, message: typstFailure(result, binary, "compile"), findings: [] };
    }
    return { ok: true, message: "", findings: typstWarnings(result.stderr) };
}
