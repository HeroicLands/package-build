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

/**
 * **A being's standing, held in the body that confers it.**
 *
 * `data.affiliations` is a map keyed by the affiliation's Address, and each
 * entry carries the standing the being holds *in that body*:
 *
 * ```yaml
 * data:
 *     affiliations:
 *         vrystwldtrbs: { rank: 5, office: War Chief }
 *         greenwardens: { rank: 1 }
 * ```
 *
 * The key is what makes the pair expressible. A being in two bodies holds a
 * standing in each, two bodies may name a rung the same word, and both facts
 * are about one membership rather than about the being at large.
 *
 * **`rank` is a number, not a link.** The body declares `{level, title,
 * description}` for every rung of its `governance.ranks`, so a number indexes
 * into that ladder and the body stays the single source for what its level 5 is
 * called. **`office` is a string, or a list of them** for one being holding
 * several posts in one body, each matched against the keys of the body's
 * `governance.offices` map: there are far more offices in a tree than bodies,
 * most of them held by one body alone, and an Address would make writing the
 * fact wait on authoring a page about the post.
 *
 * Both are resolved against the one affiliation the entry is keyed by, which is
 * what lets each be checked — a rung the body does not confer and an office it
 * does not hold are both findings naming the file, line and column.
 *
 * **An ordinary member states a rung.** An appointed officeholder may omit
 * `rank` when every named office belongs to that body's `governance.offices`.
 * The appointment confers no ladder standing; rank zero remains a real rung
 * for someone cast out.
 *
 * @module
 */

import { acceptsType, isAddressTuple, parseAddress, renderAddress } from "./address.mjs";
import { AddressEntries } from "./address-values.mjs";
import { slugify } from "./content-slug.mjs";
import { positionOfFrontmatterPath } from "./diagnostics.mjs";
import { fitsKind, pathLabel } from "./data-keys.mjs";
import { STANDING_BODY_TYPES, STANDING_FIELDS, STANDING_KEYS } from "./standing-terms.mjs";

export { STANDING_BODY_TYPES, STANDING_FIELDS, STANDING_KEYS };

/** Whether a value is a plain mapping. */
function mapping(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * The standings a being authored, in one shape whichever shape it wrote.
 *
 * Two spellings reach here and every reader downstream takes the same entries,
 * so none of them asks which it was handed:
 *
 * - an **{@link AddressEntries}** — the map after the note boundary decoded its
 *   keys into typed Addresses, which is the shape every compile sees;
 * - a **plain map**, which is the shape a checker reading raw YAML sees.
 *
 * An emptied map arrives from the property editor as `[]` and means what `{}`
 * means — this being authors no membership — so both read as no entries.
 *
 * Each entry carries `body` for a message and `sourceKey` for a position: the
 * authored key is what a reader has to find in the file, and the decoded
 * Address is what a finding should name.
 *
 * @param {unknown} value - The authored `data.affiliations`.
 * @returns {{form: "absent"|"map"|"malformed",
 *   entries: Array<{body: unknown, sourceKey: string|number, standing: unknown}>}}
 *   The form it was written in, and its entries.
 */
export function readStandings(value) {
    if (value === undefined || value === null) return { form: "absent", entries: [] };
    if (value instanceof AddressEntries) {
        return {
            form: "map",
            entries: value.entries.map((entry) => ({
                body: entry.target,
                sourceKey: entry.sourceKey,
                standing: entry.value,
            })),
        };
    }
    // An emptied map arrives from the property editor as `[]`; any other list
    // is malformed.
    if (Array.isArray(value) && value.length === 0) return { form: "map", entries: [] };
    if (!mapping(value) || isAddressTuple(value)) return { form: "malformed", entries: [] };
    return {
        form: "map",
        entries: Object.entries(value).map(([body, standing]) => ({
            body,
            sourceKey: body,
            standing,
        })),
    };
}

/**
 * Whether a standing is marked secret.
 *
 * @param {unknown} standing - One entry's authored standing.
 * @returns {boolean} Whether it states `secret: true`.
 */
export function isSecretStanding(standing) {
    return mapping(standing) && standing.secret === true;
}

/**
 * The memberships a public audience may see.
 *
 * An entry stating `secret: true` is left out; every other entry, and the
 * shape the map arrived in, is kept. A value that is not a map of entries is
 * returned as written.
 *
 * @param {unknown} value - The authored `data.affiliations`, in either form.
 * @returns {unknown} The map without its secret entries.
 */
export function publicStandings(value) {
    if (value instanceof AddressEntries) {
        if (!value.entries.some((entry) => isSecretStanding(entry.value))) return value;
        return new AddressEntries(value.entries.filter((entry) => !isSecretStanding(entry.value)));
    }
    if (!mapping(value) || isAddressTuple(value)) return value;
    if (!Object.values(value).some(isSecretStanding)) return value;
    return Object.fromEntries(
        Object.entries(value).filter(([, entry]) => !isSecretStanding(entry)),
    );
}

/**
 * The Addresses of the bodies a being's membership in is secret.
 *
 * @param {unknown} value - The authored `data.affiliations`, in either form.
 * @param {object} [context] - The Address context a written key is read in.
 * @returns {Set<string>} Each secret body's rendered Address.
 */
export function secretBodies(value, context = {}) {
    const found = new Set();
    for (const { body, standing } of readStandings(value).entries) {
        if (!isSecretStanding(standing)) continue;
        const tuple =
            isAddressTuple(body) ? body : (
                parseAddress(
                    body,
                    { ...context, system: "note", type: "affiliation" },
                    { declared: true },
                )
            );
        if (isAddressTuple(tuple)) found.add(renderAddress(tuple));
    }
    return found;
}

/**
 * The rungs an affiliation's ladder declares, as level → title.
 *
 * A rung states its own `level`, so the ladder is read by that number rather
 * than by its position in the list: a body may write its rungs in any order,
 * and several start at zero.
 *
 * One title per level, which is what the rung check holds a ladder to: two
 * rungs claiming one level is a finding on the second, so a ladder that reaches
 * here carries at most one title for any number a member's `rank` can hold.
 *
 * @param {unknown} ranks - An affiliation's `data.governance.ranks`.
 * @returns {Map<number, string>} Level → the title that level is called.
 */
export function rankLadder(ranks) {
    const ladder = new Map();
    if (!Array.isArray(ranks)) return ladder;
    for (const rung of ranks) {
        if (!mapping(rung)) continue;
        const level = Number(rung.level);
        if (!Number.isFinite(level)) continue;
        if (!ladder.has(level)) ladder.set(level, typeof rung.title === "string" ? rung.title : "");
    }
    return ladder;
}

/**
 * The offices an affiliation names, as key → description.
 *
 * An office is authored either as a bare description or as a `{description,
 * holders}` map, and a reader of the post's name wants the same string from
 * both.
 *
 * @param {unknown} offices - An affiliation's `data.governance.offices`.
 * @returns {Map<string, string>} Office key → its description.
 */
export function officeRoster(offices) {
    const roster = new Map();
    if (!mapping(offices)) return roster;
    for (const [office, value] of Object.entries(offices)) {
        if (typeof value === "string") roster.set(office, value);
        else if (mapping(value))
            roster.set(office, typeof value.description === "string" ? value.description : "");
        else roster.set(office, "");
    }
    return roster;
}

/**
 * The anchor an office's row is addressed by.
 *
 * Declared once, because the row that carries the anchor and the link that
 * reaches it are drawn by different passes: two spellings of the same
 * derivation is a link into a page that offers no such destination.
 *
 * An office whose name reduces to nothing URL-safe has no anchor, and the
 * caller is the one that can say what to do without one.
 *
 * @param {string} office - The office's key, as the body wrote it.
 * @returns {string} The anchor, or `""` where the name carries nothing.
 */
export function officeAnchor(office) {
    const slug = slugify(office);
    return slug ? `office-${slug}` : "";
}

/**
 * The anchor a rung's row is addressed by.
 *
 * The ladder's parallel to {@link officeAnchor}, prefixed apart from it so a
 * body naming an office the same word as one of its ranks still gets two
 * destinations rather than one row answering for both.
 *
 * @param {string} title - The rung's title, as the body wrote it.
 * @returns {string} The anchor, or `""` where the title carries nothing
 *   URL-safe.
 */
export function rankAnchor(title) {
    const slug = slugify(title);
    return slug ? `rank-${slug}` : "";
}

/**
 * What an affiliation lends to a reference to it.
 *
 * A reference's value answers what was found as well as where it is — the same
 * reason a target's `subType` travels with it. A standing is read on the
 * *being*, and what it is called is declared on the *body*, so the ladder and
 * the office roster ride along to the one place that needs them.
 *
 * Nothing rides for a note that declares neither.
 *
 * @param {object} fm - The affiliation note's frontmatter.
 * @returns {{ranks?: Record<string, string>, offices?: Record<string, string>}|undefined}
 *   What a reference carries, or nothing.
 */
export function standingsDigest(fm) {
    const governance = fm?.data?.governance;
    if (!mapping(governance)) return undefined;
    const ladder = rankLadder(governance.ranks);
    const roster = officeRoster(governance.offices);
    if (!ladder.size && !roster.size) return undefined;
    return {
        ...(ladder.size ? { ranks: Object.fromEntries(ladder) } : {}),
        ...(roster.size ? { offices: Object.fromEntries(roster) } : {}),
    };
}

/**
 * The posts one standing names, as written: one post, or each post of a list.
 *
 * Every entry is kept, blank or not text included, so the check can locate
 * each one; a reader of the posts themselves takes {@link standingOffices}.
 *
 * @param {unknown} office - A standing's authored `office`.
 * @returns {Array<{value: unknown, at: Array<number>}>} Each post with its
 *   position below `office` — `[]` for the single form, `[i]` for a list entry.
 */
function writtenOffices(office) {
    if (office === undefined || office === null) return [];
    if (Array.isArray(office)) return office.map((value, i) => ({ value, at: [i] }));
    return [{ value: office, at: [] }];
}

/**
 * The posts a standing holds, trimmed, in the order written.
 *
 * `office` is one post or a list of them, and every reader — the line on the
 * being's page, the SoHL item, the derived holders of an office — wants the
 * same list from both.
 *
 * @param {object} [standing] - `{rank, office}`, either or both absent.
 * @returns {string[]} The posts, blank and non-text entries left out.
 */
export function standingOffices(standing) {
    return writtenOffices(standing?.office)
        .map(({ value }) => (typeof value === "string" ? value.trim() : ""))
        .filter(Boolean);
}

/**
 * What a standing says before the body that confers it — `War Chief, Hárár
 * (5), of ` — or `""` where no standing is held.
 *
 * The office leads. Several posts in one body lead in the order written,
 * `Treasurer, Chancellor, …`. A stated rung follows as its
 * title with its level in parentheses, read from the body's own ladder. An
 * officeholder with no rank reads as `by appointment`, with no rung. Where
 * the ladder names no rung at that level, or none is available, it reads as
 * `Rank 5` and the number is not repeated. The body closes the phrase, which is
 * the whole point of keying the entry by it — a standing with no body named is
 * the lossy form.
 *
 * No article is supplied. One body's name reads with a "the" in front of it and
 * the next does not, and inventing one is this build editing the corpus.
 *
 * @param {object} standing - `{rank, office}`, either or both absent.
 * @param {{ranks?: Record<string, string>}} [digest] - The body's ladder.
 * @returns {string} The words before the body's name, ending `of `.
 */
export function standingLead(standing, digest) {
    const parts = [...standingOffices(standing)];
    const rank = standing?.rank;
    const level = typeof rank === "number" || typeof rank === "string" ? Number(rank) : NaN;
    if (rank !== "" && Number.isFinite(level)) {
        const title = digest?.ranks?.[String(level)];
        parts.push(title ? `${title} (${level})` : `Rank ${level}`);
    }
    if (rank == null && parts.length) return `${parts.join(", ")} by appointment, of `;
    return parts.length ? `${parts.join(", ")}, of ` : "";
}

/**
 * Validate a being's memberships and the standing it holds in each.
 *
 * Five questions, and the last three are what keying the entry by its body
 * buys:
 *
 * 1. the value is a map keyed by Address;
 * 2. every key names an affiliation that resolves, once;
 * 3. the entry states a standing at all — what a stated standing holds is the
 *    inner-key check's, read from {@link STANDING_FIELDS};
 * 4. a `rank` is a level the named body's `governance.ranks` declares;
 * 5. each post an `office` names is a key of that body's `governance.offices`.
 *
 * Both of the last two are read from the named body's own frontmatter as the
 * lint runs, so a rung or a post that does not exist fails on every being pointing
 * at it rather than on a list somebody has to remember to edit.
 *
 * @param {object} note - The note.
 * @param {{index?: object}} [options] - The lint's options.
 * @returns {object[]} Located findings.
 */
export function checkStandings(note, { index } = {}) {
    const value = note.fm?.data?.affiliations;
    const { form, entries } = readStandings(value);
    if (form === "absent") return [];
    if (form === "malformed")
        return [
            {
                ...position(note, ["data", "affiliations"]),
                rule: "affiliation.standings-map",
                message:
                    "`data.affiliations` must be a map keyed by an affiliation Address, " +
                    "each entry holding that body's standing",
            },
        ];

    const findings = [];
    const seen = new Map();
    for (const { body, sourceKey, standing } of entries) {
        const path = ["data", "affiliations", sourceKey];
        const resolved = resolveBody(note, index, body);
        findings.push(...bodyFindings(note, body, path, true, resolved));
        if (resolved.address) {
            if (seen.has(resolved.address)) {
                findings.push({
                    ...position(note, path, true),
                    rule: "affiliation.standing-body-duplicate",
                    message:
                        `\`data.affiliations\` names ${resolved.address} twice, as ` +
                        `${JSON.stringify(String(seen.get(resolved.address)))} and ` +
                        `${JSON.stringify(String(sourceKey))}; one membership per body`,
                });
                continue;
            }
            seen.set(resolved.address, sourceKey);
        }
        const named = resolved.address ?? String(body);
        // An entry with nothing after its key, and an emptied map arriving from
        // the property editor as `[]`, say exactly what an authored `{}` says:
        // this being belongs to this body, and no standing in it is stated. The
        // inner-key check reads a map and has nothing to walk in either, so the
        // absence is reported here.
        if (
            standing === undefined ||
            standing === null ||
            (Array.isArray(standing) && standing.length === 0)
        ) {
            findings.push(...absentRankFindings(note, named, path));
            continue;
        }
        // Shape and undeclared keys belong to the inner-key check.
        if (!mapping(standing)) continue;
        if (standing.rank == null && writtenOffices(standing.office).length === 0)
            findings.push(...absentRankFindings(note, named, path));
        findings.push(...rankFindings(note, standing, named, path, resolved));
        findings.push(...officeFindings(note, standing, named, path, resolved));
    }
    return findings;
}

/**
 * Where a finding about one authored key sits.
 *
 * @param {object} note - The note.
 * @param {Array<string|number>} path - The frontmatter path.
 * @param {boolean} [key] - Whether the key itself is at fault.
 * @returns {object} The located, error-severity half of a finding.
 */
function position(note, path, key) {
    return {
        file: note.file,
        ...positionOfFrontmatterPath(note.raw ?? "", path, key ? { key: true } : undefined),
        severity: "error",
    };
}

/**
 * The affiliation one key or entry names, and what that note declares.
 *
 * @param {object} note - The citing note.
 * @param {object|undefined} index - The lint's address index.
 * @param {unknown} body - The authored Address.
 * @returns {{address?: string, type?: string, reason?: string, fm?: object, missing?: boolean}}
 *   What it names.
 */
function resolveBody(note, index, body) {
    const tuple = parseAddress(
        body,
        {
            package: index?.contentPackage,
            system: "note",
            type: "affiliation",
            types: index?.types,
            packages: index?.packages,
        },
        { declared: true },
    );
    if (tuple.reason) return { reason: tuple.reason };
    if (!acceptsType(tuple, STANDING_BODY_TYPES)) return { type: tuple.type };
    const address = renderAddress(tuple);
    if (!index?.addressHit) return { address };
    const target = index.addressHit(address);
    if (!target) return { address, missing: true };
    return { address, fm: target.fm ?? target };
}

/** Findings about the body an entry names. */
function bodyFindings(note, body, path, isKey, found) {
    const at = () => position(note, path, isKey);
    const written = isAddressTuple(body) ? renderAddress(body) : String(body);
    const label = `\`data.affiliations\`${isKey ? " key" : ""} ${JSON.stringify(written)}`;
    if (found.reason)
        return [
            {
                ...at(),
                rule: "affiliation.standing-body-address",
                message: `${label} is not a complete Address (${found.reason})`,
            },
        ];
    if (found.type)
        return [
            {
                ...at(),
                rule: "affiliation.standing-body-type",
                message: `\`data.affiliations\` accepts affiliation, not ${found.type}`,
            },
        ];
    if (found.missing)
        return [
            {
                ...at(),
                rule: "affiliation.standing-body-unresolved",
                message:
                    `\`data.affiliations\` names ${found.address}, which does not resolve ` +
                    "in this package or its declared dependencies",
            },
        ];
    return [];
}

/** A membership needs a rung unless it names an appointed office. */
function absentRankFindings(note, body, path) {
    return [
        {
            ...position(note, path, true),
            rule: "affiliation.standing-rank-missing",
            message:
                `\`data.affiliations\` entry for ${body} states no \`rank\` — a being ` +
                "without a declared office needs a rung. An ordinary member is `1`, " +
                "and `0` is the rung for someone cast out; an appointed officeholder may omit `rank`",
        },
    ];
}

/** Whether a `rank` is a rung the named body confers. */
function rankFindings(note, standing, body, path, resolved) {
    // Absent, or not a whole number: the inner-key check's finding.
    if (!fitsKind(standing.rank ?? null, "integer")) return [];
    const at = () => position(note, [...path, "rank"]);
    const level = typeof standing.rank === "number" ? standing.rank : Number(standing.rank);
    if (typeof standing.rank !== "number" || !Number.isInteger(level))
        return [
            {
                ...at(),
                rule: "affiliation.standing-rank-invalid",
                message:
                    `\`data.affiliations\` entry for ${body}: \`rank\` must be the level on that body's own ` +
                    `ladder, as a whole number, but reads ${JSON.stringify(standing.rank)}`,
            },
        ];
    if (!resolved.fm) return [];
    const ladder = rankLadder(resolved.fm.data?.governance?.ranks);
    if (ladder.has(level)) return [];
    if (!ladder.size)
        return [
            {
                ...at(),
                rule: "affiliation.standing-rank-no-ladder",
                message:
                    `\`data.affiliations\` entry for ${body} states a rung, and that body ` +
                    "declares no `data.governance.ranks` ladder to hold one",
            },
        ];
    const levels = [...ladder.keys()].sort((a, b) => a - b);
    return [
        {
            ...at(),
            rule: "affiliation.standing-rank-unconferred",
            message:
                `\`data.affiliations\` entry for ${body}: rank ${level} is not a level ` +
                `${resolved.address} confers; its ladder runs ${levels.join(", ")}`,
        },
    ];
}

/**
 * Whether each post an `office` names is one the named body names.
 *
 * `office` is one post or a list of them, and each is checked on its own and
 * located at its own value, so a list naming one unknown post among several is
 * one finding at that post.
 */
function officeFindings(note, standing, body, path, resolved) {
    const roster = resolved.fm ? officeRoster(resolved.fm.data?.governance?.offices) : undefined;
    const findings = [];
    for (const { value, at: below } of writtenOffices(standing.office)) {
        if (typeof value !== "string") {
            // A list entry that is not text is the inner-key check's finding,
            // read from the declaration's `entries`. The single form is one
            // post too, and the inner-key check reads only a list's entries.
            if (!below.length)
                findings.push({
                    ...position(note, [...path, "office"]),
                    rule: "affiliation.standing-office-shape",
                    message:
                        `\`${pathLabel(["data", "affiliations", ...path.slice(2), "office"])}\` ` +
                        `should be ${STANDING_FIELDS.find((f) => f.name === "office").shape}, ` +
                        `but reads ${JSON.stringify(value)}`,
                });
            continue;
        }
        const at = () => position(note, [...path, "office", ...below]);
        if (!value.trim()) {
            findings.push({
                ...at(),
                rule: "affiliation.standing-office-blank",
                message:
                    `\`data.affiliations\` entry for ${body}: \`office\` must name a post from its ` +
                    `\`governance.offices\`, but reads ${JSON.stringify(value)}`,
            });
            continue;
        }
        if (!roster || roster.has(value)) continue;
        if (!roster.size) {
            findings.push({
                ...at(),
                rule: "affiliation.standing-office-no-roster",
                message:
                    `\`data.affiliations\` entry for ${body} names an office, and that body ` +
                    `${resolved.address} declares no \`data.governance.offices\` to hold one`,
            });
            // One finding says the body holds no posts; each further post
            // would repeat it.
            break;
        }
        findings.push({
            ...at(),
            rule: "affiliation.standing-office-unlisted",
            message:
                `\`data.affiliations\` entry for ${body}: office ${JSON.stringify(value)} is not ` +
                `an office ${resolved.address} names; it holds ${[...roster.keys()].join(", ")}`,
        });
    }
    return findings;
}
