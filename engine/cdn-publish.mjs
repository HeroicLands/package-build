/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * `package-build cdn publish` — every picture a package has, on the CDN, and
 * the art the package leaves out as a named asset set.
 *
 * Internal publication uses the same plan with an atlas rsync writer and public
 * HTTPS reads. Cloudflare publication keeps the S3-compatible transport.
 *
 * **The pictures come from the website image ZIP.** `cdn publish` reads the ZIP
 * a release attaches ({@link module:engine/website-images}) and publishes its
 * members; it does not build a set of its own. {@link planCdnPublish} works out
 * the set that ZIP holds.
 *
 * **The layout is the deployed one.** Each icon and image is uploaded flat, as
 * `icons/<basename>` or `images/<basename>`, under the selected CDN's package
 * root. Cloudflare uses `site.assets`; internal uses `INTERNAL_CDN_HOST`.
 * Select the same CDN origin for site builds that consume these pictures.
 * Shipped and excluded pictures both go up: the website shows all of them.
 *
 * **Each destination preserves object keys.** An object's key is its path below
 * the selected CDN origin, `<package>/images/<basename>`, so the key and the public address
 * differ only by the host.
 *
 * **The bytes are the staged bytes.** The repository's `assetTransform` runs
 * on each file exactly as the stage runs it, so a picture on the CDN and the
 * same picture in the Foundry package are one file.
 *
 * **The set lists only what the package leaves out.** `--set <file>` names it,
 * `<package>/<file>` on the CDN, in the shape
 * {@link module:engine/asset-shipping} describes, with each `source` the
 * file's absolute CDN URL. An address the set does not list resolves to the
 * shipped copy, so listing a shipped picture would only make a world download
 * a file it already has. `default.json` is refused: it is the shipped set's
 * name.
 *
 * **A second run uploads nothing.** An internal picture and the set file are compared byte for byte. Cloudflare
 * pictures are compared by size, or by content when pruning.
 *
 * **A file is refused; a document is reported.** A file under a picture root
 * whose name is no address stops the run before anything is uploaded: the
 * CDN has no key to put it under. A note naming a picture the package does
 * not have, or naming left-out art the CDN does not hold once the run ends, is
 * a warning against the note — the compile draws its default art for the
 * first and the stand-in for the second, so neither stops a publish.
 *
 * Nothing here reads the environment or writes to the console: the command
 * line supplies the credentials, the store and the log.
 *
 * @module
 */

import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify, stripVTControlCharacters } from "node:util";

import { AwsClient } from "aws4fetch";
import { DOMParser } from "@xmldom/xmldom";

import { artTarget, ART_SLOTS } from "./art-fields.mjs";
import { collectAssetRecords } from "./asset-index.mjs";
import {
    deployedAssetPath,
    selectStagedAssets,
    SHIPPED_SET_FILE,
    transformedPicture,
} from "./asset-shipping.mjs";
import {
    ASSET_SYSTEM,
    ASSET_TYPE_NAMES,
    DEPLOYED_ASSET_TYPES,
    isAssetType,
} from "./asset-types.mjs";
import { renderAddress } from "./address.mjs";
import { EMBED_DEFAULT_TYPE, embedsIn } from "./content-embeds.mjs";
import { imagesIn } from "./content-images.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { walkMarkdownTree } from "./helpers.mjs";
import { resolvePathname } from "./pathnames.mjs";

/**
 * The environment variables naming the S3-compatible store behind the CDN.
 *
 * For Cloudflare R2, `CDN_ENDPOINT` is the account's S3 endpoint,
 * `https://<account id>.r2.cloudflarestorage.com`, and the key pair is an R2
 * API token's.
 *
 * @type {Readonly<{endpoint: string, bucket: string, accessKeyId: string, secretAccessKey: string}>}
 */
export const CDN_ENV = Object.freeze({
    endpoint: "CDN_ENDPOINT",
    bucket: "CDN_BUCKET",
    accessKeyId: "CDN_ACCESS_KEY_ID",
    secretAccessKey: "CDN_SECRET_ACCESS_KEY",
});

/** How many requests run against the store at once. */
const CONCURRENCY = 8;

/**
 * The media type each picture extension is served with. A browser refuses to
 * draw an SVG served as anything but `image/svg+xml`.
 *
 * @type {Readonly<Record<string, string>>}
 */
const CONTENT_TYPES = Object.freeze({
    ".apng": "image/apng",
    ".avif": "image/avif",
    ".bmp": "image/bmp",
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".json": "application/json",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".tiff": "image/tiff",
    ".webp": "image/webp",
});

/**
 * The media type a file is uploaded with.
 *
 * @param {string} name - A file name or key.
 * @returns {string} Its media type, `application/octet-stream` when unknown.
 */
export function contentTypeOf(name) {
    return CONTENT_TYPES[path.extname(name).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Why a `--set` value cannot name a set file, or `""` when it can.
 *
 * @param {unknown} file - The value given.
 * @returns {string} The problem, as a clause, or `""`.
 */
export function setFileProblem(file) {
    const name = String(file ?? "");
    if (!name) return "`--set` names no file";
    if (name.includes("/") || name.includes("\\")) {
        return `\`--set ${name}\` is a path; a set file sits directly under the package's CDN root, so name a file`;
    }
    if (!name.endsWith(".json")) return `\`--set ${name}\` is not a \`.json\` file`;
    if (name === path.posix.basename(SHIPPED_SET_FILE)) {
        return (
            `\`--set ${name}\` is refused: \`${name}\` is the shipped set's name, the ` +
            "fallback every other set is read against. Name the set for its art"
        );
    }
    return "";
}

/**
 * The store's settings from the environment.
 *
 * @param {Record<string, string|undefined>} env - The environment.
 * @returns {{endpoint: string, bucket: string, accessKeyId: string,
 *   secretAccessKey: string}|null} The settings, or `null` when none of the
 *   variables is set.
 * @throws {Error} When some are set and others are not, naming the missing
 *   ones and never a value.
 */
export function cdnCredentials(env) {
    const values = Object.fromEntries(
        Object.entries(CDN_ENV).map(([key, name]) => [key, String(env[name] ?? "").trim()]),
    );
    const missing = Object.entries(CDN_ENV)
        .filter(([key]) => !values[key])
        .map(([, name]) => name);
    if (missing.length === Object.keys(CDN_ENV).length) return null;
    if (missing.length) {
        throw new Error(
            `the CDN store is half configured: ${missing.join(", ")} ` +
                `${missing.length === 1 ? "is" : "are"} not set. Set every one of ` +
                `${Object.values(CDN_ENV).join(", ")}, in the environment or \`.env.local\``,
        );
    }
    return /** @type {any} */ (values);
}

/**
 * A store holding the CDN's objects.
 *
 * @typedef {object} CdnStore
 * @property {(key: string) => Promise<number|undefined>} size - An object's
 *   size in bytes, `undefined` when there is none or the store does not state
 *   it.
 * @property {(key: string) => Promise<Buffer|undefined>} read - An object's
 *   bytes, `undefined` when there is none.
 * @property {((uploads: Pick<CdnUpload, "key"|"body">[]) => Promise<void>)|undefined} writeMany -
 *   Write pictures as a batch; a rejected batch marks every picture in it failed.
 * @property {((key: string, body: Buffer, contentType: string) => Promise<void>)|undefined} write -
 *   Store an object; absent on a read-only store.
 * @property {boolean} [compareContent] - Compare picture bytes instead of size.
 * @property {boolean} [unsafePrune] - Pruning cannot be safely serialized.
 * @property {(prefix: string) => Promise<() => Promise<void>>} [lock] - Acquire
 *   exclusive package publication and return an ownership-checked release.
 * @property {(prefix: string, keep: Set<string>, dryRun: boolean,
 *   objects: Pick<CdnUpload, "key"|"body">[]) => Promise<string[]|null>} [prune] -
 *   Delete stale package objects while the publication lock is held.
 * @property {string} describe - What the store is, for the log. Never a
 *   secret.
 */

/**
 * Request headers that keep the CDN from compressing a HEAD answer: a
 * gzip-encoded answer carries no content-length.
 */
const IDENTITY = { "accept-encoding": "identity" };

/**
 * The object size a HEAD answer states.
 *
 * @param {Response} response - A successful HEAD response.
 * @returns {number|undefined} The content-length, `undefined` when the answer
 *   states none.
 */
function contentLength(response) {
    const header = response.headers.get("content-length");
    if (header === null || header.trim() === "") return undefined;
    const length = Number(header);
    return Number.isFinite(length) && length >= 0 ? length : undefined;
}

/**
 * Throw for a response the store refused.
 *
 * @param {string} what - The request, as `METHOD key`.
 * @param {Response} response - The response.
 * @returns {never}
 */
function refused(what, response) {
    throw new Error(`${what} answered ${response.status} ${response.statusText}`.trim());
}

/**
 * The S3-compatible store the CDN is served from, signed with AWS SigV4.
 *
 * Addressed path-style, `<endpoint>/<bucket>/<key>`, which R2 and every other
 * S3-compatible server accept.
 *
 * @param {object} opts
 * @param {string} opts.endpoint - The S3 endpoint.
 * @param {string} opts.bucket - The bucket.
 * @param {string} opts.accessKeyId - The access key id.
 * @param {string} opts.secretAccessKey - The secret access key.
 * @param {typeof fetch} [opts.fetch] - The fetch to sign requests for.
 * @returns {CdnStore} The store.
 */
export function s3Store({ endpoint, bucket, accessKeyId, secretAccessKey, fetch: fetchImpl }) {
    const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" });
    const base = `${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}`;
    const url = (key) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
    const send = async (key, init, query = "") => {
        const request = await client.sign(`${url(key)}${query}`, init);
        return (fetchImpl ?? fetch)(request);
    };
    return {
        describe: `bucket ${bucket} at ${new URL(endpoint).host}`,
        async size(key) {
            const response = await send(key, { method: "HEAD", headers: IDENTITY });
            if (response.status === 404) return undefined;
            if (!response.ok) refused(`HEAD ${key}`, response);
            return contentLength(response);
        },
        async read(key) {
            const response = await send(key, { method: "GET" });
            if (response.status === 404) return undefined;
            if (!response.ok) refused(`GET ${key}`, response);
            return Buffer.from(await response.arrayBuffer());
        },
        async lock(prefix) {
            const key = `.cdn-locks/${prefix.slice(0, -1)}.json`;
            const current = await send(key, { method: "GET" });
            let condition;
            if (current.status === 404) condition = { "if-none-match": "*" };
            else {
                if (!current.ok) refused("GET lock", current);
                const etag = current.headers.get("etag");
                let record;
                try {
                    record = JSON.parse(await current.text());
                } catch {
                    throw new Error("invalid CDN lock record");
                }
                if (!etag || record.state !== "unlocked")
                    throw new Error(`CDN package is locked: ${key}`);
                condition = { "if-match": etag };
            }
            const body = JSON.stringify({ state: "held", owner: randomUUID() });
            const acquired = await send(key, { method: "PUT", body, headers: condition });
            if (!acquired.ok) refused("acquire CDN lock", acquired);
            const etag = acquired.headers.get("etag");
            if (!etag) throw new Error("CDN lock acquisition returned no ETag");
            return async () => {
                const released = await send(key, {
                    method: "PUT",
                    body: JSON.stringify({ state: "unlocked", owner: randomUUID() }),
                    headers: { "if-match": etag },
                });
                if (!released.ok) refused("release CDN lock", released);
            };
        },
        async prune(prefix, keep, dryRun) {
            validatePruneScope(prefix, keep);
            const keys = [];
            let token;
            const seen = new Set();
            do {
                const query = new URLSearchParams({ "list-type": "2", prefix });
                if (token) query.set("continuation-token", token);
                const response = await send("", { method: "GET" }, `?${query}`);
                if (!response.ok) refused("LIST", response);
                const errors = [];
                const doc = new DOMParser({
                    onError: (level, message) => errors.push(message),
                }).parseFromString(await response.text(), "application/xml");
                if (errors.length || doc.documentElement?.localName !== "ListBucketResult")
                    throw new Error("invalid CDN listing");
                for (const entry of Array.from(doc.getElementsByTagName("Contents"))) {
                    const nodes = entry.getElementsByTagName("Key");
                    if (nodes.length !== 1 || !nodes[0].textContent)
                        throw new Error("invalid CDN listing key");
                    const key = nodes[0].textContent;
                    validateCdnKey(key);
                    if (!key.startsWith(prefix))
                        throw new Error("CDN listing escaped package prefix");
                    if (!keep.has(key)) keys.push(key);
                }
                const truncated = doc.getElementsByTagName("IsTruncated");
                if (truncated.length !== 1 || !["true", "false"].includes(truncated[0].textContent))
                    throw new Error("invalid CDN listing pagination");
                if (truncated[0].textContent === "false") break;
                const next = doc.getElementsByTagName("NextContinuationToken");
                token = next.length === 1 ? next[0].textContent : "";
                if (!token || seen.has(token))
                    throw new Error("invalid CDN listing continuation token");
                seen.add(token);
            } while (true);
            const otherSet = keys.find((key) => {
                const suffix = key.slice(prefix.length);
                return !suffix.includes("/") && suffix.endsWith(".json");
            });
            if (otherSet) throw new Error(`cannot prune while another set exists: ${otherSet}`);
            if (!dryRun)
                for (const key of keys) {
                    const response = await send(key, { method: "DELETE" });
                    if (!response.ok) refused(`DELETE ${key}`, response);
                }
            return keys;
        },
        async write(key, body, contentType) {
            const response = await send(key, {
                method: "PUT",
                body,
                headers: { "content-type": contentType, "content-length": String(body.length) },
            });
            if (!response.ok) refused(`PUT ${key}`, response);
        },
    };
}

/**
 * The CDN read through its public address — what a dry run without
 * credentials compares against. It cannot write.
 *
 * @param {string} host - `site.assets`, the URL the bucket is served at.
 * @param {typeof fetch} [fetchImpl] - The fetch to use.
 * @returns {CdnStore} The read-only store.
 */
export function publicStore(host, fetchImpl) {
    const base = host.replace(/\/+$/, "");
    const get = (key, method) =>
        (fetchImpl ?? fetch)(`${base}/${key.split("/").map(encodeURIComponent).join("/")}`, {
            method,
            headers: method === "HEAD" ? IDENTITY : undefined,
        });
    return {
        describe: `${base}, read-only`,
        async size(key) {
            const response = await get(key, "HEAD");
            if (response.status === 404 || response.status === 403) return undefined;
            if (!response.ok) refused(`HEAD ${key}`, response);
            return contentLength(response);
        },
        async read(key) {
            const response = await get(key, "GET");
            if (response.status === 404 || response.status === 403) return undefined;
            if (!response.ok) refused(`GET ${key}`, response);
            return Buffer.from(await response.arrayBuffer());
        },
        write: undefined,
    };
}

/** The internal CDN's public origin. Reads never require SSH credentials. */
export const INTERNAL_CDN_HOST = "https://cdn.internal.heroiclands.org";

/** The manual operator's ordinary SSH account on atlas. */
export const INTERNAL_CDN_DESTINATION = "atlas:/srv/preview/cdn";

/**
 * Refuse traversal, absolute paths and control characters before touching a store.
 *
 * @param {string} key - A planned relative object key.
 * @returns {void}
 */
function validateCdnKey(key) {
    if (
        typeof key !== "string" ||
        !/^[\x20-\x7e]+$/.test(key) ||
        key.includes("\\") ||
        key.split("/").some((part) => !part || part === "." || part === "..")
    ) {
        throw new Error("unsafe CDN key: expected a printable relative path without traversal");
    }
}

/** Validate the complete package boundary before a deletion. */
function validatePruneScope(prefix, keep) {
    if (!/^[a-z0-9][a-z0-9-]*\/$/.test(prefix) || !(keep instanceof Set) || !keep.size) {
        throw new Error("invalid CDN prune scope");
    }
    for (const key of keep) {
        validateCdnKey(key);
        if (!key.startsWith(prefix)) throw new Error("CDN prune key escaped package prefix");
    }
}

/**
 * Retain the last actionable receiver diagnostic without commands or key material.
 *
 * @param {unknown} stderr - Child-process stderr, never the whole error message.
 * @returns {string} Bounded, terminal-safe diagnostic text, or an empty string.
 */
function transferDiagnostic(stderr) {
    if (typeof stderr !== "string" && !Buffer.isBuffer(stderr)) return "";
    const text = stripVTControlCharacters(String(stderr).slice(-8192))
        .replace(
            /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
            "",
        )
        .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
    let fallback = "";
    for (const raw of text.split("\n").reverse()) {
        const line = raw
            .trim()
            .replace(/^(?:\/[^\s/]+)*\/(rrsync|rsync|ssh)(?=(?: error)?: )/i, "$1");
        if (/command failed|command:|\brsync\s+--|\bssh\s+-/i.test(line)) continue;
        const known = line.match(
            /Host key verification failed\.|Permission denied(?: \([A-Za-z0-9, -]{1,80}\))?\.?|REMOTE HOST IDENTIFICATION HAS CHANGED|Connection refused|Connection timed out|Could not resolve hostname/i,
        );
        if (known) return known[0];
        if (!/^(?:r?rsync|ssh)(?: error)?: /i.test(line)) continue;
        const context = line
            .replace(/(["'])[^"']*\1/g, "[redacted]")
            .replace(/(?:\/|[A-Za-z]:[\\/])[^\s,;)]+/g, "[path]")
            .replace(/[A-Za-z0-9+/=]{48,}/g, "[redacted]")
            .slice(0, 240);
        if (/^rrsync(?: error)?: /i.test(line)) return context;
        fallback ||= context;
    }
    return fallback;
}

/**
 * Report an operation and its structured failure code, excluding error argv/message.
 *
 * @param {unknown} error - A filesystem or child-process error.
 * @param {string} operation - The operation being attempted.
 * @returns {string} The operator-facing failure.
 */
function internalFailure(error, operation) {
    const details = error && typeof error === "object" ? /** @type {any} */ (error) : {};
    const code =
        Number.isInteger(details.code) && details.code >= 0 && details.code <= 255 ?
            `exit ${details.code}`
        : typeof details.code === "string" && Object.hasOwn(os.constants.errno, details.code) ?
            `code ${details.code}`
        : typeof details.signal === "string" && /^SIG[A-Z0-9]{1,12}$/.test(details.signal) ?
            `signal ${details.signal}`
        :   "";
    const context = operation === "rsync transfer" ? transferDiagnostic(details.stderr) : "";
    const action =
        operation === "rsync transfer" ? "rsync transfer failed" : `could not ${operation}`;
    return `internal CDN ${action}${code ? `; ${code}` : ""}${context ? `: ${context}` : ""}`;
}

/**
 * Internal storage: HTTPS reads and rsync writes of the planned bytes only.
 *
 * The default uses the operator's normal atlas account. An explicitly configured
 * SSH alias may select the forced-rrsync account with a relative `cdn` destination.
 * SSH configuration and its agent supply keys; no remote shell is requested.
 *
 * @param {object} [opts]
 * @param {string} [opts.destination] - `host:/srv/preview/cdn` or `alias:cdn`.
 * @param {typeof fetch} [opts.fetch] - The fetch to use for public reads.
 * @param {(args: string[]) => Promise<unknown>} [opts.transfer] - Run rsync.
 * @returns {CdnStore} The store.
 */
export function internalStore({
    destination = INTERNAL_CDN_DESTINATION,
    fetch: fetchImpl,
    transfer = (args) => promisify(execFile)("rsync", args),
} = {}) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*:(?:\/srv\/preview\/)?cdn\/?$/.test(destination)) {
        throw new Error(
            "invalid internal CDN destination: use an SSH host alias followed by :/srv/preview/cdn or :cdn",
        );
    }
    const target = `${destination.replace(/\/+$/, "")}/`;
    const reader = publicStore(INTERNAL_CDN_HOST, fetchImpl);
    /** @param {Pick<CdnUpload, "key"|"body">[]} uploads - Objects to stage and transfer. */
    const writeMany = async (uploads) => {
        for (const upload of uploads) validateCdnKey(upload.key);
        let scratch;
        let operation = "create temporary directory";
        let failure;
        try {
            scratch = fs.mkdtempSync(path.join(os.tmpdir(), "package-build-cdn-"));
            for (const { key, body } of uploads) {
                const file = path.join(scratch, ...key.split("/"));
                operation = "create staged directories";
                fs.mkdirSync(path.dirname(file), { recursive: true });
                operation = "write staged file";
                fs.writeFileSync(file, body);
            }
            operation = "rsync transfer";
            await transfer([
                "--recursive",
                "--relative",
                "--ignore-times",
                "--chmod=D755,F644",
                "--omit-dir-times",
                "--rsh=ssh -o BatchMode=yes -o StrictHostKeyChecking=yes",
                "--",
                ...[...new Set(uploads.map(({ key }) => key.split("/")[0]))].map(
                    (name) => `${scratch}/./${name}`,
                ),
                target,
            ]);
        } catch (error) {
            failure = internalFailure(error, operation);
        } finally {
            if (scratch) {
                try {
                    fs.rmSync(scratch, { recursive: true, force: true });
                } catch (error) {
                    failure ??= internalFailure(error, "remove temporary directory");
                }
            }
        }
        if (failure) throw new Error(failure);
    };
    return {
        ...reader,
        describe: `${destination} (${INTERNAL_CDN_HOST})`,
        writeMany,
        compareContent: true,
        unsafePrune: true,
        async write(key, body) {
            await writeMany([{ key, body }]);
        },
    };
}

const artworkReaders = new WeakMap();

/**
 * One picture to publish.
 *
 * @typedef {object} CdnUpload
 * @property {object} record - The asset record.
 * @property {string} address - Its canonical address.
 * @property {string} target - `<icons|images>/<basename>`, or
 *   `<icons|images>/<picture package>/<basename>` for a picture of a picture
 *   package declared under `art.packages`.
 * @property {string} key - The object key, `<package>/<target>`.
 * @property {Buffer} [body] - The bytes for ordinary file inputs.
 * @property {number} size - The planned byte length.
 * @property {string} contentType - The media type it is served with.
 * @property {boolean} shipped - Whether the Foundry package ships it.
 */

/**
 * Everything a publish uploads, worked out before anything is sent.
 *
 * @typedef {object} CdnPlan
 * @property {object[]} findings - What stops the publish; nothing is planned
 *   when non-empty.
 * @property {object[]} records - Every asset record the package has.
 * @property {CdnUpload[]} uploads - One per picture, in key order. Preserve
 *   these entries when passing the plan to publication.
 * @property {{key: string, body: Buffer, set: object}|null} set - The set file.
 * @property {string} cdnRoot - `<site.assets>/<package>/`.
 */

/**
 * The set file for a list of uploads: every picture the package leaves out.
 *
 * @param {object} opts
 * @param {readonly CdnUpload[]} opts.uploads - Every picture, shipped or not.
 * @param {string} opts.cdnRoot - `<site.assets>/<package>/`.
 * @param {string} opts.contentPackage - The content package.
 * @param {string} opts.setFile - The set file's name.
 * @param {string} opts.setName - The set's display name.
 * @returns {{key: string, body: Buffer, set: object}} The set file.
 */
export function cdnSetPlan({ uploads, cdnRoot, contentPackage, setFile, setName }) {
    const set = {
        name: setName,
        package: contentPackage,
        assets: uploads
            .filter((upload) => !upload.shipped)
            .map((upload) => ({
                address: upload.address,
                source: `${cdnRoot}${upload.target}`,
                target: upload.target,
                size: upload.size,
            }))
            .sort((a, b) => (a.target < b.target ? -1 : 1)),
    };
    return {
        key: `${contentPackage}/${setFile}`,
        body: Buffer.from(`${JSON.stringify(set, null, 4)}\n`, "utf8"),
        set,
    };
}

/**
 * The bytes of one planned picture.
 *
 * @param {CdnUpload} upload - An upload from {@link planCdnPublish}.
 * @returns {Buffer} Its bytes, read from the captured source when it has one.
 * @throws {Error} When the upload has no valid byte source or its bytes changed.
 */
export function uploadBytes(upload) {
    const reader = artworkReaders.get(upload);
    const body = reader ? reader() : upload.body;
    if (!Buffer.isBuffer(body))
        throw new Error(`CDN upload has no valid byte source for ${upload.address}`);
    return body;
}

/**
 * Work out what a publish uploads.
 *
 * @param {object} opts
 * @param {string} opts.assetsBase - The package's asset directory.
 * @param {string} opts.contentPackage - The content package.
 * @param {string} opts.host - `site.assets`.
 * @param {string} opts.setFile - The set file's name.
 * @param {string} opts.setName - The set's display name.
 * @param {(sourcePath: string) => string|null|undefined} [opts.transform] -
 *   The repository's per-file transform.
 * @param {readonly string[]} [opts.shippingLicenses] - The licences the
 *   package adds to the shipping list, so the set leaves out what the stage
 *   leaves out.
 * @param {object[]} [opts.records] - Asset records for this build.
 * @param {Map<string, string>} [opts.preparedMasters] - Rendered private inputs by address.
 * @param {Map<string, () => Buffer>} [opts.artSources] - Captured verified artwork by address.
 * @param {readonly string[]} [opts.picturePackages] - The picture packages the
 *   package declares under `art.packages`.
 * @returns {CdnPlan} The plan.
 */
export function planCdnPublish({
    assetsBase,
    contentPackage,
    host,
    setFile,
    setName,
    transform,
    shippingLicenses = [],
    records: suppliedRecords,
    preparedMasters,
    artSources,
    picturePackages = [],
}) {
    const findings = [];
    const cdnRoot = `${host.replace(/\/+$/, "")}/${contentPackage}/`;
    const records =
        suppliedRecords ?? collectAssetRecords(assetsBase, { contentPackage, problems: findings });
    if (findings.length) return { findings, records, uploads: [], set: null, cdnRoot };

    const { staged, excluded } = selectStagedAssets(records, shippingLicenses);
    const shipped = new Set(staged);
    const uploads = [...staged, ...excluded.map(({ record }) => record)]
        .map((record) => {
            const prepared = preparedMasters?.get(record.address.canonical);
            const source = artSources?.get(record.address.canonical);
            if (artSources && ["image", "icon"].includes(record.type) && !source)
                throw new Error(`artwork input is missing for ${record.address.canonical}`);
            const from = prepared ?? path.join(assetsBase, ...record.asset.path.split("/"));
            const transformed = transformedPicture(record, {
                from,
                prepared: Boolean(prepared),
                captured: Boolean(source),
                transform,
            });
            const body =
                source ? source()
                : transformed != null ? Buffer.from(transformed, "utf8")
                : fs.readFileSync(from);
            if (!Buffer.isBuffer(body)) throw new Error("artwork input must return a Buffer");
            const target = /** @type {string} */ (deployedAssetPath(record, picturePackages));
            const upload = {
                record,
                address: record.address.canonical,
                target,
                key: `${contentPackage}/${target}`,
                size: body.length,
                contentType: contentTypeOf(target),
                shipped: shipped.has(record),
                ...(!source ? { body } : {}),
            };
            if (source) {
                const digest = createHash("sha256").update(body).digest("hex");
                artworkReaders.set(upload, () => {
                    const bytes = source();
                    if (
                        !Buffer.isBuffer(bytes) ||
                        bytes.length !== upload.size ||
                        createHash("sha256").update(bytes).digest("hex") !== digest
                    )
                        throw new Error(`artwork input changed for ${upload.address}`);
                    return bytes;
                });
            }
            return upload;
        })
        .sort((a, b) => (a.key < b.key ? -1 : 1));

    return {
        findings,
        records,
        uploads,
        set: cdnSetPlan({ uploads, cdnRoot, contentPackage, setFile, setName }),
        cdnRoot,
    };
}

/**
 * Run `work` over `items`, `limit` at a time, in order of completion.
 *
 * @template T
 * @param {readonly T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<void>} work
 * @returns {Promise<void>}
 */
async function pooled(items, limit, work) {
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next++];
            await work(item);
        }
    });
    await Promise.all(runners);
}

/**
 * Upload a plan.
 *
 * Individual read or write failures are recorded while other pictures proceed.
 * When a batch write fails, every picture in that batch is recorded as failed;
 * the transfer may have copied some of them. The set file is withheld whenever
 * a picture fails.
 *
 * @param {CdnPlan} plan - From {@link planCdnPublish}, with no findings.
 * @param {object} options
 * @param {CdnStore} options.store - Where the objects go.
 * @param {boolean} [options.dryRun] - Compare only; write nothing.
 * @param {boolean} [options.prune] - Remove stale objects under a locked package prefix.
 * @param {(line: string) => void} [options.log] - One line per object.
 * @returns {Promise<{uploaded: CdnUpload[], skipped: CdnUpload[],
 *   failed: {upload: CdnUpload, message: string}[],
 *   set: "uploaded"|"skipped"|"withheld", published: Set<string>}>} What was
 *   (or, in a dry run, would be) uploaded, skipped and refused; what became of
 *   the set file; and every address confirmed at its planned size or successfully
 *   uploaded — or that would be uploaded, in a dry run.
 */
export async function publishToCdn(plan, options) {
    const { store, dryRun = false, prune = false } = options;
    validateCdnKey(plan.set?.key);
    const prefix = `${plan.set.key.split("/")[0]}/`;
    if (
        (store.lock || prune) &&
        (!/^[a-z0-9]+\/$/.test(prefix) || plan.set.set?.package !== prefix.slice(0, -1))
    ) {
        throw new Error("invalid CDN package scope");
    }
    if (store.lock || prune) {
        if (plan.set.key.split("/").length !== 2) throw new Error("invalid CDN package scope");
        for (const upload of plan.uploads) {
            validateCdnKey(upload.key);
            if (!upload.key.startsWith(prefix))
                throw new Error("CDN upload escaped package prefix");
        }
    }
    if (prune && store.unsafePrune)
        throw new Error(
            "internal pruning requires a receiver that verifies the complete package and deletes stale objects within one locked transaction",
        );
    if (prune && !store.lock) throw new Error("CDN pruning requires a package lock");
    const release = !dryRun && store.lock ? await store.lock(prefix) : null;
    try {
        return await publishToCdnUnlocked(plan, options);
    } finally {
        if (release) await release();
    }
}

async function publishToCdnUnlocked(
    plan,
    { store, dryRun = false, prune = false, log = () => {} },
) {
    for (const upload of plan.uploads) validateCdnKey(upload.key);
    validateCdnKey(plan.set?.key);
    const prefix = `${plan.set.key.split("/")[0]}/`;
    if (prune) {
        if (
            !/^[a-z0-9][a-z0-9-]*\/$/.test(prefix) ||
            !plan.uploads.length ||
            !store.prune ||
            plan.set.key !== `${prefix}${plan.set.key.split("/")[1]}` ||
            plan.uploads.some(({ key }) => !key.startsWith(prefix)) ||
            plan.set.set?.package !== prefix.slice(0, -1) ||
            new Set([plan.set.key, ...plan.uploads.map(({ key }) => key)]).size !==
                plan.uploads.length + 1
        ) {
            throw new Error("cannot prune: invalid or empty package plan or unsupported store");
        }
    }
    if (!dryRun && !store.write) {
        throw new Error(`the store (${store.describe}) is read-only, so it can only be dry-run`);
    }
    const write = /** @type {NonNullable<CdnStore["write"]>} */ (store.write);
    const verb = dryRun ? "would upload" : "uploaded";
    const uploaded = [];
    const skipped = [];
    const failed = [];
    const published = new Set();
    const batched = [];
    await pooled(plan.uploads, CONCURRENCY, async (upload) => {
        try {
            const reader = artworkReaders.get(upload);
            const body = reader ? reader() : upload.body;
            if (!Buffer.isBuffer(body))
                throw new Error(`CDN upload has no valid byte source for ${upload.address}`);
            const expectedSize = upload.size ?? body.length;
            if (body.length !== expectedSize)
                throw new Error(`CDN upload byte length changed for ${upload.address}`);
            const size = await store.size(upload.key);
            const same =
                size === expectedSize &&
                (!(store.compareContent || prune) || (await store.read(upload.key))?.equals(body));
            if (same) {
                skipped.push(upload);
                published.add(upload.address);
            } else if (dryRun) {
                uploaded.push(upload);
                published.add(upload.address);
            } else if (store.writeMany && !reader) {
                batched.push(upload);
            } else {
                if (store.writeMany) await store.writeMany([{ key: upload.key, body }]);
                else await write(upload.key, body, upload.contentType);
                uploaded.push(upload);
                published.add(upload.address);
            }
        } catch (err) {
            failed.push({ upload, message: err instanceof Error ? err.message : String(err) });
        }
    });
    if (batched.length) {
        try {
            await store.writeMany(batched);
            for (const upload of batched) {
                uploaded.push(upload);
                published.add(upload.address);
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            for (const upload of batched) failed.push({ upload, message });
        }
    }
    const byKey = (a, b) => (a.key < b.key ? -1 : 1);
    uploaded.sort(byKey);
    skipped.sort(byKey);
    failed.sort((a, b) => byKey(a.upload, b.upload));
    for (const upload of uploaded)
        log(`${verb} ${upload.key} (${upload.size ?? upload.body.length} bytes)`);
    for (const upload of skipped)
        log(
            `skipped ${upload.key}, already present${store.compareContent ? " with matching content" : " at that size"}`,
        );

    const setPlan = /** @type {NonNullable<CdnPlan["set"]>} */ (plan.set);
    if (failed.length) {
        log(`withheld ${setPlan.key}: ${failed.length} of its pictures could not be confirmed`);
        return { uploaded, skipped, failed, set: "withheld", published };
    }
    const current = await store.read(setPlan.key);
    const set = current && current.equals(setPlan.body) ? "skipped" : "uploaded";
    if (set === "skipped") log(`skipped ${setPlan.key}, unchanged`);
    else {
        if (!dryRun) await write(setPlan.key, setPlan.body, contentTypeOf(setPlan.key));
        log(`${verb} ${setPlan.key} (${setPlan.set.assets.length} assets)`);
    }
    if (prune) {
        const objects = plan.uploads.map((upload) => ({
            key: upload.key,
            body: artworkReaders.get(upload)?.() ?? upload.body,
        }));
        objects.push({ key: setPlan.key, body: setPlan.body });
        if (!dryRun)
            for (const object of objects) {
                const actual = await store.read(object.key);
                if (!actual?.equals(object.body))
                    throw new Error(`cannot prune: ${object.key} failed verification`);
            }
        const removed = await store.prune(
            prefix,
            new Set(objects.map(({ key }) => key)),
            dryRun,
            objects,
        );
        if (removed === null)
            log(`${dryRun ? "would prune" : "pruned"} stale objects under ${prefix}`);
        else for (const key of removed) log(`${dryRun ? "would delete" : "deleted"} ${key}`);
    }
    return { uploaded, skipped, failed, set, published };
}

/**
 * Line and column, 1-based, of an offset inside a note's body.
 *
 * @param {string} body - The body as the walk yields it.
 * @param {number} offset - Where in the body.
 * @param {number} bodyLine - The file line the body starts on.
 * @param {number} bodyColumn - The file column it starts at.
 * @returns {{line: number, column: number}} The file position.
 */
function bodyPosition(body, offset, bodyLine, bodyColumn) {
    const before = body.slice(0, offset);
    const lines = before.split("\n");
    return lines.length === 1 ?
            { line: bodyLine, column: bodyColumn + offset }
        :   { line: bodyLine + lines.length - 1, column: lines[lines.length - 1].length + 1 };
}

/**
 * Every place a package's notes name one of its own pictures, and what each
 * names.
 *
 * Reads the three places a note names art: an art slot under `data:`, an
 * embed (`![[address|label]]`) and a body image whose pathname is the
 * package's own. A reference naming another package, or one that does not
 * parse as an address, is another check's business and is not returned.
 *
 * @param {object} opts
 * @param {string} opts.contentBase - The content tree.
 * @param {readonly string[]} opts.skipDirectories - Directory names the walk
 *   ignores.
 * @param {string} opts.contentPackage - The content package.
 * @param {readonly object[]} opts.records - The package's asset records.
 * @returns {Array<{file: string, line?: number, column?: number,
 *   written: string, record: object|null}>} One per reference, `record` `null`
 *   where the package has no such picture. `file` is relative to the working
 *   directory.
 */
export function noteArtReferences({ contentBase, skipDirectories, contentPackage, records }) {
    const byAddress = new Map(records.map((record) => [record.address.canonical, record]));
    const byPath = new Map(records.map((record) => [record.asset?.path, record]));
    const vocabulary = {
        system: ASSET_SYSTEM,
        package: contentPackage,
        types: ASSET_TYPE_NAMES,
        packages: new Set([contentPackage]),
    };
    /** @returns {string|undefined} The canonical address, when it is this package's. */
    const ownAddress = (value, defaultType, accepts) => {
        const tuple = artTarget(value, defaultType, accepts, vocabulary);
        if (tuple.reason || tuple.package !== contentPackage || !isAssetType(tuple.type)) {
            return undefined;
        }
        return renderAddress(tuple);
    };

    const out = [];
    for (const note of walkMarkdownTree(contentBase, { skipDirectories })) {
        if (!note.frontmatter) continue;
        const file = path.relative(process.cwd(), note.absPath);
        let raw;
        const rawText = () => (raw ??= fs.readFileSync(note.absPath, "utf8"));

        for (const slot of ART_SLOTS) {
            const value = note.frontmatter.data?.[slot.key];
            if (typeof value !== "string" || !value || value === slot.declines) continue;
            const address = ownAddress(value, slot.type, slot.accepts);
            if (!address) continue;
            out.push({
                file,
                ...positionOfFrontmatterPath(rawText(), ["data", slot.key]),
                written: value,
                record: byAddress.get(address) ?? null,
            });
        }

        const body = note.body ?? "";
        const at = (offset) => bodyPosition(body, offset, note.bodyLine ?? 1, note.bodyColumn ?? 1);
        for (const embed of embedsIn(body)) {
            const address = ownAddress(embed.written, EMBED_DEFAULT_TYPE, undefined);
            if (!address) continue;
            out.push({
                file,
                ...at(embed.index),
                written: embed.written,
                record: byAddress.get(address) ?? null,
            });
        }
        for (const image of imagesIn(body)) {
            let forms;
            try {
                forms = resolvePathname(image.src, { contentPackage });
            } catch {
                continue;
            }
            if (forms?.state !== "package" || forms.package !== contentPackage) continue;
            const root = forms.suffix.split("/")[0];
            if (!DEPLOYED_ASSET_TYPES.some((type) => type.root === root)) continue;
            out.push({
                file,
                ...at(image.index),
                written: image.src,
                record: byPath.get(forms.suffix) ?? null,
            });
        }
    }
    return out;
}

/**
 * The findings a publish reports against the package's notes.
 *
 * Both are warnings:
 *
 * - a note names a picture the package does not have, so no address answers
 *   it and nothing is published for it;
 * - a note names a picture the package leaves out, and the CDN does not hold
 *   it, so a world adding the set gets no file for that document.
 *
 * @param {ReturnType<typeof noteArtReferences>} references - From
 *   {@link noteArtReferences}.
 * @param {object} opts
 * @param {string} opts.contentPackage - The content package.
 * @param {ReadonlySet<string>} opts.published - Every address on the CDN at
 *   its planned size.
 * @param {ReadonlySet<object>} opts.excluded - The records the package leaves
 *   out.
 * @returns {Array<{file: string, line?: number, column?: number,
 *   severity: "warning", rule: string, message: string}>} In note order.
 */
export function noteArtFindings(references, { contentPackage, published, excluded }) {
    const findings = [];
    for (const { record, written, ...where } of references) {
        if (!record) {
            findings.push({
                ...where,
                severity: "warning",
                rule: "art.cdn-picture-unknown",
                message:
                    `\`${written}\` names a picture the \`${contentPackage}\` package does not ` +
                    "have, so no address answers it and the CDN has nothing to publish for it",
            });
        } else if (excluded.has(record) && !published.has(record.address.canonical)) {
            findings.push({
                ...where,
                severity: "warning",
                rule: "art.cdn-left-out-missing",
                message:
                    `\`${record.address.canonical}\` is left out of the package and is not on ` +
                    "the CDN, so a world adding this set has no file for it",
            });
        }
    }
    return findings;
}
