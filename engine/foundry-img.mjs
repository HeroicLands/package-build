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
 * **Foundry image addresses**: the translation of an authored art pathname into
 * the address a Foundry install serves.
 *
 * Its own module, so the item-type registry can resolve its art without
 * importing `helpers.mjs`, which builds the Foundry renderer at import.
 * `helpers.mjs` re-exports {@link resolveImg}.
 *
 * @module
 */

import { loadPackConfig } from "./pack-config.mjs";
import { foundryAddressProblem, resolvePathname } from "./pathnames.mjs";

/**
 * Translate an authored pathname into the address a Foundry install serves.
 *
 * The Foundry half of {@link module:engine/pathnames.resolvePathname}, which
 * states the rule and derives the other three surfaces from the same
 * statement. Kept as its own function because the compilers want one address
 * and nothing else, and because the default a caller applies to an unset one is
 * domain-specific — actors default differently from items, and gear differently
 * again — so each compiler owns its default and applies it with **nullish**
 * coalescing: `resolveImg(fm.img) ?? <default>`.
 *
 * `null` — or an absent key, which reaches here as `undefined` — means _unset_:
 * the note names no art and the caller's default applies. An empty string is
 * not a pathname and is refused like any other value that names no file.
 *
 * **`title` does not follow this rule**, and must not be made to. On a
 * `type: affiliation` note `title` is a declared item field with its own
 * default (`""`, in `sohl/item-fields.mjs`), authored only inside the item's
 * own `sohl` block — the closed top-level vocabulary has no `title` entry, so
 * there is no shared key for this function's null-versus-blank distinction to
 * apply to.
 *
 * **`banner:` does not follow it either, deliberately.** It is not a file
 * inside a Foundry install: it reaches no compiled document, and the site build
 * resolves it through the website's own resolver before a page is written, so
 * the theme receives a URL rather than an address. The book's section plates
 * read a banner of their own, from the book plan's `presentation.page.banner`
 * rather than from a note. See `docs/guides/site.md`.
 *
 * For items, the default is the art paired with the type's builder, reached
 * through `itemArt()`, which runs the pathname back through this function so a
 * registry entry and a note's `img:` are spelled the same way.
 *
 * @param {string | null | undefined} raw - The pathname from frontmatter.
 * @param {{assetRoot: string|null}} [config] - The resolved build configuration.
 *   Defaults to this repository's.
 * @returns {string | null} the Foundry-relative path, and `null` when the
 *   note names no art at all.
 * @throws {Error} When the pathname is empty, or when no Foundry address can
 *   be derived — a `documentation` package, which Foundry installs nothing of,
 *   or a pathname naming a package this build declares no relationship with.
 */
export function resolveImg(raw, config = loadPackConfig()) {
    const forms = resolvePathname(raw, config);
    if (forms === null) return null;
    if (forms.foundry !== null) return forms.foundry;
    // One sentence per class, stated where the rule is, so an art field that
    // refuses and a body image that refuses tell an author the same thing.
    throw new Error(`package-build: ${foundryAddressProblem(raw, config)}.`);
}
