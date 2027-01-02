/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ownedBy, PIPELINE_STAGES } from "./diagnostic-rules.mjs";

/** Rules for the findings of the body scanners: headings, footnotes, language runs and their Roman text, scanned verse, names, images, raw HTML, task lists and data-key case. */
export const MARKUP_SCANNER_RULES = ownedBy(PIPELINE_STAGES, [
    {
        code: "content.attribute-deprecated",
        description: "A contextual attribute uses its canonical spelling.",
    },
    {
        code: "content.attribute-unknown",
        description: "An authored construct uses a recognized attribute.",
    },
    {
        code: "content.heading-run-attribute",
        description: "A heading's language, encoding or font is stated on a span.",
    },
    {
        code: "content.heading-attributes-invalid",
        description: "Braces that end a heading hold an attribute block.",
    },
    {
        code: "content.heading-attributes-empty",
        description:
            "An attribute block that ends a heading states an id, a class or an attribute.",
    },
    {
        code: "content.footnote-definition-nested",
        description:
            "A footnote definition sits at the top level of the note, outside any list or block quote.",
    },
    {
        code: "content.footnote-undefined",
        description: "A footnote reference has a top-level definition.",
    },
    {
        code: "content.footnote-unused",
        description: "A footnote definition is used by a reference in the note.",
    },
    {
        code: "content.run-nativefont-class",
        description:
            "A span, div or block selects a native face with `enc=`, not the `.nativefont` class.",
    },
    {
        code: "content.run-key-placement",
        description:
            "A run key such as `lang=`, `font=` or `enc=` sits on a span, a div or a verse div.",
    },
    {
        code: "content.run-sense-placement",
        description: "A `sense=` attribute sits on a bracket span.",
    },
    {
        code: "content.run-language-tag-near-name",
        description:
            "A `lang=` value read as a BCP 47 tag is not one edit away from a declared language.",
    },
    {
        code: "content.run-language-unknown",
        description: "A `lang=` value names a declared language or is a BCP 47 tag.",
    },
    {
        code: "content.run-font-unknown",
        description: "A `font=` value names an installed face or a generic font.",
    },
    {
        code: "content.run-encoding-unknown",
        description: "An `enc=` value names an encoding document.",
    },
    {
        code: "content.run-encoding-language",
        description: "A run's encoding writes the language the run states.",
    },
    {
        code: "content.run-encoding-font-unavailable",
        description: "A run's encoding is drawn in a face that is installed.",
    },
    {
        code: "content.run-font-encoding",
        description: "A run's face is one of the faces its encoding serves.",
    },
    {
        code: "content.run-plain-markup",
        description: "Text in a language run holds only the inline markup its run admits.",
    },
    {
        code: "content.run-emphasis-word",
        description: "A language that marks emphasis with a word carries no emphasis markup.",
    },
    {
        code: "content.run-emphasis-delimiter",
        description: "Emphasis in a run set in a script face uses asterisks or underscores.",
    },
    {
        code: "content.span-emphasis-classes",
        description: "A span takes at most one of the `.emph` and `.strong` classes.",
    },
    {
        code: "content.span-strong-non-english",
        description: "A span in a language other than English carries no `.strong` class.",
    },
    {
        code: "content.run-div-content",
        description: "A div marked with run keys holds only paragraphs and line breaks.",
    },
    {
        code: "content.run-codage-encoding",
        description: "Literal codage sits in a run that names an encoding.",
    },
    {
        code: "content.run-glyph-undrawn",
        description: "Every character a run encodes to is drawn by the run's face.",
    },
    {
        code: "content.roman-not-nfc",
        description: "Roman text in a language run is written in NFC form.",
    },
    {
        code: "content.roman-quotation-doubled-angle",
        description: "A quotation in Roman text uses guillemets, not doubled angle brackets.",
    },
    {
        code: "content.roman-ellipsis-periods",
        description: "Roman text writes the ellipsis character, not three periods.",
    },
    {
        code: "content.roman-punctuation-nonstandard",
        description:
            "Roman text uses only standard Roman punctuation, without semicolons or colons.",
    },
    {
        code: "content.roman-quotation-mark",
        description: "Roman text quotes with guillemets, not straight or curly quotation marks.",
    },
    {
        code: "content.roman-setting-script-character",
        description: "Roman text writes a setting-script character as codage.",
    },
    {
        code: "content.roman-caret",
        description:
            "A caret in Roman text is line-start indentation or a declared addition to the language's inventory.",
    },
    {
        code: "content.roman-character-undeclared",
        description:
            "Every character in Roman text is standard Roman or in the language's declared inventory.",
    },
    {
        code: "content.roman-quotation-depth",
        description: "A quotation in Roman text opens with the guillemet its depth calls for.",
    },
    {
        code: "content.roman-quotation-unopened",
        description: "A closing guillemet in Roman text closes an open quotation.",
    },
    {
        code: "content.roman-quotation-mismatched",
        description:
            "A quotation in Roman text closes with the guillemet that matches its opening.",
    },
    {
        code: "content.roman-quotation-unclosed",
        description: "A quotation in Roman text is closed before the run ends.",
    },
    {
        code: "content.roman-pause-terminal",
        description: "A dash or ellipsis inside Roman text is followed by a terminal.",
    },
    {
        code: "content.roman-terminal-empty",
        description: "A terminal in Roman text follows sentence text.",
    },
    {
        code: "content.metre-unknown",
        description: "A `scan=` value names a declared metre.",
    },
    {
        code: "content.metre-language-required",
        description: "A verse div that states `scan=` also states `lang=`.",
    },
    {
        code: "content.metre-language-unconfigured",
        description: "The language a scanned verse names is configured with a language note.",
    },
    {
        code: "content.metre-language-mixed",
        description: "A scanned verse line holds words of one language only.",
    },
    {
        code: "content.metre-word-unscannable",
        description:
            "Every word of a scanned verse line has vowel sounds the spelling guide can read.",
    },
    {
        code: "content.metre-beats",
        description: "A scanned verse line has the beats its metre states.",
    },
    {
        code: "name.ref-placement",
        description: "An `addr=` or `ref=` attribute sits on a `.name` span, never on a wikilink.",
    },
    {
        code: "name.ref-data-type",
        description: "A `.name` span's address and type agree.",
    },
    {
        code: "name.ref-deprecated",
        description: "A `.name` span uses `addr=` for its address.",
    },
    {
        code: "name.ref-invalid",
        description: "A name address is a note address or a page-local key.",
    },
    {
        code: "name.ref-unresolved",
        description: "A name address names a note in the package or its declared dependencies.",
    },
    {
        code: "content.html-tag",
        description: "A note's prose holds no raw HTML tag, which some surfaces cannot draw.",
    },
    {
        code: "content.task-list-marker",
        description:
            "A list item does not open with a task-list marker, which every surface sets as plain text.",
    },
    {
        code: "content.shortcode-unsupported",
        description: "A note's body holds no shortcode.",
    },
    {
        code: "content.image-id",
        description: "An image directive states no id.",
    },
    {
        code: "content.image-width-unknown",
        description: "An image directive's class is a declared image width.",
    },
    {
        code: "content.image-size-unknown",
        description: "An image directive's `size=` is a named image size.",
    },
    {
        code: "content.image-float-unknown",
        description: "An image directive's `float=` is a declared image position.",
    },
    {
        code: "content.image-attribute-unknown",
        description: "An image directive states only image attributes.",
    },
    {
        code: "content.image-width-repeated",
        description: "An image directive states at most one width.",
    },
    {
        code: "content.image-source-invalid",
        description:
            "An image names a file by an address without whitespace, angle brackets or quotes, in a scheme the format serves.",
    },
    {
        code: "content.image-generated-directory",
        description:
            "An authored image is addressed outside the directory that holds generated drawings.",
    },
    {
        code: "content.image-title",
        description: "An image carries no title, which no surface draws.",
    },
    {
        code: "content.image-paragraph",
        description: "An image stands alone as a block, with a blank line on either side.",
    },
    {
        code: "content.key-case-collision",
        description:
            "Two data keys that differ only in case are not used across the corpus, since the content index reads keys without regard to case.",
    },
    {
        code: "link.content-index-unaddressable",
        stages: ["links", "site"],
        description:
            "A linked package's cached content index keys its notes by canonical addresses.",
    },
]);
