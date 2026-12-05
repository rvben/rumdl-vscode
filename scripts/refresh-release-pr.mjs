import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bot = '41898282+github-actions[bot]@users.noreply.github.com';
const generated = new Set([
  'CHANGELOG.md',
  'schemas/rumdl.schema.json',
  'scripts/download-rumdl.js',
  'src/configSchema.ts',
]);

export function compareVersions(a, b) {
  const parse = (version) => {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid rumdl version');
    return version.split('.').map(BigInt);
  };
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

export function bundledVersion(source) {
  const version = source.match(/^const RUMDL_VERSION = '(\d+\.\d+\.\d+)';/m)?.[1];
  if (!version) throw new Error('Cannot find the bundled rumdl version');
  return version;
}

export function refreshCandidate(base, existing, candidate, git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8' }).trim()) {
  const sha = (ref) => git('rev-parse', ref);
  const existingSha = sha(existing);
  const candidateSha = sha(candidate);
  const baseSha = sha(base);
  // Only replace generated content on an unmodified, current-base bot PR.
  for (const tip of [existingSha, candidateSha]) {
    if (git('merge-base', baseSha, tip) !== baseSha) {
      throw new Error('Release candidate is not based on current main');
    }
    const identities = git('log', '--format=%ae%x00%ce', `${baseSha}..${tip}`).split('\n').filter(Boolean);
    if (identities.length === 0) throw new Error('Release candidate has no commits');
    if (identities.some((identity) => identity !== `${bot}\0${bot}`)) {
      throw new Error('Release candidate contains non-bot commits');
    }
  }
  const changed = git('diff', '--no-renames', '--name-only', existingSha, candidateSha).split('\n').filter(Boolean);
  if (changed.some((path) => !generated.has(path))) {
    throw new Error('Release candidates differ outside generated files');
  }
  const version = bundledVersion(git('show', `${candidateSha}:scripts/download-rumdl.js`));
  const previous = bundledVersion(git('show', `${existingSha}:scripts/download-rumdl.js`));
  if (compareVersions(version, previous) <= 0) {
    throw new Error('Refresh must increase the bundled version');
  }
  // Preserve the already-reviewed branch history. The resulting tree is exactly
  // the newly tested release candidate, and the push must remain a fast-forward.
  return git('commit-tree', `${candidateSha}^{tree}`, '-p', existingSha,
    '-m', `chore: refresh bundled rumdl to v${version}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'compare') {
    console.log(compareVersions(...args));
  } else if (mode === 'bundled') {
    const source = execFileSync('git', ['show', `${args[0]}:scripts/download-rumdl.js`], { encoding: 'utf8' });
    console.log(bundledVersion(source));
  } else if (mode === 'refresh') {
    console.log(refreshCandidate(...args));
  } else {
    throw new Error('Expected compare, bundled, or refresh');
  }
}
