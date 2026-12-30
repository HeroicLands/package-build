/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import YAML from "yaml";
import {
    PRIVATE_BEINGS,
    PRIVATE_RELATIONSHIPS,
    PRIVACY_SOURCE_SHA,
    privateRelationshipOverlay,
    verifyPrivateIndex,
    verifyPublicRelationshipHtml,
    unwrapGmProofFences,
} from "../ci/consumer-proof-private-relationships.mjs";

const workflow = YAML.parse(
    fs.readFileSync(".gitea/workflows/private-relationships-proof.yml", "utf8"),
);

it("pins the whole fourteen-note slice and keeps the full proof failure visible", () => {
    expect(PRIVATE_BEINGS.length + PRIVATE_RELATIONSHIPS.length * 2).toBe(14);
    expect(workflow.jobs.privacy.env.CONSUMER_SHA).toBe(PRIVACY_SOURCE_SHA);
    expect(workflow.jobs.privacy["continue-on-error"]).not.toBe(true);
    const proof = workflow.jobs.privacy.steps.find(
        (step) => step.run === "bash ci/consumer-proof.sh",
    );
    expect(proof).toBeDefined();
    expect(proof.if).toBeUndefined();
    expect(proof["continue-on-error"]).not.toBe(true);
    const commands = fs.readFileSync("ci/consumer-proof.sh", "utf8");
    expect(commands).toContain("for task in build:deps lint:content build:db build:site; do");
    expect(commands).toContain(
        'node "$root/ci/consumer-proof-private-relationships.mjs" verify "$proof"',
    );
});

it("registers only explicit dispatch and runs the full privacy job", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    expect(workflow.jobs.privacy.if).toBeUndefined();
});

it("changes only the declared relationship and refuses drift in the pinned source", () => {
    const fm = {
        type: "place",
        shortcode: "benttrails",
        name: { full: "A place" },
        data: { population: { actual: 180, apparent: null }, parents: ["region"] },
    };
    const result = privateRelationshipOverlay(fm);
    expect(result.data.government).toEqual({ ref: "affiliation-nclvslmrst", secret: true });
    delete result.data.government;
    expect(result).toEqual(fm);
    expect(() =>
        privateRelationshipOverlay({ ...fm, data: { ...fm.data, government: null } }),
    ).toThrow();
    expect(() =>
        privateRelationshipOverlay({
            type: "affiliation",
            shortcode: "nclvslmrst",
            data: { seat: "other" },
        }),
    ).toThrow();
});

it("unwraps titled GM fences without changing secret fields or their prose", () => {
    const raw =
        '---\ntype: place\ntags: [gm]\ndata:\n  government: {ref: affiliation-hidden, secret: true}\n---\n\n:::secret {title="A hidden account"}\nThe account stays.\n:::\n';
    const result = unwrapGmProofFences(raw);
    expect(result.blocks).toBe(1);
    expect(result.text).toContain("government: {ref: affiliation-hidden, secret: true}");
    expect(result.text).toContain("**A hidden account**\nThe account stays.");
    expect(result.text).not.toContain(":::secret");
    expect(unwrapGmProofFences(raw.replace("tags: [gm]", "tags: [draft]")).text).toBe(
        raw.replace("tags: [gm]", "tags: [draft]"),
    );
});

it("refuses to unwrap a GM fence with an invalid page heading", () => {
    const raw =
        '---\ntype: doc\ntags: [gm]\n---\n\n:::secret {title="A heading"}\n# Invalid page\n\nText.\n:::\n';
    expect(() => unwrapGmProofFences(raw)).toThrow("GM source has no block syntax findings");
});

it("requires published GM identities while withholding secret relationships", () => {
    const gm = {
        type: "affiliation",
        shortcode: "hidden",
        tags: ["gm"],
        name: { full: "Hidden Council" },
        data: { seat: { ref: "place-vale", secret: true } },
    };
    const own = { ...gm, data: {} };
    const companion = { ...own, documents: "demo-sohl-affiliation-hidden" };
    expect(() => verifyPrivateIndex([gm], [own, companion])).not.toThrow();
    expect(() => verifyPrivateIndex([gm], [])).toThrow();
    expect(() => verifyPrivateIndex([gm], [{ ...own, tags: [] }])).toThrow();
    expect(() => verifyPrivateIndex([gm], [own, { ...companion, tags: [] }])).toThrow();
    expect(() => verifyPrivateIndex([gm], [{ ...own, data: gm.data }])).toThrow();
});

it("checks generated public fields while preserving the secret-prose presentation contract", () => {
    expect(() =>
        verifyPublicRelationshipHtml(
            '<dl class="infobox-rows"><dt>Name</dt><dd>Vale</dd></dl><div class="secret">Hidden Council</div>',
            ["Hidden Council"],
        ),
    ).not.toThrow();
    expect(() =>
        verifyPublicRelationshipHtml(
            '<dl class="infobox-rows"><dt>Government</dt><dd>Hidden Council</dd></dl>',
            ["Hidden Council"],
        ),
    ).toThrow();
    expect(() =>
        verifyPublicRelationshipHtml(
            '<h2 id="governedplaces">Governed places</h2><ul><li>Hidden Council</li></ul>',
            ["Hidden Council"],
        ),
    ).toThrow();
});
