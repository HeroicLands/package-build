/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { formatDiagnostic, positionOfFrontmatterPath } from "./diagnostics.mjs";
import { JOURNAL_TYPES, makeId } from "./ids.mjs";
import { ownDocumentSystem, parseAddress, renderAddress } from "./address.mjs";
import { encodeAddresses } from "./address-values.mjs";
import { authoredFrontmatter, isNoteRecord, noteFile } from "./index-records.mjs";
import { isGmNote } from "./note-vocabulary.mjs";
import { journalHasContent } from "./note-state.mjs";
import { hasDocEntry } from "./item-docs.mjs";
import { configSourcePath } from "./pack-config.mjs";
import { populationActual, populationApparent, populationDiffers } from "./population-values.mjs";
import { isSpoilerReference, referenceValue } from "./spoiler-references.mjs";
import { mergeSitePopulations } from "./site-tables.mjs";
import { resolveReference } from "./wikilinks.mjs";

/** Whether this note's prose is compiled into a JournalEntry. */
export function selectsJournal(fm, config) {
    return JOURNAL_TYPES.has(String(fm.type)) || hasDocEntry(fm.type, config);
}

/**
 * Resolve a reference, using its journal when its native document is absent.
 * @param {object} index - Complete link index.
 * @param {string} address - Canonical target address.
 * @returns {object|undefined} Resolved reference.
 */
export function resolvePopulationReference(index, address) {
    let target = resolveReference(index, address);
    if (!target) {
        const tuple = parseAddress(address, {
            config: index.config,
            package: index.contentPackage,
            system: "note",
            types: index.types,
            packages: index.packages,
            noIndexPackages: index.noIndexPackages,
        });
        if (!tuple.reason && tuple.system === "note") {
            const system = ownDocumentSystem(tuple.type);
            if (system && system !== "note")
                target = resolveReference(index, renderAddress({ ...tuple, system }));
        }
    }
    if (!target || target.uuid || target.address?.system === "note") return target;
    const journal = resolveReference(index, renderAddress({ ...target.address, system: "note" }));
    return journal?.uuid ? journal : target;
}

/**
 * Population facts whose public estimate differs from their actual value.
 * @param {object} fm - Complete source frontmatter.
 * @returns {Array<{label:string, actual:number|null, apparent:number|null}>}
 */
export function privatePopulationFacts(fm) {
    const facts = [];
    const add = (value, label) => {
        if (populationDiffers(value))
            facts.push({
                label,
                actual: populationActual(value),
                apparent: populationApparent(value),
            });
    };
    add(fm?.data?.population, fm?.type === "affiliation" ? "Membership" : "Population");
    add(fm?.data?.territorial_population, "Territorial population");
    for (const [field, name] of [
        ["settlements", "settlement"],
        ["sites", "site"],
    ]) {
        for (const row of fm?.data?.[field] ?? []) {
            const location =
                row.location ? ` (${encodeAddresses(referenceValue(row.location))})` : "";
            add(row.population, `${row[name]}${location}`);
        }
    }
    return facts;
}

/**
 * Relationship facts excluded from public fields.
 * @param {object} fm - Complete source frontmatter.
 * @returns {Array<{label:string, address:string, path?: Array<string|number>, mastery?: number|string, supplement?: boolean}>} Actual private references.
 */
export function privateRelationshipFacts(fm) {
    const facts = ["government", "seat"]
        .filter((key) => isSpoilerReference(fm?.data?.[key]))
        .map((key) => ({
            label: key === "government" ? "Government" : "Seat",
            address: encodeAddresses(referenceValue(fm.data[key])),
        }));
    for (const [index, home] of (Array.isArray(fm?.data?.homes) ? fm.data.homes : []).entries())
        if (isSpoilerReference(home))
            facts.push({
                label: "Home",
                supplement: true,
                address: encodeAddresses(home.ref),
                path: ["data", "homes", index, "ref"],
            });
    for (const [index, row] of (Array.isArray(fm?.data?.settlements) ?
        fm.data.settlements
    :   []
    ).entries())
        if (isSpoilerReference(row?.location))
            facts.push({
                label: `Location of ${row.settlement}`,
                supplement: true,
                address: encodeAddresses(row.location.ref),
                path: ["data", "settlements", index, "location", "ref"],
            });
    const neutral = Array.isArray(fm?.data?.items) ? fm.data.items : [];
    const addItem = (model, path, base, override, blockName) => {
        const mastery =
            Object.hasOwn(override?.system ?? {}, "masteryLevelBase") ?
                override.system.masteryLevelBase
            :   base?.[blockName]?.system?.masteryLevelBase;
        facts.push({
            label: "Item",
            supplement: true,
            address: encodeAddresses(model.ref),
            ...(mastery === undefined ? {} : { mastery }),
            path,
        });
    };
    for (const blockName of ["sohl", "hm3"]) {
        const block = fm?.[blockName];
        for (const [fieldPath, values] of [
            [[blockName, "commonSkills"], block?.commonSkills],
            [[blockName, "system", "commonSkills"], block?.system?.commonSkills],
        ]) {
            if (!Array.isArray(values)) continue;
            for (const [index, value] of values.entries())
                if (isSpoilerReference(value))
                    facts.push({
                        label: "Skill",
                        supplement: true,
                        address: encodeAddresses(value.ref),
                        path: [...fieldPath, index, "ref"],
                    });
        }
        if (!Array.isArray(block?.items)) continue;
        for (const [index, entry] of block.items.entries()) {
            if (Array.isArray(entry?.system?.commonSkills))
                for (const [skillIndex, skill] of entry.system.commonSkills.entries())
                    if (isSpoilerReference(skill))
                        facts.push({
                            label: "Skill",
                            supplement: true,
                            address: encodeAddresses(skill.ref),
                            path: [
                                blockName,
                                "items",
                                index,
                                "system",
                                "commonSkills",
                                skillIndex,
                                "ref",
                            ],
                        });
            const neutralIndex =
                typeof entry?.key === "string" ?
                    neutral.findIndex((item) => item?.key === entry.key)
                :   -1;
            const base = neutralIndex < 0 ? undefined : neutral[neutralIndex];
            const secretOverride = isSpoilerReference(entry?.model);
            if (!secretOverride) continue;
            addItem(
                entry.model,
                [blockName, "items", index, "model", "ref"],
                base,
                entry,
                blockName,
            );
        }
    }
    return facts;
}

/**
 * Select the private journal destination and complete supplement subjects.
 * This preflight is shared by the compiler and the private journal writer.
 * @param {object[]} records - Complete captured index records.
 * @param {object} options
 * @param {object} options.router - This compile's pack router.
 * @param {object} options.config - This compile's configuration.
 * @param {Map<string, object>} [options.parsed] - Captured authored bodies.
 * @param {string} [options.contentBase] - The source root.
 * @param {Map<string, object[]>} [options.privateTables] - Private prepared sections establishing inline delivery.
 * @param {object} [options.foreign] - Dependency records for site populations.
 * @param {(address: string) => object|undefined} [options.resolve] - Resolve relationship targets.
 * @param {(finding: object) => void} [options.warn] - Report missing targets.
 * @returns {{pack:string|undefined, subjects:object[]}}
 */
export function populationJournalPlan(
    records,
    { router, config, parsed, contentBase, privateTables, foreign, resolve, warn },
) {
    const subjects = [];
    const compiledPack = (name) =>
        Boolean(name) && !config.packs?.find((pack) => pack.name === name)?.prebuilt;
    for (const record of mergeSitePopulations(records, foreign)) {
        if (!isNoteRecord(record)) continue;
        const fm = authoredFrontmatter(record);
        const facts = privatePopulationFacts(fm);
        const relationships = privateRelationshipFacts(fm);
        if (!facts.length && !relationships.length) continue;
        for (const relation of relationships) {
            if (resolve && !resolve(relation.address)) {
                const file = contentBase && record.file ? noteFile(contentBase, record) : undefined;
                const finding = {
                    file: file ?? "package-build.config.yaml",
                    ...positionOfFrontmatterPath(
                        parsed?.get(file)?.raw ?? "",
                        relation.path ?? ["data", relation.label.toLowerCase()],
                        { key: true },
                    ),
                    severity: "warning",
                    rule: "population.spoiler-relation-unresolved",
                    message: `${relation.label} references a missing target: ${relation.address}.`,
                };
                warn?.(finding);
            }
        }
        const ownPack = router.resolveOrNull(fm, "JournalEntry");
        const body =
            contentBase && record.file ?
                parsed?.get(noteFile(contentBase, record))?.body
            :   undefined;
        // An emitted private page already carries the note's actual fields.
        // Prepared section metadata establishes whether inline rows reach that page.
        const inlineSections = ["settlements", "sites"].filter((field) =>
            (fm.data?.[field] ?? []).some((row) => populationDiffers(row.population)),
        );
        const declared = contentBase && privateTables?.get(noteFile(contentBase, record))?.declared;
        const generatedInline = inlineSections.every((slug) =>
            declared?.some((section) => section.slug === slug),
        );
        if (
            selectsJournal(fm, config) &&
            compiledPack(ownPack) &&
            (router.privateOf(ownPack) || isGmNote(fm)) &&
            journalHasContent(body ?? "") &&
            generatedInline &&
            !relationships.some((relationship) => relationship.supplement)
        )
            continue;
        const address =
            record.address?.canonical ?
                encodeAddresses(record.address.canonical)
            :   renderAddress({
                    package: record.package ?? config.contentPackage,
                    system: "note",
                    type: fm.type,
                    shortcode: fm.shortcode,
                });
        subjects.push({
            address,
            name: fm.name?.full ?? fm.shortcode,
            facts,
            relationships,
            id: makeId("population-supplement", address),
        });
    }
    if (!subjects.length) return { pack: undefined, subjects };
    const eligible = router
        .packsOfType("JournalEntry")
        .filter((name) => compiledPack(name) && !router.systemOf(name));
    const privateCandidates = eligible.filter((name) => router.privateOf(name));
    const candidates = privateCandidates.length ? privateCandidates : eligible;
    const preferred = router.defaultOf("JournalEntry");
    const pack =
        candidates.includes(preferred) ? preferred
        : candidates.length === 1 ? candidates[0]
        : undefined;
    if (!pack) {
        const file = configSourcePath(config) ?? "package-build.config.yaml";
        const message = `Spoiler relationships and population facts require one JournalEntry destination; configure a unique system-neutral ${privateCandidates.length ? "private " : ""}pack or an eligible default.`;
        const finding = {
            file,
            severity: "error",
            rule: "population.spoiler-journal-destination",
            message,
        };
        throw Object.assign(new Error(formatDiagnostic(finding)), {
            located: true,
            findings: [finding],
        });
    }
    return {
        pack,
        secretSections: !router.privateOf(pack),
        subjects: subjects.sort((a, b) => a.address.localeCompare(b.address, "en")),
    };
}

/**
 * Private population and relationship facts, without a copy of the subject's prose.
 * @param {object} subject - From populationJournalPlan.
 * @param {(address:string)=>object|undefined} [resolve] - Compiled references.
 * @returns {string} Markdown for the private journal only.
 */
export function populationJournalMarkdown(subject, resolve) {
    const escape = (value) =>
        String(value)
            .replace(/[\\|\[\]{}*_<>]/g, "\\$&")
            .replace(/[\r\n]+/g, " ");
    const target = resolve?.(subject.address);
    const name = escape(subject.name);
    const heading = target?.uuid ? `@UUID[${target.uuid}]{${name}}` : name;
    const number = (value) => (value === null ? "Unknown" : value.toLocaleString("en-US"));
    const sections = [heading];
    if (subject.facts.length)
        sections.push(
            `| Population | Actual | Apparent |\n| --- | ---: | ---: |\n` +
                subject.facts
                    .map(
                        (fact) =>
                            `| ${escape(fact.label)} | ${number(fact.actual)} | ${number(fact.apparent)} |`,
                    )
                    .join("\n"),
        );
    if (subject.relationships?.length)
        sections.push(
            "| Relationship | Actual |\n| --- | --- |\n" +
                subject.relationships
                    .map((fact) => {
                        const destination = resolve?.(fact.address);
                        const label = escape(
                            destination?.name?.full ?? destination?.name ?? fact.address,
                        );
                        const value =
                            destination?.uuid ? `@UUID[${destination.uuid}]{${label}}` : label;
                        const mastery =
                            fact.mastery === undefined ? "" : ` (mastery ${escape(fact.mastery)})`;
                        return `| ${escape(fact.label)} | ${value}${mastery} |`;
                    })
                    .join("\n"),
        );
    return sections.join("\n\n");
}
