/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Content tables written in SQL, queried over the content index.
 *
 * **The query is SQL, run by DuckDB.** Its syntax and evaluation follow the
 * database rather than a separate parser in the toolchain.
 *
 * **What SQL cannot say, the projection says.** Rendering a table is not a
 * relational operation: which column links, and where a section breaks, are
 * decisions about output. They are carried as **underscore-prefixed aliases** —
 * `_ref` and `_section` — which are ordinary SQL, need no fence options, and are
 * visible in the query where an author is already looking.
 *
 * @module
 */

import { projectPopulationFrontmatter, projectPopulationRecord } from "./population-values.mjs";
import { assertPublicOfficePrivacy } from "./office-privacy.mjs";
import { mergeSitePopulations } from "./site-tables.mjs";
import { referenceValue } from "./secret-references.mjs";
import { publicContentRecords } from "./publication-records.mjs";
import { playerScenarioNote } from "./player-scenario.mjs";
import { parseAddress, readCanonicalKey, renderAddress, isAddressTuple } from "./address.mjs";
import { collectAnchors } from "./anchors.mjs";
import { SCENE_ROLE_LISTS, scenarioRoleUnion } from "./scenario-scenes.mjs";
import { keyCaseCollisionDiagnostics } from "./key-case-collisions.mjs";
import { expandContentTables, skippedSqlResult } from "./content-tables.mjs";
import { GM_TAG, NOTE_VOCABULARY, SPOILER_TAG, isGmNote, isDraftNote } from "./note-vocabulary.mjs";
import { encodeAddresses, flattenPublishedAddresses } from "./address-values.mjs";
import { EVENT_COLUMNS, EVENT_SORT_COLUMNS, eventCalendars, eventRows } from "./event-rows.mjs";
import { reckoningContext } from "./reckoning-markers.mjs";
import { NAME_COLUMNS, namesRows } from "./name-rows.mjs";
import { RUN_COLUMNS, ownerOf, runsRows } from "./run-rows.mjs";
import { NATIVE_COLUMNS, nativeRows } from "./encoding-lexicon.mjs";
import {
    GLOSSARY_COLUMNS,
    AFFIX_COLUMNS,
    FIELD_COLUMNS,
    LINEAGE_COLUMNS,
    ROW_INTEGER_COLUMNS,
    WORD_COLUMNS,
    glossaryRows,
    lineageRows,
    noteAddressOf,
    affixRows,
    fieldRows,
    wordRows,
} from "./word-rows.mjs";
import { DICTIONARY_COLUMNS, TERM_COLUMNS, dictionaryAndTermRows } from "./dictionary-rows.mjs";
import { LANGUAGE_COLUMN_TYPES, LANGUAGE_RELATIONS } from "./language-rows.mjs";
import { VERB_PERSON_FIELDS } from "./language-terms.mjs";
import { renderDictionary, renderGlossary } from "./dictionary-layout.mjs";
import { glossaryLanguage } from "./glossary-language.mjs";
import { languageNotesByCode } from "./note-language.mjs";
import { lexicalSectionsFor } from "./lexical-sections.mjs";
import { EVENT_VIEWS, eventViewSections } from "./event-views.mjs";
import { appendGeneratedSections, joinSections } from "./generated-sections.mjs";
import { CURRENCY_TABLE_HEADING, CURRENCY_TABLE_SLUG } from "./currency-terms.mjs";
import { DEFAULT_SQL_MEMORY_LIMIT } from "./sql-memory-limit.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { FENCE_LINE, parseHeaderArgs } from "./code-fences.mjs";
import { booleanAttribute } from "./extension-attributes.mjs";
import { findPageListBlocks, preparePageLists } from "./page-lists.mjs";
import { MARKET_CLASSES } from "./market-class.mjs";
import { parseMarkdownFile } from "./helpers.mjs";
import { sqlQueriesInMarkdown } from "./markdown-expressions.mjs";
// The record accessors only — see `engine/index-records.mjs`.
import { authoredFrontmatter, isNoteRecord, noteFile, sortKeysDeep } from "./index-records.mjs";
import { nameSortOf } from "./name-sort.mjs";
import { outsideOnly } from "./prepared-only.mjs";

/** Rendered in a cell whose value is absent. */
const EMPTY_CELL = "—";

/**
 * Aliases the renderer reads rather than printing.
 *
 * `_ref` is the note a row points at, as the `type-shortcode` address a wikilink
 * resolves — `address.slug` in the index. `_section` partitions the result into
 * headed tables.
 */
export const RENDER_ALIASES = Object.freeze({ ref: "_ref", section: "_section" });

/**
 * The attributes an SQL fence takes, with what each one is for.
 *
 * **This is the one list.** The fence is validated against it and the authoring
 * document is checked against it, so an attribute added here is one the document
 * must describe, and anything else an author writes is reported by name.
 *
 * @type {Readonly<Record<string, Readonly<{value: string, default: string, summary: string}>>>}
 */
export const SQL_FENCE_ATTRIBUTES = Object.freeze({
    "allow-empty": Object.freeze({
        value: "`true` or `false`",
        default: "`false`",
        summary:
            "Whether a query selecting no rows is allowed. A zero-row result is a finding " +
            "otherwise, because a table that silently prints nothing is the commonest way a " +
            "query goes wrong unnoticed.",
    }),
    "section-level": Object.freeze({
        value: "an integer from 1 through 6",
        default: "`2`",
        summary:
            "The heading level given to each group a `_section` column creates, and to each " +
            "letter of a dictionary or a glossary.",
    }),
    key: Object.freeze({
        value: "`true`, `false` or `only`",
        default: "`true`",
        summary:
            "Whether a dictionary or a glossary prints its key, the line of abbreviations it " +
            "uses. `false` leaves the key out, for a page that states it once above several " +
            "fences; `only` prints the key for the fence's rows and nothing else, which is how " +
            "that page states it. Refused on a fence set as a table.",
    }),
    layout: Object.freeze({
        value: "`table`, `dictionary` or `glossary`",
        default: "`table`",
        summary:
            "How the result is set: as a table; as a dictionary of words, read from the " +
            "`dictionary` relation; or as a glossary of terms, read from the `terms` relation. " +
            "A dictionary and a glossary are one paragraph per entry under letter headings, and " +
            "each needs the `name`, `senses` and `usage` columns.",
    }),
});

/** The values `layout` takes. */
const SQL_LAYOUTS = Object.freeze(["table", "dictionary", "glossary"]);

/** A table cell may not carry a raw `|` or a line break. */
const escapeCell = (text) =>
    String(text)
        .replace(/\|/g, "\\|")
        .replace(/[\r\n]+/g, " ");

/**
 * Every `sql` fence in a markdown body, with the position each occupies.
 *
 * Positions are 0-based lines into the body as given, which is what a diagnostic
 * about a directive needs and what the expander uses to splice results
 * back in.
 *
 * @param {string} markdown - The note body, frontmatter already stripped.
 * @returns {Array<{line: number, close: number, indent: string, query: string,
 *   allowEmpty: boolean, sectionLevel: number, showKey: boolean|"only", layout: string,
 *   problems: string[], findings: Array<{rule: string, message: string}>,
 *   args: Record<string, string>, block: string}>} One entry per
 *   fence, in document order.
 */
export function findSqlBlocks(markdown) {
    const lines = String(markdown ?? "").split("\n");
    const blocks = [];
    for (let i = 0; i < lines.length; i += 1) {
        const opening = FENCE_LINE.exec(lines[i]);
        if (!opening) continue;
        const [, indent, marker, info] = opening;
        const closer = new RegExp(`^[ \\t]*${marker[0]}{${marker.length},}[ \\t]*$`);
        let close = i + 1;
        while (close < lines.length && !closer.test(lines[close])) close += 1;
        const { language, args, problems, problemRules } = parseHeaderArgs(info);
        if (language !== "sql") {
            // Not ours, but still a fence: skip its body so a `sql` line inside
            // some other block is never read as a directive.
            i = close;
            continue;
        }
        if (close >= lines.length) continue;
        const level = Number(args["section-level"] ?? 2);
        const errors = [...problems];
        const findings = problems.map((message, index) => ({ rule: problemRules[index], message }));
        const addProblem = (rule, message) => {
            errors.push(message);
            findings.push({ rule, message });
        };
        for (const key of Object.keys(args)) {
            if (!Object.hasOwn(SQL_FENCE_ATTRIBUTES, key))
                addProblem("table.sql-attribute-unknown", `${key} is not an SQL fence attribute`);
        }
        let allowEmpty = false;
        if (Object.hasOwn(args, "allow-empty")) {
            try {
                allowEmpty = booleanAttribute(args["allow-empty"], "allow-empty");
            } catch (error) {
                addProblem("table.sql-allow-empty-boolean", error.message);
            }
        }
        /** @type {boolean|"only"} */
        let showKey = true;
        if (Object.hasOwn(args, "key")) {
            if (args.key === "only") showKey = "only";
            else if (args.key === "true" || args.key === "false") showKey = args.key === "true";
            else
                addProblem(
                    "table.sql-key-invalid",
                    "key needs the literal value true, false or only",
                );
        }
        if (!Number.isInteger(level) || level < 1 || level > 6)
            addProblem(
                "table.sql-section-level-invalid",
                "section-level needs an integer from 1 through 6",
            );
        const layout = String(args.layout ?? "table");
        if (!SQL_LAYOUTS.includes(layout))
            addProblem(
                "table.sql-layout-invalid",
                `layout is \`table\`, \`dictionary\` or \`glossary\`, not \`${layout}\``,
            );
        else if (Object.hasOwn(args, "key") && layout === "table")
            addProblem(
                "table.sql-key-table-layout",
                "key sets a dictionary's or a glossary's key, and this fence's layout is `table`",
            );
        blocks.push({
            line: i,
            close,
            indent,
            query: lines.slice(i + 1, close).join("\n"),
            allowEmpty,
            sectionLevel: level,
            showKey,
            layout,
            problems: errors,
            findings,
            args,
            block: lines.slice(i, close + 1).join("\n"),
        });
        i = close;
    }
    return blocks;
}

/**
 * Overwrite string literals and comments with spaces, keeping every offset and
 * newline, so a search of what remains reads only identifiers and operators.
 *
 * @param {string} sql - A query.
 * @returns {string} The query, the same length.
 */
function maskLiterals(sql) {
    const blank = (text) => text.replace(/[^\n]/g, " ");
    return sql.replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, blank);
}

/**
 * Where a query reads the `file` block of the index record: `file.path`,
 * `file.folder` or `file.name`, bare or qualified by a relation or its alias.
 * A note is selected by property, tag or address, so a query that reaches for
 * the file it was written in is refused. A field of a note's own data that is
 * named `file` is not the block and is left alone.
 *
 * @param {string} sql - One fence's query.
 * @returns {{line: number, column: number, text: string}|undefined} The first
 *   reference, its 0-based line within the query and 1-based column, or
 *   nothing where the query makes none.
 */
export function findFileReference(sql) {
    const masked = maskLiterals(String(sql ?? ""));
    const qualifiers = new Set();
    for (const [, relation, alias] of masked.matchAll(
        /\b(?:from|join)\s+([\w."]+)(?:\s+(?:as\s+)?([A-Za-z_]\w*))?/gi,
    )) {
        qualifiers.add(relation.split(".").at(-1).replaceAll('"', ""));
        if (
            alias &&
            !/^(where|group|order|limit|join|inner|left|right|full|cross|on|union|having|window|qualify|using|natural)$/i.test(
                alias,
            )
        )
            qualifiers.add(alias);
    }
    const reference = /(?<![\w$"])(?:(\w+|"\w+")\s*\.\s*)?"?file"?\s*\.\s*"?(path|folder|name)\b/gi;
    for (const match of masked.matchAll(reference)) {
        const qualifier = match[1]?.replaceAll('"', "");
        if (qualifier && !qualifiers.has(qualifier)) continue;
        const before = masked.slice(0, match.index);
        return {
            line: before.split("\n").length - 1,
            column: match.index - (before.lastIndexOf("\n") + 1) + 1,
            text: match[0].replace(/\s+/g, ""),
        };
    }
    return undefined;
}

/**
 * A scenario's `data:` as a table reads it, edited in place.
 *
 * `cast`, `locations` and `cultures` become the list of Addresses the union of
 * every scene's entries names, each once, so `unnest(data.locations)` reads one
 * Address per row whether an entry is bare or a map, and an entry naming no
 * note is left out. Inside each scene, a role list entry, a map entry and an
 * obstacle's cast entry are maps, a bare Address read as `{ref}`, so every
 * scene has one shape.
 *
 * @param {Record<string, unknown>} data - A copy of the record's `data`.
 * @returns {void}
 */
function scenarioSqlData(data) {
    const isEntry = (entry) =>
        entry && typeof entry === "object" && !Array.isArray(entry) && !isAddressTuple(entry);
    const asMap = (entry) => (isEntry(entry) ? entry : { ref: entry });
    const asMaps = (value) => (Array.isArray(value) ? value.map(asMap) : value);
    for (const key of SCENE_ROLE_LISTS)
        data[key] = scenarioRoleUnion(data, key)
            .map((entry) => (isEntry(entry) ? entry.ref : entry))
            .filter((ref) => ref !== undefined && ref !== null && ref !== "");
    if (!Array.isArray(data.scenes)) return;
    data.scenes = data.scenes.map((scene) => {
        if (!isEntry(scene)) return scene;
        const copy = { ...scene };
        for (const key of [...SCENE_ROLE_LISTS, "maps"])
            if (key in copy) copy[key] = asMaps(copy[key]);
        if (Array.isArray(copy.obstacles))
            copy.obstacles = copy.obstacles.map((obstacle) =>
                isEntry(obstacle) && "cast" in obstacle ?
                    { ...obstacle, cast: asMaps(obstacle.cast) }
                :   obstacle,
            );
        return copy;
    });
}

/** Omit the Foundry export from SQL; the canonical index stays intact.
 * A scenario without the `gm` tag carries only what players may read, by
 * {@link playerScenarioNote}.
 * Keep encoding source keys as case-sensitive values in the SQL projection.
 * The canonical index retains its authored mapping object; DuckDB structs
 * cannot distinguish a and A as field names.
 */
function sqlRecord(record) {
    const { foundry, ...projected } = playerScenarioNote(record);
    if (isNoteRecord(record) && ["place", "affiliation"].includes(record.type)) {
        const key = record.type === "place" ? "government" : "seat";
        projected.data = {
            ...projected.data,
            [key]: referenceValue(projected.data?.[key]) ?? null,
        };
    }
    if (isNoteRecord(record) && projected.data) {
        const data = { ...projected.data };
        if (record.type === "scenario") scenarioSqlData(data);
        if (Array.isArray(data.homes)) data.homes = data.homes.map(referenceValue);
        if (Array.isArray(data.settlements))
            data.settlements = data.settlements.map((row) =>
                row && typeof row === "object" && Object.hasOwn(row, "location") ?
                    { ...row, location: referenceValue(row.location) }
                :   row,
            );
        projected.data = data;
    }
    const mappings = projected?.data?.mappings;
    if (
        record?.type !== "doc" ||
        !mappings ||
        typeof mappings !== "object" ||
        Array.isArray(mappings)
    )
        return projected;
    return {
        ...projected,
        data: {
            ...projected.data,
            mappings: Object.entries(mappings).map(([from, value]) => ({
                from,
                codes: Array.isArray(value) ? value : [value],
            })),
        },
    };
}

/**
 * Open a DuckDB view over the content index.
 *
 * The records are written as JSON Lines to a temporary file and read with
 * `read_json_auto`, rather than inserted row by row, because that is what makes
 * the queries readable: DuckDB infers a `STRUCT` for every nested object, so a
 * note's `sohl.weight` and `name.full` are addressed in a query exactly as they
 * are authored in the note. A column-per-path table would force
 * `"sohl.weight"` in quotes, and a JSON column would force `sohl->>'weight'`.
 *
 * `union_by_name` is what makes that work across a heterogeneous corpus: a
 * `sohl:` block differs by note type, and the inferred struct is the union of
 * every type's fields, with `NULL` where a record does not have one.
 *
 * `threads=1` so a result is byte-identical between runs. Rows tied under the
 * authored `ORDER BY` then fall back to the index's own order, which is itself
 * deterministic — the index is emitted sorted and byte-stable.
 *
 * ## A dependency is a schema
 *
 * A package that depends on another can tabulate what it depends on —
 * `FROM sohl.notes` — because each declared dependency's published index is
 * attached as a **schema** named after the package, with this package's own
 * notes staying at the unqualified `notes`.
 *
 * It is `FROM` rather than a fence property naming a file, for two reasons. A
 * path in authored content is a build artifact's name written into the corpus,
 * so renaming the artifact means sweeping every note that cites it — the
 * coupling the corpus move exists to undo. And *which dataset a query reads* is what
 * `FROM` is for: the same rule that keeps `_ref` and `_section` ordinary SQL,
 * visible where an author is already looking, rather than fence options.
 *
 * It costs no fetch. Every dependency's JSONL is already in the metadata cache
 * when a compile starts, because resolving addresses across packages needs it.
 *
 * @param {object[]} records - Content-index records, as
 *   {@link module:engine/content-index.collectContentIndex} returns them.
 * @param {object} [opts]
 * @param {string} [opts.dir] - Directory for the temporary file.
 * @param {Array<{id: string, file: string}>} [opts.dependencies] - Each
 *   declared dependency's cached index, attached as a schema named `id`.
 * @param {object} [opts.foreign] - Dependency records for site population resolution.
 * @param {object} [opts.addressContext] - Address resolution context.
 * @param {"all"|"public"} [opts.audience] - Whether to exclude GM notes from
 *   local and dependency relations.
 * @param {"all"|"public"} [opts.populationAudience=opts.audience] - Population visibility.
 * @param {string} [opts.memoryLimit] - The DuckDB memory budget, from
 *   the configuration's `sql.memoryLimit`
 *   (default {@link DEFAULT_SQL_MEMORY_LIMIT}).
 * @param {boolean} [opts.testMemoryLimit] - Test-only fixed 256 MB budget that
 *   takes precedence over `memoryLimit`. This is not authored configuration.
 * @param {string} [opts.contentBase] - The directory the records' paths are
 *   relative to, so a refused key is reported at its file and line.
 * @returns {ReturnType<typeof openDatabase>} The open database.
 */
export async function openNotesDatabase(records, opts = {}) {
    return openDatabase(records, opts);
}

/**
 * {@link openNotesDatabase} under a configuration's `sql.memoryLimit`.
 *
 * @param {object[]} records - Content-index records.
 * @param {{sql?: {memoryLimit?: string}}} config - The resolved configuration.
 * @param {NonNullable<Parameters<typeof openNotesDatabase>[1]>} [opts] - Load options.
 * @returns {ReturnType<typeof openNotesDatabase>} The open database.
 */
export function openConfiguredNotesDatabase(records, config, opts = {}) {
    return openNotesDatabase(records, { ...opts, memoryLimit: config?.sql?.memoryLimit });
}

/**
 * {@link createNotesDatabaseScope} under a configuration's `sql.memoryLimit`.
 *
 * @param {object[]} records - Content-index records.
 * @param {{sql?: {memoryLimit?: string}}} config - The resolved configuration.
 * @param {Parameters<typeof createNotesDatabaseScope>[1]} [options] - Shared load options.
 * @returns {ReturnType<typeof createNotesDatabaseScope>} The scope.
 */
export function createConfiguredNotesDatabaseScope(records, config, options = {}) {
    return createNotesDatabaseScope(records, {
        ...options,
        memoryLimit: config?.sql?.memoryLimit,
    });
}

/**
 * Open one audience connection, optionally in a session-owned instance.
 * @param {object[]} records - Content-index records.
 * @param {NonNullable<Parameters<typeof openNotesDatabase>[1]>} [opts] - Load options.
 * @param {object} [shared] - Session-owned SQL resources.
 */
async function openDatabase(
    records,
    {
        dir,
        dependencies = [],
        foreign,
        addressContext,
        audience = "all",
        populationAudience = audience,
        contentBase,
        testMemoryLimit = false,
        memoryLimit: configuredMemoryLimit = DEFAULT_SQL_MEMORY_LIMIT,
    } = {},
    shared,
) {
    const { DuckDBInstance } = await import("@duckdb/node-api");
    const dependencyRecords = dependencies
        .filter((dep) => dep?.id && dep?.file && fs.existsSync(dep.file))
        .map((dep) => ({
            dep,
            records: (dep.text ?? fs.readFileSync(dep.file, "utf8"))
                .split("\n")
                .filter((line) => line.trim())
                .map((line) => flattenPublishedAddresses(JSON.parse(line))),
        }));
    if (populationAudience === "public")
        assertPublicOfficePrivacy([
            ...records,
            ...dependencyRecords.flatMap((entry) => entry.records),
        ]);
    const complete = mergeSitePopulations(records, foreign).map((record) =>
        sqlRecord(encodeAddresses(projectPopulationRecord(record, populationAudience))),
    );
    const allChargenSources = [...complete, ...dependencyRecords.flatMap(({ records }) => records)];
    const chargenVisibleAddresses = new Set(
        publicContentRecords(allChargenSources)
            .filter((record) => !isDraftNote(record))
            .flatMap((record) => [
                noteAddressOf(record),
                encodeAddresses(record.address?.canonical),
            ]),
    );
    for (const record of allChargenSources)
        if (isGmNote(record) || isDraftNote(record)) {
            chargenVisibleAddresses.delete(noteAddressOf(record));
            chargenVisibleAddresses.delete(encodeAddresses(record.address?.canonical));
        }
    // Hidden providers remain resolution context, never public backing rows.
    const projectChargen = (record) => {
        const { chargen, publicChargen, ...rest } = record;
        const selected = audience === "public" ? publicChargen : chargen;
        if (!selected) return rest;
        if (audience === "public") {
            const sources = [
                noteAddressOf(record),
                selected.cultureAddress,
                selected.guideAddress,
                ...Object.keys(CHARGEN_RELATIONS)
                    .flatMap((key) => selected[key] ?? [])
                    .flatMap((row) => [
                        row.sourceAddress,
                        row.placeAddress,
                        row.occupationNote,
                        ...(row.skills ?? []),
                        ...(row.affiliations ?? []),
                    ]),
            ];
            if (sources.some((address) => address && !chargenVisibleAddresses.has(address)))
                return rest;
        }
        return { ...rest, chargen: selected };
    };
    const encoded = (audience === "public" ? publicContentRecords(complete) : complete).map(
        projectChargen,
    );
    const base = path.resolve(
        shared?.base ?? dir ?? fs.mkdtempSync(path.join(os.tmpdir(), "content-sql-")),
    );
    fs.mkdirSync(base, { recursive: true });
    const spillDir = shared?.spillDir ?? fs.mkdtempSync(path.join(base, "duckdb-"));
    if (shared) shared.spillDir = spillDir;
    const jsonl = path.join(base, "notes.jsonl");

    const memoryLimit = testMemoryLimit === true ? "256 MB" : configuredMemoryLimit;
    let instance;
    let connection;
    let load = "local relations";
    const close = () => {
        try {
            connection?.closeSync();
        } finally {
            try {
                if (!shared) instance?.closeSync();
                else shared.connections.delete(connection);
            } finally {
                if (!shared) {
                    fs.rmSync(spillDir, { recursive: true, force: true });
                    if (!dir) fs.rmSync(base, { recursive: true, force: true });
                }
            }
        }
    };
    try {
        instance =
            shared?.instance ??
            (await DuckDBInstance.create(":memory:", {
                memory_limit: memoryLimit,
                temp_directory: spillDir,
            }));
        if (shared) shared.instance = instance;
        connection = await instance.connect();
        if (shared) shared.connections.add(connection);
        await connection.run("SET threads=1");
        if (shared) {
            // Each connection resolves main.* and dependency schemas inside its
            // own catalog. Its base catalog holds only that audience's projected records.
            const catalog = `"__sql_${audience}"`;
            await connection.run(`ATTACH ':memory:' AS ${catalog}`);
            await connection.run(`USE ${catalog}`);
        }
        try {
            await createRelations(connection, jsonl, encoded, "", audience, shared);
        } catch (err) {
            // DuckDB names the clashing key but not the notes that spell it.
            if (/Duplicate name ".*" in struct/.test(String(err?.message))) {
                const lines = keyCaseCollisionDiagnostics(encoded, { contentBase });
                if (lines.length) {
                    const located = new Error(lines.join("\n"));
                    /** @type {any} */ (located).located = true;
                    throw located;
                }
            }
            throw err;
        }
        await createEventRelation(
            connection,
            path.join(base, "events.jsonl"),
            encoded,
            "",
            audience,
        );
        await createNameRelation(connection, path.join(base, "names.jsonl"), encoded, "", audience);
        await createRunRelation(connection, path.join(base, "runs.jsonl"), encoded, "", audience);
        await createNativeRelation(
            connection,
            path.join(base, "natives.jsonl"),
            encoded,
            "",
            audience,
        );
        await createWordRelations(connection, path.join(base, "notes"), complete, "", audience);
        await createChargenRelations(connection, path.join(base, "chargen"), encoded, "", audience);

        // One schema per declared dependency, so `FROM sohl.notes` reads the notes
        // that package published. Quoted, because a package id may carry a hyphen
        // (`sohl-thalorna`) and an unquoted identifier may not. Both views are
        // created, so `FROM sohl.entries` reads a dependency's stubs the same way.
        for (const { dep, records: dependency } of dependencyRecords) {
            load = `dependency ${dep.id} relations`;
            const schema = `"${String(dep.id).replace(/"/g, '""')}"`;
            await connection.run(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
            // A published index writes each Address as an object; a fence compares
            // the string an author writes, so each is flattened to it on load.
            const flat = path.join(
                base,
                `dependency-${String(dep.id).replace(/[^a-z0-9]/gi, "_")}.jsonl`,
            );
            const depComplete = dependency.map((record) => {
                const projected = sqlRecord(projectPopulationRecord(record, populationAudience));
                return { ...projected, publicChargen: projected.chargen };
            });
            const depRecords = (
                audience === "public" ?
                    publicContentRecords(depComplete)
                :   depComplete).map(projectChargen);
            await createRelations(connection, flat, depRecords, `${schema}.`, audience, shared);
            await createEventRelation(
                connection,
                flat.replace(/\.jsonl$/, "-events.jsonl"),
                depRecords,
                `${schema}.`,
                audience,
            );
            await createNameRelation(
                connection,
                flat.replace(/\.jsonl$/, "-names.jsonl"),
                depRecords,
                `${schema}.`,
                audience,
            );
            await createRunRelation(
                connection,
                flat.replace(/\.jsonl$/, "-runs.jsonl"),
                depRecords,
                `${schema}.`,
                audience,
            );
            await createNativeRelation(
                connection,
                flat.replace(/\.jsonl$/, "-natives.jsonl"),
                depRecords,
                `${schema}.`,
                audience,
            );
            await createWordRelations(
                connection,
                flat.replace(/\.jsonl$/, ""),
                depComplete,
                `${schema}.`,
                audience,
            );
            await createChargenRelations(
                connection,
                flat.replace(/\.jsonl$/, "-chargen"),
                depRecords,
                `${schema}.`,
                audience,
            );
        }

        load = "shared SQL views";
        // The market vocabulary supplies the query values, labels and trade descriptions.
        await connection.run(
            "CREATE VIEW market AS SELECT * FROM (VALUES " +
                MARKET_CLASSES.map(
                    (c) =>
                        `('${c.value}', '${c.name.replace(/'/g, "''")}', ` +
                        `'${c.trade.replace(/'/g, "''")}')`,
                ).join(", ") +
                ") AS t(value, name, trade)",
        );

        // The stub-inclusive reading of `notes`, in a schema of its own. Putting it
        // on the search path re-runs an authored query with unqualified `notes`
        // resolving to `entries`, which is how a fence that would gain rows from
        // the wider relation is found without parsing anybody's SQL — see
        // {@link prepareSqlTables}.
        await connection.run(`CREATE SCHEMA IF NOT EXISTS ${WITH_STUBS_SCHEMA}`);
        await connection.run(`CREATE VIEW ${WITH_STUBS_SCHEMA}.notes AS SELECT * FROM entries`);
        for (const relation of [
            "journals",
            "events",
            "names",
            "runs",
            "words",
            "affixes",
            "fields",
            "glossary",
            "language_lineage",
            "dictionary",
            "terms",
            ...LANGUAGE_RELATIONS.map(([name]) => name),
        ])
            await connection.run(
                `CREATE VIEW ${WITH_STUBS_SCHEMA}.${relation} AS SELECT * FROM main.${relation}`,
            );

        // Whether this index holds a stub at all, asked once. A corpus with none
        // pays nothing for the comparison above, which is every package that has
        // not started writing them.
        const hasStubs =
            (
                await connection.runAndReadAll(
                    "SELECT count(*) AS n FROM entries WHERE state = 'stub'",
                )
            ).getRowObjects()[0].n > 0;
        // Whether the comparison runs a query for this text.
        const stubCheckRuns = (sql) => hasStubs && mayReadNotes(sql);

        /**
         * How many rows a query loses by selecting `FROM notes` rather than
         * `FROM entries`.
         *
         * Answered by **running the author's query again** with unqualified `notes`
         * resolving to the stub-inclusive relation, rather than by reading the
         * `WHERE` clause. Reading it would mean parsing somebody else's SQL to work
         * out which types a fence covers, and being wrong about that is exactly the
         * silent failure the two views exist to prevent. Re-running is exact, and
         * it costs nothing at all for a corpus with no stub, which is the common
         * case and the only one that is asked twice for nothing. Nor does it
         * cost anything for a static query that never names `notes`: see
         * {@link mayReadNotes}.
         *
         * @param {string} sql - The query, as authored.
         * @param {number} rows - How many rows it selected as written.
         * @returns {Promise<number>} How many rows it would gain.
         */
        async function stubsExcluded(sql, rows) {
            if (!stubCheckRuns(sql)) return 0;
            try {
                const schema =
                    shared ? `__sql_${audience}.${WITH_STUBS_SCHEMA}` : WITH_STUBS_SCHEMA;
                await connection.run(`SET search_path='${schema}'`);
                const wider = await connection.runAndReadAll(sql);
                return Math.max(0, wider.getRowObjects().length - rows);
            } catch {
                // A query that cannot run under the wider relation has nothing to
                // say about stubs, and the failure it does have is reported by the
                // run that matters.
                return 0;
            } finally {
                await connection.run(shared ? `USE "__sql_${audience}".main` : "RESET search_path");
            }
        }

        return {
            addressContext: addressContext ?? {
                package: records.find((record) => record.package)?.package,
                types: new Set(Object.keys(NOTE_VOCABULARY)),
                system: "note",
            },
            stubsExcluded,
            // Whether `stubsExcluded` runs a query for this text at all.
            stubCheckRuns,
            // Each language code's note, for a page whose language is read from
            // its frontmatter.
            languageNotes: languageNotesByCode(encoded, (record) =>
                (
                    typeof record.package === "string" &&
                    typeof record.type === "string" &&
                    typeof record.shortcode === "string"
                ) ?
                    renderAddress({
                        package: record.package,
                        system: "note",
                        type: record.type,
                        shortcode: record.shortcode,
                    })
                :   undefined,
            ),
            async query(sql) {
                const reader = await connection.runAndReadAll(sql);
                return {
                    // From the result's schema, not from the rows: a query that
                    // selects nothing still has columns, and reporting *that* is
                    // what tells a stale query from an empty category.
                    columnNames: reader.columnNames(),
                    rows: reader
                        .getRowObjects()
                        .map((row) =>
                            Object.fromEntries(
                                Object.entries(row).map(([key, value]) => [key, toPlain(value)]),
                            ),
                        ),
                };
            },
            async close() {
                close();
            },
        };
    } catch (err) {
        close();
        if (/out of memory|memory limit/i.test(String(err?.message))) {
            const message =
                `SQL memory_limit ${memoryLimit} exhausted loading ${load}` +
                (err.sqlLoad ? ` (${err.sqlLoad})` : "") +
                "; raise `sql.memoryLimit` in the package configuration.";
            throw Object.assign(new Error(message, { cause: err }), {
                findings: [
                    {
                        code: "sql-memory-limit",
                        rule: "sql.memory-exhausted",
                        severity: "error",
                        message,
                    },
                ],
            });
        }
        throw err;
    }
}

/**
 * Own one isolated SQL instance per audience. Public backing records contain
 * only public population values. Openings are serialized, queries are not.
 * @param {object[]} records - The session's captured index.
 * @param {Omit<NonNullable<Parameters<typeof openNotesDatabase>[1]>, "audience"|"populationAudience"|"dir">} [options] - Shared load options.
 * @returns {{database: (audience: "all"|"public") => Promise<Awaited<ReturnType<typeof openNotesDatabase>>>, dispose: () => void}}
 */
export function createNotesDatabaseScope(records, options = {}) {
    const resources = new Map();
    const resourceFor = (audience) => {
        if (!resources.has(audience))
            resources.set(audience, {
                base: fs.mkdtempSync(path.join(os.tmpdir(), `content-sql-${audience}-`)),
                instance: undefined,
                spillDir: undefined,
                connections: new Set(),
                tables: new Map(),
            });
        return resources.get(audience);
    };
    const databases = new Map();
    let queue = Promise.resolve();
    let disposed = false;
    let failed = false;
    let released = false;
    const release = () => {
        if (released) return;
        released = true;
        for (const shared of resources.values()) {
            try {
                for (const connection of shared.connections) connection.closeSync();
            } finally {
                shared.connections.clear();
                shared.instance?.closeSync();
                shared.instance = undefined;
                fs.rmSync(shared.base, { recursive: true, force: true });
            }
        }
    };
    return {
        database(audience) {
            if (!["public", "all"].includes(audience))
                return Promise.reject(new Error(`Unknown SQL audience: ${audience}`));
            if (disposed || failed) return Promise.reject(new Error("SQL scope has been disposed"));
            if (!databases.has(audience)) {
                const pending = queue.then(async () => {
                    if (disposed || failed) throw new Error("SQL scope has been disposed");
                    try {
                        return await openDatabase(
                            records,
                            { ...options, audience, populationAudience: audience },
                            resourceFor(audience),
                        );
                    } catch (error) {
                        failed = true;
                        // The failed opening closed its own connection. An
                        // earlier audience can still be preparing results;
                        // its owner drains those preparations before dispose.
                        if ([...resources.values()].every((resource) => !resource.connections.size))
                            release();
                        throw error;
                    }
                });
                databases.set(audience, pending);
                queue = pending.then(
                    () => {},
                    () => {},
                );
            }
            return databases.get(audience);
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            // A caller may dispose while a lazy opening is still in flight.
            // Drain it before releasing its native connection and instance.
            void queue.then(release);
        },
    };
}

/**
 * The text that can make a query read a relation other than by an identifier
 * written out in it: a function that takes a relation's or a file's name as a
 * string or runs SQL handed to it, string building that could spell such a
 * name, session variables, parameters, catalog and pragma views, the
 * statements that read a relation without a `FROM`, and a second statement. Literals and comments count, so a word in either one matches.
 *
 * @type {RegExp}
 */
const DYNAMIC_RELATION =
    /\|\||;|\$|\?|\b(?:query|query_table|json_execute_serialized_sql|getvariable|read_\w*|glob|sniff_csv|parquet_\w*|duckdb_\w*|information_schema|pg_catalog|pragma\w*|sqlite_\w*|postgres_\w*|mysql_\w*|iceberg_\w*|delta_\w*|concat\w*|format|printf|replace|regexp_\w*|translate|chr|reverse|repeat|string_agg|array_to_string|list_\w*|set|reset|use|attach|create|macro|prepare|execute|call|table|pivot|unpivot|summarize|describe|show)\b/i;

/**
 * The text that can spell an identifier or a string other than letter for
 * letter: a backslash escape, a `U&` Unicode-escaped identifier or literal and
 * its `UESCAPE` clause, an `E'…'` escaped literal, and any character outside
 * ASCII.
 *
 * @type {RegExp}
 */
const ESCAPED_SPELLING = /[\\&]|uescape|(?<![\w$])e'|[^\x00-\x7f]/i;

/** The keywords that end a `FROM` clause at its own parenthesis depth. */
const FROM_CLAUSE_END =
    /^(?:where|group|having|qualify|window|order|limit|offset|union|except|intersect|select|returning)$/i;

/**
 * Whether a string literal can name a relation in a query's text, or can be
 * other than one literal spelt letter for letter.
 *
 * True for a quote that opens no complete literal, for a doubled quote
 * inside a literal, for two literals separated only by whitespace and
 * comments (SQL joins them into one), and for any literal inside a `FROM`
 * clause. A `FROM` clause starts at `FROM` or `JOIN` and runs, nested
 * parentheses included, to the first {@link FROM_CLAUSE_END} keyword at its
 * own depth or the parenthesis that closes it. It holds every place a literal
 * can name a relation: a literal read as a relation, a table function's
 * argument, every item of a `FROM` list and every join. A literal outside
 * every such clause is a value and names nothing.
 *
 * @param {string} text - A query, as authored.
 * @returns {boolean} True where some literal may name a relation.
 */
function literalMayNameRelation(text) {
    if (/'(?:[^']|'')*'(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*'/.test(text)) return true;
    const masked = maskLiterals(text);
    if (masked.includes("'")) return true;
    const literals = [];
    for (const match of text.matchAll(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g)) {
        if (!match[0].startsWith("'")) continue;
        if (match[0].slice(1, -1).includes("''")) return true;
        literals.push(match.index);
    }
    if (!literals.length) return false;
    const inFrom = new Array(masked.length).fill(false);
    let depth = 0;
    let from = -1;
    for (let i = 0; i < masked.length; i += 1) {
        const char = masked[i];
        if (char === "(") depth += 1;
        else if (char === ")") {
            depth -= 1;
            if (from >= 0 && depth < from) from = -1;
        } else if (/[A-Za-z_]/.test(char) && (i === 0 || !/\w/.test(masked[i - 1]))) {
            const word = /^\w+/.exec(masked.slice(i))[0];
            if (from < 0 && /^(?:from|join)$/i.test(word)) from = depth;
            else if (from === depth && FROM_CLAUSE_END.test(word)) from = -1;
        }
        inFrom[i] = from >= 0;
    }
    return literals.some((start) => inFrom[start]);
}

/**
 * Whether a query's text holds a double-quoted identifier spelt with anything
 * other than ASCII letters, digits and underscores.
 *
 * @param {string} text - A query, as authored.
 * @returns {boolean} True where some quoted identifier is not plain.
 */
function hasUnplainQuotedIdentifier(text) {
    for (const [, inner] of text.matchAll(/"((?:[^"]|"")*)"/g))
        if (!/^[A-Za-z0-9_]*$/.test(inner)) return true;
    return false;
}

/**
 * Whether a query can read the `notes` relation. False only for a query whose
 * text is demonstrably static and plainly spelt: it holds the letters `notes`
 * nowhere, in any case, none of the {@link DYNAMIC_RELATION} constructs, none
 * of the {@link ESCAPED_SPELLING} constructs, no double-quoted identifier
 * beyond ASCII letters, digits and underscores, and no string literal that
 * {@link literalMayNameRelation}. Anything else may read it, and has its stub
 * comparison run. The test reads text rather than DuckDB's parse, so the
 * answer is known before any statement runs.
 *
 * Only `notes` reads differently under the stub-inclusive search path. Every
 * other relation there is a view of the same rows, or fails to bind. A static
 * query names each relation it reads by an identifier in its text; DuckDB
 * folds an unquoted identifier to lower case and a quoted one spells its
 * letters, so a plainly spelt text without `notes` names no `notes`. Such a query selects
 * as many rows over both relations or fails over the wider one, and its stub
 * count is 0 either way without running it again.
 *
 * @param {string} sql - A query, as authored.
 * @returns {boolean} False only where the query cannot read `notes`.
 */
export function mayReadNotes(sql) {
    const text = String(sql ?? "");
    return (
        /notes/i.test(text) ||
        DYNAMIC_RELATION.test(text) ||
        ESCAPED_SPELLING.test(text) ||
        hasUnplainQuotedIdentifier(text) ||
        literalMayNameRelation(text)
    );
}

/**
 * The schema whose `notes` is the stub-inclusive relation.
 *
 * A name nothing authored would collide with, because it is put on the search
 * path underneath a query somebody else wrote.
 *
 * @type {string}
 */
const WITH_STUBS_SCHEMA = "__with_stubs";

/**
 * The record with its `nameSort` stated: the declared `name.sort`, otherwise
 * `name.full`. A record with no name has none.
 *
 * @param {object} record - An index record.
 * @returns {object} The record, with `nameSort` where it has a name.
 */
function withNameSort(record) {
    const key = nameSortOf(record);
    return key === undefined ? record : { ...record, nameSort: key };
}

/**
 * The record with both spellings of the audience tag in `tags`, where it
 * carries either.
 *
 * `gm` and `spoiler` are one tag. A GM note's `tags` holds `gm` and then
 * `spoiler`, in the place the first of them was written, so a query filtering
 * on `list_contains(tags, 'gm')` and one filtering on
 * `list_contains(tags, 'spoiler')` select the same rows.
 *
 * @param {object} record - An index record.
 * @returns {object} The record, with its `tags` completed where it is a GM note.
 */
function withAudienceTags(record) {
    if (!isGmNote(record)) return record;
    const audience = (entry) =>
        typeof entry === "string" &&
        [GM_TAG, SPOILER_TAG].includes(entry.trim().replace(/^#/, "").toLowerCase());
    const tags = [];
    for (const entry of Array.isArray(record.tags) ? record.tags : [record.tags]) {
        if (!audience(entry)) tags.push(entry);
        else if (!tags.includes(GM_TAG)) tags.push(GM_TAG, SPOILER_TAG);
    }
    return { ...record, tags };
}

/**
 * Create the note and documentation journal relations, and the ladder one of them
 * derives.
 *
 * **`entries` is every note row**, stubs included, plus a derived `nameSort` column
 * (the note's `name.sort`, otherwise its `name.full`) and a derived `state`
 * column:
 *
 * ```text
 * address IS NULL                 → stub
 * list_contains(tags, 'draft')    → draft
 * otherwise                       → full
 * ```
 *
 * A GM note's `tags` column holds both `gm` and `spoiler`, so a filter on
 * either spelling of the audience tag selects the same rows.
 *
 * The derivation lives here and nowhere else. Nothing is stored in the index,
 * no note can author it, and no query repeats the `CASE` — the same rule that
 * keeps `_ref` and `_section` ordinary SQL rather than fence options. The stub
 * test is `address IS NULL` because the index carries no bodies, and it is
 * exact: an address is emitted if and only if the body is non-empty on a type
 * an empty body suppresses.
 *
 * **`notes` is `entries` without the stubs**, which is what every authored
 * fence already means by it. A `notes` that silently gained stubs would grow
 * every table selecting over it with nobody deciding, and a build that exits 0
 * and produces the wrong output is the costly kind of failure. Adopting stubs
 * in a given table is a one-word edit an author makes on purpose; the fences
 * that are empty and would gain rows are warned about rather than changed.
 *
 * **The columns are asked for rather than assumed.** `union_by_name` infers the
 * union of what the rows carry, so a corpus in which no note carries a tag has
 * no `tags` column at all and naming it would fail to bind — which is a real
 * index, not a hypothetical one. So the shape is described first and each half
 * of the ladder falls back to a constant where its column is absent.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} file - Where to write the audience's JSONL.
 * @param {object[]} records - Complete index records, every Address a string.
 * @param {string} [prefix] - A schema to qualify the view names with.
 * @param {"all"|"public"} [audience] - Whether to leave out GM notes.
 * @returns {Promise<void>}
 */
async function createRelations(connection, file, records, prefix = "", audience = "all", shared) {
    if (!records.length) {
        await connection.run(
            `CREATE VIEW ${prefix}entries AS SELECT NULL::VARCHAR AS package, NULL::VARCHAR AS type, NULL::VARCHAR AS shortcode, NULL::STRUCT("full" VARCHAR) AS name, NULL::VARCHAR AS state WHERE false`,
        );
        await connection.run(`CREATE VIEW ${prefix}notes AS SELECT * FROM ${prefix}entries`);
        await connection.run(
            `CREATE VIEW ${prefix}journals AS SELECT *, NULL::VARCHAR AS documents FROM ${prefix}entries`,
        );
        return;
    }
    // Every record contributes its schema; only visible records contribute rows.
    let source;
    if (shared?.tables.has(prefix)) {
        source = `SELECT * FROM ${shared.tables.get(prefix)}`;
    } else {
        fs.writeFileSync(
            file,
            records
                .map((record) =>
                    JSON.stringify({
                        record: sortKeysDeep(withNameSort(withAudienceTags(record))),
                        visible:
                            shared ? !isGmNote(record) : audience !== "public" || !isGmNote(record),
                    }),
                )
                .join("\n"),
        );
        source = readJsonAuto(file);
        if (shared) {
            await connection.run("CREATE SCHEMA IF NOT EXISTS memory.__sql_base");
            const table = `memory.__sql_base.source${shared.tables.size}`;
            await createTableFromFile(connection, table, source);
            shared.tables.set(prefix, table);
            source = `SELECT * FROM ${table}`;
        }
    }
    const filter = !shared || audience === "public" ? " WHERE visible" : "";
    const read = records.length ? `SELECT record.* FROM (${source})${filter}` : source;
    const described = await connection.runAndReadAll(`DESCRIBE ${read}`);
    const columns = new Set(described.getRowObjects().map((row) => String(row.column_name)));
    // A row with no address is a stub. With no address column anywhere, every
    // row is one — which is what an index of nothing but unaddressable notes
    // says, and saying it is more honest than calling them all full.
    const stub = columns.has("address") ? "address IS NULL" : "true";
    // `tags:` is authored by hand: a single tag may be a scalar rather than a
    // list, so both readings are asked.
    const draft =
        columns.has("tags") ?
            "COALESCE(list_contains(TRY_CAST(tags AS VARCHAR[]), 'draft'), false) " +
            "OR COALESCE(TRY_CAST(tags AS VARCHAR) = 'draft', false)"
        :   "false";
    const select =
        `SELECT *, CASE WHEN ${stub} THEN 'stub' WHEN ${draft} THEN 'draft' ` +
        `ELSE 'full' END AS state FROM (${read})`;
    // Documentation journals have their own rows in the index, but are not
    // notes. Keep the same inferred columns and audience filtering for both.
    const journal = columns.has("documents") ? "documents IS NOT NULL" : "false";
    const entries = `SELECT * FROM (${select}) WHERE NOT (${journal})`;
    const journals =
        columns.has("documents") ?
            `SELECT * FROM (${select}) WHERE ${journal}`
        :   `SELECT *, NULL::VARCHAR AS documents FROM (${select}) WHERE false`;
    if (shared) {
        await connection.run(`CREATE VIEW ${prefix}entries AS ${entries}`);
        await connection.run(`CREATE VIEW ${prefix}journals AS ${journals}`);
    } else {
        await createTableFromFile(connection, `${prefix}entries`, entries);
        await createTableFromFile(connection, `${prefix}journals`, journals);
    }
    await connection.run(
        `CREATE VIEW ${prefix}notes AS SELECT * FROM ${prefix}entries WHERE state <> 'stub'`,
    );
}

/**
 * Create the `events` relation: one row per `data.events` entry, across every
 * note type that carries events, with the columns
 * {@link module:engine/event-rows.EVENT_COLUMNS} names.
 *
 * Its rows are derived from the same records `entries` reads, stubs included —
 * an event a stub states is still an event — and a GM note's events are left
 * out of the spoiler-free view exactly as the note is. A corpus with no event at all
 * still has the relation, empty, so a fence over it reports no rows rather than
 * a missing table.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} file - Where to write the rows.
 * @param {object[]} records - Index records, every Address a string.
 * @param {string} prefix - A schema to qualify the view name with.
 * @param {"all"|"public"} audience - Whether to leave out GM notes.
 * @returns {Promise<void>}
 */
async function createEventRelation(connection, file, records, prefix, audience) {
    const visible = audience === "public" ? publicContentRecords(records) : records;
    const rows = eventRows(visible, reckoningContext({ notes: records }), eventCalendars(records));
    if (!rows.length) {
        const columns = EVENT_COLUMNS.map((column) => {
            const type = EVENT_SORT_COLUMNS.includes(column) ? "DOUBLE" : "VARCHAR";
            return `NULL::${type} AS "${column}"`;
        });
        await connection.run(
            `CREATE VIEW ${prefix}events AS SELECT ${columns.join(", ")} WHERE false`,
        );
        return;
    }
    fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
    // `whenIn` and `untilIn` are keyed by calendar Address, and read as structs
    // whatever their number of keys, so `whenIn['<calendar>']` always binds.
    await createTableFromFile(connection, `${prefix}events`, readJsonAuto(file));
}

/**
 * Create authored name rows from own-note records, with audience filtering and
 * fixed scalar types even when every optional classification is null.
 * @param {object} connection - An open DuckDB connection.
 * @param {string} file - Where to write the rows.
 * @param {object[]} records - Index records, every Address a string.
 * @param {string} prefix - A schema to qualify the relation name with.
 * @param {"all"|"public"} audience - Whether to leave out GM notes.
 * @returns {Promise<void>}
 */
async function createNameRelation(connection, file, records, prefix, audience) {
    const rows = namesRows(audience === "public" ? publicContentRecords(records) : records);
    const columnTypes = NAME_COLUMNS.map((column) => [
        column,
        column === "line" || column === "column" ? "BIGINT" : "VARCHAR",
    ]);
    if (!rows.length) {
        const columns = columnTypes.map(([column, type]) => `NULL::${type} AS "${column}"`);
        await connection.run(
            `CREATE VIEW ${prefix}names AS SELECT ${columns.join(", ")} WHERE false`,
        );
        return;
    }
    fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
    const schema = columnTypes.map(([column, type]) => `'${column}': '${type}'`).join(", ");
    await createTableFromFile(
        connection,
        `${prefix}names`,
        `SELECT * FROM read_json('${file.replace(/'/g, "''")}', columns={${schema}}, ` +
            "format='newline_delimited', maximum_object_size=20000000)",
    );
}

/**
 * Create the `runs` relation: one row per span, div and verse div an own
 * note marks with `lang=`, `font=` or `enc=`, with the columns
 * {@link module:engine/run-rows.RUN_COLUMNS} names. The columns are declared
 * rather than inferred, so every value stays a string and none becomes a
 * struct key whose case DuckDB folds.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} file - Where to write the rows.
 * @param {object[]} records - Index records, every Address a string.
 * @param {string} prefix - A schema to qualify the relation name with.
 * @param {"all"|"public"} audience - Whether to leave out GM notes.
 * @returns {Promise<void>}
 */
async function createRunRelation(connection, file, records, prefix, audience) {
    const rows = runsRows(audience === "public" ? publicContentRecords(records) : records);
    await createTypedRelation(connection, file, `${prefix}runs`, rows, RUN_COLUMNS, [
        "line",
        "column",
    ]);
}

/** Project authored native entries into the natives SQL relation. */
async function createNativeRelation(connection, file, records, prefix, audience) {
    const visible = audience === "public" ? publicContentRecords(records) : records;
    await createTypedRelation(
        connection,
        file,
        `${prefix}natives`,
        nativeRows(visible),
        NATIVE_COLUMNS,
        ["word", "native"],
    );
}

/**
 * Create a relation whose columns are declared rather than inferred, so every
 * value stays a string or a number and none becomes a struct key whose case
 * DuckDB folds. An empty relation keeps its columns.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} file - Where to write the rows.
 * @param {string} name - The relation, schema-qualified where it is a dependency's.
 * @param {object[]} rows - Its rows.
 * @param {readonly string[]} columns - Its columns, in order.
 * @param {readonly string[]} integers - The columns that are `BIGINT`; the
 *   rest are `VARCHAR`.
 * @param {Readonly<Record<string, string>>} [types] - Explicit overrides for column types.
 * @returns {Promise<void>}
 */
async function createTypedRelation(connection, file, name, rows, columns, integers, types = {}) {
    const columnTypes = columns.map((column) => [
        column,
        types[column] ?? (integers.includes(column) ? "BIGINT" : "VARCHAR"),
    ]);
    if (!rows.length) {
        const nulls = columnTypes.map(([column, type]) => `NULL::${type} AS "${column}"`);
        await connection.run(`CREATE VIEW ${name} AS SELECT ${nulls.join(", ")} WHERE false`);
        return;
    }
    fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
    const schema = columnTypes.map(([column, type]) => `'${column}': '${type}'`).join(", ");
    await createTableFromFile(
        connection,
        name,
        `SELECT * FROM read_json('${file.replace(/'/g, "''")}', columns={${schema}}, ` +
            "format='newline_delimited', maximum_object_size=20000000)",
    );
}

/**
 * Create a relation as a table, so the JSONL behind it is parsed once when the
 * database opens rather than on every query. A view over `read_json_auto`
 * re-reads and re-parses the whole file for each query that touches it.
 *
 * Every relation built from a file goes through here; relations derived from
 * other relations stay views over them.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} name - The relation name, schema-qualified if needed.
 * @param {string} select - The `SELECT` that reads the file.
 * @returns {Promise<void>}
 */
async function createTableFromFile(connection, name, select) {
    try {
        await connection.run(`CREATE TABLE ${name} AS ${select}`);
    } catch (err) {
        err.sqlLoad = name;
        throw err;
    }
}

/**
 * Create the `words`, `affixes`, `fields`, `glossary`, `language_lineage`,
 * `dictionary` and `terms` relations: one row per language note's word, one per
 * its affix, one per its field, one per culture's or
 * affiliation's glossary entry as authored, one per language and ancestor, one
 * per word per language it is listed under, and one per term per owning note,
 * with the columns {@link module:engine/word-rows.WORD_COLUMNS},
 * {@link module:engine/word-rows.AFFIX_COLUMNS},
 * {@link module:engine/word-rows.FIELD_COLUMNS},
 * {@link module:engine/word-rows.GLOSSARY_COLUMNS},
 * {@link module:engine/word-rows.LINEAGE_COLUMNS},
 * {@link module:engine/dictionary-rows.DICTIONARY_COLUMNS} and
 * {@link module:engine/dictionary-rows.TERM_COLUMNS} name; then each relation
 * of a language's register, sounds, history and names, as
 * {@link module:engine/language-rows} derives them.
 *
 * Derived from the same records `entries` reads, stubs included, and a GM
 * note's rows are left out of the spoiler-free view exactly as the note is, while a
 * glossary entry's language still resolves through it. A corpus with no word
 * or no glossary entry still has the relation, empty.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} stem - Where to write the rows, before `-words.jsonl`,
 *   `-glossary.jsonl`, `-lineage.jsonl`, `-dictionary.jsonl` and `-terms.jsonl`.
 * @param {object[]} records - Index records, every Address a string.
 * @param {string} prefix - A schema to qualify the view names with.
 * @param {"all"|"public"} audience - Whether to leave out GM notes.
 * @returns {Promise<void>}
 */
async function createWordRelations(connection, stem, records, prefix, audience) {
    const visible = audience === "public" ? publicContentRecords(records) : records;
    const visibleAddresses = new Set(visible.map(noteAddressOf));
    await createRowRelation(
        connection,
        `${stem}-words.jsonl`,
        wordRows(visible, records),
        `${prefix}words`,
        WORD_COLUMNS,
    );
    await createRowRelation(
        connection,
        `${stem}-affixes.jsonl`,
        affixRows(visible),
        `${prefix}affixes`,
        AFFIX_COLUMNS,
    );
    await createRowRelation(
        connection,
        `${stem}-fields.jsonl`,
        fieldRows(visible),
        `${prefix}fields`,
        FIELD_COLUMNS,
    );
    await createRowRelation(
        connection,
        `${stem}-glossary.jsonl`,
        glossaryRows(visible, records),
        `${prefix}glossary`,
        GLOSSARY_COLUMNS,
    );
    await createRowRelation(
        connection,
        `${stem}-lineage.jsonl`,
        lineageRows(visible, records).filter(
            (row) => audience !== "public" || visibleAddresses.has(row.ancestor),
        ),
        `${prefix}language_lineage`,
        LINEAGE_COLUMNS,
    );
    const { dictionary, terms } = dictionaryAndTermRows(visible, records, { audience });
    const dictionaryTypes = {
        native: "STRUCT(enc VARCHAR, font VARCHAR, text VARCHAR)[]",
        etymology:
            "STRUCT(kind VARCHAR, language VARCHAR, language_tag VARCHAR, form VARCHAR, " +
            "parts STRUCT(form VARCHAR, gloss VARCHAR)[], root VARCHAR, frame VARCHAR)",
        senses: "STRUCT(text VARCHAR, bodies VARCHAR[])[]",
        usage: "VARCHAR[]",
        depth: "BIGINT",
        verbs: `STRUCT(invariant BOOLEAN, replaces VARCHAR, persons STRUCT(${VERB_PERSON_FIELDS.map((person) => `"${person.name}" VARCHAR`).join(", ")}))`,
    };
    const dictionaryFile = `${stem}-dictionary.jsonl`;
    if (dictionary.length) {
        // Declared types keep omitted sense/native keys null and preserve
        // nested/list types when a corpus has no stated grammar.
        fs.writeFileSync(dictionaryFile, dictionary.map((row) => JSON.stringify(row)).join("\n"));
        const schema = DICTIONARY_COLUMNS.map(
            (column) => `'${column}': '${dictionaryTypes[column] ?? "VARCHAR"}'`,
        ).join(", ");
        await createTableFromFile(
            connection,
            `${prefix}dictionary`,
            `SELECT * FROM read_json('${dictionaryFile.replace(/'/g, "''")}', columns={${schema}}, ` +
                "format='newline_delimited', maximum_object_size=20000000)",
        );
    } else {
        await createRowRelation(
            connection,
            dictionaryFile,
            dictionary,
            `${prefix}dictionary`,
            DICTIONARY_COLUMNS,
            dictionaryTypes,
        );
    }
    const termTypes = {
        senses: "STRUCT(text VARCHAR, bodies VARCHAR[])[]",
        usage: "VARCHAR[]",
        common: "BOOLEAN",
        origins: "VARCHAR[]",
        cultures: "VARCHAR[]",
    };
    const termsFile = `${stem}-terms.jsonl`;
    if (terms.length) {
        // Terms retain declared types even when every value of a column is null.
        fs.writeFileSync(termsFile, terms.map((row) => JSON.stringify(row)).join("\n"));
        const columns = TERM_COLUMNS.map(
            (column) => `CAST("${column}" AS ${termTypes[column] ?? "VARCHAR"}) AS "${column}"`,
        );
        await createTableFromFile(
            connection,
            `${prefix}terms`,
            `SELECT ${columns.join(", ")} FROM (${readJsonAuto(termsFile)})`,
        );
    } else {
        await createRowRelation(
            connection,
            termsFile,
            terms,
            `${prefix}terms`,
            TERM_COLUMNS,
            termTypes,
        );
    }
    for (const [name, rowsOf, columns] of LANGUAGE_RELATIONS)
        await createRowRelation(
            connection,
            `${stem}-${name}.jsonl`,
            rowsOf(visible, records),
            `${prefix}${name}`,
            columns,
            LANGUAGE_COLUMN_TYPES[name],
        );
}

const CHARGEN_RELATIONS = {
    occupations: [
        "cultureAddress",
        "key",
        "ordinal",
        "name",
        "description",
        "occupationNote",
        "skills",
        "affiliations",
    ],
    origins: ["chargenAddress", "key", "ordinal", "placeAddress", "name"],
    tables: [
        "chargenAddress",
        "cultureAddress",
        "key",
        "ordinal",
        "kind",
        "purpose",
        "originKey",
        "die",
    ],
    rows: [
        "chargenAddress",
        "cultureAddress",
        "tableKey",
        "ordinal",
        "ref",
        "sourceAddress",
        "name",
        "description",
        "placeAddress",
        "occupationNote",
        "skills",
        "affiliations",
        "weight",
        "rangeStart",
        "rangeEnd",
    ],
};

async function createChargenRelations(connection, stem, records, prefix, audience) {
    const visible =
        audience === "public" ?
            publicContentRecords(records).filter((record) => !isDraftNote(record))
        :   records;
    for (const [name, columns] of Object.entries(CHARGEN_RELATIONS)) {
        const rows = visible.flatMap((record) => {
            const data = record.chargen;
            if (!data || (name === "occupations" ? record.type !== "lore" : record.type !== "doc"))
                return [];
            const all = data[name] ?? [];
            return all.map((row) =>
                Object.fromEntries(columns.map((column) => [column, row[column] ?? null])),
            );
        });
        await createTypedRelation(
            connection,
            `${stem}-${name}.jsonl`,
            `${prefix}chargen_${name}`,
            rows,
            columns,
            ["ordinal", "die", "weight", "rangeStart", "rangeEnd"],
            {
                skills: "VARCHAR[]",
                affiliations: "VARCHAR[]",
            },
        );
    }
}

/**
 * Create one derived relation from its rows, or an empty one of its columns
 * when there are none, so a fence over it reports no rows rather than a
 * missing table.
 *
 * @param {object} connection - An open DuckDB connection.
 * @param {string} file - Where to write the rows.
 * @param {object[]} rows - The rows, each carrying every column.
 * @param {string} view - The qualified view name.
 * @param {readonly string[]} columns - Its columns, for the empty case.
 * @param {Readonly<Record<string, string>>} [types] - Each column's type, for
 *   the empty case; a column it leaves out is text. Without it, a whole-number
 *   column is a number and every other column text. `DOUBLE` and `STRUCT`
 *   columns are cast whatever the rows hold, so whole fractions and absent
 *   structured values keep the declared type.
 * @returns {Promise<void>}
 */
async function createRowRelation(connection, file, rows, view, columns, types) {
    if (!rows.length) {
        const typed = columns.map((column) => {
            const type =
                types ? (types[column] ?? "VARCHAR")
                : ROW_INTEGER_COLUMNS.includes(column) ? "BIGINT"
                : "VARCHAR";
            return `NULL::${type} AS "${column}"`;
        });
        await connection.run(`CREATE VIEW ${view} AS SELECT ${typed.join(", ")} WHERE false`);
        return;
    }
    fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
    const casts = Object.entries(types ?? {})
        .filter(([, type]) => type === "DOUBLE" || type.startsWith("STRUCT("))
        .map(([column, type]) => `CAST("${column}" AS ${type}) AS "${column}"`);
    const source = readJsonAuto(file);
    await createTableFromFile(
        connection,
        view,
        casts.length ? `SELECT * REPLACE (${casts.join(", ")}) FROM (${source})` : source,
    );
}

/**
 * The `read_json_auto` clause both the own-notes view and a dependency's use.
 *
 * Written once because the options are the load-bearing part, not the file:
 * `union_by_name` is what makes a heterogeneous corpus one relation — a `sohl:`
 * block differs by note type, and the inferred struct is the union of every
 * type's fields with `NULL` where a record lacks one. A dependency's index has
 * exactly the same shape and needs exactly the same reading.
 *
 * `map_inference_threshold=-1` keeps every object a struct. Left at its default,
 * DuckDB reads an object whose keys are sparsely spread across rows (the mean
 * share of rows carrying a key falls under `field_appearance_threshold`) as a
 * map, so `data.<key>` changes meaning with the corpus: one more field on one
 * note can turn a plain comparison into a JSON conversion error.
 *
 * @param {string} file - The JSONL to read.
 * @returns {string} The `SELECT … FROM read_json_auto(…)` clause.
 */
function readJsonAuto(file) {
    return (
        `SELECT * FROM read_json_auto('${file.replace(/'/g, "''")}', ` +
        `format='newline_delimited', union_by_name=true, maximum_object_size=20000000, ` +
        `map_inference_threshold=-1)`
    );
}

/**
 * Run one authored query and shape its result for the renderer.
 *
 * @param {object} db - From {@link openNotesDatabase}.
 * @param {string} sql - The query, as authored.
 * @returns {Promise<{columns: string[], rows: object[]}>} The rendered columns
 *   — every selected alias except the underscore-prefixed ones — and the rows.
 */
export async function runSqlQuery(db, sql) {
    const { rows, columnNames } = await db.query(sql);
    if (db.addressContext?.package) {
        for (const row of rows) {
            const value = row[RENDER_ALIASES.ref];
            if (!value) continue;
            const tuple = parseAddress(value, db.addressContext, { declared: true });
            if (tuple.reason)
                throw Object.assign(new Error(`SQL _ref is not an Address: ${value}`), {
                    rule: "table.sql-reference-invalid",
                });
            row[RENDER_ALIASES.ref] = tuple;
        }
    }
    return { columns: columnNames.filter((key) => !key.startsWith("_")), rows };
}

/**
 * One DuckDB value as the plain JavaScript the renderer works with.
 *
 * DuckDB returns its own wrapper for every non-primitive: a list is a
 * `DuckDBListValue` holding `items`, a struct a `DuckDBStructValue` holding
 * `entries`, and — the one that would otherwise reach a cell as `[object
 * Object]` — a decimal is `{width, scale, value}`, where `1.5` arrives as
 * `value: 15n, scale: 1`. Everything else DuckDB wraps (dates, timestamps,
 * intervals, blobs) renders through its own `toString`, which is the value a
 * reader expects to see.
 *
 * A struct is deliberately left an object: a column that resolves to one is a
 * mistake the renderer reports rather than prints.
 *
 * @param {unknown} value - As DuckDB returned it.
 * @returns {unknown} The plain value.
 */
function toPlain(value) {
    if (value == null || typeof value !== "object") return value;
    if (Array.isArray(value.items)) return value.items.map(toPlain);
    if (value.entries && typeof value.entries === "object") {
        return Object.fromEntries(
            Object.entries(value.entries).map(([key, entry]) => [key, toPlain(entry)]),
        );
    }
    if (typeof value.scale === "number" && value.value != null) {
        return Number(value.value) / 10 ** value.scale;
    }
    if (value.constructor?.name?.startsWith("DuckDB")) return String(value);
    return value;
}

/**
 * One value as the text a cell shows.
 *
 * DuckDB returns an integer as a `BigInt`, which `String()` renders without its
 * `n` — but a struct or a list would stringify as `[object Object]`, so those
 * are refused rather than printed. A list of scalars is joined, because that is
 * what a `tags` column means.
 *
 * @param {unknown} value - The cell value.
 * @param {string} column - Its column, named in the message.
 * @returns {string} The cell.
 */
function cellText(value, column) {
    if (value == null || value === "") return EMPTY_CELL;
    if (Array.isArray(value)) {
        if (value.some((entry) => entry != null && typeof entry === "object")) {
            throw Object.assign(new Error(`column "${column}" resolves to a list of objects`), {
                rule: "table.sql-cell-object-list",
            });
        }
        return value.length ? escapeCell(value.join(", ")) : EMPTY_CELL;
    }
    if (typeof value === "object" && !(value instanceof Date)) {
        throw Object.assign(new Error(`column "${column}" resolves to an object`), {
            rule: "table.sql-cell-object",
        });
    }
    if (typeof value === "boolean") return value ? "yes" : "no";
    if (typeof value === "bigint") return escapeCell(value.toString());
    return escapeCell(value);
}

/**
 * Render one query's result as markdown.
 *
 * A `_ref` alias makes the row's **first rendered column** a wikilink to that
 * address; the reference is dropped when nothing can be linked, so a table never
 * ships a link that does not resolve. A `_section` alias splits the result into
 * a headed table per distinct value, in the order the rows arrive — so the
 * authored `ORDER BY` decides the section order too, and one query replaces the
 * forty near-identical blocks it would otherwise take.
 *
 * **A result selecting nothing still renders its header and rule.** The finding
 * is the point, not withholding the output: an authored heading with an empty
 * table under it says the query ran and matched nothing, where a heading with
 * *nothing* under it reads as a page that failed to build.
 *
 * @param {{columns: string[], rows: object[]}} result - From
 *   {@link runSqlQuery}.
 * @param {object} [opts]
 * @param {(ref: string) => boolean} [opts.linkable] - Whether an address can be
 *   linked to; defaults to linking any non-empty `_ref`.
 * @param {number} [opts.sectionLevel=2] - Heading level for `_section`.
 * @param {object} [opts.addressContext] - Address resolution context.
 * @returns {string} The markdown.
 */
export function renderSqlTable(
    result,
    { linkable = () => true, sectionLevel = 2, addressContext } = {},
) {
    const { columns, rows } = result;
    if (!columns.length)
        throw Object.assign(new Error("query selects no rendered column"), {
            rule: "table.sql-render-column-required",
        });

    // One group with no rows, so the header and the alignment rule are emitted
    // for a result that selects nothing.
    const groups = rows.length ? [] : [{ section: null, rows: [] }];
    for (const row of rows) {
        const section =
            Object.hasOwn(row, RENDER_ALIASES.section) ?
                String(row[RENDER_ALIASES.section] ?? "")
            :   null;
        const last = groups[groups.length - 1];
        if (last && last.section === section) last.rows.push(row);
        else groups.push({ section, rows: [row] });
    }

    const out = [];
    for (const group of groups) {
        if (group.section !== null) {
            out.push(`${"#".repeat(sectionLevel)} ${group.section}`, "");
        }
        const cells = group.rows.map((row) =>
            columns.map((column, index) => {
                const text = cellText(row[column], column);
                const written = row[RENDER_ALIASES.ref];
                if (index !== 0 || !written) return text;
                const ref =
                    isAddressTuple(written) ? written : (
                        parseAddress(written, addressContext ?? {}, { declared: true })
                    );
                if (ref.reason)
                    throw Object.assign(
                        new Error(`SQL _ref needs a complete Address context: ${written}`),
                        { rule: "table.sql-reference-context" },
                    );
                if (!linkable(ref)) return text;
                // A wikilink's own separator is a literal `|`, written `\|`
                // inside a table cell, so the label must not carry one.
                return `[[${renderAddress(ref)}\\|${text.replace(/\\?\|/g, "/")}]]`;
            }),
        );
        const align = columns.map((_column, index) => {
            const shown = cells.map((row) => row[index]).filter((cell) => cell !== EMPTY_CELL);
            const numeric =
                shown.length > 0 &&
                shown.every((cell) => cell.trim() !== "" && Number.isFinite(Number(cell)));
            return numeric ? "---:" : "---";
        });
        const line = (values) => `| ${values.join(" | ")} |`;
        out.push(line(columns.map(escapeCell)), line(align), ...cells.map(line));
        if (group !== groups[groups.length - 1]) out.push("");
    }
    return out.join("\n");
}

/**
 * Run every `sql` directive in a set of note bodies, ahead of expansion.
 *
 * **Why a separate pass.** DuckDB's API is asynchronous and
 * {@link module:engine/content-tables.expandContentTables} is not — nor should
 * it become so: two of its three callers are synchronous, and one of those,
 * `renderPages`, is exported. Preparing the results first keeps every one of
 * those signatures intact, and it is the shape the index is heading for anyway —
 * the corpus enumerated once, each pass reading the answer rather than
 * deriving it again.
 *
 * A query that fails is recorded rather than thrown, so one bad directive costs
 * its own table and not the whole build's report.
 *
 * @param {object} db - From {@link openNotesDatabase}.
 * @param {Array<{source: string, markdown: string, frontmatter?: object, authoredSqlBlocks?: number}>} sources -
 *   The bodies to scan. `joinGeneratedSections` records the number of authored
 *   fences; following generated event fences need no stub comparison.
 * @param {object} [opts]
 * @param {(ref: string) => boolean} [opts.linkable] - Passed to
 *   {@link renderSqlTable}.
 * @param {(source: string, frontmatter?: object) => string|undefined} [opts.pageLanguage] -
 *   The language of the note a body belongs to, which a dictionary or a
 *   glossary does not tag; absent, it is read from the body's frontmatter.
 * @param {object[]} [opts.records] - Content-index records, narrowed to the
 *   audience this surface publishes to. Given them, the result also carries
 *   `pageLists`, so one prepared object answers every corpus-reading directive
 *   a body can hold and a caller looks results up in one place.
 * @param {Map<string, {columnNames: string[], rows: object[]}>} [opts.answered] -
 *   Results already read from `db`, by query text, each exactly what that
 *   query returns; a fence with one of these texts runs no SQL of its own.
 * @param {"every"|"empty"|"empty-including-allowed"} [opts.stubCheck="every"] - Which authored fences
 *   are asked again over the stub-inclusive relation. `every` counts the
 *   stubs each one leaves out. `empty` asks only a fence that selects no
 *   rows and does not allow that. `empty-including-allowed` also asks empty
 *   fences that allow empty results. Other fences record `stubsExcluded: 0`.
 * @param {boolean} [opts.skip=false] - Run no query: a check build's
 *   preparation. Each fence that passes its own checks records the skipped
 *   result {@link module:engine/content-tables.skippedSqlResult}, and `db` may
 *   be absent.
 * **Keyed by note, then by the directive's ordinal within it** — not by its
 * line. The passes do not agree on what a body is: `walkMarkdownTree` trims it,
 * while the link checker strips the frontmatter fence and leaves the newlines
 * that followed, so the same directive sits on different lines in each. Its
 * position in the sequence of fences is the same in both.
 *
 * @returns {Promise<Map<string, Array<{markdown?: string, rows?: number, emptyRule?: string,
 *   stubsExcluded?: number, allowEmpty: boolean, reason?: string, rule?: string,
 *   line?: number, column?: number, findings?: Array<{rule: string, message: string}>}>>>}
 *   Note to results, in document order.
 */
export async function prepareSqlTables(
    db,
    sources,
    { linkable, records, pageLanguage, answered, stubCheck = "every", skip = false } = {},
) {
    const prepared = new Map();
    if (records) prepared.pageLists = preparePageLists(records, sources);
    // The corpus does not change while a preparation runs, so a query written
    // twice has one answer in each stub context. The normal result and the
    // inclusive comparison occupy separate fields of the same cache entry.
    // Each result use gets a copy because a caller rewrites the rows.
    const answers = new Map();
    for (const [sql, result] of answered ?? []) answers.set(sql, { result });
    const reader = {
        ...db,
        async query(sql) {
            if (!answers.has(sql)) answers.set(sql, { result: await db.query(sql) });
            return structuredClone(answers.get(sql).result);
        },
        async stubsExcluded(sql, rows) {
            const answer = answers.get(sql);
            if (!Object.hasOwn(answer, "excluded"))
                answer.excluded = await db.stubsExcluded?.(sql, rows);
            return answer.excluded;
        },
    };
    let labels;
    const labelOf = (address) => labels.get(address);
    const languageOf =
        pageLanguage ?? ((_source, frontmatter) => frontmatterLanguage(frontmatter, db));
    if (skip && db) throw new Error("A skipped SQL preparation runs no query; pass no database");
    for (const { source, markdown, frontmatter, authoredSqlBlocks = Infinity } of sources) {
        const blocks = findSqlBlocks(markdown);
        if (!blocks.length) continue;
        const forNote = [];
        prepared.set(source, forNote);
        for (const [ordinal, block] of blocks.entries()) {
            try {
                if (block.problems.length) {
                    forNote.push({
                        reason: block.problems.join("; "),
                        findings: block.findings,
                        allowEmpty: block.allowEmpty,
                    });
                    continue;
                }
                const reference = findFileReference(block.query);
                if (reference) {
                    forNote.push({
                        reason: `\`${reference.text}\` is not available to a query; a query selects notes by property, tag or address`,
                        rule: "table.sql-file-reference",
                        line: block.line + 1 + reference.line,
                        column: reference.column,
                        allowEmpty: block.allowEmpty,
                    });
                    continue;
                }
                if (skip) {
                    forNote.push(skippedSqlResult(block));
                    continue;
                }
                db.locate?.(
                    ordinal >= authoredSqlBlocks ? "event-view" : "sql-block",
                    source,
                    ordinal >= authoredSqlBlocks ? undefined : block.line,
                    block.indent.length + 1,
                    block.query,
                );
                const result = await runSqlQuery(reader, block.query);
                const options = {
                    linkable,
                    addressContext: db.addressContext,
                    sectionLevel: block.sectionLevel,
                };
                const setAs =
                    block.layout === "dictionary" ? renderDictionary
                    : block.layout === "glossary" ? renderGlossary
                    : undefined;
                if (setAs && !labels) {
                    db.locate?.("labels");
                    labels = await noteLabels(db);
                }
                const markdown =
                    setAs ?
                        setAs(result, {
                            ...options,
                            labelOf,
                            showKey: block.showKey,
                            pageLanguage: languageOf(source, frontmatter),
                            pageOwner:
                                (
                                    typeof frontmatter?.type === "string" &&
                                    typeof frontmatter.shortcode === "string" &&
                                    db.addressContext?.package
                                ) ?
                                    renderAddress({
                                        package: db.addressContext.package,
                                        system: "note",
                                        type: frontmatter.type,
                                        shortcode: frontmatter.shortcode,
                                    })
                                :   undefined,
                            entryAnchors: false,
                        })
                    :   renderSqlTable(result, options);
                // Count rows gained from stubs when an empty table needs a finding.
                // Generated event views read entries and events, whose meaning
                // is identical in both stub contexts.
                let stubsExcluded = 0;
                if (
                    ordinal < authoredSqlBlocks &&
                    (stubCheck === "every" ||
                        (result.rows.length === 0 &&
                            (stubCheck === "empty-including-allowed" || !block.allowEmpty)))
                ) {
                    db.locate?.(
                        "stubs-excluded",
                        source,
                        block.line,
                        block.indent.length + 1,
                        block.query,
                    );
                    stubsExcluded = await reader.stubsExcluded(block.query, result.rows.length);
                }
                forNote.push({
                    markdown,
                    rows: result.rows.length,
                    emptyRule: "table.sql-empty",
                    stubsExcluded,
                    allowEmpty: block.allowEmpty,
                });
            } catch (err) {
                // A failure that names no rule is the database's own, such as
                // a column or table that does not exist.
                forNote.push({
                    reason: String(err?.message ?? err).split("\n")[0],
                    rule: err?.rule ?? "table.sql-query-failed",
                    allowEmpty: block.allowEmpty,
                });
            }
        }
    }
    return prepared;
}

/**
 * Every note's `name.full`, by its Address in the `note` system, across this
 * package's relations and each dependency's: what a dictionary prints for a
 * citation, a body and a language.
 *
 * @param {object} db - From {@link openNotesDatabase}.
 * @returns {Promise<Map<string, string>>} Address to name.
 */
async function noteLabels(db) {
    const labels = new Map();
    let schemas = [];
    try {
        schemas = (
            await db.query(
                "SELECT DISTINCT table_schema AS schema_name FROM information_schema.tables " +
                    "WHERE table_catalog = current_database() AND table_name = 'entries' " +
                    "ORDER BY table_schema",
            )
        ).rows.map((row) => String(row.schema_name));
    } catch {
        return labels;
    }
    for (const schema of schemas) {
        try {
            const { rows } = await db.query(
                `SELECT package, type, shortcode, name.full AS label ` +
                    `FROM "${schema.replace(/"/g, '""')}".entries WHERE name.full IS NOT NULL`,
            );
            for (const row of rows) {
                if (!row.package || !row.type || !row.shortcode) continue;
                const key = renderAddress({
                    package: String(row.package),
                    system: "note",
                    type: String(row.type),
                    shortcode: String(row.shortcode),
                });
                if (!labels.has(key)) labels.set(key, String(row.label));
            }
        } catch {
            // A relation whose records carry no name has no label to give.
        }
    }
    return labels;
}

/**
 * The language a note's frontmatter says it is in: a language note's own
 * Address, else the note of its language — the code the content index derived
 * for it where the frontmatter is its record, else its own `data.lang`.
 *
 * @param {object|undefined} frontmatter - The note's frontmatter or record.
 * @param {object} db - From {@link openNotesDatabase}, for its Address context
 *   and its language notes.
 * @returns {string|undefined} The language's Address.
 */
function frontmatterLanguage(frontmatter, db) {
    if (!frontmatter || typeof frontmatter !== "object") return undefined;
    const context = db.addressContext ?? {};
    if (
        String(frontmatter.type ?? "").toLowerCase() === "skill" &&
        frontmatter.subType === "language" &&
        context.package &&
        typeof frontmatter.shortcode === "string"
    )
        return renderAddress({
            package: context.package,
            system: "note",
            type: "skill",
            shortcode: frontmatter.shortcode,
        });
    const code = frontmatter.lang ?? frontmatter.data?.lang;
    return typeof code === "string" ? db.languageNotes?.get(code) : undefined;
}

/**
 * The inline scalar SQL a check build leaves unanswered. Each query reads as
 * the value 0, so the expression around it still renders and arithmetic over
 * it still succeeds, and no query runs.
 *
 * @param {Array<{source: string, markdown: string, frontmatter?: object}>} sources - The bodies to scan.
 * @returns {Map<string, Map<string, {value: number, skipped: true}>>} Note to query to value.
 */
export function skippedInlineSqlExpressions(sources) {
    const byNote = new Map();
    for (const { source, markdown, frontmatter } of sources) {
        const queries = sqlQueriesInMarkdown(markdown, frontmatter);
        if (queries.length)
            byNote.set(
                source,
                new Map(queries.map((query) => [query, { value: 0, skipped: true }])),
            );
    }
    return byNote;
}

/** Evaluate scalar SQL calls before synchronous Markdown renderers run. */
export async function prepareInlineSqlExpressions(db, sources) {
    const byNote = new Map();
    const cache = new Map();
    for (const { source, markdown, frontmatter } of sources) {
        const queries = sqlQueriesInMarkdown(markdown, frontmatter);
        if (!queries.length) continue;
        const values = new Map();
        byNote.set(source, values);
        for (const query of queries) {
            db.locate?.("inline-sql", source, undefined, undefined, query);
            if (!cache.has(query)) {
                try {
                    const result = await db.query(query);
                    if (result.columnNames.length !== 1 || result.rows.length !== 1) {
                        cache.set(query, {
                            error: "scalar SQL needs exactly one column and one row",
                            rule: "expression.sql-result-shape",
                        });
                    } else {
                        const value = result.rows[0][result.columnNames[0]];
                        if (value === null || value === undefined || value === "") {
                            // Private metadata can distinguish unavailable values from query faults.
                            cache.set(query, {
                                error: "scalar SQL result is empty",
                                rule: "expression.sql-result-empty",
                                empty: true,
                            });
                        } else {
                            if (!["string", "number", "boolean", "bigint"].includes(typeof value))
                                cache.set(query, {
                                    error: "scalar SQL result must be a number, string, Boolean, or null",
                                    rule: "expression.sql-result-type",
                                });
                            else cache.set(query, { value });
                        }
                    }
                } catch (error) {
                    cache.set(query, {
                        error: String(error?.message ?? error).split("\n")[0],
                        rule: "expression.sql-query-failed",
                    });
                }
            }
            values.set(query, cache.get(query));
        }
    }
    return byNote;
}

/**
 * Each note's generated sections — the derived lists and the event views — see
 * {@link module:engine/generated-sections}.
 *
 * @param {object|undefined} db - From {@link openNotesDatabase}, over
 *   `records`; absent, no event view is asked for.
 * @param {object[]} records - Content-index records, of the audience the
 *   surface publishes to.
 * @param {string} contentBase - Root of the content tree.
 * @param {object} [opts]
 * @param {string|Set<string>} [opts.only] - The note file, or files, to give
 *   sections to; absent, every note.
 * @param {string|Set<string>} [opts.eventOnly=opts.only] - Restrict event views while retaining the other generated sections.
 * @param {Map<string, object>} [opts.foreignStubs] - Unaddressable dependency records.
 * @param {Map<string, object>} [opts.foreignIndex] - The fetched indexes, whose
 *   places, affiliations and works the lists take in.
 * @param {object} [opts.config] - The resolved configuration.
 * @param {Map<string, Map<string, string>>} [opts.derived] - The derived
 *   lists, from an earlier call over the same records, which are not derived
 *   again.
 * @param {Map<string,{raw?:string}>} [opts.parsed] - Captured source locators.
 * @param {"public"|"all"} [opts.audience="public"] - Population visibility.
 * @param {boolean} [opts.includeGm=false] - Include GM-tagged notes with public field visibility.
 * @param {object[]} [opts.all=records] - Complete records for lexical lineage
 *   traversal through providers outside the surface's audience.
 * @param {import("./diagnostic-rules.mjs").ExceptionTracker | import("./exception-run.mjs").ExceptionStage} [opts.exceptionTracker] - Shared run-scoped exception participant for the derived sections' findings.
 * @param {Set<string>} [opts.settlementWarnings] - Warnings already emitted in this session.
 * @returns {Promise<{sections: Map<string, string>, views: Set<string>,
 *   derived: Map<string, Map<string, string>>,
 *   lexical: Map<string, import("./lexical-sections.mjs").LexicalSection[]>,
 *   declared: Map<string, Array<{slug:string,heading:string,markdown:string}>>,
 *   answers: Map<string, {columnNames: string[], rows: object[]}>}>} Note file to its sections,
 *   joined in order; the files whose sections hold an event view's fence; the
 *   derived lists alone; and the event-view fences already answered, by query.
 */
export async function generatedSectionsFor(
    db,
    records,
    contentBase,
    {
        only,
        eventOnly = only,
        foreignIndex,
        foreignStubs,
        config,
        derived: given,
        all = records,
        parsed,
        audience = "public",
        includeGm = false,
        exceptionTracker,
        settlementWarnings,
    } = {},
) {
    const notes = records.filter((record) => isNoteRecord(record));
    const fileOf = (record) => noteFile(contentBase, record);
    // Imported here for the cycle reason the index is: the derivations read
    // the map world, which reaches the content index.
    const derived =
        given ??
        (await import("./derived-sections.mjs")).derivedSections(notes, {
            fileOf,
            foreignIndex,
            foreignStubs,
            config,
            only,
            all,
            rawOf: (file) => parsed?.get(file)?.raw,
            audience,
            includeGm,
            exceptionTracker,
            settlementWarnings,
        });
    const answers = new Map();
    const views =
        db ? await eventViewSections(db, notes, fileOf, eventOnly, answers, config) : new Map();
    const sections = new Map();
    const declared = new Map();
    for (const file of new Set([...derived.keys(), ...views.keys()])) {
        const lists = new Map(derived.get(file));
        const tables = [];
        for (const [slug, heading] of [
            ["settlements", "Settlements"],
            ["sites", "Sites"],
            ["settlementindex", "Settlement index"],
            [CURRENCY_TABLE_SLUG, CURRENCY_TABLE_HEADING],
        ]) {
            const markdown = lists.get(slug);
            if (markdown)
                tables.push({ slug, heading, markdown: markdown.replace(/^#[^\n]*\n\s*/, "") });
            lists.delete(slug);
        }
        if (tables.length) declared.set(file, tables);
        const text = joinSections([lists, views.get(file)]);
        if (text) sections.set(file, text);
    }
    // An adventure's views are placed under its own headings, as the
    // settlement tables are. Imported here for the cycle reason the derived
    // sections are: the views read the note vocabulary.
    const { adventureViewSections } = await import("./adventure-views.mjs");
    for (const [file, placed] of adventureViewSections(notes, {
        fileOf,
        foreignIndex,
        config,
        only,
        bodyOf: (file) => {
            const captured = parsed?.get(file)?.body;
            if (typeof captured === "string") return captured;
            try {
                return parseMarkdownFile(file, { renderDescription: false }).body;
            } catch {
                return undefined;
            }
        },
    }))
        declared.set(file, [...(declared.get(file) ?? []), ...placed]);
    // Automatic sections follow their source's audience even in a Foundry
    // corpus containing both public and private packs. Explicit SQL keeps
    // the database audience the caller requested.
    const publicRecords = publicContentRecords(records);
    const publicOwners = lexicalSectionsFor(publicRecords, all);
    const allOwners =
        publicRecords.length === records.length ?
            publicOwners
        :   lexicalSectionsFor(records, all, { audience: includeGm ? "public" : "all" });
    const lexical = new Map();
    for (const note of notes) {
        const owners = isGmNote(note) || includeGm ? allOwners : publicOwners;
        const key = renderAddress({
            package: note.package,
            system: "note",
            type: note.type,
            shortcode: note.shortcode,
        });
        if (owners.has(key) && !outsideOnly(only, fileOf(note)))
            lexical.set(fileOf(note), owners.get(key));
    }
    return { sections, views: new Set(views.keys()), derived, lexical, declared, answers };
}

/**
 * Join each note's generated sections to its body among the sources a
 * preparation answers, so the fences the event views hold are answered with
 * the author's own, in order after them. A note whose sections hold a fence
 * and whose body holds no directive of its own joins the sources, its body
 * read as {@link prepareTreeSqlTables} reads one.
 *
 * The expansion every surface runs appends the same text again, from the
 * `generated` {@link attachGeneratedSections} sets on the note's results —
 * see {@link module:engine/content-tables.expandContentTables}.
 *
 * @param {{sections: Map<string, string>, views: Set<string>}} generated -
 *   From {@link generatedSectionsFor}.
 * @param {Array<{source: string, markdown: string, frontmatter?: object, authoredSqlBlocks?: number}>} sources -
 *   The bodies to answer, extended in place.
 * @param {Map<string, {body: string, frontmatter: object|null}>} [parsed] -
 *   Notes already parsed, keyed by file; a note absent from it is read.
 * @returns {void}
 */
export function joinGeneratedSections(generated, sources, parsed) {
    for (const [absPath, text] of generated.sections) {
        const source = sources.find((one) => one.source === absPath);
        if (source) {
            source.authoredSqlBlocks ??= findSqlBlocks(source.markdown).length;
            source.markdown = appendGeneratedSections(source.markdown, text);
            continue;
        }
        if (!generated.views.has(absPath)) continue;
        const { body, frontmatter } = parsed?.get(absPath) ?? parseMarkdownFile(absPath);
        sources.push({
            source: absPath,
            markdown: appendGeneratedSections(body, text),
            frontmatter,
            authoredSqlBlocks: findSqlBlocks(body).length,
        });
    }
}

/**
 * Record each note's generated sections on its prepared results, where the
 * table expansion reads them. A note with no results of its own is given an
 * empty set carrying them.
 *
 * @param {Map<string, object[]>} prepared - From {@link prepareSqlTables}.
 * @param {{sections: Map<string, string>, lexical?: Map<string, import("./lexical-sections.mjs").LexicalSection[]>, declared?: Map<string, Array<{slug:string,heading:string,markdown:string}>>}} generated - From
 *   {@link generatedSectionsFor}.
 * @returns {void}
 */
export function attachGeneratedSections(prepared, generated) {
    for (const [absPath, sections] of generated.declared ?? []) {
        let results = prepared.get(absPath);
        if (!results) prepared.set(absPath, (results = []));
        results.declared = sections;
    }
    for (const [absPath, text] of generated.sections) {
        let results = prepared.get(absPath);
        if (!results) prepared.set(absPath, (results = []));
        results.generated = text;
    }
    for (const [absPath, sections] of generated.lexical ?? []) {
        let results = prepared.get(absPath);
        if (!results) prepared.set(absPath, (results = []));
        results.lexical = sections;
    }
}

/**
 * Index the anchors the prepared bodies actually emit, including anchors in
 * SQL results. Foundry maps use the same expanded body the compiler splits.
 *
 * @param {Map<string, object[]>} prepared - The prepared directives.
 * @param {object[]} records - The visible content-index records.
 * @param {string} contentBase - Root of the content tree.
 * @param {Map<string, object>} parsed - Notes already parsed.
 * @param {object} [config] - The resolved build configuration.
 * @returns {Promise<void>}
 */
async function attachPreparedAnchors(prepared, records, contentBase, parsed, config, syntax) {
    const { entriesForNote, foundryIdentities } = await import("./foundry-entries.mjs");
    const identities =
        config?.foundryPackage ? { ...foundryIdentities(config), syntax } : undefined;
    const { sourceReferenceNames, splitPages } = await import("./journals.mjs");
    const { loadForeignIndexes } = await import("./metadata-index.mjs");
    const referenceName =
        identities ?
            sourceReferenceNames(records, {
                contentPackage: config.contentPackage,
                config,
                foreignReferences: loadForeignIndexes(config, [config.contentPackage]).references,
            })
        :   undefined;
    for (const record of records) {
        if (!isNoteRecord(record)) continue;
        const file = noteFile(contentBase, record);
        const results = prepared.get(file);
        if (!results) continue;
        if (syntax) results.syntax = syntax;
        const { body, bodyLine } = parsed.get(file) ?? parseMarkdownFile(file);
        const expanded = expandContentTables(body, {
            source: file,
            sqlTables: results,
            pageLists: prepared.pageLists?.get(file),
        });
        results.anchors = collectAnchors(expanded.markdown, 1, undefined, syntax);
        if (!identities || !record.address?.slug) continue;
        const frontmatter = authoredFrontmatter(record);
        const entries = entriesForNote(
            frontmatter,
            frontmatter.name?.full ?? record.file.name,
            record.address.slug,
            expanded.markdown,
            {
                ...identities,
                referenceName,
                pageSource: { ...expanded, source: body, file, bodyLine },
            },
        );
        const router = identities.packRouter;
        if (
            (router.privateOf(router.resolveOrNull(frontmatter, "JournalEntry")) ||
                isGmNote(frontmatter)) &&
            splitPages(
                expanded.markdown,
                frontmatter.name?.full ?? record.file.name,
                undefined,
                syntax,
                { ...expanded, source: body, file, bodyLine, referenceName },
            ).some((page) => page.sourceIdentity?.name === undefined)
        )
            results.privatePageSourcePending = { file, bodyLine };
        results.anchorUuids = entries[0]?.anchors;
        results.docAnchorUuids = entries[1]?.anchors;
    }
}

/**
 * The language each note of a tree is in, by its file: a language note itself,
 * and every other note the note of the language the content index derived for
 * it — see {@link module:engine/glossary-language}.
 *
 * @param {object[]} records - Content-index records.
 * @param {string} contentBase - Root of the content tree.
 * @returns {(source: string) => string|undefined} The language of a note's file.
 */
function pageLanguages(records, contentBase) {
    const notes = records
        .filter((record) => isNoteRecord(record))
        .map((record) => encodeAddresses(record));
    const byKey = new Map();
    const keyOf = (record) =>
        record.package && record.type && record.shortcode ?
            renderAddress({
                package: String(record.package),
                system: "note",
                type: String(record.type),
                shortcode: String(record.shortcode),
            })
        :   undefined;
    for (const record of notes) {
        const key = keyOf(record);
        if (key && !byKey.has(key)) byKey.set(key, record);
    }
    const byFile = new Map(
        records
            .filter((record) => isNoteRecord(record))
            .map((record, i) => [noteFile(contentBase, record), notes[i]]),
    );
    const languageNotes = languageNotesByCode(byKey.values(), keyOf);
    return (source) => {
        const record = byFile.get(source);
        if (!record) return undefined;
        return glossaryLanguage(undefined, record, {
            keyOf: (value) => (typeof value === "string" && value ? value : undefined),
            noteOf: (code) => languageNotes.get(code),
            self: keyOf(record),
        });
    };
}

/**
 * Each declared dependency's cached index, as {@link openNotesDatabase} attaches
 * them. Empty where none has been fetched.
 *
 * @param {object} [config] - Resolved configuration, defaulting to ambient.
 * @returns {Promise<Array<{id: string, file: string}>>} The dependencies.
 */
export async function cachedDependencies(config) {
    try {
        const { cachedMetadataIndexes } = await import("./metadata-index.mjs");
        const { loadPackConfig } = await import("./pack-config.mjs");
        return cachedMetadataIndexes(config ?? loadPackConfig());
    } catch {
        return [];
    }
}

/**
 * How a preparation treats SQL: `answer` runs every query; `skip` runs only explicitly selected notes.
 * @typedef {"answer"|"skip"} SqlMode
 */

/** The SQL modes a preparation accepts. */
export const SQL_MODES = Object.freeze(["answer", "skip"]);

/**
 * Refuse an SQL mode other than {@link SQL_MODES}.
 * @param {unknown} sqlMode - The requested mode.
 * @returns {void}
 */
export function assertSqlMode(sqlMode) {
    if (!SQL_MODES.includes(/** @type {any} */ (sqlMode)))
        throw new Error(`Unknown SQL mode: ${String(sqlMode)}; use answer or skip`);
}

/**
 * Answer every `sql` directive in a content tree.
 *
 * The one entry point each pass uses, so the compiler, the link checker and the
 * site build cannot disagree about what a table selects — the failure mode the
 * shared index
 * describes, where N passes each derive the corpus their own way.
 *
 * **Every corpus-reading directive is answered here**, which is why one call
 * precedes every pass: the `sql` tables, the inline scalar queries, and the
 * page lists, whose results ride on the same object as `pageLists`.
 *
 * **Nothing is opened for a tree that asks no query.** A tree with no `sql`
 * directive costs one walk and no database at all, and so does one whose only
 * directive is a page list — a page list is a filter over the records. That is
 * what lets every pass call this unconditionally.
 *
 * @param {string} contentBase - Root of the content tree.
 * @param {object} [opts]
 * @param {object} [opts.config] - Resolved configuration, defaulting to ambient.
 * @param {readonly string[]} [opts.skipDirectories] - The walk's scope.
 * @param {object[]} [opts.records] - Index records the caller already derived.
 *   A command that also builds a link index holds them already, and deriving
 *   them twice is the duplicated-corpus failure this closes.
 * @param {Map<string, {body: string, frontmatter: object|null}>} [opts.parsed] -
 *   The notes {@link module:engine/content-index.indexRecordsFor} parsed for
 *   `records`, keyed by file, so no note is parsed twice. A note absent from it
 *   is read.
 * @param {object} [opts.database] - An open notes database over `records`, from
 *   {@link openNotesDatabase} with this call's `audience` and the declared
 *   dependencies from {@link cachedDependencies}. It is queried and left open;
 *   absent, one is opened and closed here. A lazy async factory is also
 *   accepted and called only when this preparation needs SQL.
 * @param {"all"|"public"} [opts.audience] - Whether to exclude GM notes.
 * @param {"all"|"public"} [opts.populationAudience=opts.audience] - Population values available to this preparation.
 * @param {Map<string, object>} [opts.foreignStubs] - Unaddressable dependency records.
 * @param {Map<string, object>} [opts.foreignIndex] - The fetched indexes the
 *   generated sections take in, where the caller holds them already; absent,
 *   they are read from the cache.
 * @param {import("./content-session.mjs").ContentSyntax} [opts.syntax] - Exact-text scanner projections.
 * @param {string|Iterable<string>} [opts.only] - One note's file, or several:
 *   answer their directives and give them their generated sections, and no
 *   other note's. The queries still read the whole corpus.
 * @param {ReturnType<typeof import("./sql-timings.mjs").createSqlTimings>} [opts.sqlTimings] - Per-query SQL accounting.
 * @param {import("./diagnostic-rules.mjs").ExceptionTracker | import("./exception-run.mjs").ExceptionStage} [opts.exceptionTracker] - Shared run-scoped exception participant for the generated sections' findings.
 * @param {Set<string>} [opts.settlementWarnings] - Warnings already emitted in this session.
 * @param {SqlMode} [opts.sqlMode="answer"] - `answer` runs every query.
 *   `skip` without `sqlNotes` is a check build's preparation: no database is opened, no fence or
 *   inline query is answered and no event view is generated. Each fence that
 *   passes its own checks records the skipped result, each inline query reads
 *   as 0, and the generated sections and page lists are prepared as usual.
 *   The result carries `sqlMode: "skip"`.
 * @param {readonly string[]} [opts.sqlNotes] - In `skip` mode, answer SQL for these note files, resolved against the working directory. Other notes retain skipped results and their non-SQL sections. Queries read the complete audience corpus.
 * @returns {Promise<Map<string, object[]>|undefined>} Results by note path,
 *   carrying `inline` and `pageLists` beside them, or nothing when the tree
 *   holds no such directive and no note is given a generated section. Private generated
 *   page mappings require the compile corpus's paired public preparation before use in a Foundry link index.
 */
export async function prepareTreeSqlTables(
    contentBase,
    {
        config,
        skipDirectories,
        records,
        parsed,
        database,
        audience = "all",
        populationAudience = audience,
        foreignIndex,
        foreignStubs,
        syntax,
        only,
        sqlTimings,
        exceptionTracker,
        settlementWarnings,
        sqlMode = "answer",
        sqlNotes,
    } = {},
) {
    assertSqlMode(sqlMode);
    if (sqlNotes !== undefined && sqlMode !== "skip")
        throw new Error("sqlNotes requires sqlMode: skip");
    const selected =
        sqlMode === "skip" ?
            new Set((sqlNotes ?? []).map((file) => path.resolve(file)))
        :   undefined;
    const answersNote = (file) => !outsideOnly(selected, file);
    // Imported here rather than at module scope: the index reaches the pack
    // compilers through `manifest-emit` → `journals`, so a static import from a
    // module they load would close a cycle and leave `BasePackCompiler`
    // uninitialised for whichever module the runtime happened to load first.
    const { indexRecordsWithArtwork } = await import("./art-index-input.mjs");
    if (only !== undefined && typeof only !== "string") only = new Set(only);
    const notes = parsed ?? new Map();
    const allRecords =
        records ??
        (await indexRecordsWithArtwork({ contentBase, config, skipDirectories, parsed: notes }));
    const indexRecords = audience === "public" ? publicContentRecords(allRecords) : allRecords;

    // Which notes carry a directive, discovered over the same corpus every
    // other pass reads rather than over a walk of this one's own. The
    // body has to be read to find a fence — the index carries no note text —
    // but *which files* to read is not a second answer.
    //
    // `parseMarkdownFile` yields the body `walkMarkdownTree` yielded, trimmed
    // the same way, which matters: results are keyed by note and looked up by
    // the ordinal of the directive within it, so the two readings have to agree
    // about what a body is.
    const sources = [];
    for (const record of indexRecords) {
        if (!isNoteRecord(record)) continue;
        const absPath = noteFile(contentBase, record);
        if (outsideOnly(only, absPath)) continue;
        const { body, frontmatter } = notes.get(absPath) ?? parseMarkdownFile(absPath);
        if (
            body &&
            (findSqlBlocks(body).length ||
                findPageListBlocks(body).length ||
                sqlQueriesInMarkdown(body, frontmatter).length)
        )
            sources.push({
                source: absPath,
                markdown: body,
                frontmatter,
            });
    }
    // A note's event views are fences too, so a tree whose notes carry events
    // asks a query even where no author wrote one.
    const hasEvents = indexRecords.some(
        (record) =>
            isNoteRecord(record) &&
            Array.isArray(record.data?.events) &&
            record.data.events.length > 0,
    );
    // The derived lists read no database, so they are found before one is
    // opened, and a tree whose notes are given only those opens none.
    let foreign = foreignIndex;
    let stubs = foreignStubs;
    if (!foreign) {
        try {
            const { loadForeignIndexes } = await import("./metadata-index.mjs");
            const loaded = config ? loadForeignIndexes(config, [config.contentPackage]) : undefined;
            foreign = loaded?.index ?? new Map();
            stubs = loaded?.stubs;
        } catch {
            foreign = new Map();
        }
    }
    const derivedOnly = await generatedSectionsFor(undefined, indexRecords, contentBase, {
        parsed,
        foreignIndex: foreign,
        foreignStubs: stubs,
        config,
        all: allRecords,
        audience: populationAudience,
        includeGm: audience === "all" && populationAudience === "public",
        only,
        exceptionTracker,
        settlementWarnings,
    });
    if (
        !sources.length &&
        !hasEvents &&
        !derivedOnly.sections.size &&
        !derivedOnly.lexical.size &&
        !derivedOnly.declared.size
    )
        return undefined;

    // A page list is a filter over the records, so it needs no database. A tree
    // whose only corpus-reading directive is one therefore opens none — which
    // is the same bargain the early return above makes for a tree with no
    // directive at all.
    for (const source of sources)
        source.frontmatter = projectPopulationFrontmatter(source.frontmatter, populationAudience);
    const needsDatabase =
        (hasEvents &&
            (selected === undefined ||
                indexRecords.some(
                    (record) =>
                        isNoteRecord(record) &&
                        !outsideOnly(only, noteFile(contentBase, record)) &&
                        answersNote(noteFile(contentBase, record)) &&
                        EVENT_VIEWS.some((view) => view.applies(record)),
                ))) ||
        sources.some(
            ({ source, markdown, frontmatter }) =>
                answersNote(source) &&
                (findSqlBlocks(markdown).length ||
                    sqlQueriesInMarkdown(markdown, frontmatter).length),
        );
    // Unselected queries retain placeholders without opening a database.
    if (!needsDatabase) {
        joinGeneratedSections(derivedOnly, sources, notes);
        for (const source of sources)
            source.frontmatter = projectPopulationFrontmatter(
                source.frontmatter,
                populationAudience,
            );
        const visibleRecords = indexRecords.map((record) =>
            projectPopulationRecord(record, populationAudience),
        );
        const pageOnly =
            sqlMode === "skip" ?
                await prepareSqlTables(undefined, sources, { records: visibleRecords, skip: true })
            :   Object.assign(new Map(), { pageLists: preparePageLists(visibleRecords, sources) });
        pageOnly.inline = sqlMode === "skip" ? skippedInlineSqlExpressions(sources) : new Map();
        if (sqlMode === "skip") pageOnly.sqlMode = "skip";
        attachGeneratedSections(pageOnly, derivedOnly);
        await attachPreparedAnchors(pageOnly, indexRecords, contentBase, notes, config, syntax);
        return pageOnly;
    }
    // A cell links only where the address it would emit resolves, so a table
    // never ships a link the wikilink pass will then report dead.
    //
    // A documentation journal is left out, and that is the whole of the stub
    // rule here: its slug is its note's, so a written note supplies it anyway,
    // while a stub's journal would put back the very slug the stub withheld and
    // the cell would link to a page that does not exist.
    const addresses = new Set(
        indexRecords
            .filter((record) => !record.documents)
            .map((record) => record.documentation ?? record.address?.canonical)
            .map((target) => target && encodeAddresses(target))
            .filter(Boolean)
            .flatMap((target) => [
                target,
                renderAddress({ ...readCanonicalKey(target), system: "note" }),
            ]),
    );
    // Each declared dependency's published index, attached as its own schema so
    // a table can read `FROM <package>.notes`. Imported here for the
    // same cycle reason the index is, and tolerated when absent: a tree with no
    // `sql` directive never reaches this line, and one whose dependency has not
    // been fetched already fails earlier with a message naming the fetch.
    const openDatabase = async () =>
        (typeof database === "function" ? await database() : database) ??
        (await openConfiguredNotesDatabase(allRecords, config, {
            dependencies: await cachedDependencies(config),
            foreign: { index: foreign, stubs },
            audience,
            populationAudience,
            contentBase,
        }));
    const opened =
        sqlTimings ?
            await sqlTimings.open(audience, contentBase, openDatabase)
        :   await openDatabase();
    // Timing wraps the database only when asked for; every query below goes
    // through `db`, and only `opened` is closed.
    const db =
        sqlTimings ?
            sqlTimings.wrap(opened, audience, {
                root: contentBase,
                lineOf: (file) => notes.get(file)?.bodyLine ?? 1,
            })
        :   opened;
    try {
        const generated = await generatedSectionsFor(db, indexRecords, contentBase, {
            parsed,
            config,
            derived: derivedOnly.derived,
            all: allRecords,
            audience: populationAudience,
            includeGm: audience === "all" && populationAudience === "public",
            only,
            eventOnly:
                selected === undefined ? only : (
                    new Set([...selected].filter((file) => !outsideOnly(only, file)))
                ),
        });
        joinGeneratedSections(generated, sources, notes);
        for (const source of sources)
            source.frontmatter = projectPopulationFrontmatter(
                source.frontmatter,
                populationAudience,
            );
        const answeredSources = sources.filter(({ source }) => answersNote(source));
        const skippedSources = sources.filter(({ source }) => !answersNote(source));
        const prepared = await prepareSqlTables(db, answeredSources, {
            linkable: (ref) => addresses.has(renderAddress(ref)),
            records: indexRecords.map((record) =>
                projectPopulationRecord(record, populationAudience),
            ),
            pageLanguage: pageLanguages(indexRecords, contentBase),
            answered: generated.answers,
            // The complete audience also warns on allowed empty tables.
            stubCheck: audience === "public" ? "empty" : "empty-including-allowed",
        });
        prepared.inline = await prepareInlineSqlExpressions(db, answeredSources);
        if (sqlMode === "skip") {
            const skipped = await prepareSqlTables(undefined, skippedSources, {
                records: indexRecords.map((record) =>
                    projectPopulationRecord(record, populationAudience),
                ),
                skip: true,
            });
            for (const [file, results] of skipped) prepared.set(file, results);
            for (const [file, results] of skipped.pageLists) prepared.pageLists.set(file, results);
            for (const [file, results] of skippedInlineSqlExpressions(skippedSources))
                prepared.inline.set(file, results);
            prepared.sqlMode = "skip";
        }
        attachGeneratedSections(prepared, generated);
        await attachPreparedAnchors(prepared, indexRecords, contentBase, notes, config, syntax);
        return prepared;
    } finally {
        if (!database) await opened.close();
    }
}

/**
 * Prepare authored link-check tables in each source note's audience. Public
 * sources share one public database; GM sources share one complete database.
 * Complete records remain available for authored-link checks.
 *
 * @param {string} contentBase - Root of the content tree.
 * @param {object} [opts]
 * @param {object} [opts.config] - Resolved configuration.
 * @param {readonly string[]} [opts.skipDirectories] - The walk's scope.
 * @param {object[]} [opts.records] - Complete index records already derived.
 * @param {Map<string, {body: string, frontmatter: object|null}>} [opts.parsed] - Parsed notes.
 * @param {Map<string, object>} [opts.foreignIndex] - Published dependency indexes.
 * @param {(audience: "all"|"public") => Promise<Map<string, object[]>|undefined>} [opts.prepareAudience] -
 *   Context-bound preparation shared with other operations in the same session.
 * @returns {Promise<Map<string, object[]>|undefined>} Prepared tables by source.
 */
export async function prepareLinkSqlTables(
    contentBase,
    { config, skipDirectories, records, parsed, foreignIndex, prepareAudience } = {},
) {
    const { indexRecordsWithArtwork } = await import("./art-index-input.mjs");
    const notes = parsed ?? new Map();
    const allRecords =
        records ??
        (await indexRecordsWithArtwork({ contentBase, config, skipDirectories, parsed: notes }));
    const sources = new Map();
    const lexicalOwners = lexicalSectionsFor(allRecords);
    for (const record of allRecords) {
        if (!isNoteRecord(record)) continue;
        const file = noteFile(contentBase, record);
        let note = notes.get(file);
        if (!note) {
            note = parseMarkdownFile(file);
            notes.set(file, note);
        }
        const body = note.body ?? "";
        if (
            findSqlBlocks(body).length ||
            findPageListBlocks(body).length ||
            sqlQueriesInMarkdown(body, note.frontmatter).length ||
            lexicalOwners.has(
                renderAddress({
                    package: record.package,
                    system: "note",
                    type: record.type,
                    shortcode: record.shortcode,
                }),
            )
        )
            sources.set(file, isGmNote(record) ? "all" : "public");
    }
    if (!sources.size) return undefined;
    const selected = new Map();
    selected.pageLists = new Map();
    selected.inline = new Map();
    for (const audience of new Set(sources.values())) {
        const prepared =
            prepareAudience ?
                await prepareAudience(audience)
            :   await prepareTreeSqlTables(contentBase, {
                    config,
                    skipDirectories,
                    records: allRecords,
                    parsed: notes,
                    foreignIndex,
                    audience,
                });
        for (const [file, sourceAudience] of sources) {
            if (sourceAudience !== audience) continue;
            if (prepared?.has(file)) selected.set(file, prepared.get(file));
            if (prepared?.pageLists?.has(file))
                selected.pageLists.set(file, prepared.pageLists.get(file));
            if (prepared?.inline?.has(file)) selected.inline.set(file, prepared.inline.get(file));
        }
    }
    return selected;
}
