---
"@heroiclands/package-build": patch
---

**Content and notes**

- A currency note defines its coins once, each with a name, a par against the reference coin, comments, and a symbol and plain-keyboard marker where it has a written mark; its page lists them.
- A polity names the currencies it uses, here or in a dependency, with its own par where its coin's worth differs and a two-capital-letter code, or says it uses no coin.
- A polity may leave its currency out unless the package sets `requirePolityCurrency`, which requires every polity to state one. A polity's page shows its currencies, each coin's symbol and par, and its code.
- A reference note can request a table of every polity's currencies, grouped by currency and sorted by region. A public page leaves out GM-tagged currency notes; a public note's table leaves out GM-tagged polities, places and currency notes.
- Lint reports a bad par, symbol, marker or code, a coin named twice, an unknown currency, a par for a coin the currency lacks, an empty `none`, and currencies on a non-polity.
