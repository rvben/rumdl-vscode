import * as fs from 'fs/promises';
import * as vscode from 'vscode';
import {
  activateExtension,
  closeAllEditors,
  expect,
  getDocumentPath,
  sleep,
  waitForLanguageServer,
} from '../helper';

function rumdlDiagnostics(uri: vscode.Uri): vscode.Diagnostic[] {
  return vscode.languages.getDiagnostics(uri);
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

    await vscode.commands.executeCommand('rumdl.setFileMode', 'off');
    expect(await waitFor(() => rumdlDiagnostics(uri).length === 0)).to.equal(true);

    const range = new vscode.Range(0, 0, document.lineCount, 0);
    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
      'vscode.executeCodeActionProvider',
      uri,
      range
    );
    expect((actions ?? []).filter(action => action.title.includes('rumdl'))).to.deep.equal([]);

    await vscode.commands.executeCommand('rumdl.setFileMode', 'auto');
    expect(await waitFor(() => rumdlDiagnostics(uri).length > 0)).to.equal(true);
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
