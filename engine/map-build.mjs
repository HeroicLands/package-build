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
 * `package-build map`: the drawings, written under `build/map/`.
 *
 * Four modes, each a function of the world the content index describes:
 *
 * - **`tree`** — the containment tree from `parents`, the author's check.
 *   `tree.svg` for the whole world and `tree-<continent>.svg` per continent,
 *   or `tree-<root>.svg` for the subtree beneath one place. The anomalies
 *   are returned as findings.
 * - **`from`** — the map from a place, `from-<shortcode>.svg`, for each
 *   place named, or for every place that takes part in a border or a route
 *   with `all`.
 * - **`chart`** — the chart from a place, `chart-<shortcode>.svg`: the same
 *   drawing at a larger horizon, the hops chaining on as long as none turns
 *   back. `all` as for `from`.
 * - **`travel`** — the whole route graph, `travel.svg`.
 *
 * Every rendering is written beside the `.dot` it was drawn from, and the
 * `.dot` is written first.
 *
 * A build never mutates its inputs: nothing here reads a note except to
 * locate a finding, and everything lands under the output directory.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";

import { fromDot, travelDot, treeDot } from "./map-dot.mjs";
import { renderDot } from "./map-graphviz.mjs";
import { CHART_HORIZON_DAYS, layoutChart, layoutFrom, travelGraph } from "./map-layout.mjs";
import { TRAVEL_DAYS } from "./place-relations.mjs";
import { analyzeContainment, containmentFindings } from "./map-places.mjs";

/**
 * The directory the maps land in, below a package's root.
 *
 * @type {string}
 */
export const MAP_DIR = "build/map";

/**
 * The value of `--from` or `--chart` that means every place with a relation.
 *
 * @type {string}
 */
export const FROM_ALL = "all";

/**
 * Every place that states, or is named in, a border or a route — the places
 * `--from all` and `--chart all` draw.
 *
 * @param {Map<string, import("./map-places.mjs").MapPlace>} places - Every place.
 * @returns {string[]} Shortcodes, sorted.
 */
export function relatedPlaces(places) {
    const related = new Set();
    for (const place of places.values()) {
        for (const entry of [...place.borders, ...place.routes]) {
            if (!places.has(entry.to)) continue;
            related.add(place.shortcode);
            related.add(entry.to);
        }
    }
    return [...related].sort();
}

/**
 * Build the maps.
 *
 * @param {object} opts
 * @param {import("./map-places.mjs").MapWorld} opts.world - The places, as
 *   {@link module:engine/map-places.loadMapWorld} returns them.
 * @param {string} opts.outDir - Where to write; created if absent.
 * @param {boolean} [opts.tree] - Draw the containment tree.
 * @param {string} [opts.root] - With `tree`, the subtree beneath this place.
 * @param {string[]} [opts.from] - Draw the map from each of these places, or
 *   from every related place for {@link FROM_ALL}.
 * @param {string[]} [opts.chart] - Draw the chart from each of these places,
 *   or from every related place for {@link FROM_ALL}.
 * @param {number} [opts.horizon] - The charts' horizon in days, a marker of
 *   the scale; the end of the scale by default.
 * @param {boolean} [opts.travel] - Draw the whole route graph.
 * @param {string} [opts.engine="dot"] - The tree's engine: `dot`, `twopi` or
 *   `neato`. The map and the chart from a place are always `neato` with
 *   every node pinned, and the route graph always `neato`.
 * @param {string} [opts.rankdir="TB"] - The tree's rank direction, `dot` only.
 * @param {number} [opts.nodesep] - The tree's `nodesep`, inches.
 * @param {number} [opts.ranksep] - The tree's `ranksep`, inches.
 * @param {number} [opts.scale=1] - Multiplies every node's size and font.
 * @param {boolean} [opts.polities=true] - Whether the tree draws polities.
 * @returns {{written: string[], findings: Array<{file: string, line?: number,
 *   column?: number, severity: "error"|"warning", message: string}>}} What was
 *   written and what was found.
 * @throws {Error} When no mode is asked for, a named place is not one, the
 *   horizon is not a marker of the scale.
 */
export function buildMaps({
    world,
    outDir,
    tree = false,
    root,
    from = [],
    chart = [],
    horizon = CHART_HORIZON_DAYS,
    travel = false,
    engine = "dot",
    rankdir = "TB",
    nodesep,
    ranksep,
    scale = 1,
    polities = true,
}) {
    if (!tree && from.length === 0 && chart.length === 0 && !travel) {
        throw new Error(
            "name a drawing: --tree, --from <shortcode>, --chart <shortcode> or --travel",
        );
    }
    if (!TRAVEL_DAYS.includes(horizon)) {
        throw new Error(
            `--horizon must be a marker of the days scale — one of ${TRAVEL_DAYS.join(", ")} — and ${horizon} is not`,
        );
    }
    const { places } = world;

    const findings = [];
    fs.mkdirSync(outDir, { recursive: true });
    const written = [];
    const emit = (name, dot, engineName, nop) => {
        const dotPath = path.join(outDir, `${name}.dot`);
        fs.writeFileSync(dotPath, dot);
        written.push(dotPath);
        const svgPath = path.join(outDir, `${name}.svg`);
        const { warnings } = renderDot(dotPath, svgPath, { engine: engineName, nop });
        written.push(svgPath);
        if (warnings) {
            findings.push({
                rule: "map.layout-warning",
                file: dotPath,
                severity: "warning",
                message: warnings,
            });
        }
    };

    if (tree) {
        const analysis = analyzeContainment(places, world.polities);
        const common = {
            places,
            polities: world.polities,
            analysis,
            engine,
            rankdir,
            nodesep,
            ranksep,
            scale,
            drawPolities: polities,
        };
        if (root !== undefined) {
            emit(`tree-${root}`, treeDot({ ...common, root }), engine);
        } else {
            emit("tree", treeDot(common), engine);
            for (const continent of analysis.continents) {
                emit(`tree-${continent}`, treeDot({ ...common, root: continent }), engine);
            }
            findings.push(
                ...containmentFindings(analysis, places, {
                    contentBase: world.contentBase,
                    config: world.config,
                }),
            );
        }
    }

    const centres = from.includes(FROM_ALL) ? relatedPlaces(places) : from;
    for (const centre of centres) {
        const layout = layoutFrom(places, centre);
        for (const { from: place, to } of layout.unresolved) {
            findings.push({
                rule: "map.border-unresolved",
                file: unresolvedFile(world, place),
                severity: "warning",
                message: `place "${place}" names "${to}" in a border or a route, and no place declares that shortcode; the map centered on "${centre}" leaves it out`,
            });
        }
        emit(`from-${centre}`, fromDot(layout, places, { scale }), "neato", 2);
    }

    const viewpoints = chart.includes(FROM_ALL) ? relatedPlaces(places) : chart;
    for (const centre of viewpoints) {
        const layout = layoutChart(places, centre, { horizon });
        for (const { from: place, to } of layout.unresolved) {
            findings.push({
                rule: "map.chart-border-unresolved",
                file: unresolvedFile(world, place),
                severity: "warning",
                message: `place "${place}" names "${to}" in a border or a route, and no place declares that shortcode; the chart centered on "${centre}" leaves it out`,
            });
        }
        emit(`chart-${centre}`, fromDot(layout, places, { scale }), "neato", 2);
    }

    if (travel) {
        const graph = travelGraph(places);
        for (const { from: place, to } of graph.unresolved) {
            findings.push({
                rule: "map.route-unresolved",
                file: unresolvedFile(world, place),
                severity: "warning",
                message: `place "${place}" names "${to}" in a border or a route, and no place declares that shortcode; the route graph leaves it out`,
            });
        }
        emit("travel", travelDot(graph, places, { scale }), "neato");
    }

    return { written, findings };
}

/**
 * The file a finding about a place's relation is reported against.
 *
 * @param {import("./map-places.mjs").MapWorld} world - The world.
 * @param {string} shortcode - The place.
 * @returns {string} The note, or the content root for a place with no file.
 */
function unresolvedFile(world, shortcode) {
    const place = world.places.get(shortcode);
    return place?.file ? path.join(world.contentBase, ...place.file.split("/")) : world.contentBase;
}
