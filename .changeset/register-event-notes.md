---
"@heroiclands/package-build": patch
---

**Content and notes**

- Language registers link event names to their owning notes.
- Actor diagnostics name a dropped local item and its first non-waived indexing, routing or compilation cause with the source location.
- Waived routing and compilation findings stay out of actor diagnostics; items that cannot produce valid output remain rejected with an incomplete-output cause.
