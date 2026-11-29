/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * This work is licensed under the GNU General Public License v3.0 (GPLv3).
 * You may copy, modify, and distribute it under the terms of that license.
 *
 * For full terms, see the LICENSE.md file in the project root or visit:
 * https://www.gnu.org/licenses/gpl-3.0.html
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { installAptTools, mirrorSource } from "./install-apt-tools.mjs";

const originalList = Buffer.from(
    "deb [arch=amd64 signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] http://archive.ubuntu.com/ubuntu noble main universe\r\n# deb http://security.ubuntu.com/ubuntu noble-security main\r\ndeb https://third.example/ubuntu noble main\r\ndeb https://azure.archive.ubuntu.com/ubuntu noble main\r\ndeb https://ports.ubuntu.com/ubuntu-ports noble main\r\ndeb https://archive.ubuntu.com/ubuntu-extra noble main\r\n",
);
const originalDeb822 = Buffer.from(
    "Types: deb deb-src\nURIs: http://archive.ubuntu.com/ubuntu/\n https://security.ubuntu.com/ubuntu https://third.example/ubuntu\nSuites: noble noble-updates noble-security\nComponents: main universe restricted multiverse\nArchitectures: amd64\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n\nTypes: deb\nURIs: https://third.example/ubuntu\nSuites: noble\nSigned-By:\n -----BEGIN PGP PUBLIC KEY BLOCK-----\n .\n http://archive.ubuntu.com/ubuntu\n -----END PGP PUBLIC KEY BLOCK-----\n",
);

function harness(
    t,
    statuses = [0, 0],
    {
        container = true,
        env = { GITEA_ACTIONS: "true" },
        platform = "linux",
        uid = 0,
        sourceList = originalList,
        sourceDeb822 = originalDeb822,
    } = {},
) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "apt-tools-test-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, "sources.list.d"));
    fs.writeFileSync(path.join(root, "sources.list"), sourceList);
    fs.writeFileSync(path.join(root, "sources.list.d/ubuntu.sources"), sourceDeb822);
    fs.writeFileSync(
        path.join(root, "sources.list.d/vendor.list"),
        "deb https://vendor.example/repo stable main\n",
    );
    fs.writeFileSync(path.join(root, "trusted.gpg"), Buffer.from([0, 255, 128, 42]));
    const map = (file) => file.replace(/^\/etc\/apt(?=\/|$)/, root);
    const files = {
        ...fs,
        existsSync: (file) => (file === "/.dockerenv" ? container : fs.existsSync(map(file))),
        readFileSync: (file, ...args) => fs.readFileSync(map(file), ...args),
        readdirSync: (file, ...args) => fs.readdirSync(map(file), ...args),
    };
    const calls = [];
    const run = (command, args) => {
        const sourceList = args
            .find((arg) => arg.startsWith("Dir::Etc::sourcelist="))
            ?.split("=")[1];
        const sourceParts = args
            .find((arg) => arg.startsWith("Dir::Etc::sourceparts="))
            ?.split("=")[1];
        calls.push({
            command,
            args,
            sourceList,
            list: files.readFileSync(sourceList ?? "/etc/apt/sources.list"),
            deb822: files.readFileSync(
                path.join(sourceParts ?? "/etc/apt/sources.list.d", "ubuntu.sources"),
            ),
            vendor: files.readFileSync(
                path.join(sourceParts ?? "/etc/apt/sources.list.d", "vendor.list"),
            ),
        });
        return { status: statuses[calls.length - 1] ?? 0 };
    };
    const unchanged = () => {
        assert.deepEqual(fs.readFileSync(path.join(root, "sources.list")), sourceList);
        assert.deepEqual(
            fs.readFileSync(path.join(root, "sources.list.d/ubuntu.sources")),
            sourceDeb822,
        );
        assert.deepEqual(
            fs.readFileSync(path.join(root, "trusted.gpg")),
            Buffer.from([0, 255, 128, 42]),
        );
        for (const call of calls)
            if (call.sourceList) assert.equal(fs.existsSync(call.sourceList), false);
    };
    return { calls, unchanged, options: { files, run, env, platform, uid } };
}

function bounded(calls) {
    for (const { command, args } of calls) {
        assert.ok(["timeout", "sudo"].includes(command));
        assert.ok(args.includes("--kill-after=5s"));
        assert.ok(args.includes("Acquire::Retries=1"));
        assert.ok(args.includes("Acquire::http::Timeout=20"));
        assert.ok(args.includes("Acquire::https::Timeout=20"));
        if (args.includes("update")) {
            assert.ok(args.includes("--error-on=any"));
            assert.ok(args.includes("120s"));
        } else {
            assert.ok(args.includes("600s"));
        }
        assert.doesNotMatch(
            args.join(" "),
            /AllowUnauthenticated|AllowInsecure|Check-Valid-Until|trusted=yes/,
        );
    }
}

test("rewrites only source URIs and preserves options, comments, suites, keys and other hosts byte for byte", () => {
    assert.deepEqual(
        mirrorSource(originalList, false),
        Buffer.from(
            originalList
                .toString()
                .replace(
                    "http://archive.ubuntu.com/ubuntu noble",
                    "https://mirror.math.princeton.edu/pub/ubuntu noble",
                ),
        ),
    );
    const expected = originalDeb822
        .toString()
        .replace(
            "URIs: http://archive.ubuntu.com/ubuntu/",
            "URIs: https://mirror.math.princeton.edu/pub/ubuntu/",
        )
        .replace(
            " https://security.ubuntu.com/ubuntu https://third",
            " https://mirror.math.princeton.edu/pub/ubuntu https://third",
        );
    assert.deepEqual(mirrorSource(originalDeb822, true), Buffer.from(expected));
    assert.deepEqual(
        mirrorSource(Buffer.from(originalDeb822.toString().replaceAll("\n", "\r\n")), true),
        Buffer.from(expected.replaceAll("\n", "\r\n")),
    );
});

for (const kind of ["graphviz", "info", "texinfo"]) {
    test(`${kind} installs with the successful mirror source set`, (t) => {
        const h = harness(t);
        installAptTools(kind, h.options);
        assert.equal(h.calls.length, 2);
        assert.equal(h.calls[0].sourceList, h.calls[1].sourceList);
        assert.match(h.calls[0].list.toString(), /mirror.math.princeton.edu/);
        assert.deepEqual(
            h.calls[0].vendor,
            Buffer.from("deb https://vendor.example/repo stable main\n"),
        );
        const packages =
            kind === "graphviz" ? ["graphviz"]
            : kind === "info" ? ["texinfo", "install-info"]
            : [
                    "texinfo",
                    "install-info",
                    "texlive-binaries",
                    "texlive-base",
                    "texlive-plain-generic",
                    "texlive-fonts-recommended",
                ];
        assert.deepEqual(h.calls[1].args.slice(-packages.length), packages);
        assert.deepEqual(h.calls[1].args.slice(h.calls[1].args.indexOf("install") + 1), [
            "-y",
            "-q",
            ...(kind === "info" ? ["--no-install-recommends"] : []),
            ...packages,
        ]);
        bounded(h.calls);
        h.unchanged();
    });
}

for (const kind of ["graphviz", "info", "texinfo"]) {
    test(`${kind} installs in explicit Docker replay using unchanged Debian sources`, (t) => {
        const sourceList = Buffer.from("deb http://deb.debian.org/debian bookworm main\n");
        const sourceDeb822 = Buffer.from(
            "Types: deb\nURIs: http://deb.debian.org/debian-security\nSuites: bookworm-security\nComponents: main\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n",
        );
        const h = harness(t, [0, 0], {
            env: { HEROICLANDS_CI_REPLAY: "1" },
            sourceList,
            sourceDeb822,
        });
        installAptTools(kind, h.options);
        assert.equal(h.calls.length, 2);
        assert.ok(h.calls[0].args.includes("update"));
        assert.ok(h.calls[1].args.includes("install"));
        for (const call of h.calls) {
            assert.equal(call.sourceList, undefined);
            assert.deepEqual(call.list, sourceList);
            assert.deepEqual(call.deb822, sourceDeb822);
        }
        bounded(h.calls);
        h.unchanged();
    });
}

for (const failure of [100, 124]) {
    test(`a failed or timed-out mirror update (${failure}) retries original sources once with the same bounds`, (t) => {
        const h = harness(t, [failure, 0, 0], { uid: 1000 });
        installAptTools("texinfo", h.options);
        assert.equal(h.calls.length, 3);
        assert.equal(h.calls[0].command, "sudo");
        assert.deepEqual(h.calls[0].args.slice(0, 2), ["-n", "timeout"]);
        assert.deepEqual(h.calls[1].list, originalList);
        assert.deepEqual(h.calls[1].deb822, originalDeb822);
        assert.equal(h.calls[1].sourceList, undefined);
        assert.equal(h.calls[2].sourceList, undefined);
        bounded(h.calls);
        h.unchanged();
    });
}

test("both update failures stop before installation, including transient or stale-index errors", (t) => {
    const h = harness(t, [100, 100]);
    assert.throws(() => installAptTools("graphviz", h.options), /original sources failed/);
    assert.equal(h.calls.length, 2);
    assert.ok(h.calls.every(({ args }) => args.includes("update")));
    bounded(h.calls);
    h.unchanged();
});

test("a fallback installation failure is fatal and never starts another mirror attempt", (t) => {
    const h = harness(t, [0, 100, 0, 100]);
    assert.throws(() => installAptTools("texinfo", h.options), /installation failed/);
    assert.equal(h.calls.length, 4);
    assert.equal(h.calls[2].sourceList, undefined);
    assert.equal(h.calls[3].sourceList, undefined);
    bounded(h.calls);
    h.unchanged();
});

for (const failure of [100, 124]) {
    for (const uid of [0, 1000]) {
        test(`mirror installation failure ${failure} gets one complete original-source attempt as uid ${uid}`, (t) => {
            const h = harness(t, [0, failure, 0, 0], { uid });
            installAptTools("info", h.options);
            assert.equal(h.calls.length, 4);
            assert.deepEqual(
                h.calls.map(({ args }) => (args.includes("update") ? "update" : "install")),
                ["update", "install", "update", "install"],
            );
            assert.ok(h.calls[0].sourceList);
            assert.equal(h.calls[0].sourceList, h.calls[1].sourceList);
            for (const call of h.calls.slice(2)) {
                assert.equal(call.sourceList, undefined);
                assert.deepEqual(call.list, originalList);
                assert.deepEqual(call.deb822, originalDeb822);
                assert.deepEqual(call.vendor, h.calls[0].vendor);
            }
            for (const call of h.calls) {
                assert.equal(call.command, uid === 0 ? "timeout" : "sudo");
                if (uid !== 0) assert.deepEqual(call.args.slice(0, 2), ["-n", "timeout"]);
                if (call.args.includes("install"))
                    assert.deepEqual(call.args.slice(-3), [
                        "--no-install-recommends",
                        "texinfo",
                        "install-info",
                    ]);
            }
            bounded(h.calls);
            h.unchanged();
        });
    }

    test(`original update failure ${failure} after mirror installation failure stops before another install`, (t) => {
        const h = harness(t, [0, 100, failure]);
        assert.throws(() => installAptTools("info", h.options), /original sources failed/);
        assert.equal(h.calls.length, 3);
        assert.ok(h.calls[2].args.includes("update"));
        assert.equal(h.calls[2].sourceList, undefined);
        bounded(h.calls);
        h.unchanged();
    });

    test(`original installation failure ${failure} after mirror update failure is final`, (t) => {
        const h = harness(t, [100, 0, failure]);
        assert.throws(() => installAptTools("info", h.options), /installation failed/);
        assert.equal(h.calls.length, 3);
        assert.equal(h.calls[1].sourceList, undefined);
        assert.equal(h.calls[2].sourceList, undefined);
        bounded(h.calls);
        h.unchanged();
    });

    test(`original installation failure ${failure} after mirror installation timeout is final`, (t) => {
        const h = harness(t, [0, 124, 0, failure]);
        assert.throws(() => installAptTools("info", h.options), /installation failed/);
        assert.equal(h.calls.length, 4);
        assert.equal(h.calls[2].sourceList, undefined);
        assert.equal(h.calls[3].sourceList, undefined);
        bounded(h.calls);
        h.unchanged();
    });

    for (const stage of ["update", "install"]) {
        test(`unchanged original sources do not retry ${stage} failure ${failure}`, (t) => {
            const h = harness(t, stage === "update" ? [failure] : [0, failure], {
                sourceList: Buffer.from("deb https://deb.debian.org/debian bookworm main\n"),
                sourceDeb822: Buffer.from(
                    "Types: deb\nURIs: https://deb.debian.org/debian\nSuites: bookworm\nComponents: main\n",
                ),
            });
            assert.throws(() => installAptTools("graphviz", h.options), /failed/);
            assert.equal(h.calls.length, stage === "update" ? 1 : 2);
            assert.ok(h.calls.every(({ sourceList }) => sourceList === undefined));
            bounded(h.calls);
            h.unchanged();
        });
    }
}

test("accepts only fixed tool groups before copying sources or running apt", (t) => {
    const h = harness(t);
    h.options.files.mkdtempSync = () => assert.fail("must refuse before creating source copies");
    assert.throws(() => installAptTools("arbitrary-package", h.options), /tool group/);
    assert.equal(h.calls.length, 0);
    h.unchanged();
});

for (const context of [
    { env: {} },
    { env: { CI: "true" } },
    { container: false },
    { platform: "darwin" },
    { env: { HEROICLANDS_CI_REPLAY: "1" }, container: false },
    { env: { HEROICLANDS_CI_REPLAY: "1" }, platform: "darwin" },
    { env: { HEROICLANDS_CI_REPLAY: "true" } },
]) {
    test(`refuses source writes and apt outside an authorized Docker context: ${JSON.stringify(context)}`, (t) => {
        const h = harness(t, [], context);
        h.options.files.mkdtempSync = () =>
            assert.fail("must refuse before creating source copies");
        assert.throws(() => installAptTools("graphviz", h.options), /Gitea Docker job/);
        assert.equal(h.calls.length, 0);
        h.unchanged();
    });
}
