/* SPDX-License-Identifier: GPL-3.0-or-later */
import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { collectArtMasters, masterAssetRecords } from "../engine/art-masters.mjs";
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
        const bytes = writeSvgProvenance(svg, { address }).bytes;
        expect(checkProvenance([{ file: "example.svg", bytes }])).toContainEqual({
            file: "example.svg",
            severity: "error",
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

    it("rejects a subject expressed as an RDF list", () => {
        const bytes = writeSvgProvenance(svg, { address, subject: "flora" }).text.replace(
            "<hl:subject>flora</hl:subject>",
            "<hl:subject><rdf:Bag><rdf:li>flora</rdf:li></rdf:Bag></hl:subject>",
        );
        expect(checkProvenance([{ file: "example.svg", bytes }])).toContainEqual({
            file: "example.svg",
            severity: "error",
            message: expect.stringContaining("hl:subject"),
        });
    });
});

const root = path.resolve("build/art-subject-test");
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

it("collects subject and optional kind into the published index", () => {
    fs.mkdirSync(root, { recursive: true });
    const source = writeSvgProvenance(svg, { address, subject: "flora", kind: "botanical" });
    fs.writeFileSync(path.join(root, "plant.svg"), source.bytes);
    const collected = collectArtMasters([root], "sample");
    expect(collected.findings).toEqual([]);
    const [record] = masterAssetRecords(collected.masters);
    expect(record.asset).toMatchObject({ subject: "flora", kind: "botanical" });
    expect(JSON.parse(serializeContentIndex([record])).asset).toMatchObject({
        subject: "flora",
        kind: "botanical",
    });
});
