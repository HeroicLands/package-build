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
 * The **website image set**: every picture a package has, built under the
 * `website` image profile and written to one ZIP.
 *
 * The ZIP is `<package>-website-<version>.zip`, with a `.sha256` file beside
 * it. A release attaches both, and `cdn publish` publishes the ZIP's members
 * to the CDN. The images are not stored in git.
 *
 * **The set is the staged set, plus what the stage leaves out.** The website
 * profile allows AI masters, so the set holds every picture the package has:
 * the ones the Foundry package ships and the ones it leaves out. The bytes are
 * the bytes the Foundry stage writes (the repository's `assetTransform`
 * applied, art masters rendered by the same step). The set also holds each
 * image recipe, rendered under the `website` profile
 * ({@link module:engine/image-recipe-build}); its manifest entry names the
 * recipe and its master.
 *
 * **The ZIP holds `website-images.json` first.** It names the package and
 * version, and lists each picture's address, its path in the ZIP, its source path, its size and
 * SHA-256, and whether the Foundry package ships it. `cdn publish` builds its
 * asset set from that list, so it needs no other input.
 *
 * **The ZIP is reproducible.** Members are written in path order, with one
 * date (`SOURCE_DATE_EPOCH` when set, otherwise 1980-01-01 UTC), fixed
 * permissions and a fixed compression level. The same pictures give the same
 * bytes, so the same SHA-256, on any machine that runs the same Node.js
 * release.
 *
 * @module
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

import { ZipArchive } from "archiver";
import { unzipSync } from "fflate";

import { archiveDate } from "./archive-date.mjs";
import { cdnSetPlan, contentTypeOf, planCdnPublish, uploadBytes } from "./cdn-publish.mjs";
import { imageProfile } from "./image-profiles.mjs";

/** The member that lists the set, first in the ZIP. */
export const WEBSITE_MANIFEST = "website-images.json";

/** The profile this set is built under. */
export const WEBSITE_PROFILE = imageProfile("website");

/** The largest website ZIP `cdn publish` reads, in bytes. */
export const MAX_WEBSITE_ZIP_BYTES = 1024 * 1024 * 1024;

/** A member path: a picture root, then one or more names that do not start with a dot. */
const MEMBER_PATH = /^(icons|images)(\/[^/\\.][^/\\]*)+$/;

/**
 * Order two member paths.
 *
 * @param {{target: string}} a - A member.
 * @param {{target: string}} b - Another member.
 * @returns {number} Negative, zero or positive.
 */
const byTarget = (a, b) =>
    a.target < b.target ? -1
    : a.target > b.target ? 1
    : 0;

/**
 * The ZIP's file name.
 *
 * @param {string} contentPackage - The content package.
 * @param {string} version - The package version.
 * @returns {string} `<package>-website-<version>.zip`.
 */
export function websiteZipName(contentPackage, version) {
    return `${contentPackage}-website-${version}.zip`;
}

/**
 * One picture of the set.
 *
 * @typedef {object} WebsiteMember
 * @property {string} address - Its canonical address.
 * @property {string} target - Its path in the ZIP, `icons/<file>` or `images/<file>`.
 * @property {string} source - Its path under the package's asset directory, which notes name it by.
 * @property {Buffer} body - Its bytes.
 * @property {boolean} shipped - Whether the Foundry package ships it.
 * @property {WebsiteRecipe} [recipe] - Present when an image recipe built the
 *   picture.
 */

/**
 * The recipe that built a picture.
 *
 * @typedef {object} WebsiteRecipe
 * @property {string} address - The recipe's image address.
 * @property {string|null} master - A composed recipe's master, as
 *   `<repository path>#sha256:<digest>`; `null` for a drawn recipe.
 */

/**
 * The pictures of the website set.
 *
 * @param {Omit<Parameters<typeof planCdnPublish>[0], "host"|"setFile"|"setName"> & {recipes?: readonly WebsiteRecipe[]}} opts -
 *   What {@link planCdnPublish} takes, less the CDN host and set file, which the
 *   ZIP does not use.
 *   Also `recipes`, the image recipes of the package, whose records `records`
 *   must hold. A recipe's picture is in the set when `preparedMasters` holds its
 *   rendered file, and the Foundry package ships it only when its `profiles`
 *   include `foundry`.
 * @returns {{findings: object[], members: WebsiteMember[]}} The members in path
 *   order, or the findings that stop the build.
 */
export function planWebsiteImages({ recipes = [], ...opts }) {
    if (recipes.length && !opts.records)
        throw new Error("the recipes' pictures need the records that stand for them");
    const byAddress = new Map(recipes.map((recipe) => [recipe.address, recipe]));
    const plan = planCdnPublish({
        ...opts,
        records: opts.records?.filter(
            (record) =>
                !byAddress.has(record.address.canonical) ||
                opts.preparedMasters?.has(record.address.canonical),
        ),
        host: "https://website.invalid",
        setFile: "website.json",
        setName: "website",
    });
    if (plan.findings.length) return { findings: plan.findings, members: [] };
    const members = plan.uploads
        .map((upload) => {
            const recipe = byAddress.get(upload.address);
            return {
                address: upload.address,
                target: upload.target,
                source: upload.record.asset.path,
                body: uploadBytes(upload),
                shipped: upload.shipped && (!recipe || recipe.profiles.includes("foundry")),
                ...(recipe ?
                    {
                        recipe: {
                            address: recipe.address,
                            master: recipe.master?.reference ?? null,
                        },
                    }
                :   {}),
            };
        })
        .sort(byTarget);
    return { findings: [], members };
}

/**
 * The manifest member's bytes.
 *
 * @param {object} opts
 * @param {string} opts.contentPackage - The content package.
 * @param {string} opts.version - The package version.
 * @param {readonly WebsiteMember[]} opts.members - The pictures, in path order.
 * @returns {Buffer} The JSON document.
 */
function manifestBytes({ contentPackage, version, members }) {
    const manifest = {
        package: contentPackage,
        version,
        profile: WEBSITE_PROFILE.name,
        assets: members.map((member) => ({
            address: member.address,
            target: member.target,
            source: member.source,
            size: member.body.length,
            sha256: createHash("sha256").update(member.body).digest("hex"),
            shipped: member.shipped,
            ...(member.recipe ? { recipe: member.recipe } : {}),
        })),
    };
    return Buffer.from(`${JSON.stringify(manifest, null, 4)}\n`, "utf8");
}

/**
 * Write the website ZIP and its checksum file.
 *
 * Waits for the output stream to close before returning, so the checksum is
 * of the finished file.
 *
 * @param {object} opts
 * @param {string} opts.contentPackage - The content package.
 * @param {string} opts.version - The package version.
 * @param {readonly WebsiteMember[]} opts.members - The pictures.
 * @param {string} opts.outDir - The directory to write into.
 * @returns {Promise<{zip: string, sha256File: string, sha256: string, bytes: number}>}
 *   The two files written, the digest and the ZIP's size.
 */
export async function writeWebsiteZip({ contentPackage, version, members, outDir }) {
    const sorted = [...members].sort(byTarget);
    for (const member of sorted) {
        if (!MEMBER_PATH.test(member.target))
            throw new Error(`\`${member.target}\` is not a picture path for the website set`);
    }
    await fsp.mkdir(outDir, { recursive: true });
    const name = websiteZipName(contentPackage, version);
    const zip = path.join(outDir, name);
    const output = fs.createWriteStream(zip);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const closed = new Promise((resolve, reject) => {
        output.on("close", resolve);
        output.on("error", reject);
        archive.on("error", reject);
        archive.on("warning", reject);
    });
    archive.pipe(output);
    const date = archiveDate();
    archive.append(manifestBytes({ contentPackage, version, members: sorted }), {
        name: WEBSITE_MANIFEST,
        date,
        mode: 0o644,
    });
    for (const member of sorted) {
        archive.append(member.body, { name: member.target, date, mode: 0o644 });
    }
    await archive.finalize();
    await closed;
    const bytes = await fsp.readFile(zip);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const sha256File = `${zip}.sha256`;
    await fsp.writeFile(sha256File, `${sha256}  ${name}\n`);
    return { zip, sha256File, sha256, bytes: bytes.length };
}

/**
 * Check a ZIP's bytes against its checksum file's text.
 *
 * @param {Buffer} bytes - The ZIP.
 * @param {string} checksumText - The `.sha256` file's text, `<digest>  <name>`.
 * @param {string} name - The ZIP's file name.
 * @throws {Error} When the file names another archive or another digest.
 */
export function verifyWebsiteChecksum(bytes, checksumText, name) {
    const match = /^([0-9a-f]{64}) {2}(.+)\n?$/.exec(checksumText);
    if (!match) throw new Error(`the checksum file for ${name} is not \`<sha256>  <name>\``);
    if (match[2] !== name) {
        throw new Error(`the checksum file names \`${match[2]}\`, not \`${name}\``);
    }
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== match[1]) {
        throw new Error(`${name} does not match its checksum file: it hashes to ${digest}`);
    }
}

/**
 * Read a website ZIP.
 *
 * @param {Buffer} bytes - The ZIP.
 * @param {string} contentPackage - The package the set must belong to.
 * @returns {{version: string, members: WebsiteMember[]}} The pictures in path order.
 * @throws {Error} When the ZIP is not a website set for the package: no
 *   manifest, another package, a member the manifest does not list, a listed
 *   member that is missing, or a member whose size or digest differs.
 */
export function readWebsiteZip(bytes, contentPackage) {
    if (bytes.length > MAX_WEBSITE_ZIP_BYTES)
        throw new Error(`the website ZIP is larger than ${MAX_WEBSITE_ZIP_BYTES} bytes`);
    let entries;
    try {
        entries = unzipSync(new Uint8Array(bytes));
    } catch (cause) {
        throw new Error(`the website ZIP cannot be read: ${cause.message}`);
    }
    const raw = entries[WEBSITE_MANIFEST];
    if (!raw) throw new Error(`the website ZIP has no ${WEBSITE_MANIFEST}`);
    let manifest;
    try {
        manifest = JSON.parse(Buffer.from(raw).toString("utf8"));
    } catch (cause) {
        throw new Error(`${WEBSITE_MANIFEST} is not JSON: ${cause.message}`);
    }
    if (manifest?.package !== contentPackage) {
        throw new Error(
            `the website ZIP is for package \`${manifest?.package}\`, not \`${contentPackage}\``,
        );
    }
    if (typeof manifest.version !== "string" || !Array.isArray(manifest.assets))
        throw new Error(`${WEBSITE_MANIFEST} has no version or no asset list`);
    const listed = new Set();
    const members = [];
    for (const asset of manifest.assets) {
        const target = String(asset?.target);
        if (!MEMBER_PATH.test(target))
            throw new Error(`${WEBSITE_MANIFEST} lists \`${target}\`, which is not a picture path`);
        if (listed.has(target)) throw new Error(`${WEBSITE_MANIFEST} lists \`${target}\` twice`);
        listed.add(target);
        const data = entries[target];
        if (!data) throw new Error(`the website ZIP is missing \`${target}\`, which it lists`);
        const body = Buffer.from(data);
        if (
            body.length !== asset.size ||
            createHash("sha256").update(body).digest("hex") !== asset.sha256
        )
            throw new Error(`\`${target}\` in the website ZIP differs from what it lists`);
        if (
            typeof asset.address !== "string" ||
            typeof asset.source !== "string" ||
            typeof asset.shipped !== "boolean"
        )
            throw new Error(
                `${WEBSITE_MANIFEST} lists \`${target}\` without an address, source or flag`,
            );
        const recipe = asset.recipe;
        if (
            recipe !== undefined &&
            (typeof recipe?.address !== "string" ||
                !(recipe.master === null || typeof recipe.master === "string"))
        )
            throw new Error(
                `${WEBSITE_MANIFEST} lists \`${target}\` with a recipe that has no address or master`,
            );
        members.push({
            address: asset.address,
            target,
            source: asset.source,
            body,
            shipped: asset.shipped,
            ...(recipe ? { recipe: { address: recipe.address, master: recipe.master } } : {}),
        });
    }
    for (const name of Object.keys(entries)) {
        if (name !== WEBSITE_MANIFEST && !listed.has(name)) {
            throw new Error(
                `the website ZIP holds \`${name}\`, which ${WEBSITE_MANIFEST} does not list`,
            );
        }
    }
    members.sort(byTarget);
    return { version: manifest.version, members };
}

/**
 * The CDN plan for a website ZIP: its members, and the set file for those the
 * Foundry package leaves out.
 *
 * Each upload's `record` is a stand-in of the shape the note checks read, with
 * the address and the path notes name the picture by.
 *
 * @param {object} opts
 * @param {readonly WebsiteMember[]} opts.members - From {@link readWebsiteZip}.
 * @param {string} opts.contentPackage - The content package.
 * @param {string} opts.host - `site.assets`.
 * @param {string} opts.setFile - The set file's name.
 * @param {string} opts.setName - The set's display name.
 * @returns {import("./cdn-publish.mjs").CdnPlan} The plan, with no findings.
 */
export function planCdnFromWebsite({ members, contentPackage, host, setFile, setName }) {
    const cdnRoot = `${host.replace(/\/+$/, "")}/${contentPackage}/`;
    const records = members.map((member) => ({
        address: { canonical: member.address },
        asset: { path: member.source },
    }));
    const uploads = members
        .map((member, index) => ({
            record: records[index],
            address: member.address,
            target: member.target,
            key: `${contentPackage}/${member.target}`,
            body: member.body,
            size: member.body.length,
            contentType: contentTypeOf(member.target),
            shipped: member.shipped,
        }))
        .sort((a, b) => (a.key < b.key ? -1 : 1));
    return {
        findings: [],
        records,
        uploads,
        set: cdnSetPlan({ uploads, cdnRoot, contentPackage, setFile, setName }),
        cdnRoot,
    };
}
