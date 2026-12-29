/*
 * This file is part of HeroicLands.
 * Copyright (c) 2024-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/** Semantic dictionary rows for HTML definition lists. @module */

/**
 * Group each term and its definitions without reparsing their Markdown tokens.
 * Register after markdown-it-deflist; nested blocks and footnotes retain their
 * document context.
 * @param {import("markdown-it")} md - An HTML Markdown parser with definition lists.
 */
export function dictionaryListPlugin(md) {
    md.core.ruler.push("dictionary_list_rows", (state) => {
        const output = [],
            lists = [];
        const row = (nesting) => {
            const token = new state.Token(
                nesting === 1 ? "dictionary_row_open" : "dictionary_row_close",
                "div",
                nesting,
            );
            token.block = true;
            output.push(token);
        };
        for (const token of state.tokens) {
            if (token.type === "dl_open") {
                if (!(token.attrGet("class") ?? "").split(/\s+/).includes("dictionary"))
                    token.attrJoin("class", "dictionary");
                lists.push({ row: false });
            } else if (token.type === "dt_open" && lists.length) {
                const list = lists.at(-1);
                if (list.row) row(-1);
                row(1);
                list.row = true;
            } else if (token.type === "dd_open" && lists.length) {
                // A loose definition begins with an inline first paragraph.
                token.block = false;
            } else if (token.type === "dt_close" && lists.length) {
                // Inter-tag whitespace would add a word space to the fixed gap.
                token.block = false;
            } else if (token.type === "dl_close" && lists.length) {
                if (lists.pop().row) row(-1);
            }
            output.push(token);
        }
        state.tokens = output;
    });
}
