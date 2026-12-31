// This file is part of HeroicLands.
// Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { createRenderer } from "../engine/content-render.mjs";
import { markdownToTypst } from "../engine/pdf-render.mjs";
import { REGNAL_NUMBER_MAX, renderRegnalNumbers, romanNumeral } from "../engine/regnal-numbers.mjs";

describe("romanNumeral", () => {
    it("writes whole numbers as uppercase Roman numerals", () => {
        expect(romanNumeral(1)).toBe("I");
        expect(romanNumeral(4)).toBe("IV");
        expect(romanNumeral(6)).toBe("VI");
        expect(romanNumeral(9)).toBe("IX");
        expect(romanNumeral(14)).toBe("XIV");
        expect(romanNumeral(40)).toBe("XL");
        expect(romanNumeral(90)).toBe("XC");
        expect(romanNumeral(400)).toBe("CD");
        expect(romanNumeral(1994)).toBe("MCMXCIV");
        expect(romanNumeral(REGNAL_NUMBER_MAX)).toBe("MMMCMXCIX");
    });

    it("writes nothing outside 1 to the maximum", () => {
        for (const value of [0, -1, 1.5, REGNAL_NUMBER_MAX + 1, Number.NaN])
            expect(romanNumeral(value)).toBeUndefined();
    });
});

describe("renderRegnalNumbers", () => {
    it("writes the regnal number of an untagged name span as a numeral", () => {
        expect(renderRegnalNumbers('[Gar-Au Meqes #6]{.name data-type="being/npc"} ruled.')).toBe(
            '[Gar-Au Meqes VI]{.name data-type="being/npc"} ruled.',
        );
        expect(renderRegnalNumbers("[Meqes #12]{.name ref=being-meqes}, then")).toBe(
            "[Meqes XII]{.name ref=being-meqes}, then",
        );
    });

    it("reads each number after a name, and only after a name", () => {
        expect(renderRegnalNumbers("[Meqes #6 and Meqes #7]{.name}")).toBe(
            "[Meqes VI and Meqes VII]{.name}",
        );
        expect(renderRegnalNumbers("[#6]{.name}")).toBe("[#6]{.name}");
        expect(renderRegnalNumbers("[ #6]{.name}")).toBe("[ #6]{.name}");
    });

    it("keeps every other # as written", () => {
        const plain = [
            "Meqes #6 ruled.",
            "[Meqes #6]{.emph}",
            "[Meqes #6]",
            "[[being-meqes|Meqes #6]]{.name}",
            "[Meqes#6]{.name}",
            "[Meqes #6a]{.name}",
            "[Meqes #6#]{.name}",
            "[Meqes #06]{.name}",
            "[Meqes #]{.name}",
            "[Meqes # 6]{.name}",
            "[Meqes \\#6]{.name}",
            `[Meqes #${REGNAL_NUMBER_MAX + 1}]{.name}`,
            "`[Meqes #6]{.name}`",
        ];
        for (const source of plain) expect(renderRegnalNumbers(source)).toBe(source);
    });

    it("leaves a name span that states a language, face or encoding to its run", () => {
        for (const source of [
            "[Gar-Au Meqes #6]{.name lang=khel}",
            "[Gar-Au Meqes #6]{.name enc=khelqalezuenc}",
            "[Gar-Au Meqes #6]{.name font=qalezu}",
        ])
            expect(renderRegnalNumbers(source)).toBe(source);
    });

    it("leaves a name span inside a run to that run", () => {
        const span = "[the king [Meqes #6]{.name} rode]{lang=khel}";
        expect(renderRegnalNumbers(span)).toBe(span);
        const div = "::: {lang=khel}\nthe king [Meqes #6]{.name} rode\n:::\n";
        expect(renderRegnalNumbers(div)).toBe(div);
        const nested = "::: {.aside}\n\n::: {lang=khel}\n[Meqes #6]{.name}\n:::\n\n:::\n";
        expect(renderRegnalNumbers(nested)).toBe(nested);
        const verse = "::: {.verse lang=khel}\nthe king [Meqes #6]{.name} rode\n:::\n";
        expect(renderRegnalNumbers(verse)).toBe(verse);
    });

    it("reads a name span in a div that states no run key", () => {
        expect(renderRegnalNumbers("::: {.aside}\n[Meqes #6]{.name} ruled.\n:::\n")).toBe(
            "::: {.aside}\n[Meqes VI]{.name} ruled.\n:::\n",
        );
    });

    it("writes a name inside another name once, with the outer span", () => {
        expect(renderRegnalNumbers("[[Meqes #6]{.name} the Builder]{.name}")).toBe(
            "[[Meqes VI]{.name} the Builder]{.name}",
        );
    });

    it("leaves a run inside an untagged name to that run", () => {
        expect(renderRegnalNumbers("[Meqes #6 or [Meqes #6]{.name lang=khel}]{.name}")).toBe(
            "[Meqes VI or [Meqes #6]{.name lang=khel}]{.name}",
        );
        expect(renderRegnalNumbers("[Meqes #6, [Meqes #7]{font=qalezu} #8]{.name}")).toBe(
            "[Meqes VI, [Meqes #7]{font=qalezu} VIII]{.name}",
        );
        expect(
            renderRegnalNumbers(
                "[Meqes #6 [the [Meqes #7]{.name} king]{enc=khelqalezuenc}]{.name}",
            ),
        ).toBe("[Meqes VI [the [Meqes #7]{.name} king]{enc=khelqalezuenc}]{.name}");
    });
});

describe("a regnal number on each target", () => {
    const source = 'The wall names [Gar-Au Meqes #6]{.name data-type="being/npc"}.\n';

    it("shows the numeral on the site and in Foundry", () => {
        for (const target of ["web", "foundry"] as const) {
            const html = createRenderer(target).render(source);
            expect(html).toContain("Gar-Au Meqes VI");
            expect(html).not.toContain("#6");
        }
    });

    it("shows the numeral in the book", () => {
        const typst = markdownToTypst(source);
        expect(typst).toContain("Gar-Au Meqes VI");
        expect(typst).not.toContain("#6");
    });
});
