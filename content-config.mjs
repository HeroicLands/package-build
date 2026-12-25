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
 * The per-repository configuration contract for `@heroiclands/package-build`.
 *
 * Every consuming repository declares one `package-build.config.yaml` at its
 * root:
 *
 * ```yaml
 * contentPackage: sohl
 * packageKind: systems
 * compatibility: { minimum: "14.359", verified: "14.364" }
 * stats:
 *     lastModifiedBy: sohlbuilder00000
 * itemBuilders: sohl
 * skipDirectories: [Templates]
 * packs:
 *     - { name: items, type: Item }
 *     - { name: journals, type: JournalEntry, label: Journals }
 * packageBuild:
 *     assets:
 *         - { from: assets/icons, to: assets/icons }
 * ```
 *
 * `defineConfig` is the whole of the contract: it validates the object, fills
 * the optional halves with their defaults, and returns a deeply frozen copy.
 * It performs no I/O and knows nothing about any particular package's content —
 * a consumer's config is data, and the compilers read it.
 *
 * **This module validates; it does not load.** `engine/pack-config.mjs` is what
 * finds a repository's configuration and reads it, and it is where the four
 * fields absent from the YAML above are derived: `rootDir` (the directory the
 * file sits in), `foundryPackage` and `stats.systemVersion` (the adjacent
 * `package.json`), and the `itemBuilders` table the name `sohl` stands for. All
 * four are I/O or code, and this module is deliberately neither — which is also
 * why a consumer whose item-builder registry is its own writes
 * `package-build.config.mjs`, calling `defineConfig` below directly with a
 * `rootDir` of `import.meta.dirname`. Both forms end here, so both are
 * validated and frozen identically.
 *
 * **`rootDir` anchors every path**, so the build reads the same files whatever
 * directory it was launched from.
 *
 * The Foundry floor is declared here as top-level `compatibility`, and the
 * shipped manifest is generated *from* this file. That reverses an older rule —
 * configuration named where the manifest was and read the floor back out of it —
 * which was right while the manifest was hand-authored and became a round trip
 * through a generated artifact once it was not.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    CONTACT_RULE,
    HOST_RULE,
    contactIsValid,
    hostSuffixIsValid,
} from "./engine/user-agent-rules.mjs";
import YAML from "yaml";
import { normalizeSettlementPopulation } from "./engine/settlement-population.mjs";
import { normalizeCurrentDate } from "./engine/current-date.mjs";

// Leaves with no local imports of their own, so naming them here cannot close
// a cycle around a consumer's config file (see `engine/pack-config.mjs`).
import { ADDRESS_SEGMENT_PATTERN, isAddressSegment } from "./engine/address-charset.mjs";
import { isLanguageTag } from "./engine/language-tag.mjs";
import { NAME_STRING_KEYS } from "./engine/name-forms.mjs";
import { ASSET_TYPE_NAMES, shippingLicensesProblem } from "./engine/asset-types.mjs";
import { isReservedPackage } from "./engine/packages.mjs";
import {
    DEFAULT_IMAGE_SIZES,
    MAX_LONG_EDGE,
    MIN_LONG_EDGE,
    RESOLUTION_CLASSES,
} from "./engine/image-sizes.mjs";
import { EMPTY_ICON_REGISTRY, checkIconRegistry } from "./engine/content-icons.mjs";
import { MAP_TYPES, NO_PACK, PACK_BY_TYPE } from "./engine/ids.mjs";
import { ACTOR_TYPES } from "./engine/subtype-registry.mjs";
import { NOTE_VOCABULARY } from "./engine/note-vocabulary.mjs";
import { DEFAULT_SQL_MEMORY_LIMIT, sqlMemoryLimitProblem } from "./engine/sql-memory-limit.mjs";
import { createPackageDiagnosticRuleRegistry } from "./engine/rule-registry.mjs";
import { exceptionAddressProblem } from "./engine/diagnostic-rules.mjs";
import { GUARD_NAME, RESERVED_GUARD_NAMES } from "./engine/rules-external-guards.mjs";

/**
 * What kind of package this is.
 *
 * `systems` and `modules` are the two Foundry answers, and the value is also
 * the directory Foundry installs the package under, which is why they are
 * plural. `documentation` is the answer "not a Foundry package at all": it
 * publishes a site and a book from its notes, installs into no Foundry data
 * directory and compiles no compendium.
 *
 * @satisfies {readonly PackageKind[]}
 */
export const PACKAGE_KINDS = /** @type {const} */ (["systems", "modules", "documentation"]);

/**
 * The kind that compiles no Foundry documents.
 *
 * Spelled once and read wherever a pass asks whether it applies, so the
 * validator, the CLI and the compile passes cannot come to disagree about what
 * the value means.
 *
 * @type {string}
 */
export const DOCUMENTATION_KIND = "documentation";

/**
 * Whether this package compiles Foundry documents at all.
 *
 * The one question every Foundry-side reader asks — the manifest writer, to
 * decide whether there is a package for Foundry to install, and the pack
 * compilers, to decide whether there is anything to compile.
 *
 * @param {{packageKind: string}} config - A resolved configuration.
 * @returns {boolean} Whether the package compiles Foundry documents.
 */
export function compilesFoundryDocuments(config) {
    return config.packageKind !== DOCUMENTATION_KIND;
}

/**
 * Every key a documentation package may not declare, and why.
 *
 * The value of the kind is as much in what it refuses as in what it accepts. A
 * key here cannot mean anything in a package that compiles nothing and installs
 * nowhere, so it fails at load naming the key — the loader resolves that name
 * to a line and a column — rather than being read and ignored, which is the
 * failure this contract exists to prevent.
 *
 * `foundryPackage` is on the list for the same reason as the rest, and is the
 * one the YAML loader would otherwise supply: it derives the id from the
 * adjacent `package.json`, and there is no Foundry package here to carry one.
 *
 * @type {Readonly<Record<string, string>>}
 */
const DOCUMENTATION_REFUSES = Object.freeze({
    packs: "compiles no compendium, so there are no packs to declare",
    itemBuilders: "compiles no items, so there is no item-type registry to name",
    docs: "compiles no items, so there are no item-field reference pages to frame",
    compatibility:
        "installs into no Foundry data directory, so there is no Foundry core range to support",
    relationships: "is not a Foundry package, so it stands in no relationship to one",
    systems: "compiles no documents, so it ships content for no game system",
    requiresSystem: "compiles no documents, so there is no game system to gate its packs on",
    stats: "compiles no documents, so there is no `_stats` block to stamp",
    foundryPackage: "is not a Foundry package, so it has no Foundry package id",
});

/**
 * The directories the build reads from and writes to, relative to `rootDir`,
 * with the layout a HeroicLands content repository conventionally uses. A
 * consumer overrides only the ones it moves.
 *
 */
export const DEFAULT_PATHS = /** @type {const} */ ({
    content: "assets/content",
    // The asset roots' parent — `icons/`, `images/` and `audio/` sit directly
    // under it, and the content tree beside them. Named separately from
    // `content` rather than derived from its parent, because the two are free to
    // move independently and deriving one from the other would make relocating
    // either a surprise for the other.
    assets: "assets",
    // Where `content-index` writes this package's note index. Under `build/`
    // because it is derived and disposable — regenerating it costs a
    // frontmatter parse — and emphatically not under `stage`, which is mirrored
    // into a Foundry data root.
    contentIndex: "build/content-index",
    packJson: "build/packs-json",
    stage: "build/stage/packs",
    unpack: "build/tmp/packs",
    // Where a dependency declaring `itemCatalog: true` is unpacked. Under
    // `build/` because it is derived, disposable, and version-keyed.
    foreignCache: "build/cache/foreign",
    // Where a dependency's published content index is fetched to. A
    // sibling of the item catalogue rather than a subdirectory of it: the two
    // are fetched for different dependency sets — a catalogue only where
    // `itemCatalog: true` is declared, an index for *every* declared
    // dependency — so nesting one under the other would imply a containment
    // that does not hold.
    metadataCache: "build/cache/metadata",
    // Where the site navigation heroiclands.org publishes is fetched to.
    // Beside the other two: it is fetched by the same command and read under
    // the same complete-marker rule.
    navigationCache: "build/cache/navigation",
});

/**
 * The Foundry document types a compendium pack may hold. This is the set the
 * toolchain is able to compile a pack of; a document type Foundry supports but
 * this toolchain does not compile is deliberately absent (playlists
 * and roll tables are out of scope).
 *
 * @satisfies {readonly PackDocumentType[]}
 */
export const PACK_DOCUMENT_TYPES = /** @type {const} */ ([
    "Actor",
    "Adventure",
    "Item",
    "JournalEntry",
    "Macro",
    "Scene",
]);

/**
 * A repository's address scheme, with the defaults an unconfigured one gets.
 *
 * `prefix` is where the content tree mounts *inside the package* — `"kb/"` for
 * `sohl`, whose knowledgebase is one surface among several, and empty for
 * `thalorna`, whose site is nothing but its content. It is not the package's
 * own mount point: where the package itself is served is the consuming build's
 * knowledge, held in `PACKAGE_BASE` (`engine/content-address.mjs`) and prefixed at
 * resolve time, so it is never recorded here.
 *
 * It is the whole scheme.
 */
export const DEFAULT_ADDRESS_SCHEME = Object.freeze({
    prefix: "",
});

/**
 * The path a package's site is served at: `site.base` where it states one,
 * `/<contentPackage>/` otherwise.
 *
 * @param {{contentPackage: string, site: {base: string}}} config - The resolved
 *   configuration.
 * @returns {string} The path, beginning and ending with `/`.
 */
export function siteBase(config) {
    return config.site.base || `/${config.contentPackage}/`;
}

/**
 * Apply validated runtime site URLs to a resolved configuration, without changing it.
 * The caller checks the authored homepage before applying these build options.
 *
 * @param {ContentBuildConfig} config - The resolved authored configuration.
 * @param {object} options - Runtime options.
 * @param {string} [options.root] - Domain from which www and CDN origins derive.
 *   Defaults to internal.heroiclands.org; explicit root replaces configured assets.
 * @param {string} [options.baseUrl] - Absolute HTTP(S) site URL ending in `/`;
 *   overrides the root-derived site URL.
 * @param {string} [options.assets] - Absolute HTTP(S) asset root; overrides both
 *   root-derived and configured assets.
 * @returns {ContentBuildConfig} The effective configuration, frozen. Its homepage
 *   and site.assets are the selected inputs for downstream site integrations.
 */
export function siteBuildConfig(config, { root, baseUrl, assets } = {}) {
    const domain = root ?? "internal.heroiclands.org";
    if (
        typeof domain !== "string" ||
        domain.length > 253 ||
        !domain.includes(".") ||
        !domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    ) {
        throw new TypeError("--root must be a domain without a scheme, path, port or credentials");
    }
    const homepage =
        baseUrl === undefined ?
            `https://www.${domain.toLowerCase()}${new URL(config.homepage).pathname}`
        :   buildUrl(baseUrl, "--base-url").href;
    const base = normalizeSiteBase(new URL(homepage).pathname);
    const assetRoot =
        assets !== undefined ? normalizeSiteAssets(buildUrl(assets, "--assets").href)
        : root !== undefined ? `https://cdn.${domain.toLowerCase()}`
        : config.site.assets || `https://cdn.${domain.toLowerCase()}`;
    checkSiteSitemaps(config.site.sitemaps, base, config.contentPackage);
    return Object.freeze({
        ...config,
        homepage,
        site: Object.freeze({ ...config.site, base, assets: assetRoot }),
    });
}

/**
 * A runtime web root must survive URL joining and mapping to a local directory.
 *
 * @param {string} value - The command-line value.
 * @param {string} option - The option naming it.
 * @returns {URL} The checked URL.
 */
function buildUrl(value, option) {
    // URL parsing consumes both literal and escaped dot segments.
    const rawPath = /^https?:\/\/[^/?#]+([^?#]*)/i.exec(value)?.[1] ?? "";
    if (
        rawPath.includes("%") ||
        rawPath.split("/").some((segment) => segment === "." || segment === "..")
    ) {
        throw new TypeError(
            `${option} must use a plain path without percent escapes or dot segments`,
        );
    }
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new TypeError(`${option} must be an absolute HTTP(S) URL`);
    }
    if (
        !/^https?:\/\/[^/]+/i.test(value) ||
        /[\s\\]/.test(value) ||
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        value.includes("?") ||
        value.includes("#") ||
        url.pathname.includes("//") ||
        url.pathname.includes("%")
    ) {
        throw new TypeError(
            `${option} must be an absolute HTTP(S) URL with a plain path and no credentials, query or fragment`,
        );
    }
    if (option === "--base-url" && !url.pathname.endsWith("/")) {
        throw new TypeError(`${option} must end with /`);
    }
    return url;
}

/**
 * Whether this package publishes the pages its content tree compiles to.
 *
 * Every package publishes an authored homepage. Other authored notes provide
 * content pages; a tree containing only the homepage publishes only that page.
 *
 * Site, PDF, index, and Foundry address emission use the same source-tree
 * decision. A file without note frontmatter is not a content page.
 *
 * @param {{paths: {content: string}, skipDirectories: readonly string[]}} config -
 *   A resolved configuration with content and skip paths.
 * @returns {boolean} Whether content pages are published.
 */
export function publishesContentPages(config) {
    const root = config.paths.content;
    if (!fs.existsSync(root)) return false;
    const skipped = new Set(config.skipDirectories);
    const stack = [root];
    while (stack.length) {
        const dir = stack.pop();
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!skipped.has(entry.name)) stack.push(file);
                continue;
            }
            if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
            const match = fs
                .readFileSync(file, "utf8")
                .match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
            if (!match) continue;
            try {
                if (YAML.parse(match[1])?.type !== "homepage") return true;
            } catch {
                return true;
            }
        }
    }
    return false;
}

/**
 * @typedef {"systems" | "modules" | "documentation"} PackageKind
 */

/**
 * @typedef {"Actor" | "Adventure" | "Item" | "JournalEntry" | "Macro" | "Scene"} PackDocumentType
 */

/**
 * One compendium pack the build compiles, named exactly as it is declared in
 * the package manifest's `packs` array.
 *
 * Several packs may share a `type`. The `type` selects the **compiler** that
 * fills the pack; a note's `pack:` frontmatter selects **which pack of that
 * type** receives its document. The two are orthogonal, and both are needed
 * once a repository groups same-type documents editorially — which it may have
 * to, since a compendium UUID carries its pack name and collapsing such a
 * layout breaks every stored reference.
 *
 * @typedef {object} PackSpec
 * @property {string} name              Pack name — the manifest `name`, and the
 *                                      directory under `packs/`.
 * @property {PackDocumentType} type    Foundry document type the pack holds.
 * @property {string} [label]           Human-readable label. Defaults to `name`.
 * @property {boolean} [private]        Whether the pack is GM-only. Default `false`.
 * @property {string} [prebuilt]        Directory holding this pack's per-document
 *                                     JSON, already built. Declaring it skips
 *                                     generation for the pack and compiles from
 *                                     there instead.
 * @property {string} [system]          The system this pack depends on, written
 *                                     to the manifest. Defaults to
 *                                     `stats.systemId`; omitted when neither is
 *                                     set.
 * @property {PackSpec[]} [companions]  Packs written by this pack's own compiler
 *                                      pass rather than a pass of their own (the
 *                                      scenes pass also emits the adventures
 *                                      bundling them). Default `[]`.
 * @property {boolean} [mayBeEmpty]     Whether a pass compiling zero entries is
 *                                      legitimate rather than a build failure.
 *                                      Default `false`.
 * @property {boolean} [default]        Whether this is the pack of its `type`
 *                                      that receives notes declaring no `pack:`
 *                                      of their own. Default `false`. A type
 *                                      with exactly one pack is its default
 *                                      implicitly; a type with several and no
 *                                      `default: true` requires every note of
 *                                      that type to declare one. Not permitted
 *                                      on a companion — no note is routed into
 *                                      one. See `engine/pack-router.mjs`.
 */

/**
 * The normalized form of a {@link PackSpec}: every optional half filled in.
 *
 * @typedef {object} ResolvedPackSpec
 * @property {string} name
 * @property {PackDocumentType} type
 * @property {string} label
 * @property {boolean} private
 * @property {string|null} prebuilt
 * @property {string|null} system
 * @property {readonly Readonly<ResolvedPackSpec>[]} companions
 * @property {boolean} mayBeEmpty
 * @property {boolean} default
 */

/**
 * The directories a consumer may relocate, each relative to `rootDir`.
 *
 * @typedef {object} PathsInput
 * @property {string} [content]          Content tree root.
 * @property {string} [assets]           The asset roots' parent — the directory
 *                                       holding `icons/`, `images/` and
 *                                       `audio/`.
 * @property {string} [contentIndex]     Where `content-index` writes this
 *                                       package's note index. Outbound, and a
 *                                       derived artifact — never a source, and
 *                                       never inside `stage`.
 * @property {string} [packJson]         Build-only per-entry JSON intermediate.
 * @property {string} [stage]            Compiled LevelDB packs.
 * @property {string} [unpack]           Where `unpack` extracts JSON back to.
 * @property {string} [foreignCache]     Where a dependency declaring
 *                                       `itemCatalog: true` is unpacked.
 *                                       Inbound, and fetched rather than
 *                                       committed.
 * @property {string} [metadataCache]    Where a dependency's published content
 *                                       index is fetched to. Inbound,
 *                                       for *every* declared dependency, not
 *                                       only those supplying a catalogue.
 * @property {string} [navigationCache]  Where the site navigation is fetched
 *                                       to, for the site's menu.
 */

/**
 * {@link PathsInput}, resolved to absolute paths against `rootDir`.
 *
 * @typedef {object} ResolvedPaths
 * @property {string} content
 * @property {string} assets
 * @property {string} contentIndex
 * @property {string} packJson
 * @property {string} stage
 * @property {string} unpack
 * @property {string} foreignCache
 * @property {string} metadataCache
 * @property {string} navigationCache
 */

/**
 * The identity every compiled document's `_stats` block carries.
 *
 * `coreVersion` is **not** here: it is the top-level `compatibility.minimum`,
 * so the floor is declared in one place and stamped from it.
 *
 * @typedef {object} StatsSpec
 * @property {string} systemId          The game system the documents are for —
 *                                      `"sohl"` even for a module, which ships
 *                                      content *for* the system rather than being it.
 * @property {string} systemVersion     The system version the packs were built against.
 * @property {string} lastModifiedBy    The 16-character id stamped as the author.
 */

/**
 * The section of the configuration belonging to `@heroiclands/package-build`.
 *
 * **Opaque here, on purpose.** One repository describes itself in one file, so
 * the two shared build packages share it — but they split by *input*, and
 * neither should learn the other's schema. This validator checks only that the
 * section is a mapping and hands it back frozen; package-build validates what
 * is inside it, exactly as this module validates the keys around it.
 *
 * That is also why it is a section rather than a scatter of top-level keys: one
 * reserved name keeps {@link ContentBuildConfig}'s unknown-key guard intact for
 * everything else, which is the guard that catches a typo'd `packs` before it
 * becomes an empty compendium.
 *
 * The values package-build needs that are *not* in here — `packageKind`,
 * `foundryPackage` — it reads from the top level, where they already are. They
 * were duplicated in each consumer's deploy script until this existed, which is
 * two places for one fact.
 *
 * @typedef {Record<string, unknown>} PackageBuildSection
 */

/**
 * @typedef {object} PublishSwitches
 * @property {Readonly<{prefix: string}>} address  Where content pages mount within the package.
 */

/**
 * The **Foundry core** version range this package supports.
 *
 * `minimum` is stamped into every compiled document as `_stats.coreVersion`, so
 * a document never claims to predate the migrations that would rewrite it.
 *
 * `verified` names the newest build the full suite has **actually passed** —
 * never an aspiration. Moving this out of the hand-authored manifest and into a
 * configuration file does not soften that; if anything it makes the claim
 * easier to edit casually, so it is written down here beside the key rather
 * than left behind in the template.
 *
 * Not to be confused with `relationships.systems[].compatibility`, which is the
 * **game system's** version range. Same key, different subject.
 *
 * @typedef {object} CompatibilitySpec
 * @property {string} minimum   Oldest Foundry core this package supports.
 * @property {string} [verified]  Newest Foundry core the suite has passed on.
 */

/**
 * What this package declares about other packages, in Foundry's own shape.
 *
 * Passed through to the shipped manifest, and read here for one derivation: a
 * module's `_stats.systemVersion` comes from the `verified` field of the system
 * it declares a relationship with, because a module's own `package.json`
 * version is the *module's* and stamping it would claim a system version that
 * never existed.
 *
 * @typedef {object} Relationships
 * @property {RelationshipSpec[]} [systems]  Game systems this package targets.
 * @property {RelationshipSpec[]} [requires]  Packages this one needs.
 * @property {RelationshipSpec[]} [recommends]  Packages it works well with.
 * @property {RelationshipSpec[]} [conflicts]  Packages it cannot run beside.
 */

/**
 * One declared relationship.
 *
 * @typedef {object} RelationshipSpec
 * @property {string} id             The other package's id.
 * @property {string} [contentPackage]  What the other package's content is
 *                                   called, where that differs from its Foundry
 *                                   id. It is the name a note writes when it
 *                                   addresses a file that package ships.
 * @property {string} [type]         `system`, `module`, or `world`.
 * @property {string} [manifest]     Where its manifest is published.
 * @property {string} [buildManifest]  URL of the mirrored manifest for builds.
 * @property {CompatibilitySpec} [compatibility]  The version range of *that*
 *                                   package this one targets — for a system
 *                                   relationship, `verified` is what
 *                                   `_stats.systemVersion` is stamped from.
 * @property {boolean} [itemCatalog]  Whether `deps fetch` unpacks this
 *                                   dependency's release archive and extracts
 *                                   its Item packs, so the actors pass can
 *                                   resolve embedded items this repository
 *                                   does not hold. Needs a `manifest`.
 * @property {boolean} [contentIndex]  Whether `deps fetch` fetches this
 *                                   dependency's content index. Default
 *                                   `true`. `false` declares the dependency
 *                                   for the Foundry manifest only — nothing
 *                                   this tree cites by wikilink — and refuses
 *                                   `itemCatalog: true` on the same entry,
 *                                   since a catalogue is fetched from the same
 *                                   index.
 */

/**
 * How a generated documentation page is framed in the repository publishing it.
 *
 * The tables come from the `itemBuilders` registry and are the same wherever
 * they are rendered. Everything around them is the consumer's: the heading, the
 * "See also" line its section's pages carry, the orientation a reader needs
 * before the tables start, and where the page is filed. Those were the reason
 * every consumer wrapped the renderer in a script of its own.
 *
 * @typedef {object} DocPageSpec
 * @property {string} [title]      The page's H1.
 * @property {string} [out]        Where to write it, relative to `rootDir`.
 *                                 Without it the page goes to stdout.
 * @property {string[]} [preamble] Lines between the generated banner and the
 *                                 first table. Markdown, emitted verbatim.
 * @property {Record<string, unknown>} [frontmatter] Further note frontmatter,
 *                                 deep-merged over the generated envelope
 *                                 (`type: doc`, `subType: reference`,
 *                                 `shortcode`, `name.full`, `pack: none`)
 *                                 when `out` is under the content tree.
 */

/**
 * The documentation pages this repository generates.
 *
 * @typedef {object} DocsSpec
 * @property {DocPageSpec} [itemFields]  The item-frontmatter reference,
 *                                       rendered by `package-build docs
 *                                       item-fields`.
 */

/**
 * @typedef {object} PublishSwitchesInput
 * @property {AddressSchemeInput} [address]
 */

/**
 * @typedef {object} AddressSchemeInput
 * @property {string} [prefix]  Where the content tree mounts inside the package.
 */

/**
 * One entry of a consumer's `itemBuilders` registry.
 *
 * Either a bare builder function, or that builder paired with the type's
 * default art and the frontmatter fields it declares. See
 * {@link normalizeItemBuilders} for why the paired form exists.
 *
 * `fields` is what makes the type documentable: a builder function says
 * nothing about the vocabulary it consumes, so a consumer that declares its
 * fields can generate its own authoring reference and check its own notes,
 * while one that does not is simply undocumented rather than broken.
 *
 * @typedef {((fm: object) => object)|{system: (fm: object) => object, img?: string, fields?: readonly object[]}} ItemBuilderEntry
 */

/**
 * One **registry** of a declared set, and the system it belongs to.
 *
 * A repository shipping content for two systems declares one of these per
 * system: the accepted type vocabulary is their union, and a type both declare
 * keeps a builder on each side rather than one of them winning in silence.
 *
 * @typedef {object} ItemRegistrySpec
 * @property {string} system  The system id whose vocabulary this registry is.
 * @property {Record<string, ItemBuilderEntry>} builders  The registry itself.
 */

/**
 * One person in the top-level `authors` list.
 *
 * @typedef {object} AuthorSpec
 * @property {string} name       As printed.
 * @property {string} [email]
 * @property {string} [url]
 * @property {string} [discord]  A Discord handle, as Foundry's author schema
 *                               carries one.
 * @property {string} [role]     One of {@link AUTHOR_ROLES}.
 */

/**
 * The configuration a consumer writes.
 *
 * @typedef {object} ContentBuildConfigInput
 * @property {string} rootDir               Absolute path of the consuming
 *                                          repository — every configured path is
 *                                          resolved against it, so the build never
 *                                          depends on the working directory.
 * @property {string} [currentDate] Setting-wide neutral current date; defaults to "720.1".
 * @property {string} [defaultCalendar]     Shortcode of the `lore` note with
 *                                          `subType: calendar` that prints the
 *                                          dates of a note no other rule gives a
 *                                          calendar.
 * @property {string} contentPackage        Content package name — the address
 *                                          namespace every note in this
 *                                          repository is published under.
 * @property {string} [foundryPackage]      Foundry package id, as it appears in
 *                                          `system.json` / `module.json`.
 *                                          Refused by a `documentation`
 *                                          package, which ships no Foundry
 *                                          package.
 * @property {string} [homepage]            `package.json`'s own `homepage` —
 *                                          the site build's `baseURL`. Checked
 *                                          by `checkHomepage` in
 *                                          `config.mjs`.
 * @property {AuthorSpec[]} [authors]       The people who made the
 *                                          package. The Foundry manifest's
 *                                          `authors` and the site's byline
 *                                          are generated from it.
 * @property {PackageKind} packageKind      Whether the package is a system, a
 *                                          module, or documentation — the kind
 *                                          that publishes a site and a book
 *                                          while compiling nothing.
 * @property {Pick<StatsSpec, "lastModifiedBy">} [stats] Identity stamped into every
 *                                          document's `_stats`. Required of a
 *                                          package that compiles documents, and
 *                                          refused by a `documentation` one,
 *                                          which compiles none.
 * @property {Record<string, ItemBuilderEntry>|readonly ItemRegistrySpec[]} [itemBuilders]
 *                                          The consumer's
 *                                          item-type registry: each content `type`
 *                                          that compiles into an Item, paired with
 *                                          the builder producing its `system` block
 *                                          — and, optionally, the default art a
 *                                          note of that type gets when it sets no
 *                                          `img:` of its own. Default `{}` — a
 *                                          content module that ships no items
 *                                          declares none. A repository feeding
 *                                          two systems declares a **list** of
 *                                          `{ system, builders }` registries
 *                                          instead, and the accepted type
 *                                          vocabulary is their union.
 * @property {Record<string, LanguageSpec>} [languages]  The languages a
 *                                          note may tag text with, by short
 *                                          name. Default `{}`.
 * @property {PackSpec[]} packs             Packs to compile. More than one entry
 *                                          may share a `type`: a note then names
 *                                          the pack it belongs in with its
 *                                          `pack:` frontmatter, and one pack of
 *                                          the type is marked `default: true` to
 *                                          receive the notes that name none.
 * @property {Record<string, any> & {inputs?: string}} [site] Site settings;
 *                                          inputs names the optional local input provider.
 * @property {PathsInput} [paths]           Layout overrides. See {@link DEFAULT_PATHS}.
 * @property {{masterRoots?: string[], componentRoots?: string[], archives?: {url:string, sha256:string}[], packages?: {package:string, url:string, sha256:string}[], icons?: {ship?: "named" | "all", include?: string[]}, gameIcons?: {ship?: "named" | "all", include?: string[]}}} [art] Private roots or pinned original artwork archives, the pinned indexes of picture packages whose masters this package accepts, and which icon masters and vendored Game-Icons icons the package ships.
 * @property {{url: string, sha256: string, mirrors?: string[]}} [fonts] The fonts release zip,
 *                                          pinned by its HTTPS URL and SHA-256, with
 *                                          optional HTTPS mirrors of the same zip.
 * @property {{recipes?: string, sizes?: {screen?: {longEdge?: number}, book?: {longEdge?: number}}}} [images]
 *                                          The directory of image recipes and the pixel size of each resolution class.
 * @property {string[]} [skipDirectories]  Directory names the content walk ignores
 *                                          wherever they appear (e.g. Obsidian's
 *                                          `Templates`). Default `[]`.
 * @property {boolean} [forbidGeneratedArt]  Whether `lint` refuses an asset
 *                                          record of this package carrying
 *                                          `ai: true`. Default `false`.
 * @property {boolean} [requirePolityCurrency]  Whether `lint` refuses a
 *                                          polity note stating no
 *                                          `data.currency`. Default `false`.
 * @property {string} [userAgentUrl]       Contact URL carried in the User-Agent
 *                                          of every outbound request.
 * @property {string} [userAgentEmail]      Contact email carried only to the
 *                                          hosts `userAgentEmailHosts` lists.
 * @property {string[]} [userAgentEmailHosts] Host suffixes that receive
 *                                          `userAgentEmail`. Default `[]`.
 * @property {{memoryLimit?: string}} [sql]  The SQL engine's settings.
 *                                          `memoryLimit` is a DuckDB size such
 *                                          as `"6 GB"`. Default `"2 GB"`.
 * @property {{rule:string,address:string,reason:string}[]} [exceptions] Diagnostic exceptions.
 * @property {Record<string, {code:string,description:string}[]>} [guards] Rules each
 *                                          consumer guard owns, by guard name.
 * @property {PackageBuildSection} [packageBuild]  Reserved for
 *                                          `@heroiclands/package-build`, which
 *                                          validates it. Not read here.
 * @property {DocsSpec} [docs]             How this repository frames the
 *                                          documentation pages it generates.
 * @property {CompatibilitySpec} [compatibility]  The Foundry core range this
 *                                          package supports. Required for any
 *                                          repository that ships one — reading
 *                                          the floor throws without it — and
 *                                          absent for a content-only consumer,
 *                                          which has none to invent.
 * @property {Relationships} [relationships]  What this package declares about
 *                                          others, in Foundry's own shape.
 * @property {PublishSwitchesInput} [publish]  Publishing switches. The manifest
 *                                          switches default to off; `site`
 *                                          defaults to `homepage`, the floor.
 */

/**
 * The normalized, frozen configuration the toolchain reads.
 *
 * @typedef {object} ContentBuildConfig
 * @property {string} currentDate Setting-wide neutral current date.
 * @property {string|null} defaultCalendar The calendar of last resort's
 *                                     shortcode, `null` when none is named.
 * @property {string} rootDir
 * @property {string} contentPackage
 * @property {string|null} foundryPackage  `null` for a `documentation`
 *                                     package, which ships no Foundry package.
 * @property {string|null} homepage    `package.json`'s own `homepage`,
 *                                     checked by `checkHomepage` in
 *                                     `config.mjs`.
 * @property {readonly Readonly<AuthorSpec>[]} authors  The people who made
 *                                     the package, in the order declared; `[]`
 *                                     when none are.
 * @property {Readonly<{name: string, email?: string, url?: string}>|null} author
 *                                     Derived: the first of `authors`, in npm's
 *                                     `author` shape — the site's byline.
 *                                     `null` when no author is declared.
 * @property {PackageKind} packageKind
 * @property {string|null} assetRoot   Derived, and **conditional**: the served
 *                                     Foundry asset root,
 *                                     `<packageKind>/<foundryPackage>/assets`,
 *                                     for a package Foundry installs — and
 *                                     `null` for a `documentation` package,
 *                                     which Foundry serves no files for. See
 *                                     {@link module:engine/helpers.resolveImg},
 *                                     the one reader of it.
 * @property {Readonly<Record<string, any> & {inputs: string}>} site Frozen site settings;
 *                                     inputs is the local provider path or an empty string.
 * @property {Readonly<ResolvedPaths>} paths
 * @property {Readonly<{masterRoots: readonly string[], componentRoots: readonly string[], archives: readonly {url:string, sha256:string}[], packages: readonly {package:string, url:string, sha256:string}[], icons: Readonly<{ship: "named" | "all", include?: readonly string[]}>, gameIcons: Readonly<{ship: "named" | "all", include?: readonly string[]}>}>} art Artwork inputs.
 * @property {Readonly<{url: string, sha256: string, mirrors?: readonly string[]}>|null} fonts
 *                                     The pinned fonts release zip, with its mirrors
 *                                     when any are stated, or `null` when none is
 *                                     pinned.
 * @property {Readonly<{recipes: string, sizes: Readonly<Record<"screen"|"book", Readonly<{longEdge: number}>>>}>} images
 *                                     The absolute directory of image recipes
 *                                     and the pixel size of each resolution
 *                                     class.
 * @property {Readonly<StatsSpec>|null} stats  `null` for a `documentation`
 *                                     package, which stamps no `_stats`.
 * @property {Readonly<Record<string, Function>>} itemBuilders  Derived: the
 *                                     `system` builder of each entry, whichever
 *                                     of the two spellings declared it.
 * @property {Readonly<Record<string, string>>} itemArt  Derived: the default art
 *                                     of each entry that paired one. Sparse — a
 *                                     type absent here has no default, and a note
 *                                     of it must carry `img:`.
 * @property {Readonly<Record<string, readonly object[]>>} itemFields  Derived:
 *                                     the frontmatter fields each entry
 *                                     declared. Sparse, like `itemArt` — a type
 *                                     absent here compiles normally and is
 *                                     simply undocumented.
 * @property {Readonly<Record<string, Readonly<Record<string, Function>>>>} itemBuildersBySystem
 *                                     Derived: the same builders, kept per
 *                                     declaring system. `{}` for the single
 *                                     registry form, which names no system.
 * @property {Readonly<Record<string, Readonly<Record<string, string>>>>} itemArtBySystem
 *                                     Derived: the default art, per system.
 * @property {Readonly<Record<string, Readonly<Record<string, readonly object[]>>>>} itemFieldsBySystem
 *                                     Derived: the declared fields, per system.
 * @property {ReadonlySet<string>} itemTypesBySeveralSystems  Derived: the types
 *                                     more than one registry declares — the
 *                                     ones the flat tables cannot answer for
 *                                     without choosing a system for the caller.
 * @property {ReadonlySet<string>} itemTypes       Derived: the keys of
 *                                     {@link ContentBuildConfigInput.itemBuilders},
 *                                     unioned across every declared registry, so
 *                                     the accepted item types and the builder
 *                                     tables are one list.
 * @property {ReadonlySet<string>} docEntryTypes   Derived: every type whose prose
 *                                     compiles into a JournalEntry of its own —
 *                                     the item types, plus `macro`, plus the map
 *                                     types. The one set the compilers and the
 *                                     link-manifest emitter both read.
 * @property {readonly string[]} skipDirectories
 * @property {boolean} forbidGeneratedArt  Whether `lint` refuses an asset
 *                                     record of this package carrying `ai: true`.
 * @property {boolean} requirePolityCurrency  Whether `lint` refuses a polity
 *                                     note stating no `data.currency`.
 * @property {string|null} userAgentUrl  Contact URL for outbound requests.
 * @property {string|null} userAgentEmail  Contact email for listed hosts.
 * @property {readonly string[]} userAgentEmailHosts  Host suffixes that
 *                                     receive the email.
 * @property {import("./engine/content-icons.mjs").IconRegistry} icons  The
 *                                     fonts this package ships and the names it
 *                                     draws from them; empty when it declares
 *                                     none.
 * @property {Readonly<Record<string, Readonly<LanguageSpec>>>} languages
 *                                     Frozen; `{}` when absent.
 * @property {readonly Readonly<ResolvedPackSpec>[]} packs
 * @property {readonly string[]} packDirectories  Derived: every pack directory
 *                                     the build produces, in compile order —
 *                                     each pack followed by its companions.
 * @property {readonly Readonly<{rule:string,address:string,reason:string}>[]} exceptions Diagnostic exceptions.
 * @property {Readonly<Record<string, readonly Readonly<{code:string,description:string}>[]>>} guards
 *                                     Rules each consumer guard owns. `{}` when absent.
 * @property {Readonly<PackageBuildSection>} packageBuild  Passed through
 *                                     frozen, uninterpreted. `{}` when absent.
 * @property {Readonly<DocsSpec>} docs   Frozen; `{}` when absent.
 * @property {Readonly<CompatibilitySpec>|null} compatibility  The Foundry core
 *                                     range, or `null` when none is declared.
 * @property {Readonly<Relationships>} relationships  Frozen; `{}` when absent.
 * @property {Readonly<PublishSwitches>} publish
 * @property {Readonly<{memoryLimit: string}>} sql  The SQL engine's settings;
 *                                     `memoryLimit` is the budget it holds
 *                                     before spilling or failing.
 * @property {Readonly<RomandonSpec>} romandon  The face Rómandon text is set
 *                                     in, and its size against each body face.
 */

/**
 * The `romandon` section: the face a package sets its Rómandon text in.
 *
 * @typedef {object} RomandonSpec
 * @property {string} face  The font family.
 * @property {Readonly<Record<string, number>>} sizes  Body font family to the
 *                                     size factor the face takes beside it; a
 *                                     body face with no entry takes 1.
 */

const CONFIG_KEYS = [
    "rootDir",
    "contentPackage",
    "currentDate",
    "defaultCalendar",
    "foundryPackage",
    "homepage",
    "authors",
    "packageKind",
    "stats",
    "itemBuilders",
    "paths",
    "art",
    "fonts",
    "images",
    "skipDirectories",
    "forbidGeneratedArt",
    "requirePolityCurrency",
    "userAgentUrl",
    "userAgentEmail",
    "userAgentEmailHosts",
    "icons",
    "languages",
    "packs",
    "docs",
    "site",
    "pdf",
    "compatibility",
    "relationships",
    "systems",
    "requiresSystem",
    "packageBuild",
    "exceptions",
    "guards",
    "publish",
    "sql",
    "romandon",
];
const SYSTEM_KEYS = ["manifest", "compatibility"];
const COMPATIBILITY_KEYS = ["minimum", "verified"];
const DOCS_KEYS = ["itemFields"];
const SITE_KEYS = [
    "base",
    "title",
    "assets",
    "description",
    "packages",
    "pass",
    "passOptions",
    "notfound",
    "search",
    "maps",
    "sections",
    "feed",
    "tags",
    "sitemaps",
    "mergeIndexes",
    "inputs",
    "texinfo",
];
const SITE_NOTFOUND_KEYS = ["tagline", "sitenoun", "heroimage", "links"];
const SITE_NOTFOUND_LINK_KEYS = ["title", "url", "text"];
const PDF_KEYS = [
    "books",
    "out",
    "fonts",
    "iconFonts",
    "binary",
    "unprinted",
    "coverage",
    "indexSeeAlso",
    "indexHeads",
    "copyright",
    "license",
];
const PDF_BOOK_KEYS = [
    "id",
    "title",
    "abbreviation",
    "subtitle",
    "coverImage",
    "front",
    "out",
    "contents",
    "document",
    "gmCompanion",
];
/**
 * How a printable note no book selects is reported: `pdf.coverage`.
 *
 * @type {readonly string[]}
 */
const PDF_COVERAGE = Object.freeze(["warning", "error", "off"]);
/**
 * What a book `id` may be. It is written on the command line as `--book <id>`
 * and is the tail of the book's default file stem, so it takes the charset a
 * file name and an address segment share.
 */
const PDF_BOOK_ID = /^[a-z0-9][a-z0-9-]*$/;
/** What a book's file stem may be: one path segment, no directory. */
const PDF_BOOK_STEM = /^[\w.-]+$/;
const PDF_FONT_KEYS = ["serif", "sans", "mono", "path"];
const EMPTY_PDF_FONTS = Object.freeze({ serif: "", sans: "", mono: "", path: "" });
const DOC_PAGE_KEYS = ["title", "out", "preamble", "frontmatter"];
const RELATIONSHIP_KINDS = ["systems", "requires", "recommends", "conflicts"];
/**
 * Every key a declared relationship may carry.
 *
 * Read by the manifest writer as well as by the configuration check: the keys
 * Foundry's own relationship schema does not name are the build's own, and the
 * published manifest carries none of them.
 *
 * @type {readonly string[]}
 */
export const RELATIONSHIP_KEYS = [
    "id",
    "contentPackage",
    "type",
    "manifest",
    "buildManifest",
    "compatibility",
    "itemCatalog",
    "contentIndex",
];
const AUTHOR_KEYS = ["name", "email", "url", "discord", "role"];
/**
 * The closed list a person's `role` in `authors` is drawn from.
 *
 * One role per entry: a person with two roles is listed twice. Printed in
 * title case after the name on a book's title page; the Foundry manifest,
 * whose author schema has no role, never receives it.
 *
 * @type {readonly string[]}
 */
export const AUTHOR_ROLES = Object.freeze([
    "author",
    "designer",
    "developer",
    "editor",
    "proofreader",
    "artist",
    "cartographer",
    "layout",
    "playtester",
    "translator",
]);
const ITEM_BUILDER_KEYS = ["system", "img", "fields"];
const ITEM_REGISTRY_KEYS = ["system", "builders"];
const PACK_KEYS = [
    "name",
    "type",
    "label",
    "private",
    "companions",
    "mayBeEmpty",
    "default",
    "prebuilt",
    "system",
];
const PATH_KEYS = Object.keys(DEFAULT_PATHS);
const STATS_KEYS = ["lastModifiedBy"];

/**
 * How the loader hands {@link defineConfig} the system version it resolved.
 *
 * A **Symbol**, deliberately. `stats.systemVersion` is refused from an authored
 * configuration, but the value still has to reach here from the loader —
 * which is the half that may do I/O, and which reads a system package's version
 * out of the adjacent `package.json`. A string key would be a second spelling of
 * the refused one, forgeable from YAML and reachable by `rejectUnknownKeys`; a
 * symbol key cannot be written in YAML at all and does not appear in
 * `Object.keys`, so the refusal has no back door.
 *
 * @type {symbol}
 */
export const DERIVED_SYSTEM_VERSION = Symbol.for("package-build.derivedSystemVersion");
const PUBLISH_KEYS = ["address"];
const SQL_KEYS = ["memoryLimit"];
const ROMANDON_KEYS = ["face", "sizes"];
/** The face Rómandon text is set in when a package names none. */
export const DEFAULT_ROMANDON_FACE = "Andika";
/**
 * The size factor of the default face against each body face it was measured
 * against, matching its x-height to theirs.
 *
 * @type {Readonly<Record<string, number>>}
 */
const DEFAULT_ROMANDON_SIZES = Object.freeze({
    Lora: 1,
    "Libertinus Serif": 0.9,
    "Noto Serif": 1.05,
});
/** The smallest and largest size factor a body face may take. */
const ROMANDON_SIZE_RANGE = Object.freeze([0.5, 2]);
const ADDRESS_KEYS = ["prefix"];

/** @param {unknown} value */
function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reject a configured value, naming the key it was written under.
 *
 * The dotted path is carried on the error as `field` as well as spelled into
 * the message, because the message alone is a good description and a bad
 * locator: the loader that read the file can resolve that path to a line and
 * column, and does (`locateConfigError` in `engine/pack-config.mjs`).
 * Attaching it here rather than formatting here is what keeps this module
 * free of I/O — it is the leaf an `.mjs` configuration imports, so it may not
 * reach for the file it is validating.
 *
 * @param {string} field - Dotted path of the offending key.
 * @param {string} problem - What is wrong with it.
 * @param {string} [rule] - Stable identity of the rejected condition.
 * @returns {never}
 */
function fail(field, problem, rule) {
    throw Object.assign(new TypeError(`package-build config: \`${field}\` ${problem}.`), {
        field,
        ...(rule ? { rule } : {}),
    });
}

/**
 * The configured `defaultCalendar`: a calendar note's shortcode, or `null`.
 * Whether it names a calendar note is checked against the content tree when
 * the content index is built.
 *
 * @param {unknown} value - The configured value.
 * @returns {string|null} The shortcode.
 */
function normalizeDefaultCalendar(value) {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string" || !isAddressSegment(value))
        fail(
            "defaultCalendar",
            "must be the shortcode of a calendar note — lowercase letters and digits",
            "config.default-calendar-shortcode",
        );
    return /** @type {string} */ (value);
}

/**
 * One entry of `languages`.
 *
 * @typedef {object} LanguageSpec
 * @property {string} tag   Its BCP 47 tag. A constructed language takes
 *                          `art-x-<name>`.
 * @property {string} [note] The Address of its language note, whose
 *                          `data.words` is the lexicon a mapped run in the
 *                          language reads first.
 */

/**
 * What a language name may be: lowercase letters, digits and single hyphens,
 * starting with a letter. Lowercase keeps two names from differing only in
 * case, which an index keyed by them cannot tell apart.
 */
const LANGUAGE_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * Check `languages` and freeze it.
 *
 * @param {unknown} value - The configured mapping.
 * @returns {Readonly<Record<string, Readonly<LanguageSpec>>>} The frozen
 *   mapping; `{}` when absent.
 */
function normalizeLanguages(value) {
    if (value === undefined || value === null) return Object.freeze({});
    if (!isPlainObject(value))
        fail(
            "languages",
            "must be a mapping of language name to `{tag}`",
            "config.languages-mapping",
        );
    const out = {};
    for (const [name, entry] of Object.entries(/** @type {object} */ (value))) {
        const where = `languages.${name}`;
        if (!LANGUAGE_NAME.test(name))
            fail(
                where,
                "is not a name: a name is lowercase letters, digits and single hyphens, " +
                    "starting with a letter",
                "config.language-name",
            );
        if (NAME_STRING_KEYS.includes(name))
            fail(
                where,
                `is a \`name\` key that holds a single string (${NAME_STRING_KEYS.join(", ")}), ` +
                    "so a note's forms cannot be listed under it; choose another name",
                "config.language-name-key",
            );
        if (!isPlainObject(entry))
            fail(where, "must be a mapping with `tag`", "config.language-entry");
        rejectUnknownKeys(entry, ["tag", "note"], `${where}.`);
        const { tag, note } = /** @type {Record<string, unknown>} */ (entry);
        if (tag === undefined || tag === null || tag === "")
            fail(
                `${where}.tag`,
                "must be a BCP 47 language tag, such as `art-x-vyl` for a constructed language",
                "config.language-tag-type",
            );
        if (!isLanguageTag(tag))
            fail(
                `${where}.tag`,
                `${String(tag)} is not a valid BCP 47 language tag; a constructed ` +
                    "language takes `art-x-<name>`",
                "config.language-tag-invalid",
            );
        if (note !== undefined && (typeof note !== "string" || note.trim() === ""))
            fail(
                `${where}.note`,
                "must be the Address of a language note, such as `skill-vylarilng`",
                "config.language-note",
            );
        out[name] = Object.freeze({
            tag: /** @type {string} */ (tag),
            ...(note === undefined ? {} : { note: /** @type {string} */ (note) }),
        });
    }
    return Object.freeze(out);
}

/**
 * @param {object} object
 * @param {readonly string[]} allowed
 * @param {string} where
 */
function rejectUnknownKeys(object, allowed, where) {
    for (const key of Object.keys(object)) {
        if (!allowed.includes(key)) {
            fail(
                `${where}${key}`,
                `is not a recognized option (expected one of: ${allowed.join(", ")})`,
                "config.unknown-key",
            );
        }
    }
}

/**
 * @param {unknown} value
 * @param {string} field
 * @returns {string}
 */
function requireNonEmptyString(value, field) {
    if (typeof value !== "string" || value.trim() === "") {
        fail(field, "must be a non-empty string", "config.nonempty-string");
    }
    return /** @type {string} */ (value);
}

/**
 * The `contentPackage`, checked against the three rules an address puts on it.
 *
 * It is the first segment of every canonical address this repository publishes
 * (`package-system-type-shortcode`, so `sohl-none-doc-gear`), and an address is
 * read by counting hyphen-separated segments. So the value carries two
 * obligations that the rest of the configuration does not, and asks for
 * both to be **enforced rather than assumed** — the alternative is a package
 * whose addresses are simply unreadable, reported nowhere and discovered as
 * links that resolve to nothing.
 *
 * 1. _Lowercase alphanumeric_ (`ADDRESS_SEGMENT_PATTERN`), so the hyphen stays
 *    purely a separator. `harn-adventures` was the one violator, and its keys
 *    read as one segment too many and failed as a `null` return from
 *    `readCanonicalKey` — a silence, not an error.
 * 2. _Not a note type_, because a written address is a **partial** one: the
 *    shorter forms drop segments from the left, so `skill-clmb` and
 *    `sohl-skill-clmb` are both addresses and position alone no longer says
 *    which vocabulary a leading segment is drawn from. The reader decides that
 *    by asking whether the name is a known package, and a name in both
 *    vocabularies makes one target readable two ways with no defensible pick.
 *    Keeping the two disjoint is what lets a name be taken at face value; that
 *    the package and the type are not *adjacent* segments, the system sitting
 *    between them, changes nothing: the hazard is not adjacency, it is that a
 *    short form omits the slots in between.
 *    One such collision is structural and cannot be fixed — `sohl` is both a
 *    content package and a system id, because Foundry requires a system
 *    package's id to *be* its system id, and `sohl-sohl-skill-clmb` is the
 *    honest address that results — which is the reason to prevent the ones that
 *    are avoidable.
 * 3. _Not reserved for another repository_. `packagebuild` addresses assets
 *    and documentation this toolchain ships itself. Only this repository's
 *    documentation build can use that namespace — see
 *    {@link module:engine/packages}.
 *
 * The type vocabulary rule reaches the **asset** types too: `icon`, `image` and
 * `audio` are types an address names exactly as it names a being, so a package
 * called `image` would make `image-thorn` readable two ways.
 *
 * @param {unknown} value - The configured `contentPackage`.
 * @param {ReadonlySet<string>} docEntryTypes - Every type whose prose compiles
 *   to a documentation entry: the item types plus `macro` and the map types.
 *   With {@link PACK_BY_TYPE}, {@link NOTE_VOCABULARY} and the `doc`-prefixed
 *   forms, this is the whole type vocabulary an address may write.
 * @param {{rootDir: string, packageKind: string}} scope - The source claiming
 *   the namespace; this toolchain owns `packagebuild` for its documentation.
 * @returns {string} The value, unchanged.
 */
function requireContentPackage(value, docEntryTypes, { rootDir, packageKind }) {
    const pkg = requireNonEmptyString(value, "contentPackage");
    if (!isAddressSegment(pkg)) {
        fail(
            "contentPackage",
            `is \`${pkg}\`, which is not lowercase alphanumeric ` +
                `(${ADDRESS_SEGMENT_PATTERN.source}). It is the first ` +
                `segment of every address this package publishes ` +
                `(\`${pkg}-<system>-<type>-<shortcode>\`), and an address is read by ` +
                `counting hyphen-separated segments — so anything outside ` +
                "that here makes those addresses unreadable rather " +
                "than merely ugly. `harn-adventures` became `harnadventures`",
            "config.content-package-name",
        );
    }
    // This toolchain's own documentation shares the asset namespace it owns.
    // Other repositories cannot claim that namespace.
    const ownDocumentation =
        packageKind === DOCUMENTATION_KIND &&
        path.resolve(rootDir) === path.dirname(fileURLToPath(import.meta.url));
    if (isReservedPackage(pkg) && !ownDocumentation) {
        fail(
            "contentPackage",
            `is \`${pkg}\`, which is a reserved package name. ` +
                `\`${pkg}-none-image-<shortcode>\` already addresses a file the ` +
                "toolchain itself ships, so a package claiming the name would " +
                "publish addresses that collide with it. Rename the package",
            "config.content-package-reserved",
        );
    }
    // The closed vocabulary is read alongside the configured registries, not
    // instead of them, because neither is a superset of the other. The format's
    // vocabulary holds every type a note may declare *however this repository
    // is configured* — the reasoning `KNOWN_DOCUMENT_SUBTYPE_MAPS` already
    // states — so `skill` and `bundle` are type names in a repository that
    // declares no `itemBuilders`, where `docEntryTypes` alone would have let
    // either through. The registries hold whatever a consumer declares beyond
    // it. The `doc`-prefixed forms follow the registry, since a type that
    // compiles no documentation entry has no `doc`-prefixed address to collide
    // with.
    const typeNames = new Set([
        ...Object.keys(PACK_BY_TYPE),
        ...Object.keys(NOTE_VOCABULARY),
        ...ASSET_TYPE_NAMES,
        ...docEntryTypes,
        ...[...docEntryTypes].map((type) => `doc${type}`),
    ]);
    if (typeNames.has(pkg)) {
        fail(
            "contentPackage",
            `is \`${pkg}\`, which is also a note type — \`${pkg}-<shortcode>\` ` +
                "already addresses one. A written address may omit its leading " +
                `segments, so \`${pkg}-<shortcode>\` reads as a type and a ` +
                "shortcode and nothing but the two vocabularies being disjoint " +
                "says which slot the name is filling. Rename the package",
            "config.content-package-note-type",
        );
    }
    return pkg;
}

/**
 * @param {unknown} value
 * @param {string} field
 * @param {boolean} fallback
 * @returns {boolean}
 */
function optionalBoolean(value, field, fallback) {
    if (value === undefined) return fallback;
    if (typeof value !== "boolean") fail(field, "must be a boolean", "config.boolean");
    return /** @type {boolean} */ (value);
}

/**
 * An optional contact value for the User-Agent header: a non-empty string of
 * visible ASCII without parentheses, semicolons or backslashes, which would
 * break the header's parenthesised comment.
 *
 * @param {unknown} value - The supplied value.
 * @param {string} field - The field's dotted path, for the error message.
 * @returns {string|null} The value, or `null` when absent.
 */
function optionalContact(value, field) {
    if (value === undefined) return null;
    const text = requireNonEmptyString(value, field);
    if (!contactIsValid(text)) fail(field, CONTACT_RULE, "config.contact-form");
    return text;
}

/**
 * A string-valued field with a fallback, rejecting any other type.
 *
 * Separate from {@link requireNonEmptyString} because an empty string is a
 * meaningful value here: an address prefix of `""` is the statement "the
 * content tree mounts at the package root", which is `thalorna`'s layout.
 *
 * @param {unknown} value - The supplied value.
 * @param {string} field - The field's dotted path, for the error message.
 * @returns {string} The value.
 */
function optionalString(value, field) {
    if (typeof value !== "string") fail(field, "must be a string", "config.string");
    return value;
}

/**
 * The people who made the package: the top-level `authors` list.
 *
 * The one place a package names its people. The Foundry manifest's `authors`
 * is generated from it with `role` dropped, because Foundry's author schema
 * has none; the byline the site build reads is its first entry's name, email
 * and URL. Each entry is `{name, email?, url?, discord?, role?}`, and `role`
 * is drawn from {@link AUTHOR_ROLES}.
 *
 * @param {unknown} value - The declared `authors`, or `undefined`.
 * @returns {readonly Readonly<AuthorSpec>[]} The entries, frozen; `[]` when
 *   none are declared.
 */
function normalizeAuthors(value) {
    if (value === undefined) return Object.freeze([]);
    if (!Array.isArray(value)) {
        fail(
            "authors",
            "must be a list of people, each a mapping with at least a `name`",
            "config.authors-list",
        );
    }
    return Object.freeze(
        value.map((entry, i) => {
            const where = `authors[${i}]`;
            if (!isPlainObject(entry))
                fail(where, "must be a mapping with at least a `name`", "config.author-entry");
            const person = /** @type {Record<string, unknown>} */ (entry);
            rejectUnknownKeys(person, AUTHOR_KEYS, `${where}.`);
            const out = { name: requireNonEmptyString(person.name, `${where}.name`) };
            for (const key of ["email", "url", "discord"]) {
                if (person[key] !== undefined) {
                    out[key] = requireNonEmptyString(person[key], `${where}.${key}`);
                }
            }
            if (person.role !== undefined) {
                if (typeof person.role !== "string" || !AUTHOR_ROLES.includes(person.role)) {
                    fail(
                        `${where}.role`,
                        `must be one of: ${AUTHOR_ROLES.join(", ")}`,
                        "config.author-role",
                    );
                }
                out.role = person.role;
            }
            return Object.freeze(out);
        }),
    );
}

/**
 * The package's byline: the first of `authors`, as npm's `author` shape.
 *
 * @param {readonly Readonly<AuthorSpec>[]} authors - From {@link normalizeAuthors}.
 * @returns {Readonly<{name: string, email?: string, url?: string}>|null} `null`
 *   when no author is declared.
 */
function bylineOf(authors) {
    const [first] = authors;
    if (!first) return null;
    return Object.freeze({
        name: first.name,
        ...(first.email !== undefined ? { email: first.email } : {}),
        ...(first.url !== undefined ? { url: first.url } : {}),
    });
}

/**
 * @param {unknown} value
 * @param {string} where       Field path used in error messages.
 * @param {boolean} [nested]   Whether this is a companion, which may not nest
 *                             companions of its own.
 * @returns {Readonly<ResolvedPackSpec>}
 */
function normalizePack(value, where, nested = false) {
    if (!isPlainObject(value)) fail(where, "must be an object", "config.mapping");
    const pack = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(pack, PACK_KEYS, `${where}.`);

    const name = requireNonEmptyString(pack.name, `${where}.name`);
    // A note writes `pack: none` to compile into no document, so a pack of
    // that name could never be addressed by one.
    if (name === NO_PACK) {
        fail(
            `${where}.name`,
            `may not be \`${NO_PACK}\` — a note declares \`pack: ${NO_PACK}\` to ` +
                `compile into no document, so no pack may answer to the name`,
            "config.pack-name-reserved",
        );
    }
    const type = pack.type;
    if (
        typeof type !== "string" ||
        !(/** @type {readonly string[]} */ (PACK_DOCUMENT_TYPES).includes(type))
    ) {
        fail(
            `${where}.type`,
            `must be one of: ${PACK_DOCUMENT_TYPES.join(", ")}`,
            "config.pack-type",
        );
    }

    const companionsInput = pack.companions;
    if (companionsInput !== undefined && !Array.isArray(companionsInput)) {
        fail(`${where}.companions`, "must be an array", "config.list");
    }
    if (nested && pack.default !== undefined) {
        fail(
            `${where}.default`,
            "may not be declared on a companion: a companion is written by " +
                "another pack's pass, so no note is ever routed into one",
            "config.pack-companion-default",
        );
    }
    if (nested && Array.isArray(companionsInput) && companionsInput.length) {
        fail(
            `${where}.companions`,
            "may not nest: a companion is written by another pack's pass, and " +
                "that pass is the only level of indirection the build has",
            "config.pack-companion-nested",
        );
    }
    const companions = (companionsInput ?? []).map((companion, index) =>
        normalizePack(companion, `${where}.companions[${index}]`, true),
    );

    // A prebuilt pack's per-document JSON already exists, so it has no
    // generation pass. Every key below describes one, which is why none of them
    // may accompany it: silently ignoring a key that can never be read is
    // worse than refusing the configuration that declares it.
    const prebuilt =
        pack.prebuilt === undefined || pack.prebuilt === null ?
            null
        :   requireNonEmptyString(pack.prebuilt, `${where}.prebuilt`);
    if (prebuilt !== null) {
        if (nested) {
            fail(
                `${where}.prebuilt`,
                "may not be declared on a companion: a companion is written by " +
                    "another pack's pass, and a prebuilt pack has no pass",
                "config.pack-companion-prebuilt",
            );
        }
        if (Array.isArray(companionsInput) && companionsInput.length) {
            fail(
                `${where}.companions`,
                "may not accompany `prebuilt`: a companion is written by this " +
                    "pack's pass, and a prebuilt pack has none",
                "config.pack-prebuilt-companions",
            );
        }
        if (pack.default === true) {
            fail(
                `${where}.default`,
                "may not accompany `prebuilt`: the default pack receives notes " +
                    "declaring no `pack:`, and no note is routed into a prebuilt one",
                "config.pack-prebuilt-default",
            );
        }
    }

    // Foundry requires `system` on ActiveEffect, Actor and Item packs and on no
    // others (CONST.SYSTEM_SPECIFIC_COMPENDIUM_TYPES), so a package may need a
    // different answer per pack. Unset here falls back to `stats.systemId`, and
    // unset in both omits the key from the manifest.
    const system =
        pack.system === undefined || pack.system === null ?
            null
        :   requireNonEmptyString(pack.system, `${where}.system`);

    /** @type {ResolvedPackSpec} */
    const normalized = {
        name,
        type: /** @type {PackDocumentType} */ (type),
        label:
            pack.label === undefined ? name : requireNonEmptyString(pack.label, `${where}.label`),
        private: optionalBoolean(pack.private, `${where}.private`, false),
        companions: Object.freeze(companions),
        mayBeEmpty: optionalBoolean(pack.mayBeEmpty, `${where}.mayBeEmpty`, false),
        // Which pack of a type receives a note that declares none. Validated
        // across the whole list in `defineConfig` — at most one per type.
        default: optionalBoolean(pack.default, `${where}.default`, false),
        prebuilt,
        system,
    };
    return Object.freeze(normalized);
}

/**
 * A package's icon registry — the fonts it ships and the names it draws from
 * them.
 *
 * **Nothing is supplied by default.** A registry entry is a promise that a
 * glyph will render, and only the package shipping the font can keep it: the
 * Game-Icons webfont is built by a consumer from its own templates, and Font
 * Awesome reaches neither the knowledgebase nor a printed page unless somebody
 * puts it there. A toolchain that shipped a starter table would be promising on
 * a consumer's behalf, and a name like `victory-star-tester` is one game
 * system's vocabulary besides.
 *
 * So a package declares both halves, and a package that declares neither names
 * no icons at all.
 *
 * **Two spellings, one shape.** The value is either the registry itself:
 *
 * ```yaml
 * icons:
 *     families:
 *         fontawesome: { class: fa, styles: [solid, regular, brands], describe: Font Awesome Free }
 *     icons:
 *         being: { style: solid, icon: user, label: being }
 * ```
 *
 * or a **path to a file holding it**, relative to this configuration:
 *
 * ```yaml
 * icons: assets/icon-registry.yaml
 * ```
 *
 * The file form is the one a real package wants. A registry is derived from
 * what the interface actually draws, so it is generated rather than hand-kept —
 * and a generated document inlined into a hand-edited configuration is a merge
 * conflict on every regeneration. Kept beside it, the generator owns one file
 * and the configuration owns the other.
 *
 * Validated with {@link module:engine/content-icons.checkIconRegistry}, whose
 * findings are warnings everywhere else and a **refusal** here: elsewhere the
 * question is whether one note is wrong, and here it is whether the table every
 * note is read against is.
 *
 * @param {unknown} value - The authored `icons:` value.
 * @param {string} rootDir - The configuration's own directory, which a relative
 *   path is resolved against.
 * @returns {import("./engine/content-icons.mjs").IconRegistry} The frozen
 *   registry.
 */
function normalizeIcons(value, rootDir) {
    if (value === undefined) return EMPTY_ICON_REGISTRY;

    let declared = value;
    let where = "icons";
    if (typeof value === "string") {
        if (!value.trim())
            fail(
                "icons",
                "is empty — name a file, or write the registry inline",
                "config.icons-path-empty",
            );
        const file = path.resolve(rootDir, value);
        let text;
        try {
            text = fs.readFileSync(file, "utf8");
        } catch {
            fail(
                "icons",
                `names ${value}, which cannot be read from ${rootDir}`,
                "config.icons-file-unreadable",
            );
        }
        try {
            declared = YAML.parse(text);
        } catch (err) {
            fail(
                "icons",
                `names ${value}, which is not readable YAML: ${err.message}`,
                "config.icons-file-yaml",
            );
        }
        // A finding says which *file* is wrong, not which key of this one.
        where = value;
        if (declared === null || declared === undefined) {
            fail("icons", `names ${value}, which is empty`, "config.icons-file-empty");
        }
    }

    if (!isPlainObject(declared)) {
        fail(
            "icons",
            "must be a registry — `families` and `icons` — or a path to a file holding one",
            "config.icons-shape",
        );
    }

    const families = declared.families ?? {};
    const icons = declared.icons ?? {};
    if (!isPlainObject(families))
        fail(`${where}.families`, "must be a mapping of name to family", "config.icons-families");
    if (!isPlainObject(icons))
        fail(`${where}.icons`, "must be a mapping of name to icon entry", "config.icons-entries");

    for (const name of Object.keys(icons)) {
        // The name a note writes between the colons. Checked here rather than
        // left to the note, because an entry nothing can name is a silent
        // no-op: every use of it reports "no such icon" and the table says
        // otherwise.
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
            fail(
                `${where}.icons.${name}`,
                "is not a name a note can write — `:icon …:` takes lowercase " +
                    "letters, digits and hyphens, the charset an address segment uses",
                "config.icons-name",
            );
        }
    }

    const defaultFamily = declared.defaultFamily;
    if (defaultFamily !== undefined) {
        if (typeof defaultFamily !== "string" || !(defaultFamily in families)) {
            fail(
                `${where}.defaultFamily`,
                `names \`${defaultFamily}\`, which is not one of the declared families`,
                "config.icons-default-family",
            );
        }
    }

    const findings = checkIconRegistry({ families, icons, defaultFamily }, where);
    if (findings.length) {
        fail(
            "icons",
            findings.map((finding) => finding.message).join("; "),
            "config.icons-registry",
        );
    }

    return Object.freeze({
        families: Object.freeze(families),
        defaultFamily,
        icons: Object.freeze(icons),
    });
}

/**
 * Resolve the layout a consumer supplies against its `rootDir`, filling every
 * unnamed directory from {@link DEFAULT_PATHS}.
 *
 * Configured paths are **relative by contract**: an absolute one would escape
 * the repository the config anchors, which is never what a consumer means and
 * is what made these paths working-directory-dependent in the first place.
 *
 * @param {unknown} value
 * @param {string} rootDir
 * @returns {Readonly<ResolvedPaths>}
 */
function normalizePaths(value, rootDir) {
    if (value !== undefined && !isPlainObject(value)) {
        fail("paths", "must be an object", "config.mapping");
    }
    const input = /** @type {Record<string, unknown>} */ (value ?? {});
    rejectUnknownKeys(input, PATH_KEYS, "paths.");

    /** @type {Record<string, string>} */
    const resolved = {};
    for (const key of PATH_KEYS) {
        const raw =
            input[key] === undefined ?
                /** @type {Record<string, string>} */ (DEFAULT_PATHS)[key]
            :   requireNonEmptyString(input[key], `paths.${key}`);
        if (path.isAbsolute(raw)) {
            fail(
                `paths.${key}`,
                "must be relative to rootDir, so a consumer's layout travels " +
                    "with its repository",
                "config.path-relative",
            );
        }
        resolved[key] = path.resolve(rootDir, raw);
    }
    return Object.freeze(/** @type {ResolvedPaths} */ (resolved));
}

/**
 * Refuse a pinned download that is not an HTTPS URL and a lowercase SHA-256.
 * @param {Record<string, unknown>} entry - The authored entry.
 * @param {string} label - The entry's field path.
 * @returns {void}
 */
function requirePinnedDownload(entry, label) {
    requireHttpsUrl(entry.url, `${label}.url`);
    if (typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256))
        fail(`${label}.sha256`, "must be a lowercase SHA-256 digest", "config.archive-sha256");
}

/**
 * Require a pinned download's URL to be an HTTPS URL without user information.
 *
 * @param {unknown} value - The authored URL.
 * @param {string} field - The URL's field path.
 * @returns {URL} The parsed URL.
 */
function requireHttpsUrl(value, field) {
    if (typeof value !== "string" || !value)
        fail(field, "must be an HTTPS URL", "config.archive-url-https");
    let parsed;
    try {
        parsed = new URL(value);
    } catch {
        fail(field, "must be an HTTPS URL", "config.archive-url-https");
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
        fail(
            field,
            "must be an HTTPS URL without user information",
            "config.archive-url-credentials",
        );
    return parsed;
}

/** The directory image recipes are read from when `images.recipes` is not stated. */
const DEFAULT_IMAGE_RECIPES = "assets/image-recipes";

/**
 * The `images` entry: where the image recipes are, and the pixel size of each
 * resolution class.
 *
 * @param {unknown} value - The authored `images` value.
 * @param {string} rootDir - The directory the recipes path is relative to.
 * @returns {Readonly<{recipes: string, sizes: Readonly<Record<"screen"|"book", Readonly<{longEdge: number}>>>}>}
 *   The recipes directory, absolute, and the sizes, each class completed from the defaults.
 */
function normalizeImages(value, rootDir) {
    if (value !== undefined && !isPlainObject(value))
        fail("images", "must be an object", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value ?? {});
    rejectUnknownKeys(input, ["recipes", "sizes"], "images.");
    const recipes = requireNonEmptyString(input.recipes ?? DEFAULT_IMAGE_RECIPES, "images.recipes");
    if (path.isAbsolute(recipes))
        fail(
            "images.recipes",
            "must be relative to rootDir, so a consumer's layout travels with its repository",
            "config.path-relative",
        );
    if (input.sizes !== undefined && !isPlainObject(input.sizes))
        fail("images.sizes", "must be an object", "config.mapping");
    const sizes = /** @type {Record<string, unknown>} */ (input.sizes ?? {});
    rejectUnknownKeys(sizes, RESOLUTION_CLASSES, "images.sizes.");
    /** @type {Record<string, Readonly<{longEdge: number}>>} */
    const resolved = {};
    for (const name of RESOLUTION_CLASSES) {
        const entry = sizes[name];
        if (entry !== undefined && !isPlainObject(entry))
            fail(`images.sizes.${name}`, "must be an object", "config.mapping");
        const fields = /** @type {Record<string, unknown>} */ (entry ?? {});
        rejectUnknownKeys(fields, ["longEdge"], `images.sizes.${name}.`);
        const longEdge =
            fields.longEdge ?? DEFAULT_IMAGE_SIZES[/** @type {"screen"|"book"} */ (name)].longEdge;
        if (!Number.isInteger(longEdge) || /** @type {number} */ (longEdge) < 1)
            fail(
                `images.sizes.${name}.longEdge`,
                "must be a positive integer",
                "config.positive-integer",
            );
        if (
            /** @type {number} */ (longEdge) < MIN_LONG_EDGE ||
            /** @type {number} */ (longEdge) > MAX_LONG_EDGE
        )
            fail(
                `images.sizes.${name}.longEdge`,
                `must be from ${MIN_LONG_EDGE} to ${MAX_LONG_EDGE} pixels`,
                "config.images-long-edge-range",
            );
        resolved[name] = Object.freeze({ longEdge: /** @type {number} */ (longEdge) });
    }
    return Object.freeze({
        recipes: path.resolve(rootDir, recipes),
        sizes: Object.freeze(
            /** @type {Record<"screen"|"book", Readonly<{longEdge: number}>>} */ (resolved),
        ),
    });
}

/**
 * The `fonts` entry: the fonts release zip, pinned by its HTTPS URL and
 * SHA-256, with optional mirrors that serve the same bytes.
 *
 * @param {unknown} value - The authored `fonts` value.
 * @returns {Readonly<{url: string, sha256: string, mirrors?: readonly string[]}>|null} The pin, or `null`
 *   when none is stated.
 */
function normalizeFonts(value) {
    if (value === undefined) return null;
    if (!isPlainObject(value)) fail("fonts", "must be an object", "config.mapping");
    const entry = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(entry, ["url", "sha256", "mirrors"], "fonts.");
    requirePinnedDownload(entry, "fonts");
    const url = /** @type {string} */ (entry.url);
    const sha256 = /** @type {string} */ (entry.sha256);
    if (entry.mirrors === undefined) return Object.freeze({ url, sha256 });
    if (!Array.isArray(entry.mirrors)) fail("fonts.mirrors", "must be an array", "config.list");
    const seen = new Set([new URL(url).href]);
    const mirrors = entry.mirrors.map((mirror, index) => {
        const label = `fonts.mirrors[${index}]`;
        const href = requireHttpsUrl(mirror, label).href;
        if (seen.has(href))
            fail(
                label,
                "repeats the `fonts.url` or an earlier mirror",
                "config.fonts-mirror-duplicate",
            );
        seen.add(href);
        return /** @type {string} */ (mirror);
    });
    return Object.freeze(
        mirrors.length ? { url, sha256, mirrors: Object.freeze(mirrors) } : { url, sha256 },
    );
}

/**
 * Resolve private master roots against the package root, and validate the
 * pinned picture-package indexes.
 * @param {unknown} value - The authored `art` block.
 * @param {string} rootDir - The package root.
 * @param {{contentPackage: string, relationships: unknown, systems: unknown,
 *   requiresSystem: unknown, packs: unknown}} context - The package's own name,
 *   its authored relationships and the systems it compiles for, none of which a
 *   picture package may name.
 */
function normalizeArt(
    value,
    rootDir,
    { contentPackage, relationships, systems, requiresSystem, packs },
) {
    if (value !== undefined && !isPlainObject(value))
        fail("art", "must be an object", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value ?? {});
    rejectUnknownKeys(
        input,
        ["masterRoots", "componentRoots", "archives", "packages", "icons", "gameIcons"],
        "art.",
    );
    const archives = input.archives === undefined ? [] : input.archives;
    if (!Array.isArray(archives)) fail("art.archives", "must be an array", "config.list");
    const hashes = new Set();
    const normalizedArchives = archives.map((entry, index) => {
        const label = `art.archives[${index}]`;
        if (!isPlainObject(entry)) fail(label, "must be an object", "config.mapping");
        rejectUnknownKeys(entry, ["url", "sha256"], `${label}.`);
        requirePinnedDownload(entry, label);
        if (hashes.has(entry.sha256))
            fail(label, "duplicates an artwork archive", "config.art-archive-duplicate");
        hashes.add(entry.sha256);
        return Object.freeze({ url: entry.url, sha256: entry.sha256 });
    });
    const packages = input.packages === undefined ? [] : input.packages;
    if (!Array.isArray(packages)) fail("art.packages", "must be an array", "config.list");
    const related = new Set(
        isPlainObject(relationships) ?
            Object.values(relationships)
                .filter(Array.isArray)
                .flat()
                .filter(isPlainObject)
                .map((rel) => rel.contentPackage ?? rel.id)
        :   [],
    );
    const compiledFor = new Set([
        ...(isPlainObject(systems) ? Object.keys(systems) : []),
        ...(typeof requiresSystem === "string" ? [requiresSystem] : []),
        ...(Array.isArray(packs) ?
            packs.filter(isPlainObject).flatMap((pack) => pack.system ?? [])
        :   []),
    ]);
    const named = new Set();
    const normalizedPackages = packages.map((entry, index) => {
        const label = `art.packages[${index}]`;
        if (!isPlainObject(entry)) fail(label, "must be an object", "config.mapping");
        rejectUnknownKeys(entry, ["package", "url", "sha256"], `${label}.`);
        if (typeof entry.package !== "string" || !isAddressSegment(entry.package))
            fail(
                `${label}.package`,
                "must be a content package name — lowercase letters and digits",
                "config.picture-package-name",
            );
        if (entry.package === contentPackage)
            fail(
                `${label}.package`,
                "names this package, whose own masters need no declaration",
                "config.picture-package-self",
            );
        if (isReservedPackage(entry.package))
            fail(
                `${label}.package`,
                `names \`${entry.package}\`, which is a reserved package name`,
                "config.picture-package-reserved",
            );
        if (compiledFor.has(entry.package))
            fail(
                `${label}.package`,
                `names \`${entry.package}\`, a system this package compiles for; a system's pictures are its own`,
                "config.picture-package-system",
            );
        if (related.has(entry.package))
            fail(
                `${label}.package`,
                `names \`${entry.package}\`, which \`relationships\` already declares; a picture package is declared in one place`,
                "config.picture-package-relationship",
            );
        if (named.has(entry.package))
            fail(
                `${label}.package`,
                "duplicates a picture package",
                "config.picture-package-duplicate",
            );
        named.add(entry.package);
        requirePinnedDownload(entry, label);
        return Object.freeze({ package: entry.package, url: entry.url, sha256: entry.sha256 });
    });
    const entries = [];
    const groups = {};
    for (const key of ["masterRoots", "componentRoots"]) {
        const roots = input[key] === undefined ? [] : input[key];
        if (!Array.isArray(roots))
            fail(`art.${key}`, "must be an array of directories", "config.art-directories");
        groups[key] = roots.map((root, index) => {
            const label = `art.${key}[${index}]`;
            const resolved = path.resolve(rootDir, requireNonEmptyString(root, label));
            entries.push({ label, resolved });
            return resolved;
        });
    }
    const physical = (value) => {
        let current = value;
        const suffix = [];
        while (!fs.existsSync(current)) {
            const parent = path.dirname(current);
            if (parent === current) return value;
            suffix.unshift(path.basename(current));
            current = parent;
        }
        return path.resolve(fs.realpathSync(current), ...suffix);
    };
    const contains = (parent, child) => {
        const relative = path.relative(parent, child);
        return (
            relative === "" ||
            (relative !== ".." &&
                !relative.startsWith(`..${path.sep}`) &&
                !path.isAbsolute(relative))
        );
    };
    for (let i = 0; i < entries.length; i++) {
        for (let j = 0; j < i; j++) {
            const left = physical(entries[i].resolved);
            const right = physical(entries[j].resolved);
            if (contains(left, right) || contains(right, left))
                fail(
                    entries[i].label,
                    `overlaps \`${entries[j].label}\` (${left} and ${right})`,
                    "config.art-roots-overlap",
                );
        }
    }
    if (normalizedArchives.length && (groups.masterRoots.length || groups.componentRoots.length))
        fail(
            "art.archives",
            "cannot be combined with private artwork roots",
            "config.art-archives-private",
        );
    const icons = input.icons === undefined ? {} : input.icons;
    if (!isPlainObject(icons)) fail("art.icons", "must be an object", "config.mapping");
    rejectUnknownKeys(icons, ["ship", "include"], "art.icons.");
    const iconShip = icons.ship === undefined ? "named" : icons.ship;
    if (iconShip !== "named" && iconShip !== "all")
        fail(
            "art.icons.ship",
            "must be `named` (the icon masters the package names) or `all` (every icon master)",
            "config.art-icons-ship",
        );
    const iconInclude = icons.include;
    if (iconInclude !== undefined) {
        const field = "art.icons.include";
        const rule = "config.art-icons-include";
        if (iconShip === "all") fail(field, "cannot be combined with `ship: all`", rule);
        if (!Array.isArray(iconInclude)) fail(field, "must be a list of icon names", "config.list");
        const seen = new Set();
        for (const [index, name] of iconInclude.entries()) {
            const entry = `${field}[${index}]`;
            if (!isAddressSegment(name))
                fail(entry, "must be an icon name of lowercase letters and digits", rule);
            if (seen.has(name)) fail(entry, `names \`${name}\` more than once`, rule);
            seen.add(name);
        }
        if (iconInclude.length && !normalizedArchives.length && !groups.masterRoots.length)
            fail(
                field,
                "needs an artwork archive in `art.archives` or a root in `art.masterRoots` to supply the listed icons",
                rule,
            );
    }
    const gameIcons = input.gameIcons === undefined ? {} : input.gameIcons;
    if (!isPlainObject(gameIcons)) fail("art.gameIcons", "must be an object", "config.mapping");
    rejectUnknownKeys(gameIcons, ["ship", "include"], "art.gameIcons.");
    const ship = gameIcons.ship === undefined ? "named" : gameIcons.ship;
    if (ship !== "named" && ship !== "all")
        fail(
            "art.gameIcons.ship",
            "must be `named` (the icons the package names) or `all` (the whole vendored set)",
            "config.art-game-icons-ship",
        );
    const include = gameIcons.include;
    if (include !== undefined) {
        const field = "art.gameIcons.include";
        const rule = "config.art-game-icons-include";
        if (ship === "all") fail(field, "cannot be combined with `ship: all`", rule);
        if (!Array.isArray(include))
            fail(field, "must be a list of icon shortcodes", "config.list");
        const seen = new Set();
        for (const [index, shortcode] of include.entries()) {
            const entry = `${field}[${index}]`;
            if (!isAddressSegment(shortcode))
                fail(entry, "must be an icon shortcode of lowercase letters and digits", rule);
            if (seen.has(shortcode)) fail(entry, `names \`${shortcode}\` more than once`, rule);
            seen.add(shortcode);
        }
        if (include.length && !normalizedArchives.length)
            fail(
                field,
                "needs an artwork archive in `art.archives` to supply the listed icons",
                rule,
            );
    }
    if (ship === "all" && !normalizedArchives.length)
        fail(
            "art.gameIcons.ship",
            "is `all`, which needs an artwork archive in `art.archives` to hold the vendored set",
            "config.art-game-icons-archive",
        );
    return Object.freeze({
        archives: Object.freeze(normalizedArchives),
        icons: Object.freeze({
            ship: iconShip,
            ...(iconInclude === undefined ? {} : { include: Object.freeze([...iconInclude]) }),
        }),
        gameIcons: Object.freeze({
            ship,
            ...(include === undefined ? {} : { include: Object.freeze([...include]) }),
        }),
        packages: Object.freeze(normalizedPackages),
        masterRoots: Object.freeze(groups.masterRoots),
        componentRoots: Object.freeze(groups.componentRoots),
    });
}

/**
 * @param {unknown} value - The authored `stats:` block.
 * @param {{systemId: string, systemVersion: string}} derived - The package-wide
 *   system and the version it stamps against, both derived by the caller.
 * @returns {Readonly<StatsSpec>}
 */
function normalizeStats(value, derived) {
    if (!isPlainObject(value)) fail("stats", "must be an object", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);

    // **`systemId` and `systemVersion` are derived, and authoring a derived
    // value is an error rather than an override.** `systems:` is the
    // single source: it says which systems this package stamps against, and
    // `requiresSystem` — or a lone declared system — says which one the
    // package-wide block takes. A system package answers for itself.
    //
    // Refused rather than ignored, because the two would silently disagree.
    // That is exactly how `stats.systemVersion` came to sit at `0.6.0` for four
    // releases: a transcribed copy is free to drift from what it copied, and
    // nothing reads a stamped `_stats` until something migrates on it.
    for (const key of ["systemId", "systemVersion"]) {
        if (input[key] === undefined) continue;
        fail(
            `stats.${key}`,
            `is derived and may not be authored. ` +
                (key === "systemId" ?
                    `A system package is its own system; a module takes it ` +
                    `from \`requiresSystem\`, or from \`systems:\` when it ` +
                    `declares exactly one. `
                :   `It is the \`compatibility.verified\` of the system in ` +
                    `\`systems:\`, or a system package's own \`package.json\` ` +
                    `version. `) +
                `Remove the key`,
            "config.stats-derived",
        );
    }
    rejectUnknownKeys(input, STATS_KEYS, "stats.");

    return Object.freeze({
        // Per pack where the packs differ — see `statsForPack` — and this is
        // the package-wide answer for everything that has no pack in hand.
        systemId: derived.systemId,
        systemVersion: derived.systemVersion,
        lastModifiedBy: requireNonEmptyString(input.lastModifiedBy, "stats.lastModifiedBy"),
    });
}

/**
 * Freeze a value and everything reachable from it.
 *
 * The reserved section is handed back frozen like every other part of the
 * configuration, so package-build reads the same immutable object the rest of
 * the toolchain does — but its *shape* is package-build's business, so this
 * walks whatever is there rather than checking it against a key list.
 *
 * @param {unknown} value - Any value.
 * @returns {unknown} The same value, deeply frozen.
 */
function deepFreeze(value) {
    if (value === null || typeof value !== "object") return value;
    for (const inner of Object.values(value)) deepFreeze(inner);
    return Object.freeze(value);
}

/**
 * Validate one generated page's framing.
 *
 * @param {unknown} value - The page spec, or `undefined`.
 * @param {string} where - Dotted path, for the error.
 * @returns {Readonly<DocPageSpec>} It, frozen; `{}` when absent.
 */
function normalizeDocPage(value, where) {
    if (value === undefined) return Object.freeze({});
    if (!isPlainObject(value)) fail(where, "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, DOC_PAGE_KEYS, `${where}.`);

    const out = {};
    for (const key of ["title", "out"]) {
        if (input[key] !== undefined) {
            out[key] = requireNonEmptyString(input[key], `${where}.${key}`);
        }
    }
    if (input.preamble !== undefined) {
        if (!Array.isArray(input.preamble)) {
            fail(
                `${where}.preamble`,
                "must be a list of lines — a blank entry is a blank line, " +
                    "which is how paragraphs are separated in markdown",
                "config.docs-preamble",
            );
        }
        // A blank line is meaningful here, so this checks the type without
        // requiring content.
        out.preamble = Object.freeze(
            input.preamble.map((line, index) => {
                if (typeof line !== "string") {
                    fail(`${where}.preamble[${index}]`, "must be a string", "config.string");
                }
                return line;
            }),
        );
    }
    if (input.frontmatter !== undefined) {
        if (!isPlainObject(input.frontmatter)) {
            fail(`${where}.frontmatter`, "must be a mapping", "config.mapping");
        }
        out.frontmatter = deepFreeze({ .../** @type {object} */ (input.frontmatter) });
    }
    return Object.freeze(out);
}

/**
 * Validate the `docs` section.
 *
 * @param {unknown} value - The section, or `undefined`.
 * @returns {Readonly<DocsSpec>} It, frozen; `{}` when absent.
 */
function normalizeDocs(value) {
    if (value === undefined) return Object.freeze({});
    if (!isPlainObject(value)) fail("docs", "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, DOCS_KEYS, "docs.");
    return Object.freeze({
        itemFields: normalizeDocPage(input.itemFields, "docs.itemFields"),
    });
}

/**
 * The asset host the website resolves a pathname against.
 *
 * The one address in this configuration that is not this repository's own. A
 * note names a file by the package that owns it and the path inside that
 * package's `assets/`, and the website serves every package's files from one
 * host — so the host is the missing half of a web address, and it is written
 * here because a build has no way to find it out.
 *
 * **Absolute, and with no trailing slash.** The forms are joined with a single
 * `/`, so a trailing one would double it; it is trimmed rather than refused,
 * because a doubled slash is the sort of thing a reader's eye slides past. A
 * relative value is refused outright: it would resolve against each page's own
 * URL, which is the failure the key exists to remove.
 *
 * @param {unknown} value - The configured value, or `undefined`.
 * @returns {string} The host, without its trailing slash; `""` when unset.
 */
function normalizeSiteAssets(value) {
    if (value === undefined) return "";
    const assets = requireNonEmptyString(value, "site.assets");
    if (!/^https?:\/\/[^/]+/.test(assets)) {
        fail(
            "site.assets",
            "must be an absolute `http://` or `https://` address — it is the host " +
                "every package's imagery is served from, and a relative value " +
                "resolves against whichever page happens to carry the image",
            "config.site-assets-url",
        );
    }
    return assets.replace(/\/+$/, "");
}

/**
 * The site's `<meta name="description">`, plain text.
 *
 * Foundry's package browser wants a pitch — HTML, any length,
 * `packageBuild.manifest.descriptionHtml` — and a `<meta>` tag wants one
 * plain sentence. The two audiences are different enough that one string
 * cannot serve both, so this is the site's own, checked for markup rather
 * than trusted to carry none: a value with a `<` in it is refused, naming
 * `descriptionHtml` as where markup belongs.
 *
 * @param {unknown} value - The configured value, or `undefined`.
 * @returns {string} The description; `""` when unset.
 */
function normalizeSiteDescription(value) {
    if (value === undefined) return "";
    const description = requireNonEmptyString(value, "site.description");
    if (description.includes("<")) {
        fail(
            "site.description",
            "contains `<` — this is plain text for the site's " +
                '`<meta name="description">`; markup belongs in ' +
                "`packageBuild.manifest.descriptionHtml`",
            "config.site-description-markup",
        );
    }
    return description;
}

/**
 * The `site.notfound` block — the wording of the "page not found" page.
 *
 * The theme renders the page for every site; what a repository supplies is
 * the tagline, the noun the body prose calls the site, and the routes back.
 * `tagline` and `sitenoun` are required once the block is present: a block
 * declaring only links would render the theme's generic wording above a list
 * of this site's routes, which reads as two sites.
 *
 * @param {unknown} value - The block, or `undefined`.
 * @returns {Readonly<object>|null} It, frozen; `null` when absent.
 */
function normalizeSiteNotfound(value) {
    if (value === undefined) return null;
    if (!isPlainObject(value)) fail("site.notfound", "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, SITE_NOTFOUND_KEYS, "site.notfound.");
    const out = {
        tagline: requireNonEmptyString(input.tagline, "site.notfound.tagline"),
        sitenoun: requireNonEmptyString(input.sitenoun, "site.notfound.sitenoun"),
    };
    if (input.heroimage !== undefined) {
        out.heroimage = requireNonEmptyString(input.heroimage, "site.notfound.heroimage");
    }
    if (input.links !== undefined) {
        if (!Array.isArray(input.links))
            fail("site.notfound.links", "must be a list", "config.list");
        out.links = Object.freeze(
            input.links.map((link, i) => {
                const where = `site.notfound.links[${i}]`;
                if (!isPlainObject(link)) fail(where, "must be a mapping", "config.mapping");
                const entry = /** @type {Record<string, unknown>} */ (link);
                rejectUnknownKeys(entry, SITE_NOTFOUND_LINK_KEYS, `${where}.`);
                return Object.freeze({
                    title: requireNonEmptyString(entry.title, `${where}.title`),
                    url: requireNonEmptyString(entry.url, `${where}.url`),
                    text: requireNonEmptyString(entry.text, `${where}.text`),
                });
            }),
        );
    }
    return Object.freeze(out);
}

/**
 * The top-level paths a site writes itself, which no section may claim: the
 * tag pages, the theme's stylesheets, scripts, fonts and images, and the
 * search index.
 *
 * @type {readonly string[]}
 */
const SITE_WRITTEN_SEGMENTS = Object.freeze(["tags", "css", "js", "fonts", "img", "pagefind"]);

/**
 * A note's address as a section names its page: `<type>-<shortcode>`, the
 * form a page is published at.
 */
const PAGE_ADDRESS = /^[a-z][a-z0-9]*-[a-z0-9]+$/;

/**
 * Where a site is served, as `site.base` states it: a path that begins and
 * ends with `/`. `/` is the root of the origin.
 *
 * @param {unknown} value - The configured value, or `undefined`.
 * @returns {string} The path; `""` when unset, which is `/<contentPackage>/`.
 */
function normalizeSiteBase(value) {
    if (value === undefined) return "";
    const base = requireNonEmptyString(value, "site.base");
    if (!base.startsWith("/") || !base.endsWith("/")) {
        fail(
            "site.base",
            `is \`${base}\`; it is the path the site is served at, which begins and ends with \`/\` ` +
                "— `/` for the root of the origin",
            "config.site-base",
        );
    }
    return base;
}

/**
 * One address segment naming a section, as `site.sections` keys it and
 * `site.feed` names it.
 *
 * @param {string} name - The section's name.
 * @param {string} field - Dotted path, for the error.
 * @returns {string} The name.
 */
function sectionName(name, field) {
    if (!isAddressSegment(name)) {
        fail(
            field,
            `names the section \`${name}\`, which is published at \`/${name}/\` and so is one ` +
                "address segment: lowercase letters and digits",
            "config.site-section-name",
        );
    }
    if (SITE_WRITTEN_SEGMENTS.includes(name)) {
        fail(
            field,
            `names the section \`${name}\`, a path the site writes itself ` +
                `(${SITE_WRITTEN_SEGMENTS.join(", ")})`,
            "config.site-section-reserved",
        );
    }
    return name;
}

/**
 * The `site.sections` mapping: each section's name, and the address of the
 * note that is its page.
 *
 * @param {unknown} value - The block, or `undefined`.
 * @returns {Readonly<Record<string, string>>} It, frozen; `{}` when absent.
 */
function normalizeSiteSections(value) {
    if (value === undefined) return Object.freeze({});
    if (!isPlainObject(value)) {
        fail(
            "site.sections",
            "must be a mapping of a section's name to the address of the note that is its page",
            "config.site-sections-mapping",
        );
    }
    /** @type {Record<string, string>} */
    const out = {};
    /** @type {Map<string, string>} */
    const claimed = new Map();
    for (const [name, page] of Object.entries(/** @type {object} */ (value))) {
        const field = `site.sections.${name}`;
        sectionName(name, field);
        if (typeof page !== "string" || !PAGE_ADDRESS.test(page)) {
            fail(
                field,
                `is \`${String(page)}\`; it is the address of the note that is the section's ` +
                    "page, written `<type>-<shortcode>`, such as `doc-blog`",
                "config.site-section-page",
            );
        }
        if (page.startsWith("homepage-")) {
            fail(
                field,
                `is \`${page}\`, and the homepage is the site's front page, not a section's`,
                "config.site-section-homepage",
            );
        }
        if (claimed.has(page)) {
            fail(
                field,
                `is \`${page}\`, which is already the page of \`${claimed.get(page)}\``,
                "config.site-section-page-claimed",
            );
        }
        claimed.set(page, name);
        out[name] = page;
    }
    return Object.freeze(out);
}

/**
 * A list of package sites, by `contentPackage`, as `site.sitemaps` and
 * `site.mergeIndexes` name them.
 *
 * @param {unknown} value - The list, or `undefined`.
 * @param {string} field - Dotted path, for the error.
 * @param {string} contentPackage - This site's own package, which no entry names.
 * @returns {readonly string[]} The names, frozen; `[]` when absent.
 */
function packageSiteList(value, field, contentPackage) {
    if (value === undefined) return Object.freeze([]);
    if (!Array.isArray(value)) {
        fail(
            field,
            "must be a list of package sites, each named by its `contentPackage`",
            "config.site-packages-list",
        );
    }
    const seen = new Set();
    return Object.freeze(
        value.map((entry, i) => {
            const where = `${field}[${i}]`;
            if (!isAddressSegment(entry)) {
                fail(
                    where,
                    `is \`${String(entry)}\`, which is not a package site: name one by its ` +
                        "`contentPackage`, lowercase letters and digits",
                    "config.site-package-entry",
                );
            }
            if (entry === contentPackage) {
                fail(where, `is \`${entry}\`, this site's own package`, "config.site-package-self");
            }
            if (seen.has(entry))
                fail(where, `names \`${entry}\` more than once`, "config.site-package-duplicate");
            seen.add(entry);
            return /** @type {string} */ (entry);
        }),
    );
}

/**
 * @param {readonly string[]} sitemaps - The configured package sitemaps.
 * @param {string} base - The site path.
 * @param {string} contentPackage - The package id.
 * @returns {void}
 */
function checkSiteSitemaps(sitemaps, base, contentPackage) {
    if (sitemaps.length && base !== "/") {
        fail(
            "site.sitemaps",
            "names the package sites a sitemap index lists, and a sitemap index and " +
                "`robots.txt` belong at the root of an origin; this site is served at " +
                `\`${base || `/${contentPackage}/`}\`, so declare \`site.base: /\` or drop the key`,
            "config.site-sitemaps-root",
        );
    }
}

/**
 * The `site` section — how this repository frames the website it publishes.
 *
 * Everything here is *framing*: which named pass bundle supplies the
 * repository's own body rewrites, and the residue of the site that is
 * genuinely this repository's own. How a page gets its
 * **address** is deliberately not here — that is `publish.address`,
 * shared with the link manifest so the two cannot disagree about where a
 * page is.
 *
 * Two switches sit here, both on by default. `search` is whether
 * `package-build site-root` writes a search index beside the rendered pages.
 * `maps` is whether `package-build site build` draws the map from each place that
 * states a border or a route and writes it into that place's page — a site
 * carries both unless it says otherwise.
 *
 * **A site is its homepage, its pages and the listings it asks for.** A page
 * of documentation is a note — `type: doc`, addressed by its shortcode,
 * compiling into no document where it says `pack: none` — so there is no
 * second mechanism for mounting a directory of markdown. `sections` publishes
 * a note at `/<section>/` as that section's page; `feed` names the section a
 * site's posts are listed and fed in; `tags` writes a page for each tag.
 * `base` is where the site is served, and a site at the root of its origin
 * (`/`) may name the package sites beside it: `sitemaps` for its sitemap
 * index and `robots.txt`, `mergeIndexes` for the search indexes its own
 * search reads.
 *
 * @param {unknown} value - The `site` block, or `undefined`.
 * @param {string} contentPackage - This repository's package.
 * @returns {Readonly<object>} It, frozen, with every default filled.
 */
function normalizeSite(value, contentPackage) {
    const empty = Object.freeze({
        base: "",
        title: "",
        assets: "",
        description: "",
        packages: Object.freeze([]),
        pass: "",
        passOptions: Object.freeze({}),
        notfound: null,
        search: true,
        maps: true,
        sections: Object.freeze({}),
        feed: "",
        tags: false,
        sitemaps: Object.freeze([]),
        mergeIndexes: Object.freeze([]),
        inputs: "",
        texinfo: "texinfo",
    });
    if (value === undefined) return empty;
    if (!isPlainObject(value)) fail("site", "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, SITE_KEYS, "site.");

    let packages = [];
    if (input.packages !== undefined) {
        if (!Array.isArray(input.packages)) {
            fail("site.packages", "must be a list", "config.list");
        }
        packages = input.packages.map((p, i) => requireNonEmptyString(p, `site.packages[${i}]`));
    }

    const base = normalizeSiteBase(input.base);
    const search = optionalBoolean(input.search, "site.search", true);
    const sitemaps = packageSiteList(input.sitemaps, "site.sitemaps", contentPackage);
    checkSiteSitemaps(sitemaps, base, contentPackage);
    const mergeIndexes = packageSiteList(input.mergeIndexes, "site.mergeIndexes", contentPackage);
    if (mergeIndexes.length && !search) {
        fail(
            "site.mergeIndexes",
            "names the search indexes this site's search reads beside its own, and " +
                "`site.search` is `false`, so there is no search to read them",
            "config.site-merge-indexes-search",
        );
    }

    const inputs =
        input.inputs === undefined ? "" : requireNonEmptyString(input.inputs, "site.inputs");
    if (inputs && !inputs.split("/").every((segment) => /^[a-z0-9][a-z0-9._-]*$/i.test(segment))) {
        fail(
            "site.inputs",
            "must be a plain relative module path without dot segments",
            "config.site-inputs-path",
        );
    }

    const texinfo =
        input.texinfo === undefined ?
            "texinfo"
        :   requireNonEmptyString(input.texinfo, "site.texinfo");
    if (!texinfo.split("/").every((segment) => /^[a-z0-9][a-z0-9._-]*$/i.test(segment))) {
        fail(
            "site.texinfo",
            "must be a plain relative folder path without dot segments",
            "config.site-texinfo-path",
        );
    }

    return Object.freeze({
        base,
        title: input.title === undefined ? "" : requireNonEmptyString(input.title, "site.title"),
        assets: normalizeSiteAssets(input.assets),
        description: normalizeSiteDescription(input.description),
        packages: Object.freeze(packages),
        pass: input.pass === undefined ? "" : requireNonEmptyString(input.pass, "site.pass"),
        passOptions:
            input.passOptions === undefined ?
                Object.freeze({})
            :   Object.freeze({ ...input.passOptions }),
        notfound: normalizeSiteNotfound(input.notfound),
        search,
        maps: optionalBoolean(input.maps, "site.maps", true),
        sections: normalizeSiteSections(input.sections),
        feed:
            input.feed === undefined ?
                ""
            :   sectionName(requireNonEmptyString(input.feed, "site.feed"), "site.feed"),
        tags: optionalBoolean(input.tags, "site.tags", false),
        sitemaps,
        mergeIndexes,
        inputs,
        texinfo,
    });
}

/**
 * One declared book, resolved.
 *
 * @typedef {object} ResolvedPdfBook
 * @property {string} id          Its name on the command line, `--book <id>`.
 * @property {string} title
 * @property {string} abbreviation  Names the book in another book's
 *                                references; `""` when none is declared.
 * @property {string} subtitle    `""` when none is declared.
 * @property {string} coverImage  Absolute; `""` when none is declared.
 *                                Whether the file exists is checked when the
 *                                book is built, not here.
 * @property {readonly string[]} front  Absolute paths of the front matter.
 * @property {string} out         The file stem; the version is appended.
 * @property {readonly object[]|null} contents  The tree written inline, or
 *                                `null` when `document` names a file.
 * @property {string} document    Absolute path of the tree's file, or `""`
 *                                when the tree is written inline.
 * @property {boolean} gmCompanion Whether to publish a GM companion.
 */

/**
 * The `pdf` section — the books the content tree is published as.
 *
 * A third surface beside the packs and the website, and the one that is a
 * **selection** rather than a rendering of everything: each book's tree says
 * which notes the volume carries and in what order, because a book is an
 * editorial act where a site is an index. A tree is written inline as
 * `contents:` or kept in the file `document:` names, and is parsed by
 * {@link module:engine/pdf-toc.parseDocumentTree} when the book is built;
 * nothing about its shape is validated here.
 *
 * `books` is the one required key. The rest of the block — faces, icon fonts,
 * the compiler, the output directory, what no book prints, how an unprinted
 * note is reported, and the copyright and licence statements — is shared by
 * every book. Each book's `out` is a file stem (default
 * `<contentPackage>-<id>`), and two books resolving to one stem is refused,
 * since the second would overwrite the first.
 *
 * Paths resolve against `rootDir` here; whether `coverImage`, `document` and
 * each `front` file exist is checked when a book is built, so a command that
 * builds no book never fails for a missing cover.
 *
 * **Nothing here is an address or a brand.** The titles, the front matter and
 * the faces are every one of them the publishing repository's to choose, which
 * is the whole reason they are configuration: the engine that sets the book
 * must be able to set somebody else's book.
 *
 * A PDF is built when the authored tree contains content pages and the `pdf`
 * block is present. See {@link publishesContentPages}.
 *
 * @param {unknown} value - The `pdf` block, or `undefined`.
 * @param {string} rootDir - The repository root configured paths resolve against.
 * @param {string} contentPackage - The package name a default stem starts with.
 * @returns {Readonly<object>|null} It, frozen; `null` when the block is absent.
 */
function normalizePdf(value, rootDir, contentPackage) {
    if (value === undefined) return null;
    if (!isPlainObject(value)) fail("pdf", "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, PDF_KEYS, "pdf.");

    const books = normalizePdfBooks(input.books, rootDir, contentPackage);

    let fonts = EMPTY_PDF_FONTS;
    if (input.fonts !== undefined) {
        if (!isPlainObject(input.fonts)) fail("pdf.fonts", "must be a mapping", "config.mapping");
        const declared = /** @type {Record<string, unknown>} */ (input.fonts);
        rejectUnknownKeys(declared, PDF_FONT_KEYS, "pdf.fonts.");
        fonts = Object.freeze({
            // Family *names*, not files: the renderer asks the font stack for a
            // family, and `path` is where it may look beyond the system's own.
            serif:
                declared.serif === undefined ?
                    ""
                :   requireNonEmptyString(declared.serif, "pdf.fonts.serif"),
            sans:
                declared.sans === undefined ?
                    ""
                :   requireNonEmptyString(declared.sans, "pdf.fonts.sans"),
            mono:
                declared.mono === undefined ?
                    ""
                :   requireNonEmptyString(declared.mono, "pdf.fonts.mono"),
            path:
                declared.path === undefined ?
                    ""
                :   path.resolve(rootDir, requireNonEmptyString(declared.path, "pdf.fonts.path")),
        });
    }

    // Family name to the font file carrying its glyphs, for `:icon …:`. A file
    // rather than a codepoint, because the font's own tables are the only
    // trustworthy source of which glyph a name resolves to — see
    // {@link module:engine/content-icons}, which states the style and the name
    // and deliberately holds no codepoints.
    const iconFonts = {};
    if (input.iconFonts !== undefined) {
        if (!isPlainObject(input.iconFonts)) {
            fail(
                "pdf.iconFonts",
                "must be a mapping of icon family to font file",
                "config.pdf-icon-fonts",
            );
        }
        for (const [family, file] of Object.entries(input.iconFonts)) {
            iconFonts[family] = path.resolve(
                rootDir,
                requireNonEmptyString(file, `pdf.iconFonts.${family}`),
            );
        }
    }

    const coverage = input.coverage === undefined ? "warning" : input.coverage;
    if (typeof coverage !== "string" || !PDF_COVERAGE.includes(coverage)) {
        fail("pdf.coverage", `must be one of: ${PDF_COVERAGE.join(", ")}`, "config.pdf-coverage");
    }
    const copyright =
        input.copyright === undefined ?
            ""
        :   requireNonEmptyString(input.copyright, "pdf.copyright");
    if (/[\r\n]/.test(copyright.trim())) {
        fail(
            "pdf.copyright",
            "must be one line — the licence statement is the one that runs on",
            "config.pdf-copyright-line",
        );
    }

    /** @type {string[]} */
    const indexHeads = [];
    if (input.indexHeads !== undefined) {
        if (!Array.isArray(input.indexHeads))
            fail("pdf.indexHeads", "must be a list of strings", "config.pdf-index-heads");
        input.indexHeads.forEach((head, i) => {
            const field = `pdf.indexHeads[${i}]`;
            if (typeof head !== "string" || !head.trim())
                fail(field, "must be a non-empty string", "config.nonempty-string");
            indexHeads.push(head);
        });
    }

    return Object.freeze({
        books,
        out: input.out === undefined ? "" : requireNonEmptyString(input.out, "pdf.out"),
        fonts,
        iconFonts: Object.freeze(iconFonts),
        // Where the Typst binary is, when it is not simply `typst` on PATH.
        // Named rather than bundled: a native compiler would put a
        // platform-specific binary in the dependency tree of three repositories
        // that mostly do not build books.
        binary: input.binary === undefined ? "" : requireNonEmptyString(input.binary, "pdf.binary"),
        // A `WHERE` clause over `notes` naming what belongs in no book.
        unprinted:
            input.unprinted === undefined ?
                ""
            :   requireNonEmptyString(input.unprinted, "pdf.unprinted"),
        coverage,
        // Whether an index names a note another book prints, as
        // `Name: Book title, p. N`.
        indexSeeAlso: optionalBoolean(input.indexSeeAlso, "pdf.indexSeeAlso", false),
        // Leading words an index inverts: `Kingdom of ` files `Kingdom of
        // Targud` again as `Targud, Kingdom of`.
        indexHeads: Object.freeze(indexHeads),
        copyright: copyright.trim(),
        license:
            input.license === undefined ?
                ""
            :   requireNonEmptyString(input.license, "pdf.license").trim(),
    });
}

/**
 * The `pdf.books` list, each entry resolved.
 *
 * @param {unknown} value - The declared `books`.
 * @param {string} rootDir - What a path resolves against.
 * @param {string} contentPackage - The head of a default file stem.
 * @returns {readonly Readonly<ResolvedPdfBook>[]} The books, frozen.
 */
function normalizePdfBooks(value, rootDir, contentPackage) {
    if (value === undefined) {
        fail(
            "pdf.books",
            "is required — list the books this package publishes, one entry each",
            "config.pdf-books-required",
        );
    }
    if (!Array.isArray(value) || value.length === 0) {
        fail("pdf.books", "must be a non-empty list of books", "config.pdf-books-list");
    }
    const ids = new Set();
    /** @type {Map<string, number>} Stem → the book that took it. */
    const stems = new Map();
    /** @type {Map<string, string>} Abbreviation → the id of the book that took it. */
    const abbreviations = new Map();
    const books = value.map((entry, i) => {
        const where = `pdf.books[${i}]`;
        if (!isPlainObject(entry)) fail(where, "must be a mapping", "config.mapping");
        const book = /** @type {Record<string, unknown>} */ (entry);
        rejectUnknownKeys(book, PDF_BOOK_KEYS, `${where}.`);

        const id = requireNonEmptyString(book.id, `${where}.id`);
        if (!PDF_BOOK_ID.test(id)) {
            fail(
                `${where}.id`,
                `is \`${id}\`, which is not lowercase letters, digits and hyphens ` +
                    `starting with a letter or digit (${PDF_BOOK_ID.source}) — it is ` +
                    "written as `--book <id>` and ends the book's default file name",
                "config.pdf-book-id",
            );
        }
        if (ids.has(id))
            fail(
                `${where}.id`,
                `is \`${id}\`, which names a book more than once`,
                "config.pdf-book-id-duplicate",
            );
        ids.add(id);
        const title = requireNonEmptyString(book.title, `${where}.title`);
        let abbreviation = "";
        if (book.abbreviation !== undefined) {
            abbreviation = requireNonEmptyString(book.abbreviation, `${where}.abbreviation`);
            const holder = abbreviations.get(abbreviation);
            if (holder !== undefined) {
                fail(
                    `${where}.abbreviation`,
                    `is \`${abbreviation}\`, which books \`${holder}\` and \`${id}\` both ` +
                        "declare — a reader could not tell which book to open",
                    "config.pdf-book-abbreviation",
                );
            }
            abbreviations.set(abbreviation, id);
        }

        // One tree, from exactly one place: two would leave the reader to
        // guess which is printed, and none prints nothing.
        if ((book.contents === undefined) === (book.document === undefined)) {
            fail(
                where,
                "must declare exactly one of `contents` and `document` — the tree " +
                    "written inline, or the file holding it",
                "config.pdf-book-source",
            );
        }
        let contents = null;
        if (book.contents !== undefined) {
            if (!Array.isArray(book.contents)) {
                fail(`${where}.contents`, "must be a list of sections", "config.pdf-book-contents");
            }
            contents = Object.freeze(structuredClone(book.contents));
        }

        const front = [];
        if (book.front !== undefined) {
            if (!Array.isArray(book.front)) {
                fail(`${where}.front`, "must be a list of markdown files", "config.pdf-book-front");
            }
            book.front.forEach((file, j) => {
                front.push(
                    path.resolve(rootDir, requireNonEmptyString(file, `${where}.front[${j}]`)),
                );
            });
        }

        let out = `${contentPackage}-${id}`;
        let stemAt = `${where}.id`;
        if (book.out !== undefined) {
            out = requireNonEmptyString(book.out, `${where}.out`);
            stemAt = `${where}.out`;
            if (!PDF_BOOK_STEM.test(out)) {
                fail(
                    `${where}.out`,
                    `is \`${out}\`, which is not a file stem — letters, digits, ` +
                        "`.`, `_` and `-`, with no directory; the directory is `pdf.out`",
                    "config.pdf-book-stem",
                );
            }
        }
        const taken = stems.get(out);
        if (taken !== undefined) {
            fail(
                stemAt,
                `gives the file stem \`${out}\`, which \`pdf.books[${taken}]\` already ` +
                    "uses — the second book would overwrite the first",
                "config.pdf-book-stem-duplicate",
            );
        }
        stems.set(out, i);

        return Object.freeze({
            id,
            title,
            abbreviation,
            gmCompanion: optionalBoolean(book.gmCompanion, `${where}.gmCompanion`, false),
            subtitle:
                book.subtitle === undefined ?
                    ""
                :   requireNonEmptyString(book.subtitle, `${where}.subtitle`),
            coverImage:
                book.coverImage === undefined ?
                    ""
                :   path.resolve(
                        rootDir,
                        requireNonEmptyString(book.coverImage, `${where}.coverImage`),
                    ),
            front: Object.freeze(front),
            out,
            contents,
            document:
                book.document === undefined ?
                    ""
                :   path.resolve(
                        rootDir,
                        requireNonEmptyString(book.document, `${where}.document`),
                    ),
        });
    });
    for (const [i, book] of books.entries()) {
        if (!book.gmCompanion) continue;
        const collision = books.findIndex(
            (other) => other.out.toLowerCase() === `${book.out}_gm`.toLowerCase(),
        );
        if (collision !== -1) {
            fail(
                `pdf.books[${i}].gmCompanion`,
                `gives the companion file stem \`${book.out}_gm\`, which \`pdf.books[${collision}]\` uses`,
                "config.pdf-book-companion-stem",
            );
        }
    }
    return Object.freeze(books);
}

/**
 * A dotted version string as the three-element tuple Foundry compares.
 *
 * A missing component reads as `0`, so `"14"` compares as `14.0.0` — the
 * common way an author writes a major-only floor or pin. A non-numeric
 * component reads as `0` too, rather than throwing: this runs on values
 * {@link requireNonEmptyString} has already accepted as non-empty strings,
 * and a version with a qualifier (`"14.359.0-beta"`) is not this function's
 * place to refuse.
 *
 * @param {string} version - A dotted version string.
 * @returns {readonly [number, number, number]} Major, minor, patch.
 */
function versionTriple(version) {
    const parts = version.split(".");
    return [0, 1, 2].map((index) => {
        const n = Number.parseInt(parts[index] ?? "0", 10);
        return Number.isNaN(n) ? 0 : n;
    });
}

/**
 * Whether `verified` names a build below `minimum`, compared as version
 * triples.
 *
 * @param {string} minimum - The declared floor.
 * @param {string} verified - The declared verified build.
 * @returns {boolean} `true` when `verified` sorts below `minimum`.
 */
function verifiedBelowMinimum(minimum, verified) {
    const a = versionTriple(verified);
    const b = versionTriple(minimum);
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] < b[i];
    }
    return false;
}

/**
 * Validate a Foundry version range.
 *
 * `minimum` is required of the package's own range, because it is stamped into
 * every compiled document and a guessed floor is invisible until something
 * migrates on it. Inside a *relationship* neither field is required: what is
 * load-bearing there is `verified`, and a relationship may reasonably name a
 * package without pinning a floor at all.
 *
 * **The two keys are a range, not two independent facts.** Foundry reads
 * `verified` as the build inside `minimum`'s floor that was actually tested,
 * so a `verified` below `minimum` names a build the package already refuses
 * to install on. Caught only when both are present — a relationship naming
 * `verified` alone has nothing to compare it against.
 *
 * @param {unknown} value - The declared range, or `undefined`.
 * @param {string} where - Dotted path, for the error.
 * @param {boolean} [requireMinimum] - Whether `minimum` must be present.
 * @returns {Readonly<CompatibilitySpec>|null} It, frozen; `null` when absent.
 */
function normalizeCompatibility(value, where, requireMinimum = true) {
    if (value === undefined) return null;
    if (!isPlainObject(value)) fail(where, "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, COMPATIBILITY_KEYS, `${where}.`);
    const out = {};
    if (requireMinimum || input.minimum !== undefined) {
        out.minimum = requireNonEmptyString(input.minimum, `${where}.minimum`);
    }
    if (input.verified !== undefined) {
        out.verified = requireNonEmptyString(input.verified, `${where}.verified`);
    }
    if (
        out.minimum !== undefined &&
        out.verified !== undefined &&
        verifiedBelowMinimum(out.minimum, out.verified)
    ) {
        fail(
            `${where}.verified`,
            `declares \`${out.verified}\`, below \`${where}.minimum\`'s \`${out.minimum}\` — ` +
                "Foundry reads the two as one range, so a build below the floor is " +
                "never the one verified against it",
            "config.compatibility-order",
        );
    }
    return Object.freeze(out);
}

/**
 * The **package-wide** system, or `null` where the configuration names none.
 *
 * A *system* package is its own system, which is true by construction and needs
 * no declaration. A *module* takes the one it requires, or the one system it
 * declares when there is exactly one; with several and no gate there is no
 * package-wide answer, and each pack carries its own.
 *
 * A lone `relationships.systems` entry is a declaration of the system as much as
 * a gate, so it still answers. That matters because the relationship carries
 * `itemCatalog` too — a separate concern the `systems:` split does not replace —
 * so a repository using it would otherwise have to restate its compatibility
 * under `systems:` purely to keep stamping, which is the duplication that split
 * exists to remove. Several entries have no single answer and get none.
 *
 * **Written once and read twice**, which is why it is a function rather than the
 * expression: the value stamped into `stats.systemId` and the
 * value a pack's `system:` is validated against are the same fact, and two
 * spellings of it would be free to disagree about exactly the case that has no
 * answer.
 *
 * @param {object} parts - The resolved pieces of the configuration.
 * @param {string} parts.packageKind - One of {@link PACKAGE_KINDS}.
 * @param {unknown} parts.foundryPackage - The package id.
 * @param {string|null} parts.requiresSystem - The declared gate, if any.
 * @param {Readonly<Record<string, object>>} parts.systems - The `systems:` block.
 * @param {readonly {id?: string}[]} parts.relationshipSystems - System
 *   relationships.
 * @returns {string|null} The system id, or `null` where there is no single one.
 */
function packageWideSystemId({
    packageKind,
    foundryPackage,
    requiresSystem,
    systems,
    relationshipSystems,
}) {
    if (packageKind === "systems") return /** @type {string} */ (foundryPackage);
    if (requiresSystem) return requiresSystem;
    const declared = Object.keys(systems);
    if (declared.length === 1) return declared[0];
    if (relationshipSystems.length === 1) return relationshipSystems[0]?.id ?? null;
    return null;
}

/**
 * The systems this package can stamp content against — declaration only.
 *
 * **Declaring is not requiring, and that separation is the whole point.** The
 * only other place to state a system version is `relationships.systems`, and
 * that list is a *restriction*: Foundry's `supportsSystem` drops a module from
 * any world whose system it does not name. So a module shipping content for two
 * systems — `harn-ensemble` ships an HM3 pack, a SoHL pack and a system-neutral
 * journals pack — had to choose between naming its systems and remaining
 * loadable, and choosing the second meant stamping no system version at all on
 * content that certainly has one.
 *
 * Naming a system here restricts nothing. {@link normalizeRequiresSystem} is
 * what restricts, and it is separate and optional.
 *
 * Each entry carries the same `compatibility` shape a relationship does, and
 * `verified` is what a pack stamps: `_stats.systemVersion` records what the
 * content was *built against*, not the floor it tolerates.
 *
 * @param {unknown} value - The declared `systems:` mapping.
 * @returns {Readonly<Record<string, Readonly<object>>>} Frozen; `{}` when absent.
 */
function normalizeSystems(value) {
    if (value === undefined || value === null) return Object.freeze({});
    if (!isPlainObject(value))
        fail("systems", "must be a mapping of id to spec", "config.systems-mapping");
    const input = /** @type {Record<string, unknown>} */ (value);

    const out = {};
    for (const [id, entry] of Object.entries(input)) {
        const at = `systems.${id}`;
        if (!id) fail("systems", "declares an empty system id", "config.system-id-empty");
        if (!isPlainObject(entry)) fail(at, "must be a mapping", "config.mapping");
        const spec = /** @type {Record<string, unknown>} */ (entry);
        rejectUnknownKeys(spec, SYSTEM_KEYS, `${at}.`);

        const compatibility = spec.compatibility;
        if (!isPlainObject(compatibility)) {
            fail(`${at}.compatibility`, "must be a mapping", "config.mapping");
        }
        const compat = /** @type {Record<string, unknown>} */ (compatibility);
        rejectUnknownKeys(compat, COMPATIBILITY_KEYS, `${at}.compatibility.`);
        // `verified` is required because it is the value a pack stamps. A
        // declaration that cannot answer "which version was this built
        // against" is the gap this block exists to close.
        const verified = requireNonEmptyString(compat.verified, `${at}.compatibility.verified`);
        const minimum =
            compat.minimum === undefined || compat.minimum === null ?
                null
            :   requireNonEmptyString(compat.minimum, `${at}.compatibility.minimum`);
        // Caught here too: the shape is the one {@link normalizeCompatibility}
        // validates, and the same contradiction is possible wherever it
        // appears.
        if (minimum !== null && verifiedBelowMinimum(minimum, verified)) {
            fail(
                `${at}.compatibility.verified`,
                `declares \`${verified}\`, below \`${at}.compatibility.minimum\`'s ` +
                    `\`${minimum}\` — Foundry reads the two as one range, so a build ` +
                    "below the floor is never the one verified against it",
                "config.compatibility-order",
            );
        }

        out[id] = Object.freeze({
            manifest:
                spec.manifest === undefined || spec.manifest === null ?
                    null
                :   requireNonEmptyString(spec.manifest, `${at}.manifest`),
            compatibility: Object.freeze({
                minimum,
                verified,
            }),
        });
    }
    return Object.freeze(out);
}

/**
 * The one system this package refuses to load without, or `null`.
 *
 * The gate half of the split. Naming a system here emits
 * `relationships.systems` for it, which is what Foundry's `supportsSystem`
 * reads — so the package becomes unavailable under any other system. Omitted,
 * no relationship is emitted and the package loads anywhere, each pack stamping
 * whatever its own `system:` names.
 *
 * It reuses the {@link normalizeSystems} entry rather than restating the
 * compatibility: `stats.systemVersion` froze at `0.6.0` for four releases
 * because a transcription was free to disagree with what it copied, and a
 * second transcription invites the same.
 *
 * @param {unknown} value - The declared `requiresSystem:`.
 * @returns {string|null} The system id, or `null`.
 */
function normalizeRequiresSystem(value) {
    if (value === undefined || value === null) return null;
    return requireNonEmptyString(value, "requiresSystem");
}

/**
 * Validate the declared relationships.
 *
 * Only as far as this package needs to read them: enough that a system
 * relationship can be found and its `verified` version trusted. The rest is
 * passed through for the manifest generator to emit.
 *
 * @param {unknown} value - The `relationships` block, or `undefined`.
 * @returns {Readonly<Relationships>} It, frozen; `{}` when absent.
 */
function normalizeRelationships(value) {
    if (value === undefined) return Object.freeze({});
    if (!isPlainObject(value)) fail("relationships", "must be a mapping", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(input, RELATIONSHIP_KINDS, "relationships.");

    const out = {};
    for (const kind of RELATIONSHIP_KINDS) {
        if (input[kind] === undefined) continue;
        if (!Array.isArray(input[kind])) {
            fail(`relationships.${kind}`, "must be a list", "config.list");
        }
        out[kind] = Object.freeze(
            input[kind].map((entry, index) => {
                const at = `relationships.${kind}[${index}]`;
                if (!isPlainObject(entry)) fail(at, "must be a mapping", "config.mapping");
                const rel = /** @type {Record<string, unknown>} */ (entry);
                rejectUnknownKeys(rel, RELATIONSHIP_KEYS, `${at}.`);
                const spec = {
                    id: requireNonEmptyString(rel.id, `${at}.id`),
                };
                // What the other package's *content* is called, where that
                // differs from its Foundry id. A note addresses a file by the
                // content package that owns it — `harnensemble/assets/…` — and the
                // Foundry id (`harn-ensemble`) appears only in the install
                // path this derives. Omitted where the two are the same word,
                // which they are for every system.
                if (rel.contentPackage !== undefined) {
                    spec.contentPackage = requireNonEmptyString(
                        rel.contentPackage,
                        `${at}.contentPackage`,
                    );
                }
                for (const key of ["type", "manifest"]) {
                    if (rel[key] !== undefined) {
                        spec[key] = requireNonEmptyString(rel[key], `${at}.${key}`);
                    }
                }
                if (rel.buildManifest !== undefined) {
                    spec.buildManifest = requireNonEmptyString(
                        rel.buildManifest,
                        `${at}.buildManifest`,
                    );
                    if (!spec.manifest)
                        fail(
                            `${at}.buildManifest`,
                            "needs a `manifest`",
                            "config.build-manifest-manifest",
                        );
                    try {
                        for (const value of [spec.manifest, spec.buildManifest]) {
                            const url = new URL(value);
                            if (
                                !["https:", "http:"].includes(url.protocol) ||
                                url.username ||
                                url.password ||
                                url.search ||
                                url.hash ||
                                !url.pathname.split("/").pop()
                            )
                                throw new Error();
                        }
                    } catch {
                        fail(
                            `${at}.buildManifest`,
                            "and `manifest` must be HTTP(S) URLs without credentials, query, or fragment",
                            "config.build-manifest-url",
                        );
                    }
                }
                const compat = normalizeCompatibility(
                    rel.compatibility,
                    `${at}.compatibility`,
                    false,
                );
                if (compat) spec.compatibility = compat;
                if (spec.buildManifest && !compat?.verified) {
                    fail(
                        `${at}.buildManifest`,
                        "needs `compatibility.verified`",
                        "config.build-manifest-verified",
                    );
                }
                // Opt-in: extract this package's Item packs so the actors pass
                // can resolve embedded items this repository does not hold.
                // Off by default, because depending on a package is not the
                // same as needing its item catalogue at build time.
                if (rel.itemCatalog !== undefined) {
                    if (typeof rel.itemCatalog !== "boolean") {
                        fail(`${at}.itemCatalog`, "must be true or false", "config.boolean");
                    }
                    if (rel.itemCatalog && spec.manifest === undefined) {
                        fail(
                            `${at}.itemCatalog`,
                            "needs a `manifest` naming the package to fetch",
                            "config.item-catalog-manifest",
                        );
                    }
                    spec.itemCatalog = rel.itemCatalog;
                }
                // Opt-out: declares the dependency for the Foundry manifest
                // only, so `deps fetch` fetches no content index for it and a
                // wikilink into it is refused rather than silently dead. A
                // catalogue is fetched from the same index, so it cannot be
                // declared alongside `itemCatalog: true`.
                if (rel.contentIndex !== undefined) {
                    if (typeof rel.contentIndex !== "boolean") {
                        fail(`${at}.contentIndex`, "must be true or false", "config.boolean");
                    }
                    if (rel.contentIndex === false && spec.itemCatalog) {
                        fail(
                            `${at}.contentIndex`,
                            "cannot be false together with `itemCatalog: true` — a catalogue is " +
                                "fetched from the same index",
                            "config.content-index-catalog",
                        );
                    }
                    spec.contentIndex = rel.contentIndex;
                }
                return Object.freeze(spec);
            }),
        );
    }
    return Object.freeze(out);
}

/**
 * Validate the reserved `packageBuild` section — that it is a mapping, and no
 * more than that.
 *
 * @param {unknown} value - The section, or `undefined`.
 * @returns {Readonly<PackageBuildSection>} It, frozen; `{}` when absent.
 */
function normalizePackageBuild(value) {
    if (value === undefined) return Object.freeze({});
    if (!isPlainObject(value)) {
        fail(
            "packageBuild",
            "must be a mapping — it is the section @heroiclands/package-build " +
                "reads, and that package validates what is inside it",
            "config.package-build-section",
        );
    }
    // Read by the asset reference pass as well as by the packaging commands, so
    // a malformed list is refused wherever the configuration loads.
    normalizeSettlementPopulation(value.settlementPopulation, fail);
    const problem = shippingLicensesProblem(value.shippingLicenses);
    if (problem) fail("packageBuild.shippingLicenses", problem, "config.shipping-licenses");
    return /** @type {Readonly<PackageBuildSection>} */ (deepFreeze(structuredClone(value)));
}

/**
 * Validate a consumer's item-type registry, splitting it into the two tables
 * the rest of the toolchain reads.
 *
 * The registry is *code* a consumer supplies — the only place the configuration
 * carries any — because the type list and the builder table have to be the same
 * list. They were two, and `trait` sat in the whitelist for a release with no
 * builder behind it.
 *
 * **An entry may be written two ways**, and the difference is only whether the
 * type brings default art:
 *
 * - `type: fn` — a bare builder. Every note of the type must carry its own
 *   `img:`.
 * - `type: { system: fn, img }` — the same builder, paired with the image a
 *   note of the type gets when it sets no `img:` of its own.
 *
 * The paired form exists because the type whitelist and the default art used to
 * travel by different routes: `itemTypes` was derived from these keys, while
 * art was looked up in `sohl/default-item-art.mjs` — a table a consumer cannot
 * add to. A consumer's own item type was therefore configurable while its
 * default art was not, so its notes all had to carry an explicit `img:`.
 * Art now travels with the builder it belongs to, which is the one place a type
 * is already declared.
 *
 * @param {unknown} value - One registry: type → entry.
 * @param {string} at - The configuration path to report against.
 * @returns {{itemBuilders: Record<string, Function>,
 *            itemArt: Record<string, string>,
 *            itemFields: Record<string, readonly object[]>}}
 *   The `system` builder for each type, and the default art for those types
 *   that paired one. The art table is deliberately *sparse*: a bare-function
 *   entry contributes no key, which is what distinguishes "no default art" from
 *   an empty one.
 */
function normalizeOneRegistry(value, at) {
    if (!isPlainObject(value)) fail(at, "must be an object", "config.mapping");
    const input = /** @type {Record<string, unknown>} */ (value);

    /** @type {Record<string, Function>} */
    const itemBuilders = {};
    /** @type {Record<string, string>} */
    const itemArt = {};
    /** @type {Record<string, readonly object[]>} */
    const itemFields = {};

    for (const [type, entry] of Object.entries(input)) {
        if (typeof entry === "function") {
            itemBuilders[type] = entry;
            continue;
        }
        if (!isPlainObject(entry)) {
            fail(
                `${at}.${type}`,
                "must be a builder function, or an object with a `system` builder",
                "config.builder-shape",
            );
        }
        const paired = /** @type {Record<string, unknown>} */ (entry);
        rejectUnknownKeys(paired, ITEM_BUILDER_KEYS, `${at}.${type}.`);
        if (typeof paired.system !== "function") {
            fail(`${at}.${type}.system`, "must be a function", "config.builder-system");
        }
        itemBuilders[type] = /** @type {Function} */ (paired.system);
        if (paired.img !== undefined) {
            itemArt[type] = requireNonEmptyString(paired.img, `${at}.${type}.img`);
        }
        if (paired.fields !== undefined) {
            if (!Array.isArray(paired.fields)) {
                fail(`${at}.${type}.fields`, "must be an array", "config.list");
            }
            // The type's knowledgebase category comes from one field; a second
            // would be read by nothing.
            let kbcatIndex;
            for (const [index, field] of paired.fields.entries()) {
                if (!isPlainObject(field)) {
                    fail(
                        `${at}.${type}.fields[${index}]`,
                        "must be a field declaration object",
                        "config.builder-field",
                    );
                }
                const declaration = /** @type {Record<string, unknown>} */ (field);
                const authorOnly = optionalBoolean(
                    declaration.authorOnly,
                    `${at}.${type}.fields[${index}].authorOnly`,
                    false,
                );
                if (authorOnly && declaration.to !== "")
                    fail(
                        `${at}.${type}.fields[${index}].to`,
                        "must be empty for author-only metadata",
                        "config.builder-field-to",
                    );
                if (!authorOnly)
                    requireNonEmptyString(declaration.to, `${at}.${type}.fields[${index}].to`);
                if (declaration.kbcat === true) {
                    if (kbcatIndex !== undefined) {
                        fail(
                            `${at}.${type}.fields[${index}].kbcat`,
                            `must be unset, because \`${at}.${type}.fields[${kbcatIndex}]\` ` +
                                "already gives the type's knowledgebase category",
                            "config.builder-field",
                        );
                    }
                    kbcatIndex = index;
                }
            }
            itemFields[type] = Object.freeze([...paired.fields]);
        }
    }

    return { itemBuilders, itemArt, itemFields };
}

/**
 * The declared item-builder registries, and the vocabulary their union gives.
 *
 * **One registry is a ceiling, not a default.** The accepted type list is the
 * registry's keys, which is what makes a type impossible to accept without a
 * builder behind it — and, with one registry, impossible to accept a
 * type a *second* system declares. A tree feeding two systems has both:
 * `spell`, `invocation` and `psionic` are HM3's, `mysticalability` and
 * `projectile` are SoHL's, and `skill` is both systems' under one name and
 * two data models.
 *
 * So `itemBuilders` accepts either form:
 *
 * - **A registry** — `{ skill: fn, … }`. Unchanged, and what every existing
 *   configuration declares. It names no system, because there is only one.
 * - **A list of registries** — `[{ system: "sohl", builders: {…} }, …]`. The
 *   vocabulary is the **union** of their keys; a type more than one declares
 *   keeps a builder per system, so nothing is chosen for the build silently.
 *
 * The **flat** tables — `itemBuilders`, `itemArt`, `itemFields` — are the union
 * with the first declaring registry winning a collision. They answer a
 * single-system build, where a collision cannot arise; a build with two systems
 * asks by system, and `itemTypesBySeveralSystems` names the types where asking
 * flatly would be answering the wrong question. See `engine/item-registry.mjs`,
 * which refuses exactly those without a system.
 *
 * @param {unknown} value - The declared `itemBuilders`.
 * @returns {{itemBuilders: Readonly<Record<string, Function>>,
 *            itemArt: Readonly<Record<string, string>>,
 *            itemFields: Readonly<Record<string, readonly object[]>>,
 *            itemBuildersBySystem: Readonly<Record<string, Readonly<Record<string, Function>>>>,
 *            itemArtBySystem: Readonly<Record<string, Readonly<Record<string, string>>>>,
 *            itemFieldsBySystem: Readonly<Record<string, Readonly<Record<string, readonly object[]>>>>,
 *            itemTypesBySeveralSystems: ReadonlySet<string>}}
 *   The flat tables, the per-system ones, and the contested types.
 */
function normalizeItemBuilders(value) {
    const empty = Object.freeze({});
    if (value === undefined) {
        return {
            itemBuilders: empty,
            itemArt: empty,
            itemFields: empty,
            itemBuildersBySystem: empty,
            itemArtBySystem: empty,
            itemFieldsBySystem: empty,
            itemTypesBySeveralSystems: Object.freeze(new Set()),
        };
    }

    /** @type {{system: string|null, tables: ReturnType<typeof normalizeOneRegistry>}[]} */
    const registries = [];

    if (Array.isArray(value)) {
        const seen = new Set();
        for (const [index, entry] of value.entries()) {
            const at = `itemBuilders[${index}]`;
            if (!isPlainObject(entry)) {
                fail(
                    at,
                    "must be `{ system, builders }` — a registry and the system it belongs to",
                    "config.registry-shape",
                );
            }
            const declared = /** @type {Record<string, unknown>} */ (entry);
            rejectUnknownKeys(declared, ITEM_REGISTRY_KEYS, `${at}.`);
            const system = requireNonEmptyString(declared.system, `${at}.system`);
            if (seen.has(system)) {
                fail(
                    at,
                    `declares a second registry for \`${system}\` — a system has one ` +
                        `item vocabulary, so merge them at their source`,
                    "config.registry-duplicate",
                );
            }
            seen.add(system);
            registries.push({
                system,
                tables: normalizeOneRegistry(declared.builders, `${at}.builders`),
            });
        }
    } else {
        registries.push({ system: null, tables: normalizeOneRegistry(value, "itemBuilders") });
    }

    /** @type {Record<string, Function>} */
    const itemBuilders = {};
    /** @type {Record<string, string>} */
    const itemArt = {};
    /** @type {Record<string, readonly object[]>} */
    const itemFields = {};
    /** @type {Record<string, Readonly<Record<string, Function>>>} */
    const itemBuildersBySystem = {};
    /** @type {Record<string, Readonly<Record<string, string>>>} */
    const itemArtBySystem = {};
    /** @type {Record<string, Readonly<Record<string, readonly object[]>>>} */
    const itemFieldsBySystem = {};
    /** @type {Map<string, number>} */
    const declaringSystems = new Map();

    for (const { system, tables } of registries) {
        for (const [type, builder] of Object.entries(tables.itemBuilders)) {
            declaringSystems.set(type, (declaringSystems.get(type) ?? 0) + 1);
            if (!(type in itemBuilders)) itemBuilders[type] = builder;
        }
        for (const [type, art] of Object.entries(tables.itemArt)) {
            if (!(type in itemArt)) itemArt[type] = art;
        }
        for (const [type, fields] of Object.entries(tables.itemFields)) {
            if (!(type in itemFields)) itemFields[type] = fields;
        }
        if (system === null) continue;
        itemBuildersBySystem[system] = Object.freeze(tables.itemBuilders);
        itemArtBySystem[system] = Object.freeze(tables.itemArt);
        itemFieldsBySystem[system] = Object.freeze(tables.itemFields);
    }

    return {
        itemBuilders: Object.freeze(itemBuilders),
        itemArt: Object.freeze(itemArt),
        itemFields: Object.freeze(itemFields),
        itemBuildersBySystem: Object.freeze(itemBuildersBySystem),
        itemArtBySystem: Object.freeze(itemArtBySystem),
        itemFieldsBySystem: Object.freeze(itemFieldsBySystem),
        itemTypesBySeveralSystems: Object.freeze(
            new Set(
                [...declaringSystems.entries()].filter(([, count]) => count > 1).map(([t]) => t),
            ),
        ),
    };
}

/**
 * The `sql` section: the settings of the SQL engine that answers note queries.
 *
 * @param {unknown} value - The authored `sql:` value.
 * @returns {Readonly<{memoryLimit: string}>} The settings, defaults filled in.
 */
function normalizeSql(value) {
    if (value === undefined) return Object.freeze({ memoryLimit: DEFAULT_SQL_MEMORY_LIMIT });
    if (!isPlainObject(value)) fail("sql", "must be an object", "config.mapping");
    const sql = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(sql, SQL_KEYS, "sql.");
    if (sql.memoryLimit === undefined) {
        return Object.freeze({ memoryLimit: DEFAULT_SQL_MEMORY_LIMIT });
    }
    const memoryLimit = requireNonEmptyString(sql.memoryLimit, "sql.memoryLimit").trim();
    const problem = sqlMemoryLimitProblem(memoryLimit);
    if (problem) fail("sql.memoryLimit", problem, "config.sql-memory-limit");
    return Object.freeze({ memoryLimit });
}

/**
 * The `romandon` section: the face a package sets its Rómandon text in, and
 * the size factor it takes beside each body face. Unstated, the face is
 * {@link DEFAULT_ROMANDON_FACE} with {@link DEFAULT_ROMANDON_SIZES}; a package
 * naming another face states its sizes, and a body face with no entry takes 1.
 *
 * @param {unknown} value - The authored `romandon:` value.
 * @returns {Readonly<RomandonSpec>} The settings, defaults filled in.
 */
function normalizeRomandon(value) {
    if (value === undefined)
        return Object.freeze({ face: DEFAULT_ROMANDON_FACE, sizes: DEFAULT_ROMANDON_SIZES });
    if (!isPlainObject(value)) fail("romandon", "must be a mapping", "config.mapping");
    const romandon = /** @type {Record<string, unknown>} */ (value);
    rejectUnknownKeys(romandon, ROMANDON_KEYS, "romandon.");
    const face =
        romandon.face === undefined ?
            DEFAULT_ROMANDON_FACE
        :   requireNonEmptyString(romandon.face, "romandon.face").trim();
    if (romandon.sizes === undefined)
        return Object.freeze({
            face,
            sizes: face === DEFAULT_ROMANDON_FACE ? DEFAULT_ROMANDON_SIZES : Object.freeze({}),
        });
    if (!isPlainObject(romandon.sizes))
        fail(
            "romandon.sizes",
            "must be a mapping of body font family to size factor",
            "config.mapping",
        );
    const [least, most] = ROMANDON_SIZE_RANGE;
    const sizes = {};
    for (const [family, factor] of Object.entries(
        /** @type {Record<string, unknown>} */ (romandon.sizes),
    )) {
        const field = `romandon.sizes.${family}`;
        if (!family.trim())
            fail(
                "romandon.sizes",
                "names a body font family that is blank",
                "config.romandon-family-blank",
            );
        if (typeof factor !== "number" || !Number.isFinite(factor))
            fail(
                field,
                "must be a number, the size factor against that body face",
                "config.romandon-size-number",
            );
        if (factor < least || factor > most)
            fail(field, `must be from ${least} to ${most}`, "config.romandon-size-range");
        sizes[family.trim()] = factor;
    }
    return Object.freeze({ face, sizes: Object.freeze(sizes) });
}

/**
 * @param {unknown} value
 * @returns {Readonly<PublishSwitches>}
 */
function normalizePublish(value) {
    if (value === undefined) {
        return Object.freeze({
            address: Object.freeze({ ...DEFAULT_ADDRESS_SCHEME }),
        });
    }
    if (!isPlainObject(value)) fail("publish", "must be an object", "config.mapping");
    const publish = /** @type {Record<string, unknown>} */ (value);
    if (Object.hasOwn(publish, "site")) {
        fail(
            "publish.site",
            "is not configured; publishing follows the authored content tree",
            "config.publish-site",
        );
    }
    rejectUnknownKeys(publish, PUBLISH_KEYS, "publish.");

    const addressInput = publish.address;
    if (addressInput !== undefined && !isPlainObject(addressInput)) {
        fail("publish.address", "must be an object", "config.mapping");
    }
    const address = /** @type {Record<string, unknown>} */ (addressInput ?? {});
    rejectUnknownKeys(address, ADDRESS_KEYS, "publish.address.");

    const prefix =
        address.prefix === undefined ?
            DEFAULT_ADDRESS_SCHEME.prefix
        :   optionalString(address.prefix, "publish.address.prefix");
    // A prefix is concatenated, not joined, so a missing slash would silently
    // fuse it to the first section (`kbaffliction/`) — an address that builds,
    // resolves nowhere, and reads as a content error rather than a config one.
    if (prefix && !prefix.endsWith("/")) {
        fail(
            "publish.address.prefix",
            "must end in a slash when it is set",
            "config.publish-prefix-end",
        );
    }
    if (prefix.startsWith("/")) {
        // A leading slash would make the recorded address package-absolute,
        // which is exactly the site-absolute shape this avoids.
        fail(
            "publish.address.prefix",
            "must not begin with a slash",
            "config.publish-prefix-start",
        );
    }

    return Object.freeze({
        address: Object.freeze({ prefix }),
    });
}

/**
 * Validate the guard declarations: each guard name maps to the rules that
 * guard owns, and each rule is a new dotted code with a description.
 * @param {unknown} value Authored guards.
 * @returns {Readonly<Record<string, readonly Readonly<{code:string,description:string}>[]>>} Validated guards.
 */
export function normalizeDiagnosticGuards(value) {
    /** @type {(rule: string, field: string, problem: string) => never} */
    const refuse = (rule, field, problem) => {
        try {
            fail(field, problem, rule);
        } catch (error) {
            throw Object.assign(error, { rule });
        }
    };
    try {
        if (value === undefined) return Object.freeze({});
        if (!isPlainObject(value))
            fail("guards", "must be a mapping of guard names to rule lists", "config.guard-shape");
        const registered = createPackageDiagnosticRuleRegistry();
        const declared = new Set();
        const guards = {};
        for (const [name, rules] of Object.entries(value)) {
            const where = `guards.${name}`;
            if (!GUARD_NAME.test(name))
                refuse(
                    "config.guard-name",
                    where,
                    "must be named with lowercase letters, digits and hyphens",
                );
            if (RESERVED_GUARD_NAMES.includes(name))
                refuse(
                    "config.guard-name",
                    where,
                    `names a content stage (reserved: ${RESERVED_GUARD_NAMES.join(", ")})`,
                );
            if (!Array.isArray(rules) || rules.length === 0)
                fail(where, "must be a non-empty list of rules", "config.guard-shape");
            guards[name] = Object.freeze(
                rules.map((rule, index) => {
                    const at = `${where}[${index}]`;
                    if (!isPlainObject(rule)) fail(at, "must be a mapping", "config.guard-shape");
                    rejectUnknownKeys(rule, ["code", "description"], `${at}.`);
                    for (const key of ["code", "description"])
                        requireNonEmptyString(rule[key], `${at}.${key}`);
                    if (!/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(rule.code))
                        refuse("config.guard-rule", `${at}.code`, "must be a dotted rule code");
                    if (registered.has(rule.code))
                        refuse(
                            "config.guard-rule",
                            `${at}.code`,
                            `is a package-build rule (${rule.code})`,
                        );
                    if (declared.has(rule.code))
                        refuse(
                            "config.guard-rule",
                            `${at}.code`,
                            `is declared by more than one guard (${rule.code})`,
                        );
                    declared.add(rule.code);
                    return Object.freeze({ code: rule.code, description: rule.description.trim() });
                }),
            );
        }
        return Object.freeze(guards);
    } catch (error) {
        const failure = /** @type {Error & {rule?: string, field?: string}} */ (error);
        if (failure instanceof Error && !failure.rule?.startsWith("config.guard-"))
            failure.rule = "config.guard-shape";
        throw error;
    }
}

/**
 * Validate the authored exception list. A rule is registered when package-build
 * declares it or a guard in `guards` declares it; a rule the registry marks
 * unwaivable is refused with `config.exception-unwaivable`, and a
 * `settlement.urban-share` exception under the complete population policy with
 * `config.exception-urban-share-complete`. The address must be a pattern of
 * the rule's subject: a note address pattern for most rules, and an npm script
 * name, a repository file path, a localization key or template text for the
 * rules of the repository checks.
 * @param {unknown} value Authored exceptions.
 * @param {Readonly<Record<string, readonly Readonly<{code:string,description:string}>[]>>} [guards] Validated guards.
 * @param {{mode?: string}} [population] Validated settlement population policy.
 * @returns {readonly Readonly<{rule:string,address:string,reason:string}>[]} Validated exceptions.
 */
export function normalizeDiagnosticExceptions(value, guards = {}, population = {}) {
    try {
        if (value === undefined) return Object.freeze([]);
        if (!Array.isArray(value)) fail("exceptions", "must be a list", "config.list");
        const rules = createPackageDiagnosticRuleRegistry(Object.values(guards).flat());
        return Object.freeze(
            value.map((entry, index) => {
                const where = `exceptions[${index}]`;
                if (!isPlainObject(entry)) fail(where, "must be a mapping", "config.mapping");
                rejectUnknownKeys(entry, ["rule", "address", "reason"], `${where}.`);
                for (const key of ["rule", "address", "reason"])
                    requireNonEmptyString(entry[key], `${where}.${key}`);
                if (!/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(entry.rule))
                    fail(`${where}.rule`, "must be a dotted rule code", "config.exception-rule");
                if (!rules.has(entry.rule)) {
                    const error = Object.assign(
                        new TypeError(
                            `package-build config: \`${where}.rule\` names unknown rule ${entry.rule}.`,
                        ),
                        { field: `${where}.rule`, rule: "config.exception-unknown-rule" },
                    );
                    throw error;
                }
                if (!rules.waivable(entry.rule))
                    fail(
                        `${where}.rule`,
                        `names ${entry.rule}, which no exception can waive`,
                        "config.exception-unwaivable",
                    );
                if (entry.rule === "settlement.urban-share" && population.mode === "complete")
                    fail(
                        `${where}.rule`,
                        "urban-share is not allowed in complete mode",
                        "config.exception-urban-share-complete",
                    );
                const addressProblem = exceptionAddressProblem(
                    rules.subject(entry.rule),
                    entry.address,
                );
                if (addressProblem)
                    fail(`${where}.address`, addressProblem, "config.exception-address");
                return Object.freeze({
                    rule: entry.rule,
                    address: entry.address,
                    reason: entry.reason,
                });
            }),
        );
    } catch (error) {
        const failure = /** @type {Error & {rule?: string, field?: string}} */ (error);
        if (failure instanceof Error && !failure.rule) {
            const field = typeof failure.field === "string" ? failure.field : "";
            failure.rule =
                field.endsWith(".rule") ? "config.exception-rule"
                : field.endsWith(".address") ? "config.exception-address"
                : field.endsWith(".reason") ? "config.exception-reason"
                : "config.exception-shape";
        }
        throw error;
    }
}

/**
 * Validate and normalize a content configuration.
 *
 * Every configuration reaches this function — a YAML one through the loader in
 * `engine/pack-config.mjs`, an `.mjs` one by calling it itself — so that a
 * malformed configuration fails at load with a message naming the offending
 * field, rather than surfacing much later as an empty pack or a missing asset.
 * The returned object is a deeply frozen **copy**: mutating the input
 * afterwards cannot reach the configuration the build reads.
 *
 * @param {ContentBuildConfigInput} config  The configuration to validate.
 * @returns {ContentBuildConfig}            The frozen, defaulted configuration.
 * @throws {TypeError} If any field is missing, mistyped, or unrecognized.
 */
export function defineConfig(config) {
    if (!isPlainObject(config)) {
        throw new TypeError("package-build config: expected a configuration object.");
    }
    const input = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (config));
    rejectUnknownKeys(input, CONFIG_KEYS, "");

    const rootDir = requireNonEmptyString(input.rootDir, "rootDir");
    if (!path.isAbsolute(rootDir)) {
        fail(
            "rootDir",
            "must be an absolute path — it is what makes the build independent " +
                "of the directory it was launched from (pass `import.meta.dirname`)",
            "config.root-dir-absolute",
        );
    }

    const packageKind = input.packageKind;
    if (
        typeof packageKind !== "string" ||
        !(/** @type {readonly string[]} */ (PACKAGE_KINDS).includes(packageKind))
    ) {
        fail("packageKind", `must be one of: ${PACKAGE_KINDS.join(", ")}`, "config.package-kind");
    }

    // A documentation package compiles nothing and installs nowhere, so every
    // key that describes a Foundry package is refused by name — ahead of the
    // checks below, which each assume a Foundry package is being described.
    const documentation = packageKind === DOCUMENTATION_KIND;
    if (documentation) {
        for (const [key, why] of Object.entries(DOCUMENTATION_REFUSES)) {
            if (input[key] === undefined) continue;
            fail(
                key,
                `is refused in a \`${DOCUMENTATION_KIND}\` package, which ${why}`,
                "config.documentation-key",
            );
        }
    }

    // A Foundry package need not compile anything. A module may ship assets and
    // nothing else — alternative art for another package is the case, and it is
    // an ordinary module that installs, is enabled, and supplies files. So
    // `packs: []` is a package saying it compiles no documents, not a package
    // that forgot to say which.
    //
    // What that leaves uncovered is a tree of notes with no pack to compile them
    // into, which would be silently ignored. `packs` cannot see the tree, so the
    // walk reports it: a declared pack that compiles nothing from a non-empty
    // tree already fails, and so does a note whose `pack:` names none.
    if (!documentation && !Array.isArray(input.packs))
        fail("packs", "must be an array", "config.list");
    const declaredPacks = Array.isArray(input.packs) ? input.packs : [];
    const packs = declaredPacks.map((pack, index) => normalizePack(pack, `packs[${index}]`));

    // One list, so the compile order and the directory list cannot disagree —
    // as `PACK_CONFIGS` and `SOURCE_PACKS` they would be maintained apart.
    const packDirectories = packs.flatMap((pack) => [
        pack.name,
        ...pack.companions.map((companion) => companion.name),
    ]);
    const seen = new Set();
    for (const name of packDirectories) {
        if (seen.has(name)) {
            fail("packs", `declares the pack \`${name}\` more than once`, "config.pack-duplicate");
        }
        seen.add(name);
    }

    // ── systems: declaring, and requiring, are separate decisions ──────
    const systems = normalizeSystems(input.systems);
    const requiresSystem = normalizeRequiresSystem(input.requiresSystem);
    const declaredSystems = new Set(Object.keys(systems));
    /** `relationships.systems`, for the derivations that still consult it. */
    const relationshipSystems = /** @type {{id?: string}[]} */ (
        (isPlainObject(input.relationships) ? input.relationships.systems : null) ?? []
    );
    // Read here as well as stamped below, so the check that a pack's `system:`
    // resolves to something and the value it resolves to are one statement.
    const packageWide = packageWideSystemId({
        packageKind,
        foundryPackage: input.foundryPackage,
        requiresSystem,
        systems,
        relationshipSystems,
    });

    // A name that resolves to nothing is a build error rather than a
    // fall-through, in the spirit the rest of this file already follows: a pack
    // stamping a system nobody declared would stamp `undefined`, which is the
    // plausible lie.
    if (requiresSystem !== null && !declaredSystems.has(requiresSystem)) {
        fail(
            "requiresSystem",
            `names \`${requiresSystem}\`, which \`systems:\` does not declare` +
                (declaredSystems.size ?
                    `. Declared: ${[...declaredSystems].join(", ")}`
                :   ` — the \`systems:\` block is empty or absent`),
            "config.requires-system-declared",
        );
    }
    for (const pack of packs.flatMap((p) => [p, ...p.companions])) {
        if (!pack.system) continue;
        // **A pack's `system:` must resolve to a stamp**, and there are exactly
        // two things it can resolve to: a `systems:` entry, which carries the
        // verified version `statsForPack` reads, or this package's own
        // package-wide system, whose stats answer for every pack of it.
        //
        // Skipping this entirely when `systems:` is empty or absent
        // — `declaredSystems.size &&` guarded it — which left the case the
        // comment above was written about wide open. `harn-ensemble` declares
        // `system: sohl` and `system: hm3` on its packs, no `systems:` block,
        // and no package-wide system, so every pack fell through to a
        // package-wide stat that is null: 2,513 compiled actors stamped
        // `_stats.systemId: null` in a pack that says `system: sohl` on the
        // line above. That is the plausible lie, reached by the
        // one path this check did not cover, and the `requiresSystem` check ten
        // lines up already refuses its own version of it in as many words.
        if (!declaredSystems.has(pack.system) && pack.system !== packageWide) {
            fail(
                `packs.${pack.name}.system`,
                `names \`${pack.system}\`, which \`systems:\` does not declare` +
                    (declaredSystems.size ?
                        ` (declared: ${[...declaredSystems].join(", ")})`
                    :   ` — the \`systems:\` block is empty or absent`) +
                    (packageWide ?
                        `, and which is not this package's own system \`${packageWide}\``
                    :   `, and this package has no package-wide system either`) +
                    `. Every document in the pack is stamped \`_stats.systemId\` ` +
                    `and \`systemVersion\` from one of those two, so with ` +
                    `neither it would be stamped null. Add \`systems:\` naming ` +
                    `\`${pack.system}\` with a \`compatibility.verified\` version`,
                "config.pack-system-declared",
            );
        }
        // With a gate set, a pack for any other system could never be seen:
        // Foundry drops the whole package under a system `requiresSystem` does
        // not name, so the pack would ship and be unreachable.
        if (requiresSystem !== null && pack.system !== requiresSystem) {
            fail(
                `packs.${pack.name}.system`,
                `names \`${pack.system}\` while \`requiresSystem\` is ` +
                    `\`${requiresSystem}\`, so this pack could never be seen — ` +
                    `Foundry hides the whole package from any world whose ` +
                    `system \`requiresSystem\` does not name. Drop ` +
                    `\`requiresSystem\`, or correct the pack`,
                "config.pack-system-mismatch",
            );
        }
    }

    // Several packs of one document type are allowed — editorial grouping of
    // same-type documents is ordinary Foundry practice, and collapsing such a
    // layout breaks every stored compendium UUID. What is not allowed
    // is two candidates for the same undeclared note.
    const defaultsByType = new Map();
    for (const pack of packs) {
        if (!pack.default) continue;
        const already = defaultsByType.get(pack.type);
        if (already) {
            fail(
                "packs",
                `marks both \`${already}\` and \`${pack.name}\` as the ` +
                    `default ${pack.type} pack; a note declaring no \`pack:\` ` +
                    `must have one destination`,
                "config.pack-default-duplicate",
            );
        }
        defaultsByType.set(pack.type, pack.name);
    }

    if (input.skipDirectories !== undefined && !Array.isArray(input.skipDirectories)) {
        fail("skipDirectories", "must be an array", "config.list");
    }
    const skipDirectories = (input.skipDirectories ?? []).map((name, index) =>
        requireNonEmptyString(name, `skipDirectories[${index}]`),
    );

    const forbidGeneratedArt = optionalBoolean(
        input.forbidGeneratedArt,
        "forbidGeneratedArt",
        false,
    );
    const requirePolityCurrency = optionalBoolean(
        input.requirePolityCurrency,
        "requirePolityCurrency",
        false,
    );

    const userAgentUrl = optionalContact(input.userAgentUrl, "userAgentUrl");
    const userAgentEmail = optionalContact(input.userAgentEmail, "userAgentEmail");
    if (input.userAgentEmailHosts !== undefined && !Array.isArray(input.userAgentEmailHosts)) {
        fail("userAgentEmailHosts", "must be an array", "config.list");
    }
    const userAgentEmailHosts = (input.userAgentEmailHosts ?? []).map((host, index) => {
        const name = requireNonEmptyString(host, `userAgentEmailHosts[${index}]`);
        if (!hostSuffixIsValid(name))
            fail(`userAgentEmailHosts[${index}]`, HOST_RULE, "config.user-agent-host");
        return name;
    });

    // Refused above for a documentation package, so there is nothing to read
    // and nothing to derive an asset root or a package-wide system from.
    const foundryPackage =
        documentation ? null : requireNonEmptyString(input.foundryPackage, "foundryPackage");

    const {
        itemBuilders,
        itemArt,
        itemFields,
        itemBuildersBySystem,
        itemArtBySystem,
        itemFieldsBySystem,
        itemTypesBySeveralSystems,
    } = normalizeItemBuilders(input.itemBuilders);
    // The union across every declared registry — the flat table already
    // holds every key any of them declares, so this stays "the registry's keys"
    // rather than becoming a second list to keep in step.
    const itemTypes = Object.freeze(new Set(Object.keys(itemBuilders)));
    // Every note that compiles into a *system-bearing* document publishes its
    // prose as a documentation JournalEntry, and that includes actors.
    // A being was the one such note with no `none` address — its only address
    // named the Actor — so nothing a prose link wrote could land on its page.
    // `doc` stays out for the reason that actually applies to it: its single
    // document *is* the prose.
    const docEntryTypes = Object.freeze(
        new Set([...itemTypes, ...ACTOR_TYPES, "macro", ...MAP_TYPES]),
    );
    const compatibility = normalizeCompatibility(input.compatibility, "compatibility");
    const authors = normalizeAuthors(input.authors);
    if (!documentation && compatibility === null)
        fail(
            "compatibility.minimum",
            "is required for a Foundry package",
            "config.compatibility-minimum-required",
        );

    return Object.freeze({
        rootDir,
        ...(() => {
            const guards = normalizeDiagnosticGuards(input.guards);
            const population =
                isPlainObject(input.packageBuild) ?
                    normalizeSettlementPopulation(input.packageBuild.settlementPopulation, fail)
                :   {};
            return {
                guards,
                exceptions: normalizeDiagnosticExceptions(input.exceptions, guards, population),
            };
        })(),
        currentDate: (() => {
            try {
                return normalizeCurrentDate(input.currentDate);
            } catch (error) {
                fail("currentDate", error.message, "config.current-date");
            }
        })(),
        defaultCalendar: normalizeDefaultCalendar(input.defaultCalendar),
        contentPackage: requireContentPackage(input.contentPackage, docEntryTypes, {
            rootDir,
            packageKind,
        }),
        foundryPackage,
        // `package.json`'s own address and byline. `homepage` is checked by
        // `checkHomepage` in `config.mjs`.
        homepage:
            input.homepage === undefined ? null : requireNonEmptyString(input.homepage, "homepage"),
        authors,
        author: bylineOf(authors),
        packageKind: /** @type {PackageKind} */ (packageKind),
        // Foundry serves a package's files from `<kind>/<id>/`, so this is the
        // one place `systems/sohl` (or `modules/harn-ensemble`) is spelled.
        //
        // **Conditional on the kind.** `documentation` names no directory
        // Foundry serves, and there is no package id to put under one either, so
        // the derivation would read `documentation/null/assets` — an address
        // that resolves nowhere and would be written into every compiled `img`.
        // `null` says the package has no asset root instead, and
        // {@link module:engine/helpers.resolveImg} — the only reader — refuses
        // rather than rooting a path against nothing.
        assetRoot: documentation ? null : `${packageKind}/${foundryPackage}/assets`,
        paths: normalizePaths(input.paths, rootDir),
        art: normalizeArt(input.art, rootDir, {
            contentPackage: /** @type {string} */ (input.contentPackage),
            relationships: input.relationships,
            systems: input.systems,
            requiresSystem: input.requiresSystem,
            packs: input.packs,
        }),
        fonts: normalizeFonts(input.fonts),
        images: normalizeImages(input.images, rootDir),
        // The package-wide system, derived. A **system** package is its
        // own system, which is true by construction and needs no declaration. A
        // **module** takes the one it requires, or the one system it declares
        // when there is exactly one; with several and no gate there is no
        // package-wide answer, and each pack carries its own.
        stats:
            documentation ? null : (
                normalizeStats(input.stats, {
                    systemId: packageWideSystemId({
                        packageKind,
                        foundryPackage,
                        requiresSystem,
                        systems,
                        relationshipSystems,
                    }),
                    // Derived here where the answer is pure data — the `verified` of
                    // whichever system the package-wide block takes — and supplied by
                    // the loader otherwise. The loader is the half that may do I/O, and
                    // the two cases needing it are a *system* package (its own
                    // `package.json` version) and a module still deriving from
                    // `relationships.systems`.
                    systemVersion:
                        (() => {
                            const id =
                                requiresSystem ??
                                (Object.keys(systems).length === 1 ?
                                    Object.keys(systems)[0]
                                :   null);
                            return id ? (systems[id]?.compatibility?.verified ?? null) : null;
                        })() ??
                        (isPlainObject(input.stats) ? input.stats[DERIVED_SYSTEM_VERSION] : null) ??
                        null,
                })
            ),
        itemBuilders,
        itemArt,
        itemFields,
        itemBuildersBySystem,
        itemArtBySystem,
        itemFieldsBySystem,
        itemTypesBySeveralSystems,
        // Resolved once, here, and read everywhere through
        // `loadPackConfig()`. The doc-entry *concept* is the engine's —
        // a note that carries documentation is not a SoHL idea — but the
        // membership is the consumer's, and there is exactly one resolved set at
        // runtime. Two would drift, which is the whole reason the composition
        // was written down in one place to begin with.
        itemTypes,
        docEntryTypes,
        skipDirectories: Object.freeze(skipDirectories),
        forbidGeneratedArt,
        requirePolityCurrency,
        userAgentUrl,
        userAgentEmail,
        userAgentEmailHosts: Object.freeze(userAgentEmailHosts),
        icons: normalizeIcons(input.icons, rootDir),
        languages: normalizeLanguages(input.languages),
        packs: Object.freeze(packs),
        packDirectories: Object.freeze(packDirectories),
        docs: normalizeDocs(input.docs),
        // Validated above, in `contentPackage`: a site names the package sites
        // beside it, and never itself.
        site: normalizeSite(input.site, /** @type {string} */ (input.contentPackage)),
        // Validated above, in `contentPackage`: a book's default file stem is
        // `<contentPackage>-<id>`.
        pdf: normalizePdf(input.pdf, rootDir, /** @type {string} */ (input.contentPackage)),
        compatibility,
        relationships: normalizeRelationships(input.relationships),
        systems,
        requiresSystem,
        packageBuild: normalizePackageBuild(input.packageBuild),
        publish: normalizePublish(input.publish),
        sql: normalizeSql(input.sql),
        romandon: normalizeRomandon(input.romandon),
    });
}
