---
"@heroiclands/package-build": patch
---

**Content and notes**

- A culture note may list its measures in `data.units` as `{ term, kind, metric }` entries, and a lore note with the shortcode `commonmeasures` may list the measures every culture shares.
- A region note may list crop yields in `data.yield`, and the lint reports a unit or area term that resolves nowhere or has the wrong kind.
- A yield reads its terms from the culture named by `units`, or from the region's governing culture if `units` is omitted, and for each term that culture lacks it looks only in `commonmeasures`.
- The content index adds `yields` to a region record with each weight-unit crop's `yieldKgPerHa`, readable from `sql` fences, and publishes `data.yield[].units` as a qualified Address.
