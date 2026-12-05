/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * The package homepage is an authored page at `/<contentPackage>/`. Other
 * authored notes supply content pages.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { defineConfig } from "../index.mjs";
import type { ContentBuildConfigInput } from "../content-config.mjs";
import { publishesContentPages } from "../content-config.mjs";
import * as homepageModule from "../engine/homepage.mjs";
import {
    HOMEPAGE_SHORTCODE,
    HOMEPAGE_TYPE,
    homepageTitle,
    isHomepage,
} from "../engine/homepage.mjs";
import { ENGINE_NOTE_SCHEMAS } from "../engine/note-schemas.mjs";
import { lintNote } from "../engine/frontmatter-lint.mjs";
import { buildSite, collectContentPages } from "../engine/site-build.mjs";
import { builtPages } from "./helpers/built-pages";
import { entryContext } from "../engine/foundry-entries.mjs";
import { indexRecordsFor } from "../engine/content-index.mjs";
import { buildLinkIndex } from "../engine/content-links.mjs";

let root: string;

function write(rel: string, text: string) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return file;
}

function note(rel: string, frontmatter: string, body = "Prose.\n") {
    return write(path.join("assets/content", rel), `---\n${frontmatter.trim()}\n---\n\n${body}`);
}

beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "cb-home-"));
    fs.writeFileSync(
        path.join(root, "package.json"),
        JSON.stringify({ name: "sandbox", version: "1.0.0" }),
    );
    fs.mkdirSync(path.join(root, "assets/manifests"), { recursive: true });

    note(
        "homepage.md",
        `type: ${HOMEPAGE_TYPE}
shortcode: ${HOMEPAGE_SHORTCODE}
name:
    full: The Demo Module`,
        "The module, in the author's own words.\n",
    );
    note(
        "Gear/Dagger.md",
        `type: weapongear
shortcode: dagger
name:
    full: Dagger`,
    );
    note(
        "Rules/Combat.md",
        `type: doc
subType: rules
shortcode: combat
name:
    full: Combat`,
    );
});

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function configFor(
    overrides: Partial<ContentBuildConfigInput> = {},
): ReturnType<typeof defineConfig> {
    return defineConfig({
        rootDir: root,
        contentPackage: "demo",
        foundryPackage: "demo",
        packageKind: "modules",
        compatibility: { minimum: "14.359" },
        stats: {
            lastModifiedBy: "demobuilder0000",
        },
        packs: [{ name: "items", type: "Item" }],
        packageBuild: { manifest: { title: "The Demo Module" } },
        publish: {
            address: { prefix: "kb/" },
        },
        ...overrides,
    } as ContentBuildConfigInput);
}

describe("`type: homepage` is note format, so it lives in the engine", () => {
    it("retains its actual canonical address in the link index", () => {
        const index = buildLinkIndex(path.join(root, "assets/content"), {
            config: configFor(),
            skipDirectories: [],
        });
        const homepage = index.notes.find((candidate: any) => candidate.fm.type === "homepage");
        expect(homepage?.address).toBe("demo-note-homepage-root");
        const withAuthoredId = {
            ...homepage,
            fm: { ...homepage.fm, id: "not-allowed" },
            raw: homepage.raw.replace("type: homepage", "type: homepage\nid: not-allowed"),
        };
        const findings = lintNote(withAuthoredId, { schemas: ENGINE_NOTE_SCHEMAS, index });
        expect(findings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    address: "demo-note-homepage-root",
                    message: expect.stringMatching(/\bid\b/),
                }),
            ]),
        );
        const mismatched = { ...withAuthoredId, fm: { ...withAuthoredId.fm, shortcode: "ROOT" } };
        expect(
            lintNote(mismatched, { schemas: ENGINE_NOTE_SCHEMAS, index }).every(
                (finding: any) => finding.address !== "demo-note-homepage-root",
            ),
        ).toBe(true);
    });
    it("is declared by the engine's own schema registry", () => {
        // Not `sohl/note-schemas.mjs`: the `engine/` ÷ `sohl/` line is
        // note-format knowledge vs. game-system knowledge, and a homepage
        // carries no `system` block and mirrors no item builder. A type
        // declared in the SoHL registry would also be unreachable from
        // `HarnMaster-3-FoundryVTT`, which declares no `itemBuilders` at all.
        expect(ENGINE_NOTE_SCHEMAS).toHaveProperty(HOMEPAGE_TYPE);
    });

    it("lints clean against the engine schemas alone, with no item registry", () => {
        const findings = lintNote(
            {
                fm: { type: HOMEPAGE_TYPE, shortcode: HOMEPAGE_SHORTCODE, title: "Kethira Basic" },
                file: "assets/content/homepage.md",
                raw: `---\ntype: homepage\nshortcode: ${HOMEPAGE_SHORTCODE}\n---\n`,
            },
            { schemas: ENGINE_NOTE_SCHEMAS },
        );
        expect(findings).toEqual([]);
    });

    it("recognises a homepage note by its type", () => {
        expect(isHomepage({ type: HOMEPAGE_TYPE })).toBe(true);
        expect(isHomepage({ type: "doc" })).toBe(false);
        expect(isHomepage(undefined)).toBe(false);
    });

    it("defaults its title to the manifest's, and yields to an authored name", () => {
        const config = configFor();
        expect(homepageTitle({ type: HOMEPAGE_TYPE }, config)).toBe("The Demo Module");
        expect(homepageTitle({ type: HOMEPAGE_TYPE, name: { full: "Kethira" } }, config)).toBe(
            "Kethira",
        );
    });

    it("defaults its title to the site's where the package has no manifest", () => {
        // A documentation package has no Foundry manifest, and its site's
        // title is the name it is known by.
        const config = {
            contentPackage: "heroiclands",
            packageBuild: {},
            site: { title: "Heroic Lands" },
        };
        expect(homepageTitle({ type: HOMEPAGE_TYPE }, config)).toBe("Heroic Lands");
        expect(homepageTitle({ type: HOMEPAGE_TYPE }, { ...config, site: { title: "" } })).toBe(
            "heroiclands",
        );
    });

    it("takes no title from a key the note format refuses", () => {
        // A page's heading is its `name.full`. The manifest answers for a
        // homepage that states no name, so a note writing anything else is
        // titled as though it had written nothing.
        const config = configFor();
        expect(homepageTitle({ type: HOMEPAGE_TYPE, title: "Kethira" }, config)).toBe(
            "The Demo Module",
        );
    });

    it("is collected by its own walk, not as a content page", () => {
        const { pages } = collectContentPages(path.join(root, "assets/content"), {
            packages: new Set(["demo"]),
            contentPackage: "demo",
            skipDirectories: [],
            base: "/demo/",
            mount: "/demo/kb/",
            scheme: { prefix: "kb/" },
        });
        expect(pages.map((p) => p.name)).not.toContain("homepage");
        expect(pages.every((p) => p.kind === "content")).toBe(true);
    });

    it("publishes at the package root", () => {
        const config = configFor();
        // `/demo/` — one level above the `kb/` content mount.
        expect(homepageModule).not.toHaveProperty("homepageDestination");
        expect(homepageModule).not.toHaveProperty("HOMEPAGE_DESTINATION");
        const page = builtPages(buildSite({ config }))["_index.md"];
        expect(page).toMatch(/^title: The Demo Module$/m);
        expect(page).toMatch(/^package: demo$/m);
        // The homepage publishes at the package root, so the page states no address.
        expect(page).not.toMatch(/^url:/m);
        expect(page).not.toMatch(/^slug:/m);
        expect(page).toContain("The module, in the author's own words.");
    });

    it("resolves `[[homepage-root|Text]]` to the package root", () => {
        // The shortcode names the page in links; its address is the package
        // root. Indexed but not rendered — a homepage takes no part in the
        // content pipeline, so this asserts the index holds it.
        note(
            "Rules/Welcome.md",
            `type: doc
subType: rules
shortcode: welcome
name:
    full: Welcome`,
            "Start at [[homepage-root|the module's front page]].\n",
        );
        const config = configFor();
        const result = buildSite({ config });
        expect(result.wikiErrors).toEqual([]);
        const page = builtPages(result)["doc-welcome.md"];
        expect(page).toContain("(/demo/)");
        expect(page).not.toContain("homepage-root/");
        expect(page).toContain("the module's front page");
    });

    it("compiles into no compendium document, so it carries no Foundry address", () => {
        const records = indexRecordsFor({ config: configFor() });
        expect(records.length).toBeGreaterThan(0);

        const homepage = records.find((r: any) => r.type === HOMEPAGE_TYPE);
        // It is indexed — it publishes a page, and a page is citable — but it
        // states no `foundry` block, because there is no document to address.
        expect(homepage).toBeDefined();
        expect(homepage.foundry).toBeNull();
    });
});

describe("the authored tree controls content publication", () => {
    it("publishes content pages when the tree contains other notes", () => {
        const config = defineConfig({
            rootDir: root,
            contentPackage: "demo",
            foundryPackage: "demo",
            packageKind: "modules",
            compatibility: { minimum: "14.359" },
            stats: {
                lastModifiedBy: "demobuilder0000",
            },
            packs: [{ name: "items", type: "Item" }],
        } as ContentBuildConfigInput);
        expect(publishesContentPages(config)).toBe(true);
    });

    it("refuses a declared site mode and names the content tree", () => {
        const base = {
            rootDir: "/repo",
            contentPackage: "demo",
            foundryPackage: "demo",
            packageKind: "modules",
            compatibility: { minimum: "14.359" },
            stats: {
                lastModifiedBy: "demobuilder0000",
            },
            packs: [{ name: "items", type: "Item" }],
        };
        expect(() =>
            defineConfig({
                ...base,
                publish: { site: true },
            } as unknown as ContentBuildConfigInput),
        ).toThrow(/authored content tree/);
        expect(() =>
            defineConfig({
                ...base,
                publish: { site: false },
            } as unknown as ContentBuildConfigInput),
        ).toThrow(/authored content tree/);
        expect(() =>
            defineConfig({
                ...base,
                publish: { site: "everything" },
            } as unknown as ContentBuildConfigInput),
        ).toThrow(/publish\.site/);
    });

    it("records web addresses when the tree contains content pages", () => {
        expect(entryContext(configFor()).web).toBe(true);
    });
});

describe("site output follows the authored tree", () => {
    it("publishes every content page in a tree with sections", () => {
        const config = configFor();
        const result = buildSite({ config });
        const files = Object.keys(builtPages(result));
        expect(files).toContain("_index.md");
        // Published at its address, `/demo/weapongear-dagger/`.
        expect(files).toContain("weapongear-dagger.md");
        expect(result.stats?.homepages).toBe(1);
    });

    it("works in a package that declares no itemBuilders at all", () => {
        // HM3 and every HM3 module: the packaging half of the toolchain only,
        // with a content tree whose single member is the homepage.
        const solo = fs.mkdtempSync(path.join(os.tmpdir(), "cb-hm3-"));
        fs.writeFileSync(
            path.join(solo, "package.json"),
            JSON.stringify({ name: "hm3", version: "1.0.0" }),
        );
        fs.mkdirSync(path.join(solo, "assets/content"), { recursive: true });
        fs.writeFileSync(
            path.join(solo, "assets/content/homepage.md"),
            `---\ntype: ${HOMEPAGE_TYPE}\nshortcode: ${HOMEPAGE_SHORTCODE}\n---\n\nHârnMaster 3 for Foundry VTT.\n`,
        );
        const config = defineConfig({
            rootDir: solo,
            contentPackage: "hm3",
            foundryPackage: "hm3",
            packageKind: "systems",
            compatibility: { minimum: "14.359" },
            stats: {
                lastModifiedBy: "hm3builder000000",
            },
            // HM3 ships committed compendium JSON rather than a compiled tree,
            // so it declares packs and no `itemBuilders` — the shape a type in
            // the SoHL registry would be unreachable from.
            packs: [{ name: "std-skills", type: "Item" }],
            packageBuild: { manifest: { title: "HârnMaster 3" } },
        } as ContentBuildConfigInput);

        expect(publishesContentPages(config)).toBe(false);
        expect(entryContext(config).web).toBe(false);
        const result = buildSite({ config });
        expect(Object.keys(builtPages(result))).toEqual(["_index.md"]);
        expect(result.stats?.homepages).toBe(1);
        expect(builtPages(result)["_index.md"]).toMatch(/^title: HârnMaster 3$/m);
        fs.rmSync(solo, { recursive: true, force: true });
    });
});
