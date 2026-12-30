/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const roots: string[] = [];
afterEach(() =>
    roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })),
);
const slice = "/system.slice/system-giteacontent.slice";
const service = `${slice}/gitea-runner-build.service`;

function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "proof-memory-"));
    roots.push(root);
    for (const group of [slice, service]) {
        const dir = `${root}/cgroup${group}`;
        fs.mkdirSync(dir, { recursive: true });
        for (const [metric, value] of Object.entries({
            "memory.high": "34359738368",
            "memory.max": "40802189312",
            "memory.swap.max": "max",
            "memory.current": "1024",
            "memory.peak": "2048",
            "memory.events": "high 3\noom 0\noom_kill 0",
        }))
            fs.writeFileSync(`${dir}/${metric}`, `${value}\n`);
    }
    fs.writeFileSync(`${root}/self`, `0::${service}\n`);
    const script = fs
        .readFileSync("ci/consumer-proof-memory.sh", "utf8")
        .replaceAll("/sys/fs/cgroup", `${root}/cgroup`)
        .replaceAll("/proc/self/cgroup", `${root}/self`);
    return {
        root,
        run: (phase = "before") =>
            spawnSync("bash", ["-c", script, "memory-proof", phase], {
                env: { ...process.env, RUNNER_TEMP: root },
                encoding: "utf8",
            }),
    };
}

it.each(["before", "after"])(
    "records the approved shared memory profile in %s evidence",
    (phase) => {
        const { root, run } = fixture();
        expect(run(phase).status).toBe(0);
        const evidence = fs.readFileSync(`${root}/consumer-proof-memory/${phase}.txt`, "utf8");
        expect(evidence).toContain(service);
        expect(evidence).toContain("high 3\noom 0\noom_kill 0");
    },
);

it.each(
    [slice, service].flatMap((group) => [
        { group, metric: "memory.high", value: "0" },
        { group, metric: "memory.max", value: "0" },
        { group, metric: "memory.high", value: "12884901888" },
        { group, metric: "memory.max", value: "15032385536" },
        { group, metric: "memory.swap.max", value: "0" },
    ]),
)("rejects a different $metric in $group", ({ group, metric, value }) => {
    const { root, run } = fixture();
    fs.writeFileSync(`${root}/cgroup${group}/${metric}`, `${value}\n`);
    const result = run();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${group}/${metric}: expected`);
});

it("accepts a descendant of the build runner service", () => {
    const { root, run } = fixture();
    fs.writeFileSync(`${root}/self`, `0::${service}/child\n`);
    expect(run().status).toBe(0);
});

it.each([
    "/another-runner",
    `${slice}/gitea-runner-build@2.service`,
    `${slice}/gitea-runner-build@2x.service`,
])("rejects runner cgroup %s", (group) => {
    const { root, run } = fixture();
    fs.writeFileSync(`${root}/self`, `0::${group}\n`);
    expect(run().status).not.toBe(0);
});
