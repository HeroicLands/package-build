/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

it("exposes SQL rule findings to a TypeScript consumer", () => {
    const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    const fixture = path.join(root, "tests/fixtures/sql-rule-consumer.mts");
    const program = ts.createProgram([fixture], {
        allowJs: true,
        checkJs: false,
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
    });
    expect(
        ts
            .getPreEmitDiagnostics(program)
            .filter((diagnostic) => diagnostic.file?.fileName === fixture)
            .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")),
    ).toEqual([]);
}, 30_000);
