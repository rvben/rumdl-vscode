import * as fs from 'fs/promises';
import * as vscode from 'vscode';
import {
  activateExtension,
  closeAllEditors,
  expect,
  getDocumentPath,
  getLanguageClient,
  getStatusBar,
  sleep,
  waitForLanguageServer,
} from '../helper';
import { findRumdlFixAllAction, RUMDL_FIX_ALL_KIND } from '../../commands';
import { WorkspaceUtils } from '../../utils/workspace';

function rumdlDiagnostics(uri: vscode.Uri): vscode.Diagnostic[] {
  return vscode.languages.getDiagnostics(uri);
}

/** Titles of the code actions rumdl offers: quick fixes, ignores and Fix All. */
function rumdlActionTitles(actions: vscode.CodeAction[] | undefined): string[] {
  return (actions ?? [])
    .map(action => action.title)
    .filter(
      title => title.startsWith('Fix: ') || title.startsWith('Ignore ') || title.includes('rumdl')
    );
}

/**
 * The rumdl code action titles for the whole document. VS Code can cancel a
 * code action request shortly after a file is opened, so a cancelled request
 * is asked again rather than failing the test.
 */
async function codeActionTitles(
  document: vscode.TextDocument,
  kind?: vscode.CodeActionKind
): Promise<string[]> {
  const range = new vscode.Range(0, 0, document.lineCount, 0);
  for (let attempt = 1; ; attempt++) {
    try {
      return rumdlActionTitles(
        await vscode.commands.executeCommand<vscode.CodeAction[]>(
          'vscode.executeCodeActionProvider',
          document.uri,
          range,
          kind?.value
        )
      );
    } catch (error) {
      if (attempt >= 5 || (error as Error).message !== 'Canceled') {
        throw error;
      }
      await sleep(200);
    }
  }
}

/** Titles of the rumdl actions offered when only `source.fixAll` is asked for. */
function fixAllTitles(document: vscode.TextDocument): Promise<string[]> {
  return codeActionTitles(document, vscode.CodeActionKind.SourceFixAll);
}

function diagnosticCodes(uri: vscode.Uri): string[] {
  return rumdlDiagnostics(uri).map(diagnostic => {
    const code = diagnostic.code;
    return String(typeof code === 'object' && code !== null ? code.value : code);
  });
}

async function rangeFormattingEdits(document: vscode.TextDocument): Promise<vscode.TextEdit[]> {
  return (
    (await vscode.commands.executeCommand<vscode.TextEdit[]>(
      'vscode.executeFormatRangeProvider',
      document.uri,
      new vscode.Range(0, 0, document.lineCount, 0),
      { tabSize: 2, insertSpaces: true }
    )) ?? []
  );
}

async function formattingEdits(uri: vscode.Uri): Promise<vscode.TextEdit[]> {
  return (
    (await vscode.commands.executeCommand<vscode.TextEdit[]>(
      'vscode.executeFormatDocumentProvider',
      uri,
      { tabSize: 2, insertSpaces: true }
    )) ?? []
  );
}

async function waitFor(condition: () => boolean, timeout = 10000): Promise<boolean> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (condition()) {
      return true;
    }
    await sleep(100);
  }
  return condition();
}

/** A Markdown code action provider whose answers wait until released. */
function holdCodeActions() {
  let release = () => {};
  let answer = Promise.resolve();
  let asked = false;
  const provider = vscode.languages.registerCodeActionsProvider(
    { language: 'markdown' },
    {
      provideCodeActions: async () => {
        asked = true;
        await answer;
        return [];
      },
    }
  );
  return {
    get asked() {
      return asked;
    },
    arm() {
      asked = false;
      answer = new Promise<void>(resolve => (release = resolve));
    },
    release: () => release(),
    dispose() {
      release();
      provider.dispose();
    },
  };
}

suite('Diagnostics Mode Integration Tests', () => {
  const fileName = `diagnostics-mode-${process.pid}.md`;
  const uri = vscode.Uri.file(getDocumentPath(fileName));

  suiteSetup(async function () {
    this.timeout(30000);
    await activateExtension();
    await waitForLanguageServer(15000);
  });

  teardown(async () => {
    await vscode.commands.executeCommand('rumdl.resetDiagnosticsMode');
    await closeAllEditors();
    await fs.rm(uri.fsPath, { force: true });
  });

  test('turning a file off hides its diagnostics and fixes, and auto restores them', async function () {
    this.timeout(30000);
    // Trailing spaces (MD009) are reported and auto-fixable.
    await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);

    // Control: with diagnostics on, rumdl offers quick fixes for the line. The
    // server can answer before it has the fixes for a just-opened file, so ask
    // until they come.
    let onTitles: string[] = [];
    const deadline = Date.now() + 10000;
    while (!onTitles.some(title => title.startsWith('Fix: ')) && Date.now() < deadline) {
      onTitles = await codeActionTitles(document);
      if (!onTitles.some(title => title.startsWith('Fix: '))) {
        await sleep(200);
      }
    }
    expect(onTitles.some(title => title.startsWith('Fix: '))).to.equal(true, onTitles.join(', '));

    await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
    expect(await waitFor(() => rumdlDiagnostics(uri).length === 0)).to.equal(true);
    expect(await codeActionTitles(document)).to.deep.equal([]);

    await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
    expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);
  });

  test('formatting leaves a file alone while its diagnostics are off', async function () {
    this.timeout(30000);
    await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);

    // Control: with diagnostics on, formatting removes the trailing spaces.
    expect((await formattingEdits(uri)).length).to.be.greaterThan(0);
    expect((await rangeFormattingEdits(document)).length).to.be.greaterThan(0);

    await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
    expect(await formattingEdits(uri)).to.deep.equal([]);
    expect(await rangeFormattingEdits(document)).to.deep.equal([]);
  });

  test('quiet shows diagnostics as hints and keeps only the quick fixes', async function () {
    this.timeout(30000);
    await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    const statusBar = getStatusBar();
    const isHint = (diagnostic: vscode.Diagnostic) =>
      diagnostic.severity === vscode.DiagnosticSeverity.Hint;

    // Control: with diagnostics on, rumdl reports MD009 above hint level and
    // offers its source.fixAll action.
    expect(await waitFor(() => diagnosticCodes(uri).includes('MD009'))).to.equal(true);
    expect(rumdlDiagnostics(uri).some(isHint)).to.equal(false);
    let onFixAll: string[] = [];
    for (let attempt = 0; onFixAll.length === 0 && attempt < 50; attempt++) {
      onFixAll = await fixAllTitles(document);
      if (onFixAll.length === 0) {
        await sleep(200);
      }
    }
    expect(onFixAll).to.not.deep.equal([]);

    await vscode.commands.executeCommand('rumdl.setFileMode', 'quiet');
    expect(
      await waitFor(
        () => diagnosticCodes(uri).includes('MD009') && rumdlDiagnostics(uri).every(isHint)
      )
    ).to.equal(true);
    const quietTitles = await codeActionTitles(document);
    expect(quietTitles.filter(title => title.startsWith('Fix all'))).to.deep.equal([]);
    // Both kinds of quick fix stay: the fix itself and the ignore comment.
    const quickFixTitles = await codeActionTitles(document, vscode.CodeActionKind.QuickFix);
    for (const prefix of ['Fix: ', 'Ignore ']) {
      expect(quickFixTitles.some(title => title.startsWith(prefix))).to.equal(
        true,
        `${prefix}: ${quickFixTitles.join(', ')}`
      );
    }
    expect(await fixAllTitles(document)).to.deep.equal([]);
    expect(await formattingEdits(uri)).to.deep.equal([]);
    expect(await rangeFormattingEdits(document)).to.deep.equal([]);
    expect(await waitFor(() => statusBar?.text === '$(bell-slash-dot) rumdl')).to.equal(true);

    // The Fix All command declines the file.
    await vscode.commands.executeCommand('rumdl.fixAll');
    expect(document.getText()).to.equal('# Title\n\nTrailing spaces   \n');

    await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
    expect(
      await waitFor(
        () => diagnosticCodes(uri).includes('MD009') && !rumdlDiagnostics(uri).some(isHint)
      )
    ).to.equal(true);
    expect(await waitFor(() => statusBar?.text !== '$(bell-slash-dot) rumdl')).to.equal(true);
  });

  test('an untitled file keeps its choice through a language change', async function () {
    this.timeout(30000);
    const content = '# Title\n\nTrailing spaces   \n';
    let document = await vscode.workspace.openTextDocument({ language: 'markdown', content });
    await vscode.window.showTextDocument(document);
    expect(await waitFor(() => rumdlDiagnostics(document.uri).length > 0)).to.equal(true);
    await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
    expect(await waitFor(() => rumdlDiagnostics(document.uri).length === 0)).to.equal(true);

    document = await vscode.languages.setTextDocumentLanguage(document, 'plaintext');
    document = await vscode.languages.setTextDocumentLanguage(document, 'markdown');
    // Formatting answers at once for the current mode, so a lost choice
    // shows here even before any diagnostics would arrive.
    expect(await formattingEdits(document.uri)).to.deep.equal([]);
    await sleep(2000);
    expect(rumdlDiagnostics(document.uri)).to.deep.equal([]);

    // Control: clearing the choice brings formatting and diagnostics back.
    await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
    expect((await formattingEdits(document.uri)).length).to.be.greaterThan(0);
    expect(await waitFor(() => rumdlDiagnostics(document.uri).length > 0)).to.equal(true);
  });

  test('with lint.run onSave, turning diagnostics back on shows the last save', async function () {
    this.timeout(45000);
    const config = vscode.workspace.getConfiguration('rumdl');
    const original = config.inspect<string>('lint.run')?.globalValue;
    try {
      await config.update('lint.run', 'onSave', vscode.ConfigurationTarget.Global);
      // Configuration changes restart the language client asynchronously.
      await sleep(1000);
      await waitForLanguageServer(15000);

      // Trailing spaces (MD009) at first.
      await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
      const document = await vscode.workspace.openTextDocument(uri);
      const editor = await vscode.window.showTextDocument(document);
      expect(await waitFor(() => diagnosticCodes(uri).includes('MD009'))).to.equal(true);

      // While off, replace the trailing spaces with a closed ATX heading
      // missing its space (MD020) and save, then remove that heading in an
      // unsaved edit: only the saved text has MD020.
      await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
      expect(await waitFor(() => rumdlDiagnostics(uri).length === 0)).to.equal(true);
      await editor.edit(edit =>
        edit.replace(
          new vscode.Range(0, 0, document.lineCount, 0),
          '# Title\n\nTrailing spaces\n\n#Closed#\n'
        )
      );
      expect(await document.save()).to.equal(true);
      await sleep(500);
      await editor.edit(edit => edit.delete(new vscode.Range(3, 0, 5, 0)));
      expect(document.isDirty).to.equal(true);
      expect(document.getText()).to.equal('# Title\n\nTrailing spaces\n');

      // Back on while dirty: the diagnostics are those of the save.
      await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
      expect(await waitFor(() => diagnosticCodes(uri).length > 0)).to.equal(true);
      expect(diagnosticCodes(uri)).to.include('MD020');
      expect(diagnosticCodes(uri)).to.not.include('MD009');
    } finally {
      await config.update('lint.run', original, vscode.ConfigurationTarget.Global);
      await sleep(1000);
      await waitForLanguageServer(15000);
    }
  });

  test('a new untitled file does not inherit the choice for a discarded one', async function () {
    this.timeout(30000);
    const content = '# Title\n\nTrailing spaces   \n';
    const first = await vscode.workspace.openTextDocument({ language: 'markdown', content });
    await vscode.window.showTextDocument(first);
    expect(await waitFor(() => rumdlDiagnostics(first.uri).length > 0)).to.equal(true);
    await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
    expect(await waitFor(() => rumdlDiagnostics(first.uri).length === 0)).to.equal(true);
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');

    const second = await vscode.workspace.openTextDocument({ language: 'markdown', content });
    await vscode.window.showTextDocument(second);
    // VS Code hands the freed name to the new document.
    expect(second.uri.toString()).to.equal(first.uri.toString());
    expect(await waitFor(() => rumdlDiagnostics(second.uri).length > 0)).to.equal(true);
  });

  test('the status bar follows a language change of the active document', async function () {
    this.timeout(30000);
    const document = await vscode.workspace.openTextDocument({
      language: 'plaintext',
      content: '# Title\n',
    });
    await vscode.window.showTextDocument(document);
    const statusBar = getStatusBar();
    expect(statusBar).to.not.equal(undefined);
    expect(await waitFor(() => statusBar?.clickCommand === 'rumdl.showClientLogs')).to.equal(true);

    await vscode.languages.setTextDocumentLanguage(document, 'markdown');
    expect(await waitFor(() => statusBar?.clickCommand === 'rumdl.setFileMode')).to.equal(true);
  });

  for (const workspaceMode of ['off', 'quiet'] as const) {
    test(`Fix All Workspace fixes only files with diagnostics on (workspace ${workspaceMode})`, async function () {
      this.timeout(60000);
      const files = await WorkspaceUtils.findMarkdownFiles();
      expect(files.length).to.be.greaterThan(0);
      const before = new Map<string, string>();
      for (const file of files) {
        before.set(file.fsPath, await fs.readFile(file.fsPath, 'utf8'));
      }
      const isOpen = (file: vscode.Uri) =>
        vscode.workspace.textDocuments.some(doc => doc.uri.toString() === file.toString());
      const closedBefore = files.filter(file => !isOpen(file));
      expect(closedBefore.length).to.be.greaterThan(0);

      try {
        // One file turned on in a workspace turned quiet or off is still fixed.
        await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
        const document = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(document);
        expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);
        await vscode.commands.executeCommand('rumdl.setWorkspaceMode', workspaceMode);
        await vscode.commands.executeCommand('rumdl.setFileMode', 'on');

        await vscode.commands.executeCommand('rumdl.fixAllWorkspace');

        expect(await fs.readFile(uri.fsPath, 'utf8')).to.equal('# Title\n\nTrailing spaces\n');
        expect(closedBefore.filter(isOpen).map(file => file.fsPath)).to.deep.equal([]);
        for (const [fsPath, text] of before) {
          expect(await fs.readFile(fsPath, 'utf8')).to.equal(text, fsPath);
        }
      } finally {
        // The fixtures are shared with other suites; put back anything changed.
        for (const [fsPath, text] of before) {
          if ((await fs.readFile(fsPath, 'utf8')) !== text) {
            await fs.writeFile(fsPath, text);
          }
        }
      }
    });
  }

  for (const mode of ['off', 'quiet'] as const) {
    test(`fix-on-save leaves a file alone while its diagnostics are ${mode}`, async function () {
      this.timeout(45000);
      const config = vscode.workspace.getConfiguration('rumdl');
      const original = config.inspect<boolean>('fixOnSave')?.globalValue;
      const text = '# Title\n\nTrailing spaces   \n';
      try {
        await config.update('fixOnSave', true, vscode.ConfigurationTarget.Global);
        // Configuration changes restart the language client asynchronously.
        await sleep(1000);
        await waitForLanguageServer(15000);

        await fs.writeFile(uri.fsPath, text);
        const document = await vscode.workspace.openTextDocument(uri);
        const editor = await vscode.window.showTextDocument(document);
        expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);

        await vscode.commands.executeCommand('rumdl.setFileMode', mode);
        await editor.edit(edit => edit.insert(new vscode.Position(0, 7), 'A'));
        expect(await document.save()).to.equal(true);
        expect(await fs.readFile(uri.fsPath, 'utf8')).to.equal('# TitleA\n\nTrailing spaces   \n');

        // Control: with diagnostics on again, the same save does fix the file.
        await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
        await editor.edit(edit => edit.insert(new vscode.Position(0, 8), 'B'));
        expect(await document.save()).to.equal(true);
        expect(await fs.readFile(uri.fsPath, 'utf8')).to.equal('# TitleAB\n\nTrailing spaces\n');
      } finally {
        await config.update('fixOnSave', original, vscode.ConfigurationTarget.Global);
        await sleep(1000);
        await waitForLanguageServer(15000);
      }
    });
  }

  // VS Code answers a code action request only once every provider has, so
  // rumdl's fix-all action can pass the gate while diagnostics are on and
  // arrive after the mode changed. A second provider is held open to make
  // that gap; "auto" is the control, where the command does fix the file.
  for (const mode of ['quiet', 'off', 'auto'] as const) {
    test(`Fix All checks the mode once every provider answered (${mode})`, async function () {
      this.timeout(30000);
      const text = '# Title\n\nTrailing spaces   \n';
      await fs.writeFile(uri.fsPath, text);
      const document = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(document);
      expect(await waitFor(() => diagnosticCodes(uri).includes('MD009'))).to.equal(true);
      let onFixAll: string[] = [];
      for (let attempt = 0; onFixAll.length === 0 && attempt < 50; attempt++) {
        onFixAll = await fixAllTitles(document);
        if (onFixAll.length === 0) {
          await sleep(200);
        }
      }
      expect(onFixAll).to.not.deep.equal([]);

      const held = holdCodeActions();
      try {
        // VS Code cancels a code action request when the set of providers
        // changes while it waits, and Fix All then gives up. Wait until a
        // request held as long as the measured one comes through.
        for (let attempt = 1; ; attempt++) {
          held.arm();
          const request = vscode.commands.executeCommand(
            'vscode.executeCodeActionProvider',
            uri,
            new vscode.Range(0, 0, document.lineCount, 0),
            vscode.CodeActionKind.SourceFixAll.value
          );
          expect(await waitFor(() => held.asked)).to.equal(true);
          await sleep(1500);
          held.release();
          try {
            await request;
            break;
          } catch (error) {
            if (attempt >= 5 || (error as Error).message !== 'Canceled') {
              throw error;
            }
          }
        }

        // The mode changes only once rumdl's answer has passed the extension's
        // own gate, so what is left to stop the fix is the command itself.
        const middleware = getLanguageClient()?.getClient()?.clientOptions.middleware;
        const gate = middleware?.provideCodeActions;
        expect(gate).to.be.a('function');
        let rumdlAnswer: (vscode.Command | vscode.CodeAction)[] | null | undefined;
        // Only the command's own request: the lightbulb can ask too.
        middleware!.provideCodeActions = async (...args) => {
          const answer = await gate!(...args);
          if (args[2].only?.value === RUMDL_FIX_ALL_KIND.value) {
            rumdlAnswer = answer;
          }
          return answer;
        };
        try {
          held.arm();
          const command = vscode.commands.executeCommand('rumdl.fixAll');
          expect(await waitFor(() => held.asked && rumdlAnswer !== undefined)).to.equal(true);
          expect(
            findRumdlFixAllAction(rumdlAnswer?.filter(a => a instanceof vscode.CodeAction))
          ).to.not.equal(undefined);
          await vscode.commands.executeCommand('rumdl.setFileMode', mode);
          held.release();
          await command;
        } finally {
          middleware!.provideCodeActions = gate;
        }
      } finally {
        held.dispose();
      }

      expect(document.getText()).to.equal(mode === 'auto' ? '# Title\n\nTrailing spaces\n' : text);
    });
  }

  suite('with editor.codeActionsOnSave', () => {
    const editorConfig = () => vscode.workspace.getConfiguration('editor');
    let original: unknown;
    // A file of its own per test: the document saved by the previous test can
    // still be open, and would be returned before the rewritten file reloads.
    let fileUri: vscode.Uri;

    suiteSetup(() => {
      original = editorConfig().inspect('codeActionsOnSave')?.globalValue;
    });

    // Restored in teardown, which also runs after a timeout, so a hung save
    // cannot leave the setting behind in the test profile for later runs.
    teardown(async () => {
      await editorConfig().update('codeActionsOnSave', original, vscode.ConfigurationTarget.Global);
      await fs.rm(fileUri.fsPath, { force: true });
    });

    for (const kind of ['source.fixAll', 'quickfix']) {
      for (const mode of ['off', 'quiet'] as const) {
        test(`"${kind}" leaves a file alone while its diagnostics are ${mode}`, async function () {
          this.timeout(30000);
          await editorConfig().update(
            'codeActionsOnSave',
            { [kind]: 'explicit' },
            vscode.ConfigurationTarget.Global
          );
          fileUri = vscode.Uri.file(getDocumentPath(`on-save-${kind}-${mode}-${process.pid}.md`));
          await fs.writeFile(fileUri.fsPath, '# Title\n\nTrailing spaces   \n');
          const document = await vscode.workspace.openTextDocument(fileUri);
          const editor = await vscode.window.showTextDocument(document);
          expect(await waitFor(() => diagnosticCodes(fileUri).includes('MD009'))).to.equal(true);

          await vscode.commands.executeCommand('rumdl.setFileMode', mode);
          await editor.edit(edit => edit.insert(new vscode.Position(0, 7), 'A'));
          expect(await document.save()).to.equal(true);
          expect(await fs.readFile(fileUri.fsPath, 'utf8')).to.equal(
            '# TitleA\n\nTrailing spaces   \n'
          );

          if (kind === 'source.fixAll') {
            // Control: with diagnostics on again, the same save fixes the file,
            // so code actions on save do run here. A quickfix save with
            // diagnostics shown above hint level can stall in the test host,
            // so that kind gets no control; the unit tests cover its gate.
            await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
            await editor.edit(edit => edit.insert(new vscode.Position(0, 8), 'B'));
            expect(await document.save()).to.equal(true);
            expect(await fs.readFile(fileUri.fsPath, 'utf8')).to.equal(
              '# TitleAB\n\nTrailing spaces\n'
            );
          }
        });
      }
    }
  });

  test('a file turned on stays on in a workspace turned off', async function () {
    this.timeout(30000);
    await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);

    await vscode.commands.executeCommand('rumdl.setWorkspaceMode', 'off');
    expect(await waitFor(() => rumdlDiagnostics(uri).length === 0)).to.equal(true);

    await vscode.commands.executeCommand('rumdl.setFileMode', 'on');
    expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);
  });
});
