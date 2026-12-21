---
# SPDX-License-Identifier: CC-BY-SA-4.0
"@heroiclands/package-build": patch
---

**Content format**

- A polity states the culture's own term for its kind of polity in `data.designation`. The term is one nonempty text and is not the polity's name. It must be a headword in the polity's `data.glossary` or in the glossary of its `data.culture`, and the glossary entry supplies its language and definition. Otherwise `settlement.designation` reports an error that names the glossary to add it to.

**Upgrading**

- A polity's `data.unit` is removed, and the `settlement.unit` rule with it. A note that still states `unit` reports an unknown field that points to `data.designation`. The field had no effect on any output, so deleting it needs no replacement.
