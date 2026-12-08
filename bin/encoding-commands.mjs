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
/** Language-aware encoding commands: a published definition, UTF-8 input and exact output. */
import fs from "node:fs";
import { encodeText, decodeText } from "../engine/encoding.mjs";
import { selectionSpans } from "../engine/lexical-selection.mjs";
import { encodeWithLanguage, decodeWithLanguage } from "../engine/encoding-language.mjs";
import { serializeLexicon } from "../engine/encoding-lexicon.mjs";
import { encodingAddress } from "../engine/encoding-notes.mjs";
import { readStdin } from "../engine/read-stdin.mjs";
import { emitDiagnostic } from "../engine/diagnostics.mjs";

/**
 * Report encoding findings with their source positions and rule codes.
 * @param {Array<{file?: string, line?: number, column?: number, severity?: "warning"|"error", message: string, rule?: string}>} findings - Findings to emit.
 * @param {string} file - Input path when a finding does not name a file.
 * @returns {void}
 */
export function reportEncodingFindings(findings, file) {
    for (const finding of findings) {
        emitDiagnostic({
            ...finding,
            message: finding.message,
            file: finding.file ?? file,
            severity: finding.severity ?? "error",
            rule: finding.rule ?? "encoding.conversion-failed",
        });
    }
}

/** Apply one of the conversion commands; all conversion is shared with the build. */
async function execute(direction, argv) {
    const strings = argv.text ?? [];
    if (
        !argv.enc ||
        (argv.in !== undefined && strings.length) ||
        (argv.in === undefined && strings.length !== 1)
    ) {
        console.error(
            `package-build ${direction}: --enc is required; give one string or --in <file|->`,
        );
        process.exitCode = 2;
        return;
    }
    let source = "<text>";
    try {
        let encoding, lexicon;
        if (argv.enc !== "default") {
            const [{ loadPackConfig }, { indexRecordsWithArtwork }, { runContext }] =
                await Promise.all([
                    import("../engine/pack-config.mjs"),
                    import("../engine/art-index-input.mjs"),
                    import("../engine/content-scripts.mjs"),
                ]);
            const config = loadPackConfig(),
                problems = [];
            const records = await indexRecordsWithArtwork({ config, problems });
            if (problems.length) {
                reportEncodingFindings(problems, source);
                process.exitCode = 1;
                return;
            }
            const context = runContext(config, records);
            if (context.encodingFindings?.length) {
                reportEncodingFindings(context.encodingFindings, source);
                process.exitCode = 1;
                return;
            }
            encoding =
                context.encodings.get(String(argv.enc)) ??
                context.encodings.get(encodingAddress(String(argv.enc), config.contentPackage));
            if (!encoding) throw new Error(`Encoding document \`${argv.enc}\` does not resolve`);
            lexicon = serializeLexicon(context.lexicons?.get(encoding.language));
        }
        source =
            argv.in === "-" ? "<stdin>"
            : argv.in === undefined ? "<text>"
            : String(argv.in);
        const input =
            argv.in === undefined ? String(strings[0])
            : argv.in === "-" ? await readStdin()
            : fs.readFileSync(String(argv.in), "utf8");
        let output;
        try {
            const selected =
                direction === "encode" &&
                selectionSpans(input).some((span) => span.attrs.some(([key]) => key === "sense"));
            const marked = lexicon?.data?.words?.some((word) => typeof word.sense === "string");
            if (!encoding) output = input;
            else if (!selected && !marked)
                output =
                    direction === "encode" ?
                        encodeText(encoding, input)
                    :   decodeText(encoding, input);
            else {
                const result =
                    direction === "encode" ?
                        encodeWithLanguage(encoding, input, { lexicon })
                    :   decodeWithLanguage(encoding, input, { lexicon });
                if (result.findings.length) {
                    reportEncodingFindings(result.findings, source);
                    process.exitCode = 1;
                    return;
                }
                output = result.text;
            }
        } catch (error) {
            error.file = source;
            throw error;
        }
        if (argv.out !== undefined) fs.writeFileSync(String(argv.out), output, "utf8");
        else process.stdout.write(output + (argv.in === undefined ? "\n" : ""));
    } catch (error) {
        reportEncodingFindings([error], source);
        process.exitCode = 1;
    }
}

/** Encode roman text through one explicitly selected encoding. */
function encodeCommand() {
    return {
        command: "encode [text..]",
        describe: "Encode roman text using an encoding document and its language lexicon",
        builder: (yargs) =>
            yargs
                .positional("text", {
                    type: "string",
                    array: true,
                    describe: "One input string; [chen]{sense=frost} selects a declared meaning",
                })
                .option("enc", {
                    type: "string",
                    requiresArg: true,
                    describe: "Required encoding document Address, or default",
                })
                .option("in", {
                    alias: "i",
                    type: "string",
                    requiresArg: true,
                    describe: "Read UTF-8 input from a file or - for stdin",
                })
                .option("out", {
                    alias: "o",
                    type: "string",
                    requiresArg: true,
                    describe: "Write the exact result to a file",
                }),
        handler: (argv) => execute("encode", argv),
    };
}

/** Decode code points through one explicitly selected encoding. */
function decodeCommand() {
    return {
        command: "decode [text..]",
        describe: "Decode code points using an encoding document and its language lexicon",
        builder: (yargs) =>
            yargs
                .positional("text", {
                    type: "string",
                    array: true,
                    describe: "One input string; declared meanings decode as [chen]{sense=frost}",
                })
                .option("enc", {
                    type: "string",
                    requiresArg: true,
                    describe: "Required encoding document Address, or default",
                })
                .option("in", {
                    alias: "i",
                    type: "string",
                    requiresArg: true,
                    describe: "Read UTF-8 input from a file or - for stdin",
                })
                .option("out", {
                    alias: "o",
                    type: "string",
                    requiresArg: true,
                    describe: "Write the exact result to a file",
                }),
        handler: (argv) => execute("decode", argv),
    };
}

/** Register the two conversion commands on the shared CLI. */
export function registerEncodingCommands(yargs) {
    return yargs.command(encodeCommand()).command(decodeCommand());
}
