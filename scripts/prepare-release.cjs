const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { text } = require('node:stream/consumers');
const { promisify } = require('node:util');
const angular = require('conventional-changelog-angular');
const changelog = require('conventional-changelog-core');
const recommend = promisify(require('conventional-recommended-bump'));
const semver = require('semver');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = (file) => readFileSync(file, 'utf8');

// Both jobs prepare the same files. Only the protected workflow commits or tags.
async function prepare() {
  const sdk = JSON.parse(read('packages/node/package.json'));
  const demo = JSON.parse(read('packages/ssr-demo/package.json'));
  const previousTag = 'v' + sdk.version;
  if (
    sdk.name !== '@amplitude/experiment-node-server' ||
    sdk.private !== false ||
    demo.private !== true ||
    demo.version !== sdk.version ||
    demo.dependencies[sdk.name] !== '^' + sdk.version ||
    git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*') !==
      previousTag
  ) {
    throw new Error('Check the SDK, demo dependency and latest release tag');
  }
  if (!git('rev-list', '-1', previousTag + '..HEAD')) {
    throw new Error('No changes since ' + previousTag);
  }

  const config = await angular();
  // Accept both the standard footer and the plural form in CONTRIBUTING.md.
  config.parserOpts.noteKeywords = ['BREAKING CHANGE', 'BREAKING CHANGES'];
  // Angular normally discards tooling and documentation changes, even when
  // they are the only reason for a patch release. Preserve their full titles.
  const transform = config.writerOpts.transform;
  config.writerOpts.transform = (commit, context) =>
    transform(commit, context) || {
      ...commit,
      type: 'Other Changes',
      scope: null,
      subject: commit.header,
      references: commit.references.filter((reference) => reference.action),
      shortHash: commit.hash.slice(0, 7),
    };
  const { releaseType } = await recommend({
    config,
    gitRawCommitsOpts: { from: previousTag },
  });
  const version = semver.inc(sdk.version, releaseType);
  if (!version) throw new Error('Could not determine the next SDK version');

  const context = {
    version,
    previousTag,
    currentTag: 'v' + version,
    host: 'https://github.com',
    owner: 'amplitude',
    repository: 'experiment-node-server',
  };

  // Keep one version across workspaces, with changes scoped to each package.
  const files = new Map();
  for (const dir of ['.', 'packages/node', 'packages/ssr-demo']) {
    const file = dir + '/CHANGELOG.md';
    const history = read(file);
    const start = history.search(/^#+ \[/m);
    if (start < 0) throw new Error('Missing release history in ' + file);
    const entry = await text(
      changelog(
        { config: config.conventionalChangelog },
        { ...context },
        { from: previousTag, path: dir },
      ),
    );
    if (!entry.includes('[' + version + ']')) {
      throw new Error('Missing release heading for ' + file);
    }
    let notes = entry.trim();
    if (!notes.includes('\n')) {
      const changed = git(
        'log',
        '-1',
        '--format=%H',
        previousTag + '..HEAD',
        '--',
        dir,
      );
      notes += changed
        ? '\n\nSee the comparison above for changes.'
        : '\n\n**Note:** Version bump only.';
    }
    files.set(
      file,
      history.slice(0, start) + notes + '\n\n' + history.slice(start),
    );
  }

  demo.dependencies[sdk.name] = '^' + version;
  for (const [dir, manifest] of [
    ['node', sdk],
    ['ssr-demo', demo],
  ]) {
    manifest.version = version;
    files.set(
      'packages/' + dir + '/package.json',
      JSON.stringify(manifest, null, 2) + '\n',
    );
  }
  for (const [file, data] of files) writeFileSync(file, data);
  console.log(previousTag + ' -> v' + version);
}

prepare().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
