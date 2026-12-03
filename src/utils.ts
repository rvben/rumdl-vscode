import * as vscode from 'vscode';
import * as fs from 'fs';

export const SUPPORTED_LANGUAGE_IDS = ['markdown', 'mdx'];

/**
 * Language IDs VS Code assigns to its built-in prompt-file types, mapped to the
 * file patterns that trigger them. These files are Markdown-based but open under
 * a non-Markdown language, so rumdl treats them as Markdown by attaching to
 * these language IDs directly.
 *
 * The extension's `activationEvents` in `package.json` list these IDs as
 * `onLanguage:<id>` so the extension activates lazily when such a file opens.
 *
 * Source: microsoft/vscode `promptTypes.ts` and `promptFileLocations.ts`.
 * Keep this in sync with the `onLanguage:*` entries in `package.json`.
 */
export const PROMPT_FILE_LANGUAGE_IDS: Readonly<Record<string, string>> = {
  prompt: '*.prompt.md',
  instructions: '*.instructions.md',
  chatagent: '*.agent.md',
  skill: 'SKILL.md',
};

/**
 * Language IDs that other extensions assign to Markdown documents, mapped to the
 * extension that contributes each one. Those extensions reassign Markdown files to
 * their own language, so rumdl attaches to these IDs to keep linting them. The
 * server decides from the file path whether a document is Markdown, so a file of
 * another type opened under one of these languages still gets no diagnostics.
 *
 * Keep this in sync with the `onLanguage:*` entries in `package.json`.
 */
export const MARKDOWN_DIALECT_LANGUAGE_IDS: Readonly<Record<string, string>> = {
  // Zensical Studio assigns it to the pages of Zensical and MkDocs projects.
  'python-markdown': 'zensical.zensical-studio',
};

/**
 * All language IDs rumdl attaches to: the core Markdown languages, VS Code's
 * Markdown-based prompt-file languages, and the Markdown dialects other
 * extensions contribute.
 */
export const ALL_SUPPORTED_LANGUAGE_IDS: readonly string[] = [
  ...SUPPORTED_LANGUAGE_IDS,
  ...Object.keys(PROMPT_FILE_LANGUAGE_IDS),
  ...Object.keys(MARKDOWN_DIALECT_LANGUAGE_IDS),
];

/**
 * Whether rumdl should act on a document.
 *
 * True when the document uses one of the supported languages. This keeps command
 * gates and status-bar updates in sync with the LSP document selector, which is
 * built from the same language list.
 */
export function isSupportedDocument(document: vscode.TextDocument): boolean {
  return ALL_SUPPORTED_LANGUAGE_IDS.includes(document.languageId);
}

export class Logger {
  private static outputChannel: vscode.OutputChannel;

  public static initialize(name: string): void {
    this.outputChannel = vscode.window.createOutputChannel(name);
  }

  public static info(message: string): void {
    this.log('INFO', message);
  }

  public static warn(message: string): void {
    this.log('WARN', message);
  }

  public static error(message: string, error?: Error): void {
    const errorMessage = error ? `${message}: ${error.message}` : message;
    this.log('ERROR', errorMessage);
    if (error?.stack && this.outputChannel) {
      this.outputChannel.appendLine(error.stack);
    }
  }

  public static debug(message: string): void {
    this.log('DEBUG', message);
  }

  private static log(level: string, message: string): void {
    // If outputChannel is not initialized (e.g., in tests), skip logging
    if (!this.outputChannel) {
      return;
    }
    const timestamp = new Date().toISOString();
    this.outputChannel.appendLine(`[${timestamp}] [${level}] ${message}`);
  }

  public static show(): void {
    if (this.outputChannel) {
      this.outputChannel.show();
    }
  }

  public static dispose(): void {
    if (this.outputChannel) {
      this.outputChannel.dispose();
    }
  }
}

export function showErrorMessage(
  message: string,
  ...actions: string[]
): Thenable<string | undefined> {
  // In test mode, just log instead of showing UI
  if (process.env.VSCODE_TEST === '1' || process.env.NODE_ENV === 'test') {
    Logger.error(`[Error Message] ${message}`);
    return Promise.resolve(undefined);
  }
  return vscode.window.showErrorMessage(message, ...actions);
}

export function showInformationMessage(
  message: string,
  ...actions: string[]
): Thenable<string | undefined> {
  // In test mode, just log instead of showing UI
  if (process.env.VSCODE_TEST === '1' || process.env.NODE_ENV === 'test') {
    Logger.info(`[Info Message] ${message}`);
    return Promise.resolve(undefined);
  }
  return vscode.window.showInformationMessage(message, ...actions);
}

export function showWarningMessage(
  message: string,
  ...actions: string[]
): Thenable<string | undefined> {
  // In test mode, just log instead of showing UI
  if (process.env.VSCODE_TEST === '1' || process.env.NODE_ENV === 'test') {
    Logger.warn(`[Warning Message] ${message}`);
    return Promise.resolve(undefined);
  }
  return vscode.window.showWarningMessage(message, ...actions);
}

/**
 * Resolve the working directory for a `rumdl --version` probe. Defaults to the
 * first workspace folder so version-manager shims (mise, asdf, aqua, proto, …)
 * resolve the project-pinned tool instead of failing outside the workspace.
 * Returns undefined when the directory is missing so spawn inherits the parent
 * cwd rather than throwing ENOENT.
 */
export function resolveCheckCwd(cwd?: string): string | undefined {
  const candidate = cwd ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  return candidate && fs.existsSync(candidate) ? candidate : undefined;
}

export async function checkRumdlInstallation(rumdlPath: string, cwd?: string): Promise<boolean> {
  // Validate the path parameter
  if (!rumdlPath || rumdlPath.trim() === '') {
    Logger.error('checkRumdlInstallation called with empty or invalid path');
    return false;
  }

  Logger.info(`Checking rumdl installation at path: "${rumdlPath}"`);

  try {
    const { spawn } = await import('child_process');
    const spawnCwd = resolveCheckCwd(cwd);
    return new Promise(resolve => {
      const process = spawn(rumdlPath, ['--version'], { stdio: 'pipe', cwd: spawnCwd });
      let stdout = '';
      let stderr = '';

      process.stdout?.on('data', data => {
        stdout += data.toString();
      });

      process.stderr?.on('data', data => {
        stderr += data.toString();
      });

      process.on('error', error => {
        Logger.debug(`Process error for "${rumdlPath}": ${error.message}`);
        resolve(false);
      });

      process.on('exit', code => {
        Logger.debug(`Process exit code for "${rumdlPath}": ${code}`);

        if (code === 0) {
          const version = stdout.trim();
          if (version) {
            Logger.info(`rumdl version: ${version}`);
          } else {
            Logger.warn('rumdl --version returned empty output');
          }
          resolve(true);
        } else {
          if (stderr.trim()) {
            Logger.debug(`rumdl --version stderr: ${stderr.trim()}`);
          }
          resolve(false);
        }
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        process.kill();
        Logger.debug(`Process timeout for "${rumdlPath}"`);
        resolve(false);
      }, 5000);
    });
  } catch (error) {
    Logger.error('Failed to check rumdl installation', error as Error);
    return false;
  }
}

export async function getRumdlVersion(rumdlPath?: string, cwd?: string): Promise<string | null> {
  if (!rumdlPath || rumdlPath.trim() === '') {
    return null;
  }

  try {
    const { spawn } = await import('child_process');
    const spawnCwd = resolveCheckCwd(cwd);
    return new Promise(resolve => {
      const process = spawn(rumdlPath, ['--version'], { stdio: 'pipe', cwd: spawnCwd });
      let stdout = '';

      process.stdout?.on('data', data => {
        stdout += data.toString();
      });

      process.on('error', () => {
        resolve(null);
      });

      process.on('exit', code => {
        if (code === 0) {
          const version = stdout.trim();
          resolve(version || null);
        } else {
          resolve(null);
        }
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        process.kill();
        resolve(null);
      }, 5000);
    });
  } catch {
    return null;
  }
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}
