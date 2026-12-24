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
  return { git, prepare, read, write, name };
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
