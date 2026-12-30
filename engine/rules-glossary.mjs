/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
    {
        code: "glossary.language-default-unresolved",
        description: "A glossary default language resolves to a note.",
    },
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
