import * as vscode from 'vscode';
import { expect } from '../helper';
import { ConfigurationManager, shouldRunLanguageServer } from '../../configuration';

suite('Configuration Tests', () => {
  let originalConfig: any = {};

  setup(() => {
    // Save original configuration
    const config = vscode.workspace.getConfiguration('rumdl');
    originalConfig = {
      enable: config.get('enable'),
      configPath: config.get('configPath'),
      rules: config.get('rules'),
      server: config.get('server'),
      // These are nested configurations, not direct ones
      // trace: config.get('trace.server'),
      // diagnostics: config.get('diagnostics.deduplicate'),
    };
  });

  teardown(async () => {
    // Restore original configuration
    const config = vscode.workspace.getConfiguration('rumdl');

    // Only restore settings that actually exist in the configuration
    if (originalConfig.enable !== undefined) {
      await config.update('enable', originalConfig.enable, vscode.ConfigurationTarget.Global);
    }
    if (originalConfig.configPath !== undefined) {
      await config.update(
        'configPath',
        originalConfig.configPath,
        vscode.ConfigurationTarget.Global
      );
    }
    // Note: server settings need to be updated individually
    if (originalConfig.server !== undefined) {
      if (originalConfig.server.path !== undefined) {
        await config.update(
          'server.path',
          originalConfig.server.path,
          vscode.ConfigurationTarget.Global
        );
      }
      if (originalConfig.server.logLevel !== undefined) {
        await config.update(
          'server.logLevel',
          originalConfig.server.logLevel,
          vscode.ConfigurationTarget.Global
        );
      }
    }
    // Note: trace and diagnostics are nested configurations, not direct ones
    // Skip restoring them as they're not valid configuration paths
  });

  test('getConfiguration should return default values', () => {
    const config = ConfigurationManager.getConfiguration();

    expect(config).to.have.property('enable');
    expect(config).to.have.property('server');
    expect(config).to.have.property('rules');
    expect(config).to.have.property('diagnostics');
    expect(config).to.have.property('linkCompletions');
    expect(config).to.have.property('linkNavigation');
    expect(config).to.have.property('symbols');
    // path can be undefined (not configured) or a string
    if (config.server.path !== undefined) {
      expect(config.server.path).to.be.a('string');
    }
    expect(config.server.logLevel).to.be.a('string');
  });

  test('getConfiguration should return default true for linkCompletions.enable', () => {
    const config = ConfigurationManager.getConfiguration();
    expect(config.linkCompletions.enable).to.be.true;
  });

  test('getConfiguration should return an empty array for linkCompletions.contentRoots by default', () => {
    const config = ConfigurationManager.getConfiguration();
    expect(config.linkCompletions.contentRoots).to.deep.equal([]);
  });

  test('getConfiguration should return default true for linkNavigation.enable', () => {
    const config = ConfigurationManager.getConfiguration();
    expect(config.linkNavigation.enable).to.be.true;
  });

  test('getConfiguration should return false for linkCompletions.enable when set to false', async () => {
    const vsConfig = vscode.workspace.getConfiguration('rumdl');
    await vsConfig.update('linkCompletions.enable', false, vscode.ConfigurationTarget.Global);

    const config = ConfigurationManager.getConfiguration();
    expect(config.linkCompletions.enable).to.be.false;

    await vsConfig.update('linkCompletions.enable', true, vscode.ConfigurationTarget.Global);
  });

  test('getConfiguration should return false for linkNavigation.enable when set to false', async () => {
    const vsConfig = vscode.workspace.getConfiguration('rumdl');
    await vsConfig.update('linkNavigation.enable', false, vscode.ConfigurationTarget.Global);

    const config = ConfigurationManager.getConfiguration();
    expect(config.linkNavigation.enable).to.be.false;

    await vsConfig.update('linkNavigation.enable', true, vscode.ConfigurationTarget.Global);
  });

  test('getConfiguration should return default false for symbols.enable', () => {
    const config = ConfigurationManager.getConfiguration();
    expect(config.symbols.enable).to.be.false;
  });

  test('getConfiguration should return true for symbols.enable when set to true', async () => {
    const vsConfig = vscode.workspace.getConfiguration('rumdl');
    await vsConfig.update('symbols.enable', true, vscode.ConfigurationTarget.Global);

    try {
      expect(ConfigurationManager.getConfiguration().symbols.enable).to.be.true;
    } finally {
      // Back to the declared default (false) rather than an explicit override.
      await vsConfig.update('symbols.enable', undefined, vscode.ConfigurationTarget.Global);
    }
  });

  test('getConfiguration should default lint.run to onType', () => {
    const config = ConfigurationManager.getConfiguration();
    expect(config.lint.run).to.equal('onType');
  });

  test('getConfiguration should return onSave for lint.run when set to onSave', async () => {
    const vsConfig = vscode.workspace.getConfiguration('rumdl');
    await vsConfig.update('lint.run', 'onSave', vscode.ConfigurationTarget.Global);

    try {
      expect(ConfigurationManager.getConfiguration().lint.run).to.equal('onSave');
    } finally {
      await vsConfig.update('lint.run', undefined, vscode.ConfigurationTarget.Global);
    }
  });

  test('getConfiguration should fall back to onType for an unknown lint.run value', async () => {
    // A hand-edited settings.json can hold anything; an unrecognised value must
    // not silently disable linting-as-you-type.
    const vsConfig = vscode.workspace.getConfiguration('rumdl');
    await vsConfig.update('lint.run', 'whenever', vscode.ConfigurationTarget.Global);

    try {
      expect(ConfigurationManager.getConfiguration().lint.run).to.equal('onType');
    } finally {
      await vsConfig.update('lint.run', undefined, vscode.ConfigurationTarget.Global);
    }
  });

  test('isEnabled should return boolean', () => {
    const enabled = ConfigurationManager.isEnabled();
    expect(enabled).to.be.a('boolean');
  });

  test('language server runs only when enabled and the workspace is trusted', () => {
    expect(shouldRunLanguageServer(true, true)).to.be.true;
    expect(shouldRunLanguageServer(false, true)).to.be.false;
    expect(shouldRunLanguageServer(true, false)).to.be.false;
    expect(shouldRunLanguageServer(false, false)).to.be.false;
  });

  test('getRumdlPath should return undefined when not configured', () => {
    const path = ConfigurationManager.getRumdlPath();
    // When not configured, should return undefined (getBestRumdlPath will handle the default)
    if (path !== undefined) {
      expect(path).to.be.a('string');
      expect(path.length).to.be.greaterThan(0);
    }
  });

  test('getRumdlPath should handle custom paths', async () => {
    const config = vscode.workspace.getConfiguration('rumdl');
    await config.update('server.path', '/custom/path/rumdl', true);

    const path = ConfigurationManager.getRumdlPath();
    expect(path).to.equal('/custom/path/rumdl');
  });

  test('getRumdlPath should return undefined for empty path', async () => {
    const config = vscode.workspace.getConfiguration('rumdl');
    await config.update('server.path', '', true);

    const path = ConfigurationManager.getRumdlPath();
    expect(path).to.be.undefined; // Empty string treated as not configured
  });

  test('getLogLevel should return valid log level', () => {
    const level = ConfigurationManager.getLogLevel();
    expect(['trace', 'debug', 'info', 'warn', 'error']).to.include(level);
  });

  test('getTraceLevel should return valid trace level', () => {
    const level = ConfigurationManager.getTraceLevel();
    expect(['off', 'messages', 'verbose']).to.include(level);
  });

  test('shouldDeduplicate should return boolean', () => {
    const dedupe = ConfigurationManager.shouldDeduplicate();
    expect(dedupe).to.be.a('boolean');
  });

  test('onConfigurationChanged should fire on config changes', async function () {
    this.timeout(5000);

    // Use a promise to wait for the event
    const configChanged = new Promise<void>(resolve => {
      const disposable = ConfigurationManager.onConfigurationChanged(newConfig => {
        expect(newConfig).to.have.property('enable');
        expect(newConfig.server.logLevel).to.equal('debug');
        disposable.dispose();
        resolve();
      });
    });

    // Trigger a configuration change (change something other than enable to avoid server restart)
    const config = vscode.workspace.getConfiguration('rumdl');
    await config.update('server.logLevel', 'debug', vscode.ConfigurationTarget.Global);

    // Wait for the event to fire
    await configChanged;

    // Restore original value
    await config.update('server.logLevel', 'info', vscode.ConfigurationTarget.Global);
  });

  test('a setting only the extension reads does not reach the server', async function () {
    this.timeout(10000);
    const config = vscode.workspace.getConfiguration('rumdl');
    const seen: string[] = [];
    const disposable = ConfigurationManager.onConfigurationChanged(newConfig => {
      seen.push(newConfig.server.logLevel);
    });
    try {
      await config.update(
        'diagnostics.withoutProjectConfig',
        'quiet',
        vscode.ConfigurationTarget.Global
      );
      // Control: a server setting changed afterwards is reported, so the
      // client-only change had its chance to be reported first.
      await config.update('server.logLevel', 'debug', vscode.ConfigurationTarget.Global);
      const deadline = Date.now() + 5000;
      while (seen.length === 0 && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      expect(seen).to.deep.equal(['debug']);
    } finally {
      disposable.dispose();
      await config.update(
        'diagnostics.withoutProjectConfig',
        undefined,
        vscode.ConfigurationTarget.Global
      );
      await config.update('server.logLevel', 'info', vscode.ConfigurationTarget.Global);
    }
  });
});
