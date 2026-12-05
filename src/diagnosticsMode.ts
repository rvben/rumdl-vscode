import * as vscode from 'vscode';

/**
 * How rumdl diagnostics are shown for a document.
 *
 * - `on`: diagnostics and fixes as usual.
 * - `off`: no diagnostics, no code actions, no fix-on-save. Other server
 *   features (completions, navigation, symbols, hover) keep working.
 */
export type DiagnosticsMode = 'on' | 'off';

/** A mode, or `auto` to clear a choice and fall back to the next level. */
export type DiagnosticsModeChoice = DiagnosticsMode | 'auto';

/** Where the mode that applies to a document came from. */
export type DiagnosticsModeSource = 'file' | 'workspace' | 'default';

export interface ResolvedDiagnosticsMode {
  mode: DiagnosticsMode;
  source: DiagnosticsModeSource;
}

const DIAGNOSTICS_MODES: readonly DiagnosticsMode[] = ['on', 'off'];

export function isDiagnosticsMode(value: unknown): value is DiagnosticsMode {
  return DIAGNOSTICS_MODES.includes(value as DiagnosticsMode);
}

export function isDiagnosticsModeChoice(value: unknown): value is DiagnosticsModeChoice {
  return value === 'auto' || isDiagnosticsMode(value);
}

/** A file choice beats the workspace choice; with neither, diagnostics are on. */
export function resolveDiagnosticsMode(
  fileMode: DiagnosticsMode | undefined,
  workspaceMode: DiagnosticsMode | undefined
): ResolvedDiagnosticsMode {
  if (fileMode) {
    return { mode: fileMode, source: 'file' };
  }
  if (workspaceMode) {
    return { mode: workspaceMode, source: 'workspace' };
  }
  return { mode: 'on', source: 'default' };
}

/** Human-readable description of a resolved mode, for tooltips and pickers. */
export function describeDiagnosticsMode(resolved: ResolvedDiagnosticsMode): string {
  const mode = resolved.mode === 'off' ? 'Off' : 'On';
  switch (resolved.source) {
    case 'file':
      return `${mode} for this file (not saved to files)`;
    case 'workspace':
      return `${mode} for this workspace (not saved to files)`;
    case 'default':
      return mode;
  }
}

const WORKSPACE_KEY = 'rumdl.diagnosticsMode.workspace';
const FILES_KEY = 'rumdl.diagnosticsMode.files';

/**
 * Diagnostics mode choices that are not saved to any file.
 *
 * Choices live in VS Code's per-workspace storage (`workspaceState`), so they
 * survive restarts but never touch the repository and never affect other
 * windows - the same model VS Code uses for "Disable (Workspace)" on
 * extensions. Untitled documents have no stable identity across restarts, so
 * their choices are kept in memory only.
 */
export class DiagnosticsModeStore implements vscode.Disposable {
  private readonly untitled = new Map<string, DiagnosticsMode>();
  private readonly changeEmitter = new vscode.EventEmitter<void>();

  /** Fires after any choice changes. */
  public readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly state: vscode.Memento) {}

  public resolve(uri: vscode.Uri): ResolvedDiagnosticsMode {
    return resolveDiagnosticsMode(this.getFileMode(uri), this.getWorkspaceMode());
  }

  public isOff(uri: vscode.Uri): boolean {
    return this.resolve(uri).mode === 'off';
  }

  public getFileMode(uri: vscode.Uri): DiagnosticsMode | undefined {
    const key = uri.toString();
    if (uri.scheme === 'untitled') {
      return this.untitled.get(key);
    }
    const mode = this.getFiles()[key];
    return isDiagnosticsMode(mode) ? mode : undefined;
  }

  public getWorkspaceMode(): DiagnosticsMode | undefined {
    const mode = this.state.get<unknown>(WORKSPACE_KEY);
    return isDiagnosticsMode(mode) ? mode : undefined;
  }

  public async setFileMode(uri: vscode.Uri, choice: DiagnosticsModeChoice): Promise<void> {
    const key = uri.toString();
    if (uri.scheme === 'untitled') {
      if (choice === 'auto') {
        this.untitled.delete(key);
      } else {
        this.untitled.set(key, choice);
      }
    } else {
      const files = { ...this.getFiles() };
      if (choice === 'auto') {
        delete files[key];
      } else {
        files[key] = choice;
      }
      await this.state.update(FILES_KEY, Object.keys(files).length > 0 ? files : undefined);
    }
    this.changeEmitter.fire();
  }

  public async setWorkspaceMode(choice: DiagnosticsModeChoice): Promise<void> {
    await this.state.update(WORKSPACE_KEY, choice === 'auto' ? undefined : choice);
    this.changeEmitter.fire();
  }

  /** Clear the workspace choice and every file choice. */
  public async reset(): Promise<void> {
    this.untitled.clear();
    await this.state.update(WORKSPACE_KEY, undefined);
    await this.state.update(FILES_KEY, undefined);
    this.changeEmitter.fire();
  }

  public dispose(): void {
    this.changeEmitter.dispose();
  }

  private getFiles(): Record<string, unknown> {
    const files = this.state.get<unknown>(FILES_KEY);
    return files && typeof files === 'object' ? (files as Record<string, unknown>) : {};
  }
}
