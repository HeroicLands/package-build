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

/** Diagnostic rules for terms stated on a culture or affiliation. */
export const GLOSSARY_RULES = ownedBy(PIPELINE_STAGES, [
    { code: "glossary.owner-type", description: "A glossary belongs to a culture or affiliation." },
    { code: "glossary.duplicate-name", description: "A glossary states each term once." },
    { code: "glossary.pronunciation", description: "A pronunciation is a readable respelling." },
    { code: "glossary.language-address", description: "A glossary language uses an address." },
    {
        code: "glossary.language-unresolved",
        description: "A glossary language resolves to a note.",
    },
    { code: "glossary.language-type", description: "A glossary language names a language skill." },
    { code: "glossary.language-missing", description: "A glossary term resolves to a language." },
    {
        code: "glossary.term-missing",
        description: "An undefined glossary term names an existing term.",
    },
    {
        code: "glossary.definition-redundant",
        description: "A glossary definition adds to the sense it replaces.",
    },
]);
