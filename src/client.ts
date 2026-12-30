import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  State,
  RevealOutputChannelOn,
  ErrorAction,
  CloseAction,
  DocumentDiagnosticRequest,
  type vsdiag,
} from 'vscode-languageclient/node';
import { ConfigurationManager, RumdlConfig, shouldRunLanguageServer } from './configuration';
import {
  Logger,
  checkRumdlInstallation,
  showErrorMessage,
  showInformationMessage,
  ALL_SUPPORTED_LANGUAGE_IDS,
} from './utils';
import { StatusBarManager } from './statusBar';
import { CodeBlockToolPermissions, selectServerBinary } from './codeBlockTools';
import { BundledToolsManager } from './bundledTools';
import { DiagnosticLike, deduplicate } from './diagnosticDedup';
import { DiagnosticPullGate } from './diagnosticPullGate';
import { ServerRestartPolicy } from './restartPolicy';
import { guardOutputChannel } from './serverLogs';
import { createFixGateMiddleware } from './automaticFixes';
import { DiagnosticsMode, DiagnosticsModeStore } from './diagnosticsMode';
import { ConfigInfoFeature, ProjectConfigCache } from './projectConfig';

/**
 * The pulled report for a document with diagnostics off. It carries no result
 * id, so the first pull after diagnostics are turned back on gets a full
 * report rather than "unchanged" against this empty one.
 */
function emptyFullReport(): vsdiag.FullDocumentDiagnosticReport {
  return { kind: 'full' as vsdiag.DocumentDiagnosticReportKind.full, items: [] };
}

/**
 * A copy of a diagnostic shown as a hint. The copy keeps the original's class
 * and fields (including the server's `data`, which code actions send back), so
 * only the severity differs.
 */
function asHint(diagnostic: vscode.Diagnostic): vscode.Diagnostic {
  const hint = Object.assign(
    Object.create(Object.getPrototypeOf(diagnostic) as object) as vscode.Diagnostic,
    diagnostic
  );
  hint.severity = vscode.DiagnosticSeverity.Hint;
  return hint;
}

/**
 * LSP initialization options sent to the rumdl server.
 *
 * Field names use camelCase per the LSP specification (rumdl v0.0.171+).
 * `undefined` fields are omitted by the JSON-RPC layer, signaling "use server default".
 */
export interface RumdlInitializationOptions {
  configPath: string | undefined;
  enableLinting: true;
  enableAutoFix: boolean;
  enableRules: string[] | undefined;
  disableRules: string[] | undefined;
  enableLinkCompletions: boolean;
  linkCompletionContentRoots: string[] | undefined;
  enableLinkNavigation: boolean;
  enableSymbols: boolean;
}

/**
 * Build LSP initialization options from a fully-populated configuration.
 *
 * This is exported so tests can verify the transformation without touching the
 * VS Code workspace configuration API. The input must be a complete RumdlConfig
 * (as produced by ConfigurationManager.getConfiguration), so defaults are applied
 * exactly once — at the configuration boundary, not duplicated here.
 */
export function buildInitializationOptions(config: RumdlConfig): RumdlInitializationOptions {
  return {
    configPath:
      config.configPath && config.configPath.trim() !== '' ? config.configPath : undefined,
    enableLinting: true,
    enableAutoFix: config.fixOnSave,
    enableRules: config.rules.enable.length > 0 ? config.rules.enable : undefined,
    disableRules: config.rules.disable.length > 0 ? config.rules.disable : undefined,
    enableLinkCompletions: config.linkCompletions.enable,
    linkCompletionContentRoots:
      config.linkCompletions.contentRoots.length > 0
        ? config.linkCompletions.contentRoots
        : undefined,
    enableLinkNavigation: config.linkNavigation.enable,
    enableSymbols: config.symbols.enable,
  };
}

/** When the client asks the server for diagnostics. */
export interface DiagnosticPullOptions {
  onChange: boolean;
  onSave: boolean;
}

/**
 * Translate `rumdl.lint.run` into the language client's pull schedule.
 *
 * rumdl serves diagnostics over the pull model (textDocument/diagnostic), so
 * this schedule decides when findings refresh. `onType` is the language
 * client's own default schedule; `onSave` holds the last saved results steady
 * while editing, for people who find a re-lint on every keystroke distracting.
 *
 * Exported so tests can verify the mapping without launching a server.
 */
export function buildDiagnosticPullOptions(config: RumdlConfig): DiagnosticPullOptions {
  const onSave = config.lint.run === 'onSave';
  return { onChange: !onSave, onSave };
}

export class RumdlLanguageClient implements vscode.Disposable {
  private client: LanguageClient | undefined;
  private readonly reportedBinaries = new Set<string>();
  private serverOutputChannel: vscode.LogOutputChannel | undefined;
  private traceOutputChannel: vscode.LogOutputChannel | undefined;
  private statusBar: StatusBarManager;
  private isDisposed = false;
  private stopRequested = false;
  private lifecycleGeneration = 0;
  private restartQueue: Promise<void> = Promise.resolve();
  private readonly restartPolicy = new ServerRestartPolicy();
  private diagnosticPullGate: DiagnosticPullGate | undefined;
  private diagnosticCacheCloseWatcher: vscode.Disposable | undefined;
  /**
   * Pushed diagnostics as the server sent them (after deduplication), so a
   * change of diagnostics mode can be re-applied without a fresh lint.
   */
  private readonly pushedDiagnostics = new Map<string, vscode.Diagnostic[]>();
  /** Per document, the last pushed report still waiting to be shown. */
  private readonly pushTurns = new Map<string, Promise<void>>();
  /** Counts clears of the diagnostic caches, so a push held across one is dropped. */
  private diagnosticGeneration = 0;
  private readonly modeWatcher: vscode.Disposable | undefined;

  constructor(
    statusBar: StatusBarManager,
    private readonly modes?: DiagnosticsModeStore,
    private readonly projectConfig?: ProjectConfigCache,
    private readonly toolPermissions = new CodeBlockToolPermissions()
  ) {
    this.statusBar = statusBar;
    this.modeWatcher = modes?.onDidChange(() => this.reapplyDiagnosticsMode());
  }

  /** Whether diagnostics and fixes are turned off for this document. */
  private isOff(uri: vscode.Uri): boolean {
    return this.modes?.isOff(uri) ?? false;
  }

  /** Whether rumdl may change this document on its own: only with diagnostics on. */
  /** Resolves once the document's diagnostics mode is current. */
  private settle(uri: vscode.Uri): Promise<void> {
    return this.modes?.settle(uri) ?? Promise.resolve();
  }

  private allowsAutomaticFixes(uri: vscode.Uri): boolean {
    return this.modes?.allowsAutomaticFixes(uri) ?? true;
  }

  private modeOf(uri: vscode.Uri): DiagnosticsMode {
    return this.modes?.resolve(uri).mode ?? 'on';
  }

  /** Diagnostics as the document's mode shows them: as is, as hints, or none. */
  private applyMode(uri: vscode.Uri, diagnostics: vscode.Diagnostic[]): vscode.Diagnostic[] {
    switch (this.modeOf(uri)) {
      case 'on':
        return diagnostics;
      case 'quiet':
        return diagnostics.map(asHint);
      case 'off':
        return [];
    }
  }

  /**
   * Show diagnostics again under the current modes. Pushed diagnostics are
   * re-applied from the cache; pulled diagnostics are pulled again, which the
   * language client does for every visible document.
   */
  private reapplyDiagnosticsMode(): void {
    const client = this.client;
    if (!client || !this.isRunning()) {
      return;
    }
    for (const [key, diagnostics] of this.pushedDiagnostics) {
      const uri = vscode.Uri.parse(key);
      // A setting turned away from `on` can make the config answer matter for
      // a document it was never asked for; its arrival re-applies the mode.
      void this.settle(uri);
      client.diagnostics?.set(uri, this.applyMode(uri, diagnostics));
    }
    client.getFeature(DocumentDiagnosticRequest.method)?.refresh();
  }

  public async start(approval?: symbol): Promise<void> {
    if (this.isDisposed) {
      Logger.warn('Cannot start a disposed rumdl language client');
      return;
    }

    if (this.client) {
      Logger.warn('Client is already running');
      return;
    }

    try {
      Logger.info('Starting rumdl language client...');

      // Log bundled tools information
      BundledToolsManager.logBundledToolsInfo();

      const config = ConfigurationManager.getConfiguration();
      if (!shouldRunLanguageServer(config.enable, vscode.workspace.isTrusted)) {
        const reason = config.enable ? 'Workspace is not trusted' : 'Disabled in settings';
        Logger.info(`Not starting rumdl language server: ${reason}`);
        this.statusBar.setDisconnected(reason);
        return;
      }

      this.stopRequested = false;

      // Determine working directory (workspace root or current directory).
      // Computed before the install check so it can be used as the spawn cwd:
      // the server is launched with this cwd, so the check must use it too or a
      // version-manager shim (mise, asdf, …) can't resolve the project-pinned
      // tool and the check fails even though the server would work.
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      const workingDirectory = workspaceFolder?.uri.fsPath || process.cwd();

      const binary = await selectServerBinary(config.server.path, workingDirectory);
      const rumdlPath = binary.path;

      // Check if rumdl is available
      const isInstalled = await checkRumdlInstallation(rumdlPath, workingDirectory);
      if (!isInstalled) {
        const bundledAvailable = BundledToolsManager.hasBundledTools();
        const errorMessage = bundledAvailable
          ? `rumdl binary not working: ${rumdlPath}. Please check the bundled binary or install rumdl manually.`
          : `rumdl not found: ${rumdlPath}. Please install rumdl or configure the correct path in settings.`;

        Logger.error(errorMessage);
        this.statusBar.setError('rumdl not found');
        showErrorMessage(errorMessage);
        return;
      }

      if (!binary.supported) {
        this.statusBar.setError('Update rumdl');
        void showErrorMessage(
          `Cannot verify folder permissions for code block tools with "${rumdlPath}". Update rumdl or set rumdl.server.path to a compatible binary, then restart the server.`
        );
        return;
      }

      if (binary.replaced) {
        this.reportReplacedBinary(binary.replaced);
      }

      this.statusBar.setStarting();

      Logger.info(`Using working directory: ${workingDirectory}`);

      // Folder approvals are startup arguments, never workspace configuration.
      const serverArgs = this.toolPermissions.takeServerArguments(approval);

      const serverOptions: ServerOptions = {
        command: rumdlPath,
        args: serverArgs,
        options: {
          cwd: workingDirectory,
          env: {
            ...process.env,
            RUST_LOG: config.server.logLevel,
          },
        },
      };

      const initializationOptions = buildInitializationOptions(config);
      this.prepareDiagnosticPullGate(config);
      // Pushes from this client are dropped once its caches are cleared.
      const clientGeneration = this.diagnosticGeneration;

      this.serverOutputChannel ??= guardOutputChannel(
        vscode.window.createOutputChannel('rumdl Language Server', { log: true })
      );
      if (ConfigurationManager.getTraceLevel() !== 'off') {
        this.traceOutputChannel ??= guardOutputChannel(
          vscode.window.createOutputChannel('rumdl Language Server Trace', { log: true })
        );
      }
      const clientOptions: LanguageClientOptions = {
        // Retain logs across restarts. The guard also handles process-exit
        // callbacks that arrive after stop() has resolved and disposal finishes.
        outputChannel: this.serverOutputChannel,
        documentSelector: ALL_SUPPORTED_LANGUAGE_IDS.flatMap(language => [
          { scheme: 'file', language },
          { scheme: 'untitled', language },
        ]),
        synchronize: {
          fileEvents: [
            vscode.workspace.createFileSystemWatcher('**/.rumdl.toml'),
            vscode.workspace.createFileSystemWatcher('**/rumdl.toml'),
            vscode.workspace.createFileSystemWatcher('**/.config/rumdl.toml'),
            vscode.workspace.createFileSystemWatcher('**/pyproject.toml'),
            vscode.workspace.createFileSystemWatcher('**/.markdownlint.json'),
            vscode.workspace.createFileSystemWatcher('**/.markdownlint.jsonc'),
            vscode.workspace.createFileSystemWatcher('**/.markdownlint.yaml'),
            vscode.workspace.createFileSystemWatcher('**/.markdownlint.yml'),
          ],
        },
        outputChannelName: 'rumdl Language Server',
        revealOutputChannelOn: RevealOutputChannelOn.Never,
        errorHandler: {
          error: (_error, _message, count) => ({
            action: count !== undefined && count <= 3 ? ErrorAction.Continue : ErrorAction.Shutdown,
          }),
          // Automatic recovery is owned by RumdlLanguageClient so it can
          // distinguish crashes from settings changes and apply one bounded,
          // observable backoff policy.
          closed: () => ({ action: CloseAction.DoNotRestart }),
        },
        traceOutputChannel:
          ConfigurationManager.getTraceLevel() !== 'off' ? this.traceOutputChannel : undefined,
        diagnosticCollectionName: 'rumdl',
        diagnosticPullOptions: buildDiagnosticPullOptions(config),
        middleware: {
          // Diagnostics reach the editor two ways - pushed by the server, and
          // pulled by the client - and each has its own collection, so both are
          // deduplicated here. These hooks wrap the client's own handlers and
          // pass the result on through `next`, leaving delivery to the library.
          handleDiagnostics: (uri, diagnostics, next) => {
            Logger.debug(`Received pushed diagnostics for ${uri}: ${diagnostics.length} issues`);
            // The mode can depend on the server's config answer, so each push
            // waits for it; pushes for one document stay in the order sent.
            const key = uri.toString();
            const turn = (this.pushTurns.get(key) ?? Promise.resolve())
              // An empty report looks the same in every mode.
              .then(() => (diagnostics.length > 0 ? this.settle(uri) : undefined))
              .then(() => {
                if (clientGeneration !== this.diagnosticGeneration) {
                  // The server that sent it has stopped meanwhile.
                  return;
                }
                const accepted = this.dedupeDiagnostics(diagnostics, `push ${uri}`);
                if (accepted.length > 0) {
                  this.pushedDiagnostics.set(key, accepted);
                } else {
                  this.pushedDiagnostics.delete(key);
                }
                next(uri, this.applyMode(uri, accepted));
              })
              .catch(error => Logger.error(`Failed to show diagnostics for ${uri}`, error as Error))
              .finally(() => {
                if (this.pushTurns.get(key) === turn) {
                  this.pushTurns.delete(key);
                }
              });
            this.pushTurns.set(key, turn);
          },
          provideDiagnostics: async (document, previousResultId, token, next) => {
            const uri = document instanceof vscode.Uri ? document : document.uri;
            // The mode can depend on the server's config answer; wait for it so
            // the first report is already shown the way the mode shows it.
            await this.settle(uri);
            const isDirty = this.isDirty(document);
            // Answer for a document with diagnostics off without asking the
            // server, so its diagnostics clear at once rather than after a lint
            // whose result would be discarded. With lint.run onSave, a clean
            // document is still linted so the gate keeps the saved report it
            // shows if diagnostics are turned back on before the next save.
            if (this.isOff(uri) && (isDirty || !this.diagnosticPullGate?.holdsWhileDirty)) {
              return emptyFullReport();
            }
            const heldReport = this.diagnosticPullGate?.heldReport(uri.toString(), isDirty);
            if (heldReport) {
              Logger.debug(`Holding saved diagnostics for dirty document ${uri}`);
              return this.applyModeToReport(uri, heldReport);
            }

            const report = await next(document, previousResultId, token);
            const accepted =
              report && 'items' in report
                ? { ...report, items: this.dedupeDiagnostics(report.items, `pull ${uri}`) }
                : report;
            if (accepted && 'items' in accepted) {
              Logger.debug(`Pulled diagnostics for ${uri}: ${accepted.items.length} issues`);
              this.diagnosticPullGate?.remember(uri.toString(), accepted);
            }
            // The setting or the server's configuration may have changed meanwhile.
            await this.settle(uri);
            return this.applyModeToReport(uri, accepted);
          },
          ...createFixGateMiddleware({
            isOff: uri => this.isOff(uri),
            allowsAutomaticFixes: uri => this.allowsAutomaticFixes(uri),
            settle: uri => this.settle(uri),
          }),
        },
        initializationOptions,
      };

      this.client = new LanguageClient(
        'rumdl',
        'rumdl Language Server',
        serverOptions,
        clientOptions
      );
      if (this.projectConfig) {
        this.client.registerFeature(new ConfigInfoFeature(this.client, this.projectConfig));
      }

      // Set up event handlers
      this.client.onDidChangeState(event => {
        Logger.info(`Client state changed: ${State[event.oldState]} -> ${State[event.newState]}`);

        switch (event.newState) {
          case State.Starting:
            this.statusBar.setStarting();
            break;
          case State.Running:
            this.statusBar.setConnected();
            break;
          case State.Stopped:
            if (!this.isDisposed) {
              this.statusBar.setDisconnected();
              if (!this.stopRequested) {
                void this.handleServerStop();
              }
            }
            break;
        }
      });

      // Start the client
      await this.client.start();
      Logger.info('rumdl language server started successfully');
    } catch (error) {
      // Invalidate any recovery scheduled by a failed LanguageClient start and
      // release the reference so a settings change or manual restart can retry.
      this.stopRequested = true;
      this.lifecycleGeneration++;
      const failedClient = this.client;
      this.client = undefined;
      if (failedClient) {
        try {
          await failedClient.stop();
        } catch {
          // The language client may already be in StartFailed/Stopped state.
        }
      }
      this.clearDiagnosticCaches();
      Logger.error('Failed to start rumdl language server', error as Error);
      this.statusBar.setError('Failed to start');
      throw error;
    } finally {
      if (!this.client) {
        this.toolPermissions.discardStart(approval);
      }
    }
  }

  /** Restarts are frequent, so each replaced copy gets one message per window. */
  private reportReplacedBinary(replaced: string): void {
    const message = `Using the rumdl included with the extension, because "${replaced}" is older than 0.5.0 or does not work. Update it to use that copy again.`;
    Logger.warn(message);
    if (!this.reportedBinaries.has(replaced)) {
      this.reportedBinaries.add(replaced);
      void showInformationMessage(message);
    }
  }

  private async handleServerStop(): Promise<void> {
    if (this.isDisposed || this.stopRequested) {
      return;
    }

    const decision = this.restartPolicy.next();
    if (!decision) {
      Logger.error('Server stopped after 5 restart attempts in 3 minutes');
      this.statusBar.setError('Too many restarts');
      void showErrorMessage(
        'rumdl has stopped after repeated crashes. Review the server logs, then use “rumdl: Restart Server” to try again.',
        'Show Logs'
      ).then(action => {
        if (action === 'Show Logs') {
          void vscode.commands.executeCommand('rumdl.showServerLogs');
        }
      });
      return;
    }

    const generation = this.lifecycleGeneration;
    Logger.warn(
      `Server stopped unexpectedly. Attempting restart ${decision.attempt}/5 in ${decision.delayMs}ms`
    );

    await new Promise(resolve => setTimeout(resolve, decision.delayMs));

    const config = ConfigurationManager.getConfiguration();
    if (
      this.isDisposed ||
      this.stopRequested ||
      generation !== this.lifecycleGeneration ||
      !shouldRunLanguageServer(config.enable, vscode.workspace.isTrusted)
    ) {
      Logger.info('Cancelled automatic restart because the desired server state changed');
      return;
    }

    try {
      await this.queueRestart(undefined, generation);
    } catch (error) {
      Logger.error('Failed to restart server', error as Error);
    }
  }

  public async restart(approval?: symbol): Promise<void> {
    Logger.info('Restarting rumdl language server');
    this.restartPolicy.reset();

    await this.queueRestart(approval);
  }

  // Manual restarts and crash recovery also run outside the settings queue.
  // Never start a second server while the first is checking its binary.
  private queueRestart(approval?: symbol, recoveryGeneration?: number): Promise<void> {
    const next = this.restartQueue.then(() => {
      if (recoveryGeneration !== undefined && recoveryGeneration !== this.lifecycleGeneration) {
        return;
      }
      return this.restartClient(approval);
    });
    // The caller handles this failure. Leave the queue ready for a retry.
    this.restartQueue = next.catch(() => undefined);
    return next;
  }

  private async restartClient(approval?: symbol): Promise<void> {
    try {
      if (this.client) {
        await this.stop();
      }

      await this.start(approval);
      if (this.isRunning()) {
        Logger.info('rumdl language server restarted successfully');
      }
    } catch (error) {
      Logger.error('Failed to restart rumdl language server', error as Error);
      this.statusBar.setError('Restart failed');
      throw error;
    }
  }

  public async stop(): Promise<void> {
    this.stopRequested = true;
    this.lifecycleGeneration++;

    if (!this.client) {
      this.clearDiagnosticCaches();
      return;
    }

    Logger.info('Stopping rumdl language server');

    const client = this.client;
    this.client = undefined; // Clear reference immediately to prevent multiple stops

    try {
      // Stop the client with a timeout to prevent hanging
      const stopPromise = client.stop();
      const timeoutPromise = new Promise<void>((_, reject) => {
        setTimeout(() => reject(new Error('Stop timeout')), 5000);
      });

      await Promise.race([stopPromise, timeoutPromise]);
      Logger.info('rumdl language server stopped successfully');
    } catch (error) {
      Logger.error('Error stopping client', error as Error);
    } finally {
      this.clearDiagnosticCaches();
      if (!this.isDisposed) {
        this.statusBar.setDisconnected();
      }
    }
  }

  public isRunning(): boolean {
    return this.client?.state === State.Running;
  }

  public getClient(): LanguageClient | undefined {
    return this.client;
  }

  public async executeCommand(command: string, ...args: unknown[]): Promise<unknown> {
    if (!this.client || !this.isRunning()) {
      throw new Error('Language server is not running');
    }

    return this.client.sendRequest('workspace/executeCommand', {
      command,
      arguments: args,
    });
  }

  /**
   * Create a cache scoped to one language-client lifetime. Closing a document
   * or restarting the server must discard its report so a later open cannot
   * inherit diagnostics from an unrelated document instance.
   */
  private prepareDiagnosticPullGate(config: RumdlConfig): void {
    this.clearDiagnosticCaches();
    const holdWhileDirty = config.lint.run === 'onSave';
    this.diagnosticPullGate = new DiagnosticPullGate(holdWhileDirty);
    if (holdWhileDirty) {
      this.diagnosticCacheCloseWatcher = vscode.workspace.onDidCloseTextDocument(document => {
        this.diagnosticPullGate?.forget(document.uri.toString());
      });
    }
  }

  /**
   * A pulled report as the document's mode shows it. Off empties it (diagnostics
   * may have been turned off while the server was answering); quiet shows its
   * items as hints, without a result id so the first pull after diagnostics are
   * turned back on gets a full report rather than "unchanged" against hints.
   */
  private applyModeToReport<T extends vsdiag.DocumentDiagnosticReport | null | undefined>(
    uri: vscode.Uri,
    report: T
  ): T | vsdiag.FullDocumentDiagnosticReport {
    if (!report) {
      return report;
    }
    if (this.isOff(uri)) {
      return emptyFullReport();
    }
    if (this.modeOf(uri) !== 'quiet' || !('items' in report)) {
      return report;
    }
    return {
      kind: 'full' as vsdiag.DocumentDiagnosticReportKind.full,
      items: this.applyMode(uri, report.items),
    };
  }

  private clearDiagnosticCaches(): void {
    this.diagnosticGeneration++;
    this.pushedDiagnostics.clear();
    this.diagnosticCacheCloseWatcher?.dispose();
    this.diagnosticCacheCloseWatcher = undefined;
    this.diagnosticPullGate?.clear();
    this.diagnosticPullGate = undefined;
  }

  private isDirty(document: vscode.TextDocument | vscode.Uri): boolean {
    if (!(document instanceof vscode.Uri)) {
      return document.isDirty;
    }

    return (
      vscode.workspace.textDocuments.find(
        candidate => candidate.uri.toString() === document.toString()
      )?.isDirty ?? false
    );
  }

  /**
   * Drop diagnostics that repeat an earlier one, logging what was found.
   *
   * Duplicates are always reported to the log so they remain diagnosable; they
   * are only removed when `rumdl.diagnostics.deduplicate` is on. The array is
   * returned unchanged when there is nothing to remove.
   */
  private dedupeDiagnostics<T extends DiagnosticLike>(diagnostics: T[], label: string): T[] {
    if (diagnostics.length < 2) {
      return diagnostics;
    }

    const unique = deduplicate(diagnostics);
    if (unique.length === diagnostics.length) {
      return diagnostics;
    }

    Logger.warn(`Found ${diagnostics.length - unique.length} duplicate diagnostics (${label})`);
    if (!ConfigurationManager.shouldDeduplicate()) {
      return diagnostics;
    }

    Logger.info(`Deduplicated diagnostics: ${diagnostics.length} -> ${unique.length} (${label})`);
    return unique;
  }

  public dispose(): void {
    this.isDisposed = true;
    this.stopRequested = true;
    this.lifecycleGeneration++;
    this.clearDiagnosticCaches();
    this.modeWatcher?.dispose();
    const client = this.client;
    this.client = undefined;
    const closeChannels = () => {
      this.serverOutputChannel?.dispose();
      this.traceOutputChannel?.dispose();
    };
    if (client) {
      void client
        .stop()
        .catch(error => {
          Logger.error('Error disposing language client', error as Error);
        })
        .finally(closeChannels);
    } else {
      closeChannels();
    }
  }
}
