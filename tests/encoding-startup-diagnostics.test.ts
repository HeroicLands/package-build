/*
 * This file is part of HeroicLands.
 * Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    loadPackConfig: vi.fn(),
    indexRecordsWithArtwork: vi.fn(),
    runContext: vi.fn(),
}));

vi.mock("../engine/pack-config.mjs", () => ({ loadPackConfig: mocks.loadPackConfig }));
vi.mock("../engine/art-index-input.mjs", () => ({
    indexRecordsWithArtwork: mocks.indexRecordsWithArtwork,
}));
vi.mock("../engine/content-scripts.mjs", () => ({ runContext: mocks.runContext }));

import { registerEncodingCommands } from "../bin/encoding-commands.mjs";

function encodeHandler() {
    const commands: any[] = [];
    const yargs = { command: (command: any) => (commands.push(command), yargs) };
    registerEncodingCommands(yargs as any);
    return commands.find((command) => command.command.startsWith("encode ")).handler;
}

describe("encoding startup diagnostics", () => {
    const oldExitCode = process.exitCode;

    afterEach(() => {
        process.exitCode = oldExitCode;
        vi.restoreAllMocks();
        vi.resetAllMocks();
    });

    it("reports the non-enumerable message of a thrown Error", async () => {
        const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
        mocks.loadPackConfig.mockImplementation(() => {
            throw Object.assign(new Error("configuration is invalid"), {
                file: "package-build.config.yaml",
                line: 4,
                rule: "config.invalid",
            });
        });

        await encodeHandler()({ enc: "example", text: ["a"] });

        expect(stderr).toHaveBeenCalledWith(
            "package-build.config.yaml:4: error: configuration is invalid [config.invalid]",
        );
        expect(process.exitCode).toBe(1);
    });

    it("reports every startup finding with its own source and rule", async () => {
        const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
        mocks.loadPackConfig.mockReturnValue({ contentPackage: "example" });
        mocks.indexRecordsWithArtwork.mockResolvedValue([]);
        mocks.runContext.mockReturnValue({
            encodingFindings: [
                { file: "first.md", line: 2, message: "first", rule: "encoding.first" },
                { file: "second.md", line: 3, message: "second", rule: "encoding.second" },
            ],
        });

        await encodeHandler()({ enc: "example", text: ["a"] });

        expect(stderr.mock.calls.map(([line]) => line)).toEqual([
            "first.md:2: error: first [encoding.first]",
            "second.md:3: error: second [encoding.second]",
        ]);
        expect(process.exitCode).toBe(1);
    });
});
