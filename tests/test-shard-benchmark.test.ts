/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { stepsIn } from "../ci/ci-steps.mjs";

const workflow = YAML.parse(fs.readFileSync(".gitea/workflows/test-shard-benchmark.yml", "utf8"));

describe("the manual full-suite benchmark", () => {
    it("runs only on request and requires an exact candidate", () => {
        expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
        expect(workflow.on.workflow_dispatch.inputs.candidate_sha.required).toBe(true);
        expect(workflow.jobs.validate.steps[0].run).toContain("^[0-9a-f]{40}$");
    });

    it("finds each benchmark prerequisite once in the build workflow", () => {
        const { run } = stepsIn(".gitea/workflows/build.yml");
        for (const name of [
            "Typst, for the book tests",
            "GraphViz, for the map tests",
            "Texinfo and TeX, for the manual tests",
        ]) {
            expect(run.filter((step: { name: string }) => step.name === name)).toHaveLength(1);
        }
    });

    it("runs the complete baseline or all four independent shards", () => {
        const { baseline, shards } = workflow.jobs;
        expect(baseline.needs).toEqual(["validate"]);
        expect(shards.needs).toEqual(["validate"]);
        expect(baseline.if).toBe("${{ github.event.inputs.mode == 'baseline' }}");
        expect(shards.if).toBe("${{ github.event.inputs.mode == 'shards' }}");
        expect(shards.strategy).toEqual({ "fail-fast": false, matrix: { shard: [1, 2, 3, 4] } });
        expect(baseline.steps.at(-1).run).toBe("npm test");
        expect(shards.steps.at(-1).run).toBe(
            "npm exec -- vitest run --shard=${{ matrix.shard }}/4",
        );
        for (const job of [baseline, shards]) {
            expect(job["continue-on-error"]).toBeUndefined();
            expect(job.steps.at(-1).if).toBeUndefined();
            expect(job.steps.at(-1)["continue-on-error"]).toBeUndefined();
            const candidate = job.steps.find(
                (step: any) => step.name === "Check out the candidate",
            );
            expect(candidate.with.ref).toBe("${{ github.event.inputs.candidate_sha }}");
            const setup = job.steps.find(
                (step: any) => step.name === "Verify the candidate and install",
            );
            expect(setup.run).toContain('test "$(git rev-parse HEAD)" = "$CANDIDATE_SHA"');
            expect(setup.run).toContain("node ../harness/ci/benchmark-prerequisites.mjs");
        }
    });
});
