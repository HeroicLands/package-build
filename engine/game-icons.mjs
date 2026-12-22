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
 * The Game-Icons collection vendored in an artwork archive.
 *
 * An `art` release holds `assets/vendor/game-icons/`, the upstream Game-Icons
 * repository at a pinned commit: one directory per contributor of white-on-black
 * SVG icons, and `license.txt`, which names each contributor and marks the CC0
 * ones. Every other contributor's icons are CC BY 3.0.
 *
 * An icon's **shortcode** is its contributor directory followed by its file
 * name without `.svg`, with every character that is not a letter or digit
 * removed, in lower case: `lorc/bolas.svg` is `lorcbolas`. A package that
 * declares the archive addresses the icon as `<package>-none-icon-<shortcode>`
 * and writes `icon-<shortcode>` in a note.
 *
 * A package ships only the icons its notes and its configuration name. Each
 * shipped icon is redrawn black on a transparent ground, the form of a
 * Game-Icons file the package holds itself, before the package's
 * `assetTransform` sees it.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { canonicalKey } from "./address.mjs";
import { isAddressSegment } from "./address-charset.mjs";
import { masterChecksum, masterRepositoryPath } from "./art-master-identity.mjs";

/** The vendored directory, relative to the archive root. */
export const GAME_ICONS_DIRECTORY = "assets/vendor/game-icons";

/** The record of the vendored copy, beside the directory. */
export const GAME_ICONS_SIDECAR = "assets/vendor/game-icons.yaml";

/** The SHA-256 of every vendored file, beside the directory. */
export const GAME_ICONS_MANIFEST = "assets/vendor/game-icons.manifest.sha256";

/** The licence notice inside the directory. */
const LICENSE_FILE = "license.txt";

/** The sentence of `license.txt` that states the terms of every icon. */
const LICENSE_TERMS = "Icons provided under the Creative Commons 3.0 BY or CC0 if mentioned below.";

/** One contributor line of `license.txt`: a name, an optional URL and an optional CC0 mark. */
const CONTRIBUTOR_LINE = /^- ([^,]+?)(?:, (\S+))?(?: - (CC0))?$/u;

/** The upstream site, the source of an icon whose contributor names none. */
const GAME_ICONS_SITE = "https://game-icons.net";

/** The full-canvas background of a Game-Icons SVG. */
const BACKGROUND = "M0 0h512v512H0z";

/** An attribute list: one or more ` name="value"` pairs with plain values. */
const ATTRIBUTES = String.raw`(?: [a-zA-Z:-]+="[^"<>&]*")*`;

/** A Game-Icons SVG: the root element holding only self-closing elements. */
const ICON_SHAPE = new RegExp(
    String.raw`^<svg(${ATTRIBUTES})>((?:<[a-z]+${ATTRIBUTES} ?\/>)*)<\/svg>\n?$`,
    "u",
);

/** One self-closing child element. */
const CHILD = new RegExp(String.raw`<([a-z]+)(${ATTRIBUTES}) ?\/>`, "gu");

/** One attribute of a child. */
const ATTRIBUTE = / ([a-zA-Z:-]+)="([^"]*)"/gu;

/**
 * Whether an archive member belongs to the vendored collection: a file under
 * {@link GAME_ICONS_DIRECTORY}, or the sidecar or manifest beside it.
 *
 * @param {string} name - The member's path in the archive.
 * @returns {boolean} True for vendored content.
 */
export function isGameIconsMember(name) {
    return (
        name === GAME_ICONS_SIDECAR ||
        name === GAME_ICONS_MANIFEST ||
        (name.startsWith(`${GAME_ICONS_DIRECTORY}/`) && name !== `${GAME_ICONS_DIRECTORY}/`)
    );
}

/**
 * Whether the archive reader extracts a vendored member: an icon, or the
 * licence notice the credits are read from. Every other vendored member is
 * checked and discarded.
 *
 * @param {string} name - The member's path in the archive.
 * @returns {boolean} True for a member the build reads.
 */
export function isGameIconsInput(name) {
    if (!name.startsWith(`${GAME_ICONS_DIRECTORY}/`)) return false;
    const inner = name.slice(GAME_ICONS_DIRECTORY.length + 1);
    return inner === LICENSE_FILE || (inner.includes("/") && /\.svg$/iu.test(inner));
}

/**
 * The shortcode of a vendored icon.
 *
 * @param {string} relative - The icon's path inside {@link GAME_ICONS_DIRECTORY},
 *   `<contributor>/<name>.svg`, `/`-separated.
 * @returns {string} The contributor directory and the file stem, letters and
 *   digits only, in lower case; empty when neither holds a letter or digit.
 */
export function gameIconShortcode(relative) {
    const contributor = relative.slice(0, relative.indexOf("/"));
    const name = path.posix.basename(relative).replace(/\.svg$/iu, "");
    return `${contributor}${name}`.replace(/[^A-Za-z0-9]/gu, "").toLowerCase();
}

/**
 * The letters and digits of a name, in lower case, which a contributor
 * directory is matched on.
 *
 * @param {string} value - A name or directory.
 * @returns {string} Its key.
 */
const creditKey = (value) => value.replace(/[^A-Za-z0-9]/gu, "").toLowerCase();

/**
 * Read the credits of `license.txt`.
 *
 * The notice must state the terms sentence, and every line starting `- `
 * names a contributor: `- <name>`, then optionally `, <url>`, then
 * optionally ` - CC0`. A directory matches the contributor whose name, letters
 * and digits in lower case, is the directory's; failing that, the one
 * contributor whose name so reduced begins the directory's. A directory no
 * contributor matches is credited by its own words, capitalised.
 *
 * @param {string} text - The text of `license.txt`.
 * @returns {(directory: string) => {creator: string, license: string, source: string}}
 *   The credit of a contributor directory: the creator, the licence identifier
 *   (`CC0-1.0` or `CC-BY-3.0`) and the contributor's URL, or the Game-Icons site.
 * @throws {Error} When the notice lacks the terms sentence or holds a contributor
 *   line of another shape.
 */
export function readGameIconsCredits(text) {
    const lines = text.split(/\r?\n/u).map((line) => line.trim());
    if (!lines.includes(LICENSE_TERMS))
        throw new Error(
            `${LICENSE_FILE} does not state "${LICENSE_TERMS}", so the licence of its icons is unknown`,
        );
    const entries = [];
    for (const line of lines) {
        if (!line.startsWith("- ")) continue;
        const match = CONTRIBUTOR_LINE.exec(line);
        if (!match)
            throw new Error(
                `${LICENSE_FILE} names a contributor as ${JSON.stringify(line)}; ` +
                    'expected "- <name>", an optional ", <url>" and an optional " - CC0"',
            );
        entries.push({
            key: creditKey(match[1]),
            creator: match[1].trim(),
            license: match[3] ? "CC0-1.0" : "CC-BY-3.0",
            source: match[2] ?? GAME_ICONS_SITE,
        });
    }
    return (directory) => {
        const key = creditKey(directory);
        const exact = entries.filter((entry) => entry.key === key);
        const prefixed = entries.filter((entry) => entry.key && key.startsWith(entry.key));
        const entry =
            exact.length === 1 ? exact[0]
            : !exact.length && prefixed.length === 1 ? prefixed[0]
            : undefined;
        if (entry) return { creator: entry.creator, license: entry.license, source: entry.source };
        return {
            creator: directory
                .split(/[^A-Za-z0-9]+/u)
                .filter(Boolean)
                .map((word) => word[0].toUpperCase() + word.slice(1))
                .join(" "),
            license: "CC-BY-3.0",
            source: GAME_ICONS_SITE,
        };
    };
}

/**
 * Redraw a Game-Icons SVG black on a transparent ground.
 *
 * The root's own children are read in order. A child whose only attribute is
 * the full-canvas background path is dropped, and every other child's `fill`
 * becomes `#000`, added after its other attributes when it has none. The
 * result is written without whitespace between elements and without a final
 * newline, which is the form of a Game-Icons file a package holds itself.
 *
 * @param {string} text - The vendored SVG.
 * @returns {string|null} The redrawn SVG, or `null` when the file is not a root
 *   element holding only self-closing elements with plain attribute values.
 */
export function transparentGameIcon(text) {
    const match = ICON_SHAPE.exec(text);
    if (!match) return null;
    const children = [];
    for (const [, tag, list] of match[2].matchAll(CHILD)) {
        const attributes = [...list.matchAll(ATTRIBUTE)].map(([, name, value]) => [name, value]);
        if (attributes.length === 1 && attributes[0][0] === "d" && attributes[0][1] === BACKGROUND)
            continue;
        const fill = attributes.find(([name]) => name === "fill");
        if (fill) fill[1] = "#000";
        else attributes.push(["fill", "#000"]);
        children.push(
            `<${tag}${attributes.map(([name, value]) => ` ${name}="${value}"`).join("")}/>`,
        );
    }
    return `<svg${match[1]}>${children.join("")}</svg>`;
}

/** An icon reference: `icon-<shortcode>`, alone or ending an address, or `icons/<shortcode>.svg`. */
const REFERENCE = /(?<![a-z0-9])(?:icon-([a-z0-9]+)(?![a-z0-9])|icons\/([a-z0-9]+)\.svg)/gu;

/**
 * The icon shortcodes a package's sources name.
 *
 * A source names an icon by `icon-<shortcode>`, alone or as the end of a
 * complete address, or by its deployed path, `icons/<shortcode>.svg`.
 *
 * @param {Iterable<string>} texts - The text of each note and of the
 *   configuration.
 * @returns {Set<string>} The shortcodes named.
 */
export function referencedIconShortcodes(texts) {
    const found = new Set();
    for (const text of texts)
        for (const [, address, file] of String(text).matchAll(REFERENCE))
            found.add(address ?? file);
    return found;
}

/**
 * Collect the vendored icons a package names, or all of them when the package
 * ships the whole set.
 *
 * Each source is the vendored directory of one archive root. A release split
 * into several archives may hold the directory in parts, so `license.txt` and
 * the icons are read across all of them: one copy of `license.txt` must be
 * present, and two copies must be equal.
 *
 * Each named icon is read, redrawn by {@link transparentGameIcon} into the
 * source's private `scratch` directory, and returned as an icon master of the
 * consuming package. Its record states the contributor as creator, the
 * licence from `license.txt`, `ai` false and subject `graphic`; its identity is
 * its repository path and the SHA-256 of the vendored bytes.
 *
 * @param {{root: string, directory: string, scratch: string}[]} sources -
 *   Archive roots, the vendored directory in each, and a private directory
 *   each redrawn icon is written to.
 * @param {string} contentPackage - The package the icons are addressed in.
 * @param {ReadonlySet<string> | "all"} referenced - The shortcodes the package
 *   names, or `"all"` for every icon of the collection.
 * @returns {{masters: Map<string, Record<string, any>>, findings: object[], paths: string[]}}
 *   The named icons by address, the findings, and the files read.
 */
export function collectGameIcons(sources, contentPackage, referenced) {
    const masters = new Map();
    const findings = [];
    const paths = [];
    const fail = (file, rule, message) => findings.push({ file, severity: "error", rule, message });
    const icons = new Map();
    let license;
    for (const source of sources) {
        paths.push(source.directory);
        const walk = (dir, relative) => {
            for (const entry of fs
                .readdirSync(dir, { withFileTypes: true })
                .sort((a, b) => a.name.localeCompare(b.name))) {
                const file = path.join(dir, entry.name);
                const inner = relative ? `${relative}/${entry.name}` : entry.name;
                if (entry.isSymbolicLink()) {
                    fail(
                        file,
                        "art.master-symbolic-link",
                        "symbolic links are not supported inside private master roots",
                    );
                    continue;
                }
                if (entry.isDirectory()) walk(file, inner);
                else if (inner === LICENSE_FILE) {
                    const text = fs.readFileSync(file, "utf8");
                    if (license && license.text !== text)
                        fail(
                            file,
                            "art.game-icons-license",
                            `two copies of ${LICENSE_FILE} differ; the other is ${license.file}`,
                        );
                    else license ??= { file, text };
                } else if (entry.isFile() && inner.includes("/") && /\.svg$/iu.test(inner)) {
                    const shortcode = gameIconShortcode(inner);
                    const icon = { file, inner, source, shortcode };
                    const other = icons.get(shortcode);
                    if (!isAddressSegment(shortcode))
                        fail(
                            file,
                            "art.game-icon-unsupported",
                            `${GAME_ICONS_DIRECTORY}/${inner} has no shortcode: ` +
                                "its directory and file name hold no letter or digit",
                        );
                    else if (other) {
                        other.duplicate = true;
                        fail(
                            file,
                            "art.master-address-duplicate",
                            `${GAME_ICONS_DIRECTORY}/${inner} and ` +
                                `${GAME_ICONS_DIRECTORY}/${other.inner} both have the shortcode ${shortcode}`,
                        );
                    } else icons.set(shortcode, icon);
                }
            }
        };
        walk(source.directory, "");
    }
    const anchor = sources[0].directory;
    if (!license) {
        fail(
            anchor,
            "art.game-icons-license",
            `${GAME_ICONS_DIRECTORY}/${LICENSE_FILE} is missing, so no icon's creator or licence is known`,
        );
        return { masters, findings, paths };
    }
    paths.push(license.file);
    let credit;
    try {
        credit = readGameIconsCredits(license.text);
    } catch (error) {
        fail(license.file, "art.game-icons-license", error.message);
        return { masters, findings, paths };
    }
    for (const icon of icons.values()) {
        if (icon.duplicate || (referenced !== "all" && !referenced.has(icon.shortcode))) continue;
        paths.push(icon.file);
        const bytes = fs.readFileSync(icon.file);
        const drawn = transparentGameIcon(bytes.toString("utf8"));
        if (drawn === null) {
            fail(
                icon.file,
                "art.game-icon-unsupported",
                `${GAME_ICONS_DIRECTORY}/${icon.inner} is not a Game-Icons SVG: ` +
                    "a root element holding only self-closing elements with plain attribute values",
            );
            continue;
        }
        const prepared = path.join(icon.source.scratch, ...icon.inner.split("/"));
        fs.mkdirSync(path.dirname(prepared), { recursive: true, mode: 0o700 });
        fs.writeFileSync(prepared, drawn, { mode: 0o600 });
        const contributor = icon.inner.slice(0, icon.inner.indexOf("/"));
        const { creator, license: licence, source } = credit(contributor);
        const address = canonicalKey(contentPackage, "none", "icon", icon.shortcode);
        masters.set(address, {
            file: prepared,
            vendored: icon.file,
            publication: "master",
            gameIcon: true,
            screenFormat: "svg",
            identity: {
                path: masterRepositoryPath(icon.source.root, icon.file),
                sha256: masterChecksum(bytes),
            },
            record: {
                address,
                creator: [creator],
                license: licence,
                ai: false,
                subject: "graphic",
                source,
            },
        });
    }
    return { masters, findings, paths };
}
