/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
        description: "A block marked as a spoiler can be safely rendered in Foundry.",
    },
    { code: "content.player-inline-spoiler", description: "A player block has no inline spoiler." },
    { code: "content.player-roles-both", description: "A player block has one role." },
    {
        code: "content.handout-anchor-duplicate",
        description: "A handout has a unique anchor for its own page.",
    },
    { code: "content.handout-needs-id", description: "A handout has an id." },
    { code: "content.handout-needs-title", description: "A handout has a title." },
    { code: "content.player-nested", description: "A player block holds no player block." },
    { code: "content.player-holds-spoiler", description: "A player block holds no spoiler." },
    { code: "content.handout-in-spoiler", description: "A handout is outside spoiler blocks." },
    { code: "content.player-holds-alert", description: "A player block holds no alert." },
    { code: "content.block-empty", description: "A block has content." },
    { code: "content.block-unknown", description: "A named block is recognized." },
    { code: "content.block-nested-unsupported", description: "A block permits its nested block." },
    {
        code: "content.block-nested-spoiler",
        waivable: false,
        description: "A spoiler block does not contain another spoiler block.",
    },
    { code: "content.block-attributes-braces", description: "Block attributes use braces." },
    { code: "content.block-unclosed", description: "A block has a closing fence." },
    {
        code: "content.block-page-heading",
        description: "A block does not contain a page-starting heading.",
    },
]);
