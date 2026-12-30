/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import {
    createDiagnosticRuleRegistry,
    createExceptionTracker,
} from "../engine/diagnostic-rules.mjs";
import { ART_DIAGNOSTIC_RULES } from "../engine/rules-art.mjs";
import { ART_PROVENANCE_DIAGNOSTIC_RULES } from "../engine/rules-art-provenance.mjs";
import { ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES } from "../engine/rules-art-provenance-more.mjs";
import { ART_WRITER_DIAGNOSTIC_RULES } from "../engine/rules-art-writer.mjs";
import { ART_COMPOSITION_VALIDATION_RULES } from "../engine/rules-art-composition-validation.mjs";
import {
    planRenames,
    readChunks,
    readXmpRecord,
    validateArtSubject,
} from "../engine/art-provenance-core.mjs";

it("declares unique artwork and provenance rules", () => {
    const registry = createDiagnosticRuleRegistry([
        ...ART_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES,
        ...ART_WRITER_DIAGNOSTIC_RULES,
        ...ART_COMPOSITION_VALIDATION_RULES,
    ]);
    expect(registry.has("art.subject-invalid")).toBe(true);
    expect(registry.has("art.subject-other-description")).toBe(true);
    expect(registry.list()).toHaveLength(
        ART_DIAGNOSTIC_RULES.length +
            ART_PROVENANCE_DIAGNOSTIC_RULES.length +
            ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES.length +
            ART_WRITER_DIAGNOSTIC_RULES.length +
            ART_COMPOSITION_VALIDATION_RULES.length,
    );
});

it("identifies distinct invalid subject and missing description failures", () => {
    try {
        validateArtSubject({ subject: "unknown" });
        throw new Error("expected a subject error");
    } catch (error) {
        expect(error).toMatchObject({ rule: "art.subject-invalid" });
    }
    try {
        validateArtSubject({ subject: "other" });
        throw new Error("expected a description error");
    } catch (error) {
        expect(error).toMatchObject({ rule: "art.subject-other-description" });
    }
});

it("registers each rule emitted by provenance source", () => {
    const source = ["../engine/art-provenance-core.mjs", "../engine/art-composition.mjs"]
        .map((file) => fs.readFileSync(new URL(file, import.meta.url), "utf8"))
        .join("\n");
    const emitted = new Set([...source.matchAll(/"(art\.[a-z0-9-]+)"/g)].map((match) => match[1]));
    const registry = createDiagnosticRuleRegistry([
        ...ART_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_DIAGNOSTIC_RULES,
        ...ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES,
        ...ART_WRITER_DIAGNOSTIC_RULES,
        ...ART_COMPOSITION_VALIDATION_RULES,
    ]);
    expect(emitted.size).toBeGreaterThan(0);
    expect([...emitted].filter((code) => !registry.has(code))).toEqual([]);
});

it("keeps precise rules on binary and metadata parser failures", () => {
    try {
        readChunks(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        throw new Error("expected an incomplete PNG error");
    } catch (error) {
        expect(error).toMatchObject({ rule: "art.png-iend-missing" });
    }
    try {
        readXmpRecord("a <b composition>");
        throw new Error("expected a malformed composition error");
    } catch (error) {
        expect(error).toMatchObject({ rule: "art.composition-xmp-malformed" });
    }
});

it("keeps JSON syntax distinct from invalid recipe values and exceptions", () => {
    const packet = (text: string) =>
        `<rdf:Description xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:hl="https://heroiclands.org/ns/1.0/"><hl:composition>${text}</hl:composition></rdf:Description>`;
    const getRule = (text: string) => {
        try {
            readXmpRecord(packet(text));
            throw new Error("expected invalid composition");
        } catch (error) {
            return (error as any).rule;
        }
    };
    const syntax = getRule('{"layers":');
    const layerCount = getRule('{"layers":[]}');
    expect(syntax).toBe("art.composition-recipe-json");
    expect(layerCount).toBe("art.composition-layer-count");
    const rules = createDiagnosticRuleRegistry([
        ...ART_PROVENANCE_EXTRA_DIAGNOSTIC_RULES,
        ...ART_WRITER_DIAGNOSTIC_RULES,
        ...ART_COMPOSITION_VALIDATION_RULES,
    ]);
    const tracker = createExceptionTracker({
        rules,
        contentPackage: "sample",
        entries: [{ rule: syntax, address: "place-town", reason: "Documented exception" }],
    });
    const address = "sample-note-place-town";
    tracker.registerNotes([address]);
    expect(tracker.suppress({ rule: syntax, address })).toBe(true);
    expect(tracker.suppress({ rule: layerCount, address })).toBe(false);
});

it("identifies duplicated AI and source-type declarations separately", () => {
    const packet = (content: string) =>
        `<rdf:Description xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:hl="https://heroiclands.org/ns/1.0/" xmlns:iptc="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">${content}</rdf:Description>`;
    const getRule = (content: string) => {
        try {
            readXmpRecord(packet(content));
            throw new Error("expected duplicated property");
        } catch (error) {
            return (error as any).rule;
        }
    };
    expect(getRule("<hl:ai>True</hl:ai><hl:ai>False</hl:ai>")).toBe("art.ai-xmp-duplicate");
    expect(
        getRule(
            "<hl:ai>True</hl:ai><iptc:DigitalSourceType>urn:one</iptc:DigitalSourceType><iptc:DigitalSourceType>urn:two</iptc:DigitalSourceType>",
        ),
    ).toBe("art.source-type-xmp-duplicate");
});

it("preserves refusal rules in the rename plan", () => {
    const plan = planRenames([
        { path: "invalid.png", address: "invalid", width: 896, height: 1152 },
        { path: "wrongsize.png", address: "sample-none-image-example", width: 1, height: 1 },
    ]);
    expect(plan.refused).toEqual([
        expect.objectContaining({ path: "invalid.png", rule: "art.address-malformed" }),
        expect.objectContaining({ path: "wrongsize.png", rule: "art.master-role-unselected" }),
    ]);
});

it("keeps RDF property scopes and failure kinds distinct", () => {
    const namespaces =
        'xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:hl="https://heroiclands.org/ns/1.0/" xmlns:iptc="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"';
    const errorRule = (xml: string) => {
        try {
            readXmpRecord(xml);
            throw new Error("expected invalid RDF");
        } catch (error) {
            return (error as any).rule;
        }
    };
    expect(errorRule(`<root ${namespaces} hl:ai="true"/>`)).toBe("art.ai-xmp-parent");
    expect(errorRule(`<rdf:Description ${namespaces}><hl:ai><b/></hl:ai></rdf:Description>`)).toBe(
        "art.ai-xmp-shape",
    );
    expect(
        errorRule(`<rdf:Description ${namespaces}><hl:subject><b/></hl:subject></rdf:Description>`),
    ).toBe("art.subject-xmp-shape");
    expect(
        errorRule(
            `<rdf:Description ${namespaces}><hl:ai>true</hl:ai><iptc:DigitalSourceType rdf:resource="urn:test">text</iptc:DigitalSourceType></rdf:Description>`,
        ),
    ).toBe("art.source-type-xmp-conflict");
});

it("keeps invalid field identities distinct", async () => {
    const { provenancePacket } = await import("../engine/art-provenance-core.mjs");
    const failure = (fields: object) => {
        try {
            provenancePacket({
                address: "sample-none-image-example",
                subject: "person-figure",
                ...fields,
            });
            throw new Error("expected an invalid field");
        } catch (error) {
            return (error as any).rule;
        }
    };
    expect(failure({ title: "" })).toBe("art.title-value-invalid");
    expect(failure({ rights: "" })).toBe("art.rights-value-invalid");
    expect(failure({ generator: ["{}"] })).toBe("art.generator-invalid");
});
