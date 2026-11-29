/* SPDX-License-Identifier: GPL-3.0-or-later */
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

it("fails on a GM companion or an identity leaked into another published field", () => {
    const secret = {
        type: "affiliation",
        shortcode: "hidden",
        tags: ["gm"],
        name: { full: "Hidden Council" },
    };
    expect(() => verifyPrivateIndex([secret], [])).not.toThrow();
    expect(() =>
        verifyPrivateIndex(
            [secret],
            [
                {
                    type: "affiliation",
                    shortcode: "hidden",
                    documents: "demo-sohl-affiliation-hidden",
                },
            ],
        ),
    ).toThrow();
    expect(() =>
        verifyPrivateIndex(
            [secret],
            [{ type: "being", shortcode: "public", data: { affiliations: { hidden: {} } } }],
        ),
    ).toThrow();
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
