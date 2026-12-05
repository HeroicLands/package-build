/*
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Rules for artwork metadata field and writer validation. */
export const ART_WRITER_DIAGNOSTIC_RULES = Object.freeze([
    { code: "art.ai-xmp-parent", description: "Ai xmp parent." },
    { code: "art.ai-xmp-shape", description: "Ai xmp shape." },
    { code: "art.source-type-xmp-parent", description: "Source type xmp parent." },
    { code: "art.source-type-xmp-shape", description: "Source type xmp shape." },
    { code: "art.alternative-xmp-parent", description: "Alternative xmp parent." },
    { code: "art.alternative-xmp-shape", description: "Alternative xmp shape." },
    { code: "art.subject-xmp-parent", description: "Subject xmp parent." },
    { code: "art.subject-xmp-shape", description: "Subject xmp shape." },
    { code: "art.source-type-xmp-conflict", description: "Source type xmp conflict." },
    { code: "art.creator-credit-duplicate", description: "Creator credit duplicate." },
    { code: "art.creator-credit-unpreservable", description: "Creator credit unpreservable." },
    { code: "art.rights-credit-duplicate", description: "Rights credit duplicate." },
    { code: "art.rights-credit-unpreservable", description: "Rights credit unpreservable." },
    { code: "art.address-value-invalid", description: "Address value invalid." },
    { code: "art.kind-value-invalid", description: "Kind value invalid." },
    { code: "art.subject-value-invalid", description: "Subject value invalid." },
    { code: "art.name-value-invalid", description: "Name value invalid." },
    { code: "art.primary-note-value-invalid", description: "Primary note value invalid." },
    {
        code: "art.non-ai-alternative-value-invalid",
        description: "Non ai alternative value invalid.",
    },
    { code: "art.role-value-invalid", description: "Role value invalid." },
    { code: "art.derived-value-invalid", description: "Derived value invalid." },
    { code: "art.derived-from-value-invalid", description: "Derived from value invalid." },
    { code: "art.prompt-value-invalid", description: "Prompt value invalid." },
    { code: "art.generator-value-invalid", description: "Generator value invalid." },
    { code: "art.title-value-invalid", description: "Title value invalid." },
    { code: "art.rights-value-invalid", description: "Rights value invalid." },
    { code: "art.license-value-invalid", description: "License value invalid." },
    {
        code: "art.digital-source-type-value-invalid",
        description: "Digital source type value invalid.",
    },
    { code: "art.created-value-invalid", description: "Created value invalid." },
    { code: "art.software-value-invalid", description: "Software value invalid." },
    { code: "art.description-value-invalid", description: "Description value invalid." },
    { code: "art.source-value-invalid", description: "Source value invalid." },
    { code: "art.processing-value-invalid", description: "Processing value invalid." },
]);
