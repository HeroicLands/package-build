/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The shared Prettier configuration, as a Prettier config module.
 *
 * `package-build format` already applies these rules without a consumer
 * declaring anything, so this exists for the **editor**: a format-on-save that
 * disagrees with the lint chain is a papercut every contributor hits, and
 * Prettier's editor integrations read a config file rather than asking this
 * package. A consumer gets both to agree with one line:
 *
 * ```js
 * // prettier.config.mjs
 * export { default } from "@heroiclands/package-build/prettier";
 * ```
 *
 * Declaring it this way is still a local config, so it wins over the shipped
 * default in the usual way — it just happens to be the same object.
 *
 * @module
 */

export { PRETTIER_CONFIG as default } from "./engine/prose-config.mjs";
