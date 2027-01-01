import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { expect } from '../helper';
import {
  activateExtension,
  closeAllEditors,
  holdFixAllAnswers,
  openDocument,
  sleep,
  waitFor,
} from '../helper';
import { findRumdlFixAllAction, RUMDL_FIX_ALL_KIND } from '../../commands';

suite('Commands Tests', () => {
  suiteSetup(async () => {
    await activateExtension();
  });

  teardown(async () => {
    await closeAllEditors();
  });

  test('selects only the namespaced rumdl fix-all action', () => {
    const generic = new vscode.CodeAction('Generic fix all', vscode.CodeActionKind.SourceFixAll);
    const rumdl = new vscode.CodeAction('Fix all rumdl issues', RUMDL_FIX_ALL_KIND);

    expect(findRumdlFixAllAction([generic, rumdl])).to.equal(rumdl);
    expect(findRumdlFixAllAction([generic])).to.be.undefined;
  });

  suite('fixAll', () => {
    let tempDir: string;

    setup(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rumdl-fix-all-'));
    });

    teardown(async () => {
      await closeAllEditors();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    async function openFile(text: string): Promise<vscode.TextEditor> {
      const filePath = path.join(tempDir, 'fix-all.md');
      fs.writeFileSync(filePath, text);
      return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(filePath));
    }

    test('applies the server namespaced action', async function () {
      this.timeout(20000);
      const { document } = await openFile('#Missing heading space   \n');

      await vscode.commands.executeCommand('rumdl.fixAll');

      expect(document.getText()).to.equal('#Missing heading space\n');
    });

    test('fixes the file when another extension registers a provider meanwhile', async function () {
      this.timeout(20000);
      const { document } = await openFile('#Missing heading space   \n');
      const held = holdFixAllAnswers();
      let provider: vscode.Disposable | undefined;
      try {
        const command = vscode.commands.executeCommand('rumdl.fixAll');
        expect(await waitFor(() => held.fixesHeld > 0)).to.equal(true);
        provider = vscode.languages.registerCodeActionsProvider('markdown', {
          provideCodeActions: () => [],
        });
        // Time for VS Code to cancel the code action requests it has running.
        await sleep(500);
        held.release();
        await command;
      } finally {
        provider?.dispose();
        held.dispose();
      }

      expect(document.getText()).to.equal('#Missing heading space\n');
    });

    test('fixes the text as it is after an edit made meanwhile', async function () {
      this.timeout(20000);
      const editor = await openFile('#Missing heading space   \n');
      const held = holdFixAllAnswers();
      try {
        const command = vscode.commands.executeCommand('rumdl.fixAll');
        expect(await waitFor(() => held.fixesHeld > 0)).to.equal(true);
        await editor.edit(edit => edit.insert(new vscode.Position(0, 0), 'Typed   \n\n'));
        held.release();
        await command;
      } finally {
        held.dispose();
      }

      expect(editor.document.getText()).to.equal('Typed\n\n#Missing heading space\n');
    });
  });

  test('fixAllWorkspace command is registered without mutating the test workspace', async () => {
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.fixAllWorkspace');
  });

  test('showClientLogs command should show output channel', async () => {
    await vscode.commands.executeCommand('rumdl.showClientLogs');
    await sleep(500);

    // Verify output channel was shown (can't directly test this)
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.showClientLogs');
  });

  test('showServerLogs command should show trace channel', async () => {
    await vscode.commands.executeCommand('rumdl.showServerLogs');
    await sleep(500);

    // Verify command exists
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.showServerLogs');
  });

  test('printDebugInfo command should collect debug information', async () => {
    await vscode.commands.executeCommand('rumdl.printDebugInfo');
    await sleep(500);

    // Command should execute without throwing
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.printDebugInfo');
  });

  test.skip('checkDuplicateDiagnostics command should analyze diagnostics', async () => {
    // Skip: This command shows information messages
    const doc = await openDocument('diagnostics.md');
    await vscode.window.showTextDocument(doc);
    await sleep(2000);

    await vscode.commands.executeCommand('rumdl.checkDuplicateDiagnostics');
    await sleep(500);

    // Command should execute without throwing
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.checkDuplicateDiagnostics');
  });

  test.skip('checkStatus command should show extension status', async () => {
    // Skip: This command shows a modal dialog which blocks tests
    await vscode.commands.executeCommand('rumdl.checkStatus');
    await sleep(500);

    // Command should execute without throwing
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.checkStatus');
  });

  test.skip('createSampleConfig command should create config file', async () => {
    // Skip: This command shows information messages
    // Get workspace folder
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      // Skip test if no workspace
      return;
    }

    const configPath = path.join(workspaceFolders[0].uri.fsPath, '.rumdl.toml');

    // Remove existing config if any
    if (fs.existsSync(configPath)) {
      fs.unlinkSync(configPath);
    }

    // Execute command
    await vscode.commands.executeCommand('rumdl.createSampleConfig');
    await sleep(1000);

    // Check if file was created
    expect(fs.existsSync(configPath)).to.be.true;

    // Clean up
    if (fs.existsSync(configPath)) {
      fs.unlinkSync(configPath);
    }
  });

  test.skip('testConfigDiscovery command should find config files', async () => {
    // Skip: This command shows a modal dialog which blocks tests
    await vscode.commands.executeCommand('rumdl.testConfigDiscovery');
    await sleep(500);

    // Command should execute without throwing
    const commands = await vscode.commands.getCommands();
    expect(commands).to.include('rumdl.testConfigDiscovery');
  });
});
