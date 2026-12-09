---
"@heroiclands/package-build": patch
---

**Content and notes**

- An image with an empty address, `![Map]()`, is reported once, as `link.pathname-empty`, so one exception waives it.

**Builds and commands**

- A documentation page with an accented letter in its title, such as "Rómandon text in body prose", builds into the PDF manual without a missing-character warning.
