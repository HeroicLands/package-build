---
"@heroiclands/package-build": patch
---

**Content and notes**

- A currency note can define its coins once, each with a name, a par against the reference coin, comments, and a symbol and plain-keyboard marker where the coin has a written mark.
- A polity can name the currencies it uses, here or in a dependency, give its own par where its coin's worth differs and a two-capital-letter code, or say it uses no coin.
- A polity's page shows its currencies, each coin's symbol and par and its code; a currency note's page lists its coins. A public page leaves out GM-tagged currency notes.
- A reference note can request a table of every polity's currencies, grouped by currency and sorted by region; a public note's table leaves out GM-tagged polities, places and currency notes.
- Lint reports a bad par, symbol or marker, a coin named twice, an unknown currency, a par for a coin the currency lacks, a bad code, an empty `none`, and currencies on a non-polity.
- A package can require every polity to state its currency; without that setting, a polity may leave its currency out.
