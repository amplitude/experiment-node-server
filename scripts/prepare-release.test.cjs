const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

function fixture(t) {
  const cwd = fs.mkdtempSync(join(tmpdir(), 'sdk-version-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const options = { cwd, encoding: 'utf8', stdio: 'pipe' };
  const git = (...args) => execFileSync('git', args, options).trim();
  const write = (path, value) => fs.writeFileSync(join(cwd, path), value);
  const read = (path) => fs.readFileSync(join(cwd, path), 'utf8');
  const prepare = () =>
    execFileSync(
      process.execPath,
      [join(__dirname, 'prepare-release.cjs')],
      options,
    );

  git('init', '-q');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  const name = '@amplitude/experiment-node-server';
  const version = '1.2.3';
  for (const dir of ['.', 'packages/node', 'packages/ssr-demo']) {
    fs.mkdirSync(join(cwd, dir), { recursive: true });
    write(
      dir + '/CHANGELOG.md',
      '# Change Log\n\n## [1.2.3](old)\n\nEarlier changes.\n',
    );
  }
  write('package.json', JSON.stringify({ name: 'root', private: true }));
  write(
    'packages/node/package.json',
    JSON.stringify({ name, version, private: false }),
  );
  write(
    'packages/ssr-demo/package.json',
    JSON.stringify({
      name: 'demo',
      version,
      private: true,
      dependencies: { [name]: '^1.2.3' },
    }),
  );
  git('add', '.');
  git('commit', '-qm', 'feat: earlier change');
  git('tag', 'v1.2.3');
  return { git, prepare, read, write, name, options };
}

for (const [message, expected] of [
  ['build: change tooling', '1.2.4'],
  ['fix: correct evaluation', '1.2.4'],
  ['feat: add evaluation', '1.3.0'],
  ['fix: remove API\n\nBREAKING CHANGES: remove parameter', '2.0.0'],
  ['feat: change API\n\nBREAKING CHANGE: replace parameter', '2.0.0'],
]) {
  test(message.split('\n')[0], (t) => {
    const { git, prepare, read, write, name } = fixture(t);
    write('packages/node/index.js', '// change');
    git('add', '.');
    git('commit', '-qm', message);
    const head = git('rev-parse', 'HEAD');
    prepare();
    const demo = JSON.parse(read('packages/ssr-demo/package.json'));
    assert.equal(
      JSON.parse(read('packages/node/package.json')).version,
      expected,
    );
    assert.equal(demo.version, expected);
    assert.equal(demo.dependencies[name], '^' + expected);
    for (const file of [
      'CHANGELOG.md',
      'packages/node/CHANGELOG.md',
      'packages/ssr-demo/CHANGELOG.md',
    ]) {
      const log = read(file);
      assert.ok(log.includes('compare/v1.2.3...v' + expected));
      assert.ok(log.endsWith('Earlier changes.\n'));
      assert.ok(!log.includes('earlier change'));
    }
    assert.match(read('packages/ssr-demo/CHANGELOG.md'), /Version bump only/);
    if (message.startsWith('build:')) {
      for (const file of ['CHANGELOG.md', 'packages/node/CHANGELOG.md']) {
        assert.match(read(file), /build: change tooling/);
        assert.doesNotMatch(read(file), /Version bump only/);
      }
    }
    if (expected === '1.3.0') {
      assert.match(read('packages/node/CHANGELOG.md'), /add evaluation/);
      assert.doesNotMatch(
        read('packages/ssr-demo/CHANGELOG.md'),
        /add evaluation/,
      );
    }
    assert.equal(git('rev-parse', 'HEAD'), head);
    assert.equal(git('tag'), 'v1.2.3');
  });
}

test('rejects an unchanged tag and mismatched versions before writing', (t) => {
  const { git, prepare, read, write } = fixture(t);
  const original = read('CHANGELOG.md');
  assert.throws(prepare, /No changes since/);
  git('commit', '--allow-empty', '-qm', 'fix: change');
  const file = 'packages/ssr-demo/package.json';
  write(file, read(file).replace('1.2.3', '1.2.2'));
  assert.throws(prepare, /latest release tag/);
  assert.equal(read('CHANGELOG.md'), original);
});

test('keeps tooling changes alongside fixes and scopes notes by workspace', (t) => {
  const { git, prepare, read, write } = fixture(t);
  write('workflow.yml', 'update CI');
  git('add', '.');
  git('commit', '-qm', 'ci: update job (#42)');
  write('packages/node/index.js', '// change');
  git('add', '.');
  git('commit', '-qm', 'fix: handle empty keys');
  prepare();
  assert.match(read('CHANGELOG.md'), /ci: update job/);
  assert.doesNotMatch(read('CHANGELOG.md'), /closes/);
  assert.match(read('CHANGELOG.md'), /handle empty keys/);
  assert.doesNotMatch(read('packages/node/CHANGELOG.md'), /update job/);
  assert.match(read('packages/node/CHANGELOG.md'), /handle empty keys/);
  assert.match(read('packages/ssr-demo/CHANGELOG.md'), /Version bump only/);
});

test('only the original run can resume a pushed version from the original source', (t) => {
  const { git, prepare, options, read, write } = fixture(t);
  write('packages/node/index.js', '// sdk');
  git('add', '.');
  git('commit', '-qm', 'fix: handle empty keys');
  const sha = git('rev-parse', 'HEAD');
  const check = (attempt, run = '123', source = sha) => {
    write('output', '');
    execFileSync('bash', [join(__dirname, 'check-release.sh')], {
      ...options,
      env: {
        ...process.env,
        GITHUB_OUTPUT: join(options.cwd, 'output'),
        GITHUB_RUN_ID: run,
        GITHUB_RUN_ATTEMPT: attempt,
        GITHUB_SHA: source,
      },
    });
    return read('output');
  };

  prepare();
  assert.match(check('1'), /tag=v1.2.4\nresume=false/);
  // Simulate the runner's Git history entirely in the disposable repository.
  git(
    'commit',
    '-qam',
    'chore(release): publish v1.2.4',
    '-m',
    'Release-Run: 123',
  );
  git('tag', '-a', 'v1.2.4', '-m', 'v1.2.4');
  git('checkout', '-q', '--detach', sha);
  prepare();
  assert.match(check('2'), /tag=v1.2.4\nresume=true/);
  assert.throws(() => check('1'), /Refusing/);
  assert.throws(() => check('2', '999'), /Refusing/);
  assert.throws(() => check('2', '123', 'wrong'), /Refusing/);
  write('packages/node/index.js', '// modified');
  assert.throws(() => check('2'));
});

test('resume skips upload only for the identical archive and fails closed on registry errors', async () => {
  const alreadyPublished = require('./check-published.cjs');
  const archive = Buffer.from('fixture');
  const integrity =
    'sha512-' +
    require('node:crypto')
      .createHash('sha512')
      .update(archive)
      .digest('base64');
  assert.equal(
    await alreadyPublished(new Response(null, { status: 404 }), archive),
    false,
  );
  assert.equal(
    await alreadyPublished(Response.json({ dist: { integrity } }), archive),
    true,
  );
  await assert.rejects(
    alreadyPublished(
      Response.json({ dist: { integrity } }),
      Buffer.from('different'),
    ),
    /differs/,
  );
  await assert.rejects(
    alreadyPublished(new Response(null, { status: 503 }), archive),
    /lookup failed/,
  );
});
