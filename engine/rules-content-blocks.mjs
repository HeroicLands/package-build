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

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Diagnostic rules emitted by block scanning. */
export const CONTENT_BLOCK_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.markup-anchor-duplicate",
        description: "Markup anchors are unique within a note.",
    },
    {
        code: "content.event-anchor-duplicate",
        description: "Event ids do not duplicate a note's prose anchors.",
    },
    { code: "content.alert-marker-unclosed", description: "An alert marker has closing brackets." },
    {
        code: "content.alert-type-invalid",
        description: "An alert uses a recognized uppercase type.",
    },
    { code: "content.alert-attributes-braces", description: "Alert attributes use braces." },
    { code: "content.alert-body-empty", description: "An alert has a body." },
    { code: "content.page-break-class", description: "A page break uses only its own class." },
    { code: "content.page-break-id", description: "A page break has no id." },
    {
        code: "content.page-break-attribute",
        description: "A page break has no key-value attributes.",
    },
    { code: "content.page-break-marker", description: "A page break uses three hyphens." },
    {
        code: "content.page-break-placement",
        description: "A page break stands between top-level blocks.",
    },
    {
        code: "content.foundry-incomplete",
        stages: ["compile"],
        waivable: false,
        description: "A secret block can be safely rendered in Foundry.",
    },
    { code: "content.block-empty", description: "A block has content." },
    { code: "content.block-unknown", description: "A named block is recognized." },
    { code: "content.block-nested-unsupported", description: "A block permits its nested block." },
    {
        code: "content.block-nested-secret",
        waivable: false,
        description: "A secret does not contain another secret.",
    },
    { code: "content.block-attributes-braces", description: "Block attributes use braces." },
    { code: "content.block-unclosed", description: "A block has a closing fence." },
    {
        code: "content.block-page-heading",
        description: "A block does not contain a page-starting heading.",
    },
]);
