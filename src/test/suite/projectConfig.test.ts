import * as vscode from 'vscode';
import { expect, getDocumentPath } from '../helper';
import {
  ConfigInfo,
  ConfigInfoQuery,
  ProjectConfigCache,
  hasProjectConfig,
} from '../../projectConfig';
import {
  DiagnosticsMode,
  DiagnosticsModeStore,
  describeDiagnosticsMode,
} from '../../diagnosticsMode';

const SETTING = 'diagnostics.withoutProjectConfig';

async function setWithoutProjectConfig(mode: DiagnosticsMode | undefined): Promise<void> {
  await vscode.workspace
    .getConfiguration('rumdl')
    .update(SETTING, mode, vscode.ConfigurationTarget.Workspace);
}

/** An in-memory stand-in for `ExtensionContext.workspaceState`. */
class MemoryMemento implements vscode.Memento {
  private readonly values = new Map<string, unknown>();

  keys(): readonly string[] {
    return [...this.values.keys()];
  }

  get<T>(key: string, defaultValue?: T): T | undefined {
    return this.values.has(key) ? (this.values.get(key) as T) : defaultValue;
  }

  update(key: string, value: unknown): Thenable<void> {
    if (value === undefined) {
      this.values.delete(key);
    } else {
      this.values.set(key, value);
    }
    return Promise.resolve();
  }
}

/**
 * A server stand-in: answers per document from `answers`, counts what it is
 * asked, and holds its answers while `hold` is set.
 */
class FakeServer {
  public readonly answers = new Map<string, ConfigInfo | undefined>();
  public readonly asked: string[] = [];
  private held: (() => void)[] = [];
  public hold = false;

  public readonly query: ConfigInfoQuery = async uri => {
    this.asked.push(uri.toString());
    if (this.hold) {
      await new Promise<void>(resolve => this.held.push(resolve));
    }
    return this.answers.get(uri.toString());
  };

  /** Let only the newest held answer through. */
  public releaseNewest(): void {
    this.held.pop()?.();
  }

  /** Let only the oldest held answer through. */
  public releaseOldest(): void {
    this.held.shift()?.();
  }

  public release(): void {
    this.hold = false;
    const held = this.held;
    this.held = [];
    held.forEach(resolve => resolve());
  }
}

/** Let promise callbacks queued so far run. */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

suite('Project Config Tests', () => {
  const readme = vscode.Uri.file(getDocumentPath('no-project-config-readme.md'));
  const notes = vscode.Uri.file(getDocumentPath('no-project-config-notes.md'));
  let cache: ProjectConfigCache;
  let server: FakeServer;
  let changes: number;
  let changeListener: vscode.Disposable;

  setup(async () => {
    await setWithoutProjectConfig('quiet');
    cache = new ProjectConfigCache();
    server = new FakeServer();
    cache.attach(server.query);
    changes = 0;
    changeListener = cache.onDidChange(() => changes++);
  });

  teardown(async () => {
    server.release();
    changeListener.dispose();
    cache.dispose();
    await setWithoutProjectConfig(undefined);
  });

  test('only a user config alone or no config file lack a project config', () => {
    expect(hasProjectConfig(undefined), 'no answer').to.equal(true);
    for (const kind of ['explicit', 'project', 'markdownlint', 'unknown'] as const) {
      expect(hasProjectConfig({ kind }), kind).to.equal(true);
    }
    for (const kind of ['user', 'none'] as const) {
      expect(hasProjectConfig({ kind }), kind).to.equal(false);
    }
  });

  test('a document without a project config gets the setting, with the reason', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    server.answers.set(notes.toString(), { kind: 'user', path: '/home/u/.rumdl.toml' });
    await cache.settle(readme);
    await cache.settle(notes);

    expect(cache.modeFor(readme)).to.deep.equal({
      mode: 'quiet',
      reason: 'no rumdl or markdownlint config applies to this file',
    });
    expect(cache.modeFor(notes)).to.deep.equal({
      mode: 'quiet',
      reason: 'only your user-level rumdl config applies to this file',
    });
    expect(changes).to.equal(2);
  });

  test('a configured document, or one without an answer, keeps its diagnostics', async () => {
    server.answers.set(readme.toString(), { kind: 'markdownlint', path: '/p/.markdownlint.json' });
    // `notes` has no answer: an older server, or a failed request.
    await cache.settle(readme);
    await cache.settle(notes);

    expect(cache.modeFor(readme)).to.equal(undefined);
    expect(cache.modeFor(notes)).to.equal(undefined);
    expect(changes, 'nothing about the mode changed').to.equal(0);
  });

  test('the server is asked once per document', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    server.hold = true;
    const first = cache.settle(readme);
    const second = cache.settle(readme);
    await flush();
    server.release();
    await Promise.all([first, second]);
    await cache.settle(readme);

    expect(server.asked).to.deep.equal([readme.toString()]);
  });

  test('with the setting on, the server is not asked', async () => {
    await setWithoutProjectConfig('on');
    server.answers.set(readme.toString(), { kind: 'none' });
    await cache.settle(readme);

    expect(server.asked).to.deep.equal([]);
    expect(cache.modeFor(readme)).to.equal(undefined);
  });

  test('turning the setting back on restores diagnostics, and changing it notifies', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    await cache.settle(readme);
    const before = changes;

    await setWithoutProjectConfig('on');
    expect(cache.modeFor(readme)).to.equal(undefined);
    expect(changes).to.be.greaterThan(before);

    await setWithoutProjectConfig('off');
    expect(cache.modeFor(readme)?.mode).to.equal('off');
  });

  test('a config change asks again and keeps the old answer until the new one arrives', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    await cache.settle(readme);
    const before = changes;

    server.answers.set(readme.toString(), { kind: 'project', path: '/p/.rumdl.toml' });
    server.hold = true;
    const refreshed = cache.refresh();
    await flush();
    expect(cache.modeFor(readme)?.mode, 'the old answer while asking').to.equal('quiet');

    server.release();
    await refreshed;
    expect(cache.modeFor(readme)).to.equal(undefined);
    expect(changes).to.equal(before + 1);
    expect(server.asked).to.deep.equal([readme.toString(), readme.toString()]);
  });

  test('a config change while a document is first looked up gives the waiter the new answer', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    server.hold = true;
    // What the waiter sees when it resumes, before anything else runs.
    const waiting = cache.settle(readme).then(() => cache.get(readme));
    await flush();
    // The configuration changes before the first answer arrives.
    server.answers.set(readme.toString(), { kind: 'project', path: '/p/.rumdl.toml' });
    const refreshed = cache.refresh();
    await flush();
    // The answer for the old configuration arrives first, and alone.
    server.releaseOldest();
    await flush();
    server.release();
    const [seen] = await Promise.all([waiting, refreshed]);

    expect(seen, 'the answer the waiter resumed with').to.deep.equal({
      kind: 'project',
      path: '/p/.rumdl.toml',
    });
    expect(server.asked).to.deep.equal([readme.toString(), readme.toString()]);
    expect(cache.modeFor(readme)).to.equal(undefined);
  });

  test('a document known before a config change waits for the new answer', async () => {
    server.answers.set(readme.toString(), { kind: 'project', path: '/p/.rumdl.toml' });
    await cache.settle(readme);

    server.answers.set(readme.toString(), { kind: 'none' });
    server.hold = true;
    const refreshed = cache.refresh();
    await flush();
    let settled = false;
    const waiting = cache.settle(readme).then(() => (settled = true));
    await flush();
    expect(settled, 'settled on the answer the change replaced').to.equal(false);

    server.release();
    await Promise.all([waiting, refreshed]);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');
  });

  test('a waiter moves on when its lookup is replaced, without waiting for the old answer', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    server.hold = true;
    const waiting = cache.settle(readme);
    await flush();
    const refreshed = cache.refresh();
    await flush();
    // Only the replacement answers; the first request never does.
    server.releaseNewest();
    await Promise.all([waiting, refreshed]);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');
  });

  test('closing a document ends a lookup for it without asking again', async function () {
    this.timeout(10000);
    const document = await vscode.workspace.openTextDocument({
      language: 'markdown',
      content: '# Closed while asking\n',
    });
    await vscode.window.showTextDocument(document);
    server.hold = true;
    const waiting = cache.settle(document.uri);
    await flush();
    const closed = new Promise<void>(resolve => {
      const listener = vscode.workspace.onDidCloseTextDocument(event => {
        if (event.uri.toString() === document.uri.toString()) {
          listener.dispose();
          resolve();
        }
      });
    });
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    await closed;
    server.release();
    await waiting;

    expect(server.asked).to.deep.equal([document.uri.toString()]);
    await cache.refresh();
    expect(server.asked, 'a refresh asks only about open documents').to.have.length(1);
  });

  test('a server that finishes starting after a newer one started is not used', async () => {
    const older = new FakeServer();
    const newer = new FakeServer();
    older.answers.set(readme.toString(), { kind: 'project', path: '/p/.rumdl.toml' });
    newer.answers.set(readme.toString(), { kind: 'none' });
    cache.connect(older.query);
    cache.connect(newer.query);
    cache.ready(newer.query, true);
    cache.ready(older.query, true);
    await cache.settle(readme);

    expect(older.asked).to.deep.equal([]);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');
  });

  test('a lookup made while the server starts waits for it to be attached', async () => {
    cache.attach(undefined);
    const next = new FakeServer();
    next.answers.set(readme.toString(), { kind: 'none' });
    cache.connect(next.query);
    let settled = false;
    const waiting = cache.settle(readme).then(() => (settled = true));
    await flush();
    expect(settled, 'settled before the server could answer').to.equal(false);

    cache.ready(next.query, true);
    await waiting;
    expect(next.asked).to.deep.equal([readme.toString()]);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');
  });

  test('a lookup made while the server starts ends when it cannot answer', async () => {
    cache.attach(undefined);
    const next = new FakeServer();
    cache.connect(next.query);
    const waiting = cache.settle(readme);
    await flush();
    // The client stopped before the server initialized.
    cache.detach(next.query);
    await waiting;
    expect(next.asked).to.deep.equal([]);
    expect(cache.modeFor(readme)).to.equal(undefined);
  });

  test('the client a restart replaced cannot end its successor starting', async () => {
    const next = new FakeServer();
    next.answers.set(readme.toString(), { kind: 'none' });
    cache.connect(next.query);
    // The old client is cleaned up while the new one is still starting.
    cache.detach(server.query);
    let settled = false;
    const waiting = cache.settle(readme).then(() => (settled = true));
    await flush();
    expect(settled, 'settled before the new server could answer').to.equal(false);

    cache.ready(next.query, true);
    await waiting;
    expect(server.asked, 'the stopped server').to.deep.equal([]);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');
  });

  test('a setting change wakes a waiter that no longer needs the answer', async () => {
    server.hold = true;
    const waiting = cache.settle(readme);
    await flush();
    const started = Date.now();
    await setWithoutProjectConfig('on');
    await waiting;
    expect(Date.now() - started, 'woken, not timed out').to.be.below(1000);
    expect(server.asked).to.deep.equal([readme.toString()]);
  });

  test('a server that does not answer holds nobody up for long', async function () {
    this.timeout(15000);
    server.hold = true;
    const started = Date.now();
    await cache.settle(readme);
    const waited = Date.now() - started;
    expect(waited).to.be.within(4000, 8000);
    expect(cache.modeFor(readme), 'no answer keeps diagnostics').to.equal(undefined);
  });

  test('an answer the server is slow to replace stops counting at the deadline', async function () {
    this.timeout(15000);
    server.answers.set(readme.toString(), { kind: 'none' });
    await cache.settle(readme);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');

    // A project config is added, and the server is slow to say so.
    server.answers.set(readme.toString(), { kind: 'project', path: '/p/.rumdl.toml' });
    server.hold = true;
    const refreshed = cache.refresh();
    await cache.settle(readme);
    expect(cache.modeFor(readme), 'the replaced answer after the deadline').to.equal(undefined);

    server.release();
    await refreshed;
    expect(cache.get(readme)?.kind).to.equal('project');
  });

  test('disposing the cache ends a wait for a starting server', async () => {
    cache.attach(undefined);
    cache.connect(new FakeServer().query);
    const waiting = cache.settle(readme);
    await flush();
    const started = Date.now();
    cache.dispose();
    await waiting;
    expect(Date.now() - started, 'ended, not timed out').to.be.below(1000);
  });

  test('a choice for the file or the workspace needs no answer', async () => {
    const store = new DiagnosticsModeStore(new MemoryMemento(), cache);
    try {
      server.hold = true;
      await store.setWorkspaceMode('on');
      await store.settle(readme);
      expect(server.asked, 'asked despite the workspace choice').to.deep.equal([]);

      // Control: without a choice the store does ask.
      await store.setWorkspaceMode('auto');
      const waiting = store.settle(readme);
      await flush();
      expect(server.asked).to.deep.equal([readme.toString()]);
      server.release();
      await waiting;
    } finally {
      store.dispose();
    }
  });

  test('a new server drops every answer, and a late answer from the old one is not kept', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    await cache.settle(readme);
    server.answers.set(notes.toString(), { kind: 'none' });
    server.hold = true;
    const late = cache.settle(notes);
    await flush();
    const before = changes;

    const next = new FakeServer();
    cache.attach(next.query);
    expect(changes, 'a document lost its automatic mode').to.equal(before + 1);
    expect(cache.modeFor(readme)).to.equal(undefined);

    server.release();
    await late;
    expect(cache.get(notes), 'the old server answered after the switch').to.equal(undefined);
    expect(next.asked, 'the waiter asked the new server').to.deep.equal([notes.toString()]);

    next.answers.set(readme.toString(), { kind: 'project', path: '/p/.rumdl.toml' });
    await cache.settle(readme);
    expect(next.asked).to.deep.equal([notes.toString(), readme.toString()]);
    expect(cache.modeFor(readme)).to.equal(undefined);
  });

  test('the client a restart replaced cannot detach its successor', async () => {
    const next = new FakeServer();
    next.answers.set(readme.toString(), { kind: 'none' });
    cache.attach(next.query);
    // The old client is cleaned up after the new one started.
    cache.detach(server.query);
    await cache.settle(readme);
    expect(next.asked, 'the new server is still asked').to.deep.equal([readme.toString()]);
    expect(cache.modeFor(readme)?.mode).to.equal('quiet');

    // Control: the current client does detach.
    cache.detach(next.query);
    expect(cache.modeFor(readme)).to.equal(undefined);
  });

  test('without a server that reports config sources, nothing is asked', async () => {
    cache.attach(undefined);
    await cache.settle(readme);
    expect(server.asked).to.deep.equal([]);
    expect(cache.modeFor(readme)).to.equal(undefined);
  });

  test('a choice for the file or the workspace beats the automatic mode', async () => {
    server.answers.set(readme.toString(), { kind: 'none' });
    const store = new DiagnosticsModeStore(new MemoryMemento(), cache);
    let storeChanges = 0;
    const listener = store.onDidChange(() => storeChanges++);
    try {
      await cache.settle(readme);
      expect(storeChanges, 'the answer reached the store').to.equal(1);
      const automatic = store.resolve(readme);
      expect(automatic).to.deep.include({ mode: 'quiet', source: 'noProjectConfig' });
      expect(describeDiagnosticsMode(automatic)).to.equal(
        'Quiet, because no rumdl or markdownlint config applies to this file'
      );
      expect(store.allowsAutomaticFixes(readme)).to.equal(false);

      await store.setWorkspaceMode('on');
      expect(store.resolve(readme)).to.deep.equal({ mode: 'on', source: 'workspace' });
      await store.setFileMode(readme, 'off');
      expect(store.resolve(readme)).to.deep.equal({ mode: 'off', source: 'file' });
    } finally {
      listener.dispose();
      store.dispose();
    }
  });
});
