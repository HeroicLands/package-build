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
 * One authored pathname, and the four addresses it resolves to.
 *
 * A note names a file once — in `img:`, in `data.portrait:`, in the body of a
 * markdown image — and four surfaces have to serve it: a Foundry install, this
 * repository's own working tree, the website, and the book. Each addresses the
 * same file differently, so the authored pathname is a *statement of
 * ownership* and every surface derives its own address from it. One statement,
 * four derivations, one rule.
 *
 * ## The rule
 *
 * **The first segment says which package owns the file, when it is followed by
 * `assets/`.** Everything after `assets/` is the *suffix* — the path inside
 * that package's shipped tree, and the one piece every form is built from.
 *
 * | Authored                    | Owner            | Suffix              |
 * | --------------------------- | ---------------- | ------------------- |
 * | `sohl/assets/icons/a.svg`   | the `sohl` package | `icons/a.svg`     |
 * | `images/beings/b.webp`      | **this** package | `images/beings/b.webp` |
 *
 * A pathname that does not open with `<package>/assets/` belongs to the package
 * being built, and the whole of it is the suffix. That is the ordinary case and
 * the one nearly every note writes.
 *
 * The four forms, for a `harnensemble` note writing `images/places/map.webp`
 * (`harnensemble` ships as the Foundry module `harn-ensemble`):
 *
 * | Form      | Address                                                       |
 * | --------- | ------------------------------------------------------------- |
 * | `foundry` | `modules/harn-ensemble/images/map.webp`                      |
 * | `local`   | `assets/images/places/map.webp`                               |
 * | `web`     | `https://cdn.heroiclands.org/harnensemble/images/map.webp`   |
 * | `pdf`     | `assets/images/places/map.webp`                               |
 *
 * **Foundry and the website serve the deployed layout.** A suffix under
 * `icons/` or `images/` reaches them flat — the type root and the basename,
 * whatever directories the repository nests it in — because that is how the
 * stage lays a package's pictures out and how the CDN holds them; see
 * {@link module:engine/asset-shipping}. Every other suffix keeps its path, and
 * sits under `assets/` in the install. `local` and `pdf` name the source file,
 * so they keep the repository's own arrangement.
 *
 * **`<package>` and `<foundry-id>` are two different names.** The package is
 * `harnensemble` — what the content is called, what the website serves it under,
 * and what a note writes. The Foundry id is `harn-ensemble` — what Foundry
 * installs the module as. The values coincide for `thalorna`, `sohl`, and
 * `hm3`, but pathname resolution uses each in its own surface.
 *
 * `local` and `pdf` read the same and mean different places: `local` is the file
 * in the owning repository's working tree, `pdf` is where the book stages a copy
 * beside its Typst source. They are derived separately because only one of them
 * is a file a build may open — see {@link PathnameForms.own}.
 *
 * ## What is not a package pathname
 *
 * **An off-install address passes through**: a URL, a protocol-relative
 * `//host/…`, or a `/`-rooted path, which Foundry serves from the data root and
 * which names no package at all. This covers core Foundry art
 * (`/icons/svg/mystery-man.svg`) and packages outside this build
 * (`/systems/dnd5e/icons/spell.webp`).
 *
 * The web form of an absolute canonical Heroic Lands CDN asset uses the
 * effective `site.assets` host instead, preserving its path, query and fragment.
 * This affects asset resolution only; authored links and text stay unchanged.
 *
 * **A package this build has never heard of keeps its ownership.** The website
 * and the book need only the package's name and the suffix, so both resolve;
 * the Foundry address needs the package's kind and its Foundry id, which only a
 * declared relationship carries, so that one form comes back `null` and the
 * caller that needs it refuses. Reading such a pathname as this package's own
 * would file one package's name inside another's tree and say nothing.
 *
 * **A `systems/…` or `modules/…` pathname is refused.** It is a Foundry address
 * written where an ownership statement belongs: it resolves for Foundry and for
 * nothing else, because neither the website nor the book has any such directory.
 * {@link pathnameProblem} names the replacement, and every surface refuses the
 * value rather than deriving an address from it — a wrong address that resolves
 * to a 404 is the failure this module exists to remove, and inventing one here
 * would reintroduce it one directory along.
 *
 * ## Unset
 *
 * `null` — or an absent key, which arrives as `undefined` — means **unset**: the
 * note names no file and the caller's default applies. `resolvePathname`
 * returns `null` for it. An empty string is not a pathname: it is refused with
 * a problem, like any other value that names no file.
 *
 * @module
 */

import { CANONICAL_CDN_ORIGIN } from "./site-origins.mjs";
import { PACKAGEBUILD_PACKAGE } from "./packages.mjs";
import { deployedSuffix, isDeployedSuffix } from "./asset-types.mjs";

/**
 * The directory a package ships its files in, and the segment that marks a
 * pathname's first segment as a package name.
 *
 * One constant rather than a literal in six places: it is the second segment of
 * an authored package pathname, the last segment of a Foundry asset root, the
 * whole of the `local` form's prefix, and the directory the book stages into.
 *
 * @type {string}
 */
export const ASSETS_SEGMENT = "assets";

/**
 * The Foundry roots that mark a pathname as written in Foundry's own spelling.
 *
 * `worlds/` is left out for the reason it was always left out: a package may not
 * ship files out of a world, so a note writing one has made a different mistake
 * and gets the ordinary "this package owns it" reading, which yields a plainly
 * broken path rather than a plausible one.
 *
 * @type {readonly string[]}
 */
const FOUNDRY_ROOTS = Object.freeze(["systems", "modules"]);

/**
 * The relationship kinds whose packages a note may address.
 *
 * `conflicts` is absent: a package this one cannot run beside is not one whose
 * artwork it cites.
 *
 * @type {readonly string[]}
 */
const ADDRESSABLE_RELATIONSHIPS = Object.freeze(["systems", "requires", "recommends"]);

/**
 * The surfaces one authored pathname resolves for.
 *
 * Exported so a test can assert that every form a resolution carries is one of
 * these, and that none is missing — the guard against a fifth surface being
 * added to one caller and forgotten in the resolver.
 *
 * @type {readonly string[]}
 */
export const PATHNAME_SURFACES = Object.freeze(["foundry", "local", "web", "pdf"]);

/**
 * One authored pathname, resolved.
 *
 * @typedef {object} PathnameForms
 * @property {string} authored  The pathname exactly as the note wrote it.
 * @property {"external"|"package"} state  `external` for an address no
 *   package owns, `package` for an owned file.
 * @property {string|null} package  The content package that owns the file, or
 *   `null` when no package does.
 * @property {string|null} suffix  The path inside that package's `assets/`
 *   directory, as its repository arranges it.
 * @property {boolean} own  Whether the owner is the package being built, and so
 *   whether `local` names a file this build may open.
 * @property {boolean} served  Whether the owner is a picture package declared
 *   under `art.packages`, whose pictures the package being built serves from
 *   its own install and site under `<icons|images>/<package>/`.
 * @property {string|null} foundry  The address inside a Foundry install.
 * @property {string|null} local  The file in the owning repository's tree;
 *   `null` for a picture package's picture, which is rendered from its master.
 * @property {string|null} web  The address the website serves.
 * @property {string|null} pdf  Where the book stages its copy; under
 *   `assets/<icons|images>/<package>/` for a picture package's picture.
 */

/**
 * Whether a pathname addresses something outside every package.
 *
 * Three shapes, each a different kind of "no package owns this": a URI scheme
 * (`https:`, `data:`), a protocol-relative `//host/…`, and a `/`-rooted path,
 * which Foundry serves from the data root rather than from any package.
 *
 * @param {string} s - A non-empty authored pathname.
 * @returns {boolean} Whether it is outside the package pathname space.
 */
function isExternal(s) {
    // Checked before the single-slash case, which would otherwise claim it.
    if (s.startsWith("//")) return true;
    if (s.startsWith("/")) return true;
    return /^[a-z][a-z0-9+.-]*:/i.test(s);
}

/**
 * The pathname a Foundry-spelled one should be written as.
 *
 * Both shapes a tree carries fold into the same answer: a served path that
 * already names an `assets/` directory keeps its suffix, and one that does not —
 * `hm3` serves its pictures from `images/` at its own root — gains the segment,
 * because `assets/` is where a package's files sit in every form this module
 * derives.
 *
 * @param {string} s - A pathname opening with a Foundry root.
 * @returns {string} What to write instead.
 */
function convertedSpelling(s) {
    const [, id, ...rest] = s.split("/");
    const tail = rest.join("/");
    if (rest[0] === ASSETS_SEGMENT) return `${id}/${tail}`;
    return `${id}/${ASSETS_SEGMENT}/${tail}`;
}

/**
 * What is wrong with an authored pathname, or `""` when nothing is.
 *
 * The finding carries a rule code and the sentence shared by the lint and
 * resolver.
 *
 * @param {string|null|undefined} raw - The pathname, as authored.
 * @returns {{rule: string, message: string}|null} The problem, or null.
 */
export function pathnameFinding(raw) {
    if (raw == null) return null;
    const s = String(raw);
    if (!s)
        return {
            rule: "link.pathname-empty",
            message: "an empty pathname names no file — remove the key, or name an image",
        };
    if (isExternal(s)) return null;
    const root = s.split("/")[0];
    if (!FOUNDRY_ROOTS.includes(root)) return null;
    return {
        rule: "link.pathname-foundry-root",
        message:
            `\`${s}\` is a Foundry address — write \`${convertedSpelling(s)}\`. A pathname ` +
            "names the package that owns the file and the path inside that package's " +
            "`assets/`, and each surface derives its own address from it: Foundry gets " +
            "the path inside the install, the website gets one on the asset host, and " +
            "the book gets a staged copy. A `" +
            `${root}/` +
            "` path is only one of those three, so the other two serve a file that " +
            "is not there",
    };
}

/**
 * The pathname problem as a sentence, or an empty string.
 * @param {string|null|undefined} raw - The authored pathname.
 * @returns {string} The problem sentence, or an empty string.
 */
export function pathnameProblem(raw) {
    return pathnameFinding(raw)?.message ?? "";
}

/**
 * Whether this build installs anything into a Foundry data directory.
 *
 * A `documentation` package compiles no packs and installs nowhere, so no note
 * of its reaches a Foundry document and no pathname of its can be dead on a
 * surface it never touches. A check that reports a missing Foundry address asks
 * this first, so the one kind with no Foundry surface is not told about it.
 *
 * Read from {@link packageAddresses} rather than from a key, so "does this
 * package have a Foundry root?" is answered in one place by the map that
 * derives every other package's.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {boolean} Whether the package being built has a Foundry root.
 */
export function servesFoundry(config) {
    const own = config?.contentPackage ? packageAddresses(config).get(config.contentPackage) : null;
    return Boolean(own?.root);
}

/**
 * Why a pathname has no Foundry address, or `""` when it has one.
 *
 * The sibling of {@link pathnameProblem} one step further on: that one asks
 * whether a pathname is written correctly at all, and this one asks whether
 * *this* build can turn a correctly written pathname into a path a Foundry
 * install serves. Both answer in a sentence rather than a code, so the caller
 * that holds a line and a column and the caller that holds only a file say the
 * same thing about the same value.
 *
 * `""` for every pathname that resolves — and for the three shapes that
 * legitimately reach Foundry untranslated: a URL, a protocol-relative
 * `//host/…`, and a `/`-rooted path Foundry serves from its data root. A blank
 * pathname is a deliberate blank and resolves to a blank on every surface, so
 * it is not a problem either.
 *
 * `""` as well for a pathname {@link pathnameProblem} already refuses. That
 * defect has its own finding naming its own replacement, and reporting a second
 * one about the same characters would send the author to one mistake twice.
 *
 * @param {string|null|undefined} raw - The pathname, as authored.
 * @param {object} config - The resolved build configuration.
 * @returns {{rule: string, message: string}|null} The problem, or null.
 */
export function foundryAddressFinding(raw, config) {
    if (pathnameProblem(raw)) return null;
    const forms = resolvePathname(raw, config);
    if (forms === null || forms.foundry !== null) return null;
    if (forms.package === PACKAGEBUILD_PACKAGE) {
        return {
            rule: "link.embed-packagebuild",
            message:
                `\`${forms.authored}\` names a file the \`${PACKAGEBUILD_PACKAGE}\` package ` +
                "ships, and Foundry installs no package of that name — package-build is an " +
                "npm dependency of a package rather than a package of its own, so its files " +
                "reach the website and the book and never a Foundry document. Address a " +
                "`/`-rooted path or a URL",
        };
    }
    if (forms.own || forms.served) {
        return {
            rule: "link.embed-documentation-package",
            message:
                `\`${forms.authored}\` names a file this package serves, and a ` +
                "`documentation` package has no asset root to serve it from — Foundry " +
                "installs no such package. Address a `/`-rooted path or a URL",
        };
    }
    return {
        rule: "link.embed-missing-relationship",
        message:
            `\`${forms.authored}\` names a file the \`${forms.package}\` package ships, and ` +
            "this build declares no relationship with a package of that name, so there is " +
            "no Foundry address to derive. Declare it under `relationships`, or address " +
            "the file by a `/`-rooted path",
    };
}

/**
 * The Foundry pathname problem as a sentence, or an empty string.
 * @param {string|null|undefined} raw - The pathname, as authored.
 * @param {object} config - The resolved build configuration.
 * @returns {string} The problem sentence, or an empty string.
 */
export function foundryAddressProblem(raw, config) {
    return foundryAddressFinding(raw, config)?.message ?? "";
}

/**
 * Every game system this build compiles content for.
 *
 * Four declarations say so, and a package makes whichever of them its situation
 * calls for: `systems:` states a system it stamps content against, `packs[].system`
 * gates a pack on one, `requiresSystem` restricts the package to one, and
 * `relationships.systems` names one in the shipped manifest. `harn-ensemble`
 * ships an HM3 pack and a SoHL pack and declares neither relationship, because
 * naming a system in a relationship is what would stop Foundry loading the
 * module in the other one's world — so reading any single declaration would
 * miss the package whose content cites both systems' artwork.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {string[]} The system ids, deduplicated.
 */
function declaredSystemIds(config) {
    return [
        ...new Set(
            [
                ...Object.keys(config.systems ?? {}),
                config.requiresSystem,
                ...(config.packs ?? []).map((pack) => pack.system),
                ...(config.relationships?.systems ?? []).map((rel) => rel.id),
            ].filter(Boolean),
        ),
    ];
}

/**
 * Every content package this build can resolve a pathname against.
 *
 * The package being built; every game system it compiles content for, which
 * Foundry serves from `systems/<id>`; and every other package it declares a
 * relationship with, which states that package's Foundry id and — where the two
 * words differ — what its content is called.
 *
 * Every picture package declared under `art.packages` is served by the package
 * being built, so it takes that package's Foundry root and id and is marked
 * `served`.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {Map<string, {root: string|null, id: string|null, own: boolean, served?: boolean}>} The
 *   packages, by content package name. `root` is the Foundry directory the
 *   package is served from, `null` where the package ships no Foundry package.
 */
export function packageAddresses(config) {
    /** @type {Map<string, {root: string|null, id: string|null, own: boolean, served?: boolean}>} */
    const out = new Map();
    const own = {
        // `assetRoot` is `<root>/<id>/assets`, and `null` for a
        // `documentation` package — which is the same "Foundry serves no
        // files for this" the `root` below says.
        root: config.assetRoot ? config.packageKind : null,
        id: config.foundryPackage ?? null,
        own: true,
    };
    out.set(config.contentPackage, own);
    for (const entry of config.art?.packages ?? []) {
        if (out.has(entry.package)) continue;
        out.set(entry.package, { root: own.root, id: own.id, own: false, served: true });
    }
    // The package being built wins every collision: it is the one whose files
    // this repository actually holds, and another declaration of the same name
    // describes that very package from outside.
    for (const id of declaredSystemIds(config)) {
        if (out.has(id)) continue;
        out.set(id, { root: "systems", id, own: false });
    }
    for (const kind of ADDRESSABLE_RELATIONSHIPS) {
        for (const rel of config.relationships?.[kind] ?? []) {
            const name = rel.contentPackage ?? rel.id;
            if (out.has(name)) continue;
            const type = rel.type ?? (kind === "systems" ? "system" : "module");
            out.set(name, { root: `${type}s`, id: rel.id, own: false });
        }
    }
    return out;
}

/**
 * The packages whose pictures the package being built ships: itself and every
 * picture package declared under `art.packages`. Licences the package adds
 * under `packageBuild.shippingLicenses` apply to all of them.
 *
 * @param {object} config - The resolved build configuration.
 * @returns {Set<string>} The content package names.
 */
export function servedPackages(config) {
    return new Set([
        config.contentPackage,
        ...(config.art?.packages ?? []).map((entry) => entry.package),
    ]);
}

/**
 * Resolve one authored pathname into the address each surface serves.
 *
 * @param {string|null|undefined} raw - The pathname, as authored.
 * @param {object} config - The resolved build configuration. Required rather
 *   than defaulted, which is what keeps this module a leaf: it reads a
 *   configuration and never loads one, so the lint can import it without a
 *   repository to resolve.
 * @returns {PathnameForms|null} The four forms, or `null` when the note names
 *   no file at all.
 * @throws {Error} When the pathname is written in Foundry's own spelling, which
 *   resolves on one surface and nowhere else.
 */
export function resolvePathname(raw, config) {
    if (raw == null) return null;
    const authored = String(raw);
    if (isExternal(authored)) {
        let web = authored;
        const host = String(config.site?.assets ?? "").replace(/\/+$/, "");
        if (host && URL.canParse(authored)) {
            const url = new URL(authored);
            // Only this exact owned origin changes; external image hosts and
            // all non-web forms retain their authored addresses.
            if (url.origin === CANONICAL_CDN_ORIGIN) {
                web = `${host}${url.pathname}${url.search}${url.hash}`;
            }
        }
        return {
            authored,
            state: "external",
            package: null,
            suffix: null,
            own: false,
            served: false,
            foundry: authored,
            local: authored,
            web,
            pdf: authored,
        };
    }
    const problem = pathnameProblem(authored);
    if (problem) throw new Error(`package-build: ${problem}.`);

    const packages = packageAddresses(config);
    const segments = authored.split("/");
    // The first segment names a package when an `assets/` follows it. That is
    // the whole test, and it is deliberately not "when the name is one this
    // build knows": a pathname whose owner this build has never heard of still
    // has a package, a suffix, and a correct address on the website, and
    // reading it as this package's own would put one package's name inside
    // another's tree and report nothing.
    const named = segments.length > 2 && segments[1] === ASSETS_SEGMENT ? segments[0] : "";
    const owner = named || config.contentPackage;
    const suffix = named ? segments.slice(2).join("/") : authored;
    const entry = owner ? packages.get(owner) : undefined;
    const host = String(config.site?.assets ?? "").replace(/\/+$/, "");
    // A picture deploys flat at the package root; anything else keeps its
    // path under the package's `assets/`. A picture package's picture is
    // served by the package being built, one level down under its own name.
    const served = entry?.served === true;
    const deployed = deployedSuffix(suffix, served ? owner : undefined);
    const installed = isDeployedSuffix(suffix) ? deployed : `${ASSETS_SEGMENT}/${suffix}`;

    return {
        authored,
        state: "package",
        package: owner,
        suffix,
        own: entry?.own === true,
        served,
        // `null` where the owning package ships no Foundry package, and where
        // the first segment names a package this build has never heard of:
        // both are "there is no install path to derive", and guessing one
        // writes an address into a document nobody would check.
        foundry: entry?.root && entry.id ? `${entry.root}/${entry.id}/${installed}` : null,
        // A picture package's picture is rendered from its master and has no
        // file in this repository's tree.
        local: served ? null : `${ASSETS_SEGMENT}/${suffix}`,
        // `null` where no asset host is configured. The website is the one
        // surface whose address is not derivable from the repository itself.
        web: host && owner ? `${host}/${served ? config.contentPackage : owner}/${deployed}` : null,
        pdf: `${ASSETS_SEGMENT}/${served ? deployed : suffix}`,
    };
}

/**
 * The pathname one authored image address keys an asset's role and pixel
 * size under — `<package>/assets/<suffix>`, the same key
 * {@link module:engine/art-fields.assetImageInfoByPathname} builds from the
 * asset record itself.
 *
 * **Why this exists apart from `resolvePathname`'s own forms.** An embed
 * rewrites to that exact pathname — see
 * {@link module:engine/content-embeds.resolveEmbeds} — but an author's own
 * body image is free to write the bare, own-package form instead
 * (`images/m.webp`), which names the identical file without naming the
 * package. The two forms have to key the same lookup, and `resolvePathname`
 * already answers which package a bare form belongs to; this just restates
 * that answer in the one shape a renderer looks a picture's role up by.
 *
 * **Never throws.** A lookup is a best-effort read, not a validation — the
 * pathname lint is what refuses a Foundry-spelled address — so a value
 * {@link resolvePathname} refuses outright answers `null` here as well, the
 * same as a blank or an external one.
 *
 * @param {string} src - The address, as authored or as an embed resolved it.
 * @param {object} config - The resolved build configuration.
 * @returns {string|null} The pathname, or `null` for an address naming no
 *   asset record to look up.
 */
export function assetPathnameKey(src, config) {
    let forms;
    try {
        forms = resolvePathname(src, config);
    } catch {
        return null;
    }
    if (!forms || forms.state !== "package" || !forms.package) return null;
    // A picture package's picture is keyed by the one path its record holds,
    // `<icons|images>/<package>/<basename>`, whichever directory it was written in.
    const suffix = forms.served ? deployedSuffix(forms.suffix, forms.package) : forms.suffix;
    return `${forms.package}/${ASSETS_SEGMENT}/${suffix}`;
}
