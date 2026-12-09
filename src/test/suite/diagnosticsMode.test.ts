import * as vscode from 'vscode';
import { expect } from '../helper';
import {
  DiagnosticsModeStore,
  describeDiagnosticsMode,
  isDiagnosticsModeChoice,
  resolveDiagnosticsMode,
} from '../../diagnosticsMode';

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

suite('Diagnostics Mode Tests', () => {
  const file = vscode.Uri.file('/workspace/README.md');
  const other = vscode.Uri.file('/workspace/CHANGELOG.md');
  const untitled = vscode.Uri.parse('untitled:Untitled-1');

  test('resolves to on by default', () => {
    expect(resolveDiagnosticsMode(undefined, undefined)).to.deep.equal({
      mode: 'on',
      source: 'default',
    });
  });

  test('a file choice beats the workspace choice', () => {
    expect(resolveDiagnosticsMode('on', 'off')).to.deep.equal({ mode: 'on', source: 'file' });
    expect(resolveDiagnosticsMode(undefined, 'off')).to.deep.equal({
      mode: 'off',
      source: 'workspace',
    });
  });

  test('describes where the mode comes from', () => {
    expect(describeDiagnosticsMode({ mode: 'off', source: 'workspace' })).to.equal(
      'Off for this workspace (not saved to files)'
    );
    expect(describeDiagnosticsMode({ mode: 'quiet', source: 'file' })).to.equal(
      'Quiet for this file (not saved to files)'
    );
    expect(describeDiagnosticsMode({ mode: 'on', source: 'default' })).to.equal('On');
  });

  test('only diagnostics on allow automatic fixes', async () => {
    const store = new DiagnosticsModeStore(new MemoryMemento());
    expect(store.allowsAutomaticFixes(file)).to.equal(true);
    await store.setFileMode(file, 'quiet');
    expect(store.allowsAutomaticFixes(file)).to.equal(false);
    expect(store.isOff(file)).to.equal(false);
    await store.setFileMode(file, 'off');
    expect(store.allowsAutomaticFixes(file)).to.equal(false);
    store.dispose();
  });

  test('accepts only known command arguments', () => {
    expect(isDiagnosticsModeChoice('off')).to.equal(true);
    expect(isDiagnosticsModeChoice('auto')).to.equal(true);
    expect(isDiagnosticsModeChoice('quiet')).to.equal(true);
    expect(isDiagnosticsModeChoice('loud')).to.equal(false);
    expect(isDiagnosticsModeChoice(undefined)).to.equal(false);
  });

  test('stores file and workspace choices in workspace state', async () => {
    const state = new MemoryMemento();
    const store = new DiagnosticsModeStore(state);

    await store.setWorkspaceMode('off');
    await store.setFileMode(file, 'on');

    expect(store.resolve(file)).to.deep.equal({ mode: 'on', source: 'file' });
    expect(store.resolve(other)).to.deep.equal({ mode: 'off', source: 'workspace' });

    // A new store over the same state sees the same choices, as after a restart.
    const reopened = new DiagnosticsModeStore(state);
    expect(reopened.isOff(other)).to.equal(true);
    expect(reopened.isOff(file)).to.equal(false);
    store.dispose();
    reopened.dispose();
  });

  test('auto clears a choice', async () => {
    const state = new MemoryMemento();
    const store = new DiagnosticsModeStore(state);

    await store.setFileMode(file, 'off');
    await store.setFileMode(file, 'auto');
    await store.setWorkspaceMode('off');
    await store.setWorkspaceMode('auto');

    expect(store.resolve(file).source).to.equal('default');
    expect(state.keys()).to.deep.equal([]);
    store.dispose();
  });

  test('keeps untitled documents in memory only', async () => {
    const state = new MemoryMemento();
    const store = new DiagnosticsModeStore(state);

    await store.setFileMode(untitled, 'off');

    expect(store.isOff(untitled)).to.equal(true);
    expect(state.keys()).to.deep.equal([]);
    store.dispose();
  });

  test('reset clears every choice and notifies listeners', async () => {
    const store = new DiagnosticsModeStore(new MemoryMemento());
    let changes = 0;
    store.onDidChange(() => changes++);

    await store.setWorkspaceMode('off');
    await store.setFileMode(file, 'off');
    await store.setFileMode(untitled, 'off');
    await store.reset();

    expect(store.resolve(file).source).to.equal('default');
    expect(store.resolve(untitled).source).to.equal('default');
    expect(changes).to.equal(4);
    store.dispose();
  });
});
