// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The package's own test harness.
 *
 * Deliberately austere. There is no `tests/setup.ts` and no `@src` alias: the
 * pipeline is Foundry-free and severed from the system source, and a harness
 * that offered either would let that severance rot. A test that needs the
 * *system* is not a test of this package.
 *
 * **The suite is configured from a fixture repository, not from the root.** The
 * Foundry package id and the system version are derived from the `package.json`
 * beside the configuration, and at the root that is this toolchain's own
 * manifest — `@heroiclands/package-build`, which is neither a Foundry package
 * id nor a game system version. `tests/fixtures/repo/` holds a configuration
 * with a `package.json` shaped like a consumer's, which is what makes the
 * derivation mean anything.
 *
 * The variable is set for the whole suite rather than for the content half
 * alone, because both halves now live in one `tests/` directory and splitting
 * them by project would mean sorting 66 files by which package they came from.
 * The packaging tests resolve their configuration from data they construct, so
 * a variable naming a fixture on disk is inert to them.
 * `tests/import-needs-no-config.test.ts` deletes it from the environment it
 * spawns into, so the case proving the package imports with *no* configuration
 * is unaffected.
 *
 * **The suite never inherits a shared download cache.** A host may set
 * `PACKAGE_BUILD_CACHE_DIR` for every job, and the engine prefers it over
 * `XDG_CACHE_HOME`. Inherited, it would give every test, shard and run one
 * cache, so a test that expects a fresh cache under its own `XDG_CACHE_HOME`
 * would find another test's files. The configuration deletes the variable
 * before any worker starts, and the workers and every process a test spawns
 * inherit the environment without it. A test that needs the variable sets it
 * itself. `tests/suite-cache-isolation.test.ts` proves the variable is gone.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));

delete process.env.PACKAGE_BUILD_CACHE_DIR;

export default defineConfig({
    test: {
        name: "package-build",
        globals: true,
        environment: "node",
        // CI shares the host with other jobs. Keep CLI subprocesses, SQL loads
        // and declaration emit from multiplying with the host's CPU count.
        maxWorkers: 2,
        include: ["tests/**/*.test.ts"],
        env: {
            PACKAGE_BUILD_CONFIG: path.join(HERE, "tests/fixtures/repo/package-build.config.yaml"),
        },
    },
});
