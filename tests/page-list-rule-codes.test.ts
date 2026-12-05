/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { findPageListBlocks, preparePageLists } from "../engine/page-lists.mjs";
import { PAGE_LIST_RULES } from "../engine/rules-page-lists.mjs";

describe("page list diagnostic rules", () => {
    it("keeps independent header and page-list problems in their original order", () => {
        const markdown = "```pagelist {sort=wrong extra=value descriptions=maybe}\nbody\n```";
        const [block] = findPageListBlocks(markdown);
        expect(block.findings.map((item: { rule: string }) => item.rule)).toEqual([
            "page-list.attribute-unknown",
            "page-list.tag-required",
            "page-list.sort-invalid",
            "page-list.descriptions-boolean",
            "page-list.body-forbidden",
        ]);
        const [prepared] = preparePageLists([], [{ source: "note.md", markdown }]).get("note.md")!;
        expect(prepared.findings).toEqual(block.findings);
        expect(prepared.reason).toBe(block.problems.join("; "));
        expect(prepared.rule).toBeUndefined();
        expect(
            block.findings.every((item: { rule: string }) =>
                PAGE_LIST_RULES.some((rule) => rule.code === item.rule),
            ),
        ).toBe(true);
    });

    it("preserves shared attribute parser rules without inferring from messages", () => {
        const [block] = findPageListBlocks("```pagelist {tag=x tag=y}\n```");
        expect(block.findings.map((item: { rule: string }) => item.rule)).toContain(
            "content.attribute-key-duplicate",
        );
    });

    it("identifies a single preparation failure and an empty result independently", () => {
        const invalid = preparePageLists(
            [],
            [{ source: "bad.md", markdown: "```pagelist {tag=x sort=wrong}\n```" }],
        ).get("bad.md")![0];
        expect(invalid.rule).toBe("page-list.sort-invalid");
        const empty = preparePageLists(
            [],
            [{ source: "empty.md", markdown: "```pagelist {tag=x}\n```" }],
        ).get("empty.md")![0];
        expect(empty.emptyRule).toBe("page-list.empty");
    });

    it.each([
        ["```pagelist tag=x\n```", "content.fence-attributes-braces"],
        ["```pagelist {#bad tag=x}\n```", "content.fence-id-forbidden"],
        ["```pagelist {.bad tag=x}\n```", "content.fence-class-forbidden"],
        ["```pagelist {tag=x type=unknown}\n```", "page-list.type-invalid"],
        ["```pagelist {tag=x allow-empty=maybe}\n```", "page-list.allow-empty-boolean"],
        ["```pagelist {tag=x}\n", "page-list.fence-unclosed"],
    ])("identifies %s as %s", (markdown, rule) => {
        const [block] = findPageListBlocks(markdown);
        expect(block.findings.map((item: { rule: string }) => item.rule)).toContain(rule);
    });
});
