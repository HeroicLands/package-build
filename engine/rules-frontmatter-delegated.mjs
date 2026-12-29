/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for documentation metadata and system item entries. */
export const FRONTMATTER_DELEGATED_DIAGNOSTIC_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "frontmatter.documentation-yaml-syntax",
        description: "Documentation frontmatter uses valid YAML syntax.",
    },
    {
        code: "frontmatter.command-script-missing",
        description: "A documented script exists in package.json.",
    },
    {
        code: "frontmatter.command-file-missing",
        description: "A documented program names an existing regular file.",
    },
    {
        code: "frontmatter.command-anchor-missing",
        description: "A documented anchor names a heading on its page.",
    },
    { code: "frontmatter.texinfo-mapping", description: "Texinfo metadata is a mapping." },
    {
        code: "frontmatter.texinfo-unknown-key",
        description: "Texinfo metadata uses declared keys.",
    },
    { code: "frontmatter.texinfo-parent", description: "Texinfo parent names a page or is null." },
    { code: "frontmatter.texinfo-before", description: "Texinfo before lists page addresses." },
    { code: "frontmatter.texinfo-after", description: "Texinfo after lists page addresses." },
    { code: "frontmatter.commands-list", description: "Commands metadata is a list." },
    { code: "frontmatter.command-mapping", description: "A command declaration is a mapping." },
    {
        code: "frontmatter.command-unknown-key",
        description: "A command declaration uses declared keys.",
    },
    {
        code: "frontmatter.command-name",
        description: "A command has a nonempty single-line invocation.",
    },
    {
        code: "frontmatter.command-source",
        description: "A command states exactly one script or file.",
    },
    { code: "frontmatter.command-script", description: "A command script names an npm script." },
    {
        code: "frontmatter.command-file",
        description: "A command file is a repository-relative path without dot segments.",
    },
    { code: "frontmatter.command-anchor", description: "A command anchor names a heading." },
    {
        code: "frontmatter.system-item-key-duplicate",
        description: "System item keys are distinct within their list.",
    },
]);
