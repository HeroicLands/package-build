/*
 * This file is part of the Song of Heroic Lands (SoHL) system for Foundry VTT.
 * Copyright (c) 2024-2026 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";

// Source is imported by relative path: this suite is self-contained and
// declares no alias tree (see `suite-is-self-contained.test.ts`).
import {
    AS_AUTHORED,
    BLANK_IS_DEFAULT,
    BLANK_IS_NULL,
    BOOLEAN,
    NULLABLE_COUNT,
    NULLABLE_NUMBER,
    NUMBER,
    STRING,
    authoredFields,
    buildFromFields,
    readField,
    readFieldEntry,
    setPath,
} from "../engine/field-spec.mjs";
import { claimedPaths } from "../engine/system-block.mjs";
import { emittedFields } from "../engine/schema-check.mjs";

describe("setPath — declaration order is emission order", () => {
    it("writes a leaf", () => {
        expect(setPath({}, "a", 1)).toEqual({ a: 1 });
    });

    it("creates the intermediate objects of a dotted path", () => {
        expect(setPath({}, "locations.flexible", ["torso"])).toEqual({
            locations: { flexible: ["torso"] },
        });
    });

    it("merges siblings into one intermediate rather than replacing it", () => {
        const out = {};
        setPath(out, "impactBase.die", 6);
        setPath(out, "impactBase.aspect", "piercing");
        expect(out).toEqual({ impactBase: { die: 6, aspect: "piercing" } });
    });

    it("emits keys in declaration order, which is the compiled JSON's order", () => {
        const fields = [
            { to: "second", value: 2, describe: "" },
            { to: "first", value: 1, describe: "" },
        ];
        expect(Object.keys(buildFromFields(fields)({}))).toEqual(["second", "first"]);
    });

    it("validates author-only metadata without emitting a system field", () => {
        const fields = [
            {
                name: "metadata",
                to: "",
                authorOnly: true,
                validate: (value) => {
                    if (value !== 3) throw new Error("bad metadata");
                },
            },
            { to: "count", value: 1 },
        ];
        const build = buildFromFields(fields as never);
        expect(build({ sohl: { metadata: 3 } })).toEqual({ count: 1 });
        expect(() => build({ sohl: { metadata: 0 } })).toThrow("bad metadata");
        expect([...claimedPaths(fields as never)]).toEqual(["count"]);
        expect([...emittedFields(fields as never)]).toEqual(["count"]);
    });
});

describe("readField — coercions carry their shape", () => {
    const read = (field: object, fm: object) => readField(field as never, fm as never);

    it("takes the value as authored when no coercion is declared", () => {
        const field = { name: "weight", to: "w", ...AS_AUTHORED, default: 0 };
        expect(read(field, { sohl: { weight: "3.5" } })).toBe("3.5");
        expect(read(field, {})).toBe(0);
    });

    it("reads a nested key by its dotted name", () => {
        const field = { name: "impact.die", to: "d", ...NUMBER, default: 0 };
        expect(read(field, { sohl: { impact: { die: 6 } } })).toBe(6);
    });

    it("guards a number, and a non-numeric one reads zero", () => {
        const field = { name: "level", to: "l", ...NUMBER, default: 0 };
        expect(read(field, { sohl: { level: "4" } })).toBe(4);
        expect(read(field, { sohl: { level: "nope" } })).toBe(0);
    });

    it("distinguishes an unset nullable number from a blank one", () => {
        const field = {
            name: "mlb",
            to: "m",
            ...NULLABLE_NUMBER,
            default: null,
        };
        expect(read(field, {})).toBeNull();
        expect(read(field, { sohl: { mlb: "" } })).toBeNull();
        expect(read(field, { sohl: { mlb: 0 } })).toBe(0);
        expect(read(field, { sohl: { mlb: 30 } })).toBe(30);
    });

    it("guards a nullable count's value while keeping its absence", () => {
        const field = {
            name: "lvl",
            to: "l",
            ...NULLABLE_COUNT,
            default: null,
        };
        expect(read(field, {})).toBeNull();
        expect(read(field, { sohl: { lvl: "x" } })).toBe(0);
    });

    it("sends a blank to null, or to the default, as declared", () => {
        const toNull = { name: "f", to: "f", ...BLANK_IS_NULL, default: null };
        expect(read(toNull, { sohl: { f: "" } })).toBeNull();
        const toDefault = {
            name: "f",
            to: "f",
            ...BLANK_IS_DEFAULT,
            default: "cured",
        };
        expect(read(toDefault, { sohl: { f: "" } })).toBe("cured");
        expect(read(toDefault, { sohl: { f: "death" } })).toBe("death");
    });

    it("coerces a string and a boolean", () => {
        expect(read({ name: "s", to: "s", ...STRING, default: "" }, { sohl: { s: 5 } })).toBe("5");
        expect(
            read({ name: "b", to: "b", ...BOOLEAN, default: false }, { sohl: { b: "yes" } }),
        ).toBe(true);
    });

    it("derives a value that is not authored at all", () => {
        const field = {
            to: "numDice",
            value: (fm: any) => (fm.sohl.die ? 1 : 0),
        };
        expect(read(field, { sohl: { die: 6 } })).toBe(1);
        expect(read(field, { sohl: { die: 0 } })).toBe(0);
    });

    it("emits a constant with no frontmatter involvement", () => {
        expect(read({ to: "quantity", value: 1 }, {})).toBe(1);
    });
});

describe("authoredFields — the vocabulary, not the emitted block", () => {
    it("keeps only the fields an author can write", () => {
        const fields = [
            { to: "quantity", value: 1, describe: "" },
            { name: "weight", to: "weightBase", describe: "" },
            { to: "numDice", value: () => 0, describe: "" },
        ];
        expect(authoredFields(fields as never).map((f) => f.name)).toEqual(["weight"]);
    });
});

describe("field validation context", () => {
    it("preserves ordinary coercions and skips callbacks on constants", () => {
        expect(
            readFieldEntry(
                { name: "level", to: "level", ...NUMBER, default: 0, describe: "Level." },
                { sohl: { level: "3" } },
            ),
        ).toEqual({ value: 3, from: "block" });
        const unexpected = () => {
            throw new Error("Constant callback must not run");
        };
        expect(
            readFieldEntry(
                {
                    to: "quantity",
                    value: 1,
                    describe: "Quantity.",
                    validate: unexpected,
                    read: unexpected,
                },
                {},
            ),
        ).toEqual({ value: 1, from: "value" });
    });

    it("resolves once and shares the source and block with validation and reading", () => {
        let reads = 0;
        const contexts: object[] = [];
        const fm = {
            other: {
                system: {
                    get cost() {
                        reads++;
                        return 0.5;
                    },
                },
            },
        };
        const field = {
            name: "cost",
            to: "cost",
            describe: "Expense.",
            validate: (value, context) => {
                expect(value).toBe(0.5);
                contexts.push(context);
            },
            read: (value, context) => {
                contexts.push(context);
                return value * 2;
            },
        };
        expect(readFieldEntry(field, fm, { block: "other" })).toEqual({ value: 1, from: "system" });
        expect(reads).toBe(1);
        expect(contexts).toHaveLength(2);
        expect(contexts[0]).toBe(contexts[1]);
        expect(contexts[0]).toMatchObject({ from: "system", block: "other", fm, field });
    });

    it("validates defaults and stops before reading a rejected value", () => {
        const rejected = new Error("Invalid expense");
        const field = {
            name: "cost",
            to: "cost",
            describe: "Expense.",
            default: null,
            validate: (value, context) => {
                expect(value).toBeNull();
                expect(context.from).toBe("default");
                throw rejected;
            },
            read: () => {
                throw new Error("Reader must not run");
            },
        };
        expect(() => readFieldEntry(field, {})).toThrow(rejected);
    });
});
