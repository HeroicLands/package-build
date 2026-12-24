---
"@heroiclands/package-build": patch
---

**Builds and commands**

- A drawn recipe whose `python3` script declares `requirements` runs in a fresh virtual environment built from that file for each render, and the environment is removed afterwards.
- The requirements file must hold only exact `<name>==<version>` pins, installed as wheels with no pip configuration read, with hashes checked when every pin has one.
- A bad requirements file, a failed install and a version that differs from its pin are reported by the new findings `image-recipe.requirements-invalid`, `image-recipe.environment-failed` and `image-recipe.environment-mismatch`.
