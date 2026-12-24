/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * **The Rómandon face reaches every target where it is registered.** With
 * a pinned fonts zip registering the configured face as a text face, the site
 * and the Foundry module carry its files and a `.rmn` rule, and the book sets
 * it through `book-romandon`; a face the package names and no pinned fonts zip
 * registers is refused.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { bookRomandonHook, bookTypstPreamble, renderBook } from "../engine/pdf-render.mjs";
import { romandonSizeFactor } from "../engine/romandon.mjs";
import {
    ROMANDON_FACE_RULE,
    bookRomandonFace,
    registeredTextFace,
    romandonFace,
    romandonFaceFiles,
    romandonFaceFindings,
    romandonStylesheet,
    romandonTargetStylesheet,
} from "../engine/romandon-face.mjs";
import {
    checkScriptFonts,
    copyScriptFonts,
    deliveredRomandonFace,
    romandonSelected,
    scriptFontFiles,
    siteFontsParam,
    typstScriptFontPath,
} from "../engine/script-font-delivery.mjs";
import { pinnedFontsDir } from "../engine/fonts-pin.mjs";
import { resolveScriptFonts } from "../engine/script-fonts.mjs";
import { defaultMetadataCache, pinFontsDirectory } from "./helpers/pinned-fonts";

const ANDIKA_SIZES = { Lora: 1, "Libertinus Serif": 0.9, "Noto Serif": 1.05 };
const STYLES = [
    { stem: "Andika-Regular", weight: 400, style: "normal" },
    { stem: "Andika-Italic", weight: 400, style: "italic" },
    { stem: "Andika-Bold", weight: 700, style: "normal" },
    { stem: "Andika-BoldItalic", weight: 700, style: "italic" },
];
const ANDIKA = {
    name: "Andika",
    family: "Andika",
    licence: "fonts/andika/OFL.txt",
    styles: STYLES.map(({ stem, weight, style }) => ({
        weight,
        style,
        files: { woff2: `fonts/andika/${stem}.woff2`, ttf: `fonts/andika/${stem}.ttf` },
    })),
};
const STYLESHEET = STYLES.map(
    ({ stem, weight, style }) =>
        `@font-face {\n    font-family: "Andika";\n` +
        `    src: url("fonts/andika/${stem}.woff2") format("woff2"),\n` +
        `        url("fonts/andika/${stem}.ttf") format("truetype");\n` +
        `    font-weight: ${weight};\n    font-style: ${style};\n    font-display: swap;\n}\n`,
).join("\n");

let withAndika: string;
let withoutText: string;
let without: string;

/** A note whose marked name the Rómandon rule selects. */
const MARKED_NOTE = "---\ntype: lore\nshortcode: note\n---\n\nThe road to [Khelathu]{.name}.\n";

/** A package root whose one note sets no text in a script face. */
const packageRoot = (prefix: string, note = MARKED_NOTE) => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "demo" }));
    fs.mkdirSync(path.join(root, "content", "Lore"), { recursive: true });
    fs.writeFileSync(path.join(root, "content", "Lore", "Note.md"), note);
    return root;
};

/** The fonts each root pins. */
const pinned = new Map<string, { fonts: { url: string; sha256: string }; metadataCache: string }>();

/** Pin a fonts zip whose manifest lists these text faces; returns its extraction. */
const installFonts = (root: string, textFaces: object[] | undefined) => {
    const metadataCache = defaultMetadataCache(root);
    let pkg = "";
    const fonts = pinFontsDirectory(metadataCache, "2.2.0", (dir) => {
        pkg = dir;
        fs.mkdirSync(path.join(pkg, "fonts", "andika"), { recursive: true });
        fs.writeFileSync(
            path.join(pkg, "fonts.json"),
            JSON.stringify({ version: 1, families: [], ...(textFaces ? { textFaces } : {}) }),
        );
        fs.writeFileSync(path.join(pkg, "fonts.css"), STYLESHEET);
        fs.writeFileSync(path.join(pkg, "LICENSE"), "licence");
        if (textFaces) {
            fs.writeFileSync(path.join(pkg, "fonts", "andika", "OFL.txt"), "SIL Open Font License");
            for (const { stem } of STYLES)
                for (const format of ["woff2", "ttf"])
                    fs.writeFileSync(path.join(pkg, "fonts", "andika", `${stem}.${format}`), stem);
        }
    });
    pinned.set(root, { fonts, metadataCache });
    return pkg;
};

type Romandon = { face: string; sizes: Record<string, number> };

const config = (rootDir: string, romandon: Romandon = { face: "Andika", sizes: ANDIKA_SIZES }) => ({
    rootDir,
    paths: {
        content: "content",
        ...(pinned.has(rootDir) ? { metadataCache: pinned.get(rootDir)!.metadataCache } : {}),
    },
    ...(pinned.has(rootDir) ? { fonts: pinned.get(rootDir)!.fonts } : {}),
    languages: {},
    romandon,
});

beforeAll(() => {
    withAndika = packageRoot("romandon-face-");
    installFonts(withAndika, [ANDIKA]);
    withoutText = packageRoot("romandon-face-old-");
    installFonts(withoutText, undefined);
    without = packageRoot("romandon-face-none-");
});

afterAll(() => {
    for (const root of [withAndika, withoutText, without])
        fs.rmSync(root, { recursive: true, force: true });
});

describe("the registered face", () => {
    it("is found by its family, whatever its case", () => {
        const installed = resolveScriptFonts(withAndika, config(withAndika));
        expect(registeredTextFace(installed, "Andika")?.family).toBe("Andika");
        expect(registeredTextFace(installed, " andika ")?.family).toBe("Andika");
        expect(registeredTextFace(installed, "Gentium Plus")).toBeUndefined();
    });

    it("is absent from a fonts package that registers no text face, or none pinned", () => {
        expect(
            registeredTextFace(resolveScriptFonts(withoutText, config(withoutText)), "Andika"),
        ).toBeUndefined();
        expect(romandonFace(config(withoutText))).toBeUndefined();
        expect(romandonFace(config(without))).toBeUndefined();
    });

    it("is not applied without a romandon section", () => {
        expect(romandonFace({ rootDir: withAndika })).toBeUndefined();
    });

    it("lists its licence and each style's file in the formats a target uses", () => {
        expect(romandonFaceFiles(ANDIKA, ["woff2"])).toEqual([
            "fonts/andika/OFL.txt",
            "fonts/andika/Andika-Regular.woff2",
            "fonts/andika/Andika-Italic.woff2",
            "fonts/andika/Andika-Bold.woff2",
            "fonts/andika/Andika-BoldItalic.woff2",
        ]);
    });
});

describe("the size factor", () => {
    it("is the one stated for the body face, whatever its case", () => {
        expect(romandonSizeFactor({ sizes: ANDIKA_SIZES }, "Libertinus Serif")).toBe(0.9);
        expect(romandonSizeFactor({ sizes: ANDIKA_SIZES }, "noto serif")).toBe(1.05);
    });

    it("is 1 for a body face with no entry, or one the package does not know", () => {
        expect(romandonSizeFactor({ sizes: ANDIKA_SIZES }, "EB Garamond")).toBe(1);
        expect(romandonSizeFactor({ sizes: ANDIKA_SIZES }, undefined)).toBe(1);
    });
});

describe("the stylesheet rule", () => {
    it("sets the face before the body face, with a line height of 1", () => {
        expect(romandonStylesheet("Andika", 1)).toBe(
            '.rmn {\n    font-family: "Andika", var(--font-body, serif);\n    line-height: 1;\n}\n',
        );
    });

    it("states a size only for a factor other than 1", () => {
        expect(romandonStylesheet("Andika", 1.05)).toBe(
            ".rmn {\n" +
                '    font-family: "Andika", var(--font-body, serif);\n' +
                "    font-size: 1.05em;\n" +
                "    line-height: 1;\n" +
                "}\n",
        );
    });

    it("quotes a family that holds a quotation mark", () => {
        expect(romandonStylesheet('Odd "Face"', 1)).toContain(
            'font-family: "Odd \\"Face\\"", var(--font-body, serif);',
        );
    });

    it("takes the site's factor for Lora and the Foundry factor of 1", () => {
        const sized = config(withAndika, { face: "Andika", sizes: { Lora: 1.1 } });
        expect(romandonTargetStylesheet(sized, "site")).toContain("font-size: 1.1em;");
        expect(romandonTargetStylesheet(sized, "foundry")).not.toContain("font-size");
    });

    it("is empty where no face is applied", () => {
        expect(romandonTargetStylesheet(config(withoutText), "site")).toBe("");
        expect(romandonTargetStylesheet(config(without), "foundry")).toBe("");
    });
});

describe("what is delivered", () => {
    it("ships the face's files and licence with the stylesheet, and no script face", () => {
        expect(scriptFontFiles(config(withAndika), ["woff2"])?.files).toEqual([
            "LICENSE",
            "fonts.css",
            "fonts/andika/Andika-Bold.woff2",
            "fonts/andika/Andika-BoldItalic.woff2",
            "fonts/andika/Andika-Italic.woff2",
            "fonts/andika/Andika-Regular.woff2",
            "fonts/andika/OFL.txt",
        ]);
    });

    it("ships nothing where the face is not registered and no note sets a script", () => {
        expect(scriptFontFiles(config(withoutText), ["woff2"])).toBeUndefined();
        expect(scriptFontFiles(config(without), ["woff2"])).toBeUndefined();
        expect(
            scriptFontFiles({ ...config(withAndika), romandon: undefined }, ["woff2"]),
        ).toBeUndefined();
    });

    it("ends the site's staged stylesheet with the rule, naming only the WOFF2 files", () => {
        const dest = fs.mkdtempSync(path.join(os.tmpdir(), "romandon-site-"));
        try {
            copyScriptFonts(config(withAndika), dest, ["woff2"], undefined, "site");
            const css = fs.readFileSync(path.join(dest, "fonts.css"), "utf8");
            expect(css).not.toContain(".ttf");
            expect(css).toContain('src: url("fonts/andika/Andika-Bold.woff2") format("woff2");');
            expect(css.endsWith(`}\n\n${romandonStylesheet("Andika", 1)}`)).toBe(true);
            expect(fs.existsSync(path.join(dest, "fonts", "andika", "OFL.txt"))).toBe(true);
        } finally {
            fs.rmSync(dest, { recursive: true, force: true });
        }
    });

    it("gives the Foundry stylesheet the rule at factor 1", () => {
        const dest = fs.mkdtempSync(path.join(os.tmpdir(), "romandon-foundry-"));
        try {
            const sized = config(withAndika, { face: "Andika", sizes: { Lora: 1.1 } });
            copyScriptFonts(sized, dest, ["woff2"]);
            const css = fs.readFileSync(path.join(dest, "fonts.css"), "utf8");
            expect(css.endsWith(romandonStylesheet("Andika", 1))).toBe(true);
        } finally {
            fs.rmSync(dest, { recursive: true, force: true });
        }
    });

    it("gives the book the fonts directory, where the compiler finds the face", () => {
        expect(typstScriptFontPath(config(withAndika))).toBe(
            path.join(pinnedFontsDir(config(withAndika) as never), "fonts"),
        );
        expect(typstScriptFontPath(config(withoutText))).toBeUndefined();
    });

    it("reports a file of the face the package lacks, at the manifest", () => {
        const root = packageRoot("romandon-face-bad-");
        try {
            const pkg = installFonts(root, [ANDIKA]);
            fs.rmSync(path.join(pkg, "fonts", "andika", "OFL.txt"));
            const findings = checkScriptFonts(config(root));
            expect(findings).toEqual([
                expect.objectContaining({
                    rule: "script-font.file-missing",
                    file: path.join(pkg, "fonts.json"),
                    message: expect.stringContaining("fonts/andika/OFL.txt"),
                }),
            ]);
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it("passes a package that ships every file of the face", () => {
        expect(checkScriptFonts(config(withAndika))).toEqual([]);
    });
});

describe("a package with no selected Rómandon run", () => {
    let plain: string;
    let declared: string;

    beforeAll(() => {
        plain = packageRoot(
            "romandon-face-plain-",
            "---\ntype: lore\nshortcode: note\n---\n\nThe road runs north to [the hills]{.place}.\n",
        );
        installFonts(plain, [ANDIKA]);
        declared = packageRoot(
            "romandon-face-declared-",
            "---\ntype: lore\nshortcode: note\nname:\n  full: Khelathu\n  kh: [Khelathu]\n---\n\n" +
                "The road runs north to Khelathu.\n",
        );
        installFonts(declared, [ANDIKA]);
    });

    afterAll(() => {
        for (const root of [plain, declared]) fs.rmSync(root, { recursive: true, force: true });
    });

    it("selects nothing in prose that names no declared form and marks no name", () => {
        expect(romandonSelected(config(plain))).toBe(false);
    });

    it("ships no face file, no stylesheet and no font path, though the face is registered", () => {
        const plainConfig = config(plain);
        expect(romandonFace(plainConfig)?.family).toBe("Andika");
        expect(scriptFontFiles(plainConfig, ["woff2"])).toBeUndefined();
        expect(siteFontsParam(plainConfig)).toBeUndefined();
        expect(typstScriptFontPath(plainConfig)).toBeUndefined();
        expect(deliveredRomandonFace(plainConfig)).toBeUndefined();
        expect(checkScriptFonts(plainConfig)).toEqual([]);
        const dest = fs.mkdtempSync(path.join(os.tmpdir(), "romandon-plain-"));
        try {
            expect(copyScriptFonts(plainConfig, dest, ["woff2"], undefined, "site")).toBe(0);
            expect(fs.readdirSync(dest)).toEqual([]);
        } finally {
            fs.rmSync(dest, { recursive: true, force: true });
        }
    });

    it("ships the face where a note's frontmatter declares a form its prose names", () => {
        const declaredConfig = config(declared);
        expect(romandonSelected(declaredConfig)).toBe(true);
        expect(deliveredRomandonFace(declaredConfig)?.family).toBe("Andika");
        expect(scriptFontFiles(declaredConfig, ["woff2"])?.files).toContain(
            "fonts/andika/Andika-Regular.woff2",
        );
        expect(siteFontsParam(declaredConfig)).toBe("fonts/heroiclands/2.2.0/fonts.css");
    });

    it("ships the face where a note marks a name", () => {
        expect(romandonSelected(config(withAndika))).toBe(true);
        expect(deliveredRomandonFace(config(withAndika))?.family).toBe("Andika");
    });
});

describe("the selection each target's renderer makes", () => {
    const roots: string[] = [];
    const rootWith = (prefix: string, body: string) => {
        const root = packageRoot(prefix, `---\ntype: lore\nshortcode: note\n---\n\n${body}`);
        installFonts(root, [ANDIKA]);
        roots.push(root);
        return root;
    };

    afterAll(() => {
        for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
    });

    it("selects nothing for a marked name only inside a verse div, and ships nothing", () => {
        const verse = config(
            rootWith("romandon-verse-", ":::verse\nThe road to [Khelathu]{.name}.\n:::\n"),
        );
        for (const target of ["site", "foundry", "book"] as const)
            expect(romandonSelected(verse, undefined, target)).toBe(false);
        expect(scriptFontFiles(verse, ["woff2"])).toBeUndefined();
        expect(siteFontsParam(verse)).toBeUndefined();
        expect(typstScriptFontPath(verse)).toBeUndefined();
    });

    it("selects nothing for a marked name only in a code block", () => {
        const code = config(rootWith("romandon-code-", "```\n[Khelathu]{.name}\n```\n"));
        expect(romandonSelected(code)).toBe(false);
        expect(deliveredRomandonFace(code)).toBeUndefined();
    });

    it("reads a raw marked span as the site does, and as text in the book", () => {
        const raw = config(
            rootWith("romandon-raw-", 'The road to <span class="name">Khelathu</span>.\n'),
        );
        expect(romandonSelected(raw, undefined, "site")).toBe(true);
        expect(romandonSelected(raw, undefined, "foundry")).toBe(true);
        expect(siteFontsParam(raw)).toBe("fonts/heroiclands/2.2.0/fonts.css");
        expect(romandonSelected(raw, undefined, "book")).toBe(false);
        expect(deliveredRomandonFace(raw)).toBeUndefined();
        expect(typstScriptFontPath(raw)).toBeUndefined();
    });

    it("sets each frontmatter value as a body, shipping only a mark the renderer selects", () => {
        const frontmatterRoot = (prefix: string, fields: string) => {
            const root = packageRoot(
                prefix,
                `---\ntype: lore\nshortcode: note\n${fields}---\n\nThe road runs north.\n`,
            );
            installFonts(root, [ANDIKA]);
            roots.push(root);
            return config(root);
        };
        const english = frontmatterRoot(
            "romandon-front-en-",
            "summary: Kept by [Joe]{.name lang=en}.\nquery: sort by record.name\n",
        );
        for (const target of ["site", "foundry", "book"] as const)
            expect(romandonSelected(english, undefined, target)).toBe(false);
        expect(scriptFontFiles(english, ["woff2"])).toBeUndefined();
        expect(siteFontsParam(english)).toBeUndefined();
        expect(typstScriptFontPath(english)).toBeUndefined();
        const marked = frontmatterRoot(
            "romandon-front-name-",
            "details:\n  - The road to [Khelathu]{.name}.\n",
        );
        for (const target of ["site", "foundry", "book"] as const)
            expect(romandonSelected(marked, undefined, target)).toBe(true);
        expect(siteFontsParam(marked)).toBe("fonts/heroiclands/2.2.0/fonts.css");
        expect(deliveredRomandonFace(marked)?.family).toBe("Andika");
    });

    it("leaves out a note under a skipped directory", () => {
        const root = rootWith("romandon-skip-", "The road runs north.\n");
        fs.mkdirSync(path.join(root, "content", "Templates"));
        fs.writeFileSync(path.join(root, "content", "Templates", "Example.md"), MARKED_NOTE);
        const skipping = { ...config(root), skipDirectories: ["Templates"] };
        expect(romandonSelected(skipping)).toBe(false);
        expect(scriptFontFiles(skipping, ["woff2"])).toBeUndefined();
        expect(romandonSelected(config(root))).toBe(true);
    });

    it("reads the notes again for the same configuration once a note changes", () => {
        const root = rootWith("romandon-change-", "The road runs north.\n");
        const changing = config(root);
        const note = path.join(root, "content", "Lore", "Note.md");
        expect(siteFontsParam(changing)).toBeUndefined();
        fs.writeFileSync(note, MARKED_NOTE);
        expect(romandonSelected(changing)).toBe(true);
        expect(siteFontsParam(changing)).toBe("fonts/heroiclands/2.2.0/fonts.css");
        fs.writeFileSync(note, "---\ntype: lore\nshortcode: note\n---\n\nNo name at all.\n");
        expect(romandonSelected(changing)).toBe(false);
        expect(siteFontsParam(changing)).toBeUndefined();
    });
});

describe("the refusal", () => {
    it("refuses nothing for the default face, registered or not", () => {
        expect(romandonFaceFindings(config(withAndika))).toEqual([]);
        expect(romandonFaceFindings(config(withoutText))).toEqual([]);
        expect(romandonFaceFindings(config(without))).toEqual([]);
        expect(checkScriptFonts(config(without))).toEqual([]);
    });

    it("refuses another face the pinned fonts zip does not register", () => {
        const named = config(withAndika, { face: "Gentium Plus", sizes: {} });
        const findings = romandonFaceFindings(named);
        expect(findings).toEqual([
            {
                rule: ROMANDON_FACE_RULE,
                file: path.join(pinnedFontsDir(config(withAndika) as never), "fonts.json"),
                severity: "error",
                message:
                    "`romandon.face` names `Gentium Plus`, which the fonts zip fonts-2.2.0.zip pinned under `fonts` " +
                    "does not register as a text face (it registers `Andika`)",
            },
        ]);
        expect(checkScriptFonts(named)[0]).toEqual(findings[0]);
    });

    it("refuses another face where no fonts zip is pinned", () => {
        const findings = romandonFaceFindings(config(without, { face: "Gentium Plus", sizes: {} }));
        expect(findings).toEqual([
            expect.objectContaining({
                rule: "config.romandon-face-unregistered",
                file: path.join(without, "package.json"),
                message: expect.stringContaining("pins no fonts under `fonts`"),
            }),
        ]);
    });

    it("names no registered face when the package registers none", () => {
        const [finding] = romandonFaceFindings(
            config(withoutText, { face: "Gentium Plus", sizes: {} }),
        );
        expect(finding.message).toContain("(it registers none)");
    });
});

describe("the book", () => {
    it("gives the book the registered family and the stated sizes", () => {
        expect(bookRomandonFace(config(withAndika))).toEqual({
            family: "Andika",
            sizes: ANDIKA_SIZES,
        });
        expect(bookRomandonFace(config(withoutText))).toBeUndefined();
    });

    it("sets the face before the book's serif, at its factor", () => {
        expect(bookRomandonHook({ family: "Andika", size: 0.9 }, "Libertinus Serif")).toBe(
            '#let book-romandon(body) = text(font: ("Andika", "Libertinus Serif"), size: 0.9em, body)',
        );
        expect(bookRomandonHook({ family: "Andika", size: 1 }, "Lora")).toBe(
            '#let book-romandon(body) = text(font: ("Andika", "Lora"), body)',
        );
    });

    it("returns the run as it is without a face", () => {
        expect(bookRomandonHook(undefined, "Libertinus Serif")).toBe(
            "#let book-romandon(body) = body",
        );
        expect(bookTypstPreamble()).toContain("#let book-romandon(body) = body");
    });

    it("takes the factor for the book's serif when a book is set", () => {
        const book = (fonts = {}) =>
            renderBook({
                plan: { entries: [] },
                bodies: new Map(),
                title: "A Book",
                fonts,
                romandon: { family: "Andika", sizes: ANDIKA_SIZES },
            });
        expect(book()).toContain(
            '#let book-romandon(body) = text(font: ("Andika", "Libertinus Serif"), size: 0.9em, body)',
        );
        expect(book({ serif: "Noto Serif" })).toContain(
            '#let book-romandon(body) = text(font: ("Andika", "Noto Serif"), size: 1.05em, body)',
        );
        expect(renderBook({ plan: { entries: [] }, bodies: new Map(), title: "A Book" })).toContain(
            "#let book-romandon(body) = body",
        );
    });
});
