#!/usr/bin/env bash
# This file is part of HeroicLands.
# Copyright (c) 2026-2027 Tom Rodriguez ("Toasty") — <toasty@heroiclands.org>
# SPDX-License-Identifier: GPL-3.0-or-later

set -euo pipefail

root="$PWD"
proof="$RUNNER_TEMP/consumer-proof"
guard="$PWD/ci/consumer-lock-guard.mjs"
case "$CONSUMER_PROOF" in
    kethira|thalorna-encoding|thalorna-headwords|thalorna-populations|thalorna-private-relationships|thalorna-facial-hair|thalorna-scenarios|thalorna-art-release) ;;
    *) printf 'Unknown consumer proof: %s\n' "$CONSUMER_PROOF" >&2; exit 1 ;;
esac
cd consumer-proof-consumer
test "$(git rev-parse HEAD)" = "$CONSUMER_SHA"
printf 'Consumer commit: %s\n' "$(git rev-parse HEAD)"
if [ "$CONSUMER_PROOF" = thalorna-populations ]; then
    [[ "$CONSUMER_SHA" =~ ^[0-9a-f]{40}$ ]]
    mkdir -p "$proof/source" "$proof/population-evidence"
    git archive "$CONSUMER_SHA" | tar -x -C "$proof/source"
    cd "$proof/source"
    node "$root/ci/consumer-proof-populations.mjs" prepare "$proof"
elif [ "$CONSUMER_PROOF" = thalorna-private-relationships ] || [ "$CONSUMER_PROOF" = thalorna-facial-hair ] || [ "$CONSUMER_PROOF" = thalorna-art-release ] || [ "$CONSUMER_PROOF" = thalorna-scenarios ]; then
    [[ "$CONSUMER_SHA" =~ ^[0-9a-f]{40}$ ]]
    mkdir -p "$proof/source"
    if [ "$CONSUMER_PROOF" = thalorna-facial-hair ]; then
        mkdir -p "$proof/facial-hair-evidence"
    fi
    if [ "$CONSUMER_PROOF" = thalorna-scenarios ]; then
        mkdir -p "$proof/scenario-evidence"
    fi
    git archive "$CONSUMER_SHA" > "$proof/consumer-source.tar"
    tar -xf "$proof/consumer-source.tar" -C "$proof/source"
    cd "$proof/source"
fi
cp package-lock.json "$proof/original-lock.json"
npm pkg set "devDependencies.@heroiclands/package-build=file:$proof/candidate.tgz"
npm update @heroiclands/package-build --package-lock-only --ignore-scripts
node --input-type=module - "$proof/original-lock.json" "$guard" <<'NODE'
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
const { checkConsumerLock } = await import(pathToFileURL(process.argv[3]));
const before = JSON.parse(fs.readFileSync(process.argv[2]));
const after = JSON.parse(fs.readFileSync('package-lock.json'));
const candidate = 'node_modules/@heroiclands/package-build';
checkConsumerLock(before, after);
const archive = fs.readFileSync(process.env.RUNNER_TEMP + '/consumer-proof/candidate.tgz');
const integrity = 'sha512-' + crypto.createHash('sha512').update(archive).digest('base64');
assert.equal(after.packages[candidate].integrity, integrity);
assert.match(after.packages[candidate].resolved, /^file:/);
console.log('Candidate archive integrity: ' + integrity);
NODE
npm ci
mkdir -p "$proof/unpacked"
tar -xzf "$proof/candidate.tgz" -C "$proof/unpacked"
node - "$proof/unpacked/package" node_modules/@heroiclands/package-build "$proof" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
function compare(source, installed) {
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        const a = path.join(source, entry.name), b = path.join(installed, entry.name);
        if (entry.isDirectory()) compare(a, b);
        else if (entry.isFile()) assert.deepEqual(fs.readFileSync(b), fs.readFileSync(a), b);
        else throw Error('Unexpected archive entry: ' + a);
    }
}
compare(process.argv[2], process.argv[3]);
const crypto = require('node:crypto');
const archive = fs.readFileSync(path.join(process.argv[4], 'candidate.tgz'));
fs.writeFileSync(path.join(process.argv[4], 'installed-archive.json'), JSON.stringify({archiveSha256: crypto.createHash('sha256').update(archive).digest('hex'), verified: true}) + '\n');
console.log('Installed package matches every archived file.');
NODE
if [ "$CONSUMER_PROOF" = thalorna-art-release ]; then
    node "$root/ci/consumer-art-release-proof.mjs"
    exit 0
fi
if [ "$CONSUMER_PROOF" = thalorna-private-relationships ]; then
    node "$root/ci/consumer-proof-private-relationships.mjs" prepare "$proof"
    for task in build:deps lint:content build:db build:site; do
        logfile="$proof/privacy-evidence/${task//:/-}.log"
        if ! npm run "$task" > "$logfile" 2>&1; then
            cat "$logfile"
            exit 1
        fi
    done
    node "$root/ci/consumer-proof-private-relationships.mjs" verify "$proof"
    exit 0
fi
if [ "$CONSUMER_PROOF" = thalorna-facial-hair ]; then
    cp "$root/ci/facial-hair-consumer-overlay.mjs" .facial-hair-consumer-overlay.mjs
    node .facial-hair-consumer-overlay.mjs prepare
elif [ "$CONSUMER_PROOF" = thalorna-scenarios ]; then
    cp "$root/ci/scenario-consumer-overlay.mjs" .scenario-consumer-overlay.mjs
    node .scenario-consumer-overlay.mjs prepare
elif [ "$CONSUMER_PROOF" != kethira ] && [ "$CONSUMER_PROOF" != thalorna-populations ]; then
    overlay="${CONSUMER_PROOF#thalorna-}-consumer-overlay.mjs"
    cp "../ci/$overlay" ".$overlay"
    node ".$overlay" prepare
fi
if [ "$CONSUMER_PROOF" = thalorna-populations ]; then
    npm run build:deps
    npm run lint:content
    npm run build:db
    npm run build:site
    node "$root/ci/consumer-proof-populations.mjs" verify "$proof"
    exit 0
fi
if [ "$CONSUMER_PROOF" = thalorna-facial-hair ]; then
    npm run build:db
    node .facial-hair-consumer-overlay.mjs verify
    exit 0
fi
if [ "$CONSUMER_PROOF" = thalorna-scenarios ]; then
    npm run build:db
    node .scenario-consumer-overlay.mjs verify
    exit 0
fi
if [ "$CONSUMER_PROOF" != kethira ]; then
    CONSUMER_PROOF_MEMORY_DIR="$RUNNER_TEMP/consumer-proof-memory" \
        NODE_OPTIONS="$NODE_OPTIONS --import=\"$PWD/../ci/content-memory-diagnostics.mjs\"" \
        npm run build:db
else
    npm run build:db
fi
if [ "$CONSUMER_PROOF" != kethira ]; then
    node ".$overlay" verify
    exit 0
fi
node -e '
  const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
  const index = "build/content-index/kethira-metadata.jsonl";
  const rows = fs.readFileSync(index, "utf8").trim().split("\n").map(JSON.parse);
  assert.ok(rows.length > 0, "content index is empty");
  function files(dir) {
      return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
          const file = path.join(dir, entry.name);
          return entry.isDirectory() ? files(file) : entry.isFile() ? [file] : [];
      });
  }
  for (const name of ["characteristics", "mysteries", "journals", "characters"]) {
      const json = files(path.join("build/packs-json", name)).filter(file => file.endsWith(".json"));
      assert.ok(json.length, name + " has no compiled JSON");
      for (const file of json) {
          assert.ok(fs.statSync(file).size > 0);
          assert.ok(JSON.parse(fs.readFileSync(file, "utf8")));
      }
      const dir = path.join("build/stage/packs", name);
      const manifest = fs.readFileSync(path.join(dir, "CURRENT"), "utf8").trim();
      assert.match(manifest, /^MANIFEST-[0-9]+$/);
      assert.ok(fs.statSync(path.join(dir, manifest)).size > 0);
      assert.ok(fs.readdirSync(dir).some(file => /\.(?:ldb|sst|log)$/.test(file) && fs.statSync(path.join(dir, file)).size > 0), name + " has no LevelDB data");
      console.log(name + ": " + json.length + " JSON documents, " + manifest);
  }
  console.log("Verified the content index and compiled packs.");
'
sha512sum build/content-index/kethira-metadata.jsonl
