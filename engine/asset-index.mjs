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
 * The **asset record**: one line of the content index per addressable file.
 *
 * `engine/content-index.mjs` walks `assets/content` and emits a record per note.
 * This walks the three asset roots beside it and emits a record per file, into
 * the same JSON Lines index. There is no asset-specific index and no asset
 * emitter that a consumer has to know about separately — one file, two record
 * shapes, and the module says so.
 * Configured private masters supply their records by embedded Address; their
 * public paths identify rendered derivatives.
 *
 * **What an asset record is not.** It carries no frontmatter, no anchors, no
 * `foundry` block and no page address. A file declares nothing about itself, so
 * there is nothing to copy through; it compiles into no document, so there is no
 * UUID; and it publishes no page, so `address` carries the canonical key and no
 * slug. A reader tells the two shapes apart by the `asset` block, which is what
 * {@link module:engine/index-records.isAssetRecord} asks.
 *
 * **`path` is the source path.** The record is emitted by the package holding
 * the bytes, so its path is that package's path — relative to that package's
 * `assets/` directory — and names where the file sits in the repository. The
 * book stages from it. Foundry and the website serve the **deployed** layout
 * instead, `<icons|images>/<basename>`, which follows from the same path by
 * dropping the directories between the type root and the file — see
 * {@link module:engine/asset-shipping}.
 *
 * **Provenance resolves per address**, and the rule is stated rather than
 * inferred from a directory:
 *
 * 1. A sibling `<filename.ext>.yaml`, which **replaces** an inherited record
 *    wholesale rather than merging over it. Merging would make a record's
 *    meaning depend on what a directory two levels up happens to say, and a
 *    sidecar exists precisely because that answer is wrong for this one file.
 * 2. Otherwise the nearest `provenance.yaml`, searching the file's own directory
 *    and then its ancestors, stopping at the type root.
 * 3. Otherwise the credit the file carries in its own embedded metadata — the
 *    XMP packet a master carries, in a PNG, WebP, JPEG or SVG — read with the
 *    master reader and held to the same keys.
 * 4. Otherwise nothing — and a file no record covers is a **finding** at the
 *    file. Every asset states who holds its rights, the terms it is used under
 *    and whether it is machine-generated, because the stage decides from those
 *    three answers whether the file ships.
 *
 * Resolution is **per file**, never per folder. One directory routinely holds
 * files covered by its own `provenance.yaml` beside files a sidecar answers for,
 * so nothing reads one file's answer as its neighbour's.
 *
 * An unknown key in a provenance file is a **finding** rather than a silent
 * drop: `licence` beside `license` is otherwise an attribution record that looks
 * complete and carries nothing.
 *
 * **`role` names what the picture is for**, from a closed set, and belongs to
 * the `image` type only — an `icon` address carries one nominal size per medium
 * whatever the file holds, so a `role` declared there is a finding and is
 * dropped rather than carried through. **`width` and `height` come from the
 * walk itself**, read from the file's own header rather than declared, and are
 * blank for an SVG, which has no pixel dimensions to state.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { readCanonicalKey, renderAddress } from "./address.mjs";

import YAML from "yaml";

import { canonicalKey } from "./content-address.mjs";
import { ART_SUBJECTS } from "./art-subjects.mjs";
import { emitDiagnostic, formatDiagnostic, positionOfYamlPath } from "./diagnostics.mjs";
import { isErrorFinding, referenceSeverity } from "./reference-warnings.mjs";
import { ASSET_SYSTEM, ASSET_TYPES, imageDimensions, isAssetShortcode } from "./asset-types.mjs";
import {
    readJpegProvenance,
    readProvenance,
    readSvgProvenance,
    readWebpProvenance,
    sniffFormat,
    tolerateInvalidAi,
} from "./art-provenance-core.mjs";

/**
 * The closed set of roles a picture may declare.
 *
 * Shared with the field declaration below and with every medium that sizes a
 * picture by its role, so the vocabulary cannot drift between the record that
 * carries it and the renderer that reads it.
 *
 * @type {readonly string[]}
 */
export const ASSET_ROLES = Object.freeze(["portrait", "emblem", "banner", "plate", "map"]);

/**
 * The file a directory records provenance for its subtree in.
 *
 * @type {string}
 */
export const PROVENANCE_FILE = "provenance.yaml";

/**
 * The suffix a per-file provenance sidecar carries.
 *
 * Appended to the **whole** filename, extension included — `anvil.svg.yaml`,
 * not `anvil.yaml` — because the address holds one file whose format is free to
 * change, and a sidecar named after the address alone would be orphaned the day
 * an SVG became a WebP without anything saying so.
 *
 * @type {string}
 */
export const PROVENANCE_SIDECAR_SUFFIX = ".yaml";

/**
 * One field of the `asset` block.
 *
 * @typedef {object} AssetRecordField
 * @property {string} name - The key inside `asset`.
 * @property {"walk"|"provenance"|"master"} from - Where the value comes from: the walk
 *   itself, the provenance sidecar resolved for the address, or embedded master metadata.
 * @property {boolean} [required] - Whether a provenance record that exists must
 *   state this key. Omitting one is a finding rather than a blank, because a
 *   record resolves wholesale: the nearest one is the whole answer, so a key it
 *   leaves out is not inherited from above but simply absent.
 * @property {"boolean"|"integer"|"address"|"strings"} [type] - The value's own type, for a field
 *   whose answer is not a string. Omitted for every string field; `ai` carries
 *   the YAML boolean itself rather than a stringified copy, and `width` and
 *   `height` carry the pixel count the walk measured. A master Address is null
 *   when absent. Each is refused rather
 *   than coerced when the value does not match.
 * @property {readonly string[]} [values] - The closed set a provenance
 *   declaration must choose one of; a value outside it is a finding and the
 *   key is left blank, the same treatment an `ai` value of the wrong shape
 *   gets. `role` is the one field that carries it.
 * @property {string} [onlyType] - The one asset type this field may be
 *   declared for. A provenance record stating it for another type is a
 *   finding, and the value is dropped rather than carried through.
 * @property {string} describe - One line, for the author-facing reference.
 */

/**
 * Every field an `asset` block carries, in the order it is documented.
 *
 * **The emitter builds a record from this list**, rather than from a literal
 * that a second list somewhere else would have to be kept in step with. So a
 * field added here is emitted, a field removed here stops being emitted, and the
 * completeness guard derives what it checks from the same declaration instead of
 * hand-copying it.
 *
 * Every field is present: master-only Addresses are null when absent; other
 * fields are blank where nothing states them.
 * A fixed record shape is what lets a consumer read `asset.license` without branching on
 * whether the package happened to record one, and blank is the honest answer to
 * "what does this package say about where this file came from" when it says
 * nothing.
 *
 * @type {readonly AssetRecordField[]}
 */
export const ASSET_RECORD_FIELDS = Object.freeze([
    Object.freeze({
        name: "path",
        from: "walk",
        describe:
            "Where the file sits inside the emitting package's asset directory. " +
            "Each consumer joins its own root onto it.",
    }),
    Object.freeze({
        name: "attribution",
        from: "provenance",
        type: "strings",
        required: true,
        describe: "Ordered public credit strings for the contributors.",
    }),
    Object.freeze({
        name: "source",
        from: "provenance",
        describe: "Where it came from — a URL, or a sentence.",
    }),
    Object.freeze({
        name: "ai",
        from: "provenance",
        required: true,
        type: "boolean",
        describe:
            "Whether the file is machine-generated — the YAML boolean `true` " +
            "or `false`, never a string. Required: a record that does not say " +
            "is a finding.",
    }),
    Object.freeze({
        name: "subject",
        from: "provenance",
        values: ART_SUBJECTS,
        describe: "The author-declared subject of an image or icon.",
    }),
    Object.freeze({
        name: "kind",
        from: "provenance",
        describe: "The optional kind of an image or icon.",
    }),
    Object.freeze({
        name: "nonAiAlternative",
        from: "master",
        type: "address",
        describe:
            "The canonical Address of the master's non-AI image or icon alternative, or null. Master-only; provenance sidecars cannot declare it.",
    }),
    Object.freeze({
        name: "license",
        from: "provenance",
        required: true,
        describe: "The license it is used under — an SPDX identifier, or terms.",
    }),
    Object.freeze({
        name: "notes",
        from: "provenance",
        describe: "Anything else a person reading the attribution needs.",
    }),
    Object.freeze({
        name: "role",
        from: "provenance",
        onlyType: "image",
        values: ASSET_ROLES,
        describe:
            "What the picture is for — portrait, emblem, banner, plate or map. " +
            "Absent for an ordinary picture, and refused outside that set. " +
            "The `image` type only; a value on an `icon` address is a finding.",
    }),
    Object.freeze({
        name: "width",
        from: "walk",
        type: "integer",
        describe:
            "The file's pixel width, read from its own header during the " +
            "asset walk. Blank for an SVG, which has no pixel dimensions.",
    }),
    Object.freeze({
        name: "height",
        from: "walk",
        type: "integer",
        describe:
            "The file's pixel height, read from its own header during the " +
            "asset walk. Blank for an SVG, which has no pixel dimensions.",
    }),
]);

/**
 * The keys a provenance file may declare.
 *
 * Derived from {@link ASSET_RECORD_FIELDS} rather than restated, so the file
 * format and the record cannot disagree about which keys exist.
 *
 * @type {ReadonlySet<string>}
 */
export const PROVENANCE_KEYS = Object.freeze(
    new Set([
        ...ASSET_RECORD_FIELDS.filter((field) => field.from === "provenance").map(
            (field) => field.name,
        ),
        "description",
    ]),
);

/**
 * The keys a provenance file must state.
 *
 * Derived from {@link ASSET_RECORD_FIELDS} for the same reason the key set is:
 * the rule and the record cannot disagree about which keys are required.
 *
 * @type {ReadonlySet<string>}
 */
export const REQUIRED_PROVENANCE_KEYS = Object.freeze(
    new Set(
        ASSET_RECORD_FIELDS.filter((field) => field.from === "provenance" && field.required).map(
            (field) => field.name,
        ),
    ),
);

/**
 * The provenance field declaring each key, by name.
 *
 * Read in the parsing loop below to ask whether a key has its own `type`
 * rather than the ordinary string one — derived from {@link ASSET_RECORD_FIELDS}
 * for the same reason {@link PROVENANCE_KEYS} is, so the field declaration
 * stays the one place a key's shape is stated.
 *
 * @type {ReadonlyMap<string, AssetRecordField>}
 */
const PROVENANCE_FIELD_BY_KEY = new Map(
    ASSET_RECORD_FIELDS.filter((field) => field.from === "provenance").map((field) => [
        field.name,
        field,
    ]),
);

/**
 * What a file carries when its record omits a required key, by key.
 *
 * @type {Readonly<Record<string, string>>}
 */
const MISSING_KEY_CONSEQUENCE = Object.freeze({
    attribution: "no attribution",
    license: "no license",
    ai: "no statement of whether it is machine-generated, which counts as non-AI",
});

/**
 * Read one provenance file, reporting every key that is not a provenance key.
 *
 * @param {string} file - The provenance file.
 * @param {object[]} findings - Collects a diagnostic per unknown key.
 * @returns {Record<string, string|boolean>} The recognised keys — a string for
 *   every field but `ai`, which carries the YAML boolean itself.
 */
function readProvenanceFile(file, findings) {
    let text;
    try {
        text = fs.readFileSync(file, "utf8");
    } catch (err) {
        findings.push({
            rule: "asset.provenance-unreadable",
            file,
            severity: "error",
            message: `provenance file cannot be read: ${err.message}`,
        });
        return {};
    }

    let parsed;
    try {
        parsed = YAML.parse(text);
    } catch (err) {
        findings.push({
            rule: "asset.provenance-yaml-invalid",
            file,
            severity: "error",
            message: `provenance file is not valid YAML: ${err.message}`,
        });
        return {};
    }
    // An empty file is a record that states nothing, and is held to the
    // required keys below like any other.
    if (parsed == null) parsed = {};
    if (typeof parsed !== "object" || Array.isArray(parsed)) {
        findings.push({
            rule: "asset.provenance-not-map",
            file,
            severity: "error",
            message:
                "a provenance file is a map of " +
                `${[...PROVENANCE_KEYS].join(", ")} — this one is not a map`,
        });
        return {};
    }

    const out = {};
    for (const [key, value] of Object.entries(parsed)) {
        if (!PROVENANCE_KEYS.has(key)) {
            findings.push({
                rule: "asset.provenance-key-unknown",
                file,
                ...positionOfYamlPath(text, [key], { key: true }),
                severity: "error",
                message:
                    `\`${key}\` is not a provenance key — a record states ` +
                    `${[...PROVENANCE_KEYS].join(", ")}, and anything else is ` +
                    "dropped rather than recorded",
            });
            continue;
        }
        const field = PROVENANCE_FIELD_BY_KEY.get(key);
        if (["attribution", "kind", "description"].includes(key) && typeof value !== "string") {
            findings.push({
                rule: "asset.provenance-text-invalid",
                file,
                ...positionOfYamlPath(text, [key], { key: true }),
                severity: "error",
                message: `\`${key}\` must be a single text string`,
            });
            continue;
        }
        if (field?.type === "boolean") {
            if (typeof value === "boolean") {
                out[key] = value;
            } else {
                // Distinct from the unknown-key finding above: this key is
                // recognised, and the problem is the shape of its value — a
                // quoted `"false"` or a YAML `yes`/`1` would otherwise be
                // stringified and read as truthy regardless of which it was.
                findings.push({
                    rule: "asset.provenance-boolean-invalid",
                    file,
                    ...positionOfYamlPath(text, [key], { key: true }),
                    severity: "error",
                    message:
                        `\`${key}\` must be the YAML boolean \`true\` or \`false\`, ` +
                        `not ${JSON.stringify(value)}`,
                });
            }
            continue;
        }
        if (field?.values) {
            if (field.values.includes(value)) {
                out[key] = value;
            } else {
                // Distinct from the unknown-key finding above: this key is
                // recognised, and the problem is that its value is not one of
                // the closed set it accepts.
                findings.push({
                    rule: "asset.provenance-value-invalid",
                    file,
                    ...positionOfYamlPath(text, [key], { key: true }),
                    severity: "error",
                    message:
                        `\`${key}\` must be one of ${field.values.join(", ")}, ` +
                        `not ${JSON.stringify(value)}`,
                });
            }
            continue;
        }
        out[key] = value == null ? "" : String(value);
    }

    // A record resolves wholesale — the nearest one is the whole answer, and no
    // ancestor fills a key it leaves out. So an omitted `attribution`, `license`
    // or `ai` is not a value inherited from above; it is a file with no stated
    // rights holder, no stated terms, or no statement of whether a machine made
    // it, which is the one thing a provenance record exists to prevent.
    // Reported against the file rather than a line, because the fault is an
    // absence and has no position. An `ai` that is present but not a boolean
    // already has its own finding above.
    for (const key of REQUIRED_PROVENANCE_KEYS) {
        const field = PROVENANCE_FIELD_BY_KEY.get(key);
        const stated =
            (
                field?.type === "boolean" ||
                (key === "attribution" &&
                    Object.hasOwn(parsed, key) &&
                    typeof parsed[key] !== "string")
            ) ?
                Object.hasOwn(parsed, key)
            :   Boolean(out[key]);
        if (stated) continue;
        findings.push(missingKeyFinding(file, key, "this one does not"));
    }
    return out;
}

/**
 * The finding for a required key a record leaves out.
 *
 * @param {string} file - The file the fault is reported at.
 * @param {string} key - The missing provenance key.
 * @param {string} tail - How the message closes its first sentence.
 * @returns {object} The diagnostic.
 */
function missingKeyFinding(file, key, tail) {
    return {
        rule: "asset.provenance-key-missing",
        file,
        severity: "error",
        message:
            `a provenance record states \`${key}\`, and ${tail}. ` +
            "A record replaces rather than extends the one above it, so every " +
            `file it covers would carry ${MISSING_KEY_CONSEQUENCE[key] ?? `no ${key}`}`,
    };
}

/**
 * The picture formats whose embedded metadata supplies a credit, by extension.
 *
 * @type {Readonly<Record<string, "png"|"webp"|"jpeg"|"svg">>}
 */
const EMBEDDED_FORMATS = Object.freeze({
    ".png": "png",
    ".webp": "webp",
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".svg": "svg",
});

/**
 * Read the credit a picture carries in its own embedded metadata.
 *
 * The packet is read by the readers masters use, and its fields become the
 * keys a provenance record states: `dc:creator` is `attribution`, `hl:license`
 * is `license`, `hl:ai` is `ai`, and `hl:subject`, `hl:kind`, `hl:description`
 * and `source` carry over. A file whose bytes are not the format its extension
 * names, or that states none of these, has no embedded credit.
 *
 * @param {string} file - The picture.
 * @param {object[]} findings - Collects a diagnostic when the metadata cannot be read.
 * @returns {Record<string, string|string[]|boolean>|null} The recognised keys, or
 *   null when the file carries no credit of its own.
 */
function embeddedProvenance(file, findings) {
    const format = EMBEDDED_FORMATS[path.extname(file).toLowerCase()];
    if (!format) return null;
    let record;
    try {
        const bytes = fs.readFileSync(file);
        if (sniffFormat(bytes) !== format) return null;
        const read =
            format === "png" ? readProvenance
            : format === "webp" ? readWebpProvenance
            : format === "jpeg" ? readJpegProvenance
            : readSvgProvenance;
        record = tolerateInvalidAi(() => read(bytes)).record;
    } catch (err) {
        findings.push({
            rule: "asset.provenance-unreadable",
            file,
            severity: "error",
            message: `embedded metadata cannot be read: ${err.message}`,
        });
        return {};
    }
    const out = {};
    const aiInvalid = record.aiInvalid === true;
    if (aiInvalid) {
        findings.push({
            rule: "asset.provenance-boolean-invalid",
            file,
            severity: "error",
            message: "`ai` must be the boolean `true` or `false`",
        });
    }
    const creators =
        Array.isArray(record.creator) ?
            record.creator.filter((entry) => typeof entry === "string" && entry.trim())
        :   [];
    if (creators.length) out.attribution = creators;
    if (typeof record.license === "string" && record.license.trim()) out.license = record.license;
    if (typeof record.ai === "boolean") out.ai = record.ai;
    for (const key of ["subject", "kind", "description", "source"]) {
        if (typeof record[key] === "string" && record[key].trim()) out[key] = record[key];
    }
    if (aiInvalid) Object.defineProperty(out, "aiInvalid", { value: true });
    return aiInvalid || Object.keys(out).length ? out : null;
}

/**
 * Hold an embedded record to the keys a provenance file must state.
 *
 * @param {string} file - The picture, where each finding is reported.
 * @param {Record<string, string|string[]|boolean>} embedded - The recognised keys.
 * @param {object[]} findings - Collects a diagnostic per fault.
 * @returns {Record<string, string|string[]|boolean>} The record without a
 *   `subject` that is not one of the allowed values.
 */
function checkEmbeddedProvenance(file, embedded, findings) {
    for (const key of REQUIRED_PROVENANCE_KEYS) {
        if (Object.hasOwn(embedded, key)) continue;
        // An invalid `ai` is already reported as its own field error.
        if (key === "ai" && embedded.aiInvalid) continue;
        findings.push(missingKeyFinding(file, key, "this file's embedded metadata does not"));
    }
    const subject = PROVENANCE_FIELD_BY_KEY.get("subject");
    if (embedded.subject !== undefined && !subject?.values?.includes(embedded.subject)) {
        findings.push({
            rule: "asset.provenance-value-invalid",
            file,
            severity: "error",
            message:
                `\`subject\` must be one of ${subject?.values?.join(", ")}, ` +
                `not ${JSON.stringify(embedded.subject)}`,
        });
        const { subject: _dropped, ...rest } = embedded;
        return rest;
    }
    return embedded;
}

/**
 * The provenance a directory inherits, memoised per directory.
 *
 * The walk asks this once per file and the answer is the same for every file in
 * a directory, so a tree of 4,500 icons would otherwise re-read and re-parse the
 * same thirty-odd files thousands of times.
 *
 * @param {string} dir - The directory the file sits in.
 * @param {string} root - The type root the search stops at.
 * @param {Map<string, Record<string, string>|null>} cache - Per-directory answers.
 * @param {object[]} findings - Collects a diagnostic per unknown key.
 * @returns {Record<string, string>|null} The nearest record, or null.
 */
function inheritedProvenance(dir, root, cache, findings) {
    if (cache.has(dir)) return cache.get(dir);
    const own = path.join(dir, PROVENANCE_FILE);
    let answer;
    if (fs.existsSync(own)) {
        // The nearest record is the whole answer. It is not merged with the one
        // above it, so a record states every key it means to claim and a reader
        // needs only the file in front of them to know what a file carries.
        answer = readProvenanceFile(own, findings);
    } else if (path.resolve(dir) === path.resolve(root)) {
        // The search stops at the type root: `assets/` above it is the
        // package's own furniture, and a record there would speak for trees it
        // says nothing about.
        answer = null;
    } else {
        answer = inheritedProvenance(path.dirname(dir), root, cache, findings);
    }
    cache.set(dir, answer);
    return answer;
}

/**
 * The `asset` block for one file.
 *
 * @param {Record<string, unknown>} walkValues - Every `from: "walk"` field's
 *   value, keyed by field name.
 * @param {Record<string, string|boolean>|null} provenance - The resolved record.
 * @param {string} type - The asset type this file was walked as, so a field
 *   declaring `onlyType` can be dropped for every other type.
 * @returns {Record<string, string|string[]|boolean|number|null>} The block, every field
 *   present — blank (`""`) for a string or integer field nothing states,
 *   `false` for `ai`.
 */
function assetBlock(walkValues, provenance, type) {
    const block = {};
    for (const field of ASSET_RECORD_FIELDS) {
        if (field.from === "master") {
            block[field.name] = null;
            continue;
        }
        if (["subject", "kind"].includes(field.name) && !["image", "icon"].includes(type)) {
            block[field.name] = null;
            continue;
        }
        if (field.onlyType && field.onlyType !== type) {
            block[field.name] = field.type === "boolean" ? false : "";
            continue;
        }
        const value = field.from === "walk" ? walkValues[field.name] : provenance?.[field.name];
        if (field.type === "strings") {
            block[field.name] =
                Array.isArray(value) ? value.filter((entry) => typeof entry === "string")
                : typeof value === "string" && value ? [value]
                : [];
        } else if (field.type === "boolean") {
            block[field.name] = typeof value === "boolean" ? value : false;
        } else if (field.type === "integer") {
            block[field.name] = typeof value === "number" ? value : "";
        } else {
            block[field.name] = typeof value === "string" ? value : "";
        }
    }
    return block;
}

/**
 * Every file under one root that is an asset of its type.
 *
 * The layout beneath the root is arbitrary, so the walk derives the address from
 * the file it finds and never from the path above it.
 *
 * @param {string} rootDir - The absolute root directory.
 * @param {readonly string[]} extensions - Lowercase, dot-led.
 * @yields {{absPath: string, relPath: string, shortcode: string}}
 */
function* walkAssetRoot(rootDir, extensions) {
    if (!fs.existsSync(rootDir)) return;
    const stack = [rootDir];
    while (stack.length > 0) {
        const dir = stack.pop();
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            // A directory that cannot be read holds no address this build can
            // state. Reported by the caller, which knows the root it is walking.
            continue;
        }
        for (const entry of entries) {
            const absPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                stack.push(absPath);
                continue;
            }
            if (!entry.isFile()) continue;
            const ext = path.extname(entry.name).toLowerCase();
            if (!extensions.includes(ext)) continue;
            yield {
                absPath,
                relPath: path.relative(rootDir, absPath).split(path.sep).join("/"),
                shortcode: entry.name.slice(0, entry.name.length - ext.length),
            };
        }
    }
}

/**
 * Read a package's asset trees into index records.
 *
 * @param {string} assetsBase - The package's asset directory, the three roots'
 *   parent. A directory that does not exist yields nothing: a package with no
 *   art is ordinary.
 * @param {object} options - Options.
 * @param {string} options.contentPackage - The package the trees belong to.
 * @param {object[]} [options.problems] - Supplied by a **reader**: a file that
 *   cannot be addressed is pushed here as a diagnostic and skipped. Omitted, it
 *   throws — the contract the emitter needs, since an index missing an asset
 *   asserts that the address does not exist.
 * @param {Record<string, any>[]} [options.masterRecords] - Records derived from private masters.
 * @param {object[]} [options.warnings] - Receives public assets superseded by masters.
 * @param {Record<string, any>[]} [options.assetRecords] - Verified own artwork records; when supplied, local image and icon roots are not read.
 * @returns {Array<Record<string, any>>} One record per addressable file, in walk
 *   order; the caller imposes the index's total order.
 * @throws {Error} When any finding is made and no `problems` array was
 *   supplied. Its message is every finding as a located diagnostic line, one
 *   per line; `file` and `position` name the first.
 */
export function collectAssetRecords(
    assetsBase,
    { contentPackage, problems, masterRecords = [], warnings, assetRecords },
) {
    const records = [];
    const findings = [];
    const masterAddresses = new Set(masterRecords.map((record) => record.address.canonical));

    // Collected rather than thrown at the point of discovery, so an emitter and
    // a reader see the same set: the emitter throws on the first of them below,
    // while a reader gets every one at once instead of losing the rest to the
    // first bad filename.
    const report = (rule, file, message) =>
        findings.push({ rule, file, severity: referenceSeverity(rule), message });
    const subjectReports = new Set();

    for (const { type, root, extensions } of ASSET_TYPES) {
        if (assetRecords !== undefined && ["image", "icon"].includes(type)) continue;
        const rootDir = path.join(assetsBase, root);
        const cache = new Map();
        /** @type {Map<string, string>} shortcode → the file already claiming it. */
        const claimed = new Map();

        for (const { absPath, relPath, shortcode } of walkAssetRoot(rootDir, extensions)) {
            if (!isAssetShortcode(shortcode)) {
                report(
                    "asset.shortcode-invalid",
                    absPath,
                    `"${shortcode}" is not a shortcode — an asset is addressed ` +
                        `\`${contentPackage}-${ASSET_SYSTEM}-${type}-<shortcode>\`, and a ` +
                        "shortcode is lowercase letters and digits only, so this file " +
                        "has no address. Rename it",
                );
                continue;
            }
            const address = canonicalKey(contentPackage, ASSET_SYSTEM, type, shortcode);
            if (masterAddresses.has(address)) {
                warnings?.push({
                    rule: "asset.public-superseded-by-master",
                    file: absPath,
                    severity: "warning",
                    message: `public asset ${address} is superseded by a private master`,
                });
                continue;
            }
            const already = claimed.get(shortcode);
            if (already) {
                report(
                    "asset.shortcode-duplicate",
                    absPath,
                    `two files under ${root}/ are named "${shortcode}", so both ` +
                        `claim \`${contentPackage}-${ASSET_SYSTEM}-${type}-${shortcode}\` — ` +
                        `the other is ${already}. A root's shortcodes are one flat ` +
                        "namespace however deeply it nests, so rename one of them",
                );
                continue;
            }
            claimed.set(shortcode, relPath);

            const sidecar = `${absPath}${PROVENANCE_SIDECAR_SUFFIX}`;
            let provenance =
                fs.existsSync(sidecar) ?
                    readProvenanceFile(sidecar, findings)
                    // A sidecar replaces an inherited record wholesale, so the
                    // ancestor walk is not consulted when one is present.
                :   inheritedProvenance(path.dirname(absPath), rootDir, cache, findings);

            // A file with no record of either kind states its credit in its own
            // metadata, as a master does. A record, when present, always wins.
            let embedded = false;
            if (provenance === null && ["image", "icon"].includes(type)) {
                const own = embeddedProvenance(absPath, findings);
                if (own !== null) {
                    provenance = checkEmbeddedProvenance(absPath, own, findings);
                    embedded = true;
                }
            }

            // A file no provenance record covers is a warning, and the index
            // leaves it out: the stage ships a file only on its attribution
            // and license, so a reference to it reports as unresolved.
            if (provenance === null) {
                report(
                    "asset.provenance-uncovered",
                    absPath,
                    `no provenance record covers this file, so the build leaves it out — add \`${path.basename(absPath)}` +
                        `${PROVENANCE_SIDECAR_SUFFIX}\` beside it, or a \`${PROVENANCE_FILE}\` ` +
                        `in its directory or one above it up to ${root}/` +
                        (["image", "icon"].includes(type) ?
                            ", or embed the credit in the file's own metadata"
                        :   "") +
                        ". Every asset states " +
                        "its attribution, its license and whether it is machine-generated, " +
                        "and the stage ships a file only on those answers",
                );
                continue;
            }

            if (["image", "icon"].includes(type) && provenance !== null) {
                let source = embedded ? absPath : sidecar;
                if (!embedded && !fs.existsSync(source)) {
                    let dir = path.dirname(absPath);
                    while (true) {
                        const candidate = path.join(dir, PROVENANCE_FILE);
                        if (fs.existsSync(candidate)) {
                            source = candidate;
                            break;
                        }
                        if (path.resolve(dir) === path.resolve(rootDir)) break;
                        dir = path.dirname(dir);
                    }
                }
                const message =
                    !provenance.subject ?
                        `an image or icon needs a subject: ${ART_SUBJECTS.join(", ")}`
                    : provenance.subject === "other" && !provenance.description?.trim() ?
                        "subject other requires a short description in provenance"
                    :   undefined;
                const key = `${source}\0${message}`;
                if (message && !subjectReports.has(key)) {
                    subjectReports.add(key);
                    const location =
                        provenance.subject && !embedded ?
                            positionOfYamlPath(fs.readFileSync(source, "utf8"), ["subject"], {
                                key: true,
                            })
                        :   {};
                    findings.push({
                        rule: "asset.provenance-subject-invalid",
                        file: source,
                        ...location,
                        severity: "error",
                        message,
                    });
                }
            }

            for (const field of ASSET_RECORD_FIELDS) {
                if (field.onlyType && field.onlyType !== type && provenance?.[field.name]) {
                    report(
                        "asset.field-type-mismatch",
                        absPath,
                        `\`${field.name}\` only applies to the \`${field.onlyType}\` type, ` +
                            `and this address is \`${type}\` — the declaration is dropped`,
                    );
                }
            }

            const dimensions = imageDimensions(absPath, path.extname(absPath).toLowerCase());

            records.push({
                package: contentPackage,
                type,
                shortcode,
                // The canonical key, and no slug: an asset publishes no page, so
                // there is no page address for a slug to name.
                address: {
                    canonical: canonicalKey(contentPackage, ASSET_SYSTEM, type, shortcode),
                },
                asset: assetBlock(
                    {
                        path: `${root}/${relPath}`,
                        width: dimensions?.width,
                        height: dimensions?.height,
                    },
                    provenance,
                    type,
                ),
            });
        }
    }

    if (assetRecords !== undefined) {
        const seen = new Set();
        for (const record of assetRecords) {
            const address = readCanonicalKey(record?.address?.canonical);
            if (
                !address ||
                address.package !== contentPackage ||
                address.system !== "none" ||
                !["image", "icon"].includes(address.type) ||
                record.package !== contentPackage ||
                record.type !== address.type ||
                record.shortcode !== address.shortcode ||
                !record.asset ||
                Object.keys(record).some(
                    (key) => !["package", "type", "shortcode", "address", "asset"].includes(key),
                )
            )
                throw new Error(
                    "supplied artwork must contain only this package's image and icon asset records",
                );
            const key = renderAddress(address);
            if (seen.has(key)) throw new Error(`duplicate supplied artwork address: ${key}`);
            seen.add(key);
        }
    }
    records.push(...masterRecords, ...(assetRecords ?? []));

    if (!problems)
        for (const finding of findings) if (!isErrorFinding(finding)) emitDiagnostic(finding);
    const errors = problems ? findings : findings.filter(isErrorFinding);
    if (errors.length) {
        if (!problems) {
            // Every finding, each a located diagnostic line, so a tree with a
            // dozen uncovered files is fixed in one pass rather than one
            // rebuild per file.
            const first = errors[0];
            const err = new Error(errors.map(formatDiagnostic).join("\n"));
            err.file = first.file;
            if (first.line) err.position = { line: first.line, column: first.column };
            /** @type {any} */ (err).located = true;
            throw err;
        }
        problems.push(...findings);
    }
    return records;
}
