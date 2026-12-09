import * as vscode from 'vscode';
import {
  DiagnosticsModeChoice,
  DiagnosticsModeStore,
  describeDiagnosticsMode,
  isDiagnosticsModeChoice,
} from './diagnosticsMode';
import { isSupportedDocument, showErrorMessage } from './utils';

interface ModePickItem extends vscode.QuickPickItem {
  choice: DiagnosticsModeChoice;
}

function modePickItems(current: DiagnosticsModeChoice): ModePickItem[] {
  const items: ModePickItem[] = [
    { choice: 'on', label: 'On', description: 'Show diagnostics and fixes' },
    {
      choice: 'quiet',
      label: 'Quiet',
      description: 'Diagnostics as hints, quick fixes only, no fix-on-save',
    },
    { choice: 'off', label: 'Off', description: 'No diagnostics, fixes or fix-on-save' },
    { choice: 'auto', label: 'Automatic', description: 'Clear this choice' },
  ];
  return items.map(item =>
    item.choice === current ? { ...item, label: `$(check) ${item.label}` } : item
  );
}

/**
 * Read a mode from a command argument, or ask for one. Arguments let users
 * bind a mode to a key, e.g. `{ "command": "rumdl.setFileMode", "args": "off" }`.
 */
async function chooseMode(
  arg: unknown,
  title: string,
  current: DiagnosticsModeChoice,
  placeHolder: string
): Promise<DiagnosticsModeChoice | undefined> {
  if (arg !== undefined) {
    if (isDiagnosticsModeChoice(arg)) {
      return arg;
    }
    void showErrorMessage(`Unknown diagnostics mode: ${JSON.stringify(arg)}`);
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(modePickItems(current), {
    title,
    placeHolder,
  });
  return picked?.choice;
}

export function registerDiagnosticsModeCommands(store: DiagnosticsModeStore): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.commands.registerCommand('rumdl.setFileMode', async (arg?: unknown) => {
      const document = vscode.window.activeTextEditor?.document;
      if (!document || !isSupportedDocument(document)) {
        void showErrorMessage('Open a Markdown file to set its diagnostics mode');
        return;
      }
      const choice = await chooseMode(
        arg,
        'rumdl: Diagnostics mode for this file',
        store.getFileMode(document.uri) ?? 'auto',
        `Current: ${describeDiagnosticsMode(store.resolve(document.uri))}`
      );
      if (choice) {
        await store.setFileMode(document.uri, choice);
      }
    }),
    vscode.commands.registerCommand('rumdl.setWorkspaceMode', async (arg?: unknown) => {
      const choice = await chooseMode(
        arg,
        'rumdl: Diagnostics mode for this workspace',
        store.getWorkspaceMode() ?? 'auto',
        'Not saved to files. A file choice still takes precedence.'
      );
      if (choice) {
        await store.setWorkspaceMode(choice);
      }
    }),
    vscode.commands.registerCommand('rumdl.resetDiagnosticsMode', () => store.reset())
  );
}
