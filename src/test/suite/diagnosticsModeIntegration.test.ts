import * as fs from 'fs/promises';
import * as vscode from 'vscode';
import {
  activateExtension,
  closeAllEditors,
  expect,
  getDocumentPath,
  getStatusBar,
  sleep,
  waitForLanguageServer,
} from '../helper';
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
async function codeActionTitles(document: vscode.TextDocument): Promise<string[]> {
  const range = new vscode.Range(0, 0, document.lineCount, 0);
  for (let attempt = 1; ; attempt++) {
    try {
      return rumdlActionTitles(
        await vscode.commands.executeCommand<vscode.CodeAction[]>(
          'vscode.executeCodeActionProvider',
          document.uri,
          range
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

  test('Fix All Workspace fixes only files with diagnostics on', async function () {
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
      // One file turned on in a workspace turned off is still fixed.
      await fs.writeFile(uri.fsPath, '# Title\n\nTrailing spaces   \n');
      const document = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(document);
      expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);
      await vscode.commands.executeCommand('rumdl.setWorkspaceMode', 'off');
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

  test('fix-on-save leaves a file alone while its diagnostics are off', async function () {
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

      await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
      await editor.edit(edit => edit.insert(new vscode.Position(0, 7), 'A'));
      await document.save();
      expect(document.getText()).to.equal('# TitleA\n\nTrailing spaces   \n');

      // Control: with diagnostics on again, the same save does fix the file.
      await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
      await editor.edit(edit => edit.insert(new vscode.Position(0, 8), 'B'));
      await document.save();
      expect(document.getText()).to.equal('# TitleAB\n\nTrailing spaces\n');
    } finally {
      await config.update('fixOnSave', original, vscode.ConfigurationTarget.Global);
      await sleep(1000);
      await waitForLanguageServer(15000);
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
