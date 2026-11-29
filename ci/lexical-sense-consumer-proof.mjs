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
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import {
    CONSUMER_REF,
    CONSUMER_SHA,
    CONSUMER_TAG_OBJECT,
    FONT_INTEGRITY,
    requireReceipt,
    requireRetainedSource,
} from "./lexical-sense-proof-contract.mjs";

assert.equal(
    process.env.LEXICAL_SENSE_PROOF_REQUIRED,
    "1",
    "This proof requires its ordinary CI job",
);
assert.ok(process.env.RUNNER_TEMP, "RUNNER_TEMP is required");
const evidence = path.join(process.env.RUNNER_TEMP, "consumer-proof/lexical-sense-evidence");
fs.mkdirSync(evidence, { recursive: true });
const receiptPath = path.join(evidence, "receipt.json");
const mode = process.argv[2];
const sha = (value) => createHash("sha256").update(value).digest("hex");
const read = (file) => fs.readFileSync(file, "utf8");
const json = (file) => JSON.parse(read(file));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
let receipt =
    fs.existsSync(receiptPath) ?
        json(receiptPath)
    :   {
            status: "started",
            candidate: process.env.CANDIDATE_SHA,
            consumer: CONSUMER_SHA,
            assertions: {},
            commands: [],
            inputs: {},
            outputs: {},
        };
const save = () => write(receiptPath, receipt);
const passed = (name) => {
    receipt.assertions[name] = true;
    save();
};

try {
    assert.match(process.env.CANDIDATE_SHA ?? "", /^[0-9a-f]{40}$/);
    assert.equal(process.env.CONSUMER_SHA, CONSUMER_SHA);
    assert.equal(process.env.CONSUMER_REF, CONSUMER_REF);
    assert.equal(process.env.CONSUMER_TAG_OBJECT, CONSUMER_TAG_OBJECT);
    assert.equal(receipt.candidate, process.env.CANDIDATE_SHA);
    const retainedSource = requireRetainedSource(json(path.join(evidence, "source-ref.json")));
    if (mode === "receipt") {
        requireReceipt(receipt, process.env.CANDIDATE_SHA);
    } else {
        assert.ok(["prepare", "verify"].includes(mode), "Expected prepare, verify or receipt");
        assert.ok(process.argv[3], "The disposable consumer checkout is required");
        process.chdir(process.argv[3]);
        const root = process.cwd();
        const installed = path.join(root, "node_modules/@heroiclands/package-build");
        const fromCandidate = (file) => import(pathToFileURL(path.join(installed, file)).href);
        const fromConsumer = (file) => import(pathToFileURL(path.resolve(file)).href);
        assert.equal(
            execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
            CONSUMER_SHA,
        );
        assert.equal(
            execFileSync("git", ["rev-parse", "--verify", `${CONSUMER_REF}^{tag}`], {
                encoding: "utf8",
            }).trim(),
            retainedSource.tagObject,
        );
        assert.equal(
            execFileSync("git", ["rev-parse", "--verify", `${CONSUMER_REF}^{commit}`], {
                encoding: "utf8",
            }).trim(),
            retainedSource.commit,
        );
        if (mode === "prepare") {
            receipt.retainedSource = retainedSource;
            save();
        } else {
            requireRetainedSource(receipt.retainedSource);
        }
        const { notePath, noteFiles } = await fromConsumer("utils/note-index.mjs");
        const languageFile = notePath("skill-jurthatlng");
        const encodingFile = notePath("doc-jurttengchouenc");
        const tantsouFile = notePath("skill-tantsoulng");
        const guardFile = "utils/tantsou-core-vocabulary.test.mjs";
        const parse = (file) => {
            const raw = read(file);
            const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n)/);
            assert.ok(match, `${file}: frontmatter is required`);
            return { file, raw, fm: YAML.parse(match[1]), body: raw.slice(match[0].length), match };
        };
        const replaceOnce = (source, before, after) => {
            assert.equal(source.split(before).length, 2, `Expected one source fragment: ${before}`);
            return source.replace(before, after);
        };
        const command = (
            label,
            executable,
            args,
            { expected = 0, pattern, timeout = 300000 } = {},
        ) => {
            const log = path.join(evidence, `${label.replaceAll(/[^a-z0-9]+/gi, "-")}.log`);
            const fd = fs.openSync(log, "w");
            const result = spawnSync(executable, args, {
                cwd: root,
                env: process.env,
                stdio: ["ignore", fd, fd],
                timeout,
                killSignal: "SIGKILL",
            });
            fs.closeSync(fd);
            const entry = {
                label,
                executable,
                args,
                status: result.status,
                signal: result.signal,
                error: result.error?.message,
                log: path.basename(log),
                logSha256: sha(fs.readFileSync(log)),
                accepted: false,
            };
            receipt.commands.push(entry);
            save();
            assert.equal(result.error, undefined, `${label}: ${result.error?.message}`);
            assert.equal(result.status, expected, `${label}: see ${log}`);
            if (pattern) assert.match(read(log), pattern, label);
            entry.accepted = true;
            save();
            return read(log);
        };
        const withoutSelectedWords = (fm) => {
            const rest = structuredClone(fm);
            rest.data.words = rest.data.words.filter((word) => word.form !== "chen");
            return sha(JSON.stringify(rest));
        };
        const note = parse(languageFile);
        if (mode === "prepare") {
            assert.equal(receipt.status, "started");
            execFileSync("git", [
                "diff",
                "--exit-code",
                "HEAD",
                "--",
                "assets/content",
                "utils",
                "package-build.config.yaml",
            ]);
            assert.equal(
                execFileSync(
                    "git",
                    ["ls-files", "--others", "--exclude-standard", "--", "assets/content"],
                    { encoding: "utf8" },
                ),
                "",
            );
            passed("source-provenance");
            const archive = json(
                path.join(process.env.RUNNER_TEMP, "consumer-proof/installed-archive.json"),
            );
            assert.equal(archive.verified, true);
            receipt.archiveSha256 = sha(
                fs.readFileSync(path.join(process.env.RUNNER_TEMP, "consumer-proof/candidate.tgz")),
            );
            assert.equal(archive.archiveSha256, receipt.archiveSha256);
            passed("installed-candidate");
            const fontLock = json("package-lock.json").packages["node_modules/@heroiclands/fonts"];
            assert.equal(fontLock.version, "2.0.0");
            assert.equal(fontLock.integrity, FONT_INTEGRITY);
            assert.equal(json("node_modules/@heroiclands/fonts/package.json").version, "2.0.0");
            receipt.fonts = {
                version: fontLock.version,
                integrity: fontLock.integrity,
                manifestSha256: sha(fs.readFileSync("node_modules/@heroiclands/fonts/fonts.json")),
            };
            passed("font-provenance");
            const originalLock = path.join(
                process.env.RUNNER_TEMP,
                "consumer-proof/original-lock.json",
            );
            for (const [file, label] of [
                [originalLock, "original-lock.json"],
                ["package-lock.json", "installed-lock.json"],
                ["node_modules/@heroiclands/fonts/fonts.json", "fonts.json"],
            ]) {
                receipt.inputs[label] = sha(fs.readFileSync(file));
                fs.copyFileSync(file, path.join(evidence, label));
            }
            const originalFiles = Object.fromEntries(
                noteFiles().map((file) => [file, sha(fs.readFileSync(file))]),
            );
            write(path.join(evidence, "original-content.json"), originalFiles);
            for (const file of [
                languageFile,
                encodingFile,
                tantsouFile,
                guardFile,
                "package-build.config.yaml",
                notePath("doc-prnncthlrn"),
            ])
                receipt.inputs[file] = sha(fs.readFileSync(file));
            const combined = note.fm.data.words.filter((word) => word.form === "chen");
            assert.equal(combined.length, 1);
            const original = combined[0];
            assert.deepEqual(original, {
                form: "chen",
                class: "n",
                field: "Rank, house and office",
                gloss: "emperor; and also frost",
                source: { kind: "inherited" },
            });
            const tantsou = parse(tantsouFile).fm;
            const family = json("node_modules/@heroiclands/fonts/fonts.json").families.find(
                (item) => item.class === "hl-teng-chou",
            );
            assert.ok(family);
            const rationale = [];
            const entries = [
                ["emperor", "chen", "CHEN", "emperor, king"],
                ["frost", "chwen", "CHWEN", "frost"],
            ].map(([sense, form, code, gloss]) => {
                const cognates = tantsou.data.cognates.filter(
                    (item) =>
                        item.forms["skill-tantsoulng"] === form &&
                        item.forms["skill-jurthatlng"] === "chen",
                );
                assert.equal(cognates.length, 1);
                assert.equal(cognates[0].gloss, gloss);
                const words = tantsou.data.words.filter(
                    (word) => word.form === form && word.class === "n",
                );
                assert.equal(words.length, 1);
                assert.equal(words[0].gloss, gloss);
                const glyphs = family.codepoints.filter((item) => item.code === code);
                assert.equal(glyphs.length, 1);
                const text = String.fromCodePoint(
                    Number.parseInt(glyphs[0].codepoint.replace(/^U\+/, ""), 16),
                );
                assert.deepEqual(words[0].native, [{ text, enc: "tanttengchouenc" }]);
                rationale.push({ sense, cognate: cognates[0], word: words[0], glyph: glyphs[0] });
                return {
                    ...original,
                    sense,
                    gloss: sense,
                    field: sense === "frost" ? "Land, sea and sky" : original.field,
                    native: [{ text, enc: "jurttengchouenc" }],
                };
            });
            assert.notEqual(entries[0].native[0].text, entries[1].native[0].text);
            const document = YAML.parseDocument(note.match[1]);
            assert.equal(document.errors.length, 0);
            const words = document.getIn(["data", "words"], true).items;
            const at = words.findIndex((word) => word.get("form") === "chen");
            words.splice(at, 1, ...entries.map((entry) => document.createNode(entry)));
            fs.writeFileSync(
                languageFile,
                `---\n${document.toString()}---${note.match[2]}${note.body}`,
            );
            const encoding = parse(encodingFile);
            assert.equal(encoding.fm.data.language, "jurt");
            assert.equal(encoding.fm.data.font, "teng-chou");
            const probe =
                "\n\n## Lexical selection proof\n\n[[chen]{sense=emperor}]{lang=jurt enc=jurttengchouenc}\n\n[[chen]{sense=frost}]{lang=jurt enc=jurttengchouenc}\n\n[[chen]{sense=frost}]{lang=jurt enc=default}\n";
            fs.writeFileSync(encodingFile, encoding.raw + probe);
            // The exact two-entry split conserves the established combined meaning.
            // All other established rows retain the consumer's original checks.
            let guard = read(guardFile);
            const identity = "const row = dictionary.find((r) => r.name === w.form);";
            assert.equal(guard.split(identity).length, 3);
            guard = guard.replaceAll(
                identity,
                "const row = dictionary.find((r) => r.name === w.form && r.class === w.class && (r.sense ?? null) === (w.sense ?? null));",
            );
            const conservation = `function senseProofConservedWords(entries) {\n    const expected = ${JSON.stringify(entries)};\n    const selected = entries.filter((entry) => entry.form === "chen");\n    assert.deepEqual(selected, expected, "sense proof: declared split must conserve both meanings and native writings");\n    const at = entries.indexOf(selected[0]);\n    assert.equal(entries[at + 1], selected[1]);\n    return [...entries.slice(0, at), ${JSON.stringify(original)}, ...entries.slice(at + 2)];\n}\n`;
            guard = replaceOnce(
                guard,
                "const establishedJurthatiRows = () => {",
                conservation + "const establishedJurthatiRows = () => {",
            );
            guard = replaceOnce(
                guard,
                "for (const word of currentWords) {",
                "for (const word of senseProofConservedWords(currentWords)) {",
            );
            guard = replaceOnce(
                guard,
                "assert.equal(after(form), before(form), `${form}: old recipient piece`);",
                'if (form === "chen") { assert.equal(before(form), "emperor; and also frost"); assert.equal(after(form), "emperor; frost"); } else assert.equal(after(form), before(form), `${form}: old recipient piece`);',
            );
            fs.writeFileSync(guardFile, guard);
            receipt.overlay = {
                original,
                entries,
                rationale,
                language: languageFile,
                encoding: encodingFile,
                guard: guardFile,
                probe,
                originalBodySha256: sha(note.body),
                otherLanguageFactsSha256: withoutSelectedWords(note.fm),
                originalEncodingSha256: sha(encoding.raw),
                files: Object.fromEntries(
                    [languageFile, encodingFile, guardFile].map((file) => [
                        file,
                        sha(fs.readFileSync(file)),
                    ]),
                ),
            };
            write(path.join(evidence, "overlay.json"), receipt.overlay);
            fs.writeFileSync(
                path.join(evidence, "overlay.patch"),
                execFileSync("git", ["diff", "--", languageFile, encodingFile, guardFile], {
                    maxBuffer: 8 * 1024 * 1024,
                }),
            );
            command("Jurthati guards", process.execPath, [
                "--test",
                "--test-name-pattern=Jurthati",
                guardFile,
            ]);
            passed("core-guard");
            receipt.status = "prepared";
            save();
        } else {
            assert.equal(receipt.status, "prepared");
            const buildLog = path.join(evidence, "compile.log");
            assert.ok(fs.statSync(buildLog).size > 0);
            receipt.commands.push({
                label: "npm run build:db",
                accepted: true,
                status: 0,
                log: "compile.log",
                logSha256: sha(fs.readFileSync(buildLog)),
            });
            passed("full-compile");
            const overlay = receipt.overlay;
            assert.deepEqual(
                note.fm.data.words.filter((word) => word.form === "chen"),
                overlay.entries,
            );
            const { loadPackConfig } = await fromCandidate("engine/pack-config.mjs");
            const { indexRecordsWithArtwork } = await fromCandidate("engine/art-index-input.mjs");
            const config = loadPackConfig();
            const problems = [];
            const records = await indexRecordsWithArtwork({ config, problems });
            assert.deepEqual(problems, []);
            const { runContext, renderRuns, scanRuns } = await fromCandidate(
                "engine/content-scripts.mjs",
            );
            const { buildConverterData } = await fromCandidate("engine/converter-data.mjs");
            const { encode, decode, checkRoman } = await fromCandidate("convert.mjs");
            const { lexiconEntries } = await fromCandidate("engine/encoding-lexicon.mjs");
            const { romanInput } = await fromCandidate("engine/roman-run.mjs");
            const { lineBeats, metreBooksFromRecords, nucleiOf } =
                await fromCandidate("engine/verse-metre.mjs");
            const ctx = runContext(config, records);
            assert.deepEqual(ctx.encodingFindings, []);
            const dataPath = path.join(evidence, "converter-data.json");
            write(dataPath, buildConverterData(config, records));
            const data = json(dataPath);
            const options = { enc: "jurttengchouenc" };
            const chosen = (sense) => `[chen]{sense=${sense}}`;
            const font = Object.fromEntries(
                overlay.entries.map((entry) => [entry.sense, entry.native[0].text]),
            );
            const outputs = {};
            for (const sense of ["emperor", "frost"]) {
                const input = chosen(sense);
                const result = encode(data, "jurt", input, options);
                assert.deepEqual(result.findings, []);
                assert.equal(result.text, font[sense]);
                const decoded = decode(data, "jurt", result.text, options);
                assert.deepEqual(decoded.findings, []);
                assert.equal(decoded.text, input);
                assert.equal(encode(data, "jurt", decoded.text, options).text, result.text);
                const romanCheck = checkRoman(data, "jurt", input, options);
                assert.equal(romanCheck.checked, true);
                assert.deepEqual(romanCheck.findings, []);
                const rendered = renderRuns(`[${input}]{lang=jurt enc=jurttengchouenc}`, ctx);
                assert.deepEqual(rendered.errors, []);
                assert.ok(rendered.markdown.includes(font[sense]));
                assert.ok(!rendered.markdown.includes("sense="));
                const roman = renderRuns(`[${input}]{lang=jurt enc=default}`, ctx);
                assert.deepEqual(roman.errors, []);
                assert.ok(roman.markdown.includes("chen"));
                assert.ok(!roman.markdown.includes("sense="));
                outputs[sense] = { input, result, decoded, romanCheck, rendered, roman };
            }
            for (const [input, message] of [
                ["chen", /ambiguous writings/],
                [chosen("absent"), /sense=absent/],
                ["[chen]{sense=Frost}", /nonempty lowercase identifier/],
                ["[chen]{sense=frost sense=emperor}", /sense/],
            ]) {
                const result = encode(data, "jurt", input, options);
                assert.ok(
                    result.findings.some((finding) => message.test(finding.message)),
                    input,
                );
                outputs[input] = result;
            }
            const unknown = checkRoman(data, "jurt", "qzxq", options);
            assert.equal(unknown.checked, true);
            assert.ok(unknown.findings.some((finding) => finding.word === "qzxq"));
            passed("check-roman");
            const lost = structuredClone(data);
            for (const entry of lost.languages.jurt.lexicon.data.words)
                if (entry.form === "chen") delete entry.sense;
            assert.ok(
                encode(lost, "jurt", chosen("frost"), options).findings.length > 0,
                "Dropping serialized sense must refuse selection",
            );
            const listed = lexiconEntries(ctx, { lang: "jurt", ...options }).entries.filter(
                (entry) => entry.form === "chen",
            );
            assert.deepEqual(listed.map((entry) => entry.sense).sort(), ["emperor", "frost"]);
            const duplicated = structuredClone(data);
            for (const entry of duplicated.languages.jurt.lexicon.data.words)
                if (entry.form === "chen") entry.sense = "frost";
            assert.ok(
                encode(duplicated, "jurt", chosen("frost"), options).findings.some((finding) =>
                    /sense=frost/.test(finding.message),
                ),
                "A nonunique declared sense must refuse selection",
            );
            const missingNative = structuredClone(data);
            missingNative.languages.jurt.lexicon.data.words.find(
                (entry) => entry.form === "chen" && entry.sense === "frost",
            ).native = [];
            assert.ok(
                encode(missingNative, "jurt", chosen("frost"), options).findings.some((finding) =>
                    /no writing/.test(finding.message),
                ),
                "A selected sense without a writing must fail",
            );
            passed("serialization");
            const repeated =
                "[[chen]{sense=absent}]{lang=jurt enc=jurttengchouenc}\n\n😀 [[[chen]{.name}]{sense=wrong}]{lang=jurt enc=jurttengchouenc}";
            const findings = scanRuns(repeated, ctx).errors.filter((finding) =>
                finding.message.includes("sense="),
            );
            assert.deepEqual(
                findings.map(({ line, column }) => ({ line, column })),
                [
                    { line: 1, column: repeated.split("\n")[0].indexOf("absent") + 1 },
                    { line: 3, column: [...repeated.split("\n")[2].split("wrong")[0]].length + 1 },
                ],
            );
            assert.deepEqual(
                renderRuns(repeated, ctx).errors.filter((finding) =>
                    finding.message.includes("sense="),
                ),
                findings,
            );
            outputs.locations = findings;
            passed("source-mapping");
            const book = metreBooksFromRecords(records, config).get("jurt");
            assert.ok(book);
            const counts = lineBeats("chen", book);
            for (const sense of ["emperor", "frost"]) {
                assert.deepEqual(lineBeats(chosen(sense), book), counts);
                assert.deepEqual(nucleiOf(romanInput(chosen(sense)).text), nucleiOf("chen"));
            }
            assert.throws(() => lineBeats(chosen("absent"), book), /sense=absent/);
            outputs.beats = counts;
            passed("metre");
            const literal = "⟦CHWEN⟧";
            const encodedLiteral = encode(data, "jurt", literal, options);
            assert.deepEqual(encodedLiteral.findings, []);
            assert.ok(encodedLiteral.text.includes(font.frost));
            assert.equal(decode(data, "jurt", encodedLiteral.text, options).text, literal);
            const verseInput = `${chosen("frost")}\n${chosen("emperor")}\n\n`;
            const verse = encode(data, "jurt", verseInput, { ...options, verse: true });
            assert.deepEqual(verse.findings, []);
            const verseDecoded = decode(data, "jurt", verse.text, { ...options, verse: true });
            assert.deepEqual(verseDecoded.findings, []);
            assert.ok(/[\n/]/.test(verseDecoded.text));
            assert.equal(
                encode(data, "jurt", verseDecoded.text, { ...options, verse: true }).text,
                verse.text,
            );
            const { plainRomanVerse } = await fromCandidate("engine/roman-verse.mjs");
            const { scanSpans } = await fromCandidate("engine/content-spans.mjs");
            const verseSource = `${chosen("frost")}/..${chosen("emperor")}//`;
            const projectedVerse = plainRomanVerse(verseSource, {
                spans: scanSpans(verseSource).spans,
            });
            assert.deepEqual(
                projectedVerse.boundaries.map(({ kind }) => kind),
                ["line", "stanza"],
            );
            assert.deepEqual(
                projectedVerse.selections.map(({ from, to }) =>
                    projectedVerse.text.slice(from, to),
                ),
                ["chen", "chen"],
            );
            const renderedVerse = renderRuns(
                `::: {.verse lang=jurt enc=jurttengchouenc}\n${verseSource}\n:::`,
                ctx,
            );
            assert.deepEqual(renderedVerse.errors, []);
            for (const glyph of Object.values(font))
                assert.ok(renderedVerse.markdown.includes(glyph));
            assert.ok(!renderedVerse.markdown.includes("sense="));
            outputs.literal = encodedLiteral;
            outputs.verse = { verse, verseDecoded, projectedVerse, renderedVerse };
            passed("literal-roundtrip");
            passed("display");
            const binary = path.join(installed, "bin/package-build.mjs");
            for (const sense of ["frost", "emperor"]) {
                assert.equal(
                    command(`CLI encode ${sense}`, process.execPath, [
                        binary,
                        "encode",
                        "--enc",
                        options.enc,
                        chosen(sense),
                    ]).trimEnd(),
                    font[sense],
                );
                assert.equal(
                    command(`CLI decode ${sense}`, process.execPath, [
                        binary,
                        "decode",
                        "--enc",
                        options.enc,
                        font[sense],
                    ]).trimEnd(),
                    chosen(sense),
                );
            }
            command(
                "CLI missing sense",
                process.execPath,
                [binary, "encode", "--enc", options.enc, chosen("absent")],
                { expected: 1, pattern: /<text>:1:14: error: sense=absent/ },
            );
            command(
                "CLI bare ambiguity",
                process.execPath,
                [binary, "encode", "--enc", options.enc, "chen"],
                { expected: 1, pattern: /ambiguous writings/ },
            );
            passed("conversion");
            const guardArgs = ["--test", "--test-name-pattern=Jurthati", guardFile];
            const good = read(languageFile);
            for (const [label, mutate, pattern] of [
                [
                    "unmarked duplicate",
                    (word) => {
                        delete word.sense;
                    },
                    /stands twice/,
                ],
                [
                    "changed sense",
                    (word) => {
                        if (word.sense === "frost") word.gloss = "emperor";
                    },
                    /sense proof: declared split must conserve/,
                ],
            ]) {
                try {
                    const fm = structuredClone(note.fm);
                    fm.data.words.filter((word) => word.form === "chen").forEach(mutate);
                    fs.writeFileSync(languageFile, `---\n${YAML.stringify(fm)}---\n${note.body}`);
                    command(label, process.execPath, guardArgs, { expected: 1, pattern });
                } finally {
                    fs.writeFileSync(languageFile, good);
                }
            }
            passed("duplicate-guard");
            passed("conservation-guard");
            const dictionaryFile = "build/content-index/thalorna-dictionary.jsonl";
            const dictionary = read(dictionaryFile).trim().split("\n").map(JSON.parse);
            const rows = dictionary.filter(
                (row) =>
                    row.language === "thalorna-note-skill-jurthatlng" &&
                    row.name === "chen" &&
                    row.depth === 0,
            );
            assert.equal(rows.length, 2);
            for (const entry of overlay.entries) {
                const row = rows.find((row) => row.sense === entry.sense);
                assert.ok(row);
                assert.equal(row.class, "n");
                assert.deepEqual(row.native, entry.native);
                assert.deepEqual(
                    row.senses.map((item) => item.text),
                    [entry.gloss],
                );
            }
            const { renderDictionary } = await fromCandidate("engine/dictionary-layout.mjs");
            const { DICTIONARY_COLUMNS } = await fromCandidate("engine/dictionary-rows.mjs");
            const renderedDictionary = renderDictionary({ columns: [...DICTIONARY_COLUMNS], rows });
            const ids = [...renderedDictionary.matchAll(/\{#([^\s}]+)/g)].map((match) => match[1]);
            assert.ok(ids.length >= 3);
            assert.equal(new Set(ids).size, ids.length);
            outputs.dictionary = { rows, renderedDictionary };
            passed("dictionary");
            const files = (dir) =>
                fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
                    const file = path.join(dir, entry.name);
                    return (
                        entry.isDirectory() ? files(file)
                        : entry.isFile() ? [file]
                        : []
                    );
                });
            const { flattenPublishedAddresses } = await fromCandidate("engine/address-values.mjs");
            const metadata = read("build/content-index/thalorna-metadata.jsonl")
                .trim()
                .split("\n")
                .map(JSON.parse)
                .map(flattenPublishedAddresses);
            const encodingRecords = metadata.filter(
                (record) => record.address?.canonical === "thalorna-note-doc-jurttengchouenc",
            );
            assert.equal(encodingRecords.length, 1, "Published real encoding address");
            const uuid = encodingRecords[0].foundry?.note?.uuid;
            assert.match(uuid ?? "", /^Compendium\.thalorna\.[^.]+\.JournalEntry\.[^.]+$/);
            const [, , pack, , id] = uuid.split(".");
            const compiled = files(path.join("build/packs-json", pack))
                .filter((file) => file.endsWith(".json"))
                .flatMap((file) => {
                    const document = json(file);
                    return document._id === id ? [{ file, document }] : [];
                });
            assert.equal(compiled.length, 1, "Compiled real encoding note");
            const text = compiled[0].document.pages
                .map((page) => page.text?.content ?? "")
                .join("\n");
            assert.ok(text.includes("Lexical selection proof"));
            const probeText = text.slice(text.indexOf("Lexical selection proof"));
            for (const glyph of Object.values(font)) assert.ok(probeText.includes(glyph));
            assert.match(probeText, /chen/);
            assert.ok(!probeText.includes("sense="));
            passed("compiled-passage");
            const originalFiles = json(path.join(evidence, "original-content.json"));
            for (const [file, hash] of Object.entries(originalFiles)) {
                if (file === languageFile) {
                    const current = parse(file);
                    assert.equal(sha(current.body), overlay.originalBodySha256);
                    assert.equal(
                        withoutSelectedWords(current.fm),
                        overlay.otherLanguageFactsSha256,
                    );
                } else if (file === encodingFile) {
                    assert.ok(read(file).endsWith(overlay.probe));
                    assert.equal(
                        sha(read(file).slice(0, -overlay.probe.length)),
                        overlay.originalEncodingSha256,
                    );
                } else
                    assert.equal(
                        sha(fs.readFileSync(file)),
                        hash,
                        `${file}: original content changes`,
                    );
            }
            assert.equal(noteFiles().length, Object.keys(originalFiles).length);
            receipt.protectedFiles = Object.keys(originalFiles).length;
            passed("unchanged-content");
            write(path.join(evidence, "surfaces.json"), outputs);
            for (const file of [
                dictionaryFile,
                "build/content-index/thalorna-metadata.jsonl",
                compiled[0].file,
            ]) {
                assert.ok(fs.statSync(file).size > 0);
                receipt.outputs[file] = sha(fs.readFileSync(file));
                fs.copyFileSync(file, path.join(evidence, path.basename(file)));
            }
            for (const file of [
                "converter-data.json",
                "surfaces.json",
                "overlay.json",
                "overlay.patch",
                "original-content.json",
            ])
                receipt.outputs[file] = sha(fs.readFileSync(path.join(evidence, file)));
            receipt.status = "passed";
            requireReceipt(receipt, process.env.CANDIDATE_SHA);
            save();
        }
    }
} catch (error) {
    receipt.status = "failed";
    receipt.error = { message: error.message, stack: error.stack };
    save();
    throw error;
}
