import * as vscode from 'vscode';
import { Logger } from './utils';
import { ResolvedDiagnosticsMode, describeDiagnosticsMode } from './diagnosticsMode';

export enum ServerStatus {
  Starting = 'starting',
  Connected = 'connected',
  Disconnected = 'disconnected',
  Error = 'error',
}

export class StatusBarManager implements vscode.Disposable {
  private statusBarItem: vscode.StatusBarItem;
  private currentStatus: ServerStatus = ServerStatus.Disconnected;
  private issueCount: number = 0;
  private fixableCount: number = 0;
  private diagnosticsMode: ResolvedDiagnosticsMode | undefined;

  constructor() {
    this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.statusBarItem.command = 'rumdl.showClientLogs';
    this.updateStatusBar();
  }

  public setStatus(status: ServerStatus, message?: string): void {
    this.currentStatus = status;
    this.updateStatusBar(message);
    Logger.info(`Status changed to: ${status}${message ? ` - ${message}` : ''}`);
  }

  public setStarting(): void {
    this.setStatus(ServerStatus.Starting, 'Starting rumdl server...');
  }

  public setConnected(ruleCount?: number): void {
    const message = ruleCount ? `${ruleCount} rules active` : 'Connected';
    this.setStatus(ServerStatus.Connected, message);
  }

  public setDisconnected(reason?: string): void {
    this.setStatus(ServerStatus.Disconnected, reason || 'Disconnected');
  }

  public setError(error: string): void {
    this.setStatus(ServerStatus.Error, error);
  }

  public updateIssueCount(total: number, fixable: number): void {
    this.issueCount = total;
    this.fixableCount = fixable;
    this.updateStatusBar();
  }

  /** The item's text, icon included. */
  public get text(): string {
    return this.statusBarItem.text;
  }

  /** The command run when the item is clicked. */
  public get clickCommand(): string | undefined {
    const command = this.statusBarItem.command;
    return typeof command === 'string' ? command : command?.command;
  }

  /**
   * Show the diagnostics mode of the active document, or `undefined` when the
   * active editor is not a supported document. With a document, clicking the
   * item changes its mode; otherwise it shows the logs as before.
   */
  public setDiagnosticsMode(mode: ResolvedDiagnosticsMode | undefined): void {
    this.diagnosticsMode = mode;
    this.statusBarItem.command = mode ? 'rumdl.setFileMode' : 'rumdl.showClientLogs';
    this.updateStatusBar();
  }

  /**
   * Tooltip for a connected server with a supported document active: the
   * summary line, the diagnostics mode and where it comes from, and links.
   */
  private connectedTooltip(summary: string): string | vscode.MarkdownString {
    if (!this.diagnosticsMode) {
      return `${summary}\nClick to show logs`;
    }
    const tooltip = new vscode.MarkdownString(
      `${summary}\n\nDiagnostics: ${describeDiagnosticsMode(this.diagnosticsMode)}\n\n` +
        '[Change for this file](command:rumdl.setFileMode) · ' +
        '[Change for this workspace](command:rumdl.setWorkspaceMode) · ' +
        '[Show logs](command:rumdl.showClientLogs)'
    );
    tooltip.isTrusted = {
      enabledCommands: ['rumdl.setFileMode', 'rumdl.setWorkspaceMode', 'rumdl.showClientLogs'],
    };
    return tooltip;
  }

  private updateStatusBar(message?: string): void {
    switch (this.currentStatus) {
      case ServerStatus.Starting:
        this.statusBarItem.text = '$(loading~spin) rumdl';
        this.statusBarItem.tooltip = message || 'rumdl server is starting...';
        this.statusBarItem.backgroundColor = undefined;
        break;

      case ServerStatus.Connected:
        if (this.diagnosticsMode?.mode === 'off') {
          this.statusBarItem.text = '$(bell-slash) rumdl';
          this.statusBarItem.tooltip = this.connectedTooltip('rumdl: diagnostics off');
          this.statusBarItem.backgroundColor = undefined;
        } else if (this.diagnosticsMode?.mode === 'quiet') {
          // Quiet is for reading: no count and no warning colour, just a hint
          // that the dots in the text are rumdl's.
          this.statusBarItem.text = '$(bell-slash-dot) rumdl';
          this.statusBarItem.tooltip = this.connectedTooltip(
            this.issueCount > 0
              ? `rumdl: ${this.issueCount} issue${this.issueCount === 1 ? '' : 's'}, shown as hints`
              : 'rumdl: No issues found'
          );
          this.statusBarItem.backgroundColor = undefined;
        } else if (this.issueCount > 0) {
          const icon = this.fixableCount > 0 ? '$(warning)' : '$(info)';
          this.statusBarItem.text = `${icon} rumdl: ${this.issueCount} issue${this.issueCount === 1 ? '' : 's'}`;
          const fixableText = this.fixableCount > 0 ? ` (${this.fixableCount} fixable)` : '';
          this.statusBarItem.tooltip = this.connectedTooltip(
            `rumdl: ${this.issueCount} issue${this.issueCount === 1 ? '' : 's'}${fixableText}`
          );
          this.statusBarItem.backgroundColor = new vscode.ThemeColor(
            'statusBarItem.warningBackground'
          );
        } else {
          this.statusBarItem.text = '$(check) rumdl';
          this.statusBarItem.tooltip = this.connectedTooltip(message || 'rumdl: No issues found');
          this.statusBarItem.backgroundColor = undefined;
        }
        break;

      case ServerStatus.Disconnected:
        this.statusBarItem.text = '$(circle-slash) rumdl';
        this.statusBarItem.tooltip = message || 'rumdl server is not running';
        this.statusBarItem.backgroundColor = new vscode.ThemeColor(
          'statusBarItem.warningBackground'
        );
        break;

      case ServerStatus.Error:
        this.statusBarItem.text = '$(error) rumdl';
        this.statusBarItem.tooltip = message || 'rumdl server error';
        this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        break;
    }
  }

  public show(): void {
    this.statusBarItem.show();
  }

  public hide(): void {
    this.statusBarItem.hide();
  }

  public dispose(): void {
    this.statusBarItem.dispose();
  }
}
