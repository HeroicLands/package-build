/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    IMAGE_PROFILES,
    IMAGE_PROFILE_NAMES,
    imageProfile,
    isAiMaster,
    profileAdmits,
    selectForProfile,
    selectMastersForProfile,
} from "../engine/image-profiles.mjs";
import { exclusionReason, selectStagedAssets, shipsAsset } from "../engine/asset-shipping.mjs";
import { collectArtMasters } from "../engine/art-masters.mjs";
import { provenanceAi } from "../engine/art-provenance-core.mjs";
import { writeSvgProvenance } from "../engine/art-provenance.mjs";
import {
    isMasterPath,
    masterChecksum,
    masterReference,
    parseMasterReference,
    resolveMasterReference,
} from "../engine/art-master-identity.mjs";

const root = path.resolve("build/image-profiles-test");
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("the three profiles", () => {
    it("states each profile's AI rule, resolution and output", () => {
        expect(IMAGE_PROFILE_NAMES).toEqual(["foundry", "website", "book"]);
        expect(IMAGE_PROFILES.foundry).toEqual({
            name: "foundry",
            allowAi: false,
            resolution: "screen",
            output: "system-zip",
        });
        expect(IMAGE_PROFILES.website).toEqual({
            name: "website",
            allowAi: true,
            resolution: "screen",
            output: "website-zip",
        });
        expect(IMAGE_PROFILES.book).toEqual({
            name: "book",
            allowAi: true,
            resolution: "book",
            output: "discarded",
        });
    });

    it("refuses an unknown profile name and freezes the definitions", () => {
        expect(() => imageProfile("print")).toThrow(/foundry, website, book/);
        expect(Object.isFrozen(IMAGE_PROFILES.foundry)).toBe(true);
        expect(Object.isFrozen(IMAGE_PROFILES)).toBe(true);
    });
});

describe("unknown AI status counts as non-AI", () => {
    it("is AI only when stated true", () => {
        expect(isAiMaster(true)).toBe(true);
        for (const value of [false, null, undefined]) expect(isAiMaster(value)).toBe(false);
    });

    it.each([
        ["foundry", true, false],
        ["foundry", false, true],
        ["foundry", null, true],
        ["foundry", undefined, true],
        ["website", true, true],
        ["website", null, true],
        ["book", true, true],
        ["book", false, true],
        ["book", null, true],
    ])("%s admits ai=%s: %s", (name, ai, admitted) => {
        expect(profileAdmits(imageProfile(name), ai)).toBe(admitted);
    });

    it("selects the entries a profile admits, in order", () => {
        const entries = [
            { id: "a", ai: true },
            { id: "b", ai: false },
            { id: "c", ai: null },
        ];
        const ids = (name: string) =>
            selectForProfile(entries, name, (entry) => entry.ai).map((entry) => entry.id);
        expect(ids("foundry")).toEqual(["b", "c"]);
        expect(ids("website")).toEqual(["a", "b", "c"]);
        expect(ids("book")).toEqual(["a", "b", "c"]);
    });

    it("reads a master's status from its embedded record, or its index binding when bound", () => {
        const masters = new Map<string, any>([
            ["ai", { record: { ai: true } }],
            ["human", { record: { ai: false } }],
            ["unknown", { record: {} }],
            ["bound", { record: { ai: false }, indexed: { ai: true } }],
        ]);
        expect([...selectMastersForProfile(masters, "foundry").keys()]).toEqual([
            "human",
            "unknown",
        ]);
        expect([...selectMastersForProfile(masters, "website").keys()]).toHaveLength(4);
    });

    it("reads a record that states no status as non-AI", () => {
        expect(provenanceAi({})).toBe(false);
        expect(provenanceAi({ digitalSourceType: "algorithmicMedia" })).toBe(false);
        expect(provenanceAi({ ai: true })).toBe(true);
    });

    it("ships a picture of unstated AI status in the Foundry package", () => {
        const record = (ai: unknown, name: string) => ({
            address: { canonical: `sample-none-image-${name}` },
            type: "image",
            package: "sample",
            asset: { path: `images/${name}.webp`, ai, license: "CC0-1.0" },
        });
        const unknown = record(null, "unknown");
        const generated = record(true, "generated");
        expect(shipsAsset(unknown)).toBe(true);
        expect(exclusionReason(unknown)).toBe("");
        expect(shipsAsset(generated)).toBe(false);
        expect(exclusionReason(generated)).toMatch(/machine-generated/);
        const { staged, excluded } = selectStagedAssets([
            generated,
            unknown,
            record(false, "human"),
        ]);
        expect(staged.map((entry) => entry.address.canonical)).toEqual([
            "sample-none-image-human",
            "sample-none-image-unknown",
        ]);
        expect(excluded.map((entry) => entry.record.address.canonical)).toEqual([
            "sample-none-image-generated",
        ]);
    });
});

describe("masters identified by repository path and checksum", () => {
    const svg = (name: string) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><title>${name}</title><rect width="2" height="2"/></svg>`;
    function write(relative: string, fields: Record<string, unknown>, name = relative) {
        const file = path.join(root, "art", ...relative.split("/"));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const addressed = "address" in fields;
        const text = Buffer.from(
            writeSvgProvenance(svg(name), {
                address: "sample-none-image-placeholder",
                subject: "graphic",
                creator: ["Artist"],
                rights: "Terms",
                license: "CC0-1.0",
                ...fields,
            }).bytes,
        ).toString("utf8");
        // The `art` repository's masters carry no address; the writer insists on one.
        fs.writeFileSync(
            file,
            addressed ? text : (
                text
                    .replace(/\s*<hl:address>[^<]*<\/hl:address>/u, "")
                    .replace(/\s*<dc:identifier>[^<]*<\/dc:identifier>/u, "")
            ),
        );
        return file;
    }
    const roots = () => [path.join(root, "art")];

    it("recognises a master path", () => {
        expect(isMasterPath("assets/masters/ai/oak-door.png")).toBe(true);
        expect(isMasterPath("assets/masters/non-ai/oak-door.svg")).toBe(true);
        for (const value of [
            "assets/masters/other/oak-door.png",
            "assets/masters/ai/Oak Door.png",
            "assets/masters/ai/oak-door.webp",
            "oak-door.png",
            null,
        ])
            expect(isMasterPath(value)).toBe(false);
    });

    it("round-trips a reference", () => {
        const identity = { path: "assets/masters/ai/oak-door.png", sha256: "a".repeat(64) };
        const reference = masterReference(identity);
        expect(reference).toBe(`assets/masters/ai/oak-door.png#sha256:${"a".repeat(64)}`);
        expect(parseMasterReference(reference)).toEqual(identity);
        for (const value of ["assets/masters/ai/oak-door.png", `x.png#sha256:${"a".repeat(64)}`])
            expect(parseMasterReference(value)).toBeNull();
    });

    it("round-trips a deeply grouped master reference", () => {
        const identity = {
            path: "assets/masters/ai/being/characters/warriors/ada.png",
            sha256: "a".repeat(64),
        };
        expect(parseMasterReference(masterReference(identity))).toEqual(identity);
    });

    it("collects an address-free master by its path and checksum", () => {
        const file = write("assets/masters/non-ai/oak-door.svg", { ai: false });
        const collected = collectArtMasters(roots(), "sample");
        expect(collected.findings).toEqual([]);
        expect(collected.masters.size).toBe(0);
        const identity = {
            path: "assets/masters/non-ai/oak-door.svg",
            sha256: masterChecksum(fs.readFileSync(file)),
        };
        expect([...collected.identified.keys()]).toEqual([masterReference(identity)]);
        expect(collected.identified.get(masterReference(identity))?.identity).toEqual(identity);
        expect(resolveMasterReference(collected.identified, masterReference(identity)).file).toBe(
            file,
        );
    });

    it("refuses a reference whose checksum or path is not held", () => {
        write("assets/masters/non-ai/oak-door.svg", { ai: false });
        const { identified } = collectArtMasters(roots(), "sample");
        expect(() =>
            resolveMasterReference(
                identified,
                `assets/masters/non-ai/oak-door.svg#sha256:${"0".repeat(64)}`,
            ),
        ).toThrow(/not the pinned/);
        expect(() =>
            resolveMasterReference(
                identified,
                `assets/masters/non-ai/missing.svg#sha256:${"0".repeat(64)}`,
            ),
        ).toThrow(/no master at/);
        expect(() => resolveMasterReference(identified, "oak-door")).toThrow(
            /not a master reference/,
        );
    });

    it("still requires an address of a master outside the repository layout", () => {
        write("loose/oak-door.svg", { ai: false });
        const collected = collectArtMasters(roots(), "sample");
        expect(collected.identified.size).toBe(0);
        expect(collected.findings.map((finding) => finding.rule)).toEqual([
            "art.master-address-missing",
        ]);
    });

    it("gives a master with an address its repository path and checksum as well", () => {
        const file = write("loose/oak-door.svg", {
            ai: false,
            address: "sample-none-image-oak",
        });
        const collected = collectArtMasters(roots(), "sample");
        expect(collected.findings).toEqual([]);
        expect(collected.masters.get("sample-none-image-oak")?.identity).toEqual({
            path: "loose/oak-door.svg",
            sha256: masterChecksum(fs.readFileSync(file)),
        });
    });

    it("resolves an AI master's alternative by repository path", () => {
        write("assets/masters/non-ai/oak-door.svg", { ai: false });
        write("assets/masters/ai/oak-gate.svg", {
            ai: true,
            nonAiAlternative: "assets/masters/non-ai/oak-door.svg",
        });
        const collected = collectArtMasters(roots(), "sample");
        expect(collected.findings).toEqual([]);
        expect(collected.identified.size).toBe(2);
    });

    it.each([
        ["an AI target", "assets/masters/ai/icons/oakdoor.svg", /non-AI master/],
        ["itself", "assets/masters/ai/icons/oakgate.svg", /itself/],
        [
            "a missing master",
            "assets/masters/non-ai/icons/absent.svg",
            /not a master in these roots/,
        ],
    ])("refuses a published master's alternative that names %s", (_label, alternative, message) => {
        write("assets/masters/ai/icons/oakdoor.svg", { ai: true, nonAiAlternative: alternative });
        write("assets/masters/ai/icons/oakgate.svg", { ai: true, nonAiAlternative: alternative });
        const findings = collectArtMasters(roots(), "sample").findings;
        expect(findings.some((finding) => message.test(finding.message))).toBe(true);
    });

    it("requires an alternative on a published AI master", () => {
        write("assets/masters/ai/icons/oakgate.svg", { ai: true });
        const findings = collectArtMasters(roots(), "sample").findings;
        expect(findings.map((finding) => finding.rule)).toEqual(["art.alternative-required"]);
    });

    it("neither requires nor checks the alternative of a master the package does not publish", () => {
        write("assets/masters/ai/oak-gate.svg", { ai: true });
        write("assets/masters/ai/being/characters/ada-portrait.svg", { ai: true });
        write("assets/masters/ai/banner/hall.svg", {
            ai: true,
            nonAiAlternative: "assets/masters/non-ai/absent.svg",
        });
        const collected = collectArtMasters(roots(), "sample");
        expect(collected.findings).toEqual([]);
        expect(collected.identified.size).toBe(3);
        expect(collected.masters.size).toBe(0);
    });

    it("treats a master with no AI status as non-AI when it is named as an alternative", () => {
        write("assets/masters/non-ai/oak-door.svg", {});
        write("assets/masters/ai/oak-gate.svg", {
            ai: true,
            nonAiAlternative: "assets/masters/non-ai/oak-door.svg",
        });
        expect(collectArtMasters(roots(), "sample").findings).toEqual([]);
    });
});
