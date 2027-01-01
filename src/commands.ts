import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';
import { CodeActionRequest } from 'vscode-languageclient/node';
import { RumdlLanguageClient } from './client';
import {
  Logger,
  showInformationMessage,
  showErrorMessage,
  getRumdlVersion,
  isSupportedDocument,
} from './utils';
import { ConfigurationManager } from './configuration';
import { WorkspaceUtils } from './utils/workspace';
import { ProgressUtils } from './utils/progress';
import { BundledToolsManager } from './bundledTools';
import { selectServerBinary } from './codeBlockTools';
import { findDuplicates } from './diagnosticDedup';
import { DiagnosticsModeStore } from './diagnosticsMode';

export const RUMDL_FIX_ALL_KIND = vscode.CodeActionKind.SourceFixAll.append('rumdl');

export function findRumdlFixAllAction(
  actions: readonly (vscode.Command | vscode.CodeAction)[] | null | undefined
): vscode.CodeAction | undefined {
  return actions?.find(
    (action): action is vscode.CodeAction =>
      'kind' in action && action.kind?.value === RUMDL_FIX_ALL_KIND.value
  );
}

export const DEFAULT_CONFIG_CONTENT = `# rumdl configuration file
# See: https://github.com/rvben/rumdl#configuration

[global]
# Empty means the default rule set. Add rule IDs to enable only those rules.
enable = []

# Rules to disable.
disable = []

# Files and directories to exclude from linting.
exclude = [
  "node_modules",
  "target",
  "build",
  "dist",
]

respect-gitignore = true

# Rule-specific configuration.
[MD013]
line-length = 200
code-blocks = false
tables = false

[MD003]
style = "atx"

[MD007]
indent = 4
`;

export class CommandManager implements vscode.Disposable {
  private disposables: vscode.Disposable[] = [];

  constructor(
    private client: RumdlLanguageClient,
    private modes?: DiagnosticsModeStore
  ) {}

  public register(context: vscode.ExtensionContext): void {
    // Register all commands
    this.disposables.push(
      vscode.commands.registerCommand('rumdl.fixAll', () => this.fixAll()),
      vscode.commands.registerCommand('rumdl.fixAllWorkspace', () => this.fixAllWorkspace()),
      vscode.commands.registerCommand('rumdl.restartServer', () => this.restartServer()),
      vscode.commands.registerCommand('rumdl.showClientLogs', () => this.showClientLogs()),
      vscode.commands.registerCommand('rumdl.showServerLogs', () => this.showServerLogs()),
      vscode.commands.registerCommand('rumdl.printDebugInfo', () => this.printDebugInfo()),
      vscode.commands.registerCommand('rumdl.checkDuplicateDiagnostics', () =>
        this.checkDuplicateDiagnostics()
      ),
      vscode.commands.registerCommand('rumdl.checkStatus', () => this.checkStatus()),
      vscode.commands.registerCommand('rumdl.testConfigDiscovery', () =>
        this.testConfigDiscovery()
      ),
      vscode.commands.registerCommand('rumdl.openConfigFile', () => this.openConfigFile())
    );

    // Add disposables to context
    context.subscriptions.push(...this.disposables);
  }

  /**
   * rumdl's fix-all action for a document, or undefined when there is none or
   * its diagnostics are not on. This asks rumdl's own provider, whose answer
   * passes the diagnostics mode gate. `vscode.executeCodeActionProvider` asks
   * every extension, waits for the slowest, and drops the whole request when
   * any extension registers a provider meanwhile, as several do when the first
   * Markdown file opens.
   */
  private async fixAllActionFor(
    document: vscode.TextDocument
  ): Promise<vscode.CodeAction | undefined> {
    const { token } = new vscode.CancellationTokenSource();
    while (!document.isClosed) {
      const version = document.version;
      const range = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length)
      );
      const actions = await this.client
        .getClient()
        ?.getFeature(CodeActionRequest.method)
        .getProvider(document)
        ?.provideCodeActions(
          document,
          range,
          {
            diagnostics: [],
            only: RUMDL_FIX_ALL_KIND,
            triggerKind: vscode.CodeActionTriggerKind.Invoke,
          },
          token
        );
      // The edit only fits the text it was made for.
      if (document.version === version && !document.isClosed) {
        return findRumdlFixAllAction(actions);
      }
    }
    return undefined;
  }

  private async fixAll(): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      showErrorMessage('No active editor found');
      return;
    }

    if (!isSupportedDocument(editor.document)) {
      showErrorMessage('Current file is not a Markdown file');
      return;
    }

    if (!this.client.isRunning()) {
      showErrorMessage('rumdl server is not running');
      return;
    }

    await this.modes?.settle(editor.document.uri);
    if (this.modes && !this.modes.allowsAutomaticFixes(editor.document.uri)) {
      const mode = this.modes.resolve(editor.document.uri).mode;
      showInformationMessage(`rumdl diagnostics are ${mode} for this file, so it was not fixed`);
      return;
    }

    try {
      const fixAllAction = await this.fixAllActionFor(editor.document);

      if (!fixAllAction) {
        showInformationMessage('No rumdl auto-fixes available');
        return;
      }

      // Apply the fix action
      if (fixAllAction.edit) {
        const success = await vscode.workspace.applyEdit(fixAllAction.edit);
        if (!success) {
          showErrorMessage('Failed to apply fixes');
        }
      } else if (fixAllAction.command) {
        await vscode.commands.executeCommand(
          fixAllAction.command.command,
          ...(fixAllAction.command.arguments || [])
        );
      } else {
        showErrorMessage('Fix action has no edit or command');
      }
    } catch (error) {
      Logger.error('Error executing fix all command', error as Error);
      showErrorMessage(`Failed to fix issues: ${(error as Error).message}`);
    }
  }

  private async fixAllWorkspace(): Promise<void> {
    if (!this.client.isRunning()) {
      showErrorMessage('rumdl server is not running');
      return;
    }

    const workspaceFolders = WorkspaceUtils.getWorkspaceFolders();
    if (workspaceFolders.length === 0) {
      showErrorMessage('No workspace folder open');
      return;
    }

    try {
      Logger.info('Executing fix all workspace command');

      // Find all Markdown files, leaving out files with diagnostics quiet or off
      const allMarkdownFiles = await WorkspaceUtils.findMarkdownFiles();
      await Promise.all(allMarkdownFiles.map(uri => this.modes?.settle(uri)));
      const markdownFiles = allMarkdownFiles.filter(
        uri => this.modes?.allowsAutomaticFixes(uri) ?? true
      );
      const skipped = allMarkdownFiles.length - markdownFiles.length;
      const skippedNote =
        skipped > 0
          ? ` (skipped ${skipped} file${skipped === 1 ? '' : 's'} with diagnostics quiet or off)`
          : '';
      if (skipped > 0) {
        Logger.info(`Skipping ${skipped} Markdown files with rumdl diagnostics quiet or off`);
      }

      if (markdownFiles.length === 0) {
        showInformationMessage(`No Markdown files to fix in workspace${skippedNote}`);
        return;
      }

      Logger.info(`Found ${markdownFiles.length} Markdown files in workspace`);

      // Process files with progress
      const result = await ProgressUtils.withBatchProgress(
        {
          title: 'Fixing Markdown files',
          location: vscode.ProgressLocation.Notification,
          cancellable: true,
          showPercentage: true,
        },
        markdownFiles,
        async fileUri => {
          // Open the document
          const document = await vscode.workspace.openTextDocument(fileUri);

          const fixAllAction = await this.fixAllActionFor(document);

          if (!fixAllAction) {
            return { file: fileUri, fixedCount: 0 };
          }

          // Apply the fix action
          let fixedCount = 0;
          if (fixAllAction.edit) {
            const success = await vscode.workspace.applyEdit(fixAllAction.edit);
            if (success) {
              fixedCount = 1; // source.fixAll fixes all issues at once
            }
          } else if (fixAllAction.command) {
            await vscode.commands.executeCommand(
              fixAllAction.command.command,
              ...(fixAllAction.command.arguments || [])
            );
            fixedCount = 1; // source.fixAll fixes all issues at once
          }

          // Save the document if fixes were applied
          if (fixedCount > 0) {
            await document.save();
          }

          return { file: fileUri, fixedCount };
        },
        5 // Process 5 files at a time
      );

      // Calculate totals
      const totalFixed = result.results.reduce((sum, r) => sum + r.fixedCount, 0);
      const filesFixed = result.results.filter(r => r.fixedCount > 0).length;

      // Show summary
      if (result.cancelled) {
        showInformationMessage(
          `Operation cancelled. Fixed ${totalFixed} issue${totalFixed === 1 ? '' : 's'} in ${filesFixed} file${filesFixed === 1 ? '' : 's'}${skippedNote}`
        );
      } else if (totalFixed > 0) {
        showInformationMessage(
          `Fixed ${totalFixed} issue${totalFixed === 1 ? '' : 's'} in ${filesFixed} file${filesFixed === 1 ? '' : 's'}${skippedNote}`
        );
        Logger.info(`Workspace fix complete: ${totalFixed} issues fixed in ${filesFixed} files`);
      } else {
        showInformationMessage(`No auto-fixable issues found in workspace${skippedNote}`);
      }

      // Log any errors
      if (result.errors.length > 0) {
        Logger.error(`Errors during workspace fix: ${result.errors.length} files failed`);
        result.errors.forEach(({ item, error }) => {
          Logger.error(`  ${item.fsPath}: ${error.message}`);
        });
        showErrorMessage(
          `Failed to process ${result.errors.length} file${result.errors.length === 1 ? '' : 's'}. Check logs for details.`
        );
      }
    } catch (error) {
      Logger.error('Error executing fix all workspace command', error as Error);
      showErrorMessage(`Failed to fix workspace issues: ${(error as Error).message}`);
    }
  }

  private async restartServer(): Promise<void> {
    try {
      Logger.info('Restart server command executed');
      showInformationMessage('Restarting rumdl server...');
      await this.client.restart();
      if (this.client.isRunning()) {
        showInformationMessage('rumdl server restarted successfully');
      }
    } catch (error) {
      Logger.error('Error restarting server', error as Error);
      showErrorMessage(`Failed to restart server: ${(error as Error).message}`);
    }
  }

  private showClientLogs(): void {
    Logger.info('Show client logs command executed');
    Logger.show();
  }

  private showServerLogs(): void {
    Logger.info('Show server logs command executed');

    const client = this.client.getClient();
    if (client) {
      client.outputChannel.show();
    } else {
      showErrorMessage('Server is not running');
    }
  }

  private async printDebugInfo(): Promise<void> {
    Logger.info('Print debug info command executed');

    const config = ConfigurationManager.getConfiguration();
    const isRunning = this.client.isRunning();
    const workspaceFolders = vscode.workspace.workspaceFolders?.map(f => f.uri.fsPath) || [];
    const activeEditor = vscode.window.activeTextEditor;

    const { path: rumdlPath, replaced } = await selectServerBinary(config.server.path);
    const rumdlVersion = await getRumdlVersion(rumdlPath);

    const debugInfo = {
      timestamp: new Date().toISOString(),
      extension: {
        version: vscode.extensions.getExtension('rvben.rumdl')?.packageJSON.version || 'unknown',
      },
      server: {
        running: isRunning,
        path: rumdlPath,
        configuredPath: config.server.path,
        replacedPath: replaced,
        version: rumdlVersion || 'unknown',
        logLevel: config.server.logLevel,
      },
      configuration: {
        ...config,
        configDiscovery: config.configPath ? 'explicit' : 'auto-discovery by rumdl',
      },
      workspace: {
        folders: workspaceFolders,
        activeFile: activeEditor?.document.uri.fsPath || 'none',
        workingDirectory: workspaceFolders[0] || process.cwd(),
      },
      vscode: {
        version: vscode.version,
      },
    };

    Logger.info('=== DEBUG INFORMATION ===');
    Logger.info(JSON.stringify(debugInfo, null, 2));
    Logger.info('=== END DEBUG INFORMATION ===');

    Logger.show();
    showInformationMessage('Debug information printed to client logs');
  }

  private async checkDuplicateDiagnostics(): Promise<void> {
    Logger.info('Check duplicate diagnostics command executed');

    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      showErrorMessage('No active editor found');
      return;
    }

    if (!isSupportedDocument(editor.document)) {
      showErrorMessage('Current file is not a Markdown file');
      return;
    }

    // Get all diagnostics for the current document
    const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);

    if (diagnostics.length === 0) {
      showInformationMessage('No diagnostics found for current file');
      return;
    }

    // Group diagnostics by source
    const diagnosticsBySource = new Map<string, vscode.Diagnostic[]>();

    for (const diagnostic of diagnostics) {
      const source = diagnostic.source || 'unknown';

      if (!diagnosticsBySource.has(source)) {
        diagnosticsBySource.set(source, []);
      }
      diagnosticsBySource.get(source)!.push(diagnostic);
    }

    const duplicates = findDuplicates(diagnostics);

    // Log results
    Logger.info('=== DUPLICATE DIAGNOSTICS CHECK ===');
    Logger.info(`Total diagnostics: ${diagnostics.length}`);
    Logger.info(`Duplicate diagnostics: ${duplicates.length}`);
    Logger.info('Diagnostics by source:');

    for (const [source, sourceDiagnostics] of diagnosticsBySource) {
      Logger.info(`  ${source}: ${sourceDiagnostics.length} diagnostics`);
    }

    if (duplicates.length > 0) {
      Logger.info('Duplicate diagnostics found:');
      for (const duplicate of duplicates) {
        Logger.info(
          `  Line ${duplicate.range.start.line + 1}: ${duplicate.message} (source: ${duplicate.source || 'unknown'})`
        );
      }
    }

    Logger.info('=== END DUPLICATE DIAGNOSTICS CHECK ===');
    Logger.show();

    if (duplicates.length > 0) {
      showInformationMessage(
        `Found ${duplicates.length} duplicate diagnostics. Check logs for details.`
      );
    } else {
      showInformationMessage('No duplicate diagnostics found');
    }
  }

  private async checkStatus(): Promise<void> {
    Logger.info('Check status command executed');

    const config = ConfigurationManager.getConfiguration();
    const isRunning = this.client.isRunning();

    const { path: rumdlPath, replaced } = await selectServerBinary(config.server.path);
    const rumdlVersion = await getRumdlVersion(rumdlPath);

    // Check bundled tools
    const hasBundled = BundledToolsManager.hasBundledTools();
    const bundledVersion = BundledToolsManager.getBundledVersion();
    const bundledPath = BundledToolsManager.getBundledRumdlPath();

    let statusMessage = '🔍 rumdl Extension Status Check\n\n';

    // Extension status
    statusMessage += `✅ Extension: Active\n`;
    statusMessage += `📦 Version: ${vscode.extensions.getExtension('rvben.rumdl')?.packageJSON.version || 'unknown'}\n\n`;

    // Server status
    statusMessage += `🖥️ Server Status: ${isRunning ? '✅ Running' : '❌ Not Running'}\n`;
    statusMessage += `📍 rumdl Path: ${rumdlPath}\n`;
    if (replaced) {
      statusMessage += `⚠️ Not used, older than 0.5.0 or not working: ${replaced}\n`;
    }
    statusMessage += `🏷️ rumdl Version: ${rumdlVersion || '❌ Not detected'}\n\n`;

    // Bundled tools status
    statusMessage += `📦 Bundled Tools: ${hasBundled ? '✅ Available' : '❌ Not found'}\n`;
    if (bundledVersion) {
      statusMessage += `🏷️ Bundled Version: ${bundledVersion.version}\n`;
      statusMessage += `📍 Bundled Path: ${bundledPath || 'Not available for this platform'}\n`;
    }
    statusMessage += '\n';

    // Configuration
    statusMessage += `⚙️ Configuration:\n`;
    statusMessage += `  • Enabled: ${config.enable ? '✅' : '❌'}\n`;
    statusMessage += `  • Log Level: ${config.server.logLevel}\n`;
    statusMessage += `  • Enabled Rules: ${config.rules.enable.length > 0 ? config.rules.enable.join(', ') : 'All'}\n`;
    statusMessage += `  • Disabled Rules: ${config.rules.disable.length > 0 ? config.rules.disable.join(', ') : 'None'}\n\n`;

    // Workspace info
    const workspaceFolders = vscode.workspace.workspaceFolders?.map(f => f.name) || [];
    statusMessage += `📁 Workspace: ${workspaceFolders.length > 0 ? workspaceFolders.join(', ') : 'No workspace'}\n`;

    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor && isSupportedDocument(activeEditor.document)) {
      statusMessage += `📄 Active File: ${activeEditor.document.fileName} (Markdown)\n`;
      const diagnostics = vscode.languages.getDiagnostics(activeEditor.document.uri);
      statusMessage += `🔍 Diagnostics: ${diagnostics.length} issues found\n`;
    } else {
      statusMessage += `📄 Active File: ${activeEditor ? 'Not a Markdown file' : 'None'}\n`;
    }

    // Show the status in a modal
    const action = await vscode.window.showInformationMessage(
      statusMessage,
      { modal: true },
      'Show Logs',
      'Restart Server'
    );

    if (action === 'Show Logs') {
      Logger.show();
    } else if (action === 'Restart Server') {
      await this.restartServer();
    }

    // Also log to output
    Logger.info('=== STATUS CHECK ===');
    Logger.info(statusMessage);
    Logger.info('=== END STATUS CHECK ===');
  }

  private async testConfigDiscovery(): Promise<void> {
    Logger.info('Test configuration discovery command executed');

    const config = ConfigurationManager.getConfiguration();
    const workspaceFolders = vscode.workspace.workspaceFolders?.map(f => f.uri.fsPath) || [];
    const workingDirectory = workspaceFolders[0] || process.cwd();

    let discoveryReport = '🔍 Configuration Discovery Test\n\n';

    // Working directory info
    discoveryReport += `📁 Working Directory: ${workingDirectory}\n\n`;

    // Check for config files in workspace
    discoveryReport += `📋 Searching for configuration files:\n`;

    const configFiles = [
      '.rumdl.toml',
      'rumdl.toml',
      '.markdownlint.json',
      '.markdownlint.jsonc',
      '.markdownlint.yaml',
      '.markdownlint.yml',
    ];

    const foundFiles: string[] = [];

    for (const configFile of configFiles) {
      const configPath = path.join(workingDirectory, configFile);
      const exists = fs.existsSync(configPath);
      discoveryReport += `  ${exists ? '✅' : '❌'} ${configFile}\n`;
      if (exists) {
        foundFiles.push(configFile);
        try {
          const stats = fs.statSync(configPath);
          discoveryReport += `     📄 Size: ${stats.size} bytes, Modified: ${stats.mtime.toISOString()}\n`;
        } catch (error) {
          discoveryReport += `     ⚠️ Error reading file stats: ${error}\n`;
        }
      }
    }

    // VS Code configuration
    discoveryReport += `\n⚙️ VS Code Configuration:\n`;
    discoveryReport += `  • Config Path: ${config.configPath || 'not set (auto-discovery)'}\n`;
    discoveryReport += `  • Enabled Rules: ${config.rules.enable.length > 0 ? config.rules.enable.join(', ') : 'none'}\n`;
    discoveryReport += `  • Disabled Rules: ${config.rules.disable.length > 0 ? config.rules.disable.join(', ') : 'none'}\n`;

    // Test rumdl configuration discovery
    discoveryReport += `\n🔧 Testing rumdl Configuration Discovery:\n`;

    try {
      const { path: rumdlPath, replaced } = await selectServerBinary(config.server.path);

      discoveryReport += `  • rumdl Path: ${rumdlPath}\n`;
      if (replaced) {
        discoveryReport += `  • Not used, older than 0.5.0 or not working: ${replaced}\n`;
      }
      discoveryReport += `  • Working Dir: ${workingDirectory}\n`;

      // Test the new 'config file' command from rumdl 0.0.78+

      // First, test 'rumdl config file' to see what config file rumdl actually uses
      const configFileResult = await new Promise<string>(resolve => {
        const process = spawn(rumdlPath, ['config', 'file'], {
          cwd: workingDirectory,
          stdio: 'pipe',
        });

        let output = '';
        let errorOutput = '';

        process.stdout?.on('data', (data: Buffer) => {
          output += data.toString();
        });

        process.stderr?.on('data', (data: Buffer) => {
          errorOutput += data.toString();
        });

        process.on('exit', (code: number | null) => {
          resolve(`Exit code: ${code}\nSTDOUT:\n${output}\nSTDERR:\n${errorOutput}`);
        });

        process.on('error', (error: Error) => {
          resolve(`Process error: ${error.message}`);
        });

        setTimeout(() => {
          process.kill();
          resolve('Process timeout after 5 seconds');
        }, 5000);
      });

      discoveryReport += `\n📍 Active Configuration File (rumdl config file):\n`;
      discoveryReport += `${configFileResult}\n`;

      // Also test the help command for reference
      const helpResult = await new Promise<string>(resolve => {
        const process = spawn(rumdlPath, ['check', '--help'], {
          cwd: workingDirectory,
          stdio: 'pipe',
        });

        let output = '';
        let errorOutput = '';

        process.stdout?.on('data', (data: Buffer) => {
          output += data.toString();
        });

        process.stderr?.on('data', (data: Buffer) => {
          errorOutput += data.toString();
        });

        process.on('exit', (code: number | null) => {
          resolve(`Exit code: ${code}\nSTDOUT:\n${output}\nSTDERR:\n${errorOutput}`);
        });

        process.on('error', (error: Error) => {
          resolve(`Process error: ${error.message}`);
        });

        setTimeout(() => {
          process.kill();
          resolve('Process timeout after 5 seconds');
        }, 5000);
      });

      discoveryReport += `\n📤 rumdl Check Help:\n${helpResult.split('\n').slice(0, 10).join('\n')}\n... (truncated)\n`;

      // If we found config files, try to read the first one
      if (foundFiles.length > 0) {
        const firstConfigFile = foundFiles[0];
        const configPath = path.join(workingDirectory, firstConfigFile);

        discoveryReport += `\n📖 Reading Configuration File: ${firstConfigFile}\n`;
        try {
          const configContent = fs.readFileSync(configPath, 'utf8');
          const truncatedContent =
            configContent.length > 500
              ? configContent.substring(0, 500) + '\n... (truncated)'
              : configContent;
          discoveryReport += `\`\`\`\n${truncatedContent}\n\`\`\`\n`;
        } catch (error) {
          discoveryReport += `❌ Error reading config file: ${error}\n`;
        }
      }
    } catch (error) {
      discoveryReport += `❌ Error testing rumdl: ${error}\n`;
    }

    // Show recommendations
    discoveryReport += `\n💡 Recommendations:\n`;
    if (foundFiles.length === 0) {
      discoveryReport += `  • No configuration files found. Create a .rumdl.toml file in your workspace root\n`;
      discoveryReport += `  • Example .rumdl.toml:\n`;
      discoveryReport += `    \`\`\`toml\n`;
      discoveryReport += `    [rules.MD013]\n`;
      discoveryReport += `    line_length = 200\n`;
      discoveryReport += `    \`\`\`\n`;
    } else {
      discoveryReport += `  • Found ${foundFiles.length} config file(s): ${foundFiles.join(', ')}\n`;
      discoveryReport += `  • Check the "Active Configuration File" section above to see which one rumdl is actually using\n`;
      discoveryReport += `  • If rumdl shows "No config file found" but files exist, check file syntax and permissions\n`;
      discoveryReport += `  • If settings aren't applied, verify the configuration syntax matches rumdl's expected format\n`;
    }

    discoveryReport += `\n🔍 Advanced Debugging:\n`;
    discoveryReport += `  • Use 'rumdl config file' command from terminal to check config discovery in any directory\n`;
    discoveryReport += `  • Use 'rumdl check --help' to see all available configuration options\n`;
    discoveryReport += `  • Check rumdl server logs in VS Code for detailed configuration loading messages\n`;

    // Show in modal and logs
    const action = await vscode.window.showInformationMessage(
      discoveryReport,
      { modal: true },
      'Show Logs',
      'Create .rumdl.toml'
    );

    if (action === 'Show Logs') {
      Logger.show();
    } else if (action === 'Create .rumdl.toml') {
      await this.createSampleConfig(workingDirectory);
    }

    // Log to output
    Logger.info('=== CONFIGURATION DISCOVERY TEST ===');
    Logger.info(discoveryReport);
    Logger.info('=== END CONFIGURATION DISCOVERY TEST ===');
  }

  private async createSampleConfig(workingDirectory: string): Promise<void> {
    const configPath = path.join(workingDirectory, '.rumdl.toml');

    try {
      fs.writeFileSync(configPath, DEFAULT_CONFIG_CONTENT);
      vscode.window
        .showInformationMessage(
          `Created .rumdl.toml configuration file at ${configPath}. Restart the rumdl server to apply changes.`,
          'Restart Server'
        )
        .then(action => {
          if (action === 'Restart Server') {
            this.restartServer();
          }
        });
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to create config file: ${error}`);
    }
  }

  private async openConfigFile(): Promise<void> {
    Logger.info('Open config file command executed');

    const workspaceFolders = vscode.workspace.workspaceFolders?.map(f => f.uri.fsPath) || [];
    const workingDirectory = workspaceFolders[0] || process.cwd();

    const configFiles = [
      '.rumdl.toml',
      'rumdl.toml',
      '.markdownlint.json',
      '.markdownlint.jsonc',
      '.markdownlint.yaml',
      '.markdownlint.yml',
    ];

    const foundFiles: string[] = [];

    for (const configFile of configFiles) {
      const configPath = path.join(workingDirectory, configFile);
      if (fs.existsSync(configPath)) {
        foundFiles.push(configPath);
      }
    }

    if (foundFiles.length === 0) {
      const action = await vscode.window.showInformationMessage(
        'No configuration file found. Would you like to create one?',
        'Create .rumdl.toml',
        'Cancel'
      );

      if (action === 'Create .rumdl.toml') {
        await this.createSampleConfig(workingDirectory);
        const configPath = path.join(workingDirectory, '.rumdl.toml');
        const doc = await vscode.workspace.openTextDocument(configPath);
        await vscode.window.showTextDocument(doc);
      }
      return;
    }

    if (foundFiles.length === 1) {
      const doc = await vscode.workspace.openTextDocument(foundFiles[0]);
      await vscode.window.showTextDocument(doc);
      return;
    }

    // Multiple config files - let user choose
    const selected = await vscode.window.showQuickPick(
      foundFiles.map(filePath => ({
        label: path.basename(filePath),
        description: filePath,
        filePath,
      })),
      {
        placeHolder: 'Select configuration file to open',
        title: 'Multiple Configuration Files Found',
      }
    );

    if (selected) {
      const doc = await vscode.workspace.openTextDocument(selected.filePath);
      await vscode.window.showTextDocument(doc);
    }
  }

  public dispose(): void {
    this.disposables.forEach(d => d.dispose());
    this.disposables = [];
  }
}
