import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bundledVersion, compareVersions, refreshCandidate } from './refresh-release-pr.mjs';

test('release versions compare numerically, not lexically', () => {
  assert.equal(compareVersions('0.3.11', '0.3.9'), 1);
  assert.equal(compareVersions('0.3.9', '0.3.11'), -1);
  assert.equal(compareVersions('0.3.11', '0.3.11'), 0);
  assert.throws(() => compareVersions('latest', '0.3.11'));
  assert.equal(bundledVersion("const RUMDL_VERSION = '0.3.11'; // pin"), '0.3.11');
});

test('a newer tested candidate fast-forwards a current-base bot PR only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-pr-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    git('init', '-q');
    git('config', 'user.name', 'github-actions[bot]');
    git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
    git('config', 'commit.gpgsign', 'false');
    mkdirSync(join(dir, 'scripts'));
    const write = (file, text) => writeFileSync(join(dir, file), text);
    const bundle = (version) => write('scripts/download-rumdl.js', `const RUMDL_VERSION = '${version}';\n`);
    const commit = (message) => {
      git('add', 'scripts/download-rumdl.js', 'package.json', 'CHANGELOG.md', 'other.txt');
      git('commit', '-qm', message);
      return git('rev-parse', 'HEAD');
    };
    bundle('0.3.5');
    write('package.json', '{"version":"0.2.3"}');
    write('CHANGELOG.md', 'old release\n');
    write('other.txt', 'user content');
    const base = commit('base');
    bundle('0.3.9');
    write('package.json', '{"version":"0.2.4"}');
    write('CHANGELOG.md', 'rumdl 0.3.9\n');
    const pending = commit('old candidate');
    git('switch', '--detach', base);
    bundle('0.3.11');
    write('package.json', '{"version":"0.2.4"}');
    write('CHANGELOG.md', 'rumdl 0.3.11\n');
    const candidate = commit('new candidate');

    const refresh = refreshCandidate(base, pending, candidate, git);
    assert.equal(git('rev-parse', `${refresh}^`), pending);
    assert.equal(git('rev-parse', `${refresh}^{tree}`), git('rev-parse', `${candidate}^{tree}`));
    assert.throws(() => refreshCandidate(base, candidate, pending, git), /increase/);
    assert.throws(() => refreshCandidate(candidate, pending, candidate, git), /current main/);

    write('other.txt', 'different user content');
    const different = commit('unrelated change');
    assert.throws(() => refreshCandidate(base, pending, different, git), /outside generated files/);

    git('switch', '--detach', candidate);
    git('config', 'user.email', 'human@example.test');
    bundle('0.3.12');
    const human = commit('manual change');
    assert.throws(() => refreshCandidate(base, pending, human, git), /non-bot commits/);

    git('switch', '--detach', pending);
    write('CHANGELOG.md', 'maintainer-edited changelog');
    git('add', 'CHANGELOG.md');
    git('commit', '--amend', '--no-edit', '-q');
    const amendedPending = git('rev-parse', 'HEAD');
    assert.equal(git('show', '-s', '--format=%ae', amendedPending), '41898282+github-actions[bot]@users.noreply.github.com');
    assert.throws(() => refreshCandidate(base, amendedPending, candidate, git), /non-bot commits/);

    git('switch', '--detach', base);
    git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
    write('other.txt', 'new main content');
    const newMain = commit('main advanced');
    bundle('0.3.9');
    write('package.json', '{"version":"0.2.4"}');
    write('CHANGELOG.md', 'rumdl 0.3.9');
    const currentPending = commit('current pending');
    assert.throws(() => refreshCandidate(newMain, currentPending, candidate, git), /current main/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
