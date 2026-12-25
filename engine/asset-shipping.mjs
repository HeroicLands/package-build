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
 * The **deployed layout** of a package's pictures, and which of them ship.
 *
 * A repository keeps `assets/icons/` and `assets/images/` arranged however its
 * authors like. A Foundry package, the CDN and every location a GM fills hold
 * them flat instead:
 *
 * ```text
 * icons/<basename>
 * images/<basename>
 * ```
 *
 * The root is the type and the basename is the shortcode with its extension,
 * so the deployed path follows from the address alone. A root's shortcodes are
 * one flat namespace however deeply its source nests — two files sharing one
 * are already a finding in {@link module:engine/asset-index} — so flattening
 * never collides. Audio is not part of this layout.
 *
 * **What ships.** The stage copies a picture into the package only when its
 * resolved provenance record does not say `ai: true` and its `license` is on
 * {@link SHIPPING_LICENSES}. An unstated status counts as non-AI, as the
 * Foundry profile of {@link module:engine/image-profiles} defines. Everything else stays in the repository. The
 * selection is {@link selectStagedAssets}, one function, so the stage and any
 * command that publishes what the stage leaves out read the same answer.
 *
 * **An asset set** is a JSON file listing the pictures one location holds:
 *
 * ```json
 * {
 *     "name": "Thalorna — shipped art",
 *     "package": "thalorna",
 *     "assets": [
 *         { "address": "thalorna-none-image-thorn", "source": "../images/thorn.webp",
 *           "target": "images/thorn.webp", "size": 48213 }
 *     ]
 * }
 * ```
 *
 * `name` is the set's display name and `package` the content package its
 * addresses belong to — the address's first segment, not the Foundry id. Each
 * entry in `assets`:
 *
 * - `target` is the file's path relative to the location's root, in the
 *   deployed layout, extension included.
 * - `source` is where the file can be fetched from, resolved against the URL of
 *   the set file holding it — `new URL(source, setUrl)`.
 * - `size` is in bytes.
 *
 * The staged package's own set is always `asset-sets/default.json`, a fixed
 * name, and names itself after the package's manifest title with
 * ` — shipped art` appended. Its files sit one folder up from it, so each
 * `source` is `../<target>`.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import { collectAssetRecords } from "./asset-index.mjs";
import { canonicalKey } from "./content-address.mjs";
import { IMAGE_PROFILES, profileAdmits } from "./image-profiles.mjs";
import { ASSET_SYSTEM, DEPLOYED_ASSET_TYPES, deployedSuffix } from "./asset-types.mjs";

export { DEPLOYED_ASSET_TYPES, deployedSuffix } from "./asset-types.mjs";

/**
 * The licences a shipped picture may carry, as its provenance `license` spells
 * them.
 *
 * A package adds to this list with `packageBuild.shippingLicenses`; the list a
 * package ships under is this one together with its additions.
 *
 * `LicenseRef-PublicDomain` is the spelling for a work in the public domain,
 * which SPDX gives no identifier of its own. `CC0` is accepted beside
 * `CC0-1.0` because both spellings name the one dedication. Nothing is
 * normalised: a value off this list is excluded, however close it reads.
 *
 * @type {readonly string[]}
 */
export const SHIPPING_LICENSES = Object.freeze([
    "LicenseRef-PublicDomain",
    "CC0-1.0",
    "CC0",
    "CC-BY-3.0",
    "CC-BY-4.0",
    "CC-BY-SA-3.0",
    "CC-BY-SA-4.0",
    "LicenseRef-NounProject-Pro",
]);

/**
 * The staged package's own asset set, relative to the package root — the set
 * listing the pictures it ships.
 *
 * @type {string}
 */
export const SHIPPED_SET_FILE = "asset-sets/default.json";

/**
 * The shortcode a package's stand-in picture carries under each deployed root.
 *
 * @type {string}
 */
export const STAND_IN_SHORTCODE = "missing";

/**
 * The deployed path of one asset record, or `undefined` for a record of a type
 * that does not deploy.
 *
 * A record of one of `picturePackages`, the picture packages the serving
 * package declares under `art.packages`, deploys under a directory named for
 * its package. Every other record deploys flat.
 *
 * @param {{type?: string, package?: string, asset?: {path?: string}}} record - An asset record.
 * @param {Iterable<string>} [picturePackages] - The declared picture packages.
 * @returns {string|undefined} `<icons|images>/<basename>`, or
 *   `<icons|images>/<package>/<basename>` for a picture-package picture.
 */
export function deployedAssetPath(record, picturePackages = []) {
    const source = record?.asset?.path;
    if (!source) return undefined;
    const type = DEPLOYED_ASSET_TYPES.find((entry) => entry.type === record.type);
    if (!type) return undefined;
    const dependency =
        record.package && [...picturePackages].includes(record.package) ?
            record.package
        :   undefined;
    const deployed = deployedSuffix(source, dependency);
    return deployed.startsWith(`${type.root}/`) ? deployed : undefined;
}

/**
 * Why one asset record does not ship, or `""` when it does.
 *
 * @param {{asset?: {ai?: unknown, license?: unknown}}} record - An asset record.
 * @param {readonly string[]} [additions] - Licences the package adds to
 *   {@link SHIPPING_LICENSES}, from `packageBuild.shippingLicenses`.
 * @returns {string} The reason, as a clause, or `""`.
 */
export function exclusionReason(record, additions = []) {
    if (!profileAdmits(IMAGE_PROFILES.foundry, record?.asset?.ai))
        return "it is machine-generated (`ai: true`)";
    const license = record?.asset?.license;
    if (
        !SHIPPING_LICENSES.includes(/** @type {string} */ (license)) &&
        !additions.includes(/** @type {string} */ (license))
    ) {
        return license ?
                `its license \`${license}\` is not one a package ships`
            :   "its provenance states no license";
    }
    return "";
}

/**
 * Whether one asset record ships in the Foundry package.
 *
 * @param {object} record - An asset record.
 * @param {readonly string[]} [additions] - The package's added licences.
 * @returns {boolean} True for a deployed type not marked `ai: true` and a licence on
 *   {@link SHIPPING_LICENSES} or in `additions`.
 */
export function shipsAsset(record, additions = []) {
    return deployedAssetPath(record) !== undefined && exclusionReason(record, additions) === "";
}

/**
 * The canonical address of a package's stand-in for one asset type.
 *
 * @param {string} pkg - The content package.
 * @param {string} type - `icon` or `image`.
 * @returns {string} `<package>-none-<type>-missing`.
 */
export function standInAddress(pkg, type) {
    return canonicalKey(pkg, ASSET_SYSTEM, type, STAND_IN_SHORTCODE);
}

/**
 * Split a package's picture records into those the stage ships and those it
 * leaves out.
 *
 * Audio and every other record are in neither list.
 *
 * @param {readonly object[]} records - Asset records, in any order.
 * @param {readonly string[]} [additions] - The package's added licences.
 * @returns {{staged: object[], excluded: {record: object, reason: string}[]}}
 *   Both in address order.
 */
export function selectStagedAssets(records, additions = []) {
    const pictures = records
        .filter((record) => deployedAssetPath(record) !== undefined)
        .sort((a, b) => (a.address.canonical < b.address.canonical ? -1 : 1));
    const staged = [];
    const excluded = [];
    for (const record of pictures) {
        const reason = exclusionReason(record, additions);
        if (reason) excluded.push({ record, reason });
        else staged.push(record);
    }
    return { staged, excluded };
}

/**
 * One asset-set entry.
 *
 * @typedef {object} AssetsManifestEntry
 * @property {string} address - The canonical address.
 * @property {string} source - Where the file is fetched from, resolved against
 *   the URL of the set file holding it.
 * @property {string} target - Its path relative to the location's root, in the
 *   deployed layout.
 * @property {number} size - Its size in bytes.
 * @property {AssetCredit} credit - Who made it, under which licence, and from where.
 */

/**
 * The credit of one shipped file.
 *
 * @typedef {object} AssetCredit
 * @property {string[]} creator - The creators its provenance names.
 * @property {string} license - Its licence identifier.
 * @property {string} source - Where it was obtained: its provenance source, or
 *   its master reference when the provenance names none.
 * @property {string} [notice] - The licence text its terms require the package
 *   to carry, relative to the package root.
 */

/**
 * What a master adds to the credit its asset record gives: the source its
 * provenance states, the master reference that stands in for a missing
 * source, and a licence text the package carries with it.
 *
 * @typedef {object} MasterCredit
 * @property {string} [source] - The master's provenance source.
 * @property {string} [reference] - The master's reference, the source when
 *   neither its provenance nor its asset record states one.
 * @property {{path: string, text: string}} [notice] - A licence text and the
 *   path, relative to the package root, where the package carries it.
 */

/**
 * An asset set: a display name, the package its addresses belong to, and one
 * entry per file.
 *
 * @typedef {object} AssetSet
 * @property {string} name - The set's display name.
 * @property {string} package - The content package.
 * @property {AssetsManifestEntry[]} assets - The files, in target order.
 */

/**
 * The display name of a staged package's own asset set.
 *
 * @param {string} title - The package's manifest title.
 * @returns {string} `<title> — shipped art`.
 */
export function shippedSetName(title) {
    return `${title} — shipped art`;
}

/**
 * The asset-set entries for a set of staged files, as the staged package's own
 * set lists them.
 *
 * The set sits in `asset-sets/` under the package root, so each `source` is
 * `../<target>`.
 *
 * @param {readonly object[]} staged - The records staged.
 * @param {string} stageDir - The staged package root, where each file's size
 *   is measured — after any transform, since that is the file a location holds.
 * @param {Iterable<string>} [picturePackages] - The picture packages the
 *   staged package declares, whose pictures sit under their package's
 *   directory.
 * @param {ReadonlyMap<string, MasterCredit>} [credits] - What each master adds
 *   to its record's credit, by address.
 * @returns {AssetsManifestEntry[]} In target order.
 */
export function assetsManifest(staged, stageDir, picturePackages = [], credits) {
    return staged
        .map((record) => {
            const target = /** @type {string} */ (deployedAssetPath(record, picturePackages));
            const extra = credits?.get(record.address.canonical);
            return {
                address: record.address.canonical,
                source: path.posix.relative(path.posix.dirname(SHIPPED_SET_FILE), target),
                target,
                size: fs.statSync(path.join(stageDir, ...target.split("/"))).size,
                credit: {
                    creator: [...(record.asset.attribution ?? [])],
                    license: record.asset.license ?? "",
                    source: extra?.source || record.asset.source || extra?.reference || "",
                    ...(extra?.notice ? { notice: extra.notice.path } : {}),
                },
            };
        })
        .sort((a, b) => (a.target < b.target ? -1 : 1));
}

/**
 * What the repository's `packageBuild.assetTransform` makes of one picture.
 *
 * A picture from the package's own asset roots passes through the transform,
 * and so does a rendered icon master, so an icon is themed the same way
 * whether the package holds its file or takes it from an artwork archive. A
 * rendered image master, an image recipe's picture and a captured artwork input
 * are written as they are.
 *
 * @param {{type?: string}} record - The picture's asset record.
 * @param {object} opts
 * @param {string} opts.from - The file the picture is written from.
 * @param {boolean} opts.prepared - Whether `from` is a rendered master.
 * @param {boolean} opts.captured - Whether the bytes come from a captured
 *   artwork input.
 * @param {(sourcePath: string) => string|null|undefined} [opts.transform] -
 *   The repository's per-file transform.
 * @returns {string|null|undefined} The transformed text, or `null` or
 *   `undefined` to write the file's own bytes.
 */
export function transformedPicture(record, { from, prepared, captured, transform }) {
    if (!transform || captured || (prepared && record.type !== "icon")) return null;
    return transform(from);
}

/**
 * Stage a package's shipped pictures flat at the package root, and write the
 * package's own asset set, `asset-sets/default.json`. A picture of a picture
 * package declared under `art.packages` is staged one level down, under
 * `<icons|images>/<package>/`. Each entry of the set credits its picture's
 * creator, licence and source, and a licence text a staged picture's
 * {@link MasterCredit} names is written at its path once.
 *
 * The records are read by {@link module:engine/asset-index.collectAssetRecords},
 * so provenance resolves exactly as the content index resolves it — per file,
 * a sidecar replacing an inherited record. Any finding that walk makes stops the
 * stage before a file is copied: a package whose provenance cannot be read is
 * not one whose shipping can be decided.
 *
 * The pictures are written beside whatever a `packageBuild.assets` row already
 * put under `icons/` and `images/`; nothing there is removed. A picture whose
 * deployed path already holds a file with the bytes it would stage — after the
 * transform, when there is one — is its own earlier output and is skipped, so
 * staging twice into one directory is quiet. A file there with other bytes is a
 * finding, and no picture is written. Clearing an earlier run's pictures is the
 * stage reset's work.
 *
 * @param {object} opts - Options.
 * @param {string} opts.assetsBase - The package's asset directory, the roots'
 *   parent.
 * @param {string} opts.contentPackage - The package the trees belong to.
 * @param {string} opts.stageDir - The staged package root.
 * @param {string} opts.title - The package's manifest title, which names the
 *   set.
 * @param {(sourcePath: string) => string|null|undefined} [opts.transform] -
 *   The repository's per-file transform.
 * @param {readonly string[]} [opts.shippingLicenses] - Licences the package
 *   adds to {@link SHIPPING_LICENSES}.
 * @param {Map<string, string>} [opts.preparedMasters] - Rendered private inputs by address.
 * @param {Map<string, () => Buffer>} [opts.artSources] - Captured verified artwork by address.
 * @param {object[]} [opts.records] - Asset records for this build.
 * @param {readonly string[]} [opts.picturePackages] - The picture packages the
 *   package declares under `art.packages`.
 * @param {ReadonlyMap<string, MasterCredit>} [opts.credits] - What each master
 *   adds to its record's credit, by address.
 * @returns {{staged: object[], excluded: {record: object, reason: string}[],
 *   findings: object[], manifest: AssetSet|null}}
 *   What was staged and left out, and the findings that stopped the stage —
 *   nothing is staged when `findings` is non-empty. A package with neither
 *   picture root stages nothing and writes no asset set.
 */
export function stagePackageAssets({
    assetsBase,
    contentPackage,
    stageDir,
    title,
    transform,
    shippingLicenses = [],
    preparedMasters,
    artSources,
    records: suppliedRecords,
    picturePackages = [],
    credits,
}) {
    const findings = [];
    const hasPictures = DEPLOYED_ASSET_TYPES.some(({ root }) =>
        fs.existsSync(path.join(assetsBase, root)),
    );
    if (!hasPictures && !preparedMasters?.size && !artSources?.size)
        return { staged: [], excluded: [], findings, manifest: null };
    const records =
        suppliedRecords ?? collectAssetRecords(assetsBase, { contentPackage, problems: findings });
    if (findings.length) return { staged: [], excluded: [], findings, manifest: null };

    const { staged, excluded } = selectStagedAssets(records, shippingLicenses);
    const planned = staged.map((record) => {
        const prepared = preparedMasters?.get(record.address.canonical);
        const source = artSources?.get(record.address.canonical);
        if (artSources && !source)
            throw new Error(`artwork input is missing for ${record.address.canonical}`);
        const from = prepared ?? path.join(assetsBase, ...record.asset.path.split("/"));
        return {
            record,
            from,
            source,
            transformed: transformedPicture(record, {
                from,
                prepared: Boolean(prepared),
                captured: Boolean(source),
                transform,
            }),
            to: path.join(
                stageDir,
                .../** @type {string} */ (deployedAssetPath(record, picturePackages)).split("/"),
            ),
        };
    });
    const notices = new Map();
    for (const record of staged) {
        const notice = credits?.get(record.address.canonical)?.notice;
        if (notice) notices.set(notice.path, notice.text);
    }
    for (const [relative, text] of notices) {
        const to = path.join(stageDir, ...relative.split("/"));
        if (!fs.existsSync(to) || fs.readFileSync(to, "utf8") === text) continue;
        findings.push({
            rule: "asset.stage-conflict",
            file: to,
            severity: "error",
            message:
                `\`${relative}\` is already in the stage, copied by a \`packageBuild.assets\` row; ` +
                "the licence text of the shipped icons was not staged over it",
        });
    }
    for (const { record, from, to, transformed, source } of planned) {
        if (!fs.existsSync(to)) continue;
        const bytes =
            source ? source()
            : transformed != null ? transformed
            : fs.readFileSync(from);
        if (Buffer.from(fs.readFileSync(to)).equals(Buffer.from(bytes))) continue;
        findings.push({
            rule: "asset.stage-conflict",
            file: to,
            severity: "error",
            message:
                `\`${deployedAssetPath(record, picturePackages)}\` is already in the stage, copied by a ` +
                `\`packageBuild.assets\` row; the picture \`${path.relative(process.cwd(), from)}\` ` +
                "was not staged over it",
        });
    }
    if (findings.length) return { staged: [], excluded: [], findings, manifest: null };
    for (const { from, to, transformed, source } of planned) {
        if (fs.existsSync(to)) continue;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (source) fs.writeFileSync(to, source());
        else if (transformed != null) fs.writeFileSync(to, transformed);
        else fs.copyFileSync(from, to);
    }
    for (const [relative, text] of notices) {
        const to = path.join(stageDir, ...relative.split("/"));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, text);
    }
    const manifest = {
        name: shippedSetName(title),
        package: contentPackage,
        assets: assetsManifest(staged, stageDir, picturePackages, credits),
    };
    const setFile = path.join(stageDir, ...SHIPPED_SET_FILE.split("/"));
    fs.mkdirSync(path.dirname(setFile), { recursive: true });
    fs.writeFileSync(setFile, `${JSON.stringify(manifest, null, 4)}\n`);
    return { staged, excluded, findings, manifest };
}

/**
 * The `packageBuild.assets` rows that would stage a picture root themselves.
 *
 * The stage copies `icons/` and `images/` itself, filtered; a row copying
 * either root, a directory inside one, or a directory holding one would put
 * every file back unfiltered, so each is refused.
 *
 * @param {readonly {from: string, to: string}[]} rows - The configured rows.
 * @param {object} opts - Options.
 * @param {string} opts.rootDir - The repository root rows resolve against.
 * @param {string} opts.assetsBase - The package's asset directory.
 * @returns {{index: number, from: string, root: string}[]} One per offending
 *   row, naming the root it reaches.
 */
export function rowsStagingPictureRoots(rows, { rootDir, assetsBase }) {
    const out = [];
    rows.forEach(({ from }, index) => {
        const source = path.resolve(rootDir, from);
        for (const { root } of DEPLOYED_ASSET_TYPES) {
            const rootPath = path.resolve(assetsBase, root);
            const inside = (child, parent) => {
                const rel = path.relative(parent, child);
                return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
            };
            if (inside(source, rootPath) || inside(rootPath, source)) {
                out.push({ index, from, root: path.relative(rootDir, rootPath) });
                break;
            }
        }
    });
    return out;
}
