---
"@heroiclands/package-build": patch
---

**Builds and commands**

- A drawn recipe whose `python3` script declares `requirements` renders in a fresh virtual environment of exact `<name>==<version>` wheel pins, and failures report `image-recipe.requirements-invalid`, `image-recipe.environment-failed` or `image-recipe.environment-mismatch`.
