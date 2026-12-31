/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { subprocessTimeout } from "./subprocess-timeout.js";

const cli = fileURLToPath(new URL("../bin/package-build.mjs", import.meta.url));
describe("adventures command", () => {
    it(
        "reports invalid explicit notes as warnings and JSON",
        () => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), "adventure-command-"));
            try {
                fs.writeFileSync(
                    path.join(root, "package.json"),
                    JSON.stringify({ name: "fixture", version: "1.0.0" }),
                );
                fs.writeFileSync(
                    path.join(root, "package-build.config.yaml"),
                    `contentPackage: fixture\npackageKind: systems\ncompatibility: { minimum: "14" }\nstats: { lastModifiedBy: fixturebuild0000 }\npacks: [{ name: items, type: Item }]\nadventures: { enabled: true }\n`,
                );
                fs.writeFileSync(path.join(root, "bad.md"), "No frontmatter.\n");
                const run = (...args: string[]) =>
                    spawnSync(process.execPath, [cli, "adventures", ...args], {
                        cwd: root,
                        encoding: "utf8",
                        env: {
                            ...process.env,
                            PACKAGE_BUILD_CONFIG: path.join(root, "package-build.config.yaml"),
                        },
                    });
                const text = run("bad.md");
                expect(text.status).toBe(0);
                expect(text.stderr).toMatch(/bad\.md:\d+:\d+: warning: .*\[adventure\.v01\]/);
                const json = run("bad.md", "--json");
                expect(json.status).toBe(0);
                expect(JSON.parse(json.stdout).findings).toEqual([
                    expect.objectContaining({
                        file: "bad.md",
                        line: 1,
                        column: 1,
                        rule: "adventure.v01",
                        severity: "warning",
                    }),
                ]);
                fs.appendFileSync(
                    path.join(root, "package-build.config.yaml"),
                    `art:\n  archives:\n    - url: https://example.com/art.zip\n      sha256: ${"a".repeat(64)}\n`,
                );
                fs.mkdirSync(path.join(root, "assets/content"), { recursive: true });
                expect(run("--json").status).toBe(0);
                fs.appendFileSync(
                    path.join(root, "package-build.config.yaml"),
                    "invalidKey: true\n",
                );
                expect(run("bad.md").status).toBe(1);
            } finally {
                fs.rmSync(root, { recursive: true, force: true });
            }
        },
        subprocessTimeout(4),
    );
});
