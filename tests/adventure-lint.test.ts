// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { lintAdventure } from "../engine/adventure-lint.mjs";
import { DEFAULT_ADVENTURE_TERMS } from "../engine/adventure-terms.mjs";
import { adventureReportText } from "../engine/adventure-report.mjs";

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
                shape: "gauntlet",
                plannedSessions: 1,
                party: { assumes: { social: 2 } } as Record<string, unknown>,
                scenes: [
                    {
                        id: "SX",
                        title: "Example",
                        role: "adventure",
                        objectives: [
                            { name: "What happens?", visibility: ["player"] },
                            { id: "R1", name: "Learn who cut the count" },
                        ],
                        clock: [
                            { event: "a", sign: "a" },
                            { event: "b", sign: "b" },
                            { event: "c", sign: "c" },
                        ],
                    },
                    {
                        id: "S1",
                        role: "opening",
                        kind: "confrontation",
                        session: 1,
                        minutes: 10,
                        leans: ["combat"],
                        leads: ["S2"],
                        rewards: [{ id: "C1", ref: "#R1", text: "A fresh hand" }],
                    },
                    {
                        id: "S2",
                        role: "middle",
                        kind: "negotiation",
                        session: 1,
                        minutes: 10,
                        leans: ["social", "lore"],
                        leads: ["S3"],
                        rewards: [{ id: "C2", ref: "#R1", text: "A larger tally" }],
                    },
                    {
                        id: "S3",
                        role: "middle",
                        kind: "exploration",
                        session: 1,
                        minutes: 10,
                        leans: ["travel", "lore"],
                        leads: ["SC"],
                        rewards: [{ id: "C3", ref: "#R1", text: "A scorched tally" }],
                    },
                    {
                        id: "SC",
                        role: "climax",
                        kind: "dilemma",
                        session: 1,
                        minutes: 10,
                        leans: ["social"],
                        leads: [],
                        prerequisites: [
                            { ref: "#R1", text: "The count was cut at the upper hall" },
                        ],
                    },
                ] as any[],
            } as Record<string, any>,
        } as Record<string, any>,
        body: "",
    };
}

/** A scene of the note, by id. */
function sc(n: any, id: string) {
    return n.frontMatter.data.scenes.find((scene: any) => scene.id === id);
}

/** The findings of one rule whose message holds a phrase. */
function about(n: any, rule: string, phrase = "", options = {}) {
    return lintAdventure(n, options).findings.filter(
        (f: any) => f.rule === `adventure.v${rule}` && f.message.includes(phrase),
    );
}

describe("adventure lint", () => {
    it("accepts a complete note and computes the budget", () => {
        expect(lintAdventure(note())).toEqual({
            findings: [],
            budget: [{ session: 1, likely: 70, worst: 70 }],
            entries: {
                cast: 0,
                locations: 0,
                cultures: 0,
                subjects: 0,
                objectives: 2,
                prerequisites: 1,
                rewards: 3,
                obstacles: 0,
                encounters: 0,
            },
            needs: [{ scene: "SC", ref: "#R1", sources: ["S1", "S2", "S3", "SX"] }],
            filled: ["shape", "plannedSessions", "party.assumes", "scenes", "objectives", "clock"],
            fromCast: [],
            objectives: [{ scene: "SX", objectives: "What happens?; Learn who cut the count" }],
        });
    });
    it("starts every session's budget at the configured planning constant", () => {
        const result = lintAdventure(note(), {
            terms: { ...DEFAULT_ADVENTURE_TERMS, overheadMinutes: 0 },
        });
        expect(result.budget).toEqual([{ session: 1, likely: 40, worst: 40 }]);
    });
    it("checks assumed capabilities and positive counts under V05", () => {
        const n = note();
        n.frontMatter.data.party.assumes = { social: 0, magic: 1 };
        expect(lintAdventure(n).findings.map((f: any) => [f.rule, f.severity])).toEqual([
            ["adventure.v05", "warning"],
            ["adventure.v05", "warning"],
        ]);
    });
    it("falls back to one session and separates likely and worst warnings", () => {
        const n = note();
        n.frontMatter.data.plannedSessions = 9;
        Object.assign(sc(n, "S1"), { combatants: 30 });
        let result = lintAdventure(n);
        expect(result.budget).toEqual([{ session: 1, likely: 70, worst: 360 }]);
        expect(result.findings.map((f: any) => f.rule)).toContain("adventure.v15");
        sc(n, "S1").minutes = 250;
        result = lintAdventure(n);
        expect(result.findings.map((f: any) => f.rule)).toContain("adventure.v13");
        expect(result.findings.map((f: any) => f.rule)).not.toContain("adventure.v15");
    });
    it("keeps V15 quiet when the body's If it runs long field says what gives way", () => {
        const n = note();
        Object.assign(sc(n, "S1"), { combatants: 30 });
        expect(about(n, "15", "If it runs long")).toHaveLength(1);
        n.body = "## Time budget\n\n**If it runs long.**\n";
        expect(about(n, "15")).toHaveLength(1);
        n.body = "## Time budget\n\n**If it runs long.** Cut the camp scene first.\n";
        expect(about(n, "15")).toEqual([]);
        expect(lintAdventure(n).budget).toEqual([{ session: 1, likely: 70, worst: 360 }]);
    });
    it("matches the If it runs long label in any letter case", () => {
        const n = note();
        Object.assign(sc(n, "S1"), { combatants: 30 });
        n.body = "## Time budget\n\n**if it Runs Long.** Cut the camp scene first.\n";
        expect(about(n, "15")).toEqual([]);
    });
    it("reads no kind on the opening or the climax as a finding", () => {
        const n = note();
        delete sc(n, "S1").kind;
        delete sc(n, "SC").kind;
        expect(lintAdventure(n).findings).toEqual([]);
    });
    it("words lead notes as suggestions against dead ends, never as a required path", () => {
        const n = note();
        sc(n, "S2").leads = ["SC"];
        const [unreached] = about(n, "08");
        expect(unreached.message).toBe(
            "S3 has no suggested way in from the opening's leads; consider a lead to it",
        );
        const hub = note();
        hub.frontMatter.data.shape = "hub";
        expect(about(hub, "07").map((f: any) => f.message)).toContain(
            "S1 has one suggested way on; consider another in a hub adventure",
        );
        for (const f of [...about(n, "07"), ...about(n, "08"), ...about(hub, "07")])
            expect(f.message).not.toMatch(/cannot|must follow|unreachable/);
    });
    it("checks body headings and clues only when requested", () => {
        const n = note();
        expect(lintAdventure(n).findings.some((f: any) => f.rule === "adventure.v17")).toBe(false);
        expect(about(n, "17", "", { checkBody: true }).length).toBeGreaterThan(0);
    });
    it("checks each rule using warning severity", () => {
        const cases: [string, (n: any) => void][] = [
            ["01", (n) => (n.frontMatter.shortcode = "")],
            ["02", (n) => (sc(n, "SX").objectives[0].name = "No question")],
            ["04", (n) => (sc(n, "S1").role = "middle")],
            ["05", (n) => (sc(n, "S1").kind = "unknown")],
            ["06", (n) => (sc(n, "S2").leans = ["social"])],
            ["07", (n) => (sc(n, "S1").leads = ["absent"])],
            ["08", (n) => (sc(n, "S2").leads = ["SC"])],
            ["09", (n) => (sc(n, "SX").clock[0].sign = "")],
            ["10", (n) => sc(n, "S3").rewards.pop()],
            ["12", (n) => (sc(n, "S1").minutes = NaN)],
            ["13", (n) => (sc(n, "S1").minutes = 250)],
            ["14", (n) => Object.assign(sc(n, "S1"), { fought: true, combatants: 2 })],
            ["15", (n) => Object.assign(sc(n, "S1"), { combatants: 30 })],
            ["16", (n) => (sc(n, "S3").kind = "negotiation")],
            ["19", (n) => (sc(n, "SX").cast = [{ ref: null, text: "x" }])],
            ["20", (n) => (sc(n, "S1").prerequisites = [{ ref: "#absent" }])],
            [
                "23",
                (n) =>
                    (sc(n, "SX").obstacles = [
                        { text: "Wolves", odds: [{ scene: "S9", prob: 10 }] },
                    ]),
            ],
            ["24", (n) => (n.frontMatter.data.overhead = 30)],
            ["25", (n) => (sc(n, "SX").minutes = 30)],
        ];
        for (const [rule, mutate] of cases) {
            const n = note();
            mutate(n);
            expect(lintAdventure(n).findings, rule).toContainEqual(
                expect.objectContaining({ rule: `adventure.v${rule}`, severity: "warning" }),
            );
        }
    });
    it("accepts matching body cards and clue lines", () => {
        const n = note();
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "### S2 · Two",
            "**Clues.** C2",
            "### S3 · Three",
            "**Clues.** C3",
            "### SC · End",
            "### R1 · The count was cut at the upper hall",
        ].join("\n");
        expect(lintAdventure(n, { checkBody: true }).findings).toEqual([]);
        n.body += "\n### P1 · Extra\n**Clues.** C1";
        expect(about(n, "17", "", { checkBody: true })).toHaveLength(1);
    });
    it("finds an entry id by its anchor where it has no card", () => {
        const n = note();
        sc(n, "S1").rewards.push({ id: "wardens-seal", text: "The seal" });
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "The seal is lent here. [The seal]{#wardens-seal}",
            "### S2 · Two",
            "**Clues.** C2",
            "### S3 · Three",
            "**Clues.** C3",
            "### SC · End",
            "### R1 · The count",
        ].join("\n");
        expect(about(n, "17", "", { checkBody: true })).toEqual([]);
    });
    it("checks missing and extra headings and misplaced clues", () => {
        const n = note();
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "### S2 · Two",
            "**Clues.** C2 C1",
            "### S3 · Three",
            "### P1 · Extra",
            "### R1 · Revelation",
        ].join("\n");
        const findings = about(n, "17", "", { checkBody: true });
        for (const text of [
            "SC is in front matter",
            "P1 has a body heading",
            "C3 is not listed",
            "C1 is listed under **Clues.** in S2",
        ])
            expect(
                findings.some((f: any) => f.message.includes(text)),
                text,
            ).toBe(true);
    });
    it("accepts configured terms and malformed structures without throwing", () => {
        const n = note();
        n.frontMatter.data.shape = "other";
        expect(
            lintAdventure(n, {
                terms: { ...DEFAULT_ADVENTURE_TERMS, shapes: ["other"] },
            }).findings.some((f: any) => f.rule === "adventure.v02"),
        ).toBe(false);
        n.frontMatter.data.scenes = [null];
        expect(() => lintAdventure(n, { checkBody: true })).not.toThrow();
    });
    it("covers each frontmatter condition", () => {
        const cases: [string, string, (n: any) => void][] = [
            ["01", "unknown top-level", (n) => (n.frontMatter.unknown = true)],
            ...["shortcode", "description"].map(
                (key) =>
                    [
                        "01",
                        `missing '${key}'`,
                        (n: any) => {
                            delete n.frontMatter[key];
                        },
                    ] as [string, string, (n: any) => void],
            ),
            ["01", "name.full", (n) => (n.frontMatter.name = {})],
            ["01", "type must", (n) => (n.frontMatter.type = "being")],
            ["01", "type must", (n) => (n.frontMatter.subType = "campaign")],
            ["02", "first objective", (n) => (sc(n, "SX").objectives[0].name = "statement")],
            ["02", "shape", (n) => (n.frontMatter.data.shape = "unknown")],
            ["02", "plannedSessions", (n) => (n.frontMatter.data.plannedSessions = 0)],
            ["04", "not unique", (n) => (sc(n, "S2").id = "S1")],
            ["04", "exactly one", (n) => (sc(n, "S1").role = "middle")],
            ["04", "middle scenes", (n) => (sc(n, "S2").role = "climax")],
            ["04", "role", (n) => (sc(n, "S1").role = "other")],
            ["04", "session is outside", (n) => (sc(n, "S1").session = 2)],
            ["05", "not a scene kind", (n) => (sc(n, "S1").kind = "other")],
            ["05", "not a capability", (n) => (sc(n, "S1").leans = ["other"])],
            ["05", "must be a map", (n) => (n.frontMatter.data.party.assumes = ["social"])],
            ["06", "two capabilities", (n) => (sc(n, "S2").leans = ["social", "social"])],
            ["07", "names no scene", (n) => (sc(n, "S1").leads = ["missing"])],
            ["07", "one suggested way on", (n) => (n.frontMatter.data.shape = "hub")],
            ["07", "no suggested way on", (n) => (sc(n, "S1").leads = [])],
            ["08", "no suggested way in", (n) => (sc(n, "S2").leads = ["SC"])],
            ["09", "still short of three", (n) => sc(n, "SX").clock.pop()],
            ["09", "event and a sign", (n) => (sc(n, "SX").clock[0].event = "")],
            ["10", "R1 has 2 clues in S1 and S2", (n) => sc(n, "S3").rewards.pop()],
            [
                "10",
                "R1 has 3 clues in S1 and S2",
                (n) => {
                    sc(n, "S3").rewards.pop();
                    sc(n, "S2").rewards.push({ id: "C4", ref: "#R1", text: "x" });
                },
            ],
            [
                "10",
                "T1 has 0 clues",
                (n) =>
                    (sc(n, "S3").obstacles = [
                        { id: "T1", kind: "twist", text: "Ovrik sold the count" },
                    ]),
            ],
            [
                "10",
                "PZ1 has 1 clue in other scenes",
                (n) => {
                    sc(n, "S3").obstacles = [{ id: "PZ1", kind: "puzzle", text: "The gate-bar" }];
                    sc(n, "S1").rewards.push({
                        ref: "#PZ1",
                        text: "Counterweights",
                    });
                    sc(n, "S3").rewards.push({ ref: "#PZ1", text: "Scratches" });
                },
            ],
            ["12", "is not a whole number", (n) => (sc(n, "S1").minutes = "long")],
            ["14", "ten per combatant", (n) => (sc(n, "S1").fought = true)],
            [
                "14",
                "at least 20",
                (n) => Object.assign(sc(n, "S1"), { fought: true, combatants: 2 }),
            ],
            ["16", "share a kind", (n) => (sc(n, "S3").kind = "negotiation")],
            [
                "16",
                "capabilities are drawn",
                (n) =>
                    n.frontMatter.data.scenes.forEach((s: any) => {
                        s.leans = ["social", "lore"];
                    }),
            ],
        ];
        for (const [rule, message, mutate] of cases) {
            const n = note();
            mutate(n);
            const matching = about(n, rule, message);
            expect(matching.length, `${rule}: ${message}`).toBeGreaterThan(0);
            expect(matching.every((f: any) => f.severity === "warning")).toBe(true);
        }
    });
    it("never reports V03 for party sizes or counts", () => {
        const n = note();
        Object.assign(n.frontMatter.data.party, { min: 10, ideal: -1, max: 0 });
        expect(lintAdventure(n).findings.map((f: any) => f.rule)).not.toContain("adventure.v03");
    });
    it("counts middle scenes with no session in session 1 for V16 when one session is planned", () => {
        const n = note();
        for (const scene of n.frontMatter.data.scenes) delete scene.session;
        sc(n, "S3").kind = "negotiation";
        expect(about(n, "16", "session 1: two middle scenes share a kind").length).toBe(1);
        n.frontMatter.data.plannedSessions = 2;
        expect(about(n, "16", "two middle scenes share a kind").length).toBe(0);
    });
    it("applies the time warnings independently to each session", () => {
        const n = note();
        n.frontMatter.data.plannedSessions = 2;
        sc(n, "S3").session = 2;
        sc(n, "SC").session = 2;
        Object.assign(sc(n, "S1"), { minutes: 250, combatants: 40 });
        Object.assign(sc(n, "S3"), { combatants: 30 });
        const result = lintAdventure(n);
        expect(result.budget).toEqual([
            { session: 1, likely: 290, worst: 440 },
            { session: 2, likely: 50, worst: 340 },
        ]);
        const time = result.findings.filter((f: any) =>
            ["adventure.v13", "adventure.v15"].includes(f.rule),
        );
        expect(time.map((f: any) => [f.rule, f.message.match(/session \d/)?.[0]])).toEqual([
            ["adventure.v13", "session 1"],
            ["adventure.v15", "session 2"],
        ]);
    });
    it("handles malformed nested structures as advisory findings", () => {
        const n: any = note();
        Object.assign(n.frontMatter.data, {
            party: { assumes: [] },
            scenes: [
                null,
                2,
                {},
                { prerequisites: [null, 1, {}], rewards: "x" },
                {
                    id: "SX",
                    role: "adventure",
                    locations: [null, 3, {}],
                    cast: [null, 7, {}],
                    obstacles: [null, { odds: [null, 4] }, { cast: "x" }],
                    environment: { conditions: { law: [null, 6] } },
                    clock: [null, 1, {}],
                },
                { id: "S9", environment: "x", clock: "x" },
            ],
            subjects: [null, 5],
        });
        const result = lintAdventure(n, { checkBody: true });
        expect(result.findings.length).toBeGreaterThan(0);
        expect(result.findings.every((f: any) => f.severity === "warning")).toBe(true);
        expect(lintAdventure({ file: "broken.md", frontMatter: null }).findings).toEqual([
            expect.objectContaining({ rule: "adventure.v01", severity: "warning" }),
        ]);
    });
    it("omits unknown locations and retains located source positions", () => {
        const n = note();
        n.frontMatter.data.shape = "statement";
        const absent = lintAdventure(n).findings.find((f: any) => f.rule === "adventure.v02");
        expect(absent).not.toHaveProperty("line");
        const located = lintAdventure({
            ...n,
            raw: "---\ndata:\n  shape: statement\n---\n",
        }).findings.find((f: any) => f.rule === "adventure.v02");
        expect(located).toEqual(expect.objectContaining({ line: 3 }));
    });
    it("handles malformed diagnostic values and large lead lists", () => {
        const n: any = note();
        const bad = { toString: "bad", valueOf: "bad" };
        n.frontMatter.data.shape = bad;
        const first = sc(n, "S1");
        first.id = bad;
        first.leads = Array(150000).fill("S2");
        expect(() => lintAdventure(n, { checkBody: true })).not.toThrow();
    });
    it("recognizes a keyed area's card and ignores ordinary headings", () => {
        const n: any = note();
        sc(n, "SX").locations = [{ id: "P1", text: "The gate-chamber", role: "area" }];
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "### S2 · Two",
            "**Clues.** C2",
            "### S3 · Three",
            "**Clues.** C3",
            "### SC · End",
            "### P1 · The gate-chamber",
            "### Ordinary title · Prose",
            "### R1 · Revelation",
        ].join("\n");
        expect(about(n, "17", "", { checkBody: true })).toEqual([]);
    });
});

describe("adventure entries", () => {
    it("leaves an entry's shape to the structural lint", () => {
        const n = note();
        Object.assign(sc(n, "SX"), {
            cast: [{ role: "antagonist", count: -2 }],
            obstacles: [{ odds: [{ scene: "S1", prob: 150, unit: "week" }] }],
        });
        n.frontMatter.data.subjects = [{}];
        sc(n, "S1").obstacles = [{ kind: "encounter", cast: [{ count: "many" }] }];
        expect(lintAdventure(n).findings).toEqual([]);
    });
    it("warns at a ref YAML reads as null, which an unquoted '#anchor' becomes", () => {
        const n = note();
        sc(n, "S1").prerequisites = [{ ref: null, text: "The seal" }];
        expect(about(n, "19").map((f: any) => f.message)).toEqual([
            "ref is empty; a ref that starts with '#' must be quoted, as ref: \"#R1\"",
        ]);
    });
    it("never warns on a role word, an obstacle kind or a subject kind", () => {
        const n = note();
        sc(n, "SX").cast = [{ text: "Raiders", role: "whatever" }];
        n.frontMatter.data.subjects = [{ kind: "anything-at-all" }];
        sc(n, "S2").obstacles = [{ kind: "oddity", text: "A thing" }];
        expect(lintAdventure(n).findings).toEqual([]);
    });
});

describe("adventure references and sources", () => {
    it("warns at a '#id' ref that names no anchor in the note, body anchors included", () => {
        const n = note();
        sc(n, "S2").rewards.push({ ref: "#nowhere", text: "x" });
        sc(n, "S3").rewards.push({ ref: "#the-gate", text: "y" });
        n.body = "## The gate {#the-gate}\n";
        expect(about(n, "20").map((f: any) => f.message)).toEqual([
            "'#nowhere' names no anchor in this note",
        ]);
    });
    it("lists where the adventure gives each need, in no order of play", () => {
        const n = note();
        sc(n, "SC").rewards = [{ id: "wardens-seal", text: "The seal" }];
        sc(n, "S2").prerequisites = [
            { ref: "#R1", text: "The party has worked out the count" },
            { ref: "#wardens-seal", text: "The seal" },
            { ref: "#S1" },
        ];
        const result = lintAdventure(n);
        expect(result.needs).toEqual([
            { scene: "S2", ref: "#R1", sources: ["S1", "S2", "S3", "SX"] },
            { scene: "S2", ref: "#wardens-seal", sources: ["SC"] },
            { scene: "S2", ref: "#S1", sources: ["S1"] },
            { scene: "SC", ref: "#R1", sources: ["S1", "S2", "S3", "SX"] },
        ]);
        expect(result.findings).toEqual([]);
    });
    it("warns only when nothing in the adventure gives what a prerequisite names", () => {
        const n = note();
        sc(n, "S2").prerequisites = [{ id: "seal", text: "The seal" }];
        sc(n, "S3").prerequisites = [{ ref: "#seal" }];
        expect(about(n, "20").map((f: any) => f.message)).toEqual([
            "S3 needs '#seal'; nothing in this adventure gives it; consider where the party could get it",
        ]);
    });
    it("counts a keyed area or a random encounter as given", () => {
        const n = note();
        sc(n, "S1").locations = [{ id: "P1", text: "The gate-chamber" }];
        sc(n, "SX").obstacles = [{ id: "bear", text: "A bear", odds: [{ scene: "S2", prob: 10 }] }];
        sc(n, "S2").prerequisites = [{ ref: "#P1" }, { ref: "#bear" }];
        expect(about(n, "20")).toEqual([]);
    });
    it("counts a reward on the adventure scene as given in any scene", () => {
        const n = note();
        sc(n, "SX").rewards = [{ id: "purse", text: "The forts' purse" }];
        sc(n, "SC").prerequisites.push({ ref: "#purse" });
        const result = lintAdventure(n);
        expect(result.needs).toContainEqual({ scene: "SC", ref: "#purse", sources: ["SX"] });
        expect(about(n, "20")).toEqual([]);
    });
    it("warns at a prerequisite resting on a twist", () => {
        const n = note();
        sc(n, "S1").obstacles = [{ id: "T1", kind: "twist", text: "x" }];
        sc(n, "S2").prerequisites = [{ ref: "#T1" }];
        expect(about(n, "20", "rests on the twist")).toHaveLength(1);
    });
    it("leaves two ids sharing a slug to the structural lint", () => {
        const n = note();
        sc(n, "SX").locations = [{ id: "c1", text: "A cell" }];
        expect(lintAdventure(n).findings).toEqual([]);
    });
});

describe("adventure random encounters", () => {
    it("warns at odds naming no playable scene, keyed area or puzzle", () => {
        const n = note();
        sc(n, "SX").locations = [{ id: "P1", text: "The gate-chamber" }];
        sc(n, "S3").obstacles = [{ id: "PZ1", kind: "puzzle", text: "Bar" }];
        sc(n, "SX").obstacles = [
            {
                id: "bear",
                ref: "being-brwnbr",
                kind: "encounter",
                odds: [
                    { scene: "S2", prob: 10, period: 1, unit: "hour", text: "Only at night" },
                    { scene: "P1", prob: 5, period: 10, unit: "minute" },
                    { scene: "PZ1", prob: 100, text: "Roll once" },
                    { prob: 2, period: 1, unit: "day", text: "Anywhere" },
                    { scene: "S9", prob: 10 },
                    { scene: "SX", prob: 10 },
                ],
            },
        ];
        sc(n, "S1").obstacles = [{ text: "Wolves", odds: [{ prob: 20, period: 1, unit: "hour" }] }];
        expect(about(n, "23").map((f: any) => f.message)).toEqual([
            "SX: the odds of 'bear' name 'S9', which is no playable scene, keyed area or puzzle id",
            "SX: the odds of 'bear' name 'SX', which is no playable scene, keyed area or puzzle id",
        ]);
        expect(lintAdventure(n).entries.encounters).toBe(2);
    });
});

describe("the time budget's random encounters", () => {
    const options = {
        noteInfo: (address: string) =>
            address === "thalorna-note-scenario-bearden" ?
                { type: "scenario", subType: "encounter", minutes: 40 }
            :   undefined,
        addressContext: { package: "thalorna" },
    };
    function withEncounters() {
        const n = note();
        sc(n, "SX").locations = [{ id: "P1", text: "The gate-chamber", role: "area" }];
        sc(n, "S3").locations = [{ ref: "#P1" }];
        sc(n, "SX").obstacles = [
            {
                id: "bear",
                ref: "scenario-bearden",
                kind: "encounter",
                cast: [{ ref: "being-bear", count: 2 }],
                odds: [{ scene: "S2", prob: 50, period: 1, unit: "hour" }],
            },
            { id: "rats", text: "Rats", odds: [{ scene: "P1", prob: 10 }] },
        ];
        sc(n, "S1").obstacles = [{ text: "Wolves", odds: [{ prob: 20 }] }];
        sc(n, "S2").obstacles = [{ kind: "encounter", cast: [{ count: 5 }] }];
        sc(n, "SC").obstacles = [{ text: "Ghosts", odds: [{ prob: 0 }] }];
        return n;
    }

    it("adds one check per scene: the chance times the cost likely, the full cost at worst", () => {
        // Likely: 70 + 15 × 20% + 40 × 50% + 15 × 10%; worst: 70 + 15 + the
        // bear fight, 10 × (2 + 4), + 15. The planned encounter and the
        // check at 0% add nothing.
        expect(lintAdventure(withEncounters(), options).budget).toEqual([
            { session: 1, likely: 95, worst: 160 },
        ]);
    });

    it("costs an encounter 15 minutes when its note states none or is unknown", () => {
        expect(lintAdventure(withEncounters()).budget).toEqual([
            { session: 1, likely: 82, worst: 160 },
        ]);
    });

    it("applies a row naming no scene to every playable scene", () => {
        const n = note();
        sc(n, "SX").obstacles = [{ text: "Fog", odds: [{ prob: 10 }] }];
        expect(lintAdventure(n).budget).toEqual([{ session: 1, likely: 76, worst: 130 }]);
    });

    it("counts a scene without a session in a one-session adventure", () => {
        const n = note();
        for (const scene of n.frontMatter.data.scenes) delete scene.session;
        expect(lintAdventure(n).budget).toEqual([{ session: 1, likely: 70, worst: 70 }]);
    });
});

describe("V17 and the generated Gives line", () => {
    const cards = [
        "### S1 · One",
        "### S2 · Two",
        "### S3 · Three",
        "### SC · End",
        "### R1 · The count was cut at the upper hall",
    ];

    it("asks a gm-tagged note for no Clues line, since its cards are given one", () => {
        const n = note();
        n.frontMatter.tags = ["gm"];
        n.body = cards.join("\n");
        expect(about(n, "17", "", { checkBody: true })).toEqual([]);
    });

    it("still reports a clue a card lists in the wrong scene", () => {
        const n = note();
        n.frontMatter.tags = ["gm"];
        n.body = [...cards.slice(0, 2), "**Clues.** C1", ...cards.slice(2)].join("\n");
        expect(about(n, "17", "", { checkBody: true }).map((f: any) => f.message)).toEqual([
            "C1 is listed under **Clues.** in S2, but front matter gives it in S1",
        ]);
    });

    it("asks an untagged note for each clue, saying why", () => {
        const n = note();
        n.body = cards.join("\n");
        expect(about(n, "17", "", { checkBody: true }).map((f: any) => f.message)).toEqual([
            "C1 is not listed under **Clues.** in S1; without the gm tag, the build gives the card no Gives line",
            "C2 is not listed under **Clues.** in S2; without the gm tag, the build gives the card no Gives line",
            "C3 is not listed under **Clues.** in S3; without the gm tag, the build gives the card no Gives line",
        ]);
    });
});

describe("adventure handouts", () => {
    const handouts: Record<string, { type: string; subType: string }> = {
        "thalorna-note-lore-tally": { type: "lore", subType: "handout" },
        "thalorna-note-lore-letter": { type: "lore", subType: "handout" },
        "thalorna-note-lore-history": { type: "lore", subType: "culture" },
    };
    const options = {
        noteInfo: (address: string) => handouts[address],
        addressContext: { package: "thalorna" },
    };
    it("warns at a handout the body links that no reward gives and no cast entry names", () => {
        const n = note();
        sc(n, "S2").rewards.push({ ref: "lore-tally", text: "The tally-stick" });
        n.body =
            "Give [[lore-tally|the tally]] and [[lore-letter|the letter]]; " +
            "read [[lore-history|the history]].";
        expect(about(n, "22", "", options).map((f: any) => f.message)).toEqual([
            "the body links the handout thalorna-note-lore-letter, but no scene gives it as a reward and no cast entry names it",
        ]);
    });
    it("asks nothing without a note lookup", () => {
        const n = note();
        n.body = "Give [[lore-letter|the letter]].";
        expect(about(n, "22")).toEqual([]);
    });
});

describe("scenario keys the format does not read", () => {
    it("accepts and ignores each one, naming what carries its fact", () => {
        const n = note();
        Object.assign(n.frontMatter.data, {
            goal: "What happens?",
            sessions: 3,
            cast: ["rival"],
            locations: ["north"],
            cultures: ["folk"],
            clock: [{ event: "x", sign: "y" }],
            overhead: 45,
            tone: ["grim"],
            themes: ["loyalty"],
            genres: ["mystery"],
            content: ["violence"],
            revelations: [{ id: "R9" }],
            puzzles: [{ id: "PZ9" }],
            areas: [{ id: "P9" }],
            follows: ["hrsfrstrd"],
            leads: ["thgrnstr"],
            antagonists: ["rival"],
            factions: ["council"],
            lore: ["tally"],
            items: [],
        });
        n.frontMatter.data.party.size = "four";
        const result = lintAdventure(n);
        expect(result.budget).toEqual([{ session: 1, likely: 70, worst: 70 }]);
        expect(result.findings.map((f: any) => [f.rule, f.severity, f.message])).toEqual(
            expect.arrayContaining([
                [
                    "adventure.v24",
                    "warning",
                    "data.overhead is deprecated and ignored; use the report's `overheadMinutes` planning constant instead",
                ],
                [
                    "adventure.v24",
                    "warning",
                    "data.factions is deprecated and ignored; use scene `cast` entries whose `ref` names the affiliation instead",
                ],
                [
                    "adventure.v24",
                    "warning",
                    "data.party.size is deprecated and ignored; delete it",
                ],
                [
                    "adventure.v24",
                    "warning",
                    "data.sessions is deprecated and ignored; use `data.plannedSessions` instead",
                ],
                [
                    "adventure.v24",
                    "warning",
                    "data.clock is deprecated and ignored; use the adventure scene's `clock` instead",
                ],
            ]),
        );
        expect(result.findings.every((f: any) => f.rule === "adventure.v24")).toBe(true);
        expect(result.findings).toHaveLength(21);
    });
});

describe("an adventure in development", () => {
    const outline = (data: object) => ({
        file: "outline.md",
        frontMatter: {
            shortcode: "outline",
            name: { full: "An Outline" },
            description: "A pitch.",
            type: "scenario",
            subType: "adventure",
            tags: ["gm", "draft"],
            data,
        },
        body: "",
    });
    it("reports an idea with no data key cleanly", () => {
        const idea = outline({});
        delete (idea.frontMatter as { data?: object }).data;
        const result = lintAdventure(idea);
        expect(result.findings).toEqual([]);
        expect(result.filled).toEqual([]);
    });
    it("reports an outline of only an adventure scene's cast cleanly", () => {
        const result = lintAdventure(
            outline({
                scenes: [
                    {
                        id: "SX",
                        role: "adventure",
                        cast: [{ ref: "being-brwnbr", role: "antagonist" }],
                    },
                ],
            }),
        );
        expect(result.findings).toEqual([]);
        expect(result.budget).toEqual([]);
        expect(result.filled).toEqual(["scenes", "cast"]);
        expect(result.entries.cast).toBe(1);
    });
    it("reads scenes without a clock, revelations, roles or minutes, and warns at nothing absent", () => {
        const result = lintAdventure(
            outline({
                subjects: [{ kind: "intrigue" }],
                scenes: [
                    { id: "S1", title: "The request" },
                    { id: "S2", title: "The council", rewards: [{ text: "A tally" }] },
                ],
            }),
        );
        expect(result.findings).toEqual([]);
        expect(result.filled).toEqual(["subjects", "scenes"]);
    });
    it("still reads what an outline states", () => {
        const result = lintAdventure(
            outline({
                shape: "maze",
                scenes: [{ id: "SX", role: "adventure", clock: [{ event: "a", sign: "a" }] }],
            }),
        );
        expect(result.findings.map((f: any) => f.message)).toEqual([
            "data.shape 'maze' is not a shape",
            "SX: clock has 1 steps; the list is still short of three",
        ]);
    });
});

describe("the adventure scene", () => {
    it("is never counted, ordered or timed as a played scene", () => {
        const n = note();
        sc(n, "SX").clock = undefined;
        const result = lintAdventure(n);
        expect(result.findings).toEqual([]);
        expect(result.budget).toEqual([{ session: 1, likely: 70, worst: 70 }]);
    });
    it("warns at a playable-scene key on it, and at a second adventure scene", () => {
        const n = note();
        Object.assign(sc(n, "SX"), {
            kind: "exploration",
            session: 1,
            minutes: 20,
            combatants: 4,
            fought: true,
            leans: ["combat"],
            leads: ["S1"],
        });
        n.frontMatter.data.scenes.push({ id: "SY", role: "adventure" });
        const messages = about(n, "25").map((f: any) => f.message);
        expect(messages).toEqual([
            "2 scenes have role 'adventure'; one scene stands for the whole adventure",
            ...["kind", "session", "minutes", "combatants", "fought", "leans", "leads"].map(
                (key) =>
                    `SX: the adventure scene is never played, so '${key}' belongs on a playable scene`,
            ),
        ]);
        expect(lintAdventure(n).budget).toEqual([{ session: 1, likely: 70, worst: 70 }]);
    });
    it("warns at a playable scene's environment holding more than when and conditions", () => {
        const n = note();
        sc(n, "S2").environment = {
            when: { time: "dusk" },
            conditions: { weather: "Rain" },
            region: "place-north",
        };
        expect(about(n, "25").map((f: any) => f.message)).toEqual([
            "S2: a playable scene's environment holds its own when and conditions; 'region' belongs on the adventure scene",
        ]);
    });
    it("warns at a lead naming it", () => {
        const n = note();
        sc(n, "S1").leads = ["S2", "SX"];
        expect(about(n, "07").map((f: any) => f.message)).toEqual([
            "S1: suggested lead 'SX' names the adventure scene, which is never played",
        ]);
    });
    it("holds its clock to three to six steps, and a scene's own clock to an event and a sign", () => {
        const n = note();
        sc(n, "S2").clock = [{ event: "The water rises", sign: "Wet steps" }, { event: "Flooded" }];
        expect(about(n, "09").map((f: any) => f.message)).toEqual([
            "S2: clock step 2 needs an event and a sign",
        ]);
    });
    it("counts its cast, places and cultures with every scene's, each once", () => {
        const n = note();
        sc(n, "SX").cast = ["vrklrvgrch", { ref: "being-hrfbrvvsh", role: "protagonist" }];
        sc(n, "SX").locations = [{ ref: "brvvsh", role: "start" }];
        sc(n, "S3").cast = ["vrklrvgrch", { name: "The gate guards", count: 4 }];
        sc(n, "S3").obstacles = [
            {
                id: "raid",
                kind: "encounter",
                cast: [
                    { ref: "being-grkrkchf", name: "Uthrak One-Hand", role: "leader", count: 1 },
                    { ref: "being-grkrkwrrr", name: "Raider fighters", count: 8 },
                ],
            },
        ];
        sc(n, "S2").cultures = ["varokh"];
        const { entries, filled } = lintAdventure(n);
        expect(entries).toEqual(
            expect.objectContaining({ cast: 5, locations: 1, cultures: 1, obstacles: 1 }),
        );
        expect(filled).toEqual([
            "shape",
            "plannedSessions",
            "party.assumes",
            "scenes",
            "objectives",
            "cast",
            "locations",
            "cultures",
            "clock",
        ]);
    });
    it("gives the clue rewards it holds as one scene", () => {
        const n = note();
        sc(n, "S3").rewards = [];
        sc(n, "SX").rewards = [{ id: "C9", ref: "#R1", text: "Any tally" }];
        expect(about(n, "10")).toEqual([]);
        n.body = [
            "### S1 · One",
            "**Clues.** C1",
            "### S2 · Two",
            "**Clues.** C2",
            "### S3 · Three",
            "### SC · End",
            "### R1 · The count",
        ].join("\n");
        expect(about(n, "17", "", { checkBody: true })).toEqual([]);
    });
});

describe("the from-cast figure", () => {
    it("adds the planned heroes to each planned obstacle's cast counts, beside combatants", () => {
        const n = note();
        Object.assign(sc(n, "S3"), { combatants: 13 });
        sc(n, "S3").obstacles = [
            {
                kind: "encounter",
                cast: [
                    { name: "Uthrak One-Hand", role: "leader" },
                    { name: "Raider archers", count: 3 },
                    { name: "Raider fighters", count: 5 },
                    { name: "A relief", count: 0 },
                ],
            },
            { text: "Wolves", cast: [{ count: 6 }], odds: [{ prob: 10 }] },
        ];
        sc(n, "S2").obstacles = [{ kind: "encounter", cast: ["being-graywolf"] }];
        // The wolves' worst case breaks the session, which the body answers.
        n.body = "## Time budget\n\n**If it runs long.** The wolves pass by.\n";
        const result = lintAdventure(n);
        expect(result.fromCast).toEqual([
            { scene: "S2", combatants: null, opponents: 1, heroes: 4, fromCast: 5, estimate: true },
            {
                scene: "S3",
                combatants: 13,
                opponents: 9,
                heroes: 4,
                fromCast: 13,
                estimate: false,
            },
        ]);
        expect(result.findings).toEqual([]);
        expect(
            lintAdventure(n, { terms: { ...DEFAULT_ADVENTURE_TERMS, plannedHeroes: 5 } })
                .fromCast[1].fromCast,
        ).toBe(14);
    });
    it("prints the figure beside combatants in the report, as information", () => {
        const n = note();
        Object.assign(sc(n, "S3"), { combatants: 13 });
        sc(n, "S3").obstacles = [{ kind: "encounter", cast: [{ count: 9 }] }];
        const result = lintAdventure(n);
        const text = adventureReportText({
            adventures: [{ name: "Example", ...result }],
            campaigns: [],
        });
        expect(text).toContain("Example\tS3\t13\t9 opponents and 4 heroes, 13\n");
        expect(result.findings).toEqual([]);
    });
});

describe("objectives", () => {
    it("never requires an objective to be achieved, and lists each scene's objectives", () => {
        const n = note();
        sc(n, "S2").objectives = [
            {
                id: "escort",
                name: "Bring the heir to the gate",
                notes: "The heir rides with the party",
                gmnotes: "He is the rider the antagonist wants",
                visibility: ["player", "woodsman"],
                rewards: [{ text: "The heir's thanks" }],
                objectives: [
                    { name: "Reach the ford", objectives: [{ name: "Cross at night" }] },
                    { ref: "place-thornhaven", gmnotes: "Optional" },
                ],
            },
        ];
        const result = lintAdventure(n);
        expect(result.findings).toEqual([]);
        expect(result.objectives).toEqual([
            { scene: "SX", objectives: "What happens?; Learn who cut the count" },
            {
                scene: "S2",
                objectives:
                    "Bring the heir to the gate (Reach the ford (Cross at night); place-thornhaven)",
            },
        ]);
        expect(result.entries.objectives).toBe(6);
        expect(result.entries.rewards).toBe(4);
    });
    it("holds an objective that clue rewards point at to three clues in three scenes", () => {
        const n = note();
        sc(n, "S1").objectives = [{ id: "seal", name: "Find the seal" }];
        sc(n, "S2").rewards.push({ ref: "#seal", text: "Wax on the floor" });
        expect(about(n, "10").map((f: any) => f.message)).toEqual([
            "seal has 1 clue in S2; three clues in three scenes give the players more than one way to it",
        ]);
        sc(n, "S1").objectives[0].objectives = [{ id: "sub", name: "Ask the steward" }];
        expect(about(n, "10", "sub")).toEqual([]);
    });
    it("counts a reward inside an objective as its scene's, and a sub-objective as given", () => {
        const n = note();
        sc(n, "S3").rewards = [];
        sc(n, "S3").objectives = [
            {
                name: "Search the gate-chamber",
                rewards: [{ id: "C3", ref: "#R1", text: "A scorched tally" }],
                objectives: [{ id: "tally", name: "Read the tally" }],
            },
        ];
        sc(n, "SC").prerequisites.push({ ref: "#tally" });
        const result = lintAdventure(n);
        expect(result.findings).toEqual([]);
        expect(result.needs).toContainEqual({ scene: "SC", ref: "#tally", sources: ["S3"] });
    });
    it("leaves the question to the first objective of the adventure scene", () => {
        const n = note();
        n.frontMatter.data.goal = "Not a question";
        sc(n, "SX").objectives[0].name = "Not a question";
        expect(about(n, "02").map((f: any) => f.message)).toEqual([
            "SX: the first objective names the adventure's question; end it with a question mark",
        ]);
    });
});

describe("maps", () => {
    it("counts a map with an id as there to be found, and fills the maps key", () => {
        const n = note();
        sc(n, "SX").maps = [{ id: "M1", ref: "map-forest", name: "The forest" }];
        sc(n, "S2").prerequisites = [{ ref: "#M1" }];
        const result = lintAdventure(n);
        expect(about(n, "20")).toEqual([]);
        expect(result.filled).toContain("maps");
    });
});

it("reports legacy player blockquotes as information without reporting alerts or examples", () => {
    const input = note();
    input.body =
        "> Spoken text.\n\n> [!NOTE]\n> A GM alert.\n\n```md\n> Example.\n```\n\n::: {.readaloud}\n> A quotation.\n\n:::";
    const matches = lintAdventure(input).findings.filter(
        (finding) => finding.rule === "adventure.v26",
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].severity).toBe("info");
});
