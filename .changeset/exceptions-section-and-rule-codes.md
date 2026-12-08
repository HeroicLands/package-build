---
"@heroiclands/package-build": patch
---

**Upgrading**

- A `packageBuild` key `settlementExemptions`, `documentationExemptions`, `lang.retained` or `lang.allow` fails to load; move each entry into the top-level `exceptions` list.
- Each old entry becomes one exception per rule it waives; a `prefix` becomes an address ending in `*`, and a literal becomes the address itself.
- An address selects notes such as `place-*rgn`, or an npm script, file path, localization key or template text for those checks.
- A `guards` section declares an outside check's rules; the check calls `createExceptionGuard` to honor and audit their exceptions.
- `locatedFinding` takes a required `rule` argument before `severity`.

**Builds and commands**

- Diagnostic lines end with their rule code from the rule reference; runs print suppression counts, and auditing runs fail on unmatched or unused exceptions.
