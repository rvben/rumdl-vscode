import * as vscode from 'vscode';

/**
 * How rumdl diagnostics are shown for a document.
 *
 * - `on`: diagnostics and fixes as usual.
 * - `quiet`: diagnostics shown as hints, which VS Code draws without a
 *   squiggle and leaves out of the Problems panel. Quick fixes are offered,
 *   but rumdl never changes the document on its own: no fix-on-save, no
 *   `source.fixAll`, no formatting, and the Fix All commands skip it.
 * - `off`: no diagnostics, no code actions, no fix-on-save. Other server
 *   features (completions, navigation, symbols, hover) keep working.
 */
export type DiagnosticsMode = 'on' | 'quiet' | 'off';

/** A mode, or `auto` to clear a choice and fall back to the next level. */
export type DiagnosticsModeChoice = DiagnosticsMode | 'auto';

/**
 * Where the mode that applies to a document came from: a choice for the file
 * or the workspace, `rumdl.diagnostics.withoutProjectConfig` for a document no
 * project config applies to, or the default.
 */
export type DiagnosticsModeSource = 'file' | 'workspace' | 'noProjectConfig' | 'default';

export interface ResolvedDiagnosticsMode {
  mode: DiagnosticsMode;
  source: DiagnosticsModeSource;
  /** Why an automatic mode applies, for `noProjectConfig`. */
  reason?: string;
}

/** A mode that applies to a document when nobody chose one, and why. */
export interface AutomaticMode {
  mode: DiagnosticsMode;
  reason: string;
}

/** Supplies the automatic mode of each document. */
export interface AutomaticModeSource {
  modeFor(uri: vscode.Uri): AutomaticMode | undefined;
  /** Resolves once {@link modeFor} gives the document's current mode. */
  settle(uri: vscode.Uri): Promise<void>;
  /** Fires when the automatic mode of any document may have changed. */
  readonly onDidChange: vscode.Event<void>;
}

const DIAGNOSTICS_MODES: readonly DiagnosticsMode[] = ['on', 'quiet', 'off'];

export function isDiagnosticsMode(value: unknown): value is DiagnosticsMode {
  return DIAGNOSTICS_MODES.includes(value as DiagnosticsMode);
}

export function isDiagnosticsModeChoice(value: unknown): value is DiagnosticsModeChoice {
  return value === 'auto' || isDiagnosticsMode(value);
}

/**
 * A file choice beats the workspace choice, which beats the automatic mode;
 * with none of them, diagnostics are on.
 */
export function resolveDiagnosticsMode(
  fileMode: DiagnosticsMode | undefined,
  workspaceMode: DiagnosticsMode | undefined,
  automatic?: AutomaticMode
): ResolvedDiagnosticsMode {
  if (fileMode) {
    return { mode: fileMode, source: 'file' };
  }
  if (workspaceMode) {
    return { mode: workspaceMode, source: 'workspace' };
  }
  if (automatic) {
    return { mode: automatic.mode, source: 'noProjectConfig', reason: automatic.reason };
  }
  return { mode: 'on', source: 'default' };
}

const MODE_LABELS: Record<DiagnosticsMode, string> = { on: 'On', quiet: 'Quiet', off: 'Off' };

/** Human-readable description of a resolved mode, for tooltips and pickers. */
export function describeDiagnosticsMode(resolved: ResolvedDiagnosticsMode): string {
  const mode = MODE_LABELS[resolved.mode];
  switch (resolved.source) {
    case 'file':
      return `${mode} for this file (not saved to files)`;
    case 'workspace':
      return `${mode} for this workspace (not saved to files)`;
    case 'noProjectConfig':
      return `${mode}, because ${resolved.reason ?? 'no project config applies to this file'}`;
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
 * their choices are kept in memory only, and only while the document is open:
 * VS Code gives the next new untitled document a freed `Untitled-N` name, which
 * must not inherit the choice made for the discarded one.
 */
export class DiagnosticsModeStore implements vscode.Disposable {
  private readonly untitled = new Map<string, DiagnosticsMode>();
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  private readonly closeWatcher: vscode.Disposable;
  private readonly automaticWatcher: vscode.Disposable | undefined;

  /** Fires after any choice, or the automatic mode of any document, changes. */
  public readonly onDidChange = this.changeEmitter.event;

  constructor(
    private readonly state: vscode.Memento,
    private readonly automatic?: AutomaticModeSource
  ) {
    this.automaticWatcher = automatic?.onDidChange(() => this.changeEmitter.fire());
    this.closeWatcher = vscode.workspace.onDidCloseTextDocument(document => {
      const key = document.uri.toString();
      if (!this.untitled.has(key)) {
        return;
      }
      // A language change closes and at once reopens the document under the
      // same URI, so the choice is dropped only if it stays closed.
      setTimeout(() => {
        if (!vscode.workspace.textDocuments.some(open => open.uri.toString() === key)) {
          this.untitled.delete(key);
        }
      }, 0);
    });
  }

  public resolve(uri: vscode.Uri): ResolvedDiagnosticsMode {
    return resolveDiagnosticsMode(
      this.getFileMode(uri),
      this.getWorkspaceMode(),
      this.automatic?.modeFor(uri)
    );
  }

  public isOff(uri: vscode.Uri): boolean {
    return this.resolve(uri).mode === 'off';
  }

  /**
   * Resolves once {@link resolve} gives the document's current mode: at once
   * when a choice for the file or the workspace decides it, otherwise once
   * the automatic mode is known.
   */
  public settle(uri: vscode.Uri): Promise<void> {
    if (this.getFileMode(uri) || this.getWorkspaceMode()) {
      return Promise.resolve();
    }
    return this.automatic?.settle(uri) ?? Promise.resolve();
  }

  /**
   * Whether rumdl may change the document on its own (fix-on-save,
   * `source.fixAll`, formatting, the Fix All commands): only with diagnostics on.
   */
  public allowsAutomaticFixes(uri: vscode.Uri): boolean {
    return this.resolve(uri).mode === 'on';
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
    this.closeWatcher.dispose();
    this.automaticWatcher?.dispose();
    this.changeEmitter.dispose();
  }

  private getFiles(): Record<string, unknown> {
    const files = this.state.get<unknown>(FILES_KEY);
    return files && typeof files === 'object' ? (files as Record<string, unknown>) : {};
  }
}
