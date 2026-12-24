#!/usr/bin/env bash
set -euo pipefail

# GitHub re-runs check out the original SHA, even after the atomic push.
tag="v$(node -p "require('./packages/node/package.json').version")"
ref="refs/tags/$tag"
echo "tag=$tag" >> "$GITHUB_OUTPUT"
if ! git show-ref --verify --quiet "$ref"; then
  echo "resume=false" >> "$GITHUB_OUTPUT"
  exit 0
fi

# Never adopt a tag from another run. Rebuild from the original checkout and
# require identical source and manifests. Generated docs and dates can differ.
if [[ "$GITHUB_RUN_ATTEMPT" -le 1 ||
      "$(git cat-file -t "$ref")" != tag ||
      "$(git log -1 --format=%P "$ref")" != "$GITHUB_SHA" ||
      "$(git log -1 --format=%b "$ref")" != "Release-Run: $GITHUB_RUN_ID" ]]; then
  echo "Refusing to reuse $tag from a different release." >&2
  exit 1
fi
git diff --exit-code --quiet "$ref" -- . ':(exclude)docs' \
  ':(exclude)CHANGELOG.md' ':(exclude)packages/*/CHANGELOG.md'
echo "resume=true" >> "$GITHUB_OUTPUT"
