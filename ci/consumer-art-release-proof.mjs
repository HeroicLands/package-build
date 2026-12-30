/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";

const repository = "HeroicLands/art";
const maxReleaseBytes = 8 * 1024 ** 3;
const maxPartsListBytes = 1024 ** 2;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Build a child environment whose download cache is the scratch `cacheHome`.
 * The engine reads `PACKAGE_BUILD_CACHE_DIR` before `XDG_CACHE_HOME`, so the
 * inherited shared-cache variable is removed along with the XDG override.
 */
export function isolatedCacheEnv(parent, cacheHome) {
    const env = { ...parent, XDG_CACHE_HOME: cacheHome };
    delete env.PACKAGE_BUILD_CACHE_DIR;
    return env;
}

/** Compare a public derivative with the rights retained from its released master. */
export function assertDerivativeRights(rightsByAddress, address, rights) {
    assert.ok(rightsByAddress.has(address), `${address}: released master is missing`);
    assert.equal(
        rights,
        rightsByAddress.get(address),
        `${address}: derivative rights differ from its master`,
    );
}

const prefixPattern = /^[a-z0-9]+$/;
const masterMember =
    /^assets\/masters\/(?:ai|non-ai)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:png|svg)$/;
const vendoredMember =
    /^assets\/vendor\/game-icons\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const masterReferencePattern = /^assets\/masters\/[^#]+#sha256:[0-9a-f]{64}$/;

/**
 * Sort one archive part's members. A part holds `CATALOG.md`, masters at their
 * repository paths under `assets/masters/ai/` or `assets/masters/non-ai/`, and
 * files of the vendored Game-Icons directory under `assets/vendor/game-icons/`.
 * Any other member fails the proof.
 * @param {string} name Archive part name.
 * @param {{name: string, bytes: number, sha256: string}[]} inventory Archive entries.
 * @returns {{catalogs: number, masters: {name: string, bytes: number, sha256: string}[]}} The part's `CATALOG.md` count and its masters.
 */
export function artworkMembers(name, inventory) {
    assert.ok(inventory.length <= 10000, `${name}: too many archive members`);
    let catalogs = 0;
    const masters = [];
    for (const entry of inventory) {
        if (entry.name === "CATALOG.md") catalogs++;
        else if (masterMember.test(entry.name)) masters.push(entry);
        else
            assert.ok(
                vendoredMember.test(entry.name),
                `${name}: ${entry.name} is not CATALOG.md, a master under assets/masters/ or a vendored icon file`,
            );
    }
    return { catalogs, masters };
}

/**
 * Check the members of every archive part together: the release holds one
 * `CATALOG.md` and at least one master.
 * @param {{name: string, inventory: {name: string, bytes: number, sha256: string}[]}[]} parts One entry per archive part, in release order.
 * @returns {{name: string, bytes: number, sha256: string, archive: string}[]} Every master, with the part that holds it.
 */
export function releaseMasters(parts) {
    let catalogs = 0;
    const masters = [];
    for (const part of parts) {
        const sorted = artworkMembers(part.name, part.inventory);
        catalogs += sorted.catalogs;
        masters.push(...sorted.masters.map((entry) => ({ archive: part.name, ...entry })));
    }
    assert.equal(catalogs, 1, "a release holds one CATALOG.md");
    assert.ok(masters.length > 0, "the release holds no master under assets/masters/");
    return masters;
}

/**
 * The name every archive of a release starts with, read from an archive name of
 * the form `<prefix>-originals-<version>[-part<n>of<m>].zip`. The prefix is
 * lowercase letters and digits, such as `art`.
 * @param {string} archive An archive asset name.
 * @returns {string} The prefix.
 */
export function archivePrefix(archive) {
    const match = /^([^-]+)-originals-/.exec(archive);
    assert.ok(
        match && prefixPattern.test(match[1]),
        `${archive}: an archive is named <prefix>-originals-<version>.zip with a prefix of lowercase letters and digits`,
    );
    return match[1];
}

/** Native coordinates of one release asset. */
const pin = (asset) => ({
    id: asset.id,
    name: asset.name,
    url: asset.browser_download_url,
    sha256: asset.digest.slice(7),
    bytes: asset.size,
});

/**
 * Validate the complete published asset set without guessing any digest: ZIP/checksum
 * pairs, and the `<prefix>-originals-<version>-parts.json` list of a split release.
 */
function releaseAssets(release, assets, tag) {
    assert.match(tag, /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
    assert.equal(release.tag_name, tag, "release tag differs from the requested pin");
    assert.equal(release.draft, false, "a draft is not a published release");
    assert.ok(Number.isSafeInteger(release.id) && release.id > 0);
    assert.ok(
        typeof release.published_at === "string" &&
            Number.isFinite(Date.parse(release.published_at)),
    );
    assert.equal(release.html_url, `https://github.com/${repository}/releases/tag/${tag}`);
    assert.ok(Array.isArray(assets) && assets.length > 0 && assets.length <= 66);
    const names = new Map();
    const ids = new Set();
    for (const asset of assets) {
        assert.ok(
            Number.isSafeInteger(asset.id) && asset.id > 0 && !ids.has(asset.id),
            "duplicate or invalid release asset ID",
        );
        ids.add(asset.id);
        assert.equal(typeof asset.name, "string");
        assert.ok(!names.has(asset.name), "duplicate release asset name");
        assert.equal(asset.state, "uploaded", "release asset is incomplete");
        assert.match(
            asset.digest ?? "",
            /^sha256:[0-9a-f]{64}$/,
            "native GitHub SHA-256 is required",
        );
        assert.ok(
            Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= 2_000_000_000,
        );
        assert.equal(
            asset.browser_download_url,
            `https://github.com/${repository}/releases/download/${tag}/${asset.name}`,
        );
        names.set(asset.name, asset);
    }
    const zipNames = [...names.keys()].filter((name) => name.endsWith(".zip"));
    assert.ok(zipNames.length > 0, "release requires exactly ZIP/checksum pairs");
    const prefix = archivePrefix(zipNames[0]);
    const base = `${prefix}-originals-${tag.slice(1)}`;
    const listName = `${base}-parts.json`;
    for (const name of names.keys())
        assert.ok(
            name.endsWith(".zip") || name.endsWith(".zip.sha256") || name === listName,
            `${name}: release asset is not a ZIP, a ZIP checksum or the parts list`,
        );
    for (const name of zipNames)
        assert.ok(names.has(`${name}.sha256`), `${name}: ZIP has no checksum`);
    for (const name of names.keys())
        if (name.endsWith(".zip.sha256"))
            assert.ok(names.has(name.slice(0, -".sha256".length)), `${name}: checksum has no ZIP`);
    const listed = names.has(listName);
    assert.ok(
        assets.length - (listed ? 1 : 0) === zipNames.length * 2,
        "release requires exactly ZIP/checksum pairs",
    );
    assert.ok(zipNames.length <= 32, "release exceeds 32 ZIP/checksum pairs");
    const single = zipNames.length === 1 && zipNames[0] === `${base}.zip`;
    const ordered =
        single ? zipNames : (
            Array.from(
                { length: zipNames.length },
                (_, i) => `${base}-part${i + 1}of${zipNames.length}.zip`,
            )
        );
    if (!single)
        assert.ok(zipNames.length > 1, `${zipNames[0]}: a single ZIP uses the unsuffixed name`);
    for (const name of zipNames)
        assert.ok(ordered.includes(name), `${name}: release part is mixed or nonsequential`);
    assert.equal(
        listed,
        !single,
        single ?
            `${listName}: a single-ZIP release has no parts list`
        :   `${listName}: a split release requires its parts list`,
    );
    let total = 0;
    const archives = ordered.map((name) => {
        const archive = names.get(name);
        const checksum = names.get(`${name}.sha256`);
        assert.ok(archive && checksum, "release parts are missing, mixed or nonsequential");
        assert.ok(checksum.size <= 1024, "checksum sidecar exceeds its limit");
        total += archive.size;
        assert.ok(total <= maxReleaseBytes, "release exceeds the proof byte budget");
        return { ...pin(archive), checksum: pin(checksum) };
    });
    let parts = null;
    if (listed) {
        const list = names.get(listName);
        assert.ok(list.size <= maxPartsListBytes, `${listName}: parts list exceeds its limit`);
        parts = pin(list);
    }
    return { archives, parts, prefix };
}

/**
 * Check a split release's parts list against its archives: it names the
 * release's version and lists every part in order with its native SHA-256.
 * @param {{version?: unknown, parts?: unknown}} list The parsed parts list.
 * @param {{name: string, sha256: string}[]} archives The ordered archive pins.
 * @param {string} tag The release tag.
 */
export function assertPartsList(list, archives, tag) {
    assert.equal(list?.version, tag.slice(1), "the parts list names another version");
    assert.ok(
        Array.isArray(list.parts) && list.parts.length === archives.length,
        "the parts list does not list every part",
    );
    list.parts.forEach((part, i) => {
        assert.equal(
            part?.file,
            archives[i].name,
            `the parts list names ${part?.file} where the release has ${archives[i].name}`,
        );
        assert.equal(
            part.sha256,
            archives[i].sha256,
            `${archives[i].name}: the parts list states another SHA-256`,
        );
    });
}

/**
 * The `art` configuration the proof gives the consumer: the release's archive
 * pins. The masters carry no address, so any consumer names them by repository
 * path.
 * @param {{archives: {url: string, sha256: string}[]}} release The release pins.
 * @param {(url: string) => string} [transport] Maps a release URL to the URL fetched.
 * @returns {{archives: {url: string, sha256: string}[]}} The configuration.
 */
export function releaseArt({ archives }, transport = (url) => url) {
    return { archives: archives.map(({ url, sha256 }) => ({ url: transport(url), sha256 })) };
}

/** Select the prefix every archive name of the release starts with. */
export function releasePrefix(release, assets, tag) {
    return releaseAssets(release, assets, tag).prefix;
}

/** Select the ordered archive pins; the parts list is not an archive. */
export function releaseArchives(release, assets, tag) {
    return releaseAssets(release, assets, tag).archives;
}

/** Select the parts list pin, or null when the release is a single ZIP. */
export function releaseParts(release, assets, tag) {
    return releaseAssets(release, assets, tag).parts;
}

/**
 * Pin the release identity, ordered native archive digests and any parts list
 * independently of its tag.
 */
export function releaseDigest(release, archives, parts = null) {
    return hash(
        JSON.stringify({
            repository,
            tag: release.tag_name,
            id: release.id,
            publishedAt: release.published_at,
            archives,
            ...(parts ? { parts } : {}),
        }),
    );
}

/**
 * Compare one indexed picture with the released master it draws on. An icon
 * master's row carries the master's own credit, licence, AI status and
 * alternative. A composed recipe's row carries the master's AI status and
 * lists every creator the master names.
 * @param {string} address The indexed picture's address.
 * @param {{attribution: string[], ai: boolean, license?: string, nonAiAlternative?: string|null}} indexed The indexed asset, its alternative rendered.
 * @param {{attribution: string[], ai: boolean, license?: string, nonAiAlternative?: string|null}} expected What the master's embedded metadata gives.
 * @param {"icon"|"recipe"} kind How the picture draws on the master.
 */
export function assertMasterCredit(address, indexed, expected, kind) {
    assert.equal(indexed.ai, expected.ai, `${address}: indexed ai differs from its master`);
    if (kind === "recipe") {
        for (const creator of expected.attribution)
            assert.ok(
                indexed.attribution.includes(creator),
                `${address}: indexed attribution omits the master's creator ${creator}`,
            );
        return;
    }
    assert.deepEqual(
        indexed.attribution,
        expected.attribution,
        `${address}: indexed attribution differs from its master`,
    );
    assert.equal(
        indexed.license,
        expected.license,
        `${address}: indexed license differs from its master`,
    );
    assert.equal(
        indexed.nonAiAlternative,
        expected.nonAiAlternative,
        `${address}: indexed alternative differs from its master`,
    );
}

/** Map a CI fixture to verified loopback HTTPS; real runs have no source override. */
function fixtureSource(origin) {
    const parsed = new URL(origin);
    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hostname, "127.0.0.1");
    assert.equal(parsed.origin, origin);
    assert.equal(parsed.username, "");
    assert.equal(parsed.password, "");
    const transport = (url) => {
        const remote = new URL(url);
        assert.ok(["api.github.com", "github.com"].includes(remote.hostname));
        return origin + remote.pathname + remote.search;
    };
    return { json: (url) => githubJson(transport(url)), transport };
}

/** Read bounded GitHub metadata anonymously, preserving TLS and redirect restrictions. */
async function githubJson(url) {
    const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: { Accept: "application/vnd.github+json" },
    });
    assert.ok(
        response.ok && response.body,
        `GitHub release metadata returned HTTP ${response.status}`,
    );
    let size = 0;
    const chunks = [];
    try {
        for await (const chunk of response.body) {
            size += chunk.length;
            assert.ok(size <= 2 * 1024 * 1024, "GitHub release metadata exceeds its limit");
            chunks.push(chunk);
        }
    } finally {
        if (!response.body.locked) await response.body.cancel().catch(() => {});
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function fileHash(file) {
    const stat = fs.lstatSync(file);
    assert.ok(stat.isFile() && !stat.isSymbolicLink(), "proof input must be a regular file");
    const digest = createHash("sha256");
    for await (const chunk of fs.createReadStream(file)) digest.update(chunk);
    return digest.digest("hex");
}

function files(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        assert.ok(!entry.isSymbolicLink(), "proof tree contains a symbolic link");
        const file = path.join(directory, entry.name);
        return (
            entry.isDirectory() ? files(file)
            : entry.isFile() ? [file]
            : []
        );
    });
}

/** Make every directory of a tree writable, so the read-only expanded archives can be removed. */
function writableTree(target) {
    const info = fs.lstatSync(target, { throwIfNoEntry: false });
    if (!info?.isDirectory()) return;
    fs.chmodSync(target, 0o700);
    for (const entry of fs.readdirSync(target, { withFileTypes: true }))
        if (entry.isDirectory()) writableTree(path.join(target, entry.name));
}

/** Clear generated data while retaining only materialized dependency inputs. */
export function clearOutputs(consumer) {
    const build = path.join(consumer, "build");
    if (!fs.existsSync(build)) return;
    for (const name of fs.readdirSync(build))
        if (name !== "cache") fs.rmSync(path.join(build, name), { recursive: true, force: true });
    const cache = path.join(build, "cache");
    if (fs.existsSync(cache))
        for (const name of fs.readdirSync(cache))
            if (!["foreign", "metadata", "navigation"].includes(name))
                fs.rmSync(path.join(cache, name), { recursive: true, force: true });
}

/** Execute the existing Thalorna build against an actual published artwork release. */
export async function proveRelease({ fixture } = {}) {
    assert.ok(
        process.env.GITHUB_ACTIONS === "true" || process.env.GITEA_ACTIONS === "true",
        "CI only",
    );
    assert.ok(path.isAbsolute(process.env.RUNNER_TEMP ?? ""), "RUNNER_TEMP is required");
    assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, "0", "TLS verification is required");
    assert.match(process.env.CANDIDATE_SHA ?? "", /^[0-9a-f]{40}$/);
    assert.match(process.env.CONSUMER_SHA ?? "", /^[0-9a-f]{40}$/);
    const tag = process.env.ART_RELEASE_TAG ?? "";
    assert.match(tag, /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
    const checkout = path.resolve(path.dirname(import.meta.filename), "..");
    const proof = fixture?.proof ?? path.join(process.env.RUNNER_TEMP, "consumer-proof");
    assert.ok(path.isAbsolute(proof));
    const upstream =
        fixture ? fixtureSource(fixture.origin) : { json: githubJson, transport: (url) => url };
    assert.match(
        process.env.ART_RELEASE_SHA256 ?? "",
        /^[0-9a-f]{64}$/,
        "an expected release SHA-256 is required",
    );
    // The total deadline includes both builds, metadata, inventory and output verification.
    const deadline = Date.now() + 150 * 60 * 1000;
    const remaining = () => {
        const milliseconds = deadline - Date.now();
        assert.ok(milliseconds > 0, "release proof exceeds its total time budget");
        return milliseconds;
    };
    const consumer = fs.realpathSync(path.join(proof, "source"));
    const evidence = path.join(proof, fixture ? "fixture-evidence" : "art-release-evidence");
    const git = (cwd, ...args) =>
        execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    assert.equal(git(checkout, "rev-parse", "HEAD").trim(), process.env.CANDIDATE_SHA);
    const source = fixture?.source ?? path.join(checkout, "consumer-proof-consumer");
    assert.equal(git(source, "rev-parse", "HEAD").trim(), process.env.CONSUMER_SHA);
    const requireConsumer = createRequire(path.join(consumer, "package.json"));
    const installed = path.dirname(
        requireConsumer.resolve("@heroiclands/package-build/package.json"),
    );
    assert.ok(
        installed.startsWith(consumer + path.sep),
        "candidate must be installed inside the isolated consumer",
    );
    const requireCandidate = createRequire(path.join(installed, "package.json"));
    const YAML = requireCandidate("yaml");
    const moduleAt = (name) => import(pathToFileURL(path.join(installed, "engine", name)).href);
    const { downloadCached, downloadVerified } = await moduleAt("download-cache.mjs");
    const { expandedArchiveName, openArtArchive } = await moduleAt("art-archive.mjs");
    const { collectArtMasters, masterAssetRecords } = await moduleAt("art-masters.mjs");
    const { inspectPublicDerivative } = await moduleAt("art-public-derivative.mjs");
    const { decodeIndexAddresses } = await moduleAt("note-addresses.mjs");
    const { readCanonicalKey, renderAddress } = await moduleAt("address.mjs");
    const { provenanceAi } = await moduleAt("art-provenance-core.mjs");
    const { masterReference } = await moduleAt("art-master-identity.mjs");
    const { loadImageRecipes } = await moduleAt("image-recipes.mjs");
    const release = await upstream.json(
        `https://api.github.com/repos/${repository}/releases/tags/${tag}`,
    );
    assert.ok(Number.isSafeInteger(release.id) && release.id > 0);
    const assets = [];
    for (let page = 1; ; page++) {
        assert.ok(page <= 2, "release asset pagination exceeds its limit");
        const batch = await upstream.json(
            `https://api.github.com/repos/${repository}/releases/${release.id}/assets?per_page=100&page=${page}`,
        );
        assert.ok(Array.isArray(batch) && batch.length <= 100);
        assets.push(...batch);
        if (batch.length < 100) break;
    }
    const { archives, parts: partsList, prefix } = releaseAssets(release, assets, tag);
    const releaseSha256 = releaseDigest(release, archives, partsList);
    assert.equal(
        releaseSha256,
        process.env.ART_RELEASE_SHA256,
        "release differs from its expected digest pin",
    );
    const configFile = path.join(consumer, "package-build.config.yaml");
    const originalConfig = fs.readFileSync(configFile);
    const config = YAML.parse(originalConfig.toString("utf8"));
    assert.equal(config.contentPackage, "thalorna");
    const consumerPackage = config.contentPackage;
    const art = releaseArt({ archives }, upstream.transport);
    const configMode = config.art === undefined ? "overlaid" : "declared";
    if (configMode === "declared")
        assert.deepEqual(
            config.art,
            art,
            "declared artwork must exactly match the complete release pins",
        );
    const tracked = git(source, "ls-files", "-z").split("\0").filter(Boolean);
    assert.ok(tracked.length <= 50000, "consumer source exceeds the proof file budget");
    const baseline = new Map();
    for (const file of tracked) baseline.set(file, await fileHash(path.join(consumer, file)));
    const workingDigest = hash(JSON.stringify([...baseline]));
    const gitTreeSha256 = hash(git(source, "ls-tree", "-rz", "HEAD"));
    const overlaidConfig =
        configMode === "declared" ? originalConfig : (
            Buffer.from(originalConfig.toString("utf8") + "\n" + YAML.stringify({ art }))
        );
    assert.deepEqual(YAML.parse(overlaidConfig.toString("utf8")), { ...config, art });
    const scratch = fs.mkdtempSync(path.join(proof, "real-art-release-"));
    const cacheHome = path.join(scratch, "cache");
    const cache = path.join(cacheHome, "heroiclands/downloads");
    const temp = path.join(scratch, "tmp");
    fs.mkdirSync(temp);
    const network = path.join(scratch, "network.json");
    const requestsFile = path.join(scratch, "requests.jsonl");
    fs.writeFileSync(requestsFile, "");
    const preload = pathToFileURL(path.join(checkout, "ci/consumer-art-release-network.mjs")).href;
    const env = {
        ...isolatedCacheEnv(process.env, cacheHome),
        TMPDIR: temp,
        PACKAGE_BUILD_CONFIG: configFile,
        ART_RELEASE_PROOF_NETWORK: network,
        NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${preload}`,
    };
    let child;
    let cancelled = false;
    const kill = () => {
        if (!child?.pid) return;
        try {
            process.kill(-child.pid, "SIGKILL");
        } catch (error) {
            if (error.code !== "ESRCH") throw error;
        }
    };
    const cancel = () => {
        cancelled = true;
        kill();
    };
    const deadlineTimer = setTimeout(cancel, remaining());
    process.once("SIGTERM", cancel);
    process.once("SIGINT", cancel);
    const runBuild = async (phase) => {
        assert.ok(!cancelled, "proof cancelled");
        fs.writeFileSync(
            network,
            JSON.stringify({ phase, urls: art.archives.map((a) => a.url), log: requestsFile }),
        );
        await new Promise((resolve, reject) => {
            child = spawn("npm", ["run", "build:db"], {
                cwd: consumer,
                env,
                stdio: "inherit",
                detached: true,
            });
            const timer = setTimeout(kill, Math.min(60 * 60 * 1000, remaining()));
            child.once("error", (error) => {
                clearTimeout(timer);
                child = undefined;
                reject(error);
            });
            child.once("close", (code, signal) => {
                clearTimeout(timer);
                child = undefined;
                if (code === 0 && !signal && !cancelled) resolve();
                else
                    reject(
                        new Error(`${phase} consumer build failed: exit=${code}, signal=${signal}`),
                    );
            });
        });
    };
    const requests = () =>
        fs.readFileSync(requestsFile, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
    const assertSources = async (overlay = true) => {
        for (const [file, digest] of baseline)
            assert.equal(
                await fileHash(path.join(consumer, file)),
                overlay && file === "package-build.config.yaml" ? hash(overlaidConfig) : digest,
                `consumer source changed: ${file}`,
            );
    };
    const assertClean = () => {
        assert.ok(
            !fs
                .readdirSync(cache)
                .some((name) => /^\.(?:art-expand-|art-scratch-|download-)/u.test(name)),
            "archive extraction or download temporary files leak",
        );
    };
    const expandedDirectory = (archive) =>
        path.join(cache, expandedArchiveName(upstream.transport(archive.url), archive.sha256));
    const cachedFiles = async () => {
        for (const archive of archives) {
            assert.ok(!fs.existsSync(path.join(cache, archive.sha256)), "a cached ZIP remains");
            const marker = JSON.parse(
                fs.readFileSync(path.join(expandedDirectory(archive), "complete.json"), "utf8"),
            );
            assert.equal(
                marker.sha256,
                archive.sha256,
                "expanded archive differs from its native digest",
            );
        }
    };
    // The cache keeps no ZIP, so the proof downloads its own copy to inventory.
    const inventoryFiles = new Map();
    const inventoryDirectory = path.join(scratch, "inventory");
    fs.mkdirSync(inventoryDirectory);
    let originals;
    let identified;
    let iconExpected;
    let rightsByAddress;
    let recipeMasters;
    const indexFile = path.join(consumer, `build/content-index/${consumerPackage}-metadata.jsonl`);
    const readRows = async () => {
        assert.ok(
            fs.statSync(indexFile).size <= 512 * 1024 * 1024,
            "consumer index exceeds proof limit",
        );
        const rows = new Map();
        const lines = createInterface({
            input: fs.createReadStream(indexFile),
            crlfDelay: Infinity,
        });
        for await (const line of lines) {
            if (!line.trim()) continue;
            const record = decodeIndexAddresses(JSON.parse(line), { package: consumerPackage });
            if (record.asset) {
                const address = renderAddress(record.address.canonical);
                assert.ok(!rows.has(address), "duplicate indexed artwork identity");
                rows.set(address, record);
            }
        }
        return rows;
    };
    /** The released master an indexed icon names as its source, by master reference. */
    const masterSource = (record) =>
        (
            typeof record.asset.source === "string" &&
            masterReferencePattern.test(record.asset.source)
        ) ?
            record.asset.source
        :   null;
    // Credit and AI status come from each master's embedded metadata: an icon
    // master's row names the master as its source, and a composed recipe's row
    // stands for the recipe that names the master.
    const inspectOutputs = async () => {
        const byAddress = await readRows();
        const drawn = [];
        for (const [address, indexed] of byAddress) {
            const source = masterSource(indexed);
            if (!source) continue;
            assert.ok(
                identified.has(source),
                `${address}: indexed source ${source} names no released master`,
            );
            const expected = iconExpected.get(address);
            assert.ok(expected, `${address}: indexed source names a master that is not its icon`);
            assert.equal(
                indexed.asset.path,
                expected.path,
                `${address}: indexed path differs from its master`,
            );
            drawn.push({ address, indexed, expected, kind: "icon" });
        }
        for (const [address, master] of recipeMasters) {
            const indexed = byAddress.get(address);
            assert.ok(indexed, `released artwork is absent from the index: ${address}`);
            drawn.push({
                address,
                indexed,
                expected: {
                    attribution: master.record.creator ?? [],
                    ai: provenanceAi(master.record) === true,
                },
                kind: "recipe",
            });
        }
        assert.ok(drawn.length > 0, "no indexed picture draws on a released master");
        const staged = new Map();
        const outputs = [];
        for (const { address, indexed, expected, kind } of drawn) {
            const alternative =
                indexed.asset.nonAiAlternative ?
                    renderAddress(indexed.asset.nonAiAlternative)
                :   null;
            assertMasterCredit(
                address,
                {
                    attribution: indexed.asset.attribution,
                    ai: indexed.asset.ai,
                    license: indexed.asset.license,
                    nonAiAlternative: alternative,
                },
                expected,
                kind,
            );
            for (const key of ["prompt", "generator", "processing", "composition", "formerNames"])
                assert.equal(
                    indexed.asset[key],
                    undefined,
                    `${address}: private provenance in public index`,
                );
            const file = path.join(consumer, "build/stage", indexed.asset.path);
            if (indexed.asset.ai === true) {
                assert.ok(!fs.existsSync(file), "AI original is present in the Foundry stage");
                if (kind === "icon")
                    assert.ok(
                        alternative && byAddress.get(alternative)?.asset.ai === false,
                        "AI artwork requires its declared non-AI alternative",
                    );
                continue;
            }
            assert.equal(indexed.asset.ai, false, "released artwork requires explicit AI status");
            assert.ok(
                fs.existsSync(file),
                `${address}: non-AI artwork is absent from the Foundry stage`,
            );
            const bytes = fs.readFileSync(file);
            const format =
                indexed.asset.path.endsWith(".jpg") ?
                    "jpeg"
                :   path.extname(indexed.asset.path).slice(1);
            if (kind === "icon") {
                const output = inspectPublicDerivative(indexed.asset.path, bytes, consumerPackage);
                assert.equal(output.metadata.address, address);
                assert.equal(output.metadata.ai, false);
                assert.deepEqual(output.metadata.creator, indexed.asset.attribution);
                assertDerivativeRights(rightsByAddress, address, output.metadata.rights);
                assert.equal(output.format, format);
            }
            staged.set(`modules/${consumerPackage}/${indexed.asset.path}`, address);
            outputs.push({ address, path: indexed.asset.path, format, sha256: hash(bytes) });
        }
        const packs = {};
        const references = [];
        for (const pack of config.packs) {
            const json = files(path.join(consumer, "build/packs-json", pack.name)).filter((file) =>
                file.endsWith(".json"),
            );
            assert.ok(json.length, `${pack.name}: no compiled documents`);
            for (const file of json) {
                const doc = JSON.parse(fs.readFileSync(file, "utf8"));
                assert.ok(typeof doc._id === "string" && doc._id.length > 0);
                const visit = (value, field = "") => {
                    if (typeof value === "string" && staged.has(value))
                        references.push({
                            pack: pack.name,
                            document: doc._id,
                            field,
                            address: staged.get(value),
                        });
                    else if (value && typeof value === "object")
                        for (const [key, nested] of Object.entries(value))
                            visit(nested, field ? `${field}.${key}` : key);
                };
                visit(doc);
            }
            const directory = path.join(consumer, "build/stage/packs", pack.name);
            const manifest = fs.readFileSync(path.join(directory, "CURRENT"), "utf8").trim();
            assert.match(manifest, /^MANIFEST-[0-9]+$/);
            assert.ok(fs.statSync(path.join(directory, manifest)).size > 0);
            assert.ok(
                fs
                    .readdirSync(directory)
                    .some(
                        (name) =>
                            /\.(?:ldb|sst|log)$/.test(name) &&
                            fs.statSync(path.join(directory, name)).size > 0,
                    ),
            );
            packs[pack.name] = json.length;
        }
        assert.ok(references.length > 0, "no real compiled note refers to released artwork");
        const order = (a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b));
        return { outputs: outputs.sort(order), references: references.sort(order), packs };
    };
    try {
        // Sidecars are real released assets; their cache entries cannot seed ZIP entries.
        for (const archive of archives) {
            const sidecar = await downloadCached(
                upstream.transport(archive.checksum.url),
                archive.checksum.sha256,
                {
                    cacheDir: cache,
                    maxBytes: 1024,
                    signal: AbortSignal.timeout(30000),
                },
            );
            assert.equal(fs.statSync(sidecar).size, archive.checksum.bytes);
            assert.equal(
                fs.readFileSync(sidecar, "utf8"),
                `${archive.sha256}  ${archive.name}\n`,
                "released checksum does not identify the exact native-digest ZIP",
            );
            assert.ok(
                !fs.existsSync(expandedDirectory(archive)),
                "cold archive cache must be empty",
            );
            const inventoryFile = path.join(inventoryDirectory, archive.sha256);
            await downloadVerified(upstream.transport(archive.url), archive.sha256, inventoryFile, {
                maxBytes: 2_000_000_000,
                signal: AbortSignal.timeout(Math.min(20 * 60 * 1000, remaining())),
            });
            inventoryFiles.set(archive.sha256, inventoryFile);
        }
        if (partsList) {
            const listFile = await downloadCached(
                upstream.transport(partsList.url),
                partsList.sha256,
                {
                    cacheDir: cache,
                    maxBytes: maxPartsListBytes,
                    signal: AbortSignal.timeout(30000),
                },
            );
            assert.equal(
                await fileHash(listFile),
                partsList.sha256,
                `${partsList.name}: released parts list differs from its native digest`,
            );
            assertPartsList(JSON.parse(fs.readFileSync(listFile, "utf8")), archives, tag);
        }
        fs.writeFileSync(configFile, overlaidConfig);
        clearOutputs(consumer);
        await runBuild("cold");
        for (const archive of archives)
            assert.equal(
                requests().filter(
                    (r) => r.phase === "cold" && r.url === upstream.transport(archive.url),
                ).length,
                1,
                "cold build must request each released archive exactly once",
            );
        await cachedFiles();
        assertClean();
        const inventoryDeadline = Date.now() + Math.min(20 * 60 * 1000, remaining());
        const sessions = [];
        const parts = [];
        originals = [];
        try {
            for (const archive of archives) {
                const inventoryRemaining = inventoryDeadline - Date.now();
                assert.ok(inventoryRemaining > 0, "ZIP inventory exceeds its shared time budget");
                const session = await openArtArchive(
                    upstream.transport(archive.url),
                    archive.sha256,
                    {
                        cacheDir: cache,
                        signal: AbortSignal.timeout(Math.min(inventoryRemaining, remaining())),
                        fetch: () => {
                            throw new Error("archive inventory must use the verified cold cache");
                        },
                    },
                );
                sessions.push(session);
                const inventory = JSON.parse(
                    execFileSync(
                        "python3",
                        [
                            "-c",
                            "import hashlib,json,sys,zipfile\nwith zipfile.ZipFile(sys.argv[1]) as z:\n result=[]\n for entry in z.infolist():\n  h=hashlib.sha256()\n  with z.open(entry) as f:\n   while chunk:=f.read(1048576): h.update(chunk)\n  result.append({'name':entry.filename,'bytes':entry.file_size,'sha256':h.hexdigest()})\n print(json.dumps(result))",
                            inventoryFiles.get(archive.sha256),
                        ],
                        {
                            encoding: "utf8",
                            maxBuffer: 8 * 1024 * 1024,
                            timeout: Math.max(
                                1,
                                Math.min(inventoryDeadline - Date.now(), remaining()),
                            ),
                        },
                    ),
                );
                for (const entry of artworkMembers(archive.name, inventory).masters) {
                    const file = path.join(session.root, entry.name);
                    assert.equal(fs.statSync(file).size, entry.bytes);
                    assert.equal(
                        await fileHash(file),
                        entry.sha256,
                        "extracted original differs from its release member",
                    );
                }
                archive.layout = inventory;
                parts.push({ name: archive.name, inventory });
            }
            originals = releaseMasters(parts);
            // The consumer ships the icon masters its notes name; its index names each one's master.
            const shippedIcons = new Set();
            for (const [address, record] of await readRows()) {
                const tuple = readCanonicalKey(address);
                if (tuple?.type === "icon" && masterSource(record))
                    shippedIcons.add(tuple.shortcode);
            }
            const collected = collectArtMasters(
                sessions.map((session) => session.root),
                consumerPackage,
                { icons: { referenced: shippedIcons } },
            );
            // The vendored Game-Icons directory holds no masters, so it is outside this proof.
            const failures = collected.findings.filter(
                (finding) => finding.rule !== "art.game-icons-outside-archive",
            );
            assert.equal(
                failures.length,
                0,
                `released originals fail normal master validation: ${failures
                    .map((finding) => `${finding.file}: ${finding.message}`)
                    .join("; ")}`,
            );
            identified = collected.identified;
            for (const entry of originals)
                assert.ok(
                    identified.has(masterReference({ path: entry.name, sha256: entry.sha256 })),
                    `${entry.name}: a released master carries an address`,
                );
            assert.equal(identified.size, originals.length);
            const icons = new Map([...collected.masters].filter(([, master]) => master.artIcon));
            rightsByAddress = new Map(
                [...icons].map(([address, master]) => [address, master.record.rights]),
            );
            iconExpected = new Map(
                masterAssetRecords(icons).map((record) => [record.address.canonical, record.asset]),
            );
            recipeMasters = new Map();
            const recipes = loadImageRecipes(
                path.resolve(consumer, config.images?.recipes ?? "assets/image-recipes"),
                { contentPackage: consumerPackage, rootDir: consumer },
            ).recipes;
            for (const recipe of recipes) {
                if (recipe.kind !== "composed") continue;
                const master = identified.get(masterReference(recipe.master));
                if (master)
                    recipeMasters.set(renderAddress(readCanonicalKey(recipe.address)), master);
            }
        } finally {
            for (const session of sessions) await session.dispose();
        }
        const cold = await inspectOutputs();
        await assertSources();
        assertClean();
        clearOutputs(consumer);
        await runBuild("warm");
        const warm = await inspectOutputs();
        assert.deepEqual(warm, cold, "cold and cached release outputs differ");
        assert.equal(
            requests().filter((r) => r.phase === "warm").length,
            0,
            "warm phase requests an archive",
        );
        await cachedFiles();
        await assertSources();
        assertClean();
        fs.writeFileSync(configFile, originalConfig);
        await assertSources(false);
        const receipt = {
            scope:
                fixture ?
                    "Synthetic HTTPS fixture; not published-release evidence"
                :   "Actual complete published artwork release consumed by the pinned Thalorna tree",
            fixture: Boolean(fixture),
            candidate: process.env.CANDIDATE_SHA,
            consumer: process.env.CONSUMER_SHA,
            candidateSha256: await fileHash(path.join(proof, "candidate.tgz")),
            release: {
                repository,
                archivePrefix: prefix,
                tag,
                id: release.id,
                publishedAt: release.published_at,
                url: release.html_url,
            },
            archives,
            ...(partsList ? { parts: partsList } : {}),
            originals,
            releaseSha256,
            consumerGitTreeSha256: gitTreeSha256,
            postInstallWorkingSourceSha256: workingDigest,
            config: {
                mode: configMode,
                before: hash(originalConfig),
                overlay: hash(overlaidConfig),
                restored: true,
            },
            coldArchiveRequests: requests(),
            warmArchiveFetchesRefused: true,
            cold,
            warm,
        };
        remaining();
        fs.mkdirSync(evidence, { recursive: true });
        fs.writeFileSync(
            path.join(evidence, fixture ? "fixture-result.json" : "receipt.json"),
            JSON.stringify(receipt, null, 2) + "\n",
        );
        console.log(
            `Verified ${fixture ? "synthetic fixture" : "real release"} ${tag}: ${archives.length} archives, ${originals.length} unchanged originals, ${cold.outputs.length} staged images, ${cold.references.length} compiled references; warm archive requests: 0.`,
        );
        return receipt;
    } finally {
        kill();
        clearTimeout(deadlineTimer);
        fs.writeFileSync(configFile, originalConfig);
        writableTree(scratch);
        fs.rmSync(scratch, { recursive: true, force: true });
        process.removeListener("SIGTERM", cancel);
        process.removeListener("SIGINT", cancel);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) await proveRelease();
