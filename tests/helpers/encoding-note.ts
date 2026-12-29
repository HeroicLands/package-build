// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

/** Real template inputs with a pinned, glyph-code-only fonts manifest. */
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { SHARED_SOUNDS } from "../../engine/encoding-standard.mjs";
import { defaultMetadataCache, pinFontsManifest } from "./pinned-fonts.js";
export const template = JSON.parse(
    fs.readFileSync(
        new URL("../fixtures/encoding-notes/aelwythi-semaron.json", import.meta.url),
        "utf8",
    ),
);
export const codes = JSON.parse(
    fs.readFileSync(
        new URL("../fixtures/encoding-notes/semaron-codes.json", import.meta.url),
        "utf8",
    ),
);
export const sounds = YAML.parse(
    fs
        .readFileSync(
            new URL("../fixtures/sound-guides/Pronouncing_Thalorna.md", import.meta.url),
            "utf8",
        )
        .split("---")[1],
).data.sounds.letters;
const sourceMappings = template.mappings;
template.mappings = {};
for (const [index, row] of sounds.entries()) {
    const roman = row.letters[0];
    const selected = sourceMappings[roman];
    const code = SHARED_SOUNDS[row.ipa].code;
    codes[code] = SHARED_SOUNDS[row.ipa].invisible;
    template.mappings[roman] = typeof selected === "string" ? selected : code;
    const capital = roman[0].toUpperCase() + roman.slice(1);
    if (capital !== roman && typeof sourceMappings[capital] === "string")
        template.mappings[capital] = sourceMappings[capital];
}
for (const [from, code] of Object.entries(sourceMappings))
    if (/^\d$/u.test(from)) template.mappings[from] = code;
template.rules = { normalization: "NFC", matching: "longest-first", roundTrip: "exact" };
delete template.accepts;
delete template.vowels;
export const encodingName = "demo-note-doc-aelwsemaronenc";
export const languageNote = {
    type: "skill",
    subType: "language",
    shortcode: "aelw",
    name: { full: "Aelwythi" },
    data: {
        roman: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
        sounds: { letters: sounds },
        words: [
            {
                form: "say",
                class: "v",
                field: "Words",
                gloss: ["say", "speak"],
                variants: ["saith"],
            },
            { form: "thikke", class: "adj", field: "Words", gloss: "thick" },
        ],
        register: [{ name: "Adwell", tongue: "aelw" }],
    },
};
export const encodingNote = {
    type: "doc",
    subType: "reference",
    shortcode: "aelwsemaronenc",
    name: { full: "Aelwythi in Semaron" },
    data: template,
};
export const templateConfig = {
    packageKind: "documentation",
    contentPackage: "demo",
    paths: { assets: "assets", content: "assets/content" },
    languages: { aelw: { tag: "art-x-aelw", note: "skill-aelw" } },
};
export function installEncodingNote(root: string, manifest?: unknown) {
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({
            name: "demo",
            version: "0.1.0",
            description: "Demo",
            repository: { type: "git", url: "https://github.com/HeroicLands/demo.git" },
        }),
    );
    const metadataCache = defaultMetadataCache(root);
    const pin = pinFontsManifest(
        metadataCache,
        manifest ?? {
            version: 1,
            families: [
                {
                    family: "Semaron Kuriale",
                    class: "hl-semaron-kuriale",
                    direction: "ltr",
                    codepoints: Object.entries(codes).map(([code, text]: any) => ({
                        code,
                        codepoint: `U+${text.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`,
                    })),
                },
            ],
        },
    );
    const directory = path.join(root, "assets/content");
    fs.mkdirSync(directory, { recursive: true });
    for (const [file, note] of [
        ["Aelwythi.md", languageNote],
        ["Encoding.md", encodingNote],
    ] as const)
        fs.writeFileSync(
            path.join(directory, file),
            `---\n${YAML.stringify(note)}---\n\n${note.name.full}.\n`,
        );
    fs.writeFileSync(
        path.join(root, "package-build.config.yaml"),
        YAML.stringify({ ...templateConfig, fonts: pin }),
    );
    return {
        config: {
            ...templateConfig,
            fonts: pin,
            rootDir: root,
            paths: { assets: path.join(root, "assets"), content: directory, metadataCache },
        },
        records: [languageNote, encodingNote].map((note, index) => ({
            ...note,
            package: "demo",
            file: { path: index ? "Encoding.md" : "Aelwythi.md" },
        })),
    };
}
