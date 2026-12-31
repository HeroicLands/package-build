/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Limits the note format shares between the vocabulary, the shape check and
 * the readers of a scenario's scenes. This module imports nothing, so any
 * module may import it while the others are still loading.
 *
 * @module
 */

/** How many levels of one recursive map a value may nest, such as an objective's sub-objectives. */
export const MAX_NESTING = 8;
