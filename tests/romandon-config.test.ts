/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";

import { defineConfig } from "../content-config.mjs";

function minimal(overrides: Record<string, unknown> = {}) {
    return {
        rootDir: "/repo",
        contentPackage: "acme",
        foundryPackage: "acme",
        packageKind: "systems",
        compatibility: { minimum: "14.359" },
        stats: { lastModifiedBy: "acmebuilder0000" },
        packs: [{ name: "items", type: "Item" }],
        ...overrides,
    };
}

const ANDIKA_SIZES = { Lora: 1, "Libertinus Serif": 0.9, "Noto Serif": 1.05 };

describe("romandon", () => {
    it("defaults to Andika with its measured sizes", () => {
        expect(defineConfig(minimal()).romandon).toEqual({ face: "Andika", sizes: ANDIKA_SIZES });
        expect(defineConfig(minimal({ romandon: {} })).romandon).toEqual({
            face: "Andika",
            sizes: ANDIKA_SIZES,
        });
    });

    it("keeps Andika's sizes when the face named is Andika", () => {
        expect(defineConfig(minimal({ romandon: { face: " Andika " } })).romandon).toEqual({
            face: "Andika",
            sizes: ANDIKA_SIZES,
        });
    });

    it("gives another face no sizes unless the package states them", () => {
        expect(defineConfig(minimal({ romandon: { face: "Gentium Plus" } })).romandon).toEqual({
            face: "Gentium Plus",
            sizes: {},
        });
        expect(
            defineConfig(
                minimal({
                    romandon: {
                        face: "Gentium Plus",
                        sizes: { Lora: 1.05, " Libertinus Serif ": 0.95 },
                    },
                }),
            ).romandon,
        ).toEqual({ face: "Gentium Plus", sizes: { Lora: 1.05, "Libertinus Serif": 0.95 } });
    });

    it("replaces the default table when the package states sizes for Andika", () => {
        expect(defineConfig(minimal({ romandon: { sizes: { Lora: 1.1 } } })).romandon).toEqual({
            face: "Andika",
            sizes: { Lora: 1.1 },
        });
    });

    it.each([0.5, 2, 1])("accepts the factor %j", (factor) => {
        expect(
            defineConfig(minimal({ romandon: { sizes: { Lora: factor } } })).romandon.sizes.Lora,
        ).toBe(factor);
    });

    it("is frozen", () => {
        const { romandon } = defineConfig(minimal({ romandon: { sizes: { Lora: 1 } } }));
        expect(Object.isFrozen(romandon)).toBe(true);
        expect(Object.isFrozen(romandon.sizes)).toBe(true);
    });

    it.each([
        ["a string", "Andika", /`romandon` must be a mapping/, "config.mapping"],
        ["a list", ["Andika"], /`romandon` must be a mapping/, "config.mapping"],
        [
            "an unknown key",
            { weight: 700 },
            /`romandon\.weight` is not a recognized option/,
            "config.unknown-key",
        ],
        [
            "a blank face",
            { face: "  " },
            /`romandon\.face` must be a non-empty string/,
            "config.nonempty-string",
        ],
        [
            "an empty face",
            { face: "" },
            /`romandon\.face` must be a non-empty string/,
            "config.nonempty-string",
        ],
        [
            "a face that is not a string",
            { face: 7 },
            /`romandon\.face` must be a non-empty string/,
            "config.nonempty-string",
        ],
        [
            "sizes as a list",
            { sizes: [1] },
            /`romandon\.sizes` must be a mapping/,
            "config.mapping",
        ],
        [
            "a blank family",
            { sizes: { " ": 1 } },
            /names a body font family that is blank/,
            "config.romandon-family-blank",
        ],
        [
            "a factor as text",
            { sizes: { Lora: "1" } },
            /`romandon\.sizes\.Lora` must be a number/,
            "config.romandon-size-number",
        ],
        [
            "a factor that is not finite",
            { sizes: { Lora: Infinity } },
            /must be a number/,
            "config.romandon-size-number",
        ],
        [
            "a factor below 0.5",
            { sizes: { Lora: 0.49 } },
            /`romandon\.sizes\.Lora` must be from 0\.5 to 2/,
            "config.romandon-size-range",
        ],
        [
            "a factor above 2",
            { sizes: { Lora: 2.01 } },
            /`romandon\.sizes\.Lora` must be from 0\.5 to 2/,
            "config.romandon-size-range",
        ],
    ])("refuses %s at load with its rule", (_label, value, message, rule) => {
        const load = () => defineConfig(minimal({ romandon: value }));
        expect(load).toThrow(message);
        expect(load).toThrow(expect.objectContaining({ rule }));
    });
});
