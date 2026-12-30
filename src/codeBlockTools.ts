import { execFile } from 'child_process';
import * as path from 'path';
import { promisify } from 'util';
import * as vscode from 'vscode';
import { BundledToolsManager } from './bundledTools';
import { resolveCheckCwd } from './utils';

const flag = '--allow-code-block-tools';

/** Older servers may run configured tools by default. Require the folder-scoped interface. */
export function supportsToolPermissions(help: string): boolean {
  return /^\s*--allow-code-block-tools[ \t]+<[^>\r\n]+>/m.test(help);
}

export async function checkToolPermissions(executable: string, cwd?: string): Promise<boolean> {
  try {
    const { stdout } = await promisify(execFile)(executable, ['server', '--help'], {
      cwd: resolveCheckCwd(cwd),
      timeout: 5000,
      windowsHide: true,
    });
    return supportsToolPermissions(stdout);
  } catch {
    return false;
  }
}

export interface ServerBinary {
  path: string;
  /** Whether it runs external tools only in approved folders. */
  supported: boolean;
  /** The auto-detected copy that the bundled one stands in for. */
  replaced?: string;
}

/**
 * The binary to start the server with. An auto-detected copy that can't limit
 * external tools to approved folders gives way to the bundled one, so linting
 * keeps working. A configured path is the user's choice and is never replaced.
 */
export async function selectServerBinary(
  configuredPath: string | undefined,
  cwd?: string
): Promise<ServerBinary> {
  const found = await BundledToolsManager.getBestRumdlPath(configuredPath);
  if (await checkToolPermissions(found, cwd)) {
    return { path: found, supported: true };
  }
  const bundled = configuredPath?.trim() ? null : BundledToolsManager.getBundledRumdlPath();
  if (bundled && bundled !== found && (await checkToolPermissions(bundled, cwd))) {
    return { path: bundled, supported: true, replaced: found };
  }
  return { path: found, supported: false };
}

function localFolders(): string[] {
  if (!vscode.workspace.isTrusted) {
    return [];
  }
  return (vscode.workspace.workspaceFolders ?? [])
    .map(folder => folder.uri)
    .filter(uri => uri.scheme === 'file' && !uri.authority && path.isAbsolute(uri.fsPath))
    .map(uri => uri.fsPath);
}

/** Owned by one extension activation. Only a confirmed selection can add folders. */
export class CodeBlockToolPermissions {
  private approved = new Set<string>();
  private pending?: symbol;

  public clear(): void {
    // Replace the set to invalidate any prompt that still has the old selection.
    this.approved = new Set();
    this.pending = undefined;
  }

  /** A previous startup may still be probing its binary when the user confirms. */
  public discardStart(approval?: symbol): void {
    if (!this.pending || this.pending === approval) {
      this.clear();
    }
  }

  public takeServerArguments(approval?: symbol): string[] {
    const args = ['server', '--stdio'];
    if (!approval || approval !== this.pending || !vscode.workspace.isTrusted) {
      this.discardStart(approval);
      return args;
    }
    this.pending = undefined;
    for (const folder of localFolders()) {
      if (this.approved.has(folder)) {
        args.push(flag, folder);
      }
    }
    return args;
  }

  /** Only the restart requested by this command can claim its approval. */
  public async manage(): Promise<symbol | undefined> {
    const current = this.approved;
    const folders = localFolders();
    if (folders.length === 0) {
      void vscode.window.showInformationMessage(
        'Open a trusted local folder to manage code block tools.'
      );
      return undefined;
    }

    const selection = await vscode.window.showQuickPick(
      folders.map(folder => ({ label: folder, picked: current.has(folder) })),
      {
        canPickMany: true,
        title: 'rumdl: External code block tools for this session',
        placeHolder:
          'Select trusted folders to allow commands. Clear a folder to revoke permission.',
      }
    );
    if (!selection || current !== this.approved) {
      return undefined;
    }
    const next = new Set(selection.map(item => item.label));
    if (next.size > 0) {
      const answer = await vscode.window.showWarningMessage(
        'Allow rumdl to run external commands in these folders?',
        {
          modal: true,
          detail: [
            ...next,
            '',
            'Configured tools can read and change files with your permissions, even when linting. Confirm the settings at these folders for one server session. Nested folders with different tool settings need separate approval.',
          ].join('\n'),
        },
        'Allow'
      );
      if (answer !== 'Allow') {
        return undefined;
      }
    } else if (current.size === 0) {
      return undefined;
    }

    const active = localFolders();
    if (
      current !== this.approved ||
      !vscode.workspace.isTrusted ||
      [...next].some(folder => !active.includes(folder))
    ) {
      return undefined;
    }
    this.approved = next;
    this.pending = Symbol();
    return this.pending;
  }
}
