/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Running the shared prose conventions over a repository — Prettier for
 * formatting, markdownlint for the structure Prettier is indifferent to.
 *
 * Both are thin: the rules live in `./prose-config.mjs` and the tools are
 * Prettier and markdownlint themselves. What this module adds is the two things
 * a consumer would otherwise have to get right on its own — supplying the
 * shared configuration *as a default a local one overrides*, and reporting
 * findings in the one parseable form every check in this package emits.
 *
 * **Prettier's own file discovery is not reimplemented.** Prettier decides what
 * it formats and what an ignore file excludes, through `getFileInfo`; a second
 * implementation would drift from the tool it stands in for, and the whole point
 * of the command is that `package-build format --check` and a bare
 * `prettier --check .` report the same thing. Markdown linting walks the tree
 * with `./markdownlint-run.mjs`, which applies
 * `.gitignore` files and the configured globs itself.
 *
 * @module
 */

import fs from "node:fs";
import path from "node:path";
import { formatNoteFrontmatter } from "./note-format.mjs";
import { protectVerseSource } from "./verse-format.mjs";

import {
    MARKDOWNLINT_CONFIG,
    MARKDOWN_GLOBS,
    MARKDOWN_IGNORES,
    sharedPrettierDivergence,
    sharedPrettierOptionsFor,
} from "./prose-config.mjs";
import { markupFindings } from "./markup-validation.mjs";
import { isErrorFinding } from "./reference-warnings.mjs";
import { MarkdownConfigError, runMarkdownlint } from "./markdownlint-run.mjs";
import { walkFiles } from "./walk-files.mjs";

/**
 * The ignore files Prettier consults, in its own default order.
 *
 * Stated explicitly because passing `ignorePath` at all replaces the default,
 * and the default is both of these — dropping `.gitignore` would start
 * reporting on build output.
 */
const IGNORE_FILES = Object.freeze([".gitignore", ".prettierignore"]);

/**
 * How many times `--write` will format one file looking for a fixpoint.
 *
 * `format` is *assumed* idempotent and is not guaranteed to be: a single pass
 * can leave text the next pass would still change, and a `--write` run that
 * takes one pass then reports success has called such a file formatted while
 * `prettier --check` still rejects it. Formatting to a fixpoint removes
 * the assumption — the file lands on the value repeated formatting converges
 * to, whatever it took to get there.
 *
 * Three, not "until it stops": a file that oscillates would loop forever, and
 * the cap turns that into a report. Three is enough for the case this is for
 * (one pass short) with a pass to spare, and costs nothing on a tree that is
 * already formatted, where the first pass converges immediately.
 */
const MAX_FORMAT_PASSES = 3;

/**
 * The two paths whose resolved configuration stands for the repository's.
 *
 * Prettier resolves a configuration *per file*, so asking what a repository is
 * configured to do means asking about a file. These are the two answers that
 * differ: markdown carries the shared `tabWidth` override and everything else
 * does not, so a single probe would check half the conventions and miss the one
 * most worth checking.
 *
 * Ordinary names at the repository root, and neither has to exist —
 * `resolveConfig` reads the path to walk up from it and to match `overrides`
 * against it, never the file. That is also the limit of what this can say: it
 * reports the configuration a file *at the root* resolves to, so an override a
 * consumer scoped to some subtree of its own is outside the question being
 * asked, and rightly so.
 */
const CONVENTION_PROBES = Object.freeze({ code: "index.mjs", markdown: "README.md" });

/** The one line a consumer writes to adopt the shared configuration verbatim. */
const SHARED_CONFIG_RE_EXPORT = 'export { default } from "@heroiclands/package-build/prettier";';

/** Format one note with the same rules as the formatting command. */
export async function formatNoteText(
    input,
    file,
    { prettier: supplied, options: suppliedOptions, markdown = true } = {},
) {
    const prettier = supplied ?? (await import("prettier"));
    const local =
        suppliedOptions ? undefined : await prettier.resolveConfig(file, { editorconfig: false });
    const options = suppliedOptions ?? {
        ...(local ?? sharedPrettierOptionsFor(file)),
        filepath: file,
    };
    const protectedSource = markdown ? protectVerseSource(input) : undefined;
    const output = await prettier.format(protectedSource?.markdown ?? input, options);
    return formatNoteFrontmatter(protectedSource ? protectedSource.restore(output) : output);
}

/**
 * Check — or rewrite — every file Prettier claims, under one root.
 *
 * The configuration resolution is the part that matters: a consumer's own
 * Prettier config, found by Prettier walking up from each file, always wins.
 * {@link sharedPrettierOptionsFor} is what a file gets when that search finds
 * nothing, which is the case in a repository that has deliberately declared
 * none.
 *
 * @param {string} root - Repository (or subtree) to check.
 * @param {object} [opts]
 * @param {readonly string[]} [opts.paths] - Files or directories to check
 *   instead of the whole root.
 * @param {boolean} [opts.write=false] - Rewrite unformatted files in place
 *   rather than reporting them. Each file is formatted to a fixpoint (up to
 *   {@link MAX_FORMAT_PASSES} passes), so a written tree is one a second run
 *   leaves alone; a file that will not converge is reported and left unchanged.
 * @param {object} [opts.prettier] - The Prettier module, for tests.
 * @returns {Promise<{findings: Array<{file: string, severity: string,
 *   message: string}>, checked: number, written: string[]}>} The findings, how
 *   many files were considered, and what was rewritten. `--write` reports
 *   findings too — a file it cannot parse, or cannot format to a fixpoint.
 */
export async function checkFormatting(root, opts = {}) {
    const { paths, write = false } = opts;
    const prettier = opts.prettier ?? (await import("prettier"));
    const base = path.resolve(root);
    const ignorePath = IGNORE_FILES.map((name) => path.join(base, name)).filter((file) =>
        fs.existsSync(file),
    );

    const roots = paths?.length ? paths.map((entry) => path.resolve(base, entry)) : [base];
    const candidates = roots.flatMap((entry) =>
        fs.existsSync(entry) && fs.statSync(entry).isDirectory() ? walkFiles(entry) : [entry],
    );

    const findings = [];
    const written = [];
    let checked = 0;

    for (const file of candidates) {
        const info = await prettier.getFileInfo(file, { ignorePath });
        // `ignored` is the ignore files' answer; a null parser means Prettier
        // has no opinion about this kind of file at all (an image, a lockfile
        // it was told to skip). Neither is a finding.
        if (info.ignored || !info.inferredParser) continue;
        checked += 1;

        const local = await prettier.resolveConfig(file, {
            editorconfig: false,
        });
        // `resolveConfig` has already applied any `overrides` the consumer's
        // own config declares. The shared fallback has to apply its own, since
        // Prettier ignores an `overrides` block passed inline.
        const options = {
            ...(local ?? sharedPrettierOptionsFor(file)),
            filepath: file,
        };
        const source = fs.readFileSync(file, "utf8");
        if (["markdown", "mdx"].includes(info.inferredParser)) {
            const syntaxFindings = markupFindings(source, file);
            findings.push(...syntaxFindings);
            if (syntaxFindings.some(isErrorFinding)) continue;
        }

        const format = (input) =>
            formatNoteText(input, file, {
                prettier,
                options,
                markdown: ["markdown", "mdx"].includes(info.inferredParser),
            });

        // A file Prettier cannot parse is a finding, not a crash. Its own CLI
        // reports the syntax error and carries on to the next file, and a
        // single unparseable file in a large tree must not cost the report on
        // every other one.
        try {
            if (write) {
                // Format to a fixpoint rather than once, so what lands on disk
                // is what a second run would have produced.
                let formatted = source;
                let converged = false;
                for (let pass = 0; pass < MAX_FORMAT_PASSES; pass += 1) {
                    const next = await format(formatted);
                    if (next === formatted) {
                        converged = true;
                        break;
                    }
                    formatted = next;
                }

                if (!converged) {
                    // Nothing is written. A formatting the command cannot
                    // reproduce is not one to commit to disk — writing it
                    // would make `--write` churn the file on every run — and a
                    // file that never settles is a defect somewhere that has
                    // to be named rather than absorbed.
                    findings.push({
                        file,
                        rule: "prose.format-not-converged",
                        severity: "error",
                        // No line or column: the verdict is about the whole
                        // file, and the rule is to drop a field rather than
                        // invent one.
                        message:
                            `did not converge after ${MAX_FORMAT_PASSES} formatting passes; ` +
                            "left unchanged",
                    });
                    continue;
                }

                if (formatted !== source) {
                    fs.writeFileSync(file, formatted);
                    written.push(file);
                }
                continue;
            }

            if ((await format(source)) !== source) {
                findings.push({
                    file,
                    rule: "prose.not-formatted",
                    severity: "error",
                    // No line or column: Prettier's answer is about the whole
                    // file, and the rule is to drop a field rather than
                    // invent one.
                    message: "is not formatted; run `package-build format --write` to fix it",
                });
            }
        } catch (err) {
            // Prettier hangs a `loc` off a syntax error, shaped `{start:
            // {line, column}}` — a range, not a point. Reading `loc.line`
            // directly finds `undefined` and yields a locator-less finding for
            // the one class of finding that has an exact position. The wrapped
            // parser error underneath carries a flat, 0-based `loc`; the outer
            // one is 1-based and agrees with the message, so it wins.
            const loc = err?.loc?.start ?? err?.loc;
            findings.push({
                file,
                ...(Number.isFinite(loc?.line) ? { line: loc.line, column: loc.column } : {}),
                rule: "prose.unparseable",
                severity: "error",
                message: `cannot be parsed: ${String(err?.message ?? err).split("\n")[0]}`,
            });
        }
    }

    return { findings, checked, written };
}

/**
 * One divergence as the sentence a diagnostic carries.
 *
 * The two cases read differently on purpose. A key set to something else is a
 * choice someone made and can defend; a key that is simply absent is the
 * silent half — a consumer does not choose Prettier's default, it
 * arrived because declaring one option discards every option not restated.
 *
 * @param {{key: string, shared: unknown, local: unknown}} divergence - From
 *   {@link sharedPrettierDivergence}.
 * @param {string} [scope=""] - Which files this is about, when it is not all of
 *   them. Prefixed to the key, so the line reads `markdown \`tabWidth\` …`.
 * @returns {string} The message.
 */
function divergenceMessage({ key, shared, local }, scope = "") {
    const here =
        local === undefined ?
            "is not set here, so Prettier's own default applies"
        :   `is ${JSON.stringify(local)} here`;
    return `${scope}\`${key}\` ${here}; the shared configuration says ${JSON.stringify(shared)}`;
}

/**
 * Report where a repository's own Prettier configuration parts from the shared
 * one — or that it has none at all.
 *
 * **Warnings, every one of them.** A consumer's config wins by design and this
 * does not change that; it only refuses to let the divergence be silent, which
 * is the whole of what the issue asks for. Turning any of this into an error
 * would make the shared conventions mandatory, and they are a default.
 *
 * The no-configuration case is the sharper one and is reported even though the
 * command itself behaves correctly there: with no config file the shared
 * conventions reach `package-build format` and reach *nothing else*, so an
 * editor's format-on-save and a bare `npx prettier --check .` apply Prettier's
 * own defaults to the same tree, and the two take turns rewriting the same
 * lines. That is not hypothetical — it is what the config files in
 * `sohl-thalorna` and `sohl-kethira-basic` were added to stop.
 *
 * @param {string} root - Repository to ask about.
 * @param {object} [opts]
 * @param {object} [opts.prettier] - The Prettier module, for tests.
 * @returns {Promise<{findings: Array<{file?: string, severity: string,
 *   message: string}>, configFile: string|null}>} The findings and the config
 *   file they are about, which is `null` when the repository declares none. A
 *   finding about a missing file carries no `file`: the rule is to drop a
 *   field rather than invent one.
 */
export async function checkPrettierConventions(root, opts = {}) {
    const prettier = opts.prettier ?? (await import("prettier"));
    const base = path.resolve(root);
    const probe = (name) => path.join(base, name);

    const configFile = await prettier.resolveConfigFile(probe(CONVENTION_PROBES.code));
    if (!configFile) {
        return {
            findings: [
                {
                    rule: "prose.prettier-config-missing",
                    severity: "warning",
                    message:
                        "this repository declares no Prettier configuration, so `package-build " +
                        "format` applies the shared conventions while an editor and a bare `npx " +
                        "prettier` apply Prettier's own to the same tree; declare them in a " +
                        `prettier.config.mjs — ${SHARED_CONFIG_RE_EXPORT}`,
                },
            ],
            configFile: null,
        };
    }

    /** @param {string} name - One of {@link CONVENTION_PROBES}. */
    const divergenceFor = async (name) =>
        sharedPrettierDivergence(
            await prettier.resolveConfig(probe(name), { editorconfig: false }),
            probe(name),
        );

    const code = await divergenceFor(CONVENTION_PROBES.code);
    const markdown = await divergenceFor(CONVENTION_PROBES.markdown);

    const findings = code.map((divergence) => ({
        file: configFile,
        rule: "prose.prettier-convention-divergence",
        severity: "warning",
        message: divergenceMessage(divergence),
    }));
    for (const divergence of markdown) {
        // A key that resolves the same way everywhere is one finding, not two.
        // Only what markdown alone gets wrong is worth a line of its own — and
        // it is the line that matters most, `tabWidth` being the value a note
        // moving between repositories reindents on.
        const everywhere = code.some(
            (other) => other.key === divergence.key && Object.is(other.local, divergence.local),
        );
        if (everywhere) continue;
        findings.push({
            file: configFile,
            rule: "prose.prettier-convention-divergence",
            severity: "warning",
            message: divergenceMessage(divergence, "markdown "),
        });
    }

    return { findings, configFile };
}

/**
 * One markdownlint result as a diagnostic.
 *
 * @param {string} directory - The root the result's `fileName` is relative to.
 * @param {object} result - A markdownlint `LintResult`.
 * @returns {{file: string, line: number, column?: number, severity: string,
 *   message: string}} The diagnostic.
 */
function toDiagnostic(directory, result) {
    const {
        fileName,
        lineNumber,
        ruleNames = [],
        ruleDescription,
        errorDetail,
        errorContext,
        errorRange,
    } = result;
    // `ruleNames` is [id, name, ...aliases]; the pair is what markdownlint's own
    // output shows and what a reader searches the rule set for.
    const rule = ruleNames.slice(0, 2).join("/");
    const detail = errorDetail ? ` [${errorDetail}]` : "";
    const context = errorContext ? ` [Context: "${errorContext}"]` : "";
    return {
        file: path.resolve(directory, fileName),
        line: lineNumber,
        // `errorRange` is `[column, length]`, 1-based, and absent for a finding
        // about a whole line.
        ...(Array.isArray(errorRange) ? { column: errorRange[0] } : {}),
        rule: "prose.markdownlint",
        severity: "error",
        message: `${rule} ${ruleDescription}${detail}${context}`,
    };
}

/**
 * Lint a repository's markdown against the shared rule set.
 *
 * {@link MARKDOWNLINT_CONFIG} is the default rule set, which is precisely the
 * "shipped default, consumer overrides" behaviour the command promises: a
 * repository with no configuration of its own gets these rules, and a
 * `.markdownlint-cli2.*` options file found in the tree overrides them.
 *
 * The override is **key by key, and each key wholesale** — which is not the same
 * as "replaces it", and the difference is the one worth stating. A consumer file
 * declaring only `ignores` keeps this rule set intact, including `default: false`
 * and every per-rule option; but its `ignores` *replaces*
 * {@link MARKDOWN_IGNORES} rather than extending it, so such a file must restate
 * every shared entry it still wants. Omitting `CHANGELOG.md` there silently
 * starts linting a generated file. `node_modules` stays excluded even when a
 * consumer replaces `ignores`.
 *
 * A configuration file the contract refuses (an unknown option, a key that
 * cannot mean anything where it is written, a syntax error) is returned as a
 * finding located in that file, and nothing is linted.
 *
 * @param {string} root - Repository to lint.
 * @param {object} [opts]
 * @param {readonly string[]} [opts.paths] - Globs to lint instead of every
 *   markdown file.
 * @param {boolean} [opts.fix=false] - Apply the fixes markdownlint can make.
 * @returns {Promise<{findings: object[], exitCode: number}>} The findings, and
 *   an exit code that is 1 when an error remains.
 */
export async function lintMarkdown(root, opts = {}) {
    const { paths, fix = false } = opts;
    const directory = path.resolve(root);

    let results, markup;
    try {
        ({ results, markup } = await runMarkdownlint({
            directory,
            globs: paths,
            fix,
            defaults: {
                config: MARKDOWNLINT_CONFIG,
                // Generated markdown reports on its generator, not its author,
                // and every consumer already lists its generated trees here.
                gitignore: true,
                globs: MARKDOWN_GLOBS,
                ignores: [...MARKDOWN_IGNORES],
            },
        }));
    } catch (err) {
        if (!(err instanceof MarkdownConfigError)) throw err;
        return {
            findings: [
                {
                    file: err.file,
                    ...(err.line ? { line: err.line } : {}),
                    ...(err.line && err.column ? { column: err.column } : {}),
                    rule: "prose.markdown-config-invalid",
                    severity: "error",
                    message: err.message,
                },
            ],
            exitCode: 1,
        };
    }

    const findings = [...results.map((result) => toDiagnostic(directory, result)), ...markup];
    return { findings, exitCode: findings.some(isErrorFinding) ? 1 : 0 };
}
