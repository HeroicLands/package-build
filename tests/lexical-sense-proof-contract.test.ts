/* SPDX-License-Identifier: GPL-3.0-or-later */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import YAML from "yaml";
import { describe, expect, it } from "vitest";
import {
    ASSERTIONS,
    CONSUMER_REF,
    CONSUMER_SHA,
    CONSUMER_TAG_OBJECT,
    FONT_INTEGRITY,
    requireReceipt,
} from "../ci/lexical-sense-proof-contract.mjs";

const candidate = "a".repeat(40);
function receipt() {
    return {
        status: "passed",
        candidate,
        consumer: CONSUMER_SHA,
        retainedSource: {
            ref: CONSUMER_REF,
            tagObject: CONSUMER_TAG_OBJECT,
            commit: CONSUMER_SHA,
            head: CONSUMER_SHA,
        },
        fonts: { version: "2.0.0", integrity: FONT_INTEGRITY },
        archiveSha256: "b".repeat(64),
        inputs: { source: "c".repeat(64) },
        outputs: { dictionary: "d".repeat(64) },
        commands: [
            "npm run build:db",
            "Jurthati guards",
            "unmarked duplicate",
            "changed sense",
        ].map((label) => ({ label, accepted: true })),
        assertions: Object.fromEntries(ASSERTIONS.map((name) => [name, true])),
        overlay: {
            original: { form: "chen" },
            entries: [{}, {}],
            guard: "guard",
            encoding: "encoding",
        },
        protectedFiles: 1,
    };
}

describe("required real-consumer receipt", () => {
    it("accepts a complete receipt for the candidate", () => {
        expect(requireReceipt(receipt(), candidate).status).toBe("passed");
    });
    it.each(ASSERTIONS)("rejects a missing %s result", (name) => {
        const value = receipt();
        delete value.assertions[name];
        expect(() => requireReceipt(value, candidate)).toThrow();
    });
    it.each(["failed", "prepared", "started", "skipped"])("rejects %s", (status) => {
        expect(() => requireReceipt({ ...receipt(), status }, candidate)).toThrow();
    });
    it("rejects another candidate, source, font or empty evidence", () => {
        for (const patch of [
            { candidate: "e".repeat(40) },
            { consumer: "e".repeat(40) },
            { fonts: { version: "2.0.0", integrity: "unverified" } },
            { inputs: {} },
            { outputs: {} },
            { commands: [] },
        ])
            expect(() => requireReceipt({ ...receipt(), ...patch }, candidate)).toThrow();
        expect(() => requireReceipt(undefined, candidate)).toThrow();
    });
    it("rejects missing, incomplete or mismatched retained source identity", () => {
        for (const retainedSource of [undefined, null, {}])
            expect(() => requireReceipt({ ...receipt(), retainedSource }, candidate)).toThrow();
        for (const key of ["ref", "tagObject", "commit", "head"]) {
            for (const value of [undefined, "", "e".repeat(40)]) {
                const retainedSource = { ...receipt().retainedSource, [key]: value };
                expect(() => requireReceipt({ ...receipt(), retainedSource }, candidate)).toThrow();
            }
        }
    });
});

describe("retained source workflow verification", () => {
    it.each(["exact", "missing", "changed"])(
        "checks the %s source record at the final receipt gate",
        (state) => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), "lexical-source-receipt-"));
            const evidence = path.join(root, "consumer-proof/lexical-sense-evidence");
            try {
                fs.mkdirSync(evidence, { recursive: true });
                fs.writeFileSync(path.join(evidence, "receipt.json"), JSON.stringify(receipt()));
                if (state !== "missing")
                    fs.writeFileSync(
                        path.join(evidence, "source-ref.json"),
                        JSON.stringify({
                            ...receipt().retainedSource,
                            ...(state === "changed" ? { tagObject: "e".repeat(40) } : {}),
                        }),
                    );
                const result = spawnSync(
                    process.execPath,
                    ["ci/lexical-sense-consumer-proof.mjs", "receipt"],
                    {
                        encoding: "utf8",
                        timeout: 20000,
                        env: {
                            ...process.env,
                            RUNNER_TEMP: root,
                            LEXICAL_SENSE_PROOF_REQUIRED: "1",
                            CANDIDATE_SHA: candidate,
                            CONSUMER_SHA,
                            CONSUMER_REF,
                            CONSUMER_TAG_OBJECT,
                        },
                    },
                );
                expect(result.error).toBeUndefined();
                expect(result.status === 0, result.stderr).toBe(state === "exact");
                expect(
                    JSON.parse(fs.readFileSync(path.join(evidence, "receipt.json"), "utf8")).status,
                ).toBe(state === "exact" ? "passed" : "failed");
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
        25000,
    );
    it.each([
        "exact",
        "missing",
        "lightweight",
        "moved",
        "unavailable mirror",
        "wrong object",
        "wrong commit",
        "wrong HEAD",
    ])("checks the %s source using the actual workflow step", (state) => {
        const workflow = YAML.parse(fs.readFileSync(".gitea/workflows/consumer-proof.yml", "utf8"));
        const step = workflow.jobs["lexical-senses"].steps.find(
            (entry) => entry.id === "source_identity",
        );
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "lexical-source-ref-"));
        const remote = path.join(root, "source");
        const checkout = path.join(root, "consumer-proof-consumer");
        const tag = CONSUMER_REF.replace(/^refs\/tags\//, "");
        const git = (cwd: string, ...args: string[]) => {
            const result = spawnSync(
                "git",
                [
                    "-c",
                    "user.name=Proof Fixture",
                    "-c",
                    "user.email=proof@example.invalid",
                    "-c",
                    "commit.gpgsign=false",
                    "-c",
                    "tag.gpgsign=false",
                    "-c",
                    "core.hooksPath=/dev/null",
                    ...args,
                ],
                { cwd, encoding: "utf8" },
            );
            expect(result.status, result.stderr).toBe(0);
            return result.stdout.trim();
        };
        try {
            fs.mkdirSync(remote);
            git(remote, "init");
            git(remote, "commit", "--allow-empty", "-m", "Source fixture");
            git(remote, "tag", "-a", tag, "-m", "Retained source fixture");
            const commit = git(remote, "rev-parse", "HEAD");
            const tagObject = git(remote, "rev-parse", CONSUMER_REF);
            git(root, "clone", "--no-local", remote, checkout);
            git(checkout, "remote", "set-url", "origin", path.join(root, "unavailable-origin"));
            if (state === "missing" || state === "lightweight" || state === "moved") {
                git(remote, "tag", "-d", tag);
                if (state === "lightweight") git(remote, "tag", tag);
                if (state === "moved") {
                    git(remote, "commit", "--allow-empty", "-m", "Other source fixture");
                    git(remote, "tag", "-a", tag, "-m", "Other retained source");
                }
                // A stale local tag cannot satisfy a missing or changed remote ref.
                if (state === "lightweight") git(checkout, "tag", "-d", tag);
            }
            if (state === "wrong HEAD")
                git(checkout, "commit", "--allow-empty", "-m", "Other checkout fixture");
            const result = spawnSync("bash", ["-c", step.run], {
                cwd: root,
                encoding: "utf8",
                env: {
                    ...process.env,
                    RUNNER_TEMP: path.join(root, "runner"),
                    CONSUMER_REF,
                    CONSUMER_FETCH_URL:
                        state === "unavailable mirror" ?
                            path.join(root, "unavailable-mirror")
                        :   remote,
                    CONSUMER_TAG_OBJECT: state === "wrong object" ? "e".repeat(40) : tagObject,
                    CONSUMER_SHA: state === "wrong commit" ? "e".repeat(40) : commit,
                },
            });
            expect(result.error).toBeUndefined();
            expect(result.status === 0, result.stderr).toBe(state === "exact");
            if (state === "exact")
                expect(
                    JSON.parse(
                        fs.readFileSync(
                            path.join(
                                root,
                                "runner/consumer-proof/lexical-sense-evidence/source-ref.json",
                            ),
                            "utf8",
                        ),
                    ),
                ).toEqual({ ref: CONSUMER_REF, tagObject, commit, head: commit });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
});

it("runs the real proof only for the dispatched exact candidate", () => {
    const ordinary = YAML.parse(fs.readFileSync(".gitea/workflows/build.yml", "utf8"));
    const workflow = YAML.parse(fs.readFileSync(".gitea/workflows/consumer-proof.yml", "utf8"));
    expect(workflow.on).toHaveProperty("workflow_dispatch");
    expect(workflow.on).not.toHaveProperty("pull_request");
    expect(workflow.on.workflow_dispatch.inputs.consumer.options).toContain("thalorna-senses");
    expect(ordinary.jobs).not.toHaveProperty("lexical-senses");
    const proof = workflow.jobs["lexical-senses"];
    expect(proof.env.CONSUMER_SHA).toBe(CONSUMER_SHA);
    expect(proof.env.CONSUMER_REF).toBe(CONSUMER_REF);
    expect(proof.env.CONSUMER_TAG_OBJECT).toBe(CONSUMER_TAG_OBJECT);
    expect(proof.env.CONSUMER_FETCH_URL).toBe("https://github.com/HeroicLands/thalorna.git");
    expect(proof.steps.find((step) => step.id === "source").with["persist-credentials"]).toBe(
        false,
    );
    expect(proof.steps.find((step) => step.id === "source").with.ref).toBe(
        "${{ env.CONSUMER_REF }}",
    );
    const sourceStep = proof.steps.findIndex((step) => step.id === "source_identity");
    expect(sourceStep).toBeGreaterThan(proof.steps.findIndex((step) => step.id === "source"));
    expect(sourceStep).toBeLessThan(proof.steps.findIndex((step) => step.id === "proof"));
    expect(proof.env.LEXICAL_SENSE_PROOF_REQUIRED).toBe("1");
    expect(
        proof.steps.some((step) => step.run === "node ci/lexical-sense-consumer-proof.mjs receipt"),
    ).toBe(true);
    expect(proof.if).toBe("${{ github.event.inputs.consumer == 'thalorna-senses' }}");
    expect(proof.env.CANDIDATE_SHA).toBe("${{ github.event.inputs.candidate_sha }}");
    expect(proof.steps.find((step) => step.id === "candidate").with.ref).toBe(
        "${{ env.CANDIDATE_SHA }}",
    );
    expect(
        proof.steps.find((step) => step.name === "Initialize retained proof evidence").run,
    ).toContain('[[ "$CANDIDATE_SHA" =~ ^[0-9a-f]{40}$ ]]');
    expect(proof.steps.find((step) => step.id === "pack").run).toContain(
        "bash ci/consumer-proof-pack.sh",
    );
    const pack = fs.readFileSync("ci/consumer-proof-pack.sh", "utf8");
    expect(pack).toContain('test "$(git rev-parse HEAD)" = "$CANDIDATE_SHA"');
    expect(proof.steps.find((step) => step.id === "receipt").run).toBe(
        "node ci/lexical-sense-consumer-proof.mjs receipt",
    );
    expect(
        proof.steps.find((step) => step.name === "Retain proof receipt and failure evidence").with
            .name,
    ).toBe("lexical-sense-consumer-proof");
    expect(ordinary.jobs["test-build"].needs).not.toContain("lexical-senses");
});

it.each(["", "main", "A".repeat(40), "a".repeat(39), "a".repeat(40)])(
    "validates the dispatched candidate before checkout: %s",
    (sha) => {
        const workflow = YAML.parse(fs.readFileSync(".gitea/workflows/consumer-proof.yml", "utf8"));
        const proof = workflow.jobs["lexical-senses"];
        const step = proof.steps.find(
            (entry) => entry.name === "Initialize retained proof evidence",
        );
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "lexical-candidate-"));
        try {
            const result = spawnSync("bash", ["-c", step.run], {
                env: { ...process.env, RUNNER_TEMP: root, CANDIDATE_SHA: sha, CONSUMER_SHA },
            });
            expect(result.status === 0).toBe(sha === "a".repeat(40));
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    },
);
