import * as vscode from 'vscode';
import { expect } from '../helper';
import { createFixGateMiddleware } from '../../automaticFixes';
import type { DiagnosticsMode } from '../../diagnosticsMode';

const uri = vscode.Uri.file('/workspace/gate.md');
const document = { uri } as vscode.TextDocument;
const token = new vscode.CancellationTokenSource().token;
const range = new vscode.Range(0, 0, 1, 0);
const options: vscode.FormattingOptions = { tabSize: 2, insertSpaces: true };
const edit = vscode.TextEdit.insert(new vscode.Position(0, 0), 'x');

function action(title: string, kind: vscode.CodeActionKind): vscode.CodeAction {
  return new vscode.CodeAction(title, kind);
}

const quickFix = action('Fix: trailing spaces', vscode.CodeActionKind.QuickFix);
const ignore = action('Ignore MD009 for this line', vscode.CodeActionKind.QuickFix);
const fixAll = action('Fix all rumdl issues', vscode.CodeActionKind.SourceFixAll.append('rumdl'));
const serverActions = [quickFix, ignore, fixAll];

function context(
  triggerKind: vscode.CodeActionTriggerKind,
  only?: vscode.CodeActionKind
): vscode.CodeActionContext {
  return { diagnostics: [], triggerKind, only };
}

/** Quick Fix, the hover and the Source Action menu. */
const invoked = context(vscode.CodeActionTriggerKind.Invoke);
/** The lightbulb. */
const lightbulb = context(vscode.CodeActionTriggerKind.Automatic);
/** `editor.codeActionsOnSave` with `"quickfix": "explicit"`. */
const onSave = context(vscode.CodeActionTriggerKind.Automatic, vscode.CodeActionKind.QuickFix);

/** A server answer that arrives only when released, and records whether it was asked. */
function deferred<T>(value: T) {
  let release!: () => void;
  const answer = new Promise<T>(resolve => (release = () => resolve(value)));
  const state = { asked: false };
  return {
    state,
    release,
    next: () => {
      state.asked = true;
      return answer;
    },
  };
}

/** Let promise callbacks queued so far run. */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

suite('Automatic Fix Gate', () => {
  let mode: DiagnosticsMode;
  let settling: Promise<void> = Promise.resolve();
  const gate = createFixGateMiddleware({
    isOff: () => mode === 'off',
    settle: () => settling,
    allowsAutomaticFixes: () => mode === 'on',
  });

  async function codeActions(requestContext: vscode.CodeActionContext) {
    const server = deferred(serverActions);
    const result = gate.provideCodeActions(document, range, requestContext, token, server.next);
    server.release();
    return { actions: await result, asked: server.state.asked };
  }

  test('with diagnostics on, every action passes, including on save', async () => {
    mode = 'on';
    for (const requestContext of [invoked, lightbulb, onSave]) {
      expect((await codeActions(requestContext)).actions).to.deep.equal(serverActions);
    }
  });

  test('quiet keeps the quick fixes a user picks and drops source.fixAll', async () => {
    mode = 'quiet';
    for (const requestContext of [invoked, lightbulb]) {
      expect((await codeActions(requestContext)).actions).to.deep.equal([quickFix, ignore]);
    }
  });

  test('quiet gives nothing to actions VS Code applies on save, without asking the server', async () => {
    mode = 'quiet';
    for (const kind of [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.SourceFixAll]) {
      const result = await codeActions(context(vscode.CodeActionTriggerKind.Automatic, kind));
      expect(result).to.deep.equal({ actions: [], asked: false });
    }
  });

  test('off gives no actions at all, without asking the server', async () => {
    mode = 'off';
    for (const requestContext of [invoked, lightbulb, onSave]) {
      expect(await codeActions(requestContext)).to.deep.equal({ actions: [], asked: false });
    }
  });

  test('code actions follow a mode change that happens while the server answers', async () => {
    const cases: [DiagnosticsMode, DiagnosticsMode, vscode.CodeActionContext, unknown[]][] = [
      ['on', 'quiet', invoked, [quickFix, ignore]],
      ['on', 'quiet', onSave, []],
      ['on', 'off', invoked, []],
      ['quiet', 'off', invoked, []],
      ['quiet', 'on', invoked, serverActions],
    ];
    for (const [before, after, requestContext, expected] of cases) {
      mode = before;
      const server = deferred(serverActions);
      const result = gate.provideCodeActions(document, range, requestContext, token, server.next);
      mode = after;
      server.release();
      expect(await result, `${before} -> ${after}`).to.deep.equal(expected);
    }
  });

  const editRequests: [string, (next: () => Promise<vscode.TextEdit[]>) => unknown][] = [
    [
      'fix-on-save',
      next => gate.willSaveWaitUntil({ document } as vscode.TextDocumentWillSaveEvent, next),
    ],
    ['formatting', next => gate.provideDocumentFormattingEdits(document, options, token, next)],
    [
      'range formatting',
      next => gate.provideDocumentRangeFormattingEdits(document, range, options, token, next),
    ],
    [
      'ranges formatting',
      next => gate.provideDocumentRangesFormattingEdits(document, [range], options, token, next),
    ],
  ];

  for (const [name, request] of editRequests) {
    test(`${name} edits only with diagnostics on, checked again when the server answers`, async () => {
      for (const [before, after, expected] of [
        ['on', 'on', [edit]],
        ['quiet', 'quiet', []],
        ['off', 'off', []],
        ['on', 'quiet', []],
        ['on', 'off', []],
      ] as [DiagnosticsMode, DiagnosticsMode, vscode.TextEdit[]][]) {
        mode = before;
        const server = deferred([edit]);
        const result = request(server.next);
        await flush();
        mode = after;
        server.release();
        expect(await result, `${before} -> ${after}`).to.deep.equal(expected);
        expect(server.state.asked, `${before} asks the server`).to.equal(before === 'on');
      }
    });

    test(`${name} waits until the mode is known before asking the server`, async () => {
      let settle!: () => void;
      settling = new Promise(resolve => (settle = resolve));
      try {
        mode = 'on';
        const server = deferred([edit]);
        const result = request(server.next);
        await flush();
        expect(server.state.asked, 'asked before the mode was known').to.equal(false);
        // The answer that settles the mode turns diagnostics off.
        mode = 'off';
        settle();
        server.release();
        expect(await result).to.deep.equal([]);
        expect(server.state.asked).to.equal(false);
      } finally {
        settling = Promise.resolve();
      }
    });

    test(`${name} waits for a lookup that started while the server answered`, async () => {
      mode = 'on';
      const server = deferred([edit]);
      const result = request(server.next);
      await flush();
      expect(server.state.asked).to.equal(true);
      // A setting change asks the server for this document's config meanwhile.
      let settle!: () => void;
      settling = new Promise(resolve => (settle = resolve));
      try {
        server.release();
        await flush();
        // The answer turns diagnostics off; the edits must not be applied.
        mode = 'off';
        settle();
        expect(await result).to.deep.equal([]);
      } finally {
        settling = Promise.resolve();
      }
    });
  }

  test('code actions wait for a lookup that started while the server answered', async () => {
    mode = 'on';
    const server = deferred(serverActions);
    const result = gate.provideCodeActions(document, range, onSave, token, server.next);
    await flush();
    expect(server.state.asked).to.equal(true);
    let settle!: () => void;
    settling = new Promise(resolve => (settle = resolve));
    try {
      server.release();
      await flush();
      mode = 'quiet';
      settle();
      expect(await result).to.deep.equal([]);
    } finally {
      settling = Promise.resolve();
    }
  });

  test('code actions wait until the mode is known', async () => {
    let settle!: () => void;
    settling = new Promise(resolve => (settle = resolve));
    try {
      mode = 'on';
      const server = deferred(serverActions);
      const result = gate.provideCodeActions(document, range, onSave, token, server.next);
      await flush();
      expect(server.state.asked, 'asked before the mode was known').to.equal(false);
      mode = 'quiet';
      settle();
      server.release();
      expect(await result).to.deep.equal([]);
      expect(server.state.asked).to.equal(false);
    } finally {
      settling = Promise.resolve();
    }
  });
});
