/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Private image inputs keyed by their embedded address. */
import fs from "node:fs";
import { PNG } from "pngjs";
import { checkCompositionSources } from "./art-composition.mjs";
import path from "node:path";
import { canonicalKey, readCanonicalKey } from "./address.mjs";
import { renderAddress } from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import {
    provenanceAi,
    validateArtSubject,
    artSubjectPosition,
    assertPublicCreators,
    MISSING_ALTERNATIVE,
    readProvenance,
    readSvgProvenance,
    sniffFormat,
} from "./art-provenance-core.mjs";
import { imageDimensions } from "./asset-types.mjs";
import { copyArtSource, setArtSource } from "./art-source.mjs";
import {
    isMasterPath,
    masterChecksum,
    masterIconName,
    masterReference,
    masterRepositoryPath,
} from "./art-master-identity.mjs";
import { collectGameIcons, GAME_ICONS_DIRECTORY } from "./game-icons.mjs";

/**
 * Refuse an ordinary asset source that reaches a private master root.
 * @param {readonly string[]} roots Private master roots.
 * @param {readonly string[]} sources Asset and output roots.
 * @param {{inspectChildren?: boolean, role?: "input"|"output"}} [options] Path role and whether it follows child links.
 * @returns {void}
 */
export function assertPrivateArtRoots(roots, sources, options = {}) {
    assertSeparateArtRoots(roots, sources, "private master root", options);
}

/**
 * Check for overlap through existing ancestors and links inside each source.
 * @param {readonly string[]} roots Protected trees.
 * @param {readonly string[]} sources Paths that must stay separate.
 * @param {string} label Name of the protected tree in the error.
 * @param {{inspectChildren?: boolean, role?: "input"|"output"}} [options] Source role and whether to inspect children.
 */
export function assertSeparateArtRoots(
    roots,
    sources,
    label,
    { inspectChildren = true, role = "output" } = {},
) {
    if (!roots.length) return;
    const physicalPaths = new Map();
    const physical = (value) => {
        if (physicalPaths.has(value)) return physicalPaths.get(value);
        let ancestor = path.resolve(value);
        const suffix = [];
        while (!fs.existsSync(ancestor)) {
            const parent = path.dirname(ancestor);
            if (parent === ancestor) return path.resolve(value);
            suffix.unshift(path.basename(ancestor));
            ancestor = parent;
        }
        const resolved = path.resolve(fs.realpathSync(ancestor), ...suffix);
        physicalPaths.set(value, resolved);
        return resolved;
    };
    const inside = (left, right) => {
        const rel = path.relative(physical(left), physical(right));
        return (
            rel === "" ||
            (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel))
        );
    };
    const visited = new Set();
    const check = (source) => {
        for (const root of roots)
            if (inside(root, source) || inside(source, root))
                throw new Error(`${label} ${root} overlaps ${role} ${source}; move one of them`);
        if (!fs.existsSync(source)) return;
        const real = physical(source);
        if (visited.has(real)) return;
        visited.add(real);
        if (inspectChildren && fs.statSync(source).isDirectory())
            for (const name of fs.readdirSync(source)) check(path.join(source, name));
    };
    for (const source of sources) check(source);
}

/**
 * Whether the PNG chunk headers alone show that no pixel is transparent.
 *
 * A grayscale or RGB image with no `tRNS` chunk before its pixel data has no
 * alpha. Any other image needs its samples read.
 *
 * @param {Buffer|Uint8Array} bytes - PNG master bytes.
 * @returns {boolean} True when the headers prove the image opaque.
 */
function headersShowOpaque(bytes) {
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (buffer.length < 33 || buffer.toString("latin1", 12, 16) !== "IHDR") return false;
    const colorType = buffer[25];
    if (colorType !== 0 && colorType !== 2) return false;
    for (let offset = 8; offset + 8 <= buffer.length;) {
        const type = buffer.toString("latin1", offset + 4, offset + 8);
        if (type === "tRNS") return false;
        if (type === "IDAT" || type === "IEND") return true;
        offset += 12 + buffer.readUInt32BE(offset);
    }
    return false;
}

/**
 * Select the screen codec from the actual PNG alpha samples, reading only the
 * chunk headers when they show the image opaque.
 * @param {Buffer|Uint8Array} bytes - PNG master bytes.
 * @returns {"jpeg"|"webp"} Screen codec.
 */
export function screenRasterFormat(bytes) {
    if (headersShowOpaque(bytes)) return "jpeg";
    const image = PNG.sync.read(bytes, { skipRescale: true });
    const opaque = image.colorType === 3 ? 255 : 2 ** image.depth - 1;
    for (let offset = 3; offset < image.data.length; offset += 4)
        if (image.data[offset] !== opaque) return "webp";
    return "jpeg";
}

/**
 * The screen-format fields of a collected master.
 *
 * An SVG, and a PNG whose headers show it opaque, get their `screenFormat` at
 * once without decoding. Any other PNG gets `resolveScreenFormat`, which
 * decodes the file on its first call and returns the same answer afterwards,
 * so a master whose screen format is never needed is never decoded.
 *
 * @param {string} file - Master file path.
 * @param {"png"|"svg"} format - Master format.
 * @param {Buffer|Uint8Array} bytes - Master bytes.
 * @returns {{screenFormat: "jpeg"|"svg"} | {resolveScreenFormat: () => "jpeg"|"webp"}} Fields.
 */
function screenFormatFields(file, format, bytes) {
    if (format !== "png") return { screenFormat: "svg" };
    if (headersShowOpaque(bytes)) return { screenFormat: "jpeg" };
    let resolved;
    return {
        resolveScreenFormat() {
            resolved ??= screenRasterFormat(fs.readFileSync(file));
            return resolved;
        },
    };
}

/**
 * Whether an identified master is one the package publishes as an asset of
 * its own.
 *
 * Only a shipped icon master is: it joins `masters` as an icon of the
 * consuming package. Every other identified master is a source an image recipe
 * may name, and the recipe's picture is what the package publishes, so its
 * non-AI alternative is neither required nor checked.
 *
 * @param {{identity: {path: string}}} master - An identified master.
 * @param {ReadonlySet<string> | "all"} shipped - The icon names the package
 *   ships, or `"all"`.
 * @returns {boolean} True for a published master.
 */
function publishesIdentified(master, shipped) {
    const name = masterIconName(master.identity.path);
    return name !== null && (shipped === "all" || shipped.has(name));
}

/**
 * The icon masters a package ships: the names it references, and the non-AI
 * alternative of each shipped icon, followed until no further icon is added.
 *
 * @param {readonly {name: string, entry: {record: Record<string, any>}}[]} candidates - The icon masters read.
 * @param {ReadonlySet<string> | "all"} referenced - The icon names the package
 *   names, or `"all"`.
 * @returns {ReadonlySet<string> | "all"} The names shipped, or `"all"`.
 */
function shippedIconNames(candidates, referenced) {
    if (referenced === "all") return "all";
    const shipped = new Set(referenced);
    let added = true;
    while (added) {
        added = false;
        for (const { name, entry } of candidates) {
            if (!shipped.has(name)) continue;
            const alternative = masterIconName(entry.record.nonAiAlternative);
            if (alternative && !shipped.has(alternative)) {
                shipped.add(alternative);
                added = true;
            }
        }
    }
    return shipped;
}

/**
 * Check that each published identified AI master names its alternative, and
 * that the alternative names an identified non-AI master by repository path.
 *
 * A master the package does not publish, {@link publishesIdentified}, is not
 * checked.
 *
 * @param {Map<string, {file: string, identity: {path: string}, record: Record<string, any>}>} identified Identified masters.
 * @param {ReadonlySet<string> | "all"} shipped - The icon names the package ships.
 * @returns {object[]} Findings at the master naming the alternative.
 */
function checkIdentifiedAlternatives(identified, shipped) {
    const byPath = new Map(
        [...identified.values()].map((master) => [master.identity.path, master]),
    );
    const findings = [];
    for (const master of identified.values()) {
        if (!publishesIdentified(master, shipped)) continue;
        const alternative = master.record.nonAiAlternative;
        if (alternative === undefined) {
            if (provenanceAi(master.record) === true)
                findings.push({
                    file: master.file,
                    severity: "error",
                    rule: "art.alternative-required",
                    message: MISSING_ALTERNATIVE,
                });
            continue;
        }
        if (alternative === undefined) continue;
        const fail = (rule, message) =>
            findings.push({ file: master.file, severity: "error", rule, message });
        if (!isMasterPath(alternative)) {
            fail(
                "art.alternative-address-invalid",
                `nonAiAlternative ${JSON.stringify(alternative)} must be the repository path of a master under assets/masters/`,
            );
            continue;
        }
        if (alternative === master.identity.path) {
            fail(
                "art.alternative-self-reference",
                "hl:nonAiAlternative names the master itself; declare a different non-AI image or icon",
            );
            continue;
        }
        const target = byPath.get(alternative);
        if (!target)
            fail(
                "art.alternative-address-invalid",
                `hl:nonAiAlternative ${alternative} is not a master in these roots; supply it or name another master`,
            );
        else if (provenanceAi(target.record))
            fail(
                "art.alternative-not-human",
                `hl:nonAiAlternative ${alternative} must name a non-AI master; choose a human-made image or icon`,
            );
    }
    return findings;
}

/** The XMP fields an icon master states, by the record key that carries each. */
const ICON_PROVENANCE = Object.freeze([
    ["creator", "dc:creator"],
    ["license", "hl:license"],
    ["ai", "hl:ai"],
]);

/**
 * Refuse an icon master whose XMP leaves out its creator, licence or AI status.
 *
 * An icon master is published with no sidecar, so its XMP carries what a
 * local icon's `provenance.yaml` must state: the attribution, the license and
 * whether a machine made it.
 *
 * @param {Record<string, any>} record - The master's provenance record.
 * @throws {Error} With rule `art.icon-provenance-missing`, naming each field
 *   the record leaves out.
 */
function assertIconProvenance(record) {
    const stated = {
        creator:
            Array.isArray(record.creator) &&
            record.creator.some((entry) => typeof entry === "string" && entry.trim()),
        license: typeof record.license === "string" && Boolean(record.license.trim()),
        ai: typeof record.ai === "boolean",
    };
    const missing = ICON_PROVENANCE.filter(([key]) => !stated[key]).map(([, field]) => field);
    if (!missing.length) return;
    const named =
        missing.length === 1 ?
            missing[0]
        :   `${missing.slice(0, -1).join(", ")} or ${missing[missing.length - 1]}`;
    throw Object.assign(
        new Error(
            `icon master states no ${named}; an icon master states its creator in dc:creator, ` +
                "its license in hl:license and its AI status in hl:ai",
        ),
        { rule: "art.icon-provenance-missing" },
    );
}

/**
 * Rewrite each icon master's `hl:nonAiAlternative`, a repository path, as the
 * address of the icon master at that path.
 *
 * An alternative that is not an icon master has no address in this package, so
 * it is a finding at the master and the alternative is dropped from the record.
 * {@link checkIdentifiedAlternatives} has already reported a path that names no
 * master or an AI master.
 *
 * @param {Map<string, {file: string, artIcon?: boolean, record: Record<string, any>}>} masters - Masters by address.
 * @param {string} contentPackage - The package the icons are addressed in.
 * @returns {object[]} Findings at each icon master whose alternative is not an icon.
 */
function addressIconAlternatives(masters, contentPackage) {
    const findings = [];
    for (const master of masters.values()) {
        const alternative = master.record.nonAiAlternative;
        if (!master.artIcon || alternative === undefined || !isMasterPath(alternative)) continue;
        const name = masterIconName(alternative);
        if (name) {
            master.record = {
                ...master.record,
                nonAiAlternative: canonicalKey(contentPackage, "none", "icon", name),
            };
            continue;
        }
        master.record = { ...master.record, nonAiAlternative: undefined };
        findings.push({
            file: master.file,
            severity: "error",
            rule: "art.icon-alternative-not-icon",
            message:
                `hl:nonAiAlternative ${alternative} is not an icon master, so the icon has no ` +
                "non-AI alternative this package can address; name a master under icons/",
        });
    }
    return findings;
}

/**
 * Read each PNG and SVG in the configured roots once.
 *
 * A master of the `art` repository layout, at `assets/masters/ai/` or
 * `assets/masters/non-ai/` under its root, carries no address. It is collected
 * into `identified`, keyed by its master reference (repository path and
 * SHA-256). Such a master is published only when it is an icon master, below;
 * any other is a source an image recipe names, so its `hl:nonAiAlternative`
 * is neither required nor checked. A published AI master's alternative must
 * name another identified non-AI master by repository path. Every other
 * master keeps its address.
 *
 * An identified master under an `icons/` directory whose file stem is a
 * shortcode is an **icon master**, and every icon master must state its
 * creator, licence and AI status. A shipped icon master is also an icon of the
 * consuming package: it joins `masters` as `<contentPackage>-none-icon-<stem>`,
 * with the master's own provenance, its `identity` and `artIcon` set. The
 * shipped icon masters are those `icons.referenced` names, with the non-AI
 * alternative of each shipped icon; without `icons`, every icon master ships.
 * A shipped icon's `hl:nonAiAlternative` must name another icon master, and
 * joins the record as that icon's address. Two shipped icon masters with one
 * stem, or a shipped icon master and an addressed master with one address,
 * are duplicate addresses.
 *
 * A master's address names the consuming package or one of the picture
 * packages it declares under `art.packages`; any other package is a finding at
 * the master naming the address and the declared packages. A master of a
 * declared picture package is marked `dependency`.
 *
 * The vendored Game-Icons directory, `assets/vendor/game-icons/` under a root,
 * holds no masters and is not walked. Under a root that `gameIcons.scratch`
 * maps to a private directory, an extracted artwork archive, the icons it
 * names in `gameIcons.referenced` join `masters` through
 * {@link module:engine/game-icons.collectGameIcons}, marked `gameIcon`. Such an
 * icon and another master with its address are duplicate addresses. The
 * directory under any other root is the finding
 * `art.game-icons-outside-archive`.
 *
 * @param {readonly string[]} roots Private input directories.
 * @param {string} contentPackage The package owning the inputs.
 * @param {{componentRoots?: readonly string[], dependencyPackages?: Iterable<string>, icons?: {referenced: ReadonlySet<string> | "all"}, gameIcons?: {scratch: ReadonlyMap<string, string>, referenced: ReadonlySet<string> | "all"}}} [options]
 *   Unpublished component input roots, the picture packages whose masters
 *   this package accepts, the icon master names the package ships, and the
 *   private directory of each archive root and the vendored icon shortcodes
 *   the package names.
 * @returns {{identified: Map<string, object>, masters: Map<string, {file: string, publication?: "master"|"component", dependency?: boolean, artIcon?: boolean, identity?: {path: string, sha256: string}, indexed?: Record<string, any>, record: import('./art-provenance-core.mjs').ProvenanceRecord, dimensions?: {width: number, height: number}}>, components: Map<string, {file: string, publication?: "master"|"component", dependency?: boolean, indexed?: Record<string, any>, record: import("./art-provenance-core.mjs").ProvenanceRecord, dimensions?: {width: number, height: number}}>, findings: object[], paths: string[]}} Parsed masters, input paths and findings.
 */
export function collectArtMasters(
    roots,
    contentPackage,
    { componentRoots = [], dependencyPackages = [], icons, gameIcons } = {},
) {
    const declared = [...dependencyPackages];
    assertPrivateArtRoots(roots, componentRoots, { inspectChildren: false, role: "input" });
    const masters = new Map();
    const components = new Map();
    const all = new Map();
    const findings = [];
    const paths = [];
    const reported = new Set();
    const identified = new Map();
    const vendored = [];
    /** @type {{name: string, entry: Record<string, any>, publication: "master"|"component"}[]} */
    const iconMasters = [];
    let currentRoot = "";
    /** A refusal of one master, carrying its rule to the finding. */
    const refusal = (rule, message) => Object.assign(new Error(message), { rule });
    const add = (file, message, rule) => {
        let position = {};
        if (message.includes("hl:subject")) {
            try {
                position = artSubjectPosition(fs.readFileSync(file));
            } catch {}
        }
        findings.push({ file, ...position, severity: "error", rule, message });
    };
    /** File a master under its address, reporting a second master for one address. */
    const register = (address, master) => {
        const previous = all.get(address)?.[0];
        all.set(address, [...(all.get(address) ?? []), master]);
        if (previous) {
            if (!reported.has(address)) {
                add(previous.file, "duplicate master address", "art.master-address-duplicate");
                reported.add(address);
            }
            add(master.file, "duplicate master address", "art.master-address-duplicate");
        } else (master.publication === "component" ? components : masters).set(address, master);
    };
    const visit = (dir, publication) => {
        paths.push(dir);
        let entries;
        try {
            entries = fs
                .readdirSync(dir, { withFileTypes: true })
                .sort((a, b) => a.name.localeCompare(b.name));
        } catch (error) {
            add(
                dir,
                `cannot read master directory: ${error.message}`,
                "art.master-directory-unreadable",
            );
            return;
        }
        for (const entry of entries) {
            const file = path.join(dir, entry.name);
            if (entry.isSymbolicLink()) {
                add(
                    file,
                    "symbolic links are not supported inside private master roots",
                    "art.master-symbolic-link",
                );
                continue;
            }
            if (entry.isDirectory()) {
                if (masterRepositoryPath(currentRoot, file) === GAME_ICONS_DIRECTORY)
                    vendored.push({ root: currentRoot, directory: file });
                else visit(file, publication);
                continue;
            }
            if (
                !entry.isFile() ||
                ![".png", ".svg"].includes(path.extname(entry.name).toLowerCase())
            )
                continue;
            paths.push(file);
            try {
                const bytes = fs.readFileSync(file);
                const format = sniffFormat(bytes);
                const expected = path.extname(entry.name).slice(1).toLowerCase();
                if (format !== expected)
                    throw refusal(
                        "art.master-format-mismatch",
                        `expected ${expected.toUpperCase()} input`,
                    );
                const { record, xmp, standard, packet } =
                    format === "png" ? readProvenance(bytes) : readSvgProvenance(bytes);
                assertPublicCreators(packet);
                validateArtSubject(record);
                if (xmp.derived !== undefined)
                    throw refusal(
                        "art.master-derived-marker",
                        "a master must not carry hl:derived",
                    );
                if (xmp.address && xmp.identifier && xmp.address !== xmp.identifier)
                    throw refusal(
                        "art.master-address-identifier-mismatch",
                        "hl:address and dc:identifier differ",
                    );
                const address = xmp.address ?? xmp.identifier ?? standard.address;
                const identity = {
                    path: masterRepositoryPath(currentRoot, file),
                    sha256: masterChecksum(bytes),
                };
                const recognized = publication === "master" && isMasterPath(identity.path);
                const name = recognized ? masterIconName(identity.path) : undefined;
                if (name) assertIconProvenance(record);
                if (!address && recognized) {
                    const entry = {
                        file,
                        identity,
                        record,
                        ...screenFormatFields(file, format, bytes),
                        dimensions: imageDimensions(file, path.extname(file).toLowerCase(), bytes),
                    };
                    identified.set(masterReference(identity), entry);
                    if (name) iconMasters.push({ name, entry, publication });
                    continue;
                }
                if (!address)
                    throw refusal("art.master-address-missing", "master address is missing");
                const tuple = readCanonicalKey(address);
                if (
                    !tuple ||
                    !Object.values(tuple).every(isAddressSegment) ||
                    tuple.system !== "none" ||
                    !["image", "icon"].includes(tuple.type)
                )
                    throw refusal(
                        "art.master-address-invalid",
                        "master address must name an image or icon in this package",
                    );
                const dependency = tuple.package !== contentPackage;
                if (dependency && !declared.includes(tuple.package))
                    throw refusal(
                        "art.master-package-undeclared",
                        `master address ${address} names package \`${tuple.package}\`, which is ` +
                            `neither this package nor a picture package declared under ` +
                            `\`art.packages\` (declared: ${declared.join(", ") || "none"})`,
                    );
                if (publication === "component") {
                    if (
                        !Array.isArray(record.creator) ||
                        !record.creator.length ||
                        record.creator.some((entry) => typeof entry !== "string" || !entry.length)
                    )
                        throw refusal(
                            "art.component-creator-missing",
                            "private component creator is missing",
                        );
                    if (typeof record.rights !== "string" || !record.rights.trim())
                        throw refusal(
                            "art.component-rights-missing",
                            "private component rights is missing",
                        );
                    if (record.composition !== undefined)
                        throw refusal(
                            "art.component-recipe",
                            "private component must be a source image without a recipe",
                        );
                }
                if (
                    publication === "master" &&
                    provenanceAi(record) === true &&
                    record.nonAiAlternative === undefined
                )
                    add(file, MISSING_ALTERNATIVE, "art.alternative-required");
                register(address, {
                    ...(publication === "master" ?
                        screenFormatFields(file, format, bytes)
                    :   { screenFormat: "svg" }),
                    identity,
                    file,
                    record,
                    publication,
                    ...(dependency ? { dependency: true } : {}),
                    dimensions: imageDimensions(file, path.extname(file).toLowerCase(), bytes),
                });
            } catch (error) {
                add(file, error.message, error.rule ?? "art.master-unreadable");
            }
        }
    };
    for (const root of roots) {
        currentRoot = root;
        visit(root, "master");
    }
    for (const root of componentRoots) {
        currentRoot = root;
        visit(root, "component");
    }
    const shipped = shippedIconNames(iconMasters, icons?.referenced ?? "all");
    for (const { name, entry, publication } of iconMasters) {
        if (shipped !== "all" && !shipped.has(name)) continue;
        const icon = canonicalKey(contentPackage, "none", "icon", name);
        register(icon, {
            ...entry,
            publication,
            artIcon: true,
            record: { ...entry.record, address: icon },
        });
    }
    const archived = vendored.filter(({ root, directory }) => {
        if (gameIcons?.scratch.has(root)) return true;
        add(
            directory,
            `${GAME_ICONS_DIRECTORY} is read only from an artwork archive under \`art.archives\`; ` +
                "this root is not one",
            "art.game-icons-outside-archive",
        );
        return false;
    });
    if (archived.length) {
        const icons = collectGameIcons(
            archived.map((source) => ({ ...source, scratch: gameIcons.scratch.get(source.root) })),
            contentPackage,
            gameIcons.referenced,
        );
        findings.push(...icons.findings);
        paths.push(...icons.paths);
        for (const [address, icon] of icons.masters) {
            const other = all.get(address)?.[0];
            if (other)
                add(
                    icon.vendored,
                    `${icon.identity.path} and the master ${other.file} both have the address ${address}`,
                    "art.master-address-duplicate",
                );
            else register(address, icon);
        }
    }
    findings.push(...checkCompositionSources(all));
    findings.push(...checkIdentifiedAlternatives(identified, shipped));
    findings.push(...addressIconAlternatives(masters, contentPackage));
    return { masters, components, identified, findings, paths };
}

/**
 * Make public asset records without private source paths or provenance.
 * A declared `nonAiAlternative` is carried as a complete canonical asset Address
 * string, or null when absent; standard index decoding restores its Address value.
 *
 * An icon master of the `art` repository layout, and a vendored Game-Icons
 * icon, states its repository path and checksum, `<path>#sha256:<hex>`, as
 * its `source`.
 *
 * A master of a declared picture package lies under a directory named for that
 * package — `images/<package>/<shortcode>.<ext>` — so its shortcode never meets
 * one of the consuming package's own. Its creator, license, AI status,
 * alternative and dimensions are the picture package's indexed values, bound by
 * {@link module:engine/art-packages.bindDependencyMasters}; the master supplies
 * only the pixels.
 *
 * @param {ReturnType<typeof collectArtMasters>["masters"]} masters Parsed masters.
 * @returns {Record<string, any>[]} Asset records.
 */
export function masterAssetRecords(masters) {
    return [...masters]
        .filter(([, master]) => master.publication !== "component")
        .map(([address, master]) => {
            const tuple = readCanonicalKey(address);
            const extension = path.extname(master.file).toLowerCase();
            const indexed = master.indexed;
            const dimensions = master.dimensions;
            const root = tuple.type === "icon" ? "icons" : "images";
            const directory = master.dependency ? `${root}/${tuple.package}` : root;
            return setArtSource(
                {
                    package: tuple.package,
                    type: tuple.type,
                    shortcode: tuple.shortcode,
                    address: { canonical: address },
                    asset: {
                        path: `${directory}/${tuple.shortcode}${
                            extension === ".svg" ? ".svg"
                            : (
                                (master.screenFormat ??
                                    master.resolveScreenFormat?.() ??
                                    screenRasterFormat(fs.readFileSync(master.file))) === "jpeg"
                            ) ?
                                ".jpg"
                            :   ".webp"
                        }`,
                        attribution: indexed ? indexed.attribution : (master.record.creator ?? []),
                        source:
                            master.artIcon || master.gameIcon ?
                                masterReference(master.identity)
                            :   "",
                        ai: indexed ? indexed.ai : provenanceAi(master.record),
                        nonAiAlternative:
                            indexed ?
                                indexed.nonAiAlternative
                            :   (master.record.nonAiAlternative ?? null),
                        license: indexed ? indexed.license : (master.record.license ?? ""),
                        notes: "",
                        role: "",
                        kind: indexed ? indexed.kind : (master.record.kind ?? null),
                        subject: indexed ? indexed.subject : master.record.subject,
                        width: indexed ? indexed.width : (dimensions?.width ?? ""),
                        height: indexed ? indexed.height : (dimensions?.height ?? ""),
                    },
                },
                master.file,
                { master: true },
            );
        });
}

/**
 * Adapt indexed asset Addresses to the shipping record shape.
 * @param {readonly Record<string, any>[]} records Indexed records.
 * @returns {Record<string, any>[]} Asset records with canonical address strings.
 */
export function shippingAssetRecords(records) {
    return records
        .filter((record) => record.asset)
        .map((record) =>
            copyArtSource(record, {
                ...record,
                address: {
                    ...record.address,
                    canonical: renderAddress(readCanonicalKey(record.address.canonical)),
                },
            }),
        );
}
