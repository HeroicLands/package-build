/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { ART_DIAGNOSTIC_RULES } from "../engine/rules-art.mjs";
import { createDiagnosticRuleRegistry } from "../engine/diagnostic-rules.mjs";
import { checkCompositionSources } from "../engine/art-composition.mjs";

describe("artwork diagnostic rules", () => {
    it("declares each rule once and registers separate composition failures", () => {
        const registry = createDiagnosticRuleRegistry(ART_DIAGNOSTIC_RULES);
        expect(registry.list()).toHaveLength(5);
        expect(registry.has("art.composition-component-missing")).toBe(true);
        expect(registry.has("art.composition-component-duplicate")).toBe(true);
        expect(registry.has("art.composition-self-reference")).toBe(true);
        expect(registry.has("art.composition-component-nested")).toBe(true);
    });

    it("reports a self-referencing composition with its own rule", () => {
        const address = "demo-none-image-master";
        const sources = new Map([
            [
                address,
                [
                    {
                        file: "master.png",
                        record: {
                            composition: {
                                recipe: "over-v1",
                                width: 100,
                                height: 100,
                                layers: [
                                    {
                                        address,
                                        left: 0,
                                        top: 0,
                                        width: 100,
                                        height: 100,
                                        kernel: "nearest",
                                    },
                                ],
                            },
                        },
                    },
                ],
            ],
        ]);
        const findings = checkCompositionSources(sources as any);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({
            file: "master.png",
            rule: "art.composition-self-reference",
        });
    });
    it("distinguishes duplicate and nested component failures", () => {
        const master = "demo-none-image-master";
        const component = "demo-none-image-component";
        const source = {
            file: "master.png",
            record: { composition: { layers: [{ address: component }] } },
        };
        const leaf = { file: "component.png", record: {} };
        const duplicate = new Map([
            [master, [source]],
            [component, [leaf, leaf]],
        ]);
        expect(checkCompositionSources(duplicate as any)).toContainEqual(
            expect.objectContaining({
                file: "master.png",
                rule: "art.composition-component-duplicate",
            }),
        );
        const nested = new Map([
            [master, [source]],
            [component, [{ file: "nested.png", record: { composition: { layers: [] } } }]],
        ]);
        expect(checkCompositionSources(nested as any)).toContainEqual(
            expect.objectContaining({
                file: "master.png",
                rule: "art.composition-component-nested",
            }),
        );
    });
});
