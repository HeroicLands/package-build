/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The owned CDN origin, re-exported by site-config beside the chrome addresses.
 * Kept in a leaf because site-config reaches pathnames through configuration and
 * content rendering; importing site-config from pathnames would close that cycle.
 *
 * @module
 */

/** The canonical public origin whose asset URLs follow the selected build host. */
export const CANONICAL_CDN_ORIGIN = "https://cdn.heroiclands.org";
