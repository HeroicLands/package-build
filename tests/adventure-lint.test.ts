// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { lintAdventure } from "../engine/adventure-lint.mjs";
import { DEFAULT_ADVENTURE_TERMS } from "../engine/adventure-terms.mjs";

function note() {
    return {
        file: "adventure.md",
        frontMatter: {
            shortcode: "example",
            name: { full: "Example" },
            description: "Example",
            type: "scenario",
            subType: "adventure",
            data: {
                goal: "What happens?",
                shape: "gauntlet",
                sessions: 1,
                party: { assumes: { social: 2 } },
                scenes: [
                    {
                        id: "S1",
                        role: "opening",
                        kind: "confrontation",
                        session: 1,
                        minutes: 10,
                        leans: ["combat"],
                        leads: ["S2"],
                    },
                    {
                        id: "S2",
                        role: "middle",
                        kind: "negotiation",
                        session: 1,
                        minutes: 10,
                        leans: ["social", "lore"],
                        leads: ["S3"],
                    },
                    {
                        id: "S3",
                        role: "middle",
                        kind: "exploration",
                        session: 1,
                        minutes: 10,
                        leans: ["travel", "lore"],
                        leads: ["SC"],
                    },
                    {
                        id: "SC",
                        role: "climax",
                        kind: "dilemma",
                        session: 1,
                        minutes: 10,
                        leans: ["social"],
                        leads: [],
                    },
                ],
                clock: [
                    { event: "a", sign: "a" },
                    { event: "b", sign: "b" },
                    { event: "c", sign: "c" },
                ],
                revelations: [
                    {
                        id: "R1",
                        kind: "must",
                        clues: [
                            { id: "C1", at: "S1", kind: "object" },
                            { id: "C2", at: "S2", kind: "witness" },
                            { id: "C3", at: "S3", kind: "behavior" },
                        ],
                    },
                ],
            },
        },
        body: "",
    };
}

describe("adventure lint", () => {
    it("accepts a complete note and computes the budget", () => {
        expect(lintAdventure(note())).toEqual({
            findings: [],
            budget: [{ session: 1, likely: 70, worst: 70 }],
            gaps: { total: 0, kinds: { missing: 0, conflict: 0 }, sections: [], entries: [] },
        });
    });
    it("checks assumed capabilities and positive counts under V05", () => {
        const n = note();
        n.frontMatter.data.party.assumes = { social: 0, magic: 1 } as never;
        expect(lintAdventure(n).findings.map((f) => [f.rule, f.severity])).toEqual([
            ["adventure.v05", "warning"],
            ["adventure.v05", "warning"],
        ]);
    });
    it("falls back to one session and separates likely and worst warnings", () => {
        const n = note();
        n.frontMatter.data.sessions = 9;
        Object.assign(n.frontMatter.data.scenes[0], { combatants: 30 });
        let result = lintAdventure(n);
        expect(result.budget).toEqual([{ session: 1, likely: 70, worst: 360 }]);
        expect(result.findings.map((f) => f.rule)).toContain("adventure.v15");
        n.frontMatter.data.scenes[0].minutes = 250;
        result = lintAdventure(n);
        expect(result.findings.map((f) => f.rule)).toContain("adventure.v13");
        expect(result.findings.map((f) => f.rule)).not.toContain("adventure.v15");
    });
    it("follows leads transitively and reports unreachable scenes", () => {
        const n = note();
        n.frontMatter.data.scenes[1].leads = ["SC"];
        expect(lintAdventure(n).findings.filter((f) => f.rule === "adventure.v08")).toHaveLength(1);
    });
    it("checks body headings and clues only when requested", () => {
        const n = note();
        expect(lintAdventure(n).findings.some((f) => f.rule === "adventure.v17")).toBe(false);
        expect(
            lintAdventure(n, { checkBody: true }).findings.some((f) => f.rule === "adventure.v17"),
        ).toBe(true);
    });
    it("checks each rule using warning severity", () => {
        const cases: [string, (n: ReturnType<typeof note>) => void][] = [
            [
                "01",
                (n) => {
                    n.frontMatter.shortcode = "";
                },
            ],
            [
                "02",
                (n) => {
                    n.frontMatter.data.goal = "No question";
                },
            ],
            [
                "04",
                (n) => {
                    n.frontMatter.data.scenes[0].role = "middle";
                },
            ],
            [
                "05",
                (n) => {
                    n.frontMatter.data.scenes[0].kind = "unknown";
                },
            ],
            [
                "06",
                (n) => {
                    n.frontMatter.data.scenes[1].leans = ["social"];
                },
            ],
            [
                "07",
                (n) => {
                    n.frontMatter.data.scenes[0].leads = ["absent"];
                },
            ],
            [
                "08",
                (n) => {
                    n.frontMatter.data.scenes[1].leads = ["SC"];
                },
            ],
            [
                "09",
                (n) => {
                    n.frontMatter.data.clock[0].sign = "";
                },
            ],
            [
                "10",
                (n) => {
                    n.frontMatter.data.revelations[0].clues[0].kind = "unknown";
                },
            ],
            [
                "11",
                (n) => {
                    n.frontMatter.data.revelations[0].kind = "twist";
                },
            ],
            [
                "12",
                (n) => {
                    n.frontMatter.data.scenes[0].minutes = NaN;
                },
            ],
            [
                "13",
                (n) => {
                    n.frontMatter.data.scenes[0].minutes = 250;
                },
            ],
            [
                "14",
                (n) => {
                    Object.assign(n.frontMatter.data.scenes[0], { fought: true, combatants: 2 });
                },
            ],
            [
                "15",
                (n) => {
                    Object.assign(n.frontMatter.data.scenes[0], { combatants: 30 });
                },
            ],
            [
                "16",
                (n) => {
                    n.frontMatter.data.scenes[2].kind = "negotiation";
                },
            ],
        ];
        for (const [rule, mutate] of cases) {
            const n = note();
            mutate(n);
            expect(lintAdventure(n).findings).toContainEqual(
                expect.objectContaining({ rule: `adventure.v${rule}`, severity: "warning" }),
            );
        }
    });
    it("accepts matching body headings and clue lines", () => {
        const n = note();
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "### S2 · Two",
            "**Clues.** C2",
            "### S3 · Three",
            "**Clues.** C3",
            "### SC · End",
            "### R1 · Revelation",
            "- **C1** (S1)",
            "- **C2** (S2)",
            "- **C3** (S3)",
        ].join("\n");
        expect(lintAdventure(n, { checkBody: true }).findings).toEqual([]);
        n.body += "\n### P1 · Extra\n**Clues.** C1";
        expect(
            lintAdventure(n, { checkBody: true }).findings.filter(
                (f) => f.rule === "adventure.v17",
            ),
        ).toHaveLength(2);
    });
    it("accepts configured terms and malformed structures without throwing", () => {
        const n = note();
        n.frontMatter.data.shape = "other";
        expect(
            lintAdventure(n, {
                terms: { ...DEFAULT_ADVENTURE_TERMS, shapes: ["other"] },
            }).findings.some((f) => f.rule === "adventure.v02"),
        ).toBe(false);
        n.frontMatter.data.scenes = [null] as never;
        expect(() => lintAdventure(n, { checkBody: true })).not.toThrow();
    });
    it("covers each frontmatter condition", () => {
        const cases: [string, string, (n: any) => void][] = [
            [
                "01",
                "unknown top-level",
                (n) => {
                    n.frontMatter.unknown = true;
                },
            ],
            ...["shortcode", "description", "data"].map(
                (key) =>
                    [
                        "01",
                        `missing '${key}'`,
                        (n: any) => {
                            delete n.frontMatter[key];
                        },
                    ] as [string, string, (n: any) => void],
            ),
            [
                "01",
                "name.full",
                (n) => {
                    n.frontMatter.name = {};
                },
            ],
            [
                "01",
                "type must",
                (n) => {
                    n.frontMatter.type = "being";
                },
            ],
            [
                "01",
                "type must",
                (n) => {
                    n.frontMatter.subType = "campaign";
                },
            ],
            [
                "02",
                "goal",
                (n) => {
                    n.frontMatter.data.goal = "statement";
                },
            ],
            [
                "02",
                "shape",
                (n) => {
                    n.frontMatter.data.shape = "unknown";
                },
            ],
            [
                "02",
                "sessions",
                (n) => {
                    n.frontMatter.data.sessions = 0;
                },
            ],
            [
                "04",
                "not unique",
                (n) => {
                    n.frontMatter.data.scenes[1].id = "S1";
                },
            ],
            [
                "04",
                "exactly one",
                (n) => {
                    n.frontMatter.data.scenes[0].role = "middle";
                },
            ],
            [
                "04",
                "middle scenes",
                (n) => {
                    n.frontMatter.data.scenes[1].role = "climax";
                },
            ],
            [
                "04",
                "role",
                (n) => {
                    n.frontMatter.data.scenes[0].role = "other";
                },
            ],
            [
                "04",
                "session is outside",
                (n) => {
                    n.frontMatter.data.scenes[0].session = 2;
                },
            ],
            [
                "05",
                "not a scene kind",
                (n) => {
                    n.frontMatter.data.scenes[0].kind = "other";
                },
            ],
            [
                "05",
                "not a capability",
                (n) => {
                    n.frontMatter.data.scenes[0].leans = ["other"];
                },
            ],
            [
                "05",
                "must be a map",
                (n) => {
                    n.frontMatter.data.party.assumes = ["social"];
                },
            ],
            [
                "06",
                "two capabilities",
                (n) => {
                    n.frontMatter.data.scenes[1].leans = ["social", "social"];
                },
            ],
            [
                "07",
                "does not resolve",
                (n) => {
                    n.frontMatter.data.scenes[0].leads = ["missing"];
                },
            ],
            [
                "07",
                "needs at least 2",
                (n) => {
                    n.frontMatter.data.shape = "hub";
                },
            ],
            [
                "07",
                "needs at least 1",
                (n) => {
                    n.frontMatter.data.scenes[0].leads = [];
                },
            ],
            [
                "08",
                "cannot be reached",
                (n) => {
                    n.frontMatter.data.scenes[1].leads = ["SC"];
                },
            ],
            [
                "09",
                "three to six",
                (n) => {
                    n.frontMatter.data.clock = [];
                },
            ],
            [
                "09",
                "event and a sign",
                (n) => {
                    n.frontMatter.data.clock[0].event = "";
                },
            ],
            [
                "10",
                "three in three",
                (n) => {
                    n.frontMatter.data.revelations[0].clues.pop();
                },
            ],
            [
                "10",
                "three in three",
                (n) => {
                    n.frontMatter.data.revelations[0].clues[1].at = "S1";
                },
            ],
            [
                "10",
                "used twice",
                (n) => {
                    n.frontMatter.data.revelations[0].clues[1].id = "C1";
                },
            ],
            [
                "10",
                "does not resolve",
                (n) => {
                    n.frontMatter.data.revelations[0].clues[0].at = "missing";
                },
            ],
            [
                "10",
                "not a clue kind",
                (n) => {
                    n.frontMatter.data.revelations[0].clues[0].kind = "other";
                },
            ],
            [
                "11",
                "kind must",
                (n) => {
                    n.frontMatter.data.revelations[0].kind = "other";
                },
            ],
            [
                "11",
                "no revelation",
                (n) => {
                    n.frontMatter.data.revelations[0].kind = "twist";
                },
            ],
            [
                "12",
                "does not resolve",
                (n) => {
                    n.frontMatter.data.puzzles = [
                        { id: "PZ1", at: "missing", session: 1, minutes: 10 },
                    ];
                },
            ],
            [
                "12",
                "minutes missing",
                (n) => {
                    n.frontMatter.data.scenes[0].minutes = null;
                },
            ],
            [
                "12",
                "minutes missing",
                (n) => {
                    n.frontMatter.data.puzzles = [{ id: "PZ1", at: "S1", session: 1 }];
                },
            ],
            [
                "14",
                "ten per combatant",
                (n) => {
                    n.frontMatter.data.scenes[0].fought = true;
                },
            ],
            [
                "14",
                "at least 20",
                (n) => {
                    Object.assign(n.frontMatter.data.scenes[0], { fought: true, combatants: 2 });
                },
            ],
            [
                "16",
                "share a kind",
                (n) => {
                    n.frontMatter.data.scenes[2].kind = "negotiation";
                },
            ],
            [
                "16",
                "capabilities are drawn",
                (n) => {
                    n.frontMatter.data.scenes.forEach((s: any) => {
                        s.leans = ["social", "lore"];
                    });
                },
            ],
        ];
        for (const [rule, message, mutate] of cases) {
            const n = note();
            mutate(n);
            const matching = lintAdventure(n).findings.filter(
                (f) => f.rule === `adventure.v${rule}` && f.message.includes(message),
            );
            expect(matching.length, `${rule}: ${message}`).toBeGreaterThan(0);
            expect(matching.every((f) => f.severity === "warning")).toBe(true);
        }
    });
    it("never reports V03 for party sizes or counts", () => {
        const n = note();
        Object.assign(n.frontMatter.data.party, { size: "unknown", min: 10, ideal: -1, max: 0 });
        expect(lintAdventure(n).findings.map((f) => f.rule)).not.toContain("adventure.v03");
    });
    it("applies the time warnings independently to each session", () => {
        const n = note();
        n.frontMatter.data.sessions = 2;
        const scenes = n.frontMatter.data.scenes;
        scenes[2].session = 2;
        scenes[3].session = 2;
        Object.assign(scenes[0], { minutes: 250, combatants: 40 });
        Object.assign(scenes[2], { combatants: 30 });
        const result = lintAdventure(n);
        expect(result.budget).toEqual([
            { session: 1, likely: 290, worst: 440 },
            { session: 2, likely: 50, worst: 340 },
        ]);
        const time = result.findings.filter((f) =>
            ["adventure.v13", "adventure.v15"].includes(f.rule),
        );
        expect(time.map((f) => [f.rule, f.message.match(/session \d/)?.[0]])).toEqual([
            ["adventure.v13", "session 1"],
            ["adventure.v15", "session 2"],
        ]);
    });
    it("handles malformed nested structures as advisory findings", () => {
        const n: any = note();
        Object.assign(n.frontMatter.data, {
            party: { assumes: [] },
            scenes: [null, 2, {}],
            puzzles: [null],
            areas: [null],
            clock: [null, 1, {}],
            revelations: [{ clues: [null, 1, {}] }],
        });
        const result = lintAdventure(n, { checkBody: true });
        expect(result.findings.length).toBeGreaterThan(0);
        expect(result.findings.every((f) => f.severity === "warning")).toBe(true);
        expect(lintAdventure({ file: "broken.md", frontMatter: null }).findings).toEqual([
            expect.objectContaining({ rule: "adventure.v01", severity: "warning" }),
        ]);
    });
    it("checks missing and extra headings, revelation lists, and misplaced clues", () => {
        const n = note();
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "### S2 · Two",
            "**Clues.** C2 C1",
            "### S3 · Three",
            "### P1 · Extra",
            "### R1 · Revelation",
            "- **C1** (S1)",
            "- **C2** (S2)",
        ].join("\n");
        const findings = lintAdventure(n, { checkBody: true }).findings.filter(
            (f) => f.rule === "adventure.v17",
        );
        for (const text of [
            "SC is in front matter",
            "P1 has a body heading",
            "clues in the body",
            "C3 is not listed",
            "C1 is listed under",
        ]) {
            expect(
                findings.some((f) => f.message.includes(text)),
                text,
            ).toBe(true);
        }
    });
    it("omits unknown locations and retains located source positions", () => {
        const n = note();
        n.frontMatter.data.goal = "statement";
        const absent = lintAdventure(n).findings.find((f) => f.rule === "adventure.v02");
        expect(absent).not.toHaveProperty("line");
        const located = lintAdventure({
            ...n,
            raw: "---\ndata:\n  goal: statement\n---\n",
        }).findings.find((f) => f.rule === "adventure.v02");
        expect(located).toEqual(expect.objectContaining({ line: 3 }));
    });
    it("handles malformed diagnostic values and large lead lists", () => {
        const n: any = note();
        const bad = { toString: "bad", valueOf: "bad" };
        n.frontMatter.data.shape = bad;
        n.frontMatter.data.scenes[0].id = bad;
        n.frontMatter.data.scenes[0].leads = Array(150000).fill("S2");
        expect(() => lintAdventure(n, { checkBody: true })).not.toThrow();
    });
    it("recognizes authored custom IDs and ignores ordinary headings", () => {
        const n: any = note();
        n.frontMatter.data.areas = [{ id: "North" }];
        n.frontMatter.data.revelations[0].clues[0].at = "North";
        n.body = [
            "### S1 · One",
            "### S2 · Two",
            "**Clues.** C2",
            "### S3 · Three",
            "**Clues.** C3",
            "### SC · End",
            "### North · Area",
            "**Clues.** C1",
            "### Ordinary title · Prose",
            "### R1 · Revelation",
            "- **C1** (North)",
            "- **C2** (S2)",
            "- **C3** (S3)",
        ].join("\n");
        expect(
            lintAdventure(n, { checkBody: true }).findings.filter(
                (f) => f.rule === "adventure.v17",
            ),
        ).toEqual([]);
        n.body = n.body.replace("(North)", "(S1)");
        const finding = lintAdventure(n, { checkBody: true }).findings.find((f) =>
            f.message.includes("clues in the body"),
        );
        expect(finding.message).toContain("North");
        expect(finding.message).toContain("S1");
    });
});
