import * as vscode from 'vscode';
import { Logger } from './utils';

/** When diagnostics are refreshed: on every edit, or only on save. */
export type LintRun = 'onType' | 'onSave';

export interface RumdlConfig {
  enable: boolean;
  fixOnSave: boolean;
  lint: {
    run: LintRun;
  };
  configPath?: string;
  rules: {
    enable: string[];
    disable: string[];
  };
  server: {
    path?: string; // undefined = use bundled if available, 'rumdl' = use system PATH, custom = use that path
    logLevel: string;
  };
  trace: {
    server: string;
  };
  diagnostics: {
    deduplicate: boolean;
  };
  linkCompletions: {
    enable: boolean;
    contentRoots: string[];
  };
  linkNavigation: {
    enable: boolean;
  };
  symbols: {
    enable: boolean;
  };
}

/**
 * Settings only the extension reads, which take effect without restarting the
 * language server. They are not part of {@link RumdlConfig}.
 */
export const CLIENT_ONLY_SETTINGS: readonly string[] = ['rumdl.diagnostics.withoutProjectConfig'];

export function shouldRunLanguageServer(enabled: boolean, workspaceTrusted: boolean): boolean {
  return enabled && workspaceTrusted;
}

export class ConfigurationManager {
  public static getConfiguration(): RumdlConfig {
    const config = vscode.workspace.getConfiguration('rumdl');

    return {
      enable: config.get('enable', true),
      fixOnSave: config.get('fixOnSave', false),
      lint: {
        // Guard against a hand-edited settings.json holding an unknown value:
        // anything but 'onSave' keeps the responsive default.
        run: config.get<string>('lint.run', 'onType') === 'onSave' ? 'onSave' : 'onType',
      },
      configPath: config.get('configPath'),
      rules: {
        enable: config.get('rules.enable', []),
        disable: config.get('rules.disable', []),
      },
      server: {
        path: config.get('server.path'), // undefined by default - let getBestRumdlPath decide
        logLevel: config.get('server.logLevel', 'info'),
      },
      trace: {
        server: config.get('trace.server', 'off'),
      },
      diagnostics: {
        deduplicate: config.get('diagnostics.deduplicate', true),
      },
      linkCompletions: {
        enable: config.get('linkCompletions.enable', true),
        contentRoots: config.get('linkCompletions.contentRoots', []),
      },
      linkNavigation: {
        enable: config.get('linkNavigation.enable', true),
      },
      // Opt-in: VS Code's built-in Markdown support already lists headings, so
      // rumdl's symbols would only add a duplicate outline.
      symbols: {
        enable: config.get('symbols.enable', false),
      },
    };
  }

  /**
   * Calls `callback` when a setting the language server depends on changes.
   * A change to a setting only the extension reads (see
   * {@link CLIENT_ONLY_SETTINGS}) is left to the code that reads it, unless
   * the same change also touched a server setting.
   */
  public static onConfigurationChanged(callback: (config: RumdlConfig) => void): vscode.Disposable {
    let previous = JSON.stringify(this.getConfiguration());
    return vscode.workspace.onDidChangeConfiguration(event => {
      if (!event.affectsConfiguration('rumdl')) {
        return;
      }
      const config = this.getConfiguration();
      const current = JSON.stringify(config);
      const clientOnly = CLIENT_ONLY_SETTINGS.some(setting => event.affectsConfiguration(setting));
      const unchanged = current === previous;
      previous = current;
      if (clientOnly && unchanged) {
        return;
      }
      callback(config);
    });
  }

  public static isEnabled(): boolean {
    return this.getConfiguration().enable;
  }

  public static getRumdlPath(): string | undefined {
    const config = vscode.workspace.getConfiguration('rumdl');
    const path = config.get<string>('server.path');

    // Return undefined if not configured or empty - let getBestRumdlPath decide
    const finalPath = path && path.trim() !== '' ? path : undefined;

    Logger.debug(`getRumdlPath: config value="${path}", final value="${finalPath}"`);

    return finalPath;
  }

  public static getLogLevel(): string {
    return this.getConfiguration().server.logLevel;
  }

  public static getTraceLevel(): string {
    return this.getConfiguration().trace.server;
  }

  public static shouldDeduplicate(): boolean {
    return this.getConfiguration().diagnostics.deduplicate;
  }
}
