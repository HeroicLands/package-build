/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { collectArtMasters, masterAssetRecords } from "../engine/art-masters.mjs";
import { collectAssetRecords } from "../engine/asset-index.mjs";
import { serializeContentIndex } from "../engine/content-index.mjs";
import {
    ART_SUBJECTS,
    checkProvenance,
    readSvgProvenance,
    writeSvgProvenance,
} from "../engine/art-provenance-core.mjs";

const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const address = "sample-none-image-example";

describe("art subject", () => {
    it.each(ART_SUBJECTS)("round-trips %s without a kind", (subject) => {
        const description = subject === "other" ? "A recurring dream" : undefined;
        const bytes = writeSvgProvenance(svg, { address, subject, description }).bytes;
        expect(readSvgProvenance(bytes).record).toMatchObject({ subject });
        expect(checkProvenance([{ file: "example.svg", bytes }])).toEqual([]);
    });

    it("reports a missing subject at the file", () => {
        const bytes = writeSvgProvenance(svg, { address, subject: "flora" }).text.replace(
            "<hl:subject>flora</hl:subject>",
            "",
        );
        expect(checkProvenance([{ file: "example.svg", bytes }])).toContainEqual({
            file: "example.svg",
            line: expect.any(Number),
            column: expect.any(Number),
            severity: "error",
            rule: "art.subject-invalid",
            message: expect.stringContaining("hl:subject"),
        });
    });

    it("rejects an unknown value and an undescribed other", () => {
        expect(() => writeSvgProvenance(svg, { address, subject: "unknown" })).toThrow(
            "hl:subject",
        );
        expect(() => writeSvgProvenance(svg, { address, subject: "other" })).toThrow(
            "hl:description",
        );
    });

    it("reports a duplicate subject with its rule code", () => {
        const bytes = writeSvgProvenance(svg, { address, subject: "flora" }).text.replace(
            "<hl:subject>flora</hl:subject>",
            "<hl:subject>flora</hl:subject><hl:subject>graphic</hl:subject>",
        );
        expect(checkProvenance([{ file: "example.svg", bytes }])).toContainEqual(
            expect.objectContaining({ file: "example.svg", rule: "art.subject-xmp-duplicate" }),
        );
    });

    it("rejects a subject expressed as an RDF list", () => {
        const bytes = writeSvgProvenance(svg, { address, subject: "flora" }).text.replace(
            "<hl:subject>flora</hl:subject>",
            "<hl:subject><rdf:Bag><rdf:li>flora</rdf:li></rdf:Bag></hl:subject>",
        );
        expect(checkProvenance([{ file: "example.svg", bytes }])).toContainEqual({
            file: "example.svg",
            line: expect.any(Number),
            column: expect.any(Number),
            severity: "error",
            rule: "art.subject-xmp-shape",
            message: expect.stringContaining("hl:subject"),
        });
    });
});

const root = path.resolve("build/art-subject-test");
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

it("preserves a subject rule through master collection", () => {
    fs.mkdirSync(root, { recursive: true });
    const file = path.join(root, "duplicate.svg");
    const bytes = writeSvgProvenance(svg, { address, subject: "flora" }).text.replace(
        "<hl:subject>flora</hl:subject>",
        "<hl:subject>flora</hl:subject><hl:subject>graphic</hl:subject>",
    );
    fs.writeFileSync(file, bytes);
    expect(collectArtMasters([root], "sample").findings).toContainEqual(
        expect.objectContaining({ file, rule: "art.subject-xmp-duplicate" }),
    );
});

it("collects subject and optional kind into the published index", () => {
    fs.mkdirSync(root, { recursive: true });
    const source = writeSvgProvenance(svg, {
        address,
        subject: "flora",
        kind: "botanical",
        description: "private source note",
    });
    fs.writeFileSync(path.join(root, "plant.svg"), source.bytes);
    const collected = collectArtMasters([root], "sample");
    expect(collected.findings).toEqual([]);
    const [record] = masterAssetRecords(collected.masters);
    expect(record.asset).toMatchObject({ subject: "flora", kind: "botanical" });
    expect(JSON.stringify(record)).not.toContain("private source note");
    expect(JSON.parse(serializeContentIndex([record])).asset).toMatchObject({
        subject: "flora",
        kind: "botanical",
    });
});

it("requires a subject on image sidecars and carries its value into the index", () => {
    const images = path.join(root, "images");
    fs.mkdirSync(images, { recursive: true });
    fs.writeFileSync(path.join(images, "plant.svg"), svg);
    const provenance = path.join(images, "plant.svg.yaml");
    fs.writeFileSync(provenance, "attribution: Artist\nlicense: CC0-1.0\nai: false\n");
    const problems = [];
    collectAssetRecords(root, { contentPackage: "sample", problems });
    expect(problems.some((finding) => finding.message.includes("subject"))).toBe(true);
    fs.writeFileSync(
        provenance,
        "attribution: Artist\nlicense: CC0-1.0\nai: false\nsubject: flora\n",
    );
    const result = collectAssetRecords(root, { contentPackage: "sample" });
    expect(result[0].asset.subject).toBe("flora");
});

it("requires a description for the other subject in sidecar provenance", () => {
    const icons = path.join(root, "icons");
    fs.mkdirSync(icons, { recursive: true });
    fs.writeFileSync(path.join(icons, "mark.svg"), svg);
    const provenance = path.join(icons, "provenance.yaml");
    fs.writeFileSync(
        provenance,
        "attribution: Artist\nlicense: CC0-1.0\nai: false\nsubject: other\n",
    );
    expect(() => collectAssetRecords(root, { contentPackage: "sample" })).toThrow(/description/);
    fs.appendFileSync(provenance, "description: An abstract vision\n");
    expect(collectAssetRecords(root, { contentPackage: "sample" })[0].asset.subject).toBe("other");
});

it("rejects a list or unknown subject in YAML provenance", () => {
    const icons = path.join(root, "icons");
    fs.mkdirSync(icons, { recursive: true });
    fs.writeFileSync(path.join(icons, "mark.svg"), svg);
    const provenance = path.join(icons, "provenance.yaml");
    for (const value of ["[flora, graphic]", "unlisted"]) {
        fs.writeFileSync(
            provenance,
            `attribution: Artist\nlicense: CC0-1.0\nai: false\nsubject: ${value}\n`,
        );
        const problems: Array<{ file: string; line?: number; message: string }> = [];
        collectAssetRecords(root, { contentPackage: "sample", problems });
        expect(
            problems.some(
                (finding) =>
                    finding.file === provenance &&
                    finding.line === 4 &&
                    finding.message.includes("subject"),
            ),
        ).toBe(true);
    }
});

it("does not require subjects for audio", () => {
    const audio = path.join(root, "audio");
    fs.mkdirSync(audio, { recursive: true });
    fs.writeFileSync(path.join(audio, "bell.ogg"), "fixture");
    fs.writeFileSync(
        path.join(audio, "provenance.yaml"),
        "attribution: Artist\nlicense: CC0-1.0\nai: false\n",
    );
    expect(collectAssetRecords(root, { contentPackage: "sample" })[0].asset.subject).toBeNull();
});

it("rejects creating or deleting the subject but preserves it during partial edits", () => {
    expect(() => writeSvgProvenance(svg, { address })).toThrow("hl:subject");
    const master = writeSvgProvenance(svg, { address, subject: "flora" });
    expect(() => writeSvgProvenance(master.bytes, { subject: null })).toThrow("hl:subject");
    const edited = writeSvgProvenance(master.bytes, { title: "Flowers" });
    expect(readSvgProvenance(edited.bytes).record.subject).toBe("flora");
    const derivative = writeSvgProvenance(svg, { address, derived: "true" });
    expect(readSvgProvenance(derivative.bytes).record.derived).toBe("true");
});

it("reports a shared missing subject once at the provenance record", () => {
    const icons = path.join(root, "icons");
    fs.mkdirSync(icons, { recursive: true });
    fs.writeFileSync(path.join(icons, "one.svg"), svg);
    fs.writeFileSync(path.join(icons, "two.svg"), svg);
    const provenance = path.join(icons, "provenance.yaml");
    fs.writeFileSync(provenance, "attribution: Artist\nlicense: CC0-1.0\nai: false\n");
    const problems: Array<{ file: string; message: string }> = [];
    collectAssetRecords(root, { contentPackage: "sample", problems });
    const subject = problems.filter((finding) => finding.message.includes("subject"));
    expect(subject).toHaveLength(1);
    expect(subject[0].file).toBe(provenance);
});

it("locates a mismatched derivative subject in that derivative", () => {
    const master = writeSvgProvenance(svg, { address, subject: "flora" }).text;
    const derivative = writeSvgProvenance(svg, {
        address,
        derived: "true",
        subject: "graphic",
    }).text.replace("<hl:subject>", "\n\n<hl:subject>");
    const other = writeSvgProvenance(svg, {
        address: "sample-none-image-other",
        subject: "flora",
    }).text;
    const findings = checkProvenance([
        { file: "master.svg", bytes: master },
        { file: "derivative.svg", bytes: derivative },
        { file: "other.svg", bytes: other },
    ]);
    const finding = findings.find(
        (item) => item.file === "derivative.svg" && item.message.includes("hl:subject"),
    );
    expect(finding).toMatchObject({
        line: derivative.slice(0, derivative.indexOf("<hl:subject>")).split("\n").length,
    });
});
