/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRepositoryExceptionStage } from "../engine/exception-run.mjs";
import { checkRunnableDocumentation } from "../engine/runnable-documentation.mjs";

const roots: string[] = [];
function fixture(scripts: Record<string, string> = {}, files: Record<string, string> = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "runnable-documentation-"));
    roots.push(root);
    for (const [name, source] of Object.entries({
        "package.json": JSON.stringify({ scripts }, null, 2) + "\n",
        ...files,
    })) {
        fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        fs.writeFileSync(path.join(root, name), source);
    }
    return root;
}
const documented = (...scripts: string[]) =>
    scripts.map((script) => ({
        name: `npm run ${script}`,
        script,
        source: { file: "docs/commands.md", line: 4, column: 5 },
    }));
const program = "#!/usr/bin/env node\nconsole.log('run');\n";
const messages = (findings: ReturnType<typeof checkRunnableDocumentation>) =>
    findings.map((f) => f.message);
type Entry = { rule: string; address: string; reason: string };
const excepting = (...entries: Entry[]) =>
    createRepositoryExceptionStage({
        name: "docs-commands",
        config: { contentPackage: "example", exceptions: entries },
    });
const audited = (exceptions: ReturnType<typeof excepting>) =>
    exceptions.report().findings.map((finding) => `${finding.rule}: ${finding.message}`);

afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("runnable documentation", () => {
    it("collects static edges outside program folders without diagnosing dynamic library and CI code", () => {
        const root = fixture(
            {},
            {
                "engine/library.mjs":
                    "import {spawnSync} from 'node:child_process';\nawait import(process.env.MODULE);\nspawnSync(process.env.RUNNER, []);\nspawnSync('node', ['tools/js.mjs']);\n",
                "ci/consumer.mjs":
                    "import {spawnSync} from 'node:child_process';\nspawnSync(process.execPath, ['node_modules/consumer/bin.mjs']);\nspawnSync('node', ['build/generated.mjs']);\n",
                "ci/run.py":
                    "import subprocess\nsubprocess.run(command)\nsubprocess.run(['node', 'tools/py.mjs'])\n",
                "ci/run.sh": '#!/bin/sh\n"$RUNNER"\nnode tools/sh.mjs\n',
                "engine/unsupported.js": "export type Result = string;\n",
                ".gitea/workflows/check.yml":
                    "jobs:\n  check:\n    steps:\n      - run: $RUNNER\n      - shell: pwsh\n        run: Write-Output hello\n      - working-directory: ${{ inputs.directory }}\n        run: node tools/orphan.mjs\n      - run: node tools/ci.mjs\n",
                ".github/workflows/broken.yml": "jobs: [\n",
                ".github/workflows/alias.yml": "jobs: *absent\n",
                "tools/js.mjs": program,
                "tools/py.mjs": program,
                "tools/sh.mjs": program,
                "tools/ci.mjs": program,
                "tools/orphan.mjs": program,
            },
        );
        expect(checkRunnableDocumentation({ root })).toEqual([
            expect.objectContaining({
                file: path.join(root, "tools/orphan.mjs"),
                message: expect.stringContaining("has no npm"),
            }),
        ]);
    });

    it("retains static coverage and dead-reference errors in excepted programs", () => {
        const root = fixture(
            {},
            {
                "tools/dispatch.mjs":
                    "import {spawnSync} from 'node:child_process';\nspawnSync(process.env.RUNNER);\nspawnSync('node', ['tools/child.mjs']);\nspawnSync('node', ['tools/missing.mjs']);\n",
                "tools/child.mjs": program,
            },
        );
        const exceptions = excepting(
            {
                rule: "commands.program-unresolved",
                address: "tools/dispatch.mjs",
                reason: "The operator selects the executable.",
            },
            {
                rule: "commands.program-unreferenced",
                address: "tools/dispatch.mjs",
                reason: "The operator runs the dispatcher directly.",
            },
        );
        expect(checkRunnableDocumentation({ root, exceptions: exceptions.stage })).toEqual([
            expect.objectContaining({
                file: path.join(root, "tools/dispatch.mjs"),
                line: 4,
                rule: "commands.referenced-program-missing",
                message: 'referenced program "tools/missing.mjs" does not exist',
            }),
        ]);
        expect(audited(exceptions)).toEqual([]);
    });

    it("reports undocumented npm commands with dynamic executables", () => {
        const root = fixture({ launch: "$RUNNER tools/child.mjs" }, { "tools/child.mjs": program });
        const findings = checkRunnableDocumentation({ root });
        expect(messages(findings)).toEqual([
            "cannot resolve executable target; document the script or add an exception",
            'npm script "launch" needs a command declaration or an exception',
            "runnable program has no npm, workflow, hook, source, or command declaration reference",
        ]);
        expect(checkRunnableDocumentation({ root, commands: documented("launch") })).toEqual([
            expect.objectContaining({
                file: path.join(root, "tools/child.mjs"),
                message: expect.stringContaining("has no npm"),
            }),
        ]);
    });

    it.each([
        '[[ "$CANDIDATE_SHA" =~ ^[0-9a-f]{40}$ ]]',
        '[[ "$value" =~ ^(npm|node){1,2}$ ]]',
        '[[ "$value" == "npm run hidden" || "$value" == "node tools/orphan.mjs" ]]',
        '[[ "$value" =~ ^(one|two)$ &&\n "$other" == three ]]',
        '[[ "$value" == "]]" ]]',
        "[[ '$(' == '$(' && '`' == '`' ]]",
        '[[ "\\$(npm run hidden)" == "\\`literal\\`" ]]',
    ])("keeps Bash condition operands separate from commands: %s", (condition) => {
        const root = fixture(
            { hidden: "echo hidden", branch: "echo branch", fallback: "echo fallback" },
            {
                "ci/check.sh":
                    `#!/usr/bin/env bash\nif ${condition}; then npm run branch; ` +
                    "else npm run fallback; fi\nnode tools/child.mjs\n",
                "tools/child.mjs": program,
                "tools/orphan.mjs": program,
            },
        );
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "hidden" needs a command declaration or an exception',
            "runnable program has no npm, workflow, hook, source, or command declaration reference",
        ]);
    });

    it.each([
        '[[ "$(npm run hidden)" == yes ]]',
        "[[ $(npm run hidden) == yes ]]",
        '[[ "`npm run hidden`" == yes ]]',
        '[[ "$value" =~ $(npm run hidden) ]]',
        "[[ -r <(npm run hidden) ]]",
    ])("refuses executable substitutions in Bash conditions: %s", (condition) => {
        const root = fixture(
            { hidden: "echo hidden", branch: "echo branch" },
            {
                "tools/check.sh": `#!/usr/bin/env bash\n${condition} && npm run branch\n`,
            },
        );
        const findings = checkRunnableDocumentation({
            root,
            commands: [{ name: "check", file: "tools/check.sh" }],
        });
        expect(findings).toEqual([
            expect.objectContaining({
                message: 'npm script "hidden" needs a command declaration or an exception',
            }),
            expect.objectContaining({
                file: path.join(root, "tools/check.sh"),
                line: 2,
                column: 1,
                message: "cannot resolve shell condition substitution; add an exception",
            }),
        ]);
    });

    it("retains dynamic-target failures and conditional branch references", () => {
        const root = fixture(
            { condition: "echo condition", branch: "echo branch", fallback: "echo fallback" },
            {
                "tools/check.sh":
                    '#!/usr/bin/env bash\nif npm run condition; then "$RUNNER"; ' +
                    'elif [[ "$value" =~ ^x{2}$ ]]; then npm run branch; ' +
                    'else npm run fallback; fi\n[[ "$value" == yes ]] && "$OTHER"\n',
            },
        );
        expect(
            messages(
                checkRunnableDocumentation({
                    root,
                    commands: [{ name: "check", file: "tools/check.sh" }],
                }),
            ),
        ).toEqual([
            "cannot resolve executable target; add an exception",
            "cannot resolve executable target; add an exception",
        ]);
    });

    it("refuses an unterminated Bash condition", () => {
        const root = fixture({}, { "tools/check.sh": '#!/usr/bin/env bash\n[[ "$value" == yes\n' });
        expect(
            messages(
                checkRunnableDocumentation({
                    root,
                    commands: [{ name: "check", file: "tools/check.sh" }],
                }),
            ),
        ).toEqual(["cannot resolve shell condition boundary; add an exception"]);
    });

    it.each(["while", "until"])("retains commands around a %s condition", (keyword) => {
        const root = fixture(
            { body: "echo body", after: "echo after" },
            {
                "ci/check.sh":
                    `#!/usr/bin/env bash\n${keyword} [[ "$value" =~ ^x{2}$ ]]; ` +
                    "do npm run body; done\nnpm run after\n",
            },
        );
        expect(checkRunnableDocumentation({ root })).toEqual([]);
    });

    it("keeps regex conditions inside npm commands without losing internal script edges", () => {
        const root = fixture({
            check: '[[ "$CANDIDATE_SHA" =~ ^[0-9a-f]{40}$ ]] && npm run part',
            part: "echo part",
        });
        expect(checkRunnableDocumentation({ root, commands: documented("check") })).toEqual([]);
    });

    it.each([
        ["object", "({run: () => CALL})"],
        ["array", "[() => CALL]"],
        ["function", "function run() { CALL; }"],
        ["arrow expression", "() => CALL"],
        ["arrow block", "() => { CALL; }"],
        ["class", "class { run() { CALL; } }"],
    ])("follows references inside an arrow returning a %s", (_shape, expression) => {
        const root = fixture(
            { referenced: "echo referenced", undocumented: "echo undocumented" },
            {
                "tools/config.mjs":
                    "import {execSync} from 'node:child_process';\nexport default () => " +
                    expression.replace(
                        "CALL",
                        "execSync('npm run referenced && node tools/child.mjs')",
                    ) +
                    ";\n",
                "tools/child.mjs": program,
                "tools/orphan.mjs": program,
            },
        );
        const findings = checkRunnableDocumentation({ root });
        expect(findings).toEqual([
            expect.objectContaining({
                file: path.join(root, "package.json"),
                message: 'npm script "undocumented" needs a command declaration or an exception',
            }),
            expect.objectContaining({
                file: path.join(root, "tools/orphan.mjs"),
                message:
                    "runnable program has no npm, workflow, hook, source, or command declaration reference",
            }),
        ]);
    });

    it.each([
        "(execSync) => execSync('npm run hidden')",
        "function (execSync) { execSync('npm run hidden'); }",
        "() => { const execSync = () => {}; execSync('npm run hidden'); }",
    ])("keeps nested bindings local in a returned function: %s", (expression) => {
        const root = fixture(
            { hidden: "echo hidden", referenced: "echo referenced" },
            {
                "tools/config.mjs":
                    "import {execSync} from 'node:child_process';\n" +
                    `export const shadowed = () => ${expression};\n` +
                    "export const actual = () => () => execSync('npm run referenced');\n",
            },
        );
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "hidden" needs a command declaration or an exception',
        ]);
    });

    it("reports dynamic process targets inside returned functions in a main program", () => {
        const root = fixture(
            {},
            {
                "tools/main.mjs":
                    "#!/usr/bin/env node\nimport {execSync} from 'node:child_process';\n" +
                    "export default () => () => execSync(process.argv[2]);\n",
            },
        );
        expect(
            checkRunnableDocumentation({
                root,
                commands: [{ name: "main", file: "tools/main.mjs" }],
            }),
        ).toEqual([
            expect.objectContaining({
                file: path.join(root, "tools/main.mjs"),
                line: 3,
                severity: "error",
                message: "cannot resolve child-process target; add an exception",
            }),
        ]);
    });

    it("exempts dynamic helper libraries while requiring a reason for genuine main programs", () => {
        const files = {
            "scripts/helper.mjs":
                "import {spawnSync} from 'node:child_process';\nexport function run(file) { spawnSync('node', [file]); }\n",
            "tools/helper.py": "import subprocess\ndef run(args):\n    subprocess.run(args)\n",
            "utils/helper.sh": 'run() {\n    node "$target"\n}\n',
        };
        const root = fixture({}, files);
        expect(checkRunnableDocumentation({ root })).toEqual([]);
        for (const [name, source] of Object.entries(files)) {
            const interpreter =
                name.endsWith(".mjs") ? "node"
                : name.endsWith(".py") ? "python3"
                : "sh";
            fs.writeFileSync(path.join(root, name), `#!/usr/bin/env ${interpreter}\n${source}`);
        }
        const commands = Object.keys(files).map((file) => ({ name: file, file }));
        const findings = checkRunnableDocumentation({ root, commands });
        expect(findings).toHaveLength(3);
        expect(findings.every((finding) => finding.message.includes("cannot resolve"))).toBe(true);
    });

    it("retains supported literal references from JS, Python, and shell helper libraries", () => {
        const root = fixture(
            {},
            {
                "scripts/helper.mjs":
                    "import {execSync} from 'node:child_process';\nexport function run() { execSync('node js.mjs', {cwd: 'tools'}); }\n",
                "scripts/helper.py":
                    "import subprocess\ndef run():\n    subprocess.run(['node', 'py.mjs'], cwd='tools')\n",
                "scripts/helper.sh": "run() {\n    node tools/sh.mjs\n}\n",
                "tools/js.mjs": program,
                "tools/py.mjs": program,
                "tools/sh.mjs": program,
            },
        );
        expect(checkRunnableDocumentation({ root })).toEqual([]);
    });

    it("does not require exceptions for dynamic module and cwd helpers or invent their edges", () => {
        const root = fixture(
            { hidden: "echo public" },
            {
                "scripts/helper.mjs":
                    "import {execSync} from 'node:child_process';\nexport function run(dir, file) { execSync('npm run hidden', {cwd: dir}); return import(file); }\n",
                "scripts/helper.py":
                    "import subprocess\ndef run(dir):\n    subprocess.run('npm run hidden', shell=True, cwd=dir)\n",
                "scripts/helper.sh": 'run() {\n    cd "$target"\n    npm run hidden\n}\n',
            },
        );
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "hidden" needs a command declaration or an exception',
        ]);
    });

    it.each(["exec", "execSync", "fork", "spawn", "spawnSync", "execFile", "execFileSync"])(
        "resolves %s working directories before crediting programs",
        (operation) => {
            const command =
                operation === "fork" ? "'child.mjs'"
                : operation.startsWith("exec") && !operation.startsWith("execFile") ?
                    "'node child.mjs'"
                :   "'node', ['child.mjs']";
            const root = fixture(
                {},
                {
                    "scripts/main.mjs": `import {${operation}} from 'node:child_process';\n${operation}(${command}, {cwd: 'tools'});\n`,
                    "tools/child.mjs": program,
                    "scripts/child.mjs": program,
                },
            );
            const commands = [{ name: "main", file: "scripts/main.mjs" }];
            const findings = checkRunnableDocumentation({ root, commands });
            expect(findings.map((finding) => path.relative(root, finding.file))).toEqual([
                "scripts/child.mjs",
            ]);
            expect(findings[0].message).toContain("no npm");
        },
    );

    it.each(["exec", "execSync", "fork", "spawn", "spawnSync", "execFile", "execFileSync"])(
        "rejects a dynamic %s cwd without crediting a root fallback",
        (operation) => {
            const command =
                operation === "fork" ? "'tools/child.mjs'"
                : operation.startsWith("exec") && !operation.startsWith("execFile") ?
                    "'node tools/child.mjs'"
                :   "'node', ['tools/child.mjs']";
            const root = fixture(
                {},
                {
                    "scripts/main.mjs": `import {${operation}} from 'node:child_process';\n${operation}(${command}, {cwd: process.env.DIR});\n`,
                    "tools/child.mjs": program,
                },
            );
            const findings = checkRunnableDocumentation({
                root,
                commands: [{ name: "main", file: "scripts/main.mjs" }],
            });
            expect(findings).toHaveLength(2);
            expect(messages(findings).join("\n")).toContain(
                "cannot resolve child-process working directory",
            );
            expect(
                findings.find((finding) => finding.file.endsWith("tools/child.mjs"))?.message,
            ).toContain("no npm");
        },
    );

    it.each([false, true])("uses shell syntax for JS processes only with shell=%s", (shell) => {
        const root = fixture(
            { hidden: "echo public" },
            {
                "scripts/main.mjs": `import {spawnSync} from 'node:child_process';\nspawnSync('if npm run hidden; then true; fi', [], {shell: ${shell}});\n`,
            },
        );
        const findings = checkRunnableDocumentation({
            root,
            commands: [{ name: "main", file: "scripts/main.mjs" }],
        });
        if (shell) expect(findings).toEqual([]);
        else
            expect(messages(findings)).toEqual([
                'npm script "hidden" needs a command declaration or an exception',
            ]);
    });

    it("rejects opaque JS options and honors explicit root cwd", () => {
        const root = fixture(
            {},
            {
                "scripts/main.mjs":
                    "import {execSync} from 'node:child_process';\nexecSync('node tools/child.mjs', {cwd: '.'});\nexecSync('node tools/other.mjs', options);\n",
                "tools/child.mjs": program,
                "tools/other.mjs": program,
            },
        );
        const findings = checkRunnableDocumentation({
            root,
            commands: [{ name: "main", file: "scripts/main.mjs" }],
        });
        expect(findings).toHaveLength(2);
        expect(messages(findings).join("\n")).toContain("cannot resolve child-process options");
        expect(findings.some((finding) => finding.file.endsWith("tools/child.mjs"))).toBe(false);
    });

    it.each(["False", "True"])("honors Python cwd with shell=%s", (shell) => {
        const argument = shell === "True" ? "'node child.mjs'" : "['node', 'child.mjs']";
        const root = fixture(
            {},
            {
                "scripts/main.py": `import subprocess\nsubprocess.run(${argument}, shell=${shell}, cwd='tools')\n`,
                "tools/child.mjs": program,
                "scripts/child.mjs": program,
            },
        );
        expect(
            checkRunnableDocumentation({
                root,
                commands: [{ name: "main", file: "scripts/main.py" }],
            }).map((finding) => path.relative(root, finding.file)),
        ).toEqual(["scripts/child.mjs"]);
    });

    it("rejects dynamic Python cwd and shell options without crediting a fallback", () => {
        const root = fixture(
            { hidden: "echo public" },
            {
                "scripts/main.py":
                    "import subprocess\nsubprocess.run(['node', 'tools/child.mjs'], cwd=directory)\nsubprocess.run('npm run hidden', shell=enabled)\n",
                "tools/child.mjs": program,
            },
        );
        const findings = checkRunnableDocumentation({
            root,
            commands: [{ name: "main", file: "scripts/main.py" }],
        });
        expect(findings).toHaveLength(4);
        expect(messages(findings).join("\n")).toContain(
            "cannot resolve Python process working directory",
        );
        expect(messages(findings).join("\n")).toContain(
            "cannot resolve Python process shell option",
        );
        expect(messages(findings).join("\n")).toContain('npm script "hidden" needs');
    });

    it.each([
        ["subprocess.run('npm run hidden')", false],
        ["subprocess.run('npm run hidden', shell=False)", false],
        ["subprocess.run('npm run hidden', shell=True)", true],
        ["subprocess.run(['npm', 'run', 'hidden'])", true],
        ["subprocess.run(['if', 'npm', 'run', 'hidden'])", false],
        ["subprocess.run(['npm', 'run', 'hidden'], shell=True)", false],
        ["subprocess.run(['npm run hidden', 'ignored'], shell=True)", true],
        ["os.system('npm run hidden')", true],
    ])("respects Python process argument semantics: %s", (call, invoked) => {
        const root = fixture(
            { hidden: "echo public" },
            {
                "scripts/main.py": `import subprocess\nimport os\n${call}\n`,
            },
        );
        const findings = checkRunnableDocumentation({
            root,
            commands: [{ name: "main", file: "scripts/main.py" }],
        });
        if (invoked) expect(findings).toEqual([]);
        else
            expect(messages(findings)).toEqual([
                'npm script "hidden" needs a command declaration or an exception',
            ]);
    });

    it("retains Python single-executable paths and ignores words inside non-shell executable names", () => {
        const root = fixture(
            {},
            {
                "scripts/main.py":
                    "import subprocess\nsubprocess.run('./tools/direct.py', cwd='.')\nsubprocess.run('echo node tools/orphan.mjs')\n",
                "tools/direct.py": "#!/usr/bin/env python3\nprint('direct')\n",
                "tools/orphan.mjs": program,
            },
        );
        expect(
            checkRunnableDocumentation({
                root,
                commands: [{ name: "main", file: "scripts/main.py" }],
            }).map((finding) => path.relative(root, finding.file)),
        ).toEqual(["tools/orphan.mjs"]);
    });

    it("resolves npm's package from a child cwd without crediting a nested package's script", () => {
        const root = fixture(
            { hidden: "echo public" },
            {
                "scripts/main.mjs":
                    "import {execSync} from 'node:child_process';\nexecSync('npm run hidden', {cwd: 'tools'});\n",
                "scripts/main.py":
                    "import subprocess\nsubprocess.run(['npm', 'run', 'hidden'], cwd='tools')\n",
                "tools/data.json": "{}\n",
            },
        );
        const commands = ["scripts/main.mjs", "scripts/main.py"].map((file) => ({
            name: file,
            file,
        }));
        expect(checkRunnableDocumentation({ root, commands })).toEqual([]);
        fs.writeFileSync(
            path.join(root, "tools/package.json"),
            JSON.stringify({ scripts: { hidden: "echo nested" } }),
        );
        expect(messages(checkRunnableDocumentation({ root, commands }))).toEqual([
            'npm script "hidden" needs a command declaration or an exception',
        ]);
    });

    it("locates a public script's key in package.json and accepts a declaration", () => {
        const root = fixture({ inspect: "node -e 'console.log(1)'" });
        expect(checkRunnableDocumentation({ root })).toEqual([
            {
                file: path.join(root, "package.json"),
                line: 3,
                column: 5,
                severity: "error",
                rule: "commands.script-undeclared",
                message: 'npm script "inspect" needs a command declaration or an exception',
            },
        ]);
        expect(checkRunnableDocumentation({ root, commands: documented("inspect") })).toEqual([]);
    });

    it("retains the public aggregate while accepting its internal substeps", () => {
        const root = fixture(
            {
                build: "run-s --print-label build:one build:two",
                "build:one": "node scripts/one.mjs",
                "build:two": "node scripts/two.mjs",
            },
            { "scripts/one.mjs": program, "scripts/two.mjs": program },
        );
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "build" needs a command declaration or an exception',
        ]);
        expect(checkRunnableDocumentation({ root, commands: documented("build") })).toEqual([]);
    });

    it("requires documentation for an aggregate even when another npm script calls it", () => {
        const root = fixture({
            check: "npm run lint",
            lint: "run-p lint:a lint:b",
            "lint:a": "echo a",
            "lint:b": "echo b",
        });
        expect(
            messages(checkRunnableDocumentation({ root, commands: documented("check") })),
        ).toEqual(['npm script "lint" needs a command declaration or an exception']);
        expect(checkRunnableDocumentation({ root, commands: documented("check", "lint") })).toEqual(
            [],
        );
    });

    it("does not let an unrooted cycle or self-reference hide npm scripts", () => {
        const root = fixture({ a: "npm run b", b: "npm run a", self: "npm run self" });
        expect(checkRunnableDocumentation({ root })).toHaveLength(3);
        expect(checkRunnableDocumentation({ root, commands: documented("a", "self") })).toEqual([]);
    });

    it("recognizes lifecycle hooks, npm aliases, prefix, and npm-run-all patterns", () => {
        const root = fixture({
            prepare: "npm --prefix . run setup",
            setup: "npm test",
            test: "vitest run",
            preinspect: "echo pre",
            inspect: "npm-run-all -p --max-parallel 2 'part:*'",
            "part:a": "echo a",
            "part:b": "echo b",
        });
        expect(checkRunnableDocumentation({ root, commands: documented("inspect") })).toEqual([]);
    });

    it("uses workflow run fields and hook commands, not workflow text or shell comments", () => {
        const root = fixture(
            { ci: "echo ci", hook: "echo hook", mentioned: "echo public" },
            {
                ".gitea/workflows/check.yml":
                    "name: npm run mentioned\njobs:\n  check:\n    steps:\n      - name: npm run mentioned\n        run: npm run ci\n",
                ".githooks/pre-commit":
                    "#!/bin/sh\n# npm run mentioned\nnpm run hook\necho 'npm run mentioned'\n",
            },
        );
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "mentioned" needs a command declaration or an exception',
        ]);
    });

    it("resolves workflow working directories without crediting another package's npm scripts", () => {
        const root = fixture(
            { same: "echo public" },
            {
                "scripts/task.mjs": program,
                "other/package.json": '{"scripts":{"same":"echo foreign"}}',
                ".github/workflows/check.yaml":
                    "jobs:\n  check:\n    defaults:\n      run:\n        working-directory: scripts\n    steps:\n      - run: node task.mjs\n      - run: npm --prefix ../other run same\n",
            },
        );
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "same" needs a command declaration or an exception',
        ]);
    });

    it("reports main entries and ignores helper libraries, tests, and data files", () => {
        const root = fixture(
            {},
            {
                "utils/orphan.mjs": "// module\n\nmain();\nfunction main() {}\n",
                "tools/main.py": 'if __name__ == "__main__":\n    print("run")\n',
                "scripts/helper.mjs": "export function helper() { console.log('library'); }\n",
                "scripts/helper.py": "def helper():\n    print('library')\n",
                "scripts/task.test.mjs": program,
                "tools/tests/fixture.py": "#!/usr/bin/env python3\nprint('test')\n",
                "tools/data.json": "{}\n",
            },
        );
        expect(
            checkRunnableDocumentation({ root }).map(({ file, line, column }) => [
                path.relative(root, file),
                line,
                column,
            ]),
        ).toEqual([
            ["tools/main.py", 1, 1],
            ["utils/orphan.mjs", 3, 1],
        ]);
    });

    it("accepts explicit program declarations and rejects missing declarations' targets", () => {
        const root = fixture({}, { "scripts/one.mjs": program });
        expect(checkRunnableDocumentation({ root })).toHaveLength(1);
        const commands = [
            {
                name: "node scripts/one.mjs",
                file: "scripts/one.mjs",
                source: { file: "CONTRIBUTING.md", line: 8, column: 3 },
            },
        ];
        expect(checkRunnableDocumentation({ root, commands })).toEqual([]);
        const findings = checkRunnableDocumentation({
            root,
            commands: [
                ...commands,
                ...documented("absent"),
                { ...commands[0], file: "scripts/absent.mjs" },
            ],
        });
        expect(findings).toHaveLength(2);
        expect(findings.every((f) => f.message.includes("does not exist"))).toBe(true);
    });

    it("follows literal AST imports and child processes without treating strings as references", () => {
        const root = fixture(
            { start: "node scripts/start.mjs" },
            {
                "scripts/start.mjs":
                    "import './imported.mjs';\nimport { spawnSync as run } from 'node:child_process';\nrun(process.execPath, ['scripts/child.mjs']);\nconsole.log('node scripts/orphan.mjs');\n",
                "scripts/imported.mjs": program,
                "scripts/child.mjs": program,
                "scripts/orphan.mjs": program,
            },
        );
        const findings = checkRunnableDocumentation({ root, commands: documented("start") });
        expect(findings).toHaveLength(1);
        expect(findings[0].file).toBe(path.join(root, "scripts/orphan.mjs"));
    });

    it("resolves source-relative Node URLs and shell source commands", () => {
        const root = fixture(
            { start: "node scripts/start.mjs && sh tools/start.sh" },
            {
                "scripts/start.mjs":
                    "import {spawnSync} from 'node:child_process';\nspawnSync(process.execPath, [new URL('./child.mjs', import.meta.url)]);\n",
                "scripts/child.mjs": program,
                "tools/start.sh": "#!/bin/sh\n. ./tools/helper.sh\npython3 ./utils/check.py\n",
                "tools/helper.sh": "echo sourced\n",
                "utils/check.py": "#!/usr/bin/env python3\nprint('check')\n",
            },
        );
        expect(checkRunnableDocumentation({ root, commands: documented("start") })).toEqual([]);
    });

    it("reads Python imports and literal subprocess calls without mining strings", () => {
        const root = fixture(
            { start: "python3 tools/start.py" },
            {
                "tools/start.py":
                    "import subprocess\nfrom helper import run\nsubprocess.run(['node', 'scripts/child.mjs'])\nprint('node scripts/orphan.mjs')\n",
                "tools/helper.py": "def run():\n    return 1\n",
                "scripts/child.mjs": program,
                "scripts/orphan.mjs": program,
            },
        );
        const findings = checkRunnableDocumentation({ root, commands: documented("start") });
        expect(findings.map((f) => path.relative(root, f.file))).toEqual(["scripts/orphan.mjs"]);
    });

    it("requires a README in each populated contrib directory, exempting its programs", () => {
        const root = fixture(
            {},
            { "scripts/contrib/task.rb": "puts 'run'\n", "contrib/data.txt": "one-off\n" },
        );
        expect(
            checkRunnableDocumentation({ root }).map((f) => [
                path.relative(root, f.file),
                f.line,
                f.column,
            ]),
        ).toEqual([
            ["contrib", undefined, undefined],
            ["scripts/contrib", undefined, undefined],
        ]);
        fs.writeFileSync(path.join(root, "scripts/contrib/README.md"), "# Tools\n");
        fs.writeFileSync(path.join(root, "contrib/README"), "Tools\n");
        fs.mkdirSync(path.join(root, "tools/contrib"), { recursive: true });
        expect(checkRunnableDocumentation({ root })).toEqual([]);
    });

    it("honors reasoned exceptions and audits the ones that match nothing or suppress nothing", () => {
        const root = fixture(
            { release: "node scripts/one.mjs" },
            { "scripts/one.mjs": program, "docs/page.md": "# Page\n" },
        );
        const used = excepting({
            rule: "commands.script-undeclared",
            address: "release",
            reason: "Maintainer release entry.",
        });
        expect(checkRunnableDocumentation({ root, exceptions: used.stage })).toEqual([]);
        expect(audited(used)).toEqual([]);
        const dead = excepting(
            { rule: "commands.script-undeclared", address: "typo", reason: "Maintenance." },
            { rule: "commands.script-undeclared", address: "release", reason: "Documented." },
            { rule: "commands.program-unreferenced", address: "missing.mjs", reason: "Gone." },
            { rule: "commands.program-unreferenced", address: "docs/page.md", reason: "Prose." },
        );
        expect(
            checkRunnableDocumentation({
                root,
                commands: documented("release"),
                exceptions: dead.stage,
            }),
        ).toEqual([]);
        expect(audited(dead)).toEqual([
            'config.exception-unmatched: exception "typo" matches no npm script',
            'config.exception-unused: unused exception for commands.script-undeclared at "release"',
            'config.exception-unmatched: exception "missing.mjs" matches no repository file',
            'config.exception-unused: unused exception for commands.program-unreferenced at "docs/page.md"',
        ]);
    });

    it("lets one excepted script reach the scripts it runs", () => {
        const root = fixture({ release: "npm run pack", pack: "npm run release" });
        expect(messages(checkRunnableDocumentation({ root }))).toEqual([
            'npm script "release" needs a command declaration or an exception',
            'npm script "pack" needs a command declaration or an exception',
        ]);
        const exceptions = excepting({
            rule: "commands.script-undeclared",
            address: "rel*",
            reason: "Maintainer release entry.",
        });
        expect(checkRunnableDocumentation({ root, exceptions: exceptions.stage })).toEqual([]);
        expect(exceptions.report().summary).toEqual([
            "Exception commands.script-undeclared at rel* suppressed 1 finding(s).",
            "Exceptions suppressed 1 finding(s) in total.",
        ]);
    });

    it("refuses an address that is not a pattern of the rule's subject", () => {
        expect(() =>
            excepting({
                rule: "commands.program-unreferenced",
                address: "../outside.mjs",
                reason: "Outside the repository.",
            }),
        ).toThrow(/invalid address pattern/);
    });

    it("honors documented dynamic scripts and requires exceptions for unsupported programs", () => {
        const root = fixture(
            { inspect: 'node "$PROGRAM"' },
            { "tools/inspect.rb": "puts 'inspect'\n" },
        );
        expect(checkRunnableDocumentation({ root, commands: documented("inspect") })).toEqual([
            expect.objectContaining({
                file: path.join(root, "tools/inspect.rb"),
                message: expect.stringContaining("cannot classify"),
            }),
        ]);
        const exceptions = excepting(
            {
                rule: "commands.script-undeclared",
                address: "inspect",
                reason: "A maintainer entry point.",
            },
            {
                rule: "commands.script-unresolved",
                address: "inspect",
                reason: "PROGRAM is selected by the maintainer.",
            },
            {
                rule: "commands.program-unclassified",
                address: "tools/inspect.rb",
                reason: "Ruby maintenance utility.",
            },
        );
        expect(checkRunnableDocumentation({ root, exceptions: exceptions.stage })).toEqual([]);
        expect(audited(exceptions)).toEqual([]);
    });

    it("does not credit computed npm targets and reports unmatched npm-run-all patterns", () => {
        const root = fixture({ public: 'npm run "$TARGET"', other: "run-s absent:*" });
        const findings = checkRunnableDocumentation({
            root,
            commands: documented("public", "other"),
        });
        expect(findings).toHaveLength(1);
        expect(messages(findings).join("\n")).toContain("matches no npm script");
    });

    it("reports referenced missing programs and malformed JavaScript at their source", () => {
        const root = fixture(
            { start: "node scripts/missing.mjs" },
            { "utils/broken.mjs": "const = ;\n" },
        );
        const findings = checkRunnableDocumentation({ root, commands: documented("start") });
        expect(findings).toHaveLength(2);
        expect(findings[0]).toMatchObject({
            file: path.join(root, "package.json"),
            line: 3,
            column: 5,
        });
        expect(findings[1]).toMatchObject({
            file: path.join(root, "utils/broken.mjs"),
            line: 1,
            column: 7,
        });
    });

    it("does not mutate caller-owned declarations or package data", () => {
        const root = fixture({ inspect: "echo inspect" });
        const packageJson = Object.freeze({ scripts: Object.freeze({ inspect: "echo inspect" }) });
        const commands = Object.freeze(documented("inspect").map(Object.freeze));
        expect(checkRunnableDocumentation({ root, packageJson, commands })).toEqual([]);
    });

    it("keeps CommonJS and shell function libraries out of runnable candidates", () => {
        const root = fixture(
            {},
            {
                "scripts/library.cjs": "module.exports = {run() { console.log('library'); }};\n",
                "tools/library.sh": 'message=hello\nhelper() {\n  echo "$message"\n}\n',
                "tools/runner.sh": "# launch\n\nhelper() { echo run; }\nhelper\n",
            },
        );
        expect(checkRunnableDocumentation({ root })).toEqual([
            {
                file: path.join(root, "tools/runner.sh"),
                line: 4,
                column: 1,
                severity: "error",
                rule: "commands.program-unreferenced",
                message:
                    "runnable program has no npm, workflow, hook, source, or command declaration reference",
            },
        ]);
    });

    it("does not credit command-shaped here-document data or a self-import", () => {
        const root = fixture(
            { inspect: "echo inspect" },
            {
                ".githooks/pre-commit":
                    "#!/bin/sh\ncat <<'DOC'\nnpm run inspect\nnode scripts/orphan.mjs\nDOC\n",
                "scripts/orphan.mjs": "import './orphan.mjs';\nconsole.log('run');\n",
            },
        );
        expect(checkRunnableDocumentation({ root })).toHaveLength(2);
    });

    it("recognizes extensionless shebang programs and CommonJS extension resolution", () => {
        const root = fixture(
            { run: "node scripts/main" },
            {
                "scripts/main": "#!/usr/bin/env node\nimport './loaded.cjs';\n",
                "scripts/loaded.cjs": "require('./child');\n",
                "scripts/child.js": program,
            },
        );
        expect(checkRunnableDocumentation({ root, commands: documented("run") })).toEqual([]);
    });

    it("keeps a static process target when later arguments are dynamic", () => {
        const root = fixture(
            { run: "node scripts/main.mjs" },
            {
                "scripts/main.mjs":
                    "import {spawnSync} from 'node:child_process';\nspawnSync(process.execPath, ['scripts/child.mjs', ...process.argv.slice(2)]);\n",
                "scripts/child.mjs": program,
            },
        );
        expect(checkRunnableDocumentation({ root, commands: documented("run") })).toEqual([]);
    });

    it("does not treat a shadowed process function as an incoming reference", () => {
        const root = fixture(
            { run: "node scripts/main.mjs" },
            {
                "scripts/main.mjs":
                    "import {spawnSync} from 'node:child_process';\nfunction example(spawnSync) { spawnSync('node', ['scripts/orphan.mjs']); }\nconsole.log('entry');\n",
                "scripts/orphan.mjs": program,
            },
        );
        const findings = checkRunnableDocumentation({ root, commands: documented("run") });
        expect(findings.map((finding) => path.relative(root, finding.file))).toEqual([
            "scripts/orphan.mjs",
        ]);
    });

    it("supports prefix options after run and literal shell command bodies", () => {
        const root = fixture(
            { run: "npm run --prefix . part", part: "sh -c 'node scripts/child.mjs'" },
            {
                "scripts/child.mjs": program,
            },
        );
        expect(checkRunnableDocumentation({ root, commands: documented("run") })).toEqual([]);
    });

    it("raises nothing for data or unsupported workflow shells, so an exception for them is unused", () => {
        const root = fixture(
            {},
            {
                "scripts/data.json": "{}",
                ".github/workflows/check.yml":
                    "jobs:\n  check:\n    steps:\n      - shell: pwsh\n        run: Write-Output hello\n",
            },
        );
        expect(checkRunnableDocumentation({ root })).toEqual([]);
        const exceptions = excepting({
            rule: "commands.program-unreferenced",
            address: "scripts/data.json",
            reason: "Reference data.",
        });
        expect(checkRunnableDocumentation({ root, exceptions: exceptions.stage })).toEqual([]);
        expect(audited(exceptions)).toEqual([
            'config.exception-unused: unused exception for commands.program-unreferenced at "scripts/data.json"',
        ]);
    });
});
