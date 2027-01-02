/* SPDX-License-Identifier: GPL-3.0-or-later */
import { expect, it } from "vitest";
import { migrateAttributeSource } from "../engine/attribute-migrate.mjs";

it("renames only parsed attribute keys and is idempotent", () => {
    const source =
        '---\nform: title\n---\n\n: Caption {type=table title="type=map"}\n\n| A |\n| - |\n| B |\n\n[X]{.glyph slug=x size=block title="size=inline"}\n\n{{ref "#a" form="full"}}\n\n::: {.verse form=ballad}\nOne\n:::\n\n```text\n[X]{.glyph size=inline}\n{{ref "#a" form="title"}}\n```\n';
    const result = migrateAttributeSource(source);
    expect(result.edits).toHaveLength(3);
    expect(result.markdown).toBe(
        source
            .replace("type=table", "kind=table")
            .replace("size=block", "display=block")
            .replace('form="full"', 'show="full"'),
    );
    expect(migrateAttributeSource(result.markdown).edits).toEqual([]);
});

it("leaves conflicting aliases and malformed expressions unchanged", () => {
    const source =
        '[X]{.glyph size=block display=inline}\n\n{{ref "#a" form="full" show="number"}}';
    const result = migrateAttributeSource(source);
    expect(result.markdown).toBe(source);
    expect(result.findings).toHaveLength(2);
});

it("rewrites name-span aliases without changing values or unrelated refs", () => {
    const source =
        '[Tom]{.name ref="being-tomr"} [Tom]{.name ref=tomr data-type=being} [Jane]{.name ref="#jane"} [Other]{ref=being-other}\n\n```md\n[Tom]{.name ref=being-tomr}\n```';
    const result = migrateAttributeSource(source);
    expect(result.edits).toHaveLength(3);
    expect(result.markdown).toBe(
        source
            .replace('ref="being-tomr"', 'addr="being-tomr"')
            .replace("ref=tomr", "addr=tomr")
            .replace('ref="#jane"', 'addr="#jane"'),
    );
    expect(migrateAttributeSource(result.markdown).edits).toEqual([]);
    const conflict = "[Tom]{.name ref=being-tomr addr=being-other}";
    expect(migrateAttributeSource(conflict)).toMatchObject({
        markdown: conflict,
        edits: [],
        findings: [{ rule: "migrate.attribute-conflict", severity: "warning" }],
    });
});
