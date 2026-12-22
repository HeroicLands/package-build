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
 * The pixel size of each **resolution class**.
 *
 * An image profile names a resolution class, `screen` or `book`. The
 * configuration states one pixel size for each class as `images.sizes`: the
 * length in pixels of the longer side of every image rendered in that class.
 * An image recipe renders at its declared aspect, so the shorter side follows
 * from the longer one.
 *
 * @module
 */

/** The resolution classes, in declaration order. */
export const RESOLUTION_CLASSES = Object.freeze(["screen", "book"]);

/** The fewest pixels a long edge may have. */
export const MIN_LONG_EDGE = 16;

/** The most pixels a long edge may have. */
export const MAX_LONG_EDGE = 16384;

/**
 * The size of one resolution class.
 *
 * @typedef {object} ResolutionSize
 * @property {number} longEdge - The length in pixels of the longer side.
 */

/**
 * The sizes used when the configuration states none.
 *
 * `screen` matches the longer side of a 896 by 1152 or 1152 by 896 master, so
 * a screen derivative of a master is not enlarged. `book` is twice that, which
 * prints a 1152 pixel side at 300 pixels per inch over about 7.7 inches.
 *
 * @type {Readonly<Record<"screen"|"book", Readonly<ResolutionSize>>>}
 */
export const DEFAULT_IMAGE_SIZES = Object.freeze({
    screen: Object.freeze({ longEdge: 1152 }),
    book: Object.freeze({ longEdge: 2304 }),
});

/**
 * The pixel dimensions of an image of a given aspect in a resolution class.
 *
 * @param {{width: number, height: number}} design - The recipe's design size,
 *   which fixes the aspect.
 * @param {"screen"|"book"} resolution - The resolution class.
 * @param {Readonly<Record<string, Readonly<ResolutionSize>>>} [sizes] - The
 *   configured sizes; the defaults when absent.
 * @param {number} [longEdgeOverride] - A recipe's own `longEdge`, which fixes
 *   the longer side in every resolution class and replaces the class size.
 * @returns {{width: number, height: number, scale: number}} The rendered
 *   dimensions and the factor from design pixels to rendered pixels.
 */
export function renderedSize(
    design,
    resolution,
    sizes = DEFAULT_IMAGE_SIZES,
    longEdgeOverride = undefined,
) {
    const longEdge =
        longEdgeOverride ?? (sizes[resolution] ?? DEFAULT_IMAGE_SIZES[resolution]).longEdge;
    const scale = longEdge / Math.max(design.width, design.height);
    return {
        width: Math.max(1, Math.round(design.width * scale)),
        height: Math.max(1, Math.round(design.height * scale)),
        scale,
    };
}
