/* SPDX-License-Identifier: GPL-3.0-or-later */
import { describe, expect, it } from "vitest";
import { normalizeAdventures } from "../content-config.mjs";
import { DEFAULT_ADVENTURE_TERMS } from "../engine/adventure-terms.mjs";
import { adventureReport } from "../engine/adventure-report.mjs";

describe("adventure configuration", () => {
    it("defaults to an inactive report and the shared vocabulary", () => {
        const config = normalizeAdventures(undefined);
        expect(config.enabled).toBe(false);
        expect(config.terms).toEqual(DEFAULT_ADVENTURE_TERMS);
        expect(adventureReport([], { adventures: config, contentPackage: "test" })).toEqual({
            adventures: [],
            campaigns: [],
            findings: [],
        });
    });
    it("validates vocabulary and time overrides", () => {
        expect(
            normalizeAdventures({ vocabularies: { capabilities: ["sailing"] }, sessionMinutes: 90 })
                .terms.capabilities,
        ).toEqual(["sailing"]);
        expect(() => normalizeAdventures({ sessionMinutes: 0 })).toThrow();
        expect(() => normalizeAdventures({ severity: "error" })).toThrow();
        expect(() => normalizeAdventures({ vocabularies: { partySizes: {} } })).toThrow();
    });
    it("warns about an unmatched adventure exception", () => {
        const report = adventureReport([], {
            contentPackage: "test",
            adventures: normalizeAdventures({ enabled: true }),
            exceptions: [{ rule: "adventure.v02", address: "missing", reason: "deliberate" }],
        });
        expect(report.findings).toEqual([
            expect.objectContaining({ severity: "warning", rule: "config.exception-unmatched" }),
        ]);
    });
});

describe("campaign membership", () => {
    it("resolves local parent addresses without counting a foreign namesake", () => {
        const note = (
            shortcode: string,
            subType: string,
            parents: string[] = [],
            plannedSessions = 1,
        ) => ({
            file: `${shortcode}.md`,
            raw: "",
            body: "",
            frontMatter: {
                type: "scenario",
                subType,
                shortcode,
                name: { full: shortcode },
                data: { parents, plannedSessions },
            },
        });
        const report = adventureReport(
            [
                note("campaign", "campaign"),
                note("one", "adventure", ["campaign"]),
                note("two", "adventure", ["test-note-scenario-campaign"], 5),
                note("foreign", "adventure", ["other-note-scenario-campaign"]),
                note("wrongtype", "adventure", ["test-note-place-campaign"]),
            ],
            { contentPackage: "test", adventures: normalizeAdventures({ enabled: true }) },
        );
        expect(report.campaigns[0].adventures).toEqual([
            { name: "one", plannedSessions: 1 },
            { name: "two", plannedSessions: null },
        ]);
        expect(report.campaigns[0].withoutLength).toEqual(["two"]);
    });
});
