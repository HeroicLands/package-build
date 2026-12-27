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
 * The published content index — the artifact packages exchange addresses
 * through.
 *
 * **A package publishes its own index; a consumer fetches the ones it depends
 * on.** That is the whole mechanism, and it replaces a vendored link manifest
 * that each repository committed a copy of every other repository's file into.
 * Vendoring failed three ways, and only the last is about staleness:
 *
 * 1. **A copy goes stale silently.** `Song-of-Heroic-Lands-FoundryVTT` carried
 *    2,101 `thalorna` entries whose address was the old name-derived form, so
 *    every cross-package link it rendered pointed at a URL the site had stopped
 *    publishing. The format version gate saw nothing, because the format had
 *    not changed — only the values were wrong.
 * 2. **Mutual vendoring deadlocks.** Both packages vendored each other, so a
 *    format bump stopped both builds until the other had already published:
 *    neither could go first.
 * 3. **It was a second answer to a settled question.** The content index
 *    already carries the canonical key, the name, the anchors, the Foundry
 *    `uuid` and the web address. There was nothing in a manifest entry it did
 *    not hold.
 *
 * A fetched artifact cannot drift from its producer, and a consumer reads one
 * the producer has already shipped — so the cycle has no way to form.
 *
 * @module
 */

import { requirePathToken, versionMessage } from "./path-token.mjs";
import { sohlActorShortcode } from "./actor-shortcode.mjs";
import { buildReferenceTargets } from "./reference-targets.mjs";

import { completeAddress, renderAddress } from "./address.mjs";
import { IMAGE_EXTENSIONS } from "./asset-types.mjs";

import { decodeIndexAddresses, noteAddressContext, encodeAddresses } from "./note-addresses.mjs";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { formatDiagnostic, positionOfLiteral } from "./diagnostics.mjs";
import { configSourcePath, locateConfigError } from "./pack-config.mjs";
// The artifact's name, declared with the package registry so the toolchain's
// own index can name its file without importing this module back.
import { metadataFileName, PACKAGEBUILD_PACKAGE } from "./packages.mjs";
import { packageBuildRecords } from "./packagebuild-index.mjs";
import { itemSystemBlock } from "./system-item-entries.mjs";
import { isPackageRecord } from "./index-records.mjs";
import { ITEM_MODEL_TYPES, systemPackages } from "./item-entries.mjs";

export { metadataFileName };
import {
    PACKAGE_BASE,
    canonicalKey,
    readCanonicalKey,
    resolvePackageUrl,
} from "./content-address.mjs";
import { HOMEPAGE_TYPE } from "./homepage.mjs";
import { isGmNote, isDraftNote } from "./note-vocabulary.mjs";
import { currencyDigest } from "./currencies.mjs";
import { languageDemonyms, nameFormLists } from "./name-forms.mjs";

/** Selects the completed index inside a dependency cache. */
const STAMP = ".complete";

/**
 * The relationship kinds that are dependencies, and therefore citable.
 *
 * A package may cite what it depends on and nothing else. `recommends` and
 * `conflicts` are declarations *about* other packages rather than dependencies
 * on them, so an address resolved through one would emit a link into a package
 * the consumer does not require — a defect in the citing note, not a lookup to
 * satisfy. A relationship of either kind that declares `itemCatalog: true` is
 * the exception: its items are embedded in this package's own documents, so
 * its index is read whatever its kind (see {@link metadataRelationships}).
 *
 * @type {readonly string[]}
 */
export const METADATA_RELATIONSHIP_KINDS = Object.freeze(["systems", "requires"]);

/**
 * Every dependency whose published index this build resolves addresses through.
 *
 * **Every declared dependency, not only those supplying an item catalogue.**
 * `itemCatalog: true` says a dependency supplies *items*; citing its
 * *addresses* is a separate edge, and a package may have either without the
 * other. `harn-ensemble` cites no foreign address and carries 324,016 embedded
 * item references; a package citing addresses
 * and needing no items is the mirror of it. Gating the index on the catalogue
 * flag would serve neither.
 *
 * **Includes a relationship of any kind declaring `itemCatalog: true`.** The
 * compile resolves an embedded item through that catalogue however the
 * relationship is declared — a `recommends` entry keeps a module installable
 * under any system and still supplies the items its beings embed — so the lint
 * resolves the same addresses through the same package's index.
 *
 * **Excludes a relationship declaring `contentIndex: false`.** That opts a
 * dependency out of both edges at once: it is a Foundry dependency only, cited
 * by neither a wikilink nor an item reference, so there is nothing here for
 * `deps fetch` to fill and no cache this build will ever read.
 *
 * The declaration is the one already in the emitted `system.json` /
 * `module.json`, so it cannot drift from what Foundry itself installs, and
 * there is no new configuration key to keep in step. Each entry carries the
 * producer's own `manifest` URL, so the fetcher needs no address of its own:
 * it reads that manifest and takes the `flags.metadataUrl` it advertises.
 * A build mirror can provide those same release assets.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {Array<{id: string, manifest: string, buildManifest: string|undefined, kind: string,
 *   verified: string|undefined}>} The dependencies, in declaration order.
 */
export function metadataRelationships(config) {
    const out = [];
    const seen = new Set();
    const declared = Object.keys(config?.relationships ?? {});
    const kinds = [
        ...METADATA_RELATIONSHIP_KINDS,
        ...declared.filter((kind) => !METADATA_RELATIONSHIP_KINDS.includes(kind)),
    ];
    for (const kind of kinds) {
        const dependency = METADATA_RELATIONSHIP_KINDS.includes(kind);
        for (const rel of config?.relationships?.[kind] ?? []) {
            if (rel.contentIndex === false) continue;
            if (!dependency && rel.itemCatalog !== true) continue;
            if (seen.has(rel.id)) continue;
            seen.add(rel.id);
            out.push({
                id: rel.id,
                manifest: rel.manifest,
                buildManifest: rel.buildManifest,
                kind,
                verified: rel.compatibility?.verified,
            });
        }
    }
    return out;
}

/**
 * Every package a relationship declares `contentIndex: false` on, keyed by
 * the content package name a link into it would use.
 *
 * A separate set from {@link metadataRelationships}, which answers "what does
 * `deps fetch` fill" — this answers "what does the link resolver recognise as
 * a package with no fetched index", which a wikilink checker or pack compiler
 * needs to tell that case apart from a package nobody declared at all.
 *
 * Walked across every relationship kind, not only the citable ones: the
 * config validation refuses the flag nowhere by kind, so a resolver reading it
 * back should not assume one either.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {ReadonlySet<string>} The content package names.
 */
export function noContentIndexPackages(config) {
    const out = new Set();
    for (const entries of Object.values(config?.relationships ?? {})) {
        for (const rel of entries ?? []) {
            if (rel.contentIndex === false) out.add(rel.contentPackage ?? rel.id);
        }
    }
    return Object.freeze(out);
}

/**
 * The cache directory for one dependency's index at one version.
 *
 * Keyed by version so that changing the pinned version is a different cache
 * rather than a silent overwrite, and so a second build costs nothing — the
 * same rule the item catalogue's cache follows, for the same reason.
 *
 * @param {object} config - The resolved build configuration.
 * @param {string} id - The dependency's package id.
 * @param {string} version - Its resolved version.
 * @returns {string} The directory.
 */
export function metadataCacheDir(config, id, version) {
    requirePathToken(id, `${id}: a dependency id must be one plain name`);
    requirePathToken(version, versionMessage(`${id}: the version is`, version));
    return path.join(config.paths.metadataCache, `${id}@${version}`);
}

/**
 * Whether a dependency's cache is present and complete.
 *
 * @param {string} dir - The dependency's cache directory.
 * @returns {boolean} True when it was fetched to completion.
 */
export const isComplete = (dir) => {
    try {
        const marker = JSON.parse(fs.readFileSync(path.join(dir, STAMP), "utf8"));
        return (
            typeof marker.file === "string" &&
            /^[a-zA-Z0-9._-]+\.jsonl$/.test(marker.file) &&
            (marker.sha256 === null ||
                (/^[0-9a-f]{64}$/.test(marker.sha256) &&
                    marker.file === `${marker.sha256}.jsonl`)) &&
            fs.statSync(path.join(dir, marker.file)).isFile()
        );
    } catch {
        return false;
    }
};

/** Atomically bind a complete cache to one materialized index. */
export function markComplete(dir, file, sha256 = null) {
    const temporary = fs.mkdtempSync(path.join(dir, ".marker-"));
    try {
        fs.writeFileSync(path.join(temporary, STAMP), JSON.stringify({ file, sha256 }));
        fs.renameSync(path.join(temporary, STAMP), path.join(dir, STAMP));
    } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
    }
}

/**
 * The fetched index files this build resolves foreign addresses against.
 *
 * **Reads the cache only.** A cold cache is an error naming the command that
 * fills it, rather than a download nobody asked for: a compile that reaches the
 * network is not reproducible and fails strangely offline. That is the item
 * catalogue's rule, and it holds here for the same reason.
 *
 * A half-finished fetch counts as cold. A partial index resolves some addresses
 * and fails others with nothing to distinguish the two, which is worse than
 * resolving none — the failure would read as a typo in whichever note happened
 * to cite the missing half.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {string[]} One index file per declared dependency.
 * @throws {Error} When a declared dependency has not been fetched.
 */
export function cachedMetadataFiles(config) {
    return cachedMetadataIndexes(config).map((entry) => entry.file);
}

/**
 * The same fetched indexes, each paired with the package that published it.
 *
 * The id is what a SQL content table addresses a dependency's notes by
 * (`FROM sohl.notes`), so the pairing has to survive the lookup —
 * {@link cachedMetadataFiles} drops it, and a caller reconstructing the id from
 * the file name would be parsing a path to recover something the declaration
 * already stated.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {Array<{id: string, file: string, text?: string, picture?: true}>}
 *   One entry per declared dependency and picture package; a picture package's
 *   entry is marked `picture` and carries the verified `text` it was hashed from.
 * @throws {Error} When a declared dependency has not been fetched.
 */
export function cachedMetadataIndexes(config) {
    const files = [];
    for (const rel of metadataRelationships(config)) {
        const file = cachedIndexFile(config, rel.id);
        if (!file) {
            throw new Error(
                `${rel.id} is a declared dependency but its content index has ` +
                    `not been fetched. Run \`package-build deps fetch\` first.`,
            );
        }
        files.push({ id: rel.id, file });
    }
    files.push(...cachedArtPackageIndexes(config));
    return files;
}

/**
 * Where one pinned picture package's index is cached: keyed by its digest, so
 * changing the pin is a different cache rather than an overwrite.
 *
 * @param {object} config - The resolved build configuration.
 * @param {{package: string, sha256: string}} entry - One `art.packages` entry.
 * @returns {string} The cached index file.
 */
export function artPackageIndexFile(config, entry) {
    return path.join(
        metadataCacheDir(config, entry.package, entry.sha256),
        `${entry.sha256}.jsonl`,
    );
}

/**
 * An error located at one `art.packages` entry of the configuration file.
 *
 * @param {object} config - The resolved build configuration.
 * @param {number} index - The entry's position.
 * @param {string} message - What is wrong, and the remedy.
 * @returns {Error} The error, located when the configuration has a file.
 */
export function artPackageError(config, index, message) {
    const field = `art.packages[${index}]`;
    return locateConfigError(
        Object.assign(new Error(`${field}: ${message}`), { field }),
        configSourcePath(config),
    );
}

/** The picture root each picture type is published under. */
const PICTURE_ROOTS = Object.freeze({ image: "images", icon: "icons" });

/**
 * Why a picture-package row's `asset.path` cannot be trusted, or `""`.
 *
 * The path is published by another repository and reaches file names, so it
 * must be a relative, `/`-separated path under the picture root its type
 * names, with no empty, `.` or `..` segment and no backslash, ending in
 * `<shortcode>.<ext>` with an image extension.
 *
 * @param {unknown} value - The row's `asset.path`.
 * @param {{type: string, shortcode: string}} tuple - The row's address.
 * @returns {string} The problem, or `""`.
 */
export function artPackagePathProblem(value, tuple) {
    const root = PICTURE_ROOTS[tuple.type];
    if (typeof value !== "string" || !value) return "has no `asset.path`";
    const segments = value.split("/");
    const name = segments[segments.length - 1];
    const extension = path.posix.extname(name).toLowerCase();
    if (
        value.includes("\\") ||
        path.posix.isAbsolute(value) ||
        segments.length < 2 ||
        segments.some((segment) => segment === "" || segment === "." || segment === "..") ||
        segments[0] !== root ||
        !IMAGE_EXTENSIONS.includes(extension) ||
        name.slice(0, -extension.length) !== tuple.shortcode
    )
        return (
            `has \`asset.path\` ${JSON.stringify(value)}, which is not ` +
            `\`${root}/…/${tuple.shortcode}.<ext>\` inside the package's pictures`
        );
    return "";
}

/**
 * The cached index of every picture package `art.packages` pins.
 *
 * Reads the cache only, as {@link cachedMetadataIndexes} does. Each file is
 * read once: those bytes are hashed against the pin and are the bytes every
 * reader parses, returned as `text`. Every line must parse as JSON; every
 * record, the package record included, must name the pinned package in its
 * `package` field and in its Address where it has one; the package record
 * must list no required modules; and every image or icon row must carry a
 * trustworthy `asset.path` ({@link artPackagePathProblem}). The entry is
 * marked `picture`.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {Array<{id: string, file: string, text: string, picture: true}>} One
 *   entry per picture package.
 * @throws {Error} Located at the entry, when an index has not been fetched,
 *   its bytes differ from the pinned digest, a line does not parse, or a row
 *   names another package or an untrustworthy path.
 */
export function cachedArtPackageIndexes(config) {
    return (config?.art?.packages ?? []).map((entry, index) => {
        const file = artPackageIndexFile(config, entry);
        if (!isComplete(path.dirname(file)))
            throw artPackageError(
                config,
                index,
                `the index of \`${entry.package}\` pinned at ${entry.url} has not been ` +
                    "fetched. Run `package-build deps fetch` first.",
            );
        const bytes = fs.readFileSync(file);
        const actual = createHash("sha256").update(bytes).digest("hex");
        if (actual !== entry.sha256)
            throw artPackageError(
                config,
                index,
                `the cached index of \`${entry.package}\` has SHA-256 ${actual}, not the pinned ` +
                    `${entry.sha256}. Run \`package-build deps fetch\` again.`,
            );
        const text = bytes.toString("utf8");
        const shown = path.relative(process.cwd(), file);
        text.split("\n").forEach((line, at) => {
            if (!line.trim()) return;
            let row;
            try {
                row = JSON.parse(line);
            } catch (cause) {
                throw artPackageError(
                    config,
                    index,
                    `${shown}:${at + 1}: the index of \`${entry.package}\` does not parse: ${cause.message}`,
                );
            }
            const refuse = (problem) =>
                artPackageError(
                    config,
                    index,
                    `${shown}:${at + 1}: the index pinned as \`${entry.package}\` ${problem}`,
                );
            const canonical = row?.address?.canonical;
            const tuple = readCanonicalKey(
                typeof canonical?.address === "string" ? canonical.address : canonical,
            );
            // Both the record's `package` field and its Address must name the
            // pinned package; either one naming another is refused.
            const owners = [row?.package, tuple?.package].filter((owner) => owner != null);
            const foreign = owners.find((owner) => owner !== entry.package);
            if (!owners.length || foreign !== undefined)
                throw refuse(
                    `holds a record of \`${foreign ?? "no package"}\`; a picture package's ` +
                        "index holds only its own records",
                );
            if (isPackageRecord(row)) {
                if (row.packageModules.length)
                    throw refuse(
                        `requires the modules ${row.packageModules.join(", ")}; a picture ` +
                            "package's index requires no other package",
                    );
                return;
            }
            if (!tuple || !row.asset || !PICTURE_ROOTS[tuple.type]) return;
            const problem = artPackagePathProblem(row.asset.path, tuple);
            if (problem)
                throw artPackageError(
                    config,
                    index,
                    `${shown}:${at + 1}: ${renderAddress(tuple)} ${problem}`,
                );
        });
        return { id: entry.package, file, text, picture: true };
    });
}

/**
 * The newest complete cached index file of one package, or nothing when none
 * is cached.
 *
 * @param {object} config - The resolved build configuration.
 * @param {string} id - The package id.
 * @returns {string|undefined} The index file.
 */
export function cachedIndexFile(config, id) {
    const root = config.paths.metadataCache;
    const cached =
        fs.existsSync(root) ?
            fs
                .readdirSync(root)
                .filter((name) => name.startsWith(`${id}@`))
                .map((name) => path.join(root, name))
                .filter(isComplete)
        :   [];
    return cached.length ? newestIndex(cached) : undefined;
}

/**
 * The newest cached version among several version-keyed cache directories.
 *
 * Versions are compared **numerically per segment**, not as strings: a plain
 * sort puts `0.8.10` before `0.8.2`, so a build that had cached both would
 * silently resolve against the older one. A fetch always writes the currently
 * declared version, so several present at once means an earlier pin was left
 * behind rather than that a choice is genuinely open.
 *
 * **Both version-keyed caches under `build/cache` choose this way** — the
 * content index here and the item catalogue in
 * {@link module:engine/foreign-catalog} — so the comparison lives in one place
 * rather than being written once per cache. Two copies would be two chances to
 * get it wrong, and the wrong answer is invisible: every cached version is a
 * complete, stamped, perfectly valid artifact, so picking the older one reports
 * nothing and simply resolves against stale data.
 *
 * @param {string[]} dirs - Complete cache directories, named `<id>@<version>`.
 * @returns {string} The newest one.
 */
export function newestVersionDir(dirs) {
    const rank = (dir) =>
        path
            .basename(dir)
            .split("@")
            .slice(1)
            .join("@")
            .split(/[.-]/)
            .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
    const sorted = [...dirs].sort((a, b) => {
        const x = rank(a);
        const y = rank(b);
        for (let i = 0; i < Math.max(x.length, y.length); i++) {
            const p = x[i];
            const q = y[i];
            if (p === q) continue;
            if (p === undefined) return -1;
            if (q === undefined) return 1;
            return typeof p === "number" && typeof q === "number" ?
                    p - q
                :   String(p).localeCompare(String(q));
        }
        return 0;
    });
    return sorted[sorted.length - 1];
}

/**
 * The index file of the newest cached version among several.
 *
 * @param {string[]} dirs - Complete cache directories, named `<id>@<version>`.
 * @returns {string} The newest one's index file.
 */
function newestIndex(dirs) {
    const dir = newestVersionDir(dirs);
    const marker = JSON.parse(fs.readFileSync(path.join(dir, STAMP), "utf8"));
    return path.join(dir, marker.file);
}

/**
 * A published record's events, each with its `id`, the dates the publishing
 * package resolved for it, and the entry as published, which an inline
 * reference to one of its fields reads.
 *
 * @param {Record<string, any>} record - An index record.
 * @returns {Array<{id?: string, when?: object, until?: object, entry: object}>|undefined}
 *   In entry order, or `undefined` for a note with none.
 */
function publishedEvents(record) {
    const events = record.data?.events;
    if (!Array.isArray(events) || events.length === 0) return undefined;
    const resolved = record.resolvedDates?.events ?? [];
    return events.map((entry, position) => ({
        ...(typeof entry?.id === "string" ? { id: entry.id } : {}),
        ...(resolved[position]?.when ? { when: resolved[position].when } : {}),
        ...(resolved[position]?.until ? { until: resolved[position].until } : {}),
        entry,
    }));
}

/**
 * Resolve every foreign address this build can cite, from the fetched indexes.
 *
 * The replacement for the vendored link manifest, and deliberately the same
 * return shape — a `Map` from canonical address to `{ url, name, uuid, … }` —
 * so a foreign entry and a local one stay interchangeable at the point of use.
 * What changed is where the data comes from: a file the producer published,
 * not a copy a consumer committed.
 *
 * **A package this build publishes is skipped**, however it got into the cache.
 * A build is authoritative in its own addresses, and reading them back from a
 * fetched artifact would let a stale copy overrule the tree that is being
 * compiled right now. It is also what stops a cycle forming: the mutual
 * vendoring this replaces deadlocked because each package had to read the
 * other's file before it could publish its own.
 *
 * **Nothing here can be stale.** The version gate the manifest needed existed
 * because a vendored copy could sit at any age; a fetched index is pinned to
 * the version the relationship declares, so `stale` now reports only what is
 * genuinely unusable — an unreadable file, or a package with pages and no base
 * to serve them from.
 *
 * @param {object} config - The resolved build configuration.
 * @param {Iterable<string>} localPackages - Packages this build publishes.
 * @param {Record<string, string>} [bases] - Where each package is served.
 * @param {{references?: boolean}} [options] - Set references false when only the published index is needed.
 * @returns {{index: Map<string, object>, references: Map<string, object>,
 *   stubs: Map<string, object>, packages: Set<string>,
 *   requires: Map<string, string[]>,
 *   stale: Array<{package: string, reason: string}>}} The resolved addresses,
 *   which packages contributed, the modules each publishes as required, and
 *   what could not be read. References retain identities; stubs hold only
 *   address-less identities for address checks.
 */
export function loadForeignIndexes(
    config,
    localPackages,
    bases = PACKAGE_BASE,
    { references = true } = {},
) {
    const local = new Set(localPackages);
    const index = new Map();
    const packages = new Set();
    const stale = [];
    const referenceRecords = [];
    const stubRecords = [];
    const requires = new Map();

    /**
     * Fold one package's records into the index.
     *
     * @param {string} pkg - The package that published them.
     * @param {Array<Record<string, any>>} records - Its index records.
     * @param {string} [sourceFile] - The cached file they were read from;
     *   absent for records the toolchain generates itself.
     * @param {string} [sourceText] - That file's verified contents, when
     *   already read.
     * @param {boolean} [picture] - Whether the records are a pinned picture
     *   package's.
     * @returns {void}
     */
    const ingest = (pkg, records, sourceFile, sourceText, picture = false) => {
        // A base is only needed to resolve a page *URL*, so a pack-only
        // dependency — Foundry addresses and no site, which `kethira` is by
        // licensing rather than by accident — needs none. Demanding one would
        // make its documents uncitable from anywhere, which is a worse answer
        // than citing them by UUID and rendering the prose unlinked.
        //
        // So an absent base degrades rather than fails: every entry keeps its
        // `uuid` and simply has no `url`, exactly as a consumer must already
        // tolerate for an entry that compiles into no document.
        const base = bases?.[pkg];
        const web = typeof base === "string" && base.length > 0;

        // The file line of each record, so a decode finding lands on its own.
        const recordLines = [];
        if (sourceFile)
            (sourceText ?? fs.readFileSync(sourceFile, "utf8"))
                .split("\n")
                .forEach((text, at) => text.trim() && recordLines.push(at + 1));

        const pageAliases = [];
        for (const [recordIndex, record] of records.entries()) {
            if (isPackageRecord(record)) {
                // A picture package's index requires no module; its package
                // record is checked, never followed.
                if (picture) continue;
                requires.set(pkg, [
                    ...new Set([...(requires.get(pkg) ?? []), ...record.packageModules]),
                ]);
                continue;
            }
            decodeIndexAddresses(
                record,
                noteAddressContext(config),
                sourceFile && {
                    package: pkg,
                    file: sourceFile,
                    ...(recordLines[recordIndex] ? { line: recordLines[recordIndex] } : {}),
                },
            );
            let key = encodeAddresses(record?.address?.canonical);
            if (!key) {
                // A null address retains identity without creating a destination.
                if (record.address === null) {
                    referenceRecords.push(record);
                    stubRecords.push(record);
                }
                continue;
            }
            let parts = readCanonicalKey(key);
            if (!parts) continue;
            if (
                parts.system === "none" &&
                record.documents &&
                parts.type.startsWith("doc") &&
                record.type === parts.type
            ) {
                record.type = parts.type.slice(3);
                key = canonicalKey(parts.package, "note", record.type, parts.shortcode);
                parts = readCanonicalKey(key);
                record.foundry = { note: record.foundry?.none };
                record.address.canonical = key;
            }
            referenceRecords.push(record);
            // First writer wins, so two packages claiming one address cannot
            // make the build depend on the order the cache was read in.
            if (index.has(key)) continue;
            const foundry = record.foundry?.[parts.system];
            const coins = parts.type === "lore" ? currencyDigest(record) : undefined;
            index.set(key, {
                name: record.name?.full ?? record.name,
                ...(typeof record.name?.sort === "string" && record.name.sort ?
                    { nameSort: record.name.sort }
                :   {}),
                // Every form the note's name lists, by language, and the
                // language the publishing package derived for the note.
                forms:
                    nameFormLists(record.name).length ?
                        Object.fromEntries(nameFormLists(record.name))
                    :   undefined,
                lang: typeof record.lang === "string" ? record.lang : undefined,
                // The note's demonym, and each language's, where it states one.
                ...(typeof record.name?.demonym === "string" && record.name.demonym.trim() ?
                    { demonym: record.name.demonym }
                :   {}),
                ...(languageDemonyms(record.name).length ?
                    { demonyms: Object.fromEntries(languageDemonyms(record.name)) }
                :   {}),
                ...(parts.type === "being" && typeof record.name?.given === "string" ?
                    { nameGiven: record.name.given }
                :   {}),
                ...(parts.type === "being" && typeof record.name?.clan === "string" ?
                    { nameClan: record.name.clan }
                :   {}),
                ...(typeof record.data?.english?.reading === "string" ?
                    { english: { reading: record.data.english.reading } }
                :   {}),
                // Absent where the package publishes no page for it. A consumer
                // must tolerate that rather than invent an href, exactly as it
                // already tolerates an entry with no `uuid`.
                url:
                    !web || !record.address.slug ? undefined
                        // A package's homepage is its root: the note is the
                        // mount's `_index.md`, so `[[thalorna-homepage-root]]`
                        // lands on `/thalorna/`, not on a page below it.
                    : parts.type === HOMEPAGE_TYPE ? base
                    : resolvePackageUrl(`${record.address.slug}/`, base),
                uuid: foundry?.uuid,
                ...(record.foundry?.sohl?.uuid?.includes(".Actor.") ?
                    { actorShortcode: sohlActorShortcode(record) }
                :   {}),
                doc: record.documentation ?? undefined,
                anchors: foundry?.anchors,
                type: parts.type,
                shortcode: parts.shortcode,
                tags: record.tags,
                gm: isGmNote(record),
                draft: isDraftNote(record),
                // What the note *is*, not only where it lives. A consumer
                // grouping a reference by the family its target declares —
                // an infobox sorting a being's skills — has no other way to
                // learn it about a note another package publishes.
                subType: record.subType ?? undefined,
                // A file the other package ships, carried through whole. Its
                // `path` is that package's path, so a consumer joins its own
                // root onto it and resolves in one step — which is the point of
                // the record naming a path at all.
                asset: record.asset ?? undefined,
                // What a place is next to, reachable from and within, and
                // which affiliation governs it, carried so a consumer's lint
                // checks a border across the package boundary from both ends,
                // a consumer's map draws the dependency's places beside its
                // own, and a consumer's pages list what a dependency's
                // affiliation governs and what lies within its regions. A
                // population lets the same checks include dependency figures.
                borders: record.data?.borders ?? undefined,
                routes: record.data?.routes ?? undefined,
                parents: record.data?.parents ?? undefined,
                // The culture the publishing package resolved, so a consumer's
                // place or affiliation inherits from a parent here without
                // walking that parent's own chain.
                culture: record.data?.culture ?? undefined,
                ...(Array.isArray(record.authoredItems) ?
                    { authoredItems: record.authoredItems }
                :   {}),
                // Every note type a `data.items` entry may name as its model,
                // whole, so a consumer embeds a dependency's item, skill or
                // mystery as it embeds its own. A skill's `sohl` block keeps
                // its `craft` rates for the crafting expense lookup.
                ...(ITEM_MODEL_TYPES.includes(parts.type) ?
                    {
                        data: record.data,
                        sohl: indexedItemBlock(record, "sohl"),
                        hm3: indexedItemBlock(record, "hm3"),
                        itemRecord: record,
                    }
                : parts.type === "lore" && record.subType === "culture" ?
                    {
                        data: {
                            appearanceProfile: record.data?.appearanceProfile,
                            vehicleAppearanceProfile: record.data?.vehicleAppearanceProfile,
                            items: record.data?.items,
                            occupations: record.data?.occupations,
                            culture: record.data?.culture,
                        },
                    }
                : parts.type === "doc" ? { data: { culture: record.data?.culture } }
                : parts.type === "vehicle" ? { data: record.data }
                : parts.type === "being" ?
                    {
                        data: {
                            items: record.data?.items,
                            movementProfiles: record.data?.movementProfiles,
                            appearance: record.data?.appearance,
                            gender: record.data?.gender,
                            frame: record.data?.frame,
                            portraitSettings: record.data?.portraitSettings,
                            portrait: record.data?.portrait,
                        },
                    }
                :   {}),
                // A language skill's name lists arrive in its `data` above.
                ...((
                    parts.type === "skill" &&
                    record.subType === "language" &&
                    typeof record.languageCode === "string"
                ) ?
                    { languageCode: record.languageCode }
                :   {}),
                ...(["place", "affiliation"].includes(parts.type) ?
                    { settlementRecord: record }
                :   {}),
                population:
                    parts.type === "place" && record.subType === "settlement" ?
                        Object.hasOwn(record.data ?? {}, "population") ?
                            record.data.population
                        :   undefined
                    :   (record.data?.population ?? undefined),
                market: record.data?.market ?? undefined,
                ...(Object.hasOwn(record.data ?? {}, "government") ?
                    { government: record.data.government }
                :   {}),
                // Every anchor the note declares, with its kind, and each of its
                // events with its id and resolved date, so a consumer's
                // `follows` edge into this package is resolved and ordered here.
                noteAnchors: record.anchors ?? undefined,
                events: publishedEvents(record),
                // A currency note's coins, read from the `data.currency` its
                // record states, so a consumer's polity resolves a reference to
                // it and the consumer's table lists it. A record stating none
                // carries no coins.
                ...(coins ? { currency: coins } : {}),
                // What a work of literature concerns and what kind of work it
                // is, so a consumer's subject pages list a dependency's works.
                ...(parts.type === "lore" && record.subType === "literature" ?
                    {
                        subjects: record.data?.subjects ?? undefined,
                        form: record.data?.form ?? undefined,
                    }
                :   {}),
                package: pkg,
            });
            const entry = index.get(key);
            for (const [system, published] of Object.entries(record.foundry ?? {})) {
                const identity = completeAddress({
                    package: record.package,
                    system,
                    type: record.type,
                    shortcode: record.shortcode,
                });
                const publishedKey = renderAddress(identity);
                if (!index.has(publishedKey))
                    index.set(publishedKey, {
                        ...entry,
                        uuid: published.uuid,
                        anchors: published.anchors,
                        type: identity.type,
                    });
            }
            if (entry.url) {
                const identity = completeAddress({
                    package: record.package,
                    system: "note",
                    type: record.type,
                    shortcode: record.shortcode,
                });
                if (key !== renderAddress(identity))
                    pageAliases.push([
                        renderAddress(identity),
                        {
                            ...entry,
                            uuid: undefined,
                            anchors: undefined,
                            doc: undefined,
                            type: identity.type,
                        },
                    ]);
            }
        }
        for (const [key, entry] of pageAliases) if (!index.has(key)) index.set(key, entry);
        packages.add(pkg);
    };

    // The toolchain's own files, first and unconditionally. `packagebuild` is
    // an npm dependency of every consumer rather than a Foundry package, so
    // there is nothing to declare and nothing to fetch — the tree is already on
    // disk beside this module. The special case is entirely in the
    // *acquisition*: the records join the index like any other package's, so
    // every lookup stays one path.
    ingest(PACKAGEBUILD_PACKAGE, packageBuildRecords());

    /**
     * Read and fold one cached index file.
     *
     * @param {string} file - The cached index file.
     * @param {string} [text] - Its verified contents, when already read.
     * @param {string} [pinned] - The package a picture-package index is pinned
     *   as, which it is filed under whatever its records say.
     * @returns {void}
     */
    const load = (file, text, pinned) => {
        let records;
        try {
            records = (text ?? fs.readFileSync(file, "utf8"))
                .split("\n")
                .filter((line) => line.trim())
                .map((line) => JSON.parse(line));
        } catch (err) {
            stale.push({ package: packageOfCache(file), reason: `unreadable: ${err.message}` });
            return;
        }
        const pkg = pinned ?? records[0]?.package ?? packageOfCache(file);
        if (local.has(pkg)) return;
        ingest(pkg, records, file, text, pinned !== undefined);
    };

    for (const { file, text, picture, id } of cachedMetadataIndexes(config))
        load(file, text, picture ? id : undefined);

    // The modules a loaded package publishes as required are read from the
    // cache too, transitively, so a module reached only through another module
    // resolves without being declared. A game system is never entered.
    const systems = systemPackages(config);
    const attempted = new Set(packages);
    const queue = [...requires].filter(([pkg]) => !systems.has(pkg)).flatMap(([, ids]) => ids);
    while (queue.length) {
        const id = queue.shift();
        if (attempted.has(id) || local.has(id) || systems.has(id)) continue;
        attempted.add(id);
        const file = cachedIndexFile(config, id);
        if (!file) continue;
        load(file);
        queue.push(...(requires.get(id) ?? []));
    }

    const stubs = new Map();
    for (const record of references ? stubRecords : []) {
        for (const [key, value] of buildReferenceTargets([record], new Map(), config)) {
            stubs.set(key, {
                ...stubs.get(key),
                ...value,
                type: record.type,
                gm: isGmNote(record),
                ...(["place", "affiliation"].includes(record.type) ?
                    { settlementRecord: record }
                :   {}),
            });
        }
    }

    return {
        index,
        references: references ? buildReferenceTargets(referenceRecords, index, config) : new Map(),
        stubs,
        packages,
        requires,
        stale,
    };
}

/**
 * Which package a cached index belongs to, read from its directory name.
 *
 * Used only to name a package in a diagnostic when its records could not be
 * read — the authoritative answer is the `package` field the records carry.
 *
 * @param {string} file - The cached index file.
 * @returns {string} The dependency id.
 */
function packageOfCache(file) {
    return path.basename(path.dirname(file)).split("@")[0];
}

/**
 * Where a dependency's fetched index sits, for naming it in a diagnostic.
 *
 * Best effort: the newest complete cache for that package, or the directory it
 * would occupy. A finding has to name *a* file even when the cache is in the
 * state the finding is about.
 *
 * @param {object} config - The resolved build configuration.
 * @param {string} pkg - The dependency's package id.
 * @returns {string} A path to name in a diagnostic.
 */
export function cachedIndexPath(config, pkg) {
    const root = config?.paths?.metadataCache ?? "build/cache/metadata";
    try {
        const dirs = fs
            .readdirSync(root)
            .filter((name) => name.startsWith(`${pkg}@`))
            .map((name) => path.join(root, name))
            .filter(isComplete);
        if (dirs.length) {
            return newestIndex(dirs);
        }
    } catch {
        // The cache is missing or unreadable, which is often the very thing
        // being reported. The conventional path is all that can be named.
    }
    return path.join(root, `${pkg}@<version>`, metadataFileName(pkg));
}

/**
 * Whether a fetched index can still be *addressed*, as distinct from read.
 *
 * A consumer resolves cross-package links by canonical key, so it needs both
 * sides to agree on the key's shape. When they drift the lookup cannot match on
 * *any* input — and because a miss is indistinguishable from a typo, the
 * symptom is a pile of dead addresses blamed on the notes that cite them rather
 * than on the index at fault. A package whose every key is unreadable is
 * therefore reported against the index, once, instead of once per citing note.
 *
 * The realistic cause is a version skew: a dependency released before the
 * address grammar gained its `<system>` segment ships three-segment keys.
 * Re-fetching after that dependency releases is the fix.
 *
 * @param {Map<string, object>} foreignIndex - The resolved foreign index.
 * @returns {Array<{package: string, entries: number, sampleKey: string}>} One
 *   finding per drifted package, in the order the index first names each.
 */
export function unaddressableForeignPackages(foreignIndex) {
    const byPackage = new Map();
    for (const [key, value] of foreignIndex ?? new Map()) {
        // The package is read from the entry rather than the key, since the key
        // is the very thing under suspicion — deriving it from a shape that may
        // not parse would report the finding against `undefined`.
        const pkg = value?.package;
        if (!pkg) continue;
        const seen = byPackage.get(pkg) ?? { entries: 0, readable: 0, sampleKey: key };
        seen.entries += 1;
        if (readCanonicalKey(key)) seen.readable += 1;
        byPackage.set(pkg, seen);
    }

    const findings = [];
    for (const [pkg, seen] of byPackage) {
        if (seen.entries > 0 && seen.readable === 0) {
            findings.push({ package: pkg, entries: seen.entries, sampleKey: seen.sampleKey });
        }
    }
    return findings;
}

/**
 * One finding, in the standard `file:line:column: severity: message` form.
 *
 * The position is recovered by locating the offending key in the index text:
 * the finding is about a literal the reader can see in the file, so its
 * position is implicit rather than absent. When the file cannot be read, or the
 * key is not in it, the locator degrades to the file alone — a dropped field,
 * never a guessed `1:1` that would send the reader to the top of a large file
 * for a finding that is not there.
 *
 * @param {{package: string, entries: number, sampleKey: string}} finding - One
 *   finding from {@link unaddressableForeignPackages}.
 * @param {object} config - The resolved build configuration.
 * @returns {string} The formatted diagnostic, path first on the line.
 */
export function formatUnaddressableFinding(finding, config) {
    const file = cachedIndexPath(config, finding.package);
    let at = {};
    try {
        at = positionOfLiteral(fs.readFileSync(file, "utf8"), `"${finding.sampleKey}"`);
    } catch {
        // Unreadable here is not itself the finding — the loader already
        // reports that. The file is simply all that is known about where this
        // one is.
    }
    return formatDiagnostic({
        file,
        ...at,
        severity: "error",
        rule: "link.content-index-unaddressable",
        message:
            "no key in this content index is a canonical " +
            `\`package-system-type-shortcode\` address (${finding.entries} ` +
            `${finding.entries === 1 ? "entry" : "entries"}, none addressable; ` +
            `first is \`${finding.sampleKey}\`) — every cross-package link to ` +
            `${finding.package} would resolve to nothing, silently`,
    });
}

/** Keep authored blocks when a compiler must report an invalid type.
 * @param {object} record - The indexed note.
 * @param {string} system - The target system.
 * @returns {object|undefined} The system block.
 */
function indexedItemBlock(record, system) {
    try {
        return itemSystemBlock(record, system);
    } catch {
        return record[system];
    }
}
