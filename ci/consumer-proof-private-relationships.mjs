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

/** Pinned consumer overlay and compiled privacy evidence. @module */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import YAML from "yaml";
import { DOMParser } from "@xmldom/xmldom";
import { verifyPopulationIndex, selectSiteFile } from "./consumer-proof-populations.mjs";
import { canonicalKey } from "../engine/address.mjs";

/** The exact retained source commit required by the relationship overlay. */
export const PRIVACY_SOURCE_SHA = "1a3a95966e3538b6fd1e13fdf2d8bb36e9aac423";
const PRIVACY_SOURCE_REF = "refs/tags/consumer-proof-source/728-1a3a9596";
const PRIVACY_SOURCE_TAG_OBJECT = "b3d8034642b501c356568f58a2bef4bfc5c6a6d7";
/** Public places and their actual concealed polities and populations. */
export const PRIVATE_RELATIONSHIPS = Object.freeze([
    { place: "benttrails", polity: "nclvslmrst", actual: 180 },
    { place: "foglake", polity: "nclvtalvst", actual: 100 },
]);
/** GM beings whose homes and memberships reveal the concealed relationships. */
export const PRIVATE_BEINGS = Object.freeze([
    "hwomalalsrnt",
    "ilevattislmrnt",
    "kinsavotlknt",
    "lonkulalprnt",
    "lonkuttinrllnt",
    "olmarnalatlvnt",
    "ressittiplvnt",
    "sulmettakssnt",
    "talvelasllnt",
    "tellakilahmmrnt",
]);
const identity = (record) => canonicalKey("thalorna", "note", record.type, record.shortcode);
const selected = new Set([
    ...PRIVATE_RELATIONSHIPS.flatMap(({ place, polity }) => [
        identity({ type: "place", shortcode: place }),
        identity({ type: "affiliation", shortcode: polity }),
    ]),
    ...PRIVATE_BEINGS.map((shortcode) => identity({ type: "being", shortcode })),
]);
const files = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(dir, entry.name);
        return (
            entry.isDirectory() ? files(file)
            : entry.isFile() ? [file]
            : []
        );
    });
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hash = (file) => sha(fs.readFileSync(file));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const retainedSource = (proof) => {
    const source = readJson(path.join(proof, "privacy-evidence/source-ref.json"));
    assert.deepEqual(
        source,
        {
            ref: PRIVACY_SOURCE_REF,
            tagObject: PRIVACY_SOURCE_TAG_OBJECT,
            commit: PRIVACY_SOURCE_SHA,
            head: PRIVACY_SOURCE_SHA,
        },
        "the privacy proof requires its exact retained source tag and commit",
    );
    return source;
};
const addressOf = (record) =>
    canonicalKey(
        "thalorna",
        record.type === "place" ? "note" : "sohl",
        record.type,
        record.shortcode,
    );

/** Overlay only the two declared pairs; every other frontmatter value remains equal. */
export function privateRelationshipOverlay(frontmatter) {
    const fm = structuredClone(frontmatter);
    for (const pair of PRIVATE_RELATIONSHIPS) {
        if (fm.type === "place" && fm.shortcode === pair.place) {
            assert.equal(Object.hasOwn(fm.data, "government"), false, "pinned place government");
            fm.data.government = { ref: `affiliation-${pair.polity}`, secret: true };
        }
        if (fm.type === "affiliation" && fm.shortcode === pair.polity) {
            assert.equal(fm.data.seat, pair.place, "pinned polity seat");
            fm.data.seat = { ref: pair.place, secret: true };
        }
    }
    return fm;
}

/** Refuse any GM source identity, including companion identities, in public JSONL. */
export function verifyPrivateIndex(source, published) {
    const bytes = JSON.stringify(published);
    for (const record of source) {
        const matches = published.filter((entry) => identity(entry) === identity(record));
        if ((record.tags ?? []).includes("gm")) {
            assert.equal(matches.length, 0, `${identity(record)}: GM-owned public record`);
            assert.ok(
                !bytes.includes(record.shortcode),
                `${identity(record)}: private Address in public metadata`,
            );
            assert.ok(
                !bytes.includes(record.name.full),
                `${identity(record)}: private name in public metadata`,
            );
        } else {
            assert.equal(
                matches.filter((entry) => !entry.documents).length,
                1,
                `${identity(record)}: public source`,
            );
            assert.ok(
                !Object.hasOwn(matches.find((entry) => !entry.documents).data ?? {}, "government"),
                "public government field",
            );
        }
    }
}

/** Inspect generated fields and sections, leaving authored secret-prose presentation alone. */
export function verifyPublicRelationshipHtml(html, hidden) {
    const document = new DOMParser({ onError: () => {} }).parseFromString(
        `<html><body>${html}</body></html>`,
        "text/html",
    );
    const elements = Array.from(document.getElementsByTagName("*"));
    for (const node of elements) {
        const generated = /\b(?:info-profile-grid|infobox-rows)\b/.test(
            node.getAttribute("class") ?? "",
        );
        if (generated) {
            assert.ok(
                !Array.from(node.getElementsByTagName("dt")).some((entry) =>
                    /^(?:Government|Seat)$/.test(entry.textContent.trim()),
                ),
                "private relationship field in public infobox",
            );
            for (const value of hidden)
                assert.ok(!node.toString().includes(value), "private identity in public infobox");
        }
        if (
            ["governedby", "governedplaces", "settlements", "settlementindex"].includes(
                node.getAttribute("id"),
            )
        ) {
            let current = node.nextSibling;
            while (current && !/^h[12]$/i.test(current.nodeName)) {
                for (const value of hidden)
                    assert.ok(
                        !current.toString().includes(value),
                        "private identity in generated public section",
                    );
                current = current.nextSibling;
            }
        }
    }
}

function prepare(proof) {
    retainedSource(proof);
    assert.equal(
        process.env.CONSUMER_SHA,
        PRIVACY_SOURCE_SHA,
        "the deterministic overlay requires its exact reviewed base",
    );
    const source = [],
        changes = [];
    for (const file of files("assets/content").filter((name) => name.endsWith(".md"))) {
        const raw = fs.readFileSync(file, "utf8");
        const match = /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
        if (!match) continue;
        const document = YAML.parseDocument(match[1]);
        const fm = document.toJS();
        if (!fm || !selected.has(identity(fm))) continue;
        const overlaid = privateRelationshipOverlay(fm);
        let captured = raw;
        if (fm.type === "place" || fm.type === "affiliation") {
            const key = fm.type === "place" ? "government" : "seat";
            document.setIn(["data", key], overlaid.data[key]);
            assert.deepEqual(
                document.toJS(),
                overlaid,
                "only the approved relationship field changes",
            );
            const text = `---\n${document.toString()}---\n${raw.slice(match[0].length)}`;
            fs.writeFileSync(file, text);
            captured = text;
            changes.push({
                identity: identity(fm),
                field: `data.${key}`,
                before: sha(raw),
                after: sha(text),
            });
        }
        source.push({
            ...overlaid,
            address: { canonical: addressOf(fm) },
            sourceSha256: sha(captured),
        });
    }
    assert.equal(source.length, 14, "complete real-source slice");
    assert.equal(new Set(source.map(identity)).size, 14, "unique source identities");
    assert.equal(
        source.filter((record) => record.tags?.includes("gm")).length,
        12,
        "all GM people and polities retained",
    );
    assert.equal(changes.length, 4, "the four relationship declarations");
    for (const [file, before, after] of [
        ["utils/outline-guard.mjs", "[note.data.seat]", "[referenceValue(note.data.seat)]"],
        ["utils/coverage-guard.mjs", "[n.fm.data.seat]", "[referenceValue(n.fm.data.seat)]"],
    ]) {
        const raw = fs.readFileSync(file, "utf8");
        assert.equal(raw.split(before).length, 2, `${file}: exact actual-seat reader`);
        const text = raw
            .replace(
                /^import /m,
                'import { referenceValue } from "@heroiclands/package-build/engine/secret-references";\nimport ',
            )
            .replace(before, after);
        fs.writeFileSync(file, text);
        changes.push({ file, before: sha(raw), after: sha(text) });
    }
    fs.mkdirSync(path.join(proof, "privacy-evidence"), { recursive: true });
    fs.writeFileSync(path.join(proof, "privacy-source.json"), JSON.stringify(source), {
        mode: 0o600,
    });
    fs.writeFileSync(
        path.join(proof, "privacy-evidence/overlay.json"),
        JSON.stringify({ source: PRIVACY_SOURCE_SHA, changes }, null, 2) + "\n",
    );
}

async function verify(proof) {
    const installed = (module) =>
        import(pathToFileURL(path.resolve("node_modules/@heroiclands/package-build", module)).href);
    const [
        { loadPackConfig },
        { createContentSession },
        { makeId },
        { loadForeignIndexes, markComplete },
        { flattenPublishedAddresses },
    ] = await Promise.all([
        installed("engine/pack-config.mjs"),
        installed("engine/content-session.mjs"),
        installed("engine/ids.mjs"),
        installed("engine/metadata-index.mjs"),
        installed("engine/address-values.mjs"),
    ]);
    const source = readJson(path.join(proof, "privacy-source.json"));
    const config = loadPackConfig();
    const indexFile = path.join(config.paths.contentIndex, "thalorna-metadata.jsonl");
    const bytes = fs.readFileSync(indexFile, "utf8");
    const published = bytes
        .split("\n")
        .filter(Boolean)
        .map((line) => flattenPublishedAddresses(JSON.parse(line)));
    verifyPrivateIndex(source, published);
    const publicAddresses = source.filter((record) => !record.tags?.includes("gm")).map(addressOf);
    const figures = verifyPopulationIndex(source, published, publicAddresses);
    const hidden = source
        .filter((record) => record.tags?.includes("gm"))
        .flatMap((record) => [record.shortcode, record.name.full]);
    const docs = (config.packs ?? [])
        .filter((pack) => !pack.prebuilt)
        .flatMap((pack) => {
            const dir = path.join(config.paths.packJson, pack.name);
            return fs.existsSync(dir) ?
                    files(dir)
                        .filter(
                            (name) =>
                                name.endsWith(".json") &&
                                !path.basename(name).startsWith("folder_"),
                        )
                        .map((file) => ({ pack, file, document: readJson(file) }))
                :   [];
        });
    const session = await createContentSession({ config });
    const outputs = [];
    for (const relation of ["dictionary", "terms"]) {
        const file = path.join(config.paths.contentIndex, `thalorna-${relation}.jsonl`);
        const text = fs.readFileSync(file, "utf8");
        for (const value of hidden)
            assert.ok(!text.includes(value), `private identity in public ${relation} datafile`);
        outputs.push({ file, sha256: hash(file) });
    }
    const documentOf = (uuid) => {
        assert.ok(uuid, "compiled source UUID");
        const parts = uuid.split(".");
        const matches = docs.filter(
            (entry) => entry.pack.name === parts[2] && entry.document._id === parts[4],
        );
        assert.equal(matches.length, 1, `compiled document ${uuid}`);
        outputs.push({ file: matches[0].file, sha256: hash(matches[0].file) });
        return matches[0];
    };
    const htmlOf = (document) =>
        (document.pages ?? []).map((page) => page.text?.content ?? "").join("\n");
    try {
        for (const authored of source) {
            const matches = session.records.filter(
                (record) => !record.documents && identity(record) === identity(authored),
            );
            assert.equal(matches.length, 1, "actual source remains captured");
            const record = matches[0];
            assert.equal(
                [...session.sources.values()].filter(
                    (entry) => sha(entry.raw) === authored.sourceSha256,
                ).length,
                1,
                "one unchanged captured source, including its frontmatter and prose",
            );
            if (authored.tags?.includes("gm")) {
                const companions = session.records.filter(
                    (entry) => entry.documents && identity(entry) === identity(record),
                );
                assert.equal(companions.length, 1, "one GM documentation record");
                const journal = documentOf(companions[0].foundry?.note?.uuid);
                assert.equal(journal.pack.private, true, "GM documentation destination");
                assert.equal(journal.document.ownership?.default, 0, "GM documentation ownership");
                const html = htmlOf(journal.document);
                assert.ok(html.trim(), "GM journal retains prose");
                let native;
                if (authored.sohl) {
                    native = documentOf(record.foundry?.sohl?.uuid);
                    assert.equal(native.pack.private, true, "GM native destination");
                    assert.equal(native.document.ownership?.default, 0, "GM native ownership");
                } else {
                    assert.equal(
                        record.foundry?.sohl?.uuid,
                        undefined,
                        "no unsupported native UUID",
                    );
                }
                if (authored.type === "being") {
                    assert.ok(PRIVATE_BEINGS.includes(authored.shortcode), "selected GM being");
                    assert.equal(authored.sohl, undefined, "prose-only being");
                    assert.ok(
                        PRIVATE_RELATIONSHIPS.some(
                            (pair) =>
                                authored.data.homes.includes(pair.place) &&
                                Object.hasOwn(authored.data.affiliations, pair.polity),
                        ),
                        "actual home and membership retained",
                    );
                }
                if (authored.type === "affiliation") {
                    assert.ok(native, "polity native item");
                    const pair = PRIVATE_RELATIONSHIPS.find(
                        (entry) => entry.polity === authored.shortcode,
                    );
                    assert.equal(
                        native.document.system.seat,
                        pair.place,
                        "actual native seat shortcode",
                    );
                    assert.match(html, /Seat/);
                    assert.ok(
                        html.includes(
                            source.find(
                                (entry) => entry.type === "place" && entry.shortcode === pair.place,
                            ).name.full,
                        ),
                        "actual seat in private journal",
                    );
                    assert.ok(
                        html.includes(String(pair.actual)),
                        "actual membership in private journal",
                    );
                }
                continue;
            }
            const result = published.find(
                (entry) => !entry.documents && identity(entry) === identity(authored),
            );
            const journal = documentOf(result.foundry.note.uuid);
            assert.notEqual(journal.pack.private, true);
            verifyPublicRelationshipHtml(htmlOf(journal.document), hidden);
            const site = selectSiteFile(
                files(path.resolve("build/site")).filter((file) => file.endsWith("index.html")),
                result,
                result,
                addressOf(authored),
            );
            verifyPublicRelationshipHtml(fs.readFileSync(site, "utf8"), hidden);
            outputs.push({ file: site, sha256: hash(site) });
            const privateMatches = docs.filter(
                (entry) =>
                    entry.document._id === makeId("population-supplement", addressOf(authored)),
            );
            assert.equal(
                privateMatches.length,
                1,
                "one private population/relationship supplement",
            );
            const supplement = privateMatches[0];
            assert.equal(supplement.pack.private, true);
            assert.equal(supplement.document.ownership.default, 0);
            const html = htmlOf(supplement.document);
            const pair = PRIVATE_RELATIONSHIPS.find((entry) => entry.place === authored.shortcode);
            assert.ok(
                html.includes("Government") &&
                    html.includes(
                        source.find((entry) => entry.shortcode === pair.polity).name.full,
                    ),
                "actual private government",
            );
            assert.ok(html.includes(String(pair.actual)), "actual private population");
            outputs.push({ file: supplement.file, sha256: hash(supplement.file) });
        }
        const [{ createNotesDatabaseScope }] = await Promise.all([
            installed("engine/sql-tables.mjs"),
        ]);
        const scope = createNotesDatabaseScope(session.records);
        try {
            const db = await scope.database("public");
            const queried = await db.query(
                "SELECT shortcode, data.government AS government FROM entries WHERE shortcode IN ('benttrails', 'foglake')",
            );
            assert.equal(queried.rows.length, 2);
            assert.ok(
                queried.rows.every((row) => row.government === null),
                "withheld public SQL references",
            );
            const gm = await db.query(
                "SELECT shortcode FROM entries WHERE list_contains(tags, 'gm')",
            );
            assert.equal(gm.rows.length, 0);
        } finally {
            scope.dispose();
        }
    } finally {
        session.dispose();
    }
    const cacheRoot = path.join(proof, "privacy-cache"),
        cache = path.join(cacheRoot, "thalorna@0.2.1");
    fs.cpSync(config.paths.metadataCache, cacheRoot, { recursive: true });
    fs.mkdirSync(cache, { recursive: true });
    const digest = sha(bytes);
    const cached = path.join(cache, `${digest}.jsonl`);
    fs.writeFileSync(cached, bytes);
    fs.writeFileSync(`${cached}.sha256`, `${digest}  thalorna-metadata.jsonl\n`);
    markComplete(cache, `${digest}.jsonl`, digest);
    const foreign = loadForeignIndexes(
        {
            ...config,
            contentPackage: "privacyproof",
            art: undefined,
            paths: { ...config.paths, metadataCache: cacheRoot },
            relationships: {
                requires: [
                    {
                        id: "thalorna",
                        manifest: "https://example.invalid/v0.2.1/module.json",
                        compatibility: { verified: "0.2.1" },
                    },
                ],
            },
        },
        ["privacyproof"],
    );
    assert.equal(foreign.stale.length, 0, "dependency reload diagnostics");
    for (const record of source) {
        const keys = [addressOf(record), identity(record)];
        if (record.tags?.includes("gm"))
            for (const key of keys)
                assert.ok(!foreign.index.has(key), "GM foreign identity absent");
        else assert.ok(foreign.index.has(addressOf(record)), "public foreign identity resolves");
    }
    const [{ lintNote }, { NOTE_SCHEMAS }, { NOTE_VOCABULARY }] = await Promise.all([
        installed("engine/frontmatter-lint.mjs"),
        installed("sohl/note-schemas.mjs"),
        installed("engine/note-vocabulary.mjs"),
    ]);
    const referenceNote = {
        type: "place",
        subType: "site",
        shortcode: "reader",
        name: { full: "Reader" },
        data: { government: "thalorna-sohl-affiliation-nclvslmrst" },
    };
    const raw = `---\n${YAML.stringify(referenceNote)}---\n`;
    const findings = lintNote(
        { fm: referenceNote, raw, file: "Reader.md" },
        {
            schemas: NOTE_SCHEMAS,
            vocabulary: NOTE_VOCABULARY,
            addressContext: {
                package: "privacyproof",
                packages: new Set(["privacyproof", "thalorna"]),
            },
            index: {
                contentPackage: "privacyproof",
                notes: [],
                addressHit: (key) => foreign.index.get(key),
            },
        },
    );
    assert.ok(
        findings.some(
            (finding) =>
                finding.message.includes("data.government") &&
                finding.message.includes("does not resolve") &&
                finding.line > 1 &&
                finding.column > 0,
        ),
        "ordinary located missing foreign reference",
    );
    assert.equal(hash(cached), digest, "reloaded projected JSONL digest");
    const candidateArchiveSha256 = hash(path.join(proof, "candidate.tgz"));
    assert.deepEqual(readJson(path.join(proof, "installed-archive.json")), {
        archiveSha256: candidateArchiveSha256,
        verified: true,
    });
    fs.writeFileSync(
        path.join(proof, "privacy-evidence/receipt.json"),
        JSON.stringify(
            {
                candidate: process.env.CANDIDATE_SHA,
                consumer: process.env.CONSUMER_SHA,
                retainedSource: retainedSource(proof),
                candidateArchiveSha256,
                installedArchiveVerified: true,
                sourceArchiveSha256: hash(path.join(proof, "consumer-source.tar")),
                sourceSha256: hash(path.join(proof, "privacy-source.json")),
                originalLockSha256: hash(path.join(proof, "original-lock.json")),
                candidateLockSha256: hash("package-lock.json"),
                indexSha256: digest,
                metadataReload: true,
                ...figures,
                subjects: source.length,
                populationSubjects: figures.subjects,
                privateSources: 12,
                outputs,
            },
            null,
            2,
        ) + "\n",
    );
    console.log(
        "Verified the pinned public places, GM polities and GM beings against candidate outputs.",
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    assert.match(process.env.CANDIDATE_SHA ?? "", /^[0-9a-f]{40}$/);
    const [mode, proof] = process.argv.slice(2);
    assert.ok(proof && ["prepare", "verify"].includes(mode));
    if (mode === "prepare") prepare(proof);
    else await verify(proof);
}
