/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { checkHomepageAddressFields, checkHomepageCount } from "../engine/homepage.mjs";
import { HOMEPAGE_NAME_RULES } from "../engine/rules-homepage-name.mjs";

describe("homepage diagnostic rules", () => {
    it("reports a missing homepage against the tree, without an invented address", () => {
        const [finding] = checkHomepageCount([], {
            contentBase: "content",
            contentPackage: "demo",
        });
        expect(finding).toMatchObject({
            rule: "homepage.required",
            severity: "error",
            file: "content",
        });
        expect(finding.address).toBeUndefined();
    });

    it("identifies each duplicate by its own authored address", () => {
        const findings = checkHomepageCount(
            [
                {
                    kind: "homepage",
                    file: "first.md",
                    fm: { type: "homepage", shortcode: "front" },
                },
                {
                    kind: "homepage",
                    file: "second.md",
                    fm: { type: "homepage", shortcode: "welcome" },
                },
                { kind: "homepage", file: "bad.md", fm: { type: "homepage", shortcode: "Bad" } },
            ],
            { contentBase: "content", contentPackage: "demo" },
        );
        expect(findings.map(({ rule }) => rule)).toEqual(Array(3).fill("homepage.duplicate"));
        expect(findings.map(({ address }) => address)).toEqual([
            "demo-note-homepage-front",
            "demo-note-homepage-welcome",
            undefined,
        ]);
    });

    it("does not trust a mismatched indexed address or fabricate a replacement", () => {
        const [finding] = checkHomepageCount(
            [
                {
                    file: "a",
                    address: "demo-note-homepage-other",
                    fm: { type: "homepage", shortcode: "front" },
                },
                {
                    file: "b",
                    address: "demo-note-homepage-second",
                    fm: { type: "homepage", shortcode: "second" },
                },
            ],
            { contentBase: "content", contentPackage: "demo" },
        );
        expect(finding.address).toBeUndefined();
    });

    it("does not infer a package or shortcode from a path", () => {
        const [finding] = checkHomepageCount([{ file: "a" }, { file: "b" }], {
            contentBase: "content",
        });
        expect(finding.address).toBeUndefined();
    });

    it("assigns independent rules to each homepage field condition", () => {
        const missing = checkHomepageAddressFields({ type: "homepage", id: "id", landing: {} });
        expect(missing.map(({ rule }) => rule)).toEqual([
            "homepage.shortcode-required",
            "homepage.id-forbidden",
            "homepage.landing-forbidden",
        ]);
        const codes = HOMEPAGE_NAME_RULES.map(({ code }) => code);
        expect(new Set(codes).size).toBe(codes.length);
        expect(codes).toEqual(
            expect.arrayContaining([
                "homepage.required",
                "homepage.duplicate",
                ...missing.map(({ rule }) => rule),
            ]),
        );
    });
});
