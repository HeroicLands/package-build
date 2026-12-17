---
"@heroiclands/package-build": patch
---

**Content and notes**

- A polity's `data.settlements` rows may state `estates` (a nonnegative whole number), `ruralPop` (a nonnegative number) and `district` (nonempty text). A settlement note may state `estates` and `ruralPop` (`settlement.estates`, `settlement.rural-pop`, `settlement.district`).
- A polity may state `data.settlementMode`, either `full` or `index`, and `data.unit`, nonempty text naming the culture's own term for its unit (`settlement.mode`, `settlement.unit`).
- A `full` polity with settlements now warns when its settlements, their populations and `ruralPop` figures account for under 90 percent or over 110 percent of its territorial population (`settlement.accounted-share`).
- An `index` polity now warns about each row that is not a town, city or metropolis or that has fewer than 10,000 people (`settlement.index-row`).
- An index polity's urban total sums its towns, cities and metropolises, subordinate polities' included, and the rural remainder is the territorial population minus it; neither is stored.
- The complete population policy now counts `ruralPop` for a `full` polity and no longer requires an `index` polity to reach its minimum.
