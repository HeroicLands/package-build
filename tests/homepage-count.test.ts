/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Exactly one `type: homepage` note per package.
 *
 * Every package has an authored page at `/<package>/`, and it is the
 * floor rather than an extra, but nothing required a package to have one — so
 * the failure mode of the whole arrangement was a package that builds green and
 * serves nothing at its own address. Two is the same defect wearing a page:
 * every homepage is written to the same `_index.md`, so the one the walk
 * reaches last silently wins and the package's front page is decided by
 * filename order.
 *
 * The rule is asserted at both call sites, because neither command reaches all
 * six packages: `HarnMaster-3-FoundryVTT` runs `package-build site` and no
 * `package-build lint`, and `sohl-thalorna` runs `package-build lint` and its
 * own site builder.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { defineConfig } from "../index.mjs";
import type { ContentBuildConfigInput } from "../content-config.mjs";
import { checkHomepageCount, HOMEPAGE_TYPE } from "../engine/homepage.mjs";
import { lintContentTree } from "../engine/content-lint.mjs";
import { buildSite, gatesFailed } from "../engine/site-build.mjs";
import { builtPages } from "./helpers/built-pages";
import { formatDiagnostic } from "../engine/diagnostics.mjs";
import { collectContentIndex } from "../engine/content-index.mjs";

/** A throwaway tree, described as `{ relPath: contents }`. */
function tree(files: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cb-home-count-"));
    for (const [rel, body] of Object.entries(files)) {
        const abs = path.join(root, ...rel.split("/"));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, body, "utf8");
    }
    return root;
}

/** A keyed content note, so a tree is populated without being a homepage. */
function note(shortcode = "dagger"): string {
    return [
        "---",
        "type: weapongear",
        `shortcode: ${shortcode}`,
        "name:",
        `    full: ${shortcode}`,
        "---",
        "",
        "Prose.",
        "",
    ].join("\n");
}

/**
 * A homepage note. The `type:` key is deliberately not on the first line, so a
 * finding that reports a real position is distinguishable from one that
 * defaults to `1:1`.
 */
function homepage(title = "The Demo Module", shortcode = "root"): string {
    return [
        "---",
        `title: ${title}`,
        `type: ${HOMEPAGE_TYPE}`,
        `shortcode: ${shortcode}`,
        "---",
        "",
        "The module, in the author's own words.",
        "",
    ].join("\n");
}

describe("checkHomepageCount — the rule itself", () => {
    it("passes exactly one", () => {
        expect(
            checkHomepageCount([{ file: "assets/content/homepage.md" }], {
                contentBase: "assets/content",
                contentPackage: "sohl",
            }),
        ).toEqual([]);
    });

    it("errors on none, located at the tree that omits it", () => {
        const findings = checkHomepageCount([], {
            contentBase: "assets/content",
            contentPackage: "sohl",
        });
        expect(findings).toHaveLength(1);
        const [f] = findings;
        // There is no file to name, so the locator is the directory the note is
        // missing from — a real path, and the one the author has to add it to.
        // No line and no column are invented for it.
        expect(f.file).toBe("assets/content");
        expect(f.line).toBeUndefined();
        expect(f.column).toBeUndefined();
        expect(f.severity).toBe("error");
        expect(f.rule).toBe("homepage.required");
        expect(f.address).toBeUndefined();
        expect(f.message).toContain("`type: homepage`");
        expect(f.message).toContain('package "sohl"');
        expect(f.message).toContain("/sohl/");
    });

    it("drops the package from the message rather than guessing it", () => {
        const [f] = checkHomepageCount([], { contentBase: "assets/content" });
        expect(f.message).not.toContain('package ""');
        expect(f.message).not.toContain("//");
        expect(f.message).toContain("`type: homepage`");
    });

    it("errors once per note on two, each naming the others", () => {
        const root = tree({
            "homepage.md": homepage(),
            "Landing.md": homepage("Second"),
        });
        const first = path.join(root, "homepage.md");
        const second = path.join(root, "Landing.md");

        const findings = checkHomepageCount([{ file: first }, { file: second }], {
            contentBase: root,
            contentPackage: "sohl",
        });
        expect(findings).toHaveLength(2);
        expect(findings.every((f) => f.severity === "error")).toBe(true);
        expect(findings.map((f) => f.file)).toEqual([first, second]);
        // Located at the `homepage` value itself — line 3 of the file, since
        // line 1 is the opening fence and line 2 is `title:`; column 7, past
        // `type: `. The value rather than the key, because the value is what
        // one of the two notes has to stop saying.
        expect(findings[0].line).toBe(3);
        expect(findings[0].column).toBe(7);
        // Each finding names the other path, so two findings name both files.
        expect(findings[0].message).toContain("Landing.md");
        expect(findings[1].message).toContain("homepage.md");
    });

    // A cardinality rule, stated as one: two homepages are two front pages
    // whatever their shortcodes, and the finding says so rather than
    // describing the file the second would overwrite.
    it("states the rule as a count, not as a collision", () => {
        const root = tree({
            "homepage.md": homepage(),
            "Landing.md": homepage("Second", "front"),
        });
        const findings = checkHomepageCount(
            [{ file: path.join(root, "homepage.md") }, { file: path.join(root, "Landing.md") }],
            { contentBase: root, contentPackage: "sohl" },
        );
        expect(findings).toHaveLength(2);
        expect(findings[0].message).not.toContain("_index.md");
        expect(findings[0].message).not.toContain("overwrite");
        expect(findings[0].message).toContain("one front page");
    });

    it("emits in the parseable form, path first", () => {
        const [f] = checkHomepageCount([], {
            contentBase: "assets/content",
            contentPackage: "sohl",
        });
        expect(formatDiagnostic(f)).toMatch(/^assets\/content: error: holds no /);
    });
});

describe("`package-build lint` enforces it", () => {
    const lint = (files: Record<string, string>) =>
        lintContentTree(tree(files), {
            skipDirectories: [],
            contentPackage: "sohl",
        });

    it("passes a tree with exactly one", () => {
        const r = lint({ "homepage.md": homepage(), "Gear.md": note() });
        expect(r.findings).toEqual([]);
    });

    it("fails a populated tree that declares none", () => {
        const r = lint({ "Gear.md": note() });
        expect(r.findings.find((f) => f.rule === "homepage.required")).toBeDefined();
        expect(r.findings).toHaveLength(1);
        expect(r.findings[0].severity).toBe("error");
        expect(r.findings[0].message).toContain("`type: homepage`");
    });

    it("fails a tree that declares two, naming both", () => {
        const r = lint({
            "homepage.md": homepage(),
            "Landing.md": homepage("Second"),
            "Gear.md": note(),
        });
        const home = r.findings.filter((f) => f.message.includes("`type: homepage`"));
        expect(home).toHaveLength(2);
        expect(home.map((f) => path.basename(f.file)).sort()).toEqual([
            "Landing.md",
            "homepage.md",
        ]);
    });

    it("retains each duplicate homepage address through the content lint", () => {
        const result = lint({
            "homepage.md": homepage(),
            "Landing.md": homepage("Second", "front"),
        });
        const findings = result.findings.filter((f) => f.rule === "homepage.duplicate");
        expect(findings.map((f) => f.address).sort()).toEqual([
            "sohl-note-homepage-front",
            "sohl-note-homepage-root",
        ]);
    });

    it.each([undefined, "other"])(
        "uses indexed homepage addresses when the package option is %s",
        (contentPackage) => {
            const root = tree({
                "homepage.md": homepage(),
                "Landing.md": homepage("Second", "front"),
            });
            const records = collectContentIndex(root, {
                contentPackage: "sohl",
                skipDirectories: [],
            });
            const result = lintContentTree(root, { records, contentPackage });
            const findings = result.findings.filter((f) => f.rule === "homepage.duplicate");
            expect(findings.map((f) => f.address).sort()).toEqual([
                "sohl-note-homepage-front",
                "sohl-note-homepage-root",
            ]);
        },
    );

    it("does not pile a missing homepage onto an absent tree", () => {
        // An empty walk already reports "check that the content tree is
        // present"; adding "and it has no homepage" to that is noise about a
        // tree nobody has yet established exists.
        const r = lint({});
        expect(r.findings).toHaveLength(1);
        expect(r.findings[0].message).toContain("holds no content notes");
    });

    it("is not conditional on a shortcode, so a homepage-only tree passes", () => {
        // The one note in the tree is keyless by design.
        const r = lint({ "homepage.md": homepage() });
        expect(r.findings).toEqual([]);
    });
});

describe("the site build enforces the homepage count", () => {
    function sandbox(files: Record<string, string>): string {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "cb-home-site-"));
        fs.writeFileSync(
            path.join(root, "package.json"),
            JSON.stringify({ name: "sandbox", version: "1.0.0" }),
        );
        fs.mkdirSync(path.join(root, "assets/manifests"), { recursive: true });
        for (const [rel, body] of Object.entries(files)) {
            const abs = path.join(root, "assets/content", ...rel.split("/"));
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, body, "utf8");
        }
        return root;
    }

    function configFor(root: string) {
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
            publish: { address: { prefix: "kb/" } },
        } as ContentBuildConfigInput);
    }

    {
        it("fails a tree with no homepage", () => {
            const root = sandbox({ "Gear/Dagger.md": note() });
            const result = buildSite({ config: configFor(root) });
            expect(gatesFailed(result.gates)).toBe(true);
            expect(result.gates.homepages).toHaveLength(1);
            expect(result.stats).toBeNull();
        });

        it("fails a tree with two homepages", () => {
            const root = sandbox({
                "homepage.md": homepage(),
                "Landing.md": homepage("Second"),
                "Gear/Dagger.md": note(),
            });
            const result = buildSite({ config: configFor(root) });
            expect(gatesFailed(result.gates)).toBe(true);
            expect(result.gates.homepages).toHaveLength(2);
        });
    }

    it("still builds a tree with exactly one", () => {
        const root = sandbox({
            "homepage.md": homepage(),
            "Gear/Dagger.md": note(),
        });
        const result = buildSite({ config: configFor(root) });
        expect(result.gates.homepages).toEqual([]);
        expect(gatesFailed(result.gates)).toBe(false);
        // Published at the package root.
        expect(builtPages(result)).toHaveProperty(["_index.md"]);
    });

    it("fails a homepage that declares no shortcode, before rendering anything", () => {
        // The address rule applies even when a homepage is the only note.
        const root = sandbox({
            "homepage.md": ["---", `type: ${HOMEPAGE_TYPE}`, "---", "", "Prose.", ""].join("\n"),
            "Gear/Dagger.md": note(),
        });
        const result = buildSite({ config: configFor(root) });
        expect(gatesFailed(result.gates)).toBe(true);
        expect(result.gates.homepages).toHaveLength(1);
        expect(result.gates.homepages[0].message).toContain("shortcode");
        expect(result.stats).toBeNull();
        expect(result.site).toBeUndefined();
    });

    it("fails before rendering anything", () => {
        const root = sandbox({ "Gear/Dagger.md": note() });

        const result = buildSite({ config: configFor(root) });
        expect(gatesFailed(result.gates)).toBe(true);
        expect(result.site).toBeUndefined();
    });
});
