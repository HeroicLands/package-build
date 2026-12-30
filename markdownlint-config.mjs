/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The shared markdownlint rules, as a `.markdownlint-cli2.mjs` options module.
 *
 * `package-build markdown` applies these without a consumer declaring
 * anything; this is for an editor's markdownlint extension, and for a consumer
 * that wants to *extend* the set rather than replace it:
 *
 * ```js
 * // .markdownlint-cli2.mjs
 * import shared from "@heroiclands/package-build/markdownlint";
 * export default { ...shared, config: { ...shared.config, MD013: true } };
 * ```
 *
 * Spread rather than mutated: {@link MARKDOWNLINT_CONFIG} is frozen, so a
 * consumer that edited it in place would fail loudly rather than change the
 * rules for everything else in its process.
 *
 * @module
 */

import { MARKDOWNLINT_CONFIG, MARKDOWN_GLOBS, MARKDOWN_IGNORES } from "./engine/prose-config.mjs";

export default {
    config: MARKDOWNLINT_CONFIG,
    globs: [...MARKDOWN_GLOBS],
    ignores: [...MARKDOWN_IGNORES],
    gitignore: true,
};
