/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

it("publishes the exception participant contract to strict consumers", () => {
    const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pb-exception-types-"));
    try {
        const source = path.join(root, "engine/frontmatter-lint.mjs");
        const emit = ts.createProgram([source], {
            allowJs: true,
            checkJs: false,
            declaration: true,
            emitDeclarationOnly: true,
            skipLibCheck: true,
            rootDir: root,
            outDir: temp,
            module: ts.ModuleKind.NodeNext,
            moduleResolution: ts.ModuleResolutionKind.NodeNext,
            target: ts.ScriptTarget.ES2022,
        });
        const result = emit.emit();
        expect(result.emitSkipped).toBe(false);
        expect(
            result.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
        ).toEqual([]);
        const fixture = path.join(temp, "consumer.mts");
        fs.writeFileSync(
            fixture,
            [
                'import { lintFrontmatter } from "./engine/frontmatter-lint.mjs";',
                'import type { ExceptionTracker } from "./engine/diagnostic-rules.mjs";',
                'import type { ExceptionStage } from "./engine/exception-run.mjs";',
                "const common = { supportsRule: (_rule: string) => true, registerNotes: (_addresses: string[]) => {}, registerSubjects: (_subject: string, _values: string[]) => {}, matches: (_finding: {rule: string; address?: string}) => false, suppress: (_finding: {rule: string; address?: string}) => false };",
                "const tracker: ExceptionTracker = { ...common, counts: () => [], audit: () => [] };",
                "const stage: ExceptionStage = { ...common, finish: () => {} };",
                "declare const index: Parameters<typeof lintFrontmatter>[0];",
                "declare const options: Parameters<typeof lintFrontmatter>[1];",
                "lintFrontmatter(index, { ...options, exceptionTracker: tracker });",
                "lintFrontmatter(index, { ...options, exceptionTracker: stage });",
                "// @ts-expect-error A participant must declare its supported rules.",
                "lintFrontmatter(index, { ...options, exceptionTracker: { registerNotes: common.registerNotes, suppress: common.suppress } });",
            ].join("\n"),
        );
        const consumer = ts.createProgram([fixture], {
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            types: [],
            module: ts.ModuleKind.NodeNext,
            moduleResolution: ts.ModuleResolutionKind.NodeNext,
            target: ts.ScriptTarget.ES2022,
        });
        expect(
            ts
                .getPreEmitDiagnostics(consumer)
                .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
        ).toEqual([]);
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
}, 30_000);
