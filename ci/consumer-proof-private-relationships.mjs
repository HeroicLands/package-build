/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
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
import { scanBlocks } from "../engine/content-blocks.mjs";
import { scanSpans } from "../engine/content-spans.mjs";
import { scanHeadingAttributes } from "../engine/heading-attributes.mjs";
import { isGmNote } from "../engine/note-vocabulary.mjs";
import { flaggedSpoiler } from "../engine/spoiler-aliases.mjs";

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

/** Check published identities and withhold each declared secret relationship. */
export function verifyPrivateIndex(source, published) {
    for (const record of source) {
        const matches = published.filter((entry) => identity(entry) === identity(record));
        const own = matches.filter((entry) => !entry.documents);
        assert.equal(own.length, 1, `${identity(record)}: published source`);
        if (isGmNote(record)) {
            assert.ok(own[0].tags?.includes("gm"), `${identity(record)}: GM tag`);
            for (const companion of matches.filter((entry) => entry.documents))
                assert.ok(companion.tags?.includes("gm"), `${identity(record)}: GM companion tag`);
        }
        for (const key of ["government", "seat"]) {
            if (flaggedSpoiler(record.data?.[key]))
                assert.ok(
                    !Object.hasOwn(own[0].data ?? {}, key),
                    `${key} field in the spoiler-free view`,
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
                "spoiler relationship field in spoiler-free infobox",
            );
            for (const value of hidden)
                assert.ok(
                    !node.toString().includes(value),
                    "spoiler identity in spoiler-free infobox",
                );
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
                        "spoiler identity in generated spoiler-free section",
                    );
                current = current.nextSibling;
            }
        }
    }
}

/** Remove the pinned GM notes' disclosure fences while retaining their titles and bodies. */
export function unwrapGmProofFences(raw) {
    const match = /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
    if (!match || !isGmNote(YAML.parse(match[1]))) return { text: raw, blocks: 0 };
    const body = raw.slice(match[0].length);
    const lines = body.split("\n");
    const scan = scanBlocks(body);
    assert.deepEqual(scan.errors, [], "GM source has no block syntax findings");
    const secret = scan.blocks.filter(
        (block) => block.name === "spoiler" || block.classes.includes("spoiler"),
    );
    assert.ok(
        !scanSpans(body).spans.some((span) =>
            span.attrs.some(
                ([key, value]) => key === "class" && value.split(/\s+/).includes("spoiler"),
            ),
        ),
        "no spoiler spans in pinned source",
    );
    assert.ok(
        !scanHeadingAttributes(body, 1).headings.some((heading) =>
            heading.classes.includes("spoiler"),
        ),
        "no spoiler headings in pinned source",
    );
    for (const block of secret) {
        assert.equal(block.name, "spoiler", "expected named spoiler block");
        assert.ok(block.title && block.title !== "Spoiler", "expected authored block title");
        assert.ok(
            !block.id && !block.classes.length && !Object.keys(block.attributes).length,
            "expected plain block attributes",
        );
        assert.ok(
            !scanBlocks(block.body).blocks.some(
                (inner) => inner.name === "spoiler" || inner.classes.includes("spoiler"),
            ),
            "no nested spoiler blocks",
        );
        lines[block.start] = `**${block.title}**`;
        lines[block.end] = "";
    }
    return { text: match[0] + lines.join("\n"), blocks: secret.length };
}

function prepare(proof) {
    retainedSource(proof);
    assert.equal(
        process.env.CONSUMER_SHA,
        PRIVACY_SOURCE_SHA,
        "the deterministic overlay requires its exact reviewed base",
    );
    const source = [],
        changes = [],
        markupChanges = [];
    let markupBlocks = 0;
    for (const file of files("assets/content").filter((name) => name.endsWith(".md"))) {
        const before = fs.readFileSync(file, "utf8");
        const unwrapped = unwrapGmProofFences(before);
        if (!unwrapped.blocks) continue;
        fs.writeFileSync(file, unwrapped.text);
        markupBlocks += unwrapped.blocks;
        markupChanges.push({
            file,
            blocks: unwrapped.blocks,
            before: sha(before),
            after: sha(unwrapped.text),
        });
    }
    assert.equal(markupChanges.length, 48, "pinned GM fence files");
    assert.equal(markupBlocks, 118, "pinned GM fence count");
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
        source.filter((record) => isGmNote(record)).length,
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
        JSON.stringify({ source: PRIVACY_SOURCE_SHA, changes, markupChanges }, null, 2) + "\n",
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
    const publicAddresses = source.filter((record) => !isGmNote(record)).map(addressOf);
    const figures = verifyPopulationIndex(source, published, publicAddresses);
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
    // A fixed in-memory rank exercises a membership marked as a spoiler and an unmarked control.
    const { dictionaryAndTermRows } = await installed("engine/dictionary-rows.mjs");
    const owner = canonicalKey("thalorna", "note", "affiliation", "proofcouncil");
    const secretBeing = canonicalKey("thalorna", "note", "being", "proofsecret");
    const openBeing = canonicalKey("thalorna", "note", "being", "proofopen");
    const lexicalFixture = [
        {
            package: "thalorna",
            type: "affiliation",
            shortcode: "proofcouncil",
            tags: ["gm"],
            data: {
                glossary: [{ name: "Warden" }],
                governance: { ranks: [{ level: 1, title: "Warden", description: "A rank." }] },
            },
        },
        {
            package: "thalorna",
            type: "being",
            shortcode: "proofsecret",
            data: { affiliations: { [owner]: { rank: 1, secret: true } } },
        },
        {
            package: "thalorna",
            type: "being",
            shortcode: "proofopen",
            data: { affiliations: { [owner]: { rank: 1 } } },
        },
    ];
    const publicTerms = dictionaryAndTermRows(lexicalFixture).terms.filter(
        (row) => row.owner === owner && row.name === "Warden",
    );
    const allTerms = dictionaryAndTermRows(lexicalFixture, lexicalFixture, {
        audience: "all",
    }).terms.filter((row) => row.owner === owner && row.name === "Warden");
    assert.ok(
        publicTerms.length > 0 && allTerms.length > 0,
        "lexical privacy fixture produces matching rows",
    );
    assert.ok(
        publicTerms.some((row) => row.usage.includes(openBeing)),
        "unmarked standing appears in spoiler-free terms",
    );
    assert.ok(
        publicTerms.every((row) => !row.usage.includes(secretBeing)),
        "standing marked as a spoiler absent from spoiler-free terms",
    );
    assert.ok(
        allTerms.some((row) => row.usage.includes(secretBeing)),
        "standing marked as a spoiler appears in full terms",
    );
    const { configFromData } = await installed("engine/pack-config.mjs");
    const { prepareContentIndex, emitContentIndex } = await installed("engine/content-index.mjs");
    const fixtureRoot = path.join(proof, "lexical-fixture");
    const fixtureConfigFile = path.join(fixtureRoot, "package-build.config.yaml");
    fs.mkdirSync(path.join(fixtureRoot, "assets/content"), { recursive: true });
    fs.writeFileSync(
        path.join(fixtureRoot, "package.json"),
        JSON.stringify({ name: "thalorna", version: "1.0.0" }),
    );
    const fixtureConfig = configFromData(
        {
            contentPackage: "thalorna",
            packageKind: "modules",
            compatibility: { minimum: "14", verified: "14.367" },
            stats: { lastModifiedBy: "populationtest01" },
            systems: { sohl: { compatibility: { verified: "0.9.0" } } },
            packs: [
                { name: "items", type: "Item", system: "sohl", default: true },
                { name: "journals", type: "JournalEntry", default: true },
            ],
        },
        fixtureConfigFile,
    );
    for (const record of lexicalFixture) {
        const { package: _package, ...frontmatter } = record;
        frontmatter.name = { full: record.shortcode };
        fs.writeFileSync(
            path.join(fixtureRoot, "assets/content", `${record.shortcode}.md`),
            `---\n${YAML.stringify(frontmatter)}---\n\nA record.\n`,
        );
    }
    const lexicalPublication = await prepareContentIndex({ config: fixtureConfig });
    const lexicalOutput = emitContentIndex({
        config: fixtureConfig,
        publication: lexicalPublication,
    });
    const emittedTerms = fs
        .readFileSync(lexicalOutput.terms.file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map(JSON.parse)
        .filter((row) => row.owner === owner && row.name === "Warden");
    assert.ok(emittedTerms.length > 0, "emitted lexical fixture contains matching terms");
    assert.ok(
        emittedTerms.some((row) => row.usage.includes(openBeing)),
        "emitted spoiler-free standing",
    );
    assert.ok(
        emittedTerms.every((row) => !row.usage.includes(secretBeing)),
        "emitted terms omit standing marked as a spoiler",
    );
    const session = await createContentSession({ config });
    const outputs = [];
    for (const relation of ["dictionary", "terms"]) {
        const file = path.join(config.paths.contentIndex, `thalorna-${relation}.jsonl`);
        const text = fs.readFileSync(file, "utf8");
        const rows = text.split("\n").filter(Boolean).map(JSON.parse);
        for (const being of source.filter((entry) => entry.type === "being")) {
            for (const [body, standing] of Object.entries(being.data?.affiliations ?? {})) {
                if (!flaggedSpoiler(standing)) continue;
                const owner = canonicalKey(
                    "thalorna",
                    "note",
                    "affiliation",
                    body.replace(/^affiliation-/, ""),
                );
                const subject = identity(being);
                for (const row of rows.filter((entry) => entry.owner === owner))
                    assert.ok(
                        !(row.usage ?? []).includes(subject),
                        "membership marked as a spoiler absent from lexical usage",
                    );
            }
        }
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
            if (isGmNote(authored)) {
                const companions = session.records.filter(
                    (entry) => entry.documents && identity(entry) === identity(record),
                );
                assert.equal(companions.length, 1, "one GM documentation record");
                const journal = documentOf(companions[0].foundry?.note?.uuid);
                assert.notEqual(
                    journal.pack.private,
                    true,
                    "ordinary GM documentation destination",
                );
                assert.equal(journal.document.ownership?.default, 0, "GM documentation ownership");
                const html = htmlOf(journal.document);
                assert.ok(html.trim(), "GM journal retains prose");
                let native;
                if (authored.sohl) {
                    native = documentOf(record.foundry?.sohl?.uuid);
                    const explicit = config.packs.find(
                        (pack) => pack.name === (authored.sohl?.pack ?? authored.data?.pack),
                    );
                    if (explicit?.type === native.pack.type)
                        assert.equal(
                            native.pack.name,
                            explicit.name,
                            "explicit GM native destination",
                        );
                    else
                        assert.notEqual(
                            native.pack.private,
                            true,
                            "ordinary GM native destination",
                        );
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
                        "actual seat in full-view journal",
                    );
                    assert.ok(
                        html.includes(String(pair.actual)),
                        "actual membership in full-view journal",
                    );
                }
                continue;
            }
            const result = published.find(
                (entry) => !entry.documents && identity(entry) === identity(authored),
            );
            const journal = documentOf(result.foundry.note.uuid);
            assert.notEqual(journal.pack.private, true);
            const pair = PRIVATE_RELATIONSHIPS.find((entry) => entry.place === authored.shortcode);
            const concealed = source.find((entry) => entry.shortcode === pair.polity);
            const relationship = [concealed.shortcode, concealed.name.full];
            verifyPublicRelationshipHtml(htmlOf(journal.document), relationship);
            const site = selectSiteFile(
                files(path.resolve("build/site")).filter((file) => file.endsWith("index.html")),
                result,
                result,
                addressOf(authored),
            );
            verifyPublicRelationshipHtml(fs.readFileSync(site, "utf8"), relationship);
            outputs.push({ file: site, sha256: hash(site) });
            const privateMatches = docs.filter(
                (entry) =>
                    entry.document._id === makeId("population-supplement", addressOf(authored)),
            );
            assert.equal(
                privateMatches.length,
                1,
                "one full-view population/relationship supplement",
            );
            const supplement = privateMatches[0];
            assert.equal(supplement.document.ownership.default, 0);
            const html = htmlOf(supplement.document);
            if (!supplement.pack.private) {
                assert.match(
                    html,
                    /^\s*<section class="[^"]*\bsecret\b[^"]*"[^>]*>[\s\S]*<\/section>\s*$/,
                    "ordinary supplement holds its facts in a spoiler section",
                );
                assert.doesNotMatch(
                    html,
                    /<section class="[^"]*\brevealed\b/,
                    "spoiler is not shown in the spoiler-free view",
                );
            }
            assert.ok(
                html.includes("Government") &&
                    html.includes(
                        source.find((entry) => entry.shortcode === pair.polity).name.full,
                    ),
                "actual full-view government",
            );
            assert.ok(html.includes(String(pair.actual)), "actual full-view population");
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
                "spoiler-marked references absent from the spoiler-free SQL",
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
    for (const record of source)
        assert.ok(foreign.index.has(addressOf(record)), "published foreign identity resolves");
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
        !findings.some(
            (finding) =>
                finding.message.includes("data.government") &&
                finding.message.includes("does not resolve"),
        ),
        "published GM foreign reference resolves",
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
