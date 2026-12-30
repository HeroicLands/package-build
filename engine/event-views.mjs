/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * A note's **event views**: generated sections — see
 * {@link module:engine/generated-sections} — each an H1 with a fixed anchor
 * holding a `sql` fence over the `events` relation.
 *
 * **Nothing here renders.** A view is Markdown an author could have written —
 * a heading and a fence — and it reaches every surface through the same table
 * expansion an authored fence does, so the website, the Foundry journal and the
 * book receive one text: Foundry starts a page at the heading, the website
 * sets a section, the book a chapter section.
 *
 * Three rules decide whether a view is generated:
 *
 * - **The view applies to the note** — see {@link EVENT_VIEWS}.
 * - **The note's own body declares no prose anchor with the view's slug.** An
 *   author who writes `# Chronology {#chronology}` keeps that section, and it
 *   is the one way to replace a view.
 * - **The view has rows.** The query is run before the view is written, and a
 *   view selecting nothing is left out rather than printed as an empty table.
 *   A chronology lists events that happened in or affected the place or a
 *   place below it.
 *
 * A stub publishes no page and is given no view, and neither is a note's
 * documentation journal.
 *
 * @module
 */

import { ownDocumentSystem, renderAddress } from "./address.mjs";
import { authoredSection, sectionHeading } from "./generated-sections.mjs";
import { calendarAddress } from "./reckoning-markers.mjs";
import { outsideOnly } from "./prepared-only.mjs";

/** A literal SQL string. */
const literal = (text) => `'${String(text).replace(/'/g, "''")}'`;

/** A list of SQL string literals, for an `IN (…)`. */
const literals = (texts) => texts.map(literal).join(", ");

/**
 * The `When` column of a view on a page whose dates print in `calendar`: the
 * event's date in that calendar, or — on a page with no calendar — in its
 * owning note's.
 *
 * @param {string} [calendar] - The page's calendar, a canonical Address.
 * @returns {string} The column's expression.
 */
const whenColumn = (calendar) => (calendar ? `e.whenIn[${literal(calendar)}]` : "e.whenText");

/** Date text in the page calendar followed by a distinct reference date. */
const followedWhen = (columns) => {
    const primary = whenColumn(columns.calendar);
    if (!columns.defaultCalendar) return primary;
    const reference = whenColumn(columns.defaultCalendar);
    return `CASE WHEN ${reference} IS NOT NULL AND ${primary} <> ${reference} THEN ${primary} || ' (' || ${reference} || ')' ELSE ${primary} END`;
};

/** Date order puts undated rows last; chronology also places undated links. */
const BY_DATE = "ORDER BY e.whenSort NULLS LAST, e.whenOrder, e.address";
const BY_CHRONOLOGY = "ORDER BY e.chronologyOrder";

/**
 * The views, in the order
 * {@link module:engine/generated-sections.GENERATED_SECTIONS} sets them in.
 *
 * Each names its anchor `slug`, its `heading`, whether it `applies` to a note's
 * index record, and the `query` it writes for a note — given the note's
 * Address in each form an event may name it by, and the shape of the corpus —
 * or `null` where the corpus states nothing the view could select. A view's
 * `own` query, where it has one, is what decides whether the view has rows;
 * a view with `owners` answers that for many notes in one query, given each
 * note's Address forms. A view with `felt` or `placed` names, in one query,
 * the notes whose fence keeps its `Felt here` or `Where` column. A view with
 * `rows` answers many notes' fences in a few queries, each answer what its
 * fence selects run alone.
 *
 * @type {ReadonlyArray<Readonly<{slug: string, heading: string,
 *   applies: (record: object) => boolean,
 *   query: (self: string[], shape: CorpusShape, columns?: ChronologyColumns) => {fence: string, own?: string}|null,
 *   owners?: (db: object, selves: string[][], shape: CorpusShape) => Promise<Set<string>>,
 *   felt?: (db: object, selves: string[][], shape: CorpusShape) => Promise<Set<string>>,
 *   placed?: (db: object, selves: string[][], shape: CorpusShape) => Promise<Set<string>>,
 *   rows?: (db: object, wanted: ViewFence[], shape: CorpusShape) => Promise<Map<string, ViewAnswer>>}>>}
 */
export const EVENT_VIEWS = Object.freeze([
    Object.freeze({
        slug: "chronology",
        heading: "Chronology",
        applies: (record) => record.type === "place",
        query: chronologyQuery,
        owners: chronologyOwners,
        felt: chronologyFeltOwners,
        rows: chronologyRows,
    }),
    Object.freeze({
        slug: "events",
        heading: "Events",
        applies: (record) =>
            record.type === "being" ||
            record.type === "affiliation" ||
            (record.type === "lore" && record.subType === "culture"),
        owners: (db, selves, shape) =>
            namedOwners(db, selves, "SELECT unnest(who).ref AS ref FROM events", shape.who),
        query: (self, shape, columns = {}) => {
            if (!shape.who) return null;
            const named = `list_filter(e.who, w -> w.ref IN (${literals(self)}))`;
            return {
                fence: [
                    "SELECT e.note AS _ref,",
                    `       ${whenColumn(columns.calendar)} AS "When",`,
                    '       e.summary AS "What happened",',
                    `       array_to_string(list_transform(${named}, w -> w.role), ', ') AS "Role"`,
                    "FROM events e",
                    `WHERE len(${named}) > 0`,
                    ...(columns.excludeAccounted && shape.accounts ?
                        [
                            `  AND coalesce(len(list_filter(e.accounts, a -> a."by" IN (${literals(self)}))), 0) = 0`,
                        ]
                    :   []),
                    BY_DATE,
                ].join("\n"),
            };
        },
    }),
    Object.freeze({
        slug: "accounts",
        heading: "Accounts",
        applies: (record) =>
            record.type === "affiliation" ||
            record.type === "place" ||
            (record.type === "lore" && record.subType === "culture"),
        owners: (db, selves, shape) =>
            namedOwners(
                db,
                selves,
                'SELECT account."by" AS ref FROM (SELECT unnest(accounts) AS account FROM events)',
                shape.accounts,
            ),
        query: (self, shape, columns = {}) => {
            if (!shape.accounts) return null;
            return {
                fence: [
                    "SELECT e.note AS _ref,",
                    `       ${whenColumn(columns.calendar)} AS "When",`,
                    '       e.summary AS "Event",',
                    '       e.account.says AS "What they say",',
                    ...(shape.who && columns.accountRole ?
                        [
                            '       e.account.agrees AS "Agrees",',
                            `       array_to_string(list_transform(list_filter(e.who, w -> w.ref IN (${literals(self)})), w -> w.role), ', ') AS "Role"`,
                        ]
                    :   ['       e.account.agrees AS "Agrees"']),
                    "FROM (SELECT *, unnest(accounts) AS account FROM events) e",
                    `WHERE e.account."by" IN (${literals(self)})`,
                    BY_DATE,
                ].join("\n"),
            };
        },
    }),
    Object.freeze({
        slug: "followed",
        heading: "What followed",
        applies: (record) => Array.isArray(record.data?.events) && record.data.events.length > 0,
        owners: (db, selves, shape) =>
            namedOwners(
                db,
                selves,
                "SELECT split_part(edge.event, '#', 1) AS ref " +
                    "FROM (SELECT unnest(follows) AS edge FROM events)",
                shape.follows,
            ),
        query: (self, shape, columns = {}) => {
            if (!shape.follows) return null;
            const edges =
                `list_filter(e.follows, f -> split_part(f.event, '#', 1) ` +
                `IN (${literals(self)}))`;
            return {
                fence: [
                    "SELECT e.note AS _ref,",
                    `       ${followedWhen(columns)} AS "When",`,
                    '       e.summary AS "What followed",',
                    `       array_to_string(list_transform(${edges}, f -> f.how), ', ') AS "How"`,
                    "FROM events e",
                    `WHERE len(${edges}) > 0`,
                    BY_DATE,
                ].join("\n"),
            };
        },
    }),
    Object.freeze({
        slug: "datedevents",
        heading: "Dated events",
        applies: (record) => Array.isArray(record.data?.events) && record.data.events.length > 0,
        owners: (db, selves) => namedOwners(db, selves, "SELECT note AS ref FROM events", true),
        placed: (db, selves, shape) =>
            namedOwners(
                db,
                selves,
                'SELECT note AS ref FROM events WHERE len("where".locus) > 0',
                shape.locus,
            ),
        query: datedEventsQuery,
    }),
]);

/**
 * @typedef {object} CorpusShape
 * @property {boolean} parents - Some place states `data.parents`.
 * @property {boolean} locus - Some event states `where.locus`.
 * @property {boolean} reach - Some event states `where.reach`.
 * @property {boolean} who - Some event states `who`.
 * @property {boolean} accounts - Some event states `accounts`.
 * @property {boolean} follows - Some event states `follows`.
 * @property {boolean} depth - Some event states `depth`.
 */

/**
 * @typedef {object} ChronologyColumns
 * @property {boolean} [felt] - `false` when no row of the place is felt there,
 *   which leaves the `Felt here` column out.
 * @property {boolean} [placed] - `false` when no event the note declares states
 *   `where.locus`, which leaves the `Where` column of its dated events out.
 * @property {string} [calendar] - The page's calendar, which the `When` column
 *   prints in.
 * @property {string} [defaultCalendar] - The reference calendar alongside a
 *   distinct page-calendar date in What followed.
 * @property {boolean} [world] - The page is a world and includes world context.
 * @property {boolean} [accountRole] - An account has a participant role.
 * @property {boolean} [excludeAccounted] - The generated Accounts view includes
 *   this note's accounts of its events.
 */

/**
 * @typedef {object} ViewFence
 * @property {string[]} self - The note's Address, in each form.
 * @property {ChronologyColumns} columns - The columns its fence was written with.
 * @property {string} fence - The fence's query.
 */

/**
 * @typedef {object} ViewAnswer
 * @property {string[]} columnNames - The fence's columns, in order.
 * @property {object[]} rows - Its rows, each keyed by those columns in order.
 */

/** How many places one batched chronology query answers. */
const CHRONOLOGY_BATCH = 64;

/**
 * Which notes an event names, asked of every note in one query rather than one
 * query per note: the references the events state are listed once and joined to
 * every note's Address forms.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase}.
 * @param {string[][]} selves - Each note's Address, in each form.
 * @param {string} refs - A query selecting one `ref` per reference an event
 *   states.
 * @param {boolean} stated - Whether the corpus states the field `refs` reads.
 * @returns {Promise<Set<string>>} The first form of each note some event names.
 */
async function namedOwners(db, selves, refs, stated) {
    if (!stated) return new Set();
    const values = selves
        .flatMap((forms) => forms.map((form) => `(${literal(forms[0])}, ${literal(form)})`))
        .join(", ");
    const { rows } = await db.query(
        [
            `WITH selves(root, form) AS (VALUES ${values}),`,
            `named AS (${refs})`,
            "SELECT DISTINCT selves.root AS root",
            "FROM named JOIN selves ON selves.form = named.ref",
        ].join("\n"),
    );
    return new Set(rows.map((row) => String(row.root)));
}

/**
 * Notes with a participant event that has no account by the same note.
 * Each note's address forms are compared together, in one query for the
 * current audience.
 *
 * @param {object} db - The audience's notes database.
 * @param {string[][]} selves - Each note's address forms.
 * @returns {Promise<Set<string>>} Notes with an unaccounted event.
 */
async function unaccountedEventOwners(db, selves) {
    if (!selves.length) return new Set();
    const values = selves.map((forms) => `(${literal(forms[0])}, [${literals(forms)}])`).join(", ");
    const { rows } = await db.query(
        [
            `WITH selves(root, forms) AS (VALUES ${values})`,
            "SELECT DISTINCT selves.root AS unaccounted_owner",
            "FROM events e, selves",
            "WHERE len(list_filter(e.who, w -> list_contains(selves.forms, w.ref))) > 0",
            '  AND coalesce(len(list_filter(e.accounts, a -> list_contains(selves.forms, a."by"))), 0) = 0',
        ].join("\n"),
    );
    return new Set(rows.map((row) => String(row.unaccounted_owner)));
}

/**
 * Notes that give an account of an event in which they have a role.
 *
 * @param {object} db - The audience's notes database.
 * @param {string[][]} selves - Each note's address forms.
 * @returns {Promise<Set<string>>} Notes with a role on an account row.
 */
async function accountRoleOwners(db, selves) {
    if (!selves.length) return new Set();
    const values = selves.map((forms) => `(${literal(forms[0])}, [${literals(forms)}])`).join(", ");
    const { rows } = await db.query(
        [
            `WITH selves(root, forms) AS (VALUES ${values})`,
            "SELECT DISTINCT selves.root AS account_role_owner",
            "FROM events e, selves",
            'WHERE len(list_filter(e.accounts, a -> list_contains(selves.forms, a."by"))) > 0',
            "  AND len(list_filter(e.who, w -> list_contains(selves.forms, w.ref) AND coalesce(w.role, '') <> '')) > 0",
        ].join("\n"),
    );
    return new Set(rows.map((row) => String(row.account_role_owner)));
}

/** Visible place labels in the current audience, with stubs kept as plain names. */
function chronologyPlaceNames() {
    return [
        "placenames AS (",
        "    SELECT coalesce(list(place ORDER BY place), []) AS places,",
        "           coalesce(list(shown ORDER BY place), []) AS names",
        "    FROM (",
        "        SELECT place, CASE WHEN published THEN '[[' || place || '|' || replace(name, '|', '/') || ']]' ELSE name END AS shown",
        "        FROM (",
        "            SELECT lower(p.package || '-note-place-' || p.shortcode) AS place,",
        "                   min(p.name.full) AS name, bool_or(p.state <> 'stub') AS published",
        "            FROM entries p WHERE p.type = 'place' GROUP BY place",
        "        ) WHERE name IS NOT NULL",
        "    )",
        "),",
    ];
}

/** The `reach` clauses felt in the places `here` holds. */
function chronologyFelt() {
    return 'list_filter(e."where".reach, r -> list_contains(here.places, r.place))';
}

/**
 * The conditions under which an event is one of a place's own rows: it
 * happened at the place or below it, or it is felt there.
 *
 * @param {CorpusShape} shape - What the corpus states.
 * @returns {string[]} The alternatives, over `e` and `here.places`.
 */
function chronologyOwnRows(shape) {
    return [
        ...(shape.locus ?
            ['len(list_filter(e."where".locus, l -> list_contains(here.places, l))) > 0']
        :   []),
        ...(shape.reach ? [`len(${chronologyFelt()}) > 0`] : []),
    ];
}

/**
 * Which places have a chronology of their own rows, asked of every place in one
 * query rather than one query per place.
 *
 * The places below each root are walked together, so the walk over `entries`
 * is paid once for the whole corpus instead of once per place.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase}.
 * @param {string[][]} selves - Each place's Address, in each form; the `note`
 *   system's is the first.
 * @param {CorpusShape} shape - What the corpus states.
 * @returns {Promise<Set<string>>} The roots with at least one own row.
 */
async function chronologyOwners(db, selves, shape) {
    return chronologyRoots(db, selves, shape, chronologyOwnRows(shape));
}

/**
 * Which places have a row felt there, asked of every place in one query. A
 * chronology prints its `Felt here` column only for these.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase}.
 * @param {string[][]} selves - Each place's Address, in each form.
 * @param {CorpusShape} shape - What the corpus states.
 * @returns {Promise<Set<string>>} The roots with at least one felt row.
 */
async function chronologyFeltOwners(db, selves, shape) {
    if (!shape.reach) return new Set();
    return chronologyRoots(db, selves, shape, [
        `len(list_filter(${chronologyFelt()}, r -> coalesce(r.how, '') <> '')) > 0`,
    ]);
}

/**
 * The roots among `selves` for which an event satisfies one of `conditions`,
 * over the places at or below each root.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase}.
 * @param {string[][]} selves - Each place's Address, in each form.
 * @param {CorpusShape} shape - What the corpus states.
 * @param {string[]} conditions - Alternatives over `e` and `here.places`.
 * @returns {Promise<Set<string>>} The roots with at least one such event.
 */
async function chronologyRoots(db, selves, shape, conditions) {
    const below = belowEachRoot([...new Set(selves.map((self) => self[0]))], shape);
    const { rows } = await db.query(
        [
            ...below,
            "here AS (SELECT root, list(place) AS places FROM below GROUP BY root)",
            "SELECT DISTINCT here.root AS root",
            "FROM events e, here",
            `WHERE ${conditions.join(" OR ")}`,
        ].join("\n"),
    );
    return new Set(rows.map((row) => String(row.root)));
}

/**
 * The opening of a query that walks `parents` downward from many places at
 * once: a `below(root, place)` relation holding each root with every place at
 * or below it, the same places {@link chronologyQuery} walks from one root.
 *
 * The walk reads each place's `parents` once, as `edges(parent, place)` rows,
 * and steps down by equality on `parent`, which DuckDB answers with a hash
 * join; `list_contains` in the join condition would compare every place
 * with every frontier row at each step. Both reach the same places: a place
 * is joined to a frontier row exactly when one of its parents equals that
 * row's place, and `UNION` drops the repeats a parent named twice, a second
 * path or a cycle would add. The edges come from `entries` in the database's
 * own audience, so a place that audience does not see is never stepped
 * through.
 *
 * @param {string[]} roots - The places' `note` Addresses, each once.
 * @param {CorpusShape} shape - What the corpus states.
 * @returns {string[]} The query's first lines, ending in a comma.
 */
export function belowEachRoot(roots, shape) {
    const values = roots.map((root) => `(${literal(root)})`).join(", ");
    return shape.parents ?
            [
                "WITH RECURSIVE edges(parent, place) AS (",
                "    SELECT unnest(p.data.parents), lower(p.package || '-note-place-' || p.shortcode)",
                "    FROM entries p",
                "    WHERE p.type = 'place'",
                "),",
                "below(root, place) AS (",
                `    SELECT r, r FROM (VALUES ${values}) AS t(r)`,
                "    UNION",
                "    SELECT b.root, e.place",
                "    FROM edges e JOIN below b ON e.parent = b.place",
                "),",
            ]
        :   [`WITH RECURSIVE below(root, place) AS (SELECT r, r FROM (VALUES ${values}) AS t(r)),`];
}

/**
 * A chronology's columns, in order, each as its name and its selected
 * expression over `e` and `here.places`.
 *
 * @param {CorpusShape} shape - What the corpus states.
 * @param {ChronologyColumns} [columns] - The place's columns.
 * @returns {Array<[string, string]>} Each column's name and expression.
 */
function chronologyColumns(shape, columns = {}) {
    const felt = shape.reach && columns.felt !== false;
    return [
        ["_ref", "e.note AS _ref"],
        ["When", `${whenColumn(columns.calendar)} AS "When"`],
        ["What happened", 'e.summary AS "What happened"'],
        ...(felt ?
            /** @type {Array<[string, string]>} */ ([
                [
                    "Felt here",
                    `array_to_string(list_transform(list_filter(${chronologyFelt()}, r -> coalesce(r.how, '') <> '' AND list_contains(placenames.places, r.place)), r -> placenames.names[list_position(placenames.places, r.place)] || ': ' || r.how), '; ') AS "Felt here"`,
                ],
            ])
        :   []),
    ];
}

/**
 * A `SELECT` list, one expression per line, aligned under the first.
 *
 * @param {string[]} expressions - The selected expressions, in order.
 * @returns {string[]} The lines.
 */
function selectLines(expressions) {
    return expressions.map(
        (expression, i) =>
            `${i === 0 ? "SELECT " : "       "}${expression}${i < expressions.length - 1 ? "," : ""}`,
    );
}

/**
 * The condition a chronology's rows meet: the event happened in or affected
 * the place or a place below it.
 *
 * @param {CorpusShape} shape - What the corpus states.
 * @param {ChronologyColumns} [columns] - The page's columns and scope.
 * @returns {string} The condition, over `e` and `here.places`.
 */
function chronologyCondition(shape, columns = {}) {
    return [
        ...(columns.world && shape.depth ? ["e.depth = 'world'"] : []),
        ...chronologyOwnRows(shape),
    ].join("\n   OR ");
}

/**
 * Many places' chronologies, each answer the rows and columns its fence
 * selects when run alone, asked in one query per calendar and per
 * {@link CHRONOLOGY_BATCH} places rather than one query per place.
 *
 * A batch walks `parents` from each of its places with {@link belowEachRoot},
 * which reaches from each root exactly the places the fence's own walk
 * reaches, and tests every event against each root's places with the fence's
 * own condition and column expressions. Within one place the rows keep the
 * fence's order: `chronologyOrder` identifies each event, so the fence's
 * `ORDER BY` admits no ties. A batch that fails answers nothing,
 * and its places' fences are run one at a time instead.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase}.
 * @param {ViewFence[]} wanted - The places, each with its fence.
 * @param {CorpusShape} shape - What the corpus states.
 * @returns {Promise<Map<string, ViewAnswer>>} Each answered fence's result, by
 *   its query.
 */
async function chronologyRows(db, wanted, shape) {
    const answers = new Map();
    if (!shape.locus && !shape.reach) return answers;
    const byCalendar = new Map();
    for (const one of wanted) {
        const calendar = one.columns.calendar || "";
        const scope = JSON.stringify([calendar, Boolean(one.columns.world)]);
        if (!byCalendar.has(scope)) byCalendar.set(scope, []);
        byCalendar.get(scope).push(one);
    }
    for (const [scope, group] of byCalendar) {
        const [calendar, world] = JSON.parse(scope);
        const roots = [...new Set(group.map((one) => one.self[0]))];
        for (let start = 0; start < roots.length; start += CHRONOLOGY_BATCH) {
            const batch = roots.slice(start, start + CHRONOLOGY_BATCH);
            const expressions = chronologyColumns(shape, {
                calendar: calendar || undefined,
            }).map(([, expression]) => expression);
            let result;
            try {
                result = await db.query(
                    [
                        ...belowEachRoot(batch, shape),
                        ...chronologyPlaceNames(),
                        "here AS (SELECT root, list(place) AS places FROM below GROUP BY root)",
                        ...selectLines(["here.root AS __root", ...expressions]),
                        "FROM events e, here, placenames",
                        `WHERE ${chronologyCondition(shape, { world })}`,
                        BY_CHRONOLOGY,
                    ].join("\n"),
                );
            } catch {
                continue;
            }
            const byRoot = new Map(batch.map((root) => [root, []]));
            for (const row of result.rows) byRoot.get(row.__root)?.push(row);
            for (const one of group) {
                const rows = byRoot.get(one.self[0]);
                if (!rows) continue;
                const names = chronologyColumns(shape, one.columns).map(([name]) => name);
                answers.set(one.fence, {
                    columnNames: names,
                    rows: rows.map((row) =>
                        Object.fromEntries(names.map((name) => [name, row[name]])),
                    ),
                });
            }
        }
    }
    return answers;
}

/**
 * A place's chronology: every event that happened at the place or anywhere
 * below it in `parents`, and every event felt there, with the clause saying how.
 *
 * The places below are found by walking `parents` downward from the place, so
 * an event felt in towns under two continents is in each continent's
 * chronology, and each region's, through the towns it names.
 *
 * @param {string[]} self - The place's Address, in each form.
 * @param {CorpusShape} shape - What the corpus states.
 * @param {{felt?: boolean, calendar?: string}} [columns] - `felt: false` when
 *   no row of this place is felt there, which leaves the `Felt here` column
 *   out; `calendar`, the page's calendar, which the `When` column prints in.
 * @returns {{fence: string, own: string}|null} The query, and the one that
 *   counts the place's own rows.
 */
function chronologyQuery(self, shape, columns = {}) {
    if (!shape.locus && !shape.reach) return null;
    const below =
        shape.parents ?
            [
                "WITH RECURSIVE below(place) AS (",
                `    SELECT ${literal(self[0])}`,
                "    UNION",
                "    SELECT lower(p.package || '-note-place-' || p.shortcode)",
                "    FROM entries p JOIN below b ON list_contains(p.data.parents, b.place)",
                "    WHERE p.type = 'place'",
                "),",
            ]
        :   [`WITH RECURSIVE below(place) AS (SELECT ${literal(self[0])}),`];
    const head = [
        ...below,
        ...chronologyPlaceNames(),
        "here AS (SELECT list(place) AS places FROM below)",
        ...selectLines(chronologyColumns(shape, columns).map(([, expression]) => expression)),
        "FROM events e, here, placenames",
    ];
    return {
        fence: [...head, `WHERE ${chronologyCondition(shape, columns)}`, BY_CHRONOLOGY].join("\n"),
        own: [...head, `WHERE ${chronologyOwnRows(shape).join("\n   OR ")}`].join("\n"),
    };
}

/**
 * A note's dated events: every event its own `data.events` declares, by date,
 * with the places it happened at.
 *
 * The rows are the note's own, so no row links elsewhere and the fence
 * selects no `_ref`. Each place of `where.locus` is a link to its page,
 * written `[[<address>|<name.full>]]`, which the table writes with the
 * separator escaped and each surface resolves as it resolves a row's link; a
 * stub place, which publishes no page, is its `name.full` as plain text. The
 * places are read from `entries`, so a stub keeps its name, and a `where.locus`
 * entry naming no place the relation holds shows its Address. The places keep
 * the order the event lists them in.
 *
 * @param {string[]} self - The note's Address, in each form.
 * @param {CorpusShape} shape - What the corpus states.
 * @param {ChronologyColumns} [columns] - `placed: false` when no event of the
 *   note states `where.locus`, which leaves the `Where` column out;
 *   `calendar`, the page's calendar, which the `When` column prints in.
 * @returns {{fence: string}} The query.
 */
function datedEventsQuery(self, shape, columns = {}) {
    const placed = shape.locus && columns.placed !== false;
    const where =
        'list_transform(e."where".locus, l -> coalesce(' +
        "placenames.names[list_position(placenames.places, l)], l))";
    return {
        fence: [
            ...(placed ?
                [
                    "WITH placenames AS (",
                    "    SELECT coalesce(list(place ORDER BY place), []) AS places,",
                    "           coalesce(list(shown ORDER BY place), []) AS names",
                    "    FROM (",
                    "        SELECT place,",
                    "               CASE WHEN published",
                    "                    THEN '[[' || place || '|' || coalesce(replace(name, '|', '/'), '') || ']]'",
                    "                    ELSE name END AS shown",
                    "        FROM (",
                    "            SELECT lower(p.package || '-note-place-' || p.shortcode) AS place,",
                    "                   min(p.name.full) AS name,",
                    "                   bool_or(p.state <> 'stub') AS published",
                    "            FROM entries p",
                    "            WHERE p.type = 'place'",
                    "            GROUP BY place",
                    "        )",
                    "    )",
                    ")",
                ]
            :   []),
            ...selectLines([
                `${whenColumn(columns.calendar)} AS "When"`,
                'e.summary AS "What happened"',
                ...(placed ? [`array_to_string(${where}, ', ') AS "Where"`] : []),
            ]),
            placed ? "FROM events e, placenames" : "FROM events e",
            `WHERE e.note IN (${literals(self)})`,
            BY_DATE,
        ].join("\n"),
    };
}

/**
 * What the corpus states, read from the relations' own types, so a view never
 * names a field no note writes — which would fail to bind rather than select
 * nothing.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase}.
 * @returns {Promise<CorpusShape>} The shape.
 */
async function corpusShape(db) {
    const typeOf = async (relation) => {
        const { rows } = await db.query(`DESCRIBE ${relation}`);
        return new Map(rows.map((row) => [String(row.column_name), String(row.column_type)]));
    };
    const events = await typeOf("events");
    const entries = await typeOf("entries");
    const has = (type, field) => new RegExp(`\\b"?${field}"? `).test(type ?? "");
    const where = events.get("where");
    return {
        parents: has(entries.get("data"), "parents"),
        locus: has(where, "locus"),
        reach: has(where, "reach"),
        who: /STRUCT/.test(events.get("who") ?? ""),
        accounts: /STRUCT/.test(events.get("accounts") ?? ""),
        follows: /STRUCT/.test(events.get("follows") ?? ""),
        depth: /VARCHAR/.test(events.get("depth") ?? ""),
    };
}

/**
 * Every form an event may name a note by: its Address in the `note` system,
 * and in its own document's system where that differs.
 *
 * @param {object} record - The note's index record.
 * @returns {string[]} The forms, the `note` one first.
 */
export function selfForms(record) {
    const tuple = {
        package: String(record.package),
        type: String(record.type),
        shortcode: String(record.shortcode),
    };
    return [
        ...new Set([
            renderAddress({ ...tuple, system: "note" }),
            renderAddress({ ...tuple, system: ownDocumentSystem(tuple.type) }),
        ]),
    ];
}

/**
 * The Markdown of one view: its heading, with its anchor, and its fence.
 *
 * @param {object} view - One of {@link EVENT_VIEWS}.
 * @param {string} query - The fence's query.
 * @returns {string} The section.
 */
function section(view, query) {
    return `${sectionHeading(view.slug)}\n\n\`\`\`sql\n${query}\n\`\`\`\n`;
}

/**
 * The views each note is given, by section.
 *
 * @param {object} db - From {@link module:engine/sql-tables.openNotesDatabase},
 *   over the same records.
 * @param {Iterable<object>} records - The content-index records.
 * @param {(record: object) => string} fileOf - A record's note file, as the
 *   prepared results are keyed.
 * @param {string|Set<string>} [only] - The note file, or files, to give views
 *   to, every note's being read for them; absent, every note is given its
 *   views.
 * @param {Map<string, ViewAnswer>} [answers] - Given, it receives the result
 *   of each generated fence a view with `rows` answers in batches, by the
 *   fence's query, so the fence need not run alone.
 * @param {object} [config] - Content package and its default calendar.
 * @returns {Promise<Map<string, Map<string, string>>>} Note file to its views,
 *   each keyed by its slug, for every note given at least one.
 */
export async function eventViewSections(db, records, fileOf, only, answers, config) {
    const out = new Map();
    const all = [...records];
    const defaultNote = all.find(
        (record) =>
            record.package === config?.contentPackage &&
            record.shortcode === config?.defaultCalendar &&
            record.type === "lore" &&
            String(record.subType ?? "").toLowerCase() === "calendar" &&
            !record.documents,
    );
    const defaultCalendar = defaultNote ? selfForms(defaultNote)[0] : undefined;
    if (!all.some((record) => Array.isArray(record?.data?.events) && record.data.events.length))
        return out;
    db.locate?.("event-view-shape");
    const shape = await corpusShape(db);
    // A view that can say which notes have rows in one query is asked once, over
    // every note it will be given, and the per-note count is skipped.
    const owned = new Map();
    const felt = new Map();
    const placed = new Map();
    for (const view of EVENT_VIEWS) {
        if (!view.owners) continue;
        const selves = [];
        for (const record of all) {
            if (!record?.address || record.documents || !record.shortcode) continue;
            if (outsideOnly(only, fileOf(record))) continue;
            if (!view.applies(record) || authoredSection(record, view.slug)) continue;
            const self = selfForms(record);
            if (view.query(self, shape)) selves.push(self);
        }
        if (selves.length) {
            db.locate?.("event-view-owners");
            owned.set(view.slug, await view.owners(db, selves, shape));
            if (view.felt) felt.set(view.slug, await view.felt(db, selves, shape));
            if (view.placed) placed.set(view.slug, await view.placed(db, selves, shape));
        }
    }
    // Only notes with both generated views need the overlap check.
    const accountOwners = owned.get("accounts") ?? new Set();
    const eventOwners = owned.get("events") ?? new Set();
    const overlap = all
        .filter((record) => {
            if (!record?.address || record.documents || !record.shortcode) return false;
            if (outsideOnly(only, fileOf(record))) return false;
            const self = selfForms(record)[0];
            return (
                eventOwners.has(self) &&
                accountOwners.has(self) &&
                !authoredSection(record, "events") &&
                !authoredSection(record, "accounts")
            );
        })
        .map((record) => selfForms(record));
    const unaccounted = overlap.length ? await unaccountedEventOwners(db, overlap) : new Set();
    // A role is relevant only when it occurs on an event the note accounts for.
    const roleCandidates = all
        .filter((record) => {
            if (!record?.address || record.documents || !record.shortcode) return false;
            if (outsideOnly(only, fileOf(record))) return false;
            const self = selfForms(record)[0];
            return shape.who && record.type !== "place" && accountOwners.has(self);
        })
        .map((record) => selfForms(record));
    const roles = roleCandidates.length ? await accountRoleOwners(db, roleCandidates) : new Set();
    // The fences a view with `rows` answers in batches, by view.
    const wanted = new Map();
    for (const record of all) {
        if (!record?.address || record.documents || !record.shortcode) continue;
        if (outsideOnly(only, fileOf(record))) continue;
        const self = selfForms(record);
        const sections = new Map();
        for (const view of EVENT_VIEWS) {
            if (!view.applies(record) || authoredSection(record, view.slug)) continue;
            const columns = {
                ...(defaultCalendar ? { defaultCalendar } : {}),
                ...(view.slug === "accounts" && roles.has(self[0]) ? { accountRole: true } : {}),
                ...(view.slug === "chronology" && record.subType === "world" ?
                    { world: true }
                :   {}),
                ...((
                    view.slug === "events" &&
                    owned.get("accounts")?.has(self[0]) &&
                    !authoredSection(record, "accounts") &&
                    EVENT_VIEWS.find((one) => one.slug === "accounts")?.applies(record)
                ) ?
                    { excludeAccounted: true }
                :   {}),
                ...(felt.has(view.slug) ? { felt: felt.get(view.slug).has(self[0]) } : {}),
                ...(placed.has(view.slug) ? { placed: placed.get(view.slug).has(self[0]) } : {}),
                ...(calendarAddress(record.resolvedCalendar) ?
                    { calendar: calendarAddress(record.resolvedCalendar) }
                :   {}),
            };
            const query = view.query(self, shape, columns);
            if (!query) continue;
            if (!owned.has(view.slug)) db.locate?.("event-view-count", fileOf(record));
            const has =
                owned.has(view.slug) ?
                    owned.get(view.slug).has(self[0])
                :   Number(
                        (await db.query(`SELECT count(*) AS n FROM (${query.own ?? query.fence})`))
                            .rows[0]?.n ?? 0,
                    ) > 0;
            if (!has) continue;
            if (columns.excludeAccounted && !unaccounted.has(self[0])) continue;
            sections.set(view.slug, section(view, query.fence));
            if (answers && view.rows) {
                if (!wanted.has(view)) wanted.set(view, []);
                wanted.get(view).push({ self, columns, fence: query.fence });
            }
        }
        if (sections.size) out.set(fileOf(record), sections);
    }
    for (const [view, fences] of wanted) {
        db.locate?.("event-view-rows");
        for (const [fence, answer] of await view.rows(db, fences, shape))
            answers.set(fence, answer);
    }
    return out;
}
