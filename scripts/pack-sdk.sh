#!/usr/bin/env bash
set -euo pipefail

# Pack the public workspace only. Build and docs have already run for this version.
commit=$(git rev-parse --verify "${1:-HEAD}^{commit}")
stage=$(mktemp -d "${RUNNER_TEMP:?}/sdk.XXXXXXXX")
(
  cd packages/node
  cp package.json "$stage/manifest.json"
  trap 'cp "$stage/manifest.json" package.json' EXIT
  npm pkg set "gitHead=$commit" --workspaces=false
  npm pack --ignore-scripts --workspaces=false --pack-destination "$stage"
)
cd "$stage"
archive=(./*.tgz)
test "${#archive[@]}" -eq 1
tar -xzf "${archive[0]}"
node - "$commit" <<'NODE'
const assert = require('node:assert/strict');
const pkg = require('./package/package.json');
assert.equal(pkg.name, '@amplitude/experiment-node-server');
assert.equal(pkg.private, false);
assert.equal(pkg.gitHead, process.argv[2]);
assert.ok(require('node:fs').existsSync('./package/dist/src/index.d.ts'));
assert.equal(require('./package/dist/gen/version.js').version, pkg.version);
require.resolve('./package/' + pkg.main);
NODE
mv "${archive[0]}" "$RUNNER_TEMP/sdk.tgz"
