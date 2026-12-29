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
 * The release archive — the two files a Foundry package's GitHub Release
 * carries, plus the optional siblings a repository opts into.
 *
 * Foundry installs a package by fetching the `download` URL its manifest
 * advertises, so a release publishes `<artifact>.zip`, the whole staged tree,
 * and `<artifact>.json` beside it, which is what an already installed package
 * re-fetches to notice a new version. A package that ships content publishes a
 * third: the content index other packages resolve its addresses through,
 * named by the `flags.metadataUrl` the manifest advertises. Every name is fixed
 * by what the manifest says, not chosen here — see `manifest.mjs`. A package
 * that publishes a DataModel schema (`packageBuild.schema`, staged through
 * `packageBuild.assets`) gets a fourth: `schema.json`, published whenever the
 * stage carries one and silently skipped otherwise. A package that stages
 * pictures gets `icons.zip` and `images.zip` as well: each picture root of the
 * stage with the package's asset set, `asset-sets/default.json`, for a GM
 * placing the files by hand.
 *
 * Kept apart from `stage.mjs` because this is the only part of assembling a
 * package that needs a dependency. A repository that never cuts a release from
 * a local build imports the staging half and pays nothing for this one.
 *
 * @module
 */

import fs from "node:fs";
import { createHash } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";

// archiver 8 is pure ESM and exports **classes**, with no default export. The
// old `import archiver from "archiver"` factory call throws at import —
// `does not provide an export named 'default'` — which is how this repository's
// release job came to fail before a single byte was written.
import { ZipArchive } from "archiver";

import { buildInfo } from "./engine/info-build.mjs";
import { resolvePackageBuildConfig } from "./config.mjs";
import { configSourcePath } from "./engine/pack-config.mjs";
import { formatDiagnostic } from "./engine/diagnostics.mjs";
import { SCHEMA_ARTIFACT_FILE } from "./engine/foreign-catalog.mjs";
import { DEPLOYED_ASSET_TYPES, SHIPPED_SET_FILE } from "./engine/asset-shipping.mjs";
import { archiveDate } from "./engine/archive-date.mjs";
import { assertNotCheckBuild, checkBuildDirectories } from "./engine/check-build.mjs";

/**
 * Append a directory tree to an archive in path order, with a fixed date and
 * fixed permissions (0755 directories, 0644 files) so the bytes depend only on
 * the tree's names and contents.
 *
 * Entries are appended one at a time from buffers: archiver's own directory
 * walk stats files concurrently, so its entry order and recorded mtimes follow
 * the filesystem.
 *
 * @param {import("archiver").ZipArchive} archive
 * @param {string} root - The directory whose contents become the archive.
 * @param {Date} date - The date recorded on every entry.
 * @param {string} [prefix] - Prepended to every entry's name, `/`-terminated.
 * @returns {Promise<void>}
 */
async function appendTree(archive, root, date, prefix = "") {
    /** @param {string} rel - Path relative to `root`, `/`-separated, or "". */
    async function walk(rel) {
        const entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true });
        entries.sort((a, b) =>
            a.name < b.name ? -1
            : a.name > b.name ? 1
            : 0,
        );
        for (const entry of entries) {
            const name = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                archive.append(Buffer.alloc(0), {
                    name: `${prefix}${name}/`,
                    date,
                    mode: 0o755,
                });
                await walk(name);
            } else {
                const body = await fsp.readFile(path.join(root, name));
                archive.append(body, { name: `${prefix}${name}`, date, mode: 0o644 });
            }
        }
    }
    await walk("");
}

/** Resolve existing ancestors so symlink aliases cannot hide an overlap. */
function physicalPath(file) {
    try {
        return fs.realpathSync(file);
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        const parent = path.dirname(file);
        if (parent === file) throw error;
        return path.join(physicalPath(parent), path.basename(file));
    }
}

function containsPath(parent, child) {
    const relative = path.relative(parent, child);
    return (
        !relative ||
        (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
    );
}

function checkManualStage(stage, config) {
    if (!config || !resolvePackageBuildConfig(config).texinfo.length) return;
    const physicalStage = physicalPath(stage);
    for (const name of ["build/texinfo", "build/info"]) {
        const output = path.resolve(config.rootDir, name);
        const physicalOutput = physicalPath(output);
        if (
            containsPath(stage, output) ||
            containsPath(output, stage) ||
            containsPath(physicalStage, physicalOutput) ||
            containsPath(physicalOutput, physicalStage)
        ) {
            const file =
                configSourcePath(config) ?? path.join(config.rootDir, "package-build.config.yaml");
            const error = /** @type {Error & {located?: boolean}} */ (
                new Error(
                    formatDiagnostic({
                        file,
                        rule: "release.stage-overlap",
                        severity: "error",
                        message: `Foundry stage ${stage} overlaps manual output ${output}`,
                    }),
                )
            );
            error.located = true;
            throw error;
        }
    }
}

/**
 * Zip the staged tree and place the manifest beside the archive.
 *
 * **Waits for the output stream to close, not merely for the archive to
 * finalize.** `finalize()` resolves once archiver has finished *appending*
 * entries, which is before the bytes have necessarily reached disk; returning
 * there can hand a later step — an upload, a checksum — a truncated file. The
 * failure is timing-dependent, so it survives every run that happens to be
 * fast enough, which is what makes it worth being explicit about.
 *
 * **The archive is reproducible.** Entries are written in path order with one
 * date (`SOURCE_DATE_EPOCH` when set, otherwise 1980-01-01) and fixed
 * permissions, so a rebuild of one staged tree is byte-identical.
 *
 * @param {object} [opts]
 * @param {string} [opts.stageDir] - The staged package tree.
 * @param {string} [opts.outDir] - Where the release assets are written.
 * @param {"system"|"module"} [opts.artifact] - Which artifact is shipped.
 *   Determines both asset names.
 * @param {string} [opts.metadataDir] - Where the build writes its content
 *   index, consulted when the advertised file was not staged.
 * @param {object} [opts.config] - Resolved consumer configuration for declared Info manuals.
 * @param {boolean} [opts.pdf] - Whether to build the books that ship beside the
 *   archive. `true` by default; `false` skips the build and reports the skip.
 * @returns {Promise<{zip: string, manifest: string, metadata?: string,
 *   schema?: string, pictures: string[], infoFiles: string[], infoFindings: object[],
 *   pdfs: string[], pdfFindings: object[],
 *   pdfSkipped: string|null, bytes: number, version: string}>} The paths
 *   written, what the book build found, the archive's size, and the version
 *   the manifest declares. `pictures` is each picture archive written.
 *   `metadata` is absent when the manifest advertises no content index,
 *   `schema` is absent when the stage carries no `schema.json`, and `pdfs` is
 *   every book's PDF that was written, in declared order. `pdfSkipped` is
 *   `null` when a book was built, and otherwise the reason none was — itself
 *   `null` when the book builder could not be loaded or a book failed, which
 *   is reported through `pdfFindings`.
 * @throws {Error} When the stage has no manifest — there is nothing to release,
 *   and an archive without one installs as nothing — or when the build output
 *   is stamped as a check build, which answered no SQL table.
 */
export async function packRelease({
    stageDir = "build/stage",
    outDir = "build/dist",
    artifact = "system",
    metadataDir = "build/content-index",
    pdf = true,
    config,
} = {}) {
    const stage = path.resolve(stageDir);
    const out = path.resolve(outDir);
    assertNotCheckBuild("release", [
        path.dirname(stage),
        path.resolve(metadataDir),
        ...checkBuildDirectories(config),
    ]);
    const manifestName = `${artifact}.json`;
    const stagedManifest = path.join(stage, manifestName);

    if (!fs.existsSync(stagedManifest)) {
        throw new Error(
            `${stagedManifest} does not exist, so there is nothing to release. ` +
                `Build the package first.`,
        );
    }

    checkManualStage(stage, config);
    const info = config ? buildInfo({ config }) : { infoFiles: [], findings: [] };
    if (info.findings.some((finding) => finding.severity === "error")) {
        const error = /** @type {Error & {findings?: object[]}} */ (
            new Error("Info manual generation failed")
        );
        error.findings = info.findings.map((finding) => ({
            ...finding,
            file: path.resolve(config.rootDir, finding.file),
        }));
        throw error;
    }
    const manifest = JSON.parse(await fsp.readFile(stagedManifest, "utf8"));
    await fsp.mkdir(out, { recursive: true });

    const zipPath = path.join(out, `${artifact}.zip`);
    const output = fs.createWriteStream(zipPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });

    // Settled before anything is appended, so an error raised during the walk
    // rejects rather than leaving the await below hanging forever.
    const closed = new Promise((resolve, reject) => {
        output.on("close", resolve);
        output.on("error", reject);
        archive.on("error", reject);
        // A warning archiver can recover from (a vanished file, say) still
        // means the archive is not the tree that was asked for.
        archive.on("warning", reject);
    });

    archive.pipe(output);
    // No top-level directory inside the zip: Foundry unpacks the archive
    // *into* the package directory, so an extra level would nest the manifest
    // one deeper than it looks for it.
    await appendTree(archive, stage, archiveDate());
    await archive.finalize();
    await closed;

    await fsp.copyFile(stagedManifest, path.join(out, manifestName));

    const infoFiles = [];
    for (const source of [...info.infoFiles, ...(info.dir ? [info.dir] : [])]) {
        const dest = path.join(out, path.basename(source));
        await fsp.copyFile(source, dest);
        infoFiles.push(dest);
    }

    const metadata = await publishMetadataIndex({ manifest, stage, out, metadataDir });
    const schema = await publishSchemaAsset({ stage, out });
    const pictures = await publishPictureArchives({ stage, out });

    // Last, and never fatal: the archive and the manifest are the release, and
    // a book that failed to set is a reported problem rather than a reason to
    // publish neither.
    const book =
        pdf ?
            await packReleasePdf({ out, version: manifest.version })
        :   { pdfs: [], findings: [], reason: "the release was asked not to build one" };

    return {
        zip: zipPath,
        manifest: path.join(out, manifestName),
        ...(metadata ? { metadata } : {}),
        ...(schema ? { schema } : {}),
        pictures,
        infoFiles,
        infoFindings: info.findings,
        pdfs: book.pdfs,
        pdfFindings: book.findings,
        pdfSkipped: book.pdfs.length ? null : book.reason,
        bytes: archive.pointer(),
        version: manifest.version,
    };
}

/**
 * Build the books that ship beside the archive — every one `pdf.books`
 * declares.
 *
 * **Imported when it is used, not when this module is.** The book build pulls
 * in a markdown parser, DuckDB and the whole content engine; `release.mjs`
 * otherwise exists to zip a directory, and every consumer that publishes no
 * book would pay for that graph on `import`. A dynamic import inside the one
 * function that needs it keeps the cost where the benefit is.
 *
 * **Not building is the normal case and never an error.** A package publishing
 * only a homepage, one with no `pdf:` block and one with no content tree have
 * each said they publish no book. Four of the six packages that install this
 * toolchain are in exactly that position, so a release that failed for the
 * absence of a PDF would break more releases than it helped.
 *
 * @param {object} opts - Options.
 * @param {string} opts.out - The release directory.
 * @param {string} opts.version - The version the manifest declares.
 * @returns {Promise<{pdfs: string[], findings: object[], reason: string|null}>}
 *   Each book's PDF that was built, in declared order, and what was found on
 *   the way.
 */
async function packReleasePdf({ out, version }) {
    let buildPdf;
    try {
        ({ buildPdf } = await import("./engine/pdf-build.mjs"));
    } catch (err) {
        return {
            pdfs: [],
            findings: [
                {
                    rule: "release.book-builder-unavailable",
                    severity: "warning",
                    message: `the book builder could not be loaded: ${err.message}`,
                },
            ],
            reason: null,
        };
    }
    const result = await buildPdf({ out, version });
    return {
        pdfs: result.books.map((book) => book.pdf).filter((pdf) => pdf),
        findings: result.findings,
        reason: result.reason,
    };
}

/**
 * Place the content index the manifest advertises beside the archive.
 *
 * **The asset's name comes from the manifest, not from here.** `flags.metadataUrl`
 * is the URL every consumer fetches, so its basename is by definition the name
 * the file has to be published under — deriving it a second time would let the
 * two disagree, and a release whose asset is named differently from its
 * advertised URL fails at the consumer, not here.
 *
 * A manifest that advertises no index publishes none: a package with no content
 * tree has nothing to index, and is perfectly releasable. But a manifest that
 * *does* advertise one and cannot produce it is a build error. The alternative
 * is a release that promises an index it does not carry, whose symptom is a
 * dead cross-package link in somebody else's build weeks later — the silent
 * failure the vendored manifest was replaced to end.
 *
 * @param {object} opts
 * @param {object} opts.manifest - The parsed staged manifest.
 * @param {string} opts.stage - The staged tree.
 * @param {string} opts.out - Where release assets are written.
 * @param {string} opts.metadataDir - Where the build writes its index, tried
 *   when the file was not staged.
 * @returns {Promise<string|undefined>} The published path, or nothing when the
 *   manifest advertises no index.
 * @throws {Error} When one is advertised and no file backs it.
 */
async function publishMetadataIndex({ manifest, stage, out, metadataDir }) {
    const url = manifest.flags?.metadataUrl;
    if (!url) return undefined;

    const name = path.basename(new URL(url, "https://example.invalid").pathname);
    const candidates = [path.join(stage, name), path.resolve(metadataDir, name)];
    const found = candidates.find((c) => fs.existsSync(c));
    if (!found) {
        throw new Error(
            `the manifest advertises ${name} as \`flags.metadataUrl\` but no such ` +
                `file exists — looked in ${candidates.join(" and ")}. Build the ` +
                `content index before packing the release.`,
        );
    }

    const dest = path.join(out, name);
    await fsp.copyFile(found, dest);
    const digest = createHash("sha256")
        .update(await fsp.readFile(dest))
        .digest("hex");
    await fsp.writeFile(`${dest}.sha256`, `${digest}  ${name}\n`);
    return dest;
}

/**
 * Place the published DataModel schema beside the archive, when the stage
 * carries one.
 *
 * **The stage is the one place this looks.** `package-build schema` writes
 * `build/schema.json`, and a repository that wants it released names it in
 * `packageBuild.assets` (`from: build/schema.json`) the way every other
 * staged file is declared — so a schema at the stage root is a repository
 * that opted in, and its absence is a repository that has not, which is
 * exactly as releasable as one that never adopted the artifact at all.
 *
 * @param {object} opts
 * @param {string} opts.stage - The staged tree.
 * @param {string} opts.out - Where release assets are written.
 * @returns {Promise<string|undefined>} The published path, or nothing when
 *   the stage carries no `schema.json`.
 */
async function publishSchemaAsset({ stage, out }) {
    const src = path.join(stage, SCHEMA_ARTIFACT_FILE);
    if (!fs.existsSync(src)) return undefined;

    const dest = path.join(out, SCHEMA_ARTIFACT_FILE);
    await fsp.copyFile(src, dest);
    return dest;
}

/**
 * The directories above a path inside an archive, outermost first, each
 * ending in `/`.
 *
 * @param {string} name - A `/`-separated member path.
 * @returns {string[]} Its parent directories.
 */
function noticeDirectories(name) {
    const parts = name.split("/").slice(0, -1);
    return parts.map((_, index) => `${parts.slice(0, index + 1).join("/")}/`);
}

/**
 * Zip each picture root of the stage, with its asset set, beside the
 * archive — `icons.zip` and `images.zip`.
 *
 * Each archive unpacks at a location's root: `icons/` or `images/`, and the
 * `asset-sets/default.json` listing every picture the package ships with its
 * creator, licence and source. Each licence text that an entry of the set
 * under the archive's root names as its `credit.notice` is added at its path.
 * A stage with no such set staged no pictures and publishes neither.
 *
 * @param {object} opts
 * @param {string} opts.stage - The staged tree.
 * @param {string} opts.out - Where release assets are written.
 * @returns {Promise<string[]>} The archives written.
 */
async function publishPictureArchives({ stage, out }) {
    const list = path.join(stage, ...SHIPPED_SET_FILE.split("/"));
    if (!fs.existsSync(list)) return [];
    const set = JSON.parse(await fsp.readFile(list, "utf8"));
    const written = [];
    for (const { root } of DEPLOYED_ASSET_TYPES) {
        const dir = path.join(stage, root);
        if (!fs.existsSync(dir)) continue;
        const notices = [
            ...new Set(
                (set.assets ?? [])
                    .filter((entry) => entry.target?.startsWith(`${root}/`) && entry.credit?.notice)
                    .map((entry) => entry.credit.notice),
            ),
        ]
            .filter(
                (notice) =>
                    typeof notice === "string" &&
                    !path.posix.isAbsolute(notice) &&
                    !notice.split("/").some((part) => part === ".." || part === ""),
            )
            .sort();
        const zipPath = path.join(out, `${root}.zip`);
        const output = fs.createWriteStream(zipPath);
        const archive = new ZipArchive({ zlib: { level: 9 } });
        const closed = new Promise((resolve, reject) => {
            output.on("close", resolve);
            output.on("error", reject);
            archive.on("error", reject);
            archive.on("warning", reject);
        });
        archive.pipe(output);
        const date = archiveDate();
        archive.append(Buffer.alloc(0), {
            name: `${path.posix.dirname(SHIPPED_SET_FILE)}/`,
            date,
            mode: 0o755,
        });
        archive.append(await fsp.readFile(list), {
            name: SHIPPED_SET_FILE,
            date,
            mode: 0o644,
        });
        const appended = new Set([`${path.posix.dirname(SHIPPED_SET_FILE)}/`]);
        for (const notice of notices) {
            for (const parent of noticeDirectories(notice))
                if (!appended.has(parent)) {
                    appended.add(parent);
                    archive.append(Buffer.alloc(0), { name: parent, date, mode: 0o755 });
                }
            archive.append(await fsp.readFile(path.join(stage, ...notice.split("/"))), {
                name: notice,
                date,
                mode: 0o644,
            });
        }
        archive.append(Buffer.alloc(0), { name: `${root}/`, date, mode: 0o755 });
        await appendTree(archive, dir, date, `${root}/`);
        await archive.finalize();
        await closed;
        written.push(zipPath);
    }
    return written;
}
