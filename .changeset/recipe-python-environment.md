---
"@heroiclands/package-build": patch
---

**Image recipes**

- A drawn recipe whose `python3` script declares `requirements` runs in a fresh virtual environment built from that file for each render, and the environment is removed afterwards. The build machine needs `python3` with its `venv` module, and no preinstalled packages.
- The requirements file must hold only exact `<name>==<version>` pins, optionally with `--hash=sha256:` options on every pin. pip installs wheels only, reads no pip configuration file and no `PIP_*` variable, and uses `--require-hashes` for a hashed file and `--no-deps` otherwise, so an unhashed file must pin every dependency.
- The build checks that each pin is installed at exactly its version before the script runs. New findings `image-recipe.requirements-invalid`, `image-recipe.environment-failed` and `image-recipe.environment-mismatch` report a bad file, a failed install and a version that differs. `image-recipe.environment-failed` also reports a drawn recipe whose output or scratch directory cannot be created. A recipe whose interpreter is `node` that declares `requirements` is refused.
