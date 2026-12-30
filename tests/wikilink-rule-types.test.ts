/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

it("publishes the rule code to typed link consumers", () => {
    const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "pb-wikilink-rule-types-"));
    try {
        const source = path.join(root, "engine/wikilinks.mjs");
        const emit = ts.createProgram([source, path.join(root, "engine/content-links.mjs")], {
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
                'import { resolveWikilinks, convertWikilinks } from "./engine/wikilinks.mjs";',
                'import { auditLinks, auditHomepageLinks } from "./engine/content-links.mjs";',
                'declare const scanned: ReturnType<typeof resolveWikilinks>["findings"][number];',
                'declare const converted: ReturnType<typeof convertWikilinks>["unresolved"][number];',
                'declare const audited: ReturnType<typeof auditLinks>["deadAddresses"][number];',
                "declare const homepage: ReturnType<typeof auditHomepageLinks>[number];",
                "const first: string = scanned.rule;",
                "const second: string = converted.rule;",
                "const position: number = scanned.offset;",
                "const third: string = audited.rule;",
                "const fourth: string = homepage.rule;",
                "const owner: string | undefined = audited.address;",
                "void [first, second, third, fourth, position, owner];",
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
